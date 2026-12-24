import {
  DEFAULT_DAILY_SESSION_QUOTA,
  DEFAULT_IP_HOURLY_SESSION_QUOTA,
  GlobalGateDO,
  type EdgeEnv,
} from "./global-gate-do.js";
import { HARD_SESSION_TTL_SECONDS, mintLiveKitToken } from "./livekit-jwt.js";

export { GlobalGateDO, type EdgeEnv };

export type DemoRuntime = "live-origin" | "edge-fallback" | "offline-simulator";
export type FallbackReason =
  | "kv-force"
  | "billing-paused-403"
  | "ip-rate-limit"
  | "ip-hourly-cap"
  | "daily-session-cap"
  | "livekit-unconfigured";

const SNAPSHOT_FRESH_MS = 15_000;
const SNAPSHOT_SWR_MS = 60_000;
const SNAPSHOT_CACHE_KEY = "GET:/api/snapshot";
const MAX_L1_CACHE_ENTRIES = 64;
const MAX_TOKEN_BODY_BYTES = 16_384;
const PROBE_TIMEOUT_MS = 2_000;

export const APP_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
export const PERMISSIONS_POLICY = "camera=(), microphone=(self), geolocation=()";

const STRIPPED_UPSTREAM_HEADERS = [
  "Server",
  "X-Powered-By",
  "Via",
  "X-Origin-Secret",
  "Set-Cookie",
];

interface L1CacheEntry {
  payloadJson: string;
  cachedAtMs: number;
  etag: string;
}

const l1SnapshotCache = new Map<string, L1CacheEntry>();
let inFlightSnapshotRefresh: Promise<{
  bodyText: string;
  runtime: DemoRuntime;
  reason?: FallbackReason;
}> | null = null;

export function resetL1CacheForTests(): void {
  l1SnapshotCache.clear();
  inFlightSnapshotRefresh = null;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function applySecurityHeaders(response: Response, isApiOrHealth: boolean): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload",
  );

  if (isApiOrHealth) {
    for (const h of STRIPPED_UPSTREAM_HEADERS) {
      headers.delete(h);
    }
    headers.set("Content-Security-Policy", "default-src 'none'");
    headers.set("Cache-Control", "no-store");
  } else {
    headers.set("Content-Security-Policy", APP_CSP);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function apiJson(
  payload: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return applySecurityHeaders(
    new Response(JSON.stringify(payload), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...extraHeaders,
      },
    }),
    true,
  );
}

function getGlobalGateStub(env: EdgeEnv): DurableObjectStub<GlobalGateDO> {
  const id = env.GLOBAL_GATE.idFromName("global");
  return env.GLOBAL_GATE.get(id);
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const xff = request.headers.get("X-Forwarded-For");
  if (xff && xff.trim()) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return "127.0.0.1";
}

function sanitizeIdentifier(raw: unknown, prefix: string): string {
  if (typeof raw !== "string") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned.length >= 2 ? cleaned : `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super("payload_too_large");
  }
}

async function readStreamWithCap(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new PayloadTooLargeError();
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function isLiveKitConfigured(env: EdgeEnv): boolean {
  const key = env.LIVEKIT_API_KEY?.trim() ?? "";
  const secret = env.LIVEKIT_API_SECRET?.trim() ?? "";
  const url = env.LIVEKIT_URL?.trim() ?? "";
  if (!key || !secret || !url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "wss:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function isKvForcedFallback(env: EdgeEnv): Promise<boolean> {
  if (!env.FALLBACK_KV) return false;
  try {
    const val = await env.FALLBACK_KV.get("FORCE_EDGE_FALLBACK");
    return val === "true";
  } catch {
    return false;
  }
}

async function enforceReadRateLimit(request: Request, env: EdgeEnv): Promise<Response | null> {
  const ip = getClientIp(request);
  if (env.RL_READ_IP) {
    try {
      const rl = await env.RL_READ_IP.limit({ key: `read:${ip}` });
      if (!rl.success) {
        return apiJson(
          { error: "read_rate_limit_exceeded", limit: 60, window_seconds: 60 },
          429,
          { "Retry-After": "60" },
        );
      }
      return null;
    } catch {
      // Fall through to DO read limiter
    }
  }

  const stub = getGlobalGateStub(env);
  const res = await stub.fetch("https://gate/read-limit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ip }),
  });
  if (res.status === 429) {
    const data = (await res.json()) as { retry_after?: number };
    return apiJson(
      { error: "read_rate_limit_exceeded", limit: 60, window_seconds: 60 },
      429,
      { "Retry-After": String(data.retry_after ?? 60) },
    );
  }
  return null;
}

interface DoStatusPayload {
  utc_date: string;
  daily_sessions_used: number;
  daily_session_limit: number;
  ip_hourly_session_limit: number;
  billing_paused: boolean;
  billing_reason: string | null;
  billing_last_status: number;
  billing_cooldown_until_ms: number;
}

async function readDoStatus(env: EdgeEnv): Promise<DoStatusPayload> {
  const stub = getGlobalGateStub(env);
  const resp = await stub.fetch("https://gate/status", { method: "GET" });
  return (await resp.json()) as DoStatusPayload;
}

async function buildSnapshotPayload(env: EdgeEnv): Promise<{
  bodyText: string;
  runtime: DemoRuntime;
  reason?: FallbackReason;
}> {
  const kvForced = await isKvForcedFallback(env);
  const status = await readDoStatus(env);
  const livekitReady = isLiveKitConfigured(env);

  let runtime: DemoRuntime = "live-origin";
  let fallbackReason: FallbackReason | undefined;

  if (kvForced) {
    runtime = "edge-fallback";
    fallbackReason = "kv-force";
  } else if (status.billing_paused) {
    runtime = "edge-fallback";
    fallbackReason = "billing-paused-403";
  } else if (status.daily_sessions_used >= status.daily_session_limit) {
    runtime = "edge-fallback";
    fallbackReason = "daily-session-cap";
  } else if (!livekitReady) {
    runtime = "edge-fallback";
    fallbackReason = "livekit-unconfigured";
  }

  const payload = {
    service: "turnbench-rtc",
    runtime,
    fallback_reason: fallbackReason ?? null,
    livekit_configured: livekitReady,
    rtc_mode: runtime === "live-origin" ? "livekit-sfu" : "browser-loopback",
    utc_date: status.utc_date,
    quotas: {
      ip_hourly_limit: parsePositiveInt(
        env.IP_HOURLY_SESSION_QUOTA,
        DEFAULT_IP_HOURLY_SESSION_QUOTA,
      ),
      ip_hourly_window_seconds: 3600,
      daily_session_limit: parsePositiveInt(
        env.DAILY_SESSION_QUOTA,
        DEFAULT_DAILY_SESSION_QUOTA,
      ),
      daily_sessions_used: status.daily_sessions_used,
      session_ttl_seconds: HARD_SESSION_TTL_SECONDS,
    },
    queue_lab_defaults: {
      unbounded_label: "Unbounded FIFO",
      bounded_maxsize: 80,
      bounded_policy: "drop_oldest",
    },
    benchmark_artifact_status: "signed-verified",
    generated_at: new Date().toISOString(),
  };

  return {
    bodyText: JSON.stringify(payload),
    runtime,
    reason: fallbackReason,
  };
}

function setL1Cache(key: string, entry: L1CacheEntry): void {
  if (l1SnapshotCache.size >= MAX_L1_CACHE_ENTRIES && !l1SnapshotCache.has(key)) {
    const oldestKey = l1SnapshotCache.keys().next().value;
    if (oldestKey !== undefined) {
      l1SnapshotCache.delete(oldestKey);
    }
  }
  l1SnapshotCache.set(key, entry);
}

async function readL2Cache(env: EdgeEnv, key: string): Promise<L1CacheEntry | null> {
  try {
    const stub = getGlobalGateStub(env);
    const resp = await stub.fetch(
      `https://gate/cache?key=${encodeURIComponent(key)}`,
      { method: "GET" },
    );
    const data = (await resp.json()) as {
      hit?: boolean;
      cached_at_ms?: number;
      payload_json?: string;
      etag?: string;
    };
    if (!data.hit || typeof data.payload_json !== "string") {
      return null;
    }
    return {
      payloadJson: data.payload_json,
      cachedAtMs: Number(data.cached_at_ms ?? 0),
      etag: String(data.etag ?? ""),
    };
  } catch {
    return null;
  }
}

async function writeL2Cache(env: EdgeEnv, key: string, entry: L1CacheEntry): Promise<void> {
  try {
    const stub = getGlobalGateStub(env);
    await stub.fetch("https://gate/cache", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key,
        cached_at_ms: entry.cachedAtMs,
        payload_json: entry.payloadJson,
        etag: entry.etag,
      }),
    });
  } catch {
    // Non-fatal L2 write error
  }
}

async function refreshSnapshotAndStore(env: EdgeEnv): Promise<{
  bodyText: string;
  runtime: DemoRuntime;
  reason?: FallbackReason;
}> {
  if (inFlightSnapshotRefresh) {
    return inFlightSnapshotRefresh;
  }
  inFlightSnapshotRefresh = (async () => {
    const res = await buildSnapshotPayload(env);
    const entry: L1CacheEntry = {
      payloadJson: res.bodyText,
      cachedAtMs: Date.now(),
      etag: `W/"snap-${Date.now()}"`,
    };
    setL1Cache(SNAPSHOT_CACHE_KEY, entry);
    await writeL2Cache(env, SNAPSHOT_CACHE_KEY, entry);
    return res;
  })().finally(() => {
    inFlightSnapshotRefresh = null;
  });
  return inFlightSnapshotRefresh;
}

function runtimeHeadersForSnapshot(
  payloadJson: string,
  cacheState: "HIT" | "STALE" | "MISS",
  kvForced: boolean,
): Record<string, string> {
  let runtime: DemoRuntime = "edge-fallback";
  let reason: string | null = null;
  try {
    const parsed = JSON.parse(payloadJson) as {
      runtime?: DemoRuntime;
      fallback_reason?: string | null;
    };
    if (parsed.runtime) runtime = parsed.runtime;
    if (parsed.fallback_reason) reason = parsed.fallback_reason;
  } catch {
    // Use defaults
  }
  if (kvForced) {
    runtime = "edge-fallback";
    reason = "kv-force";
  }
  const headers: Record<string, string> = {
    "X-Edge-Cache": cacheState,
    "X-Demo-Runtime": runtime,
  };
  if (reason) {
    headers["X-Fallback-Reason"] = reason;
  }
  return headers;
}

async function handleSnapshot(
  request: Request,
  env: EdgeEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  const rateLimited = await enforceReadRateLimit(request, env);
  if (rateLimited) return rateLimited;

  // Pre-Origin Check Ordering: always check FALLBACK_KV & GlobalGateDO billing_paused/cap before serving cached live state
  const kvForced = await isKvForcedFallback(env);
  const doStatus = await readDoStatus(env);
  const billingPaused = doStatus.billing_paused;
  const dailyCapHit = doStatus.daily_sessions_used >= doStatus.daily_session_limit;
  if (kvForced || billingPaused || dailyCapHit) {
    const fresh = await refreshSnapshotAndStore(env);
    const headers: Record<string, string> = {
      "X-Edge-Cache": "BYPASS",
      "X-Demo-Runtime": fresh.runtime,
      "X-Fallback-Reason":
        fresh.reason ??
        (kvForced ? "kv-force" : billingPaused ? "billing-paused-403" : "daily-session-cap"),
    };
    return applySecurityHeaders(
      new Response(fresh.bodyText, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ...headers,
        },
      }),
      true,
    );
  }

  const now = Date.now();
  let entry = l1SnapshotCache.get(SNAPSHOT_CACHE_KEY) ?? null;
  if (!entry) {
    entry = await readL2Cache(env, SNAPSHOT_CACHE_KEY);
    if (entry) {
      setL1Cache(SNAPSHOT_CACHE_KEY, entry);
    }
  }

  if (entry) {
    const ageMs = now - entry.cachedAtMs;
    if (ageMs < SNAPSHOT_FRESH_MS) {
      return applySecurityHeaders(
        new Response(entry.payloadJson, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...runtimeHeadersForSnapshot(entry.payloadJson, "HIT", false),
          },
        }),
        true,
      );
    }
    if (ageMs < SNAPSHOT_SWR_MS) {
      ctx.waitUntil(refreshSnapshotAndStore(env));
      return applySecurityHeaders(
        new Response(entry.payloadJson, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...runtimeHeadersForSnapshot(entry.payloadJson, "STALE", false),
          },
        }),
        true,
      );
    }
  }

  const fresh = await refreshSnapshotAndStore(env);
  const extra: Record<string, string> = {
    "X-Edge-Cache": "MISS",
    "X-Demo-Runtime": fresh.runtime,
  };
  if (fresh.reason) {
    extra["X-Fallback-Reason"] = fresh.reason;
  }
  return applySecurityHeaders(
    new Response(fresh.bodyText, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...extra,
      },
    }),
    true,
  );
}

async function isStructuredAppErrorJson(resp: Response): Promise<boolean> {
  const ct = (resp.headers.get("Content-Type") ?? "").toLowerCase();
  if (!ct.includes("application/json")) {
    await resp.body?.cancel().catch(() => {});
    return false;
  }
  const bodyText = await resp.text();
  try {
    const parsed = JSON.parse(bodyText) as Record<string, unknown> | null;
    return (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      (("error" in parsed && Boolean(parsed.error)) ||
        ("error_code" in parsed && Boolean(parsed.error_code)))
    );
  } catch {
    return false;
  }
}

async function probeLiveKitIfConfigured(env: EdgeEnv): Promise<{
  ok: boolean;
  failFastStatus?: number;
}> {
  const healthUrl = env.LIVEKIT_HEALTHCHECK_URL?.trim();
  if (!healthUrl) {
    return { ok: true };
  }
  try {
    const resp = await fetch(healthUrl, {
      method: "GET",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (resp.status === 402 || resp.status === 404) {
      await resp.body?.cancel().catch(() => {});
      return { ok: false, failFastStatus: resp.status };
    }
    if (resp.status === 403) {
      const isAppError = await isStructuredAppErrorJson(resp);
      return isAppError ? { ok: false } : { ok: false, failFastStatus: 403 };
    }
    await resp.body?.cancel().catch(() => {});
    return { ok: resp.ok };
  } catch {
    return { ok: false };
  }
}

function loopbackFallbackResponse(
  reason: FallbackReason,
  room: string,
  identity: string,
  extra?: Record<string, unknown>,
): Response {
  return apiJson(
    {
      mode: "browser-loopback",
      runtime: "edge-fallback",
      fallback_reason: reason,
      ttl: HARD_SESSION_TTL_SECONDS,
      room,
      identity,
      url: null,
      token: null,
      ...extra,
    },
    200,
    {
      "X-Demo-Runtime": "edge-fallback",
      "X-Fallback-Reason": reason,
    },
  );
}

async function handleRtcToken(request: Request, env: EdgeEnv): Promise<Response> {
  let rawBody = "";
  try {
    rawBody = await readStreamWithCap(request.body, MAX_TOKEN_BODY_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return apiJson({ error: "payload_too_large", max_bytes: MAX_TOKEN_BODY_BYTES }, 413);
    }
    return apiJson({ error: "invalid_body" }, 400);
  }

  let parsed: { room?: unknown; identity?: unknown } = {};
  if (rawBody.trim()) {
    try {
      parsed = JSON.parse(rawBody) as { room?: unknown; identity?: unknown };
    } catch {
      return apiJson({ error: "invalid_json" }, 400);
    }
  }

  const room = sanitizeIdentifier(parsed.room, "turnbench");
  const identity = sanitizeIdentifier(parsed.identity, "peer");
  const ip = getClientIp(request);

  // 1. Shared FALLBACK_KV force-fallback check
  if (await isKvForcedFallback(env)) {
    return loopbackFallbackResponse("kv-force", room, identity);
  }

  // 2. LiveKit secret availability check
  if (!isLiveKitConfigured(env)) {
    return loopbackFallbackResponse("livekit-unconfigured", room, identity);
  }

  // 3. Edge isolate rate limit RL_IP (burst protection)
  try {
    const rl = await env.RL_IP.limit({ key: `rtc:${ip}` });
    if (!rl.success) {
      return loopbackFallbackResponse("ip-rate-limit", room, identity);
    }
  } catch {
    // Continue to authoritative GlobalGateDO check
  }

  // 4. Authoritative GlobalGateDO check: 3 sessions/hr/IP (3600s) + 25/UTC-day + billing_state
  const stub = getGlobalGateStub(env);
  const gateResp = await stub.fetch("https://gate/session-gate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ip }),
  });
  const gate = (await gateResp.json()) as {
    allowed: boolean;
    reason?: FallbackReason;
    ip_hourly_count?: number;
    ip_hourly_limit?: number;
    daily_count?: number;
    daily_limit?: number;
    utc_date?: string;
  };

  if (!gate.allowed) {
    return loopbackFallbackResponse(gate.reason ?? "daily-session-cap", room, identity, {
      quotas: {
        ip_hourly_count: gate.ip_hourly_count ?? 0,
        ip_hourly_limit: gate.ip_hourly_limit ?? DEFAULT_IP_HOURLY_SESSION_QUOTA,
        daily_count: gate.daily_count ?? 0,
        daily_limit: gate.daily_limit ?? DEFAULT_DAILY_SESSION_QUOTA,
        utc_date: gate.utc_date,
      },
    });
  }

  // 5. Optional LiveKit health probe 402/403/404 fail-fast
  const probe = await probeLiveKitIfConfigured(env);
  if (!probe.ok && probe.failFastStatus) {
    await stub.fetch("https://gate/billing-pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: probe.failFastStatus,
        reason: "billing-paused-403",
      }),
    });
    l1SnapshotCache.delete(SNAPSHOT_CACHE_KEY);
    return loopbackFallbackResponse("billing-paused-403", room, identity, {
      upstream_status: probe.failFastStatus,
    });
  }

  // 6. Mint LiveKit HMAC-SHA256 JWT with hard ttl: 45
  const minted = await mintLiveKitToken({
    apiKey: env.LIVEKIT_API_KEY!,
    apiSecret: env.LIVEKIT_API_SECRET!,
    room,
    identity,
    requestedTtlSec: HARD_SESSION_TTL_SECONDS,
  });

  // Invalidate cached snapshot so daily_sessions_used updates on next load
  l1SnapshotCache.delete(SNAPSHOT_CACHE_KEY);

  return apiJson(
    {
      mode: "livekit-sfu",
      runtime: "live-origin",
      fallback_reason: null,
      token: minted.token,
      url: env.LIVEKIT_URL!,
      room,
      identity,
      ttl: minted.ttlSeconds,
      expires_at_ms: minted.claims.exp * 1000,
      quotas: {
        ip_hourly_count: gate.ip_hourly_count ?? 1,
        ip_hourly_limit: gate.ip_hourly_limit ?? DEFAULT_IP_HOURLY_SESSION_QUOTA,
        daily_count: gate.daily_count ?? 1,
        daily_limit: gate.daily_limit ?? DEFAULT_DAILY_SESSION_QUOTA,
        utc_date: gate.utc_date,
      },
    },
    200,
    {
      "X-Demo-Runtime": "live-origin",
    },
  );
}

const TURNBENCH_ROUTE_METHODS: Readonly<Record<string, readonly string[]>> = {
  "/healthz": ["GET", "HEAD"],
  "/api/snapshot": ["GET", "HEAD"],
  "/api/rtc/token": ["POST"],
};

async function stripBodyIfHead(method: string, response: Response): Promise<Response> {
  if (method !== "HEAD" || response.body === null) {
    return response;
  }
  await response.body.cancel().catch(() => {});
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

export default {
  async fetch(
    request: Request,
    env: EdgeEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/healthz" || url.pathname.startsWith("/api/")) {
      const allowedMethods = TURNBENCH_ROUTE_METHODS[url.pathname];
      if (!allowedMethods) {
        return stripBodyIfHead(request.method, apiJson({ error: "not_found" }, 404));
      }
      if (!allowedMethods.includes(request.method)) {
        return stripBodyIfHead(
          request.method,
          apiJson({ error: "method_not_allowed" }, 405, {
            Allow: allowedMethods.join(", "),
          }),
        );
      }

      const isGetOrHead = request.method === "GET" || request.method === "HEAD";

      if (isGetOrHead && url.pathname === "/healthz") {
        return stripBodyIfHead(
          request.method,
          apiJson(
            {
              status: "ok",
              service: "turnbench-rtc-edge",
              session_ttl_seconds: HARD_SESSION_TTL_SECONDS,
            },
            200,
            { "X-Demo-Runtime": "live-origin" },
          ),
        );
      }

      if (isGetOrHead && url.pathname === "/api/snapshot") {
        return stripBodyIfHead(request.method, await handleSnapshot(request, env, ctx));
      }

      if (request.method === "POST" && url.pathname === "/api/rtc/token") {
        return handleRtcToken(request, env);
      }
    }

    const assetResp = await env.ASSETS.fetch(request);
    return stripBodyIfHead(request.method, applySecurityHeaders(assetResp, false));
  },
};

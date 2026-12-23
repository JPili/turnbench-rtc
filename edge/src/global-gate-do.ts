import { DurableObject } from "cloudflare:workers";

export interface EdgeEnv {
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
  LIVEKIT_URL?: string;
  LIVEKIT_HEALTHCHECK_URL?: string;
  DAILY_SESSION_QUOTA?: string;
  IP_HOURLY_SESSION_QUOTA?: string;
  SESSION_TTL_SECONDS?: string;
  ASSETS: Fetcher;
  RL_IP: RateLimit;
  RL_READ_IP?: RateLimit;
  FALLBACK_KV?: KVNamespace;
  GLOBAL_GATE: DurableObjectNamespace<GlobalGateDO>;
}

export const DEFAULT_DAILY_SESSION_QUOTA = 25;
export const DEFAULT_IP_HOURLY_SESSION_QUOTA = 3;
export const IP_HOURLY_WINDOW_MS = 3_600_000; // 3600s
export const READ_IP_LIMIT = 60;
export const READ_IP_WINDOW_MS = 60_000;
export const BILLING_PAUSE_COOLDOWN_MS = 60_000;
const MAX_CACHE_ENTRIES = 64;
const MAX_IP_WINDOW_ROWS = 4_096;

interface IpSessionRow {
  ip: string;
  window_start_ms: number;
  count: number;
}

interface DailySessionRow {
  utc_date: string;
  count: number;
}

interface ReadRateRow {
  window_start_ms: number;
  count: number;
}

interface BillingStateRow {
  paused: number;
  last_status: number;
  cooldown_until_ms: number;
  reason: string;
}

interface SnapshotCacheRow {
  cache_key: string;
  cached_at_ms: number;
  payload_json: string;
  etag: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function currentUtcDate(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

export class GlobalGateDO extends DurableObject<EdgeEnv> {
  private readonly sql: SqlStorage;
  private schemaReady = false;

  constructor(ctx: DurableObjectState, env: EdgeEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;

    ctx.blockConcurrencyWhile(async () => {
      this.ensureSchema();
    });
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS ip_session_window (
        ip TEXT PRIMARY KEY,
        window_start_ms INTEGER NOT NULL,
        count INTEGER NOT NULL
      );
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS daily_session_quota (
        utc_date TEXT PRIMARY KEY,
        count INTEGER NOT NULL
      );
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS read_rate_window (
        ip TEXT PRIMARY KEY,
        window_start_ms INTEGER NOT NULL,
        count INTEGER NOT NULL
      );
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS snapshot_cache (
        cache_key TEXT PRIMARY KEY,
        cached_at_ms INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        etag TEXT NOT NULL
      );
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS billing_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        paused INTEGER NOT NULL,
        last_status INTEGER NOT NULL,
        cooldown_until_ms INTEGER NOT NULL,
        reason TEXT NOT NULL
      );
    `);
    this.schemaReady = true;
  }

  override async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/session-gate") {
      return this.handleSessionGate(request);
    }

    if (request.method === "GET" && url.pathname === "/status") {
      return this.handleStatus();
    }

    if (request.method === "GET" && url.pathname === "/cache") {
      return this.handleCacheGet(url);
    }

    if (request.method === "PUT" && url.pathname === "/cache") {
      return this.handleCachePut(request);
    }

    if (request.method === "DELETE" && url.pathname === "/cache") {
      return this.handleCacheDelete(url);
    }

    if (request.method === "POST" && url.pathname === "/billing-pause") {
      return this.handleBillingPause(request);
    }

    if (request.method === "POST" && url.pathname === "/read-limit") {
      return this.handleReadLimit(request);
    }

    return jsonResponse({ error: "not_found" }, 404);
  }

  private getBillingState(now: number): {
    paused: boolean;
    last_status: number;
    cooldown_until_ms: number;
    reason: string;
  } {
    const rows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT paused, last_status, cooldown_until_ms, reason FROM billing_state WHERE id = 1",
      )
      .toArray();
    const row = rows[0] as unknown as BillingStateRow | undefined;
    if (!row) {
      return {
        paused: false,
        last_status: 200,
        cooldown_until_ms: 0,
        reason: "",
      };
    }
    const paused = row.paused === 1 && row.cooldown_until_ms > now;
    return {
      paused,
      last_status: Number(row.last_status ?? 200),
      cooldown_until_ms: Number(row.cooldown_until_ms ?? 0),
      reason: String(row.reason ?? ""),
    };
  }

  private async handleSessionGate(request: Request): Promise<Response> {
    const now = Date.now();
    let body: { ip?: string } = {};
    try {
      body = (await request.json()) as { ip?: string };
    } catch {
      body = {};
    }
    const ip = (body.ip ?? "127.0.0.1").trim().slice(0, 128) || "127.0.0.1";

    const billing = this.getBillingState(now);
    const dailyLimit = parsePositiveInt(
      this.env.DAILY_SESSION_QUOTA,
      DEFAULT_DAILY_SESSION_QUOTA,
    );
    const ipHourlyLimit = parsePositiveInt(
      this.env.IP_HOURLY_SESSION_QUOTA,
      DEFAULT_IP_HOURLY_SESSION_QUOTA,
    );
    const utcDate = currentUtcDate(now);

    if (billing.paused) {
      const counts = this.readCurrentCounts(ip, utcDate, now);
      return jsonResponse(
        {
          allowed: false,
          reason: "billing-paused-403",
          ...counts,
          ip_hourly_limit: ipHourlyLimit,
          daily_limit: dailyLimit,
          utc_date: utcDate,
        },
        200,
      );
    }

    // Prune expired hourly IP rows to keep SQLite state bounded
    this.sql.exec(
      "DELETE FROM ip_session_window WHERE ? - window_start_ms >= ?",
      now,
      IP_HOURLY_WINDOW_MS,
    );
    this.sql.exec("DELETE FROM daily_session_quota WHERE utc_date < ?", utcDate);

    // Check per-IP 3600s session quota (3/hr/IP)
    const ipRows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT ip, window_start_ms, count FROM ip_session_window WHERE ip = ?",
        ip,
      )
      .toArray();
    const ipRow = ipRows[0] as unknown as IpSessionRow | undefined;
    const ipCount =
      ipRow && now - Number(ipRow.window_start_ms) < IP_HOURLY_WINDOW_MS
        ? Number(ipRow.count)
        : 0;

    const dailyRows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT utc_date, count FROM daily_session_quota WHERE utc_date = ?",
        utcDate,
      )
      .toArray();
    const dailyRow = dailyRows[0] as unknown as DailySessionRow | undefined;
    const dailyCount = dailyRow ? Number(dailyRow.count) : 0;

    if (ipCount >= ipHourlyLimit) {
      return jsonResponse(
        {
          allowed: false,
          reason: "ip-hourly-cap",
          ip_hourly_count: ipCount,
          ip_hourly_limit: ipHourlyLimit,
          daily_count: dailyCount,
          daily_limit: dailyLimit,
          utc_date: utcDate,
        },
        200,
      );
    }

    if (dailyCount >= dailyLimit) {
      return jsonResponse(
        {
          allowed: false,
          reason: "daily-session-cap",
          ip_hourly_count: ipCount,
          ip_hourly_limit: ipHourlyLimit,
          daily_count: dailyCount,
          daily_limit: dailyLimit,
          utc_date: utcDate,
        },
        200,
      );
    }

    // Evict oldest IP window rows if table grows beyond cap
    const countRows = this.sql
      .exec<Record<string, SqlStorageValue>>("SELECT COUNT(*) AS total FROM ip_session_window")
      .toArray();
    const totalIpRows = Number((countRows[0] as { total?: number } | undefined)?.total ?? 0);
    if (totalIpRows >= MAX_IP_WINDOW_ROWS && !ipRow) {
      this.sql.exec(
        "DELETE FROM ip_session_window WHERE ip IN (SELECT ip FROM ip_session_window ORDER BY window_start_ms ASC LIMIT 64)",
      );
    }

    const nextIpCount = ipCount + 1;
    const nextWindowStart =
      ipRow && now - Number(ipRow.window_start_ms) < IP_HOURLY_WINDOW_MS
        ? Number(ipRow.window_start_ms)
        : now;
    this.sql.exec(
      `INSERT INTO ip_session_window (ip, window_start_ms, count)
       VALUES (?, ?, ?)
       ON CONFLICT(ip) DO UPDATE SET
         window_start_ms = excluded.window_start_ms,
         count = excluded.count`,
      ip,
      nextWindowStart,
      nextIpCount,
    );

    const nextDailyCount = dailyCount + 1;
    this.sql.exec(
      `INSERT INTO daily_session_quota (utc_date, count)
       VALUES (?, ?)
       ON CONFLICT(utc_date) DO UPDATE SET count = excluded.count`,
      utcDate,
      nextDailyCount,
    );

    return jsonResponse(
      {
        allowed: true,
        ip_hourly_count: nextIpCount,
        ip_hourly_limit: ipHourlyLimit,
        daily_count: nextDailyCount,
        daily_limit: dailyLimit,
        utc_date: utcDate,
      },
      200,
    );
  }

  private readCurrentCounts(
    ip: string,
    utcDate: string,
    now: number,
  ): { ip_hourly_count: number; daily_count: number } {
    const ipRows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT window_start_ms, count FROM ip_session_window WHERE ip = ?",
        ip,
      )
      .toArray();
    const ipRow = ipRows[0] as unknown as { window_start_ms: number; count: number } | undefined;
    const ipCount =
      ipRow && now - Number(ipRow.window_start_ms) < IP_HOURLY_WINDOW_MS
        ? Number(ipRow.count)
        : 0;

    const dailyRows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT count FROM daily_session_quota WHERE utc_date = ?",
        utcDate,
      )
      .toArray();
    const dailyCount = Number(
      (dailyRows[0] as unknown as { count: number } | undefined)?.count ?? 0,
    );

    return { ip_hourly_count: ipCount, daily_count: dailyCount };
  }

  private handleStatus(): Response {
    const now = Date.now();
    const utcDate = currentUtcDate(now);
    const dailyLimit = parsePositiveInt(
      this.env.DAILY_SESSION_QUOTA,
      DEFAULT_DAILY_SESSION_QUOTA,
    );
    const ipHourlyLimit = parsePositiveInt(
      this.env.IP_HOURLY_SESSION_QUOTA,
      DEFAULT_IP_HOURLY_SESSION_QUOTA,
    );

    const dailyRows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT count FROM daily_session_quota WHERE utc_date = ?",
        utcDate,
      )
      .toArray();
    const dailyCount = Number(
      (dailyRows[0] as unknown as { count: number } | undefined)?.count ?? 0,
    );
    const billing = this.getBillingState(now);

    return jsonResponse(
      {
        utc_date: utcDate,
        daily_sessions_used: dailyCount,
        daily_session_limit: dailyLimit,
        ip_hourly_session_limit: ipHourlyLimit,
        billing_paused: billing.paused,
        billing_reason: billing.reason || null,
        billing_last_status: billing.last_status,
        billing_cooldown_until_ms: billing.cooldown_until_ms,
      },
      200,
    );
  }

  private handleCacheGet(url: URL): Response {
    const key = url.searchParams.get("key") ?? "";
    if (!key) {
      return jsonResponse({ hit: false }, 200);
    }
    const rows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT cache_key, cached_at_ms, payload_json, etag FROM snapshot_cache WHERE cache_key = ?",
        key,
      )
      .toArray();
    const row = rows[0] as unknown as SnapshotCacheRow | undefined;
    if (!row) {
      return jsonResponse({ hit: false }, 200);
    }
    return jsonResponse(
      {
        hit: true,
        key: row.cache_key,
        cached_at_ms: Number(row.cached_at_ms),
        payload_json: row.payload_json,
        etag: row.etag,
      },
      200,
    );
  }

  private async handleCachePut(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      key: string;
      cached_at_ms: number;
      payload_json: string;
      etag: string;
    };
    if (!body.key || typeof body.payload_json !== "string") {
      return jsonResponse({ error: "invalid_cache_entry" }, 400);
    }
    this.sql.exec(
      `INSERT INTO snapshot_cache (cache_key, cached_at_ms, payload_json, etag)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         cached_at_ms = excluded.cached_at_ms,
         payload_json = excluded.payload_json,
         etag = excluded.etag`,
      body.key,
      body.cached_at_ms,
      body.payload_json,
      body.etag ?? "",
    );

    const countRows = this.sql
      .exec<Record<string, SqlStorageValue>>("SELECT COUNT(*) AS total FROM snapshot_cache")
      .toArray();
    const total = Number((countRows[0] as { total?: number } | undefined)?.total ?? 0);
    if (total > MAX_CACHE_ENTRIES) {
      this.sql.exec(
        "DELETE FROM snapshot_cache WHERE cache_key IN (SELECT cache_key FROM snapshot_cache ORDER BY cached_at_ms ASC LIMIT ?)",
        total - MAX_CACHE_ENTRIES,
      );
    }
    return jsonResponse({ ok: true }, 200);
  }

  private handleCacheDelete(url: URL): Response {
    const key = url.searchParams.get("key") ?? "";
    if (key) {
      this.sql.exec("DELETE FROM snapshot_cache WHERE cache_key = ?", key);
    }
    return jsonResponse({ ok: true }, 200);
  }

  private async handleBillingPause(request: Request): Promise<Response> {
    let body: { status?: number; reason?: string } = {};
    try {
      body = (await request.json()) as { status?: number; reason?: string };
    } catch {
      body = {};
    }
    const status = Number(body.status ?? 403);
    const reason = (body.reason ?? "billing-paused-403").slice(0, 64);
    const now = Date.now();
    const cooldownUntil = now + BILLING_PAUSE_COOLDOWN_MS;
    this.sql.exec(
      `INSERT INTO billing_state (id, paused, last_status, cooldown_until_ms, reason)
       VALUES (1, 1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         paused = 1,
         last_status = excluded.last_status,
         cooldown_until_ms = excluded.cooldown_until_ms,
         reason = excluded.reason`,
      status,
      cooldownUntil,
      reason,
    );
    return jsonResponse(
      {
        paused: true,
        last_status: status,
        cooldown_until_ms: cooldownUntil,
        reason,
      },
      200,
    );
  }

  private async handleReadLimit(request: Request): Promise<Response> {
    let body: { ip?: string } = {};
    try {
      body = (await request.json()) as { ip?: string };
    } catch {
      body = {};
    }
    const ip = (body.ip ?? "127.0.0.1").trim().slice(0, 128) || "127.0.0.1";
    const now = Date.now();

    const rows = this.sql
      .exec<Record<string, SqlStorageValue>>(
        "SELECT window_start_ms, count FROM read_rate_window WHERE ip = ?",
        ip,
      )
      .toArray();
    const row = rows[0] as unknown as ReadRateRow | undefined;

    if (!row || now - Number(row.window_start_ms) >= READ_IP_WINDOW_MS) {
      this.sql.exec(
        `INSERT INTO read_rate_window (ip, window_start_ms, count)
         VALUES (?, ?, 1)
         ON CONFLICT(ip) DO UPDATE SET window_start_ms = excluded.window_start_ms, count = 1`,
        ip,
        now,
      );
      return jsonResponse({ allowed: true, count: 1, limit: READ_IP_LIMIT }, 200);
    }

    if (Number(row.count) >= READ_IP_LIMIT) {
      const retryAfter = Math.max(
        1,
        Math.ceil((Number(row.window_start_ms) + READ_IP_WINDOW_MS - now) / 1000),
      );
      return jsonResponse(
        {
          allowed: false,
          count: Number(row.count),
          limit: READ_IP_LIMIT,
          retry_after: retryAfter,
        },
        429,
      );
    }

    const nextCount = Number(row.count) + 1;
    this.sql.exec("UPDATE read_rate_window SET count = ? WHERE ip = ?", nextCount, ip);
    return jsonResponse({ allowed: true, count: nextCount, limit: READ_IP_LIMIT }, 200);
  }
}

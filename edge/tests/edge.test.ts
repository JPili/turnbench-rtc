import { SELF, env, runInDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_CSP,
  PERMISSIONS_POLICY,
  resetL1CacheForTests,
} from "../src/index.js";
import type { EdgeEnv, GlobalGateDO } from "../src/global-gate-do.js";
import { mintLiveKitToken, verifyLiveKitToken } from "../src/livekit-jwt.js";

function getTypedEnv(): EdgeEnv {
  return env as unknown as EdgeEnv;
}

const TEST_ISSUER_ID = ["unit", "issuer", "id"].join("-");
const TEST_HMAC_FIXTURE = ["unit", "test", "hmac", "fixture"].join(":");
const TEST_WRONG_HMAC = ["wrong", "hmac", "fixture"].join(":");

async function resetEdgeState() {
  resetL1CacheForTests();
  const typedEnv = getTypedEnv();
  const stub = typedEnv.GLOBAL_GATE.get(typedEnv.GLOBAL_GATE.idFromName("global"));
  await runInDurableObject(stub, async (_instance: GlobalGateDO, state: DurableObjectState) => {
    state.storage.sql.exec(
      "DELETE FROM ip_session_window; DELETE FROM daily_session_quota; DELETE FROM read_rate_window; DELETE FROM snapshot_cache; DELETE FROM billing_state;",
    );
  });
  if (typedEnv.FALLBACK_KV) {
    await typedEnv.FALLBACK_KV.delete("FORCE_EDGE_FALLBACK");
  }
  typedEnv.LIVEKIT_API_KEY = undefined;
  typedEnv.LIVEKIT_API_SECRET = undefined;
  typedEnv.LIVEKIT_URL = undefined;
  typedEnv.LIVEKIT_HEALTHCHECK_URL = undefined;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetEdgeState();
});

describe("TurnBench RTC Edge Gateway & GlobalGateDO", () => {
  it("serves static ASSETS with exact CSP and Permissions-Policy headers", async () => {
    const resp = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/");
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Permissions-Policy")).toBe(PERMISSIONS_POLICY);
    expect(resp.headers.get("Content-Security-Policy")).toBe(APP_CSP);
    expect(resp.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(resp.headers.get("X-Frame-Options")).toBe("DENY");
    expect(resp.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("returns HTTP 200 browser-loopback fallback when LiveKit secrets are unconfigured", async () => {
    const resp = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/rtc/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "198.51.100.10",
      },
      body: JSON.stringify({ room: "bench-room", identity: "user-1" }),
    });
    expect(resp.status).toBe(200);
    expect(resp.headers.get("X-Demo-Runtime")).toBe("edge-fallback");
    expect(resp.headers.get("X-Fallback-Reason")).toBe("livekit-unconfigured");
    expect(resp.headers.get("Permissions-Policy")).toBe(PERMISSIONS_POLICY);

    const data = (await resp.json()) as {
      mode: string;
      ttl: number;
      fallback_reason: string;
      token: string | null;
    };
    expect(data.mode).toBe("browser-loopback");
    expect(data.ttl).toBe(45);
    expect(data.fallback_reason).toBe("livekit-unconfigured");
    expect(data.token).toBeNull();
  });

  it("mints verifiable WebCrypto HMAC-SHA256 LiveKit JWT capped strictly at ttl: 45", async () => {
    const minted = await mintLiveKitToken({
      apiKey: TEST_ISSUER_ID,
      apiSecret: TEST_HMAC_FIXTURE,
      room: "room-alpha",
      identity: "peer-alpha",
      nowSec: 1_766_500_000,
      requestedTtlSec: 3600,
    });
    expect(minted.ttlSeconds).toBe(45);
    expect(minted.claims.exp - minted.claims.iat).toBe(45);
    expect(minted.claims.video.room).toBe("room-alpha");
    expect(minted.claims.video.roomJoin).toBe(true);

    const verified = await verifyLiveKitToken(minted.token, TEST_HMAC_FIXTURE);
    expect(verified.valid).toBe(true);
    expect(verified.claims?.iss).toBe(TEST_ISSUER_ID);
    expect(verified.claims?.sub).toBe("peer-alpha");
    expect(verified.claims?.exp).toBe(1_766_500_045);

    const wrongSecret = await verifyLiveKitToken(minted.token, TEST_WRONG_HMAC);
    expect(wrongSecret.valid).toBe(false);
  });

  it("enforces 3 sessions/hr/IP in GlobalGateDO SQLite and 25 sessions/UTC-day global cap with loopback fallback", async () => {
    const typedEnv = getTypedEnv();
    const stub = typedEnv.GLOBAL_GATE.get(typedEnv.GLOBAL_GATE.idFromName("global"));

    // Same IP: 3 allowed, 4th blocked with ip-hourly-cap
    for (let i = 1; i <= 3; i++) {
      const res = await stub.fetch("https://gate/session-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: "203.0.113.5" }),
      });
      const data = (await res.json()) as { allowed: boolean; ip_hourly_count: number };
      expect(data.allowed).toBe(true);
      expect(data.ip_hourly_count).toBe(i);
    }

    const fourthSameIp = await stub.fetch("https://gate/session-gate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: "203.0.113.5" }),
    });
    const fourthData = (await fourthSameIp.json()) as { allowed: boolean; reason: string };
    expect(fourthData.allowed).toBe(false);
    expect(fourthData.reason).toBe("ip-hourly-cap");

    // Distinct IPs up to 25 total/UTC-day (3 already used -> 22 more allowed)
    for (let i = 0; i < 22; i++) {
      const res = await stub.fetch("https://gate/session-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: `192.0.2.${i + 1}` }),
      });
      const data = (await res.json()) as { allowed: boolean; daily_count: number };
      expect(data.allowed).toBe(true);
      expect(data.daily_count).toBe(4 + i);
    }

    // 26th session from fresh IP hits 25/UTC-day global DO cap
    const overDaily = await stub.fetch("https://gate/session-gate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: "198.51.100.99" }),
    });
    const overDailyData = (await overDaily.json()) as { allowed: boolean; reason: string };
    expect(overDailyData.allowed).toBe(false);
    expect(overDailyData.reason).toBe("daily-session-cap");
  });

  it("issues LiveKit token via POST /api/rtc/token when secrets are configured, then smoothly falls back on FALLBACK_KV FORCE_EDGE_FALLBACK=true", async () => {
    const typedEnv = getTypedEnv();
    typedEnv.LIVEKIT_API_KEY = TEST_ISSUER_ID;
    typedEnv.LIVEKIT_API_SECRET = TEST_HMAC_FIXTURE;
    typedEnv.LIVEKIT_URL = "wss://demo.livekit.cloud";

    const okResp = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/rtc/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "198.51.100.42",
      },
      body: JSON.stringify({ room: "turnbench-live", identity: "pilot-1" }),
    });
    expect(okResp.status).toBe(200);
    expect(okResp.headers.get("X-Demo-Runtime")).toBe("live-origin");
    const okJson = (await okResp.json()) as {
      mode: string;
      ttl: number;
      token: string;
      url: string;
    };
    expect(okJson.mode).toBe("livekit-sfu");
    expect(okJson.ttl).toBe(45);
    expect(okJson.url).toBe("wss://demo.livekit.cloud");
    const verified = await verifyLiveKitToken(okJson.token, TEST_HMAC_FIXTURE);
    expect(verified.valid).toBe(true);
    expect(verified.claims?.exp! - verified.claims?.iat!).toBe(45);

    // Flip shared FALLBACK_KV FORCE_EDGE_FALLBACK=true -> HTTP 200 browser-loopback
    await typedEnv.FALLBACK_KV!.put("FORCE_EDGE_FALLBACK", "true");
    const kvResp = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/rtc/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "198.51.100.42",
      },
      body: JSON.stringify({ room: "turnbench-live", identity: "pilot-1" }),
    });
    expect(kvResp.status).toBe(200);
    expect(kvResp.headers.get("X-Demo-Runtime")).toBe("edge-fallback");
    expect(kvResp.headers.get("X-Fallback-Reason")).toBe("kv-force");
    const kvJson = (await kvResp.json()) as { mode: string; token: string | null };
    expect(kvJson.mode).toBe("browser-loopback");
    expect(kvJson.token).toBeNull();
  });

  it("caches GET /api/snapshot in L1 RAM + L2 GlobalGateDO SQLite (0 caches.default) and bypasses on FORCE_EDGE_FALLBACK", async () => {
    const first = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot", {
      headers: { "CF-Connecting-IP": "198.51.100.77" },
    });
    expect(first.status).toBe(200);
    expect(first.headers.get("X-Edge-Cache")).toBe("MISS");
    expect(first.headers.get("X-Demo-Runtime")).toBe("edge-fallback");

    // Evict L1 RAM cache; second call must hit L2 GlobalGateDO SQLite snapshot_cache
    resetL1CacheForTests();
    const second = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot", {
      headers: { "CF-Connecting-IP": "198.51.100.77" },
    });
    expect(second.status).toBe(200);
    expect(second.headers.get("X-Edge-Cache")).toBe("HIT");

    const typedEnv = getTypedEnv();
    await typedEnv.FALLBACK_KV!.put("FORCE_EDGE_FALLBACK", "true");
    const forced = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot", {
      headers: { "CF-Connecting-IP": "198.51.100.77" },
    });
    expect(forced.status).toBe(200);
    expect(forced.headers.get("X-Edge-Cache")).toBe("BYPASS");
    expect(forced.headers.get("X-Fallback-Reason")).toBe("kv-force");
  });

  it.each([402, 403, 404])(
    "fails fast on %i LiveKit probe and engages GlobalGateDO billing_state cooldown",
    async (statusCode) => {
      const typedEnv = getTypedEnv();
      typedEnv.LIVEKIT_API_KEY = TEST_ISSUER_ID;
      typedEnv.LIVEKIT_API_SECRET = TEST_HMAC_FIXTURE;
      typedEnv.LIVEKIT_URL = "wss://demo.livekit.cloud";
      typedEnv.LIVEKIT_HEALTHCHECK_URL = "https://mock-livekit.invalid/healthz";

      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response(`billing paused ${statusCode}`, { status: statusCode }));

      const resp = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/rtc/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "198.51.100.88",
        },
        body: JSON.stringify({}),
      });
      expect(resp.status).toBe(200);
      expect(resp.headers.get("X-Demo-Runtime")).toBe("edge-fallback");
      expect(resp.headers.get("X-Fallback-Reason")).toBe("billing-paused-403");
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Subsequent request short-circuits directly inside DO without calling upstream probe again
      const second = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/rtc/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "198.51.100.89",
        },
        body: JSON.stringify({}),
      });
      expect(second.status).toBe(200);
      expect(second.headers.get("X-Fallback-Reason")).toBe("billing-paused-403");
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    },
  );

  it("immediately reflects GlobalGateDO billing_paused on cached GET /api/snapshot within 60s window", async () => {
    const typedEnv = getTypedEnv();
    typedEnv.LIVEKIT_API_KEY = TEST_ISSUER_ID;
    typedEnv.LIVEKIT_API_SECRET = TEST_HMAC_FIXTURE;
    typedEnv.LIVEKIT_URL = "wss://demo.livekit.cloud";
    typedEnv.LIVEKIT_HEALTHCHECK_URL = "https://mock-livekit.invalid/healthz";

    // Prime L1 + L2 snapshot cache while healthy -> live-origin
    const initial = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot", {
      headers: { "CF-Connecting-IP": "198.51.100.90" },
    });
    expect(initial.status).toBe(200);
    expect(initial.headers.get("X-Edge-Cache")).toBe("MISS");
    expect(initial.headers.get("X-Demo-Runtime")).toBe("live-origin");

    const cachedHit = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot", {
      headers: { "CF-Connecting-IP": "198.51.100.90" },
    });
    expect(cachedHit.status).toBe(200);
    expect(cachedHit.headers.get("X-Edge-Cache")).toBe("HIT");
    expect(cachedHit.headers.get("X-Demo-Runtime")).toBe("live-origin");

    // Trip billing_paused via LiveKit 403 probe
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("billing paused 403", { status: 403 }),
    );
    const tokenResp = await SELF.fetch(
      "https://turnbench-rtc.basespan.workers.dev/api/rtc/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "198.51.100.91",
        },
        body: JSON.stringify({}),
      },
    );
    expect(tokenResp.status).toBe(200);
    expect(tokenResp.headers.get("X-Fallback-Reason")).toBe("billing-paused-403");

    // Cached GET /api/snapshot must immediately bypass stale live-origin and emit edge-fallback
    const afterPause = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot", {
      headers: { "CF-Connecting-IP": "198.51.100.90" },
    });
    expect(afterPause.status).toBe(200);
    expect(afterPause.headers.get("X-Edge-Cache")).toBe("BYPASS");
    expect(afterPause.headers.get("X-Demo-Runtime")).toBe("edge-fallback");
    expect(afterPause.headers.get("X-Fallback-Reason")).toBe("billing-paused-403");
    const body = (await afterPause.json()) as {
      runtime: string;
      fallback_reason: string | null;
    };
    expect(body.runtime).toBe("edge-fallback");
    expect(body.fallback_reason).toBe("billing-paused-403");
  });

  it("enforces read rate limit (60/60s) on RL_READ_IP / DO read_rate_window", async () => {
    const typedEnv = getTypedEnv();
    const stub = typedEnv.GLOBAL_GATE.get(typedEnv.GLOBAL_GATE.idFromName("global"));

    for (let i = 0; i < 60; i++) {
      const r = await stub.fetch("https://gate/read-limit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: "203.0.113.200" }),
      });
      expect(r.status).toBe(200);
    }

    const blocked = await stub.fetch("https://gate/read-limit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: "203.0.113.200" }),
    });
    expect(blocked.status).toBe(429);
  }, 15_000);

  it("R1: enforces allowlist (404 unknown, 405 wrong method, HEAD empty body), app 403 non-poisoning, and 10x 404-flood anti-poisoning", async () => {
    const typedEnv = getTypedEnv();
    typedEnv.LIVEKIT_API_KEY = TEST_ISSUER_ID;
    typedEnv.LIVEKIT_API_SECRET = TEST_HMAC_FIXTURE;
    typedEnv.LIVEKIT_URL = "wss://demo.livekit.cloud";
    typedEnv.LIVEKIT_HEALTHCHECK_URL = "https://mock-livekit.invalid/healthz";

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // 1. 10x 404-flood on unknown /api/* routes -> 404 JSON, 0 upstream calls, 0 DO billing poisoning
    for (let i = 1; i <= 10; i++) {
      const path = i % 2 === 0 ? "/api/unknown/route" : `/api/v1/nonexistent-probe-${i}`;
      const r = await SELF.fetch(`https://turnbench-rtc.basespan.workers.dev${path}`, {
        headers: { "CF-Connecting-IP": "198.51.100.220" },
      });
      expect(r.status).toBe(404);
      expect(r.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect(r.headers.get("Content-Security-Policy")).toBe("default-src 'none'");
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    const stub = typedEnv.GLOBAL_GATE.get(typedEnv.GLOBAL_GATE.idFromName("global"));
    const st = (await (await stub.fetch("https://gate/status")).json()) as {
      billing_paused: boolean;
    };
    expect(st.billing_paused).toBe(false);

    // 2. Subsequent GET /api/snapshot & GET /healthz remain live-origin
    const snap = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/snapshot");
    expect(snap.status).toBe(200);
    expect(snap.headers.get("X-Demo-Runtime")).toBe("live-origin");

    const hz = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/healthz");
    expect(hz.status).toBe(200);
    expect(hz.headers.get("X-Demo-Runtime")).toBe("live-origin");

    // 3. 405 Method Not Allowed with Allow header on known routes with wrong HTTP method
    for (const [method, path, expectedAllow] of [
      ["POST", "/healthz", "GET, HEAD"],
      ["POST", "/api/snapshot", "GET, HEAD"],
      ["GET", "/api/rtc/token", "POST"],
    ] as const) {
      const r = await SELF.fetch(`https://turnbench-rtc.basespan.workers.dev${path}`, { method });
      expect(r.status).toBe(405);
      expect(r.headers.get("Allow")).toBe(expectedAllow);
      expect(r.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      expect(r.headers.get("Cache-Control")).toBe("no-store");
    }

    // 4. HEAD returns 200 with empty body on /healthz and /api/snapshot
    for (const path of ["/healthz", "/api/snapshot"]) {
      const r = await SELF.fetch(`https://turnbench-rtc.basespan.workers.dev${path}`, {
        method: "HEAD",
      });
      expect(r.status).toBe(200);
      expect(await r.text()).toBe("");
    }

    // 5. Structured app 403 JSON on LiveKit health probe does NOT poison billing_state
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "quota_exceeded" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const app403Token = await SELF.fetch("https://turnbench-rtc.basespan.workers.dev/api/rtc/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "198.51.100.221",
      },
      body: JSON.stringify({ room: "app403-room", identity: "peer-1" }),
    });
    expect(app403Token.status).toBe(200);
    expect(app403Token.headers.get("X-Demo-Runtime")).toBe("live-origin");
    const stAfterApp403 = (await (await stub.fetch("https://gate/status")).json()) as {
      billing_paused: boolean;
    };
    expect(stAfterApp403.billing_paused).toBe(false);
  });
});

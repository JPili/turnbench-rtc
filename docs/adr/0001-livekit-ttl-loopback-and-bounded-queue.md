# ADR 0001: Ephemeral LiveKit Token Gate (`ttl: 45`), Browser `pc1 <-> pc2` Loopback, and Bounded Frame Queue Telemetry

- **Status:** Accepted
- **Date:** 2026-12-23
- **Scope:** `edge/`, `web/src/`, `web/public/worklets/`, `benchmarks/signed/`

## Context

Demonstrating real-time WebRTC voice transport, `AudioWorklet` barge-in detection, and bounded frame-queue behavior on a `$0/mo` steady-state budget creates two tensions:

1. **Free-tier SFU exhaustion:** LiveKit Cloud Build Free caps monthly usage at `1,000` participant-minutes. Unbounded public room tokens or high-frequency browser polling would exhaust the free-tier quota or expose upstream SFU credentials.
2. **Offline / fallback continuity & honest GPU benchmarks:** Evaluators visiting when LiveKit secrets are unset, quotas are exhausted, or `FALLBACK_KV` `FORCE_EDGE_FALLBACK=true` is enabled still need real WebRTC ICE/DTLS/SRTP and `AudioWorklet` telemetry, without fabricating server-side GPU STT/TTS numbers prior to running `U2a-CRJ`.

## Decision

1. **45-Second Token Gate & `GlobalGateDO` Caps (`edge/`):**
   - `POST /api/rtc/token` mints LiveKit AccessToken JWTs using WebCrypto HMAC-SHA256 with a hard `ttl: 45` seconds (`exp = iat + 45`), matched by a `45.0s` client countdown calling `room.disconnect()` / `pc.close()`.
   - `GlobalGateDO` (`"v1"` SQLite migration) enforces `3` sessions/hour/IP (`3600s` SQLite window alongside `RL_IP`) and `25` sessions/UTC-day globally (`<= 562.5 mins/mo <= 1,000` free cap).
   - `GET /api/snapshot` serves from L1 Worker isolate RAM (`15s` fresh / `60s` SWR) + L2 `GlobalGateDO` SQLite `snapshot_cache` (zero `caches.default` calls), keeping initial page loads within `<= 1.5` requests/session.

2. **Automatic Browser Local `pc1 <-> pc2` Loopback Fallback:**
   - When `FORCE_EDGE_FALLBACK=true` is active, LiveKit credentials are unconfigured, or caps are reached, `POST /api/rtc/token` returns `HTTP 200` with `mode: "browser-loopback"` and `X-Demo-Runtime: edge-fallback`.
   - The Next.js static workbench (`output: "export"`) negotiates a real browser-local `RTCPeerConnection` `pc1 <-> pc2` ICE loopback paired with `public/worklets/barge-in-processor.js` (synthetic 240/480 Hz speech-band tone or optional same-origin `getUserMedia` mic input under `Permissions-Policy: camera=(), microphone=(self), geolocation=()`).

3. **Bounded `maxsize=80 Drop-Oldest` Queue Lab, `go_away` Simulator & Signed `U2a-CRJ` Provenance:**
   - Interactive telemetry lab compares `Unbounded FIFO` against `Bounded maxsize=80 Drop-Oldest` under burst arrivals and consumer stalls, alongside a deterministic `go_away` room-rotation simulator.
   - `VoiceBenchmarkCard.tsx` reads strictly from `benchmarks/signed/` (`Awaiting U2a-CRJ M5 Signed Benchmark Artifact` until an executed SHA-256-signed L4 Cloud Run Job artifact lands).

## Consequences

- **Positive:** Zero `$0` budget overrun risk on LiveKit Free, real browser WebRTC + `AudioWorklet` barge-in instrumentation even offline, and strict CSP compliance (`worker-src 'self' blob:`, `connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud`).
- **Negative:** Local `pc1 <-> pc2` loopback measures in-browser ICE/DTLS/AudioWorklet timing rather than wide-area WAN jitter or multi-participant SFU fan-out, and GPU STT/TTS p50/p95/p99 cards remain in awaiting state until `U2a-CRJ` runs.

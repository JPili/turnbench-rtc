# TurnBench RTC

Real-time WebRTC voice transport, `AudioWorklet` barge-in latency probe, bounded audio-frame queue lab, and LiveKit SFU token-gate workbench (`Apache-2.0`).

## Architecture

TurnBench RTC separates stateless Cloudflare Edge session gating from zero-server-cost browser WebRTC telemetry:

1. **Cloudflare Worker + `GlobalGateDO` (`edge/`):**
   - `POST /api/rtc/token`: Mints LiveKit Cloud AccessToken JWTs using WebCrypto HMAC-SHA256 (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL`) with a hard `ttl: 45` seconds (`exp = iat + 45`).
   - `GlobalGateDO` (`"v1"` SQLite migration): Enforces `3` sessions/hour/IP (`3600s` per-IP SQLite table + `RL_IP` burst limiter), `25` sessions/UTC-day global cap, `RL_READ_IP` (`60/60s`), L1 Worker isolate RAM + L2 DO `snapshot_cache` (zero `caches.default`), and `402/403/404` fail-fast cooldown.
   - `FALLBACK_KV` + Automatic Loopback Fallback: When `FORCE_EDGE_FALLBACK=true`, LiveKit secrets are unconfigured, or session caps are reached, `/api/rtc/token` returns HTTP `200` with `X-Demo-Runtime: edge-fallback` and `mode: "browser-loopback"` so the frontend transitions directly to local `pc1 <-> pc2` WebRTC loopback.
   - `GET /api/snapshot`: Served from L1/L2 edge cache to keep initial session loads within a `<= 1.5` requests/session traffic budget.

2. **Static Next.js 15 Workbench (`web/`, `output: "export"`):**
   - **Browser Local `pc1 <-> pc2` WebRTC Loopback + `AudioWorklet` (`public/worklets/barge-in-processor.js`):** Negotiates a real local `RTCPeerConnection` ICE loopback with synthetic 240/480 Hz speech-band audio or optional `getUserMedia` microphone input, measures DataChannel/ICE RTT, AudioWorklet render-quantum delta, and TTS barge-in interrupt latency, and enforces a 45-second session countdown with automatic disconnect.
   - **Queue Telemetry Lab (`Unbounded FIFO` vs `Bounded maxsize=80 Drop-Oldest`):** Demonstrates tail-latency collapse (`p95`/`p99` frame age) during burst speech arrival and consumer stalls.
   - **LiveKit `go_away` Room-Rotation Simulator:** Models graceful standby room pre-warming, active turn draining, zero-drop cutover, and the 45-second hard TTL kick.
   - **`U2a-CRJ` GPU Benchmark Card:** Reads verified NVIDIA L4 (`23034 MiB` VRAM, execution `u2a-crj-bench-25pjs`) artifacts in `benchmarks/signed/` (`hexgrad/Kokoro-82M` TTS `p50=91.47 ms` / `p95=95.54 ms` / `p99=98.80 ms`, `RTF 0.0126`; `faster-whisper/small.en` `float16` STT `p50=114.75 ms` / `p95=125.04 ms` / `p99=125.45 ms`, `RTF 0.0158`; combined E2E `p50=206.38 ms`, checksums verified via `benchmarks/signed/sha256sums.txt`).

## Local Verification

```bash
# Edge Worker typecheck + Miniflare DO/JWT/CSP tests
cd edge
npm install
npm run typecheck
npm test

# Web unit tests, static export, and Playwright E2E
cd ../web
npm install
npm run typecheck
npm test
npm run build
npm run test:e2e
```

## Security Headers

Static exports ship `web/public/_headers` (enforced identically by `edge/src/index.ts`):

- `Permissions-Policy: camera=(), microphone=(self), geolocation=()`
- `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`

## Documentation

- [ADR 0001: Ephemeral LiveKit Token Gate, Browser Loopback, and Bounded Queue Telemetry](docs/adr/0001-livekit-ttl-loopback-and-bounded-queue.md)
- [Known Limitations and Non-Goals](docs/KNOWN_LIMITATIONS.md)

## License

Licensed under the [Apache License, Version 2.0](LICENSE).

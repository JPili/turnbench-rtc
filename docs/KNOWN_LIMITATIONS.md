# Known Limitations and Non-Goals

This document records explicit operational bounds, intentional non-goals, and verification boundaries in `turnbench-rtc`.

## 1. Ephemeral 45-Second Session Cap and LiveKit Free-Tier Budget

- **Hard 45s TTL (`ttl: 45`):** `edge/src/livekit-jwt.ts` clamps all minted LiveKit AccessToken JWTs to `45` seconds (`exp = iat + 45`), and the browser client enforces a matching `45.0s` countdown calling `room.disconnect()` / `pc.close()` on expiry.
- **Per-IP and Daily Caps:** `GlobalGateDO` enforces `3` sessions per hour per IP (`3600s` window in SQLite) alongside `RL_IP`, plus a `25` sessions per UTC-day global cap. Once reached, `POST /api/rtc/token` returns HTTP `200` with `mode: "browser-loopback"` and `X-Demo-Runtime: edge-fallback` instead of failing with `429` or `5xx`.

## 2. Browser Local `pc1 <-> pc2` Loopback vs. Remote SFU Transport

- **Local ICE Loopback Scope:** When LiveKit credentials are unset, `FORCE_EDGE_FALLBACK=true` is active in `FALLBACK_KV`, or session quotas are exhausted, the workbench establishes an in-browser `RTCPeerConnection` `pc1 <-> pc2` loopback. Local loopback exercises real WebRTC ICE/DTLS/SRTP, `RTCDataChannel` RTT probing, and `AudioWorklet` barge-in detection, but does not measure wide-area WAN jitter or SFU fan-out latency.
- **AudioWorklet & Browser Permissions:** `Permissions-Policy: microphone=(self)` permits optional `getUserMedia` capture on same-origin pages while blocking camera and geolocation. In automated headless runs or when microphone permission is declined, the synthetic 240/480 Hz speech-band generator drives the same `AudioWorkletNode` pipeline.

## 3. GPU STT/TTS Benchmark Provenance (`U2a-CRJ`)

- **No Fabricated GPU Numbers:** `faster-whisper` and `Kokoro-82M` inference latency distributions (`p50`, `p95`, `p99`) require an executed, SHA-256-signed Cloud Run Job (`U2a-CRJ`, `4 vCPU / 32 GiB / 1x L4`) artifact under `benchmarks/signed/`. Until that artifact is committed, the UI explicitly displays `Awaiting U2a-CRJ M5 Signed Benchmark Artifact`.

## 4. `go_away` Simulator vs. Live Server Signal

- The `go_away` room-rotation panel models LiveKit's graceful drain lifecycle (standby pre-warm, turn drain, cutover, and 45s hard kick) deterministically in client state so operators can inspect cutover behavior offline without consuming LiveKit SFU minutes.

## 5. Edge Cache Freshness vs. Immediate Quota Visibility

- `GET /api/snapshot` uses L1 Worker isolate memory (`15s` fresh, `60s` stale-while-revalidate) backed by L2 `GlobalGateDO` SQLite `snapshot_cache` (`0` `caches.default` calls). Passive dashboard reads may observe cached quota counts for up to `15s` unless `FORCE_EDGE_FALLBACK=true` bypasses the cache.

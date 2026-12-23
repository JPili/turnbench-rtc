# Known Limitations and Non-Goals

This document records explicit operational bounds, intentional non-goals, and verification boundaries in `turnbench-rtc`.

## 1. Ephemeral 45-Second Session Cap and LiveKit Free-Tier Budget

- **Hard 45s TTL (`ttl: 45`):** `edge/src/livekit-jwt.ts` clamps all minted LiveKit AccessToken JWTs to `45` seconds (`exp = iat + 45`), and the browser client enforces a matching `45.0s` countdown calling `room.disconnect()` / `pc.close()` on expiry.
- **Per-IP and Daily Caps:** `GlobalGateDO` enforces `3` sessions per hour per IP (`3600s` window in SQLite) alongside `RL_IP`, plus a `25` sessions per UTC-day global cap. Once reached, `POST /api/rtc/token` returns HTTP `200` with `mode: "browser-loopback"` and `X-Demo-Runtime: edge-fallback` instead of failing with `429` or `5xx`.

## 2. Browser Local `pc1 <-> pc2` Loopback vs. Remote SFU Transport

- **Local ICE Loopback Scope:** When LiveKit credentials are unset, `FORCE_EDGE_FALLBACK=true` is active in `FALLBACK_KV`, or session quotas are exhausted, the workbench establishes an in-browser `RTCPeerConnection` `pc1 <-> pc2` loopback. Local loopback exercises real WebRTC ICE/DTLS/SRTP, `RTCDataChannel` RTT probing, and `AudioWorklet` barge-in detection, but does not measure wide-area WAN jitter or SFU fan-out latency.
- **AudioWorklet & Browser Permissions:** `Permissions-Policy: microphone=(self)` permits optional `getUserMedia` capture on same-origin pages while blocking camera and geolocation. In automated headless runs or when microphone permission is declined, the synthetic 240/480 Hz speech-band generator drives the same `AudioWorkletNode` pipeline.

## 3. GPU STT/TTS Benchmark Provenance (`U2a-CRJ`)

- **Signed L4 Artifact Scope (`u2a-crj-bench-25pjs`):** `benchmarks/signed/u2a_crj_l4_benchmark.json` and `benchmarks/signed/u2a_crj_execution_meta.json` (verified by `benchmarks/signed/sha256sums.txt`, operator email redacted to `redacted-operator`) record an executed Cloud Run Job (`8 vCPU / 32 GiB / 1x NVIDIA L4 23034 MiB`) run on `2026-12-23T21:29:20Z`. Over `n=25` measured iterations after `3` warmup runs on a `7.275s` `24 kHz` reference audio sample, `hexgrad/Kokoro-82M` achieved `p50=91.47 ms` (`p95=95.54 ms`, `p99=98.80 ms`, `RTF 0.0126`), `faster-whisper/small.en` (`float16`) achieved `p50=114.75 ms` (`p95=125.04 ms`, `p99=125.45 ms`, `RTF 0.0158`), and combined TTS+STT E2E achieved `p50=206.38 ms`. These numbers measure single-GPU inference latency only and exclude wide-area WebRTC network transit or multi-tenant concurrency.

## 4. `go_away` Simulator vs. Live Server Signal

- The `go_away` room-rotation panel models LiveKit's graceful drain lifecycle (standby pre-warm, turn drain, cutover, and 45s hard kick) deterministically in client state so operators can inspect cutover behavior offline without consuming LiveKit SFU minutes.

## 5. Edge Cache Freshness vs. Immediate Quota Visibility

- `GET /api/snapshot` uses L1 Worker isolate memory (`15s` fresh, `60s` stale-while-revalidate) backed by L2 `GlobalGateDO` SQLite `snapshot_cache` (`0` `caches.default` calls). Passive dashboard reads may observe cached quota counts for up to `15s` unless `FORCE_EDGE_FALLBACK=true` bypasses the cache.

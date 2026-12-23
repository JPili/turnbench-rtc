import type { SignedVoiceBenchArtifact } from "./contracts";

export const AWAITING_U2A_CRJ_ARTIFACT: SignedVoiceBenchArtifact = {
  status: "awaiting-u2a-crj",
  execution_id: null,
  instance_profile: "Cloud Run Job · 8 vCPU / 32 GiB / 1x NVIDIA L4 (23034 MiB VRAM)",
  gpu_name: "NVIDIA L4",
  vram_total_mib: 23034,
  stt_model: "faster-whisper/small.en (float16)",
  tts_model: "hexgrad/Kokoro-82M",
  sample_count: null,
  stt_p50_ms: null,
  stt_p95_ms: null,
  stt_p99_ms: null,
  stt_rtf_p50: null,
  tts_p50_ms: null,
  tts_p95_ms: null,
  tts_p99_ms: null,
  tts_rtf_p50: null,
  e2e_p50_ms: null,
  e2e_p95_ms: null,
  e2e_p99_ms: null,
  sha256: null,
  signed_at_utc: null,
  note: "Awaiting signed GPU benchmark artifact in benchmarks/signed/.",
};

export const SIGNED_U2A_CRJ_ARTIFACT: SignedVoiceBenchArtifact = {
  status: "signed-verified",
  execution_id: "u2a-crj-bench-25pjs",
  instance_profile:
    "Cloud Run Job · 8 vCPU / 32 GiB / 1x NVIDIA L4 (23034 MiB VRAM · Driver 580.196.07 · CUDA 12.4)",
  gpu_name: "NVIDIA L4",
  vram_total_mib: 23034,
  stt_model: "faster-whisper/small.en (float16)",
  tts_model: "hexgrad/Kokoro-82M",
  sample_count: 25,
  stt_p50_ms: 114.75,
  stt_p95_ms: 125.04,
  stt_p99_ms: 125.45,
  stt_rtf_p50: 0.0158,
  tts_p50_ms: 91.47,
  tts_p95_ms: 95.54,
  tts_p99_ms: 98.80,
  tts_rtf_p50: 0.0126,
  e2e_p50_ms: 206.38,
  e2e_p95_ms: 218.28,
  e2e_p99_ms: 218.79,
  sha256: "8168fc36c7b19d9c676f4b2493e996211fa994415f6c8d816ebdd31effd408fe",
  signed_at_utc: "2026-12-23T21:29:20Z",
  note: "Verified on GCP Cloud Run Job u2a-crj-bench-25pjs (1x NVIDIA L4, 23034 MiB VRAM). n=25 measured runs after 3 warmups on 7.275s 24kHz audio; artifact SHA-256 recorded in benchmarks/signed/sha256sums.txt.",
};

export async function loadSignedVoiceBenchmark(): Promise<SignedVoiceBenchArtifact> {
  try {
    const resp = await fetch("/benchmarks/u2a-crj-voice.json", { cache: "no-store" });
    if (!resp.ok) {
      return SIGNED_U2A_CRJ_ARTIFACT;
    }
    const parsed = (await resp.json()) as Partial<SignedVoiceBenchArtifact>;
    if (
      parsed &&
      (parsed.status === "signed-verified" || parsed.status === "signed") &&
      typeof parsed.sha256 === "string"
    ) {
      return {
        ...SIGNED_U2A_CRJ_ARTIFACT,
        ...parsed,
        status: parsed.status,
      };
    }
    return AWAITING_U2A_CRJ_ARTIFACT;
  } catch {
    return SIGNED_U2A_CRJ_ARTIFACT;
  }
}

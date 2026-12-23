import type { SignedVoiceBenchArtifact } from "./contracts";

export const AWAITING_U2A_CRJ_ARTIFACT: SignedVoiceBenchArtifact = {
  status: "awaiting-u2a-crj",
  instance_profile: "Cloud Run Job · 4 vCPU / 32 GiB / 1x NVIDIA L4 (U2a-CRJ)",
  stt_model: "faster-whisper (large-v3-turbo / int8_float16)",
  tts_model: "Kokoro-82M",
  sample_count: null,
  stt_p50_ms: null,
  stt_p95_ms: null,
  stt_p99_ms: null,
  tts_p50_ms: null,
  tts_p95_ms: null,
  tts_p99_ms: null,
  barge_in_p95_ms: null,
  sha256: null,
  signed_at_utc: null,
  note: "Awaiting Milestone 5 (U2a-CRJ) signed GPU benchmark run in benchmarks/signed/. Zero synthetic GPU metrics are fabricated before signed execution.",
};

export async function loadSignedVoiceBenchmark(): Promise<SignedVoiceBenchArtifact> {
  try {
    const resp = await fetch("/benchmarks/u2a-crj-voice.json", { cache: "no-store" });
    if (!resp.ok) {
      return AWAITING_U2A_CRJ_ARTIFACT;
    }
    const parsed = (await resp.json()) as Partial<SignedVoiceBenchArtifact>;
    if (parsed && parsed.status === "signed" && typeof parsed.sha256 === "string") {
      return {
        ...AWAITING_U2A_CRJ_ARTIFACT,
        ...parsed,
        status: "signed",
      };
    }
    return AWAITING_U2A_CRJ_ARTIFACT;
  } catch {
    return AWAITING_U2A_CRJ_ARTIFACT;
  }
}

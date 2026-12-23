export type DemoRuntimeMode = "live-origin" | "edge-fallback" | "offline-simulator";

export type RtcMode = "livekit-sfu" | "browser-loopback";

export interface QuotaSummary {
  ip_hourly_limit: number;
  ip_hourly_window_seconds: number;
  daily_session_limit: number;
  daily_sessions_used: number;
  session_ttl_seconds: number;
}

export interface SnapshotResponse {
  service: string;
  runtime: DemoRuntimeMode;
  fallback_reason: string | null;
  livekit_configured: boolean;
  rtc_mode: RtcMode;
  utc_date: string;
  quotas: QuotaSummary;
  queue_lab_defaults: {
    unbounded_label: string;
    bounded_maxsize: number;
    bounded_policy: "drop_oldest";
  };
  benchmark_artifact_status: "awaiting-u2a-crj" | "signed" | "signed-verified";
  generated_at: string;
}

export interface RtcTokenResponse {
  mode: RtcMode;
  runtime: DemoRuntimeMode;
  fallback_reason: string | null;
  token: string | null;
  url: string | null;
  room: string;
  identity: string;
  ttl: number;
  expires_at_ms?: number;
  quotas?: {
    ip_hourly_count: number;
    ip_hourly_limit: number;
    daily_count: number;
    daily_limit: number;
    utc_date?: string;
  };
}

export interface SignedVoiceBenchArtifact {
  status: "awaiting-u2a-crj" | "signed" | "signed-verified";
  execution_id: string | null;
  instance_profile: string;
  gpu_name: string | null;
  vram_total_mib: number | null;
  stt_model: string;
  tts_model: string;
  sample_count: number | null;
  stt_p50_ms: number | null;
  stt_p95_ms: number | null;
  stt_p99_ms: number | null;
  stt_rtf_p50: number | null;
  tts_p50_ms: number | null;
  tts_p95_ms: number | null;
  tts_p99_ms: number | null;
  tts_rtf_p50: number | null;
  e2e_p50_ms: number | null;
  e2e_p95_ms: number | null;
  e2e_p99_ms: number | null;
  sha256: string | null;
  signed_at_utc: string | null;
  note: string;
}

"use client";

import React from "react";
import { Cpu } from "lucide-react";
import type { SignedVoiceBenchArtifact } from "@/lib/contracts";

interface VoiceBenchmarkCardProps {
  artifact: SignedVoiceBenchArtifact;
}

function fmtMs(val: number | null): string {
  return val === null ? "Pending M5" : `${val.toFixed(2)} ms`;
}

export function VoiceBenchmarkCard({ artifact }: VoiceBenchmarkCardProps) {
  const isSigned =
    artifact.status === "signed-verified" || artifact.status === "signed";

  return (
    <section
      className="sheet-panel col-12"
      aria-label="U2a-CRJ GPU Voice STT and TTS Benchmark Artifact"
      data-testid="u2a-crj-benchmark-card"
    >
      <div className="sheet-header">
        <div>
          <h2 className="sheet-heading">
            Signed U2a-CRJ GPU Voice Benchmark (faster-whisper + Kokoro-82M)
          </h2>
          <div className="sheet-subtitle">{artifact.instance_profile}</div>
        </div>
        <span
          className={`badge ${isSigned ? "badge-ok" : "badge-warn"}`}
          data-testid="u2a-crj-status-badge"
        >
          <Cpu size={12} aria-hidden="true" />
          {isSigned
            ? `Signed Verified · ${artifact.execution_id ?? "u2a-crj"}`
            : "Awaiting U2a-CRJ M5 Signed Benchmark Artifact"}
        </span>
      </div>

      <div className="sheet-body">
        <div className="metric-strip">
          <div className="metric-card">
            <span className="metric-label">STT Model</span>
            <span className="metric-value" style={{ fontSize: 13 }}>
              {artifact.stt_model}
            </span>
            <span className="metric-sub" data-testid="u2a-crj-stt-metrics">
              p50 {fmtMs(artifact.stt_p50_ms)} · p95 {fmtMs(artifact.stt_p95_ms)} · p99{" "}
              {fmtMs(artifact.stt_p99_ms)}
              {artifact.stt_rtf_p50 !== null ? ` · RTF ${artifact.stt_rtf_p50.toFixed(4)}` : ""}
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">TTS Model</span>
            <span className="metric-value" style={{ fontSize: 13 }}>
              {artifact.tts_model}
            </span>
            <span className="metric-sub" data-testid="u2a-crj-tts-metrics">
              p50 {fmtMs(artifact.tts_p50_ms)} · p95 {fmtMs(artifact.tts_p95_ms)} · p99{" "}
              {fmtMs(artifact.tts_p99_ms)}
              {artifact.tts_rtf_p50 !== null ? ` · RTF ${artifact.tts_rtf_p50.toFixed(4)}` : ""}
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Combined E2E (TTS + STT) p50</span>
            <span className="metric-value" data-testid="u2a-crj-e2e-p50">
              {fmtMs(artifact.e2e_p50_ms)}
            </span>
            <span className="metric-sub">
              p95 {fmtMs(artifact.e2e_p95_ms)} · p99 {fmtMs(artifact.e2e_p99_ms)} · Samples:{" "}
              <strong className="mono">
                {artifact.sample_count !== null ? artifact.sample_count : "Pending M5"}
              </strong>
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Artifact Provenance</span>
            <span className="metric-value" style={{ fontSize: 12 }} data-testid="u2a-crj-sha256">
              {artifact.sha256 ? `sha256:${artifact.sha256.slice(0, 16)}...` : "benchmarks/signed/"}
            </span>
            <span className="metric-sub">
              {artifact.execution_id ? `${artifact.execution_id} · ` : ""}
              {artifact.signed_at_utc ? `Signed ${artifact.signed_at_utc}` : "Unpopulated pre-M5"}
            </span>
          </div>
        </div>

        <div className="sheet-subtitle">{artifact.note}</div>
      </div>
    </section>
  );
}

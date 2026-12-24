"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Cpu } from "lucide-react";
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
      className="sheet-panel"
      aria-labelledby="voice-bench-heading"
      data-testid="u2a-crj-benchmark-card"
    >
      <div className="sheet-header">
        <div className="sheet-header-copy">
          <h2 id="voice-bench-heading" className="sheet-heading">
            <Cpu size={16} strokeWidth={2} aria-hidden="true" />
            <span>Signed U2a-CRJ GPU Voice Benchmark (faster-whisper + Kokoro-82M)</span>
          </h2>
          <p className="sheet-subtitle">{artifact.instance_profile}</p>
        </div>

        <div className="telemetry-inline">
          <span
            className={`badge ${isSigned ? "badge--pass" : "badge--quarantine"}`}
            data-testid="u2a-crj-status-badge"
          >
            {isSigned ? (
              <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
            ) : (
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
            )}
            <span>
              {isSigned
                ? `Signed Verified · ${artifact.execution_id ?? "u2a-crj"}`
                : "Awaiting U2a-CRJ M5 Signed Benchmark Artifact"}
            </span>
          </span>
        </div>
      </div>

      <div className="sheet-body sheet-body--flush">
        <div className="telemetry-matrix" aria-label="GPU voice benchmark metrics">
          <div className="telemetry-cell">
            <span className="telemetry-cell-label">STT Model</span>
            <span className="telemetry-cell-value telemetry-cell-value--compact">
              {artifact.stt_model}
            </span>
            <span className="telemetry-cell-sub" data-testid="u2a-crj-stt-metrics">
              p50 {fmtMs(artifact.stt_p50_ms)} · p95 {fmtMs(artifact.stt_p95_ms)} · p99{" "}
              {fmtMs(artifact.stt_p99_ms)}
              {artifact.stt_rtf_p50 !== null ? ` · RTF ${artifact.stt_rtf_p50.toFixed(4)}` : ""}
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-cell-label">TTS Model</span>
            <span className="telemetry-cell-value telemetry-cell-value--compact">
              {artifact.tts_model}
            </span>
            <span className="telemetry-cell-sub" data-testid="u2a-crj-tts-metrics">
              p50 {fmtMs(artifact.tts_p50_ms)} · p95 {fmtMs(artifact.tts_p95_ms)} · p99{" "}
              {fmtMs(artifact.tts_p99_ms)}
              {artifact.tts_rtf_p50 !== null ? ` · RTF ${artifact.tts_rtf_p50.toFixed(4)}` : ""}
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-cell-label">Combined E2E (TTS + STT) p50</span>
            <span className="telemetry-cell-value" data-testid="u2a-crj-e2e-p50">
              {fmtMs(artifact.e2e_p50_ms)}
            </span>
            <span className="telemetry-cell-sub">
              p95 {fmtMs(artifact.e2e_p95_ms)} · p99 {fmtMs(artifact.e2e_p99_ms)} · Samples:{" "}
              <strong className="mono">
                {artifact.sample_count !== null ? artifact.sample_count : "Pending M5"}
              </strong>
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-cell-label">Artifact Provenance</span>
            <span
              className="telemetry-cell-value telemetry-cell-value--compact"
              data-testid="u2a-crj-sha256"
            >
              {artifact.sha256 ? `sha256:${artifact.sha256.slice(0, 16)}...` : "benchmarks/signed/"}
            </span>
            <span className="telemetry-cell-sub">
              {artifact.execution_id ? `${artifact.execution_id} · ` : ""}
              {artifact.signed_at_utc ? `Signed ${artifact.signed_at_utc}` : "Unpopulated pre-M5"}
            </span>
          </div>
        </div>

        <div className="sheet-note-strip">{artifact.note}</div>
      </div>
    </section>
  );
}

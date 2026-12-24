"use client";

import React from "react";
import {
  Activity,
  CheckCircle2,
  Mic,
  MicOff,
  Play,
  Square,
  XCircle,
  Zap,
} from "lucide-react";
import type { LoopbackTelemetry } from "@/lib/rtc-loopback";

interface LoopbackLabProps {
  telemetry: LoopbackTelemetry;
  sessionActive: boolean;
  connecting: boolean;
  remainingSeconds: number;
  useMicrophone: boolean;
  onToggleMicrophone: () => void;
  onStartSession: () => void;
  onTriggerBargeIn: () => void;
  onStopSession: () => void;
  fallbackReason: string | null;
}

export function LoopbackLab({
  telemetry,
  sessionActive,
  connecting,
  remainingSeconds,
  useMicrophone,
  onToggleMicrophone,
  onStartSession,
  onTriggerBargeIn,
  onStopSession,
  fallbackReason,
}: LoopbackLabProps) {
  const iceConnected =
    telemetry.iceState === "connected" || telemetry.iceState === "completed";
  const iceFailed = telemetry.iceState === "failed";
  const iceChecking =
    connecting || telemetry.iceState === "checking" || telemetry.iceState === "new";

  const iceBadgeClass = iceConnected
    ? "badge badge--pass"
    : iceFailed
      ? "badge badge--fail"
      : iceChecking
        ? "badge badge--inflight"
        : telemetry.iceState === "idle"
          ? "badge badge--ready"
          : "badge";

  return (
    <section
      className="sheet-panel"
      aria-labelledby="loopback-lab-heading"
      data-testid="loopback-lab"
    >
      <div className="sheet-header">
        <div className="sheet-header-copy">
          <h1 id="loopback-lab-heading" className="sheet-heading">
            <Activity size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              Browser Local pc1 &lt;-&gt; pc2 WebRTC Loopback &amp; AudioWorklet Barge-In
            </span>
          </h1>
          <p className="sheet-subtitle">
            Real RTCPeerConnection local ICE loopback + 128-sample AudioWorklet energy detector
            (0 server cost)
          </p>
        </div>

        <div className="telemetry-inline">
          <span className={iceBadgeClass} data-testid="ice-state-badge">
            {iceConnected ? (
              <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
            ) : iceFailed ? (
              <XCircle size={12} strokeWidth={2} aria-hidden="true" />
            ) : null}
            <span>ICE: {telemetry.iceState}</span>
          </span>
        </div>
      </div>

      <div className="sheet-body sheet-body--flush">
        <div className="control-strip">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onStartSession}
            disabled={connecting || sessionActive}
            data-testid="start-loopback-btn"
          >
            <Play size={14} strokeWidth={2} aria-hidden="true" />
            <span>
              {connecting
                ? "Negotiating..."
                : sessionActive
                  ? "Session Active"
                  : "Start WebRTC Session"}
            </span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onTriggerBargeIn}
            disabled={!sessionActive}
            data-testid="trigger-barge-in-btn"
          >
            <Zap size={14} strokeWidth={2} aria-hidden="true" />
            <span>Trigger Barge-In Interrupt</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onToggleMicrophone}
            disabled={sessionActive}
            data-testid="toggle-mic-btn"
          >
            {useMicrophone ? (
              <Mic size={14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <MicOff size={14} strokeWidth={2} aria-hidden="true" />
            )}
            <span>
              {useMicrophone
                ? "Source: Live Mic (with Synth)"
                : "Source: Synthetic 240/480Hz Tone"}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={onStopSession}
            disabled={!sessionActive}
            data-testid="stop-loopback-btn"
          >
            <Square size={14} strokeWidth={2} aria-hidden="true" />
            <span>Disconnect</span>
          </button>
        </div>

        <div className="telemetry-matrix" aria-label="Loopback telemetry measurements">
          <div className="telemetry-cell">
            <span className="telemetry-cell-label">WebRTC RTT (ICE / DC)</span>
            <span className="telemetry-cell-value" data-testid="metric-webrtc-rtt">
              {telemetry.webrtcRttMs > 0 ? `${telemetry.webrtcRttMs.toFixed(2)} ms` : "--"}
            </span>
            <span className="telemetry-cell-sub">
              Packets sent: <strong className="mono">{telemetry.packetsSent}</strong>
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-cell-label">Audio Frame Delta</span>
            <span className="telemetry-cell-value" data-testid="metric-frame-delta">
              {telemetry.audioFrameDeltaMs > 0
                ? `${telemetry.audioFrameDeltaMs.toFixed(2)} ms`
                : "--"}
            </span>
            <span className="telemetry-cell-sub">
              Worklet:{" "}
              <strong className="mono">{telemetry.workletLoaded ? "active" : "idle"}</strong> (
              {telemetry.audioSampleRate} Hz)
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-cell-label">Barge-In Latency</span>
            <span className="telemetry-cell-value" data-testid="metric-bargein-latency">
              {telemetry.bargeInLatencyMs !== null
                ? `${telemetry.bargeInLatencyMs.toFixed(2)} ms`
                : "--"}
            </span>
            <span className="telemetry-cell-sub">
              Interrupts: <strong className="mono">{telemetry.bargeInCount}</strong>
              {telemetry.bargeInWallMs !== null
                ? ` · wall ${telemetry.bargeInWallMs.toFixed(1)}ms`
                : ""}
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-cell-label">Signal Energy / Gate</span>
            <span className="telemetry-cell-value" data-testid="metric-rms-db">
              {telemetry.dbFs.toFixed(1)} dBFS
            </span>
            <span className="telemetry-cell-sub">
              TTS:{" "}
              <strong className="mono">{telemetry.ttsSpeaking ? "SPEAKING" : "MUTED"}</strong> ·
              TTL {remainingSeconds.toFixed(1)}s
            </span>
          </div>
        </div>

        <div className="sheet-log-section">
          <div
            className="event-log"
            data-testid="loopback-event-log"
            role="log"
            aria-live="polite"
            aria-label="WebRTC loopback event telemetry"
          >
            <div className="event-log-line">
              <span className="log-tag">[transport]</span> mode={telemetry.mode}
              {fallbackReason ? ` fallback_reason=${fallbackReason}` : ""} · source=
              {telemetry.audioSource}
            </div>
            <div className="event-log-line">
              <span className="log-tag">[status]</span> {telemetry.lastEvent}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

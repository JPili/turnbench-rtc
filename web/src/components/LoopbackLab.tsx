"use client";

import React from "react";
import { Mic, MicOff, Play, Square, Zap } from "lucide-react";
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

  return (
    <section
      className="sheet-panel col-7"
      aria-label="WebRTC Loopback and AudioWorklet Barge-In Bench"
      data-testid="loopback-lab"
    >
      <div className="sheet-header">
        <div>
          <h2 className="sheet-heading">
            Browser Local pc1 &lt;-&gt; pc2 WebRTC Loopback &amp; AudioWorklet Barge-In
          </h2>
          <div className="sheet-subtitle">
            Real RTCPeerConnection local ICE loopback + 128-sample AudioWorklet energy detector
            (0 server cost)
          </div>
        </div>
        <span
          className={`badge ${iceConnected ? "badge-ok" : "badge-info"}`}
          data-testid="ice-state-badge"
        >
          ICE: {telemetry.iceState}
        </span>
      </div>

      <div className="sheet-body">
        <div className="toolbar-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onStartSession}
            disabled={connecting || sessionActive}
            data-testid="start-loopback-btn"
          >
            <Play size={14} aria-hidden="true" />
            {connecting
              ? "Negotiating..."
              : sessionActive
                ? "Session Active"
                : "Start WebRTC Session"}
          </button>

          <button
            type="button"
            className="btn"
            onClick={onTriggerBargeIn}
            disabled={!sessionActive}
            data-testid="trigger-barge-in-btn"
          >
            <Zap size={14} aria-hidden="true" />
            Trigger Barge-In Interrupt
          </button>

          <button
            type="button"
            className="btn"
            onClick={onToggleMicrophone}
            disabled={sessionActive}
            data-testid="toggle-mic-btn"
          >
            {useMicrophone ? (
              <Mic size={14} aria-hidden="true" />
            ) : (
              <MicOff size={14} aria-hidden="true" />
            )}
            {useMicrophone ? "Source: Live Mic (with Synth)" : "Source: Synthetic 240/480Hz Tone"}
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={onStopSession}
            disabled={!sessionActive}
            data-testid="stop-loopback-btn"
          >
            <Square size={14} aria-hidden="true" />
            Disconnect
          </button>
        </div>

        <div className="metric-strip">
          <div className="metric-card">
            <span className="metric-label">WebRTC RTT (ICE / DC)</span>
            <span className="metric-value" data-testid="metric-webrtc-rtt">
              {telemetry.webrtcRttMs > 0 ? `${telemetry.webrtcRttMs.toFixed(2)} ms` : "--"}
            </span>
            <span className="metric-sub">
              Packets sent: <strong className="mono">{telemetry.packetsSent}</strong>
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Audio Frame Delta</span>
            <span className="metric-value" data-testid="metric-frame-delta">
              {telemetry.audioFrameDeltaMs > 0
                ? `${telemetry.audioFrameDeltaMs.toFixed(2)} ms`
                : "--"}
            </span>
            <span className="metric-sub">
              Worklet: <strong className="mono">{telemetry.workletLoaded ? "active" : "idle"}</strong>{" "}
              ({telemetry.audioSampleRate} Hz)
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Barge-In Latency</span>
            <span className="metric-value" data-testid="metric-bargein-latency">
              {telemetry.bargeInLatencyMs !== null
                ? `${telemetry.bargeInLatencyMs.toFixed(2)} ms`
                : "--"}
            </span>
            <span className="metric-sub">
              Interrupts: <strong className="mono">{telemetry.bargeInCount}</strong>
              {telemetry.bargeInWallMs !== null
                ? ` · wall ${telemetry.bargeInWallMs.toFixed(1)}ms`
                : ""}
            </span>
          </div>

          <div className="metric-card">
            <span className="metric-label">Signal Energy / Gate</span>
            <span className="metric-value" data-testid="metric-rms-db">
              {telemetry.dbFs.toFixed(1)} dBFS
            </span>
            <span className="metric-sub">
              TTS: <strong className="mono">{telemetry.ttsSpeaking ? "SPEAKING" : "MUTED"}</strong>{" "}
              · TTL {remainingSeconds.toFixed(1)}s
            </span>
          </div>
        </div>

        <div className="event-log" data-testid="loopback-event-log">
          <div>
            <strong>[transport]</strong> mode={telemetry.mode}
            {fallbackReason ? ` fallback_reason=${fallbackReason}` : ""} · source=
            {telemetry.audioSource}
          </div>
          <div>
            <strong>[status]</strong> {telemetry.lastEvent}
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import React from "react";
import { Activity, Radio } from "lucide-react";
import type { DemoRuntimeMode, RtcMode } from "@/lib/contracts";

interface TopBarProps {
  runtimeMode: DemoRuntimeMode;
  rtcMode: RtcMode;
  fallbackReason: string | null;
  remainingSeconds: number;
  sessionActive: boolean;
  dailyUsed: number;
  dailyLimit: number;
  transportPreference: "auto" | "loopback";
  onTransportPreferenceChange: (pref: "auto" | "loopback") => void;
}

export function TopBar({
  runtimeMode,
  rtcMode,
  fallbackReason,
  remainingSeconds,
  sessionActive,
  dailyUsed,
  dailyLimit,
  transportPreference,
  onTransportPreferenceChange,
}: TopBarProps) {
  const pillText =
    runtimeMode === "live-origin" && rtcMode === "livekit-sfu"
      ? "LIVE ORIGIN · LIVEKIT SFU"
      : runtimeMode === "edge-fallback"
        ? "EDGE FALLBACK · BROWSER LOOPBACK"
        : "BROWSER LOOPBACK";

  const dotClass =
    runtimeMode === "live-origin"
      ? "status-dot status-dot--ok"
      : runtimeMode === "edge-fallback"
        ? "status-dot status-dot--warn"
        : "status-dot status-dot--ok";

  return (
    <header className="obsidian-bar">
      <div className="obsidian-inner">
        <div className="brand-cluster">
          <div className="brand-mark" aria-hidden="true">
            <Radio size={17} strokeWidth={2} />
          </div>
          <div>
            <div className="brand-title">TurnBench RTC</div>
            <div className="brand-subtitle">WebRTC Barge-In Bench · Apache-2.0</div>
          </div>
        </div>

        <div className="control-cluster">
          <label className="sr-only" htmlFor="rtc-transport-select">
            Transport Mode
          </label>
          <select
            id="rtc-transport-select"
            aria-label="Transport Mode"
            className="obsidian-select"
            value={transportPreference}
            onChange={(e) =>
              onTransportPreferenceChange(e.target.value as "auto" | "loopback")
            }
          >
            <option value="auto">Edge Token Gate + Loopback</option>
            <option value="loopback">Local pc1 &lt;-&gt; pc2 Loopback</option>
          </select>

          <div
            className="snapshot-chip"
            data-testid="runtime-pill"
            data-runtime={runtimeMode}
            title={
              fallbackReason
                ? `X-Demo-Runtime: ${runtimeMode} (${fallbackReason})`
                : `X-Demo-Runtime: ${runtimeMode}`
            }
          >
            <span className={dotClass} aria-hidden="true" />
            <span>Runtime:</span>
            <strong>{pillText}</strong>
          </div>

          <div className="snapshot-chip" data-testid="quota-chip">
            <Activity size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Caps:</span>
            <strong>
              3/hr IP · {dailyUsed}/{dailyLimit} day · 45s TTL
            </strong>
          </div>

          <div className="snapshot-chip" data-testid="ttl-countdown">
            <span>Session TTL:</span>
            <strong className="tabular-nums">
              {sessionActive ? `${remainingSeconds.toFixed(1)}s` : "45.0s ready"}
            </strong>
          </div>
        </div>
      </div>
    </header>
  );
}

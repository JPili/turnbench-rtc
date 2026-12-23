"use client";

import React from "react";
import { Activity, ExternalLink, Radio } from "lucide-react";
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

const SUITE_LINKS = [
  {
    id: "actguard",
    label: "ActGuard Console",
    href: "https://actguard-console.basespan.workers.dev",
  },
  {
    id: "veriledger",
    label: "VeriLedger Explorer",
    href: "https://veriledger-edge.basespan.workers.dev",
  },
  {
    id: "chaos-bench",
    label: "Chaos & Trace Bench",
    href: "https://actguard-infra-chaos-edge.basespan.workers.dev",
  },
  {
    id: "turnbench-rtc",
    label: "TurnBench RTC",
    href: "https://turnbench-rtc.basespan.workers.dev",
    current: true,
  },
] as const;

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
    <>
      <nav
        className="suite-nav-bar"
        aria-label="BaseSpan Distributed Infrastructure Suite"
        data-testid="suite-nav-strip"
      >
        <div className="suite-nav-inner">
          <span className="suite-nav-label">BaseSpan Infra Suite</span>
          <div className="suite-nav-links">
            {SUITE_LINKS.map((item) =>
              "current" in item && item.current ? (
                <span
                  key={item.id}
                  className="suite-nav-link suite-nav-link--active"
                  aria-current="page"
                >
                  {item.label}
                </span>
              ) : (
                <a
                  key={item.id}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="suite-nav-link"
                >
                  <span>{item.label}</span>
                  <ExternalLink size={12} />
                </a>
              ),
            )}
          </div>
        </div>
      </nav>

      <header className="obsidian-bar">
        <div className="obsidian-inner">
          <div className="brand-cluster">
            <span className="brand-mark" aria-hidden="true">
              <Radio size={16} />
            </span>
            <div>
              <h1 className="brand-title">TurnBench RTC</h1>
              <div className="brand-subtitle">
                WebRTC Loopback, AudioWorklet Barge-In &amp; Bounded Audio Queue Telemetry
              </div>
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
              <option value="auto">Edge Token Gate + Loopback Fallback</option>
              <option value="loopback">Browser Local pc1 &lt;-&gt; pc2 Loopback Only</option>
            </select>

            <span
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
            </span>

            <span className="snapshot-chip" data-testid="quota-chip">
              <Activity size={13} aria-hidden="true" />
              <span>Caps:</span>
              <strong>
                3/hr IP · {dailyUsed}/{dailyLimit} day · 45s TTL
              </strong>
            </span>

            <span className="snapshot-chip" data-testid="ttl-countdown">
              <span>Session TTL:</span>
              <strong>
                {sessionActive ? `${remainingSeconds.toFixed(1)}s` : "45.0s ready"}
              </strong>
            </span>
          </div>
        </div>
      </header>
    </>
  );
}

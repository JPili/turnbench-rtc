"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { GoAwaySimulator } from "@/components/GoAwaySimulator";
import { LoopbackLab } from "@/components/LoopbackLab";
import { QueueTelemetryLab } from "@/components/QueueTelemetryLab";
import { SuiteNavStrip } from "@/components/SuiteNavStrip";
import { TopBar } from "@/components/TopBar";
import { VoiceBenchmarkCard } from "@/components/VoiceBenchmarkCard";
import { SIGNED_U2A_CRJ_ARTIFACT, loadSignedVoiceBenchmark } from "@/lib/benchmarks";
import type {
  DemoRuntimeMode,
  RtcMode,
  RtcTokenResponse,
  SignedVoiceBenchArtifact,
  SnapshotResponse,
} from "@/lib/contracts";
import { RtcLoopbackEngine, type LoopbackTelemetry } from "@/lib/rtc-loopback";

const HARD_TTL_SECONDS = 45;

const INITIAL_TELEMETRY: LoopbackTelemetry = {
  iceState: "idle",
  mode: "browser-loopback",
  audioSource: "synthetic",
  workletLoaded: false,
  audioSampleRate: 48000,
  audioFrameDeltaMs: 0,
  webrtcRttMs: 0,
  bargeInLatencyMs: null,
  bargeInWallMs: null,
  bargeInCount: 0,
  ttsSpeaking: false,
  rms: 0,
  dbFs: -96,
  speechActive: false,
  packetsSent: 0,
  lastEvent: "Idle (click Start WebRTC Session to negotiate pc1 <-> pc2)",
};

export default function TurnBenchPage() {
  const [runtimeMode, setRuntimeMode] = useState<DemoRuntimeMode>("offline-simulator");
  const [rtcMode, setRtcMode] = useState<RtcMode>("browser-loopback");
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [dailyUsed, setDailyUsed] = useState<number>(0);
  const [dailyLimit, setDailyLimit] = useState<number>(25);
  const [transportPreference, setTransportPreference] = useState<"auto" | "loopback">("auto");
  const [useMicrophone, setUseMicrophone] = useState<boolean>(false);
  const [connecting, setConnecting] = useState<boolean>(false);
  const [sessionActive, setSessionActive] = useState<boolean>(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(HARD_TTL_SECONDS);
  const [telemetry, setTelemetry] = useState<LoopbackTelemetry>(INITIAL_TELEMETRY);
  const [benchmarkArtifact, setBenchmarkArtifact] = useState<SignedVoiceBenchArtifact>(
    SIGNED_U2A_CRJ_ARTIFACT,
  );

  const engineRef = useRef<RtcLoopbackEngine | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtMsRef = useRef<number>(0);

  useEffect(() => {
    const engine = new RtcLoopbackEngine({
      onTelemetry: (snap) => setTelemetry(snap),
    });
    engineRef.current = engine;

    // Single initial GET /api/snapshot on mount (<= 1.5 req/session Show HN budget)
    let active = true;
    fetch("/api/snapshot", { method: "GET" })
      .then(async (resp) => {
        const hdrRuntime = resp.headers.get("X-Demo-Runtime") as DemoRuntimeMode | null;
        const hdrReason = resp.headers.get("X-Fallback-Reason");
        if (!resp.ok) {
          throw new Error("snapshot_unavailable");
        }
        const data = (await resp.json()) as SnapshotResponse;
        if (!active) return;
        setRuntimeMode(hdrRuntime ?? data.runtime);
        setRtcMode(data.rtc_mode);
        setFallbackReason(hdrReason ?? data.fallback_reason);
        setDailyUsed(data.quotas?.daily_sessions_used ?? 0);
        setDailyLimit(data.quotas?.daily_session_limit ?? 25);
      })
      .catch(() => {
        if (!active) return;
        setRuntimeMode("offline-simulator");
        setRtcMode("browser-loopback");
        setFallbackReason(null);
      });

    void loadSignedVoiceBenchmark().then((artifact) => {
      if (active) setBenchmarkArtifact(artifact);
    });

    return () => {
      active = false;
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
      }
      void engine.stop("Unmounted");
    };
  }, []);

  const stopSession = useCallback(async (reason = "Session disconnected") => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setSessionActive(false);
    setRemainingSeconds(HARD_TTL_SECONDS);
    if (engineRef.current) {
      await engineRef.current.stop(reason);
    }
  }, []);

  const startSession = useCallback(async () => {
    if (!engineRef.current) return;
    setConnecting(true);

    let chosenMode: RtcMode = "browser-loopback";
    let token: string | null = null;
    let url: string | null = null;
    let ttlSeconds = HARD_TTL_SECONDS;

    if (transportPreference === "auto") {
      try {
        const resp = await fetch("/api/rtc/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: "turnbench-demo" }),
        });
        const hdrRuntime = resp.headers.get("X-Demo-Runtime") as DemoRuntimeMode | null;
        const hdrReason = resp.headers.get("X-Fallback-Reason");
        if (resp.ok) {
          const data = (await resp.json()) as RtcTokenResponse;
          setRuntimeMode(hdrRuntime ?? data.runtime);
          setFallbackReason(hdrReason ?? data.fallback_reason);
          chosenMode = data.mode;
          token = data.token;
          url = data.url;
          ttlSeconds = Math.min(HARD_TTL_SECONDS, data.ttl || HARD_TTL_SECONDS);
          if (data.quotas) {
            setDailyUsed(data.quotas.daily_count);
            setDailyLimit(data.quotas.daily_limit);
          }
        }
      } catch {
        setRuntimeMode("offline-simulator");
        chosenMode = "browser-loopback";
      }
    } else {
      setRuntimeMode("offline-simulator");
      setFallbackReason(null);
      chosenMode = "browser-loopback";
    }

    setRtcMode(chosenMode);
    await engineRef.current.start({
      mode: chosenMode,
      useMicrophone,
      livekitUrl: url,
      livekitToken: token,
    });

    startedAtMsRef.current = Date.now();
    setRemainingSeconds(ttlSeconds);
    setSessionActive(true);
    setConnecting(false);

    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
    }
    countdownTimerRef.current = setInterval(() => {
      const elapsed = (Date.now() - startedAtMsRef.current) / 1000;
      const left = Math.max(0, ttlSeconds - elapsed);
      setRemainingSeconds(left);
      if (left <= 0) {
        void stopSession("Hard 45s TTL reached -> disconnected cleanly");
      }
    }, 100);
  }, [stopSession, transportPreference, useMicrophone]);

  return (
    <div>
      <TopBar
        runtimeMode={runtimeMode}
        rtcMode={rtcMode}
        fallbackReason={fallbackReason}
        remainingSeconds={remainingSeconds}
        sessionActive={sessionActive}
        dailyUsed={dailyUsed}
        dailyLimit={dailyLimit}
        transportPreference={transportPreference}
        onTransportPreferenceChange={setTransportPreference}
      />

      <SuiteNavStrip />

      <main id="main-workbench" className="workspace">
        <LoopbackLab
          telemetry={telemetry}
          sessionActive={sessionActive}
          connecting={connecting}
          remainingSeconds={remainingSeconds}
          useMicrophone={useMicrophone}
          onToggleMicrophone={() => setUseMicrophone((prev) => !prev)}
          onStartSession={() => void startSession()}
          onTriggerBargeIn={() => engineRef.current?.triggerBargeIn()}
          onStopSession={() => void stopSession("Disconnected by operator")}
          fallbackReason={fallbackReason}
        />

        <GoAwaySimulator />

        <QueueTelemetryLab />

        <VoiceBenchmarkCard artifact={benchmarkArtifact} />
      </main>

      <footer className="console-footer">
        <span>
          TurnBench RTC · Apache-2.0 · Zero-cost local pc1 &lt;-&gt; pc2 WebRTC fallback when
          LiveKit caps (3/hr IP · 25/UTC-day · 45s TTL) or FALLBACK_KV engage.
        </span>
        <span className="mono">
          CSP: worker-src &apos;self&apos; blob: · Permissions: microphone=(self)
        </span>
      </footer>
    </div>
  );
}

"use client";

import type { RtcMode } from "./contracts";

export interface LoopbackTelemetry {
  iceState: RTCIceConnectionState | "idle" | "disconnected";
  mode: RtcMode;
  audioSource: "synthetic" | "microphone";
  workletLoaded: boolean;
  audioSampleRate: number;
  audioFrameDeltaMs: number;
  webrtcRttMs: number;
  bargeInLatencyMs: number | null;
  bargeInWallMs: number | null;
  bargeInCount: number;
  ttsSpeaking: boolean;
  rms: number;
  dbFs: number;
  speechActive: boolean;
  packetsSent: number;
  lastEvent: string;
}

export interface LoopbackSessionCallbacks {
  onTelemetry: (snapshot: LoopbackTelemetry) => void;
}

export class RtcLoopbackEngine {
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private speechGain: GainNode | null = null;
  private ttsGain: GainNode | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private pc1: RTCPeerConnection | null = null;
  private pc2: RTCPeerConnection | null = null;
  private dc1: RTCDataChannel | null = null;
  private dc2: RTCDataChannel | null = null;
  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private livekitRoom: { disconnect: () => Promise<void> | void } | null = null;
  private bargeInTriggeredAtWallMs = 0;

  private telemetry: LoopbackTelemetry = {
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
    lastEvent: "Idle (ready to connect local pc1 <-> pc2 WebRTC loopback)",
  };

  constructor(private readonly callbacks: LoopbackSessionCallbacks) {}

  private emit(patch: Partial<LoopbackTelemetry>): void {
    this.telemetry = { ...this.telemetry, ...patch };
    this.callbacks.onTelemetry(this.telemetry);
  }

  getSnapshot(): LoopbackTelemetry {
    return this.telemetry;
  }

  async start(options: {
    mode: RtcMode;
    useMicrophone: boolean;
    livekitUrl?: string | null;
    livekitToken?: string | null;
  }): Promise<void> {
    await this.stop();

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtxCtor();
    this.audioCtx = ctx;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    let workletLoaded = false;
    if (ctx.audioWorklet) {
      await ctx.audioWorklet.addModule("/worklets/barge-in-processor.js");
      workletLoaded = true;
    }

    // Synthetic speech-band generator (240 Hz fundamental + 480 Hz harmonic)
    const osc1 = ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.value = 240;
    const osc2 = ctx.createOscillator();
    osc2.type = "triangle";
    osc2.frequency.value = 480;

    const speechGain = ctx.createGain();
    speechGain.gain.value = 0.002; // Quiet baseline floor until speech/barge-in burst
    this.speechGain = speechGain;

    const harmonicTrim = ctx.createGain();
    harmonicTrim.gain.value = 0.35;

    osc1.connect(speechGain);
    osc2.connect(harmonicTrim);
    harmonicTrim.connect(speechGain);
    osc1.start();
    osc2.start();

    // Synthetic TTS carrier (190 Hz muted unless TTS turn active)
    const ttsOsc = ctx.createOscillator();
    ttsOsc.type = "sine";
    ttsOsc.frequency.value = 190;
    const ttsGain = ctx.createGain();
    ttsGain.gain.value = 0;
    this.ttsGain = ttsGain;
    ttsOsc.connect(ttsGain);
    ttsOsc.start();

    const streamDest = ctx.createMediaStreamDestination();
    let audioSource: "synthetic" | "microphone" = "synthetic";

    if (workletLoaded) {
      const workletNode = new AudioWorkletNode(ctx, "turnbench-barge-in-processor");
      this.workletNode = workletNode;
      workletNode.port.onmessage = (event) => {
        const msg = event.data as Record<string, unknown>;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "frame-metrics") {
          this.emit({
            audioSampleRate: Number(msg.sampleRate ?? ctx.sampleRate),
            audioFrameDeltaMs: Number(msg.frameDeltaMs ?? 0),
            rms: Number(msg.rms ?? 0),
            dbFs: Number(msg.dbFs ?? -96),
            speechActive: Boolean(msg.speechActive),
          });
        } else if (msg.type === "barge-in") {
          const wallDelta =
            this.bargeInTriggeredAtWallMs > 0
              ? Number((performance.now() - this.bargeInTriggeredAtWallMs).toFixed(2))
              : Number(msg.interruptLatencyMs ?? 0);
          if (this.ttsGain && this.audioCtx) {
            this.ttsGain.gain.setValueAtTime(0, this.audioCtx.currentTime);
          }
          this.emit({
            ttsSpeaking: false,
            bargeInLatencyMs: Number(msg.interruptLatencyMs ?? 0),
            bargeInWallMs: wallDelta,
            bargeInCount: this.telemetry.bargeInCount + 1,
            rms: Number(msg.rms ?? 0),
            speechActive: true,
            lastEvent: `Barge-in interrupt aborted TTS in ${Number(msg.interruptLatencyMs ?? 0)}ms (audio clock)`,
          });
        }
      };

      speechGain.connect(workletNode);
      workletNode.connect(streamDest);
    } else {
      speechGain.connect(streamDest);
    }

    if (options.useMicrophone && navigator.mediaDevices?.getUserMedia) {
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.micStream = mic;
        const micSource = ctx.createMediaStreamSource(mic);
        this.micSource = micSource;
        if (this.workletNode) {
          micSource.connect(this.workletNode);
        } else {
          micSource.connect(streamDest);
        }
        audioSource = "microphone";
      } catch {
        audioSource = "synthetic";
      }
    }

    // Attempt LiveKit SFU room join only when explicitly issued a livekit-sfu token
    let effectiveMode: RtcMode = "browser-loopback";
    if (options.mode === "livekit-sfu" && options.livekitUrl && options.livekitToken) {
      try {
        const { Room } = await import("livekit-client");
        const room = new Room();
        await room.connect(options.livekitUrl, options.livekitToken);
        this.livekitRoom = room;
        effectiveMode = "livekit-sfu";
      } catch {
        effectiveMode = "browser-loopback";
      }
    }

    // Establish local pc1 <-> pc2 WebRTC peer connection loopback
    const pc1 = new RTCPeerConnection();
    const pc2 = new RTCPeerConnection();
    this.pc1 = pc1;
    this.pc2 = pc2;

    pc1.onicecandidate = (e) => {
      if (e.candidate) {
        void pc2.addIceCandidate(e.candidate).catch(() => {});
      }
    };
    pc2.onicecandidate = (e) => {
      if (e.candidate) {
        void pc1.addIceCandidate(e.candidate).catch(() => {});
      }
    };

    pc1.oniceconnectionstatechange = () => {
      this.emit({ iceState: pc1.iceConnectionState });
    };

    const dc1 = pc1.createDataChannel("turnbench-rtt", { ordered: true });
    this.dc1 = dc1;
    pc2.ondatachannel = (ev) => {
      const ch = ev.channel;
      this.dc2 = ch;
      ch.onmessage = (msgEv) => {
        if (
          ch.readyState === "open" &&
          typeof msgEv.data === "string" &&
          msgEv.data.startsWith("ping:")
        ) {
          try {
            ch.send(`pong:${msgEv.data.slice(5)}`);
          } catch {
            // Ignore transient closing state during teardown
          }
        }
      };
    };

    dc1.onmessage = (ev) => {
      if (typeof ev.data === "string" && ev.data.startsWith("pong:")) {
        const sentAt = Number.parseFloat(ev.data.slice(5));
        if (Number.isFinite(sentAt)) {
          const rtt = Math.max(0.1, Number((performance.now() - sentAt).toFixed(2)));
          this.emit({ webrtcRttMs: rtt });
        }
      }
    };

    for (const track of streamDest.stream.getAudioTracks()) {
      pc1.addTrack(track, streamDest.stream);
    }

    const offer = await pc1.createOffer();
    await pc1.setLocalDescription(offer);
    await pc2.setRemoteDescription(offer);
    const answer = await pc2.createAnswer();
    await pc2.setLocalDescription(answer);
    await pc1.setRemoteDescription(answer);

    this.emit({
      iceState: pc1.iceConnectionState,
      mode: effectiveMode,
      audioSource,
      workletLoaded,
      audioSampleRate: ctx.sampleRate,
      lastEvent:
        effectiveMode === "livekit-sfu"
          ? "Connected LiveKit SFU + local WebRTC telemetry probe (45s hard cap)"
          : "Connected local pc1 <-> pc2 WebRTC loopback + AudioWorklet (0 server cost)",
    });

    this.probeTimer = setInterval(() => {
      void this.sampleStatsAndPing();
    }, 250);
  }

  private async sampleStatsAndPing(): Promise<void> {
    if (this.dc1 && this.dc1.readyState === "open") {
      try {
        this.dc1.send(`ping:${performance.now().toFixed(3)}`);
      } catch {
        // Ignore transient channel state
      }
    }
    if (!this.pc1) return;
    try {
      const stats = await this.pc1.getStats();
      let packetsSent = this.telemetry.packetsSent;
      let statsRttMs = this.telemetry.webrtcRttMs;
      stats.forEach((report) => {
        if (report.type === "outbound-rtp" && report.kind === "audio") {
          packetsSent = Number(report.packetsSent ?? packetsSent);
        } else if (
          report.type === "candidate-pair" &&
          report.state === "succeeded" &&
          typeof report.currentRoundTripTime === "number"
        ) {
          statsRttMs = Math.max(
            statsRttMs,
            Number((report.currentRoundTripTime * 1000).toFixed(2)),
          );
        }
      });
      this.emit({
        iceState: this.pc1.iceConnectionState,
        packetsSent,
        webrtcRttMs: statsRttMs,
      });
    } catch {
      // PeerConnection may be closing
    }
  }

  triggerBargeIn(): void {
    if (!this.audioCtx || !this.speechGain) return;
    const now = this.audioCtx.currentTime;
    this.bargeInTriggeredAtWallMs = performance.now();

    // Start synthetic TTS turn, then inject user speech-band pulse so AudioWorklet detects and aborts
    if (this.ttsGain) {
      this.ttsGain.gain.setValueAtTime(0.08, now);
    }
    this.emit({
      ttsSpeaking: true,
      lastEvent: "TTS speaking -> injecting speech-band barge-in pulse...",
    });

    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: "arm-barge-in" });
    }

    // Ramp synthetic speech gain above RMS threshold (0.035) cleanly
    this.speechGain.gain.setValueAtTime(0.32, now);
    this.speechGain.gain.setValueAtTime(0.32, now + 0.18);
    this.speechGain.gain.exponentialRampToValueAtTime(0.002, now + 0.35);
  }

  async stop(reason = "Session disconnected"): Promise<void> {
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
    if (this.livekitRoom) {
      try {
        await this.livekitRoom.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.livekitRoom = null;
    }
    try {
      if (this.dc1) {
        this.dc1.onmessage = null;
        this.dc1.close();
      }
    } catch {
      // Ignore
    }
    try {
      if (this.dc2) {
        this.dc2.onmessage = null;
        this.dc2.close();
      }
    } catch {
      // Ignore
    }
    this.dc1 = null;
    this.dc2 = null;
    try {
      this.pc1?.close();
    } catch {
      // Ignore
    }
    try {
      this.pc2?.close();
    } catch {
      // Ignore
    }
    this.pc1 = null;
    this.pc2 = null;
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    this.micSource = null;
    this.workletNode = null;
    this.speechGain = null;
    this.ttsGain = null;
    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch {
        // Ignore
      }
      this.audioCtx = null;
    }
    this.emit({
      iceState: "disconnected",
      ttsSpeaking: false,
      speechActive: false,
      lastEvent: reason,
    });
  }
}

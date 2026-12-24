"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Square,
  XCircle,
} from "lucide-react";
import {
  advanceGoAwayStep,
  createInitialGoAwayState,
  enforceHardTtlDisconnect,
  triggerGoAwaySignal,
  type GoAwayPhase,
  type GoAwayState,
} from "@/lib/go-away-sim";

const QUARANTINE_PHASES: ReadonlySet<GoAwayPhase> = new Set([
  "go_away_received",
  "prewarming_standby",
  "draining_turn",
]);

export function GoAwaySimulator() {
  const [state, setState] = useState<GoAwayState>(() =>
    createInitialGoAwayState("turnbench-room-01"),
  );

  const isQuarantine = QUARANTINE_PHASES.has(state.phase);
  const isDisconnected = state.phase === "hard_ttl_disconnected";
  const isHealthy = state.phase === "connected" || state.phase === "cutover_complete";

  const phaseBadgeClass = isDisconnected
    ? "badge badge--fail"
    : isHealthy
      ? "badge badge--pass"
      : "badge badge--quarantine";

  return (
    <section
      className="sheet-panel"
      aria-labelledby="go-away-heading"
      data-testid="go-away-simulator"
    >
      <div className="sheet-header">
        <div className="sheet-header-copy">
          <h2 id="go-away-heading" className="sheet-heading">
            <ArrowLeftRight size={16} strokeWidth={2} aria-hidden="true" />
            <span>LiveKit go_away Graceful Room Rotation</span>
          </h2>
          <p className="sheet-subtitle">
            Drain active turn + pre-warm standby room before 45s hard TTL kick
          </p>
        </div>

        <div className="telemetry-inline">
          <span className={phaseBadgeClass} data-testid="go-away-phase">
            {isDisconnected ? (
              <XCircle size={12} strokeWidth={2} aria-hidden="true" />
            ) : isQuarantine ? (
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
            )}
            <span>{state.phase}</span>
          </span>
        </div>
      </div>

      <div className="sheet-body sheet-body--flush">
        <div className="control-strip">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setState((prev) => triggerGoAwaySignal(prev, 12))}
            disabled={isDisconnected || isQuarantine}
            data-testid="simulate-go-away-btn"
          >
            <ShieldAlert size={14} strokeWidth={2} aria-hidden="true" />
            <span>Emit go_away</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setState((prev) => advanceGoAwayStep(prev))}
            disabled={state.phase === "connected" || isDisconnected}
            data-testid="advance-go-away-btn"
          >
            <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            <span>Advance Drain Step</span>
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setState((prev) => enforceHardTtlDisconnect(prev))}
            disabled={isDisconnected}
            data-testid="force-ttl-kick-btn"
          >
            <Square size={14} strokeWidth={2} aria-hidden="true" />
            <span>45s Hard Kick</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setState(createInitialGoAwayState("turnbench-room-01"))}
          >
            <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <div className="split-pane">
          <div className="split-pane-left">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Rotation State</th>
                    <th scope="col">Live Telemetry</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="cell-metric-name">Active Room</td>
                    <td
                      className="cell-mono cell-mono--strong"
                      data-testid="go-away-active-room"
                    >
                      {state.activeRoom}
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Standby Pre-Warm</td>
                    <td className="cell-mono">{state.standbyRoom ?? "none"}</td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Drain Remaining</td>
                    <td className="cell-mono">{state.drainRemainingSec}s</td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Cutovers / Dropped Turns</td>
                    <td className="cell-mono" data-testid="go-away-cutover-count">
                      {state.cutoverCount} cutovers · {state.droppedTurns} dropped
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="split-pane-right">
            <span className="pane-sublabel">State Transition Log</span>
            <div
              className="event-log"
              data-testid="go-away-log"
              role="log"
              aria-live="polite"
              aria-label="LiveKit go_away transition events"
            >
              {state.events.map((line, idx) => (
                <div key={idx} className="event-log-line">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

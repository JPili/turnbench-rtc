"use client";

import React, { useState } from "react";
import { ArrowRight, RefreshCw, ShieldAlert } from "lucide-react";
import {
  advanceGoAwayStep,
  createInitialGoAwayState,
  enforceHardTtlDisconnect,
  triggerGoAwaySignal,
  type GoAwayState,
} from "@/lib/go-away-sim";

export function GoAwaySimulator() {
  const [state, setState] = useState<GoAwayState>(() =>
    createInitialGoAwayState("turnbench-room-01"),
  );

  return (
    <section
      className="sheet-panel col-5"
      aria-label="LiveKit go_away Graceful Room Rotation Simulator"
      data-testid="go-away-simulator"
    >
      <div className="sheet-header">
        <div>
          <h2 className="sheet-heading">LiveKit go_away Graceful Room Rotation</h2>
          <div className="sheet-subtitle">
            Drain active turn + pre-warm standby room before 45s hard TTL kick
          </div>
        </div>
        <span
          className={`badge ${
            state.phase === "hard_ttl_disconnected"
              ? "badge-err"
              : state.phase === "connected" || state.phase === "cutover_complete"
                ? "badge-ok"
                : "badge-warn"
          }`}
          data-testid="go-away-phase"
        >
          {state.phase}
        </span>
      </div>

      <div className="sheet-body">
        <div className="toolbar-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setState((prev) => triggerGoAwaySignal(prev, 12))}
            disabled={
              state.phase === "hard_ttl_disconnected" ||
              state.phase === "go_away_received" ||
              state.phase === "prewarming_standby" ||
              state.phase === "draining_turn"
            }
            data-testid="simulate-go-away-btn"
          >
            <ShieldAlert size={14} aria-hidden="true" />
            Emit go_away
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setState((prev) => advanceGoAwayStep(prev))}
            disabled={
              state.phase === "connected" || state.phase === "hard_ttl_disconnected"
            }
            data-testid="advance-go-away-btn"
          >
            <ArrowRight size={14} aria-hidden="true" />
            Advance Drain Step
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setState((prev) => enforceHardTtlDisconnect(prev))}
            disabled={state.phase === "hard_ttl_disconnected"}
            data-testid="force-ttl-kick-btn"
          >
            45s Hard Kick
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => setState(createInitialGoAwayState("turnbench-room-01"))}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Reset
          </button>
        </div>

        <table className="kv-table">
          <tbody>
            <tr>
              <th>Active Room</th>
              <td data-testid="go-away-active-room">{state.activeRoom}</td>
            </tr>
            <tr>
              <th>Standby Pre-Warm</th>
              <td>{state.standbyRoom ?? "none"}</td>
            </tr>
            <tr>
              <th>Drain Remaining</th>
              <td>{state.drainRemainingSec}s</td>
            </tr>
            <tr>
              <th>Cutovers / Dropped Turns</th>
              <td data-testid="go-away-cutover-count">
                {state.cutoverCount} cutovers · {state.droppedTurns} dropped
              </td>
            </tr>
          </tbody>
        </table>

        <div className="event-log" data-testid="go-away-log">
          {state.events.map((line, idx) => (
            <div key={idx}>{line}</div>
          ))}
        </div>
      </div>
    </section>
  );
}

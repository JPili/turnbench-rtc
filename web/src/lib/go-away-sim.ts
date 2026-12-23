export type GoAwayPhase =
  | "connected"
  | "go_away_received"
  | "prewarming_standby"
  | "draining_turn"
  | "cutover_complete"
  | "hard_ttl_disconnected";

export interface GoAwayState {
  activeRoom: string;
  standbyRoom: string | null;
  phase: GoAwayPhase;
  drainWindowSec: number;
  drainRemainingSec: number;
  turnInFlight: boolean;
  droppedTurns: number;
  cutoverCount: number;
  sessionElapsedSec: number;
  sessionHardLimitSec: number;
  events: string[];
}

export function createInitialGoAwayState(roomName = "turnbench-room-01"): GoAwayState {
  return {
    activeRoom: roomName,
    standbyRoom: null,
    phase: "connected",
    drainWindowSec: 12,
    drainRemainingSec: 12,
    turnInFlight: false,
    droppedTurns: 0,
    cutoverCount: 0,
    sessionElapsedSec: 0,
    sessionHardLimitSec: 45,
    events: [`0.0s Connected to ${roomName} (hard TTL 45s)`],
  };
}

export function triggerGoAwaySignal(state: GoAwayState, drainWindowSec = 12): GoAwayState {
  if (state.phase === "hard_ttl_disconnected") {
    return state;
  }
  const standby = `turnbench-standby-${String(state.cutoverCount + 2).padStart(2, "0")}`;
  return {
    ...state,
    phase: "go_away_received",
    standbyRoom: standby,
    drainWindowSec,
    drainRemainingSec: drainWindowSec,
    turnInFlight: true,
    events: [
      ...state.events.slice(-7),
      `${state.sessionElapsedSec.toFixed(1)}s Received LiveKit go_away (drain=${drainWindowSec}s); holding active turn`,
    ],
  };
}

export function advanceGoAwayStep(state: GoAwayState): GoAwayState {
  if (state.phase === "hard_ttl_disconnected") {
    return state;
  }
  if (state.phase === "go_away_received") {
    return {
      ...state,
      phase: "prewarming_standby",
      drainRemainingSec: Math.max(0, state.drainRemainingSec - 3),
      events: [
        ...state.events.slice(-7),
        `Pre-warming standby room ${state.standbyRoom ?? "standby"} (ICE + JWT mint)`,
      ],
    };
  }
  if (state.phase === "prewarming_standby") {
    return {
      ...state,
      phase: "draining_turn",
      drainRemainingSec: Math.max(0, state.drainRemainingSec - 4),
      turnInFlight: false,
      events: [
        ...state.events.slice(-7),
        `Active speech turn drained cleanly (0 dropped frames); preparing atomic track swap`,
      ],
    };
  }
  if (state.phase === "draining_turn") {
    const nextRoom = state.standbyRoom ?? "turnbench-standby-02";
    return {
      ...state,
      activeRoom: nextRoom,
      standbyRoom: null,
      phase: "cutover_complete",
      drainRemainingSec: 0,
      cutoverCount: state.cutoverCount + 1,
      events: [
        ...state.events.slice(-7),
        `Cutover complete -> ${nextRoom} (0 dropped turns)`,
      ],
    };
  }
  if (state.phase === "cutover_complete") {
    return {
      ...state,
      phase: "connected",
      events: [
        ...state.events.slice(-7),
        `Steady state on ${state.activeRoom}`,
      ],
    };
  }
  return state;
}

export function enforceHardTtlDisconnect(state: GoAwayState): GoAwayState {
  return {
    ...state,
    phase: "hard_ttl_disconnected",
    sessionElapsedSec: state.sessionHardLimitSec,
    turnInFlight: false,
    standbyRoom: null,
    events: [
      ...state.events.slice(-7),
      `${state.sessionHardLimitSec}.0s Hard 45s TTL reached -> room.disconnect() enforced`,
    ],
  };
}

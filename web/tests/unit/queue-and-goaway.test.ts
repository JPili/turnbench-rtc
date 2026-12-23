import { describe, expect, it } from "vitest";
import {
  advanceGoAwayStep,
  createInitialGoAwayState,
  enforceHardTtlDisconnect,
  triggerGoAwaySignal,
} from "../../src/lib/go-away-sim";
import {
  BoundedDropOldestQueue,
  UnboundedFifoQueue,
  runQueueComparisonSimulation,
} from "../../src/lib/queue-lab";

describe("Queue Telemetry Lab (Unbounded FIFO vs Bounded maxsize=80 Drop-Oldest)", () => {
  it("evicts oldest items once maxsize=80 is reached without exceeding capacity", () => {
    const q = new BoundedDropOldestQueue<number>(80);
    let dropped = 0;
    for (let i = 1; i <= 100; i++) {
      dropped += q.enqueue(i);
    }
    expect(q.size).toBe(80);
    expect(dropped).toBe(20);
    expect(q.dequeue()).toBe(21);
  });

  it("demonstrates sharp p99 tail-latency collapse under burst + consumer stall", () => {
    const result = runQueueComparisonSimulation({
      boundedMaxSize: 80,
      burstMultiplier: 4,
      consumerStallStartMs: 800,
      consumerStallEndMs: 2200,
    });
    expect(result.bounded.peakDepth).toBe(80);
    expect(result.unbounded.peakDepth).toBeGreaterThan(80);
    expect(result.bounded.droppedFrames).toBeGreaterThan(0);
    expect(result.unbounded.droppedFrames).toBe(0);
    expect(result.bounded.p99LatencyMs).toBeLessThan(result.unbounded.p99LatencyMs * 0.5);
  });

  it("keeps Unbounded FIFO ordered without drops", () => {
    const fifo = new UnboundedFifoQueue<string>();
    expect(fifo.enqueue("a")).toBe(0);
    expect(fifo.enqueue("b")).toBe(0);
    expect(fifo.size).toBe(2);
    expect(fifo.dequeue()).toBe("a");
    expect(fifo.dequeue()).toBe("b");
    expect(fifo.dequeue()).toBeUndefined();
  });
});

describe("LiveKit go_away Graceful Room Rotation State Machine", () => {
  it("completes standby cutover with 0 dropped turns and enforces 45s hard TTL", () => {
    let state = createInitialGoAwayState("room-01");
    state = triggerGoAwaySignal(state, 12);
    expect(state.phase).toBe("go_away_received");
    expect(state.standbyRoom).toBe("turnbench-standby-02");

    state = advanceGoAwayStep(state);
    expect(state.phase).toBe("prewarming_standby");

    state = advanceGoAwayStep(state);
    expect(state.phase).toBe("draining_turn");

    state = advanceGoAwayStep(state);
    expect(state.phase).toBe("cutover_complete");
    expect(state.activeRoom).toBe("turnbench-standby-02");
    expect(state.cutoverCount).toBe(1);
    expect(state.droppedTurns).toBe(0);

    state = enforceHardTtlDisconnect(state);
    expect(state.phase).toBe("hard_ttl_disconnected");
    expect(state.sessionElapsedSec).toBe(45);
  });
});

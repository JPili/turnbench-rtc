"use client";

import React, { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { runQueueComparisonSimulation } from "@/lib/queue-lab";

export function QueueTelemetryLab() {
  const [burstMultiplier, setBurstMultiplier] = useState<number>(4);
  const [stallDurationMs, setStallDurationMs] = useState<number>(1400);
  const [boundedMaxSize, setBoundedMaxSize] = useState<number>(80);

  const sim = useMemo(
    () =>
      runQueueComparisonSimulation({
        boundedMaxSize,
        frameIntervalMs: 20,
        totalDurationMs: 6000,
        burstStartMs: 600,
        burstEndMs: 2400,
        consumerStallStartMs: 800,
        consumerStallEndMs: 800 + stallDurationMs,
        burstMultiplier,
      }),
    [boundedMaxSize, burstMultiplier, stallDurationMs],
  );

  const maxDepth = Math.max(
    1,
    ...sim.timeline.map((s) => Math.max(s.unboundedDepth, s.boundedDepth)),
  );
  const width = 560;
  const height = 140;

  const toPolyline = (points: number[]) =>
    points
      .map((val, idx) => {
        const x =
          points.length <= 1 ? 0 : (idx / (points.length - 1)) * (width - 16) + 8;
        const y = height - 10 - (val / maxDepth) * (height - 24);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const unboundedPoly = toPolyline(sim.timeline.map((s) => s.unboundedDepth));
  const boundedPoly = toPolyline(sim.timeline.map((s) => s.boundedDepth));

  const tailReductionPct =
    sim.unbounded.p99LatencyMs > 0
      ? Math.round(
          ((sim.unbounded.p99LatencyMs - sim.bounded.p99LatencyMs) /
            sim.unbounded.p99LatencyMs) *
            100,
        )
      : 0;

  return (
    <section
      className="sheet-panel col-12"
      aria-label="Unbounded FIFO vs Bounded Drop-Oldest Queue Telemetry Lab"
      data-testid="queue-telemetry-lab"
    >
      <div className="sheet-header">
        <div>
          <h2 className="sheet-heading">
            Audio Frame Queue Lab: Unbounded FIFO vs Bounded maxsize={boundedMaxSize} Drop-Oldest
          </h2>
          <div className="sheet-subtitle">
            Demonstrates tail-latency collapse when burst speech + consumer stall overflow a
            jitter/STT pipeline
          </div>
        </div>
        <span className="badge badge-ok" data-testid="queue-tail-reduction">
          p99 tail latency reduced by {tailReductionPct}%
        </span>
      </div>

      <div className="sheet-body">
        <div className="toolbar-row">
          <label className="slider-group">
            <span>
              Burst Arrival Multiplier: <strong className="mono">{burstMultiplier}x</strong>
            </span>
            <input
              type="range"
              min={2}
              max={6}
              step={1}
              value={burstMultiplier}
              onChange={(e) => setBurstMultiplier(Number(e.target.value))}
              data-testid="burst-multiplier-slider"
            />
          </label>

          <label className="slider-group">
            <span>
              Consumer Stall Window: <strong className="mono">{stallDurationMs} ms</strong>
            </span>
            <input
              type="range"
              min={400}
              max={2400}
              step={200}
              value={stallDurationMs}
              onChange={(e) => setStallDurationMs(Number(e.target.value))}
              data-testid="stall-duration-slider"
            />
          </label>

          <label className="slider-group">
            <span>
              Bounded Ring Capacity: <strong className="mono">maxsize={boundedMaxSize}</strong>
            </span>
            <input
              type="range"
              min={20}
              max={160}
              step={20}
              value={boundedMaxSize}
              onChange={(e) => setBoundedMaxSize(Number(e.target.value))}
              data-testid="bounded-maxsize-slider"
            />
          </label>

          <button
            type="button"
            className="btn"
            onClick={() => {
              setBurstMultiplier(4);
              setStallDurationMs(1400);
              setBoundedMaxSize(80);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            Reset Defaults (maxsize=80)
          </button>
        </div>

        <div className="queue-compare-grid">
          <div className="queue-card queue-card--unbounded" data-testid="unbounded-queue-card">
            <h3 className="queue-card-title">Unbounded FIFO (Backlog Sawtooth)</h3>
            <table className="kv-table">
              <tbody>
                <tr>
                  <th>p50 Frame Age</th>
                  <td data-testid="unbounded-p50">{sim.unbounded.p50LatencyMs} ms</td>
                </tr>
                <tr>
                  <th>p95 Frame Age</th>
                  <td data-testid="unbounded-p95">{sim.unbounded.p95LatencyMs} ms</td>
                </tr>
                <tr>
                  <th>p99 Tail Latency</th>
                  <td data-testid="unbounded-p99">{sim.unbounded.p99LatencyMs} ms</td>
                </tr>
                <tr>
                  <th>Peak Queue Depth</th>
                  <td>{sim.unbounded.peakDepth} frames</td>
                </tr>
                <tr>
                  <th>Dropped Frames</th>
                  <td>{sim.unbounded.droppedFrames}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="queue-card queue-card--bounded" data-testid="bounded-queue-card">
            <h3 className="queue-card-title">
              Bounded maxsize={boundedMaxSize} Drop-Oldest (Head-Evicting Ring)
            </h3>
            <table className="kv-table">
              <tbody>
                <tr>
                  <th>p50 Frame Age</th>
                  <td data-testid="bounded-p50">{sim.bounded.p50LatencyMs} ms</td>
                </tr>
                <tr>
                  <th>p95 Frame Age</th>
                  <td data-testid="bounded-p95">{sim.bounded.p95LatencyMs} ms</td>
                </tr>
                <tr>
                  <th>p99 Tail Latency</th>
                  <td data-testid="bounded-p99">{sim.bounded.p99LatencyMs} ms</td>
                </tr>
                <tr>
                  <th>Peak Queue Depth</th>
                  <td data-testid="bounded-peak-depth">{sim.bounded.peakDepth} frames</td>
                </tr>
                <tr>
                  <th>Dropped Oldest Frames</th>
                  <td data-testid="bounded-dropped">{sim.bounded.droppedFrames}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="chart-box">
          <div className="sheet-subtitle" style={{ marginBottom: 6 }}>
            Queue Depth Trajectory (0s - 6s, 20ms audio frames):{" "}
            <span style={{ color: "#b91c1c", fontWeight: 700 }}>Red = Unbounded FIFO</span> ·{" "}
            <span style={{ color: "#15803d", fontWeight: 700 }}>
              Green = Bounded maxsize={boundedMaxSize} Drop-Oldest
            </span>
          </div>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            width="100%"
            height="140"
            role="img"
            aria-label="Queue depth comparison chart between Unbounded FIFO and Bounded Drop-Oldest"
          >
            <rect x="0" y="0" width={width} height={height} fill="#f8fafc" rx="4" />
            <polyline
              fill="none"
              stroke="#dc2626"
              strokeWidth="2.4"
              points={unboundedPoly}
            />
            <polyline
              fill="none"
              stroke="#16a34a"
              strokeWidth="2.6"
              points={boundedPoly}
            />
          </svg>
        </div>
      </div>
    </section>
  );
}

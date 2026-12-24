"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Gauge, RotateCcw, XCircle } from "lucide-react";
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
  const width = 960;
  const height = 152;

  const toY = (val: number) => height - 12 - (val / maxDepth) * (height - 24);

  const toPolyline = (points: number[]) =>
    points
      .map((val, idx) => {
        const x =
          points.length <= 1 ? 0 : (idx / (points.length - 1)) * (width - 16) + 8;
        const y = toY(val);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const unboundedPoly = toPolyline(sim.timeline.map((s) => s.unboundedDepth));
  const boundedPoly = toPolyline(sim.timeline.map((s) => s.boundedDepth));
  const capLineY = toY(Math.min(boundedMaxSize, maxDepth)).toFixed(1);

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
      className="sheet-panel"
      aria-labelledby="queue-lab-heading"
      data-testid="queue-telemetry-lab"
    >
      <div className="sheet-header">
        <div className="sheet-header-copy">
          <h2 id="queue-lab-heading" className="sheet-heading">
            <Gauge size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              Audio Frame Queue Lab: Unbounded FIFO vs Bounded maxsize={boundedMaxSize}{" "}
              Drop-Oldest
            </span>
          </h2>
          <p className="sheet-subtitle">
            Demonstrates tail-latency collapse when burst speech + consumer stall overflow a
            jitter/STT pipeline
          </p>
        </div>

        <div className="telemetry-inline">
          <span className="badge badge--pass" data-testid="queue-tail-reduction">
            <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
            <span>p99 tail latency reduced by {tailReductionPct}%</span>
          </span>
        </div>
      </div>

      <div className="sheet-body sheet-body--flush">
        <div className="control-strip control-strip--params">
          <label className="slider-group">
            <span className="slider-label">
              <span>Burst Arrival Multiplier</span>
              <span className="slider-value">{burstMultiplier}x</span>
            </span>
            <input
              type="range"
              className="field-range"
              min={2}
              max={6}
              step={1}
              value={burstMultiplier}
              onChange={(e) => setBurstMultiplier(Number(e.target.value))}
              data-testid="burst-multiplier-slider"
            />
          </label>

          <label className="slider-group">
            <span className="slider-label">
              <span>Consumer Stall Window</span>
              <span className="slider-value">{stallDurationMs} ms</span>
            </span>
            <input
              type="range"
              className="field-range"
              min={400}
              max={2400}
              step={200}
              value={stallDurationMs}
              onChange={(e) => setStallDurationMs(Number(e.target.value))}
              data-testid="stall-duration-slider"
            />
          </label>

          <label className="slider-group">
            <span className="slider-label">
              <span>Bounded Ring Capacity</span>
              <span className="slider-value">maxsize={boundedMaxSize}</span>
            </span>
            <input
              type="range"
              className="field-range"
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
            <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
            <span>Reset Defaults (maxsize=80)</span>
          </button>
        </div>

        <div className="queue-compare-split">
          <div className="queue-col" data-testid="unbounded-queue-card">
            <div className="queue-col-header">
              <h3 className="queue-col-title">Unbounded FIFO (Backlog Sawtooth)</h3>
              <span className="badge badge--fail">
                <XCircle size={12} strokeWidth={2} aria-hidden="true" />
                <span>UNBOUNDED</span>
              </span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Queue Metric</th>
                    <th scope="col">Measured Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="cell-metric-name">p50 Frame Age</td>
                    <td className="cell-mono cell-mono--strong" data-testid="unbounded-p50">
                      {sim.unbounded.p50LatencyMs} ms
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">p95 Frame Age</td>
                    <td className="cell-mono cell-mono--strong" data-testid="unbounded-p95">
                      {sim.unbounded.p95LatencyMs} ms
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">p99 Tail Latency</td>
                    <td className="cell-mono cell-mono--strong" data-testid="unbounded-p99">
                      {sim.unbounded.p99LatencyMs} ms
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Peak Queue Depth</td>
                    <td className="cell-mono">{sim.unbounded.peakDepth} frames</td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Dropped Frames</td>
                    <td className="cell-mono">{sim.unbounded.droppedFrames}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="queue-col" data-testid="bounded-queue-card">
            <div className="queue-col-header">
              <h3 className="queue-col-title">
                Bounded maxsize={boundedMaxSize} Drop-Oldest (Head-Evicting Ring)
              </h3>
              <span className="badge badge--pass">
                <CheckCircle2 size={12} strokeWidth={2} aria-hidden="true" />
                <span>BOUNDED</span>
              </span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Queue Metric</th>
                    <th scope="col">Measured Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="cell-metric-name">p50 Frame Age</td>
                    <td className="cell-mono cell-mono--strong" data-testid="bounded-p50">
                      {sim.bounded.p50LatencyMs} ms
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">p95 Frame Age</td>
                    <td className="cell-mono cell-mono--strong" data-testid="bounded-p95">
                      {sim.bounded.p95LatencyMs} ms
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">p99 Tail Latency</td>
                    <td className="cell-mono cell-mono--strong" data-testid="bounded-p99">
                      {sim.bounded.p99LatencyMs} ms
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Peak Queue Depth</td>
                    <td className="cell-mono" data-testid="bounded-peak-depth">
                      {sim.bounded.peakDepth} frames
                    </td>
                  </tr>
                  <tr>
                    <td className="cell-metric-name">Dropped Oldest Frames</td>
                    <td className="cell-mono" data-testid="bounded-dropped">
                      {sim.bounded.droppedFrames}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="chart-section">
          <div className="chart-legend-row">
            <span className="tabular-nums">
              Queue Depth Trajectory (0s to 6s, 20ms audio frames · peak {maxDepth} frames)
            </span>
            <div className="chart-legend-items">
              <span className="chart-legend-item chart-legend-item--unbounded">
                <span
                  className="chart-legend-swatch chart-legend-swatch--unbounded"
                  aria-hidden="true"
                />
                <span>Unbounded FIFO</span>
              </span>
              <span className="chart-legend-item chart-legend-item--bounded">
                <span
                  className="chart-legend-swatch chart-legend-swatch--bounded"
                  aria-hidden="true"
                />
                <span>Bounded maxsize={boundedMaxSize} Drop-Oldest</span>
              </span>
            </div>
          </div>

          <div className="chart-frame">
            <svg
              className="chart-svg"
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              role="img"
              aria-label="Queue depth comparison chart between Unbounded FIFO and Bounded Drop-Oldest"
            >
              <rect x="0" y="0" width={width} height={height} className="chart-bg" />
              <line
                x1="0"
                y1={height * 0.25}
                x2={width}
                y2={height * 0.25}
                className="chart-grid-line"
              />
              <line
                x1="0"
                y1={height * 0.5}
                x2={width}
                y2={height * 0.5}
                className="chart-grid-line"
              />
              <line
                x1="0"
                y1={height * 0.75}
                x2={width}
                y2={height * 0.75}
                className="chart-grid-line"
              />
              <line
                x1="0"
                y1={capLineY}
                x2={width}
                y2={capLineY}
                className="chart-cap-line"
              />
              <polyline
                className="chart-line chart-line--unbounded"
                points={unboundedPoly}
              />
              <polyline
                className="chart-line chart-line--bounded"
                points={boundedPoly}
              />
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}

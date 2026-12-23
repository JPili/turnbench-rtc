export interface QueuedAudioFrame {
  seq: number;
  enqueuedAtMs: number;
}

export interface QueueStepSample {
  tickMs: number;
  unboundedDepth: number;
  boundedDepth: number;
  unboundedLatestAgeMs: number;
  boundedLatestAgeMs: number;
}

export interface QueueMetricsSummary {
  label: string;
  policy: "unbounded_fifo" | "drop_oldest";
  maxsize: number | null;
  enqueuedFrames: number;
  consumedFrames: number;
  droppedFrames: number;
  peakDepth: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  maxLatencyMs: number;
}

export interface QueueComparisonResult {
  frameIntervalMs: number;
  totalTicksMs: number;
  boundedMaxSize: number;
  unbounded: QueueMetricsSummary;
  bounded: QueueMetricsSummary;
  timeline: QueueStepSample[];
}

export interface QueueSimulationParams {
  boundedMaxSize?: number;
  frameIntervalMs?: number;
  totalDurationMs?: number;
  burstStartMs?: number;
  burstEndMs?: number;
  consumerStallStartMs?: number;
  consumerStallEndMs?: number;
  burstMultiplier?: number;
}

export class UnboundedFifoQueue<T> {
  private items: T[] = [];

  enqueue(item: T): number {
    this.items.push(item);
    return 0;
  }

  dequeue(): T | undefined {
    return this.items.shift();
  }

  get size(): number {
    return this.items.length;
  }
}

export class BoundedDropOldestQueue<T> {
  private readonly buffer: Array<T | undefined>;
  private head = 0;
  private count = 0;
  readonly maxsize: number;

  constructor(maxsize = 80) {
    if (!Number.isInteger(maxsize) || maxsize < 1) {
      throw new Error("maxsize must be a positive integer");
    }
    this.maxsize = maxsize;
    this.buffer = new Array<T | undefined>(maxsize);
  }

  enqueue(item: T): number {
    if (this.count < this.maxsize) {
      const tail = (this.head + this.count) % this.maxsize;
      this.buffer[tail] = item;
      this.count += 1;
      return 0;
    }
    // Overwrite oldest element at head and advance head (Drop-Oldest)
    this.buffer[this.head] = item;
    this.head = (this.head + 1) % this.maxsize;
    return 1;
  }

  dequeue(): T | undefined {
    if (this.count === 0) return undefined;
    const item = this.buffer[this.head];
    this.buffer[this.head] = undefined;
    this.head = (this.head + 1) % this.maxsize;
    this.count -= 1;
    return item;
  }

  get size(): number {
    return this.count;
  }
}

export function computePercentile(sortedAsc: readonly number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const clamped = Math.max(0, Math.min(100, p));
  const rank = Math.ceil((clamped / 100) * sortedAsc.length) - 1;
  const idx = Math.max(0, Math.min(sortedAsc.length - 1, rank));
  return Number((sortedAsc[idx] ?? 0).toFixed(1));
}

export function runQueueComparisonSimulation(
  params: QueueSimulationParams = {},
): QueueComparisonResult {
  const boundedMaxSize = params.boundedMaxSize ?? 80;
  const frameIntervalMs = params.frameIntervalMs ?? 20;
  const totalDurationMs = params.totalDurationMs ?? 6000;
  const burstStartMs = params.burstStartMs ?? 600;
  const burstEndMs = params.burstEndMs ?? 2400;
  const consumerStallStartMs = params.consumerStallStartMs ?? 800;
  const consumerStallEndMs = params.consumerStallEndMs ?? 2200;
  const burstMultiplier = params.burstMultiplier ?? 4;

  const unboundedQueue = new UnboundedFifoQueue<QueuedAudioFrame>();
  const boundedQueue = new BoundedDropOldestQueue<QueuedAudioFrame>(boundedMaxSize);

  const unboundedLatencies: number[] = [];
  const boundedLatencies: number[] = [];
  const timeline: QueueStepSample[] = [];

  let seq = 0;
  let unboundedEnqueued = 0;
  let boundedEnqueued = 0;
  let unboundedDropped = 0;
  let boundedDropped = 0;
  let unboundedPeak = 0;
  let boundedPeak = 0;

  for (let tickMs = 0; tickMs <= totalDurationMs; tickMs += frameIntervalMs) {
    const inBurst = tickMs >= burstStartMs && tickMs <= burstEndMs;
    const inStall = tickMs >= consumerStallStartMs && tickMs <= consumerStallEndMs;
    const framesArriving = inBurst ? burstMultiplier : 1;

    for (let i = 0; i < framesArriving; i++) {
      seq += 1;
      const frame: QueuedAudioFrame = { seq, enqueuedAtMs: tickMs };
      unboundedDropped += unboundedQueue.enqueue(frame);
      boundedDropped += boundedQueue.enqueue(frame);
      unboundedEnqueued += 1;
      boundedEnqueued += 1;
    }

    unboundedPeak = Math.max(unboundedPeak, unboundedQueue.size);
    boundedPeak = Math.max(boundedPeak, boundedQueue.size);

    // During consumer stall, consumer drains 0 frames; after stall, drains up to 2 frames/tick
    const drainBudget = inStall ? 0 : 2;
    let latestUnboundedAge = 0;
    let latestBoundedAge = 0;

    for (let d = 0; d < drainBudget; d++) {
      const uf = unboundedQueue.dequeue();
      if (uf) {
        const age = tickMs - uf.enqueuedAtMs;
        unboundedLatencies.push(age);
        latestUnboundedAge = age;
      }
      const bf = boundedQueue.dequeue();
      if (bf) {
        const age = tickMs - bf.enqueuedAtMs;
        boundedLatencies.push(age);
        latestBoundedAge = age;
      }
    }

    if (tickMs % (frameIntervalMs * 5) === 0) {
      timeline.push({
        tickMs,
        unboundedDepth: unboundedQueue.size,
        boundedDepth: boundedQueue.size,
        unboundedLatestAgeMs: latestUnboundedAge,
        boundedLatestAgeMs: latestBoundedAge,
      });
    }
  }

  // Drain remaining frames after simulation horizon so full backlog latency is captured
  let drainTick = totalDurationMs + frameIntervalMs;
  while (unboundedQueue.size > 0 || boundedQueue.size > 0) {
    const uf = unboundedQueue.dequeue();
    if (uf) {
      unboundedLatencies.push(drainTick - uf.enqueuedAtMs);
    }
    const bf = boundedQueue.dequeue();
    if (bf) {
      boundedLatencies.push(drainTick - bf.enqueuedAtMs);
    }
    drainTick += frameIntervalMs;
  }

  const uSorted = [...unboundedLatencies].sort((a, b) => a - b);
  const bSorted = [...boundedLatencies].sort((a, b) => a - b);

  return {
    frameIntervalMs,
    totalTicksMs: totalDurationMs,
    boundedMaxSize,
    unbounded: {
      label: "Unbounded FIFO",
      policy: "unbounded_fifo",
      maxsize: null,
      enqueuedFrames: unboundedEnqueued,
      consumedFrames: uSorted.length,
      droppedFrames: unboundedDropped,
      peakDepth: unboundedPeak,
      p50LatencyMs: computePercentile(uSorted, 50),
      p95LatencyMs: computePercentile(uSorted, 95),
      p99LatencyMs: computePercentile(uSorted, 99),
      maxLatencyMs: uSorted[uSorted.length - 1] ?? 0,
    },
    bounded: {
      label: `Bounded maxsize=${boundedMaxSize} Drop-Oldest`,
      policy: "drop_oldest",
      maxsize: boundedMaxSize,
      enqueuedFrames: boundedEnqueued,
      consumedFrames: bSorted.length,
      droppedFrames: boundedDropped,
      peakDepth: boundedPeak,
      p50LatencyMs: computePercentile(bSorted, 50),
      p95LatencyMs: computePercentile(bSorted, 95),
      p99LatencyMs: computePercentile(bSorted, 99),
      maxLatencyMs: bSorted[bSorted.length - 1] ?? 0,
    },
    timeline,
  };
}

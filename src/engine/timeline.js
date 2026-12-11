// Deterministic Timeline & Snapshot-Cached Accumulation Engine
// Guarantees bit-exact replay when scrubbing forward or backward to any time `t`.

export const FPS = 60;
export const DT = 1 / FPS;

// Serializable Mulberry32 PRNG — saving `getState()` guarantees zero drift on rewind
export function createRng(initialSeed = 20260101) {
  let state = initialSeed >>> 0;

  return {
    getState() {
      return state;
    },
    setState(s) {
      state = s >>> 0;
    },
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + this.next() * (max - min);
    },
    int(min, maxInclusive) {
      return Math.floor(this.range(min, maxInclusive + 1));
    },
    pick(arr) {
      return arr[Math.floor(this.next() * arr.length)];
    },
    chance(p) {
      return this.next() < p;
    },
  };
}

function cloneState(obj) {
  if (typeof structuredClone === "function") {
    return structuredClone(obj);
  }
  return JSON.parse(JSON.stringify(obj));
}

export class AccumulationTimeline {
  /**
   * @param {Object} opts
   * @param {number} opts.duration Total MV duration in seconds
   * @param {number} [opts.snapshotInterval=60] Frames between cached snapshots (60 = 1.0s)
   * @param {number} [opts.seed=20260101] Base PRNG seed
   * @param {Function} opts.initState (w, h, rng) => initial mutable sim state
   * @param {Function} opts.step (accCtx, w, h, state, t, dt, frame, rng) => void
   */
  constructor({ duration = 16, snapshotInterval = 60, seed = 20260101, initState, step }) {
    this.duration = duration;
    this.totalFrames = Math.round(duration * FPS);
    this.snapshotInterval = snapshotInterval;
    this.seed = seed;
    this.initStateFn = initState;
    this.stepFn = step;

    this.width = 640;
    this.height = 360;
    this.dpr = 1;

    // Offscreen persistent accumulation buffer (p5-style "no background()" canvas)
    this.accCanvas = document.createElement("canvas");
    this.accCtx = this.accCanvas.getContext("2d");

    this.rng = createRng(this.seed);
    this.simState = null;
    this.currentFrame = -1;
    this.snapshots = new Map(); // frame -> { canvas, simState, rngState }
    this.lastSeekSteps = 0;
  }

  resize(cssWidth, cssHeight, dpr = 1) {
    const w = Math.max(160, Math.floor(cssWidth));
    const h = Math.max(90, Math.floor(cssHeight));
    const scale = Math.min(dpr || 1, 2);

    if (w === this.width && h === this.height && scale === this.dpr && this.currentFrame >= 0) {
      return;
    }

    const prevFrame = Math.max(0, this.currentFrame);
    this.width = w;
    this.height = h;
    this.dpr = scale;

    this.accCanvas.width = Math.floor(w * scale);
    this.accCanvas.height = Math.floor(h * scale);
    this.accCtx.setTransform(scale, 0, 0, scale, 0, 0);

    this.resetCache();
    this.seekToFrame(prevFrame);
  }

  resetCache() {
    this.snapshots.clear();
    this.currentFrame = -1;
    this.simState = null;
  }

  setDuration(seconds) {
    this.duration = Math.max(1, seconds);
    this.totalFrames = Math.max(1, Math.round(this.duration * FPS));
    this.resetCache();
  }

  initAtFrameZero() {
    this.accCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.accCtx.clearRect(0, 0, this.accCanvas.width, this.accCanvas.height);
    this.accCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.rng = createRng(this.seed);
    this.simState = this.initStateFn(this.width, this.height, this.rng);
    this.currentFrame = 0;

    // Run frame 0 step so frame 0 has initial mark if desired
    this.stepFn(this.accCtx, this.width, this.height, this.simState, 0, DT, 0, this.rng);
    this.saveSnapshot(0);
  }

  saveSnapshot(frame) {
    const snapCanvas = document.createElement("canvas");
    snapCanvas.width = this.accCanvas.width;
    snapCanvas.height = this.accCanvas.height;
    const sctx = snapCanvas.getContext("2d");
    sctx.drawImage(this.accCanvas, 0, 0);

    this.snapshots.set(frame, {
      canvas: snapCanvas,
      simState: cloneState(this.simState),
      rngState: this.rng.getState(),
    });
  }

  restoreSnapshot(frame) {
    const snap = this.snapshots.get(frame);
    if (!snap) return false;

    this.accCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.accCtx.clearRect(0, 0, this.accCanvas.width, this.accCanvas.height);
    this.accCtx.drawImage(snap.canvas, 0, 0);
    this.accCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.simState = cloneState(snap.simState);
    this.rng.setState(snap.rngState);
    this.currentFrame = frame;
    return true;
  }

  findBestSnapshotBefore(targetFrame) {
    let best = -1;
    for (const f of this.snapshots.keys()) {
      if (f <= targetFrame && f > best) {
        best = f;
      }
    }
    return best;
  }

  /**
   * Moves accumulation simulation & buffer to exact `targetFrame` (0..totalFrames).
   * Forward playback advances 1 frame; backward/random scrubbing restores nearest snapshot
   * and fast-forwards only the remainder.
   */
  seekToFrame(rawFrame) {
    const targetFrame = Math.max(0, Math.min(this.totalFrames, Math.floor(rawFrame)));

    if (this.currentFrame < 0) {
      this.initAtFrameZero();
    }

    if (targetFrame === this.currentFrame) {
      this.lastSeekSteps = 0;
      return {
        frame: this.currentFrame,
        t: this.currentFrame * DT,
        state: this.simState,
      };
    }

    let stepsRun = 0;

    // If going backward, or jumping ahead past a closer existing snapshot, restore snapshot
    const bestSnap = this.findBestSnapshotBefore(targetFrame);
    const shouldRestore =
      targetFrame < this.currentFrame ||
      (bestSnap > this.currentFrame && bestSnap <= targetFrame);

    if (shouldRestore) {
      if (bestSnap >= 0) {
        this.restoreSnapshot(bestSnap);
      } else {
        this.initAtFrameZero();
      }
    }

    while (this.currentFrame < targetFrame) {
      this.currentFrame++;
      const t = this.currentFrame * DT;
      this.stepFn(this.accCtx, this.width, this.height, this.simState, t, DT, this.currentFrame, this.rng);
      stepsRun++;

      if (this.currentFrame % this.snapshotInterval === 0 && !this.snapshots.has(this.currentFrame)) {
        this.saveSnapshot(this.currentFrame);
      }
    }

    this.lastSeekSteps = stepsRun;
    return {
      frame: this.currentFrame,
      t: this.currentFrame * DT,
      state: this.simState,
    };
  }

  seekToTime(tSec) {
    return this.seekToFrame(Math.round(tSec * FPS));
  }

  get cacheCount() {
    return this.snapshots.size;
  }
}

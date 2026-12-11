// DAW Track & Block (Clip) Execution Engine
// Bridges declarative DAW timelines with:
//   1) Snapshot-cached persistent 2D accumulation (`mode: "acc"`)
//   2) Per-frame crisp 2D graphics (`mode: "2d"` / `mode: "fx"`)
//   3) Three.js 3D objects (`mode: "3d"` / `mode: "hybrid"`) with automatic mount/visibility lifecycle

import { THREE } from "./stage3d.js";
import { FPS, DT } from "./timeline.js";
import { createDrawer, constrain } from "./p5lite.js";

export class ThreeBlockRegistry {
  constructor(stage3d) {
    this.stage = stage3d;
    this.entries = new Map(); // key -> { obj, activeThisFrame }
  }

  beginFrame() {
    for (const entry of this.entries.values()) {
      entry.activeThisFrame = false;
    }
  }

  /**
   * Called inside any 3D block's render function:
   *   const mesh = ctx.three.mount("myCube", () => new THREE.Mesh(...));
   * Automatically adds to scene once, keeps it visible while block is active,
   * and hides it cleanly when the playhead leaves the block or the track is muted!
   */
  mount(clipId, localKey, factoryFn) {
    if (!this.stage.available) return null;
    const key = `${clipId}::${localKey}`;
    let entry = this.entries.get(key);
    if (!entry) {
      const obj = factoryFn(THREE, this.stage);
      this.stage.scene.add(obj);
      entry = { obj, activeThisFrame: true };
      this.entries.set(key, entry);
    }
    entry.activeThisFrame = true;
    entry.obj.visible = true;
    return entry.obj;
  }

  endFrame() {
    for (const entry of this.entries.values()) {
      if (!entry.activeThisFrame) {
        entry.obj.visible = false;
      }
    }
  }

  disposeAll() {
    if (!this.stage.available) return;
    for (const entry of this.entries.values()) {
      this.stage.scene.remove(entry.obj);
    }
    this.entries.clear();
  }
}

export class DawEngine {
  /**
   * @param {Object} arrangement { title, duration, bpm, seed, tracks: [...] }
   */
  constructor(arrangement) {
    this.title = arrangement.title || "DAW MV";
    this.duration = arrangement.duration || 16;
    this.bpm = arrangement.bpm || 120;
    this.seed = arrangement.seed || 20260412;
    this.tracks = arrangement.tracks.map((tr) => ({
      mute: false,
      solo: false,
      ...tr,
      blocks: (tr.blocks || []).map((b) => ({
        enabled: true,
        mode: "2d", // "acc" | "2d" | "3d" | "hybrid" | "fx"
        sticky: false,
        params: {},
        ...b,
      })),
    }));
  }

  isTrackAudible(track) {
    const anySolo = this.tracks.some((tr) => tr.solo);
    if (anySolo) return track.solo && !track.mute;
    return !track.mute;
  }

  getActiveBlocks(frame, modeFilter = null) {
    const t = frame * DT;
    const active = [];

    for (const track of this.tracks) {
      if (!this.isTrackAudible(track)) continue;
      for (const block of track.blocks) {
        if (!block.enabled) continue;
        if (modeFilter && !modeFilter(block.mode)) continue;

        const startFrame = Math.round(block.start * FPS);
        const durFrames = Math.max(1, Math.round(block.duration * FPS));
        const endFrame = startFrame + durFrames;

        const inside = frame >= startFrame && frame < endFrame;
        const afterSticky = block.sticky && frame >= endFrame;

        if (inside || afterSticky) {
          const clampedFrame = Math.min(frame, endFrame - 1);
          const localFrame = clampedFrame - startFrame;
          const localT = localFrame * DT;
          const u = durFrames <= 1 ? 1 : constrain(localFrame / (durFrames - 1), 0, 1);
          active.push({
            track,
            block,
            startFrame,
            endFrame,
            localFrame,
            localT,
            u,
            t,
            frame,
            isStickyHold: afterSticky,
          });
        }
      }
    }

    return active;
  }

  // Initial JSON-serializable state for AccumulationTimeline
  createInitialState() {
    return {
      clips: {}, // clipId -> custom serializable object owned by that block
    };
  }

  // Runs inside AccumulationTimeline.step() for every frame (0..targetFrame)
  runAccumulationStep(accCtx, w, h, simState, t, dt, frame, rng, theme) {
    const g = createDrawer(accCtx, w, h);
    const items = this.getActiveBlocks(frame, (m) => m === "acc" || m === "hybrid");

    for (const item of items) {
      const { block } = item;
      const fn = block.onStep || (block.mode === "acc" ? block.fn : null);
      if (typeof fn !== "function") continue;

      if (!simState.clips[block.id]) {
        simState.clips[block.id] = {};
      }

      fn({
        ...item,
        dt,
        g,
        ctx: accCtx,
        width: w,
        height: h,
        store: simState.clips[block.id],
        simState,
        rng,
        theme,
        bpm: this.bpm,
        params: block.params || {},
      });
    }
  }

  // Runs for the visible frame on Three.js 3D layer
  run3DFrame(stage3d, registry, simState, frame, theme) {
    if (!stage3d.available) return;
    registry.beginFrame();

    const items = this.getActiveBlocks(frame, (m) => m === "3d" || m === "hybrid");
    for (const item of items) {
      const { block } = item;
      const fn = block.onRender3D || (block.mode === "3d" ? block.fn : null);
      if (typeof fn !== "function") continue;

      const store = (simState && simState.clips && simState.clips[block.id]) || {};
      const threeApi = {
        THREE,
        stage: stage3d,
        scene: stage3d.scene,
        camera: stage3d.camera,
        mount: (localKey, factoryFn) => registry.mount(block.id, localKey, factoryFn),
      };

      fn({
        ...item,
        dt: DT,
        three: threeApi,
        store,
        simState,
        theme,
        bpm: this.bpm,
        params: block.params || {},
      });
    }

    registry.endFrame();
    stage3d.render();
  }

  // Runs for the visible frame on fresh 2D overlay layer (plus FX blocks like polarity invert)
  run2DFrame(ctx2d, w, h, simState, frame, theme) {
    const g = createDrawer(ctx2d, w, h);
    const items = this.getActiveBlocks(frame, (m) => m === "2d" || m === "hybrid" || m === "fx");

    for (const item of items) {
      const { block } = item;
      const fn = block.onRender2D || (block.mode === "2d" || block.mode === "fx" ? block.fn : null);
      if (typeof fn !== "function") continue;

      const store = (simState && simState.clips && simState.clips[block.id]) || {};
      fn({
        ...item,
        dt: DT,
        g,
        ctx: ctx2d,
        width: w,
        height: h,
        store,
        simState,
        theme,
        bpm: this.bpm,
        params: block.params || {},
      });
    }
  }

  findBlock(blockId) {
    for (const track of this.tracks) {
      for (const block of track.blocks) {
        if (block.id === blockId) return { track, block };
      }
    }
    return null;
  }
}

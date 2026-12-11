// DAW Track & Block (Clip) Execution Engine
// Supports beat-locked blocks (`startBeat`, `durationBeats`) AND second-based blocks (`start`, `duration`),
// across persistent 2D accumulation (`acc`), live 2D (`2d`), Three.js 3D (`3d`), `hybrid`, and `fx`.

import { THREE } from "./stage3d.js";
import { FPS, DT } from "./timeline.js";
import { createDrawer, constrain } from "./p5lite.js";

export class ThreeBlockRegistry {
  constructor(stage3d) {
    this.stage = stage3d;
    this.entries = new Map();
  }

  beginFrame() {
    for (const entry of this.entries.values()) {
      entry.activeThisFrame = false;
    }
  }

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

  disposeClip(clipId) {
    if (!this.stage.available) return;
    const prefix = `${clipId}::`;
    for (const [key, entry] of Array.from(this.entries.entries())) {
      if (key.startsWith(prefix)) {
        this.stage.scene.remove(entry.obj);
        if (entry.obj.geometry && typeof entry.obj.geometry.dispose === "function") {
          entry.obj.geometry.dispose();
        }
        if (entry.obj.material) {
          const mats = Array.isArray(entry.obj.material) ? entry.obj.material : [entry.obj.material];
          mats.forEach((m) => m && typeof m.dispose === "function" && m.dispose());
        }
        this.entries.delete(key);
      }
    }
  }

  disposeAll() {
    if (!this.stage.available) return;
    for (const entry of this.entries.values()) {
      this.stage.scene.remove(entry.obj);
      if (entry.obj.geometry && typeof entry.obj.geometry.dispose === "function") {
        entry.obj.geometry.dispose();
      }
      if (entry.obj.material) {
        const mats = Array.isArray(entry.obj.material) ? entry.obj.material : [entry.obj.material];
        mats.forEach((m) => m && typeof m.dispose === "function" && m.dispose());
      }
    }
    this.entries.clear();
  }
}

export class DawEngine {
  /**
   * @param {Object} project { id, title, bpm, beats, aspect, background, seed, tracks }
   */
  constructor(project, { onError } = {}) {
    this.onError = typeof onError === "function" ? onError : null;
    this.loadProject(project);
  }

  loadProject(project) {
    this.id = project.id || "project-1";
    this.title = project.title || "UNTITLED";
    this.bpm = project.bpm || 120;
    this.totalBeats = project.beats || 32;
    this.aspect = project.aspect || "16:9";
    this.background = project.background || "#000000";
    this.seed = project.seed || 20260412;
    this.loopEnabled = Boolean(project.loopEnabled);
    this.loopStartBeat =
      project.loopStartBeat !== undefined ? Math.max(0, Number(project.loopStartBeat)) : 0;
    this.loopEndBeat =
      project.loopEndBeat !== undefined
        ? Math.min(this.totalBeats, Math.max(this.loopStartBeat + 0.25, Number(project.loopEndBeat)))
        : Math.min(this.totalBeats, 16);

    this.tracks = (project.tracks || []).map((tr) => ({
      mute: false,
      solo: false,
      ...tr,
      blocks: (tr.blocks || []).map((b) => ({
        enabled: true,
        mode: "2d", // "acc" | "2d" | "3d" | "hybrid" | "fx" | "audio"
        sticky: false,
        params: {},
        ...b,
      })),
    }));
  }

  setLoopRange(startBeat, endBeat) {
    const s = Math.max(0, Math.min(this.totalBeats - 0.25, Number(startBeat) || 0));
    const e = Math.max(s + 0.25, Math.min(this.totalBeats, Number(endBeat) || this.totalBeats));
    this.loopStartBeat = +s.toFixed(4);
    this.loopEndBeat = +e.toFixed(4);
  }

  get duration() {
    return (this.totalBeats * 60) / this.bpm;
  }

  setBpm(nextBpm) {
    this.bpm = Math.max(40, Math.min(240, Number(nextBpm) || 120));
  }

  setTotalBeats(nextBeats) {
    this.totalBeats = Math.max(4, Math.min(512, Math.round(Number(nextBeats) || 32)));
  }

  beatToSec(beats) {
    return (beats * 60) / this.bpm;
  }

  secToBeat(sec) {
    return sec * (this.bpm / 60);
  }

  getBlockTiming(block) {
    const startBeat =
      block.startBeat !== undefined ? block.startBeat : this.secToBeat(block.start || 0);
    const durationBeats =
      block.durationBeats !== undefined ? block.durationBeats : this.secToBeat(block.duration || 1);
    const startSec = this.beatToSec(startBeat);
    const durationSec = this.beatToSec(durationBeats);
    return { startBeat, durationBeats, startSec, durationSec };
  }

  isTrackAudible(track) {
    const anySolo = this.tracks.some((tr) => tr.solo);
    if (anySolo) return track.solo && !track.mute;
    return !track.mute;
  }

  getActiveBlocks(frame, modeFilter = null) {
    const t = frame * DT;
    const beat = this.secToBeat(t);
    const active = [];

    for (const track of this.tracks) {
      if (!this.isTrackAudible(track)) continue;
      for (const block of track.blocks) {
        if (!block.enabled) continue;
        if (modeFilter && !modeFilter(block.mode)) continue;

        const { startSec, durationSec, startBeat, durationBeats } = this.getBlockTiming(block);
        const startFrame = Math.round(startSec * FPS);
        const durFrames = Math.max(1, Math.round(durationSec * FPS));
        const endFrame = startFrame + durFrames;

        const inside = frame >= startFrame && frame < endFrame;
        const afterSticky = block.sticky && frame >= endFrame;

        if (inside || afterSticky) {
          const clampedFrame = Math.min(frame, endFrame - 1);
          const localFrame = clampedFrame - startFrame;
          const localT = localFrame * DT;
          const localBeat = this.secToBeat(localT);
          const u = durFrames <= 1 ? 1 : constrain(localFrame / (durFrames - 1), 0, 1);
          active.push({
            track,
            block,
            startFrame,
            endFrame,
            localFrame,
            localT,
            localBeat,
            startBeat,
            durationBeats,
            u,
            t,
            beat,
            frame,
            isStickyHold: afterSticky,
          });
        }
      }
    }

    return active;
  }

  createInitialState() {
    return { clips: {} };
  }

  _safeInvoke(block, fn, payload) {
    try {
      fn(payload);
    } catch (err) {
      if (this.onError) this.onError(block, err);
    }
  }

  runAccumulationStep(accCtx, w, h, simState, t, dt, frame, rng) {
    const g = createDrawer(accCtx, w, h);
    const items = this.getActiveBlocks(frame, (m) => m === "acc" || m === "hybrid");

    for (const item of items) {
      const { block } = item;
      const fn = block.onStep || (block.mode === "acc" ? block.fn : null);
      if (typeof fn !== "function") continue;

      if (!simState.clips[block.id]) simState.clips[block.id] = {};

      this._safeInvoke(block, fn, {
        ...item,
        dt,
        g,
        ctx: accCtx,
        width: w,
        height: h,
        store: simState.clips[block.id],
        simState,
        rng,
        bpm: this.bpm,
        params: block.params || {},
      });
    }
  }

  run3DFrame(stage3d, registry, simState, frame) {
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

      this._safeInvoke(block, fn, {
        ...item,
        dt: DT,
        three: threeApi,
        THREE,
        store,
        simState,
        bpm: this.bpm,
        params: block.params || {},
      });
    }

    registry.endFrame();
    stage3d.render();
  }

  run2DFrame(ctx2d, w, h, simState, frame) {
    const g = createDrawer(ctx2d, w, h);
    const items = this.getActiveBlocks(frame, (m) => m === "2d" || m === "hybrid" || m === "fx");

    for (const item of items) {
      const { block } = item;
      const fn = block.onRender2D || (block.mode === "2d" || block.mode === "fx" ? block.fn : null);
      if (typeof fn !== "function") continue;

      const store = (simState && simState.clips && simState.clips[block.id]) || {};
      this._safeInvoke(block, fn, {
        ...item,
        dt: DT,
        g,
        ctx: ctx2d,
        width: w,
        height: h,
        store,
        simState,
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

  serialize() {
    return {
      id: this.id,
      title: this.title,
      bpm: this.bpm,
      beats: this.totalBeats,
      aspect: this.aspect,
      background: this.background,
      seed: this.seed,
      loopEnabled: Boolean(this.loopEnabled),
      loopStartBeat: this.loopStartBeat,
      loopEndBeat: this.loopEndBeat,
      updatedAt: new Date().toISOString(),
      tracks: this.tracks.map((tr) => ({
        id: tr.id,
        name: tr.name,
        kind: tr.kind || "visual",
        mute: Boolean(tr.mute),
        solo: Boolean(tr.solo),
        blocks: tr.blocks.map((b) => {
          const out = {
            id: b.id,
            name: b.name,
            presetId: b.presetId || null,
            startBeat: b.startBeat,
            durationBeats: b.durationBeats,
            mode: b.mode,
            sticky: Boolean(b.sticky),
            enabled: b.enabled !== false,
            color: b.color || "#6A6382",
            params: b.params ? JSON.parse(JSON.stringify(b.params)) : {},
          };
          if (b.mode === "audio") {
            out.audioId = b.audioId || null;
            out.fileName = b.fileName || b.name;
            out.trimStartSec = Number(b.trimStartSec || 0);
          }
          return out;
        }),
      })),
    };
  }
}

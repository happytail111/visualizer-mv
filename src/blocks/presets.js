// ============================================================================
// src/blocks/presets.js — Unified File-Based Block Registry & Live Code Compiler
// All blocks (no built-in distinction) are stored as paired files:
//   blocks/<id>.json  (metadata, paramDefs, defaults, codeFile)
//   blocks/<id>.js    (executable JS/GLSL code)
// Group blocks (kind === "group") store their child composition in <id>.json.
// ============================================================================

import * as p5lite from "../engine/p5lite.js";

/**
 * Splits an in-memory preset into its on-disk JSON metadata and JS code file.
 */
export function splitPresetFiles(preset) {
  const meta = JSON.parse(JSON.stringify(preset));
  const rawCode = typeof meta.code === "string" ? meta.code : "";
  delete meta.code;
  delete meta.source;
  delete meta.baseBuiltinId;

  if (meta.kind === "group") {
    delete meta.codeFile;
    return { meta, code: null };
  }

  meta.codeFile = `${meta.id}.js`;
  const normalizedCode = rawCode.length > 0 ? `${rawCode.replace(/\s+$/, "")}\n` : "";
  return { meta, code: normalizedCode };
}

/**
 * Merges parsed JSON metadata and optional JS file text into an in-memory preset.
 */
export function mergePresetFiles(meta, jsCode = null) {
  const preset = JSON.parse(JSON.stringify(meta));
  delete preset.source;
  if (preset.kind === "group") {
    delete preset.code;
    delete preset.codeFile;
    return preset;
  }
  const code = typeof jsCode === "string" ? jsCode : typeof preset.code === "string" ? preset.code : "";
  preset.code = code;
  preset.codeFile = preset.codeFile || `${preset.id}.js`;
  return preset;
}

export function compilePresetCode(code) {
  try {
    const rawFn = new Function(
      "api",
      "p5",
      `"use strict";
const { g, ctx, width, height, three, THREE, t, dt, beat, localBeat, startBeat, durationBeats, u, frame, bpm, params, store, rng, isStickyHold } = api;
${code}`
    );
    return {
      ok: true,
      fn: (api) => rawFn(api, p5lite),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      fn: null,
      error: err && err.message ? err.message : String(err),
    };
  }
}

function resolveGroupPresetRunner(preset, presetMap = null) {
  const children = Array.isArray(preset.children) ? preset.children : [];
  const compiledChildren = children.map((ch, idx) => {
    const livePreset = presetMap && ch.presetId ? presetMap[ch.presetId] : null;
    const childPreset = livePreset || ch.presetSnapshot || null;
    const runner = childPreset ? resolvePresetRunner(childPreset, presetMap) : { ok: false };
    return {
      idx,
      offsetBeat: Number(ch.offsetBeat || 0),
      durationBeats: Number(ch.durationBeats || 4),
      mode: ch.mode || (childPreset && childPreset.mode) || "2d",
      sticky: Boolean(ch.sticky),
      params: ch.params ? JSON.parse(JSON.stringify(ch.params)) : {},
      runner,
    };
  });

  const runChildren = (phase, payload) => {
    const { beat, startBeat, bpm, three, store } = payload;

    for (const ch of compiledChildren) {
      if (!ch.runner || !ch.runner.ok) continue;

      const wantsPhase =
        (phase === "acc" && (ch.mode === "acc" || ch.mode === "hybrid")) ||
        (phase === "3d" && (ch.mode === "3d" || ch.mode === "hybrid")) ||
        (phase === "2d" && (ch.mode === "2d" || ch.mode === "fx" || ch.mode === "hybrid"));
      if (!wantsPhase) continue;

      const childStartBeat = startBeat + ch.offsetBeat;
      const childEndBeat = childStartBeat + ch.durationBeats;
      const inside = beat >= childStartBeat && beat < childEndBeat;
      const afterSticky = ch.sticky && beat >= childEndBeat;
      if (!inside && !afterSticky) continue;

      const clampedBeat = Math.min(beat, childEndBeat);
      const localBeat = Math.max(0, clampedBeat - childStartBeat);
      const localT = (localBeat * 60) / (bpm || 120);
      const u = ch.durationBeats > 0 ? Math.max(0, Math.min(1, localBeat / ch.durationBeats)) : 1;

      const childFn =
        phase === "acc"
          ? ch.runner.onStep || ch.runner.fn
          : phase === "3d"
          ? ch.runner.onRender3D || ch.runner.fn
          : ch.runner.onRender2D || ch.runner.fn;
      if (typeof childFn !== "function") continue;

      const subKey = `g${ch.idx}`;
      if (store && !store[subKey]) store[subKey] = {};

      const childThree = three
        ? {
            ...three,
            mount: (localKey, factoryFn) => three.mount(`${subKey}::${localKey}`, factoryFn),
          }
        : undefined;

      childFn({
        ...payload,
        startBeat: childStartBeat,
        durationBeats: ch.durationBeats,
        localBeat,
        localT,
        u,
        isStickyHold: afterSticky,
        three: childThree,
        store: store ? store[subKey] : {},
        params: ch.params,
      });
    }
  };

  return {
    ok: true,
    fn: null,
    onStep: (payload) => runChildren("acc", payload),
    onRender3D: (payload) => runChildren("3d", payload),
    onRender2D: (payload) => runChildren("2d", payload),
    error: null,
  };
}

/**
 * Resolves a block preset into executable runner(s).
 * Returns { ok, fn, onStep?, onRender3D?, onRender2D?, error }.
 */
export function resolvePresetRunner(preset, presetMap = null) {
  if (!preset) {
    return { ok: false, fn: null, error: "Preset not found" };
  }
  if (preset.kind === "group" && Array.isArray(preset.children)) {
    return resolveGroupPresetRunner(preset, presetMap);
  }
  return compilePresetCode(preset.code || "");
}

/**
 * Hydrates a serialized project JSON with live executable functions from presetMap.
 * Merges preset defaults into block.params without mutating the original preset.
 */
export function hydrateProject(projectData, presetMap) {
  const errors = [];
  const hydrated = {
    ...projectData,
    tracks: (projectData.tracks || []).map((tr) => ({
      ...tr,
      kind: tr.kind || "visual",
      blocks: (tr.blocks || []).map((blk) => {
        if (blk.mode === "audio") {
          return {
            ...blk,
            mode: "audio",
            trimStartSec: Number(blk.trimStartSec || 0),
            params: { gain: 1.0, ...(blk.params || {}) },
            fn: null,
          };
        }
        const preset = presetMap[blk.presetId] || null;
        const mergedParams = {
          ...(preset && preset.defaults ? JSON.parse(JSON.stringify(preset.defaults)) : {}),
          ...(blk.params ? JSON.parse(JSON.stringify(blk.params)) : {}),
        };
        const resolved = resolvePresetRunner(preset, presetMap);
        if (!resolved.ok) {
          errors.push({ blockId: blk.id, presetId: blk.presetId, error: resolved.error });
        }
        return {
          ...blk,
          mode: (preset && preset.mode) || blk.mode || "2d",
          params: mergedParams,
          fn: resolved.ok ? resolved.fn : () => {},
          onStep: resolved.ok ? resolved.onStep || null : null,
          onRender3D: resolved.ok ? resolved.onRender3D || null : null,
          onRender2D: resolved.ok ? resolved.onRender2D || null : null,
        };
      }),
    })),
  };
  return { project: hydrated, errors };
}

export function slugifyId(text, prefix = "blk") {
  const cleaned = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${cleaned || "item"}-${suffix}`;
}

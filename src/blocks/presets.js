// ============================================================================
// src/blocks/presets.js — Decoupled Block Preset Registry & Live Code Compiler
// Separates reusable block definitions (built-in + custom JS/GLSL presets)
// from individual MV project files so blocks can be edited live and shared
// across projects or synced as standalone JSON files.
// ============================================================================

import {
  thinFilmOrb,
  thinFilmSequence,
  THIN_FILM_DEFAULTS,
  THIN_FILM_SEQ_PARAM_DEFS,
  THIN_FILM_SINGLE_PARAM_DEFS,
} from "./thinFilmOrb.js";
import * as p5lite from "../engine/p5lite.js";

const BUILTIN_FACTORIES = {
  "thin-film-sequence": () => thinFilmSequence(),
  "thin-film-orb": () => thinFilmOrb(),
};

export const STARTER_CUSTOM_PRESETS = [
  {
    id: "custom-2d-pulse",
    name: "2D Pulse Grid",
    mode: "2d",
    color: "#3F7D6A",
    source: "custom",
    description: "拍に合わせて収縮する2Dグリッド（編集・複製用テンプレート）",
    paramDefs: [
      { key: "cols", label: "列数", type: "range", min: 2, max: 16, step: 1, digits: 0 },
      { key: "rows", label: "行数", type: "range", min: 2, max: 10, step: 1, digits: 0 },
      { key: "size", label: "サイズ", type: "range", min: 4, max: 80, step: 1, digits: 0 },
      { key: "strokeWidth", label: "線の太さ", type: "range", min: 0.5, max: 6, step: 0.5, digits: 1 },
      { key: "alpha", label: "不透明度", type: "range", min: 0.05, max: 1.0, step: 0.05, digits: 2 },
    ],
    defaults: {
      cols: 8,
      rows: 5,
      size: 24,
      strokeWidth: 1.5,
      alpha: 0.85,
    },
    code: `// 利用可能: g, ctx, width, height, t, dt, beat, localBeat, u, frame, bpm, params, store, p5
const cols = Math.max(1, Math.round(params.cols ?? 8));
const rows = Math.max(1, Math.round(params.rows ?? 5));
const beatPulse = Math.pow(1 - (beat % 1), 3);
const sz = (params.size ?? 24) * (0.45 + 0.55 * beatPulse);

ctx.save();
ctx.strokeStyle = \`rgba(255, 255, 255, \${params.alpha ?? 0.85})\`;
ctx.lineWidth = params.strokeWidth ?? 1.5;

for (let y = 0; y < rows; y++) {
  for (let x = 0; x < cols; x++) {
    const cx = ((x + 0.5) / cols) * width;
    const cy = ((y + 0.5) / rows) * height;
    const phase = Math.sin(t * 2.5 + x * 0.6 + y * 0.4) * 0.5 + 0.5;
    const r = sz * (0.5 + 0.5 * phase);
    ctx.strokeRect(cx - r / 2, cy - r / 2, r, r);
  }
}
ctx.restore();`,
  },
  {
    id: "custom-acc-trails",
    name: "Acc Ink Dots",
    mode: "acc",
    color: "#B45348",
    source: "custom",
    description: "時間経過で画面に蓄積していく2Dドット（巻き戻し完全対応）",
    paramDefs: [
      { key: "stepBeats", label: "発生間隔 (拍)", type: "range", min: 0.125, max: 2.0, step: 0.125, digits: 3 },
      { key: "radius", label: "半径", type: "range", min: 2, max: 40, step: 1, digits: 0 },
      { key: "alpha", label: "不透明度", type: "range", min: 0.1, max: 1.0, step: 0.05, digits: 2 },
    ],
    defaults: {
      stepBeats: 0.25,
      radius: 10,
      alpha: 0.75,
    },
    code: `// acc モード: 蓄積キャンバスに描画（rng を使うと巻き戻し再現性が100%保たれます）
const step = Math.max(0.0625, params.stepBeats ?? 0.25);
const idx = Math.floor(localBeat / step);
if (store.lastIdx === idx) return;
store.lastIdx = idx;

const x = rng() * width;
const y = rng() * height;
const hue = Math.floor(rng() * 360);
const r = params.radius ?? 10;

ctx.save();
ctx.fillStyle = \`hsla(\${hue}, 90%, 65%, \${params.alpha ?? 0.75})\`;
ctx.beginPath();
ctx.arc(x, y, r, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`,
  },
  {
    id: "custom-3d-shader",
    name: "3D Ring Shader",
    mode: "3d",
    color: "#4B6996",
    source: "custom",
    description: "Three.js + GLSL シェーダーをライブ編集できる3Dテンプレート",
    paramDefs: [
      { key: "radius", label: "半径", type: "range", min: 0.3, max: 3.5, step: 0.05, digits: 2 },
      { key: "thickness", label: "リング幅", type: "range", min: 0.01, max: 0.3, step: 0.005, digits: 3 },
      { key: "speed", label: "速度", type: "range", min: 0.0, max: 4.0, step: 0.1, digits: 1 },
      { key: "hue", label: "色相", type: "range", min: 0.0, max: 1.0, step: 0.01, digits: 2 },
    ],
    defaults: {
      radius: 1.8,
      thickness: 0.05,
      speed: 1.2,
      hue: 0.55,
    },
    code: `// 3d モード: three.mount(key, (THREE) => mesh) でオブジェクトを自動管理
const mesh = three.mount("ringPlane", (THREE) => {
  const geo = new THREE.PlaneGeometry(5.0, 5.0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uThickness: { value: 0.05 },
      uHue: { value: 0.55 },
    },
    vertexShader: \`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    \`,
    fragmentShader: \`
      precision highp float;
      uniform float uTime;
      uniform float uThickness;
      uniform float uHue;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float target = 0.65 + 0.08 * sin(a * 4.0 + uTime * 2.0);
        float ring = smoothstep(uThickness, 0.0, abs(r - target));
        vec3 col = 0.55 + 0.45 * cos(6.28318 * (uHue + a / 6.28318 + vec3(0.0, 0.33, 0.67)));
        gl_FragColor = vec4(col, ring * 0.92);
      }
    \`,
  });
  return new THREE.Mesh(geo, mat);
});
if (!mesh) return;

const scale = (params.radius ?? 1.8) / 1.8;
mesh.scale.set(scale, scale, 1);
mesh.material.uniforms.uTime.value = t * (params.speed ?? 1.2);
mesh.material.uniforms.uThickness.value = params.thickness ?? 0.05;
mesh.material.uniforms.uHue.value = params.hue ?? 0.55;`,
  },
];

export const BUILTIN_PRESETS = [
  {
    id: "thin-film-sequence",
    name: "Thin Film Sequence",
    mode: "3d",
    color: "#6A6382",
    source: "builtin",
    description: "等間隔グリッド螺旋／円形螺旋／分散で出現する24色光学オーブ群",
    paramDefs: THIN_FILM_SEQ_PARAM_DEFS,
    defaults: {
      layout: "squareSpiral",
      stepBeats: 0.25,
      radius: 0.52,
      spacing: 1.18,
      enterBeats: 0.9,
      clockwise: true,
      seed: 156.16,
      ...THIN_FILM_DEFAULTS,
    },
    code: "",
  },
  {
    id: "thin-film-orb",
    name: "Thin Film Orb (Single)",
    mode: "3d",
    color: "#527C72",
    source: "builtin",
    description: "単体の正円・薄膜光学オーブ（任意座標・サイズに個別配置）",
    paramDefs: THIN_FILM_SINGLE_PARAM_DEFS,
    defaults: {
      x: 0,
      y: 0,
      z: 0.2,
      radius: 0.85,
      spectrum: 0.56,
      enterBeats: 2.0,
      spins: 1.1,
      seed: 1.73,
      ...THIN_FILM_DEFAULTS,
    },
    code: "",
  },
];

export function createDefaultPresetMap() {
  const map = {};
  for (const p of BUILTIN_PRESETS) {
    map[p.id] = JSON.parse(JSON.stringify(p));
  }
  for (const p of STARTER_CUSTOM_PRESETS) {
    map[p.id] = JSON.parse(JSON.stringify(p));
  }
  return map;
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

function resolveGroupPresetRunner(preset) {
  const children = Array.isArray(preset.children) ? preset.children : [];
  const compiledChildren = children.map((ch, idx) => {
    const childPreset = ch.presetSnapshot || null;
    const runner = childPreset ? resolvePresetRunner(childPreset) : { ok: false };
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
    const groupElapsedBeat = beat - startBeat;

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
export function resolvePresetRunner(preset) {
  if (!preset) {
    return { ok: false, fn: null, error: "Preset not found" };
  }
  if (preset.kind === "group" && Array.isArray(preset.children)) {
    return resolveGroupPresetRunner(preset);
  }
  if (preset.source === "builtin" && BUILTIN_FACTORIES[preset.id]) {
    return { ok: true, fn: BUILTIN_FACTORIES[preset.id](), error: null };
  }
  if (preset.baseBuiltinId && BUILTIN_FACTORIES[preset.baseBuiltinId]) {
    return { ok: true, fn: BUILTIN_FACTORIES[preset.baseBuiltinId](), error: null };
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
        const resolved = resolvePresetRunner(preset);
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

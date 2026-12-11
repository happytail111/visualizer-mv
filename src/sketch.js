// ============================================================================
// src/sketch.js — YOUR CREATIVE CODING CANVAS (Study 00: 3D + 2D Accumulation)
//
// Everything is driven deterministically by time `t` (0..duration) and
// fixed-step accumulation `stepAccumulation(...)` with automatic snapshot caching.
// Scrubbing the timeline backward or forward replays this exact sketch bit-for-bit.
// ============================================================================

import { THREE } from "./engine/stage3d.js";
import { easeOutExpo, map, noise2D } from "./engine/p5lite.js";

export const SKETCH_META = {
  title: "STUDY 00 // ACCUMULATION",
  duration: 16, // seconds (16s @ 60fps = 960 frames)
  bpm: 120,
  seed: 20260412,
};

export const THEMES = {
  paper: {
    name: "PAPER",
    bg: "#F3F2ED",
    ink: "#111114",
    inkSoft: "rgba(17, 17, 20, 0.22)",
    grid: "rgba(17, 17, 20, 0.10)",
    accent1: "#E53524", // Vermilion
    accent2: "#1652F0", // Cobalt
    hexInk: 0x111114,
    hexSoft: 0x999890,
    hexAccent1: 0xe53524,
    hexAccent2: 0x1652f0,
  },
  dark: {
    name: "DARK",
    bg: "#0B0B0D",
    ink: "#F3F2ED",
    inkSoft: "rgba(243, 242, 237, 0.24)",
    grid: "rgba(243, 242, 237, 0.11)",
    accent1: "#FF3B1D",
    accent2: "#2563FF",
    hexInk: 0xf3f2ed,
    hexSoft: 0x55565e,
    hexAccent1: 0xff3b1d,
    hexAccent2: 0x2563ff,
  },
};

// ----------------------------------------------------------------------------
// 1. INITIAL STATE (at frame 0, t = 0.00s)
//    Must be plain JSON-serializable data so Snapshot Cache can clone it!
// ----------------------------------------------------------------------------
export function initState(w, h, rng) {
  const cols = 8;
  const rows = 5;
  return {
    cols,
    rows,
    // Two deterministic pen agents that leave persistent ink trails over time
    agents: [
      { x: w * 0.25, y: h * 0.5, vx: 1.4, vy: 0.9, prevX: w * 0.25, prevY: h * 0.5 },
      { x: w * 0.75, y: h * 0.5, vx: -1.2, vy: -1.1, prevX: w * 0.75, prevY: h * 0.5 },
    ],
    // Discrete accumulated events (shared by both 2D stamps and 3D spawned nodes!)
    stamps: [],
    lastBeatIdx: -1,
    lastHalfBeatIdx: -1,
    seedOffset: rng.range(0, 100),
  };
}

// ----------------------------------------------------------------------------
// 2. TRUE ACCUMULATION STEP (runs once per 1/60s frame onto persistent 2D canvas)
//    Never clears! Everything drawn here stays on the canvas as `t` progresses,
//    and automatically rewinds via Snapshot Cache when scrubbing backward.
// ----------------------------------------------------------------------------
export function stepAccumulation(g, state, t, dt, frame, rng, theme) {
  const { width: w, height: h } = g;
  const minDim = Math.min(w, h);
  const pad = Math.max(18, Math.round(minDim * 0.06));
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;

  const beatFloat = t * (SKETCH_META.bpm / 60);
  const beatIdx = Math.floor(beatFloat);
  const halfBeatIdx = Math.floor(beatFloat * 2);

  // Frame 0: lay down subtle architectural grid once onto the accumulation sheet
  if (frame === 0) {
    g.push();
    g.stroke(theme.grid, 1);
    for (let i = 0; i <= state.cols; i++) {
      const gx = pad + (innerW * i) / state.cols;
      g.line(gx, pad, gx, h - pad);
    }
    for (let j = 0; j <= state.rows; j++) {
      const gy = pad + (innerH * j) / state.rows;
      g.line(pad, gy, w - pad, gy);
    }
    g.pop();
    return;
  }

  // Continuous p5-style noise-steered hairline trajectories accumulating every frame
  for (let idx = 0; idx < state.agents.length; idx++) {
    const a = state.agents[idx];
    a.prevX = a.x;
    a.prevY = a.y;

    const n = noise2D(a.x * 0.008 + state.seedOffset + idx * 11, a.y * 0.008 + t * 0.35);
    const angle = n * Math.PI * 4 + (idx === 0 ? 0 : Math.PI);
    const speed = minDim * 0.0065;

    a.x += Math.cos(angle) * speed;
    a.y += Math.sin(angle) * speed;

    // Bounce cleanly inside margin frame
    if (a.x < pad + 6 || a.x > w - pad - 6) {
      a.x = Math.max(pad + 6, Math.min(w - pad - 6, a.x));
      a.prevX = a.x;
    }
    if (a.y < pad + 6 || a.y > h - pad - 6) {
      a.y = Math.max(pad + 6, Math.min(h - pad - 6, a.y));
      a.prevY = a.y;
    }

    // Persistent fine ink trajectory line
    g.push();
    g.stroke(idx === 0 ? theme.inkSoft : theme.grid, 1.1);
    g.line(a.prevX, a.prevY, a.x, a.y);
    g.pop();
  }

  // Every half-beat: accumulate a crisp geometric micro-mark (tick / dot / connector)
  if (halfBeatIdx > state.lastHalfBeatIdx) {
    state.lastHalfBeatIdx = halfBeatIdx;
    const gx = pad + (innerW * rng.int(0, state.cols)) / state.cols;
    const gy = pad + (innerH * rng.int(0, state.rows)) / state.rows;

    g.push();
    g.stroke(theme.ink, 1);
    g.noFill();
    g.cross(gx, gy, 7);

    // Connect agent 0 to the snapped grid intersection with a razor-thin architectural line
    const a0 = state.agents[0];
    g.stroke(theme.inkSoft, 0.75);
    g.line(a0.x, a0.y, gx, gy);
    g.pop();
  }

  // Every full beat: accumulate a bold primitive stamp (Circle / Triangle / Square)
  // AND record it in `state.stamps` so Three.js 3D layer stays 100% synchronized!
  if (beatIdx > state.lastBeatIdx) {
    state.lastBeatIdx = beatIdx;

    const col = rng.int(1, state.cols - 1);
    const row = rng.int(1, state.rows - 1);
    const x = pad + (innerW * col) / state.cols;
    const y = pad + (innerH * row) / state.rows;
    const kind = beatIdx % 3; // 0: circle, 1: square, 2: triangle
    const colorRole = beatIdx % 4 === 0 ? "accent1" : beatIdx % 4 === 2 ? "accent2" : "ink";
    const size = minDim * rng.range(0.032, 0.068);

    // Store normalized 3D coordinates so Three.js builds its own 3D accumulation in lockstep
    state.stamps.push({
      beatIdx,
      kind,
      colorRole,
      nx: (col / state.cols - 0.5) * 4.4,
      ny: (0.5 - row / state.rows) * 2.8,
      nz: rng.range(-1.5, 1.5),
      scale: rng.range(0.18, 0.42),
      rotY: rng.int(0, 3) * (Math.PI / 2),
    });

    const fillColor =
      colorRole === "accent1" ? theme.accent1 : colorRole === "accent2" ? theme.accent2 : theme.ink;

    g.push();
    g.translate(x, y);
    if (kind === 0) {
      g.fill(fillColor);
      g.noStroke();
      g.circle(0, 0, size);
    } else if (kind === 1) {
      g.noFill();
      g.stroke(fillColor, 1.6);
      g.rectCenter(0, 0, size, size);
      g.fill(fillColor);
      g.noStroke();
      g.rectCenter(0, 0, size * 0.35, size * 0.35);
    } else {
      g.rotate(rng.int(0, 3) * (Math.PI / 2));
      g.fill(fillColor);
      g.noStroke();
      const s = size * 0.55;
      g.triangle(-s, -s, s, -s, -s, s);
    }
    g.pop();
  }
}

// ----------------------------------------------------------------------------
// 3. THREE.JS 3D LAYER (pure function of `t` + `state.stamps`)
//    Automatically syncs with timeline scrubbing forward & backward!
// ----------------------------------------------------------------------------
export function setup3D(stage) {
  if (!stage.available) return null;
  const { scene } = stage;

  const root = new THREE.Group();
  scene.add(root);

  // Architectural outer wireframe bounding cube
  const outerGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(3.2, 3.2, 3.2));
  const outerMat = new THREE.LineBasicMaterial({ color: 0x111114, transparent: true, opacity: 0.45 });
  const outerBox = new THREE.LineSegments(outerGeo, outerMat);
  root.add(outerBox);

  // Inner kinetic octahedron (solid flat-shaded core + sharp wireframe shell)
  const coreGeo = new THREE.OctahedronGeometry(0.95, 0);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xe53524, wireframe: false });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  root.add(coreMesh);

  const coreWireGeo = new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.18, 0));
  const coreWireMat = new THREE.LineBasicMaterial({ color: 0x111114 });
  const coreWire = new THREE.LineSegments(coreWireGeo, coreWireMat);
  root.add(coreWire);

  // Pre-allocated pool of 3D accumulated primitive nodes (synced with state.stamps)
  const MAX_NODES = 64;
  const boxEdgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const boxSolidGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
  const nodePool = [];

  for (let i = 0; i < MAX_NODES; i++) {
    const group = new THREE.Group();
    const wire = new THREE.LineSegments(
      boxEdgeGeo,
      new THREE.LineBasicMaterial({ color: 0x111114 })
    );
    const solid = new THREE.Mesh(
      boxSolidGeo,
      new THREE.MeshBasicMaterial({ color: 0x1652f0 })
    );
    group.add(wire);
    group.add(solid);
    group.visible = false;
    root.add(group);
    nodePool.push({ group, wire, solid });
  }

  return { root, outerBox, outerMat, coreMesh, coreMat, coreWire, coreWireMat, nodePool };
}

export function render3D(stage, rig, state, t, theme) {
  if (!stage.available || !rig) return;

  const beatFloat = t * (SKETCH_META.bpm / 60);
  const beatIdx = Math.floor(beatFloat);
  const beatFrac = beatFloat - beatIdx;
  const snap = easeOutExpo(Math.min(1, beatFrac * 2.2));

  // Sync material palette with current theme
  rig.outerMat.color.setHex(theme.hexInk);
  rig.coreWireMat.color.setHex(theme.hexInk);
  rig.coreMat.color.setHex(beatIdx % 4 === 0 ? theme.hexAccent1 : beatIdx % 4 === 2 ? theme.hexAccent2 : theme.hexInk);

  // Subtle step-quantized architectural rotation driven directly by `t`
  rig.root.rotation.y = (beatIdx + snap) * (Math.PI / 8);
  rig.root.rotation.x = Math.sin(t * 0.45) * 0.18;

  // Inner core snaps cleanly 45° on every beat
  rig.coreMesh.rotation.y = -(beatIdx + snap) * (Math.PI / 4);
  rig.coreWire.rotation.z = (beatIdx + snap) * (Math.PI / 4);
  const pulse = 1 + (1 - snap) * 0.18;
  rig.coreMesh.scale.setScalar(pulse * 0.72);
  rig.coreWire.scale.setScalar(pulse);

  // Mirror accumulated `state.stamps` into 3D space (grows as t increases, shrinks cleanly on rewind!)
  const count = state ? state.stamps.length : 0;
  for (let i = 0; i < rig.nodePool.length; i++) {
    const item = rig.nodePool[i];
    if (i < count) {
      const st = state.stamps[i];
      item.group.visible = true;
      item.group.position.set(st.nx, st.ny, st.nz);
      item.group.scale.setScalar(st.scale);
      item.group.rotation.y = st.rotY + t * 0.25;
      item.wire.material.color.setHex(theme.hexInk);
      const hex =
        st.colorRole === "accent1"
          ? theme.hexAccent1
          : st.colorRole === "accent2"
          ? theme.hexAccent2
          : theme.hexInk;
      item.solid.material.color.setHex(hex);
    } else {
      item.group.visible = false;
    }
  }

  stage.render();
}

// ----------------------------------------------------------------------------
// 4. CRISP 2D OVERLAY (stateless, drawn fresh every frame on top of 3D + Accumulation)
// ----------------------------------------------------------------------------
export function renderOverlay(g, state, t, meta, theme) {
  const { width: w, height: h } = g;
  const minDim = Math.min(w, h);
  const pad = Math.max(18, Math.round(minDim * 0.06));

  // Active pen heads (shows live position of accumulation agents)
  if (state && state.agents) {
    for (let i = 0; i < state.agents.length; i++) {
      const a = state.agents[i];
      g.push();
      g.fill(i === 0 ? theme.accent1 : theme.accent2);
      g.noStroke();
      g.circle(a.x, a.y, 6);
      g.pop();
    }
  }

  if (!meta.showHud) return;

  // Swiss outer registration border & corner crop marks
  g.push();
  g.stroke(theme.grid, 1);
  g.noFill();
  g.rect(pad, pad, w - pad * 2, h - pad * 2);

  g.stroke(theme.ink, 1);
  const corners = [
    [pad, pad],
    [w - pad, pad],
    [pad, h - pad],
    [w - pad, h - pad],
  ];
  for (const [cx, cy] of corners) {
    g.cross(cx, cy, 10);
  }

  // Minimal technical metadata
  const fs = Math.max(9, Math.min(11, Math.floor(minDim * 0.025)));
  g.fill(theme.ink);
  g.noStroke();
  g.text(SKETCH_META.title, pad + 8, pad + 6, { size: fs, weight: 600, align: "left", baseline: "top" });
  g.text(
    `t=${t.toFixed(2)}s  F${String(meta.frame).padStart(3, "0")}  STAMPS:${String(state ? state.stamps.length : 0).padStart(2, "0")}`,
    w - pad - 8,
    pad + 6,
    { size: fs, weight: 600, align: "right", baseline: "top" }
  );

  // Thin progress hairline at bottom of frame
  const prog = map(t, 0, SKETCH_META.duration, 0, w - pad * 2 - 16, true);
  g.fill(theme.grid);
  g.rect(pad + 8, h - pad - 8, w - pad * 2 - 16, 2);
  g.fill(theme.accent1);
  g.rect(pad + 8, h - pad - 8, prog, 2);
  g.pop();
}

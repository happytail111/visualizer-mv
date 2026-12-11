// ============================================================================
// src/arrangement.js — DAW-STYLE MV ARRANGEMENT
//
// Arrange tracks & blocks along the timeline (in seconds or beats via `B(n)`).
// Every block can use a library helper from `src/blocks.js` OR any custom JS
// function `fn(ctx)` / `{ onStep, onRender3D, onRender2D }`!
// ============================================================================

import {
  gridBase,
  inkTrail,
  beatStamps,
  movePrimitive,
  sweepLine,
  cube3D,
  octaCore3D,
  polarityFlash,
} from "./blocks.js";
import { easeOutExpo, lerp } from "./engine/p5lite.js";

const BPM = 120;
const B = (beats) => beats * (60 / BPM); // helper: convert musical beats -> seconds

// Example of a COMPLEX CUSTOM HYBRID BLOCK written directly as user code:
// Accumulates connecting ink nodes on 2D canvas AND spawns matching 3D cubes in Three.js!
const customHybridOrbitBlock = {
  id: "custom-hybrid-orbit",
  name: "CUSTOM: ORBIT BUILD",
  start: B(12), // 6.0s
  duration: B(16), // 8.0s
  mode: "hybrid",
  color: "#1652F0",
  // Runs every frame onto persistent 2D accumulation canvas (snapshot-cached!)
  onStep({ g, width: w, height: h, localT, bpm, store, rng, theme }) {
    const step = Math.floor(localT * (bpm / 60) * 2); // 8th-note steps
    if (store.lastStep === step) return;
    store.lastStep = step;
    if (!store.nodes) store.nodes = [];

    const angle = step * 0.72;
    const rad = Math.min(w, h) * (0.14 + (step % 5) * 0.055);
    const x = w / 2 + Math.cos(angle) * rad;
    const y = h / 2 + Math.sin(angle) * rad;

    const prev = store.nodes[store.nodes.length - 1];
    store.nodes.push({
      x,
      y,
      nx: Math.cos(angle) * (1.2 + (step % 4) * 0.35),
      ny: Math.sin(angle) * (0.9 + (step % 3) * 0.3),
      nz: rng.range(-1.2, 1.2),
      accent: step % 4 === 0,
    });

    g.push();
    if (prev) {
      g.stroke(theme.inkSoft, 1);
      g.line(prev.x, prev.y, x, y);
    }
    g.fill(step % 4 === 0 ? theme.accent1 : theme.ink);
    g.noStroke();
    g.circle(x, y, step % 4 === 0 ? 10 : 5);
    g.pop();
  },
  // Mirrors the accumulated `store.nodes` into Three.js 3D cubes!
  onRender3D({ three, store, t, theme }) {
    const pool = three.mount("orbitPool", (THREE) => {
      const root = new THREE.Group();
      const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.38, 0.38, 0.38));
      const items = [];
      for (let i = 0; i < 40; i++) {
        const wire = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x111114 }));
        wire.visible = false;
        root.add(wire);
        items.push(wire);
      }
      root.userData = { items };
      return root;
    });
    if (!pool) return;

    const nodes = store.nodes || [];
    pool.rotation.y = t * 0.35;
    pool.userData.items.forEach((mesh, i) => {
      if (i < nodes.length) {
        const nd = nodes[i];
        mesh.visible = true;
        mesh.position.set(nd.nx, nd.ny, nd.nz);
        mesh.rotation.x = t * 0.8 + i;
        mesh.material.color.setHex(nd.accent ? theme.hexAccent1 : theme.hexInk);
      } else {
        mesh.visible = false;
      }
    });
  },
  // Draws a crisp live readout crosshair at the latest node
  onRender2D({ g, store, theme }) {
    const nodes = store.nodes || [];
    const head = nodes[nodes.length - 1];
    if (!head) return;
    g.push();
    g.stroke(theme.accent2, 1.4);
    g.cross(head.x, head.y, 16);
    g.pop();
  },
};

export function createInitialArrangement() {
  return {
    title: "DAW MV // STUDY 01",
    duration: B(32), // 16.0 seconds (32 beats @ 120 BPM)
    bpm: BPM,
    seed: 20260412,
    tracks: [
      {
        id: "tr-acc",
        name: "01 ACCUM",
        role: "ACC",
        blocks: [
          {
            id: "blk-grid",
            name: "SWISS GRID",
            start: B(0),
            duration: B(1),
            mode: "acc",
            color: "#52525B",
            fn: gridBase({ cols: 8, rows: 5 }),
          },
          {
            id: "blk-ink-a",
            name: "INK TRAIL A",
            start: B(1),
            duration: B(14),
            mode: "acc",
            color: "#27272A",
            fn: inkTrail({ startX: 0.22, startY: 0.55, color: "inkSoft", speedScale: 0.0068 }),
          },
          {
            id: "blk-stamps",
            name: "BEAT STAMPS",
            start: B(4),
            duration: B(24),
            mode: "acc",
            color: "#D97706",
            fn: beatStamps({ everyBeats: 1, cols: 8, rows: 5 }),
          },
        ],
      },
      {
        id: "tr-2d",
        name: "02 MOTION",
        role: "2D",
        blocks: [
          {
            id: "blk-rect-in",
            name: "RECT SLIDE",
            start: B(0),
            duration: B(6),
            mode: "2d",
            color: "#E53524",
            fn: movePrimitive({
              shape: "rect",
              from: [0.16, 0.5],
              to: [0.84, 0.5],
              size: 0.18,
              rotateTurns: 0.5,
              color: "accent1",
            }),
          },
          {
            id: "blk-sweep",
            name: "SCAN SWEEP",
            start: B(8),
            duration: B(2),
            mode: "2d",
            color: "#0EA5E9",
            fn: sweepLine({ axis: "x", color: "accent2", weight: 2 }),
          },
          {
            id: "blk-custom-inline",
            name: "CUSTOM: STEP BAR",
            start: B(20),
            duration: B(10),
            mode: "2d",
            color: "#10B981",
            // Direct inline custom function — write any code you want right here!
            fn({ g, width: w, height: h, u, theme }) {
              const bars = 8;
              const bw = (w * 0.6) / bars;
              const startX = w * 0.2;
              const cy = h * 0.5;
              g.push();
              for (let i = 0; i < bars; i++) {
                const localU = easeOutExpo(Math.max(0, Math.min(1, u * 2.2 - i * 0.12)));
                const bh = lerp(4, h * 0.32, localU) * (0.4 + 0.6 * Math.abs(Math.sin(u * Math.PI * 3 + i)));
                g.fill(i % 2 === 0 ? theme.ink : theme.accent1);
                g.noStroke();
                g.rect(startX + i * bw + 3, cy - bh / 2, bw - 6, bh);
              }
              g.pop();
            },
          },
        ],
      },
      {
        id: "tr-3d",
        name: "03 THREE.JS",
        role: "3D",
        blocks: [
          {
            id: "blk-octa",
            name: "OCTA CORE",
            start: B(2),
            duration: B(16),
            mode: "3d",
            color: "#1652F0",
            fn: octaCore3D({ size: 0.92, cageSize: 3.1 }),
          },
          {
            id: "blk-cube-pass",
            name: "CUBE PASS",
            start: B(18),
            duration: B(12),
            mode: "3d",
            color: "#2563FF",
            fn: cube3D({ from: [-2.2, 0.7, 0.5], to: [2.2, -0.7, -0.5], scale: 1.35, color: "accent1" }),
          },
        ],
      },
      {
        id: "tr-hybrid",
        name: "04 HYBRID/FX",
        role: "FX",
        blocks: [
          customHybridOrbitBlock,
          {
            id: "blk-flash-1",
            name: "INVERT",
            start: B(8),
            duration: B(1),
            mode: "fx",
            color: "#7C3AED",
            fn: polarityFlash({ pulses: 1 }),
          },
          {
            id: "blk-flash-2",
            name: "STROBE",
            start: B(30),
            duration: B(2),
            mode: "fx",
            color: "#7C3AED",
            fn: polarityFlash({ pulses: 4 }),
          },
        ],
      },
    ],
  };
}

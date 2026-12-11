// Reusable Block (Clip) Function Library
// Every block is just a plain function receiving `ctx`:
//   { t, localT, u, frame, localFrame, dt, g, three, store, rng, theme, params, width, height }
// You can use these factories OR pass any custom inline `fn(ctx)` directly in src/arrangement.js!

import { easeOutExpo, easeInOutCubic, lerp, noise2D } from "./engine/p5lite.js";

export const THEMES = {
  paper: {
    name: "PAPER",
    bg: "#F3F2ED",
    ink: "#111114",
    inkSoft: "rgba(17, 17, 20, 0.24)",
    grid: "rgba(17, 17, 20, 0.11)",
    accent1: "#E53524", // Signal Vermilion
    accent2: "#1652F0", // Graphic Cobalt
    hexInk: 0x111114,
    hexAccent1: 0xe53524,
    hexAccent2: 0x1652f0,
  },
  dark: {
    name: "DARK",
    bg: "#0B0B0D",
    ink: "#F3F2ED",
    inkSoft: "rgba(243, 242, 237, 0.25)",
    grid: "rgba(243, 242, 237, 0.12)",
    accent1: "#FF3B1D",
    accent2: "#2563FF",
    hexInk: 0xf3f2ed,
    hexAccent1: 0xff3b1d,
    hexAccent2: 0x2563ff,
  },
};

function resolveColor(theme, role = "ink") {
  if (role === "accent1") return theme.accent1;
  if (role === "accent2") return theme.accent2;
  if (role === "inkSoft") return theme.inkSoft;
  if (role === "grid") return theme.grid;
  if (role === "bg") return theme.bg;
  return role && role.startsWith("#") ? role : theme.ink;
}

function resolveHex(theme, role = "ink") {
  if (role === "accent1") return theme.hexAccent1;
  if (role === "accent2") return theme.hexAccent2;
  return theme.hexInk;
}

// ----------------------------------------------------------------------------
// 1. ACCUMULATION BLOCKS (`mode: "acc"`) — draw permanently onto persistent 2D canvas
// ----------------------------------------------------------------------------

// Draws an architectural Swiss grid once when the block triggers (`localFrame === 0`)
export function gridBase({ cols = 8, rows = 5, margin = 0.06 } = {}) {
  return ({ g, width: w, height: h, localFrame, theme }) => {
    if (localFrame !== 0) return;
    const pad = Math.max(16, Math.round(Math.min(w, h) * margin));
    const iw = w - pad * 2;
    const ih = h - pad * 2;

    g.push();
    g.stroke(theme.grid, 1);
    for (let i = 0; i <= cols; i++) {
      const gx = pad + (iw * i) / cols;
      g.line(gx, pad, gx, h - pad);
    }
    for (let j = 0; j <= rows; j++) {
      const gy = pad + (ih * j) / rows;
      g.line(pad, gy, w - pad, gy);
    }
    g.pop();
  };
}

// Persistent noise-steered ink pen leaving permanent trajectories frame-by-frame
export function inkTrail({ startX = 0.2, startY = 0.5, color = "inkSoft", speedScale = 0.0065, widthPx = 1.2 } = {}) {
  return ({ g, width: w, height: h, t, localFrame, store, rng, theme }) => {
    const pad = Math.max(16, Math.round(Math.min(w, h) * 0.06));
    if (localFrame === 0 || store.x === undefined) {
      store.x = w * startX;
      store.y = h * startY;
      store.seed = rng.range(0, 100);
      return;
    }

    const px = store.x;
    const py = store.y;
    const n = noise2D(px * 0.009 + store.seed, py * 0.009 + t * 0.4);
    const angle = n * Math.PI * 4;
    const step = Math.min(w, h) * speedScale;

    store.x = Math.max(pad + 6, Math.min(w - pad - 6, px + Math.cos(angle) * step));
    store.y = Math.max(pad + 6, Math.min(h - pad - 6, py + Math.sin(angle) * step));

    g.push();
    g.stroke(resolveColor(theme, color), widthPx);
    g.line(px, py, store.x, store.y);
    g.pop();
  };
}

// Stamps crisp geometric primitives (circle / square / triangle / cross) onto grid points on beat intervals
export function beatStamps({ everyBeats = 0.5, cols = 8, rows = 5, shapes = ["circle", "rect", "tri", "cross"] } = {}) {
  return ({ g, width: w, height: h, localT, bpm, store, rng, theme }) => {
    const pad = Math.max(16, Math.round(Math.min(w, h) * 0.06));
    const iw = w - pad * 2;
    const ih = h - pad * 2;
    const minDim = Math.min(w, h);

    const stepIdx = Math.floor((localT * (bpm / 60)) / everyBeats);
    if (store.lastIdx === stepIdx) return;
    store.lastIdx = stepIdx;

    const col = rng.int(1, cols - 1);
    const row = rng.int(1, rows - 1);
    const x = pad + (iw * col) / cols;
    const y = pad + (ih * row) / rows;
    const shape = shapes[stepIdx % shapes.length];
    const role = stepIdx % 4 === 0 ? "accent1" : stepIdx % 4 === 2 ? "accent2" : "ink";
    const colStr = resolveColor(theme, role);
    const size = minDim * rng.range(0.032, 0.068);

    g.push();
    g.translate(x, y);
    if (shape === "circle") {
      g.fill(colStr);
      g.noStroke();
      g.circle(0, 0, size);
    } else if (shape === "rect") {
      g.noFill();
      g.stroke(colStr, 1.5);
      g.rectCenter(0, 0, size, size);
      g.fill(colStr);
      g.noStroke();
      g.rectCenter(0, 0, size * 0.36, size * 0.36);
    } else if (shape === "tri") {
      g.rotate(rng.int(0, 3) * (Math.PI / 2));
      g.fill(colStr);
      g.noStroke();
      const s = size * 0.55;
      g.triangle(-s, -s, s, -s, -s, s);
    } else {
      g.stroke(colStr, 1.5);
      g.cross(0, 0, size * 0.75);
    }
    g.pop();
  };
}

// ----------------------------------------------------------------------------
// 2. LIVE 2D MOTION BLOCKS (`mode: "2d"`) — crisp shapes, moves, typography
// ----------------------------------------------------------------------------

// Simple block: place & move/rotate a rectangle (or circle/triangle) from (x0,y0) to (x1,y1)
export function movePrimitive({
  shape = "rect",
  from = [0.2, 0.5],
  to = [0.8, 0.5],
  size = 0.14,
  rotateTurns = 0.25,
  color = "accent1",
  outline = false,
} = {}) {
  return ({ g, width: w, height: h, u, theme }) => {
    const e = easeInOutCubic(u);
    const x = lerp(from[0] * w, to[0] * w, e);
    const y = lerp(from[1] * h, to[1] * h, e);
    const s = Math.min(w, h) * size * easeOutExpo(Math.min(1, u * 4));
    const col = resolveColor(theme, color);

    g.push();
    g.translate(x, y);
    g.rotate(e * Math.PI * 2 * rotateTurns);

    if (outline) {
      g.noFill();
      g.stroke(col, 2);
    } else {
      g.fill(col);
      g.noStroke();
    }

    if (shape === "circle") {
      g.circle(0, 0, s);
    } else if (shape === "tri") {
      const r = s * 0.6;
      g.triangle(0, -r, r * 0.9, r * 0.7, -r * 0.9, r * 0.7);
    } else {
      g.rectCenter(0, 0, s, s);
    }
    g.pop();
  };
}

// Sweeping graphic scanline / rule bar
export function sweepLine({ axis = "x", color = "ink", weight = 2 } = {}) {
  return ({ g, width: w, height: h, u, theme }) => {
    const e = easeOutExpo(u);
    g.push();
    g.stroke(resolveColor(theme, color), weight);
    if (axis === "x") {
      const x = lerp(0, w, e);
      g.line(x, 0, x, h);
    } else {
      const y = lerp(0, h, e);
      g.line(0, y, w, y);
    }
    g.pop();
  };
}

// ----------------------------------------------------------------------------
// 3. THREE.JS 3D BLOCKS (`mode: "3d"`) — auto-mounted/hidden per block window
// ----------------------------------------------------------------------------

// Architectural wireframe + solid cube moving & snapping in 3D space
export function cube3D({
  from = [-1.8, 0, 0],
  to = [1.8, 0, 0],
  scale = 1.1,
  color = "accent2",
  wireOnly = false,
} = {}) {
  return ({ three, u, t, theme }) => {
    const group = three.mount("cube", (THREE) => {
      const g = new THREE.Group();
      const wire = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
        new THREE.LineBasicMaterial({ color: 0x111114 })
      );
      const solid = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.62, 0.62),
        new THREE.MeshBasicMaterial({ color: 0x1652f0 })
      );
      g.add(wire);
      g.add(solid);
      g.userData = { wire, solid };
      return g;
    });
    if (!group) return;

    const e = easeInOutCubic(u);
    group.position.set(lerp(from[0], to[0], e), lerp(from[1], to[1], e), lerp(from[2], to[2], e));
    const pop = easeOutExpo(Math.min(1, u * 5));
    group.scale.setScalar(scale * pop);
    group.rotation.y = e * Math.PI * 1.5;
    group.rotation.x = t * 0.4;

    group.userData.wire.material.color.setHex(theme.hexInk);
    group.userData.solid.visible = !wireOnly;
    group.userData.solid.material.color.setHex(resolveHex(theme, color));
  };
}

// Central kinetic octahedron + outer wireframe bounding cage snapping on beats
export function octaCore3D({ size = 1.0, cageSize = 3.0 } = {}) {
  return ({ three, t, u, bpm, theme }) => {
    const rig = three.mount("octaCore", (THREE) => {
      const root = new THREE.Group();
      const cage = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(cageSize, cageSize, cageSize)),
        new THREE.LineBasicMaterial({ color: 0x111114, transparent: true, opacity: 0.42 })
      );
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(size, 0),
        new THREE.MeshBasicMaterial({ color: 0xe53524 })
      );
      const shell = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.OctahedronGeometry(size * 1.24, 0)),
        new THREE.LineBasicMaterial({ color: 0x111114 })
      );
      root.add(cage, core, shell);
      root.userData = { cage, core, shell };
      return root;
    });
    if (!rig) return;

    const beatFloat = t * (bpm / 60);
    const beatIdx = Math.floor(beatFloat);
    const snap = easeOutExpo(Math.min(1, (beatFloat - beatIdx) * 2.4));
    const enter = easeOutExpo(Math.min(1, u * 6));

    rig.scale.setScalar(enter);
    rig.rotation.y = (beatIdx + snap) * (Math.PI / 8);
    rig.rotation.x = Math.sin(t * 0.5) * 0.16;

    const { cage, core, shell } = rig.userData;
    cage.material.color.setHex(theme.hexInk);
    shell.material.color.setHex(theme.hexInk);
    core.material.color.setHex(beatIdx % 4 === 0 ? theme.hexAccent1 : beatIdx % 4 === 2 ? theme.hexAccent2 : theme.hexInk);

    core.rotation.y = -(beatIdx + snap) * (Math.PI / 4);
    shell.rotation.z = (beatIdx + snap) * (Math.PI / 4);
    const pulse = 1 + (1 - snap) * 0.18;
    core.scale.setScalar(pulse * 0.72);
    shell.scale.setScalar(pulse);
  };
}

// ----------------------------------------------------------------------------
// 4. FX BLOCKS (`mode: "fx"`) — full-frame graphic accents
// ----------------------------------------------------------------------------
export function polarityFlash({ pulses = 1 } = {}) {
  return ({ ctx, width: w, height: h, u }) => {
    const phase = (u * pulses) % 1;
    if (phase > 0.5) return;
    ctx.save();
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };
}

// Templates for the mobile "+ ADD BLOCK" quick-insert menu
export const QUICK_BLOCK_PRESETS = [
  {
    key: "rectMove",
    label: "+ 四角ムーブ (2D)",
    mode: "2d",
    color: "#E53524",
    duration: 2.0,
    build: () => movePrimitive({ shape: "rect", from: [0.15, 0.3], to: [0.85, 0.7], size: 0.16, color: "accent1" }),
  },
  {
    key: "inkTrail",
    label: "+ インク軌跡 (蓄積)",
    mode: "acc",
    color: "#111114",
    duration: 4.0,
    build: () => inkTrail({ startX: 0.5, startY: 0.5, color: "inkSoft", speedScale: 0.008 }),
  },
  {
    key: "cube3D",
    label: "+ 3Dキューブ (3D)",
    mode: "3d",
    color: "#1652F0",
    duration: 3.0,
    build: () => cube3D({ from: [-2.0, -0.6, 0.4], to: [2.0, 0.8, -0.4], scale: 1.0, color: "accent2" }),
  },
  {
    key: "flash",
    label: "+ 反転フラッシュ (FX)",
    mode: "fx",
    color: "#7C3AED",
    duration: 0.5,
    build: () => polarityFlash({ pulses: 2 }),
  },
];

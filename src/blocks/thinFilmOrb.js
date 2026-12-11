// 2D Perfect-Circle Thin-Film Optical Disc Block
// Locked to user's latest tuned defaults with wide headroom for extreme parameter exploration.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

export const THIN_FILM_PARAMS = {
  saturation: 4.0,      // 0.00 .. 4.00
  spectrumShift: 0.01,  // -1.00 .. 1.00
  spectrumSpread: 0.75, // 0.00 .. 5.00
  colorStrength: 1.12,  // 0.00 .. 2.50
  centerWhite: 1.8,     // 0.00 .. 2.50
  rimStrength: 0.6,     // 0.00 .. 2.00
  sheen: 0.82,          // 0.00 .. 2.50
  transparency: 0.16,   // 0.00 .. 1.00
  grain: 0.0,           // 0.000 .. 0.150
  flowSpeed: 2.3,       // 0.00 .. 3.00
};

export const THIN_FILM_DEFAULTS = { ...THIN_FILM_PARAMS };

const DISC_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DISC_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uFlowTime;
  uniform float uSeed;
  uniform float uEnter;
  uniform float uSpinAngle;
  uniform float uSpectrum;
  uniform float uSaturation;
  uniform float uSpectrumShift;
  uniform float uSpectrumSpread;
  uniform float uColorStrength;
  uniform float uCenterWhite;
  uniform float uRimStrength;
  uniform float uSheen;
  uniform float uTransparency;
  uniform float uGrain;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  vec3 spectralLight(float phase, float sat) {
    vec3 c = 0.52 + 0.44 * cos(6.28318 * (phase + vec3(0.00, 0.31, 0.62)));
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    return clamp(mix(vec3(lum), c, sat), 0.0, 1.0);
  }

  void main() {
    vec2 rawP = (vUv - 0.5) * 2.0;

    float radiusNorm = 0.84;
    float nr = length(rawP) / radiusNorm;
    if (nr > 1.015) discard;

    vec2 p = rot2(uSpinAngle) * (rawP / radiusNorm);

    vec2 q = vec2(
      fbm(p * 2.1 + vec2(uFlowTime, -uFlowTime * 0.75) + uSeed),
      fbm(p * 2.1 + vec2(-uFlowTime * 0.625, uFlowTime * 1.125) + uSeed + 3.7)
    );
    float thickness = fbm(p * 2.5 + q * 1.45 + vec2(uFlowTime * 0.5, 0.0)) * 0.74 + nr * nr * 0.46;

    vec3 filmCol = spectralLight(uSpectrum + uSpectrumShift + thickness * uSpectrumSpread, uSaturation);
    vec3 glassBase = vec3(0.945, 0.950, 0.958);

    float wave = 0.42 + 0.58 * (sin(thickness * 8.5) * 0.5 + 0.5);
    float iridescence = smoothstep(0.05, 0.88, nr) * wave;
    float colorMix = clamp(0.16 * min(1.0, uColorStrength) + iridescence * uColorStrength, 0.0, 1.0);
    vec3 col = mix(glassBase, filmCol, colorMix);

    // Center milky-white luminosity (wide headroom above 1.0 expands bright core outward)
    float centerSoft = pow(1.0 - clamp(nr, 0.0, 1.0), 1.6);
    col = mix(col, vec3(0.975, 0.980, 0.988), clamp(centerSoft * uCenterWhite, 0.0, 1.0));

    // Optical rim refraction around the perfect circle
    float rim = smoothstep(0.84, 0.99, nr);
    col = mix(col, vec3(0.36, 0.39, 0.44) * 0.62 + filmCol * 0.38, clamp(rim * uRimStrength, 0.0, 1.0));

    // Diffused crescent sheen
    float crescent = smoothstep(0.50, 0.92, dot(normalize(rawP + 0.001), normalize(vec2(-0.6, 0.8))))
                   * smoothstep(0.54, 0.86, nr) * (1.0 - smoothstep(0.90, 0.99, nr));
    col += vec3(0.98, 0.99, 1.0) * crescent * uSheen;

    // Fine photographic grain
    float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * uGrain;
    col = clamp(col + grain, 0.0, 1.0);

    float aa = max(0.014, fwidth(nr) * 1.35);
    float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
    float enterAlpha = smoothstep(0.0, 0.22, uEnter);
    float baseAlpha = clamp(1.0 - uTransparency, 0.02, 1.0);
    float alpha = mask * enterAlpha * mix(baseAlpha, 0.98, clamp(rim * 0.72 + iridescence * 0.32, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
  }
`;

const INSTANCED_DISC_VERTEX_SHADER = /* glsl */ `
  attribute float aSeed;
  attribute float aSpectrum;
  attribute float aEnter;
  attribute float aSpinAngle;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute float aSpreadMul;

  varying vec2 vUv;
  varying float vSeed;
  varying float vSpectrum;
  varying float vEnter;
  varying float vSpinAngle;
  varying vec3 vColorA;
  varying vec3 vColorB;
  varying float vSpreadMul;

  void main() {
    vUv = uv;
    vSeed = aSeed;
    vSpectrum = aSpectrum;
    vEnter = aEnter;
    vSpinAngle = aSpinAngle;
    vColorA = aColorA;
    vColorB = aColorB;
    vSpreadMul = aSpreadMul;
    if (aEnter <= 0.0001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const INSTANCED_DISC_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uFlowTime;
  uniform float uSaturation;
  uniform float uSpectrumShift;
  uniform float uSpectrumSpread;
  uniform float uColorStrength;
  uniform float uCenterWhite;
  uniform float uRimStrength;
  uniform float uSheen;
  uniform float uTransparency;
  uniform float uGrain;

  varying vec2 vUv;
  varying float vSeed;
  varying float vSpectrum;
  varying float vEnter;
  varying float vSpinAngle;
  varying vec3 vColorA;
  varying vec3 vColorB;
  varying float vSpreadMul;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  vec3 hueShift(vec3 col, float shift) {
    float angle = shift * 6.2831853;
    const vec3 k = vec3(0.57735, 0.57735, 0.57735);
    float cosA = cos(angle);
    return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
  }

  vec3 applySaturation(vec3 c, float sat) {
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    // Smooth curve keeps sat=2.4 vivid without clipping distinct hues into 3 RGB corners
    float boost = sat <= 1.0 ? sat : 1.0 + (sat - 1.0) * 0.42;
    return clamp(mix(vec3(lum), c, boost), 0.0, 1.0);
  }

  vec3 spectralAccent(float phase) {
    return 0.52 + 0.44 * cos(6.28318 * (phase + vec3(0.00, 0.31, 0.62)));
  }

  void main() {
    if (vEnter <= 0.0001) discard;
    vec2 rawP = (vUv - 0.5) * 2.0;

    float radiusNorm = 0.84;
    float nr = length(rawP) / radiusNorm;
    if (nr > 1.03) discard;

    vec2 p = rot2(vSpinAngle) * (rawP / radiusNorm);

    vec2 q = vec2(
      fbm(p * 2.1 + vec2(uFlowTime, -uFlowTime * 0.75) + vSeed),
      fbm(p * 2.1 + vec2(-uFlowTime * 0.625, uFlowTime * 1.125) + vSeed + 3.7)
    );
    float thickness = fbm(p * 2.5 + q * 1.45 + vec2(uFlowTime * 0.5, 0.0)) * 0.74 + nr * nr * 0.46;

    // Rich per-orb optical two-tone blend + subtle thin-film spectral interference
    float bandMix = 0.5 + 0.5 * sin(6.28318 * (thickness * uSpectrumSpread * vSpreadMul + vSpectrum));
    float swirlMix = smoothstep(0.18, 0.82, bandMix);
    vec3 baseFilm = mix(vColorA, vColorB, swirlMix);
    vec3 accent = spectralAccent(vSpectrum + thickness * uSpectrumSpread * 0.85);
    vec3 filmCol = mix(baseFilm, accent, 0.18);
    filmCol = hueShift(filmCol, uSpectrumShift);
    filmCol = applySaturation(filmCol, uSaturation);

    vec3 glassBase = vec3(0.945, 0.950, 0.958);

    float wave = 0.42 + 0.58 * (sin(thickness * 8.5) * 0.5 + 0.5);
    float iridescence = smoothstep(0.05, 0.88, nr) * wave;
    float colorMix = clamp(0.18 * min(1.0, uColorStrength) + iridescence * uColorStrength, 0.0, 1.0);
    vec3 col = mix(glassBase, filmCol, colorMix);

    // Subtle tinted milky-white core so each orb's color temperature carries into its glow
    float centerSoft = pow(1.0 - clamp(nr, 0.0, 1.0), 1.6);
    vec3 coreWhite = mix(vec3(0.975, 0.980, 0.988), mix(vColorA, vec3(1.0), 0.72), 0.32);
    col = mix(col, coreWhite, clamp(centerSoft * uCenterWhite, 0.0, 1.0));

    float rim = smoothstep(0.84, 0.99, nr);
    col = mix(col, vec3(0.36, 0.39, 0.44) * 0.52 + filmCol * 0.48, clamp(rim * uRimStrength, 0.0, 1.0));

    float crescent = smoothstep(0.50, 0.92, dot(normalize(rawP + 0.001), normalize(vec2(-0.6, 0.8))))
                   * smoothstep(0.54, 0.86, nr) * (1.0 - smoothstep(0.90, 0.99, nr));
    col += vec3(0.98, 0.99, 1.0) * crescent * uSheen;

    float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * uGrain;
    col = clamp(col + grain, 0.0, 1.0);

    float aa = max(0.016, fwidth(nr) * 1.35);
    float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
    float enterAlpha = smoothstep(0.0, 0.22, vEnter);
    float baseAlpha = clamp(1.0 - uTransparency, 0.02, 1.0);
    float alpha = mask * enterAlpha * mix(baseAlpha, 0.98, clamp(rim * 0.72 + iridescence * 0.32, 0.0, 1.0));

    gl_FragColor = vec4(col, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

function makePrng(seed) {
  let s = (Math.floor(seed * 1000003) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = Math.imul(s ^ (s >>> 15), 1 | s);
    z ^= z + Math.imul(z ^ (z >>> 7), 61 | z);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function generateOrbSpecs({
  maxCount,
  minRadius,
  maxRadius,
  boundsX,
  boundsY,
  seed,
}) {
  const rng = makePrng(seed);
  const specs = [];
  const candidateCount = 10;

  for (let i = 0; i < maxCount; i++) {
    const radius = minRadius + rng() * (maxRadius - minRadius);
    let bestX = (rng() * 2 - 1) * boundsX;
    let bestY = (rng() * 2 - 1) * boundsY;

    if (specs.length > 0) {
      let bestScore = -1;
      for (let c = 0; c < candidateCount; c++) {
        const cx = (rng() * 2 - 1) * boundsX;
        const cy = (rng() * 2 - 1) * boundsY;
        let minDistSq = Infinity;
        for (let j = 0; j < specs.length; j++) {
          const dx = cx - specs[j].x;
          const dy = cy - specs[j].y;
          const dSq = dx * dx + dy * dy;
          if (dSq < minDistSq) minDistSq = dSq;
        }
        if (minDistSq > bestScore) {
          bestScore = minDistSq;
          bestX = cx;
          bestY = cy;
        }
      }
    }

    const spectrum = ((i * 0.61803398875 + rng() * 0.14) % 1 + 1) % 1;
    const dir = i % 2 === 0 ? 1 : -1;
    const spins = dir * (0.95 + rng() * 0.55);

    specs.push({
      x: bestX,
      y: bestY,
      z: -0.5 + i * 0.004,
      radius,
      spectrum,
      spins,
      seed: 1.3 + i * 2.17 + rng() * 3.0,
    });
  }

  return specs;
}

function generateSpiralOrbSpecs({
  maxCount,
  radius,
  spacing,
  startAngle = 0,
  clockwise = true,
  seed,
}) {
  const rng = makePrng(seed);
  const b = spacing / (Math.PI * 2);
  const dirSign = clockwise ? 1 : -1;
  const specs = [];

  const posAt = (theta) => {
    const r = b * theta;
    const a = startAngle + dirSign * theta;
    return [r * Math.sin(a), r * Math.cos(a)];
  };

  let theta = 0;

  for (let i = 0; i < maxCount; i++) {
    if (i === 1) {
      // Exact distance = spacing from center orb (0, 0)
      theta = Math.PI * 2;
    } else if (i > 1) {
      const [px, py] = posAt(theta);
      const targetSq = spacing * spacing;

      // Bracket next theta where Euclidean chord distance === spacing
      const rCur = Math.max(spacing, b * theta);
      const stepGuess = spacing / Math.sqrt(rCur * rCur + b * b);
      let lo = theta;
      let hi = theta + stepGuess * 0.5;
      while (true) {
        const [hx, hy] = posAt(hi);
        const dx = hx - px;
        const dy = hy - py;
        if (dx * dx + dy * dy >= targetSq) break;
        lo = hi;
        hi += stepGuess * 0.5;
      }

      // Bisect to high precision for exact equidistant chord spacing
      for (let it = 0; it < 28; it++) {
        const mid = (lo + hi) * 0.5;
        const [mx, my] = posAt(mid);
        const dx = mx - px;
        const dy = my - py;
        if (dx * dx + dy * dy < targetSq) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      theta = (lo + hi) * 0.5;
    }

    const [x, y] = posAt(theta);
    const spectrum = ((i * 0.61803398875 + 0.13) % 1 + 1) % 1;
    const spinDir = i % 2 === 0 ? 1 : -1;
    const spins = spinDir * (1.05 + rng() * 0.35);

    specs.push({
      x,
      y,
      z: -0.5 + i * 0.004,
      radius,
      spectrum,
      spins,
      seed: 1.3 + i * 2.17 + rng() * 3.0,
    });
  }

  return specs;
}

function generateSquareSpiralOrbSpecs({
  maxCount,
  radius,
  spacing,
  clockwise = true,
  centerOffsetX = 0.5,
  centerOffsetY = 0.5,
  seed,
}) {
  const rng = makePrng(seed);
  const dirs = clockwise
    ? [
        [0, 1],  // up
        [1, 0],  // right
        [0, -1], // down
        [-1, 0], // left
      ]
    : [
        [0, 1],  // up
        [-1, 0], // left
        [0, -1], // down
        [1, 0],  // right
      ];

  const specs = [];
  let gx = 0;
  let gy = 0;
  let dirIdx = 0;
  let legLen = 1;
  let legStep = 0;
  let legsDoneAtLen = 0;

  for (let i = 0; i < maxCount; i++) {
    const x = (gx - centerOffsetX) * spacing;
    const y = (gy - centerOffsetY) * spacing;
    const spectrum = ((i * 0.61803398875 + 0.13) % 1 + 1) % 1;
    const spinDir = i % 2 === 0 ? 1 : -1;
    const spins = spinDir * (1.05 + rng() * 0.35);

    specs.push({
      x,
      y,
      z: -0.5 + i * 0.004,
      radius,
      spectrum,
      spins,
      seed: 1.3 + i * 2.17 + rng() * 3.0,
    });

    gx += dirs[dirIdx][0];
    gy += dirs[dirIdx][1];
    legStep += 1;
    if (legStep >= legLen) {
      legStep = 0;
      dirIdx = (dirIdx + 1) % 4;
      legsDoneAtLen += 1;
      if (legsDoneAtLen === 2) {
        legsDoneAtLen = 0;
        legLen += 1;
      }
    }
  }

  return specs;
}

export const THIN_FILM_OPTICAL_PARAM_DEFS = [
  { key: "saturation", label: "彩度", type: "range", min: 0.0, max: 4.0, step: 0.05, digits: 2 },
  { key: "spectrumShift", label: "色相シフト", type: "range", min: -1.0, max: 1.0, step: 0.01, digits: 2 },
  { key: "spectrumSpread", label: "色の広がり", type: "range", min: 0.0, max: 5.0, step: 0.05, digits: 2 },
  { key: "colorStrength", label: "発色の濃さ", type: "range", min: 0.0, max: 2.5, step: 0.02, digits: 2 },
  { key: "centerWhite", label: "中央の白み", type: "range", min: 0.0, max: 2.5, step: 0.02, digits: 2 },
  { key: "rimStrength", label: "縁の濃さ", type: "range", min: 0.0, max: 2.0, step: 0.02, digits: 2 },
  { key: "sheen", label: "光の艶", type: "range", min: 0.0, max: 2.5, step: 0.02, digits: 2 },
  { key: "transparency", label: "透明感", type: "range", min: 0.0, max: 1.0, step: 0.02, digits: 2 },
  { key: "grain", label: "粒子感", type: "range", min: 0.0, max: 0.15, step: 0.002, digits: 3 },
  { key: "flowSpeed", label: "動きの速度", type: "range", min: 0.0, max: 3.0, step: 0.05, digits: 2 },
];

export const THIN_FILM_SEQ_PARAM_DEFS = [
  {
    key: "layout",
    label: "配置",
    type: "select",
    options: [
      { value: "squareSpiral", label: "正方形グリッド螺旋" },
      { value: "spiral", label: "円形螺旋" },
      { value: "scatter", label: "ランダム分散" },
    ],
  },
  { key: "stepBeats", label: "出現間隔 (拍)", type: "range", min: 0.125, max: 2.0, step: 0.125, digits: 3 },
  { key: "radius", label: "サイズ (半径)", type: "range", min: 0.08, max: 1.0, step: 0.01, digits: 2 },
  { key: "spacing", label: "間隔", type: "range", min: 0.2, max: 2.0, step: 0.02, digits: 2 },
  { key: "enterBeats", label: "出現アニメ (拍)", type: "range", min: 0.2, max: 4.0, step: 0.1, digits: 1 },
  ...THIN_FILM_OPTICAL_PARAM_DEFS,
];

export const THIN_FILM_SINGLE_PARAM_DEFS = [
  { key: "x", label: "X 位置", type: "range", min: -4.5, max: 4.5, step: 0.05, digits: 2 },
  { key: "y", label: "Y 位置", type: "range", min: -2.5, max: 2.5, step: 0.05, digits: 2 },
  { key: "radius", label: "サイズ (半径)", type: "range", min: 0.1, max: 2.2, step: 0.02, digits: 2 },
  { key: "spectrum", label: "色相", type: "range", min: 0.0, max: 1.0, step: 0.01, digits: 2 },
  { key: "enterBeats", label: "出現アニメ (拍)", type: "range", min: 0.2, max: 6.0, step: 0.1, digits: 1 },
  { key: "spins", label: "回転数", type: "range", min: -3.0, max: 3.0, step: 0.1, digits: 1 },
  ...THIN_FILM_OPTICAL_PARAM_DEFS,
];

function numParam(params, key, fallback) {
  const v = params && params[key];
  return v !== undefined && v !== null && !Number.isNaN(Number(v)) ? Number(v) : fallback;
}

export function thinFilmOrb(defaults = {}) {
  const {
    pos = [0, 0, 0],
    radius: defRadius = 0.85,
    spectrum: defSpectrum = 0.56,
    enterBeats: defEnterBeats = 2.8,
    spins: defSpins = 1.1,
    seed: defSeed = 1.73,
  } = defaults;

  return ({ three, t, beat, startBeat, params = {} }) => {
    const mesh = three.mount("thinFilmDisc", (THREE) => {
      const geo = new THREE.PlaneGeometry(2.38, 2.38);
      const mat = new THREE.ShaderMaterial({
        vertexShader: DISC_VERTEX_SHADER,
        fragmentShader: DISC_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFlowTime: { value: 0 },
          uSeed: { value: defSeed },
          uEnter: { value: 1 },
          uSpinAngle: { value: 0 },
          uSpectrum: { value: defSpectrum },
          uSaturation: { value: THIN_FILM_PARAMS.saturation },
          uSpectrumShift: { value: THIN_FILM_PARAMS.spectrumShift },
          uSpectrumSpread: { value: THIN_FILM_PARAMS.spectrumSpread },
          uColorStrength: { value: THIN_FILM_PARAMS.colorStrength },
          uCenterWhite: { value: THIN_FILM_PARAMS.centerWhite },
          uRimStrength: { value: THIN_FILM_PARAMS.rimStrength },
          uSheen: { value: THIN_FILM_PARAMS.sheen },
          uTransparency: { value: THIN_FILM_PARAMS.transparency },
          uGrain: { value: THIN_FILM_PARAMS.grain },
        },
      });
      return new THREE.Mesh(geo, mat);
    });
    if (!mesh) return;

    const px = numParam(params, "x", pos[0]);
    const py = numParam(params, "y", pos[1]);
    const pz = numParam(params, "z", pos[2]);
    const radius = numParam(params, "radius", defRadius);
    const spectrum = numParam(params, "spectrum", defSpectrum);
    const enterBeats = numParam(params, "enterBeats", defEnterBeats);
    const spins = numParam(params, "spins", defSpins);
    const seed = numParam(params, "seed", defSeed);

    const elapsedBeat = Math.max(0, beat - startBeat);
    const enterU = constrain(elapsedBeat / Math.max(0.2, enterBeats), 0, 1);
    const s = radius * Math.max(0.0001, easeOutExpo(constrain(enterU * 1.4, 0, 1)));
    const spinProgress = easeOutQuint(enterU);

    mesh.position.set(px, py, pz);
    mesh.scale.set(s, s, 1);

    const u = mesh.material.uniforms;
    const flowSpeed = numParam(params, "flowSpeed", THIN_FILM_PARAMS.flowSpeed);
    u.uTime.value = t;
    u.uFlowTime.value = t * flowSpeed;
    u.uSeed.value = seed;
    u.uSpectrum.value = spectrum;
    u.uEnter.value = enterU;
    u.uSpinAngle.value = (1.0 - spinProgress) * Math.PI * 2 * spins;
    u.uSaturation.value = numParam(params, "saturation", THIN_FILM_PARAMS.saturation);
    u.uSpectrumShift.value = numParam(params, "spectrumShift", THIN_FILM_PARAMS.spectrumShift);
    u.uSpectrumSpread.value = numParam(params, "spectrumSpread", THIN_FILM_PARAMS.spectrumSpread);
    u.uColorStrength.value = numParam(params, "colorStrength", THIN_FILM_PARAMS.colorStrength);
    u.uCenterWhite.value = numParam(params, "centerWhite", THIN_FILM_PARAMS.centerWhite);
    u.uRimStrength.value = numParam(params, "rimStrength", THIN_FILM_PARAMS.rimStrength);
    u.uSheen.value = numParam(params, "sheen", THIN_FILM_PARAMS.sheen);
    u.uTransparency.value = numParam(params, "transparency", THIN_FILM_PARAMS.transparency);
    u.uGrain.value = numParam(params, "grain", THIN_FILM_PARAMS.grain);
  };
}

const ORB_COLOR_PAIRS = [
  [[0.10, 0.36, 0.98], [0.18, 0.92, 0.96]], // Cobalt + Electric Cyan
  [[0.96, 0.14, 0.24], [1.00, 0.78, 0.14]], // Crimson + Solar Gold
  [[0.06, 0.76, 0.42], [0.76, 0.98, 0.16]], // Emerald + Acid Chartreuse
  [[0.98, 0.14, 0.76], [0.46, 0.18, 0.98]], // Hot Magenta + Ultraviolet
  [[1.00, 0.48, 0.10], [1.00, 0.62, 0.84]], // Tangerine + Sakura Pink
  [[0.68, 0.84, 0.98], [0.54, 0.56, 0.98]], // Arctic Ice + Periwinkle
  [[0.98, 0.92, 0.18], [0.10, 0.86, 0.84]], // Canary Yellow + Turquoise
  [[0.84, 0.08, 0.32], [0.24, 0.16, 0.86]], // Blood Ruby + Deep Indigo
  [[0.34, 0.96, 0.78], [0.80, 0.56, 0.98]], // Seafoam Mint + Lilac
  [[0.98, 0.30, 0.22], [0.06, 0.66, 0.72]], // Vermilion + Deep Teal
  [[0.52, 0.16, 0.98], [0.64, 0.98, 0.22]], // Electric Violet + Neon Lime
  [[0.98, 0.70, 0.18], [0.98, 0.44, 0.58]], // Amber Honey + Rose Coral
  [[0.12, 0.30, 0.96], [1.00, 0.64, 0.12]], // Sapphire + Marigold
  [[0.98, 0.40, 0.86], [0.14, 0.94, 0.92]], // Orchid Pink + Aqua
  [[0.86, 0.96, 0.18], [0.76, 0.14, 0.68]], // Chartreuse + Plum Magenta
  [[0.38, 0.86, 1.00], [0.98, 0.68, 0.60]], // Glacier Blue + Rose Gold
  [[1.00, 0.32, 0.48], [0.30, 0.24, 0.98]], // Neon Coral + Cobalt Violet
  [[0.12, 0.82, 0.54], [1.00, 0.66, 0.44]], // Jade Green + Apricot
  [[0.44, 0.12, 0.88], [1.00, 0.84, 0.24]], // Royal Purple + Gold
  [[0.96, 0.16, 0.36], [0.36, 0.98, 0.74]], // Ruby Red + Ice Mint
  [[0.18, 0.68, 1.00], [1.00, 0.46, 0.18]], // Cerulean + Tangerine
  [[0.98, 0.12, 0.62], [0.08, 0.80, 0.62]], // Fuchsia + Emerald Teal
  [[0.96, 0.86, 0.62], [0.46, 0.44, 0.98]], // Champagne + Iris Blue
  [[0.56, 0.98, 0.18], [0.92, 0.14, 0.72]], // Acid Lime + Deep Magenta
];

function buildColorAssignment(maxCount, seed) {
  const rng = makePrng(seed + 77.7);
  const colorsA = new Float32Array(maxCount * 3);
  const colorsB = new Float32Array(maxCount * 3);
  const spreadMuls = new Float32Array(maxCount);

  let bag = [];
  const nextPaletteIdx = () => {
    if (bag.length === 0) {
      bag = Array.from({ length: ORB_COLOR_PAIRS.length }, (_, k) => k);
      for (let k = bag.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        const tmp = bag[k];
        bag[k] = bag[j];
        bag[j] = tmp;
      }
    }
    return bag.pop();
  };

  for (let i = 0; i < maxCount; i++) {
    const pair = ORB_COLOR_PAIRS[nextPaletteIdx()];
    const swap = rng() < 0.5;
    const cA = swap ? pair[1] : pair[0];
    const cB = swap ? pair[0] : pair[1];
    const jA = (rng() - 0.5) * 0.10;
    const jB = (rng() - 0.5) * 0.10;

    colorsA[i * 3 + 0] = constrain(cA[0] + jA, 0, 1);
    colorsA[i * 3 + 1] = constrain(cA[1] - jA * 0.6, 0, 1);
    colorsA[i * 3 + 2] = constrain(cA[2] + jA * 0.8, 0, 1);

    colorsB[i * 3 + 0] = constrain(cB[0] + jB, 0, 1);
    colorsB[i * 3 + 1] = constrain(cB[1] + jB * 0.7, 0, 1);
    colorsB[i * 3 + 2] = constrain(cB[2] - jB * 0.5, 0, 1);

    spreadMuls[i] = 0.68 + rng() * 0.68;
  }

  return { colorsA, colorsB, spreadMuls };
}

/**
 * Spawns one thin-film optical orb every `stepBeats` (default 0.25 = 1/16 note).
 * Fully reactive to per-block `params` (layout, radius, spacing, stepBeats, optical shaders).
 */
export function thinFilmSequence(defaults = {}) {
  const {
    layout: defLayout = "squareSpiral",
    stepBeats: defStepBeats = 0.25,
    radius: defRadius = 0.52,
    spacing: defSpacing = 1.18,
    startAngle: defStartAngle = 0,
    clockwise: defClockwise = true,
    centerOffsetX: defCenterOffsetX = 0.5,
    centerOffsetY: defCenterOffsetY = 0.5,
    boundsX: defBoundsX = 4.35,
    boundsY: defBoundsY = 2.28,
    enterBeats: defEnterBeats = 0.9,
    maxCount = 256,
    seed: defSeed = 156.16,
  } = defaults;

  let cachedSpecKey = "";
  let specs = [];
  let cachedColorSeed = null;
  let colorData = null;

  const ensureLayout = (layout, radius, spacing, clockwise, seed) => {
    const key = `${layout}|${radius}|${spacing}|${clockwise}|${seed}`;
    if (key === cachedSpecKey) return false;
    cachedSpecKey = key;
    specs =
      layout === "squareSpiral"
        ? generateSquareSpiralOrbSpecs({
            maxCount,
            radius,
            spacing,
            clockwise,
            centerOffsetX: defCenterOffsetX,
            centerOffsetY: defCenterOffsetY,
            seed,
          })
        : layout === "spiral"
        ? generateSpiralOrbSpecs({
            maxCount,
            radius,
            spacing,
            startAngle: defStartAngle,
            clockwise,
            seed,
          })
        : generateOrbSpecs({
            maxCount,
            minRadius: radius * 0.65,
            maxRadius: radius * 1.15,
            boundsX: defBoundsX,
            boundsY: defBoundsY,
            seed,
          });
    return true;
  };

  const ensureColors = (seed) => {
    if (cachedColorSeed === seed && colorData) return false;
    cachedColorSeed = seed;
    colorData = buildColorAssignment(maxCount, seed);
    return true;
  };

  return ({ three, t, beat, startBeat, durationBeats, params = {} }) => {
    const layout = (params && params.layout) || defLayout;
    const stepBeats = Math.max(0.0625, numParam(params, "stepBeats", defStepBeats));
    const radius = Math.max(0.04, numParam(params, "radius", defRadius));
    const spacing = Math.max(0.1, numParam(params, "spacing", defSpacing));
    const enterBeats = Math.max(0.15, numParam(params, "enterBeats", defEnterBeats));
    const clockwise = params && params.clockwise !== undefined ? Boolean(params.clockwise) : defClockwise;
    const seed = numParam(params, "seed", defSeed);

    const layoutChanged = ensureLayout(layout, radius, spacing, clockwise, seed);
    const colorsChanged = ensureColors(seed);

    const mesh = three.mount("thinFilmSequenceInstanced", (THREE) => {
      const geo = new THREE.PlaneGeometry(2.38, 2.38);

      const seeds = new Float32Array(maxCount);
      const spectrums = new Float32Array(maxCount);
      const enters = new Float32Array(maxCount);
      const spins = new Float32Array(maxCount);

      for (let i = 0; i < maxCount; i++) {
        seeds[i] = specs[i].seed;
        spectrums[i] = specs[i].spectrum;
        enters[i] = 0;
        spins[i] = 0;
      }

      const enterAttr = new THREE.InstancedBufferAttribute(enters, 1);
      enterAttr.setUsage(THREE.DynamicDrawUsage);
      const spinAttr = new THREE.InstancedBufferAttribute(spins, 1);
      spinAttr.setUsage(THREE.DynamicDrawUsage);

      geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
      geo.setAttribute("aSpectrum", new THREE.InstancedBufferAttribute(spectrums, 1));
      geo.setAttribute("aEnter", enterAttr);
      geo.setAttribute("aSpinAngle", spinAttr);
      geo.setAttribute("aColorA", new THREE.InstancedBufferAttribute(colorData.colorsA, 3));
      geo.setAttribute("aColorB", new THREE.InstancedBufferAttribute(colorData.colorsB, 3));
      geo.setAttribute("aSpreadMul", new THREE.InstancedBufferAttribute(colorData.spreadMuls, 1));

      const mat = new THREE.ShaderMaterial({
        vertexShader: INSTANCED_DISC_VERTEX_SHADER,
        fragmentShader: INSTANCED_DISC_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFlowTime: { value: 0 },
          uSaturation: { value: THIN_FILM_PARAMS.saturation },
          uSpectrumShift: { value: THIN_FILM_PARAMS.spectrumShift },
          uSpectrumSpread: { value: THIN_FILM_PARAMS.spectrumSpread },
          uColorStrength: { value: THIN_FILM_PARAMS.colorStrength },
          uCenterWhite: { value: THIN_FILM_PARAMS.centerWhite },
          uRimStrength: { value: THIN_FILM_PARAMS.rimStrength },
          uSheen: { value: THIN_FILM_PARAMS.sheen },
          uTransparency: { value: THIN_FILM_PARAMS.transparency },
          uGrain: { value: THIN_FILM_PARAMS.grain },
        },
      });

      const inst = new THREE.InstancedMesh(geo, mat, maxCount);
      inst.frustumCulled = false;
      inst.userData._mat4 = new THREE.Matrix4();
      inst.userData._pos = new THREE.Vector3();
      inst.userData._quat = new THREE.Quaternion();
      inst.userData._scale = new THREE.Vector3();
      return inst;
    });
    if (!mesh) return;

    if (layoutChanged) {
      const seedAttr = mesh.geometry.getAttribute("aSeed");
      const specAttr = mesh.geometry.getAttribute("aSpectrum");
      for (let i = 0; i < maxCount; i++) {
        seedAttr.array[i] = specs[i].seed;
        specAttr.array[i] = specs[i].spectrum;
      }
      seedAttr.needsUpdate = true;
      specAttr.needsUpdate = true;
    }

    if (colorsChanged) {
      const colAAttr = mesh.geometry.getAttribute("aColorA");
      const colBAttr = mesh.geometry.getAttribute("aColorB");
      const spAttr = mesh.geometry.getAttribute("aSpreadMul");
      colAAttr.array.set(colorData.colorsA);
      colBAttr.array.set(colorData.colorsB);
      spAttr.array.set(colorData.spreadMuls);
      colAAttr.needsUpdate = true;
      colBAttr.needsUpdate = true;
      spAttr.needsUpdate = true;
    }

    const elapsedBeat = beat - startBeat;
    const totalScheduled = Math.min(maxCount, Math.max(0, Math.floor(durationBeats / stepBeats + 1e-6)));

    const enterAttr = mesh.geometry.getAttribute("aEnter");
    const spinAttr = mesh.geometry.getAttribute("aSpinAngle");
    const enterArr = enterAttr.array;
    const spinArr = spinAttr.array;

    const mat4 = mesh.userData._mat4;
    const posVec = mesh.userData._pos;
    const quat = mesh.userData._quat;
    const scaleVec = mesh.userData._scale;

    let visibleCount = 0;

    for (let i = 0; i < maxCount; i++) {
      const spawnBeat = i * stepBeats;
      const orbBeat = elapsedBeat - spawnBeat;

      if (i >= totalScheduled || orbBeat <= 0) {
        enterArr[i] = 0;
        spinArr[i] = 0;
        continue;
      }

      const sp = specs[i];
      const enterU = constrain(orbBeat / enterBeats, 0, 1);
      const s = sp.radius * Math.max(0.0001, easeOutExpo(constrain(enterU * 1.4, 0, 1)));
      const spinProgress = easeOutQuint(enterU);

      enterArr[i] = enterU;
      spinArr[i] = (1.0 - spinProgress) * Math.PI * 2 * sp.spins;

      posVec.set(sp.x, sp.y, sp.z);
      scaleVec.set(s, s, 1);
      mat4.compose(posVec, quat, scaleVec);
      mesh.setMatrixAt(i, mat4);
      visibleCount = i + 1;
    }

    mesh.count = visibleCount;
    mesh.instanceMatrix.needsUpdate = true;
    enterAttr.needsUpdate = true;
    spinAttr.needsUpdate = true;

    const u = mesh.material.uniforms;
    const flowSpeed = numParam(params, "flowSpeed", THIN_FILM_PARAMS.flowSpeed);
    u.uTime.value = t;
    u.uFlowTime.value = t * flowSpeed;
    u.uSaturation.value = numParam(params, "saturation", THIN_FILM_PARAMS.saturation);
    u.uSpectrumShift.value = numParam(params, "spectrumShift", THIN_FILM_PARAMS.spectrumShift);
    u.uSpectrumSpread.value = numParam(params, "spectrumSpread", THIN_FILM_PARAMS.spectrumSpread);
    u.uColorStrength.value = numParam(params, "colorStrength", THIN_FILM_PARAMS.colorStrength);
    u.uCenterWhite.value = numParam(params, "centerWhite", THIN_FILM_PARAMS.centerWhite);
    u.uRimStrength.value = numParam(params, "rimStrength", THIN_FILM_PARAMS.rimStrength);
    u.uSheen.value = numParam(params, "sheen", THIN_FILM_PARAMS.sheen);
    u.uTransparency.value = numParam(params, "transparency", THIN_FILM_PARAMS.transparency);
    u.uGrain.value = numParam(params, "grain", THIN_FILM_PARAMS.grain);
  };
}



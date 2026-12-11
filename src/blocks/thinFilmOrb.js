// 2D Perfect-Circle Thin-Film Optical Disc Block
// Locked to user's latest tuned defaults with wide headroom for extreme parameter exploration.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

export const THIN_FILM_PARAMS = {
  saturation: 2.4,      // 0.00 .. 4.00
  spectrumShift: 0.01,  // -1.00 .. 1.00
  spectrumSpread: 0.75, // 0.00 .. 5.00
  colorStrength: 1.04,  // 0.00 .. 2.50
  centerWhite: 1.36,    // 0.00 .. 2.50
  rimStrength: 0.46,    // 0.00 .. 2.00
  sheen: 0.82,          // 0.00 .. 2.50
  transparency: 0.16,   // 0.00 .. 1.00
  grain: 0.0,           // 0.000 .. 0.150
  flowSpeed: 1.2,       // 0.00 .. 3.00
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

  varying vec2 vUv;
  varying float vSeed;
  varying float vSpectrum;
  varying float vEnter;
  varying float vSpinAngle;

  void main() {
    vUv = uv;
    vSeed = aSeed;
    vSpectrum = aSpectrum;
    vEnter = aEnter;
    vSpinAngle = aSpinAngle;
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

    vec3 filmCol = spectralLight(vSpectrum + uSpectrumShift + thickness * uSpectrumSpread, uSaturation);
    vec3 glassBase = vec3(0.945, 0.950, 0.958);

    float wave = 0.42 + 0.58 * (sin(thickness * 8.5) * 0.5 + 0.5);
    float iridescence = smoothstep(0.05, 0.88, nr) * wave;
    float colorMix = clamp(0.16 * min(1.0, uColorStrength) + iridescence * uColorStrength, 0.0, 1.0);
    vec3 col = mix(glassBase, filmCol, colorMix);

    float centerSoft = pow(1.0 - clamp(nr, 0.0, 1.0), 1.6);
    col = mix(col, vec3(0.975, 0.980, 0.988), clamp(centerSoft * uCenterWhite, 0.0, 1.0));

    float rim = smoothstep(0.84, 0.99, nr);
    col = mix(col, vec3(0.36, 0.39, 0.44) * 0.62 + filmCol * 0.38, clamp(rim * uRimStrength, 0.0, 1.0));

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

export function thinFilmOrb({
  pos = [0, 0, 0],
  radius = 0.85,
  spectrum = 0.56,
  enterBeats = 2.8,
  spins = 1.1,
  seed = 1.73,
} = {}) {
  return ({ three, t, localBeat }) => {
    const planeSize = radius * 2.38;
    const mesh = three.mount("thinFilmDisc", (THREE) => {
      const geo = new THREE.PlaneGeometry(planeSize, planeSize);
      const mat = new THREE.ShaderMaterial({
        vertexShader: DISC_VERTEX_SHADER,
        fragmentShader: DISC_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFlowTime: { value: 0 },
          uSeed: { value: seed },
          uEnter: { value: 1 },
          uSpinAngle: { value: 0 },
          uSpectrum: { value: spectrum },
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

    const enterU = constrain(localBeat / Math.max(0.25, enterBeats), 0, 1);
    const s = Math.max(0.0001, easeOutExpo(constrain(enterU * 1.4, 0, 1)));
    const spinProgress = easeOutQuint(enterU);

    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.set(s, s, 1);

    const u = mesh.material.uniforms;
    u.uTime.value = t;
    u.uFlowTime.value = t * THIN_FILM_PARAMS.flowSpeed;
    u.uEnter.value = enterU;
    u.uSpinAngle.value = (1.0 - spinProgress) * Math.PI * 2 * spins;
    u.uSaturation.value = THIN_FILM_PARAMS.saturation;
    u.uSpectrumShift.value = THIN_FILM_PARAMS.spectrumShift;
    u.uSpectrumSpread.value = THIN_FILM_PARAMS.spectrumSpread;
    u.uColorStrength.value = THIN_FILM_PARAMS.colorStrength;
    u.uCenterWhite.value = THIN_FILM_PARAMS.centerWhite;
    u.uRimStrength.value = THIN_FILM_PARAMS.rimStrength;
    u.uSheen.value = THIN_FILM_PARAMS.sheen;
    u.uTransparency.value = THIN_FILM_PARAMS.transparency;
    u.uGrain.value = THIN_FILM_PARAMS.grain;
  };
}

/**
 * Spawns one thin-film optical orb every `stepBeats` (default 0.25 = 1/16 note).
 * Supports `layout: "squareSpiral"` (square-grid spiral from center), `"spiral"`, and `"scatter"`.
 * Uses a single GPU-instanced draw call for 60fps on mobile.
 */
export function thinFilmSequence({
  layout = "squareSpiral",
  stepBeats = 0.25,
  radius = 0.275,
  spacing = 0.665,
  startAngle = 0,
  clockwise = true,
  centerOffsetX = 0.5,
  centerOffsetY = 0.5,
  minRadius = 0.14,
  maxRadius = 0.24,
  enterBeats = 0.9,
  boundsX = 4.35,
  boundsY = 2.28,
  maxCount = 256,
  seed = 156.16,
} = {}) {
  const specs =
    layout === "squareSpiral"
      ? generateSquareSpiralOrbSpecs({
          maxCount,
          radius,
          spacing,
          clockwise,
          centerOffsetX,
          centerOffsetY,
          seed,
        })
      : layout === "spiral"
      ? generateSpiralOrbSpecs({
          maxCount,
          radius,
          spacing,
          startAngle,
          clockwise,
          seed,
        })
      : generateOrbSpecs({
          maxCount,
          minRadius,
          maxRadius,
          boundsX,
          boundsY,
          seed,
        });

  const dummyPos = new Float32Array(3);

  return ({ three, t, beat, startBeat, durationBeats }) => {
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
      const enterU = constrain(orbBeat / Math.max(0.15, enterBeats), 0, 1);
      const s = sp.radius * Math.max(0.0001, easeOutExpo(constrain(enterU * 1.4, 0, 1)));
      const spinProgress = easeOutQuint(enterU);

      enterArr[i] = enterU;
      spinArr[i] = (1.0 - spinProgress) * Math.PI * 2 * sp.spins;

      dummyPos[0] = sp.x;
      dummyPos[1] = sp.y;
      dummyPos[2] = sp.z;
      posVec.set(dummyPos[0], dummyPos[1], dummyPos[2]);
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
    u.uTime.value = t;
    u.uFlowTime.value = t * THIN_FILM_PARAMS.flowSpeed;
    u.uSaturation.value = THIN_FILM_PARAMS.saturation;
    u.uSpectrumShift.value = THIN_FILM_PARAMS.spectrumShift;
    u.uSpectrumSpread.value = THIN_FILM_PARAMS.spectrumSpread;
    u.uColorStrength.value = THIN_FILM_PARAMS.colorStrength;
    u.uCenterWhite.value = THIN_FILM_PARAMS.centerWhite;
    u.uRimStrength.value = THIN_FILM_PARAMS.rimStrength;
    u.uSheen.value = THIN_FILM_PARAMS.sheen;
    u.uTransparency.value = THIN_FILM_PARAMS.transparency;
    u.uGrain.value = THIN_FILM_PARAMS.grain;
  };
}


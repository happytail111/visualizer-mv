// Thin-Film Optical Orb Sequence Block (Instanced 3D Shader)
const { constrain, easeOutExpo } = p5;

const MAX_COUNT = 256;

const ORB_COLOR_PAIRS = [
  [[0.10, 0.36, 0.98], [0.18, 0.92, 0.96]],
  [[0.96, 0.14, 0.24], [1.00, 0.78, 0.14]],
  [[0.06, 0.76, 0.42], [0.76, 0.98, 0.16]],
  [[0.98, 0.14, 0.76], [0.46, 0.18, 0.98]],
  [[1.00, 0.48, 0.10], [1.00, 0.62, 0.84]],
  [[0.68, 0.84, 0.98], [0.54, 0.56, 0.98]],
  [[0.98, 0.92, 0.18], [0.10, 0.86, 0.84]],
  [[0.84, 0.08, 0.32], [0.24, 0.16, 0.86]],
  [[0.34, 0.96, 0.78], [0.80, 0.56, 0.98]],
  [[0.98, 0.30, 0.22], [0.06, 0.66, 0.72]],
  [[0.52, 0.16, 0.98], [0.64, 0.98, 0.22]],
  [[0.98, 0.70, 0.18], [0.98, 0.44, 0.58]],
  [[0.12, 0.30, 0.96], [1.00, 0.64, 0.12]],
  [[0.98, 0.40, 0.86], [0.14, 0.94, 0.92]],
  [[0.86, 0.96, 0.18], [0.76, 0.14, 0.68]],
  [[0.38, 0.86, 1.00], [0.98, 0.68, 0.60]],
  [[1.00, 0.32, 0.48], [0.30, 0.24, 0.98]],
  [[0.12, 0.82, 0.54], [1.00, 0.66, 0.44]],
  [[0.44, 0.12, 0.88], [1.00, 0.84, 0.24]],
  [[0.96, 0.16, 0.36], [0.36, 0.98, 0.74]],
  [[0.18, 0.68, 1.00], [1.00, 0.46, 0.18]],
  [[0.98, 0.12, 0.62], [0.08, 0.80, 0.62]],
  [[0.96, 0.86, 0.62], [0.46, 0.44, 0.98]],
  [[0.56, 0.98, 0.18], [0.92, 0.14, 0.72]],
];

function easeOutQuint(x) {
  const c = constrain(x, 0, 1);
  return 1 - Math.pow(1 - c, 5);
}

function numParam(key, fallback) {
  const v = params && params[key];
  return v !== undefined && v !== null && !Number.isNaN(Number(v)) ? Number(v) : fallback;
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

function generateOrbSpecs({ maxCount, minRadius, maxRadius, boundsX, boundsY, seed }) {
  const r = makePrng(seed);
  const specs = [];
  const candidateCount = 10;

  for (let i = 0; i < maxCount; i++) {
    const radius = minRadius + r() * (maxRadius - minRadius);
    let bestX = (r() * 2 - 1) * boundsX;
    let bestY = (r() * 2 - 1) * boundsY;

    if (specs.length > 0) {
      let bestScore = -1;
      for (let c = 0; c < candidateCount; c++) {
        const cx = (r() * 2 - 1) * boundsX;
        const cy = (r() * 2 - 1) * boundsY;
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

    const spectrum = ((i * 0.61803398875 + r() * 0.14) % 1 + 1) % 1;
    const dir = i % 2 === 0 ? 1 : -1;
    const spins = dir * (0.95 + r() * 0.55);

    specs.push({
      x: bestX,
      y: bestY,
      z: -0.5 + i * 0.004,
      radius,
      spectrum,
      spins,
      seed: 1.3 + i * 2.17 + r() * 3.0,
    });
  }
  return specs;
}

function generateSpiralOrbSpecs({ maxCount, radius, spacing, startAngle = 0, clockwise = true, seed }) {
  const r = makePrng(seed);
  const b = spacing / (Math.PI * 2);
  const dirSign = clockwise ? 1 : -1;
  const specs = [];

  const posAt = (theta) => {
    const rad = b * theta;
    const a = startAngle + dirSign * theta;
    return [rad * Math.sin(a), rad * Math.cos(a)];
  };

  let theta = 0;
  for (let i = 0; i < maxCount; i++) {
    if (i === 1) {
      theta = Math.PI * 2;
    } else if (i > 1) {
      const [px, py] = posAt(theta);
      const targetSq = spacing * spacing;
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
      for (let it = 0; it < 28; it++) {
        const mid = (lo + hi) * 0.5;
        const [mx, my] = posAt(mid);
        const dx = mx - px;
        const dy = my - py;
        if (dx * dx + dy * dy < targetSq) lo = mid;
        else hi = mid;
      }
      theta = (lo + hi) * 0.5;
    }

    const [x, y] = posAt(theta);
    const spectrum = ((i * 0.61803398875 + 0.13) % 1 + 1) % 1;
    const spinDir = i % 2 === 0 ? 1 : -1;
    const spins = spinDir * (1.05 + r() * 0.35);

    specs.push({
      x,
      y,
      z: -0.5 + i * 0.004,
      radius,
      spectrum,
      spins,
      seed: 1.3 + i * 2.17 + r() * 3.0,
    });
  }
  return specs;
}

function generateSquareSpiralOrbSpecs({ maxCount, radius, spacing, clockwise = true, centerOffsetX = 0.5, centerOffsetY = 0.5, seed }) {
  const r = makePrng(seed);
  const dirs = clockwise
    ? [[0, 1], [1, 0], [0, -1], [-1, 0]]
    : [[0, 1], [-1, 0], [0, -1], [1, 0]];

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
    const spins = spinDir * (1.05 + r() * 0.35);

    specs.push({
      x,
      y,
      z: -0.5 + i * 0.004,
      radius,
      spectrum,
      spins,
      seed: 1.3 + i * 2.17 + r() * 3.0,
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

function buildColorAssignment(maxCount, seed) {
  const r = makePrng(seed + 77.7);
  const colorsA = new Float32Array(maxCount * 3);
  const colorsB = new Float32Array(maxCount * 3);
  const spreadMuls = new Float32Array(maxCount);

  let bag = [];
  const nextPaletteIdx = () => {
    if (bag.length === 0) {
      bag = Array.from({ length: ORB_COLOR_PAIRS.length }, (_, k) => k);
      for (let k = bag.length - 1; k > 0; k--) {
        const j = Math.floor(r() * (k + 1));
        const tmp = bag[k];
        bag[k] = bag[j];
        bag[j] = tmp;
      }
    }
    return bag.pop();
  };

  for (let i = 0; i < maxCount; i++) {
    const pair = ORB_COLOR_PAIRS[nextPaletteIdx()];
    const swap = r() < 0.5;
    const cA = swap ? pair[1] : pair[0];
    const cB = swap ? pair[0] : pair[1];
    const jA = (r() - 0.5) * 0.10;
    const jB = (r() - 0.5) * 0.10;

    colorsA[i * 3 + 0] = constrain(cA[0] + jA, 0, 1);
    colorsA[i * 3 + 1] = constrain(cA[1] - jA * 0.6, 0, 1);
    colorsA[i * 3 + 2] = constrain(cA[2] + jA * 0.8, 0, 1);

    colorsB[i * 3 + 0] = constrain(cB[0] + jB, 0, 1);
    colorsB[i * 3 + 1] = constrain(cB[1] + jB * 0.7, 0, 1);
    colorsB[i * 3 + 2] = constrain(cB[2] - jB * 0.5, 0, 1);

    spreadMuls[i] = 0.68 + r() * 0.68;
  }
  return { colorsA, colorsB, spreadMuls };
}

const mesh = three.mount("thinFilmSequenceInstanced", (THREE) => {
  const geo = new THREE.PlaneGeometry(2.38, 2.38);

  const enterAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT), 1);
  enterAttr.setUsage(THREE.DynamicDrawUsage);
  const spinAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT), 1);
  spinAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT), 1));
  geo.setAttribute("aSpectrum", new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT), 1));
  geo.setAttribute("aEnter", enterAttr);
  geo.setAttribute("aSpinAngle", spinAttr);
  geo.setAttribute("aColorA", new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT * 3), 3));
  geo.setAttribute("aColorB", new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT * 3), 3));
  geo.setAttribute("aSpreadMul", new THREE.InstancedBufferAttribute(new Float32Array(MAX_COUNT), 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uFlowTime: { value: 0 },
      uSaturation: { value: 4.0 },
      uSpectrumShift: { value: 0.01 },
      uSpectrumSpread: { value: 0.75 },
      uColorStrength: { value: 1.12 },
      uCenterWhite: { value: 1.8 },
      uRimStrength: { value: 0.6 },
      uSheen: { value: 0.82 },
      uTransparency: { value: 0.16 },
      uGrain: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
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
    `,
    fragmentShader: /* glsl */ `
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
    `,
  });

  const inst = new THREE.InstancedMesh(geo, mat, MAX_COUNT);
  inst.frustumCulled = false;
  inst.userData = {
    _mat4: new THREE.Matrix4(),
    _pos: new THREE.Vector3(),
    _quat: new THREE.Quaternion(),
    _scale: new THREE.Vector3(),
    cachedSpecKey: "",
    specs: null,
    cachedColorSeed: null,
    colorData: null,
  };
  return inst;
});
if (!mesh) return;

const layout = (params && params.layout) || "squareSpiral";
const stepBeats = Math.max(0.0625, numParam("stepBeats", 0.25));
const radius = Math.max(0.04, numParam("radius", 0.52));
const spacing = Math.max(0.1, numParam("spacing", 1.18));
const enterBeats = Math.max(0.15, numParam("enterBeats", 0.9));
const clockwise = params && params.clockwise !== undefined ? Boolean(params.clockwise) : true;
const seed = numParam("seed", 156.16);

const ud = mesh.userData;
const specKey = `${layout}|${radius}|${spacing}|${clockwise}|${seed}`;
if (ud.cachedSpecKey !== specKey || !ud.specs) {
  ud.cachedSpecKey = specKey;
  ud.specs =
    layout === "squareSpiral"
      ? generateSquareSpiralOrbSpecs({
          maxCount: MAX_COUNT,
          radius,
          spacing,
          clockwise,
          centerOffsetX: 0.5,
          centerOffsetY: 0.5,
          seed,
        })
      : layout === "spiral"
      ? generateSpiralOrbSpecs({
          maxCount: MAX_COUNT,
          radius,
          spacing,
          startAngle: 0,
          clockwise,
          seed,
        })
      : generateOrbSpecs({
          maxCount: MAX_COUNT,
          minRadius: radius * 0.65,
          maxRadius: radius * 1.15,
          boundsX: 4.35,
          boundsY: 2.28,
          seed,
        });

  const seedAttr = mesh.geometry.getAttribute("aSeed");
  const specAttr = mesh.geometry.getAttribute("aSpectrum");
  for (let i = 0; i < MAX_COUNT; i++) {
    seedAttr.array[i] = ud.specs[i].seed;
    specAttr.array[i] = ud.specs[i].spectrum;
  }
  seedAttr.needsUpdate = true;
  specAttr.needsUpdate = true;
}

if (ud.cachedColorSeed !== seed || !ud.colorData) {
  ud.cachedColorSeed = seed;
  ud.colorData = buildColorAssignment(MAX_COUNT, seed);
  const colAAttr = mesh.geometry.getAttribute("aColorA");
  const colBAttr = mesh.geometry.getAttribute("aColorB");
  const spAttr = mesh.geometry.getAttribute("aSpreadMul");
  colAAttr.array.set(ud.colorData.colorsA);
  colBAttr.array.set(ud.colorData.colorsB);
  spAttr.array.set(ud.colorData.spreadMuls);
  colAAttr.needsUpdate = true;
  colBAttr.needsUpdate = true;
  spAttr.needsUpdate = true;
}

const specs = ud.specs;
const elapsedBeat = beat - startBeat;
const totalScheduled = Math.min(MAX_COUNT, Math.max(0, Math.floor(durationBeats / stepBeats + 1e-6)));

const enterAttr = mesh.geometry.getAttribute("aEnter");
const spinAttr = mesh.geometry.getAttribute("aSpinAngle");
const enterArr = enterAttr.array;
const spinArr = spinAttr.array;

const mat4 = ud._mat4;
const posVec = ud._pos;
const quat = ud._quat;
const scaleVec = ud._scale;

let visibleCount = 0;
for (let i = 0; i < MAX_COUNT; i++) {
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

const uniforms = mesh.material.uniforms;
const flowSpeed = numParam("flowSpeed", 2.3);
uniforms.uTime.value = t;
uniforms.uFlowTime.value = t * flowSpeed;
uniforms.uSaturation.value = numParam("saturation", 4.0);
uniforms.uSpectrumShift.value = numParam("spectrumShift", 0.01);
uniforms.uSpectrumSpread.value = numParam("spectrumSpread", 0.75);
uniforms.uColorStrength.value = numParam("colorStrength", 1.12);
uniforms.uCenterWhite.value = numParam("centerWhite", 1.8);
uniforms.uRimStrength.value = numParam("rimStrength", 0.6);
uniforms.uSheen.value = numParam("sheen", 0.82);
uniforms.uTransparency.value = numParam("transparency", 0.16);
uniforms.uGrain.value = numParam("grain", 0.0);

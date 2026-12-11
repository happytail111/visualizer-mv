// 2D Perfect-Circle Uncanny Toy / Clown-Optic Specimen Block
// High-key, bright, childlike toy-factory / clown primary colors (zero dark muddiness),
// with live tunable parameters bound to the studio UI panel.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

// Bright, innocent toy / clown / playroom palettes: [colorA, colorB, chalkWhite, rimTint]
export const UNCANNY_TOY_PALETTES = [
  ["#F2293A", "#FFD41F", "#FAF9F4", "#E84C5C"], // 0: Clown Red × Yellow
  ["#1F5BFF", "#F02E52", "#F7FAFF", "#3E6EF2"], // 1: Playroom Cobalt × Crimson
  ["#FF4D94", "#24DE9E", "#FFF9FC", "#E86DA0"], // 2: Dollhouse Pink × Mint
  ["#FF6B1A", "#7B3AFF", "#FFFDF5", "#8F62E6"], // 3: Jester Orange × Violet
  ["#18C4F0", "#FFE129", "#F7FDFF", "#46B8DB"], // 4: Nursery Cyan × Lemon
];

// Live shared shader parameters (tuned from the mobile PARAM panel)
export const TOY_OPTIC_PARAMS = {
  swirlTwist: 3.2,
  ringMix: 0.44,
  warpAmount: 2.6,
  whiteAmount: 0.48,
  milkVeil: 0.22,
  hollowCore: 0.74,
  chromaAberration: 0.013,
  glare: 0.65,
  flowSpeed: 0.1,
};

export const TOY_OPTIC_DEFAULTS = { ...TOY_OPTIC_PARAMS };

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
  uniform float uSwirlTwist;
  uniform float uRingMix;
  uniform float uWarpAmount;
  uniform float uWhiteAmount;
  uniform float uMilkVeil;
  uniform float uHollowCore;
  uniform float uChroma;
  uniform float uGlare;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uColWhite;
  uniform vec3 uColRim;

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
      p = rot * p * 2.02 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  vec3 evalUncannyPattern(vec2 p, float nr, float ft) {
    vec2 focus = vec2(sin(ft * 4.2 + uSeed) * 0.045, cos(ft * 3.6 + uSeed * 1.3) * 0.04);
    vec2 pf = p - focus;
    float rf = length(pf);
    float af = atan(pf.y, pf.x);

    vec2 warp = vec2(
      fbm(pf * 2.4 + vec2(ft * 0.9, -ft * 0.7) + uSeed),
      fbm(pf * 2.4 + vec2(-ft * 0.6, ft * 1.0) + uSeed + 4.1)
    ) - 0.5;

    float twist = af + rf * uSwirlTwist + warp.x * uWarpAmount + sin(ft * 3.5 + uSeed) * 0.5;
    float pinwheel = sin(twist * 3.0 + fbm(pf * 3.2 + warp * (uWarpAmount * 0.7)) * 3.2);
    float rings = sin(rf * 11.5 - ft * 4.5 + warp.y * (uWarpAmount * 1.6));
    float combo = mix(pinwheel, rings, clamp(uRingMix, 0.0, 1.0));

    float edgeLo = mix(0.02, 0.24, uWhiteAmount);
    float edgeHi = edgeLo + 0.34;
    float maskA = smoothstep(edgeLo, edgeHi, combo);
    float maskB = smoothstep(edgeLo, edgeHi, -combo);
    float whiteBand = 1.0 - clamp(maskA + maskB, 0.0, 1.0);

    float veinThresh = mix(0.88, 0.34, uWhiteAmount);
    float marbleVein = smoothstep(veinThresh, veinThresh + 0.22, fbm(pf * 3.0 + warp * 2.4 + vec2(ft * 0.6)));

    vec3 col = uColWhite;
    col = mix(col, uColA, maskA * 0.92);
    col = mix(col, uColB, maskB * 0.92);
    col = mix(col, uColWhite, clamp(whiteBand * (0.4 + 0.55 * uWhiteAmount) + marbleVein * uWhiteAmount * 0.9, 0.0, 0.92));

    // Blank bright porcelain-doll optical center
    float hollowCore = 1.0 - smoothstep(0.06, 0.26, rf + warp.x * 0.04);
    float stareRing = smoothstep(0.20, 0.25, rf) * (1.0 - smoothstep(0.25, 0.31, rf));
    col = mix(col, uColWhite * 1.02, hollowCore * uHollowCore);
    col = mix(col, mix(uColA, uColB, 0.5), stareRing * 0.42 * uHollowCore);

    // Milky frosted optical glass veil
    float milkyLens = (0.35 + 0.65 * pow(1.0 - clamp(nr, 0.0, 1.0), 1.4)) * uMilkVeil;
    col = mix(col, uColWhite, clamp(milkyLens, 0.0, 0.88));

    return col;
  }

  void main() {
    vec2 rawP = (vUv - 0.5) * 2.0;

    float radiusNorm = 0.84;
    float nr = length(rawP) / radiusNorm;
    if (nr > 1.015) discard;

    vec2 p = rot2(uSpinAngle) * (rawP / radiusNorm);

    // Subtle RGB lens chromatic aberration
    float ca = uChroma * (0.35 + 0.65 * nr);
    vec2 caDir = normalize(rawP + 0.0001) * ca;
    vec3 colR = evalUncannyPattern(p + caDir, nr, uFlowTime);
    vec3 colG = evalUncannyPattern(p, nr, uFlowTime);
    vec3 colB = evalUncannyPattern(p - caDir, nr, uFlowTime);
    vec3 col = vec3(colR.r, colG.g, colB.b);

    // Clean bright toy-glass rim
    float rim = smoothstep(0.84, 0.99, nr);
    vec3 brightRim = mix(uColRim, vec3(0.86, 0.88, 0.91), 0.35);
    col = mix(col, brightRim, rim * 0.44);

    // Playroom fluorescent ceiling-lamp reflection + curved glass sheen
    vec2 gl1 = rot2(0.45) * (rawP - vec2(-0.24, 0.26));
    float box1 = smoothstep(0.18, 0.04, max(abs(gl1.x) * 1.0, abs(gl1.y) * 2.6)) * 0.56;

    vec2 gl2 = rot2(0.45) * (rawP - vec2(0.28, -0.22));
    float box2 = smoothstep(0.12, 0.03, max(abs(gl2.x) * 1.1, abs(gl2.y) * 2.8)) * 0.24;

    float edgeGlare = smoothstep(0.48, 0.92, dot(normalize(rawP + 0.001), normalize(vec2(-0.6, 0.8))))
                    * smoothstep(0.60, 0.88, nr) * (1.0 - smoothstep(0.91, 0.99, nr)) * 0.50;

    col += vec3(0.99, 0.995, 1.0) * (box1 + box2 + edgeGlare) * uGlare;

    float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * 0.026;
    col = clamp(col + grain, 0.0, 1.0);

    float aa = 0.014;
    float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
    float enterAlpha = smoothstep(0.0, 0.20, uEnter);
    float alpha = mask * enterAlpha * mix(0.84, 0.98, rim * 0.5 + box1 * 0.35 * uGlare);

    gl_FragColor = vec4(col, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

export function thinFilmOrb({
  pos = [0, 0, 0],
  radius = 0.85,
  paletteIndex = 0,
  colors,
  enterBeats = 2.8,
  spins = 1.1,
  seed = 1.73,
} = {}) {
  const pal = colors || UNCANNY_TOY_PALETTES[paletteIndex % UNCANNY_TOY_PALETTES.length];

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
          uSwirlTwist: { value: TOY_OPTIC_PARAMS.swirlTwist },
          uRingMix: { value: TOY_OPTIC_PARAMS.ringMix },
          uWarpAmount: { value: TOY_OPTIC_PARAMS.warpAmount },
          uWhiteAmount: { value: TOY_OPTIC_PARAMS.whiteAmount },
          uMilkVeil: { value: TOY_OPTIC_PARAMS.milkVeil },
          uHollowCore: { value: TOY_OPTIC_PARAMS.hollowCore },
          uChroma: { value: TOY_OPTIC_PARAMS.chromaAberration },
          uGlare: { value: TOY_OPTIC_PARAMS.glare },
          uColA: { value: new THREE.Color(pal[0]) },
          uColB: { value: new THREE.Color(pal[1]) },
          uColWhite: { value: new THREE.Color(pal[2]) },
          uColRim: { value: new THREE.Color(pal[3]) },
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
    u.uFlowTime.value = t * TOY_OPTIC_PARAMS.flowSpeed;
    u.uEnter.value = enterU;
    u.uSpinAngle.value = (1.0 - spinProgress) * Math.PI * 2 * spins;
    u.uSwirlTwist.value = TOY_OPTIC_PARAMS.swirlTwist;
    u.uRingMix.value = TOY_OPTIC_PARAMS.ringMix;
    u.uWarpAmount.value = TOY_OPTIC_PARAMS.warpAmount;
    u.uWhiteAmount.value = TOY_OPTIC_PARAMS.whiteAmount;
    u.uMilkVeil.value = TOY_OPTIC_PARAMS.milkVeil;
    u.uHollowCore.value = TOY_OPTIC_PARAMS.hollowCore;
    u.uChroma.value = TOY_OPTIC_PARAMS.chromaAberration;
    u.uGlare.value = TOY_OPTIC_PARAMS.glare;
  };
}

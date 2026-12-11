// 2D Perfect-Circle Uncanny Toy / Clown-Optic Specimen Block
// High-key, bright, childlike toy-factory / clown primary colors (zero dark muddiness),
// warped hypnotic pinwheel-marble bands, blank porcelain-doll optical center,
// harsh real-world playroom fluorescent light reflection, and subtle lens chromatic aberration.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

// Bright, innocent toy / clown / playroom palettes: [colorA, colorB, chalkWhite, rimTint]
export const UNCANNY_TOY_PALETTES = [
  // 0: Classic Clown — Cherry Toy Red × Sunshine Yellow × Chalk White
  ["#F2293A", "#FFD41F", "#FAF9F4", "#E84C5C"],
  // 1: Playroom Mascot — Vivid Toy Cobalt × Toy Crimson × Milk White
  ["#1F5BFF", "#F02E52", "#F7FAFF", "#3E6EF2"],
  // 2: Dollhouse Plastic — Bubblegum Pink × Mint Plastic × Porcelain White
  ["#FF4D94", "#24DE9E", "#FFF9FC", "#E86DA0"],
  // 3: Vintage Jester — Clown Orange × Toy Violet × Cream White
  ["#FF6B1A", "#7B3AFF", "#FFFDF5", "#8F62E6"],
  // 4: Nursery Toy — Sky Cyan × Canary Lemon × Sterile White
  ["#18C4F0", "#FFE129", "#F7FDFF", "#46B8DB"],
];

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
  uniform float uSeed;
  uniform float uEnter;
  uniform float uSpinAngle;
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

  // Evaluates the uncanny warped clown-pinwheel / toy-glass marble pattern at a 2D point
  vec3 evalUncannyPattern(vec2 p, float nr, float t) {
    // Slightly off-center optical focal point that subtly drifts (uncanny staring presence)
    vec2 focus = vec2(sin(t * 0.42 + uSeed) * 0.045, cos(t * 0.36 + uSeed * 1.3) * 0.04);
    vec2 pf = p - focus;
    float rf = length(pf);
    float af = atan(pf.y, pf.x);

    // Slow hypnotic warped distortion (playful geometry subtly going "wrong")
    vec2 warp = vec2(
      fbm(pf * 2.4 + vec2(t * 0.09, -t * 0.07) + uSeed),
      fbm(pf * 2.4 + vec2(-t * 0.06, t * 0.10) + uSeed + 4.1)
    ) - 0.5;

    // Warped concentric clown-bullseye + twisted pinwheel ribbons (incomprehensible yet childlike)
    float twist = af + rf * 3.2 + warp.x * 2.6 + sin(t * 0.35 + uSeed) * 0.5;
    float pinwheel = sin(twist * 3.0 + fbm(pf * 3.2 + warp * 1.8) * 3.2);
    float rings = sin(rf * 11.5 - t * 0.45 + warp.y * 4.2);
    float combo = mix(pinwheel, rings, 0.44 + 0.18 * sin(t * 0.25 + uSeed));

    // Crisp-yet-milky three-way split: Toy Color A, Toy Color B, and Porcelain Chalk White
    float maskA = smoothstep(0.08, 0.42, combo);
    float maskB = smoothstep(0.08, 0.42, -combo);
    float whiteBand = 1.0 - clamp(maskA + maskB, 0.0, 1.0);

    // Extra surreal floating marble ribbon of pure chalky white
    float marbleVein = smoothstep(0.52, 0.74, fbm(pf * 3.0 + warp * 2.4 + vec2(t * 0.06)));

    vec3 col = uColWhite;
    col = mix(col, uColA, maskA * 0.92);
    col = mix(col, uColB, maskB * 0.92);
    col = mix(col, uColWhite, clamp(whiteBand * 0.65 + marbleVein * 0.48, 0.0, 0.88));

    // Uncanny blank bright porcelain-doll "staring" focal ring (NOT dark/black — eerily bright & hollow!)
    float hollowCore = 1.0 - smoothstep(0.06, 0.26, rf + warp.x * 0.04);
    float stareRing = smoothstep(0.20, 0.25, rf) * (1.0 - smoothstep(0.25, 0.31, rf));
    col = mix(col, uColWhite * 1.02, hollowCore * 0.74);
    col = mix(col, mix(uColA, uColB, 0.5), stareRing * 0.42);

    // Subtle milky optical translucency veil (like a vintage frosted plastic/glass doll eye)
    float milkyLens = pow(1.0 - clamp(nr, 0.0, 1.0), 1.5) * 0.22;
    col = mix(col, uColWhite, milkyLens);

    return col;
  }

  void main() {
    vec2 rawP = (vUv - 0.5) * 2.0;

    // Crisp perfect geometric circle
    float radiusNorm = 0.84;
    float nr = length(rawP) / radiusNorm;
    if (nr > 1.015) discard;

    vec2 p = rot2(uSpinAngle) * (rawP / radiusNorm);

    // Real-world vintage camera / optical lens chromatic aberration (subtle RGB split!)
    float ca = 0.013 * (0.35 + 0.65 * nr);
    vec2 caDir = normalize(rawP + 0.0001) * ca;
    vec3 colR = evalUncannyPattern(p + caDir, nr, uTime);
    vec3 colG = evalUncannyPattern(p, nr, uTime);
    vec3 colB = evalUncannyPattern(p - caDir, nr, uTime);
    vec3 col = vec3(colR.r, colG.g, colB.b);

    // Light, clean bright glass-toy rim (ZERO dark/black grime — tinted luminous plastic/glass edge!)
    float rim = smoothstep(0.84, 0.99, nr);
    vec3 brightRim = mix(uColRim, vec3(0.86, 0.88, 0.91), 0.35);
    col = mix(col, brightRim, rim * 0.44);

    // Harsh real-world playroom / hospital fluorescent ceiling-lamp reflection (curved softbox glare)
    // Gives immediate photographic "real physical toy in a stark lit room" uncanniness
    vec2 gl1 = rawP - vec2(-0.24, 0.26);
    gl1 = rot2(0.45) * gl1;
    float box1 = smoothstep(0.18, 0.04, max(abs(gl1.x) * 1.0, abs(gl1.y) * 2.6)) * 0.38;

    vec2 gl2 = rawP - vec2(0.28, -0.22);
    gl2 = rot2(0.45) * gl2;
    float box2 = smoothstep(0.12, 0.03, max(abs(gl2.x) * 1.1, abs(gl2.y) * 2.8)) * 0.16;

    // Delicate inner curved glass sheen along top-left edge
    float edgeGlare = smoothstep(0.48, 0.92, dot(normalize(rawP + 0.001), normalize(vec2(-0.6, 0.8))))
                    * smoothstep(0.60, 0.88, nr) * (1.0 - smoothstep(0.91, 0.99, nr)) * 0.34;

    col += vec3(0.99, 0.995, 1.0) * (box1 + box2 + edgeGlare);

    // Subtle real-world analog photo micro-grain (kept light & clean, never muddy)
    float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * 0.026;
    col = clamp(col + grain, 0.0, 1.0);

    // Crisp anti-aliased perfect circle alpha (light optical translucency)
    float aa = 0.014;
    float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
    float enterAlpha = smoothstep(0.0, 0.20, uEnter);
    float alpha = mask * enterAlpha * mix(0.84, 0.98, rim * 0.5 + box1 * 0.4);

    gl_FragColor = vec4(col, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * 2D Perfect-Circle Uncanny Toy / Clown-Optic Specimen Block.
 */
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
          uSeed: { value: seed },
          uEnter: { value: 1 },
          uSpinAngle: { value: 0 },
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
    u.uEnter.value = enterU;
    u.uSpinAngle.value = (1.0 - spinProgress) * Math.PI * 2 * spins;
  };
}

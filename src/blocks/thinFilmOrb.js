// 2D Perfect-Circle Grotesque Thin-Film Specimen Block
// Crisp sterile perfect circle filled with real-world visceral, unsettling optical colors:
// oil-slick iridescence, bruised tissue, formaldehyde serum, fine capillary membrane veins,
// and clammy wet sheen slowly churning inside.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

// Curated grotesque / visceral real-world optical palettes: [baseSerum, midTissue, toxicIridescence, rimShadow]
export const GROTESQUE_PALETTES = [
  // 0: Bruised Flesh × Bile Oil × Clotted Blood
  ["#BFB995", "#6B2436", "#8B9B28", "#2B1018"],
  // 1: Formaldehyde Olive × Necrotic Plum × Mold Chartreuse
  ["#AEB09B", "#4B2B39", "#556E2A", "#1E2418"],
  // 2: Dead Fish-Eye Silver × Toxic Petroleum Teal × Jaundice Ochre
  ["#9BA29B", "#1F524A", "#9E8022", "#1B2524"],
  // 3: Inflamed Raw Tissue × Gangrene Slate × Fatty Serum
  ["#C4B589", "#86222B", "#334757", "#2A1216"],
  // 4: Insect Carapace × Bruised Violet × Sickly Mucus
  ["#B6B9A0", "#3F2142", "#7E8C26", "#1C1A24"],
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
  uniform vec3 uColBase;   // clammy serum / pale dead tissue
  uniform vec3 uColMid;    // bruised flesh / organ plum / inflamed red
  uniform vec3 uColToxic;  // bile yellow / petroleum teal / mold green
  uniform vec3 uColRim;    // clotted blood / necrotic dark rim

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
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  // Ridged noise for organic capillary veins / mucus membrane folds
  float ridgeFbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
      v += a * pow(n, 3.0);
      p = rot * p * 2.15 + vec2(3.1, 5.7);
      a *= 0.48;
    }
    return v;
  }

  mat2 rot2(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat2(c, -s, s, c);
  }

  // Sickly petroleum / decaying oil-slick interference tint (low-value, off-hue, never pretty pastel)
  vec3 oilSlick(float phase) {
    vec3 c = vec3(0.46, 0.44, 0.34) + vec3(0.32, 0.30, 0.24) * cos(6.28318 * (phase + vec3(0.02, 0.26, 0.56)));
    // Shift slightly toward sickly greenish-yellow & murky bruised purple
    c *= vec3(0.96, 1.02, 0.82);
    return clamp(c, 0.0, 1.0);
  }

  void main() {
    vec2 rawP = (vUv - 0.5) * 2.0;

    // Sterile geometric perfect circle (clinical specimen slide contrast!)
    float radiusNorm = 0.84;
    float nr = length(rawP) / radiusNorm;
    if (nr > 1.015) discard;

    vec2 p = rot2(uSpinAngle) * (rawP / radiusNorm);

    // Slow churning biological fluid drift (double domain warp)
    vec2 tSlow = vec2(uTime * 0.065, -uTime * 0.05);
    vec2 q = vec2(
      fbm(p * 2.2 + tSlow + uSeed),
      fbm(p * 2.2 - tSlow * 0.85 + uSeed + 4.3)
    );
    vec2 r = vec2(
      fbm(p * 2.6 + q * 1.9 + vec2(uTime * 0.04, 0.0) + uSeed * 1.4),
      fbm(p * 2.6 + q * 1.9 - vec2(0.0, uTime * 0.045) + uSeed * 0.7)
    );

    float thickness = fbm(p * 2.8 + r * 1.8) * 0.76 + nr * nr * 0.44;
    float veins = ridgeFbm(p * 3.1 + q * 1.65 - tSlow * 0.6 + uSeed * 2.1);

    // Combine sickly serum base + bruised flesh pools + toxic bile/oil iridescence
    float bruisePool = smoothstep(0.28, 0.76, r.x);
    float toxicSheen = smoothstep(0.34, 0.78, sin(thickness * 8.2 + r.y * 4.5) * 0.5 + 0.5);

    vec3 col = mix(uColBase, uColMid, bruisePool * 0.85);
    col = mix(col, uColToxic, toxicSheen * 0.62);

    // Oily petroleum iridescence riding across the curved membrane folds
    vec3 slick = oilSlick(thickness * 1.15 + r.y * 0.6 + uSeed * 0.3);
    float slickMask = smoothstep(0.18, 0.92, nr) * (0.35 + 0.65 * toxicSheen);
    col = mix(col, slick, slickMask * 0.46);

    // Fine organic capillary veins / ruptured membrane threads writhing slightly beneath the film
    float fineVeins = smoothstep(0.46, 0.84, veins);
    vec3 veinCol = mix(uColRim, uColMid * 0.72, 0.45);
    col = mix(col, veinCol, fineVeins * 0.58);

    // Clammy, slightly jaundiced murky-translucent center (like thick vitreous fluid / cataracted film)
    float murkyCenter = pow(1.0 - clamp(nr, 0.0, 1.0), 1.7) * (0.32 + 0.45 * q.y);
    vec3 clammyFluid = mix(uColBase, vec3(0.84, 0.85, 0.76), 0.55);
    col = mix(col, clammyFluid, murkyCenter * 0.48);

    // Dark congested / clotted optical refraction around the perfect-circle boundary
    float rim = smoothstep(0.76, 0.99, nr);
    col = mix(col, uColRim, rim * 0.74);

    // Wet slimy oil-film specular crescent (slightly yellowish-clammy instead of clean white)
    float crescent = smoothstep(0.46, 0.90, dot(normalize(rawP + 0.001), normalize(vec2(-0.58, 0.81))))
                   * smoothstep(0.50, 0.86, nr) * (1.0 - smoothstep(0.90, 0.99, nr));
    float wetPatch = smoothstep(0.62, 0.88, veins) * (1.0 - nr * 0.5) * 0.16;
    col += vec3(0.90, 0.92, 0.80) * (crescent * 0.28 + wetPatch);

    // Gritty photographic micro-grain (raw clinical specimen photo feel)
    float grain = (hash21(vUv * 440.0 + floor(uTime * 10.0) * 0.13) - 0.5) * 0.042;
    col = clamp(col + grain, 0.0, 1.0);

    // Crisp anti-aliased perfect-circle edge
    float aa = 0.014;
    float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
    float enterAlpha = smoothstep(0.0, 0.22, uEnter);
    float alpha = mask * enterAlpha * mix(0.76, 0.97, rim * 0.72 + bruisePool * 0.25 + fineVeins * 0.2);

    gl_FragColor = vec4(col, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * 2D Perfect-Circle Grotesque Thin-Film Specimen Block.
 */
export function thinFilmOrb({
  pos = [0, 0, 0],
  radius = 0.85,
  paletteIndex = 0,
  colors, // optional custom [base, mid, toxic, rim]
  enterBeats = 2.8,
  spins = 1.1,
  seed = 1.73,
} = {}) {
  const pal = colors || GROTESQUE_PALETTES[paletteIndex % GROTESQUE_PALETTES.length];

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
          uColBase: { value: new THREE.Color(pal[0]) },
          uColMid: { value: new THREE.Color(pal[1]) },
          uColToxic: { value: new THREE.Color(pal[2]) },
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

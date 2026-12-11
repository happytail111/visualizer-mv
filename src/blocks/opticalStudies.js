// 4 Real-World 2D Optical Specimen Studies (Photographic Light-Based Shaders)
// Rendered on flat 2D planes (Orthographic Three.js quads) — NOT glossy CG 3D balls.
// Color emerges from optical physics: thin-film interference, chromatic dispersion,
// backlit caustics, fine radial iris striations, and photographic film grain.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

export const STUDY_VARIANTS = [
  { id: 0, key: "iris", label: "案A 水晶体" },
  { id: 1, key: "thinfilm", label: "案B 薄膜光" },
  { id: 2, key: "caustic", label: "案C 逆光ゲル" },
  { id: 3, key: "scanner", label: "案D 標本ガラス" },
];

export const ACTIVE_STUDY = {
  variant: 0,
};

const OPTICAL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const OPTICAL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uSeed;
  uniform float uEnter;       // 0 -> 1 emergence from nothingness
  uniform float uSpinAngle;   // slows to 0 and stays fixed
  uniform float uWobble;      // subtle soft settle
  uniform float uSpectrum;    // per-object optical phase / spectral bias
  uniform float uVariant;     // 0: iris, 1: thinfilm, 2: caustic, 3: scanner

  varying vec2 vUv;

  // --- Deterministic 2D hash & value noise (for organic imperfections & film grain) ---
  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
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

  // Real physical thin-film / spectral interference palette (muted real-world light, not neon)
  vec3 spectralLight(float phase) {
    // Cosine spectrum calibrated to natural glass dispersion / soap-film tones
    vec3 c = 0.52 + 0.44 * cos(6.28318 * (phase + vec3(0.00, 0.31, 0.62)));
    // Softly desaturate slightly toward real-world optical photography
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    return mix(vec3(lum), c, 0.78);
  }

  // Organic non-circular 2D silhouette distance (squishy/hand-formed contour)
  float organicRadius(vec2 p, float t, float seed, float asym) {
    float ang = atan(p.y, p.x);
    float r = length(p);
    float w1 = sin(ang * 2.0 + seed * 1.7) * 0.045;
    float w2 = cos(ang * 3.0 - seed * 2.3) * 0.032;
    float w3 = (noise(vec2(cos(ang), sin(ang)) * 1.8 + seed) - 0.5) * 0.06;
    float breath = sin(ang * 2.0 + t * 0.6 + seed) * 0.010;
    float squish = uWobble * cos(ang * 2.0) * 0.065;
    float radTarget = 0.78 + asym * (w1 + w2 + w3) + breath + squish;
    return r / radTarget; // 0 at center, 1 at silhouette edge
  }

  // ============================================================================
  // 案A: OPTICAL IRIS (白内障の水晶体・静かに見つめる光学標本)
  // ============================================================================
  vec4 renderIris(vec2 p, float nr, float t) {
    float ang = atan(p.y, p.x);

    // Subtle organic gaze drift (barely perceptible stillness, staring straight at viewer)
    vec2 gaze = vec2(sin(t * 0.35 + uSeed) * 0.012, cos(t * 0.28 + uSeed * 1.4) * 0.010);
    vec2 pg = p - gaze;
    float rG = length(pg);
    float aG = atan(pg.y, pg.x);

    // Slow drifting optical field inside the clouded eye lens
    vec2 warp = vec2(
      fbm(pg * 2.8 + vec2(t * 0.07, -t * 0.05) + uSeed),
      fbm(pg * 2.8 + vec2(-t * 0.06, t * 0.08) + uSeed + 4.2)
    ) - 0.5;

    // Fine radial iris striation fibers (real anatomical / optical lens feel)
    vec2 polarUv = vec2(cos(aG), sin(aG)) * 3.2 + warp * 1.1;
    float fibers = fbm(polarUv * 2.6 + vec2(rG * 2.2, t * 0.06));
    float fineLines = fbm(vec2(cos(aG * 1.0) * 9.0, sin(aG * 1.0) * 9.0) + warp * 1.6 + rG * 1.5);
    float irisTex = mix(fibers, fineLines, 0.45);

    // Light-born spectral refraction split (2 subtle harmonious hues derived from uSpectrum)
    float dispPhase = uSpectrum + irisTex * 0.34 + rG * 0.25 + warp.x * 0.28;
    vec3 refrColA = spectralLight(dispPhase);
    vec3 refrColB = spectralLight(dispPhase + 0.16);
    vec3 lightTint = mix(refrColA, refrColB, smoothstep(0.25, 0.78, fbm(pg * 3.4 + warp * 2.0 + t * 0.09)));

    // Deep staring central pupil/aperture (not pitch cartoon black — smoky shadowed vitreous depth)
    float pupilEdge = 0.25 + 0.025 * sin(aG * 3.0 + warp.x * 4.0) + 0.012 * sin(t * 0.7 + uSeed);
    float pupilMask = 1.0 - smoothstep(pupilEdge - 0.06, pupilEdge + 0.09, rG);
    vec3 pupilColor = mix(vec3(0.08, 0.09, 0.11), refrColA * 0.26, 0.35);

    // Outer limbal ring (subtle dark refractive boundary like a real cornea/glass edge)
    float limbal = smoothstep(0.76, 0.97, nr);
    vec3 limbalCol = mix(vec3(0.18, 0.20, 0.23), refrColB * 0.35, 0.45);

    // Combine iris body + dark staring core + limbal edge
    vec3 body = mix(lightTint * 0.88 + vec3(0.08), pupilColor, pupilMask * 0.86);
    body = mix(body, limbalCol, limbal * 0.48);

    // Cataract milky veil suspended across the front of the lens (cloudy, hazy, poetic)
    float cataract = fbm(pg * 3.6 - vec2(t * 0.05, t * 0.04) + uSeed * 2.0);
    float milkyCore = smoothstep(0.0, 0.65, 1.0 - nr * 0.7) * (0.28 + 0.42 * cataract);
    vec3 milkyTint = vec3(0.92, 0.93, 0.945);
    body = mix(body, milkyTint, clamp(milkyCore * 0.68, 0.0, 0.62));

    // Delicate chromatic dispersion fringe at the refractive outer ring (seamless periodic)
    float ringBand = smoothstep(0.78, 0.94, nr) * (1.0 - smoothstep(0.95, 1.02, nr));
    vec3 prismEdge = spectralLight(uSpectrum + sin(ang) * 0.22 + cos(ang) * 0.18 + 0.1);
    body = mix(body, prismEdge * 0.92 + vec3(0.08), ringBand * 0.32);

    // Subtle real window-reflection catchlight (quiet photographic eye reflection, NOT anime white circle)
    vec2 catchP = pg - vec2(-0.19, 0.21);
    float catchWin = smoothstep(0.16, 0.02, length(catchP * vec2(1.0, 1.45))) * 0.32;
    float catchSub = smoothstep(0.09, 0.01, length(pg - vec2(0.16, -0.14))) * 0.14;
    body += vec3(0.96, 0.97, 0.99) * (catchWin + catchSub);

    // Subtle photographic micro-grain
    float grain = (hash21(vUv * 420.0 + floor(t * 12.0) * 0.1) - 0.5) * 0.032;
    body = clamp(body + grain, 0.0, 1.0);

    // Soft photographic edge alpha (flat 2D contact contour)
    float mask = 1.0 - smoothstep(0.94, 1.01, nr);
    float translucency = mix(0.86, 0.96, pupilMask * 0.4 + limbal * 0.5);
    return vec4(body, mask * translucency);
  }

  // ============================================================================
  // 案B: THIN FILM (薄膜干渉・無色ガラスが光だけで発色するレンズ標本)
  // ============================================================================
  vec4 renderThinFilm(vec2 p, float nr, float t) {
    // Micro-thickness topography of an oil/coating film drifting slowly
    vec2 q = vec2(
      fbm(p * 2.2 + vec2(t * 0.08, -t * 0.06) + uSeed),
      fbm(p * 2.2 + vec2(-t * 0.05, t * 0.09) + uSeed + 3.7)
    );
    float thickness = fbm(p * 2.6 + q * 1.45 + vec2(t * 0.04, 0.0)) * 0.72 + nr * nr * 0.45;

    // Pure optical thin-film interference color (no solid paint — light wavelength shift!)
    vec3 filmCol = spectralLight(uSpectrum + thickness * 0.85);
    vec3 glassBase = vec3(0.935, 0.942, 0.952);

    // Interference intensity strongest in mid-band and gentle folds
    float iridescence = smoothstep(0.12, 0.85, nr) * (0.45 + 0.55 * sin(thickness * 9.0) * 0.5 + 0.5);
    vec3 col = mix(glassBase, filmCol, clamp(iridescence * 0.58, 0.18, 0.68));

    // Quiet dark optical aperture in center (like an antique coated camera lens staring at you)
    float r = length(p);
    float aperture = 1.0 - smoothstep(0.14, 0.34, r + (q.x - 0.5) * 0.06);
    float innerRing = smoothstep(0.28, 0.33, r) * (1.0 - smoothstep(0.33, 0.40, r));
    vec3 deepLens = mix(vec3(0.12, 0.14, 0.18), filmCol * 0.35, 0.42);
    col = mix(col, deepLens, aperture * 0.78);
    col = mix(col, spectralLight(uSpectrum + 0.42), innerRing * 0.38);

    // Crisp hairline optical rim & subtle milky-pearl veil
    float rim = smoothstep(0.84, 0.99, nr);
    col = mix(col, vec3(0.32, 0.35, 0.40) * 0.7 + filmCol * 0.3, rim * 0.55);

    // Subtle soft diffused specular crescent
    float crescent = smoothstep(0.55, 0.92, dot(normalize(p + 0.001), normalize(vec2(-0.6, 0.8))))
                   * smoothstep(0.55, 0.85, nr) * (1.0 - smoothstep(0.88, 0.98, nr));
    col += vec3(0.98, 0.99, 1.0) * crescent * 0.36;

    float grain = (hash21(vUv * 420.0) - 0.5) * 0.025;
    col = clamp(col + grain, 0.0, 1.0);

    float mask = 1.0 - smoothstep(0.95, 1.01, nr);
    float alpha = mask * mix(0.68, 0.94, aperture * 0.55 + rim * 0.6 + iridescence * 0.25);
    return vec4(col, alpha);
  }

  // ============================================================================
  // 案C: CAUSTIC GEL (逆光ライトテーブル上の半透明ゲル・光の集光線)
  // ============================================================================
  vec4 renderCausticGel(vec2 p, float nr, float t) {
    // Domain-warped fluid gel density
    vec2 drift = vec2(t * 0.09, -t * 0.07);
    vec2 q = vec2(
      fbm(p * 2.5 + drift + uSeed),
      fbm(p * 2.5 - drift * 0.8 + uSeed + 5.1)
    );
    float field = fbm(p * 3.0 + q * 1.6);

    // Optical caustic ridges (sharp bright light threads focused through curved translucent gel)
    float caustic1 = pow(1.0 - abs(sin(field * 10.5 + p.x * 2.2 - t * 0.35)), 6.0);
    float caustic2 = pow(1.0 - abs(cos(field * 8.0 + p.y * 2.5 + t * 0.28)), 5.0);
    float caustics = clamp(caustic1 * 0.65 + caustic2 * 0.45, 0.0, 1.0);

    // Chromatic dispersion: sample spectral color slightly shifted for R/G/B light split
    vec3 specMain = spectralLight(uSpectrum + field * 0.42);
    vec3 specShift = spectralLight(uSpectrum + field * 0.42 + 0.14);

    // Backlit translucent off-white gel base (light passing straight through from behind!)
    vec3 backlit = mix(vec3(0.94, 0.95, 0.96), specMain, 0.42 * (0.4 + 0.6 * nr));
    backlit = mix(backlit, specShift, smoothstep(0.42, 0.78, q.x) * 0.45);

    // Soft shadowy staring core suspended slightly inside the gel
    float coreDist = length(p - (q - 0.5) * 0.08);
    float coreShadow = 1.0 - smoothstep(0.10, 0.44, coreDist);
    vec3 coreCol = mix(vec3(0.16, 0.18, 0.22), specMain * 0.42, 0.5);
    backlit = mix(backlit, coreCol, coreShadow * 0.62);

    // Add glowing luminous caustic filaments inside the gel
    vec3 causticLight = mix(vec3(1.0, 0.995, 0.98), specShift * 0.4 + vec3(0.75), 0.5);
    backlit += causticLight * caustics * (0.45 * (1.0 - nr * 0.35));

    // Real water/gel droplet meniscus edge (subtle dark refraction band right inside boundary)
    float meniscus = smoothstep(0.76, 0.95, nr);
    vec3 edgeTint = mix(vec3(0.26, 0.29, 0.34), specMain * 0.48, 0.55);
    backlit = mix(backlit, edgeTint, meniscus * 0.52);

    float grain = (hash21(vUv * 400.0) - 0.5) * 0.024;
    backlit = clamp(backlit + grain, 0.0, 1.0);

    float mask = 1.0 - smoothstep(0.93, 1.01, nr);
    float alpha = mask * mix(0.62, 0.95, meniscus * 0.75 + coreShadow * 0.45 + caustics * 0.25);
    return vec4(backlit, alpha);
  }

  // ============================================================================
  // 案D: SCANNER GLASS (フラットベッドスキャナー上のすりガラス／鉱物標本)
  // ============================================================================
  vec4 renderScannerGlass(vec2 p, float nr, float t) {
    // Frosted glass micro-scattering jitter
    float frostA = hash21(floor(vUv * 260.0) + uSeed) - 0.5;
    float frostB = hash21(floor(vUv * 260.0) + uSeed + 19.3) - 0.5;
    vec2 pFrost = p + vec2(frostA, frostB) * 0.014;

    float ang = atan(pFrost.y, pFrost.x);
    float r = length(pFrost);

    // Slow muted prismatic light leak under frosted glass
    vec2 flow = vec2(t * 0.05, -t * 0.04);
    float n1 = fbm(pFrost * 2.4 + flow + uSeed);
    float n2 = fbm(pFrost * 4.2 - flow * 1.2 + uSeed + 6.4);

    // Muted, realistic photographic tones (low-chroma spectral light through thick frosted glass)
    vec3 c1 = mix(vec3(0.84, 0.85, 0.86), spectralLight(uSpectrum + n1 * 0.32), 0.56);
    vec3 c2 = mix(vec3(0.88, 0.88, 0.87), spectralLight(uSpectrum + 0.19 + n2 * 0.28), 0.48);
    vec3 col = mix(c1, c2, smoothstep(0.30, 0.72, n1));

    // Hauntingly still dark-cloudy pupil core staring directly out of the frosted glass
    float pupilR = 0.27 + (n2 - 0.5) * 0.05;
    float pupil = 1.0 - smoothstep(pupilR - 0.12, pupilR + 0.14, r);
    float irisRing = smoothstep(0.28, 0.42, r) * (1.0 - smoothstep(0.48, 0.68, r));
    vec3 deepSlate = mix(vec3(0.10, 0.11, 0.13), c1 * 0.32, 0.3);
    col = mix(col, deepSlate, pupil * 0.82);

    // Subtle spectral halo around the dark core (seamless periodic)
    vec3 halo = spectralLight(uSpectrum + sin(ang) * 0.15 + cos(ang) * 0.12 + n1 * 0.2);
    col = mix(col, halo, irisRing * 0.28);

    // Scanner flatbed contact ring (flattened 2D optical pressure line)
    float contactRing = smoothstep(0.82, 0.96, nr);
    col = mix(col, vec3(0.42, 0.44, 0.47), contactRing * 0.38);

    // Tactile frosted-glass grain & faint horizontal scanner sheen
    float scanBand = smoothstep(0.85, 1.0, sin(p.y * 5.0 - t * 0.4 + uSeed) * 0.5 + 0.5) * 0.07;
    float fineGrain = (hash21(vUv * 480.0 + floor(t * 8.0) * 0.17) - 0.5) * 0.055;
    col = clamp(col + scanBand + fineGrain, 0.0, 1.0);

    float mask = 1.0 - smoothstep(0.92, 1.01, nr);
    return vec4(col, mask * mix(0.84, 0.97, pupil * 0.4 + contactRing * 0.4));
  }

  void main() {
    // Centered coordinates (-1..1) with spin-in rotation that stops cleanly
    vec2 rawP = (vUv - 0.5) * 2.0;
    vec2 p = rot2(uSpinAngle) * rawP;

    float asym = (uVariant > 1.5 && uVariant < 2.5) ? 1.35 : 0.95;
    float nr = organicRadius(p, uTime, uSeed, asym);
    if (nr > 1.03) discard;

    vec4 outCol;
    if (uVariant < 0.5) {
      outCol = renderIris(p, nr, uTime);
    } else if (uVariant < 1.5) {
      outCol = renderThinFilm(p, nr, uTime);
    } else if (uVariant < 2.5) {
      outCol = renderCausticGel(p, nr, uTime);
    } else {
      outCol = renderScannerGlass(p, nr, uTime);
    }

    // Condense softly out of nothingness on initial frames
    float enterAlpha = smoothstep(0.0, 0.22, uEnter);
    gl_FragColor = vec4(outCol.rgb, outCol.a * enterAlpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * 2D Optical Specimen Block (rendered as a flat photographic plane in orthographic Three.js).
 * - Emerges from nothingness with a gentle rotational focus-in and soft elastic settle
 * - Stops completely and quietly holds eye contact (`sticky: true`)
 * - Internal light-based spectrum / iris / caustics drift slowly with global `t`
 * - Switches live across all 4 proposals via `ACTIVE_STUDY.variant`
 */
export function opticalSpecimen({
  pos = [0, 0, 0],
  size = 1.8,
  spectrum = 0.08,   // optical wavelength bias (unique color-from-light per object)
  enterBeats = 2.6,
  spins = 0.85,
  squish = 0.7,
  seed = 1.37,
} = {}) {
  return ({ three, t, localBeat, bpm }) => {
    const mesh = three.mount("specimen", (THREE) => {
      const geo = new THREE.PlaneGeometry(size, size);
      const mat = new THREE.ShaderMaterial({
        vertexShader: OPTICAL_VERTEX_SHADER,
        fragmentShader: OPTICAL_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uSeed: { value: seed },
          uEnter: { value: 1 },
          uSpinAngle: { value: 0 },
          uWobble: { value: 0 },
          uSpectrum: { value: spectrum },
          uVariant: { value: ACTIVE_STUDY.variant },
        },
      });
      return new THREE.Mesh(geo, mat);
    });
    if (!mesh) return;

    const enterU = constrain(localBeat / Math.max(0.25, enterBeats), 0, 1);
    const enterSec = localBeat * (60 / bpm);

    // Emerge smoothly from nothingness + subtle soft settle
    const scaleCurve = easeOutExpo(constrain(enterU * 1.4, 0, 1));
    const wobble =
      enterU > 0.06
        ? Math.sin((enterSec - 0.08) * 12.0) * Math.exp(-(enterSec - 0.08) * 4.0) * squish
        : 0;
    const s = Math.max(0.0001, scaleCurve * (1.0 + wobble * 0.04));

    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.set(s, s, 1);

    // Rotate in smoothly and come to a dead still gaze
    const spinProgress = easeOutQuint(enterU);
    const spinAngle = (1.0 - spinProgress) * Math.PI * 2 * spins;

    const u = mesh.material.uniforms;
    u.uTime.value = t;
    u.uEnter.value = enterU;
    u.uSpinAngle.value = spinAngle;
    u.uWobble.value = wobble;
    u.uVariant.value = ACTIVE_STUDY.variant;
  };
}

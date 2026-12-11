// Custom Block Functions Library
// Reusable 2D / 3D / Accumulation / Hybrid block functions for MV projects.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

// Curated 2-color marble combinations (vivid pigments viewed through a milky opalescent veil)
export const MARBLE_PALETTES = [
  ["#1D56E8", "#F04F36"], // Cobalt × Vermilion Coral
  ["#149E7E", "#F5AC1E"], // Emerald Teal × Amber Ochre
  ["#8C3BE8", "#AEE626"], // Orchid Violet × Acid Chartreuse
  ["#E23462", "#2BC2E6"], // Crimson Rose × Cerulean Cyan
  ["#F27D38", "#2E46CC"], // Apricot Orange × Ultramarine
  ["#D957A8", "#24A68A"], // Magenta Pink × Viridian Mint
];

const MARBLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uDistortion;
  uniform float uSquishAmt;
  uniform float uWobble;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;

  // Compact 3D value noise for organic hand-blown asymmetry
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  vec3 displace(vec3 p) {
    vec3 n = normalize(p);
    // Static organic asymmetry (imperfect hand-blown bead)
    float d1 = noise3(n * 1.85 + vec3(uSeed, uSeed * 1.7, uSeed * 0.6)) - 0.5;
    float d2 = noise3(n * 3.4 - vec3(uSeed * 0.9, uSeed * 2.3, uSeed * 1.1)) - 0.5;

    // Gentle living squishy undulation (very slow, pressable gel feel)
    float breath = sin(n.x * 2.8 + uTime * 1.1 + uSeed) * cos(n.y * 2.4 - uTime * 0.85 + uSeed * 1.3);
    float jelly = uWobble * (n.y * n.y - 0.35);

    float radial = 1.0 + uDistortion * (d1 * 0.34 + d2 * 0.14) + uSquishAmt * 0.028 * breath;
    vec3 outP = p * radial;
    // Volume-preserving elastic squash & stretch on entrance settle
    float sy = 1.0 + jelly * 0.22;
    float sxz = 1.0 / sqrt(max(0.55, sy));
    outP.x *= sxz;
    outP.z *= sxz;
    outP.y *= sy;
    return outP;
  }

  void main() {
    vec3 p = displace(position);

    // Approximate perturbed normal via finite differences along tangent basis
    vec3 n0 = normalize(position);
    vec3 up = abs(n0.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 t1 = normalize(cross(up, n0));
    vec3 t2 = cross(n0, t1);
    float eps = 0.025;
    vec3 p1 = displace(normalize(position + t1 * eps) * length(position));
    vec3 p2 = displace(normalize(position + t2 * eps) * length(position));
    vec3 localNormal = normalize(cross(p1 - p, p2 - p));
    if (dot(localNormal, n0) < 0.0) localNormal = -localNormal;

    vLocalPos = p;
    vec4 worldPos = modelMatrix * vec4(p, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalDir = normalize(mat3(modelMatrix) * localNormal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const MARBLE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uFlowTime;
  uniform float uSeed;
  uniform float uOpacity;
  uniform float uCloudiness;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;

  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.13, 0.27, 0.41));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.03 + vec3(1.7, 9.2, 4.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 N = normalize(vNormalDir);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.4);

    // Refracted internal coordinate so marble ribbons feel suspended inside the cloudy orb
    vec3 refrDir = refract(-V, N, 0.74);
    vec3 p = vLocalPos * 1.45 + refrDir * 0.28 + vec3(uSeed * 2.1, uSeed * 0.7, -uSeed * 1.4);

    // Slow organic domain-warped marble swirl flowing naturally with time
    vec3 drift1 = vec3(uFlowTime * 0.35, -uFlowTime * 0.24, uFlowTime * 0.19);
    vec3 q = vec3(
      fbm(p + drift1),
      fbm(p + vec3(5.2, 1.3, 2.8) - drift1 * 0.8),
      fbm(p + vec3(2.1, 7.4, 3.6) + drift1 * 0.6)
    );

    vec3 r = vec3(
      fbm(p + 2.35 * q + vec3(1.7, 9.2, 0.4) + uFlowTime * 0.14),
      fbm(p + 2.35 * q + vec3(8.3, 2.8, 5.1) - uFlowTime * 0.11),
      fbm(p + 2.10 * q + vec3(3.4, 4.9, 7.2))
    );

    float swirl = fbm(p + 2.6 * r);
    // Silky folded glass-marble ribbons + soft organic diffusion
    float streakPhase = p.x * 2.8 + p.y * 2.1 - p.z * 1.6 + r.x * 6.4 + q.y * 3.8;
    float ribbon = 0.5 + 0.5 * sin(streakPhase);
    float fineStreak = smoothstep(0.32, 0.72, 0.5 + 0.5 * sin(streakPhase * 2.1 + q.z * 3.0));
    float blend = smoothstep(0.14, 0.86, mix(swirl, ribbon, 0.68));

    // Milky-white swirled vein running between the 2 colors
    float milkVein = smoothstep(0.54, 0.86, mix(fbm(p * 1.9 + 2.1 * q - drift1 * 0.5), fineStreak, 0.45));

    // Mix the 2 chosen pigments + milky swirl thread
    vec3 pigment = mix(uColorA, uColorB, blend);
    vec3 milkyBase = vec3(0.935, 0.944, 0.955);
    pigment = mix(pigment, milkyBase, milkVein * 0.52);

    // Cataract-like cloudy opalescent veil: concentrated misty lens haze across center-mid depth
    float lensCore = smoothstep(0.18, 0.98, ndotv);
    float cataractNoise = fbm(vLocalPos * 2.8 + vec3(uSeed * 3.1) + uFlowTime * 0.08);
    float fogAmount = clamp(uCloudiness * (0.36 + 0.42 * pow(lensCore, 1.35) + 0.24 * cataractNoise), 0.14, 0.76);
    vec3 cloudyColor = mix(pigment, milkyBase, fogAmount);

    // Soft squishy subsurface lighting (translucent silicone/gel/eye-surface feel)
    vec3 L1 = normalize(vec3(0.52, 0.82, 0.72));
    vec3 L2 = normalize(vec3(-0.72, -0.35, 0.55));
    float diff1 = dot(N, L1) * 0.5 + 0.5;
    float diff2 = dot(N, L2) * 0.5 + 0.5;

    vec3 lit = cloudyColor * (0.78 + 0.25 * diff1 + 0.09 * diff2);

    // Subtle cool-tinted vitreous Fresnel edge depth so the cloudy silhouette reads cleanly on #FFFFFF
    vec3 deepTint = mix(uColorA, uColorB, 0.5) * 0.44 + vec3(0.30, 0.32, 0.36);
    lit = mix(lit, deepTint, fresnel * 0.36);

    // Softer moist gel sheen (less harsh plastic hotspot, more pressable squishy translucency)
    vec3 H1 = normalize(L1 + V);
    float softSheen = pow(max(dot(N, H1), 0.0), 10.0) * 0.18;
    float wetSpec = pow(max(dot(N, H1), 0.0), 46.0) * 0.36;
    float rimGlint = pow(1.0 - ndotv, 3.6) * 0.20;

    vec3 finalCol = lit + vec3(0.97, 0.985, 1.0) * (softSheen + wetSpec + rimGlint);
    finalCol = clamp(finalCol, 0.0, 1.0);

    // Soft feathered outer edge alpha for organic non-aliased gel silhouette
    float edgeSoft = smoothstep(0.0, 0.11, ndotv);
    float alpha = uOpacity * mix(0.88, 1.0, edgeSoft);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * Creates a cloudy, squishy, 2-color swirled marble orb block (Three.js 3D).
 * - Emerges from nothingness with a spin and damped squishy wobble
 * - Decelerates to a complete stop and stays in place (`sticky: true` recommended)
 * - Internal 2-color marble pattern continues slowly flowing with global time `t`
 */
export function marbleOrb({
  pos = [0, 0, 0],
  radius = 0.72,
  colorA,
  colorB,
  paletteIndex = 0,
  cloudiness = 0.52,
  distortion = 0.22,
  squish = 0.75,
  enterBeats = 2.5,
  spins = 1.35,
  flowSpeed = 0.22,
  seed = 1.37,
  spinAxis = [0.35, 1.0, 0.22],
} = {}) {
  const pair = MARBLE_PALETTES[paletteIndex % MARBLE_PALETTES.length];
  const hexA = colorA || pair[0];
  const hexB = colorB || pair[1];

  return ({ three, t, localBeat, bpm }) => {
    const mesh = three.mount("marble", (THREE) => {
      const geo = new THREE.IcosahedronGeometry(radius, 5);
      const mat = new THREE.ShaderMaterial({
        vertexShader: MARBLE_VERTEX_SHADER,
        fragmentShader: MARBLE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: true,
        uniforms: {
          uTime: { value: 0 },
          uFlowTime: { value: 0 },
          uSeed: { value: seed },
          uDistortion: { value: distortion },
          uSquishAmt: { value: squish },
          uWobble: { value: 0 },
          uOpacity: { value: 1 },
          uCloudiness: { value: cloudiness },
          uColorA: { value: new THREE.Color(hexA) },
          uColorB: { value: new THREE.Color(hexB) },
        },
      });
      const m = new THREE.Mesh(geo, mat);
      const axis = new THREE.Vector3(spinAxis[0], spinAxis[1], spinAxis[2]).normalize();
      m.userData = { axis, restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(seed * 0.7, seed * 1.3, seed * 0.4)) };
      return m;
    });
    if (!mesh) return;

    const THREE = three.THREE;
    const enterU = constrain(localBeat / Math.max(0.25, enterBeats), 0, 1);
    const enterSec = localBeat * (60 / bpm);

    // 1. Emerge from nothingness -> soft squishy settle -> stays still in place
    const baseScale = easeOutExpo(constrain(enterU * 1.45, 0, 1));
    const settleWobble =
      enterU > 0.06
        ? Math.sin((enterSec - 0.08) * 14.0) * Math.exp(-(enterSec - 0.08) * 3.8) * squish
        : 0;
    const s = Math.max(0.0001, baseScale * (1.0 + settleWobble * 0.06));

    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.setScalar(s);

    // 2. Spin out from nothingness and brake smoothly to a stop
    const spinProgress = easeOutQuint(enterU);
    const spinAngle = (spinProgress - 1.0) * Math.PI * 2 * spins;
    const spinQuat = new THREE.Quaternion().setFromAxisAngle(mesh.userData.axis, spinAngle);
    mesh.quaternion.copy(mesh.userData.restQuat).multiply(spinQuat);

    // 3. Opacity condenses cleanly from nothingness in initial frames
    const opacity = constrain(enterU / 0.16, 0, 1);

    // 4. Slow natural internal marble flow driven by global `t` (keeps moving gently at rest!)
    const u = mesh.material.uniforms;
    u.uTime.value = t;
    u.uFlowTime.value = t * flowSpeed;
    u.uWobble.value = settleWobble;
    u.uOpacity.value = opacity;
  };
}

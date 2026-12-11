// Custom Block Functions Library
// Reusable 2D / 3D / Accumulation / Hybrid block functions for MV projects.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

// Curated 2-color marble combinations
export const MARBLE_PALETTES = [
  ["#1D56E8", "#F04F36"], // Cobalt × Vermilion Coral
  ["#149E7E", "#F5AC1E"], // Emerald Teal × Amber Ochre
  ["#8C3BE8", "#AEE626"], // Orchid Violet × Acid Chartreuse
  ["#E23462", "#2BC2E6"], // Crimson Rose × Cerulean Cyan
  ["#F27D38", "#2E46CC"], // Apricot Orange × Ultramarine
  ["#D957A8", "#24A68A"], // Magenta Pink × Viridian Mint
];

// Live shared material parameters (bound to the UI sliders so user can tune in real time)
export const MARBLE_MATERIAL = {
  transparency: 0.3,    // 0.00 (opaque) .. 0.90 (clear jelly glass)
  innerGlow: 0.78,      // 0.00 .. 1.50 (internal luminescence radiating outward)
  cloudiness: 0.0,      // 0.00 .. 1.00 (milky cataract haze)
  whiteAmount: 0.42,    // 0.00 .. 1.00 (white marbled portion inside every orb)
  swirlContrast: 1.5,   // 0.20 .. 1.50 (2-color ribbon strength)
  gloss: 0.88,          // 0.00 .. 1.50 (wet squishy surface sheen)
  distortion: 0.0,      // 0.00 .. 0.55 (organic asymmetry)
  flowSpeed: 0.64,      // 0.00 .. 0.80 (internal swirl speed)
};

export const MARBLE_MATERIAL_DEFAULTS = { ...MARBLE_MATERIAL };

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
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  vec3 displace(vec3 p) {
    vec3 n = normalize(p);
    float d1 = noise3(n * 1.85 + vec3(uSeed, uSeed * 1.7, uSeed * 0.6)) - 0.5;
    float d2 = noise3(n * 3.4 - vec3(uSeed * 0.9, uSeed * 2.3, uSeed * 1.1)) - 0.5;

    float breath = sin(n.x * 2.8 + uTime * 1.1 + uSeed) * cos(n.y * 2.4 - uTime * 0.85 + uSeed * 1.3);
    float jelly = uWobble * (n.y * n.y - 0.35);

    float radial = 1.0 + uDistortion * (d1 * 0.38 + d2 * 0.16) + uSquishAmt * 0.028 * breath;
    vec3 outP = p * radial;
    float sy = 1.0 + jelly * 0.22;
    float sxz = 1.0 / sqrt(max(0.55, sy));
    outP.x *= sxz;
    outP.z *= sxz;
    outP.y *= sy;
    return outP;
  }

  void main() {
    vec3 p = displace(position);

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
  uniform float uTransparency;
  uniform float uInnerGlow;
  uniform float uCloudiness;
  uniform float uWhiteAmount;
  uniform float uSwirlContrast;
  uniform float uGloss;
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

  // Computes organic 2-color marble ribbon + third white swirl channel at a 3D internal coordinate
  vec3 sampleMarbleLayer(vec3 p, vec3 drift) {
    vec3 q = vec3(
      fbm(p + drift),
      fbm(p + vec3(5.2, 1.3, 2.8) - drift * 0.8),
      fbm(p + vec3(2.1, 7.4, 3.6) + drift * 0.6)
    );
    vec3 r = vec3(
      fbm(p + 2.35 * q + vec3(1.7, 9.2, 0.4) + drift.x * 0.4),
      fbm(p + 2.35 * q + vec3(8.3, 2.8, 5.1) - drift.y * 0.4),
      fbm(p + 2.10 * q + vec3(3.4, 4.9, 7.2))
    );
    float swirl = fbm(p + 2.5 * r);
    float phase = p.x * 2.7 + p.y * 2.0 - p.z * 1.5 + r.x * 6.2 + q.y * 3.6;
    float ribbon = 0.5 + 0.5 * sin(phase);
    float mixVal = mix(swirl, ribbon, 0.64);
    float filament = smoothstep(0.22, 0.84, abs(sin(phase * 0.85 + swirl * 2.4)));
    // Dedicated white marble band weaving orthogonally through the 2 colors
    float whiteField = mix(fbm(p * 1.25 + 2.2 * r + vec3(4.1, -3.3, 2.7)), 0.5 + 0.5 * cos(phase * 1.15 + q.z * 3.8), 0.58);
    return vec3(mixVal, filament, whiteField);
  }

  void main() {
    vec3 N = normalize(vNormalDir);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.5);

    vec3 seedOff = vec3(uSeed * 2.1, uSeed * 0.7, -uSeed * 1.4);
    vec3 drift = vec3(uFlowTime * 0.35, -uFlowTime * 0.24, uFlowTime * 0.19);

    // Two internal refracted depth layers for true 3D glass-marble depth
    vec3 refrShallow = refract(-V, N, 0.78);
    vec3 refrDeep = refract(-V, N, 0.62);

    vec3 pShallow = vLocalPos * 1.38 + refrShallow * 0.22 + seedOff;
    vec3 pDeep = vLocalPos * 1.75 + refrDeep * 0.52 + seedOff + vec3(1.9, -1.2, 0.8);

    vec3 layer1 = sampleMarbleLayer(pShallow, drift);
    vec3 layer2 = sampleMarbleLayer(pDeep, drift * 0.75);

    // Vivid 2-color pigments with adjustable contrast
    float cMid = 0.5;
    float b1 = clamp((layer1.x - cMid) * uSwirlContrast + cMid, 0.0, 1.0);
    float b2 = clamp((layer2.x - cMid) * uSwirlContrast + cMid, 0.0, 1.0);
    vec3 colShallow = mix(uColorA, uColorB, smoothstep(0.12, 0.88, b1));
    vec3 colDeep = mix(uColorB, uColorA, smoothstep(0.15, 0.85, b2));

    // Distinct white marble portion woven into every orb (independent of cataract cloudiness)
    vec3 pureMarbleWhite = vec3(0.975, 0.980, 0.988);
    float wThresh = mix(0.92, 0.34, clamp(uWhiteAmount, 0.0, 1.0));
    float wSoft = mix(0.16, 0.06, clamp((uSwirlContrast - 0.2) / 1.3, 0.0, 1.0));
    float whiteMask1 = smoothstep(wThresh - wSoft, wThresh + wSoft, layer1.z);
    float whiteMask2 = smoothstep(wThresh - wSoft, wThresh + wSoft, layer2.z);

    colShallow = mix(colShallow, pureMarbleWhite, whiteMask1 * 0.94);
    colDeep = mix(colDeep, pureMarbleWhite, whiteMask2 * 0.85);

    // Combine deep & shallow ribbons inside translucent glass
    float ribbonDensity = clamp(mix(layer1.y, layer2.y, 0.45), 0.0, 1.0);
    vec3 internalColor = mix(colDeep, colShallow, 0.64);

    // Clear glass transmission tint (bright white-tinted glass body between ribbons)
    vec3 clearGlass = mix(vec3(0.96, 0.975, 0.99), internalColor, 0.32);
    vec3 bodyColor = mix(clearGlass, internalColor, mix(1.0, 0.42 + 0.58 * ribbonDensity, uTransparency));

    // Cataract-like cloudy opalescent veil (suspended milky haze inside the jelly)
    float lensCore = pow(smoothstep(0.12, 0.98, ndotv), 1.3);
    float cataractTex = fbm(vLocalPos * 2.8 + vec3(uSeed * 3.1) + uFlowTime * 0.08);
    float haze = clamp(uCloudiness * (0.34 + 0.44 * lensCore + 0.26 * cataractTex), 0.0, 0.82);
    vec3 milkyVeil = vec3(0.955, 0.965, 0.978);
    vec3 cloudyBody = mix(bodyColor, milkyVeil, haze);

    // Inner luminescence ("内側から光が出ている" — core radiance shining through the ribbons)
    float coreGlowMask = pow(ndotv, 1.45) * (0.65 + 0.35 * (1.0 - ribbonDensity * 0.5));
    vec3 luminousCore = mix(internalColor, vec3(1.0, 0.99, 0.97), 0.58);
    vec3 glowBoost = luminousCore * coreGlowMask * uInnerGlow * 0.72;

    // Soft studio wrap lighting
    vec3 L1 = normalize(vec3(0.50, 0.82, 0.74));
    vec3 L2 = normalize(vec3(-0.70, -0.35, 0.55));
    float diff1 = dot(N, L1) * 0.5 + 0.5;
    float diff2 = dot(N, L2) * 0.5 + 0.5;

    vec3 lit = cloudyBody * (0.76 + 0.24 * diff1 + 0.08 * diff2) + glowBoost;

    // Delicate refractive glass rim (colored glass thickness at grazing angles so it reads sharply on #FFFFFF)
    vec3 glassRim = mix(uColorA, uColorB, 0.5) * 0.52 + vec3(0.24, 0.27, 0.32);
    lit = mix(lit, glassRim, fresnel * (0.32 + 0.22 * uTransparency));

    // Soft squishy wet specular + grazing glass sheen
    vec3 H1 = normalize(L1 + V);
    float softSheen = pow(max(dot(N, H1), 0.0), 12.0) * 0.20 * uGloss;
    float wetSpec = pow(max(dot(N, H1), 0.0), 58.0) * 0.48 * uGloss;
    float rimGlint = pow(1.0 - ndotv, 3.8) * 0.26 * uGloss;

    vec3 finalCol = lit + vec3(0.99, 0.995, 1.0) * (softSheen + wetSpec + rimGlint);
    finalCol = clamp(finalCol, 0.0, 1.0);

    // True optical translucency alpha
    float whiteDensity = max(whiteMask1, whiteMask2) * 0.22;
    float opticalDensity = clamp(
      (1.0 - uTransparency * 0.62) +
      ribbonDensity * uTransparency * 0.36 +
      whiteDensity +
      haze * 0.28 +
      fresnel * 0.45 +
      (softSheen + wetSpec) * 0.6,
      0.22,
      1.0
    );
    float edgeFeather = smoothstep(0.0, 0.09, ndotv);
    float alpha = uOpacity * opticalDensity * mix(0.82, 1.0, edgeFeather);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * Creates a translucent, glowing, cloudy, squishy 2-color + white marble orb block (Three.js 3D).
 * Reads live shared `MARBLE_MATERIAL` values every frame so UI sliders update instantly.
 */
export function marbleOrb({
  pos = [0, 0, 0],
  radius = 0.72,
  colorA,
  colorB,
  paletteIndex = 0,
  cloudinessBias = 0,
  distortionScale = 1.0,
  squish = 0.85,
  enterBeats = 2.5,
  spins = 1.35,
  flowScale = 1.0,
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
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFlowTime: { value: 0 },
          uSeed: { value: seed },
          uDistortion: { value: MARBLE_MATERIAL.distortion * distortionScale },
          uSquishAmt: { value: squish },
          uWobble: { value: 0 },
          uOpacity: { value: 1 },
          uTransparency: { value: MARBLE_MATERIAL.transparency },
          uInnerGlow: { value: MARBLE_MATERIAL.innerGlow },
          uCloudiness: { value: MARBLE_MATERIAL.cloudiness },
          uWhiteAmount: { value: MARBLE_MATERIAL.whiteAmount },
          uSwirlContrast: { value: MARBLE_MATERIAL.swirlContrast },
          uGloss: { value: MARBLE_MATERIAL.gloss },
          uColorA: { value: new THREE.Color(hexA) },
          uColorB: { value: new THREE.Color(hexB) },
        },
      });
      const m = new THREE.Mesh(geo, mat);
      const axis = new THREE.Vector3(spinAxis[0], spinAxis[1], spinAxis[2]).normalize();
      m.userData = {
        axis,
        restQuat: new THREE.Quaternion().setFromEuler(
          new THREE.Euler(seed * 0.7, seed * 1.3, seed * 0.4)
        ),
      };
      return m;
    });
    if (!mesh) return;

    const THREE = three.THREE;
    const enterU = constrain(localBeat / Math.max(0.25, enterBeats), 0, 1);
    const enterSec = localBeat * (60 / bpm);

    const baseScale = easeOutExpo(constrain(enterU * 1.45, 0, 1));
    const settleWobble =
      enterU > 0.06
        ? Math.sin((enterSec - 0.08) * 14.0) * Math.exp(-(enterSec - 0.08) * 3.8) * squish
        : 0;
    const s = Math.max(0.0001, baseScale * (1.0 + settleWobble * 0.06));

    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.setScalar(s);

    const spinProgress = easeOutQuint(enterU);
    const spinAngle = (spinProgress - 1.0) * Math.PI * 2 * spins;
    const spinQuat = new THREE.Quaternion().setFromAxisAngle(mesh.userData.axis, spinAngle);
    mesh.quaternion.copy(mesh.userData.restQuat).multiply(spinQuat);

    const opacity = constrain(enterU / 0.16, 0, 1);

    const u = mesh.material.uniforms;
    u.uTime.value = t;
    u.uFlowTime.value = t * MARBLE_MATERIAL.flowSpeed * flowScale;
    u.uDistortion.value = MARBLE_MATERIAL.distortion * distortionScale;
    u.uWobble.value = settleWobble;
    u.uOpacity.value = opacity;
    u.uTransparency.value = MARBLE_MATERIAL.transparency;
    u.uInnerGlow.value = MARBLE_MATERIAL.innerGlow;
    u.uCloudiness.value = constrain(MARBLE_MATERIAL.cloudiness + cloudinessBias, 0, 1);
    u.uWhiteAmount.value = MARBLE_MATERIAL.whiteAmount;
    u.uSwirlContrast.value = MARBLE_MATERIAL.swirlContrast;
    u.uGloss.value = MARBLE_MATERIAL.gloss;
  };
}

// Proposal B: Thin-Film Optical Specimen (No Center Pupil)
// Supports switching live between:
//   0: "2D 平面" — Flat 2D organic optical thin-film disc (photographic / contact-sheet feel)
//   1: "3D 球"   — Physically-angled 3D thin-film interference on a subtly distorted squishy sphere

import { constrain, easeOutExpo } from "../engine/p5lite.js";

export const THIN_FILM_MODES = [
  { id: 0, key: "2d", label: "案B：2D 平面" },
  { id: 1, key: "3d", label: "案B：3D 球" },
];

export const ACTIVE_THIN_FILM = {
  mode: 1, // Default to 3D sphere so user immediately sees "what happens as a sphere", 1 tap to compare with 2D
};

// ============================================================================
// 1. 2D FLAT THIN-FILM SHADER (Proposal B without center pupil)
// ============================================================================
const FLAT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLAT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uSeed;
  uniform float uEnter;
  uniform float uSpinAngle;
  uniform float uWobble;
  uniform float uSpectrum;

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

  vec3 spectralLight(float phase) {
    vec3 c = 0.52 + 0.44 * cos(6.28318 * (phase + vec3(0.00, 0.31, 0.62)));
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    return mix(vec3(lum), c, 0.78);
  }

  float organicRadius(vec2 p, float t, float seed) {
    float ang = atan(p.y, p.x);
    float r = length(p);
    float w1 = sin(ang * 2.0 + seed * 1.7) * 0.045;
    float w2 = cos(ang * 3.0 - seed * 2.3) * 0.032;
    float w3 = (noise(vec2(cos(ang), sin(ang)) * 1.8 + seed) - 0.5) * 0.06;
    float breath = sin(ang * 2.0 + t * 0.6 + seed) * 0.010;
    float squish = uWobble * cos(ang * 2.0) * 0.065;
    float radTarget = 0.78 + 0.95 * (w1 + w2 + w3) + breath + squish;
    return r / radTarget;
  }

  void main() {
    vec2 rawP = (vUv - 0.5) * 2.0;
    vec2 p = rot2(uSpinAngle) * rawP;

    float nr = organicRadius(p, uTime, uSeed);
    if (nr > 1.03) discard;

    // Micro-thickness topography of thin film drifting slowly
    vec2 q = vec2(
      fbm(p * 2.2 + vec2(uTime * 0.08, -uTime * 0.06) + uSeed),
      fbm(p * 2.2 + vec2(-uTime * 0.05, uTime * 0.09) + uSeed + 3.7)
    );
    float thickness = fbm(p * 2.6 + q * 1.45 + vec2(uTime * 0.04, 0.0)) * 0.74 + nr * nr * 0.46;

    // Pure optical thin-film interference color (no center pupil, no solid paint)
    vec3 filmCol = spectralLight(uSpectrum + thickness * 0.85);
    vec3 glassBase = vec3(0.945, 0.950, 0.958);

    // Gentle luminous translucency across center, richer interference waves across body
    float wave = 0.42 + 0.58 * (sin(thickness * 8.5) * 0.5 + 0.5);
    float iridescence = smoothstep(0.05, 0.88, nr) * wave;
    vec3 col = mix(glassBase, filmCol, clamp(0.16 + iridescence * 0.54, 0.14, 0.68));

    // Faint translucent milky-white inner luminosity (quiet floating optical presence)
    float centerSoft = pow(1.0 - clamp(nr, 0.0, 1.0), 1.6);
    col = mix(col, vec3(0.975, 0.980, 0.988), centerSoft * 0.28);

    // Subtle delicate optical rim refraction
    float rim = smoothstep(0.82, 0.99, nr);
    col = mix(col, vec3(0.36, 0.39, 0.44) * 0.62 + filmCol * 0.38, rim * 0.52);

    // Soft diffused grazing sheen crescent
    float crescent = smoothstep(0.50, 0.92, dot(normalize(p + 0.001), normalize(vec2(-0.6, 0.8))))
                   * smoothstep(0.52, 0.84, nr) * (1.0 - smoothstep(0.88, 0.98, nr));
    col += vec3(0.98, 0.99, 1.0) * crescent * 0.34;

    float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * 0.024;
    col = clamp(col + grain, 0.0, 1.0);

    float mask = 1.0 - smoothstep(0.95, 1.01, nr);
    float enterAlpha = smoothstep(0.0, 0.22, uEnter);
    float alpha = mask * enterAlpha * mix(0.60, 0.94, rim * 0.72 + iridescence * 0.32);

    gl_FragColor = vec4(col, alpha);
  }
`;

// ============================================================================
// 2. 3D SPHERE THIN-FILM SHADER (Same Proposal B physics on a distorted squishy 3D orb)
// ============================================================================
const SPHERE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uWobble;

  varying vec3 vLocalPos;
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
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  vec3 displace(vec3 p) {
    vec3 n = normalize(p);
    // Subtle hand-blown organic asymmetry (non-perfect sphere)
    float d1 = noise3(n * 1.75 + vec3(uSeed, uSeed * 1.7, uSeed * 0.6)) - 0.5;
    float d2 = noise3(n * 3.1 - vec3(uSeed * 0.8, uSeed * 2.1, uSeed * 1.2)) - 0.5;
    float breath = sin(n.x * 2.4 + uTime * 0.8 + uSeed) * cos(n.y * 2.1 - uTime * 0.65 + uSeed * 1.3);

    float radial = 1.0 + 0.22 * (d1 * 0.36 + d2 * 0.14) + 0.016 * breath;
    vec3 outP = p * radial;

    // Volume-preserving squishy settle wobble
    float sy = 1.0 + uWobble * 0.16;
    float sxz = 1.0 / sqrt(max(0.6, sy));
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
    vNormalDir = normalize(mat3(modelMatrix) * localNormal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SPHERE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uSeed;
  uniform float uEnter;
  uniform float uSpectrum;

  varying vec3 vLocalPos;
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
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.02 + vec3(1.7, 9.2, 4.3);
      a *= 0.5;
    }
    return v;
  }

  vec3 spectralLight(float phase) {
    vec3 c = 0.52 + 0.44 * cos(6.28318 * (phase + vec3(0.00, 0.31, 0.62)));
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    return mix(vec3(lum), c, 0.78);
  }

  void main() {
    vec3 N = normalize(vNormalDir);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.2);

    // Refracted internal 3D coordinate for depth inside the translucent thin-film orb
    vec3 refrDir = refract(-V, N, 0.76);
    vec3 drift = vec3(uTime * 0.075, -uTime * 0.055, uTime * 0.045);
    vec3 p = vLocalPos * 1.45 + refrDir * 0.25 + vec3(uSeed * 1.9, -uSeed * 1.1, uSeed * 0.7);

    vec3 q = vec3(
      fbm3(p + drift),
      fbm3(p + vec3(4.2, 1.8, 2.9) - drift * 0.8),
      fbm3(p + vec3(2.3, 6.1, 3.4) + drift * 0.6)
    );

    // Real physical thin-film optical path difference:
    // depends on both 3D micro-thickness AND viewing incidence angle (1.0 - ndotv)!
    float microThick = fbm3(p * 1.4 + q * 1.35 + drift * 0.5);
    float opticalPath = microThick * 0.78 + (1.0 - ndotv) * 0.72;

    // Pure light-derived interference color (zero anime paint, zero center pupil)
    vec3 filmCol = spectralLight(uSpectrum + opticalPath * 0.92);
    vec3 filmSecondary = spectralLight(uSpectrum + opticalPath * 0.92 + 0.24);
    vec3 glassBase = vec3(0.945, 0.950, 0.958);

    float band = 0.42 + 0.58 * (sin(opticalPath * 9.5) * 0.5 + 0.5);
    float iridescence = (0.28 + 0.72 * fresnel) * band;

    vec3 body = mix(glassBase, mix(filmCol, filmSecondary, q.x * 0.45), clamp(0.18 + iridescence * 0.66, 0.16, 0.78));

    // Soft translucent studio wrap light (preserves flat real-world photographic delicacy)
    vec3 L1 = normalize(vec3(-0.55, 0.78, 0.72));
    vec3 L2 = normalize(vec3(0.65, -0.35, 0.55));
    float wrap1 = dot(N, L1) * 0.5 + 0.5;
    float wrap2 = dot(N, L2) * 0.5 + 0.5;
    body *= (0.86 + 0.14 * wrap1 + 0.05 * wrap2);

    // Subtle luminous transmission through the thin center of the translucent orb
    float transCore = pow(ndotv, 1.8);
    body = mix(body, vec3(0.98, 0.985, 0.992), transCore * 0.30);

    // Delicate physical glass-edge Fresnel darkening/refraction so silhouette holds cleanly on #FFFFFF
    vec3 rimCol = vec3(0.32, 0.35, 0.40) * 0.58 + filmCol * 0.42;
    body = mix(body, rimCol, fresnel * 0.54);

    // Soft diffused real-world window sheen (broad & gentle, never a hard cartoon white dot)
    vec3 H1 = normalize(L1 + V);
    float softWindow = pow(max(dot(N, H1), 0.0), 14.0) * 0.24;
    float gentleGlint = pow(max(dot(N, H1), 0.0), 56.0) * 0.22;
    body += vec3(0.98, 0.99, 1.0) * (softWindow + gentleGlint);

    // Micro photographic grain
    float grain = (hash3(vec3(gl_FragCoord.xy * 0.7, floor(uTime * 10.0) * 0.17)) - 0.5) * 0.024;
    body = clamp(body + grain, 0.0, 1.0);

    // Optical translucency alpha (airy & clear in center, denser along curved glass rim)
    float enterAlpha = smoothstep(0.0, 0.20, uEnter);
    float opticalAlpha = mix(0.56, 0.94, fresnel * 0.80 + iridescence * 0.28 + softWindow * 0.4);
    float edgeFeather = smoothstep(0.0, 0.08, ndotv);

    gl_FragColor = vec4(body, enterAlpha * opticalAlpha * mix(0.82, 1.0, edgeFeather));
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * Proposal B (No Pupil) Thin-Film Orb Block — supports live 2D Flat vs 3D Sphere comparison.
 */
export function thinFilmOrb({
  pos = [0, 0, 0],
  radius = 0.85,
  spectrum = 0.56,
  enterBeats = 2.8,
  spins = 1.1,
  squish = 0.72,
  seed = 1.73,
  spinAxis = [0.28, 1.0, 0.18],
} = {}) {
  return ({ three, t, localBeat, bpm }) => {
    const THREE = three.THREE;
    const enterU = constrain(localBeat / Math.max(0.25, enterBeats), 0, 1);
    const enterSec = localBeat * (60 / bpm);

    const scaleCurve = easeOutExpo(constrain(enterU * 1.42, 0, 1));
    const wobble =
      enterU > 0.06
        ? Math.sin((enterSec - 0.08) * 12.5) * Math.exp(-(enterSec - 0.08) * 3.9) * squish
        : 0;
    const s = Math.max(0.0001, scaleCurve * (1.0 + wobble * 0.045));
    const spinProgress = easeOutQuint(enterU);

    if (ACTIVE_THIN_FILM.mode === 0) {
      // --- 2D FLAT MODE ---
      const planeSize = radius * 2.55;
      const mesh = three.mount("flatThinFilm", (T) => {
        const geo = new T.PlaneGeometry(planeSize, planeSize);
        const mat = new T.ShaderMaterial({
          vertexShader: FLAT_VERTEX_SHADER,
          fragmentShader: FLAT_FRAGMENT_SHADER,
          transparent: true,
          depthWrite: false,
          uniforms: {
            uTime: { value: 0 },
            uSeed: { value: seed },
            uEnter: { value: 1 },
            uSpinAngle: { value: 0 },
            uWobble: { value: 0 },
            uSpectrum: { value: spectrum },
          },
        });
        return new T.Mesh(geo, mat);
      });
      if (!mesh) return;

      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.scale.set(s, s, 1);

      const u = mesh.material.uniforms;
      u.uTime.value = t;
      u.uEnter.value = enterU;
      u.uSpinAngle.value = (1.0 - spinProgress) * Math.PI * 2 * spins;
      u.uWobble.value = wobble;
    } else {
      // --- 3D SPHERE MODE ---
      const mesh = three.mount("sphereThinFilm", (T) => {
        const geo = new T.IcosahedronGeometry(radius, 5);
        const mat = new T.ShaderMaterial({
          vertexShader: SPHERE_VERTEX_SHADER,
          fragmentShader: SPHERE_FRAGMENT_SHADER,
          transparent: true,
          depthWrite: false,
          uniforms: {
            uTime: { value: 0 },
            uSeed: { value: seed },
            uEnter: { value: 1 },
            uSpectrum: { value: spectrum },
            uWobble: { value: 0 },
          },
        });
        const m = new T.Mesh(geo, mat);
        const axis = new T.Vector3(spinAxis[0], spinAxis[1], spinAxis[2]).normalize();
        m.userData = {
          axis,
          restQuat: new T.Quaternion().setFromEuler(
            new T.Euler(seed * 0.6, seed * 1.1, seed * 0.35)
          ),
        };
        return m;
      });
      if (!mesh) return;

      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.scale.setScalar(s);

      const spinAngle = (spinProgress - 1.0) * Math.PI * 2 * spins;
      const spinQuat = new THREE.Quaternion().setFromAxisAngle(mesh.userData.axis, spinAngle);
      mesh.quaternion.copy(mesh.userData.restQuat).multiply(spinQuat);

      const u = mesh.material.uniforms;
      u.uTime.value = t;
      u.uEnter.value = enterU;
      u.uWobble.value = wobble;
    }
  };
}

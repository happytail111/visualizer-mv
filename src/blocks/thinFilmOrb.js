// 2D Perfect-Circle Thin-Film Optical Disc Block
// Crisp geometric perfect circle filled with real-world thin-film light interference.
// Emerges from nothingness, rotates smoothly to a stop, stays in place (`sticky: true`),
// and lets the internal thin-film iridescence drift slowly with global time `t`.

import { constrain, easeOutExpo } from "../engine/p5lite.js";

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

  void main() {
    vec2 rawP = (vUv - 0.5) * 2.0;

    // Perfect geometric circle (zero silhouette distortion)
    float radiusNorm = 0.84;
    float nr = length(rawP) / radiusNorm;
    if (nr > 1.015) discard;

    // Rotate internal optical pattern during entrance, stopping cleanly at rest
    vec2 p = rot2(uSpinAngle) * (rawP / radiusNorm);

    // Slow drifting thin-film micro-thickness field
    vec2 q = vec2(
      fbm(p * 2.1 + vec2(uTime * 0.08, -uTime * 0.06) + uSeed),
      fbm(p * 2.1 + vec2(-uTime * 0.05, uTime * 0.09) + uSeed + 3.7)
    );
    float thickness = fbm(p * 2.5 + q * 1.45 + vec2(uTime * 0.04, 0.0)) * 0.74 + nr * nr * 0.46;

    // Pure thin-film light interference color on colorless milky-silver optical glass
    vec3 filmCol = spectralLight(uSpectrum + thickness * 0.86);
    vec3 glassBase = vec3(0.945, 0.950, 0.958);

    float wave = 0.42 + 0.58 * (sin(thickness * 8.5) * 0.5 + 0.5);
    float iridescence = smoothstep(0.05, 0.88, nr) * wave;
    vec3 col = mix(glassBase, filmCol, clamp(0.16 + iridescence * 0.54, 0.14, 0.68));

    // Soft translucent milky-white center luminosity
    float centerSoft = pow(1.0 - clamp(nr, 0.0, 1.0), 1.6);
    col = mix(col, vec3(0.975, 0.980, 0.988), centerSoft * 0.28);

    // Crisp delicate optical rim refraction around the perfect circle
    float rim = smoothstep(0.84, 0.99, nr);
    col = mix(col, vec3(0.36, 0.39, 0.44) * 0.62 + filmCol * 0.38, rim * 0.52);

    // Subtle diffused crescent sheen (fixed to studio light angle, independent of disc spin)
    float crescent = smoothstep(0.50, 0.92, dot(normalize(rawP + 0.001), normalize(vec2(-0.6, 0.8))))
                   * smoothstep(0.54, 0.86, nr) * (1.0 - smoothstep(0.90, 0.99, nr));
    col += vec3(0.98, 0.99, 1.0) * crescent * 0.34;

    // Fine photographic grain
    float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * 0.024;
    col = clamp(col + grain, 0.0, 1.0);

    // Crisp anti-aliased circular edge
    float aa = 0.014;
    float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
    float enterAlpha = smoothstep(0.0, 0.22, uEnter);
    float alpha = mask * enterAlpha * mix(0.60, 0.94, rim * 0.72 + iridescence * 0.32);

    gl_FragColor = vec4(col, alpha);
  }
`;

function easeOutQuint(x) {
  const t = constrain(x, 0, 1);
  return 1 - Math.pow(1 - t, 5);
}

/**
 * 2D Perfect-Circle Thin-Film Disc Block.
 * - Pure circular silhouette, real-world optical thin-film iridescence
 * - Emerges from nothingness, spins smoothly to a stop, stays in place (`sticky: true`)
 */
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
          uSeed: { value: seed },
          uEnter: { value: 1 },
          uSpinAngle: { value: 0 },
          uSpectrum: { value: spectrum },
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

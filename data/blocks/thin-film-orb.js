// 2D Perfect-Circle Thin-Film Optical Disc Block (Single)
const { constrain, easeOutExpo } = p5;

function easeOutQuint(x) {
  const c = constrain(x, 0, 1);
  return 1 - Math.pow(1 - c, 5);
}

function numParam(key, fallback) {
  const v = params && params[key];
  return v !== undefined && v !== null && !Number.isNaN(Number(v)) ? Number(v) : fallback;
}

const mesh = three.mount("thinFilmDisc", (THREE) => {
  const geo = new THREE.PlaneGeometry(2.38, 2.38);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uFlowTime: { value: 0 },
      uSeed: { value: 1.73 },
      uEnter: { value: 1 },
      uSpinAngle: { value: 0 },
      uSpectrum: { value: 0.56 },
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
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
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

        float centerSoft = pow(1.0 - clamp(nr, 0.0, 1.0), 1.6);
        col = mix(col, vec3(0.975, 0.980, 0.988), clamp(centerSoft * uCenterWhite, 0.0, 1.0));

        float rim = smoothstep(0.84, 0.99, nr);
        col = mix(col, vec3(0.36, 0.39, 0.44) * 0.62 + filmCol * 0.38, clamp(rim * uRimStrength, 0.0, 1.0));

        float crescent = smoothstep(0.50, 0.92, dot(normalize(rawP + 0.001), normalize(vec2(-0.6, 0.8))))
                       * smoothstep(0.54, 0.86, nr) * (1.0 - smoothstep(0.90, 0.99, nr));
        col += vec3(0.98, 0.99, 1.0) * crescent * uSheen;

        float grain = (hash21(vUv * 420.0 + floor(uTime * 10.0) * 0.13) - 0.5) * uGrain;
        col = clamp(col + grain, 0.0, 1.0);

        float aa = max(0.014, fwidth(nr) * 1.35);
        float mask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, nr);
        float enterAlpha = smoothstep(0.0, 0.22, uEnter);
        float baseAlpha = clamp(1.0 - uTransparency, 0.02, 1.0);
        float alpha = mask * enterAlpha * mix(baseAlpha, 0.98, clamp(rim * 0.72 + iridescence * 0.32, 0.0, 1.0));

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
});
if (!mesh) return;

const px = numParam("x", 0);
const py = numParam("y", 0);
const pz = numParam("z", 0.2);
const radius = numParam("radius", 0.85);
const spectrum = numParam("spectrum", 0.56);
const enterBeats = numParam("enterBeats", 2.0);
const spins = numParam("spins", 1.1);
const seed = numParam("seed", 1.73);

const elapsedBeat = Math.max(0, beat - startBeat);
const enterU = constrain(elapsedBeat / Math.max(0.2, enterBeats), 0, 1);
const s = radius * Math.max(0.0001, easeOutExpo(constrain(enterU * 1.4, 0, 1)));
const spinProgress = easeOutQuint(enterU);

mesh.position.set(px, py, pz);
mesh.scale.set(s, s, 1);

const uniforms = mesh.material.uniforms;
const flowSpeed = numParam("flowSpeed", 2.3);
uniforms.uTime.value = t;
uniforms.uFlowTime.value = t * flowSpeed;
uniforms.uSeed.value = seed;
uniforms.uSpectrum.value = spectrum;
uniforms.uEnter.value = enterU;
uniforms.uSpinAngle.value = (1.0 - spinProgress) * Math.PI * 2 * spins;
uniforms.uSaturation.value = numParam("saturation", 4.0);
uniforms.uSpectrumShift.value = numParam("spectrumShift", 0.01);
uniforms.uSpectrumSpread.value = numParam("spectrumSpread", 0.75);
uniforms.uColorStrength.value = numParam("colorStrength", 1.12);
uniforms.uCenterWhite.value = numParam("centerWhite", 1.8);
uniforms.uRimStrength.value = numParam("rimStrength", 0.6);
uniforms.uSheen.value = numParam("sheen", 0.82);
uniforms.uTransparency.value = numParam("transparency", 0.16);
uniforms.uGrain.value = numParam("grain", 0.0);

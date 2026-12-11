// 3d モード: three.mount(key, (THREE) => mesh) でオブジェクトを自動管理
const mesh = three.mount("ringPlane", (THREE) => {
  const geo = new THREE.PlaneGeometry(5.0, 5.0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uThickness: { value: 0.05 },
      uHue: { value: 0.55 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform float uThickness;
      uniform float uHue;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float target = 0.65 + 0.08 * sin(a * 4.0 + uTime * 2.0);
        float ring = smoothstep(uThickness, 0.0, abs(r - target));
        vec3 col = 0.55 + 0.45 * cos(6.28318 * (uHue + a / 6.28318 + vec3(0.0, 0.33, 0.67)));
        gl_FragColor = vec4(col, ring * 0.92);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
});
if (!mesh) return;

const scale = (params.radius ?? 1.8) / 1.8;
mesh.scale.set(scale, scale, 1);
mesh.material.uniforms.uTime.value = t * (params.speed ?? 1.2);
mesh.material.uniforms.uThickness.value = params.thickness ?? 0.05;
mesh.material.uniforms.uHue.value = params.hue ?? 0.55;

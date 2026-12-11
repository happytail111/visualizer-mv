// Thin Three.js 3D Stage wrapper — pixel-aligned underneath the Canvas 2D layer.
import * as THREE from "three";

export class Stage3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.available = true;
    this.width = 640;
    this.height = 360;
    this.dpr = 1;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      this.renderer.setClearColor(0x000000, 0);
    } catch (err) {
      console.warn("WebGL unavailable, falling back to 2D-only mode:", err);
      this.available = false;
      return;
    }

    this.scene = new THREE.Scene();

    // Straight-on orthographic camera so (x, y) aligns intuitively with canvas screen space
    this.frustumSize = 5.4;
    this.camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 100);
    this.camera.position.set(0, 0, 10);
    this.camera.lookAt(0, 0, 0);
  }

  resize(cssWidth, cssHeight, dpr = 1) {
    this.width = Math.max(160, Math.floor(cssWidth));
    this.height = Math.max(90, Math.floor(cssHeight));
    this.dpr = Math.min(dpr || 1, 2);

    if (!this.available) return;

    const aspect = this.width / this.height;
    const halfH = this.frustumSize / 2;
    const halfW = halfH * aspect;

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
  }

  clear() {
    if (!this.available) return;
    this.renderer.clear();
  }

  render() {
    if (!this.available) return;
    this.renderer.render(this.scene, this.camera);
  }
}

export { THREE };

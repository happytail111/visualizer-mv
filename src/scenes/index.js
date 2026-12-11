// Modular Visualizer Scenes — add or customize scenes here.
// Each scene exposes: id, name, draw(ctx, w, h, audio, palette, state)

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Persistent starfield for Neon Halo
const STARS = Array.from({ length: 90 }, (_, i) => ({
  angle: (i * 2.39996) % (Math.PI * 2),
  dist: 0.1 + ((i * 37) % 100) / 100,
  size: 0.8 + ((i * 17) % 10) / 5,
  speed: 0.08 + ((i * 29) % 100) / 350,
}));

// --- Offscreen WebGL shader helper for GLSL Plasma scene ---
class GlslRenderer {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.gl = this.canvas.getContext("webgl", { alpha: false, antialias: false });
    this.ready = false;
    if (this.gl) {
      this.init();
    }
  }

  init() {
    const gl = this.gl;
    const vsSrc = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;
    const fsSrc = `
      precision mediump float;
      varying vec2 v_uv;
      uniform vec2 u_res;
      uniform float u_time;
      uniform float u_bass;
      uniform float u_mid;
      uniform float u_high;
      uniform vec3 u_c1;
      uniform vec3 u_c2;
      uniform vec3 u_c3;

      void main() {
        vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        float r = length(p);
        float a = atan(p.y, p.x);

        float twist = a + sin(r * 5.0 - u_time * 1.4) * (0.6 + u_mid * 1.1);
        float tunnel = 0.35 / (r + 0.12) + u_time * (0.9 + u_bass * 0.8);

        float rings = sin(tunnel * 6.0) * 0.5 + 0.5;
        float spokes = cos(twist * 6.0 + u_time * 0.7) * 0.5 + 0.5;
        float wave = sin(p.x * 8.0 + u_time * 2.0) * cos(p.y * 8.0 - u_time * 1.6);

        float glow = exp(-r * (2.6 - u_bass * 1.1));
        vec3 col = mix(u_c1, u_c2, rings * 0.7 + wave * 0.25);
        col = mix(col, u_c3, pow(spokes * rings, 2.0) * (0.55 + u_high * 0.7));

        float vignette = smoothstep(1.35, 0.2, r);
        col = col * (0.28 + glow * (0.85 + u_bass * 0.9)) * vignette;
        col += u_c3 * exp(-abs(r - (0.26 + u_bass * 0.12)) * 26.0) * (0.6 + u_high * 0.8);

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    this.prog = prog;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.uRes = gl.getUniformLocation(prog, "u_res");
    this.uTime = gl.getUniformLocation(prog, "u_time");
    this.uBass = gl.getUniformLocation(prog, "u_bass");
    this.uMid = gl.getUniformLocation(prog, "u_mid");
    this.uHigh = gl.getUniformLocation(prog, "u_high");
    this.uC1 = gl.getUniformLocation(prog, "u_c1");
    this.uC2 = gl.getUniformLocation(prog, "u_c2");
    this.uC3 = gl.getUniformLocation(prog, "u_c3");
    this.ready = true;
  }

  render(w, h, audio, palette) {
    if (!this.ready) return null;
    const gl = this.gl;
    const rw = Math.max(240, Math.min(960, Math.floor(w * 0.75)));
    const rh = Math.max(160, Math.min(960, Math.floor(h * 0.75)));
    if (this.canvas.width !== rw || this.canvas.height !== rh) {
      this.canvas.width = rw;
      this.canvas.height = rh;
      gl.viewport(0, 0, rw, rh);
    }

    const c1 = hexToRgb(palette.primary);
    const c2 = hexToRgb(palette.secondary);
    const c3 = hexToRgb(palette.accent);

    gl.useProgram(this.prog);
    gl.uniform2f(this.uRes, rw, rh);
    gl.uniform1f(this.uTime, audio.time);
    gl.uniform1f(this.uBass, audio.bass);
    gl.uniform1f(this.uMid, audio.mid);
    gl.uniform1f(this.uHigh, audio.high);
    gl.uniform3f(this.uC1, c1.r / 255, c1.g / 255, c1.b / 255);
    gl.uniform3f(this.uC2, c2.r / 255, c2.g / 255, c2.b / 255);
    gl.uniform3f(this.uC3, c3.r / 255, c3.g / 255, c3.b / 255);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return this.canvas;
  }
}

let glslRenderer = null;

function drawOverlayText(ctx, w, h, audio, palette, state) {
  if (!state.showOverlay) return;
  const minDim = Math.min(w, h);
  const pad = Math.max(16, minDim * 0.045);

  // Subtle top HUD
  ctx.save();
  ctx.fillStyle = rgba(palette.text, 0.65);
  ctx.font = `600 ${Math.max(10, Math.floor(minDim * 0.022))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const mm = String(Math.floor(audio.time / 60)).padStart(2, "0");
  const ss = String(Math.floor(audio.time % 60)).padStart(2, "0");
  const ms = String(Math.floor((audio.time % 1) * 100)).padStart(2, "0");
  ctx.fillText(`REC ${mm}:${ss}.${ms}`, pad, pad);

  ctx.textAlign = "right";
  ctx.fillText(audio.isSimulated ? "PREVIEW" : "LIVE AUDIO", w - pad, pad);

  // Active lyric / caption at bottom
  const lyrics = state.lyrics || [];
  const loopT = lyrics.length > 0 ? audio.time % (lyrics[lyrics.length - 1].end || 16) : 0;
  const activeCue = lyrics.find((c) => loopT >= c.start && loopT < c.end);

  const titleSize = Math.max(15, Math.floor(minDim * 0.052));
  const subSize = Math.max(11, Math.floor(minDim * 0.026));

  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";

  if (activeCue) {
    ctx.fillStyle = rgba(palette.text, 0.92);
    ctx.shadowColor = rgba(palette.primary, 0.7);
    ctx.shadowBlur = 12;
    ctx.font = `700 ${subSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(activeCue.text, w / 2, h - pad);
  }

  // Title slightly above caption
  ctx.shadowBlur = 18;
  ctx.shadowColor = rgba(palette.secondary, 0.55);
  ctx.fillStyle = palette.text;
  const pulseScale = 1 + audio.beat * 0.035;
  ctx.save();
  ctx.translate(w / 2, h - pad - subSize * 1.9);
  ctx.scale(pulseScale, pulseScale);
  ctx.font = `800 ${titleSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(state.title || "MIDNIGHT PULSE", 0, 0);
  ctx.restore();

  ctx.restore();
}

export const SCENES = [
  {
    id: "neonSpectrum",
    name: "Neon Halo",
    draw(ctx, w, h, audio, palette, state) {
      // Background gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, palette.bgTop);
      bg.addColorStop(1, palette.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h * 0.46;
      const minDim = Math.min(w, h);

      // Ambient radial glow
      const glowR = minDim * (0.34 + audio.bass * 0.22);
      const rad = ctx.createRadialGradient(cx, cy, minDim * 0.03, cx, cy, glowR);
      rad.addColorStop(0, rgba(palette.primary, 0.34 + audio.beat * 0.25));
      rad.addColorStop(0.55, rgba(palette.secondary, 0.14));
      rad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);

      // Starfield particles
      ctx.save();
      for (let i = 0; i < STARS.length; i++) {
        const s = STARS[i];
        const d = ((s.dist + audio.time * s.speed * (0.7 + audio.energy * 1.4)) % 1.0);
        const r = d * Math.hypot(w, h) * 0.55;
        const x = cx + Math.cos(s.angle + audio.time * 0.08) * r;
        const y = cy + Math.sin(s.angle + audio.time * 0.08) * r;
        ctx.fillStyle = rgba(i % 2 === 0 ? palette.primary : palette.accent, d * 0.75);
        ctx.beginPath();
        ctx.arc(x, y, s.size * (0.6 + d * 0.9), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Circular symmetric spectrum bars
      const bars = 64;
      const baseR = minDim * (0.17 + audio.bass * 0.035);
      const maxLen = minDim * 0.22;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(audio.time * 0.12);
      for (let i = 0; i < bars; i++) {
        const mirrorIdx = i < bars / 2 ? i : bars - 1 - i;
        const bin = Math.floor((mirrorIdx / (bars / 2)) * (audio.freq.length * 0.65));
        const val = (audio.freq[bin] || 0) / 255;
        const len = Math.max(4, Math.pow(val, 1.35) * maxLen);
        const angle = (i / bars) * Math.PI * 2;

        const x0 = Math.cos(angle) * baseR;
        const y0 = Math.sin(angle) * baseR;
        const x1 = Math.cos(angle) * (baseR + len);
        const y1 = Math.sin(angle) * (baseR + len);

        ctx.strokeStyle = i % 2 === 0 ? palette.primary : palette.secondary;
        ctx.lineWidth = Math.max(2, minDim * 0.0065);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Floating tip spark
        if (val > 0.35) {
          const xt = Math.cos(angle) * (baseR + len + 7);
          const yt = Math.sin(angle) * (baseR + len + 7);
          ctx.fillStyle = palette.accent;
          ctx.beginPath();
          ctx.arc(xt, yt, Math.max(1.5, minDim * 0.004), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Inner halo ring
      ctx.strokeStyle = rgba(palette.accent, 0.75);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Waveform ribbon across center
      ctx.save();
      ctx.strokeStyle = rgba(palette.text, 0.75);
      ctx.lineWidth = Math.max(1.5, minDim * 0.004);
      ctx.beginPath();
      const waveLen = audio.wave.length;
      for (let i = 0; i < waveLen; i++) {
        const x = (i / (waveLen - 1)) * w;
        const v = (audio.wave[i] - 128) / 128;
        const y = cy + v * minDim * (0.09 + audio.mid * 0.08);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      drawOverlayText(ctx, w, h, audio, palette, state);
    },
  },

  {
    id: "cyberGrid",
    name: "Cyber Horizon",
    draw(ctx, w, h, audio, palette, state) {
      const horizonY = h * 0.52;
      const minDim = Math.min(w, h);

      // Sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
      sky.addColorStop(0, palette.bgTop);
      sky.addColorStop(1, palette.bgBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, horizonY);

      // Ground gradient
      const ground = ctx.createLinearGradient(0, horizonY, 0, h);
      ground.addColorStop(0, rgba(palette.secondary, 0.25));
      ground.addColorStop(0.35, palette.bgTop);
      ground.addColorStop(1, "#020308");
      ctx.fillStyle = ground;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Retro segmented sun
      const sunR = minDim * (0.21 + audio.bass * 0.035);
      const sunX = w / 2;
      const sunY = horizonY - sunR * 0.22;

      ctx.save();
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.clip();

      const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
      sunGrad.addColorStop(0, palette.accent);
      sunGrad.addColorStop(0.5, palette.secondary);
      sunGrad.addColorStop(1, palette.primary);
      ctx.fillStyle = sunGrad;
      ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

      // Horizontal retro slice cutouts
      ctx.fillStyle = palette.bgBottom;
      for (let i = 0; i < 6; i++) {
        const sliceY = sunY + sunR * (0.05 + i * 0.15);
        const sliceH = Math.max(2, sunR * (0.02 + i * 0.012));
        ctx.fillRect(sunX - sunR, sliceY, sunR * 2, sliceH);
      }
      ctx.restore();

      // Horizon spectrum equalizer
      const barCount = 48;
      const barW = w / barCount;
      for (let i = 0; i < barCount; i++) {
        const distCenter = Math.abs(i - (barCount - 1) / 2) / (barCount / 2);
        const bin = Math.floor(distCenter * audio.freq.length * 0.55);
        const val = (audio.freq[bin] || 0) / 255;
        const barH = val * h * 0.22;
        ctx.fillStyle = rgba(palette.primary, 0.65);
        ctx.fillRect(i * barW + 1, horizonY - barH, Math.max(1, barW - 2), barH);
      }

      // 3D Perspective scrolling grid
      ctx.save();
      ctx.strokeStyle = rgba(palette.secondary, 0.72);
      ctx.lineWidth = 1.4;

      // Vertical receding lines
      const cols = 16;
      for (let i = -cols; i <= cols; i++) {
        const xTop = w / 2 + i * (w * 0.032);
        const xBot = w / 2 + i * (w * 0.17);
        ctx.beginPath();
        ctx.moveTo(xTop, horizonY);
        ctx.lineTo(xBot, h);
        ctx.stroke();
      }

      // Horizontal scrolling depth lines
      const speed = (audio.time * (1.2 + audio.bass * 0.4)) % 1;
      const rows = 14;
      for (let r = 0; r < rows; r++) {
        const t = (r + speed) / rows;
        const persp = Math.pow(t, 2.3);
        const y = horizonY + persp * (h - horizonY);
        ctx.strokeStyle = rgba(palette.primary, 0.2 + persp * 0.75);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Bright horizon glow line
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2 + audio.beat * 2;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w, horizonY);
      ctx.stroke();
      ctx.restore();

      drawOverlayText(ctx, w, h, audio, palette, state);
    },
  },

  {
    id: "glslTunnel",
    name: "GLSL Plasma",
    draw(ctx, w, h, audio, palette, state) {
      if (!glslRenderer) {
        glslRenderer = new GlslRenderer();
      }
      const glCanvas = glslRenderer.render(w, h, audio, palette);
      if (glCanvas) {
        ctx.drawImage(glCanvas, 0, 0, w, h);
      } else {
        // Fallback if WebGL is unavailable
        const bg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.7);
        bg.addColorStop(0, palette.secondary);
        bg.addColorStop(0.5, palette.primary);
        bg.addColorStop(1, palette.bgTop);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      }

      // Crisp geometric reticle over the shader
      const minDim = Math.min(w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-audio.time * 0.25);
      ctx.strokeStyle = rgba(palette.text, 0.35 + audio.beat * 0.35);
      ctx.lineWidth = 1.5;
      const ringR = minDim * (0.24 + audio.bass * 0.08);
      ctx.setLineDash([minDim * 0.04, minDim * 0.025]);
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      drawOverlayText(ctx, w, h, audio, palette, state);
    },
  },

  {
    id: "kineticBars",
    name: "Editorial Bars",
    draw(ctx, w, h, audio, palette, state) {
      const minDim = Math.min(w, h);
      ctx.fillStyle = palette.bgTop;
      ctx.fillRect(0, 0, w, h);

      // Subtle beat flash vignette
      if (audio.beat > 0.05) {
        ctx.fillStyle = rgba(palette.primary, audio.beat * 0.14);
        ctx.fillRect(0, 0, w, h);
      }

      // Editorial border frame
      const margin = Math.max(12, minDim * 0.035);
      ctx.strokeStyle = rgba(palette.text, 0.18);
      ctx.lineWidth = 1;
      ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);

      // Mirrored high-density rounded spectrum bars
      const bands = 44;
      const innerW = w - margin * 4;
      const gap = Math.max(2, innerW * 0.008);
      const barW = Math.max(2, (innerW - gap * (bands - 1)) / bands);
      const midY = h * 0.48;
      const maxH = h * 0.27;

      for (let i = 0; i < bands; i++) {
        const bin = Math.floor((i / bands) * audio.freq.length * 0.7);
        const val = (audio.freq[bin] || 0) / 255;
        const bh = Math.max(4, Math.pow(val, 1.25) * maxH);
        const x = margin * 2 + i * (barW + gap);

        const grad = ctx.createLinearGradient(x, midY - bh, x, midY + bh);
        grad.addColorStop(0, palette.primary);
        grad.addColorStop(0.5, palette.accent);
        grad.addColorStop(1, palette.secondary);
        ctx.fillStyle = grad;

        ctx.beginPath();
        const r = Math.min(barW / 2, 4);
        ctx.roundRect(x, midY - bh, barW, bh * 2, r);
        ctx.fill();
      }

      // Centerline
      ctx.strokeStyle = rgba(palette.text, 0.25);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(margin * 2, midY);
      ctx.lineTo(w - margin * 2, midY);
      ctx.stroke();

      drawOverlayText(ctx, w, h, audio, palette, state);
    },
  },
];

// Lightweight p5-inspired 2D drawing & math helpers for clean creative coding

export function constrain(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function norm(v, a, b) {
  return b === a ? 0 : (v - a) / (b - a);
}

export function map(v, inMin, inMax, outMin, outMax, clamp = false) {
  const t = norm(v, inMin, inMax);
  const res = lerp(outMin, outMax, t);
  if (!clamp) return res;
  return outMin < outMax ? constrain(res, outMin, outMax) : constrain(res, outMax, outMin);
}

export function fract(x) {
  return x - Math.floor(x);
}

export function smoothstep(edge0, edge1, x) {
  const t = constrain((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeOutExpo(t) {
  const x = constrain(t, 0, 1);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeInOutCubic(t) {
  const x = constrain(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

// Deterministic 2D value noise (zero external state)
function hash2(ix, iy) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// Wraps CanvasRenderingContext2D with crisp p5-like primitives
export function createDrawer(ctx, width, height) {
  let hasFill = true;
  let hasStroke = false;

  return {
    ctx,
    width,
    height,
    push() { ctx.save(); },
    pop() { ctx.restore(); },
    translate(x, y) { ctx.translate(x, y); },
    rotate(rad) { ctx.rotate(rad); },
    scale(sx, sy = sx) { ctx.scale(sx, sy); },
    alpha(a) { ctx.globalAlpha = a; },
    blend(mode) { ctx.globalCompositeOperation = mode; },
    clear() { ctx.clearRect(0, 0, width, height); },
    background(color) {
      ctx.save();
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    },
    fill(color) {
      hasFill = true;
      ctx.fillStyle = color;
    },
    noFill() {
      hasFill = false;
    },
    stroke(color, weight = 1) {
      hasStroke = true;
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
    },
    noStroke() {
      hasStroke = false;
    },
    line(x1, y1, x2, y2) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    },
    circle(x, y, diameter) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, diameter / 2), 0, Math.PI * 2);
      if (hasFill) ctx.fill();
      if (hasStroke) ctx.stroke();
    },
    rect(x, y, w, h) {
      if (hasFill) ctx.fillRect(x, y, w, h);
      if (hasStroke) ctx.strokeRect(x, y, w, h);
    },
    rectCenter(cx, cy, w, h) {
      this.rect(cx - w / 2, cy - h / 2, w, h);
    },
    triangle(x1, y1, x2, y2, x3, y3) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.closePath();
      if (hasFill) ctx.fill();
      if (hasStroke) ctx.stroke();
    },
    cross(cx, cy, size) {
      const h = size / 2;
      ctx.beginPath();
      ctx.moveTo(cx - h, cy);
      ctx.lineTo(cx + h, cy);
      ctx.moveTo(cx, cy - h);
      ctx.lineTo(cx, cy + h);
      ctx.stroke();
    },
    text(str, x, y, { size = 12, weight = 600, align = "left", baseline = "top", mono = true } = {}) {
      ctx.font = `${weight} ${size}px ${
        mono
          ? "ui-monospace, SFMono-Regular, Menlo, monospace"
          : "system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
      }`;
      ctx.textAlign = align;
      ctx.textBaseline = baseline;
      ctx.fillText(str, x, y);
    },
  };
}

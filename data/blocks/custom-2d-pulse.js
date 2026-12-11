// 利用可能: g, ctx, width, height, t, dt, beat, localBeat, u, frame, bpm, params, store, p5
const cols = Math.max(1, Math.round(params.cols ?? 8));
const rows = Math.max(1, Math.round(params.rows ?? 5));
const beatPulse = Math.pow(1 - (beat % 1), 3);
const sz = (params.size ?? 24) * (0.45 + 0.55 * beatPulse);

ctx.save();
ctx.strokeStyle = `rgba(255, 255, 255, ${params.alpha ?? 0.85})`;
ctx.lineWidth = params.strokeWidth ?? 1.5;

for (let y = 0; y < rows; y++) {
  for (let x = 0; x < cols; x++) {
    const cx = ((x + 0.5) / cols) * width;
    const cy = ((y + 0.5) / rows) * height;
    const phase = Math.sin(t * 2.5 + x * 0.6 + y * 0.4) * 0.5 + 0.5;
    const r = sz * (0.5 + 0.5 * phase);
    ctx.strokeRect(cx - r / 2, cy - r / 2, r, r);
  }
}
ctx.restore();

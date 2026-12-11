// acc モード: 蓄積キャンバスに描画（rng を使うと巻き戻し再現性が100%保たれます）
const step = Math.max(0.0625, params.stepBeats ?? 0.25);
const idx = Math.floor(localBeat / step);
if (store.lastIdx === idx) return;
store.lastIdx = idx;

const x = rng() * width;
const y = rng() * height;
const hue = Math.floor(rng() * 360);
const r = params.radius ?? 10;

ctx.save();
ctx.fillStyle = `hsla(${hue}, 90%, 65%, ${params.alpha ?? 0.75})`;
ctx.beginPath();
ctx.arc(x, y, r, 0, Math.PI * 2);
ctx.fill();
ctx.restore();

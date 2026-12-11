// Hajime Tsunoda-inspired Graphic Motion Systems
// Pure primitive geometry, Swiss grid proportions, rhythmic step-quantized motion, zero neon blur.

function easeOutExpo(x) {
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function snapAngle(count, frac, stepRad, quantize) {
  const eased = quantize ? Math.floor(frac * 3) / 3 : easeOutExpo(Math.min(1, frac * 2.4));
  return (count - 1 + eased) * stepRad;
}

function getEffectiveColors(palette, invert) {
  if (!invert) {
    return {
      bg: palette.bg,
      surface: palette.surface,
      ink: palette.ink,
      muted: palette.muted,
      grid: palette.grid,
      accent1: palette.accent1,
      accent2: palette.accent2,
      accent3: palette.accent3,
    };
  }
  return {
    bg: palette.invertBg,
    surface: palette.invertBg,
    ink: palette.invertInk,
    muted: palette.muted,
    grid: palette.grid,
    accent1: palette.accent2,
    accent2: palette.accent1,
    accent3: palette.invertInk,
  };
}

function drawRegistrationMarks(ctx, x, y, w, h, color) {
  const s = 6;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  const corners = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx - s, cy);
    ctx.lineTo(cx + s, cy);
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx, cy + s);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGraphicFrameHUD(ctx, w, h, r, c, state, actLabel) {
  if (!state.showHud) return;
  const minDim = Math.min(w, h);
  const pad = Math.max(14, Math.round(minDim * 0.04));
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;

  ctx.save();
  // Outer hairline frame + registration marks
  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad, pad, innerW, innerH);
  drawRegistrationMarks(ctx, pad, pad, innerW, innerH, c.ink);

  const fontSize = Math.max(9, Math.min(12, Math.floor(minDim * 0.023)));
  ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = c.ink;

  // Top-left: Title + Act
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const titleText = (state.title || "VISIBLE RHYTHM").toUpperCase();
  ctx.fillText(`${titleText}  //  ${actLabel}`, pad + 8, pad + 7);

  // Top-right: Bar / Beat / Step / BPM
  ctx.textAlign = "right";
  const barStr = String(r.bar + 1).padStart(2, "0");
  const stepStr = String(r.step + 1).padStart(2, "0");
  ctx.fillText(`BAR ${barStr}  ST ${stepStr}  ${Math.round(r.bpm)} BPM`, w - pad - 8, pad + 7);

  // Bottom 16-step visual drum score bar (silent rhythmic score)
  const stripH = Math.max(6, Math.min(10, Math.floor(minDim * 0.018)));
  const stripY = h - pad - stripH - 7;
  const stripX = pad + 8;
  const stripW = innerW - 16;
  const cellGap = 3;
  const cellW = (stripW - cellGap * 15) / 16;

  for (let i = 0; i < 16; i++) {
    const cx = stripX + i * (cellW + cellGap);
    const active = i === r.step;
    const hasKick = r.pattern.kick[i];
    const hasSnare = r.pattern.snare[i];

    ctx.fillStyle = active
      ? c.accent1
      : hasSnare
      ? c.accent2
      : hasKick
      ? c.ink
      : c.grid;
    const hScale = active ? 1.0 : hasKick || hasSnare ? 0.65 : 0.35;
    const ch = Math.max(2, stripH * hScale);
    ctx.fillRect(cx, stripY + (stripH - ch), cellW, ch);
  }

  ctx.restore();
}

// ============================================================================
// ACT 01: PRIMITIVE SEQ (マル・サンカク・シカク — Visual Drum Machine / Ack! MV)
// ============================================================================
function drawPrimitiveSeq(ctx, w, h, r, c, state) {
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const minDim = Math.min(w, h);
  const pad = Math.max(14, Math.round(minDim * 0.04));
  const topSafe = state.showHud ? pad + 26 : pad;
  const botSafe = state.showHud ? pad + 26 : pad;
  const areaX = pad + 10;
  const areaY = topSafe;
  const areaW = w - (pad + 10) * 2;
  const areaH = h - topSafe - botSafe;

  // Grid resolution controlled by user density parameter
  const baseCols = w >= h ? 6 : 4;
  const cols = Math.max(3, Math.round(baseCols * (0.65 + state.density * 0.55)));
  const rows = Math.max(3, Math.round((cols * areaH) / Math.max(1, areaW)));
  const cellW = areaW / cols;
  const cellH = areaH / rows;
  const cellMin = Math.min(cellW, cellH);

  // Subtle architectural grid hairlines
  ctx.save();
  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= cols; i++) {
    const gx = areaX + i * cellW;
    ctx.beginPath();
    ctx.moveTo(gx, areaY);
    ctx.lineTo(gx, areaY + areaH);
    ctx.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    const gy = areaY + j * cellH;
    ctx.beginPath();
    ctx.moveTo(areaX, gy);
    ctx.lineTo(areaX + areaW, gy);
    ctx.stroke();
  }
  ctx.restore();

  // Draw primitive geometric glyph in each cell driven by silent drum tracks
  const phaseShift = Math.floor(r.kickCount / 2) + r.bar * 3;
  const triAngle = snapAngle(r.snareCount, r.stepFrac, Math.PI / 2, state.quantize);
  const crossAngle = snapAngle(r.percCount, r.stepFrac, Math.PI / 4, state.quantize);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const cx = areaX + (col + 0.5) * cellW;
      const cy = areaY + (row + 0.5) * cellH;

      // Deterministic rhythm mapping per cell
      const shapeType = (idx + phaseShift) % 4; // 0: Circle, 1: Triangle, 2: Square, 3: Half/Cross
      const isStepLit = (idx % 16) === r.step;
      const isAccentCell = (idx + r.bar * 5) % 7 === 0;

      ctx.save();
      ctx.translate(cx, cy);

      if (isStepLit) {
        ctx.fillStyle = c.surface;
        ctx.fillRect(-cellW * 0.48, -cellH * 0.48, cellW * 0.96, cellH * 0.96);
      }

      if (shapeType === 0) {
        // CIRCLE (Kick-driven crisp scale + concentric ring)
        const rad = cellMin * (0.22 + r.kick * 0.16);
        ctx.fillStyle = isStepLit ? c.accent1 : isAccentCell ? c.accent2 : c.ink;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();

        if (r.hat > 0.25) {
          ctx.strokeStyle = c.ink;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, cellMin * 0.41, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (shapeType === 1) {
        // TRIANGLE (Snare-driven 90-degree snap rotation)
        ctx.rotate(triAngle + (idx % 4) * (Math.PI / 2));
        const s = cellMin * (0.31 + r.snare * 0.08);
        ctx.fillStyle = isAccentCell ? c.accent1 : c.ink;
        ctx.beginPath();
        ctx.moveTo(-s, -s);
        ctx.lineTo(s, -s);
        ctx.lineTo(-s, s);
        ctx.closePath();
        ctx.fill();
      } else if (shapeType === 2) {
        // SQUARE / SPLIT BAR (Percussion-driven compression & offset)
        const s = cellMin * 0.34;
        const split = (0.25 + r.perc * 0.75) * s;
        ctx.fillStyle = isStepLit ? c.accent2 : c.ink;
        ctx.fillRect(-s, -split, s * 2, split * 2);

        ctx.strokeStyle = isAccentCell ? c.accent1 : c.ink;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-s, -s, s * 2, s * 2);
      } else {
        // CROSS / SEMICIRCLE (Hi-hat & perc micro-articulation)
        ctx.rotate(crossAngle);
        const s = cellMin * (0.26 + r.hat * 0.12);
        ctx.strokeStyle = isAccentCell ? c.accent1 : c.ink;
        ctx.lineWidth = Math.max(2, cellMin * 0.075);
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.moveTo(0, -s);
        ctx.lineTo(0, s);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  // Bold superimposed primitive focal stamp on bars 2 & 4 (graphic poster layering)
  if (r.bar % 2 === 1) {
    const heroR = minDim * (0.19 + r.kick * 0.06);
    ctx.save();
    ctx.translate(w / 2, h / 2);

    // Cutout frame
    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.fillRect(-heroR * 1.15, -heroR * 1.15, heroR * 2.3, heroR * 2.3);
    ctx.strokeRect(-heroR * 1.15, -heroR * 1.15, heroR * 2.3, heroR * 2.3);

    // Inner primitive trio overlapping
    const mode = r.beat % 3;
    if (mode === 0) {
      ctx.fillStyle = c.accent1;
      ctx.beginPath();
      ctx.arc(0, 0, heroR * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c.bg;
      ctx.fillRect(-heroR * 0.35, -heroR * 0.35, heroR * 0.7, heroR * 0.7);
    } else if (mode === 1) {
      ctx.rotate(triAngle);
      ctx.fillStyle = c.ink;
      ctx.beginPath();
      ctx.moveTo(0, -heroR * 0.88);
      ctx.lineTo(heroR * 0.84, heroR * 0.68);
      ctx.lineTo(-heroR * 0.84, heroR * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = c.accent2;
      ctx.beginPath();
      ctx.arc(0, heroR * 0.16, heroR * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = c.accent2;
      ctx.fillRect(-heroR * 0.82, -heroR * 0.82, heroR * 1.64, heroR * 0.74);
      ctx.fillStyle = c.ink;
      ctx.fillRect(-heroR * 0.82, heroR * 0.08, heroR * 1.64, heroR * 0.74);
    }
    ctx.restore();
  }
}

// ============================================================================
// ACT 02: MODULAR GRID (分割と反復 — Automatic Music Video Generator System)
// ============================================================================
function drawModularGrid(ctx, w, h, r, c, state) {
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const minDim = Math.min(w, h);
  const pad = Math.max(14, Math.round(minDim * 0.04));
  const topSafe = state.showHud ? pad + 26 : pad;
  const botSafe = state.showHud ? pad + 26 : pad;
  const x0 = pad + 8;
  const y0 = topSafe;
  const aw = w - (pad + 8) * 2;
  const ah = h - topSafe - botSafe;

  // Dynamic Swiss proportional splits driven by kick/snare/perc
  const splitSeed = (r.bar * 4 + r.beat) % 4;
  const kx = 0.32 + 0.18 * Math.sin(splitSeed * 1.6 + r.kick * 1.2);
  const kx2 = 0.68 + 0.14 * Math.cos(splitSeed * 1.1 - r.snare * 1.1);
  const ky = 0.42 + 0.16 * Math.cos(splitSeed * 1.4 + r.perc * 1.3);

  const colEdges = [x0, x0 + aw * kx, x0 + aw * kx2, x0 + aw];
  const rowEdges = [y0, y0 + ah * ky, y0 + ah];

  const panels = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      panels.push({
        x: colEdges[col],
        y: rowEdges[row],
        w: colEdges[col + 1] - colEdges[col],
        h: rowEdges[row + 1] - rowEdges[row],
        id: row * 3 + col,
      });
    }
  }

  for (const p of panels) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x, p.y, p.w, p.h);
    ctx.clip();

    const m = Math.min(p.w, p.h);
    const modType = (p.id + r.bar) % 6;

    if (modType === 0) {
      // Diagonal architectural stripes scrolling with step
      ctx.fillStyle = c.surface;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      const spacing = Math.max(8, Math.round(18 - state.density * 8));
      const offset = ((r.stepFloat * 4) % spacing);
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = Math.max(1.5, spacing * 0.28);
      for (let d = -p.h; d < p.w + p.h; d += spacing) {
        ctx.beginPath();
        ctx.moveTo(p.x + d + offset, p.y);
        ctx.lineTo(p.x + d - p.h + offset, p.y + p.h);
        ctx.stroke();
      }
    } else if (modType === 1) {
      // Concentric target rings reacting to kick
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      const rings = Math.max(3, Math.round(4 + state.density * 4));
      for (let i = rings; i >= 1; i--) {
        const rad = (m * 0.45 * i) / rings * (0.82 + r.kick * 0.24);
        ctx.fillStyle = i % 2 === 0 ? c.ink : c.bg;
        if (i === 1) ctx.fillStyle = c.accent1;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (modType === 2) {
      // Bold typographic beat counter block
      ctx.fillStyle = r.snare > 0.45 ? c.accent2 : c.ink;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = c.bg;
      const fs = Math.max(22, Math.floor(m * 0.52));
      ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = `${String(r.bar + 1).padStart(2, "0")}.${r.beat + 1}`;
      ctx.fillText(label, p.x + p.w / 2, p.y + p.h / 2);
    } else if (modType === 3) {
      // 4x4 step matrix visual drum grid
      const cols = 4;
      const rows = 4;
      const cw = p.w / cols;
      const ch = p.h / rows;
      for (let i = 0; i < 16; i++) {
        const gx = p.x + (i % 4) * cw;
        const gy = p.y + Math.floor(i / 4) * ch;
        const lit = i === r.step;
        const trig = r.pattern.kick[i] || r.pattern.snare[i] || r.pattern.perc[i];
        ctx.fillStyle = lit ? c.accent1 : trig ? c.ink : c.bg;
        ctx.fillRect(gx + 2, gy + 2, Math.max(2, cw - 4), Math.max(2, ch - 4));
      }
    } else if (modType === 4) {
      // Rotating geometric vector clock / needle
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      const rad = m * 0.4;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();

      const ang = snapAngle(r.stepIndexAbs, r.stepFrac, Math.PI / 8, state.quantize);
      ctx.strokeStyle = c.accent1;
      ctx.lineWidth = Math.max(3, m * 0.06);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
      ctx.stroke();

      ctx.fillStyle = c.ink;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3, m * 0.06), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Stepped vertical harmonic bars
      const count = Math.max(6, Math.round(8 + state.density * 10));
      const bw = p.w / count;
      for (let i = 0; i < count; i++) {
        const u = i / count;
        const wave = Math.abs(Math.sin(u * Math.PI * 2 + r.stepFloat * 0.5));
        const bh = p.h * (0.18 + wave * (0.45 + r.kick * 0.35));
        ctx.fillStyle = i % 3 === 0 ? c.accent2 : c.ink;
        ctx.fillRect(p.x + i * bw + 1, p.y + p.h - bh, Math.max(1, bw - 2), bh);
      }
    }

    ctx.restore();

    // Crisp architectural panel border
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x, p.y, p.w, p.h);
  }
}

// ============================================================================
// ACT 03: DYNAMISM (物理法則と形態変化 — MOUNTAIN(DYNAMISM))
// ============================================================================
function drawDynamism(ctx, w, h, r, c, state) {
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const minDim = Math.min(w, h);
  const pad = Math.max(14, Math.round(minDim * 0.04));
  const topSafe = state.showHud ? pad + 26 : pad;
  const botSafe = state.showHud ? pad + 26 : pad;
  const x0 = pad + 8;
  const y0 = topSafe;
  const aw = w - (pad + 8) * 2;
  const ah = h - topSafe - botSafe;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, aw, ah);
  ctx.clip();

  // Background vertical reference ticks
  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  const vLines = 12;
  for (let i = 1; i < vLines; i++) {
    const gx = x0 + (aw * i) / vLines;
    ctx.beginPath();
    ctx.moveTo(gx, y0);
    ctx.lineTo(gx, y0 + ah);
    ctx.stroke();
  }

  // Parametric terraced mountain / acoustic-rule layers
  const layers = Math.max(5, Math.round(6 + state.density * 7));
  const samples = 48;
  const phase = r.time * (1.2 + state.density * 0.5) + r.kickCount * 0.35;
  const paletteCycle = [c.ink, c.accent1, c.surface, c.accent2, c.ink, c.bg];

  for (let l = 0; l < layers; l++) {
    const tLayer = l / layers;
    const baseY = y0 + ah * (0.16 + tLayer * 0.78);
    const amp = ah * (0.09 + r.kick * 0.09 + r.perc * 0.05) * (1 - tLayer * 0.35);
    const freq = 1.6 + (l % 3) * 0.9 + state.density * 0.8;
    const skew = (r.snare - 0.3) * 1.4;

    ctx.beginPath();
    ctx.moveTo(x0, y0 + ah);
    for (let s = 0; s <= samples; s++) {
      const u = s / samples;
      const px = x0 + u * aw;
      // Sharp faceted triangular/stepped ridge geometry (MOUNTAIN aesthetic)
      const rawWave =
        Math.sin(u * Math.PI * freq + phase + l * 0.7) * 0.65 +
        Math.cos(u * Math.PI * (freq * 2.1) - phase * 0.8 + skew) * 0.35;
      const quantizedWave = state.quantize
        ? Math.round(rawWave * 4) / 4
        : Math.sign(rawWave) * Math.pow(Math.abs(rawWave), 0.75);
      const envelope = Math.sin(u * Math.PI); // mountain peak silhouette
      const py = baseY - quantizedWave * amp * (0.35 + envelope * 0.95);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x0 + aw, y0 + ah);
    ctx.closePath();

    ctx.fillStyle = paletteCycle[l % paletteCycle.length];
    ctx.fill();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = l === layers - 1 ? 2 : 1.25;
    ctx.stroke();
  }

  // Crisp parametric coordinate readout badge inside canvas
  const boxW = Math.min(156, aw * 0.44);
  const boxH = 32;
  ctx.fillStyle = c.bg;
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 1.25;
  ctx.fillRect(x0 + 8, y0 + 8, boxW, boxH);
  ctx.strokeRect(x0 + 8, y0 + 8, boxW, boxH);

  ctx.fillStyle = c.ink;
  ctx.font = `600 9px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`LAYERS:${String(layers).padStart(2, "0")} AMP:${r.kick.toFixed(2)}`, x0 + 14, y0 + 13);
  ctx.fillStyle = c.accent1;
  ctx.fillText(`PHASE:${(phase % 9.99).toFixed(2)} RULE:DYN`, x0 + 14, y0 + 25);

  ctx.restore();
}

// ============================================================================
// ACT 04: KINETIC SCORE (ゾートロープ＆視覚楽譜 — Zoetrope / Graphic Window)
// ============================================================================
function drawKineticScore(ctx, w, h, r, c, state) {
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, w, h);

  const minDim = Math.min(w, h);
  const pad = Math.max(14, Math.round(minDim * 0.04));
  const cx = w / 2;
  const cy = h / 2;

  // Architectural cross axes
  ctx.save();
  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, cy);
  ctx.lineTo(w - pad, cy);
  ctx.moveTo(cx, pad);
  ctx.lineTo(cx, h - pad);
  ctx.stroke();
  ctx.restore();

  // Zoetrope 16-sector kinetic dial
  const outerR = minDim * (0.34 + r.kick * 0.035);
  const midR = outerR * 0.64;
  const innerR = outerR * 0.28;
  const sectors = 16;
  const baseRot = snapAngle(r.bar * 4 + r.beat, r.beatFrac, Math.PI / 8, state.quantize);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(baseRot);

  for (let i = 0; i < sectors; i++) {
    const a0 = (i / sectors) * Math.PI * 2;
    const a1 = ((i + 1) / sectors) * Math.PI * 2;
    const isCurr = i === r.step;
    const isKick = r.pattern.kick[i];
    const isSnare = r.pattern.snare[i];
    const isPerc = r.pattern.perc[i];

    // Outer zoetrope ring wedges
    ctx.beginPath();
    ctx.arc(0, 0, outerR, a0, a1);
    ctx.arc(0, 0, midR, a1, a0, true);
    ctx.closePath();

    if (isCurr) {
      ctx.fillStyle = c.accent1;
      ctx.fill();
    } else if (isSnare) {
      ctx.fillStyle = c.accent2;
      ctx.fill();
    } else if (isKick) {
      ctx.fillStyle = c.ink;
      ctx.fill();
    } else {
      ctx.fillStyle = i % 2 === 0 ? c.surface : c.bg;
      ctx.fill();
    }

    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Inner rhythmic teeth
    if (isPerc || isCurr) {
      const midA = (a0 + a1) / 2;
      ctx.fillStyle = isCurr ? c.ink : c.accent1;
      ctx.beginPath();
      ctx.arc(
        Math.cos(midA) * ((midR + innerR) * 0.5),
        Math.sin(midA) * ((midR + innerR) * 0.5),
        Math.max(3, outerR * (isCurr ? 0.065 : 0.038)),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // Center core cutout with crisp step numeral
  ctx.fillStyle = c.bg;
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.rotate(-baseRot);
  ctx.fillStyle = c.ink;
  ctx.font = `800 ${Math.max(18, Math.floor(innerR * 0.95))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(r.step + 1).padStart(2, "0"), 0, 1);
  ctx.restore();

  // Flanking graphic ticker bars on left & right margins (visible on 16:9 and balanced on 9:16)
  const barN = Math.max(6, Math.round(8 + state.density * 8));
  const barSpan = minDim * 0.55;
  const startY = cy - barSpan / 2;
  const gap = barSpan / barN;

  ctx.save();
  for (let i = 0; i < barN; i++) {
    const by = startY + i * gap;
    const active = ((i + r.step) % 4) === 0;
    const len = minDim * (active ? 0.08 + r.hat * 0.05 : 0.03);
    ctx.fillStyle = active ? c.accent1 : c.ink;
    ctx.fillRect(pad + 12, by, len, Math.max(2, gap * 0.35));
    ctx.fillRect(w - pad - 12 - len, by, len, Math.max(2, gap * 0.35));
  }
  ctx.restore();
}

// Sharp architectural shutter transition between AUTO MV acts
function drawShutterTransition(ctx, w, h, progress, c) {
  if (progress <= 0 || progress >= 1) return;
  const ease = Math.sin(progress * Math.PI);
  const strips = 8;
  const sh = h / strips;
  ctx.save();
  ctx.fillStyle = c.ink;
  for (let i = 0; i < strips; i++) {
    const sliceW = w * ease * (i % 2 === 0 ? 1 : 0.85);
    const sx = i % 2 === 0 ? 0 : w - sliceW;
    ctx.fillRect(sx, i * sh, sliceW, sh + 1);
  }
  ctx.restore();
}

export const SCENES = [
  {
    id: "autoMv",
    name: "AUTO MV",
    draw(ctx, w, h, r, palette, state) {
      const invert = state.polarityFlash && (r.isBarAccent || r.isStrobeAccent);
      const c = getEffectiveColors(palette, invert);

      const act = r.section; // 0..3 across 16 bars
      const actMeta = [
        { label: "ACT 01 / PRIMITIVE", fn: drawPrimitiveSeq },
        { label: "ACT 02 / MODULAR GRID", fn: drawModularGrid },
        { label: "ACT 03 / DYNAMISM", fn: drawDynamism },
        { label: "ACT 04 / KINETIC SCORE", fn: drawKineticScore },
      ][act];

      actMeta.fn(ctx, w, h, r, c, state);

      // Clean 1-step shutter wipe entering each new 4-bar act
      if (r.bar % 4 === 0 && r.step === 0 && r.stepFrac < 0.85) {
        drawShutterTransition(ctx, w, h, r.stepFrac / 0.85, c);
      }

      drawGraphicFrameHUD(ctx, w, h, r, c, state, actMeta.label);
    },
  },
  {
    id: "primitiveSeq",
    name: "PRIMITIVE",
    draw(ctx, w, h, r, palette, state) {
      const invert = state.polarityFlash && (r.isBarAccent || r.isStrobeAccent);
      const c = getEffectiveColors(palette, invert);
      drawPrimitiveSeq(ctx, w, h, r, c, state);
      drawGraphicFrameHUD(ctx, w, h, r, c, state, "PRIMITIVE SEQ");
    },
  },
  {
    id: "modularGrid",
    name: "GRID",
    draw(ctx, w, h, r, palette, state) {
      const invert = state.polarityFlash && (r.isBarAccent || r.isStrobeAccent);
      const c = getEffectiveColors(palette, invert);
      drawModularGrid(ctx, w, h, r, c, state);
      drawGraphicFrameHUD(ctx, w, h, r, c, state, "MODULAR GRID");
    },
  },
  {
    id: "dynamism",
    name: "DYNAMISM",
    draw(ctx, w, h, r, palette, state) {
      const invert = state.polarityFlash && (r.isBarAccent || r.isStrobeAccent);
      const c = getEffectiveColors(palette, invert);
      drawDynamism(ctx, w, h, r, c, state);
      drawGraphicFrameHUD(ctx, w, h, r, c, state, "DYNAMISM FIELD");
    },
  },
  {
    id: "kineticScore",
    name: "SCORE",
    draw(ctx, w, h, r, palette, state) {
      const invert = state.polarityFlash && (r.isBarAccent || r.isStrobeAccent);
      const c = getEffectiveColors(palette, invert);
      drawKineticScore(ctx, w, h, r, c, state);
      drawGraphicFrameHUD(ctx, w, h, r, c, state, "KINETIC SCORE");
    },
  },
];

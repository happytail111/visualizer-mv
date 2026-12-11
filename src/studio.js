// DAW-Style 2-Layer Hybrid Studio Runtime (Three.js 3D + Snapshot-Cached 2D Accumulation + Mobile DAW Timeline)
import { AccumulationTimeline, FPS, DT } from "./engine/timeline.js";
import { Stage3D } from "./engine/stage3d.js";
import { DawEngine, ThreeBlockRegistry } from "./engine/daw.js";
import { createDrawer } from "./engine/p5lite.js";
import { THEMES, QUICK_BLOCK_PRESETS } from "./blocks.js";
import { createInitialArrangement } from "./arrangement.js";

function initDawStudio() {
  const stageWrap = document.getElementById("stage-wrap");
  const stageBox = document.getElementById("stage-box");
  const canvas3d = document.getElementById("canvas-3d");
  const canvas2d = document.getElementById("canvas-2d");
  const ctx2d = canvas2d.getContext("2d");

  const playBtn = document.getElementById("play-btn");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  const resetBtn = document.getElementById("reset-btn");
  const timeLabel = document.getElementById("time-label");
  const cacheLabel = document.getElementById("cache-label");
  const fpsBadge = document.getElementById("fps-badge");
  const themeBtn = document.getElementById("theme-btn");
  const fsBtn = document.getElementById("fs-btn");
  const speedBtns = document.querySelectorAll("[data-speed]");
  const aspectBtns = document.querySelectorAll("[data-aspect]");

  const dawRuler = document.getElementById("daw-ruler");
  const dawTracksEl = document.getElementById("daw-tracks");
  const dawPlayhead = document.getElementById("daw-playhead");
  const dawTimelineCol = document.getElementById("daw-timeline-col");

  const inspectorEl = document.getElementById("block-inspector");
  const inspName = document.getElementById("insp-name");
  const inspMeta = document.getElementById("insp-meta");
  const inspJump = document.getElementById("insp-jump");
  const inspStartMinus = document.getElementById("insp-start-minus");
  const inspStartPlus = document.getElementById("insp-start-plus");
  const inspDurMinus = document.getElementById("insp-dur-minus");
  const inspDurPlus = document.getElementById("insp-dur-plus");
  const inspToggle = document.getElementById("insp-toggle");
  const inspDelete = document.getElementById("insp-delete");
  const quickAddRow = document.getElementById("quick-add-row");

  const arrangement = createInitialArrangement();
  const daw = new DawEngine(arrangement);

  const ui = {
    isPlaying: true,
    speed: 1.0,
    aspect: "16:9",
    themeId: "paper",
    selectedBlockId: null,
    isScrubbing: false,
    cssW: 360,
    cssH: 202,
    dpr: 1,
    floatFrame: 0,
    manualMode: false,
    nextBlockSeq: 1,
  };

  function getTheme() {
    return THEMES[ui.themeId] || THEMES.paper;
  }

  // Layer 1: Three.js 3D Stage + Auto-mount Registry
  const stage3d = new Stage3D(canvas3d);
  const threeRegistry = new ThreeBlockRegistry(stage3d);

  // Layer 2A: Deterministic Snapshot-Cached 2D Accumulation Timeline
  const timeline = new AccumulationTimeline({
    duration: daw.duration,
    snapshotInterval: FPS, // 1.0s checkpoint snapshots
    seed: daw.seed,
    initState: () => daw.createInitialState(),
    step(accCtx, w, h, simState, t, dt, frame, rng) {
      daw.runAccumulationStep(accCtx, w, h, simState, t, dt, frame, rng, getTheme());
    },
  });

  function applyStageBg() {
    stageBox.style.backgroundColor = getTheme().bg;
  }

  function drawFrameChrome(ctx, w, h, t, frame, theme) {
    const g = createDrawer(ctx, w, h);
    const pad = Math.max(14, Math.round(Math.min(w, h) * 0.045));
    g.push();
    g.stroke(theme.grid, 1);
    g.noFill();
    g.rect(pad, pad, w - pad * 2, h - pad * 2);
    g.stroke(theme.ink, 1);
    for (const [cx, cy] of [
      [pad, pad],
      [w - pad, pad],
      [pad, h - pad],
      [w - pad, h - pad],
    ]) {
      g.cross(cx, cy, 8);
    }
    g.pop();
  }

  function renderAtFrame(rawFrame) {
    const targetFrame = Math.max(0, Math.min(timeline.totalFrames, Math.floor(rawFrame)));
    const theme = getTheme();
    const { frame, t, state } = timeline.seekToFrame(targetFrame);

    // 1) Three.js 3D active blocks
    daw.run3DFrame(stage3d, threeRegistry, state, frame, theme);

    // 2) Composite Persistent 2D Accumulation + Live 2D/FX blocks + Swiss registration marks
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, canvas2d.width, canvas2d.height);
    ctx2d.drawImage(timeline.accCanvas, 0, 0);

    ctx2d.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    daw.run2DFrame(ctx2d, ui.cssW, ui.cssH, state, frame, theme);
    drawFrameChrome(ctx2d, ui.cssW, ui.cssH, t, frame, theme);

    // 3) Update Playhead & Time Readouts
    const pct = (t / daw.duration) * 100;
    dawPlayhead.style.left = `${Math.max(0, Math.min(100, pct))}%`;

    const beatNum = (t * (daw.bpm / 60)) + 1;
    timeLabel.textContent = `t=${t.toFixed(2)}s · B${beatNum.toFixed(1)} · F${String(frame).padStart(3, "0")}`;
    cacheLabel.textContent = `SNAP ${timeline.cacheCount} · +${timeline.lastSeekSteps}f`;

    highlightActiveClips(t);
  }

  function highlightActiveClips(t) {
    const clipEls = dawTracksEl.querySelectorAll("[data-block-id]");
    clipEls.forEach((el) => {
      const start = Number(el.dataset.start);
      const end = Number(el.dataset.end);
      const active = t >= start && t < end;
      el.style.outline =
        el.dataset.blockId === ui.selectedBlockId
          ? "2px solid #FFFFFF"
          : active
          ? "1px solid rgba(255,255,255,0.75)"
          : "none";
    });
  }

  function invalidateAndRerender() {
    const f = Math.round(ui.floatFrame);
    timeline.resetCache();
    renderAtFrame(f);
  }

  // --- DAW Timeline Rendering ---
  function renderDawRuler() {
    dawRuler.innerHTML = "";
    const steps = 8; // 2s intervals across 16s
    for (let i = 0; i <= steps; i++) {
      const sec = (daw.duration * i) / steps;
      const tick = document.createElement("div");
      tick.className = "absolute top-0 bottom-0 border-l border-[var(--border)] pl-1 text-[10px] font-mono text-[var(--muted-foreground)] select-none pointer-events-none";
      tick.style.left = `${(i / steps) * 100}%`;
      if (i < steps) {
        tick.textContent = `${sec.toFixed(0)}s`;
      }
      dawRuler.appendChild(tick);
    }
  }

  function renderDawTracks() {
    dawTracksEl.innerHTML = "";
    const anySolo = daw.tracks.some((tr) => tr.solo);

    daw.tracks.forEach((track) => {
      const audible = daw.isTrackAudible(track);
      const row = document.createElement("div");
      row.className = "flex items-stretch border-b border-[var(--border)] last:border-b-0";

      // Left Track Header (Name + M / S)
      const head = document.createElement("div");
      head.className = "w-24 sm:w-28 shrink-0 px-2 py-1.5 bg-[var(--card)] border-r border-[var(--border)] flex flex-col justify-between gap-1";

      const titleRow = document.createElement("div");
      titleRow.className = "text-[10px] font-mono font-bold truncate";
      titleRow.style.opacity = audible ? "1" : "0.4";
      titleRow.textContent = track.name;

      const btnRow = document.createElement("div");
      btnRow.className = "flex items-center gap-1";

      const mBtn = document.createElement("button");
      mBtn.type = "button";
      mBtn.textContent = "M";
      mBtn.className = track.mute
        ? "px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#E53524] text-white"
        : "px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--secondary)] text-[var(--muted-foreground)]";
      mBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        track.mute = !track.mute;
        renderDawTracks();
        invalidateAndRerender();
      });

      const sBtn = document.createElement("button");
      sBtn.type = "button";
      sBtn.textContent = "S";
      sBtn.className = track.solo
        ? "px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#F59E0B] text-black"
        : "px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--secondary)] text-[var(--muted-foreground)]";
      sBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        track.solo = !track.solo;
        renderDawTracks();
        invalidateAndRerender();
      });

      btnRow.append(mBtn, sBtn);
      head.append(titleRow, btnRow);

      // Right Track Lane (Blocks positioned by start/duration)
      const lane = document.createElement("div");
      lane.className = "relative flex-1 h-11 bg-[var(--background)] overflow-hidden touch-none cursor-ew-resize";
      lane.dataset.trackLane = "true";
      lane.style.opacity = audible ? "1" : "0.35";

      // Beat vertical gridlines inside lane
      for (let i = 1; i < 8; i++) {
        const gl = document.createElement("div");
        gl.className = "absolute top-0 bottom-0 border-l border-[var(--border)] opacity-40 pointer-events-none";
        gl.style.left = `${(i / 8) * 100}%`;
        lane.appendChild(gl);
      }

      // Render each block
      track.blocks.forEach((blk) => {
        const clip = document.createElement("button");
        clip.type = "button";
        clip.dataset.blockId = blk.id;
        clip.dataset.start = String(blk.start);
        clip.dataset.end = String(blk.start + blk.duration);

        const leftPct = (blk.start / daw.duration) * 100;
        const widthPct = Math.max(2.5, (blk.duration / daw.duration) * 100);
        clip.style.left = `${leftPct}%`;
        clip.style.width = `${widthPct}%`;
        clip.style.backgroundColor = blk.color || "#3F3F46";
        clip.style.opacity = blk.enabled ? "0.92" : "0.28";

        clip.className =
          "absolute top-1 bottom-1 rounded px-1.5 text-left overflow-hidden flex flex-col justify-center text-white select-none cursor-pointer transition-opacity";

        const label = document.createElement("span");
        label.className = "text-[10px] font-mono font-bold leading-tight truncate block";
        label.textContent = blk.name;

        const sub = document.createElement("span");
        sub.className = "text-[9px] font-mono opacity-80 leading-tight truncate block";
        sub.textContent = `${blk.mode.toUpperCase()} · ${blk.duration.toFixed(1)}s`;

        clip.append(label, sub);
        clip.addEventListener("click", (e) => {
          e.stopPropagation();
          ui.selectedBlockId = ui.selectedBlockId === blk.id ? null : blk.id;
          renderInspector();
          highlightActiveClips(timeline.currentFrame * DT);
        });

        lane.appendChild(clip);
      });

      row.append(head, lane);
      dawTracksEl.appendChild(row);
    });

    renderInspector();
    highlightActiveClips(timeline.currentFrame * DT);
  }

  function renderInspector() {
    if (!ui.selectedBlockId) {
      inspectorEl.classList.add("hidden");
      return;
    }
    const found = daw.findBlock(ui.selectedBlockId);
    if (!found) {
      ui.selectedBlockId = null;
      inspectorEl.classList.add("hidden");
      return;
    }

    const { track, block } = found;
    inspectorEl.classList.remove("hidden");
    inspName.textContent = `${block.name} [${block.mode.toUpperCase()}]`;
    inspMeta.textContent = `${track.name} · start ${block.start.toFixed(2)}s · dur ${block.duration.toFixed(2)}s`;
    inspToggle.textContent = block.enabled ? "ON" : "MUTED";
    inspToggle.className = block.enabled
      ? "px-2.5 py-1 rounded text-xs font-mono font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]"
      : "px-2.5 py-1 rounded text-xs font-mono font-medium bg-[#E53524] text-white";
  }

  function mutateSelectedBlock(mutator) {
    if (!ui.selectedBlockId) return;
    const found = daw.findBlock(ui.selectedBlockId);
    if (!found) return;
    mutator(found.track, found.block);
    renderDawTracks();
    invalidateAndRerender();
  }

  inspJump.addEventListener("click", () => {
    const found = daw.findBlock(ui.selectedBlockId);
    if (!found) return;
    ui.floatFrame = Math.round(found.block.start * FPS);
    renderAtFrame(ui.floatFrame);
  });

  inspStartMinus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.start = Math.max(0, +(b.start - 0.5).toFixed(2));
    })
  );
  inspStartPlus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.start = Math.min(daw.duration - 0.5, +(b.start + 0.5).toFixed(2));
    })
  );
  inspDurMinus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.duration = Math.max(0.5, +(b.duration - 0.5).toFixed(2));
    })
  );
  inspDurPlus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.duration = Math.min(daw.duration - b.start, +(b.duration + 0.5).toFixed(2));
    })
  );
  inspToggle.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.enabled = !b.enabled;
    })
  );
  inspDelete.addEventListener("click", () =>
    mutateSelectedBlock((track, b) => {
      track.blocks = track.blocks.filter((x) => x.id !== b.id);
      ui.selectedBlockId = null;
    })
  );

  // Quick "+ ADD BLOCK" buttons (drops new block at current playhead t!)
  function renderQuickAdd() {
    quickAddRow.innerHTML = "";
    QUICK_BLOCK_PRESETS.forEach((preset) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "px-2.5 py-1.5 rounded text-xs font-mono font-medium shrink-0 bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)]";
      btn.textContent = preset.label;
      btn.addEventListener("click", () => {
        const currT = +(Math.floor(ui.floatFrame) * DT).toFixed(2);
        const start = Math.min(daw.duration - 0.5, Math.round(currT * 2) / 2);
        const dur = Math.min(preset.duration, +(daw.duration - start).toFixed(2));

        // Pick matching track by mode
        const targetTrack =
          daw.tracks.find((tr) => tr.role.toLowerCase() === preset.mode) ||
          daw.tracks[daw.tracks.length - 1];

        const id = `user-blk-${ui.nextBlockSeq++}`;
        targetTrack.blocks.push({
          id,
          name: `${preset.key.toUpperCase()} #${ui.nextBlockSeq - 1}`,
          start,
          duration: dur,
          mode: preset.mode,
          color: preset.color,
          enabled: true,
          sticky: false,
          params: {},
          fn: preset.build(),
        });

        ui.selectedBlockId = id;
        renderDawTracks();
        invalidateAndRerender();
      });
      quickAddRow.appendChild(btn);
    });
  }

  // --- Touch & Pointer Scrubbing Directly on DAW Ruler OR Track Lanes ---
  function scrubFromClientX(clientX) {
    const rect = dawTimelineCol.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    ui.floatFrame = Math.round(frac * timeline.totalFrames);
    renderAtFrame(ui.floatFrame);
  }

  function bindScrubTarget(el, requireLane) {
    el.addEventListener("pointerdown", (e) => {
      if (e.target.closest("[data-block-id]") || e.target.closest("button")) return;
      if (requireLane && !e.target.closest("[data-track-lane]")) return;
      ui.isScrubbing = true;
      el.setPointerCapture(e.pointerId);
      scrubFromClientX(e.clientX);
    });
    el.addEventListener("pointermove", (e) => {
      if (!ui.isScrubbing) return;
      scrubFromClientX(e.clientX);
    });
    const end = () => { ui.isScrubbing = false; };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  bindScrubTarget(dawTimelineCol, false);
  bindScrubTarget(dawTracksEl, true);

  // --- Stage Resize & Transport ---
  function resize() {
    const rect = stageWrap.getBoundingClientRect();
    const maxW = Math.max(240, rect.width - 16);
    const [aw, ah] = ui.aspect.split(":").map(Number);
    const ratio = aw / ah;

    let cssW = maxW;
    let cssH = cssW / ratio;
    const maxH =
      ui.aspect === "9:16"
        ? Math.min(window.innerHeight * 0.56, 480)
        : Math.min(window.innerHeight * 0.48, 420);

    if (cssH > maxH) {
      cssH = maxH;
      cssW = cssH * ratio;
    }

    cssW = Math.floor(cssW);
    cssH = Math.floor(cssH);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    ui.cssW = cssW;
    ui.cssH = cssH;
    ui.dpr = dpr;

    stageBox.style.width = `${cssW}px`;
    stageBox.style.height = `${cssH}px`;

    canvas2d.style.width = `${cssW}px`;
    canvas2d.style.height = `${cssH}px`;
    canvas2d.width = Math.floor(cssW * dpr);
    canvas2d.height = Math.floor(cssH * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

    canvas3d.style.width = `${cssW}px`;
    canvas3d.style.height = `${cssH}px`;

    stage3d.resize(cssW, cssH, dpr);
    timeline.resize(cssW, cssH, dpr);
    applyStageBg();
    renderAtFrame(Math.round(ui.floatFrame));
  }

  function refreshButtons() {
    playBtn.textContent = ui.isPlaying ? "PAUSE" : "PLAY";
    themeBtn.textContent = getTheme().name;

    speedBtns.forEach((b) => {
      const active = Number(b.dataset.speed) === ui.speed;
      b.className = active
        ? "px-2 py-1 rounded text-xs font-mono font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]"
        : "px-2 py-1 rounded text-xs font-mono font-medium bg-[var(--secondary)] text-[var(--secondary-foreground)]";
    });

    aspectBtns.forEach((b) => {
      const active = b.dataset.aspect === ui.aspect;
      b.className = active
        ? "px-2 py-1 rounded text-xs font-mono font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]"
        : "px-2 py-1 rounded text-xs font-mono font-medium bg-[var(--secondary)] text-[var(--secondary-foreground)]";
    });
  }

  playBtn.addEventListener("click", () => {
    ui.isPlaying = !ui.isPlaying;
    refreshButtons();
  });

  prevBtn.addEventListener("click", () => {
    ui.isPlaying = false;
    ui.floatFrame = Math.max(0, Math.round(ui.floatFrame) - 1);
    refreshButtons();
    renderAtFrame(ui.floatFrame);
  });

  nextBtn.addEventListener("click", () => {
    ui.isPlaying = false;
    ui.floatFrame = Math.min(timeline.totalFrames, Math.round(ui.floatFrame) + 1);
    refreshButtons();
    renderAtFrame(ui.floatFrame);
  });

  resetBtn.addEventListener("click", () => {
    ui.floatFrame = 0;
    renderAtFrame(0);
  });

  speedBtns.forEach((b) => {
    b.addEventListener("click", () => {
      ui.speed = Number(b.dataset.speed);
      refreshButtons();
    });
  });

  aspectBtns.forEach((b) => {
    b.addEventListener("click", () => {
      ui.aspect = b.dataset.aspect;
      refreshButtons();
      resize();
    });
  });

  themeBtn.addEventListener("click", () => {
    ui.themeId = ui.themeId === "paper" ? "dark" : "paper";
    applyStageBg();
    refreshButtons();
    invalidateAndRerender();
  });

  fsBtn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (stageBox.requestFullscreen) stageBox.requestFullscreen().catch(() => {});
  });

  window.addEventListener("resize", resize);

  // Verification / Export hook
  window.__DAW_SEEK__ = (tSec) => {
    ui.manualMode = true;
    ui.floatFrame = Math.round(tSec * FPS);
    renderAtFrame(ui.floatFrame);
    return {
      frame: timeline.currentFrame,
      t: +(timeline.currentFrame * DT).toFixed(3),
      cacheCount: timeline.cacheCount,
      lastSeekSteps: timeline.lastSeekSteps,
      activeBlocks: daw.getActiveBlocks(timeline.currentFrame).map((x) => x.block.id),
      webgl: stage3d.available,
    };
  };

  window.__DAW_ENGINE__ = daw;

  let lastMs = performance.now();
  let fpsFrames = 0;
  let fpsTimer = lastMs;

  function tick(now) {
    const dtSec = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
    lastMs = now;

    if (!ui.manualMode && ui.isPlaying && !ui.isScrubbing) {
      ui.floatFrame = (ui.floatFrame + dtSec * FPS * ui.speed) % (timeline.totalFrames + 1);
      renderAtFrame(Math.floor(ui.floatFrame));
    }

    fpsFrames++;
    if (now - fpsTimer >= 600) {
      fpsBadge.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsTimer))} FPS`;
      fpsFrames = 0;
      fpsTimer = now;
    }

    requestAnimationFrame(tick);
  }

  renderDawRuler();
  renderDawTracks();
  renderQuickAdd();
  refreshButtons();
  resize();
  requestAnimationFrame(tick);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDawStudio);
} else {
  initDawStudio();
}

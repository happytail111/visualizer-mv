// Minimal 2-Layer Studio Runtime (Three.js 3D + Persistent 2D Accumulation + Crisp 2D HUD)
import { AccumulationTimeline, FPS, DT } from "./engine/timeline.js";
import { createDrawer } from "./engine/p5lite.js";
import { Stage3D } from "./engine/stage3d.js";
import {
  SKETCH_META,
  THEMES,
  initState,
  stepAccumulation,
  setup3D,
  render3D,
  renderOverlay,
} from "./sketch.js";

function initStudio() {
  const stageWrap = document.getElementById("stage-wrap");
  const stageBox = document.getElementById("stage-box");
  const canvas3d = document.getElementById("canvas-3d");
  const canvas2d = document.getElementById("canvas-2d");
  const ctx2d = canvas2d.getContext("2d");

  const playBtn = document.getElementById("play-btn");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  const resetBtn = document.getElementById("reset-btn");
  const seekBar = document.getElementById("seek-bar");
  const timeLabel = document.getElementById("time-label");
  const cacheLabel = document.getElementById("cache-label");
  const fpsBadge = document.getElementById("fps-badge");
  const fsBtn = document.getElementById("fs-btn");
  const speedBtns = document.querySelectorAll("[data-speed]");
  const aspectBtns = document.querySelectorAll("[data-aspect]");
  const themeBtn = document.getElementById("theme-btn");
  const toggle3d = document.getElementById("toggle-3d");
  const toggleAcc = document.getElementById("toggle-acc");
  const toggleHud = document.getElementById("toggle-hud");

  const ui = {
    isPlaying: true,
    speed: 1.0,
    aspect: "16:9",
    themeId: "paper",
    show3d: true,
    showAcc: true,
    showHud: true,
    isScrubbing: false,
    cssW: 360,
    cssH: 202,
    dpr: 1,
    floatFrame: 0,
    manualMode: false,
  };

  function getTheme() {
    return THEMES[ui.themeId] || THEMES.paper;
  }

  // Three.js 3D Stage (Layer 1)
  const stage3d = new Stage3D(canvas3d);
  const rig3d = setup3D(stage3d);

  // Deterministic Snapshot-Cached 2D Accumulation Timeline (Layer 2A)
  const timeline = new AccumulationTimeline({
    duration: SKETCH_META.duration,
    snapshotInterval: FPS, // 1.0s checkpoints
    seed: SKETCH_META.seed,
    initState,
    step(accCtx, w, h, state, t, dt, frame, rng) {
      const g = createDrawer(accCtx, w, h);
      stepAccumulation(g, state, t, dt, frame, rng, getTheme());
    },
  });

  seekBar.min = "0";
  seekBar.max = String(timeline.totalFrames);
  seekBar.value = "0";

  function applyStageBg() {
    stageBox.style.backgroundColor = getTheme().bg;
  }

  function resize() {
    const rect = stageWrap.getBoundingClientRect();
    const maxW = Math.max(240, rect.width - 16);
    const [aw, ah] = ui.aspect.split(":").map(Number);
    const ratio = aw / ah;

    let cssW = maxW;
    let cssH = cssW / ratio;
    const maxH =
      ui.aspect === "9:16"
        ? Math.min(window.innerHeight * 0.62, 540)
        : Math.min(window.innerHeight * 0.56, 480);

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

  function renderAtFrame(targetFrame) {
    const theme = getTheme();
    const { frame, t, state } = timeline.seekToFrame(targetFrame);

    // Layer 1: Three.js 3D
    canvas3d.style.visibility = ui.show3d ? "visible" : "hidden";
    if (ui.show3d) {
      render3D(stage3d, rig3d, state, t, theme);
    }

    // Layer 2: Composite persistent 2D Accumulation buffer + fresh 2D Overlay
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, canvas2d.width, canvas2d.height);

    if (ui.showAcc) {
      ctx2d.drawImage(timeline.accCanvas, 0, 0);
    }

    ctx2d.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    const gOverlay = createDrawer(ctx2d, ui.cssW, ui.cssH);
    renderOverlay(gOverlay, state, t, { frame, showHud: ui.showHud }, theme);

    // Sync UI readouts
    if (!ui.isScrubbing) {
      seekBar.value = String(frame);
    }
    timeLabel.textContent = `t = ${t.toFixed(2)}s / ${SKETCH_META.duration.toFixed(2)}s  (F${String(frame).padStart(3, "0")})`;
    cacheLabel.textContent = `SNAP ${timeline.cacheCount} · +${timeline.lastSeekSteps}f`;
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

    const styleToggle = (btn, on) => {
      btn.className = on
        ? "px-2.5 py-1 rounded text-xs font-mono font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]"
        : "px-2.5 py-1 rounded text-xs font-mono font-medium bg-[var(--secondary)] text-[var(--secondary-foreground)] opacity-60";
    };
    styleToggle(toggle3d, ui.show3d);
    styleToggle(toggleAcc, ui.showAcc);
    styleToggle(toggleHud, ui.showHud);
  }

  // Event bindings
  playBtn.addEventListener("click", () => {
    ui.isPlaying = !ui.isPlaying;
    refreshButtons();
  });

  prevBtn.addEventListener("click", () => {
    ui.isPlaying = false;
    ui.floatFrame = Math.max(0, Math.round(ui.floatFrame) - 1);
    refreshButtons();
    renderAtFrame(Math.round(ui.floatFrame));
  });

  nextBtn.addEventListener("click", () => {
    ui.isPlaying = false;
    ui.floatFrame = Math.min(timeline.totalFrames, Math.round(ui.floatFrame) + 1);
    refreshButtons();
    renderAtFrame(Math.round(ui.floatFrame));
  });

  resetBtn.addEventListener("click", () => {
    ui.floatFrame = 0;
    renderAtFrame(0);
  });

  seekBar.addEventListener("input", () => {
    ui.isScrubbing = true;
    ui.floatFrame = Number(seekBar.value);
    renderAtFrame(Math.round(ui.floatFrame));
  });

  seekBar.addEventListener("change", () => {
    ui.isScrubbing = false;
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
    // Rebuild accumulation strokes in new theme ink cleanly up to current frame
    const f = Math.round(ui.floatFrame);
    timeline.resetCache();
    renderAtFrame(f);
  });

  toggle3d.addEventListener("click", () => {
    ui.show3d = !ui.show3d;
    refreshButtons();
    renderAtFrame(Math.round(ui.floatFrame));
  });

  toggleAcc.addEventListener("click", () => {
    ui.showAcc = !ui.showAcc;
    refreshButtons();
    renderAtFrame(Math.round(ui.floatFrame));
  });

  toggleHud.addEventListener("click", () => {
    ui.showHud = !ui.showHud;
    refreshButtons();
    renderAtFrame(Math.round(ui.floatFrame));
  });

  fsBtn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (stageBox.requestFullscreen) stageBox.requestFullscreen().catch(() => {});
  });

  window.addEventListener("resize", resize);

  // Deterministic external API for automated verification & offline MP4 export
  window.__MV_SEEK_TIME__ = (tSec) => {
    ui.manualMode = true;
    ui.floatFrame = Math.round(tSec * FPS);
    renderAtFrame(ui.floatFrame);
    return {
      frame: timeline.currentFrame,
      t: timeline.currentFrame * DT,
      stamps: timeline.simState.stamps.length,
      cacheCount: timeline.cacheCount,
      lastSeekSteps: timeline.lastSeekSteps,
      webgl: stage3d.available,
    };
  };

  // Real-time playback loop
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

  refreshButtons();
  resize();
  requestAnimationFrame(tick);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initStudio);
} else {
  initStudio();
}

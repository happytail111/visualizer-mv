// Silent Graphic Motion MV Controller — Hajime Tsunoda-inspired Studio
import { MV_CONFIG } from "./config.js";
import { RhythmClock } from "./rhythm.js";
import { SCENES } from "./scenes/index.js";

export function initStudio() {
  const canvas = document.getElementById("mv-canvas");
  const stageWrap = document.getElementById("stage-wrap");
  const ctx = canvas.getContext("2d");

  const playBtn = document.getElementById("play-btn");
  const resetBtn = document.getElementById("reset-btn");
  const seekBar = document.getElementById("seek-bar");
  const timeReadout = document.getElementById("time-readout");
  const sceneStrip = document.getElementById("scene-strip");
  const paletteStrip = document.getElementById("palette-strip");
  const patternStrip = document.getElementById("pattern-strip");
  const aspectBtns = document.querySelectorAll("[data-aspect]");
  const bpmSlider = document.getElementById("bpm-slider");
  const bpmVal = document.getElementById("bpm-val");
  const densitySlider = document.getElementById("density-slider");
  const densityVal = document.getElementById("density-val");
  const titleInput = document.getElementById("title-input");
  const quantizeToggle = document.getElementById("quantize-toggle");
  const invertToggle = document.getElementById("invert-toggle");
  const hudToggle = document.getElementById("hud-toggle");
  const paramToggle = document.getElementById("param-toggle");
  const paramPanel = document.getElementById("param-panel");
  const fsBtn = document.getElementById("fs-btn");
  const fpsBadge = document.getElementById("fps-badge");

  const ledK = document.getElementById("led-k");
  const ledS = document.getElementById("led-s");
  const ledH = document.getElementById("led-h");
  const ledP = document.getElementById("led-p");

  const clock = new RhythmClock(MV_CONFIG.bpm, MV_CONFIG.totalBars);

  const state = {
    sceneId: MV_CONFIG.defaultScene,
    paletteId: MV_CONFIG.defaultPalette,
    patternId: MV_CONFIG.defaultPattern,
    aspect: MV_CONFIG.defaultAspect,
    density: 0.55,
    quantize: false,
    polarityFlash: true,
    showHud: true,
    title: MV_CONFIG.title,
    isSeeking: false,
    manualFrameMode: false,
    cssW: 320,
    cssH: 180,
  };

  function getScene() {
    return SCENES.find((s) => s.id === state.sceneId) || SCENES[0];
  }

  function getPalette() {
    return MV_CONFIG.palettes[state.paletteId] || MV_CONFIG.palettes.paper;
  }

  function getPattern() {
    return MV_CONFIG.patterns[state.patternId] || MV_CONFIG.patterns.hyperpop;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function resizeCanvas() {
    const rect = stageWrap.getBoundingClientRect();
    const maxW = Math.max(240, rect.width - 16);
    const [aw, ah] = state.aspect.split(":").map(Number);
    const ratio = aw / ah;

    let cssW = maxW;
    let cssH = cssW / ratio;
    const maxH =
      state.aspect === "9:16"
        ? Math.min(window.innerHeight * 0.62, 540)
        : Math.min(window.innerHeight * 0.56, 480);

    if (cssH > maxH) {
      cssH = maxH;
      cssW = cssH * ratio;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${Math.floor(cssW)}px`;
    canvas.style.height = `${Math.floor(cssH)}px`;
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.cssW = Math.floor(cssW);
    state.cssH = Math.floor(cssH);
  }

  function renderChips() {
    sceneStrip.innerHTML = "";
    SCENES.forEach((sc) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = sc.id === state.sceneId;
      btn.className = active
        ? "px-3 py-1.5 rounded text-xs font-mono font-semibold shrink-0 bg-[var(--primary)] text-[var(--primary-foreground)] transition"
        : "px-3 py-1.5 rounded text-xs font-mono font-medium shrink-0 bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-85 transition";
      btn.textContent = sc.name;
      btn.addEventListener("click", () => {
        state.sceneId = sc.id;
        renderChips();
      });
      sceneStrip.appendChild(btn);
    });

    paletteStrip.innerHTML = "";
    Object.entries(MV_CONFIG.palettes).forEach(([id, pal]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = id === state.paletteId;
      btn.className = active
        ? "flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-mono font-semibold shrink-0 border-2 border-[var(--primary)] bg-[var(--card)] text-[var(--foreground)]"
        : "flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-mono font-medium shrink-0 border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]";
      const swatch = document.createElement("span");
      swatch.className = "w-3 h-3 rounded-sm inline-block border border-black/20";
      swatch.style.background = `linear-gradient(135deg, ${pal.bg} 50%, ${pal.accent1} 50%)`;
      btn.appendChild(swatch);
      btn.appendChild(document.createTextNode(pal.name));
      btn.addEventListener("click", () => {
        state.paletteId = id;
        renderChips();
      });
      paletteStrip.appendChild(btn);
    });

    patternStrip.innerHTML = "";
    Object.entries(MV_CONFIG.patterns).forEach(([id, pat]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = id === state.patternId;
      btn.className = active
        ? "px-2.5 py-1 rounded text-xs font-mono font-semibold shrink-0 bg-[var(--primary)] text-[var(--primary-foreground)]"
        : "px-2.5 py-1 rounded text-xs font-mono font-medium shrink-0 bg-[var(--secondary)] text-[var(--secondary-foreground)]";
      btn.textContent = pat.name;
      btn.addEventListener("click", () => {
        state.patternId = id;
        renderChips();
      });
      patternStrip.appendChild(btn);
    });
  }

  function updateAspectButtons() {
    aspectBtns.forEach((btn) => {
      const active = btn.dataset.aspect === state.aspect;
      btn.className = active
        ? "px-2 py-1 rounded text-xs font-mono font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]"
        : "px-2 py-1 rounded text-xs font-mono font-medium bg-[var(--secondary)] text-[var(--secondary-foreground)]";
    });
  }

  function updatePlayBtn() {
    playBtn.textContent = clock.isPlaying ? "PAUSE" : "PLAY";
  }

  playBtn.addEventListener("click", () => {
    clock.toggle();
    updatePlayBtn();
  });

  resetBtn.addEventListener("click", () => {
    clock.reset();
  });

  seekBar.addEventListener("input", () => {
    state.isSeeking = true;
    const t = (Number(seekBar.value) / 1000) * clock.duration;
    clock.seek(t);
  });

  seekBar.addEventListener("change", () => {
    state.isSeeking = false;
  });

  aspectBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aspect = btn.dataset.aspect;
      updateAspectButtons();
      resizeCanvas();
    });
  });

  bpmSlider.value = String(MV_CONFIG.bpm);
  bpmVal.textContent = `${MV_CONFIG.bpm} BPM`;
  bpmSlider.addEventListener("input", () => {
    const v = Number(bpmSlider.value);
    clock.setBpm(v);
    bpmVal.textContent = `${v} BPM`;
  });

  densitySlider.value = String(state.density);
  densityVal.textContent = state.density.toFixed(2);
  densitySlider.addEventListener("input", () => {
    state.density = Number(densitySlider.value);
    densityVal.textContent = state.density.toFixed(2);
  });

  titleInput.value = state.title;
  titleInput.addEventListener("input", () => {
    state.title = titleInput.value;
  });

  quantizeToggle.checked = state.quantize;
  quantizeToggle.addEventListener("change", () => {
    state.quantize = quantizeToggle.checked;
  });

  invertToggle.checked = state.polarityFlash;
  invertToggle.addEventListener("change", () => {
    state.polarityFlash = invertToggle.checked;
  });

  hudToggle.checked = state.showHud;
  hudToggle.addEventListener("change", () => {
    state.showHud = hudToggle.checked;
  });

  paramToggle.addEventListener("click", () => {
    const hidden = paramPanel.classList.toggle("hidden");
    paramToggle.setAttribute("aria-expanded", String(!hidden));
  });

  fsBtn.addEventListener("click", () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (stageWrap.requestFullscreen) {
      stageWrap.requestFullscreen().catch(() => {});
    }
  });

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("themechange", resizeCanvas);

  // Deterministic frame-rendering hook for offline MP4 export
  window.__MV_RENDER_FRAME__ = (timeSec) => {
    state.manualFrameMode = true;
    const snap = clock.sample(timeSec, getPattern(), state.quantize);
    getScene().draw(ctx, state.cssW, state.cssH, snap, getPalette(), state);
  };

  window.__MV_SET_STATE__ = (patch) => {
    Object.assign(state, patch);
    if (patch.bpm) clock.setBpm(patch.bpm);
    renderChips();
    updateAspectButtons();
    resizeCanvas();
  };

  let frames = 0;
  let lastFpsMs = performance.now();

  function tick(now) {
    if (!state.manualFrameMode) {
      clock.advance(now);
      const snap = clock.sample(clock.time, getPattern(), state.quantize);
      getScene().draw(ctx, state.cssW, state.cssH, snap, getPalette(), state);

      // Update silent 4-channel rhythm LED bars (K / S / H / P)
      ledK.style.opacity = String(0.2 + snap.kick * 0.8);
      ledS.style.opacity = String(0.2 + snap.snare * 0.8);
      ledH.style.opacity = String(0.2 + snap.hat * 0.8);
      ledP.style.opacity = String(0.2 + snap.perc * 0.8);

      if (!state.isSeeking) {
        const pct = clock.duration > 0 ? Math.floor((clock.time / clock.duration) * 1000) : 0;
        seekBar.value = String(Math.min(1000, Math.max(0, pct)));
      }
      timeReadout.textContent = `B${String(snap.bar + 1).padStart(2, "0")}.${snap.beat + 1} / ${formatTime(clock.time)}`;

      frames++;
      if (now - lastFpsMs >= 600) {
        const fps = Math.round((frames * 1000) / (now - lastFpsMs));
        fpsBadge.textContent = `${fps} FPS`;
        frames = 0;
        lastFpsMs = now;
      }
    }
    requestAnimationFrame(tick);
  }

  renderChips();
  updateAspectButtons();
  updatePlayBtn();
  resizeCanvas();
  requestAnimationFrame(tick);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initStudio);
} else {
  initStudio();
}

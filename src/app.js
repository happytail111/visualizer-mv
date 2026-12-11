// Main Visualizer MV Studio Controller
import { MV_CONFIG } from "./config.js";
import { AudioEngine } from "./audio.js";
import { SCENES } from "./scenes/index.js";

export function initStudio() {
  const canvas = document.getElementById("mv-canvas");
  const stageWrap = document.getElementById("stage-wrap");
  const ctx = canvas.getContext("2d");

  const playBtn = document.getElementById("play-btn");
  const playLabel = document.getElementById("play-label");
  const fileInput = document.getElementById("audio-file");
  const demoBtn = document.getElementById("demo-btn");
  const trackLabel = document.getElementById("track-label");
  const seekBar = document.getElementById("seek-bar");
  const timeReadout = document.getElementById("time-readout");
  const sceneStrip = document.getElementById("scene-strip");
  const paletteStrip = document.getElementById("palette-strip");
  const aspectBtns = document.querySelectorAll("[data-aspect]");
  const sensSlider = document.getElementById("sens-slider");
  const sensVal = document.getElementById("sens-val");
  const titleInput = document.getElementById("title-input");
  const overlayToggle = document.getElementById("overlay-toggle");
  const settingsToggle = document.getElementById("settings-toggle");
  const settingsPanel = document.getElementById("settings-panel");
  const fsBtn = document.getElementById("fs-btn");
  const fpsBadge = document.getElementById("fps-badge");
  const meterBass = document.getElementById("meter-bass");
  const meterMid = document.getElementById("meter-mid");
  const meterHigh = document.getElementById("meter-high");

  const audio = new AudioEngine(MV_CONFIG.bpm);

  const state = {
    sceneId: MV_CONFIG.defaultScene,
    paletteId: "cyber",
    aspect: MV_CONFIG.defaultAspect,
    sensitivity: 1.1,
    title: MV_CONFIG.title,
    lyrics: MV_CONFIG.lyrics,
    showOverlay: true,
    isSeeking: false,
    manualFrameMode: false,
  };

  function getScene() {
    return SCENES.find((s) => s.id === state.sceneId) || SCENES[0];
  }

  function getPalette() {
    return MV_CONFIG.palettes[state.paletteId] || MV_CONFIG.palettes.cyber;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  // Aspect ratio sizing
  function resizeCanvas() {
    const rect = stageWrap.getBoundingClientRect();
    const maxW = Math.max(240, rect.width - 16);
    const [aw, ah] = state.aspect.split(":").map(Number);
    const ratio = aw / ah;

    let cssW = maxW;
    let cssH = cssW / ratio;
    const maxH = state.aspect === "9:16" ? Math.min(window.innerHeight * 0.62, 540) : Math.min(window.innerHeight * 0.56, 480);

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

  // Render scene selector chips
  function renderChips() {
    sceneStrip.innerHTML = "";
    SCENES.forEach((sc) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = sc.id === state.sceneId;
      btn.className = active
        ? "px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 bg-[var(--primary)] text-[var(--primary-foreground)] transition"
        : "px-3 py-1.5 rounded-full text-xs font-medium shrink-0 bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-85 transition";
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
        ? "flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold shrink-0 border-2 border-[var(--primary)] bg-[var(--card)] text-[var(--foreground)]"
        : "flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium shrink-0 border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]";
      const dot = document.createElement("span");
      dot.className = "w-2.5 h-2.5 rounded-full inline-block";
      dot.style.background = `linear-gradient(135deg, ${pal.primary}, ${pal.secondary})`;
      btn.appendChild(dot);
      btn.appendChild(document.createTextNode(pal.name));
      btn.addEventListener("click", () => {
        state.paletteId = id;
        renderChips();
      });
      paletteStrip.appendChild(btn);
    });
  }

  function updateAspectButtons() {
    aspectBtns.forEach((btn) => {
      const active = btn.dataset.aspect === state.aspect;
      btn.className = active
        ? "px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]"
        : "px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--secondary)] text-[var(--secondary-foreground)]";
    });
  }

  function updatePlayButton() {
    playLabel.textContent = audio.isPlaying ? "Pause" : "Play";
    playBtn.setAttribute("aria-pressed", String(audio.isPlaying));
  }

  // Event bindings
  playBtn.addEventListener("click", async () => {
    if (audio.isPlaying) {
      audio.pause();
    } else {
      await audio.play();
    }
    updatePlayButton();
  });

  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    trackLabel.textContent = file.name;
    await audio.loadFile(file);
    updatePlayButton();
  });

  demoBtn.addEventListener("click", async () => {
    audio.useDemoTrack();
    trackLabel.textContent = `Demo Synth (${MV_CONFIG.bpm} BPM)`;
    await audio.play();
    updatePlayButton();
  });

  seekBar.addEventListener("input", () => {
    state.isSeeking = true;
    const t = (Number(seekBar.value) / 1000) * (audio.duration || 60);
    timeReadout.textContent = `${formatTime(t)} / ${formatTime(audio.duration)}`;
  });

  seekBar.addEventListener("change", () => {
    const t = (Number(seekBar.value) / 1000) * (audio.duration || 60);
    audio.seek(t);
    state.isSeeking = false;
  });

  aspectBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.aspect = btn.dataset.aspect;
      updateAspectButtons();
      resizeCanvas();
    });
  });

  sensSlider.addEventListener("input", () => {
    state.sensitivity = Number(sensSlider.value);
    sensVal.textContent = `${state.sensitivity.toFixed(1)}x`;
  });

  titleInput.value = state.title;
  titleInput.addEventListener("input", () => {
    state.title = titleInput.value;
  });

  overlayToggle.checked = state.showOverlay;
  overlayToggle.addEventListener("change", () => {
    state.showOverlay = overlayToggle.checked;
  });

  settingsToggle.addEventListener("click", () => {
    const hidden = settingsPanel.classList.toggle("hidden");
    settingsToggle.setAttribute("aria-expanded", String(!hidden));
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

  // Deterministic frame rendering hook for offline Playwright/ffmpeg MP4 export
  window.__MV_RENDER_FRAME__ = (timeSec, customAudio) => {
    state.manualFrameMode = true;
    const snap = customAudio || audio.sample(timeSec * 1000, state.sensitivity);
    snap.time = timeSec;
    snap.isSimulated = false;
    getScene().draw(ctx, state.cssW, state.cssH, snap, getPalette(), state);
  };

  window.__MV_SET_STATE__ = (patch) => {
    Object.assign(state, patch);
    renderChips();
    updateAspectButtons();
    resizeCanvas();
  };

  // Main animation loop
  let frames = 0;
  let lastFpsMs = performance.now();

  function tick(now) {
    if (!state.manualFrameMode) {
      const snap = audio.sample(now, state.sensitivity);
      getScene().draw(ctx, state.cssW, state.cssH, snap, getPalette(), state);

      // Update compact level meters
      meterBass.style.width = `${Math.round(snap.bass * 100)}%`;
      meterMid.style.width = `${Math.round(snap.mid * 100)}%`;
      meterHigh.style.width = `${Math.round(snap.high * 100)}%`;

      if (!state.isSeeking) {
        const pct = audio.duration > 0 ? Math.floor((audio.currentTime / audio.duration) * 1000) : 0;
        seekBar.value = String(Math.min(1000, Math.max(0, pct)));
        timeReadout.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
      }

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
  resizeCanvas();
  requestAnimationFrame(tick);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initStudio);
} else {
  initStudio();
}

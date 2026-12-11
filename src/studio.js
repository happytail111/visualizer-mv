// Minimal Light-Mode DAW MV Runtime
// Pure canvas stage (Three.js 3D + Snapshot-Cached 2D Accumulation + Live 2D)
// Transport: Play/Pause + BPM · Interactive Multi-Track DAW Timeline

import { AccumulationTimeline, FPS, DT } from "./engine/timeline.js";
import { Stage3D } from "./engine/stage3d.js";
import { DawEngine, ThreeBlockRegistry } from "./engine/daw.js";
import { createProject } from "./project.js";
import { THIN_FILM_PARAMS, THIN_FILM_DEFAULTS } from "./blocks/thinFilmOrb.js";

function initDawStudio() {
  const stageWrap = document.getElementById("stage-wrap");
  const stageBox = document.getElementById("stage-box");
  const canvas3d = document.getElementById("canvas-3d");
  const canvas2d = document.getElementById("canvas-2d");
  const ctx2d = canvas2d.getContext("2d");

  const playBtn = document.getElementById("play-btn");
  const bpmMinus = document.getElementById("bpm-minus");
  const bpmInput = document.getElementById("bpm-input");
  const bpmPlus = document.getElementById("bpm-plus");
  const timeLabel = document.getElementById("time-label");

  const fsBtn = document.getElementById("fs-btn");
  const fsControls = document.getElementById("fs-controls");
  const fsPlayBtn = document.getElementById("fs-play-btn");
  const fsResetBtn = document.getElementById("fs-reset-btn");
  const fsTimeLabel = document.getElementById("fs-time-label");
  const fsExitBtn = document.getElementById("fs-exit-btn");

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

  const project = createProject();
  const daw = new DawEngine(project);

  const ui = {
    isPlaying: false, // Opens cleanly paused at t=0.00s like a fresh DAW project
    isFullscreen: false,
    fsHudTimer: null,
    selectedBlockId: null,
    isScrubbing: false,
    cssW: 360,
    cssH: 202,
    dpr: 1,
    floatFrame: 0,
    manualMode: false,
  };

  // Layer 1: Three.js 3D Stage
  const stage3d = new Stage3D(canvas3d);
  const threeRegistry = new ThreeBlockRegistry(stage3d);

  // Layer 2A: Deterministic Snapshot-Cached 2D Accumulation Timeline
  const timeline = new AccumulationTimeline({
    duration: daw.duration,
    snapshotInterval: FPS,
    seed: daw.seed,
    initState: () => daw.createInitialState(),
    step(accCtx, w, h, simState, t, dt, frame, rng) {
      daw.runAccumulationStep(accCtx, w, h, simState, t, dt, frame, rng);
    },
  });

  stageBox.style.backgroundColor = daw.background;

  function renderAtFrame(rawFrame) {
    const targetFrame = Math.max(0, Math.min(timeline.totalFrames, Math.floor(rawFrame)));
    const { frame, t, state } = timeline.seekToFrame(targetFrame);

    // 1) Three.js 3D active blocks
    daw.run3DFrame(stage3d, threeRegistry, state, frame);

    // 2) Composite Persistent 2D Accumulation + Live 2D/FX blocks (blank white when empty)
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, canvas2d.width, canvas2d.height);
    ctx2d.drawImage(timeline.accCanvas, 0, 0);

    ctx2d.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    daw.run2DFrame(ctx2d, ui.cssW, ui.cssH, state, frame);

    // 3) Sync Playhead & Time Readout
    const pct = daw.duration > 0 ? (t / daw.duration) * 100 : 0;
    dawPlayhead.style.left = `${Math.max(0, Math.min(100, pct))}%`;

    const beatTotal = daw.secToBeat(t);
    const bar = Math.floor(beatTotal / 4) + 1;
    const beatInBar = Math.floor(beatTotal % 4) + 1;
    const sixteenth = Math.floor((beatTotal % 1) * 4) + 1;
    const labelStr = `${t.toFixed(2)}s · ${bar}.${beatInBar}.${sixteenth}`;
    timeLabel.textContent = labelStr;
    if (fsTimeLabel) fsTimeLabel.textContent = labelStr;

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
          ? "2px solid #111114"
          : active
          ? "1px solid rgba(17,17,20,0.5)"
          : "none";
    });
  }

  function invalidateAndRerender() {
    const f = Math.round(ui.floatFrame);
    timeline.resetCache();
    renderAtFrame(f);
  }

  // --- BPM Handling (keeps playhead at same musical beat position) ---
  function applyBpm(nextVal) {
    const clamped = Math.max(40, Math.min(240, Math.round(Number(nextVal) || daw.bpm)));
    const prevBeat = daw.secToBeat(ui.floatFrame * DT);
    daw.setBpm(clamped);
    bpmInput.value = String(daw.bpm);
    timeline.setDuration(daw.duration);
    ui.floatFrame = Math.min(timeline.totalFrames, Math.round(daw.beatToSec(prevBeat) * FPS));
    renderDawTracks();
    renderAtFrame(ui.floatFrame);
  }

  bpmInput.value = String(daw.bpm);
  bpmInput.addEventListener("change", () => applyBpm(bpmInput.value));
  bpmMinus.addEventListener("click", () => applyBpm(daw.bpm - 2));
  bpmPlus.addEventListener("click", () => applyBpm(daw.bpm + 2));

  // --- DAW Ruler (Bar numbers across totalBeats) ---
  function renderDawRuler() {
    dawRuler.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));
    for (let i = 0; i <= bars; i++) {
      const tick = document.createElement("div");
      tick.className =
        "absolute top-0 bottom-0 border-l border-[#E4E4E0] pl-1 text-[10px] font-mono text-[#8A8A86] select-none pointer-events-none flex items-center";
      tick.style.left = `${(i / bars) * 100}%`;
      if (i < bars) tick.textContent = String(i + 1);
      dawRuler.appendChild(tick);
    }
  }

  // --- DAW Tracks ---
  function renderDawTracks() {
    dawTracksEl.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));

    daw.tracks.forEach((track) => {
      const audible = daw.isTrackAudible(track);
      const row = document.createElement("div");
      row.className = "flex items-stretch border-b border-[#E4E4E0] last:border-b-0";

      // Left Track Header
      const head = document.createElement("div");
      head.className =
        "w-20 sm:w-24 shrink-0 px-2 py-1.5 bg-[#FAFAF8] border-r border-[#E4E4E0] flex items-center justify-between gap-1";

      const title = document.createElement("span");
      title.className = "text-[11px] font-mono font-semibold text-[#111114] truncate";
      title.style.opacity = audible ? "1" : "0.35";
      title.textContent = track.name;

      const btnRow = document.createElement("div");
      btnRow.className = "flex items-center gap-0.5 shrink-0";

      const mBtn = document.createElement("button");
      mBtn.type = "button";
      mBtn.textContent = "M";
      mBtn.className = track.mute
        ? "w-5 h-5 rounded text-[10px] font-mono font-bold bg-[#E53524] text-white"
        : "w-5 h-5 rounded text-[10px] font-mono bg-[#EDEDEA] text-[#737370]";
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
        ? "w-5 h-5 rounded text-[10px] font-mono font-bold bg-[#111114] text-white"
        : "w-5 h-5 rounded text-[10px] font-mono bg-[#EDEDEA] text-[#737370]";
      sBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        track.solo = !track.solo;
        renderDawTracks();
        invalidateAndRerender();
      });

      btnRow.append(mBtn, sBtn);
      head.append(title, btnRow);

      // Right Track Lane
      const lane = document.createElement("div");
      lane.className = "relative flex-1 h-11 bg-white overflow-hidden touch-none cursor-ew-resize";
      lane.dataset.trackLane = "true";
      lane.style.opacity = audible ? "1" : "0.35";

      for (let i = 1; i < bars; i++) {
        const gl = document.createElement("div");
        gl.className = "absolute top-0 bottom-0 border-l border-[#F0F0EC] pointer-events-none";
        gl.style.left = `${(i / bars) * 100}%`;
        lane.appendChild(gl);
      }

      track.blocks.forEach((blk) => {
        const { startSec, durationSec, startBeat, durationBeats } = daw.getBlockTiming(blk);
        const clip = document.createElement("button");
        clip.type = "button";
        clip.dataset.blockId = blk.id;
        clip.dataset.start = String(startSec);
        clip.dataset.end = String(startSec + durationSec);

        const leftPct = (startBeat / daw.totalBeats) * 100;
        const widthPct = Math.max(2.5, (durationBeats / daw.totalBeats) * 100);
        clip.style.left = `${leftPct}%`;
        clip.style.width = `${widthPct}%`;
        clip.style.backgroundColor = blk.color || "#111114";
        clip.style.opacity = blk.enabled ? "0.92" : "0.25";

        clip.className =
          "absolute top-1 bottom-1 rounded px-1.5 text-left overflow-hidden flex flex-col justify-center text-white select-none cursor-pointer";

        const label = document.createElement("span");
        label.className = "text-[10px] font-mono font-bold leading-tight truncate block";
        label.textContent = blk.name;

        const sub = document.createElement("span");
        sub.className = "text-[9px] font-mono opacity-80 leading-tight truncate block";
        sub.textContent = `${blk.mode.toUpperCase()} · ${durationBeats}b`;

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
    const { startBeat, durationBeats } = daw.getBlockTiming(block);
    inspectorEl.classList.remove("hidden");
    inspName.textContent = `${block.name} [${block.mode.toUpperCase()}]`;
    inspMeta.textContent = `TR ${track.name} · start ${startBeat}b · len ${durationBeats}b`;
    inspToggle.textContent = block.enabled ? "ON" : "OFF";
    inspToggle.className = block.enabled
      ? "px-2.5 py-1 rounded text-xs font-mono font-semibold bg-[#111114] text-white"
      : "px-2.5 py-1 rounded text-xs font-mono font-medium bg-[#E53524] text-white";
  }

  function mutateSelectedBlock(mutator) {
    if (!ui.selectedBlockId) return;
    const found = daw.findBlock(ui.selectedBlockId);
    if (!found) return;
    const { startBeat, durationBeats } = daw.getBlockTiming(found.block);
    found.block.startBeat = startBeat;
    found.block.durationBeats = durationBeats;
    mutator(found.track, found.block);
    renderDawTracks();
    invalidateAndRerender();
  }

  inspJump.addEventListener("click", () => {
    const found = daw.findBlock(ui.selectedBlockId);
    if (!found) return;
    const { startSec } = daw.getBlockTiming(found.block);
    ui.floatFrame = Math.round(startSec * FPS);
    renderAtFrame(ui.floatFrame);
  });

  inspStartMinus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.startBeat = Math.max(0, b.startBeat - 1);
    })
  );
  inspStartPlus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.startBeat = Math.min(daw.totalBeats - 1, b.startBeat + 1);
    })
  );
  inspDurMinus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.durationBeats = Math.max(1, b.durationBeats - 1);
    })
  );
  inspDurPlus.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.durationBeats = Math.min(daw.totalBeats - b.startBeat, b.durationBeats + 1);
    })
  );
  inspToggle.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.enabled = !b.enabled;
    })
  );

  // --- Touch & Pointer Scrubbing on Ruler & Lanes ---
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
    const end = () => {
      ui.isScrubbing = false;
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  bindScrubTarget(dawTimelineCol, false);
  bindScrubTarget(dawTracksEl, true);

  // --- Resize (uses project.aspect from src/project.js) ---
  function resize() {
    const [aw, ah] = daw.aspect.split(":").map(Number);
    const ratio = aw / ah;

    let maxW;
    let maxH;
    if (ui.isFullscreen) {
      const vv = window.visualViewport;
      maxW = Math.max(240, vv ? vv.width : window.innerWidth);
      maxH = Math.max(160, vv ? vv.height : window.innerHeight);
    } else {
      const rect = stageWrap.getBoundingClientRect();
      maxW = Math.max(240, rect.width);
      maxH = Math.min(window.innerHeight * 0.38, 380);
    }

    let cssW = maxW;
    let cssH = cssW / ratio;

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
    renderAtFrame(Math.round(ui.floatFrame));
  }

  function updatePlayButton() {
    const label = ui.isPlaying ? "PAUSE" : "PLAY";
    playBtn.textContent = label;
    if (fsPlayBtn) fsPlayBtn.textContent = label;
  }

  function togglePlay() {
    ui.isPlaying = !ui.isPlaying;
    updatePlayButton();
    if (ui.isFullscreen) {
      if (ui.isPlaying) {
        scheduleFsHudHide();
      } else {
        showFsHud(false);
      }
    }
  }

  playBtn.addEventListener("click", togglePlay);

  // --- Fullscreen Mode (hybrid viewport overlay + native Fullscreen API for iOS/Android/Desktop) ---
  function clearFsHudTimer() {
    if (ui.fsHudTimer) {
      clearTimeout(ui.fsHudTimer);
      ui.fsHudTimer = null;
    }
  }

  function scheduleFsHudHide() {
    clearFsHudTimer();
    if (!ui.isFullscreen || !ui.isPlaying) return;
    ui.fsHudTimer = setTimeout(() => {
      if (ui.isFullscreen && ui.isPlaying) {
        fsControls.classList.add("fs-hidden");
      }
    }, 2400);
  }

  function showFsHud(autoHide = true) {
    if (!ui.isFullscreen) return;
    fsControls.classList.remove("fs-hidden");
    if (autoHide && ui.isPlaying) {
      scheduleFsHudHide();
    } else {
      clearFsHudTimer();
    }
  }

  function setFullscreen(next, { skipNativeApi = false } = {}) {
    const want = Boolean(next);
    if (ui.isFullscreen === want) return;
    ui.isFullscreen = want;

    if (want) {
      document.body.classList.add("fs-active");
      stageWrap.classList.add("is-fullscreen");
      fsControls.classList.remove("hidden");
      fsControls.classList.add("flex");
      showFsHud(true);

      if (!skipNativeApi) {
        const el = document.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (typeof req === "function") {
          try {
            const p = req.call(el);
            if (p && typeof p.catch === "function") p.catch(() => {});
          } catch {}
        }
      }
    } else {
      clearFsHudTimer();
      document.body.classList.remove("fs-active");
      stageWrap.classList.remove("is-fullscreen");
      fsControls.classList.add("hidden");
      fsControls.classList.remove("flex", "fs-hidden");

      if (!skipNativeApi) {
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (fsEl && typeof exit === "function") {
          try {
            const p = exit.call(document);
            if (p && typeof p.catch === "function") p.catch(() => {});
          } catch {}
        }
      }
    }

    resize();
    requestAnimationFrame(resize);
  }

  fsBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setFullscreen(true);
  });

  fsExitBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setFullscreen(false);
  });

  fsPlayBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePlay();
  });

  fsResetBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    ui.floatFrame = 0;
    renderAtFrame(0);
    showFsHud(true);
  });

  stageWrap.addEventListener("click", (e) => {
    if (!ui.isFullscreen) return;
    if (e.target.closest("#fs-controls")) return;
    if (fsControls.classList.contains("fs-hidden")) {
      showFsHud(true);
    } else if (ui.isPlaying) {
      clearFsHudTimer();
      fsControls.classList.add("fs-hidden");
    }
  });

  const onNativeFsChange = () => {
    const nativeActive = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!nativeActive && ui.isFullscreen) {
      setFullscreen(false, { skipNativeApi: true });
    } else if (nativeActive) {
      resize();
    }
  };
  document.addEventListener("fullscreenchange", onNativeFsChange);
  document.addEventListener("webkitfullscreenchange", onNativeFsChange);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && ui.isFullscreen) {
      setFullscreen(false);
    } else if (e.code === "Space" && ui.isFullscreen) {
      e.preventDefault();
      togglePlay();
    }
  });

  window.addEventListener("orientationchange", () => setTimeout(resize, 120));
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      if (ui.isFullscreen) resize();
    });
  }

  window.__DAW_SET_FULLSCREEN__ = (want) => {
    setFullscreen(want, { skipNativeApi: true });
    return { isFullscreen: ui.isFullscreen, cssW: ui.cssW, cssH: ui.cssH };
  };

  // --- Live Parameter Tuning Panel ---
  const paramToggle = document.getElementById("param-toggle");
  const paramPanel = document.getElementById("param-panel");
  const paramSlidersEl = document.getElementById("param-sliders");
  const paramResetBtn = document.getElementById("param-reset");
  const paramCopyBtn = document.getElementById("param-copy");

  const PARAM_SPECS = [
    { key: "saturation", label: "彩度", min: 0.0, max: 4.0, step: 0.05, digits: 2 },
    { key: "spectrumShift", label: "色相シフト", min: -1.0, max: 1.0, step: 0.01, digits: 2 },
    { key: "spectrumSpread", label: "色の広がり", min: 0.0, max: 5.0, step: 0.05, digits: 2 },
    { key: "colorStrength", label: "発色の濃さ", min: 0.0, max: 2.5, step: 0.02, digits: 2 },
    { key: "centerWhite", label: "中央の白み", min: 0.0, max: 2.5, step: 0.02, digits: 2 },
    { key: "rimStrength", label: "縁の濃さ", min: 0.0, max: 2.0, step: 0.02, digits: 2 },
    { key: "sheen", label: "光の艶", min: 0.0, max: 2.5, step: 0.02, digits: 2 },
    { key: "transparency", label: "透明感", min: 0.0, max: 1.0, step: 0.02, digits: 2 },
    { key: "grain", label: "粒子感", min: 0.0, max: 0.15, step: 0.002, digits: 3 },
    { key: "flowSpeed", label: "動きの速度", min: 0.0, max: 3.0, step: 0.05, digits: 2 },
  ];

  function renderParamSliders() {
    paramSlidersEl.innerHTML = "";
    PARAM_SPECS.forEach((spec) => {
      const wrap = document.createElement("label");
      wrap.className = "block space-y-0.5";

      const head = document.createElement("div");
      head.className = "flex items-center justify-between text-[11px] font-mono";

      const name = document.createElement("span");
      name.className = "text-[#525250]";
      name.textContent = spec.label;

      const valSpan = document.createElement("span");
      valSpan.className = "tabular-nums text-[#111114] font-semibold";
      valSpan.textContent = Number(THIN_FILM_PARAMS[spec.key]).toFixed(spec.digits);

      head.append(name, valSpan);

      const input = document.createElement("input");
      input.type = "range";
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = String(spec.step);
      input.value = String(THIN_FILM_PARAMS[spec.key]);
      input.className = "w-full accent-[#111114]";
      input.addEventListener("input", () => {
        const v = Number(input.value);
        THIN_FILM_PARAMS[spec.key] = v;
        valSpan.textContent = v.toFixed(spec.digits);
        renderAtFrame(Math.round(ui.floatFrame));
      });

      wrap.append(head, input);
      paramSlidersEl.appendChild(wrap);
    });
  }

  paramToggle.addEventListener("click", () => {
    const hidden = paramPanel.classList.toggle("hidden");
    paramToggle.setAttribute("aria-expanded", String(!hidden));
  });

  paramResetBtn.addEventListener("click", () => {
    Object.assign(THIN_FILM_PARAMS, THIN_FILM_DEFAULTS);
    renderParamSliders();
    renderAtFrame(Math.round(ui.floatFrame));
  });

  paramCopyBtn.addEventListener("click", async () => {
    const text = JSON.stringify(THIN_FILM_PARAMS, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      paramCopyBtn.textContent = "COPIED";
      setTimeout(() => {
        paramCopyBtn.textContent = "COPY";
      }, 1200);
    } catch {
      window.prompt("Parameters JSON:", text);
    }
  });

  renderParamSliders();

  window.addEventListener("resize", resize);

  // External verification & export hook
  window.__DAW_SEEK__ = (tSec) => {
    ui.manualMode = true;
    ui.floatFrame = Math.round(tSec * FPS);
    renderAtFrame(ui.floatFrame);
    return {
      frame: timeline.currentFrame,
      t: +(timeline.currentFrame * DT).toFixed(3),
      bpm: daw.bpm,
      tracks: daw.tracks.length,
      totalBlocks: daw.tracks.reduce((sum, tr) => sum + tr.blocks.length, 0),
      webgl: stage3d.available,
    };
  };

  let lastMs = performance.now();

  function tick(now) {
    const dtSec = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
    lastMs = now;

    if (!ui.manualMode && ui.isPlaying && !ui.isScrubbing) {
      ui.floatFrame = (ui.floatFrame + dtSec * FPS) % (timeline.totalFrames + 1);
      renderAtFrame(Math.floor(ui.floatFrame));
    }

    requestAnimationFrame(tick);
  }

  renderDawRuler();
  renderDawTracks();
  updatePlayButton();
  resize();
  requestAnimationFrame(tick);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDawStudio);
} else {
  initDawStudio();
}

// ============================================================================
// src/studio.js — Full-Viewport DAW MV Video Editor
// - PC Layout: Top-left preview, Right sidebar (Inspector/Blocks/Files), Bottom tracks
// - Drag & drop move (horizontal + vertical tracks) & left/right edge resize
// - Drag presets & WAV files directly from sidebar or OS Finder/Explorer onto tracks
// - Playhead-synced Web Audio WAV tracks with real waveform rendering
// - Real-time local saving (IndexedDB + PC File System Access API folder sync)
// ============================================================================

import { AccumulationTimeline, FPS, DT } from "./engine/timeline.js";
import { Stage3D } from "./engine/stage3d.js";
import { DawEngine, ThreeBlockRegistry } from "./engine/daw.js";
import { AudioEngine, drawClipWaveform } from "./engine/audioEngine.js";
import { createBlankProjectData } from "./project.js";
import { hydrateProject, resolvePresetRunner, slugifyId } from "./blocks/presets.js";
import { StudioStore } from "./storage/store.js";
import { isLocalFsSupported } from "./storage/localFs.js";

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function initDawStudio() {
  // --- DOM References ---
  const stageWrap = document.getElementById("stage-wrap");
  const stageBox = document.getElementById("stage-box");
  const canvas3d = document.getElementById("canvas-3d");
  const canvas2d = document.getElementById("canvas-2d");
  const ctx2d = canvas2d.getContext("2d");

  const playBtn = document.getElementById("play-btn");
  const rewindBtn = document.getElementById("rewind-btn");
  const bpmMinus = document.getElementById("bpm-minus");
  const bpmInput = document.getElementById("bpm-input");
  const bpmPlus = document.getElementById("bpm-plus");
  const saveStatusEl = document.getElementById("save-status");
  const timeLabel = document.getElementById("time-label");
  const runtimeErrorEl = document.getElementById("runtime-error");

  const fsBtn = document.getElementById("fs-btn");
  const fsControls = document.getElementById("fs-controls");
  const fsPlayBtn = document.getElementById("fs-play-btn");
  const fsResetBtn = document.getElementById("fs-reset-btn");
  const fsTimeLabel = document.getElementById("fs-time-label");
  const fsExitBtn = document.getElementById("fs-exit-btn");

  const paneTimeline = document.getElementById("pane-timeline");
  const addVTrackBtn = document.getElementById("add-vtrack-btn");
  const addATrackBtn = document.getElementById("add-atrack-btn");
  const snapSelect = document.getElementById("snap-select");
  const dawRuler = document.getElementById("daw-ruler");
  const dawTracksEl = document.getElementById("daw-tracks");
  const dawPlayhead = document.getElementById("daw-playhead");
  const dawTimelineCol = document.getElementById("daw-timeline-col");

  const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));
  const tabPanels = {
    inspect: document.getElementById("tab-inspect"),
    blocks: document.getElementById("tab-blocks"),
    files: document.getElementById("tab-files"),
  };

  // Inspect Tab
  const inspEmpty = document.getElementById("insp-empty");
  const inspGoBlocks = document.getElementById("insp-go-blocks");
  const inspBody = document.getElementById("insp-body");
  const inspNameInput = document.getElementById("insp-name-input");
  const inspModeBadge = document.getElementById("insp-mode-badge");
  const inspJump = document.getElementById("insp-jump");
  const inspSticky = document.getElementById("insp-sticky");
  const inspToggle = document.getElementById("insp-toggle");
  const inspDup = document.getElementById("insp-dup");
  const inspDel = document.getElementById("insp-del");
  const inspTimingMeta = document.getElementById("insp-timing-meta");
  const paramSavePresetBtn = document.getElementById("param-save-preset");
  const paramResetBtn = document.getElementById("param-reset");
  const paramCopyBtn = document.getElementById("param-copy");
  const paramSlidersEl = document.getElementById("param-sliders");

  // Blocks & WAV Tab
  const blockImportInput = document.getElementById("block-import-input");
  const presetListEl = document.getElementById("preset-list");
  const wavImportInput = document.getElementById("wav-import-input");
  const audioListEl = document.getElementById("audio-list");

  // Files & Local Folder Tab
  const localFsBadge = document.getElementById("local-fs-badge");
  const localFsConnect = document.getElementById("local-fs-connect");
  const localFsDisconnect = document.getElementById("local-fs-disconnect");
  const localFsStatus = document.getElementById("local-fs-status");
  const projNewBtn = document.getElementById("proj-new-btn");
  const projDupBtn = document.getElementById("proj-dup-btn");
  const projDelBtn = document.getElementById("proj-del-btn");
  const projListEl = document.getElementById("proj-list");
  const projTitleInput = document.getElementById("proj-title-input");
  const projBeatsInput = document.getElementById("proj-beats-input");
  const projBgInput = document.getElementById("proj-bg-input");
  const projExportBtn = document.getElementById("proj-export-btn");
  const projImportInput = document.getElementById("proj-import-input");
  const projIoStatus = document.getElementById("proj-io-status");

  // --- Initialize Storage, Audio Engine & Active Project ---
  const store = new StudioStore();
  await store.init();

  const audioEngine = new AudioEngine();
  const savedAudioRows = await store.loadAllAudioBlobs();
  for (const row of savedAudioRows) {
    if (row && row.data) {
      try {
        await audioEngine.decodeAndStore(row.id, row.data, row.name);
      } catch {}
    }
  }

  let frameErrors = [];
  const initialHydrated = hydrateProject(store.getActiveProject(), store.presets);
  const daw = new DawEngine(initialHydrated.project, {
    onError: (block, err) => {
      frameErrors.push(`[${block.name}] ${err && err.message ? err.message : String(err)}`);
    },
  });

  const ui = {
    isPlaying: false,
    isFullscreen: false,
    fsHudTimer: null,
    activeTab: "inspect",
    selectedBlockId: null,
    isScrubbing: false,
    drag: null,
    cssW: 360,
    cssH: 202,
    dpr: 1,
    floatFrame: 0,
    manualMode: false,
    saveTimer: null,
  };

  for (const tr of daw.tracks) {
    if (tr.blocks.length > 0) {
      ui.selectedBlockId = tr.blocks[0].id;
      break;
    }
  }

  // --- Engine Layers ---
  const stage3d = new Stage3D(canvas3d);
  const threeRegistry = new ThreeBlockRegistry(stage3d);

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

  // --- Helpers ---
  function getSnapStep() {
    const val = Number(snapSelect.value);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }

  function snapBeat(rawBeat) {
    const step = getSnapStep();
    if (step <= 0) return +(rawBeat).toFixed(3);
    return +(Math.round(rawBeat / step) * step).toFixed(4);
  }

  function formatSavedLabel() {
    if (store.localFs.connected) {
      return `LOCAL:${store.localFs.folderName}`;
    }
    return "SAVED";
  }

  function scheduleSave() {
    saveStatusEl.textContent = "SAVING...";
    store.putProject(daw.serialize());
    renderProjectPanel();
    if (ui.saveTimer) clearTimeout(ui.saveTimer);
    ui.saveTimer = setTimeout(async () => {
      await store.persist();
      saveStatusEl.textContent = formatSavedLabel();
    }, 150);
  }

  async function saveNow() {
    if (ui.saveTimer) {
      clearTimeout(ui.saveTimer);
      ui.saveTimer = null;
    }
    store.putProject(daw.serialize());
    await store.persist();
    saveStatusEl.textContent = formatSavedLabel();
  }

  function showRuntimeErrors(list) {
    if (!list || list.length === 0) {
      runtimeErrorEl.classList.add("hidden");
      runtimeErrorEl.textContent = "";
      return;
    }
    runtimeErrorEl.classList.remove("hidden");
    runtimeErrorEl.textContent = list.slice(0, 3).join(" / ");
  }

  function resyncAudioIfPlaying() {
    if (ui.isPlaying) {
      audioEngine.startFrom(daw, timeline.currentFrame * DT);
    }
  }

  // --- Core Render ---
  function renderAtFrame(rawFrame) {
    frameErrors = [];
    const targetFrame = Math.max(0, Math.min(timeline.totalFrames, Math.floor(rawFrame)));
    const { frame, t, state } = timeline.seekToFrame(targetFrame);

    daw.run3DFrame(stage3d, threeRegistry, state, frame);

    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, canvas2d.width, canvas2d.height);
    ctx2d.drawImage(timeline.accCanvas, 0, 0);

    ctx2d.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    daw.run2DFrame(ctx2d, ui.cssW, ui.cssH, state, frame);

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
    showRuntimeErrors(frameErrors);
  }

  function highlightActiveClips(t) {
    const clipEls = dawTracksEl.querySelectorAll("[data-block-id]");
    clipEls.forEach((el) => {
      const start = Number(el.dataset.start);
      const end = Number(el.dataset.end);
      const active = t >= start && t < end;
      const selected = el.dataset.blockId === ui.selectedBlockId;
      el.classList.toggle("is-selected", selected);
      el.style.outline = selected
        ? "2px solid #111114"
        : active
        ? "1px solid rgba(17,17,20,0.45)"
        : "none";
    });
  }

  function invalidateAndRerender() {
    const f = Math.round(ui.floatFrame);
    timeline.resetCache();
    renderAtFrame(f);
  }

  function loadProjectIntoEngine(projectData) {
    audioEngine.stopAll();
    ui.isPlaying = false;
    updatePlayButton();
    threeRegistry.disposeAll();
    const { project: hydrated, errors } = hydrateProject(projectData, store.presets);
    daw.loadProject(hydrated);
    stageBox.style.backgroundColor = daw.background;
    bpmInput.value = String(daw.bpm);
    timeline.setDuration(daw.duration);
    ui.floatFrame = 0;
    ui.selectedBlockId = null;
    for (const tr of daw.tracks) {
      if (tr.blocks.length > 0) {
        ui.selectedBlockId = tr.blocks[0].id;
        break;
      }
    }
    renderDawRuler();
    renderDawTracks();
    renderInspector();
    renderPresetList();
    renderAudioList();
    renderProjectPanel();
    renderAtFrame(0);
    if (errors.length > 0) {
      showRuntimeErrors(errors.map((e) => `${e.presetId}: ${e.error}`));
    }
  }

  // --- Tabs ---
  function switchTab(tabName) {
    ui.activeTab = tabName;
    tabBtns.forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.className = active
        ? "tab-btn py-1.5 rounded text-[11px] font-mono font-semibold bg-white text-[#111114] border border-[#E4E4E0]"
        : "tab-btn py-1.5 rounded text-[11px] font-mono font-medium text-[#6B6B68]";
    });
    Object.entries(tabPanels).forEach(([k, el]) => {
      if (!el) return;
      if (k === tabName) el.classList.remove("hidden");
      else el.classList.add("hidden");
    });
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  inspGoBlocks.addEventListener("click", () => switchTab("blocks"));

  // --- BPM ---
  function applyBpm(nextVal) {
    const clamped = Math.max(40, Math.min(240, Math.round(Number(nextVal) || daw.bpm)));
    const prevBeat = daw.secToBeat(ui.floatFrame * DT);
    daw.setBpm(clamped);
    bpmInput.value = String(daw.bpm);
    timeline.setDuration(daw.duration);
    ui.floatFrame = Math.min(timeline.totalFrames, Math.round(daw.beatToSec(prevBeat) * FPS));
    renderDawTracks();
    renderAtFrame(ui.floatFrame);
    resyncAudioIfPlaying();
    scheduleSave();
  }

  bpmInput.value = String(daw.bpm);
  bpmInput.addEventListener("change", () => applyBpm(bpmInput.value));
  bpmMinus.addEventListener("click", () => applyBpm(daw.bpm - 2));
  bpmPlus.addEventListener("click", () => applyBpm(daw.bpm + 2));

  rewindBtn.addEventListener("click", () => {
    ui.floatFrame = 0;
    renderAtFrame(0);
    resyncAudioIfPlaying();
  });

  // --- DAW Ruler ---
  function renderDawRuler() {
    dawRuler.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));
    const step = bars > 24 ? 4 : bars > 12 ? 2 : 1;
    for (let i = 0; i <= bars; i++) {
      const tick = document.createElement("div");
      tick.className =
        "absolute top-0 bottom-0 border-l border-[#E4E4E0] pl-1 text-[10px] font-mono text-[#8A8A86] select-none pointer-events-none flex items-center";
      tick.style.left = `${(i / bars) * 100}%`;
      if (i < bars && i % step === 0) tick.textContent = String(i + 1);
      dawRuler.appendChild(tick);
    }
  }

  // --- Place Presets & WAVs onto Tracks ---
  function ensureTrackOfKind(kind) {
    let tr = daw.tracks.find((t) => (t.kind || "visual") === kind);
    if (!tr) {
      const count = daw.tracks.filter((t) => (t.kind || "visual") === kind).length + 1;
      tr = {
        id: `tr-${kind[0]}-${Date.now().toString(36)}`,
        name: kind === "audio" ? `A${count}` : String(count).padStart(2, "0"),
        kind,
        mute: false,
        solo: false,
        blocks: [],
      };
      daw.tracks.push(tr);
    }
    return tr;
  }

  function placePresetOnTrack(presetId, trackId = null, dropBeat = null) {
    const preset = store.presets[presetId];
    if (!preset) return;
    let track = trackId ? daw.tracks.find((t) => t.id === trackId && (t.kind || "visual") === "visual") : null;
    if (!track) track = ensureTrackOfKind("visual");

    const rawStart =
      dropBeat !== null && dropBeat !== undefined
        ? dropBeat
        : daw.secToBeat(timeline.currentFrame * DT);
    const startBeat = Math.max(0, Math.min(daw.totalBeats - 0.5, snapBeat(rawStart)));
    const durationBeats = Math.min(8, Math.max(1, daw.totalBeats - startBeat));
    const resolved = resolvePresetRunner(preset);

    const blk = {
      id: slugifyId(preset.name, "clip"),
      name: preset.name.toUpperCase().slice(0, 20),
      presetId: preset.id,
      startBeat,
      durationBeats,
      mode: preset.mode || "2d",
      sticky: false,
      enabled: true,
      color: preset.color || "#6A6382",
      params: preset.defaults ? JSON.parse(JSON.stringify(preset.defaults)) : {},
      fn: resolved.ok ? resolved.fn : () => {},
    };

    track.blocks.push(blk);
    ui.selectedBlockId = blk.id;
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    scheduleSave();
  }

  function placeAudioOnTrack(audioId, trackId = null, dropBeat = 0) {
    const entry = audioEngine.getMeta(audioId);
    const meta = store.audioMeta[audioId];
    if (!entry && !meta) return;

    let track = trackId ? daw.tracks.find((t) => t.id === trackId && t.kind === "audio") : null;
    if (!track) track = ensureTrackOfKind("audio");

    const startBeat = Math.max(0, Math.min(daw.totalBeats - 0.5, snapBeat(dropBeat || 0)));
    const audioDurBeats = entry ? daw.secToBeat(entry.duration) : 16;
    const durationBeats = Math.max(0.5, Math.min(daw.totalBeats - startBeat, +audioDurBeats.toFixed(3)));
    const fileName = (entry && entry.name) || (meta && meta.name) || "audio.wav";

    const blk = {
      id: slugifyId(fileName, "wav"),
      name: fileName.replace(/\.[^.]+$/, "").slice(0, 22),
      presetId: null,
      audioId,
      fileName,
      trimStartSec: 0,
      startBeat,
      durationBeats,
      mode: "audio",
      sticky: false,
      enabled: true,
      color: "#2E7D5B",
      params: { gain: 1.0 },
      fn: null,
    };

    track.blocks.push(blk);
    ui.selectedBlockId = blk.id;
    renderDawTracks();
    renderInspector();
    resyncAudioIfPlaying();
    scheduleSave();
  }

  async function ingestDroppedFiles(fileList, targetTrackId = null, dropBeat = 0) {
    for (const file of Array.from(fileList || [])) {
      const lower = file.name.toLowerCase();
      if (/\.(wav|mp3|ogg|m4a|flac)$/.test(lower) || (file.type && file.type.startsWith("audio/"))) {
        try {
          const buf = await file.arrayBuffer();
          const audioId = `audio-${file.name}`;
          await audioEngine.decodeAndStore(audioId, buf, file.name);
          await store.saveAudioBlob(audioId, file.name, buf);
          renderAudioList();
          placeAudioOnTrack(audioId, targetTrackId, dropBeat);
        } catch (err) {
          showRuntimeErrors([`WAV読み込み失敗 (${file.name}): ${err.message}`]);
        }
      } else if (lower.endsWith(".json")) {
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const res = await store.importBundle(parsed);
          await store.persist();
          if (res.kind === "project") {
            loadProjectIntoEngine(store.getActiveProject());
            projIoStatus.textContent = `プロジェクト読込: ${file.name}`;
          } else {
            renderPresetList();
            placePresetOnTrack(res.id, targetTrackId, dropBeat);
            projIoStatus.textContent = `ブロックプリセット読込: ${file.name}`;
          }
        } catch (err) {
          showRuntimeErrors([`JSON読み込み失敗 (${file.name}): ${err.message}`]);
        }
      }
    }
  }

  // --- Direct Pointer Drag-and-Drop (Move + Cross-Track + Left/Right Edge Resize) ---
  function startClipPointerDrag(e, track, blk, mode) {
    e.stopPropagation();
    e.preventDefault();

    const clipEl = e.currentTarget.closest(".daw-clip");
    const laneEl = clipEl ? clipEl.closest("[data-track-lane]") : null;
    if (!clipEl || !laneEl) return;

    const laneRect = laneEl.getBoundingClientRect();
    const { startBeat, durationBeats } = daw.getBlockTiming(blk);
    blk.startBeat = startBeat;
    blk.durationBeats = durationBeats;

    ui.selectedBlockId = blk.id;
    highlightActiveClips(timeline.currentFrame * DT);
    renderInspector();

    ui.drag = {
      pointerId: e.pointerId,
      mode, // "move" | "resize-left" | "resize-right"
      blockId: blk.id,
      block: blk,
      track,
      clipKind: blk.mode === "audio" ? "audio" : "visual",
      startX: e.clientX,
      startY: e.clientY,
      laneWidth: Math.max(40, laneRect.width),
      origStartBeat: startBeat,
      origDurationBeats: durationBeats,
      origTrimStartSec: Number(blk.trimStartSec || 0),
      moved: false,
    };

    try {
      clipEl.setPointerCapture(e.pointerId);
    } catch {}
  }

  function handleClipPointerMove(e) {
    const d = ui.drag;
    if (!d || e.pointerId !== d.pointerId) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    d.moved = true;

    const deltaBeats = (dx / d.laneWidth) * daw.totalBeats;
    const minDur = Math.max(0.25, getSnapStep() || 0.25);
    const blk = d.block;

    if (d.mode === "move") {
      const nextStart = Math.max(
        0,
        Math.min(daw.totalBeats - blk.durationBeats, snapBeat(d.origStartBeat + deltaBeats))
      );
      blk.startBeat = nextStart;

      // Cross-track vertical dragging onto any compatible track lane
      const lanes = dawTracksEl.querySelectorAll("[data-track-lane]");
      for (const lane of lanes) {
        const r = lane.getBoundingClientRect();
        if (e.clientY >= r.top && e.clientY <= r.bottom) {
          const targetId = lane.dataset.trackId;
          const targetKind = lane.dataset.trackKind || "visual";
          if (targetId && targetId !== d.track.id && targetKind === d.clipKind) {
            const nextTr = daw.tracks.find((tr) => tr.id === targetId);
            if (nextTr) {
              d.track.blocks = d.track.blocks.filter((b) => b.id !== blk.id);
              nextTr.blocks.push(blk);
              d.track = nextTr;
            }
          }
          break;
        }
      }
    } else if (d.mode === "resize-right") {
      let maxDur = daw.totalBeats - d.origStartBeat;
      if (blk.mode === "audio" && blk.audioId) {
        const entry = audioEngine.getMeta(blk.audioId);
        if (entry) {
          const availSec = Math.max(0.05, entry.duration - Number(blk.trimStartSec || 0));
          maxDur = Math.min(maxDur, daw.secToBeat(availSec));
        }
      }
      const nextDur = Math.max(minDur, Math.min(maxDur, snapBeat(d.origDurationBeats + deltaBeats)));
      blk.durationBeats = nextDur;
    } else if (d.mode === "resize-left") {
      const origEnd = d.origStartBeat + d.origDurationBeats;
      let minStart = 0;
      if (blk.mode === "audio") {
        // Cannot drag left edge before sample 0 of audio file
        const maxLeftShiftBeats = daw.secToBeat(d.origTrimStartSec);
        minStart = Math.max(0, d.origStartBeat - maxLeftShiftBeats);
      }
      const nextStart = Math.max(
        minStart,
        Math.min(origEnd - minDur, snapBeat(d.origStartBeat + deltaBeats))
      );
      const actualDelta = nextStart - d.origStartBeat;
      blk.startBeat = nextStart;
      blk.durationBeats = +(origEnd - nextStart).toFixed(4);
      if (blk.mode === "audio") {
        blk.trimStartSec = Math.max(0, d.origTrimStartSec + daw.beatToSec(actualDelta));
      }
    }

    renderDawTracks();
    updateInspectorTimingMeta();
    invalidateAndRerender();
  }

  function handleClipPointerUp(e) {
    const d = ui.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    ui.drag = null;

    renderDawTracks();
    renderInspector();
    if (d.moved) {
      invalidateAndRerender();
      resyncAudioIfPlaying();
      scheduleSave();
    }
  }

  window.addEventListener("pointermove", handleClipPointerMove);
  window.addEventListener("pointerup", handleClipPointerUp);
  window.addEventListener("pointercancel", handleClipPointerUp);

  // --- Render DAW Tracks (Visual + Audio Waveforms + Drag/Drop Targets) ---
  function renderDawTracks() {
    dawTracksEl.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));

    daw.tracks.forEach((track) => {
      const isAudioTrack = track.kind === "audio";
      const audible = daw.isTrackAudible(track);

      const row = document.createElement("div");
      row.className = "flex items-stretch border-b border-[#E4E4E0] last:border-b-0";

      // Track Header
      const head = document.createElement("div");
      head.className = `w-28 sm:w-32 shrink-0 px-2 py-1.5 border-r border-[#E4E4E0] flex items-center justify-between gap-1 ${
        isAudioTrack ? "bg-[#F3F8F5]" : "bg-[#FAFAF8]"
      }`;

      const nameWrap = document.createElement("div");
      nameWrap.className = "flex items-center gap-1 min-w-0";

      const title = document.createElement("span");
      title.className = `text-[11px] font-mono font-semibold truncate ${
        isAudioTrack ? "text-[#1E6E42]" : "text-[#111114]"
      }`;
      title.style.opacity = audible ? "1" : "0.35";
      title.textContent = track.name;

      const kindTag = document.createElement("span");
      kindTag.className = "text-[9px] font-mono text-[#8A8A86]";
      kindTag.textContent = isAudioTrack ? "WAV" : "FX";

      nameWrap.append(title, kindTag);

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
        resyncAudioIfPlaying();
        scheduleSave();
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
        resyncAudioIfPlaying();
        scheduleSave();
      });

      btnRow.append(mBtn, sBtn);
      head.append(nameWrap, btnRow);

      // Track Lane
      const lane = document.createElement("div");
      lane.className = `relative flex-1 ${
        isAudioTrack ? "h-12 bg-[#FBFDFB]" : "h-11 bg-white"
      } overflow-hidden touch-none cursor-ew-resize`;
      lane.dataset.trackLane = "true";
      lane.dataset.trackId = track.id;
      lane.dataset.trackKind = isAudioTrack ? "audio" : "visual";
      lane.style.opacity = audible ? "1" : "0.35";

      // Bar Gridlines
      for (let i = 1; i < bars; i++) {
        const gl = document.createElement("div");
        gl.className = "absolute top-0 bottom-0 border-l border-[#F0F0EC] pointer-events-none";
        gl.style.left = `${(i / bars) * 100}%`;
        lane.appendChild(gl);
      }

      // HTML5 Drop Target for Sidebar Presets, Sidebar WAVs, and OS Files
      lane.addEventListener("dragover", (e) => {
        e.preventDefault();
        lane.classList.add("lane-drop-over");
      });
      lane.addEventListener("dragleave", () => {
        lane.classList.remove("lane-drop-over");
      });
      lane.addEventListener("drop", async (e) => {
        e.preventDefault();
        lane.classList.remove("lane-drop-over");
        const rect = lane.getBoundingClientRect();
        const dropBeat = ((e.clientX - rect.left) / Math.max(1, rect.width)) * daw.totalBeats;

        const presetId = e.dataTransfer.getData("application/x-mv-preset");
        const audioId = e.dataTransfer.getData("application/x-mv-audio");

        if (presetId) {
          placePresetOnTrack(presetId, isAudioTrack ? null : track.id, dropBeat);
        } else if (audioId) {
          placeAudioOnTrack(audioId, isAudioTrack ? track.id : null, dropBeat);
        } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          await ingestDroppedFiles(e.dataTransfer.files, track.id, dropBeat);
        }
      });

      // Clips on Lane
      track.blocks.forEach((blk) => {
        const { startSec, durationSec, startBeat, durationBeats } = daw.getBlockTiming(blk);
        const clip = document.createElement("div");
        clip.className =
          "daw-clip absolute top-1 bottom-1 rounded overflow-hidden select-none cursor-grab active:cursor-grabbing text-white";
        clip.dataset.blockId = blk.id;
        clip.dataset.start = String(startSec);
        clip.dataset.end = String(startSec + durationSec);

        const leftPct = (startBeat / daw.totalBeats) * 100;
        const widthPct = Math.max(1.8, (durationBeats / daw.totalBeats) * 100);
        clip.style.left = `${leftPct}%`;
        clip.style.width = `${widthPct}%`;
        clip.style.backgroundColor = blk.color || (blk.mode === "audio" ? "#2E7D5B" : "#6A6382");
        clip.style.opacity = blk.enabled ? "0.94" : "0.28";

        // Waveform background canvas for WAV clips
        if (blk.mode === "audio" && blk.audioId) {
          const entry = audioEngine.getMeta(blk.audioId);
          if (entry) {
            const wfCanvas = document.createElement("canvas");
            wfCanvas.width = 240;
            wfCanvas.height = 38;
            wfCanvas.className = "absolute inset-0 w-full h-full pointer-events-none opacity-85";
            drawClipWaveform(wfCanvas, entry, Number(blk.trimStartSec || 0), durationSec);
            clip.appendChild(wfCanvas);
          }
        }

        // Clip Label
        const inner = document.createElement("div");
        inner.className = "relative z-[2] h-full px-2.5 flex flex-col justify-center pointer-events-none";

        const label = document.createElement("span");
        label.className = "text-[10px] font-mono font-bold leading-tight truncate drop-shadow-xs";
        label.textContent = blk.name;

        const sub = document.createElement("span");
        sub.className = "text-[9px] font-mono opacity-85 leading-tight truncate";
        sub.textContent =
          blk.mode === "audio"
            ? `WAV · ${durationBeats.toFixed(1)}b`
            : `${blk.mode.toUpperCase()} · ${durationBeats}b`;

        inner.append(label, sub);
        clip.appendChild(inner);

        // Left & Right Edge Resize Handles
        const leftHandle = document.createElement("div");
        leftHandle.className = "clip-handle left-0";
        leftHandle.dataset.resize = "left";
        leftHandle.addEventListener("pointerdown", (e) =>
          startClipPointerDrag(e, track, blk, "resize-left")
        );

        const rightHandle = document.createElement("div");
        rightHandle.className = "clip-handle right-0";
        rightHandle.dataset.resize = "right";
        rightHandle.addEventListener("pointerdown", (e) =>
          startClipPointerDrag(e, track, blk, "resize-right")
        );

        clip.append(leftHandle, rightHandle);

        // Body Move Drag
        clip.addEventListener("pointerdown", (e) => {
          if (e.target.dataset && e.target.dataset.resize) return;
          startClipPointerDrag(e, track, blk, "move");
        });

        lane.appendChild(clip);
      });

      row.append(head, lane);
      dawTracksEl.appendChild(row);
    });

    highlightActiveClips(timeline.currentFrame * DT);
  }

  addVTrackBtn.addEventListener("click", () => {
    const vCount = daw.tracks.filter((t) => (t.kind || "visual") === "visual").length + 1;
    const tr = {
      id: `tr-v-${Date.now().toString(36)}`,
      name: String(vCount).padStart(2, "0"),
      kind: "visual",
      mute: false,
      solo: false,
      blocks: [],
    };
    const firstAudioIdx = daw.tracks.findIndex((t) => t.kind === "audio");
    if (firstAudioIdx >= 0) daw.tracks.splice(firstAudioIdx, 0, tr);
    else daw.tracks.push(tr);
    renderDawTracks();
    scheduleSave();
  });

  addATrackBtn.addEventListener("click", () => {
    const aCount = daw.tracks.filter((t) => t.kind === "audio").length + 1;
    daw.tracks.push({
      id: `tr-a-${Date.now().toString(36)}`,
      name: `A${aCount}`,
      kind: "audio",
      mute: false,
      solo: false,
      blocks: [],
    });
    renderDawTracks();
    scheduleSave();
  });

  // Global OS file drop onto timeline area
  paneTimeline.addEventListener("dragover", (e) => {
    if (e.dataTransfer && e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      paneTimeline.classList.add("file-drop-active");
    }
  });
  paneTimeline.addEventListener("dragleave", () => {
    paneTimeline.classList.remove("file-drop-active");
  });
  paneTimeline.addEventListener("drop", () => {
    paneTimeline.classList.remove("file-drop-active");
  });

  // --- INSPECT TAB ---
  function updateInspectorTimingMeta() {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const { track, block } = found;
    const { startBeat, durationBeats } = daw.getBlockTiming(block);
    const extra =
      block.mode === "audio" && block.trimStartSec
        ? ` · in ${Number(block.trimStartSec).toFixed(2)}s`
        : "";
    inspTimingMeta.textContent = `TR ${track.name} · start ${startBeat}b · len ${durationBeats}b${extra}`;
  }

  function renderParamSlidersForBlock(block) {
    paramSlidersEl.innerHTML = "";

    // Audio Clip Inspector (Gain slider)
    if (block.mode === "audio") {
      paramSavePresetBtn.classList.add("hidden");
      const defs = [
        { key: "gain", label: "音量 (Gain)", type: "range", min: 0.0, max: 2.0, step: 0.02, digits: 2 },
      ];
      defs.forEach((spec) => {
        const curVal = block.params && block.params[spec.key] !== undefined ? block.params[spec.key] : 1.0;
        const wrap = document.createElement("label");
        wrap.className = "block space-y-0.5";
        const head = document.createElement("div");
        head.className = "flex items-center justify-between text-[11px] font-mono";
        const name = document.createElement("span");
        name.className = "text-[#525250]";
        name.textContent = spec.label;
        const valSpan = document.createElement("span");
        valSpan.className = "tabular-nums text-[#111114] font-semibold";
        valSpan.textContent = Number(curVal).toFixed(spec.digits);
        head.append(name, valSpan);

        const input = document.createElement("input");
        input.type = "range";
        input.min = String(spec.min);
        input.max = String(spec.max);
        input.step = String(spec.step);
        input.value = String(curVal);
        input.className = "w-full accent-[#111114]";
        input.addEventListener("input", () => {
          const v = Number(input.value);
          block.params[spec.key] = v;
          valSpan.textContent = v.toFixed(spec.digits);
          resyncAudioIfPlaying();
          scheduleSave();
        });
        wrap.append(head, input);
        paramSlidersEl.appendChild(wrap);
      });
      return;
    }

    paramSavePresetBtn.classList.remove("hidden");
    const preset = store.presets[block.presetId];
    const defs = (preset && Array.isArray(preset.paramDefs) && preset.paramDefs) || [];

    if (defs.length === 0) {
      const empty = document.createElement("p");
      empty.className = "text-[11px] font-mono text-[#8A8A86]";
      empty.textContent = "調整可能なパラメータはありません";
      paramSlidersEl.appendChild(empty);
      return;
    }

    defs.forEach((spec) => {
      const wrap = document.createElement("label");
      wrap.className = "block space-y-0.5";

      const curVal =
        block.params && block.params[spec.key] !== undefined
          ? block.params[spec.key]
          : preset && preset.defaults
          ? preset.defaults[spec.key]
          : 0;

      if (spec.type === "select" && Array.isArray(spec.options)) {
        const head = document.createElement("div");
        head.className = "flex items-center justify-between text-[11px] font-mono";
        const name = document.createElement("span");
        name.className = "text-[#525250]";
        name.textContent = spec.label || spec.key;
        head.append(name);

        const sel = document.createElement("select");
        sel.className =
          "w-full px-2 py-1 rounded border border-[#E4E4E0] text-xs font-mono bg-[#FAFAF8] text-[#111114]";
        spec.options.forEach((opt) => {
          const o = document.createElement("option");
          o.value = opt.value;
          o.textContent = opt.label;
          if (String(opt.value) === String(curVal)) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener("change", () => {
          block.params[spec.key] = sel.value;
          invalidateAndRerender();
          scheduleSave();
        });
        wrap.append(head, sel);
        paramSlidersEl.appendChild(wrap);
        return;
      }

      const digits = spec.digits !== undefined ? spec.digits : 2;
      const head = document.createElement("div");
      head.className = "flex items-center justify-between text-[11px] font-mono";

      const name = document.createElement("span");
      name.className = "text-[#525250]";
      name.textContent = spec.label || spec.key;

      const valSpan = document.createElement("span");
      valSpan.className = "tabular-nums text-[#111114] font-semibold";
      valSpan.textContent = Number(curVal ?? 0).toFixed(digits);

      head.append(name, valSpan);

      const input = document.createElement("input");
      input.type = "range";
      input.min = String(spec.min ?? 0);
      input.max = String(spec.max ?? 1);
      input.step = String(spec.step ?? 0.01);
      input.value = String(curVal ?? 0);
      input.className = "w-full accent-[#111114]";
      input.addEventListener("input", () => {
        const v = Number(input.value);
        block.params[spec.key] = v;
        valSpan.textContent = v.toFixed(digits);
        if (block.mode === "acc" || block.mode === "hybrid") {
          invalidateAndRerender();
        } else {
          renderAtFrame(Math.round(ui.floatFrame));
        }
        scheduleSave();
      });

      wrap.append(head, input);
      paramSlidersEl.appendChild(wrap);
    });
  }

  function renderInspector() {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) {
      inspEmpty.classList.remove("hidden");
      inspBody.classList.add("hidden");
      return;
    }

    inspEmpty.classList.add("hidden");
    inspBody.classList.remove("hidden");

    const { block } = found;
    inspNameInput.value = block.name || "";
    inspModeBadge.textContent = block.mode === "audio" ? "WAV" : (block.mode || "2d").toUpperCase();
    inspSticky.classList.toggle("hidden", block.mode === "audio");

    inspSticky.className =
      block.mode === "audio"
        ? "hidden"
        : block.sticky
        ? "px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#111114] text-white"
        : "px-2 py-1 rounded text-[11px] font-mono bg-[#EDEDEA] text-[#737370]";

    inspToggle.textContent = block.enabled ? "ON" : "OFF";
    inspToggle.className = block.enabled
      ? "px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#111114] text-white"
      : "px-2 py-1 rounded text-[11px] font-mono font-medium bg-[#E53524] text-white";

    updateInspectorTimingMeta();
    renderParamSlidersForBlock(block);
  }

  function mutateSelectedBlock(mutator) {
    if (!ui.selectedBlockId) return;
    const found = daw.findBlock(ui.selectedBlockId);
    if (!found) return;
    mutator(found.track, found.block);
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
  }

  inspNameInput.addEventListener("change", () =>
    mutateSelectedBlock((_, b) => {
      b.name = inspNameInput.value.trim() || "BLOCK";
    })
  );

  inspJump.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const { startSec } = daw.getBlockTiming(found.block);
    ui.floatFrame = Math.round(startSec * FPS);
    renderAtFrame(ui.floatFrame);
    resyncAudioIfPlaying();
  });

  inspSticky.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.sticky = !b.sticky;
    })
  );

  inspToggle.addEventListener("click", () =>
    mutateSelectedBlock((_, b) => {
      b.enabled = !b.enabled;
    })
  );

  inspDup.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const src = found.block;
    const preset = src.presetId ? store.presets[src.presetId] : null;
    const resolved = preset ? resolvePresetRunner(preset) : { ok: false, fn: null };
    const clone = {
      ...JSON.parse(JSON.stringify({ ...src, fn: undefined })),
      id: slugifyId(src.name, src.mode === "audio" ? "wav" : "clip"),
      name: `${src.name} COPY`,
      startBeat: Math.min(daw.totalBeats - 1, +(src.startBeat + 1).toFixed(3)),
      fn: src.mode === "audio" ? null : resolved.ok ? resolved.fn : () => {},
    };
    found.track.blocks.push(clone);
    ui.selectedBlockId = clone.id;
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
  });

  function deleteSelectedBlock() {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    threeRegistry.disposeClip(found.block.id);
    found.track.blocks = found.track.blocks.filter((b) => b.id !== found.block.id);
    ui.selectedBlockId = null;
    for (const tr of daw.tracks) {
      if (tr.blocks.length > 0) {
        ui.selectedBlockId = tr.blocks[0].id;
        break;
      }
    }
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
  }

  inspDel.addEventListener("click", deleteSelectedBlock);

  paramResetBtn.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    if (found.block.mode === "audio") {
      found.block.params = { gain: 1.0 };
      renderInspector();
      resyncAudioIfPlaying();
      scheduleSave();
      return;
    }
    const preset = store.presets[found.block.presetId];
    if (!preset || !preset.defaults) return;
    found.block.params = JSON.parse(JSON.stringify(preset.defaults));
    renderInspector();
    invalidateAndRerender();
    scheduleSave();
  });

  paramCopyBtn.addEventListener("click", async () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const text = JSON.stringify(found.block.params || {}, null, 2);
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

  paramSavePresetBtn.addEventListener("click", async () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found || found.block.mode === "audio") return;
    const srcPreset = store.presets[found.block.presetId];
    if (!srcPreset) return;

    const newName = window.prompt("プリセット名を入力", `${found.block.name} Preset`);
    if (!newName || !newName.trim()) return;

    const newPreset =
      srcPreset.source === "custom" && !srcPreset.baseBuiltinId
        ? {
            ...JSON.parse(JSON.stringify(srcPreset)),
            id: slugifyId(newName, "blk"),
            name: newName.trim(),
            defaults: JSON.parse(JSON.stringify(found.block.params || {})),
            source: "custom",
          }
        : {
            id: slugifyId(newName, "blk"),
            name: newName.trim(),
            mode: found.block.mode,
            color: found.block.color || srcPreset.color,
            source: "custom",
            baseBuiltinId: srcPreset.baseBuiltinId || srcPreset.id,
            description: `${srcPreset.name} プリセット`,
            paramDefs: JSON.parse(JSON.stringify(srcPreset.paramDefs || [])),
            defaults: JSON.parse(JSON.stringify(found.block.params || {})),
            code: "",
          };

    await store.putPreset(newPreset);
    found.block.presetId = newPreset.id;
    renderPresetList();
    scheduleSave();
  });

  // --- BLOCKS & WAV LIBRARY TAB ---
  function renderPresetList() {
    presetListEl.innerHTML = "";
    Object.values(store.presets).forEach((preset) => {
      const card = document.createElement("div");
      card.draggable = true;
      card.className =
        "rounded border border-[#E4E4E0] bg-[#FAFAF8] hover:border-[#111114] px-2.5 py-2 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing";

      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("application/x-mv-preset", preset.id);
        e.dataTransfer.effectAllowed = "copy";
      });

      const left = document.createElement("div");
      left.className = "min-w-0 flex-1";

      const top = document.createElement("div");
      top.className = "flex items-center gap-1.5";

      const dot = document.createElement("span");
      dot.className = "w-2.5 h-2.5 rounded-full shrink-0";
      dot.style.backgroundColor = preset.color || "#111114";

      const name = document.createElement("span");
      name.className = "text-xs font-mono font-bold text-[#111114] truncate";
      name.textContent = preset.name;

      const modeTag = document.createElement("span");
      modeTag.className = "px-1 py-0.5 rounded text-[9px] font-mono bg-[#EDEDEA] text-[#525250] shrink-0";
      modeTag.textContent = (preset.mode || "2d").toUpperCase();

      top.append(dot, name, modeTag);
      left.appendChild(top);

      if (preset.description) {
        const desc = document.createElement("div");
        desc.className = "text-[10px] text-[#737370] mt-0.5 truncate";
        desc.textContent = preset.description;
        left.appendChild(desc);
      }

      const actions = document.createElement("div");
      actions.className = "flex items-center gap-1 shrink-0";

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.textContent = "+";
      addBtn.title = "トラックに配置";
      addBtn.className = "w-6 h-6 rounded text-xs font-mono font-bold bg-[#111114] text-white";
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        placePresetOnTrack(preset.id);
      });
      actions.appendChild(addBtn);

      if (preset.source === "custom") {
        const expBtn = document.createElement("button");
        expBtn.type = "button";
        expBtn.textContent = "↓";
        expBtn.title = "ローカルJSONとして保存";
        expBtn.className = "w-6 h-6 rounded text-[11px] font-mono bg-[#EDEDEA] text-[#111114]";
        expBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          downloadJson(`${preset.id}.json`, preset);
        });
        actions.appendChild(expBtn);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.textContent = "×";
        delBtn.title = "プリセットを削除";
        delBtn.className = "w-6 h-6 rounded text-xs font-mono bg-[#FEE2E2] text-[#B91C1C]";
        delBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          await store.deletePreset(preset.id);
          renderPresetList();
          scheduleSave();
        });
        actions.appendChild(delBtn);
      }

      card.append(left, actions);
      presetListEl.appendChild(card);
    });
  }

  function renderAudioList() {
    audioListEl.innerHTML = "";
    const items = Object.values(store.audioMeta);
    if (items.length === 0) {
      const empty = document.createElement("p");
      empty.className = "text-[10px] font-mono text-[#9A9A96] py-1";
      empty.textContent = "読み込まれたWAVはありません";
      audioListEl.appendChild(empty);
      return;
    }

    items.forEach((meta) => {
      const entry = audioEngine.getMeta(meta.id);
      const card = document.createElement("div");
      card.draggable = true;
      card.className =
        "rounded border border-[#D4E6DC] bg-[#F3F8F5] hover:border-[#1E6E42] px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing";

      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("application/x-mv-audio", meta.id);
        e.dataTransfer.effectAllowed = "copy";
      });

      const left = document.createElement("div");
      left.className = "min-w-0 flex-1";
      const nm = document.createElement("div");
      nm.className = "text-xs font-mono font-bold text-[#1E6E42] truncate";
      nm.textContent = meta.name;
      const dur = document.createElement("div");
      dur.className = "text-[10px] font-mono text-[#527C65]";
      dur.textContent = entry ? `${entry.duration.toFixed(2)}s` : "WAV";
      left.append(nm, dur);

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.textContent = "+";
      addBtn.title = "音声トラックに配置";
      addBtn.className = "w-6 h-6 rounded text-xs font-mono font-bold bg-[#1E6E42] text-white shrink-0";
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        placeAudioOnTrack(meta.id, null, daw.secToBeat(timeline.currentFrame * DT));
      });

      card.append(left, addBtn);
      audioListEl.appendChild(card);
    });
  }

  blockImportInput.addEventListener("change", async (e) => {
    await ingestDroppedFiles(e.target.files);
    blockImportInput.value = "";
  });

  wavImportInput.addEventListener("change", async (e) => {
    await ingestDroppedFiles(e.target.files, null, daw.secToBeat(timeline.currentFrame * DT));
    wavImportInput.value = "";
  });

  // --- LOCAL FOLDER & PROJECTS TAB ---
  function updateLocalFsUi(message = "") {
    if (store.localFs.connected) {
      localFsBadge.textContent = `CONNECTED: ${store.localFs.folderName}`;
      localFsBadge.className = "text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#E6F4EA] text-[#1E6E42]";
      localFsDisconnect.classList.remove("hidden");
    } else {
      localFsBadge.textContent = isLocalFsSupported() ? "BROWSER ONLY" : "JSON MODE";
      localFsBadge.className = "text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#EDEDEA] text-[#737370]";
      localFsDisconnect.classList.add("hidden");
    }
    if (message) localFsStatus.textContent = message;
    saveStatusEl.textContent = formatSavedLabel();
  }

  localFsConnect.addEventListener("click", async () => {
    try {
      localFsStatus.textContent = "フォルダを接続中...";
      const res = await store.connectLocalFolder(async (af) => {
        await audioEngine.decodeAndStore(af.id, af.data, af.name);
      });
      loadProjectIntoEngine(store.getActiveProject());
      updateLocalFsUi(
        `接続完了 (${res.folderName}): 編集内容は projects/ へリアルタイム自動保存されます`
      );
    } catch (err) {
      if (err && err.name === "AbortError") {
        localFsStatus.textContent = "";
      } else {
        localFsStatus.textContent = err.message || String(err);
      }
    }
  });

  localFsDisconnect.addEventListener("click", () => {
    store.localFs.disconnect();
    updateLocalFsUi("フォルダ接続を解除しました（ブラウザ保存は継続）");
  });

  function renderProjectPanel() {
    projListEl.innerHTML = "";
    const activeId = store.activeProjectId;

    Object.values(store.projects).forEach((proj) => {
      const isCurrent = proj.id === activeId;
      const item = document.createElement("button");
      item.type = "button";
      item.className = isCurrent
        ? "w-full text-left px-2.5 py-1.5 rounded border border-[#111114] bg-[#FAFAF8] flex items-center justify-between gap-2"
        : "w-full text-left px-2.5 py-1.5 rounded border border-[#E4E4E0] bg-white hover:bg-[#FAFAF8] flex items-center justify-between gap-2";

      const title = document.createElement("span");
      title.className = "text-xs font-mono font-bold text-[#111114] truncate";
      title.textContent = proj.title || proj.id;

      const meta = document.createElement("span");
      meta.className = "text-[10px] font-mono text-[#737370] shrink-0";
      const blkCount = (proj.tracks || []).reduce((s, t) => s + (t.blocks ? t.blocks.length : 0), 0);
      meta.textContent = `${proj.bpm}BPM · ${blkCount}blk`;

      item.append(title, meta);
      item.addEventListener("click", async () => {
        if (proj.id === store.activeProjectId) return;
        await saveNow();
        store.activeProjectId = proj.id;
        loadProjectIntoEngine(store.getActiveProject());
        await store.persist();
      });

      projListEl.appendChild(item);
    });

    projTitleInput.value = daw.title;
    projBeatsInput.value = String(daw.totalBeats);
    projBgInput.value = daw.background.startsWith("#") ? daw.background : "#000000";
  }

  projNewBtn.addEventListener("click", async () => {
    await saveNow();
    const id = slugifyId("mv", "proj");
    const blank = createBlankProjectData(id, `NEW MV ${Object.keys(store.projects).length + 1}`);
    store.putProject(blank);
    loadProjectIntoEngine(blank);
    await store.persist();
  });

  projDupBtn.addEventListener("click", async () => {
    await saveNow();
    const copy = JSON.parse(JSON.stringify(daw.serialize()));
    copy.id = slugifyId(copy.title, "proj");
    copy.title = `${copy.title} COPY`;
    store.putProject(copy);
    loadProjectIntoEngine(copy);
    await store.persist();
  });

  projDelBtn.addEventListener("click", async () => {
    if (Object.keys(store.projects).length <= 1) {
      projIoStatus.textContent = "最後の1件は削除できません";
      return;
    }
    if (!window.confirm(`「${daw.title}」を削除しますか？`)) return;
    await store.deleteProject(store.activeProjectId);
    loadProjectIntoEngine(store.getActiveProject());
    await store.persist();
  });

  projTitleInput.addEventListener("change", () => {
    daw.title = projTitleInput.value.trim() || "UNTITLED";
    scheduleSave();
    renderProjectPanel();
  });

  function applyTotalBeats(nextBeats) {
    daw.setTotalBeats(nextBeats);
    projBeatsInput.value = String(daw.totalBeats);
    timeline.setDuration(daw.duration);
    ui.floatFrame = Math.min(timeline.totalFrames, ui.floatFrame);
    renderDawRuler();
    renderDawTracks();
    renderAtFrame(ui.floatFrame);
    resyncAudioIfPlaying();
    scheduleSave();
    renderProjectPanel();
  }

  projBeatsInput.addEventListener("change", () => applyTotalBeats(projBeatsInput.value));
  document.querySelectorAll(".beats-quick").forEach((btn) => {
    btn.addEventListener("click", () => applyTotalBeats(Number(btn.dataset.beats)));
  });

  function applyBackground(hex) {
    daw.background = hex;
    projBgInput.value = hex;
    stageBox.style.backgroundColor = hex;
    scheduleSave();
  }

  projBgInput.addEventListener("input", () => applyBackground(projBgInput.value));
  document.querySelectorAll(".bg-quick").forEach((btn) => {
    btn.addEventListener("click", () => applyBackground(btn.dataset.bg));
  });

  projExportBtn.addEventListener("click", async () => {
    await saveNow();
    const bundle = store.exportProjectBundle(store.activeProjectId);
    if (!bundle) return;
    downloadJson(`${store.activeProjectId}.mv.json`, bundle);
    projIoStatus.textContent = "プロジェクトJSONを保存しました";
  });

  projImportInput.addEventListener("change", async (e) => {
    await ingestDroppedFiles(e.target.files);
    projImportInput.value = "";
  });

  // --- Touch & Pointer Scrubbing on Ruler & Empty Track Lanes ---
  function scrubFromClientX(clientX) {
    const rect = dawTimelineCol.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    ui.floatFrame = Math.round(frac * timeline.totalFrames);
    renderAtFrame(ui.floatFrame);
    resyncAudioIfPlaying();
  }

  function bindScrubTarget(el, requireLane) {
    el.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".daw-clip") || e.target.closest("button") || e.target.closest("select")) return;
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

  // --- Resize (PC full-viewport NLE top-left pane vs Mobile vs Fullscreen) ---
  function resize() {
    const [aw, ah] = daw.aspect.split(":").map(Number);
    const ratio = aw / ah;

    let maxW;
    let maxH;
    if (ui.isFullscreen) {
      const vv = window.visualViewport;
      maxW = Math.max(240, vv ? vv.width : window.innerWidth);
      maxH = Math.max(160, vv ? vv.height : window.innerHeight);
    } else if (window.innerWidth >= 900) {
      const rect = stageWrap.getBoundingClientRect();
      maxW = Math.max(240, rect.width - 12);
      maxH = Math.max(160, rect.height - 12);
    } else {
      const rect = stageWrap.getBoundingClientRect();
      maxW = Math.max(240, rect.width - 12);
      maxH = Math.min(window.innerHeight * 0.36, 340);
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
    if (ui.isPlaying) {
      audioEngine.startFrom(daw, timeline.currentFrame * DT);
    } else {
      audioEngine.stopAll();
    }
    if (ui.isFullscreen) {
      if (ui.isPlaying) scheduleFsHudHide();
      else showFsHud(false);
    }
  }

  playBtn.addEventListener("click", togglePlay);

  // --- Fullscreen Mode ---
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
    if (autoHide && ui.isPlaying) scheduleFsHudHide();
    else clearFsHudTimer();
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
    resyncAudioIfPlaying();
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
    const typing =
      document.activeElement &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);

    if (e.key === "Escape" && ui.isFullscreen) {
      setFullscreen(false);
    } else if (e.code === "Space" && !typing) {
      e.preventDefault();
      togglePlay();
    } else if ((e.key === "Delete" || e.key === "Backspace") && !typing && ui.selectedBlockId) {
      e.preventDefault();
      deleteSelectedBlock();
    }
  });

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 120));
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      if (ui.isFullscreen) resize();
    });
  }

  // --- Verification Hooks ---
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
      selectedBlock: ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId)?.block : null,
      audioCount: Object.keys(store.audioMeta).length,
      webgl: stage3d.available,
    };
  };

  window.__DAW_SET_FULLSCREEN__ = (want) => {
    setFullscreen(want, { skipNativeApi: true });
    return { isFullscreen: ui.isFullscreen, cssW: ui.cssW, cssH: ui.cssH };
  };

  // --- Playback Loop ---
  let lastMs = performance.now();

  function tick(now) {
    const dtSec = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
    lastMs = now;

    if (!ui.manualMode && ui.isPlaying && !ui.isScrubbing) {
      const nextFrame = ui.floatFrame + dtSec * FPS;
      if (nextFrame > timeline.totalFrames) {
        ui.floatFrame = nextFrame % (timeline.totalFrames + 1);
        renderAtFrame(Math.floor(ui.floatFrame));
        audioEngine.startFrom(daw, timeline.currentFrame * DT);
      } else {
        ui.floatFrame = nextFrame;
        renderAtFrame(Math.floor(ui.floatFrame));
      }
    }

    requestAnimationFrame(tick);
  }

  updateLocalFsUi();
  renderDawRuler();
  renderDawTracks();
  renderInspector();
  renderPresetList();
  renderAudioList();
  renderProjectPanel();
  updatePlayButton();
  resize();
  requestAnimationFrame(tick);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDawStudio);
} else {
  initDawStudio();
}

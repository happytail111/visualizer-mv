// ============================================================================
// src/studio.js — Visualizer Tool Runtime
// - PC NLE Layout: Top-left preview, Right sidebar, Bottom tracks
// - Track Add / Delete (Visual + WAV Audio)
// - Drag & drop move (single + multi-select, cross-track) & edge resize
// - Multi-select (Shift/Cmd+Click & marquee box) + Copy/Paste (Cmd/Ctrl+C/V)
// - Group multiple blocks into 1 reusable decoupled Block Preset
// - Playhead-synced Web Audio WAV tracks + waveforms
// - Real-time local saving (IndexedDB + File System Access API folder sync)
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

function attachRunner(block, preset) {
  if (block.mode === "audio") {
    block.fn = null;
    block.onStep = null;
    block.onRender3D = null;
    block.onRender2D = null;
    return;
  }
  const resolved = resolvePresetRunner(preset);
  block.fn = resolved.ok ? resolved.fn : () => {};
  block.onStep = resolved.ok ? resolved.onStep || null : null;
  block.onRender3D = resolved.ok ? resolved.onRender3D || null : null;
  block.onRender2D = resolved.ok ? resolved.onRender2D || null : null;
}

async function initDawStudio() {
  // --- DOM References ---
  const headerProjectTitle = document.getElementById("header-project-title");
  const saveStatusEl = document.getElementById("save-status");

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
  const pasteBtn = document.getElementById("paste-btn");
  const snapSelect = document.getElementById("snap-select");
  const dawRuler = document.getElementById("daw-ruler");
  const dawTracksContainer = document.getElementById("daw-tracks-container");
  const dawTracksEl = document.getElementById("daw-tracks");
  const dawMarquee = document.getElementById("daw-marquee");
  const dawPlayhead = document.getElementById("daw-playhead");
  const dawTimelineCol = document.getElementById("daw-timeline-col");

  const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));
  const tabPanels = {
    inspect: document.getElementById("tab-inspect"),
    blocks: document.getElementById("tab-blocks"),
    files: document.getElementById("tab-files"),
  };

  // Inspect Tab (Empty / Multi / Single)
  const inspEmpty = document.getElementById("insp-empty");
  const inspGoBlocks = document.getElementById("insp-go-blocks");
  const inspMulti = document.getElementById("insp-multi");
  const multiCountLabel = document.getElementById("multi-count-label");
  const multiClearBtn = document.getElementById("multi-clear-btn");
  const multiGroupBtn = document.getElementById("multi-group-btn");
  const multiCopyBtn = document.getElementById("multi-copy-btn");
  const multiDelBtn = document.getElementById("multi-del-btn");
  const multiListEl = document.getElementById("multi-list");

  const inspBody = document.getElementById("insp-body");
  const inspNameInput = document.getElementById("insp-name-input");
  const inspModeBadge = document.getElementById("insp-mode-badge");
  const inspJump = document.getElementById("insp-jump");
  const inspSticky = document.getElementById("insp-sticky");
  const inspToggle = document.getElementById("insp-toggle");
  const inspCopyClip = document.getElementById("insp-copy-clip");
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
    selectedBlockIds: new Set(),
    clipboard: [], // [{ blockData, trackOffset, beatOffset, kind }]
    isScrubbing: false,
    drag: null,
    marquee: null,
    cssW: 360,
    cssH: 202,
    dpr: 1,
    floatFrame: 0,
    manualMode: false,
    saveTimer: null,
  };

  for (const tr of daw.tracks) {
    if (tr.blocks.length > 0) {
      ui.selectedBlockIds.add(tr.blocks[0].id);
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

  // --- Selection Helpers ---
  function getSelectedEntries() {
    const out = [];
    daw.tracks.forEach((track, trackIdx) => {
      for (const block of track.blocks) {
        if (ui.selectedBlockIds.has(block.id)) {
          out.push({ track, trackIdx, block });
        }
      }
    });
    return out;
  }

  function getSingleSelected() {
    if (ui.selectedBlockIds.size !== 1) return null;
    const [onlyId] = ui.selectedBlockIds;
    return daw.findBlock(onlyId);
  }

  function setSingleSelection(blockId) {
    ui.selectedBlockIds.clear();
    if (blockId) ui.selectedBlockIds.add(blockId);
  }

  // --- Helpers ---
  function getSnapStep() {
    const val = Number(snapSelect.value);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }

  function snapBeat(rawBeat) {
    const step = getSnapStep();
    if (step <= 0) return +rawBeat.toFixed(3);
    return +(Math.round(rawBeat / step) * step).toFixed(4);
  }

  function formatSavedLabel() {
    if (store.localFs.connected) {
      return `ローカル保存: ${store.localFs.folderName}`;
    }
    return "保存済み";
  }

  function scheduleSave() {
    saveStatusEl.textContent = "保存中...";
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
      const selected = ui.selectedBlockIds.has(el.dataset.blockId);
      el.classList.toggle("is-selected", selected);
      el.style.outline = selected
        ? "2px solid #1A1A1D"
        : active
        ? "1px solid rgba(26,26,29,0.45)"
        : "none";
      el.style.boxShadow = selected ? "0 0 0 2px rgba(37, 99, 235, 0.25)" : "none";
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
    headerProjectTitle.textContent = daw.title;
    stageBox.style.backgroundColor = daw.background;
    bpmInput.value = String(daw.bpm);
    timeline.setDuration(daw.duration);
    ui.floatFrame = 0;
    ui.selectedBlockIds.clear();
    for (const tr of daw.tracks) {
      if (tr.blocks.length > 0) {
        ui.selectedBlockIds.add(tr.blocks[0].id);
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
        ? "tab-btn py-1.5 rounded text-xs font-semibold bg-white text-[#1A1A1D] border border-[#E4E4E0]"
        : "tab-btn py-1.5 rounded text-xs font-medium text-[#6B6B68]";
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

  // --- Copy / Paste / Delete / Group Selected Blocks ---
  function copySelectedBlocks() {
    const entries = getSelectedEntries();
    if (entries.length === 0) return 0;

    let minStart = Infinity;
    let minTrackIdx = Infinity;
    for (const e of entries) {
      const { startBeat } = daw.getBlockTiming(e.block);
      if (startBeat < minStart) minStart = startBeat;
      if (e.trackIdx < minTrackIdx) minTrackIdx = e.trackIdx;
    }

    ui.clipboard = entries.map((e) => {
      const { startBeat, durationBeats } = daw.getBlockTiming(e.block);
      const cleanBlock = JSON.parse(
        JSON.stringify({
          ...e.block,
          startBeat,
          durationBeats,
          fn: undefined,
          onStep: undefined,
          onRender3D: undefined,
          onRender2D: undefined,
        })
      );
      return {
        blockData: cleanBlock,
        beatOffset: +(startBeat - minStart).toFixed(4),
        trackOffset: e.trackIdx - minTrackIdx,
        kind: e.block.mode === "audio" ? "audio" : "visual",
      };
    });

    pasteBtn.classList.remove("hidden");
    saveStatusEl.textContent = `${ui.clipboard.length}個をコピー`;
    setTimeout(() => {
      if (saveStatusEl.textContent.endsWith("コピー")) {
        saveStatusEl.textContent = formatSavedLabel();
      }
    }, 1500);
    return ui.clipboard.length;
  }

  function pasteClipboardBlocks(atBeat = null) {
    if (!ui.clipboard || ui.clipboard.length === 0) return 0;
    const baseBeat =
      atBeat !== null && atBeat !== undefined
        ? snapBeat(atBeat)
        : snapBeat(daw.secToBeat(timeline.currentFrame * DT));

    const newIds = [];
    for (const item of ui.clipboard) {
      const src = item.blockData;
      const sameKindTracks = daw.tracks.filter((t) => (t.kind || "visual") === item.kind);
      let targetTrack = sameKindTracks[Math.min(sameKindTracks.length - 1, Math.max(0, item.trackOffset))];
      if (!targetTrack) targetTrack = ensureTrackOfKind(item.kind);

      const startBeat = Math.max(
        0,
        Math.min(daw.totalBeats - 0.25, +(baseBeat + item.beatOffset).toFixed(4))
      );
      const durationBeats = Math.max(
        0.25,
        Math.min(daw.totalBeats - startBeat, Number(src.durationBeats || 4))
      );

      const pasted = {
        ...JSON.parse(JSON.stringify(src)),
        id: slugifyId(src.name, item.kind === "audio" ? "wav" : "clip"),
        startBeat,
        durationBeats,
      };
      const preset = pasted.presetId ? store.presets[pasted.presetId] : null;
      attachRunner(pasted, preset);

      targetTrack.blocks.push(pasted);
      newIds.push(pasted.id);
    }

    ui.selectedBlockIds = new Set(newIds);
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
    return newIds.length;
  }

  function deleteSelectedBlocks() {
    const entries = getSelectedEntries();
    if (entries.length === 0) return;
    for (const { track, block } of entries) {
      threeRegistry.disposeClip(block.id);
      track.blocks = track.blocks.filter((b) => b.id !== block.id);
    }
    ui.selectedBlockIds.clear();
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
  }

  async function groupSelectedBlocks(forcedName = null) {
    const entries = getSelectedEntries().filter((e) => e.block.mode !== "audio");
    if (entries.length < 2) {
      showRuntimeErrors(["2つ以上の映像ブロックを選択してください"]);
      return null;
    }

    let minStart = Infinity;
    let maxEnd = 0;
    for (const e of entries) {
      const { startBeat, durationBeats } = daw.getBlockTiming(e.block);
      if (startBeat < minStart) minStart = startBeat;
      if (startBeat + durationBeats > maxEnd) maxEnd = startBeat + durationBeats;
    }
    const groupDuration = Math.max(0.25, +(maxEnd - minStart).toFixed(4));

    const name =
      forcedName !== null
        ? String(forcedName).trim()
        : window.prompt("まとめたブロックの名前を入力してください", `グループブロック ${Object.keys(store.presets).length + 1}`);
    if (!name || !name.trim()) return null;

    const children = entries.map((e) => {
      const { startBeat, durationBeats } = daw.getBlockTiming(e.block);
      const srcPreset = e.block.presetId ? store.presets[e.block.presetId] : null;
      return {
        name: e.block.name,
        presetId: e.block.presetId || null,
        presetSnapshot: srcPreset ? JSON.parse(JSON.stringify(srcPreset)) : null,
        offsetBeat: +(startBeat - minStart).toFixed(4),
        durationBeats,
        mode: e.block.mode,
        sticky: Boolean(e.block.sticky),
        params: e.block.params ? JSON.parse(JSON.stringify(e.block.params)) : {},
      };
    });

    const presetId = slugifyId(name.trim(), "grp");
    const groupPreset = {
      id: presetId,
      name: name.trim(),
      kind: "group",
      mode: "hybrid",
      color: "#435585",
      source: "custom",
      description: `${children.length}個のブロックをまとめたグループ (${groupDuration}拍)`,
      defaultDurationBeats: groupDuration,
      paramDefs: [],
      defaults: {},
      children,
    };

    await store.putPreset(groupPreset);

    // Replace selected visual clips with the single unified grouped clip on the top-most selected track
    const anchorTrack = entries[0].track;
    for (const { track, block } of entries) {
      threeRegistry.disposeClip(block.id);
      track.blocks = track.blocks.filter((b) => b.id !== block.id);
    }

    const groupClip = {
      id: slugifyId(name.trim(), "clip"),
      name: name.trim(),
      presetId: groupPreset.id,
      startBeat: minStart,
      durationBeats: groupDuration,
      mode: "hybrid",
      sticky: entries.some((e) => e.block.sticky),
      enabled: true,
      color: groupPreset.color,
      params: {},
    };
    attachRunner(groupClip, groupPreset);
    anchorTrack.blocks.push(groupClip);

    setSingleSelection(groupClip.id);
    renderPresetList();
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    await saveNow();
    return groupPreset;
  }

  pasteBtn.addEventListener("click", () => pasteClipboardBlocks());
  inspCopyClip.addEventListener("click", () => copySelectedBlocks());
  multiCopyBtn.addEventListener("click", () => copySelectedBlocks());
  multiDelBtn.addEventListener("click", () => deleteSelectedBlocks());
  multiClearBtn.addEventListener("click", () => {
    ui.selectedBlockIds.clear();
    renderDawTracks();
    renderInspector();
  });
  multiGroupBtn.addEventListener("click", () => groupSelectedBlocks());

  // --- DAW Ruler ---
  function renderDawRuler() {
    dawRuler.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));
    const step = bars > 24 ? 4 : bars > 12 ? 2 : 1;
    for (let i = 0; i <= bars; i++) {
      const tick = document.createElement("div");
      tick.className =
        "absolute top-0 bottom-0 border-l border-[#E4E4E0] pl-1 text-[11px] tabular-nums text-[#8A8A86] select-none pointer-events-none flex items-center";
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
    let track = trackId
      ? daw.tracks.find((t) => t.id === trackId && (t.kind || "visual") === "visual")
      : null;
    if (!track) track = ensureTrackOfKind("visual");

    const rawStart =
      dropBeat !== null && dropBeat !== undefined
        ? dropBeat
        : daw.secToBeat(timeline.currentFrame * DT);
    const startBeat = Math.max(0, Math.min(daw.totalBeats - 0.5, snapBeat(rawStart)));
    const preferredDur = Number(preset.defaultDurationBeats || 8);
    const durationBeats = Math.min(preferredDur, Math.max(0.5, daw.totalBeats - startBeat));

    const blk = {
      id: slugifyId(preset.name, "clip"),
      name: preset.name.slice(0, 22),
      presetId: preset.id,
      startBeat,
      durationBeats,
      mode: preset.mode || "2d",
      sticky: false,
      enabled: true,
      color: preset.color || "#6A6382",
      params: preset.defaults ? JSON.parse(JSON.stringify(preset.defaults)) : {},
    };
    attachRunner(blk, preset);

    track.blocks.push(blk);
    setSingleSelection(blk.id);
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
    setSingleSelection(blk.id);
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
            projIoStatus.textContent = `ブロック読込: ${file.name}`;
          }
        } catch (err) {
          showRuntimeErrors([`JSON読み込み失敗 (${file.name}): ${err.message}`]);
        }
      }
    }
  }

  // --- Delete Track ---
  function deleteTrack(trackId) {
    if (daw.tracks.length <= 1) {
      showRuntimeErrors(["最後の1トラックは削除できません"]);
      return;
    }
    const tr = daw.tracks.find((t) => t.id === trackId);
    if (!tr) return;
    for (const blk of tr.blocks) {
      threeRegistry.disposeClip(blk.id);
      ui.selectedBlockIds.delete(blk.id);
    }
    daw.tracks = daw.tracks.filter((t) => t.id !== trackId);
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
  }

  // --- Pointer Dragging (Move single or multi-selection + Cross-track + Left/Right Edge Resize) ---
  function startClipPointerDrag(e, track, blk, mode) {
    e.stopPropagation();
    e.preventDefault();

    const clipEl = e.currentTarget.closest(".daw-clip");
    const laneEl = clipEl ? clipEl.closest("[data-track-lane]") : null;
    if (!clipEl || !laneEl) return;

    const multiMod = e.shiftKey || e.metaKey || e.ctrlKey;
    if (mode === "move" && multiMod) {
      if (ui.selectedBlockIds.has(blk.id)) {
        ui.selectedBlockIds.delete(blk.id);
      } else {
        ui.selectedBlockIds.add(blk.id);
      }
      renderDawTracks();
      renderInspector();
      return;
    }

    if (!ui.selectedBlockIds.has(blk.id) || mode !== "move") {
      setSingleSelection(blk.id);
    }

    const laneRect = laneEl.getBoundingClientRect();
    const selectedEntries = getSelectedEntries();

    const items = selectedEntries.map((en) => {
      const { startBeat, durationBeats } = daw.getBlockTiming(en.block);
      en.block.startBeat = startBeat;
      en.block.durationBeats = durationBeats;
      return {
        block: en.block,
        track: en.track,
        origStartBeat: startBeat,
        origDurationBeats: durationBeats,
        origTrimStartSec: Number(en.block.trimStartSec || 0),
        clipKind: en.block.mode === "audio" ? "audio" : "visual",
      };
    });

    const primaryItem = items.find((it) => it.block.id === blk.id) || items[0];

    highlightActiveClips(timeline.currentFrame * DT);
    renderInspector();

    ui.drag = {
      pointerId: e.pointerId,
      mode,
      primary: primaryItem,
      items,
      startX: e.clientX,
      startY: e.clientY,
      laneWidth: Math.max(40, laneRect.width),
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

    const rawDeltaBeats = (dx / d.laneWidth) * daw.totalBeats;
    const minDur = Math.max(0.25, getSnapStep() || 0.25);

    if (d.mode === "move") {
      // Snap primary item, then apply exact delta to all selected items together
      const targetPrimaryStart = snapBeat(d.primary.origStartBeat + rawDeltaBeats);
      let delta = targetPrimaryStart - d.primary.origStartBeat;

      // Clamp delta so no selected item escapes [0, totalBeats]
      for (const it of d.items) {
        if (it.origStartBeat + delta < 0) delta = -it.origStartBeat;
        if (it.origStartBeat + it.origDurationBeats + delta > daw.totalBeats) {
          delta = daw.totalBeats - (it.origStartBeat + it.origDurationBeats);
        }
      }

      for (const it of d.items) {
        it.block.startBeat = Math.max(0, +(it.origStartBeat + delta).toFixed(4));
      }

      // Vertical cross-track move when dragging a single clip
      if (d.items.length === 1) {
        const it = d.primary;
        const lanes = dawTracksEl.querySelectorAll("[data-track-lane]");
        for (const lane of lanes) {
          const r = lane.getBoundingClientRect();
          if (e.clientY >= r.top && e.clientY <= r.bottom) {
            const targetId = lane.dataset.trackId;
            const targetKind = lane.dataset.trackKind || "visual";
            if (targetId && targetId !== it.track.id && targetKind === it.clipKind) {
              const nextTr = daw.tracks.find((tr) => tr.id === targetId);
              if (nextTr) {
                it.track.blocks = it.track.blocks.filter((b) => b.id !== it.block.id);
                nextTr.blocks.push(it.block);
                it.track = nextTr;
              }
            }
            break;
          }
        }
      }
    } else if (d.mode === "resize-right") {
      const it = d.primary;
      const blk = it.block;
      let maxDur = daw.totalBeats - it.origStartBeat;
      if (blk.mode === "audio" && blk.audioId) {
        const entry = audioEngine.getMeta(blk.audioId);
        if (entry) {
          const availSec = Math.max(0.05, entry.duration - Number(blk.trimStartSec || 0));
          maxDur = Math.min(maxDur, daw.secToBeat(availSec));
        }
      }
      blk.durationBeats = Math.max(minDur, Math.min(maxDur, snapBeat(it.origDurationBeats + rawDeltaBeats)));
    } else if (d.mode === "resize-left") {
      const it = d.primary;
      const blk = it.block;
      const origEnd = it.origStartBeat + it.origDurationBeats;
      let minStart = 0;
      if (blk.mode === "audio") {
        const maxLeftShiftBeats = daw.secToBeat(it.origTrimStartSec);
        minStart = Math.max(0, it.origStartBeat - maxLeftShiftBeats);
      }
      const nextStart = Math.max(
        minStart,
        Math.min(origEnd - minDur, snapBeat(it.origStartBeat + rawDeltaBeats))
      );
      const actualDelta = nextStart - it.origStartBeat;
      blk.startBeat = nextStart;
      blk.durationBeats = +(origEnd - nextStart).toFixed(4);
      if (blk.mode === "audio") {
        blk.trimStartSec = Math.max(0, it.origTrimStartSec + daw.beatToSec(actualDelta));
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

  // --- Render DAW Tracks ---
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
      head.className = `w-36 sm:w-44 shrink-0 px-2 py-1.5 border-r border-[#E4E4E0] flex items-center justify-between gap-1 ${
        isAudioTrack ? "bg-[#F3F8F5]" : "bg-[#FAFAF8]"
      }`;

      const nameWrap = document.createElement("div");
      nameWrap.className = "flex items-center gap-1 min-w-0";

      const title = document.createElement("span");
      title.className = `text-xs font-semibold truncate ${
        isAudioTrack ? "text-[#1E6E42]" : "text-[#1A1A1D]"
      }`;
      title.style.opacity = audible ? "1" : "0.35";
      title.textContent = track.name;

      const kindTag = document.createElement("span");
      kindTag.className = "text-[10px] text-[#8A8A86]";
      kindTag.textContent = isAudioTrack ? "WAV" : "映像";

      nameWrap.append(title, kindTag);

      const btnRow = document.createElement("div");
      btnRow.className = "flex items-center gap-0.5 shrink-0";

      const mBtn = document.createElement("button");
      mBtn.type = "button";
      mBtn.textContent = "M";
      mBtn.title = "ミュート";
      mBtn.className = track.mute
        ? "w-5 h-5 rounded text-[10px] font-semibold bg-[#E53524] text-white"
        : "w-5 h-5 rounded text-[10px] bg-[#EDEDEA] text-[#737370]";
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
      sBtn.title = "ソロ";
      sBtn.className = track.solo
        ? "w-5 h-5 rounded text-[10px] font-semibold bg-[#1A1A1D] text-white"
        : "w-5 h-5 rounded text-[10px] bg-[#EDEDEA] text-[#737370]";
      sBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        track.solo = !track.solo;
        renderDawTracks();
        invalidateAndRerender();
        resyncAudioIfPlaying();
        scheduleSave();
      });

      const delTrBtn = document.createElement("button");
      delTrBtn.type = "button";
      delTrBtn.textContent = "×";
      delTrBtn.title = "トラックを削除";
      delTrBtn.dataset.deleteTrackId = track.id;
      delTrBtn.className =
        "w-5 h-5 rounded text-xs text-[#9A9A96] hover:bg-[#FEE2E2] hover:text-[#B91C1C] flex items-center justify-center";
      delTrBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteTrack(track.id);
      });

      btnRow.append(mBtn, sBtn, delTrBtn);
      head.append(nameWrap, btnRow);

      // Track Lane
      const lane = document.createElement("div");
      lane.className = `relative flex-1 ${
        isAudioTrack ? "h-12 bg-[#FBFDFB]" : "h-11 bg-white"
      } overflow-hidden touch-none cursor-crosshair`;
      lane.dataset.trackLane = "true";
      lane.dataset.trackId = track.id;
      lane.dataset.trackKind = isAudioTrack ? "audio" : "visual";
      lane.style.opacity = audible ? "1" : "0.35";

      for (let i = 1; i < bars; i++) {
        const gl = document.createElement("div");
        gl.className = "absolute top-0 bottom-0 border-l border-[#F0F0EC] pointer-events-none";
        gl.style.left = `${(i / bars) * 100}%`;
        lane.appendChild(gl);
      }

      // Drop target for Presets, WAVs, and OS Files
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

      // Clips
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

        const inner = document.createElement("div");
        inner.className = "relative z-[2] h-full px-2.5 flex flex-col justify-center pointer-events-none";

        const label = document.createElement("span");
        label.className = "text-[11px] font-semibold leading-tight truncate drop-shadow-xs";
        label.textContent = blk.name;

        const sub = document.createElement("span");
        sub.className = "text-[10px] tabular-nums opacity-85 leading-tight truncate";
        sub.textContent =
          blk.mode === "audio"
            ? `WAV · ${durationBeats.toFixed(1)}拍`
            : `${blk.mode === "hybrid" ? "GROUP" : blk.mode.toUpperCase()} · ${durationBeats}拍`;

        inner.append(label, sub);
        clip.appendChild(inner);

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

  // --- Marquee Box Selection on Empty Track Area + Click-to-Seek ---
  dawTracksEl.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".daw-clip") || e.target.closest("button") || e.target.closest("select")) return;
    if (!e.target.closest("[data-track-lane]")) return;

    const cRect = dawTracksContainer.getBoundingClientRect();
    ui.marquee = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: e.clientX - cRect.left,
      startY: e.clientY - cRect.top,
      additive: e.shiftKey || e.metaKey || e.ctrlKey,
      baseSelection: new Set(ui.selectedBlockIds),
      active: false,
    };
    try {
      dawTracksEl.setPointerCapture(e.pointerId);
    } catch {}
  });

  dawTracksEl.addEventListener("pointermove", (e) => {
    const m = ui.marquee;
    if (!m || e.pointerId !== m.pointerId) return;

    const dx = e.clientX - m.startClientX;
    const dy = e.clientY - m.startClientY;
    if (!m.active && Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
    m.active = true;

    const cRect = dawTracksContainer.getBoundingClientRect();
    const curX = e.clientX - cRect.left;
    const curY = e.clientY - cRect.top;

    const left = Math.min(m.startX, curX);
    const top = Math.min(m.startY, curY);
    const width = Math.abs(curX - m.startX);
    const height = Math.abs(curY - m.startY);

    dawMarquee.classList.remove("hidden");
    dawMarquee.style.left = `${left}px`;
    dawMarquee.style.top = `${top}px`;
    dawMarquee.style.width = `${width}px`;
    dawMarquee.style.height = `${height}px`;

    const selRect = {
      left: Math.min(m.startClientX, e.clientX),
      right: Math.max(m.startClientX, e.clientX),
      top: Math.min(m.startClientY, e.clientY),
      bottom: Math.max(m.startClientY, e.clientY),
    };

    const nextSel = m.additive ? new Set(m.baseSelection) : new Set();
    dawTracksEl.querySelectorAll(".daw-clip").forEach((el) => {
      const r = el.getBoundingClientRect();
      const overlaps =
        r.left <= selRect.right &&
        r.right >= selRect.left &&
        r.top <= selRect.bottom &&
        r.bottom >= selRect.top;
      if (overlaps) nextSel.add(el.dataset.blockId);
    });
    ui.selectedBlockIds = nextSel;
    highlightActiveClips(timeline.currentFrame * DT);
  });

  const endMarquee = (e) => {
    const m = ui.marquee;
    if (!m || e.pointerId !== m.pointerId) return;
    ui.marquee = null;
    dawMarquee.classList.add("hidden");

    if (!m.active) {
      // Plain click on empty track lane -> seek playhead to click position
      scrubFromClientX(e.clientX);
    } else {
      renderInspector();
    }
  };
  dawTracksEl.addEventListener("pointerup", endMarquee);
  dawTracksEl.addEventListener("pointercancel", endMarquee);

  // --- INSPECT TAB ---
  function updateInspectorTimingMeta() {
    const found = getSingleSelected();
    if (!found) return;
    const { track, block } = found;
    const { startBeat, durationBeats } = daw.getBlockTiming(block);
    const extra =
      block.mode === "audio" && block.trimStartSec
        ? ` · 開始点 ${Number(block.trimStartSec).toFixed(2)}s`
        : "";
    inspTimingMeta.textContent = `TR ${track.name} · 開始 ${startBeat}拍 · 長さ ${durationBeats}拍${extra}`;
  }

  function renderParamSlidersForBlock(block) {
    paramSlidersEl.innerHTML = "";

    if (block.mode === "audio") {
      paramSavePresetBtn.classList.add("hidden");
      const curVal = block.params && block.params.gain !== undefined ? block.params.gain : 1.0;
      const wrap = document.createElement("label");
      wrap.className = "block space-y-1";
      const head = document.createElement("div");
      head.className = "flex items-center justify-between text-xs";
      const name = document.createElement("span");
      name.className = "text-[#525250]";
      name.textContent = "音量 (Gain)";
      const valSpan = document.createElement("span");
      valSpan.className = "tabular-nums text-[#1A1A1D] font-semibold";
      valSpan.textContent = Number(curVal).toFixed(2);
      head.append(name, valSpan);

      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "2";
      input.step = "0.02";
      input.value = String(curVal);
      input.className = "w-full accent-[#1A1A1D]";
      input.addEventListener("input", () => {
        const v = Number(input.value);
        block.params.gain = v;
        valSpan.textContent = v.toFixed(2);
        resyncAudioIfPlaying();
        scheduleSave();
      });
      wrap.append(head, input);
      paramSlidersEl.appendChild(wrap);
      return;
    }

    const preset = store.presets[block.presetId];
    const isGroup = preset && preset.kind === "group";
    paramSavePresetBtn.classList.toggle("hidden", Boolean(isGroup));

    if (isGroup) {
      const info = document.createElement("div");
      info.className = "rounded border border-[#E4E4E0] bg-[#FAFAF8] p-2.5 text-xs text-[#525250] space-y-1";
      const title = document.createElement("div");
      title.className = "font-semibold text-[#1A1A1D]";
      title.textContent = `内包ブロック (${(preset.children || []).length}個)`;
      info.appendChild(title);
      (preset.children || []).forEach((ch) => {
        const line = document.createElement("div");
        line.className = "text-[11px] tabular-nums text-[#6B6B68]";
        line.textContent = `・${ch.name} (+${ch.offsetBeat}拍 / ${ch.durationBeats}拍)`;
        info.appendChild(line);
      });
      paramSlidersEl.appendChild(info);
      return;
    }

    const defs = (preset && Array.isArray(preset.paramDefs) && preset.paramDefs) || [];
    if (defs.length === 0) {
      const empty = document.createElement("p");
      empty.className = "text-xs text-[#8A8A86]";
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
        head.className = "flex items-center justify-between text-xs";
        const name = document.createElement("span");
        name.className = "text-[#525250]";
        name.textContent = spec.label || spec.key;
        head.append(name);

        const sel = document.createElement("select");
        sel.className =
          "w-full px-2 py-1 rounded border border-[#E4E4E0] text-xs bg-[#FAFAF8] text-[#1A1A1D]";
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
      head.className = "flex items-center justify-between text-xs";

      const name = document.createElement("span");
      name.className = "text-[#525250]";
      name.textContent = spec.label || spec.key;

      const valSpan = document.createElement("span");
      valSpan.className = "tabular-nums text-[#1A1A1D] font-semibold";
      valSpan.textContent = Number(curVal ?? 0).toFixed(digits);

      head.append(name, valSpan);

      const input = document.createElement("input");
      input.type = "range";
      input.min = String(spec.min ?? 0);
      input.max = String(spec.max ?? 1);
      input.step = String(spec.step ?? 0.01);
      input.value = String(curVal ?? 0);
      input.className = "w-full accent-[#1A1A1D]";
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
    const entries = getSelectedEntries();
    if (entries.length === 0) {
      inspEmpty.classList.remove("hidden");
      inspMulti.classList.add("hidden");
      inspBody.classList.add("hidden");
      return;
    }

    if (entries.length > 1) {
      inspEmpty.classList.add("hidden");
      inspBody.classList.add("hidden");
      inspMulti.classList.remove("hidden");

      const visualCount = entries.filter((e) => e.block.mode !== "audio").length;
      multiCountLabel.textContent = `${entries.length}個のブロックを選択中`;
      multiGroupBtn.disabled = visualCount < 2;
      multiGroupBtn.style.opacity = visualCount < 2 ? "0.45" : "1";

      multiListEl.innerHTML = "";
      entries.forEach(({ track, block }) => {
        const item = document.createElement("div");
        item.className =
          "px-2.5 py-1.5 rounded border border-[#E4E4E0] bg-white flex items-center justify-between text-xs";
        const nm = document.createElement("span");
        nm.className = "font-medium text-[#1A1A1D] truncate";
        nm.textContent = block.name;
        const meta = document.createElement("span");
        meta.className = "text-[11px] tabular-nums text-[#737370] shrink-0";
        meta.textContent = `TR ${track.name} · ${block.startBeat}拍`;
        item.append(nm, meta);
        multiListEl.appendChild(item);
      });
      return;
    }

    inspEmpty.classList.add("hidden");
    inspMulti.classList.add("hidden");
    inspBody.classList.remove("hidden");

    const { block } = entries[0];
    inspNameInput.value = block.name || "";
    inspModeBadge.textContent =
      block.mode === "audio" ? "WAV" : block.mode === "hybrid" ? "GROUP" : (block.mode || "2d").toUpperCase();

    inspSticky.className =
      block.mode === "audio"
        ? "hidden"
        : block.sticky
        ? "px-2 py-1 rounded text-[11px] font-medium bg-[#1A1A1D] text-white"
        : "px-2 py-1 rounded text-[11px] bg-[#EDEDEA] text-[#737370]";

    inspToggle.textContent = block.enabled ? "ON" : "OFF";
    inspToggle.className = block.enabled
      ? "px-2 py-1 rounded text-[11px] font-medium bg-[#1A1A1D] text-white"
      : "px-2 py-1 rounded text-[11px] font-medium bg-[#E53524] text-white";

    updateInspectorTimingMeta();
    renderParamSlidersForBlock(block);
  }

  function mutateSelectedBlock(mutator) {
    const found = getSingleSelected();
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
    const found = getSingleSelected();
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
    const found = getSingleSelected();
    if (!found) return;
    const src = found.block;
    const preset = src.presetId ? store.presets[src.presetId] : null;
    const clone = {
      ...JSON.parse(
        JSON.stringify({
          ...src,
          fn: undefined,
          onStep: undefined,
          onRender3D: undefined,
          onRender2D: undefined,
        })
      ),
      id: slugifyId(src.name, src.mode === "audio" ? "wav" : "clip"),
      name: `${src.name} コピー`,
      startBeat: Math.min(daw.totalBeats - 1, +(src.startBeat + 1).toFixed(3)),
    };
    attachRunner(clone, preset);
    found.track.blocks.push(clone);
    setSingleSelection(clone.id);
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    resyncAudioIfPlaying();
    scheduleSave();
  });

  inspDel.addEventListener("click", deleteSelectedBlocks);

  paramResetBtn.addEventListener("click", () => {
    const found = getSingleSelected();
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
    const found = getSingleSelected();
    if (!found) return;
    const text = JSON.stringify(found.block.params || {}, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      paramCopyBtn.textContent = "コピー済";
      setTimeout(() => {
        paramCopyBtn.textContent = "JSON";
      }, 1200);
    } catch {
      window.prompt("パラメータ JSON:", text);
    }
  });

  paramSavePresetBtn.addEventListener("click", async () => {
    const found = getSingleSelected();
    if (!found || found.block.mode === "audio") return;
    const srcPreset = store.presets[found.block.presetId];
    if (!srcPreset) return;

    const newName = window.prompt("プリセット名を入力", `${found.block.name} プリセット`);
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
        "rounded border border-[#E4E4E0] bg-[#FAFAF8] hover:border-[#1A1A1D] px-2.5 py-2 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing";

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
      dot.style.backgroundColor = preset.color || "#1A1A1D";

      const name = document.createElement("span");
      name.className = "text-xs font-semibold text-[#1A1A1D] truncate";
      name.textContent = preset.name;

      const modeTag = document.createElement("span");
      modeTag.className =
        preset.kind === "group"
          ? "px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#E8ECF8] text-[#304682] shrink-0"
          : "px-1.5 py-0.5 rounded text-[10px] bg-[#EDEDEA] text-[#525250] shrink-0";
      modeTag.textContent = preset.kind === "group" ? "グループ" : (preset.mode || "2d").toUpperCase();

      top.append(dot, name, modeTag);
      left.appendChild(top);

      if (preset.description) {
        const desc = document.createElement("div");
        desc.className = "text-[11px] text-[#737370] mt-0.5 truncate";
        desc.textContent = preset.description;
        left.appendChild(desc);
      }

      const actions = document.createElement("div");
      actions.className = "flex items-center gap-1 shrink-0";

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.textContent = "+";
      addBtn.title = "トラックに配置";
      addBtn.className = "w-6 h-6 rounded text-xs font-semibold bg-[#1A1A1D] text-white";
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
        expBtn.className = "w-6 h-6 rounded text-xs bg-[#EDEDEA] text-[#1A1A1D]";
        expBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          downloadJson(`${preset.id}.json`, preset);
        });
        actions.appendChild(expBtn);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.textContent = "×";
        delBtn.title = "プリセットを削除";
        delBtn.className = "w-6 h-6 rounded text-xs bg-[#FEE2E2] text-[#B91C1C]";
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
      empty.className = "text-[11px] text-[#9A9A96] py-1";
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
      nm.className = "text-xs font-semibold text-[#1E6E42] truncate";
      nm.textContent = meta.name;
      const dur = document.createElement("div");
      dur.className = "text-[11px] tabular-nums text-[#527C65]";
      dur.textContent = entry ? `${entry.duration.toFixed(2)}s` : "WAV";
      left.append(nm, dur);

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.textContent = "+";
      addBtn.title = "音声トラックに配置";
      addBtn.className = "w-6 h-6 rounded text-xs font-semibold bg-[#1E6E42] text-white shrink-0";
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
      localFsBadge.textContent = `接続中: ${store.localFs.folderName}`;
      localFsBadge.className = "text-[10px] px-1.5 py-0.5 rounded bg-[#E6F4EA] text-[#1E6E42]";
      localFsDisconnect.classList.remove("hidden");
    } else {
      localFsBadge.textContent = isLocalFsSupported() ? "ブラウザ保存" : "JSONモード";
      localFsBadge.className = "text-[10px] px-1.5 py-0.5 rounded bg-[#EDEDEA] text-[#737370]";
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
    headerProjectTitle.textContent = daw.title;

    Object.values(store.projects).forEach((proj) => {
      const isCurrent = proj.id === activeId;
      const item = document.createElement("button");
      item.type = "button";
      item.className = isCurrent
        ? "w-full text-left px-2.5 py-1.5 rounded border border-[#1A1A1D] bg-[#FAFAF8] flex items-center justify-between gap-2"
        : "w-full text-left px-2.5 py-1.5 rounded border border-[#E4E4E0] bg-white hover:bg-[#FAFAF8] flex items-center justify-between gap-2";

      const title = document.createElement("span");
      title.className = "text-xs font-semibold text-[#1A1A1D] truncate";
      title.textContent = proj.title || proj.id;

      const meta = document.createElement("span");
      meta.className = "text-[11px] tabular-nums text-[#737370] shrink-0";
      const blkCount = (proj.tracks || []).reduce((s, t) => s + (t.blocks ? t.blocks.length : 0), 0);
      meta.textContent = `${proj.bpm} BPM · ${blkCount}個`;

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
    const blank = createBlankProjectData(id, `新規プロジェクト ${Object.keys(store.projects).length + 1}`);
    store.putProject(blank);
    loadProjectIntoEngine(blank);
    await store.persist();
  });

  projDupBtn.addEventListener("click", async () => {
    await saveNow();
    const copy = JSON.parse(JSON.stringify(daw.serialize()));
    copy.id = slugifyId(copy.title, "proj");
    copy.title = `${copy.title} コピー`;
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
    daw.title = projTitleInput.value.trim() || "無題";
    headerProjectTitle.textContent = daw.title;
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
    downloadJson(`${store.activeProjectId}.vt.json`, bundle);
    projIoStatus.textContent = "プロジェクトJSONを保存しました";
  });

  projImportInput.addEventListener("change", async (e) => {
    await ingestDroppedFiles(e.target.files);
    projImportInput.value = "";
  });

  // --- Ruler Scrubbing ---
  function scrubFromClientX(clientX) {
    const rect = dawTimelineCol.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    ui.floatFrame = Math.round(frac * timeline.totalFrames);
    renderAtFrame(ui.floatFrame);
    resyncAudioIfPlaying();
  }

  dawTimelineCol.addEventListener("pointerdown", (e) => {
    ui.isScrubbing = true;
    dawTimelineCol.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  });
  dawTimelineCol.addEventListener("pointermove", (e) => {
    if (!ui.isScrubbing) return;
    scrubFromClientX(e.clientX);
  });
  const endScrub = () => {
    ui.isScrubbing = false;
  };
  dawTimelineCol.addEventListener("pointerup", endScrub);
  dawTimelineCol.addEventListener("pointercancel", endScrub);

  // --- Resize ---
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
    const label = ui.isPlaying ? "停止" : "再生";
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

  // --- Keyboard Shortcuts (Space, Cmd/Ctrl+C, Cmd/Ctrl+V, Delete/Backspace, Esc) ---
  window.addEventListener("keydown", (e) => {
    const typing =
      document.activeElement &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);

    if (e.key === "Escape") {
      if (ui.isFullscreen) {
        setFullscreen(false);
      } else if (ui.selectedBlockIds.size > 0) {
        ui.selectedBlockIds.clear();
        renderDawTracks();
        renderInspector();
      }
      return;
    }

    if (typing) return;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
      if (ui.selectedBlockIds.size > 0) {
        e.preventDefault();
        copySelectedBlocks();
      }
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
      if (ui.clipboard.length > 0) {
        e.preventDefault();
        pasteClipboardBlocks();
      }
    } else if (e.code === "Space") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (ui.selectedBlockIds.size > 0) {
        e.preventDefault();
        deleteSelectedBlocks();
      }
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
      selectedCount: ui.selectedBlockIds.size,
      presetCount: Object.keys(store.presets).length,
      webgl: stage3d.available,
    };
  };

  window.__DAW_GROUP_SELECTED__ = (name) => groupSelectedBlocks(name);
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

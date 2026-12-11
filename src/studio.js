// ============================================================================
// src/studio.js — Decoupled DAW MV Video Editor Runtime
// Features:
//   1. Project Persistence (IndexedDB / localStorage auto-save + JSON Export/Import)
//   2. Full DAW Timeline Editing (tracks, clips, timing, per-block parameters)
//   3. Decoupled Block Preset Library + Real-Time Live JS/GLSL Code Editor
//   4. GitHub Direct Sync (data/projects/*.json & data/blocks/*.json)
//   5. Mobile-safe Sticky Preview & Fullscreen Mode
// ============================================================================

import { AccumulationTimeline, FPS, DT } from "./engine/timeline.js";
import { Stage3D } from "./engine/stage3d.js";
import { DawEngine, ThreeBlockRegistry } from "./engine/daw.js";
import { createBlankProjectData } from "./project.js";
import {
  compilePresetCode,
  hydrateProject,
  resolvePresetRunner,
  slugifyId,
} from "./blocks/presets.js";
import { StudioStore } from "./storage/store.js";
import {
  loadGitHubConfig,
  saveGitHubConfig,
  pullFromGitHub,
  pushToGitHub,
} from "./storage/githubSync.js";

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

  const addTrackBtn = document.getElementById("add-track-btn");
  const dawRuler = document.getElementById("daw-ruler");
  const dawTracksEl = document.getElementById("daw-tracks");
  const dawPlayhead = document.getElementById("daw-playhead");
  const dawTimelineCol = document.getElementById("daw-timeline-col");

  const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));
  const tabPanels = {
    inspect: document.getElementById("tab-inspect"),
    blocks: document.getElementById("tab-blocks"),
    project: document.getElementById("tab-project"),
    sync: document.getElementById("tab-sync"),
  };

  // Inspect Tab
  const inspEmpty = document.getElementById("insp-empty");
  const inspGoBlocks = document.getElementById("insp-go-blocks");
  const inspBody = document.getElementById("insp-body");
  const inspNameInput = document.getElementById("insp-name-input");
  const inspModeBadge = document.getElementById("insp-mode-badge");
  const inspTrackSelect = document.getElementById("insp-track-select");
  const inspJump = document.getElementById("insp-jump");
  const inspSticky = document.getElementById("insp-sticky");
  const inspToggle = document.getElementById("insp-toggle");
  const inspStartM1 = document.getElementById("insp-start-m1");
  const inspStartMQ = document.getElementById("insp-start-mq");
  const inspStartVal = document.getElementById("insp-start-val");
  const inspStartPQ = document.getElementById("insp-start-pq");
  const inspStartP1 = document.getElementById("insp-start-p1");
  const inspDurM1 = document.getElementById("insp-dur-m1");
  const inspDurMQ = document.getElementById("insp-dur-mq");
  const inspDurVal = document.getElementById("insp-dur-val");
  const inspDurPQ = document.getElementById("insp-dur-pq");
  const inspDurP1 = document.getElementById("insp-dur-p1");
  const inspEditCode = document.getElementById("insp-edit-code");
  const inspDup = document.getElementById("insp-dup");
  const inspDel = document.getElementById("insp-del");
  const paramSavePresetBtn = document.getElementById("param-save-preset");
  const paramResetBtn = document.getElementById("param-reset");
  const paramCopyBtn = document.getElementById("param-copy");
  const paramSlidersEl = document.getElementById("param-sliders");

  // Blocks Tab
  const targetTrackBadge = document.getElementById("target-track-badge");
  const presetNewBtn = document.getElementById("preset-new-btn");
  const presetListEl = document.getElementById("preset-list");
  const codeEditorCard = document.getElementById("code-editor-card");
  const ceName = document.getElementById("ce-name");
  const ceMode = document.getElementById("ce-mode");
  const ceColor = document.getElementById("ce-color");
  const ceIdLabel = document.getElementById("ce-id-label");
  const ceCode = document.getElementById("ce-code");
  const ceParamDefs = document.getElementById("ce-paramdefs");
  const ceStatus = document.getElementById("ce-status");
  const codeApplyBtn = document.getElementById("code-apply-btn");
  const codeExportBtn = document.getElementById("code-export-btn");

  // Project Tab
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

  // Sync Tab
  const ghOwner = document.getElementById("gh-owner");
  const ghRepo = document.getElementById("gh-repo");
  const ghBranch = document.getElementById("gh-branch");
  const ghToken = document.getElementById("gh-token");
  const ghPushBtn = document.getElementById("gh-push-btn");
  const ghPullBtn = document.getElementById("gh-pull-btn");
  const ghStatusEl = document.getElementById("gh-status");

  // --- Initialize Storage & Active Project ---
  const store = new StudioStore();
  await store.init();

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
    targetTrackId: daw.tracks[0] ? daw.tracks[0].id : null,
    editingPresetId: null,
    isScrubbing: false,
    cssW: 360,
    cssH: 202,
    dpr: 1,
    floatFrame: 0,
    manualMode: false,
    saveTimer: null,
  };

  // Auto-select first block if available so parameters are immediately accessible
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

  // --- Auto-save ---
  function scheduleSave() {
    saveStatusEl.textContent = "SAVING...";
    store.putProject(daw.serialize());
    if (ui.saveTimer) clearTimeout(ui.saveTimer);
    ui.saveTimer = setTimeout(async () => {
      await store.persist();
      saveStatusEl.textContent = "SAVED";
    }, 220);
  }

  async function saveNow() {
    if (ui.saveTimer) {
      clearTimeout(ui.saveTimer);
      ui.saveTimer = null;
    }
    store.putProject(daw.serialize());
    await store.persist();
    saveStatusEl.textContent = "SAVED";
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

  // --- Core Render ---
  function renderAtFrame(rawFrame) {
    frameErrors = [];
    const targetFrame = Math.max(0, Math.min(timeline.totalFrames, Math.floor(rawFrame)));
    const { frame, t, state } = timeline.seekToFrame(targetFrame);

    // 1) Three.js 3D active blocks
    daw.run3DFrame(stage3d, threeRegistry, state, frame);

    // 2) Composite Persistent 2D Accumulation + Live 2D/FX blocks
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
    showRuntimeErrors(frameErrors);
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

  function rehydrateBlocksForPreset(presetId) {
    const preset = store.presets[presetId];
    if (!preset) return;
    for (const tr of daw.tracks) {
      for (const blk of tr.blocks) {
        if (blk.presetId === presetId) {
          threeRegistry.disposeClip(blk.id);
          blk.mode = preset.mode || blk.mode;
          blk.color = preset.color || blk.color;
          const merged = {
            ...(preset.defaults ? JSON.parse(JSON.stringify(preset.defaults)) : {}),
            ...(blk.params || {}),
          };
          blk.params = merged;
          const resolved = resolvePresetRunner(preset);
          blk.fn = resolved.ok ? resolved.fn : () => {};
        }
      }
    }
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
  }

  function loadProjectIntoEngine(projectData) {
    threeRegistry.disposeAll();
    const { project: hydrated, errors } = hydrateProject(projectData, store.presets);
    daw.loadProject(hydrated);
    stageBox.style.backgroundColor = daw.background;
    bpmInput.value = String(daw.bpm);
    timeline.setDuration(daw.duration);
    ui.floatFrame = 0;
    ui.targetTrackId = daw.tracks[0] ? daw.tracks[0].id : null;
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
        ? "tab-btn py-1.5 rounded text-[11px] font-mono font-semibold bg-white text-[#111114] shadow-xs"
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
    scheduleSave();
  }

  bpmInput.value = String(daw.bpm);
  bpmInput.addEventListener("change", () => applyBpm(bpmInput.value));
  bpmMinus.addEventListener("click", () => applyBpm(daw.bpm - 2));
  bpmPlus.addEventListener("click", () => applyBpm(daw.bpm + 2));

  // --- DAW Ruler & Tracks ---
  function renderDawRuler() {
    dawRuler.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));
    const step = bars > 16 ? 2 : 1;
    for (let i = 0; i <= bars; i++) {
      const tick = document.createElement("div");
      tick.className =
        "absolute top-0 bottom-0 border-l border-[#E4E4E0] pl-1 text-[10px] font-mono text-[#8A8A86] select-none pointer-events-none flex items-center";
      tick.style.left = `${(i / bars) * 100}%`;
      if (i < bars && i % step === 0) tick.textContent = String(i + 1);
      dawRuler.appendChild(tick);
    }
  }

  function updateTargetTrackBadge() {
    const tr = daw.tracks.find((t) => t.id === ui.targetTrackId) || daw.tracks[0];
    if (tr) {
      ui.targetTrackId = tr.id;
      targetTrackBadge.textContent = `追加先: TR ${tr.name}`;
    }
  }

  function renderDawTracks() {
    dawTracksEl.innerHTML = "";
    const bars = Math.max(1, Math.round(daw.totalBeats / 4));
    updateTargetTrackBadge();

    daw.tracks.forEach((track) => {
      const audible = daw.isTrackAudible(track);
      const isTarget = track.id === ui.targetTrackId;
      const row = document.createElement("div");
      row.className = "flex items-stretch border-b border-[#E4E4E0] last:border-b-0";

      const head = document.createElement("div");
      head.className = `w-20 sm:w-24 shrink-0 px-1.5 py-1.5 border-r border-[#E4E4E0] flex items-center justify-between gap-1 cursor-pointer ${
        isTarget ? "bg-[#EFEFEA]" : "bg-[#FAFAF8]"
      }`;
      head.addEventListener("click", () => {
        ui.targetTrackId = track.id;
        renderDawTracks();
      });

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
        scheduleSave();
      });

      btnRow.append(mBtn, sBtn);
      head.append(title, btnRow);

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
          ui.selectedBlockId = blk.id;
          ui.targetTrackId = track.id;
          renderDawTracks();
          renderInspector();
          switchTab("inspect");
          highlightActiveClips(timeline.currentFrame * DT);
        });

        lane.appendChild(clip);
      });

      row.append(head, lane);
      dawTracksEl.appendChild(row);
    });

    highlightActiveClips(timeline.currentFrame * DT);
  }

  addTrackBtn.addEventListener("click", () => {
    const nextNum = daw.tracks.length + 1;
    const tr = {
      id: `tr-${Date.now().toString(36)}`,
      name: String(nextNum).padStart(2, "0"),
      mute: false,
      solo: false,
      blocks: [],
    };
    daw.tracks.push(tr);
    ui.targetTrackId = tr.id;
    renderDawTracks();
    renderInspector();
    scheduleSave();
  });

  // --- INSPECT TAB (Block Timing + Dynamic Per-Block Parameters) ---
  function renderParamSlidersForBlock(block) {
    paramSlidersEl.innerHTML = "";
    const preset = store.presets[block.presetId];
    const defs = (preset && Array.isArray(preset.paramDefs) && preset.paramDefs) || [];

    if (defs.length === 0) {
      const empty = document.createElement("p");
      empty.className = "text-[11px] font-mono text-[#8A8A86] col-span-full";
      empty.textContent = "このブロックにパラメータ定義はありません（CODE編集から paramDefs を追加できます）";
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
        sel.className = "w-full px-2 py-1 rounded border border-[#E4E4E0] text-xs font-mono bg-[#FAFAF8] text-[#111114]";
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

    const { track, block } = found;
    const { startBeat, durationBeats } = daw.getBlockTiming(block);

    inspNameInput.value = block.name || "";
    inspModeBadge.textContent = (block.mode || "2d").toUpperCase();

    inspTrackSelect.innerHTML = "";
    daw.tracks.forEach((tr) => {
      const opt = document.createElement("option");
      opt.value = tr.id;
      opt.textContent = `TR ${tr.name}`;
      if (tr.id === track.id) opt.selected = true;
      inspTrackSelect.appendChild(opt);
    });

    inspStartVal.textContent = `${startBeat}b`;
    inspDurVal.textContent = `${durationBeats}b`;

    inspSticky.className = block.sticky
      ? "px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#111114] text-white"
      : "px-2 py-1 rounded text-[11px] font-mono bg-[#EDEDEA] text-[#737370]";

    inspToggle.textContent = block.enabled ? "ON" : "OFF";
    inspToggle.className = block.enabled
      ? "px-2 py-1 rounded text-[11px] font-mono font-semibold bg-[#111114] text-white"
      : "px-2 py-1 rounded text-[11px] font-mono font-medium bg-[#E53524] text-white";

    renderParamSlidersForBlock(block);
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
    renderInspector();
    invalidateAndRerender();
    scheduleSave();
  }

  inspNameInput.addEventListener("change", () =>
    mutateSelectedBlock((_, b) => {
      b.name = inspNameInput.value.trim() || "BLOCK";
    })
  );

  inspTrackSelect.addEventListener("change", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const nextTrack = daw.tracks.find((tr) => tr.id === inspTrackSelect.value);
    if (!nextTrack || nextTrack.id === found.track.id) return;
    found.track.blocks = found.track.blocks.filter((b) => b.id !== found.block.id);
    nextTrack.blocks.push(found.block);
    ui.targetTrackId = nextTrack.id;
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    scheduleSave();
  });

  inspJump.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const { startSec } = daw.getBlockTiming(found.block);
    ui.floatFrame = Math.round(startSec * FPS);
    renderAtFrame(ui.floatFrame);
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

  const nudgeStart = (delta) =>
    mutateSelectedBlock((_, b) => {
      b.startBeat = Math.max(0, Math.min(daw.totalBeats - 0.25, +(b.startBeat + delta).toFixed(3)));
    });

  const nudgeDur = (delta) =>
    mutateSelectedBlock((_, b) => {
      b.durationBeats = Math.max(
        0.25,
        Math.min(daw.totalBeats - b.startBeat, +(b.durationBeats + delta).toFixed(3))
      );
    });

  inspStartM1.addEventListener("click", () => nudgeStart(-1));
  inspStartMQ.addEventListener("click", () => nudgeStart(-0.25));
  inspStartPQ.addEventListener("click", () => nudgeStart(0.25));
  inspStartP1.addEventListener("click", () => nudgeStart(1));
  inspDurM1.addEventListener("click", () => nudgeDur(-1));
  inspDurMQ.addEventListener("click", () => nudgeDur(-0.25));
  inspDurPQ.addEventListener("click", () => nudgeDur(0.25));
  inspDurP1.addEventListener("click", () => nudgeDur(1));

  inspDup.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const src = found.block;
    const preset = store.presets[src.presetId];
    const resolved = resolvePresetRunner(preset);
    const clone = {
      ...JSON.parse(JSON.stringify({ ...src, fn: undefined })),
      id: slugifyId(src.name, "clip"),
      name: `${src.name} COPY`,
      startBeat: Math.min(daw.totalBeats - 1, +(src.startBeat + 1).toFixed(3)),
      fn: resolved.ok ? resolved.fn : () => {},
    };
    found.track.blocks.push(clone);
    ui.selectedBlockId = clone.id;
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    scheduleSave();
  });

  inspDel.addEventListener("click", () => {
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
    scheduleSave();
  });

  inspEditCode.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const preset = store.presets[found.block.presetId];
    if (preset && preset.source === "custom") {
      openPresetInCodeEditor(preset.id);
      switchTab("blocks");
    } else {
      // Built-in preset: open Blocks tab with a fresh custom template or show presets
      switchTab("blocks");
      ceStatus.textContent = "ビルトインブロックはそのまま利用するか、カスタムブロックを新規作成/編集してください。";
    }
  });

  paramResetBtn.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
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
      window.prompt("Block Parameters JSON:", text);
    }
  });

  paramSavePresetBtn.addEventListener("click", () => {
    const found = ui.selectedBlockId ? daw.findBlock(ui.selectedBlockId) : null;
    if (!found) return;
    const srcPreset = store.presets[found.block.presetId];
    if (!srcPreset) return;

    const newName = window.prompt("新しいプリセット名を入力してください", `${found.block.name} Preset`);
    if (!newName || !newName.trim()) return;

    if (srcPreset.source === "custom" && !srcPreset.baseBuiltinId) {
      const newPreset = {
        ...JSON.parse(JSON.stringify(srcPreset)),
        id: slugifyId(newName, "blk"),
        name: newName.trim(),
        defaults: JSON.parse(JSON.stringify(found.block.params || {})),
        source: "custom",
      };
      store.putPreset(newPreset);
      found.block.presetId = newPreset.id;
    } else {
      const baseId = srcPreset.baseBuiltinId || srcPreset.id;
      const newPreset = {
        id: slugifyId(newName, "blk"),
        name: newName.trim(),
        mode: found.block.mode,
        color: found.block.color || srcPreset.color,
        source: "custom",
        baseBuiltinId: baseId,
        description: `${srcPreset.name} プリセット`,
        paramDefs: JSON.parse(JSON.stringify(srcPreset.paramDefs || [])),
        defaults: JSON.parse(JSON.stringify(found.block.params || {})),
        code: "",
      };
      store.putPreset(newPreset);
      found.block.presetId = newPreset.id;
    }
    renderPresetList();
    scheduleSave();
  });

  // --- BLOCKS TAB (Decoupled Preset Library + Live Code Editor) ---
  function addBlockFromPreset(presetId) {
    const preset = store.presets[presetId];
    if (!preset) return;
    const track = daw.tracks.find((tr) => tr.id === ui.targetTrackId) || daw.tracks[0];
    if (!track) return;

    const curBeat = Math.floor(daw.secToBeat(timeline.currentFrame * DT) * 4) / 4;
    const startBeat = Math.max(0, Math.min(daw.totalBeats - 1, curBeat));
    const durationBeats = Math.min(8, Math.max(1, daw.totalBeats - startBeat));
    const resolved = resolvePresetRunner(preset);

    const newBlk = {
      id: slugifyId(preset.name, "clip"),
      name: preset.name.toUpperCase().slice(0, 18),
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

    track.blocks.push(newBlk);
    ui.selectedBlockId = newBlk.id;
    renderDawTracks();
    renderInspector();
    invalidateAndRerender();
    scheduleSave();
    switchTab("inspect");
  }

  function openPresetInCodeEditor(presetId) {
    const preset = store.presets[presetId];
    if (!preset || preset.source === "builtin") return;
    ui.editingPresetId = preset.id;
    codeEditorCard.classList.remove("hidden");
    ceName.value = preset.name || "";
    ceMode.value = preset.mode || "2d";
    ceColor.value = preset.color || "#3F7D6A";
    ceIdLabel.textContent = preset.id;
    ceCode.value = preset.code || "";
    ceParamDefs.value = JSON.stringify(preset.paramDefs || [], null, 2);
    ceStatus.className = "text-[11px] font-mono text-[#737370]";
    ceStatus.textContent = "編集後 APPLY LIVE でタイムライン上の全ブロックへ即時反映・保存されます。";
  }

  function renderPresetList() {
    presetListEl.innerHTML = "";
    const allPresets = Object.values(store.presets);

    allPresets.forEach((preset) => {
      const row = document.createElement("div");
      row.className =
        "rounded border border-[#E4E4E0] bg-[#FAFAF8] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2";

      const left = document.createElement("div");
      left.className = "min-w-0 flex-1";

      const topLine = document.createElement("div");
      topLine.className = "flex items-center gap-1.5 flex-wrap";

      const dot = document.createElement("span");
      dot.className = "w-2.5 h-2.5 rounded-full shrink-0";
      dot.style.backgroundColor = preset.color || "#111114";

      const name = document.createElement("span");
      name.className = "text-xs font-mono font-bold text-[#111114] truncate";
      name.textContent = preset.name;

      const modeTag = document.createElement("span");
      modeTag.className = "px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#EDEDEA] text-[#525250]";
      modeTag.textContent = (preset.mode || "2d").toUpperCase();

      const srcTag = document.createElement("span");
      srcTag.className =
        preset.source === "builtin"
          ? "px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#E6EDF5] text-[#2C5282]"
          : "px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#E6F4EA] text-[#1E6E42]";
      srcTag.textContent = preset.source === "builtin" ? "BUILTIN" : "CUSTOM";

      topLine.append(dot, name, modeTag, srcTag);

      if (preset.description) {
        const desc = document.createElement("div");
        desc.className = "text-[10px] text-[#737370] mt-0.5 truncate";
        desc.textContent = preset.description;
        left.append(topLine, desc);
      } else {
        left.append(topLine);
      }

      const actions = document.createElement("div");
      actions.className = "flex items-center gap-1 shrink-0";

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.textContent = "+ ADD";
      addBtn.className = "px-2 py-1 rounded text-[10px] font-mono font-semibold bg-[#111114] text-white";
      addBtn.addEventListener("click", () => addBlockFromPreset(preset.id));
      actions.appendChild(addBtn);

      if (preset.source === "custom") {
        if (!preset.baseBuiltinId) {
          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.textContent = "EDIT";
          editBtn.className = "px-2 py-1 rounded text-[10px] font-mono bg-[#EDEDEA] text-[#111114]";
          editBtn.addEventListener("click", () => openPresetInCodeEditor(preset.id));
          actions.appendChild(editBtn);

          const cloneBtn = document.createElement("button");
          cloneBtn.type = "button";
          cloneBtn.textContent = "CLONE";
          cloneBtn.className = "px-2 py-1 rounded text-[10px] font-mono bg-[#EDEDEA] text-[#111114]";
          cloneBtn.addEventListener("click", () => {
            const cloned = {
              ...JSON.parse(JSON.stringify(preset)),
              id: slugifyId(preset.name, "blk"),
              name: `${preset.name} Copy`,
              source: "custom",
            };
            store.putPreset(cloned);
            renderPresetList();
            openPresetInCodeEditor(cloned.id);
            scheduleSave();
          });
          actions.appendChild(cloneBtn);
        } else {
          const expBtn = document.createElement("button");
          expBtn.type = "button";
          expBtn.textContent = "JSON";
          expBtn.className = "px-2 py-1 rounded text-[10px] font-mono bg-[#EDEDEA] text-[#111114]";
          expBtn.addEventListener("click", () => downloadJson(`${preset.id}.json`, preset));
          actions.appendChild(expBtn);
        }

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.textContent = "DEL";
        delBtn.className = "px-2 py-1 rounded text-[10px] font-mono bg-[#FEE2E2] text-[#B91C1C]";
        delBtn.addEventListener("click", () => {
          store.deletePreset(preset.id);
          if (ui.editingPresetId === preset.id) {
            ui.editingPresetId = null;
            codeEditorCard.classList.add("hidden");
          }
          renderPresetList();
          scheduleSave();
        });
        actions.appendChild(delBtn);
      }

      row.append(left, actions);
      presetListEl.appendChild(row);
    });
  }

  presetNewBtn.addEventListener("click", () => {
    const newPreset = {
      id: slugifyId("custom", "blk"),
      name: "Custom Block",
      mode: "2d",
      color: "#3F7D6A",
      source: "custom",
      description: "カスタムJSブロック",
      paramDefs: [
        { key: "radius", label: "サイズ", type: "range", min: 10, max: 200, step: 2, digits: 0 },
        { key: "alpha", label: "不透明度", type: "range", min: 0.05, max: 1.0, step: 0.05, digits: 2 },
      ],
      defaults: { radius: 60, alpha: 0.9 },
      code: `// 2D 描画サンプル
const r = (params.radius ?? 60) * (0.7 + 0.3 * Math.sin(beat * Math.PI * 2));
ctx.save();
ctx.strokeStyle = \`rgba(255, 255, 255, \${params.alpha ?? 0.9})\`;
ctx.lineWidth = 2;
ctx.beginPath();
ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
ctx.stroke();
ctx.restore();`,
    };
    store.putPreset(newPreset);
    renderPresetList();
    openPresetInCodeEditor(newPreset.id);
    scheduleSave();
  });

  function applyLiveCodeEditor() {
    if (!ui.editingPresetId) return;
    const preset = store.presets[ui.editingPresetId];
    if (!preset) return;

    const codeText = ceCode.value;
    const compiled = compilePresetCode(codeText);
    if (!compiled.ok) {
      ceStatus.className = "text-[11px] font-mono text-[#B91C1C]";
      ceStatus.textContent = `構文エラー: ${compiled.error}`;
      return;
    }

    let parsedDefs = preset.paramDefs || [];
    try {
      const rawDefs = ceParamDefs.value.trim();
      if (rawDefs) {
        const candidate = JSON.parse(rawDefs);
        if (!Array.isArray(candidate)) throw new Error("paramDefs は配列にしてください");
        parsedDefs = candidate;
      }
    } catch (err) {
      ceStatus.className = "text-[11px] font-mono text-[#B91C1C]";
      ceStatus.textContent = `paramDefs JSONエラー: ${err.message}`;
      return;
    }

    const nextDefaults = { ...(preset.defaults || {}) };
    parsedDefs.forEach((d) => {
      if (d && d.key && nextDefaults[d.key] === undefined) {
        nextDefaults[d.key] = d.min !== undefined ? d.min : 0;
      }
    });

    preset.name = ceName.value.trim() || "Custom Block";
    preset.mode = ceMode.value;
    preset.color = ceColor.value || "#3F7D6A";
    preset.code = codeText;
    preset.paramDefs = parsedDefs;
    preset.defaults = nextDefaults;

    store.putPreset(preset);
    rehydrateBlocksForPreset(preset.id);
    renderPresetList();
    scheduleSave();

    ceStatus.className = "text-[11px] font-mono text-[#1E6E42]";
    ceStatus.textContent = `適用完了 (${new Date().toLocaleTimeString()})`;
  }

  codeApplyBtn.addEventListener("click", applyLiveCodeEditor);
  ceCode.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      applyLiveCodeEditor();
    }
  });

  codeExportBtn.addEventListener("click", () => {
    if (!ui.editingPresetId) return;
    const preset = store.presets[ui.editingPresetId];
    if (!preset) return;
    downloadJson(`${preset.id}.json`, preset);
  });

  // --- PROJECT TAB ---
  function renderProjectPanel() {
    projListEl.innerHTML = "";
    const activeId = store.activeProjectId;

    Object.values(store.projects).forEach((proj) => {
      const isCurrent = proj.id === activeId;
      const item = document.createElement("button");
      item.type = "button";
      item.className = isCurrent
        ? "w-full text-left px-2.5 py-2 rounded border border-[#111114] bg-[#FAFAF8] flex items-center justify-between gap-2"
        : "w-full text-left px-2.5 py-2 rounded border border-[#E4E4E0] bg-white hover:bg-[#FAFAF8] flex items-center justify-between gap-2";

      const title = document.createElement("span");
      title.className = "text-xs font-mono font-bold text-[#111114] truncate";
      title.textContent = proj.title || proj.id;

      const meta = document.createElement("span");
      meta.className = "text-[10px] font-mono text-[#737370] shrink-0";
      const blkCount = (proj.tracks || []).reduce((s, t) => s + (t.blocks ? t.blocks.length : 0), 0);
      meta.textContent = `${proj.bpm}BPM · ${proj.beats}b · ${blkCount}blk`;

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
    store.deleteProject(store.activeProjectId);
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
    projIoStatus.textContent = "JSONを書き出しました";
  });

  projImportInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = store.importBundle(parsed);
      await store.persist();
      if (res.kind === "project") {
        loadProjectIntoEngine(store.getActiveProject());
        projIoStatus.textContent = `プロジェクトを読み込みました: ${res.id}`;
      } else {
        renderPresetList();
        openPresetInCodeEditor(res.id);
        switchTab("blocks");
        projIoStatus.textContent = `ブロックプリセットを読み込みました: ${res.id}`;
      }
    } catch (err) {
      projIoStatus.textContent = `読み込みエラー: ${err.message}`;
    } finally {
      projImportInput.value = "";
    }
  });

  // --- SYNC TAB (GitHub Direct Sync) ---
  const ghCfg = loadGitHubConfig();
  ghOwner.value = ghCfg.owner;
  ghRepo.value = ghCfg.repo;
  ghBranch.value = ghCfg.branch;
  ghToken.value = ghCfg.token;

  function readGhFormConfig() {
    return saveGitHubConfig({
      owner: ghOwner.value,
      repo: ghRepo.value,
      branch: ghBranch.value,
      token: ghToken.value,
    });
  }

  [ghOwner, ghRepo, ghBranch, ghToken].forEach((el) => {
    el.addEventListener("change", readGhFormConfig);
  });

  ghPushBtn.addEventListener("click", async () => {
    const cfg = readGhFormConfig();
    ghPushBtn.disabled = true;
    ghStatusEl.textContent = "GitHub へ保存中...";
    try {
      await saveNow();
      const res = await pushToGitHub(
        cfg,
        { projects: store.projects, customPresets: store.getCustomPresets() },
        (msg) => {
          ghStatusEl.textContent = msg;
        }
      );
      ghStatusEl.textContent = `PUSH完了: 更新 ${res.updated}件 / 変更なし ${res.skipped}件 (Projects: ${res.projectCount}, Custom Blocks: ${res.blockCount})`;
    } catch (err) {
      ghStatusEl.textContent = `PUSHエラー: ${err.message}`;
    } finally {
      ghPushBtn.disabled = false;
    }
  });

  ghPullBtn.addEventListener("click", async () => {
    const cfg = readGhFormConfig();
    ghPullBtn.disabled = true;
    ghStatusEl.textContent = "GitHub から読み込み中...";
    try {
      const res = await pullFromGitHub(cfg);
      for (const [id, p] of Object.entries(res.customPresets)) {
        store.putPreset(p);
      }
      for (const [id, proj] of Object.entries(res.projects)) {
        store.projects[id] = proj;
      }
      if (!store.projects[store.activeProjectId]) {
        store.activeProjectId = Object.keys(store.projects)[0];
      }
      await store.persist();
      loadProjectIntoEngine(store.getActiveProject());
      ghStatusEl.textContent = `PULL完了: Projects ${res.counts.projects}件 / Custom Blocks ${res.counts.blocks}件 を同期しました`;
    } catch (err) {
      ghStatusEl.textContent = `PULLエラー: ${err.message}`;
    } finally {
      ghPullBtn.disabled = false;
    }
  });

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
      presetCount: Object.keys(store.presets).length,
      projectCount: Object.keys(store.projects).length,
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
      ui.floatFrame = (ui.floatFrame + dtSec * FPS) % (timeline.totalFrames + 1);
      renderAtFrame(Math.floor(ui.floatFrame));
    }

    requestAnimationFrame(tick);
  }

  renderDawRuler();
  renderDawTracks();
  renderInspector();
  renderPresetList();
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

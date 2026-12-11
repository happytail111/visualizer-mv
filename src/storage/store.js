// ============================================================================
// src/storage/store.js — Local Persistence (IndexedDB + File System Access API)
// Stores Projects, Unified File-Based Blocks (.json + .js), and WAV Audio Blobs
// strictly locally (browser storage + real-time PC local folder sync).
// No sample blocks or projects are bundled or fetched from the web.
// ============================================================================

import { mergePresetFiles } from "../blocks/presets.js";
import { createDefaultProjectData } from "../project.js";
import { LocalFolderBridge } from "./localFs.js";

const DB_NAME = "mv-studio-db";
const DB_VERSION = 2;
const LS_FALLBACK_KEY = "mv-studio-state-v1";
const STATE_SCHEMA_VERSION = 3;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) {
        db.createObjectStore("kv");
      }
      if (!db.objectStoreNames.contains("audio")) {
        db.createObjectStore("audio", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

async function idbGet(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const st = tx.objectStore(storeName);
    const req = key !== undefined ? st.put(value, key) : st.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function readRawState() {
  try {
    const val = await idbGet("kv", "workspace");
    if (val && typeof val === "object") return val;
  } catch {}
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

async function writeRawState(state) {
  let saved = false;
  try {
    await idbPut("kv", state, "workspace");
    saved = true;
  } catch {}
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    saved = true;
  } catch {}
  return saved;
}

function normalizePreset(preset) {
  const clean = mergePresetFiles(preset);
  delete clean.baseBuiltinId;
  delete clean.source;
  return clean;
}

function ensureAudioTrack(proj) {
  if (!proj || !Array.isArray(proj.tracks)) return proj;
  const hasAudio = proj.tracks.some((t) => t.kind === "audio");
  if (!hasAudio) {
    proj.tracks.push({
      id: "tr-a1",
      name: "A1",
      kind: "audio",
      mute: false,
      solo: false,
      blocks: [],
    });
  }
  return proj;
}

export class StudioStore {
  constructor() {
    this.projects = {};
    this.presets = {};
    this.audioMeta = {}; // audioId -> { id, name }
    this.activeProjectId = "project-1";
    this.localFs = new LocalFolderBridge();
  }

  async init() {
    const saved = await readRawState();

    const mergedPresets = {};
    const savedPresetMap = saved && (saved.presets || saved.customPresets);
    if (savedPresetMap && typeof savedPresetMap === "object") {
      for (const [id, p] of Object.entries(savedPresetMap)) {
        if (p && p.id) {
          mergedPresets[id] = normalizePreset(p);
        }
      }
    }
    this.presets = mergedPresets;

    const mergedProjects = {};
    if (saved && saved.projects && Object.keys(saved.projects).length > 0) {
      for (const [id, proj] of Object.entries(saved.projects)) {
        if (proj && proj.id) mergedProjects[id] = ensureAudioTrack(proj);
      }
    } else {
      const defProj = createDefaultProjectData();
      mergedProjects[defProj.id] = defProj;
    }
    this.projects = mergedProjects;

    if (saved && saved.activeProjectId && this.projects[saved.activeProjectId]) {
      this.activeProjectId = saved.activeProjectId;
    } else {
      this.activeProjectId = Object.keys(this.projects)[0];
    }

    return this;
  }

  async loadAllAudioBlobs() {
    try {
      const rows = await idbGetAll("audio");
      for (const row of rows) {
        if (row && row.id) this.audioMeta[row.id] = { id: row.id, name: row.name };
      }
      return rows;
    } catch {
      return [];
    }
  }

  async saveAudioBlob(audioId, name, arrayBuffer) {
    const copy = arrayBuffer.slice(0);
    this.audioMeta[audioId] = { id: audioId, name };
    try {
      await idbPut("audio", { id: audioId, name, data: copy, updatedAt: Date.now() });
    } catch {}
    if (this.localFs.connected) {
      try {
        await this.localFs.writeAudio(name, copy);
      } catch {}
    }
  }

  async _ingestAudioFiles(audioFiles, onAudioFile) {
    if (!audioFiles || audioFiles.length === 0) return;
    for (const af of audioFiles) {
      this.audioMeta[af.id] = { id: af.id, name: af.name };
      try {
        await idbPut("audio", { id: af.id, name: af.name, data: af.data.slice(0), updatedAt: Date.now() });
      } catch {}
      if (typeof onAudioFile === "function") {
        await onAudioFile(af);
      }
    }
  }

  async connectLocalFolder(onAudioFile) {
    const folderName = await this.localFs.connect();
    const loaded = await this.localFs.readAll();

    const loadedPresetIds = new Set();
    for (const [id, p] of Object.entries(loaded.presets)) {
      this.presets[id] = normalizePreset(p);
      if (!loaded.legacyPresetIds.has(id)) {
        loadedPresetIds.add(id);
      }
    }

    const loadedProjectIds = new Set();
    for (const [id, proj] of Object.entries(loaded.projects)) {
      this.projects[id] = ensureAudioTrack(proj);
      loadedProjectIds.add(id);
    }

    // If the folder had real projects and browser only had the untouched blank placeholder, switch to folder's project
    if (
      loadedProjectIds.size > 0 &&
      !loadedProjectIds.has(this.activeProjectId) &&
      this.activeProjectId === "project-1"
    ) {
      const placeholder = this.projects["project-1"];
      const isPlaceholderEmpty =
        placeholder &&
        (placeholder.tracks || []).every((tr) => !tr.blocks || tr.blocks.length === 0);
      if (isPlaceholderEmpty) {
        delete this.projects["project-1"];
        this.activeProjectId = Array.from(loadedProjectIds)[0];
      }
    }

    await this._ingestAudioFiles(loaded.audioFiles, onAudioFile);

    // Populate missing files & migrate any legacy single-JSON blocks into .json + .js pairs
    await this.localFs.writeWorkspaceSnapshot(this.projects, this.getAllPresets(), {
      skipProjectIds: loadedProjectIds,
      skipPresetIds: loadedPresetIds,
    });
    await this.persist();
    return {
      folderName,
      loadedProjects: Object.keys(loaded.projects).length,
      loadedBlocks: Object.keys(loaded.presets).length,
      totalBlocks: Object.keys(this.presets).length,
      loadedAudio: loaded.audioFiles.length,
    };
  }

  async reloadLocalFolder(onAudioFile) {
    if (!this.localFs.connected) {
      throw new Error("ローカルフォルダが接続されていません");
    }
    const loaded = await this.localFs.readAll();

    const nextPresets = {};
    for (const [id, p] of Object.entries(loaded.presets)) {
      nextPresets[id] = normalizePreset(p);
    }
    this.presets = nextPresets;

    if (Object.keys(loaded.projects).length > 0) {
      const nextProjects = {};
      for (const [id, proj] of Object.entries(loaded.projects)) {
        nextProjects[id] = ensureAudioTrack(proj);
      }
      this.projects = nextProjects;
      if (!this.projects[this.activeProjectId]) {
        this.activeProjectId = Object.keys(this.projects)[0];
      }
    }

    await this._ingestAudioFiles(loaded.audioFiles, onAudioFile);
    await this.persist();
    return {
      folderName: this.localFs.folderName,
      loadedProjects: Object.keys(loaded.projects).length,
      loadedBlocks: Object.keys(loaded.presets).length,
      loadedAudio: loaded.audioFiles.length,
    };
  }

  getAllPresets() {
    const out = {};
    for (const [id, p] of Object.entries(this.presets)) {
      if (p) out[id] = JSON.parse(JSON.stringify(p));
    }
    return out;
  }

  getActiveProject() {
    return this.projects[this.activeProjectId] || Object.values(this.projects)[0];
  }

  putProject(projectData) {
    this.projects[projectData.id] = JSON.parse(JSON.stringify(projectData));
    this.activeProjectId = projectData.id;
  }

  async deleteProject(projectId) {
    const ids = Object.keys(this.projects);
    if (ids.length <= 1) return false;
    delete this.projects[projectId];
    if (this.activeProjectId === projectId) {
      this.activeProjectId = Object.keys(this.projects)[0];
    }
    if (this.localFs.connected) {
      await this.localFs.deleteProject(projectId);
    }
    return true;
  }

  async putPreset(presetData) {
    const clean = normalizePreset(presetData);
    this.presets[clean.id] = clean;
    if (this.localFs.connected) {
      try {
        await this.localFs.writeBlockPreset(clean);
      } catch {}
    }
    return clean;
  }

  async deletePreset(presetId) {
    if (!this.presets[presetId]) return false;
    delete this.presets[presetId];
    if (this.localFs.connected) {
      await this.localFs.deleteBlockPreset(presetId);
    }
    return true;
  }

  async persist() {
    const ok = await writeRawState({
      version: STATE_SCHEMA_VERSION,
      activeProjectId: this.activeProjectId,
      projects: this.projects,
      presets: this.getAllPresets(),
      savedAt: new Date().toISOString(),
    });
    if (this.localFs.connected) {
      try {
        const active = this.getActiveProject();
        if (active) await this.localFs.writeProject(active);
      } catch {}
    }
    return ok;
  }

  exportProjectBundle(projectId = this.activeProjectId) {
    const project = this.projects[projectId];
    if (!project) return null;
    const usedIds = new Set();
    for (const tr of project.tracks || []) {
      for (const blk of tr.blocks || []) {
        if (blk.presetId) usedIds.add(blk.presetId);
      }
    }
    const presets = {};
    for (const id of usedIds) {
      const p = this.presets[id];
      if (p) {
        presets[id] = JSON.parse(JSON.stringify(p));
      }
    }
    return {
      app: "Visualizer Tool",
      format: "mv-studio-bundle-v1",
      exportedAt: new Date().toISOString(),
      project: JSON.parse(JSON.stringify(project)),
      presets,
    };
  }

  async importBundle(parsed, jsCode = null) {
    if (!parsed || typeof parsed !== "object") {
      throw new Error("JSONの形式が正しくありません");
    }
    if (parsed.format === "mv-studio-bundle-v1" && parsed.project) {
      if (parsed.presets && typeof parsed.presets === "object") {
        for (const [id, p] of Object.entries(parsed.presets)) {
          if (p) {
            await this.putPreset({ ...p, id });
          }
        }
      }
      const proj = ensureAudioTrack(parsed.project);
      if (!proj.id) proj.id = `proj-${Date.now().toString(36)}`;
      this.putProject(proj);
      return { kind: "project", id: proj.id };
    }
    if (Array.isArray(parsed.tracks)) {
      const proj = ensureAudioTrack({ ...parsed, id: parsed.id || `proj-${Date.now().toString(36)}` });
      this.putProject(proj);
      return { kind: "project", id: proj.id };
    }
    if (
      parsed.name &&
      (typeof parsed.code === "string" ||
        typeof jsCode === "string" ||
        parsed.codeFile ||
        parsed.baseBuiltinId ||
        parsed.kind === "group")
    ) {
      const id = parsed.id || `blk-${Date.now().toString(36)}`;
      const merged = mergePresetFiles({ ...parsed, id }, jsCode);
      await this.putPreset(merged);
      return { kind: "preset", id };
    }
    throw new Error("プロジェクトまたはブロックプリセットのJSONではありません");
  }
}

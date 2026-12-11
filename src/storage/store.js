// ============================================================================
// src/storage/store.js — Local Persistence (IndexedDB + File System Access API)
// Stores Projects, Decoupled Block Presets, and WAV Audio Blobs locally,
// with real-time disk sync whenever a PC local folder is connected.
// ============================================================================

import { BUILTIN_PRESETS, createDefaultPresetMap } from "../blocks/presets.js";
import { createDefaultProjectData } from "../project.js";
import { LocalFolderBridge } from "./localFs.js";

const DB_NAME = "mv-studio-db";
const DB_VERSION = 2;
const LS_FALLBACK_KEY = "mv-studio-state-v1";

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

async function fetchRepoSeedData() {
  try {
    const mRes = await fetch("./data/manifest.json", { cache: "no-cache" });
    if (!mRes.ok) return null;
    const manifest = await mRes.json();
    const projects = {};
    const customPresets = {};

    await Promise.all(
      (manifest.projects || []).map(async (id) => {
        try {
          const r = await fetch(`./data/projects/${encodeURIComponent(id)}.json`, { cache: "no-cache" });
          if (r.ok) {
            const p = await r.json();
            if (p && p.id) projects[p.id] = p;
          }
        } catch {}
      })
    );

    await Promise.all(
      (manifest.blocks || []).map(async (id) => {
        try {
          const r = await fetch(`./data/blocks/${encodeURIComponent(id)}.json`, { cache: "no-cache" });
          if (r.ok) {
            const b = await r.json();
            if (b && b.id) customPresets[b.id] = { ...b, source: "custom" };
          }
        } catch {}
      })
    );

    return { projects, customPresets };
  } catch {
    return null;
  }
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
    this.presets = createDefaultPresetMap();
    this.audioMeta = {}; // audioId -> { id, name }
    this.activeProjectId = "thin-film-156";
    this.localFs = new LocalFolderBridge();
  }

  async init() {
    const defaultPresets = createDefaultPresetMap();
    const saved = await readRawState();
    const repoSeed = await fetchRepoSeedData();

    const mergedPresets = { ...defaultPresets };
    if (repoSeed && repoSeed.customPresets) {
      Object.assign(mergedPresets, repoSeed.customPresets);
    }
    if (saved && saved.customPresets) {
      for (const [id, preset] of Object.entries(saved.customPresets)) {
        if (preset && preset.source !== "builtin") {
          mergedPresets[id] = { ...preset, source: "custom" };
        }
      }
    }
    for (const bp of BUILTIN_PRESETS) {
      mergedPresets[bp.id] = JSON.parse(JSON.stringify(bp));
    }
    this.presets = mergedPresets;

    const mergedProjects = {};
    if (repoSeed && repoSeed.projects && Object.keys(repoSeed.projects).length > 0) {
      for (const [id, proj] of Object.entries(repoSeed.projects)) {
        mergedProjects[id] = ensureAudioTrack(proj);
      }
    } else {
      const defProj = createDefaultProjectData();
      mergedProjects[defProj.id] = defProj;
    }

    if (saved && saved.projects && Object.keys(saved.projects).length > 0) {
      for (const [id, proj] of Object.entries(saved.projects)) {
        if (proj && proj.id) mergedProjects[id] = ensureAudioTrack(proj);
      }
    }
    this.projects = mergedProjects;

    if (saved && saved.activeProjectId && this.projects[saved.activeProjectId]) {
      this.activeProjectId = saved.activeProjectId;
    } else if (this.projects["thin-film-156"]) {
      this.activeProjectId = "thin-film-156";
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

  async connectLocalFolder(onAudioFile) {
    const folderName = await this.localFs.connect();
    const loaded = await this.localFs.readAll();

    for (const [id, p] of Object.entries(loaded.customPresets)) {
      this.presets[id] = p;
    }
    for (const [id, proj] of Object.entries(loaded.projects)) {
      this.projects[id] = ensureAudioTrack(proj);
    }
    if (loaded.audioFiles.length > 0 && typeof onAudioFile === "function") {
      for (const af of loaded.audioFiles) {
        this.audioMeta[af.id] = { id: af.id, name: af.name };
        try {
          await idbPut("audio", { id: af.id, name: af.name, data: af.data.slice(0), updatedAt: Date.now() });
        } catch {}
        await onAudioFile(af);
      }
    }

    // Write current local projects & custom presets into folder if empty / to sync
    await this.localFs.writeWorkspaceSnapshot(this.projects, this.getCustomPresets());
    await this.persist();
    return {
      folderName,
      loadedProjects: Object.keys(loaded.projects).length,
      loadedBlocks: Object.keys(loaded.customPresets).length,
      loadedAudio: loaded.audioFiles.length,
    };
  }

  getCustomPresets() {
    const out = {};
    for (const [id, p] of Object.entries(this.presets)) {
      if (p && p.source !== "builtin") {
        out[id] = JSON.parse(JSON.stringify(p));
      }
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
    this.presets[presetData.id] = JSON.parse(JSON.stringify(presetData));
    if (this.localFs.connected && presetData.source !== "builtin") {
      try {
        await this.localFs.writeBlockPreset(presetData);
      } catch {}
    }
  }

  async deletePreset(presetId) {
    const p = this.presets[presetId];
    if (!p || p.source === "builtin") return false;
    delete this.presets[presetId];
    if (this.localFs.connected) {
      await this.localFs.deleteBlockPreset(presetId);
    }
    return true;
  }

  async persist() {
    const ok = await writeRawState({
      version: 2,
      activeProjectId: this.activeProjectId,
      projects: this.projects,
      customPresets: this.getCustomPresets(),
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
      if (p && p.source !== "builtin") {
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

  async importBundle(parsed) {
    if (!parsed || typeof parsed !== "object") {
      throw new Error("JSONの形式が正しくありません");
    }
    if (parsed.format === "mv-studio-bundle-v1" && parsed.project) {
      if (parsed.presets && typeof parsed.presets === "object") {
        for (const [id, p] of Object.entries(parsed.presets)) {
          if (p && p.source !== "builtin") {
            await this.putPreset({ ...p, id, source: "custom" });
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
      (typeof parsed.code === "string" || parsed.baseBuiltinId || parsed.kind === "group")
    ) {
      const id = parsed.id || `blk-${Date.now().toString(36)}`;
      await this.putPreset({ ...parsed, id, source: "custom" });
      return { kind: "preset", id };
    }
    throw new Error("プロジェクトまたはブロックプリセットのJSONではありません");
  }
}

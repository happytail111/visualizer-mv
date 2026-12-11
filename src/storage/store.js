// ============================================================================
// src/storage/store.js — Local Persistence (IndexedDB + localStorage fallback)
// Stores Projects and Custom Block Presets independently so blocks can be
// reused across projects and exported/imported cleanly.
// ============================================================================

import { BUILTIN_PRESETS, createDefaultPresetMap } from "../blocks/presets.js";
import { createDefaultProjectData } from "../project.js";

const DB_NAME = "mv-studio-db";
const DB_VERSION = 1;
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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readonly");
    const req = tx.objectStore("kv").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    const req = tx.objectStore("kv").put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function readRawState() {
  try {
    const val = await idbGet("workspace");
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
    await idbSet("workspace", state);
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

export class StudioStore {
  constructor() {
    this.projects = {};
    this.presets = createDefaultPresetMap();
    this.activeProjectId = "thin-film-156";
  }

  async init() {
    const defaultPresets = createDefaultPresetMap();
    const saved = await readRawState();
    const repoSeed = await fetchRepoSeedData();

    // Always keep built-in presets fresh from current app build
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

    // Projects: start from repo seed (or built-in default), overlay local user edits
    const mergedProjects = {};
    if (repoSeed && repoSeed.projects && Object.keys(repoSeed.projects).length > 0) {
      Object.assign(mergedProjects, repoSeed.projects);
    } else {
      const defProj = createDefaultProjectData();
      mergedProjects[defProj.id] = defProj;
    }

    if (saved && saved.projects && Object.keys(saved.projects).length > 0) {
      for (const [id, proj] of Object.entries(saved.projects)) {
        if (proj && proj.id) mergedProjects[id] = proj;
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

  deleteProject(projectId) {
    const ids = Object.keys(this.projects);
    if (ids.length <= 1) return false;
    delete this.projects[projectId];
    if (this.activeProjectId === projectId) {
      this.activeProjectId = Object.keys(this.projects)[0];
    }
    return true;
  }

  putPreset(presetData) {
    this.presets[presetData.id] = JSON.parse(JSON.stringify(presetData));
  }

  deletePreset(presetId) {
    const p = this.presets[presetId];
    if (!p || p.source === "builtin") return false;
    delete this.presets[presetId];
    return true;
  }

  async persist() {
    return writeRawState({
      version: 1,
      activeProjectId: this.activeProjectId,
      projects: this.projects,
      customPresets: this.getCustomPresets(),
      savedAt: new Date().toISOString(),
    });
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
      format: "mv-studio-bundle-v1",
      exportedAt: new Date().toISOString(),
      project: JSON.parse(JSON.stringify(project)),
      presets,
    };
  }

  importBundle(parsed) {
    if (!parsed || typeof parsed !== "object") {
      throw new Error("JSONの形式が正しくありません");
    }
    // Accept either a bundle ({ project, presets }), a single project ({ tracks }), or a single block preset ({ code })
    if (parsed.format === "mv-studio-bundle-v1" && parsed.project) {
      if (parsed.presets && typeof parsed.presets === "object") {
        for (const [id, p] of Object.entries(parsed.presets)) {
          if (p && p.source !== "builtin") {
            this.presets[id] = { ...p, id, source: "custom" };
          }
        }
      }
      const proj = parsed.project;
      if (!proj.id) proj.id = `proj-${Date.now().toString(36)}`;
      this.putProject(proj);
      return { kind: "project", id: proj.id };
    }
    if (Array.isArray(parsed.tracks)) {
      const proj = { ...parsed, id: parsed.id || `proj-${Date.now().toString(36)}` };
      this.putProject(proj);
      return { kind: "project", id: proj.id };
    }
    if (typeof parsed.code === "string" && parsed.name) {
      const id = parsed.id || `blk-${Date.now().toString(36)}`;
      this.putPreset({ ...parsed, id, source: "custom" });
      return { kind: "preset", id };
    }
    throw new Error("プロジェクトまたはブロックプリセットのJSONではありません");
  }
}

// ============================================================================
// src/storage/localFs.js — Real-Time Local Folder Persistence (Per-Project Layout)
// Uses the browser File System Access API to read/write directly on disk:
//   <workspace>/projects/<project-id>/project.json
//   <workspace>/projects/<project-id>/blocks/<block-id>.json
//   <workspace>/projects/<project-id>/blocks/<block-id>.js
//   <workspace>/projects/<project-id>/audio/<filename>.wav
// Also supports selecting a single project folder directly (if project.json is at root)
// and auto-migrates legacy flat layouts (projects/<id>.json + blocks/* + audio/*).
// ============================================================================

import { splitPresetFiles, mergePresetFiles } from "../blocks/presets.js";

const HANDLE_DB_NAME = "mv-studio-fs-handle-db";
const HANDLE_STORE_NAME = "handles";
const HANDLE_KEY = "last-workspace";

export function isLocalFsSupported() {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

function openHandleDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
        db.createObjectStore(HANDLE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Handle DB open failed"));
  });
}

async function saveRememberedHandle(dirHandle) {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      const req = tx.objectStore(HANDLE_STORE_NAME).put(dirHandle, HANDLE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function loadRememberedHandle() {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
      const req = tx.objectStore(HANDLE_STORE_NAME).get(HANDLE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearRememberedHandle() {
  try {
    const db = await openHandleDb();
    await new Promise((resolve) => {
      const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
      const req = tx.objectStore(HANDLE_STORE_NAME).delete(HANDLE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {}
}

export async function clearLegacyDataCache() {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem("mv-studio-state-v1");
    }
  } catch {}
  try {
    if (typeof indexedDB !== "undefined") {
      indexedDB.deleteDatabase("mv-studio-db");
    }
  } catch {}
}

async function getSubDir(rootHandle, name, create = true) {
  return rootHandle.getDirectoryHandle(name, { create });
}

async function hasFile(dirHandle, fileName) {
  try {
    await dirHandle.getFileHandle(fileName, { create: false });
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(dirHandle, fileName) {
  const fh = await dirHandle.getFileHandle(fileName, { create: false });
  const f = await fh.getFile();
  return JSON.parse(await f.text());
}

async function writeTextFile(dirHandle, fileName, text) {
  const fh = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fh.createWritable();
  await writable.write(text);
  await writable.close();
}

async function writeBinaryFile(dirHandle, fileName, arrayBuffer) {
  const fh = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fh.createWritable();
  await writable.write(new Uint8Array(arrayBuffer));
  await writable.close();
}

async function readBlocksDir(bDir, projectMeta = null) {
  const presets = {};
  const legacyPresetIds = new Set();
  const jsonEntries = [];
  const jsFiles = new Map();

  for await (const [name, handle] of bDir.entries()) {
    if (handle.kind !== "file") continue;
    try {
      if (name.endsWith(".json")) {
        const f = await handle.getFile();
        const parsed = JSON.parse(await f.text());
        if (parsed && parsed.id) {
          jsonEntries.push({ stem: name.slice(0, -5), parsed });
        }
      } else if (name.endsWith(".js")) {
        const f = await handle.getFile();
        jsFiles.set(name, await f.text());
      }
    } catch {}
  }

  const usedJsNames = new Set();
  for (const { stem, parsed } of jsonEntries) {
    if (parsed.kind === "group") {
      const merged = mergePresetFiles(parsed, null);
      if (projectMeta) {
        merged.projectId = projectMeta.id;
        merged.originProjectId = projectMeta.id;
        merged.originProjectTitle = projectMeta.title;
      }
      presets[parsed.id] = merged;
      continue;
    }
    const candidates = [parsed.codeFile, `${parsed.id}.js`, `${stem}.js`].filter(Boolean);
    let jsText = null;
    for (const cand of candidates) {
      if (jsFiles.has(cand)) {
        jsText = jsFiles.get(cand);
        usedJsNames.add(cand);
        break;
      }
    }
    if (jsText === null && (typeof parsed.code === "string" || parsed.baseBuiltinId)) {
      legacyPresetIds.add(parsed.id);
    }
    const merged = mergePresetFiles(parsed, jsText);
    if (projectMeta) {
      merged.projectId = projectMeta.id;
      merged.originProjectId = projectMeta.id;
      merged.originProjectTitle = projectMeta.title;
    }
    presets[parsed.id] = merged;
  }

  for (const [jsName, jsText] of jsFiles.entries()) {
    if (usedJsNames.has(jsName)) continue;
    const id = jsName.slice(0, -3);
    if (!id || presets[id]) continue;
    const merged = mergePresetFiles(
      {
        id,
        name: id,
        mode: "2d",
        color: "#527C72",
        description: "",
        paramDefs: [],
        defaults: {},
        codeFile: jsName,
      },
      jsText
    );
    if (projectMeta) {
      merged.projectId = projectMeta.id;
      merged.originProjectId = projectMeta.id;
      merged.originProjectTitle = projectMeta.title;
    }
    presets[id] = merged;
    legacyPresetIds.add(id);
  }

  return { presets, legacyPresetIds };
}

async function readAudioDir(aDir, projectId) {
  const audioFiles = [];
  for await (const [name, handle] of aDir.entries()) {
    if (handle.kind === "file" && /\.(wav|mp3|ogg|m4a|flac)$/i.test(name)) {
      try {
        const f = await handle.getFile();
        const data = await f.arrayBuffer();
        const id = projectId ? `audio-${projectId}::${name}` : `audio-${name}`;
        audioFiles.push({ id, legacyId: `audio-${name}`, name, projectId: projectId || null, data });
      } catch {}
    }
  }
  return audioFiles;
}

export class LocalFolderBridge {
  constructor() {
    this.dirHandle = null;
    this.folderName = "";
    this.singleProjectMode = false; // true when user picked a single project dir containing project.json directly
  }

  get connected() {
    return Boolean(this.dirHandle);
  }

  async connect() {
    if (!isLocalFsSupported()) {
      throw new Error("このブラウザはローカルフォルダ直接接続に非対応です（PC版 Chrome / Edge / Arc / Brave をご利用ください）。");
    }
    const handle = await window.showDirectoryPicker({ mode: "readwrite" });
    await this.attachHandle(handle, { requestPermission: false });
    return this.folderName;
  }

  async attachHandle(handle, { requestPermission = true } = {}) {
    if (!handle) throw new Error("フォルダハンドルが無効です");
    if (typeof handle.queryPermission === "function") {
      let perm = await handle.queryPermission({ mode: "readwrite" });
      if (perm !== "granted" && requestPermission && typeof handle.requestPermission === "function") {
        perm = await handle.requestPermission({ mode: "readwrite" });
      }
      if (perm !== "granted") {
        throw new Error("フォルダへの読み書き権限が許可されませんでした");
      }
    }
    this.dirHandle = handle;
    this.folderName = handle.name || "local-folder";
    this.singleProjectMode = await hasFile(handle, "project.json");
    await saveRememberedHandle(handle);
    return this.folderName;
  }

  async tryAutoReconnectRemembered() {
    const handle = await loadRememberedHandle();
    if (!handle) return { status: "none", handle: null };
    try {
      if (typeof handle.queryPermission === "function") {
        const perm = await handle.queryPermission({ mode: "readwrite" });
        if (perm === "granted") {
          await this.attachHandle(handle, { requestPermission: false });
          return { status: "connected", handle };
        }
        return { status: "prompt", handle };
      }
      await this.attachHandle(handle, { requestPermission: false });
      return { status: "connected", handle };
    } catch {
      return { status: "prompt", handle };
    }
  }

  async disconnect({ forget = false } = {}) {
    this.dirHandle = null;
    this.folderName = "";
    this.singleProjectMode = false;
    if (forget) {
      await clearRememberedHandle();
    }
  }

  async _getProjectDir(projectId, create = true) {
    if (!this.dirHandle) throw new Error("フォルダ未接続");
    if (this.singleProjectMode) {
      return this.dirHandle;
    }
    const projectsRoot = await getSubDir(this.dirHandle, "projects", create);
    return getSubDir(projectsRoot, projectId, create);
  }

  async readAll() {
    if (!this.dirHandle) {
      return {
        projects: {},
        presetsByProject: {},
        audioByProject: {},
        migratedFromLegacy: false,
      };
    }

    this.singleProjectMode = await hasFile(this.dirHandle, "project.json");

    const projects = {};
    const presetsByProject = {};
    const audioByProject = {};
    let migratedFromLegacy = false;

    // Case A: User selected a single project folder directly (<selected>/project.json)
    if (this.singleProjectMode) {
      try {
        const parsed = await readJsonFile(this.dirHandle, "project.json");
        if (parsed && Array.isArray(parsed.tracks)) {
          const pid = parsed.id || this.folderName || "project-1";
          parsed.id = pid;
          projects[pid] = parsed;
          presetsByProject[pid] = {};
          audioByProject[pid] = [];

          try {
            const bDir = await getSubDir(this.dirHandle, "blocks", false);
            const { presets, legacyPresetIds } = await readBlocksDir(bDir, {
              id: pid,
              title: parsed.title || pid,
            });
            presetsByProject[pid] = presets;
            for (const lid of legacyPresetIds) {
              await this.writeBlockPreset(pid, presets[lid]);
            }
          } catch {}

          try {
            const aDir = await getSubDir(this.dirHandle, "audio", false);
            audioByProject[pid] = await readAudioDir(aDir, pid);
          } catch {}
        }
      } catch {}

      return { projects, presetsByProject, audioByProject, migratedFromLegacy };
    }

    // Case B: Standard Workspace Folder (<workspace>/projects/<project-id>/...)
    const legacyFlatProjects = [];
    try {
      const pRoot = await getSubDir(this.dirHandle, "projects", false);
      for await (const [entryName, handle] of pRoot.entries()) {
        if (handle.kind === "directory") {
          try {
            const parsed = await readJsonFile(handle, "project.json");
            if (!parsed || !Array.isArray(parsed.tracks)) continue;
            const pid = parsed.id || entryName;
            parsed.id = pid;
            projects[pid] = parsed;
            presetsByProject[pid] = {};
            audioByProject[pid] = [];

            try {
              const bDir = await getSubDir(handle, "blocks", false);
              const { presets, legacyPresetIds } = await readBlocksDir(bDir, {
                id: pid,
                title: parsed.title || pid,
              });
              presetsByProject[pid] = presets;
              for (const lid of legacyPresetIds) {
                await this.writeBlockPreset(pid, presets[lid]);
              }
            } catch {}

            try {
              const aDir = await getSubDir(handle, "audio", false);
              audioByProject[pid] = await readAudioDir(aDir, pid);
            } catch {}
          } catch {}
        } else if (handle.kind === "file" && entryName.endsWith(".json")) {
          try {
            const f = await handle.getFile();
            const parsed = JSON.parse(await f.text());
            if (parsed && parsed.id && Array.isArray(parsed.tracks)) {
              legacyFlatProjects.push({ fileName: entryName, project: parsed });
            }
          } catch {}
        }
      }
    } catch {}

    // Auto-migrate legacy flat layout:
    //   projects/<id>.json + blocks/*.{json,js} + audio/*
    // into per-project folders:
    //   projects/<id>/project.json + projects/<id>/blocks/* + projects/<id>/audio/*
    let legacyRootPresets = {};
    try {
      const legacyBlocksDir = await getSubDir(this.dirHandle, "blocks", false);
      const { presets } = await readBlocksDir(legacyBlocksDir, null);
      legacyRootPresets = presets;
    } catch {}

    let legacyRootAudio = [];
    try {
      const legacyAudioDir = await getSubDir(this.dirHandle, "audio", false);
      legacyRootAudio = await readAudioDir(legacyAudioDir, null);
    } catch {}

    if (
      legacyFlatProjects.length > 0 ||
      (Object.keys(projects).length === 0 &&
        (Object.keys(legacyRootPresets).length > 0 || legacyRootAudio.length > 0))
    ) {
      migratedFromLegacy = true;

      if (legacyFlatProjects.length === 0 && Object.keys(projects).length === 0) {
        const fallbackId = "project-1";
        legacyFlatProjects.push({
          fileName: null,
          project: {
            id: fallbackId,
            title: "PROJECT 1",
            bpm: 120,
            beats: 32,
            aspect: "16:9",
            background: "#000000",
            seed: 20260412,
            updatedAt: new Date().toISOString(),
            tracks: [
              { id: "tr-1", name: "01", kind: "visual", mute: false, solo: false, blocks: [] },
              { id: "tr-2", name: "02", kind: "visual", mute: false, solo: false, blocks: [] },
              { id: "tr-3", name: "03", kind: "visual", mute: false, solo: false, blocks: [] },
              { id: "tr-a1", name: "A1", kind: "audio", mute: false, solo: false, blocks: [] },
            ],
          },
        });
      }

      for (const { fileName, project } of legacyFlatProjects) {
        const pid = project.id;
        if (!projects[pid]) {
          projects[pid] = project;
          presetsByProject[pid] = {};
          audioByProject[pid] = [];
        }

        // Copy root blocks into this project's blocks/ folder
        for (const [bid, preset] of Object.entries(legacyRootPresets)) {
          if (!presetsByProject[pid][bid]) {
            const scoped = {
              ...JSON.parse(JSON.stringify(preset)),
              projectId: pid,
              originProjectId: pid,
              originProjectTitle: project.title || pid,
            };
            presetsByProject[pid][bid] = scoped;
            await this.writeBlockPreset(pid, scoped);
          }
        }

        // Copy root audio referenced by this project (or all if single project) into projects/<pid>/audio/
        const usedAudioNames = new Set();
        for (const tr of project.tracks || []) {
          for (const blk of tr.blocks || []) {
            if (blk.mode === "audio") {
              if (blk.fileName) usedAudioNames.add(blk.fileName);
              if (blk.audioId && blk.audioId.startsWith("audio-")) {
                usedAudioNames.add(blk.audioId.slice(6));
              }
            }
          }
        }

        for (const af of legacyRootAudio) {
          if (legacyFlatProjects.length === 1 || usedAudioNames.has(af.name)) {
            const scopedId = `audio-${pid}::${af.name}`;
            audioByProject[pid].push({
              id: scopedId,
              legacyId: af.id,
              name: af.name,
              projectId: pid,
              data: af.data,
            });
            await this.writeAudio(pid, af.name, af.data);
            for (const tr of project.tracks || []) {
              for (const blk of tr.blocks || []) {
                if (blk.mode === "audio" && (blk.audioId === af.id || blk.fileName === af.name)) {
                  blk.audioId = scopedId;
                }
              }
            }
          }
        }

        await this.writeProject(project);

        // Remove old flat projects/<pid>.json after migrating into projects/<pid>/project.json
        if (fileName) {
          try {
            const pRoot = await getSubDir(this.dirHandle, "projects", false);
            await pRoot.removeEntry(fileName);
          } catch {}
        }
      }
    }

    return { projects, presetsByProject, audioByProject, migratedFromLegacy };
  }

  async ensureProjectDirectory(project) {
    if (!this.dirHandle || !project || !project.id) return false;
    const pDir = await this._getProjectDir(project.id, true);
    await getSubDir(pDir, "blocks", true);
    await getSubDir(pDir, "audio", true);
    await writeTextFile(pDir, "project.json", JSON.stringify(project, null, 2) + "\n");
    return true;
  }

  async writeProject(project) {
    return this.ensureProjectDirectory(project);
  }

  async deleteProject(projectId) {
    if (!this.dirHandle || !projectId || this.singleProjectMode) return false;
    try {
      const pRoot = await getSubDir(this.dirHandle, "projects", false);
      await pRoot.removeEntry(projectId, { recursive: true });
      return true;
    } catch {
      return false;
    }
  }

  async writeBlockPreset(projectId, preset) {
    if (!this.dirHandle || !projectId || !preset || !preset.id) return false;
    const pDir = await this._getProjectDir(projectId, true);
    const bDir = await getSubDir(pDir, "blocks", true);
    const { meta, code } = splitPresetFiles(preset);
    delete meta.projectId;
    delete meta.originProjectId;
    delete meta.originProjectTitle;
    await writeTextFile(bDir, `${meta.id}.json`, JSON.stringify(meta, null, 2) + "\n");
    if (code !== null) {
      await writeTextFile(bDir, meta.codeFile || `${meta.id}.js`, code);
    }
    return true;
  }

  async deleteBlockPreset(projectId, presetId) {
    if (!this.dirHandle || !projectId || !presetId) return false;
    let deleted = false;
    try {
      const pDir = await this._getProjectDir(projectId, false);
      const bDir = await getSubDir(pDir, "blocks", false);
      try {
        await bDir.removeEntry(`${presetId}.json`);
        deleted = true;
      } catch {}
      try {
        await bDir.removeEntry(`${presetId}.js`);
        deleted = true;
      } catch {}
    } catch {}
    return deleted;
  }

  async writeAudio(projectId, fileName, arrayBuffer) {
    if (!this.dirHandle || !projectId || !fileName || !arrayBuffer) return false;
    const pDir = await this._getProjectDir(projectId, true);
    const aDir = await getSubDir(pDir, "audio", true);
    await writeBinaryFile(aDir, fileName, arrayBuffer);
    return true;
  }

  async copyProjectAssets(srcProjectId, dstProjectId) {
    if (!this.dirHandle || !srcProjectId || !dstProjectId || this.singleProjectMode) return;
    try {
      const srcDir = await this._getProjectDir(srcProjectId, false);
      const dstDir = await this._getProjectDir(dstProjectId, true);

      // Copy blocks/
      try {
        const srcBlocks = await getSubDir(srcDir, "blocks", false);
        const dstBlocks = await getSubDir(dstDir, "blocks", true);
        for await (const [name, handle] of srcBlocks.entries()) {
          if (handle.kind === "file") {
            const f = await handle.getFile();
            await writeTextFile(dstBlocks, name, await f.text());
          }
        }
      } catch {}

      // Copy audio/
      try {
        const srcAudio = await getSubDir(srcDir, "audio", false);
        const dstAudio = await getSubDir(dstDir, "audio", true);
        for await (const [name, handle] of srcAudio.entries()) {
          if (handle.kind === "file") {
            const f = await handle.getFile();
            await writeBinaryFile(dstAudio, name, await f.arrayBuffer());
          }
        }
      } catch {}
    } catch {}
  }
}

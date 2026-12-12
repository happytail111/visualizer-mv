// ============================================================================
// src/storage/store.js — Direct Local-Folder Store (Zero Browser Data Cache)
// All Projects, Per-Project Blocks (.json + .js), and WAV Audio files live
// strictly inside the connected PC local folder:
//   <workspace>/projects/<project-id>/
//     ├── project.json
//     ├── blocks/<block-id>.json + <block-id>.js
//     └── audio/<filename>.wav
// Browser IndexedDB / localStorage data caching is disabled and purged on init.
// ============================================================================

import { mergePresetFiles, slugifyId } from "../blocks/presets.js";
import { createBlankProjectData, createDefaultProjectData } from "../project.js";
import { LocalFolderBridge, clearLegacyDataCache } from "./localFs.js";

function normalizePreset(preset, projectMeta = null) {
  const clean = mergePresetFiles(preset);
  delete clean.baseBuiltinId;
  delete clean.source;
  if (projectMeta) {
    clean.projectId = projectMeta.id;
    clean.originProjectId = projectMeta.id;
    clean.originProjectTitle = projectMeta.title || projectMeta.id;
  }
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
    this.presetsByProject = {}; // projectId -> { presetId -> preset }
    this.audioByProject = {}; // projectId -> { audioId -> { id, name, projectId } }
    this.activeProjectId = "project-1";
    this.rememberedHandle = null;
    this.localFs = new LocalFolderBridge();
  }

  get connected() {
    return this.localFs.connected;
  }

  /**
   * Active project's blocks (projects/<activeProjectId>/blocks/*)
   */
  get presets() {
    return this.presetsByProject[this.activeProjectId] || {};
  }

  /**
   * Active project's audio files (projects/<activeProjectId>/audio/*)
   */
  get audioMeta() {
    return this.audioByProject[this.activeProjectId] || {};
  }

  async init(onAudioFile) {
    // Purge legacy browser data caches (IndexedDB mv-studio-db & localStorage workspace state)
    await clearLegacyDataCache();

    // Try silent auto-reconnect if browser still holds readwrite permission for last folder
    const res = await this.localFs.tryAutoReconnectRemembered();
    if (res.status === "connected") {
      await this._loadFromConnectedFolder(onAudioFile);
      this.rememberedHandle = res.handle;
    } else {
      this.rememberedHandle = res.handle || null;
      this._resetInMemoryEmpty();
    }
    return this;
  }

  _resetInMemoryEmpty() {
    const defProj = createDefaultProjectData();
    this.projects = { [defProj.id]: defProj };
    this.presetsByProject = { [defProj.id]: {} };
    this.audioByProject = { [defProj.id]: {} };
    this.activeProjectId = defProj.id;
  }

  async _loadFromConnectedFolder(onAudioFile) {
    const loaded = await this.localFs.readAll();
    const nextProjects = {};
    const nextPresetsByProject = {};
    const nextAudioByProject = {};

    for (const [pid, rawProj] of Object.entries(loaded.projects)) {
      const proj = ensureAudioTrack(rawProj);
      nextProjects[pid] = proj;
      nextPresetsByProject[pid] = {};
      nextAudioByProject[pid] = {};

      const pPresets = loaded.presetsByProject[pid] || {};
      for (const [bid, p] of Object.entries(pPresets)) {
        nextPresetsByProject[pid][bid] = normalizePreset(p, { id: pid, title: proj.title });
      }
    }

    // If the connected folder has no projects yet, initialize projects/project-1/ on disk
    if (Object.keys(nextProjects).length === 0) {
      const initialId = this.localFs.singleProjectMode
        ? this.localFs.folderName || "project-1"
        : "project-1";
      const defProj = createBlankProjectData(initialId, "NEW PROJECT");
      await this.localFs.ensureProjectDirectory(defProj);
      nextProjects[defProj.id] = defProj;
      nextPresetsByProject[defProj.id] = {};
      nextAudioByProject[defProj.id] = {};
    }

    // Decode audio files per project directly from disk (no IndexedDB audio caching)
    for (const [pid, audioList] of Object.entries(loaded.audioByProject)) {
      if (!nextAudioByProject[pid]) nextAudioByProject[pid] = {};
      for (const af of audioList || []) {
        nextAudioByProject[pid][af.id] = { id: af.id, name: af.name, projectId: pid };
        // Rewrite legacy un-scoped audioId inside tracks if needed
        const proj = nextProjects[pid];
        if (proj && af.legacyId && af.legacyId !== af.id) {
          for (const tr of proj.tracks || []) {
            for (const blk of tr.blocks || []) {
              if (blk.mode === "audio" && (blk.audioId === af.legacyId || blk.fileName === af.name)) {
                blk.audioId = af.id;
              }
            }
          }
        }
        if (typeof onAudioFile === "function") {
          await onAudioFile(af);
        }
      }
    }

    this.projects = nextProjects;
    this.presetsByProject = nextPresetsByProject;
    this.audioByProject = nextAudioByProject;

    if (!this.projects[this.activeProjectId]) {
      this.activeProjectId = Object.keys(this.projects)[0];
    }

    const totalBlocks = Object.values(this.presetsByProject).reduce(
      (sum, map) => sum + Object.keys(map).length,
      0
    );
    const totalAudio = Object.values(this.audioByProject).reduce(
      (sum, map) => sum + Object.keys(map).length,
      0
    );

    return {
      folderName: this.localFs.folderName,
      loadedProjects: Object.keys(this.projects).length,
      loadedBlocks: totalBlocks,
      totalBlocks,
      loadedAudio: totalAudio,
    };
  }

  async connectLocalFolder(onAudioFile) {
    await this.localFs.connect();
    this.rememberedHandle = this.localFs.dirHandle;
    return this._loadFromConnectedFolder(onAudioFile);
  }

  async reconnectRememberedFolder(onAudioFile) {
    if (!this.rememberedHandle) {
      return this.connectLocalFolder(onAudioFile);
    }
    await this.localFs.attachHandle(this.rememberedHandle, { requestPermission: true });
    return this._loadFromConnectedFolder(onAudioFile);
  }

  async reloadLocalFolder(onAudioFile) {
    if (!this.localFs.connected) {
      throw new Error("ローカルフォルダが接続されていません");
    }
    return this._loadFromConnectedFolder(onAudioFile);
  }

  async disconnectLocalFolder({ forget = false } = {}) {
    await this.localFs.disconnect({ forget });
    if (forget) this.rememberedHandle = null;
    this._resetInMemoryEmpty();
  }

  getAllPresetsByProject() {
    return this.presetsByProject;
  }

  getPresetFromAnyProject(presetId, preferredProjectId = this.activeProjectId) {
    if (!presetId) return null;
    const activeMap = this.presetsByProject[preferredProjectId];
    if (activeMap && activeMap[presetId]) return activeMap[presetId];
    for (const map of Object.values(this.presetsByProject)) {
      if (map && map[presetId]) return map[presetId];
    }
    return null;
  }

  /**
   * Ensures a preset exists inside the active project's blocks/ folder.
   * When dragging a block from another project's folder in the browser tree,
   * copies its .json + .js into the active project's blocks/ folder automatically.
   */
  async ensurePresetInActiveProject(presetId) {
    const pid = this.activeProjectId;
    if (!this.presetsByProject[pid]) this.presetsByProject[pid] = {};
    if (this.presetsByProject[pid][presetId]) {
      return this.presetsByProject[pid][presetId];
    }
    const found = this.getPresetFromAnyProject(presetId, pid);
    if (!found) return null;
    const activeProj = this.getActiveProject();
    const copied = normalizePreset(JSON.parse(JSON.stringify(found)), {
      id: pid,
      title: activeProj ? activeProj.title : pid,
    });
    this.presetsByProject[pid][copied.id] = copied;
    if (this.localFs.connected) {
      await this.localFs.writeBlockPreset(pid, copied);
    }
    return copied;
  }

  async saveAudioBlob(name, arrayBuffer, projectId = this.activeProjectId) {
    const pid = projectId || this.activeProjectId;
    const audioId = `audio-${pid}::${name}`;
    const copy = arrayBuffer.slice(0);
    if (!this.audioByProject[pid]) this.audioByProject[pid] = {};
    this.audioByProject[pid][audioId] = { id: audioId, name, projectId: pid };
    if (this.localFs.connected) {
      await this.localFs.writeAudio(pid, name, copy);
    }
    return audioId;
  }

  getActiveProject() {
    return this.projects[this.activeProjectId] || Object.values(this.projects)[0];
  }

  putProject(projectData) {
    const copy = JSON.parse(JSON.stringify(projectData));
    this.projects[copy.id] = copy;
    if (!this.presetsByProject[copy.id]) this.presetsByProject[copy.id] = {};
    if (!this.audioByProject[copy.id]) this.audioByProject[copy.id] = {};
    this.activeProjectId = copy.id;

    // Keep originProjectTitle synced for presets in this project
    for (const preset of Object.values(this.presetsByProject[copy.id])) {
      preset.projectId = copy.id;
      preset.originProjectId = copy.id;
      preset.originProjectTitle = copy.title || copy.id;
    }
  }

  async createNewProject(title) {
    const id = slugifyId("mv", "proj");
    const blank = createBlankProjectData(id, title || `新規プロジェクト ${Object.keys(this.projects).length + 1}`);
    this.putProject(blank);
    if (this.localFs.connected) {
      await this.localFs.ensureProjectDirectory(blank);
    }
    return blank;
  }

  async duplicateProject(serializedSource) {
    const srcId = serializedSource.id;
    const newId = slugifyId(serializedSource.title || "mv", "proj");
    const copy = JSON.parse(JSON.stringify(serializedSource));
    copy.id = newId;
    copy.title = `${copy.title} コピー`;

    // Rewrite scoped audioIds to new project folder
    for (const tr of copy.tracks || []) {
      for (const blk of tr.blocks || []) {
        if (blk.mode === "audio" && blk.fileName) {
          blk.audioId = `audio-${newId}::${blk.fileName}`;
        }
      }
    }

    this.projects[newId] = copy;
    this.presetsByProject[newId] = {};
    this.audioByProject[newId] = {};

    // Copy in-memory presets & audio references
    const srcPresets = this.presetsByProject[srcId] || {};
    for (const [bid, p] of Object.entries(srcPresets)) {
      this.presetsByProject[newId][bid] = normalizePreset(JSON.parse(JSON.stringify(p)), {
        id: newId,
        title: copy.title,
      });
    }
    const srcAudio = this.audioByProject[srcId] || {};
    for (const meta of Object.values(srcAudio)) {
      const newAudioId = `audio-${newId}::${meta.name}`;
      this.audioByProject[newId][newAudioId] = {
        id: newAudioId,
        name: meta.name,
        projectId: newId,
      };
    }

    this.activeProjectId = newId;

    if (this.localFs.connected) {
      await this.localFs.ensureProjectDirectory(copy);
      await this.localFs.copyProjectAssets(srcId, newId);
    }
    return { project: copy, srcProjectId: srcId };
  }

  async deleteProject(projectId) {
    const ids = Object.keys(this.projects);
    if (ids.length <= 1 || this.localFs.singleProjectMode) return false;
    delete this.projects[projectId];
    delete this.presetsByProject[projectId];
    delete this.audioByProject[projectId];
    if (this.activeProjectId === projectId) {
      this.activeProjectId = Object.keys(this.projects)[0];
    }
    if (this.localFs.connected) {
      await this.localFs.deleteProject(projectId);
    }
    return true;
  }

  async putPreset(presetData, projectId = this.activeProjectId) {
    const pid = projectId || this.activeProjectId;
    const proj = this.projects[pid];
    const clean = normalizePreset(presetData, {
      id: pid,
      title: proj ? proj.title : pid,
    });
    if (!this.presetsByProject[pid]) this.presetsByProject[pid] = {};
    this.presetsByProject[pid][clean.id] = clean;
    if (this.localFs.connected) {
      await this.localFs.writeBlockPreset(pid, clean);
    }
    return clean;
  }

  async deletePreset(presetId, projectId = this.activeProjectId) {
    const pid = projectId || this.activeProjectId;
    const map = this.presetsByProject[pid];
    if (!map || !map[presetId]) return false;
    delete map[presetId];
    if (this.localFs.connected) {
      await this.localFs.deleteBlockPreset(pid, presetId);
    }
    return true;
  }

  async persist() {
    if (!this.localFs.connected) return false;
    const active = this.getActiveProject();
    if (!active) return false;
    return this.localFs.writeProject(active);
  }

  exportProjectBundle(projectId = this.activeProjectId) {
    const project = this.projects[projectId];
    if (!project) return null;
    const projPresets = this.presetsByProject[projectId] || {};
    const presets = {};
    for (const [id, p] of Object.entries(projPresets)) {
      if (p) presets[id] = JSON.parse(JSON.stringify(p));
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
      const proj = ensureAudioTrack(parsed.project);
      if (!proj.id) proj.id = slugifyId(proj.title || "mv", "proj");
      this.putProject(proj);
      if (this.localFs.connected) {
        await this.localFs.ensureProjectDirectory(proj);
      }
      if (parsed.presets && typeof parsed.presets === "object") {
        for (const [id, p] of Object.entries(parsed.presets)) {
          if (p) {
            await this.putPreset({ ...p, id }, proj.id);
          }
        }
      }
      return { kind: "project", id: proj.id };
    }
    if (Array.isArray(parsed.tracks)) {
      const proj = ensureAudioTrack({
        ...parsed,
        id: parsed.id || slugifyId(parsed.title || "mv", "proj"),
      });
      this.putProject(proj);
      if (this.localFs.connected) {
        await this.localFs.ensureProjectDirectory(proj);
      }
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
      const id = parsed.id || slugifyId(parsed.name, "blk");
      const merged = mergePresetFiles({ ...parsed, id }, jsCode);
      await this.putPreset(merged, this.activeProjectId);
      return { kind: "preset", id };
    }
    throw new Error("プロジェクトまたはブロックプリセットのJSONではありません");
  }
}

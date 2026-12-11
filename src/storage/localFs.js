// ============================================================================
// src/storage/localFs.js — Real-Time Local Folder Persistence
// Uses the browser File System Access API (Chrome / Edge / Arc / Brave on PC)
// to read and write real local files in real time:
//   <folder>/projects/<id>.json
//   <folder>/blocks/<id>.json   (metadata, paramDefs, defaults)
//   <folder>/blocks/<id>.js     (executable JS/GLSL code)
//   <folder>/audio/<filename>.wav
// ============================================================================

import { splitPresetFiles, mergePresetFiles } from "../blocks/presets.js";

export function isLocalFsSupported() {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

async function getSubDir(rootHandle, name, create = true) {
  return rootHandle.getDirectoryHandle(name, { create });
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

export class LocalFolderBridge {
  constructor() {
    this.dirHandle = null;
    this.folderName = "";
  }

  get connected() {
    return Boolean(this.dirHandle);
  }

  async connect() {
    if (!isLocalFsSupported()) {
      throw new Error("このブラウザはローカルフォルダ直接接続に非対応です（Chrome/Edge推奨）。JSON書き出し/読み込みをご利用ください。");
    }
    const handle = await window.showDirectoryPicker({ mode: "readwrite" });
    this.dirHandle = handle;
    this.folderName = handle.name || "local-folder";
    return this.folderName;
  }

  disconnect() {
    this.dirHandle = null;
    this.folderName = "";
  }

  async readAll() {
    if (!this.dirHandle) {
      return { projects: {}, presets: {}, audioFiles: [], legacyPresetIds: new Set() };
    }
    const projects = {};
    const presets = {};
    const audioFiles = [];
    const legacyPresetIds = new Set();

    // 1) Read projects/*.json
    try {
      const pDir = await getSubDir(this.dirHandle, "projects", false);
      for await (const [name, handle] of pDir.entries()) {
        if (handle.kind === "file" && name.endsWith(".json")) {
          try {
            const f = await handle.getFile();
            const parsed = JSON.parse(await f.text());
            if (parsed && parsed.id && Array.isArray(parsed.tracks)) {
              projects[parsed.id] = parsed;
            }
          } catch {}
        }
      }
    } catch {}

    // 2) Read blocks/*.json + blocks/*.js
    try {
      const bDir = await getSubDir(this.dirHandle, "blocks", false);
      const jsonEntries = [];
      const jsFiles = new Map(); // filename -> text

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
          presets[parsed.id] = mergePresetFiles(parsed, null);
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
        presets[parsed.id] = mergePresetFiles(parsed, jsText);
      }

      // Also support standalone blocks/<name>.js without a companion JSON yet
      for (const [jsName, jsText] of jsFiles.entries()) {
        if (usedJsNames.has(jsName)) continue;
        const id = jsName.slice(0, -3);
        if (!id || presets[id]) continue;
        presets[id] = mergePresetFiles(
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
        legacyPresetIds.add(id);
      }
    } catch {}

    // 3) Read audio/* (.wav, .mp3, .ogg, .m4a, .flac)
    try {
      const aDir = await getSubDir(this.dirHandle, "audio", false);
      for await (const [name, handle] of aDir.entries()) {
        if (handle.kind === "file" && /\.(wav|mp3|ogg|m4a|flac)$/i.test(name)) {
          try {
            const f = await handle.getFile();
            const data = await f.arrayBuffer();
            audioFiles.push({ id: `audio-${name}`, name, data });
          } catch {}
        }
      }
    } catch {}

    return { projects, presets, audioFiles, legacyPresetIds };
  }

  async writeProject(project) {
    if (!this.dirHandle || !project || !project.id) return false;
    const pDir = await getSubDir(this.dirHandle, "projects", true);
    await writeTextFile(pDir, `${project.id}.json`, JSON.stringify(project, null, 2) + "\n");
    return true;
  }

  async deleteProject(projectId) {
    if (!this.dirHandle || !projectId) return false;
    try {
      const pDir = await getSubDir(this.dirHandle, "projects", false);
      await pDir.removeEntry(`${projectId}.json`);
      return true;
    } catch {
      return false;
    }
  }

  async writeBlockPreset(preset) {
    if (!this.dirHandle || !preset || !preset.id) return false;
    const bDir = await getSubDir(this.dirHandle, "blocks", true);
    const { meta, code } = splitPresetFiles(preset);
    await writeTextFile(bDir, `${meta.id}.json`, JSON.stringify(meta, null, 2) + "\n");
    if (code !== null) {
      await writeTextFile(bDir, meta.codeFile || `${meta.id}.js`, code);
    }
    return true;
  }

  async deleteBlockPreset(presetId) {
    if (!this.dirHandle || !presetId) return false;
    let deleted = false;
    try {
      const bDir = await getSubDir(this.dirHandle, "blocks", false);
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

  async writeAudio(fileName, arrayBuffer) {
    if (!this.dirHandle || !fileName || !arrayBuffer) return false;
    const aDir = await getSubDir(this.dirHandle, "audio", true);
    await writeBinaryFile(aDir, fileName, arrayBuffer);
    return true;
  }

  async writeWorkspaceSnapshot(projects, presets, { skipProjectIds = null, skipPresetIds = null } = {}) {
    if (!this.dirHandle) return;
    for (const proj of Object.values(projects)) {
      if (skipProjectIds && skipProjectIds.has(proj.id)) continue;
      await this.writeProject(proj);
    }
    for (const preset of Object.values(presets)) {
      if (skipPresetIds && skipPresetIds.has(preset.id)) continue;
      await this.writeBlockPreset(preset);
    }
  }
}

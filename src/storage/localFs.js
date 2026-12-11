// ============================================================================
// src/storage/localFs.js — Real-Time Local Folder Persistence
// Uses the browser File System Access API (Chrome / Edge / Arc / Brave on PC)
// to read and write real local files in real time:
//   <folder>/projects/<id>.json
//   <folder>/blocks/<id>.json
//   <folder>/audio/<filename>.wav
// ============================================================================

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
    if (!this.dirHandle) return { projects: {}, customPresets: {}, audioFiles: [] };
    const projects = {};
    const customPresets = {};
    const audioFiles = [];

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

    // 2) Read blocks/*.json
    try {
      const bDir = await getSubDir(this.dirHandle, "blocks", false);
      for await (const [name, handle] of bDir.entries()) {
        if (handle.kind === "file" && name.endsWith(".json")) {
          try {
            const f = await handle.getFile();
            const parsed = JSON.parse(await f.text());
            if (parsed && parsed.id) {
              customPresets[parsed.id] = { ...parsed, source: "custom" };
            }
          } catch {}
        }
      }
    } catch {}

    // 3) Read audio/* (.wav, .mp3, .ogg, .m4a)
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

    return { projects, customPresets, audioFiles };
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
    if (!this.dirHandle || !preset || !preset.id || preset.source === "builtin") return false;
    const bDir = await getSubDir(this.dirHandle, "blocks", true);
    await writeTextFile(bDir, `${preset.id}.json`, JSON.stringify(preset, null, 2) + "\n");
    return true;
  }

  async deleteBlockPreset(presetId) {
    if (!this.dirHandle || !presetId) return false;
    try {
      const bDir = await getSubDir(this.dirHandle, "blocks", false);
      await bDir.removeEntry(`${presetId}.json`);
      return true;
    } catch {
      return false;
    }
  }

  async writeAudio(fileName, arrayBuffer) {
    if (!this.dirHandle || !fileName || !arrayBuffer) return false;
    const aDir = await getSubDir(this.dirHandle, "audio", true);
    await writeBinaryFile(aDir, fileName, arrayBuffer);
    return true;
  }

  async writeWorkspaceSnapshot(projects, customPresets) {
    if (!this.dirHandle) return;
    for (const proj of Object.values(projects)) {
      await this.writeProject(proj);
    }
    for (const preset of Object.values(customPresets)) {
      await this.writeBlockPreset(preset);
    }
  }
}

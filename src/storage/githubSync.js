// ============================================================================
// src/storage/githubSync.js — Direct GitHub Contents API Sync
// Syncs decoupled files under:
//   data/manifest.json
//   data/projects/<project-id>.json
//   data/blocks/<preset-id>.json
//   data/blocks/<preset-id>.js
// Token is kept strictly in browser localStorage and only sent to api.github.com.
// ============================================================================

import { splitPresetFiles, mergePresetFiles } from "../blocks/presets.js";

const GH_CFG_KEY = "mv-studio-gh-sync-v1";

export const DEFAULT_GH_CONFIG = {
  owner: "happytail111",
  repo: "visualizer-mv",
  branch: "main",
  token: "",
};

export function loadGitHubConfig() {
  try {
    const raw = localStorage.getItem(GH_CFG_KEY);
    if (!raw) return { ...DEFAULT_GH_CONFIG };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_GH_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_GH_CONFIG };
  }
}

export function saveGitHubConfig(cfg) {
  const clean = {
    owner: String(cfg.owner || DEFAULT_GH_CONFIG.owner).trim(),
    repo: String(cfg.repo || DEFAULT_GH_CONFIG.repo).trim(),
    branch: String(cfg.branch || DEFAULT_GH_CONFIG.branch).trim(),
    token: String(cfg.token || "").trim(),
  };
  try {
    localStorage.setItem(GH_CFG_KEY, JSON.stringify(clean));
  } catch {}
  return clean;
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64Utf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function makeHeaders(token) {
  const h = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    h.Authorization = `Bearer ${token}`;
  }
  return h;
}

async function ghGetFile(cfg, path) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(cfg.branch)}`;

  const res = await fetch(url, { headers: makeHeaders(cfg.token), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`GET ${path} failed (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const content = fromBase64Utf8(data.content || "");
  return { sha: data.sha, content };
}

async function ghPutFile(cfg, path, textContent, message) {
  if (!cfg.token) {
    throw new Error("GitHubに保存するには Personal Access Token を入力してください");
  }
  const existing = await ghGetFile(cfg, path);
  if (existing && existing.content.trim() === textContent.trim()) {
    return { skipped: true, path };
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;

  const body = {
    message,
    content: toBase64Utf8(textContent),
    branch: cfg.branch,
  };
  if (existing && existing.sha) {
    body.sha = existing.sha;
  }

  const res = await fetch(url, {
    method: "PUT",
    headers: {
      ...makeHeaders(cfg.token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`PUT ${path} failed (${res.status}): ${errText.slice(0, 160)}`);
  }
  return { skipped: false, path };
}

/**
 * Pulls decoupled data/manifest.json, data/projects/*.json, and data/blocks/*.{json,js} from GitHub.
 */
export async function pullFromGitHub(cfg) {
  const manifestFile = await ghGetFile(cfg, "data/manifest.json");
  if (!manifestFile) {
    throw new Error("data/manifest.json が見つかりません");
  }
  const manifest = JSON.parse(manifestFile.content);
  const projects = {};
  const presets = {};

  for (const id of manifest.projects || []) {
    const f = await ghGetFile(cfg, `data/projects/${id}.json`);
    if (f) {
      const p = JSON.parse(f.content);
      if (p && p.id) projects[p.id] = p;
    }
  }

  for (const id of manifest.blocks || []) {
    const f = await ghGetFile(cfg, `data/blocks/${id}.json`);
    if (f) {
      const meta = JSON.parse(f.content);
      if (!meta || !meta.id) continue;
      let jsText = null;
      if (meta.kind !== "group") {
        const jsName = meta.codeFile || `${meta.id}.js`;
        const jf = await ghGetFile(cfg, `data/blocks/${jsName}`);
        if (jf) jsText = jf.content;
      }
      presets[meta.id] = mergePresetFiles(meta, jsText);
    }
  }

  return {
    manifest,
    projects,
    presets,
    counts: {
      projects: Object.keys(projects).length,
      blocks: Object.keys(presets).length,
    },
  };
}

/**
 * Pushes all projects & block presets (.json + .js) to GitHub under data/projects/ and data/blocks/.
 */
export async function pushToGitHub(cfg, { projects, presets }, onProgress = () => {}) {
  const projectIds = Object.keys(projects).sort();
  const blockIds = Object.keys(presets).sort();
  let updated = 0;
  let skipped = 0;

  for (const id of blockIds) {
    const { meta, code } = splitPresetFiles(presets[id]);
    onProgress(`blocks/${id}.json を確認中...`);
    const metaText = JSON.stringify(meta, null, 2) + "\n";
    const r = await ghPutFile(cfg, `data/blocks/${id}.json`, metaText, `Save block metadata: ${id}`);
    if (r.skipped) skipped++;
    else updated++;

    if (code !== null) {
      const jsName = meta.codeFile || `${id}.js`;
      onProgress(`blocks/${jsName} を確認中...`);
      const jr = await ghPutFile(cfg, `data/blocks/${jsName}`, code, `Save block code: ${id}`);
      if (jr.skipped) skipped++;
      else updated++;
    }
  }

  for (const id of projectIds) {
    onProgress(`projects/${id}.json を確認中...`);
    const text = JSON.stringify(projects[id], null, 2) + "\n";
    const r = await ghPutFile(cfg, `data/projects/${id}.json`, text, `Save project: ${id}`);
    if (r.skipped) skipped++;
    else updated++;
  }

  const manifest = {
    version: 2,
    updatedAt: new Date().toISOString(),
    projects: projectIds,
    blocks: blockIds,
  };
  onProgress("data/manifest.json を更新中...");
  const mr = await ghPutFile(
    cfg,
    "data/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
    "Update studio data manifest"
  );
  if (mr.skipped) skipped++;
  else updated++;

  return { updated, skipped, projectCount: projectIds.length, blockCount: blockIds.length };
}

// ============================================================================
// src/project.js — Blank Project Factory (No bundled blocks or sample projects)
// ============================================================================

export function createBlankProjectData(id = "project-1", title = "NEW PROJECT") {
  return {
    id,
    title,
    bpm: 120,
    beats: 32,
    aspect: "16:9",
    background: "#000000",
    seed: Math.floor(Math.random() * 90000000) + 10000000,
    updatedAt: new Date().toISOString(),
    tracks: [
      { id: "tr-1", name: "01", kind: "visual", mute: false, solo: false, blocks: [] },
      { id: "tr-2", name: "02", kind: "visual", mute: false, solo: false, blocks: [] },
      { id: "tr-3", name: "03", kind: "visual", mute: false, solo: false, blocks: [] },
      { id: "tr-a1", name: "A1", kind: "audio", mute: false, solo: false, blocks: [] },
    ],
  };
}

export function createDefaultProjectData() {
  return createBlankProjectData("project-1", "NEW PROJECT");
}

// ============================================================================
// src/project.js — Default Seed Project Data (Pure JSON, decoupled from blocks)
// ============================================================================

import { THIN_FILM_DEFAULTS } from "./blocks/thinFilmOrb.js";

export function createDefaultProjectData() {
  return {
    id: "thin-film-156",
    title: "THIN FILM 156",
    bpm: 156,
    beats: 32,
    aspect: "16:9",
    background: "#000000",
    seed: 20260412,
    updatedAt: "2026-12-11T00:00:00.000Z",
    tracks: [
      {
        id: "tr-1",
        name: "01",
        mute: false,
        solo: false,
        blocks: [
          {
            id: "tf-seq-16",
            name: "1/16 GRID SPIRAL",
            presetId: "thin-film-sequence",
            startBeat: 0,
            durationBeats: 16,
            mode: "3d",
            sticky: true,
            enabled: true,
            color: "#6A6382",
            params: {
              layout: "squareSpiral",
              stepBeats: 0.25,
              radius: 0.52,
              spacing: 1.18,
              enterBeats: 0.9,
              clockwise: true,
              seed: 156.16,
              ...THIN_FILM_DEFAULTS,
            },
          },
        ],
      },
      { id: "tr-2", name: "02", kind: "visual", mute: false, solo: false, blocks: [] },
      { id: "tr-3", name: "03", kind: "visual", mute: false, solo: false, blocks: [] },
      { id: "tr-4", name: "04", kind: "visual", mute: false, solo: false, blocks: [] },
      { id: "tr-a1", name: "A1", kind: "audio", mute: false, solo: false, blocks: [] },
    ],
  };
}

export function createBlankProjectData(id, title = "NEW MV") {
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

// ============================================================================
// src/project.js — Active MV Project File (2D Perfect-Circle Thin Film)
// ============================================================================

import { thinFilmSequence } from "./blocks/thinFilmOrb.js";

export function createProject() {
  return {
    title: "THIN FILM 156",
    bpm: 156,
    beats: 32,
    aspect: "16:9",
    background: "#000000",
    seed: 20260412,
    tracks: [
      {
        id: "tr-1",
        name: "01",
        blocks: [
          {
            id: "tf-seq-16",
            name: "1/16 GRID SPIRAL",
            startBeat: 0,
            durationBeats: 16,
            mode: "3d",
            sticky: true,
            color: "#6A6382",
            fn: thinFilmSequence({
              layout: "squareSpiral",
              stepBeats: 0.25,
              radius: 0.275,
              spacing: 0.665,
              enterBeats: 0.9,
              clockwise: true,
              seed: 156.16,
            }),
          },
        ],
      },
      {
        id: "tr-2",
        name: "02",
        blocks: [],
      },
      {
        id: "tr-3",
        name: "03",
        blocks: [],
      },
      {
        id: "tr-4",
        name: "04",
        blocks: [],
      },
    ],
  };
}

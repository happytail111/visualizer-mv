// ============================================================================
// src/project.js — Active MV Project File (Grotesque Thin-Film Specimens)
// ============================================================================

import { thinFilmOrb } from "./blocks/thinFilmOrb.js";

export function createProject() {
  return {
    title: "GROTESQUE SPECIMENS",
    bpm: 120,
    beats: 32,
    aspect: "16:9",
    background: "#FFFFFF",
    seed: 20260412,
    tracks: [
      {
        id: "tr-1",
        name: "01",
        blocks: [
          {
            id: "tf-01",
            name: "G01",
            startBeat: 0.5,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#6B2436",
            fn: thinFilmOrb({
              pos: [-0.1, 0.04, 0.4],
              radius: 0.94,
              paletteIndex: 0,
              enterBeats: 3.0,
              spins: 1.15,
              seed: 1.73,
            }),
          },
        ],
      },
      {
        id: "tr-2",
        name: "02",
        blocks: [
          {
            id: "tf-02",
            name: "G02",
            startBeat: 5,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#556E2A",
            fn: thinFilmOrb({
              pos: [-2.42, -0.42, -0.1],
              radius: 0.69,
              paletteIndex: 1,
              enterBeats: 2.6,
              spins: -1.0,
              seed: 4.19,
            }),
          },
          {
            id: "tf-05",
            name: "G05",
            startBeat: 20,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#3F2142",
            fn: thinFilmOrb({
              pos: [-1.82, 1.2, 0.1],
              radius: 0.52,
              paletteIndex: 4,
              enterBeats: 2.4,
              spins: 1.25,
              seed: 11.4,
            }),
          },
        ],
      },
      {
        id: "tr-3",
        name: "03",
        blocks: [
          {
            id: "tf-03",
            name: "G03",
            startBeat: 10,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#1F524A",
            fn: thinFilmOrb({
              pos: [2.22, 0.68, 0.0],
              radius: 0.77,
              paletteIndex: 2,
              enterBeats: 2.8,
              spins: 1.1,
              seed: 7.82,
            }),
          },
        ],
      },
      {
        id: "tr-4",
        name: "04",
        blocks: [
          {
            id: "tf-04",
            name: "G04",
            startBeat: 15,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#86222B",
            fn: thinFilmOrb({
              pos: [1.56, -1.1, 0.2],
              radius: 0.60,
              paletteIndex: 3,
              enterBeats: 2.5,
              spins: -1.15,
              seed: 9.25,
            }),
          },
        ],
      },
    ],
  };
}

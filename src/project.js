// ============================================================================
// src/project.js — Active MV Project File (Uncanny Toy / Clown Optical Discs)
// ============================================================================

import { thinFilmOrb } from "./blocks/thinFilmOrb.js";

export function createProject() {
  return {
    title: "PLAYROOM OPTICS",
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
            name: "T01",
            startBeat: 0.5,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#F2293A",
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
            name: "T02",
            startBeat: 5,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#1F5BFF",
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
            name: "T05",
            startBeat: 20,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#18C4F0",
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
            name: "T03",
            startBeat: 10,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#FF4D94",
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
            name: "T04",
            startBeat: 15,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#FF6B1A",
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

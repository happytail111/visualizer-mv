// ============================================================================
// src/project.js — Active MV Project File (4 Optical Specimen Studies)
// ============================================================================

import { opticalSpecimen } from "./blocks/opticalStudies.js";

export function createProject() {
  return {
    title: "OPTICAL SPECIMENS",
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
            id: "spec-01",
            name: "S01",
            startBeat: 0.5,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#3F4654",
            fn: opticalSpecimen({
              pos: [-0.1, 0.04, 0.4],
              size: 2.35,
              spectrum: 0.56,
              enterBeats: 3.0,
              spins: 0.85,
              squish: 0.65,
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
            id: "spec-02",
            name: "S02",
            startBeat: 5,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#4E6E68",
            fn: opticalSpecimen({
              pos: [-2.45, -0.42, -0.1],
              size: 1.72,
              spectrum: 0.24,
              enterBeats: 2.6,
              spins: -0.75,
              squish: 0.72,
              seed: 4.19,
            }),
          },
          {
            id: "spec-05",
            name: "S05",
            startBeat: 20,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#7C5A6D",
            fn: opticalSpecimen({
              pos: [-1.85, 1.22, 0.1],
              size: 1.28,
              spectrum: 0.82,
              enterBeats: 2.4,
              spins: 0.9,
              squish: 0.75,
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
            id: "spec-03",
            name: "S03",
            startBeat: 10,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#615A7C",
            fn: opticalSpecimen({
              pos: [2.25, 0.68, 0.0],
              size: 1.92,
              spectrum: 0.71,
              enterBeats: 2.8,
              spins: 0.8,
              squish: 0.68,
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
            id: "spec-04",
            name: "S04",
            startBeat: 15,
            durationBeats: 3,
            mode: "3d",
            sticky: true,
            color: "#6C5258",
            fn: opticalSpecimen({
              pos: [1.58, -1.12, 0.2],
              size: 1.48,
              spectrum: 0.09,
              enterBeats: 2.5,
              spins: -0.88,
              squish: 0.78,
              seed: 9.25,
            }),
          },
        ],
      },
    ],
  };
}

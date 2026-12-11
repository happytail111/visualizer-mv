// ============================================================================
// src/project.js — Active MV Project File (Blank Starter State)
//
// Add tracks & blocks here. Each block supports:
//   {
//     id: "blk-01",
//     name: "BLOCK NAME",
//     startBeat: 0,       // or `start` in seconds
//     durationBeats: 4,   // or `duration` in seconds
//     mode: "2d",         // "acc" | "2d" | "3d" | "hybrid" | "fx"
//     color: "#111114",
//     fn(ctx) { ... },    // or { onStep, onRender3D, onRender2D }
//   }
// ============================================================================

export function createProject() {
  return {
    title: "UNTITLED",
    bpm: 120,
    beats: 32,          // 8 bars (4/4)
    aspect: "16:9",     // "16:9" | "9:16" | "1:1" (configured in project file, hidden from UI)
    background: "#FFFFFF",
    seed: 20260412,
    tracks: [
      { id: "tr-1", name: "01", blocks: [] },
      { id: "tr-2", name: "02", blocks: [] },
      { id: "tr-3", name: "03", blocks: [] },
      { id: "tr-4", name: "04", blocks: [] },
    ],
  };
}

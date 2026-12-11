// MV Project Configuration — edit this file to customize title, lyrics, BPM, and color palettes.
export const MV_CONFIG = {
  title: "MIDNIGHT PULSE",
  artist: "CODE VISUALIZER MV",
  bpm: 124,
  defaultScene: "neonSpectrum",
  defaultAspect: "16:9", // "16:9" | "9:16" | "1:1"
  palettes: {
    cyber: {
      name: "Cyber Neon",
      bgTop: "#050712",
      bgBottom: "#120826",
      primary: "#00f0ff",
      secondary: "#ff2a85",
      accent: "#a855f7",
      text: "#f8fafc",
    },
    sunset: {
      name: "Synth Sunset",
      bgTop: "#0d0618",
      bgBottom: "#2b0b2f",
      primary: "#ff6b35",
      secondary: "#ff2e93",
      accent: "#ffd166",
      text: "#fff7ed",
    },
    acid: {
      name: "Acid Monochrome",
      bgTop: "#050a07",
      bgBottom: "#0a1710",
      primary: "#b8ff3c",
      secondary: "#00e5a0",
      accent: "#e2f8ff",
      text: "#f0fdf4",
    },
    ice: {
      name: "Glacial Minimal",
      bgTop: "#060b14",
      bgBottom: "#0e1b2e",
      primary: "#60a5fa",
      secondary: "#c084fc",
      accent: "#38bdf8",
      text: "#f1f5f9",
    },
  },
  // Optional time-synced captions / lyrics (time in seconds)
  lyrics: [
    { start: 0.0, end: 4.0, text: "SYSTEM ONLINE // AUDIO REACTIVE" },
    { start: 4.0, end: 8.0, text: "DROP YOUR TRACK OR USE DEMO SYNTH" },
    { start: 8.0, end: 12.0, text: "EDIT SCENES & SHADERS IN CODE" },
    { start: 12.0, end: 16.0, text: "PREVIEW LIVE ON YOUR PHONE" },
  ],
};

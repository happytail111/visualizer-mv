// Hajime Tsunoda-inspired Graphic Motion & Silent Rhythm MV Config

export const MV_CONFIG = {
  title: "VISIBLE RHYTHM",
  subtitle: "STUDY 01 / PRIMITIVE MOTION",
  bpm: 136,
  totalBars: 16, // 16-bar structured MV cycle
  defaultScene: "autoMv",
  defaultPalette: "paper",
  defaultAspect: "16:9",
  defaultPattern: "hyperpop",

  // Print-poster / Tokyo contemporary graphic design palettes (no neon blur)
  palettes: {
    paper: {
      name: "PAPER",
      bg: "#F3F2ED",
      surface: "#E6E4DC",
      ink: "#0E0E10",
      muted: "#76756F",
      grid: "rgba(14, 14, 16, 0.14)",
      accent1: "#E53524", // Signal Vermilion
      accent2: "#1652F0", // Graphic Cobalt
      accent3: "#111114",
      invertBg: "#0E0E10",
      invertInk: "#F3F2ED",
    },
    carbon: {
      name: "CARBON",
      bg: "#0B0B0D",
      surface: "#15161A",
      ink: "#F4F4F0",
      muted: "#84868E",
      grid: "rgba(244, 244, 240, 0.14)",
      accent1: "#2563FF", // Electric Cobalt
      accent2: "#E8FF2A", // Signal Acid
      accent3: "#FF3B1D",
      invertBg: "#F4F4F0",
      invertInk: "#0B0B0D",
    },
    rhythm: {
      name: "RHYTHM",
      bg: "#EAECE7",
      surface: "#DCE0D7",
      ink: "#111214",
      muted: "#646862",
      grid: "rgba(17, 18, 20, 0.15)",
      accent1: "#1652F0", // Primary Blue
      accent2: "#FF3B1D", // Primary Red
      accent3: "#F0B800", // Primary Yellow
      invertBg: "#111214",
      invertInk: "#EAECE7",
    },
    mono: {
      name: "MONO",
      bg: "#09090A",
      surface: "#141416",
      ink: "#F6F6F4",
      muted: "#7D7D82",
      grid: "rgba(246, 246, 244, 0.16)",
      accent1: "#F6F6F4",
      accent2: "#9E9EA4",
      accent3: "#F6F6F4",
      invertBg: "#F6F6F4",
      invertInk: "#09090A",
    },
  },

  // Silent 16-step rhythm patterns (purely visual rhythmic choreography)
  patterns: {
    hyperpop: {
      name: "HYPERPOP",
      kick:  [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1],
      hat:   [1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1],
      perc:  [0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 1, 0],
    },
    minimal: {
      name: "MINIMAL",
      kick:  [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat:   [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0],
      perc:  [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1],
    },
    idm: {
      name: "IDM / POLY",
      kick:  [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0],
      snare: [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
      hat:   [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1],
      perc:  [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0],
    },
    breakbeat: {
      name: "BREAK",
      kick:  [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1],
      hat:   [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1],
      perc:  [0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0],
    },
  },
};

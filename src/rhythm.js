// Silent Visual Rhythm Engine — zero audio, deterministic time-driven step sequencer.
// Generates sharp graphic envelopes (kick, snare, hat, perc) and bar/phrase choreography.

export class RhythmClock {
  constructor(bpm = 136, totalBars = 16) {
    this.bpm = bpm;
    this.totalBars = totalBars;
    this.isPlaying = true;
    this.time = 0;
    this.lastMs = 0;
  }

  get duration() {
    const beatsPerBar = 4;
    return (this.totalBars * beatsPerBar * 60) / this.bpm;
  }

  setBpm(bpm) {
    const clamped = Math.max(70, Math.min(200, Number(bpm) || 136));
    const progress = this.duration > 0 ? this.time / this.duration : 0;
    this.bpm = clamped;
    this.time = progress * this.duration;
  }

  toggle() {
    this.isPlaying = !this.isPlaying;
    this.lastMs = performance.now();
    return this.isPlaying;
  }

  reset() {
    this.time = 0;
    this.lastMs = performance.now();
  }

  seek(seconds) {
    const dur = this.duration;
    this.time = ((seconds % dur) + dur) % dur;
    this.lastMs = performance.now();
  }

  advance(nowMs) {
    if (!this.lastMs) {
      this.lastMs = nowMs;
      return;
    }
    if (this.isPlaying) {
      const dt = Math.min(0.08, Math.max(0, (nowMs - this.lastMs) / 1000));
      this.time = (this.time + dt) % this.duration;
    }
    this.lastMs = nowMs;
  }

  // Deterministic rhythmic state for any given timestamp `t` (works for both live playback & offline frame export)
  sample(t, pattern, quantize = false) {
    const beatFloat = t * (this.bpm / 60);
    const stepFloat = beatFloat * 4; // 16th-note resolution
    const totalSteps = this.totalBars * 16;

    const stepIndexAbs = Math.floor(stepFloat);
    const step = ((stepIndexAbs % 16) + 16) % 16;
    const stepFrac = stepFloat - Math.floor(stepFloat);
    const beat = ((Math.floor(beatFloat) % 4) + 4) % 4;
    const beatFrac = beatFloat - Math.floor(beatFloat);
    const bar = ((Math.floor(beatFloat / 4) % this.totalBars) + this.totalBars) % this.totalBars;
    const barFrac = (beatFloat / 4) - Math.floor(beatFloat / 4);
    const section = Math.floor(bar / 4) % 4; // 4-bar MV acts (0..3)

    // Measure distance in steps since last trigger for sharp, crisp decay envelopes
    const envFor = (arr, decayRate) => {
      let best = 0;
      for (let lookback = 0; lookback < 6; lookback++) {
        const idx = ((step - lookback) % 16 + 16) % 16;
        if (arr[idx]) {
          const age = lookback + stepFrac;
          const v = Math.exp(-age * decayRate);
          if (v > best) best = v;
        }
      }
      return quantize ? Math.round(best * 4) / 4 : best;
    };

    const kick = envFor(pattern.kick, 2.3);
    const snare = envFor(pattern.snare, 2.8);
    const hat = envFor(pattern.hat, 5.2);
    const perc = envFor(pattern.perc, 3.4);

    // Count cumulative triggers up to current step (for discrete 90-degree snaps / index cycles)
    const countTriggers = (arr) => {
      const fullBars = Math.floor(stepIndexAbs / 16);
      let perBar = 0;
      for (let i = 0; i < 16; i++) if (arr[i]) perBar++;
      let partial = 0;
      for (let i = 0; i <= step; i++) if (arr[i]) partial++;
      return fullBars * perBar + partial;
    };

    const kickCount = countTriggers(pattern.kick);
    const snareCount = countTriggers(pattern.snare);
    const percCount = countTriggers(pattern.perc);

    // Sharp polarity inversion trigger on bar downbeats (every 4 bars) or snare accents in climax
    const isDownbeat = step === 0 && stepFrac < 0.35;
    const isBarAccent = bar % 4 === 0 && step === 0 && stepFrac < 0.5;
    const isStrobeAccent =
      (bar % 4 === 3 && step >= 12 && step % 2 === 0 && stepFrac < 0.45) ||
      (bar % 4 === 2 && step === 4 && stepFrac < 0.35);

    const energy = Math.min(1, kick * 0.48 + snare * 0.34 + perc * 0.24 + hat * 0.14);

    return {
      time: t,
      duration: this.duration,
      bpm: this.bpm,
      step,
      stepFloat,
      stepFrac: quantize ? Math.floor(stepFrac * 4) / 4 : stepFrac,
      stepIndexAbs,
      totalSteps,
      beat,
      beatFrac,
      bar,
      barFrac,
      section,
      kick,
      snare,
      hat,
      perc,
      kickCount,
      snareCount,
      percCount,
      isDownbeat,
      isBarAccent,
      isStrobeAccent,
      energy,
      pattern,
    };
  }
}

// Audio engine supporting uploaded audio files (Web Audio AnalyserNode),
// a built-in procedural Web Audio synth demo track, and fallback beat simulation.

export class AudioEngine {
  constructor(bpm = 124) {
    this.bpm = bpm;
    this.ctx = null;
    this.analyser = null;
    this.masterGain = null;
    this.freqData = new Uint8Array(128);
    this.waveData = new Uint8Array(128);

    this.mode = "demo"; // "demo" | "file"
    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = 60;
    this.lastTickMs = 0;

    // File playback state
    this.audioEl = null;
    this.mediaSource = null;
    this.fileName = null;
    this.objectUrl = null;

    // Demo synth scheduler state
    this.synthTimer = null;
    this.nextNoteTime = 0;
    this.stepIndex = 0;

    // Beat smoothing state
    this.bassSmooth = 0;
    this.midSmooth = 0;
    this.highSmooth = 0;
    this.beatPulse = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.8;
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.waveData = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  async loadFile(file) {
    this.stop();
    this.ensureContext();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
    }
    this.objectUrl = URL.createObjectURL(file);
    this.fileName = file.name;

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = "anonymous";
      this.audioEl.playsInline = true;
      this.audioEl.loop = true;
      this.mediaSource = this.ctx.createMediaElementSource(this.audioEl);
      this.mediaSource.connect(this.masterGain);
    }

    this.audioEl.src = this.objectUrl;
    this.mode = "file";

    await new Promise((resolve) => {
      const onLoaded = () => {
        this.duration = Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 60;
        this.currentTime = 0;
        this.audioEl.removeEventListener("loadedmetadata", onLoaded);
        resolve();
      };
      this.audioEl.addEventListener("loadedmetadata", onLoaded);
      this.audioEl.load();
    });

    await this.play();
  }

  useDemoTrack() {
    this.stop();
    this.mode = "demo";
    this.fileName = null;
    this.duration = 60;
    this.currentTime = 0;
  }

  async play() {
    this.ensureContext();
    if (this.ctx && this.ctx.state === "suspended") {
      await this.ctx.resume().catch(() => {});
    }

    this.isPlaying = true;
    this.lastTickMs = performance.now();

    if (this.mode === "file" && this.audioEl) {
      try {
        await this.audioEl.play();
      } catch (_) {
        this.isPlaying = false;
      }
    } else {
      this.startDemoSynth();
    }
  }

  pause() {
    this.isPlaying = false;
    if (this.mode === "file" && this.audioEl) {
      this.audioEl.pause();
    }
    this.stopDemoSynth();
  }

  stop() {
    this.pause();
    this.currentTime = 0;
    if (this.audioEl) {
      try {
        this.audioEl.currentTime = 0;
      } catch (_) {}
    }
  }

  seek(seconds) {
    const clamped = Math.max(0, Math.min(this.duration || 60, seconds));
    this.currentTime = clamped;
    if (this.mode === "file" && this.audioEl) {
      this.audioEl.currentTime = clamped;
    }
  }

  setVolume(val) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.02);
    }
  }

  // --- Procedural Electronic Demo Synth (Kick, Snare, Hat, Bass, Arp) ---
  startDemoSynth() {
    this.stopDemoSynth();
    if (!this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.04;
    this.stepIndex = Math.floor((this.currentTime * (this.bpm / 60)) * 4) % 32;

    const scheduleAhead = 0.14;
    this.synthTimer = setInterval(() => {
      if (!this.isPlaying || !this.ctx) return;
      const stepDur = 60 / this.bpm / 4; // 16th note
      while (this.nextNoteTime < this.ctx.currentTime + scheduleAhead) {
        this.triggerStep(this.stepIndex, this.nextNoteTime, stepDur);
        this.nextNoteTime += stepDur;
        this.stepIndex = (this.stepIndex + 1) % 32;
      }
    }, 30);
  }

  stopDemoSynth() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  triggerStep(step, time, stepDur) {
    // 4-on-the-floor kick
    if (step % 4 === 0) {
      this.playKick(time);
    }
    // Snare / clap on beats 2 & 4
    if (step % 8 === 4) {
      this.playSnare(time);
    }
    // Off-beat hi-hat
    if (step % 2 === 1) {
      this.playHat(time, step % 4 === 2 ? 0.14 : 0.08);
    }
    // Driving synth bassline (F minor / synthwave progression)
    const bassNotes = [
      43.65, 43.65, 51.91, 43.65, 43.65, 43.65, 58.27, 51.91,
      38.89, 38.89, 43.65, 38.89, 34.65, 34.65, 43.65, 51.91,
    ];
    if (step % 2 === 0) {
      const freq = bassNotes[(step / 2) % bassNotes.length];
      this.playBass(time, freq, stepDur * 1.7);
    }
    // Shimmering arpeggio
    const arpNotes = [
      349.23, 415.30, 523.25, 622.25, 523.25, 415.30, 698.46, 523.25,
      311.13, 392.00, 466.16, 622.25, 466.16, 392.00, 523.25, 466.16,
    ];
    const arpFreq = arpNotes[step % arpNotes.length];
    if (step % 2 === 0 || step % 4 === 3) {
      this.playArp(time, arpFreq, stepDur * 1.4);
    }
  }

  playKick(time) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.11);
    gain.gain.setValueAtTime(0.95, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  playSnare(time) {
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.14);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1100;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
  }

  playHat(time, level) {
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.045);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.2));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 7200;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
  }

  playBass(time, freq, dur) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, time);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(520, time);
    filter.frequency.exponentialRampToValueAtTime(160, time + dur);

    gain.gain.setValueAtTime(0.32, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  playArp(time, freq, dur) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, time);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq * 2.2, time);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  // Returns normalized audio analysis snapshot for visualizers
  sample(nowMs, sensitivity = 1.0) {
    if (this.isPlaying) {
      if (this.mode === "file" && this.audioEl) {
        this.currentTime = this.audioEl.currentTime || 0;
        if (Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0) {
          this.duration = this.audioEl.duration;
        }
      } else {
        const dt = Math.min(0.1, (nowMs - (this.lastTickMs || nowMs)) / 1000);
        this.currentTime = (this.currentTime + dt) % this.duration;
      }
      this.lastTickMs = nowMs;
    }

    let bass = 0;
    let mid = 0;
    let high = 0;

    if (this.isPlaying && this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.waveData);

      const n = this.freqData.length;
      const bassEnd = Math.max(4, Math.floor(n * 0.12));
      const midEnd = Math.floor(n * 0.48);

      for (let i = 0; i < bassEnd; i++) bass += this.freqData[i];
      for (let i = bassEnd; i < midEnd; i++) mid += this.freqData[i];
      for (let i = midEnd; i < n; i++) high += this.freqData[i];

      bass = Math.min(1, (bass / (bassEnd * 255)) * sensitivity);
      mid = Math.min(1, (mid / ((midEnd - bassEnd) * 255)) * sensitivity);
      high = Math.min(1, (high / ((n - midEnd) * 255)) * sensitivity);
    } else {
      // Idle preview mode: smooth procedural animation so the preview looks alive before tapping Play
      const t = nowMs * 0.001;
      const beatPhase = (t * (this.bpm / 60)) % 1;
      const kick = Math.pow(Math.max(0, 1 - beatPhase * 2.6), 2.2);
      const snarePhase = ((t * (this.bpm / 60)) + 0.5) % 1;
      const snare = Math.pow(Math.max(0, 1 - snarePhase * 3.5), 2.0);

      for (let i = 0; i < this.freqData.length; i++) {
        const u = i / this.freqData.length;
        const lowBoost = Math.exp(-u * 6.5) * (0.45 + 0.55 * kick);
        const midWave = Math.sin(u * 14 - t * 4.2) * 0.5 + 0.5;
        const hiSpark = Math.sin(u * 40 + t * 9.5) * 0.5 + 0.5;
        const val = (lowBoost * 0.72 + midWave * (1 - u) * 0.32 + hiSpark * snare * 0.25) * sensitivity;
        this.freqData[i] = Math.min(255, Math.max(0, Math.floor(val * 235)));
      }
      for (let i = 0; i < this.waveData.length; i++) {
        const u = i / this.waveData.length;
        const w =
          Math.sin(u * Math.PI * 6 + t * 5.0) * (0.25 + kick * 0.35) +
          Math.sin(u * Math.PI * 16 - t * 8.0) * 0.12;
        this.waveData[i] = Math.min(255, Math.max(0, Math.floor(128 + w * 110)));
      }

      bass = Math.min(1, (0.35 + 0.55 * kick) * sensitivity);
      mid = Math.min(1, (0.28 + 0.28 * Math.sin(t * 2.3) ** 2) * sensitivity);
      high = Math.min(1, (0.2 + 0.35 * snare) * sensitivity);
    }

    this.bassSmooth += (bass - this.bassSmooth) * 0.28;
    this.midSmooth += (mid - this.midSmooth) * 0.22;
    this.highSmooth += (high - this.highSmooth) * 0.24;

    if (bass > 0.62 && bass > this.bassSmooth * 1.06) {
      this.beatPulse = Math.min(1, this.beatPulse + 0.45);
    }
    this.beatPulse *= 0.88;

    return {
      time: this.isPlaying ? this.currentTime : nowMs * 0.001,
      duration: this.duration,
      bass: this.bassSmooth,
      mid: this.midSmooth,
      high: this.highSmooth,
      beat: this.beatPulse,
      energy: (this.bassSmooth * 0.5 + this.midSmooth * 0.3 + this.highSmooth * 0.2),
      freq: this.freqData,
      wave: this.waveData,
      isPlaying: this.isPlaying,
      isSimulated: !this.isPlaying,
    };
  }
}

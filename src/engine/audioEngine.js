// ============================================================================
// src/engine/audioEngine.js — Playhead-Synced WAV Track Playback & Waveforms
// Decodes local .wav / audio files via Web Audio API, generates cached waveform
// peak summaries for timeline clips, and keeps playback sample-locked to `t`.
// ============================================================================

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map(); // audioId -> { buffer, peaks, duration, name }
    this.activeSources = [];
    this.isPlaying = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  hasBuffer(audioId) {
    return this.buffers.has(audioId);
  }

  getMeta(audioId) {
    return this.buffers.get(audioId) || null;
  }

  async decodeAndStore(audioId, arrayBuffer, name = "audio.wav") {
    const ctx = this.ensureContext();
    if (!ctx) throw new Error("Web Audio API is unavailable");
    // decodeAudioData detaches the passed ArrayBuffer in some browsers, so slice a copy
    const copy = arrayBuffer.slice(0);
    const buffer = await ctx.decodeAudioData(copy);
    const peaks = computePeaks(buffer, 1200);
    const entry = {
      id: audioId,
      name,
      buffer,
      peaks,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
    };
    this.buffers.set(audioId, entry);
    return entry;
  }

  stopAll() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {}
    }
    this.activeSources = [];
    this.isPlaying = false;
  }

  /**
   * Starts all audible audio clips on the DAW timeline synced to playhead time `tSec`.
   */
  startFrom(daw, tSec) {
    this.stopAll();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const anySolo = daw.tracks.some((tr) => tr.solo);

    for (const track of daw.tracks) {
      const audible = anySolo ? track.solo && !track.mute : !track.mute;
      if (!audible) continue;

      for (const blk of track.blocks) {
        if (!blk.enabled || blk.mode !== "audio" || !blk.audioId) continue;
        const entry = this.buffers.get(blk.audioId);
        if (!entry || !entry.buffer) continue;

        const { startSec, durationSec } = daw.getBlockTiming(blk);
        const endSec = startSec + durationSec;
        if (tSec >= endSec) continue;

        const trimStart = Math.max(0, Number(blk.trimStartSec || 0));
        const gainVal = blk.params && blk.params.gain !== undefined ? Number(blk.params.gain) : 1.0;

        let when = now;
        let offset = trimStart;
        let playDur = durationSec;

        if (tSec >= startSec) {
          const alreadyIntoClip = tSec - startSec;
          offset = trimStart + alreadyIntoClip;
          playDur = Math.max(0, durationSec - alreadyIntoClip);
        } else {
          when = now + (startSec - tSec);
        }

        const remainingInBuffer = Math.max(0, entry.buffer.duration - offset);
        playDur = Math.min(playDur, remainingInBuffer);
        if (playDur <= 0.005) continue;

        const src = ctx.createBufferSource();
        src.buffer = entry.buffer;
        const gainNode = ctx.createGain();
        gainNode.gain.value = Math.max(0, Math.min(2, gainVal));
        src.connect(gainNode);
        gainNode.connect(ctx.destination);
        src.start(when, offset, playDur);
        this.activeSources.push(src);
      }
    }

    this.isPlaying = true;
  }
}

function computePeaks(audioBuffer, numBins = 220) {
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
  const len = ch0.length;
  const step = Math.max(1, Math.floor(len / numBins));
  const peaks = new Float32Array(numBins);

  for (let i = 0; i < numBins; i++) {
    const start = i * step;
    const end = Math.min(len, start + step);
    let maxAbs = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += stride) {
      let v = Math.abs(ch0[j]);
      if (ch1) v = Math.max(v, Math.abs(ch1[j]));
      if (v > maxAbs) maxAbs = v;
    }
    peaks[i] = maxAbs;
  }
  return peaks;
}

/**
 * Draws a crisp waveform inside a clip canvas accounting for trimStartSec and clip duration.
 */
export function drawClipWaveform(canvas, entry, trimStartSec, clipDurationSec) {
  if (!canvas || !entry || !entry.peaks || !entry.duration) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const peaks = entry.peaks;
  const totalDur = Math.max(0.001, entry.duration);
  const startFrac = Math.max(0, Math.min(1, trimStartSec / totalDur));
  const endFrac = Math.max(startFrac, Math.min(1, (trimStartSec + clipDurationSec) / totalDur));

  const barCount = Math.max(12, Math.floor(w / 2));
  const midY = h / 2;

  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  for (let x = 0; x < barCount; x++) {
    const frac = startFrac + (x / barCount) * (endFrac - startFrac);
    const binIdx = Math.min(peaks.length - 1, Math.floor(frac * peaks.length));
    const amp = peaks[binIdx] || 0;
    const barH = Math.max(2, amp * (h * 0.86));
    ctx.fillRect(x * 2, midY - barH / 2, 1.4, barH);
  }
}

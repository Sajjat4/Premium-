import type { AudioClip, AudioPreset } from '../types/studio';

export const AUDIO_PRESET_OPTIONS: Array<{ id: AudioPreset; label: string; kind: 'sfx' | 'bgm'; defaultSec: number }> = [
  { id: 'whoosh', label: 'Cinematic Whoosh', kind: 'sfx', defaultSec: 0.9 },
  { id: 'impact', label: 'Sub Impact Hit', kind: 'sfx', defaultSec: 1.2 },
  { id: 'riser', label: 'Tension Riser', kind: 'sfx', defaultSec: 1.5 },
  { id: 'glitch-zap', label: 'Glitch Zap', kind: 'sfx', defaultSec: 0.65 },
  { id: 'ui-click', label: 'Crisp UI Click', kind: 'sfx', defaultSec: 0.25 },
  { id: 'sub-drop', label: 'Deep Sub Drop', kind: 'sfx', defaultSec: 1.4 },
  { id: 'chime', label: 'Crystal Chime', kind: 'sfx', defaultSec: 1.2 },
  { id: 'synth-pulse', label: 'Analog Synth Pulse', kind: 'bgm', defaultSec: 15 },
  { id: 'ambient-pad', label: 'Atmospheric Pad', kind: 'bgm', defaultSec: 15 },
  { id: 'driving-beat', label: 'Electronic Beat', kind: 'bgm', defaultSec: 15 },
];

class StudioSfxEngine {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeNodes: Array<{ source: AudioBufferSourceNode; gain: GainNode }> = [];

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async getBuffer(clip: Pick<AudioClip, 'preset' | 'customSrc' | 'durationSec'>, targetCtx?: BaseAudioContext): Promise<AudioBuffer> {
    const ctx = targetCtx || this.ensureContext();
    const cacheKey = clip.preset === 'custom' && clip.customSrc
      ? `custom:${clip.customSrc}`
      : `${clip.preset}:${Math.max(0.2, Math.round(clip.durationSec * 4) / 4)}`;

    if (!targetCtx && this.bufferCache.has(cacheKey)) {
      return this.bufferCache.get(cacheKey)!;
    }

    if (clip.preset === 'custom' && clip.customSrc) {
      const resp = await fetch(clip.customSrc);
      const arr = await resp.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      if (!targetCtx) this.bufferCache.set(cacheKey, decoded);
      return decoded;
    }

    const buf = this.synthesizePreset(ctx, clip.preset, Math.max(0.25, clip.durationSec));
    if (!targetCtx) this.bufferCache.set(cacheKey, buf);
    return buf;
  }

  private synthesizePreset(ctx: BaseAudioContext, preset: AudioPreset, durationSec: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * durationSec));
    const buffer = ctx.createBuffer(2, len, sr);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    if (preset === 'whoosh') {
      let lastL = 0;
      let lastR = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const p = t / durationSec;
        const env = Math.sin(Math.PI * p) ** 1.6;
        const cutoff = 0.04 + 0.32 * Math.sin(Math.PI * p);
        const nL = Math.random() * 2 - 1;
        const nR = Math.random() * 2 - 1;
        lastL += cutoff * (nL - lastL);
        lastR += cutoff * (nR - lastR);
        const sub = Math.sin(2 * Math.PI * (70 + 160 * Math.sin(Math.PI * p)) * t) * 0.28;
        left[i] = (lastL * 0.85 + sub) * env;
        right[i] = (lastR * 0.85 + sub) * env;
      }
      return buffer;
    }

    if (preset === 'impact') {
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 4.5);
        const pitch = 135 * Math.exp(-t * 14) + 38;
        const punch = Math.sin(2 * Math.PI * pitch * t) * 0.85;
        const crack = (Math.random() * 2 - 1) * Math.exp(-t * 32) * 0.55;
        const val = Math.tanh((punch + crack) * 1.4) * env * 0.85;
        left[i] = val;
        right[i] = val;
      }
      return buffer;
    }

    if (preset === 'riser') {
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const p = t / durationSec;
        const freq = 110 * Math.pow(8, p);
        phase += (2 * Math.PI * freq) / sr;
        const env = Math.pow(p, 1.8) * (p > 0.94 ? (1 - p) / 0.06 : 1);
        const noise = (Math.random() * 2 - 1) * 0.25 * p;
        const tone = (Math.sin(phase) * 0.5 + Math.sin(phase * 1.5) * 0.25) * 0.7;
        left[i] = (tone + noise) * env * 0.8;
        right[i] = (tone * 0.96 - noise * 0.9) * env * 0.8;
      }
      return buffer;
    }

    if (preset === 'glitch-zap') {
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const p = t / durationSec;
        const gate = Math.sin(2 * Math.PI * 26 * t) > -0.2 ? 1 : 0.15;
        const fm = Math.sin(2 * Math.PI * 190 * t) * 6;
        const sq = Math.sign(Math.sin(2 * Math.PI * (420 - 260 * p) * t + fm));
        const noise = (Math.random() * 2 - 1) * 0.35;
        const env = Math.exp(-p * 3.2) * gate;
        left[i] = (sq * 0.45 + noise) * env * 0.7;
        right[i] = (-sq * 0.45 + noise) * env * 0.7;
      }
      return buffer;
    }

    if (preset === 'ui-click') {
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 48);
        const val = (Math.sin(2 * Math.PI * 1650 * t) * 0.5 + Math.sin(2 * Math.PI * 3200 * t) * 0.3) * env;
        left[i] = val;
        right[i] = val;
      }
      return buffer;
    }

    if (preset === 'sub-drop') {
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const p = t / durationSec;
        const freq = 95 * Math.pow(0.32, p);
        const env = Math.exp(-p * 2.2) * Math.min(1, t / 0.02);
        const val = Math.sin(2 * Math.PI * freq * t) * env * 0.9;
        left[i] = val;
        right[i] = val;
      }
      return buffer;
    }

    if (preset === 'chime') {
      const freqs = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        let sum = 0;
        freqs.forEach((f, idx) => {
          const onset = idx * 0.055;
          if (t >= onset) {
            const dt = t - onset;
            sum += Math.sin(2 * Math.PI * f * dt) * Math.exp(-dt * 3.8) * 0.25;
          }
        });
        left[i] = sum;
        right[i] = sum * 0.95;
      }
      return buffer;
    }

    if (preset === 'synth-pulse') {
      const bassNotes = [55, 55, 65.41, 49.0];
      const stepSec = 0.25;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const barIdx = Math.floor(t / 2) % bassNotes.length;
        const freq = bassNotes[barIdx];
        const stepT = t % stepSec;
        const pulseEnv = Math.exp(-stepT * 7.5);
        const saw = ((t * freq) % 1) * 2 - 1;
        const sub = Math.sin(2 * Math.PI * freq * t);
        const pad = Math.sin(2 * Math.PI * (freq * 4) * t) * 0.14 + Math.sin(2 * Math.PI * (freq * 6) * t) * 0.1;
        const mix = (saw * 0.22 * pulseEnv + sub * 0.34 * pulseEnv + pad);
        left[i] = mix * 0.72;
        right[i] = (mix + Math.sin(2 * Math.PI * (freq * 4 + 1.2) * t) * 0.1) * 0.72;
      }
      return buffer;
    }

    if (preset === 'driving-beat') {
      const bpm = 124;
      const beatSec = 60 / bpm;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const beatPos = t % beatSec;
        const halfBeatPos = t % (beatSec / 2);
        const kickPitch = 140 * Math.exp(-beatPos * 22) + 46;
        const kick = Math.sin(2 * Math.PI * kickPitch * beatPos) * Math.exp(-beatPos * 9) * 0.65;
        const hat = (Math.random() * 2 - 1) * Math.exp(-Math.max(0, halfBeatPos - beatSec / 4) * 55) * (halfBeatPos > beatSec / 4 ? 0.22 : 0);
        const bass = Math.sin(2 * Math.PI * 55 * t) * 0.28 * (1 - Math.exp(-beatPos * 12));
        const val = Math.tanh(kick + hat + bass) * 0.8;
        left[i] = val;
        right[i] = val;
      }
      return buffer;
    }

    // ambient-pad
    const chord = [130.81, 196.0, 246.94, 293.66];
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let sumL = 0;
      let sumR = 0;
      chord.forEach((f, idx) => {
        const lfo = 1 + 0.003 * Math.sin(2 * Math.PI * (0.2 + idx * 0.07) * t);
        sumL += Math.sin(2 * Math.PI * f * lfo * t) * 0.18;
        sumR += Math.sin(2 * Math.PI * (f + 0.6) * lfo * t) * 0.18;
      });
      left[i] = sumL;
      right[i] = sumR;
    }
    return buffer;
  }

  public stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
  }

  public async auditionClip(clip: AudioClip): Promise<void> {
    this.stopAll();
    const ctx = this.ensureContext();
    const buf = await this.getBuffer(clip, ctx);
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buf;
    const playDur = Math.min(2.5, clip.durationSec, buf.duration);
    gain.gain.setValueAtTime(Math.max(0.01, clip.volume), ctx.currentTime);
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(ctx.currentTime, 0, playDur);
    this.activeNodes.push({ source, gain });
  }

  public async playFrom(playheadSec: number, clips: AudioClip[]): Promise<void> {
    this.stopAll();
    const ctx = this.ensureContext();
    const hasSolo = clips.some((c) => c.solo && !c.muted);
    const now = ctx.currentTime;

    for (const clip of clips) {
      if (clip.muted) continue;
      if (hasSolo && !clip.solo) continue;

      const clipEnd = clip.startSec + clip.durationSec;
      if (clipEnd <= playheadSec) continue;

      try {
        const buf = await this.getBuffer(clip, ctx);
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = buf;
        if (clip.kind === 'bgm' && buf.duration < clip.durationSec) {
          source.loop = true;
        }

        const delay = Math.max(0, clip.startSec - playheadSec);
        const offset = Math.max(0, playheadSec - clip.startSec);
        const remaining = clip.durationSec - offset;
        const startAt = now + delay;
        const endAt = startAt + remaining;

        const targetVol = Math.max(0.0001, clip.volume);
        const fadeIn = Math.min(clip.fadeInSec, remaining * 0.4);
        const fadeOut = Math.min(clip.fadeOutSec, remaining * 0.4);

        if (offset < fadeIn && fadeIn > 0.01) {
          gain.gain.setValueAtTime(0.0001, startAt);
          gain.gain.linearRampToValueAtTime(targetVol, startAt + (fadeIn - offset));
        } else {
          gain.gain.setValueAtTime(targetVol, startAt);
        }

        if (fadeOut > 0.01) {
          const fadeOutStart = Math.max(startAt, endAt - fadeOut);
          gain.gain.setValueAtTime(targetVol, fadeOutStart);
          gain.gain.linearRampToValueAtTime(0.0001, endAt);
        }

        source.connect(gain);
        gain.connect(ctx.destination);
        source.start(startAt, offset % buf.duration, remaining);
        this.activeNodes.push({ source, gain });
      } catch {
        // skip faulty audio clip without breaking playback
      }
    }
  }

  /**
   * Pre-renders all enabled timeline audio clips into a single stereo AudioBuffer
   * so MediaRecorder receives synchronized SFX + BGM during video export.
   */
  public async renderMixdownBuffer(clips: AudioClip[], totalDurationSec: number): Promise<AudioBuffer | null> {
    const active = clips.filter((c) => !c.muted);
    const hasSolo = active.some((c) => c.solo);
    const filtered = hasSolo ? active.filter((c) => c.solo) : active;
    if (filtered.length === 0 || totalDurationSec <= 0) return null;

    const sampleRate = 44100;
    const offline = new OfflineAudioContext(2, Math.ceil(totalDurationSec * sampleRate), sampleRate);

    for (const clip of filtered) {
      try {
        const buf = await this.getBuffer(clip, offline);
        const source = offline.createBufferSource();
        const gain = offline.createGain();
        source.buffer = buf;
        if (clip.kind === 'bgm' && buf.duration < clip.durationSec) {
          source.loop = true;
        }
        const startAt = Math.max(0, clip.startSec);
        const dur = Math.min(clip.durationSec, totalDurationSec - startAt);
        if (dur <= 0) continue;

        const targetVol = Math.max(0.0001, clip.volume);
        const fadeIn = Math.min(clip.fadeInSec, dur * 0.4);
        const fadeOut = Math.min(clip.fadeOutSec, dur * 0.4);

        if (fadeIn > 0.01) {
          gain.gain.setValueAtTime(0.0001, startAt);
          gain.gain.linearRampToValueAtTime(targetVol, startAt + fadeIn);
        } else {
          gain.gain.setValueAtTime(targetVol, startAt);
        }
        if (fadeOut > 0.01) {
          gain.gain.setValueAtTime(targetVol, startAt + dur - fadeOut);
          gain.gain.linearRampToValueAtTime(0.0001, startAt + dur);
        }

        source.connect(gain);
        gain.connect(offline.destination);
        source.start(startAt, 0, dur);
      } catch {
        // continue
      }
    }

    return offline.startRendering();
  }
}

export const sfxEngine = new StudioSfxEngine();

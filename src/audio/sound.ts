export type SoundEvent =
  | 'card-move'
  | 'invalid-drop'
  | 'stock-draw'
  | 'stock-recycle'
  | 'card-flip'
  | 'foundation'
  | 'auto-complete'
  | 'win'
  | 'hint';

export interface SoundPlayOptions {
  rank?: number;
}

export interface SoundController {
  setConfig(enabled: boolean, volumePercent: number): void;
  play(event: SoundEvent, options?: SoundPlayOptions): void;
}

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  if (typeof AudioContext !== 'undefined') return AudioContext;
  const win = window as unknown as { webkitAudioContext?: AudioContextCtor };
  return win.webkitAudioContext ?? null;
}

export function createSoundController(initialEnabled = true, initialVolume = 60): SoundController {
  let enabled = initialEnabled;
  let volume = Math.max(0, Math.min(100, initialVolume));
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  function ensureContext(): { ctx: AudioContext; master: GainNode } | null {
    if (!enabled || volume <= 0) return null;
    if (!ctx) {
      const Ctor = getAudioContextCtor();
      if (!Ctor) return null;
      try {
        ctx = new Ctor();
        masterGain = ctx.createGain();
        masterGain.gain.value = (volume / 100) * 0.45;
        masterGain.connect(ctx.destination);
      } catch {
        ctx = null;
        masterGain = null;
        return null;
      }
    }
    if (!masterGain) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    masterGain.gain.setTargetAtTime((volume / 100) * 0.45, ctx.currentTime, 0.01);
    return { ctx, master: masterGain };
  }

  function getNoiseBuffer(audioCtx: AudioContext): AudioBuffer {
    if (noiseBuffer && noiseBuffer.sampleRate === audioCtx.sampleRate) {
      return noiseBuffer;
    }
    const length = Math.floor(audioCtx.sampleRate * 0.12);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return buffer;
  }

  function playTone(
    audioCtx: AudioContext,
    dest: AudioNode,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  function playNoiseBurst(
    audioCtx: AudioContext,
    dest: AudioNode,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    const src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer(audioCtx);

    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    }

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.008, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  return {
    setConfig(nextEnabled, nextVolume) {
      enabled = nextEnabled;
      volume = Math.max(0, Math.min(100, Math.round(nextVolume)));
      if (ctx && masterGain) {
        const target = enabled ? (volume / 100) * 0.45 : 0;
        masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.01);
      }
    },

    play(event, options) {
      const ready = ensureContext();
      if (!ready) return;
      const { ctx: audioCtx, master } = ready;
      const now = audioCtx.currentTime;

      try {
        switch (event) {
          case 'card-move': {
            playNoiseBurst(audioCtx, master, 'bandpass', 1400, 900, 1.4, now, 0.045, 0.28);
            playTone(audioCtx, master, 'triangle', 230, 135, now, 0.055, 0.22);
            break;
          }
          case 'invalid-drop': {
            playTone(audioCtx, master, 'triangle', 190, 130, now, 0.085, 0.24);
            playTone(audioCtx, master, 'triangle', 150, 105, now + 0.075, 0.09, 0.18);
            break;
          }
          case 'stock-draw': {
            playNoiseBurst(audioCtx, master, 'highpass', 1700, 2900, 0.9, now, 0.055, 0.24);
            playTone(audioCtx, master, 'sine', 480, 620, now, 0.035, 0.1);
            break;
          }
          case 'stock-recycle': {
            const freqs = [390, 470, 560];
            freqs.forEach((f, idx) => {
              const t = now + idx * 0.038;
              playNoiseBurst(audioCtx, master, 'bandpass', 1600 + idx * 250, 1200, 1.2, t, 0.035, 0.2);
              playTone(audioCtx, master, 'sine', f, f * 1.08, t, 0.04, 0.12);
            });
            break;
          }
          case 'card-flip': {
            playNoiseBurst(audioCtx, master, 'bandpass', 2100, 3200, 1.1, now, 0.045, 0.22);
            playTone(audioCtx, master, 'sine', 460, 690, now, 0.05, 0.13);
            break;
          }
          case 'foundation': {
            const rank = Math.max(0, Math.min(12, options?.rank ?? 0));
            const base = 523.25 * Math.pow(2, rank / 24); // gentle half-semitone climb from C5
            playTone(audioCtx, master, 'sine', base, base, now, 0.13, 0.26);
            playTone(audioCtx, master, 'triangle', base * 1.5, base * 1.5, now + 0.03, 0.14, 0.14);
            break;
          }
          case 'auto-complete': {
            const rank = Math.max(0, Math.min(12, options?.rank ?? 0));
            const freq = 587.33 * Math.pow(2, rank / 18);
            playTone(audioCtx, master, 'sine', freq, freq * 1.03, now, 0.075, 0.2);
            break;
          }
          case 'win': {
            const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
            notes.forEach((freq, idx) => {
              const t = now + idx * 0.095;
              const dur = idx === notes.length - 1 ? 0.36 : 0.16;
              playTone(audioCtx, master, 'triangle', freq, freq, t, dur, 0.26);
              playTone(audioCtx, master, 'sine', freq * 2, freq * 2, t, dur * 0.8, 0.09);
            });
            break;
          }
          case 'hint': {
            playTone(audioCtx, master, 'sine', 659.25, 659.25, now, 0.09, 0.18);
            playTone(audioCtx, master, 'sine', 880, 880, now + 0.08, 0.12, 0.2);
            break;
          }
        }
      } catch {
        // Silently ignore Web Audio playback errors
      }
    },
  };
}

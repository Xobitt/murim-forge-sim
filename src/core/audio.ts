import type { AudioSettings, RarityId } from './types';

export const BGM_SOURCES = [
  '/assets/audio/bgm_forge.mp3',
  '/assets/audio/bgm_forge.wav',
];

class MurimAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private bgmSourceIndex = 0;
  private bgmStarted = false;
  private fadeTimer: number | null = null;
  private settings: AudioSettings = {
    bgmVolume: 0.35,
    sfxVolume: 0.65,
    muted: false,
  };

  setSettings(next: AudioSettings): void {
    this.settings = { ...next };
    if (this.bgmEl) {
      this.bgmEl.volume = this.settings.muted ? 0 : this.settings.bgmVolume;
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.8);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.startBgm();
  }

  private startBgm(): void {
    if (this.bgmStarted) {
      if (this.bgmEl && this.bgmEl.paused && !this.settings.muted) {
        void this.bgmEl.play().catch(() => {});
      }
      return;
    }
    this.bgmStarted = true;
    const audio = new Audio(BGM_SOURCES[this.bgmSourceIndex]);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.addEventListener('error', () => {
      if (this.bgmSourceIndex + 1 < BGM_SOURCES.length) {
        this.bgmSourceIndex += 1;
        audio.src = BGM_SOURCES[this.bgmSourceIndex];
        void audio.play().catch(() => {});
      }
    });
    this.bgmEl = audio;
    void audio
      .play()
      .then(() => {
        if (this.fadeTimer !== null) window.clearInterval(this.fadeTimer);
        let step = 0;
        const steps = 18;
        this.fadeTimer = window.setInterval(() => {
          step += 1;
          const target = this.settings.muted ? 0 : this.settings.bgmVolume;
          audio.volume = Math.min(target, (target * step) / steps);
          if (step >= steps && this.fadeTimer !== null) {
            window.clearInterval(this.fadeTimer);
            this.fadeTimer = null;
          }
        }, 70);
      })
      .catch(() => {
        this.bgmStarted = false;
      });
  }

  private ensureSfxContext(): AudioContext | null {
    if (this.settings.muted || this.settings.sfxVolume <= 0.01) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Low-pass filtered wind/fire roar for furnace bellows */
  playBellows(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.45);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    const vol = this.settings.sfxVolume * 0.28;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.5);
  }

  /**
   * Inharmonic metallic anvil modal synthesis.
   * quality: 0 = good, 1 = great, 2 = perfect
   */
  playAnvilClang(quality: 0 | 1 | 2 = 1): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.settings.sfxVolume;
    const baseFreq = quality === 2 ? 640 : quality === 1 ? 560 : 490;
    const partials = [
      { ratio: 1.0, amp: 0.28, decay: 0.55 },
      { ratio: 2.01, amp: 0.22, decay: 0.42 },
      { ratio: 2.756, amp: 0.19, decay: 0.36 },
      { ratio: 4.14, amp: 0.14, decay: 0.26 },
      { ratio: 5.404, amp: 0.1, decay: 0.18 },
      { ratio: 6.82, amp: quality === 2 ? 0.11 : 0.06, decay: 0.15 },
    ];

    const master = ctx.createGain();
    master.gain.setValueAtTime(vol * 0.65, now);
    master.connect(ctx.destination);

    // Metallic body resonance
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * p.ratio, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * p.ratio * 0.992, now + p.decay);

      const g = ctx.createGain();
      g.gain.setValueAtTime(p.amp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + p.decay);
      osc.connect(g).connect(master);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }

    // Crisp hammer transient strike
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(quality === 2 ? 4200 : 3200, now);
      hp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.32, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      noise.connect(hp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.06);
    }
  }

  /** Bandpass noise steam hiss decay for water quenching */
  playQuench(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(950, now + 0.85);
    bp.Q.value = 0.85;

    const gain = ctx.createGain();
    const vol = this.settings.sfxVolume * 0.38;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

    src.connect(bp).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 1.0);
  }

  /** Staggered metallic gold coin clinks */
  playCoins(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.settings.sfxVolume * 0.22;
    const freqs = [2420, 3180, 3860];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** Deep resonant temple bronze gong for Epic/Legendary/Mythic or +5/+10/+15 */
  playGong(intensity: 'medium' | 'grand' = 'grand'): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.settings.sfxVolume * (intensity === 'grand' ? 0.5 : 0.3);
    const dur = intensity === 'grand' ? 2.1 : 1.25;
    const base = intensity === 'grand' ? 98 : 132;
    const ratios = [1.0, 1.52, 2.09, 2.94, 4.16];
    ratios.forEach((r, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(base * r, now);
      osc.frequency.exponentialRampToValueAtTime(base * r * 0.985, now + dur);
      const g = ctx.createGain();
      const peak = vol / (i + 1.15);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0006, now + dur * (1 - i * 0.1));
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    });
  }

  playReveal(rarity: RarityId): void {
    if (rarity === 'mythic' || rarity === 'legendary') {
      this.playGong('grand');
    } else if (rarity === 'epic') {
      this.playGong('medium');
    } else {
      this.playAnvilClang(rarity === 'rare' ? 2 : 1);
    }
  }

  playEnhance(success: boolean, milestone: boolean): void {
    if (milestone && success) {
      this.playGong('grand');
      return;
    }
    if (success) {
      this.playAnvilClang(2);
      return;
    }
    // Heavy dull iron thud on enhancement failure
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(lp).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** High-stakes destruction sound: metallic crack + shattering glass bursts + hollow collapse */
  playShatter(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.settings.sfxVolume;

    // 1. Sharp metallic fracture pings
    const crackFreqs = [1620, 2380, 3110, 4420];
    crackFreqs.forEach((f, idx) => {
      const t = now + idx * 0.018;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol * 0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });

    // 2. High-pass crackling shatter noise bursts
    if (this.noiseBuffer) {
      [0, 0.07, 0.16].forEach((offset, i) => {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer!;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2200 + i * 650, now + offset);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * (0.42 - i * 0.1), now + offset);
        ng.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);
        src.connect(hp).connect(ng).connect(ctx.destination);
        src.start(now + offset);
        src.stop(now + offset + 0.24);
      });
    }

    // 3. Low hollow collapse thud
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(92, now + 0.02);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.55);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(vol * 0.5, now + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now + 0.02);
    sub.stop(now + 0.62);
  }
}

export const audioEngine = new MurimAudioEngine();

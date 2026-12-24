import { createSeededRng } from '../engine/daily';
import { hertz, Music, SCALE, type MusicScene } from './music';

export interface SoundSettings {
  soundEnabled: boolean;
  voiceEnabled: boolean;
  /** 0 to 1, as the slider shows it. */
  musicVolume: number;
  effects: number;
  haptics: boolean;
}

export const DEFAULT_SOUND: SoundSettings = { soundEnabled: true, voiceEnabled: true, musicVolume: 0.1, effects: 0.8, haptics: true };

/** iPhones and iPads give web pages no way to vibrate. */
export const canVibrate = () => 'vibrate' in navigator && window.matchMedia('(pointer: coarse)').matches;

/** Hearing is not linear: half way on the slider should sound half as loud. */
const loudness = (slider: number) => slider ** 2;

class AuctionAudio {
  private ctx: AudioContext | null = null;
  /** Everything passes the master; the effects and the music each have their own volume before it. */
  private master: GainNode | null = null;
  private effects: GainNode | null = null;
  private musicOut: GainNode | null = null;
  private musicDip: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private music: Music | null = null;
  private scene: MusicScene = 'home';
  private settings = DEFAULT_SOUND;
  private onAnnouncementEnd: (() => void) | null = null;

  constructor() {
    if (typeof window === 'undefined') return;
    // Browsers keep a page silent until the player touches it, and phones silence it again after a call.
    for (const type of ['click', 'keydown'] as const) {
      window.addEventListener(type, () => void this.getContext()?.resume().then(() => this.updateMusic()), true);
    }
    document.addEventListener('visibilitychange', () => this.updateMusic());
  }

  public setAnnouncementEndHandler(fn: (() => void) | null): void {
    this.onAnnouncementEnd = fn;
  }

  public apply(settings: SoundSettings): void {
    this.settings = settings;
    if (!settings.soundEnabled || !settings.voiceEnabled) this.cancelSpeech();
    this.updateVolumes();
    this.updateMusic();
  }

  public setScene(scene: MusicScene): void {
    this.scene = scene;
    this.updateMusic();
  }

  private updateVolumes(): void {
    if (!this.ctx) return;
    const { soundEnabled, musicVolume, effects } = this.settings;
    const set = (node: GainNode | null, value: number) => node?.gain.setTargetAtTime(value, this.ctx!.currentTime, 0.03);
    set(this.master, soundEnabled ? 1 : 0);
    set(this.effects, loudness(effects) * 1.55);
    set(this.musicOut, loudness(musicVolume) * 4);
  }

  private updateMusic(): void {
    if (!this.music) return;
    if (this.settings.soundEnabled && this.settings.musicVolume > 0 && !document.hidden && this.ctx?.state === 'running') this.music.play(this.scene);
    else this.music.stop();
  }

  /** The music steps back while something more important is heard. */
  private dipMusic(seconds: number): void {
    if (!this.ctx || !this.musicDip) return;
    const now = this.ctx.currentTime;
    const { gain } = this.musicDip;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.3, now, 0.08);
    gain.setTargetAtTime(1, now + seconds, 0.5);
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.settings.haptics) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // gracefully ignore on unsupported platforms
    }
  }

  private buildGraph(ctx: AudioContext): void {
    this.master = ctx.createGain();
    this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination); // so a gavel over a full chord does not crackle
    this.master.gain.value = this.settings.soundEnabled ? 1 : 0;
    this.effects = ctx.createGain();
    this.effects.connect(this.master);
    this.musicOut = ctx.createGain();
    this.musicOut.gain.value = 0;
    this.musicDip = ctx.createGain();
    this.musicDip.connect(this.musicOut).connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // One room for everything: noise that dies away over two seconds is the echo of a wood-panelled hall.
    const echo = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
    for (const channel of [0, 1]) {
      const data = echo.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.5;
    }
    const room = ctx.createConvolver();
    room.buffer = echo;
    room.connect(this.master);
    for (const [from, amount] of [[this.effects, 0.12], [this.musicOut, 0.4]] as const) {
      const send = ctx.createGain();
      send.gain.value = amount;
      from.connect(send).connect(room);
    }
    this.music = new Music(ctx, this.musicDip, this.noise);
    this.updateVolumes();
  }

  /** A short burst of filtered noise: paper, wood and brushes. */
  private hiss(at: number, from: number, to: number, seconds: number, level: number): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    const band = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this.noise;
    band.type = 'bandpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + seconds);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + seconds * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(band).connect(gain).connect(this.effects!);
    source.start(at, Math.random());
    source.stop(at + seconds + 0.02);
  }

  /** A struck wooden bar, like a marimba. */
  private strike(at: number, midi: number, level: number, seconds = 0.4): void {
    const ctx = this.ctx!;
    for (const [ratio, share, length] of [[1, 1, seconds], [4, 0.25, seconds * 0.35]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hertz(midi) * ratio;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(level * share, at + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      osc.connect(gain).connect(this.effects!);
      osc.start(at);
      osc.stop(at + length + 0.02);
    }
  }

  /** Two wooden notes on every move between screens: up on the way in, down on the way back. */
  public playPage(isBack: boolean): void {
    this.vibrate(12);
    const ctx = this.getContext();
    if (!ctx) return;
    const [first, second] = isBack ? [74, 69] : [69, 74];
    this.strike(ctx.currentTime, first, 0.1, 0.3);
    this.strike(ctx.currentTime + 0.09, second, 0.09, 0.45);
  }

  /** One wooden note for a choice in a row of games or tabs. Every place in the row has its own. */
  public playPick(place: number): void {
    this.vibrate(12);
    const ctx = this.getContext();
    if (ctx) this.strike(ctx.currentTime, SCALE[Math.min(place, SCALE.length - 1)], 0.1, 0.3);
  }

  /** Every place has its own four notes, always the same ones, so regulars start to recognise them. */
  public playPlace(id: string): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const rng = createSeededRng(id);
    const now = ctx.currentTime + 0.5; // after the unveiling chord
    for (let i = 0; i < 4; i++) this.strike(now + i * (rng() < 0.3 ? 0.2 : 0.16), SCALE[Math.floor(rng() * SCALE.length)] + 12, 0.045, 0.7);
  }

  /** The last seconds of a clock: tick, tock, and a buzz once it is urgent. */
  public playClock(secondsLeft: number): void {
    if (secondsLeft <= 3) this.vibrate(12);
    const ctx = this.getContext();
    if (ctx) this.strike(ctx.currentTime, (secondsLeft % 2 ? 78 : 74) + (secondsLeft <= 3 ? 7 : 0), 0.07, 0.09);
  }

  private speechToken = 0;

  public cancelSpeech(): void {
    this.speechToken += 1;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }

  public speak(phrase: string, rate = 1.08, pitch = 0.98, onEnd?: () => void, minMs = 0): void {
    this.cancelSpeech();
    const token = this.speechToken;
    const fallbackMs = Math.max(1500, Math.min(4800, phrase.length * 75));

    let fired = false;
    const finish = () => {
      if (fired || token !== this.speechToken) return;
      fired = true;
      onEnd?.();
    };

    if (!this.settings.soundEnabled || !this.settings.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (onEnd) {
        window.setTimeout(finish, Math.max(1450, minMs, Math.min(2600, phrase.length * 52)));
      }
      return;
    }

    try {
      const utter = new SpeechSynthesisUtterance(phrase);
      utter.rate = rate;
      utter.pitch = pitch;
      utter.volume = 0.65;
      if (onEnd) {
        const startedAt = performance.now();
        utter.onend = () => window.setTimeout(finish, Math.max(340, minMs - (performance.now() - startedAt)));
        window.setTimeout(finish, fallbackMs + 700); // also when the voice fails, so banners stay readable
      }
      window.speechSynthesis.speak(utter);
      this.dipMusic(phrase.length * 0.07 + 0.6);
    } catch {
      if (onEnd) {
        window.setTimeout(finish, 1450);
      }
    }
  }

  private getContext(): AudioContext | null {
    if (!this.settings.soundEnabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.buildGraph(this.ctx);
      }
      if (this.ctx.state !== 'running') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Soft squishy bubble-pop click for tactile jelly buttons & controls */
  public playClick(): void {
    const ctx = this.getContext();
    this.vibrate(10);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.hiss(now, 2600, 1400, 0.03, 0.05);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** Ultra-delicate glass tick on hover */
  public playHover(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.012, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Crisp detent snap for switches & mode toggles */
  public playToggle(on = true): void {
    const ctx = this.getContext();
    this.vibrate(14);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 420 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 680 : 220, now + 0.065);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.065, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Dramatic unveiling chord for each incoming lot */
  public playReveal(): void {
    const ctx = this.getContext();
    this.vibrate(16);
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [196, 293.66, 369.99, 440];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.065);
      gain.gain.setValueAtTime(0.0001, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.045, now + i * 0.065 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.65);
      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.7);
    });
  }

  /** Each raise is the next note of the scale, so a bidding war climbs like a tune */
  public playBid(intensity = 0): void {
    const ctx = this.getContext();
    this.vibrate(18);
    if (!ctx) return;
    const step = Math.min(Math.max(0, intensity), SCALE.length - 1);
    this.strike(ctx.currentTime, SCALE[step], 0.13);
    this.strike(ctx.currentTime + 0.075, SCALE[Math.min(step + 2, SCALE.length - 1)], 0.06);
  }

  /** Soft hollow drop on pass */
  public playPass(): void {
    const ctx = this.getContext();
    this.vibrate(10);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(245, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Real wooden tap cue for "Going once... (1)" / "Going twice... (2)" */
  public playGoingTap(step: 1 | 2 | 3): void {
    const ctx = this.getContext();
    this.vibrate(step === 3 ? [45, 35, 95] : step === 2 ? 32 : 20);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.hiss(now, 1900, 600, 0.04, step === 3 ? 0.25 : 0.1);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = step === 1 ? 260 : step === 2 ? 330 : 185;
    const endFreq = step === 3 ? 52 : 110;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.085);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(step === 3 ? 0.28 : 0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Dramatic double wood-gavel crack + brass victory chord for SOLD! */
  public playSold(winnerName?: string, price?: number, itemName?: string): void {
    const ctx = this.getContext();
    this.vibrate([50, 45, 110]);
    if (ctx) {
      const now = ctx.currentTime;
      this.dipMusic(1.2);
      // Double wooden hammer knock
      [0, 0.11].forEach((offset, idx) => {
        this.hiss(now + offset, 2200, 500, 0.05, idx === 0 ? 0.32 : 0.22); // the crack of wood on wood
        const thud = ctx.createOscillator();
        const thudGain = ctx.createGain();
        thud.type = 'triangle';
        thud.frequency.setValueAtTime(idx === 0 ? 185 : 155, now + offset);
        thud.frequency.exponentialRampToValueAtTime(46, now + offset + 0.09);
        thudGain.gain.setValueAtTime(0.001, now + offset);
        thudGain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.26 : 0.18, now + offset + 0.006);
        thudGain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
        thud.connect(thudGain);
        thudGain.connect(this.effects!);
        thud.start(now + offset);
        thud.stop(now + offset + 0.18);
      });

      // Crisp harmonic chord shimmer
      [293.66, 369.99, 440, 587.33].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + 0.12 + idx * 0.032);
        gain.gain.setValueAtTime(0.0001, now + 0.12 + idx * 0.032);
        gain.gain.exponentialRampToValueAtTime(0.048, now + 0.17 + idx * 0.032);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(now + 0.12 + idx * 0.032);
        osc.stop(now + 1.0);
      });
    }

    if (winnerName && itemName) {
      this.speak(
        // No price in Hot Potato: whoever receives the place pays nothing
        price === undefined ? `${itemName} goes to ${winnerName}.` : `Sold! ${itemName} to ${winnerName} for ${price} dollars.`,
        1.08,
        1.0,
        () => {
          this.onAnnouncementEnd?.();
        },
        2500 // time to read who pays, however short the announcement
      );
    }
  }

  /** Subtle wood-block roulette tick for suspenseful auto-pick reveal */
  public playRouletteTick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(410, now + 0.032);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Plays a suspenseful drum-tick pulse during auto-pick countdown */
  public playAutoPickTick(slotNum: number): void {
    const ctx = this.getContext();
    this.vibrate(22);
    if (!ctx) return;
    const now = ctx.currentTime;
    const f = 220 + slotNum * 45;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playUnsold(): void {
    const ctx = this.getContext();
    this.vibrate([25, 30, 25]);
    if (ctx) {
      const now = ctx.currentTime;
      [260, 185].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.12);
        gain.gain.setValueAtTime(0.0001, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.12 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.28);
        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.3);
      });
    }
    this.speak('No bids. Passed!', 1.05, 0.92, () => {
      this.onAnnouncementEnd?.();
    });
  }

  public playScoreReveal(highScore: boolean): void {
    const ctx = this.getContext();
    this.vibrate(highScore ? [25, 20, 45] : 16);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = highScore ? [329.63, 440, 554.37, 659.25] : [293.66, 369.99, 440];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.048);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.048);
      gain.gain.exponentialRampToValueAtTime(highScore ? 0.06 : 0.04, now + idx * 0.048 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(now + idx * 0.048);
      osc.stop(now + 0.72);
    });
  }

  /** Crisp compass-ratchet tick that ascends subtly during score count-up */
  public playCountTick(progress = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = 420 + Math.min(1, Math.max(0, progress)) * 340;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.025);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.026, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Three-tier score reveal drama: low muted thud, warm chord, or blockbuster brass fanfare */
  public playTierReveal(score: number): void {
    const ctx = this.getContext();
    const tier: 'low' | 'mid' | 'high' = score >= 380 ? 'high' : score < 260 ? 'low' : 'mid';
    this.vibrate(tier === 'high' ? [28, 22, 55] : tier === 'low' ? 18 : 14);
    if (!ctx) return;
    const now = ctx.currentTime;

    if (tier === 'low') {
      [205, 162].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + idx * 0.075);
        osc.frequency.exponentialRampToValueAtTime(f * 0.85, now + idx * 0.075 + 0.22);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.075 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.26);
        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(now + idx * 0.075);
        osc.stop(now + idx * 0.075 + 0.28);
      });
      return;
    }

    const notes =
      tier === 'high'
        ? [293.66, 369.99, 440, 587.33, 739.99]
        : [293.66, 369.99, 440];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tier === 'high' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * (tier === 'high' ? 0.055 : 0.048));
      gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(tier === 'high' ? 0.068 : 0.042, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (tier === 'high' ? 0.95 : 0.65));
      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(now + idx * 0.055);
      osc.stop(now + (tier === 'high' ? 1.0 : 0.7));
    });
  }

  /** Subtle verdict ping when steal or overpay stamp lands */
  public playStampSlam(isSteal: boolean): void {
    const ctx = this.getContext();
    this.vibrate(isSteal ? [16, 18, 28] : 22);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSteal ? 'sine' : 'triangle';
    if (isSteal) {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.11);
    } else {
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.048, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** Soft double heartbeat beat before a close sold stamp slams down */
  public playFinalHoldBeat(): void {
    const ctx = this.getContext();
    this.vibrate([22, 95, 32]);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 112 : 96, now + offset);
      osc.frequency.exponentialRampToValueAtTime(48, now + offset + 0.11);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(i === 0 ? 0.12 : 0.16, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    });
  }

  /** Gentle quiet brass tap when the active player turn changes. `isAlert`: it is this phone's turn, so say so in the hand too */
  public playTurnChime(isAlert: boolean): void {
    if (isAlert) this.vibrate([14, 60, 14]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.effects!);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playVictory(): void {
    const ctx = this.getContext();
    this.vibrate([40, 40, 60, 40, 120]);
    if (!ctx) return;
    this.dipMusic(1.6);
    const now = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.065, now + idx * 0.085 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(now + idx * 0.085);
      osc.stop(now + 1.7);
    });
  }
}

export const audio = new AuctionAudio();

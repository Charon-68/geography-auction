import { createSeededRng } from '../engine/daily';

/**
 * The score is written by code while you play: a slow waltz in D, one tune in five arrangements, so that moving between
 * screens changes the band and not the song. Every sound effect is in the same key.
 */
export type MusicScene = 'home' | 'auction' | 'quiz' | 'reveal' | 'results';
type Part = 'pad' | 'bass' | 'pluck' | 'bell' | 'brush';

export interface Note {
  part: Part;
  /** In beats from the start of the bar. */
  at: number;
  midi: number;
  /** 0 to 1. */
  level: number;
}

interface Arrangement {
  bpm: number;
  parts: Part[];
  /** The share of plucked notes left out. */
  rests: number;
  /** Cutoff in Hz: low is soft and distant, high is close and bright. */
  bright: number;
}

const ARRANGEMENTS: Record<MusicScene, Arrangement> = {
  home: { bpm: 76, parts: ['pad', 'pluck', 'bell'], rests: 0.45, bright: 1800 },
  auction: { bpm: 94, parts: ['bass', 'pluck', 'brush'], rests: 0.15, bright: 2600 },
  quiz: { bpm: 104, parts: ['bass', 'pluck', 'bell', 'brush'], rests: 0.4, bright: 3400 },
  reveal: { bpm: 64, parts: ['pad', 'bass'], rests: 1, bright: 950 },
  results: { bpm: 84, parts: ['pad', 'bass', 'pluck', 'bell', 'brush'], rests: 0.25, bright: 3000 },
};

export const BEATS = 3;

/** Eight bars that never quite settle, so the loop has no obvious end. */
const CHORDS: { root: number; tones: number[] }[] = [
  { root: 38, tones: [57, 61, 64, 66] }, // D
  { root: 35, tones: [57, 59, 62, 66] }, // B minor
  { root: 43, tones: [59, 62, 66, 69] }, // G
  { root: 45, tones: [57, 62, 64, 67] }, // A, suspended
  { root: 40, tones: [55, 59, 62, 66] }, // E minor
  { root: 42, tones: [57, 61, 64, 66] }, // F sharp minor
  { root: 43, tones: [59, 62, 66, 69] }, // G
  { root: 45, tones: [57, 61, 64, 69] }, // A
];

const ARPEGGIO = [0, 2, 1, 3, 2, 1];
/** D major pentatonic, where no two notes clash. */
export const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83];
const RHYTHMS = [[0, 1.5, 2], [0, 2], [0.5, 1, 2], [0, 1]];

export const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function barNotes(bar: number, scene: MusicScene, seed: string): Note[] {
  const { parts, rests } = ARRANGEMENTS[scene];
  const chord = CHORDS[bar % CHORDS.length];
  const rng = createSeededRng(`${seed}:${bar}`);
  const notes: Note[] = [];

  if (parts.includes('pad')) for (const midi of chord.tones) notes.push({ part: 'pad', at: 0, midi, level: 0.5 });
  if (parts.includes('bass')) {
    notes.push({ part: 'bass', at: 0, midi: chord.root, level: 0.9 });
    if (scene !== 'reveal' && bar % 2) notes.push({ part: 'bass', at: 2, midi: chord.root + 7, level: 0.5 });
  }
  if (parts.includes('pluck')) {
    ARPEGGIO.forEach((tone, i) => {
      if (rng() >= rests) notes.push({ part: 'pluck', at: i / 2, midi: chord.tones[tone] + 12, level: i === 0 ? 0.8 : 0.4 + rng() * 0.25 });
    });
  }
  if (parts.includes('brush')) for (const at of [1, 2]) notes.push({ part: 'brush', at, midi: 0, level: at === 1 ? 0.6 : 0.4 });
  if (parts.includes('bell') && bar % 4 !== 3) {
    // The same three bars of melody come back four times before a new one is written: repetition is what makes it a tune.
    const tune = createSeededRng(`${seed}:tune:${Math.floor(bar / 16)}:${bar % 4}`);
    let step = 4 + Math.floor(tune() * 4);
    for (const at of RHYTHMS[Math.floor(tune() * RHYTHMS.length)]) {
      notes.push({ part: 'bell', at, midi: SCALE[step] + 12 * Number(step < 5), level: at === 0 ? 0.7 : 0.45 });
      step = Math.max(2, Math.min(SCALE.length - 1, step + Math.floor(tune() * 5) - 2));
    }
  }
  return notes;
}

/** Overtone, its share, attack, decay (seconds) and loudness: what makes each instrument sound like itself. */
const TIMBRES: Record<Exclude<Part, 'brush'>, { wave: OscillatorType; overtone: number; share: number; attack: number; decay: number; gain: number }> = {
  pad: { wave: 'triangle', overtone: 1.004, share: 0.9, attack: 0.9, decay: 3.4, gain: 0.028 },
  bass: { wave: 'triangle', overtone: 2, share: 0.25, attack: 0.02, decay: 1.3, gain: 0.15 },
  pluck: { wave: 'sine', overtone: 4, share: 0.22, attack: 0.004, decay: 0.7, gain: 0.075 }, // a marimba
  bell: { wave: 'sine', overtone: 2.76, share: 0.14, attack: 0.004, decay: 1.9, gain: 0.05 }, // a music box
};

const LOOK_AHEAD = 0.4;
const FADE = 0.45;

export class Music {
  private scene: MusicScene | null = null;
  private bus: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private timer = 0;
  private bar = 0;
  private nextAt = 0;
  private readonly seed = String(Math.random());

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer
  ) {}

  /** The bar number runs on, so a new arrangement picks up the song where the old one left it. */
  play(scene: MusicScene): void {
    if (scene === this.scene) return;
    this.stop();
    this.scene = scene;
    const now = this.ctx.currentTime;
    this.bus = this.ctx.createGain();
    this.bus.gain.setValueAtTime(0.0001, now);
    this.bus.gain.setTargetAtTime(1, now, FADE);
    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = ARRANGEMENTS[scene].bright;
    this.filter.connect(this.bus).connect(this.out);
    this.nextAt = now + 0.15;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 100);
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.scene = null;
    const old = this.bus;
    if (!old) return;
    this.bus = null;
    old.gain.cancelScheduledValues(this.ctx.currentTime);
    old.gain.setTargetAtTime(0, this.ctx.currentTime, FADE);
    window.setTimeout(() => old.disconnect(), 4000);
  }

  /** Whole bars are handed to the audio clock ahead of time; JavaScript timers alone would stumble. */
  private schedule(): void {
    if (!this.scene) return;
    const now = this.ctx.currentTime;
    if (this.nextAt < now) this.nextAt = now + 0.05; // the tab was asleep
    while (this.nextAt < now + LOOK_AHEAD) {
      const beat = 60 / ARRANGEMENTS[this.scene].bpm;
      for (const note of barNotes(this.bar, this.scene, this.seed)) {
        const sway = note.part === 'pluck' || note.part === 'bell' ? Math.random() * 0.018 : 0; // nobody plays exactly on time
        this.sound(note, this.nextAt + note.at * beat + sway);
      }
      this.nextAt += BEATS * beat;
      this.bar++;
    }
  }

  private sound({ part, midi, level }: Note, at: number): void {
    const { ctx } = this;
    const gain = ctx.createGain();
    gain.connect(this.filter!);
    gain.gain.setValueAtTime(0.0001, at);
    if (part === 'brush') {
      const source = ctx.createBufferSource();
      const band = ctx.createBiquadFilter();
      source.buffer = this.noise;
      band.type = 'bandpass';
      band.frequency.value = 3200;
      gain.gain.exponentialRampToValueAtTime(0.022 * level, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
      source.connect(band).connect(gain);
      source.start(at, Math.random());
      source.stop(at + 0.18);
      return;
    }
    const { wave, overtone, share, attack, decay, gain: loud } = TIMBRES[part];
    gain.gain.exponentialRampToValueAtTime(loud * level, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    for (const [ratio, amount] of [[1, 1], [overtone, share]]) {
      const osc = ctx.createOscillator();
      const mix = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = hertz(midi) * ratio;
      mix.gain.value = amount;
      osc.connect(mix).connect(gain);
      osc.start(at);
      osc.stop(at + attack + decay + 0.05);
    }
  }
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { barNotes, BEATS, type MusicScene } from '../src/utils/music.ts';

const D_MAJOR = [2, 4, 6, 7, 9, 11, 1];
const SCENES: MusicScene[] = ['home', 'auction', 'quiz', 'reveal', 'results'];

test('every note is in key, inside its bar and at a sane height', () => {
  for (const scene of SCENES) {
    for (let bar = 0; bar < 64; bar++) {
      const notes = barNotes(bar, scene, 'seed');
      assert.ok(notes.length > 0, `${scene} ${bar} is silent`);
      for (const { part, at, midi, level } of notes) {
        assert.ok(at >= 0 && at < BEATS && level > 0 && level <= 1);
        if (part !== 'brush') assert.ok(D_MAJOR.includes(midi % 12) && midi >= 35 && midi <= 90, `${scene} ${bar} ${part} ${midi}`);
      }
    }
  }
});

test('a tune repeats before it changes', () => {
  const tune = (bar: number) => barNotes(bar, 'home', 'seed').filter((n) => n.part === 'bell');
  assert.deepEqual(tune(0), tune(4));
  assert.notDeepEqual([0, 1, 2].map(tune), [16, 17, 18].map(tune));
});

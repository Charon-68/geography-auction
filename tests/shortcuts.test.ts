import assert from 'node:assert/strict';
import test from 'node:test';
import { shortcutOf } from '../src/utils/shortcuts.ts';

const press = (key: string, extra: Partial<KeyboardEvent> = {}) => ({ key, ...extra }) as KeyboardEvent;
/** An element that matches exactly these selectors. */
const focusOn = (...selectors: string[]) =>
  ({ matches: (list: string) => selectors.some((s) => list.split(', ').includes(s)) }) as unknown as Element;

test('keys become shortcuts only where nothing else needs them', () => {
  assert.equal(shortcutOf(press('p'), null, true), 'P');
  assert.equal(shortcutOf(press(' '), null, true), 'Space');
  assert.equal(shortcutOf(press('='), null, true), '+');

  assert.equal(shortcutOf(press('p'), focusOn('textarea'), true), null, 'typing');
  assert.equal(shortcutOf(press('r', { metaKey: true }), null, true), null, 'browser reload');
  assert.equal(shortcutOf(press('1', { repeat: true }), null, true), null, 'a held key bids once');
  assert.equal(shortcutOf(press('ArrowLeft', { repeat: true }), null, true), 'ArrowLeft');
  assert.equal(shortcutOf(press('Enter', { defaultPrevented: true }), null, true), null, 'already handled');
});

test('Enter belongs to a button reached with Tab, but not to one clicked with the mouse', () => {
  assert.equal(shortcutOf(press('Enter'), focusOn('button:focus-visible'), true), null);
  assert.equal(shortcutOf(press('p'), focusOn('button:focus-visible'), true), 'P');
  assert.equal(shortcutOf(press('Enter'), focusOn('button'), true), 'Enter');
});

test('single-character keys can be switched off, the others stay', () => {
  assert.equal(shortcutOf(press('p'), null, false), null);
  assert.equal(shortcutOf(press('?'), null, false), null);
  assert.equal(shortcutOf(press('Enter'), null, false), 'Enter');
});

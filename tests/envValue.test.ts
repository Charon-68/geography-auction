import assert from 'node:assert/strict';
import test from 'node:test';
import { envValue } from '../src/lib/envValue.ts';

test('quotes pasted into a hosting dashboard are not part of the value', () => {
  assert.equal(envValue('"my-app.firebaseapp.com"'), 'my-app.firebaseapp.com');
  assert.equal(envValue(" 'key' \n"), 'key');
  assert.equal(envValue('plain'), 'plain');
  assert.equal(envValue('say "hi"'), 'say "hi"');
  assert.equal(envValue(undefined), '');
});

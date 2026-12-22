import assert from 'node:assert/strict';
import test from 'node:test';
import { createPages, type BackAnswer } from '../src/utils/pages.ts';

/** A browser tab with one page before Meridian. `go` reports back later, as in a browser. */
function tab() {
  const entries: { state: unknown; url: string }[] = [{ state: null, url: 'elsewhere' }, { state: null, url: '/' }];
  let at = 1;
  let pops = 0;
  const history = {
    get state() {
      return entries[at].state;
    },
    go(by = 0) {
      at += by;
      pops++;
    },
    pushState(state: unknown, _: string, url?: string | URL | null) {
      entries.splice(at + 1, Infinity, { state, url: String(url) });
      at++;
    },
    replaceState(state: unknown, _: string, url?: string | URL | null) {
      entries[at] = { state, url: String(url) };
    },
  };
  const pages = createPages(history);
  let answer: BackAnswer = 'moved';
  let opens = false;
  /** Delivers the popstate events, including those our own answers cause. */
  const settle = () => {
    while (pops > 0) {
      pops--;
      pages.onPop(() => answer, () => opens);
    }
  };
  return {
    pages,
    url: () => entries[at].url,
    urls: () => entries.map((e) => e.url),
    settle,
    press(by: number, how: { answer?: BackAnswer; opens?: boolean } = {}) {
      answer = how.answer ?? 'moved';
      opens = how.opens ?? false;
      history.go(by);
      settle();
    },
  };
}

test('Back walks through the pages in order', () => {
  const t = tab();
  t.pages.touch();
  t.pages.show(['/', '/mapple']);
  t.pages.show(['/', '/mapple', '/mapple/play']);
  assert.deepEqual(t.urls(), ['elsewhere', '/', '/', '/mapple', '/mapple/play']);

  t.press(-1);
  t.pages.show(['/', '/mapple']);
  assert.equal(t.url(), '/mapple');
  t.press(-1);
  t.pages.show(['/']);
  assert.equal(t.url(), '/');
});

test('a button that goes back uses the history instead of adding to it', () => {
  const t = tab();
  t.pages.touch();
  t.pages.show(['/', '/mapple', '/mapple/play']);
  t.pages.show(['/']);
  t.settle();
  assert.equal(t.url(), '/');
  t.pages.show(['/', '/daily']);
  assert.deepEqual(t.urls(), ['elsewhere', '/', '/', '/daily']);
});

test('a page that asks first stays until the player answers', () => {
  const t = tab();
  t.pages.touch();
  t.pages.show(['/', '/play']);
  t.press(-1, { answer: 'stay' });
  assert.equal(t.url(), '/play');
  t.pages.show(['/', '/results']); // same place in the history
  assert.deepEqual(t.urls(), ['elsewhere', '/', '/', '/results']);
});

test('the last Back stops on the spare entry, and one more leaves', () => {
  const t = tab();
  t.pages.touch();
  t.press(-1, { answer: 'leave' });
  t.pages.touch(); // a click inside the question changes nothing
  assert.equal(t.urls().length, 3);
  t.pages.stay();
  t.settle();
  t.press(-1, { answer: 'leave' });
  t.pages.leave();
  assert.equal(t.url(), 'elsewhere');
});

test('Forward opens a page again, unless its game is over', () => {
  const t = tab();
  t.pages.touch();
  t.pages.show(['/', '/mapple']);
  t.press(-1);
  t.pages.show(['/']);
  t.press(1);
  assert.equal(t.url(), '/', 'refused');
  t.press(1, { opens: true });
  t.pages.show(['/', '/mapple']);
  assert.equal(t.url(), '/mapple');
});

test('a link straight to a page gets the start screen below it on the first click', () => {
  const t = tab();
  t.pages.show(['/', '/mapple']);
  assert.deepEqual(t.urls(), ['elsewhere', '/mapple']);
  t.pages.touch();
  assert.deepEqual(t.urls(), ['elsewhere', '/', '/', '/mapple']);
});

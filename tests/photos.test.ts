import assert from 'node:assert/strict';
import test from 'node:test';
import { CITIES } from '../src/data/cities';
import { EXACT_ARTICLES, fetchLocationPhoto, pickGoodImageUrl } from '../src/utils/locationPhoto';

const at = (width: number, file = 'Old_town.jpg') => `https://thumb.wikimedia.org/commons/thumb/1/15/${file}/${width}px-${file}`;

test('photos are asked for in a width Wikimedia serves, never wider than the original', () => {
  const pick = (width: number, file?: string) => pickGoodImageUrl({ thumbnail: { source: at(330, file) }, originalimage: { source: 'x', width } });
  assert.equal(pick(4545), at(960));
  assert.equal(pick(960), at(500));
  assert.equal(pick(400), at(330));
  assert.equal(pickGoodImageUrl({ thumbnail: { source: at(330) } }), at(330), 'an unknown original keeps the size it came in');
  assert.equal(pick(4545, 'Flag.svg'), null, 'a drawing is not a photo');
});

/** A Wikipedia that knows these articles and nothing else. Says what was asked for. */
function wikipedia(articles: string[], status = 404): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const title = decodeURIComponent(url.split('/').pop()!).replaceAll('_', ' ');
    asked.push(title);
    return articles.includes(title)
      ? Response.json({ title, thumbnail: { source: at(330, `${title}.jpg`) } })
      : new Response('{}', { status });
  }) as typeof fetch;
  return asked;
}

test('a town that shares its name gets the photo of the town', async () => {
  wikipedia(['Boulder', 'Boulder, Colorado', 'Savannah', 'Savannah, Georgia', 'Ruhengeri', 'Rwanda']);
  assert.equal((await fetchLocationPhoto('Boulder', 'United States'))?.title, 'Boulder, Colorado'); // not a rock
  assert.equal((await fetchLocationPhoto('Savannah', 'United States'))?.title, 'Savannah, Georgia'); // not grassland
  assert.equal((await fetchLocationPhoto('Musanze', 'Rwanda'))?.title, 'Ruhengeri');
  const names = new Set(CITIES.map((c) => c.name));
  assert.deepEqual(Object.keys(EXACT_ARTICLES).filter((name) => !names.has(name)), []);
});

test('a photo that could not be fetched is asked for again, a missing one is not', async () => {
  globalThis.fetch = (async () => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
  assert.equal(await fetchLocationPhoto('Paris', 'France'), null);
  wikipedia(['France'], 429); // Wikipedia is busy, and only the photo of the country is there
  assert.equal((await fetchLocationPhoto('Paris', 'France'))?.title, 'France');
  wikipedia(['Paris, France']);
  assert.equal((await fetchLocationPhoto('Paris', 'France'))?.title, 'Paris, France');

  const asked = wikipedia([]);
  assert.equal(await fetchLocationPhoto('Nowhere', 'Noland'), null);
  const before = asked.length;
  await fetchLocationPhoto('Nowhere', 'Noland');
  assert.equal(asked.length, before);
});

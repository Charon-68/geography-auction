import assert from 'node:assert/strict';
import test from 'node:test';
import { pickGoodImageUrl } from '../src/utils/locationPhoto';

const at = (width: number, file = 'Old_town.jpg') => `https://thumb.wikimedia.org/commons/thumb/1/15/${file}/${width}px-${file}`;

test('photos are asked for in a width Wikimedia serves, never wider than the original', () => {
  const pick = (width: number, file?: string) => pickGoodImageUrl({ thumbnail: { source: at(330, file) }, originalimage: { source: 'x', width } });
  assert.equal(pick(4545), at(960));
  assert.equal(pick(960), at(500));
  assert.equal(pick(400), at(330));
  assert.equal(pickGoodImageUrl({ thumbnail: { source: at(330) } }), at(330), 'an unknown original keeps the size it came in');
  assert.equal(pick(4545, 'Flag.svg'), null, 'a drawing is not a photo');
});

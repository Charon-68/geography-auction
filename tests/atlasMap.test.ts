// Where the auction map pins a lot; no browser needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldData from 'world-atlas/countries-110m.json';
import { pinOf } from '../src/components/WorldAtlasMap';
import { CITIES } from '../src/data/cities';
import { COUNTRIES } from '../src/data/countries';
import { resolveFeatureIso2 } from '../src/data/isoNumeric';

const topo = worldData as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const shapes = feature(topo, topo.objects.countries).features;

test('every lot is pinned inside its own country', () => {
  const codes = new Set([...COUNTRIES, ...CITIES].map((lot) => lot.isoCode!));
  let checked = 0;
  for (const code of codes) {
    const pin = pinOf(code);
    assert.ok(pin, `${code} has no pin`);
    // The map colours Western Sahara along with Morocco, but Marrakech is not there.
    const own = shapes.filter((s) => resolveFeatureIso2(s) === code && s.properties.name !== 'W. Sahara');
    if (own.length === 0) continue; // too small for this map, so its pin is all there is to see
    assert.ok(own.some((s) => geoContains(s, pin)), `${code} is pinned outside its borders, at ${pin}`);
    checked++;
  }
  assert.ok(checked > 160, `only ${checked} countries have a shape`);
});

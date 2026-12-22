// Draws the README's hero (light and dark) and its Play button: node docs/readme/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const [W, H, LOOP] = [1280, 600, 17];
const world = JSON.parse(readFileSync(new URL('../../node_modules/world-atlas/countries-110m.json', import.meta.url), 'utf8'));
const countries = feature(world, world.objects.countries).features.filter((f) => f.properties.name !== 'Antarctica');
const projection = geoNaturalEarth1().fitExtent([[250, 24], [W + 50, H - 34]], { type: 'FeatureCollection', features: countries });
const path = geoPath(projection).digits(1);

// GitHub shows the SVG as an image, which cannot load web fonts, so the few letters used are embedded.
async function font(family, weight, text) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/140' } })).text();
  const data = Buffer.from(await (await fetch(css.match(/url\((.+?)\)/)[1])).arrayBuffer()).toString('base64');
  return `@font-face{font-family:"${family.replaceAll('+', ' ')}";font-weight:${weight};src:url(data:font/woff2;base64,${data})}`;
}

const LOTS = [
  { city: 'Rio de Janeiro', country: 'Brazil', at: [-43.2, -22.9], tag: [-96, 26], bids: ['a $40', 'b $90', 'c $150'], score: '74.8' },
  { city: 'Cape Town', country: 'South Africa', at: [18.4, -33.9], tag: [24, -20], bids: ['b $60', 'c $110', 'a $180'], score: '76.8' },
  { city: 'Kyoto', country: 'Japan', at: [135.8, 35], tag: [-150, 28], bids: ['c $100', 'a $220', 'b $310'], score: '86' },
];

const THEMES = {
  light: { ocean: '#C7DCE2', line: '#9DBBC4', land: '#D9CFAE', edge: '#8A7F5E', ink: '#1F2922', soft: '#434B3E', plate: '#FAF4E6', shadow: '#1F2922', red: '#B84A35', brass: '#C6922C', a: '#B84A35', b: '#1E4D6B', c: '#2E5A3E' },
  dark: { ocean: '#0D1926', line: '#1D3042', land: '#26333A', edge: '#43545C', ink: '#EAE3D2', soft: '#B8B09E', plate: '#161F29', shadow: '#05080B', red: '#E5836B', brass: '#D9A744', a: '#C95B44', b: '#3F8DBD', c: '#4E9A6E' },
};

function hero(t, fonts) {
  const css = [];
  let n = 0;
  /** Steps are [second, css]. Without motion the element simply shows its last state before the loop ends. */
  const animate = (steps, ease = 'ease-out') => {
    const name = `k${n++}`;
    css.push(`@keyframes ${name}{${steps.map(([s, style]) => `${((s / LOOP) * 100).toFixed(2)}%{${style}}`).join('')}}.${name}{animation:${name} ${LOOP}s ${ease} infinite}`);
    return name;
  };
  const show = (from, to = LOOP - 0.8) => animate([[0, 'opacity:0'], [from, 'opacity:0'], [from + 0.25, 'opacity:1'], [to, 'opacity:1'], [Math.min(LOOP, to + 0.25), 'opacity:0'], [LOOP, 'opacity:0']]);
  const UNSEAL = 12;

  const lots = LOTS.map((lot, i) => {
    const start = 0.6 + i * 3.7;
    const [x, y] = projection(lot.at);
    const [dx, dy] = lot.tag;
    const buyer = lot.bids[2][0];
    const width = 214;
    const bids = lot.bids.map((bid, j) => {
      const last = j === 2;
      const cls = show(start + 0.5 + j * 0.65, last ? UNSEAL + i * 0.5 : start + 0.95 + j * 0.65);
      return `<g class="${cls}" ${last ? 'data-end="0"' : ''} opacity="0"><rect x="14" y="40" width="12" height="12" rx="3" fill="${t[bid[0]]}"/><text x="34" y="51" class="m" fill="${t.ink}">${bid.slice(2)}</text></g>`;
    });
    return {
      land: `<path d="${path(countries.find((f) => f.properties.name === lot.country))}" fill="${t[buyer]}" class="${show(start + 2.45)}"/>`,
      tag: `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><g class="${show(start)}">
<circle r="6.5" fill="${t.red}" stroke="${t.plate}" stroke-width="2.5"/>
<g transform="translate(${dx} ${dy})"><rect x="4" y="5" width="${width}" height="64" rx="11" fill="${t.shadow}" opacity=".85"/><rect width="${width}" height="64" rx="11" fill="${t.plate}" stroke="${t.ink}" stroke-width="2"/>
<text x="14" y="27" class="d" font-size="20" fill="${t.ink}">${lot.city}</text>${bids.join('')}
<g class="${show(UNSEAL + i * 0.5 + 0.25)}"><rect x="14" y="40" width="12" height="12" rx="3" fill="${t[buyer]}"/><text x="34" y="51" class="m" fill="${t.ink}">${lot.score} / 100</text></g>
<g transform="translate(${width - 32} 58) rotate(-9)"><g class="${animate([[0, 'opacity:0;transform:scale(2.4)'], [start + 2.3, 'opacity:0;transform:scale(2.4)'], [start + 2.5, 'opacity:1;transform:scale(1)'], [LOOP - 0.8, 'opacity:1;transform:scale(1)'], [LOOP - 0.5, 'opacity:0;transform:scale(1)'], [LOOP, 'opacity:0;transform:scale(1)']], 'ease-in')}"><rect x="-39" y="-17" width="78" height="33" rx="6" fill="${t.plate}" stroke="${t.red}" stroke-width="3"/><text y="7" text-anchor="middle" class="d" font-size="20" letter-spacing="2" fill="${t.red}">SOLD</text></g></g>
</g></g></g>`,
    };
  });

  const clock = animate([[0, 'transform:scaleX(1)'], ...LOTS.flatMap((_, i) => {
    const start = 0.6 + i * 3.7;
    return [[start, 'transform:scaleX(1)'], [start + 2.3, 'transform:scaleX(.18)'], [start + 2.9, 'transform:scaleX(1)']];
  }), [LOOP, 'transform:scaleX(1)']], 'linear');
  const route = path({ type: 'LineString', coordinates: LOTS.map((l) => l.at) });
  const drawn = animate([[0, 'stroke-dashoffset:1'], [UNSEAL - 1, 'stroke-dashoffset:1;opacity:1'], [UNSEAL + 1.4, 'stroke-dashoffset:0;opacity:1'], [LOOP - 0.8, 'stroke-dashoffset:0;opacity:1'], [LOOP - 0.5, 'stroke-dashoffset:0;opacity:0'], [LOOP, 'stroke-dashoffset:1;opacity:0']]);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Meridian: three cities are auctioned on a world map, then their hidden scores are revealed">
<style>${fonts}.d{font-family:Fraunces,Georgia,serif;font-weight:700}.s{font-family:"DM Sans",system-ui,sans-serif;font-weight:600}.m{font-family:"IBM Plex Mono",monospace;font-weight:600;font-size:15px}
@media (prefers-reduced-motion:no-preference){${css.join('')}}</style>
<defs><clipPath id="c"><rect width="${W}" height="${H}" rx="22"/></clipPath></defs>
<g clip-path="url(#c)"><rect width="${W}" height="${H}" fill="${t.ocean}"/>
<path d="${path(geoGraticule10())}" fill="none" stroke="${t.line}" stroke-width=".8"/>
<path d="${path({ type: 'FeatureCollection', features: countries })}" fill="${t.land}" stroke="${t.edge}" stroke-width=".8" stroke-linejoin="round"/>
${lots.map((l) => l.land).join('')}
<path d="${route}" pathLength="1" fill="none" stroke="${t.brass}" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="1" class="${drawn}"/>
${lots.map((l) => l.tag).join('')}
<text x="46" y="${H - 148}" class="d" font-size="96" letter-spacing="-3" fill="${t.ink}">Meridian</text>
<text x="52" y="${H - 104}" class="s" font-size="26" fill="${t.soft}">Everyone bids.</text><text x="52" y="${H - 70}" class="s" font-size="26" fill="${t.soft}">Nobody knows the score.</text>
<rect x="52" y="${H - 44}" width="380" height="9" rx="4.5" fill="${t.ink}" opacity=".16"/><g transform="translate(52 ${H - 44})"><rect width="380" height="9" rx="4.5" fill="${t.red}" class="${clock}"/></g></g>
<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="21" fill="none" stroke="${t.ink}" stroke-width="3"/>
</svg>`;
}

const SHARP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,';
const [fraunces, dmSans, plex] = await Promise.all([font('Fraunces', 700, SHARP), font('DM+Sans', 600, SHARP), font('IBM+Plex+Mono', 600, '0123456789$./ ')]);
for (const [name, theme] of Object.entries(THEMES)) writeFileSync(new URL(`hero-${name}.svg`, import.meta.url), hero(theme, fraunces + dmSans + plex));

writeFileSync(new URL('play.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 82" role="img" aria-label="Play now">
<style>${fraunces}text{font-family:Fraunces,Georgia,serif;font-weight:700}@media (prefers-reduced-motion:no-preference){@keyframes p{0%,86%,100%{transform:none}92%{transform:translate(3px,4px)}}.p{animation:p 3s ease-in-out infinite}}</style>
<rect x="8" y="10" width="318" height="68" rx="16" fill="#1F2922" stroke="#8A7F5E" stroke-width="1"/><g class="p"><rect x="3" y="3" width="318" height="68" rx="16" fill="#2E5A3E" stroke="#1F2922" stroke-width="3"/><path d="M62 24v26l22-13z" fill="#E2B857"/><text x="102" y="48" font-size="32" fill="#FAF4E6">Play now</text></g></svg>`);

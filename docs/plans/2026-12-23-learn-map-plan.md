# Mapple Learn: a map to study countries and flags

**Goal:** a Learn button on Mapple that opens a map you move like Google Maps, with nothing on it but country names or flags, and practice that remembers what you know (owner's request, 2026-12-23).

## What the sources say, and what we took

| Source | Finding | In Learn |
|---|---|---|
| [Seterra](https://www.geoguessr.com/quiz/seterra) and [players asking how to study there](https://www.reddit.com/r/geoguessr/comments/14gjjxh/how_can_i_study_and_learn_on_seterra_now/) | Learn mode shows every label and reads names aloud; people miss a plain "show all" view | The map opens with names on; "Say the name" |
| [Testing beats restudy for maps](https://doi.org/10.3758/bf03194092), [children's geography facts](https://doi.org/10.1371/journal.pone.0078976) | Recalling teaches more than looking again | Practice asks first, then shows the answer |
| [Spacing meta-analysis](https://doi.org/10.1037/0033-2909.132.3.354), [expanding or equal gaps](https://doi.org/10.1037/a0023436) | Spread-out practice lasts; the length of the gaps matters more than their pattern | A known country returns after 1, 3, 7, 16 and 35 days |
| [Interleaving meta-analysis](https://doi.org/10.1037/bul0000209) | Mixing helps most when things look alike | Look-alike flags are dealt together, and linked on the country card |
| [Dynamic labels](https://cartography-playground.gitlab.io/playgrounds/placement-of-dynamic-labelling/) | Labels must not overlap or flicker while zooming | Big countries first, more as you zoom in |
| [d3 `interpolateZoom`](https://d3js.org/d3-interpolate/zoom) | A flight that zooms out, travels and zooms in is easy to follow | Flights to countries and continents |

Left out: capitals, cities, roads, satellite images, facts about countries (clutter the owner did not want), and syncing progress to an account (needs a Firestore change).

## What it does
- **Map:** drag with a drift, pinch, wheel, double tap, arrow keys, `+` `−` `0`. Names, Flags, Both, or Hide.
- **Find:** search any spelling the quizzes accept, small typos included. The empty box lists the region with what you know.
- **Country card:** flag, name, the voice, neighbours, and flags like this one. Each chip flies there.
- **Practise places or flags:** rounds of eight, due ones first, then new ones. "Not yet" brings a country back after three others.
- **Tour:** visits a region country by country, each stop near the last one.
- **Progress:** countries turn green on the map, with a count per region. Kept in this browser.
- "Quiz me" opens the quizzes with the same region chosen.

## How it is built
- `src/engine/learn.ts` is pure: the gaps, dealing a round, look-alikes, the tour order. `src/utils/mapLabels.ts` decides which labels fit.
- `WorldMap.tsx` is the pan and zoom map that `QuizMap` and `LearnMap` share; `worldData.ts` holds its shapes and neighbours.
- Address `/mapple/learn`. Progress sits under `meridian_mapple_learn_v1`.
- Tests: `tests/learn.test.ts`, and `tests/browser.test.ts` for the page, keyboard, accessibility and Back.

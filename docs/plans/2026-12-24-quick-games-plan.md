# Quick games: Neighbours, Odd one out, Order it

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans or superpowers:subagent-driven-development to build this task by task. Steps use checkboxes.

**Goal:** three two-minute country games inside Mapple, each with one thing to touch and a one-line reason after every answer.

**Status:** built on 2026-12-24. Two things differ from the text below: only the first question of a round writes "Put it here" in the gaps, and after an answer the reason takes the place of the rule line in Order it.

**Approach:** they are three new Mapple modes. A question's answer is still one country code and a quiz is still rebuilt from its board name and seed, so scoring on the server, leaderboards, best scores, races, sharing, practice and Crew game nights work without a new route, Firestore rule or index.

**Tools:** what is already installed (React 19, framer-motion, d3-geo). No new package.

## Contents
1. [What a player sees](#1-what-a-player-sees)
2. [The three games](#2-the-three-games)
3. [Facts and fairness](#3-facts-and-fairness)
4. [Ways to build it](#4-ways-to-build-it)
5. [Rules for the whole build](#5-rules-for-the-whole-build)
6. [Review focus](#6-review-focus)
7. [Tasks](#7-tasks)
8. [Costs, risks and what is left out](#8-costs-risks-and-what-is-left-out)

---

## 1. What a player sees

A "Quick games" row sits at the top of Mapple's game list, three across on every screen, so on a phone nothing has to be scrolled to reach it. The five games of today stay below it, unchanged. The same row appears in the race lobby.

```
 Quick games
 ┌──────────┐ ┌──────────┐ ┌──────────┐
 │   icon   │ │   icon   │ │   icon   │
 │Neighbours│ │ Odd one  │ │ Order it │
 │          │ │   out    │ │          │
 └──────────┘ └──────────┘ └──────────┘
 Pick the country that shares a border.     <- hint of the chosen one

 Map and flag games
 [ Name them all ]  [ Find it ] ...         <- as today, with the regions
```

- Quick games always cover the world. Choosing one sets the region to World and hides the region buttons, because small regions run out of borders (in Oceania only Papua New Guinea touches another country).
- 10 questions, 2:00 on the clock, best score and leaderboard per game, the same start panel as today.
- After **every** answer the reason shows: 0.9 seconds when right, 2.6 seconds when wrong. Next, Enter or a tap moves on at once.
- Looks: the atlas plates, flags, colours, sounds and buttons we have. Nothing new to learn.

## 2. The three games

### Neighbours (`border`)
```
 Which of these touches Germany?      [Skip]
 ┌─────────────────────────────────────────┐
 │     map, flown to Germany, lit up,      │
 │     no names on the others              │
 └─────────────────────────────────────────┘
 [flag Lithuania 1]   [flag Netherlands 2]
 [flag Spain     3]   [flag Hungary     4]
```
- Four choices, and only one touches. The map shows shapes without names, so a player can work it out.
- After the answer both countries are coloured in and named on the map: "Netherlands touches Germany."
- Gets harder: question 1–3 has one nearby wrong choice, 4–7 two, 8–10 three. "Nearby" means a neighbour of a neighbour.

### Odd one out (`odd`)
```
 Three of these have no coast.
 Which one does?                      [Skip]
 ┌─────────────┐  ┌─────────────┐
 │    flag     │  │    flag     │
 │  Mongolia 1 │  │  Cambodia 2 │
 ├─────────────┤  ├─────────────┤
 │    flag     │  │    flag     │
 │  Hungary  3 │  │   Nepal   4 │
 └─────────────┘  └─────────────┘
```
- The rule is always written out. With a hidden rule several answers could be argued for.
- Five rules, ten questions, mixed by the seed:

| Rule | Times | Question | Reason shown |
|---|---|---|---|
| `landlocked` | 2 | Three of these have no coast. Which one does? | Cambodia has a coast. |
| `coast` | 1 | Three of these have a coast. Which one does not? | Moldova has no coast. |
| `alone` | 2 | Three of these have no land border. Which one does? | Tunisia touches Libya and Algeria. |
| `continent` | 3 | Three of these are in Africa. Which one is not? | Spain is in Europe. |
| `touch` | 2 | Three of these touch Brazil. Which one does not? | Panama does not touch Brazil. |

### Order it (`order`)
```
 ┌ flag  United Kingdom ┐  Where does it go?   [Skip]
 └──── drag me ─────────┘  Biggest first
 - - - - - - - put it here - - - - - - -  1
   Saudi Arabia              1,960,000 km²
 - - - - - - - put it here - - - - - - -  2
   United Arab Emirates         82,900 km²
 - - - - - - - put it here - - - - - - -  3
   Netherlands                  41,500 km²
 - - - - - - - put it here - - - - - - -  4
```
- Two rounds of five placements: by size, then by number of people. Each round starts with one country in the list.
- Drag the card into a gap, or tap the gap, or press its number. All three do the same.
- A card dropped outside the list goes back and costs nothing.
- Placed wrong, it slides to the right place and shows its figure.

## 3. Facts and fairness

Checked on 2026-12-24 with a throwaway script, for all 197 countries:

| Fact | Source | Finding |
|---|---|---|
| Borders | our map (`world-atlas`, 50m) | 315 pairs. GeoNames lists 316, and only five pairs differ, all in the list below. |
| Coast or none | our map | right for all but Azerbaijan, Kazakhstan and Turkmenistan, which only touch the Caspian Sea. |
| Size and people | [GeoNames `countryInfo.txt`](https://download.geonames.org/export/dump/countryInfo.txt), CC BY 4.0 | our map is more than 5% off for 23 of the 163 larger countries, so it cannot be the source of a figure we show. |

I then generated 3,000 quizzes of each game with the rules below: no question had two right answers, and no answer came twice in one quiz.

**Rules the questions follow**
- **Pairs never used in a question**, because the border is disputed, overseas or surprising. Some are from general knowledge; being on the list only leaves a pair out: `BR-FR FR-SR ES-MA CU-US CA-DK FR-NL ES-GB CY-GB AL-RS AF-IN MA-MR NA-ZW MY-SG BH-SA`.
- **Caspian countries** `AZ KZ TM` count as landlocked in the table and are left out of the `landlocked` and `coast` questions.
- **No land border** (`alone`) leaves out `CU` and `CY`.
- **Continent** questions leave out countries on two continents: `RU TR EG KZ CY GE AM AZ ID TL`.
- **Order it** only compares countries whose figures differ by 1.4 times or more. Our map and GeoNames differ by up to 30% on a country's size (Morocco), so 1.4 keeps the order true either way.
- **Well known first.** Countries are ranked by their Tourism and Influence scores (`scores[7] + scores[8]` in `src/data/countries.ts`). Each game draws from the top of that list first:

| Game | Questions 1–3 | 4–7 | 8–10 |
|---|---|---|---|
| Neighbours | top 40 | top 90 | all 197 |
| Odd one out | top 90 | top 130 | all 197 |

  In Order it the first four countries of a round come from the top 60, the last two from the top 110.

## 4. Ways to build it

| Way | For | Against |
|---|---|---|
| **Three Mapple modes (chosen)** | Leaderboards, races, sharing, practice and game nights come free. Least new code. | Mapple's list grows to eight games. |
| A separate page of mini games | A page of its own on the start screen | Needs its own saving, boards, races and addresses: most of Mapple again. |
| Put the questions in the Mapple daily | Everyone meets them | Changes the daily being played that day, and gives no game to replay. |

## 5. Rules for the whole build

- Free only: no billing, no new service, no new package, no Firestore rules or index deploy.
- Our own questions, words and drawings. Nothing is copied from Oboe: no text, art, code or screen layout.
- The five games of today, the Mapple daily and Learn must behave exactly as before. `QUIZ_MODES` and the order of random draws in `buildQuiz` and `buildDailyQuiz` do not change.
- The server never trusts a score: it replays the answers, as now.
- Every answer can be given by touch, mouse and keyboard. Keys come from `aria-keyshortcuts` on the button, never from a new listener.
- Reduced motion: the card and the map jump instead of sliding.
- Flags keep their shape: no crop, stretch or border.
- Work on a branch, open a pull request, merge only when CI passes.

## 6. Review focus

What a player is most likely to run into, most likely first. Each has a test in the task named.

1. The card is touched and let go by accident: no answer is recorded (task 4).
2. The clock runs out while a reason is on show: the game ends once and keeps every answer given (task 3).
3. The last answer is right: its reason shows, and the time stops at the answer, not after the reason (task 3).
4. One missed Order it question is practised alone: its list is complete, because a question carries its own list (task 2).
5. Somebody asks the server for `order_africa` or a race with `{ mode: 'border', region: 'asia' }`: refused (tasks 2 and 5).

## 7. Tasks

### Task 1: one table of country facts

**Files:** create `src/data/countryFacts.ts`; change `src/components/mapple/worldData.ts` (remove `neighboursOf`, `borders` and the `neighbors` import), `src/components/mapple/LearnView.tsx:19,358`; test `tests/mapple.test.ts`.

**Produces:**
```ts
export interface CountryFacts {
  /** Published area in km². */
  size: number;
  people: number;
  landlocked: boolean;
  /** Those of the 197 it shares a land border with. */
  neighbours: readonly string[];
}
export const COUNTRY_FACTS: Readonly<Record<string, CountryFacts>>;
```
Kept in the file as one line per country (`AF|647500|…|1|PK IR …`) and split when loaded: 5.8 kB, 3.1 kB zipped. The header names GeoNames, its licence, the date, and which columns come from where. Serbia is the one figure changed by hand: 77,474 km², because GeoNames counts Kosovo in it and we list Kosovo separately.

- [x] Write the test `the facts table agrees with the map`: 197 entries; every `size` and `people` above 0; `neighbours` equal to what `topojson-client`'s `neighbors` finds in `world-atlas/countries-50m.json`, both ways; 45 landlocked, with `AZ`, `KZ` and `TM` among them.
- [x] Run `node --import tsx --test tests/mapple.test.ts`. Expected: fails, module not found.
- [x] Add the table. Learn's "Next to" reads `COUNTRY_FACTS[code].neighbours`, and its filter to the 197 goes.
- [x] Run the test and `npm run lint`. Expected: both pass. Open Learn, pick Germany: the same nine neighbours as before.
- [x] Commit.

### Task 2: the questions

**Files:** create `src/engine/quickGames.ts`; change `src/engine/mapple.ts`; test `tests/mapple.test.ts`.

**Uses:** `COUNTRY_FACTS`; `seededShuffle` from `src/engine/daily.ts`.

**Produces, in `mapple.ts`:**
```ts
export const QUICK_MODES = ['border', 'odd', 'order'] as const;
export type QuickMode = (typeof QUICK_MODES)[number];
export type QuizMode = (typeof QUIZ_MODES)[number] | QuickMode;
export function isQuick(mode: QuizMode): mode is QuickMode;
export function titleOf(pick: QuizPick): string; // "Order it", or "Find it · Africa" as today; moved here from MappleView.tsx:35

// added to Question
/** What `border` and `odd` ask about: a country code, or a continent's name. */
of?: string;
rule?: 'landlocked' | 'coast' | 'alone' | 'continent' | 'touch';
by?: 'size' | 'people';
/** `order`: the countries already in place, biggest first. */
placed?: string[];
/** The right answer where it is not `code`. In `order`: the country just below the right gap. */
answer?: string;
```
**Produces, in `quickGames.ts`** (it imports only types from `mapple.ts`, so the two files do not load each other in a circle):
```ts
export function quickQuestions(mode: QuickMode, rng: () => number): Question[]; // always 10
export function promptOf(question: Question): string;
export function reasonOf(question: Question): string;
export function figureOf(code: string, by: 'size' | 'people'): string; // "1,960,000 km²", "57.5 million people"
```
- `MODE_LABELS` gains Neighbours, Odd one out, Order it.
- `buildQuiz` returns `quickQuestions(mode, rng)` for a quick mode, whatever `maxQuestions` says, so races have ten too. `limitFor(10)` is already 2:00.
- `isQuizPick` accepts a quick mode only with `region: 'world'`. Board names follow: `border_world`, `odd_world`, `order_world`.
- `isRight` compares with `question.answer ?? question.code`. For the bottom gap of Order it the answer is the country's own code.
- The words in `promptOf` and `reasonOf` are those in section 2. Order it: `Where does Kenya go?` and `Kenya: 583,000 km².` Figures have three significant digits. An `alone` reason names at most two neighbours, then "and 3 more".

- [x] Write the tests, over 300 seeds:
  - `quick games ask ten questions, never two with the same answer`: also same seed, same quiz; another seed, another quiz.
  - `Neighbours: exactly one choice touches the country`: four different choices, none is the country itself, none is on the pair list.
  - `Odd one out: the rule holds for three and not for the fourth`: checked against `COUNTRY_FACTS` and `COUNTRIES[].region`, with the left-out countries absent.
  - `Order it: the right gap keeps the list in order`: put `code` above `answer` and the list still falls; every pair differs by 1.4 or more; exactly one possible gap passes `isRight`; `placed` is complete in each question.
  - `quick games cover the world only`: `isQuizPick({ mode: 'border', region: 'asia' })` is false; `quizForBoard('order_africa', 's')` is null; `isOpenBoard('order_world')` is true.
- [x] Run them. Expected: fail.
- [x] Build it. Run `tests/mapple.test.ts`. Expected: all pass, and the old tests are untouched.
- [x] Commit.

### Task 3: choosing a quick game, Neighbours and Odd one out

**Files:** create `src/components/mapple/Options.tsx`; change `QuizPlay.tsx`, `QuizPicker.tsx`, `QuizResult.tsx`, `MappleView.tsx`, `RaceView.tsx:35` (all in `src/components/mapple/`); test `tests/browser.test.ts`.

**Produces:**
```ts
interface OptionsProps {
  question: Question;
  /** What was picked, once an answer is in. */
  given: string | null;
  onPick: (code: string) => void;
  onNext: () => void;
}
export function Options(props: OptionsProps): JSX.Element;
```
- `Options` is today's four-flag block moved out of `QuizPlay`, used by `pick`, `border` and `odd`. `pick` hides names until answered; the other two always show them. `border` uses a low row (small flag beside the name) to leave room for the map.
- `QuizPlay`: `reveal` now also opens after a right answer in a quick game (`RIGHT_MS = 900`, `WRONG_MS = 2600`; the other games keep `REVEAL_MS` and no pause when right). The last right answer sets `stoppedAt` at once and calls `finish` when its reason closes.
- `QuizPlay`: the status line says `reasonOf(question)` for quick games.
- Map in `border`: focus is always `question.of`; only this question's countries are marked, earlier ones are cleared.
- `QuizPicker`: one radio group with two headings, so arrow keys still walk through all eight. Icons from lucide: `Waypoints`, `CircleSlash`, `ArrowUpDown`. Hints: "Pick the country that shares a border.", "Three belong together. Find the fourth.", "Put countries in order, one at a time." The region row is hidden for a quick game.
- `StartPanel` says "10 questions." where it now says "N countries.", and titles come from `titleOf`, here and in `RaceView`.
- `QuizResult`: under a missed country, `reasonOf(question)` in place of "You picked …" for quick games.

- [x] Write the browser test `quick games: play Neighbours and Odd one out with keys and touch` at 390×740 (`open()` gains a `height`, 844 as now if left out): start each game; the four choices are inside the window without scrolling; press `1`; the reason appears; Enter moves on; play to the end; the result says "of 10"; run `check()` (accessibility, no sideways scroll) in the picker, in play, on a reason and on the result.
- [x] In the same test, with the page's clock moved forward while a reason shows: one result, and the answer counted.
- [x] Run `npm run build` and this test file. Expected: fails, then passes once built.
- [x] Play both by hand at phone and desktop size, light and dark. Commit.

### Task 4: Order it

**Files:** create `src/components/mapple/OrderBoard.tsx`; change `QuizPlay.tsx`; test `tests/browser.test.ts`.

**Produces:**
```ts
interface OrderBoardProps {
  question: Question;
  given: string | null;
  /** The country just below the chosen gap, or the card's own code for the bottom. */
  onPlace: (answer: string) => void;
  onNext: () => void;
}
export function OrderBoard(props: OrderBoardProps): JSX.Element;
```
- Gaps are buttons: "Put Kenya above Spain", "Put Kenya at the bottom", keys `1` to `6`. Rows are 44 px and gaps 32 px, so five rows, six gaps and the card fit a phone.
- The card is a framer-motion element with `drag`, `dragSnapToOrigin`, `onDragEnd` and `touch-action: none`. On release it takes the gap nearest to the middle of the card itself. Released outside the list, it answers nothing.
- Rows use `layout`, so they make room and a wrong card slides to its place. With reduced motion they jump.
- Under the list, small: "Figures: GeoNames, CC BY 4.0", linked to the licence in a new tab. The licence asks for this credit.

- [x] Write the browser test `Order it: drag, tap and keys all place a card`: drag the card a little and let go, and it is still question 1; drag it onto a gap, and it is question 2; tap a gap; press `1`; every gap is inside the window at 390×740 with five countries placed; `check()` passes in play and on a reason.
- [x] Run it. Expected: fails, then passes once built.
- [x] Try the drag by hand in the browser with touch turned on. Commit.

### Task 5: races, help and release

**Files:** change `src/components/HowToPlay.tsx`, `src/components/ShortcutsModal.tsx:53`, `STATUS.md:15`, `README.md:79`, `CLAUDE.md`; test `tests/online.test.ts`. `server.ts` and `server/mapple.ts` need no change.

- [x] Add to `tests/online.test.ts`: a ranked `order_world` run with all right answers stores 10 of 10 and shows on its board; `/api/mapple/start` refuses `order_africa`; a room accepts `{ mode: 'border', region: 'world' }`, keeps its old quiz when sent `{ mode: 'border', region: 'asia' }`, and its race has ten questions.
- [x] Help: a step "Quick games" ("Ten questions in two minutes. Every answer tells you why."). Shortcuts: `1 – 4` "Pick an answer", `1 – 6` "Order it: choose a gap".
- [x] `STATUS.md:15` and `README.md:79`: eight games, not five. `CLAUDE.md`: where the questions are made, that the pair list and the 1.4 rule exist for fairness, and that an answer in Order it is a gap.
- [x] Run `npm run lint` and `npm test`. Expected: all pass. Compare the first download with the 270 kB noted in `STATUS.md` and write down the new number.
- [x] Pull request, wait for CI, merge, then play one of each on the live site.

## 8. Costs, risks and what is left out

**Cost:** nothing. Three more boards in a collection that exists, one small document per signed-in player and game. The facts table adds about 3 kB to a download.

**Risks**
- A friend whose tab was open since before the release can join a race of a new kind and see "The map tore". Reloading fixes it. Code already in that tab cannot be changed from here.
- Border and size facts are political. The pair list and the 1.4 rule avoid the known cases; a complaint is fixed by adding a pair.
- Answers can be looked up or scripted, as in every Mapple game today.
- Population figures age. With a gap of 1.4 times the order stays true for years.

**Left out on purpose:** Pin Drop (needs city positions), Tip the Scales, Guess the Percent, the new kinds in the Mapple daily, reasons for the five old games, a moving hint for the first question, quick games for one continent.

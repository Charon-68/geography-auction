/**
 * The Learn page's memory. You try to recall a country, see the answer and say whether you knew it. What you knew comes
 * back after ever longer gaps, what you did not know comes back within the same round.
 */
export const TRACKS = ['place', 'flag'] as const;
/** Knowing where a country is and knowing its flag are learned, and counted, apart. */
export type Track = (typeof TRACKS)[number];

export interface Card {
  /** How many times in a row it was known, or 0 while it is still being learned. */
  step: number;
  /** Not asked again before this time. */
  due: number;
}
export type Cards = Record<string, Card>;
export type LearnRecord = Record<Track, Cards>;

export const GAP_DAYS = [1, 3, 7, 16, 35];
export const ROUND_SIZE = 8;
const DAY_MS = 86_400_000;

export function gradeCard(cards: Cards, code: string, knew: boolean, now: number): Cards {
  const old = cards[code];
  if (!knew) return { ...cards, [code]: { step: 0, due: now } };
  if (old && old.step > 0 && old.due > now) return cards; // an extra look too early proves nothing
  const step = Math.min(GAP_DAYS.length, (old?.step ?? 0) + 1);
  return { ...cards, [code]: { step, due: now + GAP_DAYS[step - 1] * DAY_MS } };
}

export type CardStatus = 'new' | 'learning' | 'known';
export function statusOf(cards: Cards, code: string): CardStatus {
  const card = cards[code];
  return !card ? 'new' : card.step > 0 ? 'known' : 'learning';
}

/** What to ask next: first what was missed, then what is due again, then new ones. `codes` sets the order of the new ones. */
export function dealRound(cards: Cards, codes: readonly string[], now: number): string[] {
  const rank = (code: string) => {
    const card = cards[code];
    if (!card) return 2;
    return card.step === 0 ? 0 : card.due <= now ? 1 : 3;
  };
  return [...codes]
    .sort((a, b) => rank(a) - rank(b) || (cards[a]?.due ?? 0) - (cards[b]?.due ?? 0)) // stable, so new ones keep their order
    .slice(0, ROUND_SIZE);
}

/** The queue after the first card was answered. A missed one returns after three others. */
export function afterAnswer(queue: readonly string[], knew: boolean): string[] {
  const [code, ...rest] = queue;
  if (!knew) rest.splice(3, 0, code);
  return rest;
}

/** Flags people mix up. Seeing them next to each other is what teaches the difference. */
const LOOKALIKES = [
  ['TD', 'RO', 'MD', 'AD'],
  ['ID', 'MC', 'PL'],
  ['IE', 'CI'],
  ['IT', 'MX'],
  ['HU', 'BG', 'IR', 'TJ'],
  ['NL', 'LU', 'HR', 'PY'],
  ['AU', 'NZ', 'FJ', 'TV'],
  ['NO', 'IS', 'DK', 'FI', 'SE'],
  ['CO', 'EC', 'VE'],
  ['SN', 'ML', 'GN', 'CM'],
  ['SI', 'SK', 'RU', 'RS'],
  ['HN', 'NI', 'SV', 'AR'],
  ['QA', 'BH'],
  ['YE', 'EG', 'IQ'],
  ['JO', 'PS', 'SD', 'KW', 'AE'],
  ['LV', 'AT'],
  ['BD', 'JP', 'PW'],
  ['IN', 'NE'],
  ['US', 'LR', 'MY'],
  ['TR', 'TN'],
  ['TH', 'CR'],
  ['CN', 'VN'],
  ['TZ', 'NA', 'KN'],
  ['LT', 'MM'],
  ['GH', 'BO', 'ET'],
  ['DE', 'BE'],
  ['KE', 'MW'],
  ['HT', 'LI'],
];

export function lookAlikes(code: string): string[] {
  return (LOOKALIKES.find((group) => group.includes(code)) ?? []).filter((other) => other !== code);
}

/** Puts look-alike flags right after each other, so new ones are learned by their difference. */
export function pairLookAlikes(codes: readonly string[]): string[] {
  const left = new Set(codes);
  return codes.flatMap((code) => {
    if (!left.delete(code)) return [];
    return [code, ...lookAlikes(code).filter((other) => left.delete(other))];
  });
}

/** A walk that always goes on to the nearest country not seen yet, from the top left. */
export function tourOrder(spots: readonly { code: string; x: number; y: number }[]): string[] {
  const left = [...spots];
  const order: string[] = [];
  let at = { x: Math.min(...spots.map((s) => s.x)), y: Math.min(...spots.map((s) => s.y)) };
  while (left.length > 0) {
    const distance = (s: { x: number; y: number }) => Math.hypot(s.x - at.x, s.y - at.y);
    const next = left.reduce((best, s) => (distance(s) < distance(best) ? s : best));
    left.splice(left.indexOf(next), 1);
    order.push(next.code);
    at = next;
  }
  return order;
}

const answeredAt = ({ step, due }: Card) => (step === 0 ? due : due - GAP_DAYS[step - 1] * DAY_MS);

/** Two devices' memories in one. What was forgotten since counts; otherwise the longer memory does. */
export function mergeLearn(a: LearnRecord, b: LearnRecord): LearnRecord {
  const merge = (track: Track): Cards => {
    const cards = { ...a[track] };
    for (const [code, card] of Object.entries(b[track])) {
      const [first, last] = [cards[code] ?? card, card].sort((x, y) => answeredAt(x) - answeredAt(y));
      cards[code] = last.step > 0 && first.step > last.step ? first : last;
    }
    return cards;
  };
  return { place: merge('place'), flag: merge('flag') };
}

/** Reads stored cards one by one, so a damaged one does not lose the rest. Nothing can be due after `latest`. */
export function parseLearnRecord(raw: unknown, codes: readonly string[], latest = Infinity): LearnRecord {
  const known = new Set(codes);
  const read = (track: Track): Cards => {
    const cards = (raw as Partial<Record<Track, unknown>> | null)?.[track];
    if (typeof cards !== 'object' || cards === null) return {};
    return Object.fromEntries(
      Object.entries(cards as Record<string, Partial<Card> | null>).flatMap(([code, card]) =>
        known.has(code) && Number.isInteger(card?.step) && card!.step! >= 0 && card!.step! <= GAP_DAYS.length && Number.isFinite(card?.due) && card!.due! <= latest
          ? [[code, { step: card!.step!, due: card!.due! }]]
          : []
      )
    );
  };
  return { place: read('place'), flag: read('flag') };
}

/* The seats this browser has in hangouts, the last one first. The key is the only thing that proves who somebody is. */

export interface Seat {
  code: string;
  id: string;
  key: string;
  /** Of the hangout. */
  name: string;
  /** The tier list the room got last, to send it again only when it changed. */
  sentTiers?: string;
}

const KEY = 'huhdle_hangouts_v1';
const MAX_SEATS = 12;
export const HANGOUT_PAGE = '/hangout';

export function loadSeats(): Seat[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((s: Partial<Seat> | null): s is Seat => Boolean(s) && [s!.code, s!.id, s!.key, s!.name].every((v) => typeof v === 'string')) : [];
  } catch {
    return [];
  }
}
function store(seats: Seat[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(seats.slice(0, MAX_SEATS)));
  } catch {
    // Private mode: the seat lasts as long as the page.
  }
}
export const findSeat = (code: string) => loadSeats().find((s) => s.code === code);
export const storeSeat = (seat: Seat) => store([seat, ...loadSeats().filter((s) => s.code !== seat.code)]);
export const forgetSeat = (code: string) => store(loadSeats().filter((s) => s.code !== code));

/** The code in addresses like /h/K7PQ2X. */
export const readHangoutCode = (path: string) => /^\/h\/([a-z0-9]{6})$/i.exec(path)?.[1].toUpperCase() ?? null;

/** A friend's own link for their phone carries their seat after the #, which browsers never send to a server. */
export const seatLink = ({ code, id, key }: Seat) => `${window.location.origin}/h/${code}#${id}.${key}`;
export function adoptSeat(): void {
  const code = readHangoutCode(window.location.pathname);
  const [, id, key] = /^#([A-Z0-9]{8})\.([\w-]{32})$/.exec(window.location.hash) ?? [];
  if (code && id) storeSeat({ code, id, key, name: code });
}

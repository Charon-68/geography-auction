import { formatPoints } from '../engine/auction';
import type { Row } from '../engine/crew';
import { matchTag } from '../engine/commissions';
import { dailyStandings, type DailyState } from '../engine/daily';
import { formatClock, isRight, quizTotal, scoreQuiz, type Quiz } from '../engine/mapple';
import type { AuctionGameState, GameAnalytics } from '../types/game';
import { WORDS } from './words';

export function buildReceiptText(
  analytics: GameAnalytics,
  { mode, ...rules }: Pick<AuctionGameState, 'mode' | 'commission' | 'hotPotato'>,
  url: string
): string {
  const champion = analytics.standings[0];
  const bargain = analytics.bestBargain;
  return [
    `${WORDS[mode].game} · ${WORDS[mode].Many}${matchTag(rules)}`,
    `Champion: ${champion.player.name}, ${formatPoints(champion.totalScore)} / ${formatPoints(champion.maxPossible)}`,
    ...(bargain ? [`Best bargain: ${bargain.city.name} for $${bargain.price} (worth $${bargain.fairValue})`] : []),
    url,
  ].join('\n');
}

export const TIER_SQUARE = { high: '🟩', medium: '🟨', low: '🟥' } as const;

/** No lot names: friends may not have played today's match yet. */
export function buildDailyShareText(state: DailyState, dayKey: string, url: string, game: 'Auctionle' | 'Squadle' = 'Auctionle'): string {
  const [me] = state.players;
  const mine = dailyStandings(state).find((s) => s.player.id === me.id)!;
  return [
    `Daily ${game} · ${dayKey}`,
    `${me.cities.map((c) => TIER_SQUARE[c.city.tier]).join('')} ${formatPoints(mine.totalScore)} / ${formatPoints(mine.maxPossible)} · place ${mine.rank} of ${state.players.length}`,
    url,
  ].join('\n');
}

/** A square per question, but only for short quizzes. No country names: friends may still play the same one. */
export function buildMappleShareText(title: string, quiz: Quiz, answers: string[], timeMs: number, url: string, isChallenge = false): string {
  const squares = quiz.questions && quiz.questions.length <= 20 ? quiz.questions.map((q, i) => (isRight(q, answers[i]) ? '🟩' : '🟥')).join('') : '';
  return [
    `Mapple · ${title}`,
    ...(squares ? [squares] : []),
    `${scoreQuiz(quiz, answers)} / ${quizTotal(quiz)} in ${formatClock(timeMs)}`,
    isChallenge ? `Beat me: ${url}` : url,
  ].join('\n');
}

/** The week or the season so far. */
export function buildCrewText(crewName: string, title: string, rows: Pick<Row, 'name' | 'place' | 'points'>[], url: string): string {
  return [`Huhdle Crew · ${crewName}`, title, ...rows.filter((r) => r.points > 0).map((r) => `${r.place}. ${r.name} ${r.points}`), url].join('\n');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(ta);
    return copied;
  }
}

export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed'> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err) {
      // Closing the share sheet is a choice, not a failure to report.
      if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}

/** Call it straight from the tap: Safari opens its share sheet only then. Browsers that cannot share files save them. */
export async function sharePicture(file: File): Promise<'shared' | 'saved'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return 'saved';
}

/** Puts a picture on the clipboard, ready to paste into a chat. Where that is not possible it is shared or saved. */
export async function copyPicture(file: File): Promise<'copied' | 'shared' | 'saved'> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]);
    return 'copied';
  } catch {
    return sharePicture(file);
  }
}

import { commissionTag } from '../engine/commissions';
import type { AuctionGameState, GameAnalytics } from '../types/game';

export function buildReceiptText(
  analytics: GameAnalytics,
  { mode, commission }: Pick<AuctionGameState, 'mode' | 'commission'>,
  url: string
): string {
  const champion = analytics.standings[0];
  const bargain = analytics.bestBargain;
  return [
    `Meridian · ${mode === 'countries' ? 'Countries' : 'Cities'}${commissionTag(commission)}`,
    `Champion: ${champion.player.name}, ${champion.totalScore.toLocaleString('en-US')} / ${champion.maxPossible.toLocaleString('en-US')}`,
    ...(bargain ? [`Best bargain: ${bargain.city.name} for $${bargain.price} (worth $${bargain.fairValue})`] : []),
    url,
  ].join('\n');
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

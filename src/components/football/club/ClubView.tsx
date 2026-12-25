import type { ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { loadSettings } from '../../../utils/settings';
import { AlbumView } from './AlbumView';
import { ClubHome } from './ClubHome';
import { DuelView } from './DuelView';
import { MysteryView } from './MysteryView';
import { SeasonView } from './SeasonView';
import { TrophiesView } from './TrophiesView';

/** The addresses under /football. A friend's season has its code in the address: `vs/k3x9qa-2-4-31`. */
export type ClubPage = 'home' | 'season' | 'season/daily' | 'mystery' | 'duel' | 'album' | 'trophies' | `vs/${string}`;

interface ClubViewProps {
  page: ClubPage;
  onPage: (page: ClubPage) => void;
  night: boolean;
  onAuction: () => void;
  onDailyAuction: () => void;
  /** Whatever the player was in the middle of. */
  resume: ReactNode;
  isGuest: boolean;
  onOpenCloud: () => void;
}

export function ClubView({ page, onPage, night, ...home }: ClubViewProps) {
  const still = (useReducedMotion() ?? false) || loadSettings().stillTable;
  const toClub = () => onPage('home');
  if (page === 'season') return <SeasonView key="career" kind="career" onDone={toClub} />;
  if (page === 'season/daily') return <SeasonView key="daily" kind="daily" onDone={toClub} />;
  if (page.startsWith('vs/')) return <SeasonView key={page} kind="challenge" code={page.slice(3)} onDone={toClub} />;
  if (page === 'mystery') return <MysteryView />;
  if (page === 'duel') return <DuelView />;
  if (page === 'album') return <AlbumView />;
  if (page === 'trophies') return <TrophiesView />;
  return <ClubHome night={night} still={still} onPage={onPage} {...home} />;
}

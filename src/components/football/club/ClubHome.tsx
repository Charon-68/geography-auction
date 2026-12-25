import { useState, type ReactNode } from 'react';
import { ArrowRight, Pencil } from 'lucide-react';
import { FOOTBALLERS } from '../../../data/footballers';
import { DAILY_GAMES, HAT_TRICK_XP, levelOf, MISSION_XP, missionsOf, nextUnlock, rankOf, streakOf, TROPHIES, WEEKLY_XP, weeklyOf, xpOf, type DailyGame } from '../../../engine/club';
import { weekOf } from '../../../engine/crew';
import { getUtcDayKey } from '../../../engine/daily';
import { DIVISIONS, playSeason } from '../../../engine/season';
import type { PieceName } from '../../../tabletop/pieces';
import type { Look } from '../../../tabletop/scene';
import { loadRun, setLook, useClub } from '../../../utils/clubStore';
import { audio } from '../../../utils/sound';
import { BODY, HEADING, hoursUntilNextDaily, MUTED } from '../../DailyView';
import { PieceArt } from '../../Tabletop';
import type { ClubPage } from './ClubView';
import { Crest } from './Crest';
import { LookDialog } from './LookDialog';
import { DoneMark, Meter, PAGE, STRONG } from './parts';

interface ClubHomeProps {
  night: boolean;
  still: boolean;
  onPage: (page: ClubPage) => void;
  onAuction: () => void;
  onDailyAuction: () => void;
  resume: ReactNode;
  isGuest: boolean;
  onOpenCloud: () => void;
}

const DAILY: Record<DailyGame, { name: string; text: string }> = {
  auction: { name: 'Auction', text: 'Outbid three rivals' },
  mystery: { name: 'Mystery', text: 'Eight guesses, one name' },
  season: { name: 'Season', text: 'The same draft for all' },
};

/** Squadle's own start page: the club, what is new today, and everything there is to play. */
export function ClubHome({ night, still, onPage, onAuction, onDailyAuction, resume, isGuest, onOpenCloud }: ClubHomeProps) {
  const club = useClub();
  const [isDressing, setIsDressing] = useState(false);
  const today = getUtcDayKey();
  const day = club.days[today];
  const { level, into, of } = levelOf(xpOf(club));
  const streak = streakOf(club, today);
  const next = nextUnlock(level);
  const done = DAILY_GAMES.filter((g) => day?.done?.includes(g));
  const weekly = weeklyOf(weekOf(today));
  const weeklyNow = club.weeks[weekOf(today)] ?? 0;
  const look: Look = { night, still };
  const openDaily: Record<DailyGame, () => void> = { auction: onDailyAuction, mystery: () => onPage('mystery'), season: () => onPage('season/daily') };
  const kept = loadRun('career');
  const isSeasonOpen = kept !== null && playSeason(kept).stage !== 'done';

  return (
    <div className={PAGE}>
      {resume}
      <section aria-label="Your club" className="atlas-plate flex flex-wrap items-center gap-x-5 gap-y-4 rounded-2xl p-4 sm:p-6">
        <button type="button" onClick={() => { audio.playClick(); setIsDressing(true); }} aria-label="Change name, crest and pitch" className="group relative shrink-0 rounded-lg">
          <Crest look={club.look} className="h-20 w-[4.4rem] transition-transform group-hover:-rotate-3" />
          <span aria-hidden="true" className="absolute -right-2 -bottom-1 flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[#1F2922] bg-[#FAF4E6] text-[#1F2922] dark:border-[#39485A] dark:bg-[#1C2733] dark:text-[#EAE3D2]"><Pencil className="h-3.5 w-3.5" /></span>
        </button>
        <div className="min-w-0 flex-1 basis-48">
          <h1 className={`${HEADING} truncate text-3xl sm:text-4xl`}>{club.look.name || 'Your club'}</h1>
          <p className={`text-sm font-semibold ${BODY}`}>Level {level}, {rankOf(level)}</p>
          <Meter share={into / of} className="mt-2" color="#C6922C" />
          <p className={`mt-1 text-xs ${MUTED}`}>{of - into} to level {level + 1}{next && `. Next: ${next.name} (${next.kind}) at level ${next.level}`}</p>
        </div>
        <dl className="grid w-full grid-cols-3 gap-2 text-center sm:w-auto sm:gap-6">
          <Fact name="Streak" value={streak === 1 ? '1 day' : `${streak} days`} />
          <Fact name="Division" value={DIVISIONS[club.career.division]} />
          <Fact name="Album" value={`${Object.keys(club.cards).length}/${FOOTBALLERS.length}`} />
        </dl>
      </section>

      <section aria-labelledby="today" className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="today" className={`${HEADING} text-2xl`}>{done.length === 3 ? 'Hat-trick! See you tomorrow.' : 'Today\u2019s hat-trick'}</h2>
          <p className={`text-sm ${MUTED}`}>{done.length === 3 ? `New ones in ${hoursUntilNextDaily()}` : `All three: +${HAT_TRICK_XP}`}</p>
        </div>
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
          {DAILY_GAMES.map((game) => {
            const isDone = done.includes(game);
            return (
              <li key={game}>
                <button type="button" onClick={openDaily[game]} className={`atlas-tile flex h-full min-h-24 w-full flex-col items-start justify-between gap-2 rounded-xl px-3 py-3 text-left sm:px-4 ${isDone ? 'bg-[#C9D8BB] dark:bg-[#22302B]' : 'bg-[#FFF0C2] dark:bg-[#332C1C]'}`}>
                  <span className="flex w-full items-center justify-between gap-1">
                    <span className={`${HEADING} text-lg leading-tight max-[359px]:text-base sm:text-xl`}>{DAILY[game].name}</span>
                    {isDone && <DoneMark label="done" />}
                  </span>
                  <span className={`text-xs leading-snug sm:text-sm ${BODY}`}>{isDone ? 'See your result' : DAILY[game].text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="play" className="mt-7">
        <h2 id="play" className={`${HEADING} text-2xl`}>Play</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          <Game piece="gavel" name="Auction" text="Friends, computer or online" tile="bg-[#EFCFC4] dark:bg-[#33292F]" look={look} onOpen={onAuction} />
          <Game piece="podium" name="Season" text={isSeasonOpen ? 'Carry on' : DIVISIONS[club.career.division]} tile="bg-[#C5DCE4] dark:bg-[#22303A]" look={look} onOpen={() => onPage('season')} />
          <Game piece="abacus" name="Higher or Lower" text={club.counts.duelBest ? `Your best: ${club.counts.duelBest}` : 'One hidden rating'} tile="bg-[#EBCB85] dark:bg-[#322D25]" look={look} onOpen={() => onPage('duel')} />
          <Game piece="stamp" name="Album" text="Everybody you signed" tile="bg-[#C9D8BB] dark:bg-[#22302B]" look={look} onOpen={() => onPage('album')} />
        </div>
      </section>

      <section aria-labelledby="missions" className="atlas-plate mt-7 rounded-xl p-4 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="missions" className={`${HEADING} text-2xl`}>Missions</h2>
          <button type="button" onClick={() => { audio.playClick(); onPage('trophies'); }} className={`inline-flex min-h-9 items-center gap-1 text-sm font-semibold underline underline-offset-4 ${STRONG}`}>{TROPHIES.filter((t) => club.trophies[t.id]).length}/{TROPHIES.length} trophies <ArrowRight aria-hidden="true" className="h-4 w-4" /></button>
        </div>
        <ul className="mt-2">
          {missionsOf(today).map((m, i) => <MissionRow key={m.text} text={m.text} now={day?.missions?.[i] ?? 0} target={m.target} xp={MISSION_XP} />)}
          <MissionRow text={`This week: ${weekly.text.toLowerCase()}`} now={weeklyNow} target={weekly.target} xp={WEEKLY_XP} />
        </ul>
      </section>

      {isGuest && xpOf(club) > 0 && (
        <p className={`mt-5 text-center text-sm ${BODY}`}>
          Your club lives in this browser.{' '}
          <button type="button" onClick={onOpenCloud} className={`min-h-9 font-semibold underline underline-offset-4 ${STRONG}`}>Sign in to take it along</button>
        </p>
      )}
      <LookDialog open={isDressing} look={club.look} level={level} onClose={() => setIsDressing(false)} onSave={setLook} />
    </div>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className={`text-xs ${MUTED}`}>{name}</dt>
      <dd className={`text-sm leading-tight font-bold sm:text-base ${STRONG}`}>{value}</dd>
    </div>
  );
}

function Game({ piece, name, text, tile, look, onOpen }: { piece: PieceName; name: string; text: string; tile: string; look: Look; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`atlas-tile group flex flex-col items-center rounded-xl px-2 pt-2 pb-3 text-center ${tile}`}>
      <PieceArt piece={piece} look={look} className="h-24 w-24 transition-transform duration-200 group-hover:scale-105 sm:h-28 sm:w-28" />
      <span className={`${HEADING} text-lg leading-tight sm:text-xl`}>{name}</span>
      <span className={`mt-0.5 text-xs sm:text-sm ${BODY}`}>{text}</span>
    </button>
  );
}

function MissionRow({ text, now, target, xp }: { text: string; now: number; target: number; xp: number }) {
  const isDone = now >= target;
  return (
    <li className="flex items-center gap-3 py-2.5 atlas-rule-b last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold sm:text-base ${isDone ? MUTED : STRONG}`}>{text}</p>
        {target > 1 && !isDone && <Meter share={now / target} className="mt-1.5 max-w-64" />}
      </div>
      {isDone ? <DoneMark label="done" /> : <span className={`shrink-0 text-right font-mono-tabular text-sm ${BODY}`}>{target > 1 && `${now}/${target} · `}<strong className={STRONG}>+{xp}</strong></span>}
    </li>
  );
}

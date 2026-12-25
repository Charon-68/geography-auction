import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, FastForward, Link2, RotateCcw, Send, Share2, Undo2 } from 'lucide-react';
import { formatPoints } from '../../../engine/auction';
import { getUtcDayKey } from '../../../engine/daily';
import { linkBetween } from '../../../engine/football';
import {
  BIG_MATCHES, challengeCode, dailyRun, DIVISIONS, finalSquadOf, HABIT, MATCHDAYS, newRun, offersIn, outcomeOf, PLAN_NAMES, PLANS, beats, playSeason, PROMOTED, readChallengeCode,
  RELEGATED, ROUNDS, roundsOf, SEASON_FORMATIONS, squadOf, summaryOf, WINDOW_BEFORE, windowOffers, YOU, type Plan, type Played, type SeasonRun, type SeasonState,
} from '../../../engine/season';
import { POSITION_NAMES } from '../../../data/footballers';
import type { City, Player } from '../../../types/game';
import { creditClub, loadRun, storeRun, useClub, useReward, type SeasonKind } from '../../../utils/clubStore';
import { countPlay } from '../../../utils/notes';
import { shareText } from '../../../utils/share';
import { audio } from '../../../utils/sound';
import { AtlasButton } from '../../AtlasControls';
import { BODY, formatDay, HEADING, hoursUntilNextDaily, MUTED } from '../../DailyView';
import { LocationPostcard } from '../../LocationPostcard';
import { Pitch } from '../Pitch';
import { BAD, GOOD, PAGE, PageHead, RewardCard, STRONG } from './parts';

const newSeed = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const MATCH_MS = 620;

function useSquadPlayer(cards: City[]): Player {
  const { look } = useClub();
  return useMemo(() => ({ id: YOU, name: look.name || 'Your club', color: look.color, balance: 0, cities: cards.map((city, i) => ({ city, price: 0, lotNumber: i, isFreeAutoAward: false, bidCount: 0 })) }), [cards, look.name, look.color]);
}

const keyOf = (kind: SeasonKind, run: SeasonRun) => `season:${kind}:${run.dayKey ?? run.seed}`;

interface SeasonViewProps {
  kind: SeasonKind;
  /** The part of a friend's link that holds the season. */
  code?: string;
  onDone: () => void;
}

/** Draft, captain, fourteen matches: one season, for the career, the day or a friend. */
export function SeasonView({ kind, code, onDone }: SeasonViewProps) {
  const club = useClub();
  const [run, setRun] = useState<SeasonRun | null>(() => {
    const kept = loadRun(kind);
    if (kind === 'daily') return kept ?? dailyRun(getUtcDayKey());
    if (kind === 'challenge') {
      const wanted = readChallengeCode(code ?? '');
      return kept && kept.seed === wanted?.seed ? kept : wanted;
    }
    return kept && playSeason(kept).stage !== 'done' ? kept : null; // a finished one has been paid for: on to the next
  });

  const change = (next: SeasonRun | null) => {
    setRun(next);
    storeRun(kind, next);
  };
  const start = (formation: number) => {
    countPlay('season');
    audio.playReveal();
    change(newRun(newSeed(), club.career.division, formation));
    window.scrollTo({ top: 0 });
  };

  if (!run) {
    return kind === 'challenge' ? (
      <div className={PAGE}>
        <PageHead title="That link is broken" />
        <p className={`mt-3 ${BODY}`}>Ask your friend to send it again.</p>
        <AtlasButton className="mt-5" onClick={onDone}>To your club</AtlasButton>
      </div>
    ) : (
      <Kickoff division={club.career.division} season={club.career.season} onStart={start} />
    );
  }
  if (run.picks.length < ROUNDS) return <Draft run={run} kind={kind} onChange={change} />;
  if (run.captain === null) return <CaptainPick run={run} onChange={change} />;
  return <Matches key={keyOf(kind, run)} run={run} kind={kind} onChange={change} onNext={() => (kind === 'career' ? change(null) : onDone())} />;
}

/** The ladder, and the shape for the next season. */
function Kickoff({ division, season, onStart }: { division: number; season: number; onStart: (formation: number) => void }) {
  const [formation, setFormation] = useState(0);
  const { look } = useClub();
  const [DEF, MID, FWD] = SEASON_FORMATIONS[formation].split('-').map(Number);
  return (
    <div className={PAGE}>
      <PageHead title={`Season ${season}`}><p className={`text-base font-semibold ${STRONG}`}>{DIVISIONS[division]}</p></PageHead>
      <div className="mt-5 grid gap-5 lg:grid-cols-[17rem_1fr]">
        <ol className="atlas-plate rounded-xl p-3" aria-label="Divisions">
          {DIVISIONS.map((name, i) => (
            <li key={name} aria-current={i === division ? 'true' : undefined} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${i === division ? 'bg-[#E2B857] text-[#161F29]' : BODY}`}>
              <span className="w-4 font-mono-tabular">{i + 1}</span>
              {name}
            </li>
          ))}
        </ol>
        <div>
          <p className={`text-base leading-relaxed ${BODY}`}>
            Draft eleven footballers from lists of three, without seeing a rating. Then fourteen matches: the first {PROMOTED} go up, the last {RELEGATED} go down.
          </p>
          <h2 className={`mt-4 text-sm font-semibold ${STRONG}`}>How do you line up?</h2>
          <div role="group" aria-label="Formation" className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {SEASON_FORMATIONS.map((f, i) => (
              <button
                key={f}
                type="button"
                aria-pressed={i === formation}
                onClick={() => {
                  audio.playPick(i);
                  setFormation(i);
                }}
                className={`min-h-11 rounded-lg border-[1.5px] font-mono-tabular text-base font-bold ${STRONG} ${i === formation ? 'border-[#1F2922] bg-[#FFF5D6] dark:border-[#D9A744] dark:bg-[#2E2514]' : 'border-[#CBBBA0] bg-[#FAF4E6] dark:border-[#263240] dark:bg-[#121A22]'}`}
              >
                {f}
              </button>
            ))}
          </div>
          <Pitch player={EMPTY} size={11} shape={{ GK: 1, DEF, MID, FWD }} turf={look.turf} className="mt-3 aspect-[1.9/1]" />
          <AtlasButton size="lg" className="mt-4 w-full text-base" onClick={() => onStart(formation)} aria-keyshortcuts="Enter">
            Start the draft <ArrowRight className="h-4 w-4" />
          </AtlasButton>
        </div>
      </div>
    </div>
  );
}
const EMPTY: Player = { id: '', name: 'Your', color: '', balance: 0, cities: [] };

const titleOfSeason = (kind: SeasonKind, run: SeasonRun): string => (kind === 'daily' ? `Daily Season · ${formatDay(run.dayKey!)}` : kind === 'challenge' ? `A friend's season, ${run.target} points to beat` : DIVISIONS[run.division]);

function Draft({ run, kind, onChange }: { run: SeasonRun; kind: SeasonKind; onChange: (run: SeasonRun) => void }) {
  const club = useClub();
  const round = run.picks.length;
  const position = roundsOf(run)[round];
  const squad = useMemo(() => squadOf(run), [run]);
  const player = useSquadPlayer(squad);
  const offers = offersIn(run, round);
  const sign = (pick: number) => {
    if (kind !== 'career' && round === 0) countPlay(kind === 'daily' ? 'seasonDaily' : 'season');
    audio.playAutoPickTick(round + 1);
    onChange({ ...run, picks: [...run.picks, pick] });
    if (window.scrollY > 260) window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <div className={PAGE}>
      <PageHead title={`Sign a ${POSITION_NAMES[position].toLowerCase()}`}>
        <p className={`text-sm font-semibold ${MUTED}`}>{titleOfSeason(kind, run)}</p>
      </PageHead>
      <div className="mt-3 flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: ROUNDS }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < round ? 'bg-[#2E5A3E] dark:bg-[#52A875]' : i === round ? 'bg-[#E2B857]' : 'bg-[var(--atlas-track)]'}`} />)}
      </div>
      <p className="sr-only" role="status">Round {round + 1} of {ROUNDS}</p>
      <ul key={`${round}-${run.redrawn}`} className="mt-4 grid gap-3 sm:grid-cols-3 sm:gap-4">
        {offers.map((card, i) => {
          const links = squad.flatMap((mate) => ((through) => (through ? [`${mate.name} (${through})`] : []))(linkBetween(card, mate)));
          // What the album knows helps in the career. In a season others play too, everybody guesses.
          const isKnown = kind === 'career' && Boolean(club.cards[card.id]);
          return (
            <motion.li key={card.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
              <button type="button" onClick={() => sign(i)} aria-keyshortcuts={String(i + 1)} className="group flex h-full w-full flex-col rounded-xl text-left transition-transform hover:-translate-y-1 active:translate-y-0.5">
                <LocationPostcard name={card.name} country={card.country} region={card.region} isoCode={card.isoCode} kind="footballer" aspectClass="aspect-[2.3/1] sm:aspect-[4/3]" showCaption={false} overlayTitle isSmall className="w-full" />
                <span className={`mt-1.5 block px-1 text-sm leading-snug ${BODY}`}>
                  {isKnown && <strong className={`${GOOD} mr-1.5`}>{formatPoints(card.total)} in your album.</strong>}
                  {links.length > 0 ? (
                    <><Link2 aria-hidden="true" className="-mt-0.5 inline h-4 w-4 text-[#8B5A2B] dark:text-[#E5B85B]" /> <span className="sr-only">Links with</span> {links.slice(0, 2).join(', ')}{links.length > 2 && ` and ${links.length - 2} more`}</>
                  ) : (
                    <span className="max-sm:hidden">{card.clubs!.slice(0, 3).join(', ')}</span>
                  )}
                </span>
              </button>
            </motion.li>
          );
        })}
      </ul>
      <div className="mt-3 flex justify-center">
        <AtlasButton variant="ghost" size="sm" disabled={run.redrawn !== null} onClick={() => onChange({ ...run, redrawn: round })}>
          <Undo2 className="h-4 w-4" /> {run.redrawn === null ? 'Send this list back (once a season)' : 'You sent a list back already'}
        </AtlasButton>
      </div>
      <SeasonPitch run={run} player={player} className="mt-3 aspect-[1.45/1] sm:aspect-[2.1/1]" />
    </div>
  );
}

/** The squad in the formation of this season, also while it grows. */
function SeasonPitch({ run, player, ...rest }: { run: SeasonRun; player: Player; className: string; revealed?: ReadonlySet<string> }) {
  const { look } = useClub();
  const [DEF, MID, FWD] = SEASON_FORMATIONS[run.formation].split('-').map(Number);
  const pitch = { player, size: 11, shape: { GK: 1, DEF, MID, FWD }, turf: look.turf, ...rest };
  return (
    <>
      <Pitch {...pitch} className={`${rest.className} sm:hidden`} />
      <Pitch {...pitch} isLarge className={`${rest.className} max-sm:hidden`} />
    </>
  );
}

function CaptainPick({ run, onChange }: { run: SeasonRun; onChange: (run: SeasonRun) => void }) {
  const squad = squadOf(run);
  const player = useSquadPlayer(squad);
  return (
    <div className={PAGE}>
      <PageHead title="Who is your captain?" />
      <p className={`mt-2 text-base ${BODY}`}>A captain counts far more than anybody else, for better or worse. Give it to the one you believe in most.</p>
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {squad.map((card, i) => (
          <li key={card.id}>
            <button
              type="button"
              onClick={() => {
                audio.playStampSlam(true);
                onChange({ ...run, captain: i });
              }}
              className="flex min-h-14 w-full flex-col justify-center rounded-lg border-[1.5px] border-[#1F2922]/55 bg-[#FCF8EE] px-3 py-2 text-left transition-colors hover:border-[#1F2922] hover:bg-[#FFF5D6] dark:border-[#39485A] dark:bg-[#1C2733] dark:hover:border-[#D9A744]"
            >
              <span className={`text-sm leading-tight font-semibold ${STRONG}`}>{card.name}</span>
              <span className={`text-xs ${BODY}`}>{POSITION_NAMES[card.position!]}</span>
            </button>
          </li>
        ))}
      </ul>
      <SeasonPitch run={run} player={player} className="mt-5 aspect-[1.45/1] sm:aspect-[2.1/1]" />
    </div>
  );
}

const TONE = { W: 'bg-[#2E5A3E] text-[#FFFFFF]', D: 'bg-[#E2B857] text-[#161F29]', L: 'bg-[#A03D2A] text-[#FFFFFF]' };

function Matches({ run, kind, onChange, onNext }: { run: SeasonRun; kind: SeasonKind; onChange: (run: SeasonRun) => void; onNext: () => void }) {
  const state = useMemo(() => playSeason(run), [run]);
  const reducedMotion = useReducedMotion();
  /** How many of the played matches are on show. The ones before the first plan run as soon as the captain is named. */
  const [shown, setShown] = useState(run.plans.length === 0 ? 0 : state.played.length);
  const isRunning = shown < state.played.length;

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setTimeout(() => {
      const outcome = outcomeOf(state.played[shown].match);
      if (outcome === 'W') audio.playBid(3);
      else if (outcome === 'L') audio.playPass();
      setShown((n) => n + 1);
    }, reducedMotion ? 0 : MATCH_MS);
    return () => window.clearTimeout(id);
  }, [isRunning, shown, state, reducedMotion]);

  const points = state.played.slice(0, shown).reduce((sum, p) => sum + { W: 3, D: 1, L: 0 }[outcomeOf(p.match)], 0);
  const isDone = state.stage === 'done' && !isRunning;
  const player = useSquadPlayer(useMemo(() => finalSquadOf(run), [run]));
  return (
    <div className={PAGE}>
      {isDone ? (
        <Final run={run} kind={kind} state={state} onNext={onNext} />
      ) : (
        <>
          <PageHead title={isRunning ? `Matchday ${shown + 1}` : state.stage === 'window' ? 'The transfer window' : 'A big match'}>
            <p className={`font-mono-tabular text-lg font-bold ${STRONG}`}>{points} points</p>
          </PageHead>
          <Strip played={state.played} shown={shown} />
          {isRunning ? (
            <Ticker match={state.played[Math.max(0, shown - 1)]} isFirst={shown === 0}>
              <AtlasButton variant="paper" size="sm" onClick={() => setShown(state.played.length)} aria-keyshortcuts="Space Enter"><FastForward className="h-4 w-4" /> Skip ahead</AtlasButton>
            </Ticker>
          ) : state.stage === 'window' ? (
            <Window run={run} onChange={onChange} />
          ) : (
            state.next && <PlanPick run={run} next={state.next} last={state.played.at(-1)} onPick={(plan) => onChange({ ...run, plans: [...run.plans, plan] })} />
          )}
          {isRunning ? <SeasonPitch run={run} player={player} className="mt-4 aspect-[1.45/1] sm:aspect-[2.3/1]" /> : <Table state={state} />}
        </>
      )}
    </div>
  );
}

/** Fourteen squares that fill up. The big matches have a ring. */
function Strip({ played, shown }: { played: Played[]; shown: number }) {
  return (
    <ol aria-label="Results" className="mt-4 grid grid-cols-7 gap-1.5 sm:grid-cols-14">
      {Array.from({ length: MATCHDAYS }, (_, i) => {
        const outcome = i < shown ? outcomeOf(played[i].match) : null;
        return (
          <li key={i} className={`relative flex h-9 items-center justify-center rounded-md font-mono-tabular text-sm font-bold ${outcome ? TONE[outcome] : 'border-[1.5px] border-dashed border-[#A69577] dark:border-[#39485A]'} ${BIG_MATCHES.includes(i) ? 'outline-2 outline-offset-1 outline-[#B07A12] dark:outline-[#E5B85B]' : ''}`}>
            {outcome ? <motion.span initial={{ scale: 1.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 20 }}>{outcome}</motion.span> : <span className="sr-only">to come</span>}
            {BIG_MATCHES.includes(i) && <span className="sr-only">, big match</span>}
          </li>
        );
      })}
    </ol>
  );
}

const scoreLine = ({ match, rival }: Played): string => {
  const isHome = match.homeId === YOU;
  return `${isHome ? 'You' : rival.name} ${match.score.join(' : ')} ${isHome ? rival.name : 'you'}`;
};

function Ticker({ match, isFirst, children }: { match: Played; isFirst: boolean; children: ReactNode }) {
  const goals = isFirst ? [] : match.match.goals;
  return (
    <section className="atlas-plate mt-4 flex min-h-56 flex-col rounded-xl p-5">
      <p role="status" className={`${HEADING} text-2xl sm:text-3xl`}>{isFirst ? 'Kick-off!' : scoreLine(match)}</p>
      <ul className={`mt-2 flex-1 space-y-0.5 text-sm ${BODY}`}>
        {goals.slice(0, 6).map((g, i) => (
          <li key={i} className={g.playerId === YOU ? `font-semibold ${STRONG}` : ''}><span className="font-mono-tabular">{g.minute}′</span> {g.scorer}</li>
        ))}
      </ul>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function PlanPick({ run, next: { rival, isHome }, last, onPick }: { run: SeasonRun; next: NonNullable<SeasonState['next']>; last?: Played; onPick: (plan: Plan) => void }) {
  const isLast = run.plans.length === BIG_MATCHES.length - 1;
  return (
    <section className="atlas-plate mt-4 rounded-xl p-5 sm:p-6">
      {last && <p className={`text-sm ${MUTED}`}>Last match: {scoreLine(last)}</p>}
      <h2 className={`${HEADING} mt-1 text-2xl`}>{isLast ? 'The last day: ' : ''}{rival.name}, {isHome ? 'at home' : 'away'}</h2>
      <p className={`mt-1 text-base ${BODY}`}>
        Your scouts: in {HABIT} of 10 matches they play <strong className={STRONG}>{PLAN_NAMES[rival.habit].toLowerCase()}</strong>. What is your plan?
      </p>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        {PLANS.map((plan, i) => (
          <button
            key={plan}
            type="button"
            aria-keyshortcuts={String(i + 1)}
            onClick={() => {
              audio.playGoingTap(3);
              onPick(plan);
            }}
            className="rounded-xl border-[1.5px] border-[#1F2922]/55 bg-[#FCF8EE] px-4 py-3 text-left transition-colors hover:border-[#1F2922] hover:bg-[#FFF5D6] dark:border-[#39485A] dark:bg-[#1C2733] dark:hover:border-[#D9A744]"
          >
            <span className={`block text-base font-bold ${STRONG}`}>{PLAN_NAMES[plan]}</span>
            <span className={`block text-sm ${BODY}`}>Beats {PLAN_NAMES[beats(plan)].toLowerCase()}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Window({ run, onChange }: { run: SeasonRun; onChange: (run: SeasonRun) => void }) {
  const [offer, setOffer] = useState<number | null>(null);
  const squad = squadOf(run);
  const offers = windowOffers(run);
  const goalsOf = (card: City) => playSeason(run).played.flatMap((p) => p.match.goals).filter((g) => g.playerId === YOU && g.scorer === card.name).length;
  const close = (deal: SeasonRun['deal']) => {
    audio.playStampSlam(deal !== false);
    onChange({ ...run, deal });
  };
  const wanted = offer === null ? null : offers[offer];
  return (
    <section className="atlas-plate mt-4 rounded-xl p-5 sm:p-6">
      <h2 className={`${HEADING} text-2xl`}>{wanted ? `Who makes room for ${wanted.name}?` : 'Halfway. One of these could be yours.'}</h2>
      {wanted === null ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {offers.map((card, i) => (
            <li key={card.id}>
              <button type="button" aria-keyshortcuts={String(i + 1)} onClick={() => { audio.playClick(); setOffer(i); }} className="block w-full rounded-xl text-left transition-transform hover:-translate-y-1">
                <LocationPostcard name={card.name} country={card.country} region={card.region} isoCode={card.isoCode} kind="footballer" aspectClass="aspect-[2.3/1] sm:aspect-[4/3]" showCaption={false} overlayTitle isSmall />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {squad.map((card, i) => card.position === wanted.position && i !== run.captain && (
            <li key={card.id}>
              <button type="button" onClick={() => close({ offer: offer!, out: i })} className="flex min-h-14 w-full flex-col justify-center rounded-lg border-[1.5px] border-[#1F2922]/55 bg-[#FCF8EE] px-3 py-2 text-left hover:border-[#1F2922] hover:bg-[#FFF5D6] dark:border-[#39485A] dark:bg-[#1C2733] dark:hover:border-[#D9A744]">
                <span className={`text-sm leading-tight font-semibold ${STRONG}`}>{card.name}</span>
                <span className={`text-xs ${BODY}`}>{card.position === 'DEF' ? card.clubs![0] : `${goalsOf(card)} ${goalsOf(card) === 1 ? 'goal' : 'goals'} so far`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-2.5">
        {wanted && <AtlasButton variant="paper" onClick={() => setOffer(null)}>Somebody else</AtlasButton>}
        <AtlasButton variant={wanted ? 'ghost' : 'paper'} onClick={() => close(false)}>Keep my squad</AtlasButton>
      </div>
      <p className={`mt-3 text-sm ${MUTED}`}>{MATCHDAYS - WINDOW_BEFORE} matches to go.</p>
    </section>
  );
}

function Table({ state: { table, rivals } }: { state: SeasonState }) {
  const { look } = useClub();
  const cell = 'px-1.5 py-2 text-right font-mono-tabular';
  return (
    <div className="atlas-plate mt-4 rounded-xl p-4 sm:p-5">
      <table className={`w-full text-left text-sm ${BODY}`}>
        <caption className="sr-only">Table</caption>
        <thead className="text-xs font-semibold atlas-rule-b">
          <tr><th scope="col" className="w-7 py-1.5"><span className="sr-only">Place</span></th><th scope="col" className="py-1.5">Club</th><th scope="col" className={cell}>W-D-L</th><th scope="col" className={`${cell} max-[380px]:hidden`}>Goals</th><th scope="col" className={cell}>Points</th></tr>
        </thead>
        <tbody>
          {table.map((row, i) => {
            const isMe = row.playerId === YOU;
            return (
              <tr key={row.playerId} className={`atlas-rule-b ${isMe ? 'bg-[#FFF0C2] dark:bg-[#33290F]' : ''} ${i === PROMOTED - 1 || i === table.length - RELEGATED - 1 ? 'border-b-2! border-dashed! border-[#8F7F63]!' : ''}`}>
                <td className="py-2 pl-1.5 font-mono-tabular">{i + 1}</td>
                <th scope="row" className={`max-w-40 truncate py-2 ${isMe ? `font-bold ${STRONG}` : 'font-medium'}`}>{isMe ? look.name || 'Your club' : rivals.find((r) => r.id === row.playerId)!.name}</th>
                <td className={cell}>{row.won}-{row.drawn}-{row.lost}</td>
                <td className={`${cell} max-[380px]:hidden`}>{row.scored}:{row.conceded}</td>
                <td className={`${cell} font-bold ${STRONG}`}>{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const SQUARE = { W: '🟩', D: '🟨', L: '🟥' };

function Final({ run, kind, state, onNext }: { run: SeasonRun; kind: SeasonKind; state: SeasonState; onNext: () => void }) {
  const club = useClub();
  const { row, place, nextDivision, report, scorers } = summaryOf(run, state)!;
  const key = keyOf(kind, run);
  const reward = useReward(key);
  const player = useSquadPlayer(useMemo(() => finalSquadOf(run), [run]));
  const [labels, setLabels] = useState({ share: 'Share', challenge: 'Challenge a friend' });
  /** The better the season, the more of the squad stay. New ones first, then those who scored most. */
  const [signed] = useState(() => {
    const many = place === 1 ? 5 : place <= PROMOTED ? 3 : place <= 6 ? 2 : 1;
    return [...scorers].sort((a, b) => Number(Boolean(club.cards[a.card.id])) - Number(Boolean(club.cards[b.card.id]))).slice(0, many).map((s) => s.card.id);
  });

  useEffect(() => {
    const isNew = creditClub({ type: 'season', kind, division: run.division, nextDivision, place, won: row.won, drawn: row.drawn, lost: row.lost, scored: row.scored, signed }, key);
    if (!isNew) return;
    countPlay(kind === 'daily' ? 'seasonDaily' : 'season', 'finish');
    if (place <= PROMOTED) audio.playVictory();
    else audio.playUnsold();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const isCareer = kind === 'career';
  const headline =
    row.won === MATCHDAYS ? '14 and 0. Perfect.'
    : kind === 'challenge' ? (row.points > run.target! ? `You did it: ${row.points} to ${run.target}.` : row.points === run.target ? `Level on ${row.points}.` : `${run.target! - row.points} points short.`)
    : place === 1 ? 'Champions!'
    : isCareer && nextDivision < run.division ? 'Going up!'
    : isCareer && nextDivision > run.division ? 'Down, but not out.'
    : `You finished ${ORDINAL[place]}.`;
  const squares = state.played.map((p) => SQUARE[outcomeOf(p.match)]).join('');
  const send = async (which: 'share' | 'challenge') => {
    const text =
      which === 'share'
        ? [`${kind === 'daily' ? `Daily Squadle Season · ${run.dayKey}` : `Squadle Season · ${DIVISIONS[run.division]}`}`, `${row.won}-${row.drawn}-${row.lost}, ${row.points} points, ${ORDINAL[place]}`, squares, `${window.location.origin}/football${kind === 'daily' ? '/season/daily' : ''}`].join('\n')
        : [`I got ${row.points} points with these lists. Can you do better?`, `${window.location.origin}/football/vs/${challengeCode(run, row.points)}`].join('\n');
    const outcome = await shareText(text);
    if (outcome === 'shared') return;
    const back = labels[which];
    setLabels((l) => ({ ...l, [which]: outcome === 'copied' ? 'Copied' : 'Could not share' }));
    window.setTimeout(() => setLabels((l) => ({ ...l, [which]: back })), 1800);
  };

  return (
    <>
      <p className={`text-sm font-semibold ${MUTED}`}>{titleOfSeason(kind, run)}</p>
      <h1 className={`${HEADING} mt-1 text-4xl sm:text-5xl`}>{headline}</h1>
      <p className={`mt-2 font-mono-tabular text-lg ${BODY}`}>{row.won}-{row.drawn}-{row.lost} · {row.points} points · {ORDINAL[place]}</p>
      <Strip played={state.played} shown={MATCHDAYS} />
      <div className="mt-5 flex flex-wrap gap-2.5">
        <AtlasButton size="lg" onClick={() => { onNext(); window.scrollTo({ top: 0 }); }} aria-keyshortcuts="Enter N">
          {isCareer ? <><RotateCcw className="h-4 w-4" /> {nextDivision === run.division ? 'Next season' : `On to the ${DIVISIONS[nextDivision]}`}</> : 'To your club'}
        </AtlasButton>
        <AtlasButton size="lg" variant="mustard" onClick={() => void send('share')}><Share2 className="h-4 w-4" /> <span aria-live="polite">{labels.share}</span></AtlasButton>
        {kind !== 'daily' && <AtlasButton size="lg" variant="paper" onClick={() => void send('challenge')}><Send className="h-4 w-4" /> <span aria-live="polite">{labels.challenge}</span></AtlasButton>}
      </div>
      {kind === 'daily' && <p className={`mt-3 text-sm ${BODY}`}>The next one comes in {hoursUntilNextDaily()}.</p>}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SeasonPitch run={run} player={player} revealed={ALL} className="aspect-[1.35/1] sm:aspect-[1.7/1]" />
          <p className={`mt-2 text-sm ${BODY}`}>
            Ratings {formatPoints(report.ratings)}, chemistry +{formatPoints(report.chemistry)}. Captain: {finalSquadOf(run)[run.captain!].name}.
          </p>
          <Table state={state} />
        </div>
        <div className="space-y-5 lg:col-span-5">
          <RewardCard reward={reward} signed={signed} />
          <section className="atlas-plate rounded-xl p-5">
            <h2 className={`${HEADING} text-xl`}>Your scorers</h2>
            <ul className={`mt-2 text-sm ${BODY}`}>
              {scorers.filter((s) => s.goals > 0).slice(0, 6).map(({ card, goals, assists }) => (
                <li key={card.id} className="flex justify-between gap-3 py-1.5 atlas-rule-b">
                  <span className={`font-semibold ${STRONG}`}>{card.name}</span>
                  <span className="font-mono-tabular">{goals} {goals === 1 ? 'goal' : 'goals'}{assists > 0 && `, ${assists} set up`}</span>
                </li>
              ))}
              {row.scored === 0 && <li>Nobody. Not once.</li>}
            </ul>
            <h3 className={`mt-4 text-sm font-semibold ${STRONG}`}>The big matches</h3>
            <ul className={`mt-1.5 space-y-1 text-sm ${BODY}`}>
              {BIG_MATCHES.map((day, i) => {
                const played = state.played[day];
                const [plan, theirs] = [run.plans[i], played.theirs!];
                const isGood = beats(plan) === theirs;
                return (
                  <li key={day}>
                    {scoreLine(played)}.{' '}
                    <span className={isGood ? GOOD : beats(theirs) === plan ? BAD : ''}>{PLAN_NAMES[plan]} against {PLAN_NAMES[theirs].toLowerCase()}{isGood ? ': the right plan' : beats(theirs) === plan ? ': the wrong one' : ''}.</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
const ALL: ReadonlySet<string> = { has: () => true } as unknown as ReadonlySet<string>;

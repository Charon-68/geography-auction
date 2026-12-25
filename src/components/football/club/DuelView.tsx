import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';
import { formatPoints } from '../../../engine/auction';
import { firstCard, isRightCall, nextRival } from '../../../engine/duel';
import type { City } from '../../../types/game';
import { creditClub, useClub, useReward } from '../../../utils/clubStore';
import { countPlay } from '../../../utils/notes';
import { fetchLocationPhoto } from '../../../utils/locationPhoto';
import { audio } from '../../../utils/sound';
import { AtlasButton } from '../../AtlasControls';
import { BODY, HEADING } from '../../DailyView';
import { LocationPostcard } from '../../LocationPostcard';
import { useCountUp } from '../../RevealCeremony';
import { BAD, GOOD, PAGE, PageHead, RewardCard, STRONG } from './parts';

/** From this many right answers on, the last footballer of the run joins the album. */
const SIGNS_FROM = 8;
const SHOW_MS = 1150;

interface Round {
  known: City;
  rival: City;
  streak: number;
  seen: string[];
  /** Null until the player has called it. */
  isRight: boolean | null;
}

function deal(known = firstCard(), streak = 0, seen: string[] = [known.id]): Round {
  const rival = nextRival(known, seen, streak);
  return { known, rival, streak, seen: [...seen, rival.id], isRight: null };
}

export function DuelView() {
  const club = useClub();
  const [bestBefore, setBestBefore] = useState(club.counts.duelBest ?? 0);
  const [game, setGame] = useState(() => crypto.randomUUID());
  const [round, setRound] = useState(deal);
  const reward = useReward(`duel:${game}`);
  const timer = useRef(0);
  const { known, rival, streak, isRight } = round;
  const isOver = isRight === false;
  const signed = isOver && streak >= SIGNS_FROM ? [known.id] : [];

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    void fetchLocationPhoto(rival.name, rival.country, 'footballer').then((photo) => photo && Object.assign(new Image(), { referrerPolicy: 'no-referrer', src: photo.url }));
  }, [rival]);

  const call = (what: 'higher' | 'lower') => {
    if (isRight !== null) return;
    const right = isRightCall(known, rival, what);
    if (streak === 0) countPlay('duel');
    setRound({ ...round, isRight: right, streak: streak + Number(right) });
    if (right) {
      audio.playTierReveal(rival.total);
      timer.current = window.setTimeout(() => setRound((r) => deal(r.rival, r.streak, r.seen)), SHOW_MS);
    } else {
      audio.playUnsold();
      creditClub({ type: 'duel', streak, signed: streak >= SIGNS_FROM ? [known.id] : [] }, `duel:${game}`);
    }
  };
  const again = () => {
    setBestBefore(Math.max(bestBefore, streak));
    setGame(crypto.randomUUID());
    setRound(deal());
  };

  return (
    <div className={PAGE}>
      <PageHead title="Higher or Lower">
        <p className={`font-mono-tabular text-lg font-bold ${STRONG}`} role="status">
          {streak} in a row<span className={`ml-3 text-sm font-semibold ${BODY}`}>Best {Math.max(bestBefore, streak)}</span>
        </p>
      </PageHead>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5">
        <Face card={known} isKnown />
        <Face key={rival.id} card={rival} isKnown={isRight !== null} isRight={isRight} />
      </div>
      <div className="mt-4">
        {isOver ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="atlas-plate flex flex-col justify-center rounded-xl p-5">
              <p className={`${HEADING} text-2xl`}>{streak > bestBefore && streak > 0 ? `A new best: ${streak}!` : streak === 0 ? 'Straight out. It happens.' : `${streak} right in a row.`}</p>
              <p className={`mt-1 text-sm ${BODY}`}>
                {rival.name} has {formatPoints(rival.total)}, {known.name} {formatPoints(known.total)}.{' '}
                {signed.length > 0 ? `${known.name} joins your album.` : `From ${SIGNS_FROM} in a row, somebody joins your album.`}
              </p>
              <AtlasButton size="lg" className="mt-4" onClick={again} aria-keyshortcuts="Enter N">
                <RotateCcw className="h-4 w-4" /> Again
              </AtlasButton>
            </div>
            <RewardCard reward={reward?.lines.length ? reward : null} signed={signed} />
          </div>
        ) : (
          <>
            <p className={`text-center text-base ${BODY}`}>
              Is <strong className={STRONG}>{rival.name}</strong> rated higher or lower than <strong className={STRONG}>{formatPoints(known.total)}</strong>?
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <AtlasButton size="lg" variant="forest" silent aria-disabled={isRight !== null} aria-keyshortcuts="ArrowUp" onClick={() => call('higher')} className="h-14! text-base!">
                <ArrowUp className="h-5 w-5" /> Higher
              </AtlasButton>
              <AtlasButton size="lg" variant="terracotta" silent aria-disabled={isRight !== null} aria-keyshortcuts="ArrowDown" onClick={() => call('lower')} className="h-14! text-base!">
                <ArrowDown className="h-5 w-5" /> Lower
              </AtlasButton>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Face({ card, isKnown, isRight = null }: { card: City; isKnown: boolean; isRight?: boolean | null }) {
  const score = useCountUp(card.total, 420, `${card.id}:${isKnown}`, false);
  return (
    <motion.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="relative">
      <LocationPostcard name={card.name} country={card.country} region={card.region} isoCode={card.isoCode} kind="footballer" aspectClass="aspect-[2/1] sm:aspect-[16/11]" showCaption={false} overlayTitle />
      <AnimatePresence>
        <motion.span
          key={String(isKnown)}
          initial={{ scale: isKnown && isRight !== null ? 1.6 : 1, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className={`absolute top-4 left-4 rounded-lg border-[1.5px] border-[#1F2922] bg-[#FAF4E6] px-3 py-1 font-mono-tabular text-2xl font-bold dark:border-[#0B1117] dark:bg-[#161F29] ${isRight === null ? STRONG : isRight ? GOOD : BAD}`}
        >
          {isKnown ? formatPoints(score) : '?'}
        </motion.span>
      </AnimatePresence>
    </motion.div>
  );
}

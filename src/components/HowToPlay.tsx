import { useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { DAILY_BUDGET, DAILY_LOTS, DAILY_PICKS } from '../engine/daily';
import { AtlasButton } from './AtlasControls';
import { Modal } from './Modal';

interface Guide {
  title: string;
  goal: string;
  steps: { title: string; text: string }[];
  tip: string;
}

const GUIDES = {
  auction: {
    title: 'The auction',
    goal: 'Collect the places with the highest total score.',
    steps: [
      { title: 'See the place', text: 'Its score out of 100 stays hidden until the end, so judge it from what you know.' },
      { title: 'Bid or pass', text: 'You have 10 seconds on your turn. Each bid must beat the last by at least $10.' },
      { title: 'Last one standing buys it', text: 'Once you pass, you are out for that place. The highest bidder pays and keeps it.' },
      { title: 'Fill every slot', text: 'Then all scores are revealed. The highest total wins.' },
    ],
    tip: 'Leftover cash is worth nothing. Watch your cash per slot, and spend it.',
  },
  hotPotato: {
    title: 'Hot Potato',
    goal: 'Dodge the worst places. The highest total score still wins.',
    steps: [
      { title: 'See the place', text: 'Every place comes from the weaker part of the atlas. Its score stays hidden until the end.' },
      { title: 'Push it or take it', text: 'You have 10 seconds. To push it to the next player, name at least $10 more than the last push.' },
      { title: 'The first to stop is stuck', text: 'They get the place and pay nothing. Everyone else pays their own last push.' },
      { title: 'Fill every slot', text: 'Everyone ends with the same number of places. Then all scores are revealed.' },
    ],
    tip: 'You must take some places anyway, so accept the decent ones and save your cash for the terrible ones. If you cannot afford the next push, the place is yours.',
  },
  daily: {
    title: 'Daily Meridian',
    goal: `Collect ${DAILY_PICKS} places with a higher total score than your three rivals.`,
    steps: [
      { title: 'See the place', text: 'Its score out of 100 stays hidden until the end, so judge it from what you know.' },
      { title: 'Set your maximum', text: 'Name the most you would pay, or pass. Your rivals do the same in secret.' },
      { title: 'The highest wins, for less', text: 'The winner pays $10 more than the next offer. Say $300 against $220 and you pay $230.' },
      { title: `Collect ${DAILY_PICKS} of ${DAILY_LOTS}`, text: 'Then all scores are revealed. The highest total wins.' },
    ],
    tip: `You start with $${DAILY_BUDGET.toLocaleString('en-US')} and leftover cash is worth nothing, so bid what a place is really worth to you.`,
  },
  mapple: {
    title: 'Mapple',
    goal: 'Know every country by its name, its place and its flag.',
    steps: [
      { title: 'Pick a game and a region', text: 'Name them all, find them on the map, or work with flags. Play the whole world or one continent. Pinch or scroll to zoom in on small countries.' },
      { title: 'Or a quick game', text: 'Neighbours, Odd one out and Order it: ten questions in two minutes, and a reason after every answer. In Order it, drag the card into a gap or tap the gap.' },
      { title: 'Beat the clock', text: 'Most right answers wins. With equal answers, the faster time is better.' },
      { title: 'One answer each', text: 'A wrong tap or a skip counts as a miss and shows you the right answer. A wrong spelling costs nothing, so try again.' },
      { title: 'Practise what you missed', text: 'After a game you can replay only those countries, without a clock.' },
    ],
    tip: 'Correct names count as soon as you type them. Short names such as UK, UAE and DRC work, and accents do not matter. Press Enter if you are unsure of the spelling.',
  },
  crew: {
    title: 'Crew',
    goal: 'Play the same three daily games as your friends, for a four-week season.',
    steps: [
      { title: 'Play today\u2019s three', text: 'A word game, a map game and a wildcard that changes every Monday. Each opens on its own site.' },
      { title: 'Paste your result', text: 'Tap the game\u2019s Share or Copy button, come back and press Paste. The board reads the game and the score. You can also type it.' },
      { title: 'Break the seals', text: 'You see your friends\u2019 scores for a game once you have posted yours, or when the day has closed.' },
      { title: 'Earn points', text: 'One for playing, one for every friend you beat, half for a tie. A failed puzzle still earns the point for playing.' },
      { title: 'Meet for a game night', text: 'Open a room from the board and play an auction, Hot Potato or a Mapple race together. The first match of the week counts double.' },
    ],
    tip: 'Tap a name in the table to see how that friend plays. Your best five days of the week count, so two days off cost nothing. Your first result stands, but you can undo a wrong paste for ten minutes.',
  },
} satisfies Record<string, Guide>;

export type GuideId = keyof typeof GUIDES;

/** The short guide to one game. The auction's full rules are in RulesModal. */
export function GuideModal({ guide, open, onClose }: { guide: GuideId; open: boolean; onClose: () => void }) {
  const { title, goal, steps, tip }: Guide = GUIDES[guide];
  return (
    <Modal open={open} onClose={onClose} label={`How to play: ${title}`} className="max-w-[34rem] p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{title}</h2>
        <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 px-0!">
          <X className="h-4 w-4" />
        </AtlasButton>
      </div>
      <p className="mt-1 text-base font-semibold text-[#2E5A3E] dark:text-[#6EC292]">{goal}</p>
      <ol className="mt-5 space-y-4">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-4">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#1F2922] bg-[#E2B857] font-mono-tabular text-sm font-bold text-[#161F29] dark:border-[#39485A] dark:bg-[#D9A744]"
            >
              {i + 1}
            </span>
            <div className="text-sm leading-relaxed text-[#434B3E] dark:text-[#B8B09E]">
              <strong className="block text-base text-[#1F2922] dark:text-[#EAE3D2]">{step.title}</strong>
              {step.text}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-5 flex gap-3 rounded-lg bg-[#FFF5D6] px-4 py-3 text-sm text-[#434B3E] dark:bg-[#2E2514] dark:text-[#EAE3D2]">
        <Lightbulb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        {tip}
      </p>
      <AtlasButton variant="forest" size="lg" className="mt-6 w-full" onClick={onClose}>
        Got it
      </AtlasButton>
    </Modal>
  );
}

/** The bulb button that opens a guide. */
export function HowToPlay({ guide, className = '' }: { guide: GuideId; className?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <AtlasButton variant="mustard" size="sm" className={className} aria-keyshortcuts="H" onClick={() => setIsOpen(true)}>
        <Lightbulb className="h-4 w-4" />
        <span>How to play</span>
      </AtlasButton>
      <GuideModal guide={guide} open={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}

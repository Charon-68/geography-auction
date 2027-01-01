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
    title: 'Auctionle',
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
    title: 'Daily Auctionle',
    goal: `Collect ${DAILY_PICKS} places with a higher total score than your three rivals.`,
    steps: [
      { title: 'See the place', text: 'Its score out of 100 stays hidden until the end, so judge it from what you know.' },
      { title: 'Set your maximum', text: 'Name the most you would pay, or pass. Your rivals do the same in secret.' },
      { title: 'The highest wins, for less', text: 'The winner pays $10 more than the next offer. Say $300 against $220 and you pay $230.' },
      { title: `Collect ${DAILY_PICKS} of ${DAILY_LOTS}`, text: 'Then all scores are revealed. The highest total wins.' },
    ],
    tip: `You start with $${DAILY_BUDGET.toLocaleString('en-US')} and leftover cash is worth nothing, so bid what a place is really worth to you.`,
  },
  club: {
    title: 'Your club',
    goal: 'Build a club that lasts: every game you finish makes it grow.',
    steps: [
      { title: 'Do the hat-trick', text: 'An auction, a mystery and a season, new every day and the same for everybody. All three bring a bonus.' },
      { title: 'Climb the divisions', text: 'In a season you draft eleven footballers from lists of three, name a captain and choose a plan for three big matches. The first three clubs go up, the last two go down.' },
      { title: 'Know the plans', text: 'All-out attack beats keep the ball, keep the ball beats counter-attack, and counter-attack beats all-out attack.' },
      { title: 'Fill the album', text: 'Whoever you sign stays there with their rating. What you learn there helps in the next auction. Clubs and countries are sets.' },
      { title: 'Take a day off', text: 'One missed day in seven does not break your streak.' },
    ],
    tip: 'Points raise your level, and levels bring crests, colours and pitches. None of it can be bought.',
  },
  squad: {
    title: 'Squadle',
    goal: 'Buy the squad with the highest score: good footballers, in the right positions, who know each other.',
    steps: [
      { title: 'See the footballer', text: 'You know the name, the position, the clubs and the country. The rating out of 100 stays hidden until the end.' },
      { title: 'Bid or pass', text: 'You have 10 seconds on your turn. Each bid must beat the last by at least $10, and the highest bidder signs the footballer.' },
      { title: 'Build a line-up', text: 'Every squad needs a goalkeeper and a shape. The best formation is chosen for you, but whoever plays out of position keeps only a part of their rating.' },
      { title: 'Look for links', text: 'Each footballer adds a point for every teammate from one of their clubs or their country, up to three. Gold lines on the pitch show the links.' },
      { title: 'Fill the squad', text: 'Then the ratings are revealed and the highest score wins. After that the squads play a cup, just for the glory.' },
    ],
    tip: 'There is about one goalkeeper for each of you, so somebody who waits too long ends up with a striker in goal. Leftover cash is worth nothing.',
  },
  squadPotato: {
    title: 'Hot Potato with footballers',
    goal: 'Dodge the lowest ratings. The best squad still wins.',
    steps: [
      { title: 'See the footballer', text: 'All of them come from the lower-rated part of the game. The rating stays hidden until the end.' },
      { title: 'Push or sign', text: 'You have 10 seconds. To push a footballer on to the next player, name at least $10 more than the last push.' },
      { title: 'The first to stop signs', text: 'They get the footballer and pay nothing. Everyone else pays their own last push.' },
      { title: 'Line them up', text: 'Positions and links count as always, so a modest goalkeeper can be just the one you need.' },
    ],
    tip: 'You must sign somebody in the end. Take the ones who fit your line-up, and save your cash for the ones who do not.',
  },
  squadDaily: {
    title: 'Daily Squadle',
    goal: `Collect ${DAILY_PICKS} footballers with a higher total rating than your three rivals.`,
    steps: [
      { title: 'See the footballer', text: 'The rating out of 100 stays hidden until the end, so judge it from what you know.' },
      { title: 'Set your maximum', text: 'Name the most you would pay, or pass. Your rivals do the same in secret.' },
      { title: 'The highest wins, for less', text: 'The winner pays $10 more than the next offer. Say $300 against $220 and you pay $230.' },
      { title: `Collect ${DAILY_PICKS} of ${DAILY_LOTS}`, text: 'Then all ratings are revealed. Positions and links do not count here.' },
    ],
    tip: 'Everybody gets the same twelve each day. Your streak is kept in this browser.',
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
      { title: 'Challenge a friend', text: 'Send your finished game as a link. They get the same questions, one try, and a place in your table.' },
    ],
    tip: 'Correct names count as soon as you type them. Short names such as UK, UAE and DRC work, and accents do not matter. Press Enter if you are unsure of the spelling.',
  },
  crew: {
    title: 'Crew',
    goal: 'Play the same three daily games as your friends. Most points after four weeks wins the season.',
    steps: [
      { title: 'Play today\u2019s three', text: 'A word game, a map game and a wildcard. Most open on their own site.' },
      { title: 'Post your result', text: 'Tap Share or Copy in the game, come back and press Paste my result. Or type your score. The first one stands, and a mistake can be undone for ten minutes.' },
      { title: 'Earn points', text: 'One for playing, one for every friend you beat, half for a tie. A failed puzzle still earns the point for playing. Everybody sees every score at once.' },
      { title: 'Win the race', text: 'Your best five days of the week count, so two days off cost nothing. You can still post yesterday\u2019s games until that day closes. Last week\u2019s winner wears the crown.' },
      { title: 'Pick a wildcard', text: 'It changes every Monday. You take turns choosing it, in the order you joined.' },
      { title: 'Meet for a game night', text: 'Play an auction, Hot Potato or a Mapple race together. The first match of the week counts double.' },
      { title: 'This or that', text: 'Tap the place you would rather visit. After thirty taps, a game night can score places by what your crew likes.' },
    ],
    tip: 'Tap a result to stamp it. Tap a friend to see their streak, their averages and who beats whom.',
  },
  hangout: {
    title: 'Hangout',
    goal: 'A room for your voice call. Everybody sees what has been played today, and the whole call plays the same thing at once.',
    steps: [
      { title: 'Bring your friends', text: 'Press Invite and drop the link in the chat of your call. The room stays, so the same link works tomorrow.' },
      { title: 'Play and mark', text: 'Tap a game to open it in a new tab. When you come back, press Played. Everybody sees it at once, and you can take it back.' },
      { title: 'Add your result', text: 'Copy the result in the game and press Paste, or type it next to the game. The best result wears the crown.' },
      { title: 'Race', text: 'Press the stopwatch next to a game, or pick one at the top. Everybody gets the same countdown. Guess who will be done first, then press I\u2019m done.' },
      { title: 'Spin', text: 'Nobody can decide? The wheel picks the game, or the friend who has to. It stops in the same place for everybody.' },
      { title: 'Fill the bingo card', text: 'Nine games a day. A square is full once two of you have played it.' },
      { title: 'Points', text: 'One for every game you play, one for every friend whose result you beat, half for a tie, and one for a right guess in a race.' },
    ],
    tip: 'Tap the hand next to a game to say that you want to play it. Wanted games are suggested first.',
  },
  tiers: {
    title: 'Tier list',
    goal: 'Put the daily games in your own order. The start screen follows it, and so do your hangouts.',
    steps: [
      { title: 'Drag', text: 'Take a game to another place or another tier. On a phone, hold it for a moment first.' },
      { title: 'Or tap', text: 'Tap a game, then choose its tier or move it a place at a time. With a keyboard, press Enter on a game and use the arrow keys.' },
      { title: 'Show it', text: 'Copy as picture puts your list on the clipboard. Paste it into your chat and let them argue.' },
    ],
    tip: 'Start over brings the first order back, and Undo brings yours back.',
  },
} satisfies Record<string, Guide>;

export type GuideId = keyof typeof GUIDES;

export const titleOfGuide = (guide: GuideId): string => GUIDES[guide].title;

/** The game in a few numbered steps. */
export function GuideSteps({ guide }: { guide: GuideId }) {
  const { goal, steps, tip }: Guide = GUIDES[guide];
  return (
    <>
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
    </>
  );
}

/** The guide to one game. The auction's own goes on with the full rules, in RulesModal. */
export function GuideModal({ guide, open, onClose }: { guide: GuideId; open: boolean; onClose: () => void }) {
  const title = titleOfGuide(guide);
  return (
    <Modal open={open} onClose={onClose} label={`How to play: ${title}`} className="max-w-[34rem] p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{title}</h2>
        <AtlasButton variant="ghost" size="sm" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 px-0!">
          <X className="h-4 w-4" />
        </AtlasButton>
      </div>
      <GuideSteps guide={guide} />
      <AtlasButton variant="forest" size="lg" className="mt-6 w-full" onClick={onClose}>
        Got it
      </AtlasButton>
    </Modal>
  );
}

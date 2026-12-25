import type { ReactNode } from 'react';
import { BRIEF_IDS, COMMISSIONS } from '../../engine/commissions';
import { LINK_POINTS, MAX_LINKS } from '../../engine/football';
import { formatPoints } from '../../engine/auction';
import { FOOTBALLERS } from '../../data/footballers';
import { FOOTBALL_FACTORS } from '../../types/game';

const STRONG = 'text-[#1F2922] dark:text-[#EAE3D2]';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pt-5 atlas-rule-t first:border-t-0 first:pt-0">
      <h3 className={`mb-2.5 font-display text-base font-bold ${STRONG}`}>{title}</h3>
      {children}
    </section>
  );
}

const LIST = 'list-disc space-y-2 pl-5 marker:text-[#A03D2A] dark:marker:text-[#D9A744]';

/** All the rules of the football auction. */
export function SquadleRules() {
  return (
    <div className="mt-4 space-y-6 text-sm leading-relaxed text-[#434B3E] dark:text-[#B8B09E]">
      <Section title="The auction">
        <ul className={LIST}>
          <li>Choose five, seven or eleven a side, and whom to deal from: all {FOOTBALLERS.length} footballers, the modern ones or the legends.</li>
          <li>Everybody has the same cash. Bids start at $10 and go up by $10 or more. If your 10 seconds run out, you pass.</li>
          <li>The deck has as many footballers of each position as the squads at the table need, and one goalkeeper for each of you.</li>
          <li>If all pass, a replacement comes, for a position somebody still needs. After ten in a row, the missing footballers are free.</li>
          <li>The last player with open places fills them for $0, from the lower-rated half of each position.</li>
          <li>In Pass & Play the computer can play any seat but one. It guesses ratings as you do, and never sees them.</li>
        </ul>
      </Section>
      <Section title="The score">
        <ul className={LIST}>
          <li>
            <strong className={STRONG}>Ratings:</strong> the ten factors below, 10 points each. They compare footballers with others in the same position, and they are the opinion of this game.
          </li>
          <li>
            <strong className={STRONG}>Positions:</strong> your squad lines up in its best formation by itself. One line away from home a footballer is worth 85%, two lines 65%, and an outfield player in goal, or a goalkeeper out of it, 35%.
            Some are at home in two positions.
          </li>
          <li>
            <strong className={STRONG}>Chemistry:</strong> +{formatPoints(LINK_POINTS)} for each teammate from the same country or one of the same clubs, up to +{formatPoints(LINK_POINTS * MAX_LINKS)} a footballer. The clubs are those they are known for, not only the latest.
          </li>
          <li>The highest score wins. Leftover cash is worth nothing, but with equal scores whoever spent less is first.</li>
        </ul>
      </Section>
      <Section title="The ten factors">
        <ol className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
          {FOOTBALL_FACTORS.map((f, i) => (
            <li key={f.key} className="py-1.5 atlas-rule-b">{i + 1}. {f.label}</li>
          ))}
        </ol>
      </Section>
      <Section title="Briefs">
        <p>In Classic all ten factors count. The other briefs count three, scaled to the same 100.</p>
        <ul className="mt-2.5 space-y-1">
          {BRIEF_IDS.filter((id) => id !== 'classic').map((id) => (
            <li key={id}>
              <strong className={STRONG}>{COMMISSIONS[id].label}:</strong> {COMMISSIONS[id].factors.map((f) => f.shortLabel).join(', ')}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Hot Potato">
        <p>
          The other way round: lower-rated footballers only, and you pay to push them on. The first to stop signs the footballer for nothing, and everyone else pays their own last push. The best squad still wins.
        </p>
      </Section>
      <Section title="The Squadle Cup">
        <p>
          After the results the squads meet: everybody plays everybody once, and the best two play the final. Forwards and midfielders score, goalkeepers and defenders stop them, and luck has its say. It changes nothing about who won the auction.
        </p>
      </Section>
      <Section title="Online">
        <p>
          The host can switch on sealed lots, where everyone names one secret maximum, and field notes, where each player privately sees one factor of every footballer. Squadle matches are saved to your history but stay out of the leaderboard.
        </p>
      </Section>
    </div>
  );
}

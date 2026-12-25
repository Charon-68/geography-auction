import { useState } from 'react';
import { formatPoints } from '../../engine/auction';
import { linkBetween, reportFor, type SquadReport } from '../../engine/football';
import type { City, PlayerStanding } from '../../types/game';
import { audio } from '../../utils/sound';
import { BODY, HEADING, MUTED } from '../DailyView';
import { Pitch } from './Pitch';

/** Every club and country that ties at least two of these players together, the largest group first. */
function groupsOf(cards: City[]): { name: string; members: string[] }[] {
  const names = new Set(cards.flatMap((card) => [...(card.clubs ?? []), card.country]));
  return [...names]
    .map((name) => ({ name, members: cards.filter((card) => card.country === name || card.clubs?.includes(name)).map((card) => card.name) }))
    .filter(({ members }) => members.length > 1)
    .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
}

/** The squads as they line up, and how each score came about. Takes the place of the map. */
export function TeamSheets({ standings, size, turf }: { standings: PlayerStanding[]; size: number; turf?: string }) {
  const [shownId, setShownId] = useState(standings[0]?.player.id);
  const shown = standings.find((s) => s.player.id === shownId) ?? standings[0];
  const cards = shown?.player.cities.map((c) => c.city) ?? [];
  const report = shown && reportFor(cards, size);
  if (!shown || !report) return null;
  const lonely = report.spots.filter((s) => !cards.some((other) => other !== s.card && linkBetween(s.card, other)));
  const misplaced = report.spots.filter((s) => s.fit < 1);
  const groups = groupsOf(cards);

  return (
    <section className="mt-8" aria-labelledby="team-sheets">
      <h2 id="team-sheets" className={`${HEADING} text-2xl`}>Team sheets</h2>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {standings.map(({ player }) => (
          <button
            key={player.id}
            type="button"
            aria-pressed={player === shown.player}
            onClick={() => {
              audio.playClick();
              setShownId(player.id);
            }}
            className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors ${
              player === shown.player
                ? 'border-[#1F2922] bg-[#E8DCC2] text-[#1F2922] dark:border-[#D9A744] dark:bg-[#1C2733] dark:text-[#EAE3D2]'
                : `border-[#CBBBA0] dark:border-[#263240] ${BODY}`
            }`}
          >
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: player.color }} />
            {player.name}
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="sm:hidden">
            <Pitch turf={turf} player={shown.player} size={size} revealed={ALL} className="aspect-[1.35/1]" />
          </div>
          <Pitch turf={turf} player={shown.player} size={size} revealed={ALL} isLarge className="aspect-[1.75/1] shadow-[4px_5px_0_rgba(31,41,34,0.12)] max-sm:hidden dark:shadow-[4px_5px_0_rgba(0,0,0,0.48)]" />
        </div>
        <div className="atlas-plate rounded-xl p-5 lg:col-span-4">
          <Sum report={report} />
          <h3 className="mt-5 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">Chemistry</h3>
          {groups.length > 0 ? (
            <ul className={`mt-1.5 space-y-1.5 text-sm ${BODY}`}>
              {groups.slice(0, 6).map(({ name, members }) => (
                <li key={name}>
                  <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{name}:</strong> {members.join(', ')}
                </li>
              ))}
              {groups.length > 6 && <li className={MUTED}>and {groups.length - 6} more</li>}
            </ul>
          ) : (
            <p className={`mt-1.5 text-sm ${BODY}`}>No two of them share a club or a country.</p>
          )}
          {groups.length > 0 && lonely.length > 0 && <p className={`mt-3 text-sm ${BODY}`}>Without a link: {lonely.map((s) => s.card.name).join(', ')}.</p>}
          {misplaced.length > 0 && <p className={`mt-3 text-sm ${BODY}`}>Out of position: {misplaced.map((s) => `${s.card.name} (${Math.round(s.fit * 100)}%)`).join(', ')}.</p>}
        </div>
      </div>
    </section>
  );
}

/** At the results nothing is sealed any more. */
const ALL: ReadonlySet<string> = { has: () => true } as unknown as ReadonlySet<string>;

function Sum({ report }: { report: SquadReport }) {
  const rows = [
    { label: 'Ratings', value: formatPoints(report.ratings) },
    { label: 'Out of position', value: report.misfit > 0 ? `−${formatPoints(report.misfit)}` : '0' },
    { label: 'Chemistry', value: `+${formatPoints(report.chemistry)}` },
  ];
  return (
    <dl>
      <div className="flex items-baseline justify-between gap-3 pb-2 atlas-rule-b">
        <dt className={`${HEADING} text-xl`}>{report.formation}</dt>
        <dd className="font-mono-tabular text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{formatPoints(report.total)}</dd>
      </div>
      {rows.map(({ label, value }) => (
        <div key={label} className={`flex items-baseline justify-between gap-3 py-1.5 text-sm atlas-rule-b ${BODY}`}>
          <dt>{label}</dt>
          <dd className="font-mono-tabular font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

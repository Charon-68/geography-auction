import { useEffect, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import type { CrewView } from '../../engine/crew';
import type { Season } from '../../engine/crewHistory';
import { drawSeason, type SeasonPicture } from '../../utils/seasonPicture';
import { sharePicture } from '../../utils/share';
import { AtlasButton } from '../AtlasControls';
import { formatDay } from '../DailyView';
import { colorOf, nameOf, NoteLine } from './CrewParts';
import { listOf } from './useCrew';

export const lastDayOf = (monday: string) => formatDay(new Date(Date.parse(monday) + 6 * 86_400_000).toISOString());

/** Friends see it elsewhere, so nobody is "You" on it. */
function pictureOf(crew: CrewView, { number, weeks, rows, recap: { bestDay, streak, rivals, stamps } }: Season, isRunning: boolean): SeasonPicture {
  const name = (uid: string) => nameOf(crew, uid, '');
  const names = (uids: string[]) => (uids.length > 2 ? `${uids.length} friends` : listOf(uids.map(name)));
  return {
    title: crew.name,
    subtitle: `Season ${number}, ${isRunning ? 'so far' : `${formatDay(weeks[0])} to ${lastDayOf(weeks.at(-1)!)}`}`,
    rows: rows.map((r) => ({ name: name(r.uid), place: r.place, points: r.points, color: colorOf(crew, r.uid) })),
    facts: [
      ...(bestDay ? [{ piece: 'balloon' as const, label: 'Best day', value: name(bestDay.uid), extra: `${bestDay.points} points, ${new Date(bestDay.dayKey).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` }] : []),
      ...(streak ? [{ piece: 'volcano' as const, label: 'Longest streak', value: names(streak.uids), extra: `${streak.days} days in a row` }] : []),
      ...(rivals ? [{ piece: 'compass' as const, label: 'Closest rivals', value: listOf(rivals.map((r) => name(r.uid))), extra: `${rivals[0].won} to ${rivals[1].won}` }] : []),
      ...(stamps ? [{ piece: 'stamp' as const, label: 'Most stamps', value: names(stamps.uids), extra: `${stamps.count} from friends` }] : []),
    ],
    address: `${window.location.host}/crew`,
  };
}

/** A season as a picture, ready to send. */
export function SeasonCard({ crew, season, isRunning }: { crew: CrewView; season: Season; isRunning: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const picture = pictureOf(crew, season, isRunning);

  // The file is made before anybody asks for it, because Safari allows no waiting between the tap and the share sheet.
  useEffect(() => {
    let isCurrent = true;
    setFile(null);
    setIsSaved(false);
    void drawSeason(canvas.current!, picture).then(() => {
      if (isCurrent) canvas.current?.toBlob((blob) => isCurrent && blob && setFile(new File([blob], `${crew.name} season ${season.number}.png`, { type: 'image/png' })));
    });
    return () => {
      isCurrent = false;
    };
  }, [JSON.stringify(picture)]); // eslint-disable-line react-hooks/exhaustive-deps

  const told = [
    `${picture.title}. ${picture.subtitle}.`,
    ...picture.rows.map((r) => `${r.place}. ${r.name}, ${r.points} points.`),
    ...picture.facts.map((f) => `${f.label}: ${f.value}, ${f.extra}.`),
  ].join(' ');
  return (
    <div className="mx-auto w-full max-w-sm">
      <canvas ref={canvas} width={1080} height={1350} role="img" aria-label={told} className="block h-auto w-full rounded-sm shadow-[3px_4px_0_var(--atlas-shadow-strong)]" />
      <AtlasButton variant="mustard" className="mt-3 w-full" disabled={!file} onClick={async () => setIsSaved((await sharePicture(file!)) === 'saved')}>
        <Share2 className="h-4 w-4" />
        Share the picture
      </AtlasButton>
      <NoteLine note={isSaved ? { text: 'Saved with your downloads.', isGood: true } : null} className="mt-2 text-center" />
    </div>
  );
}

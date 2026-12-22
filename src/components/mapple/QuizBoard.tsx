import { useEffect, useState } from 'react';
import { formatClock, type QuizScore } from '../../engine/mapple';
import { loadQuizBoard } from '../../services/mapple';
import { BODY, HEADING, MUTED } from '../DailyView';

/** The top scores of one board. `mine` is the player's own entry; a new one loads the list again. */
export function QuizBoard({ board, mine }: { board: string; mine?: QuizScore }) {
  const [loaded, setLoaded] = useState<{ board: string; items: QuizScore[] | null } | null>(null);
  useEffect(() => {
    let active = true;
    void loadQuizBoard(board).then((items) => {
      if (active) setLoaded({ board, items });
    });
    return () => {
      active = false;
    };
  }, [board, mine]);

  const items = loaded?.board === board ? loaded.items : undefined;
  return (
    <div>
      <h2 className={`${HEADING} text-xl`}>Leaderboard</h2>
      {items?.length ? (
        <ol className="mt-2">
          {items.map((row, i) => {
            const isMine = mine && row.displayName === mine.displayName && row.score === mine.score && row.timeMs === mine.timeMs;
            return (
              <li
                key={i}
                className={`flex items-baseline gap-3 py-2 text-sm atlas-rule-b last:border-b-0 ${isMine ? 'rounded-md bg-[#FFF5D6] px-2 dark:bg-[#2E2514]' : ''}`}
              >
                <span className={`w-5 font-mono-tabular ${MUTED}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold text-[#1F2922] dark:text-[#EAE3D2]">{row.displayName}</span>
                <span className={`font-mono-tabular text-xs ${MUTED}`}>{formatClock(row.timeMs)}</span>
                <span className="font-mono-tabular font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  {row.score}/{row.total}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={`mt-2 text-sm ${BODY}`}>
          {items === undefined ? 'Loading scores…' : items === null ? 'Could not load the leaderboard right now.' : 'No scores yet. Yours can be the first.'}
        </p>
      )}
    </div>
  );
}

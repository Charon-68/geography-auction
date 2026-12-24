import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { useAuth } from '../contexts/AuthContext';
import { loadNotes, type NotesAnswer } from '../services/notes';
import { COUNTED, GAMES_COUNTED, type Counted, type CrashNote, type DayCounts, type PlayStep } from '../types/notes';
import { AtlasButton } from './AtlasControls';
import { BODY, formatDay, HEADING, MUTED } from './DailyView';

/** What gets played and what breaks, for the owner. It has an address, and no button leads to it. */
export function NotesView({ onOpenCloud }: { onOpenCloud: () => void }) {
  const { user, authReady } = useAuth();
  return (
    <section className="mx-auto max-w-[1160px] px-4 py-5 sm:px-6 sm:py-8 lg:px-10">
      <h1 className={`${HEADING} text-4xl sm:text-5xl`}>Notes</h1>
      {user ? (
        <OwnersNotes key={user.uid} user={user} />
      ) : (
        <div className={`mt-4 ${BODY}`}>
          <p>This page is private.</p>
          {authReady && <AtlasButton variant="ocean" className="mt-4" onClick={onOpenCloud}>Sign in</AtlasButton>}
        </div>
      )}
    </section>
  );
}

function OwnersNotes({ user }: { user: User }) {
  const [answer, setAnswer] = useState<NotesAnswer | null>(null);
  const read = (forget?: string) => void loadNotes(user, forget).then(setAnswer);
  useEffect(() => read(), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!answer) return <p role="status" className={`atlas-late mt-4 ${BODY}`}>Reading the notes…</p>;
  if ('code' in answer) {
    return (
      <div className={`mt-4 max-w-prose ${BODY}`}>
        <p>{answer.message}</p>
        {answer.code === 'NOT_THE_OWNER' && (
          <p className="mt-3">
            Is Meridian yours? Add <strong className="font-mono-tabular">OWNER_UID</strong> to its environment on Render, with this value:{' '}
            <strong className="font-mono-tabular break-all select-all">{user.uid}</strong>
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <PlayedTable days={answer.days} />
      <section className="atlas-plate rounded-xl p-5 sm:p-6 lg:col-span-5">
        <h2 className={`${HEADING} text-xl`}>What broke</h2>
        {answer.crashes.length === 0 && <p className={`mt-3 text-sm ${BODY}`}>Nothing.</p>}
        <ul className="mt-3">
          {answer.crashes.map((note) => <Crash key={note.id} note={note} onForget={() => read(note.id)} />)}
        </ul>
      </section>
    </div>
  );
}

function PlayedTable({ days }: { days: DayCounts[] }) {
  const of = (day: DayCounts, game: Counted, step: PlayStep = 'start') => day.counts[`${game}.${step}`] ?? 0;
  const rows = (Object.keys(COUNTED) as Counted[])
    .map((game) => {
      const perDay = days.map((day) => of(day, game));
      return { game, perDay, started: perDay.reduce((a, b) => a + b, 0), finished: days.reduce((sum, day) => sum + of(day, game, 'finish'), 0) };
    })
    .filter((row) => row.started > 0)
    .sort((a, b) => b.started - a.started);
  const [first, last] = [days[0], days.at(-1)!];
  const NUMBER = 'py-2.5 pl-3 text-right font-mono-tabular text-sm font-semibold';
  return (
    <section className="atlas-plate rounded-xl p-5 sm:p-6 lg:col-span-7">
      <h2 className={`${HEADING} text-xl`}>What gets played</h2>
      <p className={`mt-1 text-sm ${MUTED}`}>
        {formatDay(first.dayKey)} to {formatDay(last.dayKey)}, by day
      </p>
      {rows.length === 0 ? (
        <p className={`mt-3 text-sm ${BODY}`}>Nothing yet.</p>
      ) : (
        <table className="mt-3 w-full">
          <thead>
            <tr className={`text-right text-xs font-medium ${MUTED}`}>
              <th scope="col" className="text-left font-medium">Game</th>
              <th scope="col" className="pl-3 font-medium">Started</th>
              <th scope="col" className="pl-3 font-medium">Left</th>
              <th scope="col" className="hidden sm:table-cell"><span className="sr-only">By day</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ game, perDay, started, finished }) => {
              const top = Math.max(...perDay); // every row has its own scale: they are read one at a time
              return (
                <tr key={game} className="atlas-rule-t">
                  <th scope="row" className="py-2.5 text-left text-sm font-semibold">{COUNTED[game]}</th>
                  <td className={NUMBER}>{started}</td>
                  <td className={NUMBER}>{GAMES_COUNTED.includes(game) ? Math.max(0, started - finished) : ''}</td>
                  <td className="hidden w-44 pl-5 sm:table-cell">
                    <span className="flex h-7 items-end gap-0.5">
                      {perDay.map((n, i) => (
                        <span key={days[i].dayKey} title={`${formatDay(days[i].dayKey)}: ${n}`} className="flex h-full flex-1 items-end">
                          <span
                            className={`w-full ${n > 0 ? 'rounded-t-[3px] bg-[#2E5A3E] dark:bg-[#4E9A6E]' : 'bg-[var(--atlas-track)]'}`}
                            style={{ height: n > 0 ? `${Math.max(12, (n / top) * 100)}%` : 2 }}
                          />
                        </span>
                      ))}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Crash({ note, onForget }: { note: CrashNote; onForget: () => void }) {
  return (
    <li className="py-3.5 atlas-rule-t">
      <p className="text-sm font-semibold break-words">{note.message}</p>
      <p className={`mt-1 text-xs ${MUTED}`}>
        {note.times === 1 ? 'Once' : `${note.times} times`}, on {note.page}, {note.browser}, last on {formatDay(new Date(note.lastAt).toISOString().slice(0, 10))}
      </p>
      <div className="mt-2 flex items-start justify-between gap-3">
        <details className="min-w-0 flex-1 text-xs">
          <summary className={`cursor-pointer py-1 font-semibold ${BODY}`}>Where in the code</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all">{note.stack || 'Not known.'}</pre>
        </details>
        <AtlasButton variant="paper" size="sm" onClick={onForget}>Fixed</AtlasButton>
      </div>
    </li>
  );
}

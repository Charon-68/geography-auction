import { ArrowUpRight } from 'lucide-react';
import { GAME_IDS, gameInfo, isOwnGame, type CrewView, type GameId } from '../../engine/crew';
import type { PieceName } from '../../tabletop/pieces';
import type { Look } from '../../tabletop/scene';
import type { RoomSettings } from '../../types/multiplayer';
import { Logo } from '../DailyGames';
import { BODY, formatDay, HEADING, MUTED } from '../DailyView';
import { PieceArt } from '../Tabletop';
import { nameOf, nightLine, NoteLine, STRONG, Token } from './CrewParts';
import type { Note } from './useCrew';

const NIGHT_GAMES: { name: string; piece: PieceName; tile: string; settings: Partial<RoomSettings> }[] = [
  { name: 'Auctionle', piece: 'gavel', tile: 'bg-[#EFCFC4] dark:bg-[#33292F]', settings: { hotPotato: false } },
  { name: 'Hot Potato', piece: 'potato', tile: 'bg-[#EBCB85] dark:bg-[#322D25]', settings: { hotPotato: true } },
  { name: 'Squadle', piece: 'football', tile: 'bg-[#C5DCE4] dark:bg-[#22303A]', settings: { mode: 'footballers', citiesPerPlayer: 5, hotPotato: false } },
  { name: 'Mapple race', piece: 'globe', tile: 'bg-[#C9D8BB] dark:bg-[#22302B]', settings: { quiz: { mode: 'find', region: 'world' } } },
];

interface GameNightProps {
  crew: CrewView;
  me: string;
  look: Look;
  isOpening: boolean;
  error: string | null;
  onStart: (settings: Partial<RoomSettings>) => void;
}

/** One tap opens a room for the crew. */
export function GameNight({ crew, me, look, isOpening, error, onStart }: GameNightProps) {
  const { nights } = crew.week;
  return (
    <section className="atlas-plate rounded-xl px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`${HEADING} text-xl`}>Game night</h2>
        {nights.length === 0 && <span className={`text-sm ${MUTED}`}>double points, once a week</span>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 pb-1 min-[420px]:grid-cols-4">
        {NIGHT_GAMES.map(({ name, piece, tile, settings }) => (
          <button key={name} type="button" disabled={isOpening} onClick={() => onStart(settings)} aria-label={`Open a room for ${name}`} className={`atlas-tile group flex flex-col items-center rounded-xl px-1 pt-1 pb-2 disabled:opacity-60 ${tile}`}>
            <PieceArt piece={piece} look={look} className="h-[4.25rem] w-[4.25rem] transition-transform duration-200 group-hover:scale-105" />
            <span className={`text-sm leading-tight ${STRONG}`}>{name}</span>
          </button>
        ))}
      </div>
      {nights.length > 0 && (
        <ul className={`mt-3 text-sm ${BODY}`}>
          {nights.map((night, i) => (
            <li key={night.at}>{nightLine(crew, night, me)}{i === 0 ? ', and it counts double.' : ', for fun.'}</li>
          ))}
        </ul>
      )}
      <p role="status" className={`text-sm font-semibold ${isOpening || error ? 'mt-3' : ''} ${error && !isOpening ? 'text-[#A03D2A] dark:text-[#E5836B]' : BODY}`}>
        {isOpening ? 'Opening the room…' : error}
      </p>
    </section>
  );
}

interface NextWeekProps {
  crew: CrewView;
  me: string;
  isBusy: boolean;
  note: Note | null;
  onChoose: (game: GameId) => void;
}

/** Next week's three games. Whose turn it is gets every wildcard to pick from. */
export function NextWeek({ crew, me, isBusy, note, onChoose }: NextWeekProps) {
  const { week, games, pickerUid } = crew.next;
  const wild = games[2];
  const { name, about, url } = gameInfo(wild);
  const isMine = pickerUid === me;
  return (
    <section className="atlas-plate rounded-xl px-4 py-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`${HEADING} text-xl`}>Next week</h2>
        <span className={`text-sm ${MUTED}`}>from {formatDay(week)}</span>
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {games.map((game) => (
          <li key={game} className="flex flex-col items-center gap-1.5 text-center">
            <Logo game={game} />
            <span className={`text-xs leading-tight ${STRONG}`}>{gameInfo(game).name}</span>
          </li>
        ))}
      </ul>
      {isMine ? (
        <>
          <h3 className={`mt-4 ${HEADING} text-lg`}>You pick the wildcard</h3>
          <ul className="mt-2 grid grid-cols-4 gap-1 rounded-lg border-[1.5px] border-[#CBBBA0] p-1.5 sm:grid-cols-5 dark:border-[#263240]">
            {GAME_IDS.filter((game) => gameInfo(game).slot === 'wild').map((game) => (
              <li key={game}>
                <button
                  type="button"
                  aria-pressed={game === wild}
                  aria-label={`Choose ${gameInfo(game).name}`}
                  title={gameInfo(game).about}
                  disabled={isBusy}
                  onClick={() => onChoose(game)}
                  className={`group flex h-full w-full flex-col items-center gap-1 rounded-lg px-0.5 py-2 text-center transition-colors ${game === wild ? 'bg-[#E2B857]/45 dark:bg-[#D9A744]/25' : 'hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]'}`}
                >
                  <Logo game={game} className="h-10 w-10" />
                  <span className={`text-[0.6875rem] leading-tight ${STRONG}`}>{gameInfo(game).name}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className={`mt-2.5 text-sm ${BODY}`}>
            {about}.{' '}
            {!isOwnGame(wild) && (
              <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Try ${name}, opens in a new tab`} className={`inline-flex items-center gap-0.5 underline decoration-[#BFA988] underline-offset-3 dark:decoration-[#39485A] ${STRONG}`}>
                Try {name}
                <ArrowUpRight className="h-4 w-4" />
              </a>
            )}
          </p>
          <NoteLine note={note} className={note ? 'mt-2' : ''} />
        </>
      ) : (
        pickerUid && (
          <p className={`mt-4 flex items-center justify-center gap-2 text-sm ${BODY}`}>
            <Token crew={crew} uid={pickerUid} className="h-6 w-6 text-[0.6875rem]" />
            <span><strong className={STRONG}>{nameOf(crew, pickerUid, me)}</strong> picks the wildcard</span>
          </p>
        )
      )}
    </section>
  );
}

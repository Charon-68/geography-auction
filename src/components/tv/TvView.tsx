import { useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Maximize, Minimize, Volume2, VolumeX, X } from 'lucide-react';
import { useAwake } from '../../hooks/useAwake';
import { openRoomForTv, useRoomScreen } from '../../hooks/useRoomScreen';
import type { RoomSettings, RoomSnapshot } from '../../types/multiplayer';
import type { PieceName } from '../../tabletop/pieces';
import { countPlay } from '../../utils/notes';
import { audio } from '../../utils/sound';
import { AtlasButton, FIELD } from '../AtlasControls';
import { BODY, HEADING } from '../DailyView';
import { LogoMark } from '../Logo';
import { PieceArt } from '../Tabletop';
import { TvLobby } from './TvLobby';
import { TvLot } from './TvLot';
import { TvRace } from './TvRace';
import { TvResults } from './TvResults';
import { TvFreePicks, TvReveal } from './TvReveal';

const GAMES: { name: string; piece: PieceName; tile: string; settings: Partial<RoomSettings> }[] = [
  { name: 'Auctionle', piece: 'gavel', tile: 'bg-[#EFCFC4] dark:bg-[#33292F]', settings: {} },
  { name: 'Squadle', piece: 'football', tile: 'bg-[#C5DCE4] dark:bg-[#22303A]', settings: { mode: 'footballers', citiesPerPlayer: 5 } },
  { name: 'Mapple race', piece: 'globe', tile: 'bg-[#EBCB85] dark:bg-[#322D25]', settings: { quiz: { mode: 'pick', region: 'world' } } },
];

const nothing = () => {};

interface TvStartProps {
  night: boolean;
  onOpen: (code: string) => void;
}

/** What a laptop on a TV opens: a new room, or one that phones are in already. */
export function TvStart({ night, onOpen }: TvStartProps) {
  const still = useReducedMotion() ?? false;
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');

  const openGame = async (settings: Partial<RoomSettings>) => {
    setIsBusy(true);
    setError('');
    const opened = await openRoomForTv(settings);
    setIsBusy(false);
    if ('code' in opened) onOpen(opened.code);
    else setError(opened.error);
  };
  const show = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === 4) onOpen(code);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 lg:py-14">
      <h1 className={`${HEADING} text-4xl`}>TV mode</h1>
      <p className={`mt-2 text-base ${BODY}`}>Put this screen on a TV. Everyone scans the code and plays on their phone.</p>
      <div className="mt-6 grid grid-cols-2 gap-3 min-[480px]:grid-cols-3 sm:gap-4">
        {GAMES.map(({ name, piece, tile, settings }) => (
          <button key={name} type="button" disabled={isBusy} onClick={() => void openGame(settings)} className={`atlas-tile group flex flex-col items-center rounded-xl px-2 pt-3 pb-4 disabled:opacity-60 ${tile}`}>
            <PieceArt piece={piece} look={{ night, still }} className="h-28 w-28 transition-transform duration-200 group-hover:scale-105 sm:h-36 sm:w-36" />
            <span className={`${HEADING} text-2xl`}>{name}</span>
          </button>
        ))}
      </div>
      <form onSubmit={show} className="mt-8 flex items-end gap-3">
        <label className="flex-1 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
          Room code
          <input
            value={code}
            maxLength={4}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="AB4K"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            className={`${FIELD} font-mono-tabular mt-1.5 h-12 text-xl! tracking-[0.3em] placeholder-[#8F7F63] dark:placeholder-[#6B7987]`}
          />
        </label>
        <AtlasButton type="submit" size="lg" disabled={code.length !== 4}>
          Show it
        </AtlasButton>
      </form>
      <p role="status" className="mt-4 min-h-6 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">
        {isBusy ? 'Opening a room. The server may need up to a minute to wake.' : error}
      </p>
    </div>
  );
}

interface TvRoomProps {
  code: string;
  night: boolean;
  soundOn: boolean;
  onToggleSound: () => void;
  onLeave: () => void;
}

/** One room on a big screen. It has no seat in it, and shows only what every player may see. */
export function TvRoom({ code, night, soundOn, onToggleSound, onLeave }: TvRoomProps) {
  const { snapshot, line } = useRoomScreen(code);
  useAwake(true);

  // Every size on this page is in rem, so one number fits it to the screen: 16 px on a 720-line TV, 24 px on a 1080-line one.
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.fontSize = 'max(12px, min(1.25vw, 2.222vh))';
    return () => {
      style.fontSize = '';
    };
  }, []);

  const phase = snapshot?.gameState?.phase;
  const scene = snapshot?.race ? 'quiz' : !snapshot?.gameState ? 'home' : phase === 'REVEAL_CEREMONY' ? 'reveal' : phase === 'RESULTS' ? 'results' : 'auction';
  useEffect(() => {
    audio.setScene(scene);
    return () => audio.setScene('home');
  }, [scene]);

  const isShown = snapshot !== null;
  useEffect(() => {
    if (isShown) countPlay('tv');
  }, [isShown]);

  const [isFull, setIsFull] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const look = () => setIsFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', look);
    return () => {
      document.removeEventListener('fullscreenchange', look);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);

  // Browsers keep a page quiet until somebody touches it, and a TV opened from a link was never touched.
  const [isTouched, setIsTouched] = useState(() => navigator.userActivation?.hasBeenActive ?? true);
  useEffect(() => {
    if (isTouched) return;
    const touch = () => setIsTouched(true);
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    };
  }, [isTouched]);

  const isEnded = line === 'gone' || line === 'full';
  let screen: ReactNode;
  if (isEnded) {
    screen = (
      <div className="m-auto text-center">
        <h1 className={`${HEADING} text-5xl`}>{line === 'full' ? `Room ${code} is on four screens already.` : `Room ${code} is not open.`}</h1>
        <AtlasButton size="lg" className="mt-8 h-16! px-8! text-xl!" onClick={onLeave} aria-keyshortcuts="Enter">
          Back
        </AtlasButton>
      </div>
    );
  } else if (!snapshot) {
    screen = (
      <p role="status" className={`atlas-late m-auto max-w-[36rem] text-center text-2xl ${BODY}`}>
        Looking for room {code}. The server may need up to a minute to wake.
      </p>
    );
  } else screen = <TvScreen snapshot={snapshot} night={night} />;

  return (
    <div className="flex min-h-dvh flex-col gap-4 px-[max(1rem,4vw)] py-[max(0.75rem,3.4vh)] lg:h-dvh">
      <header className="flex h-11 shrink-0 items-center gap-3">
        <LogoMark size={34} accent="#C95B44" />
        <p className={`${HEADING} text-2xl`}>Huhdle</p>
        {snapshot && snapshot.status !== 'LOBBY' && (
          <p className={`font-mono-tabular ml-3 text-lg font-semibold ${BODY}`}>
            Room {code}
            {snapshot.gameState && ['REVEALING', 'BIDDING', 'SOLD_BANNER', 'UNSOLD_BANNER'].includes(snapshot.gameState.phase) && `, lot ${snapshot.gameState.lotNumber}`}
          </p>
        )}
        <div className="ml-auto flex items-center gap-2">
          {line === 'lost' && (
            <p role="status" className="mr-3 text-lg font-semibold text-[#8B5A2B] dark:text-[#E5B85B]">
              Connection lost. Trying again…
            </p>
          )}
          {soundOn && !isTouched && line === 'on' && <p className={`mr-3 text-lg font-semibold ${BODY}`}>Click anywhere for sound</p>}
          <Tool label={soundOn ? 'Mute' : 'Turn the sound on'} onClick={onToggleSound} keys="M">
            {soundOn ? <Volume2 /> : <VolumeX />}
          </Tool>
          {document.fullscreenEnabled && (
            <Tool label={isFull ? 'Leave full screen' : 'Full screen'} onClick={() => void (isFull ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(nothing)} keys="F">
              {isFull ? <Minimize /> : <Maximize />}
            </Tool>
          )}
          <Tool label="Stop showing this room" onClick={onLeave}>
            <X />
          </Tool>
        </div>
      </header>
      {screen}
    </div>
  );
}

function Tool({ label, onClick, keys, children }: { label: string; onClick: () => void; keys?: string; children: ReactNode }) {
  return (
    <AtlasButton variant="ghost" aria-label={label} title={label} onClick={onClick} aria-keyshortcuts={keys} className="h-11! w-11 px-0! [&_svg]:h-5 [&_svg]:w-5">
      {children}
    </AtlasButton>
  );
}

function TvScreen({ snapshot, night }: { snapshot: RoomSnapshot; night: boolean }) {
  const state = snapshot.gameState;
  if (snapshot.race) return <TvRace key={snapshot.race.seed} snapshot={snapshot} night={night} />;
  if (snapshot.status === 'LOBBY' || !state) return <TvLobby snapshot={snapshot} night={night} />;
  if (state.phase === 'RESULTS') return <TvResults state={state} night={night} />;
  if (state.phase === 'REVEAL_CEREMONY') return <TvReveal snapshot={snapshot} />;
  if (state.phase === 'AUTO_AWARD' && state.autoAwardQueue) return <TvFreePicks snapshot={snapshot} />;
  return <TvLot snapshot={snapshot} night={night} />;
}

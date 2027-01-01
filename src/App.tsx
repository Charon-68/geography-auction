import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { describeMatch, ResumeCard } from './components/ResumeCard';
import { SetupView } from './components/SetupView';
import { DailyView, isFootballPlay, useDailyPlayer, type DailyPlay } from './components/DailyView';
import type { MapplePhase } from './components/mapple/MappleView';
import type { GameId } from './engine/crew';
import type { QuizRegion } from './engine/mapple';
import type { ClubPage } from './components/football/club/ClubView';
import { OnlineEntryCard, OnlineLobbyView } from './components/OnlineLobby';
import { loadFlags } from './components/CountryFlag';
import { AuctionStage } from './components/AuctionStage';
import { RevealCeremony } from './components/RevealCeremony';
import { GuideModal } from './components/HowToPlay';
import type { ListedId } from './engine/tierList';
import { setCalm } from './utils/update';
import { HANGOUT_PAGE, readHangoutCode } from './utils/hangoutSave';
import { RulesModal } from './components/RulesModal';
import { CloudModal } from './components/CloudModal';
import { Modal } from './components/Modal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SoundModal } from './components/SoundModal';
import { LogoSplash } from './components/Logo';
import { AtlasButton } from './components/AtlasControls';
import type { AuctionGameState, CommissionId, Era, GameMode, PlayFormat } from './types/game';
import { computeGameAnalytics, createNewGameState, shuffle } from './engine/auction';
import { botMove, seatBots } from './engine/bots';
import { nearestSquadSize } from './engine/football';
import { grantFreePicks, nextLot, passTurn, placeBid, undoTurn, withUndo } from './engine/turns';
import { isTextField, openDialog, runShortcut } from './utils/shortcuts';
import { audio, type SoundSettings } from './utils/sound';
import { saveMatchRecord } from './utils/history';
import { clearLocalMatch, isUnfinished, loadLocalMatch, ownStanding, storeLocalMatch } from './utils/localMatch';
import { crewToday, localDay } from './utils/crewSave';
import { clubEventOf } from './engine/clubEvents';
import { creditClub, setClubPlayer } from './utils/clubStore';
import { countPlay } from './utils/notes';
import { loadSettings, storeSettings } from './utils/settings';
import { useAwake } from './hooks/useAwake';
import { useMultiplayerRoom } from './hooks/useMultiplayerRoom';
import { leaveSite, stayOnSite, usePages } from './hooks/usePages';
import type { MusicScene } from './utils/music';
import type { BackAnswer } from './utils/pages';
import { useAuth } from './contexts/AuthContext';
import {
  saveLocalMatchToCloud,
  submitVerifiedOnlineMatch,
  type CloudSyncStatus,
} from './services/cloudSync';
import type { RoomSettings } from './types/multiplayer';
import { auctionCounted } from './types/notes';
import { WORDS } from './utils/words';

// The charts are a quarter of the bundle, and only the results need them.
const loadResults = () => import('./components/ResultsView');
const ResultsView = lazy(() => loadResults().then((m) => ({ default: m.ResultsView })));

// Mapple brings its own detailed map.
const loadMapple = () => import('./components/mapple/MappleView');
const MappleView = lazy(() => loadMapple().then((m) => ({ default: m.MappleView })));
const RaceView = lazy(() => loadMapple().then((m) => ({ default: m.RaceView })));
const ChallengeView = lazy(() => loadMapple().then((m) => ({ default: m.ChallengeView })));
const LearnView = lazy(() => loadMapple().then((m) => ({ default: m.LearnView })));

const loadHangout = () => import('./components/hangout/HangoutView');
const HangoutView = lazy(() => loadHangout().then((m) => ({ default: m.HangoutView })));
const TiersView = lazy(() => import('./components/tiers/TiersView').then((m) => ({ default: m.TiersView })));
const loadCrew = () => import('./components/crew/CrewView');
const CrewView = lazy(() => loadCrew().then((m) => ({ default: m.CrewView })));

const loadClub = () => import('./components/football/club/ClubView');
const ClubView = lazy(() => loadClub().then((m) => ({ default: m.ClubView })));

const NotesView = lazy(() => import('./components/NotesView').then((m) => ({ default: m.NotesView })));

const loadTv = () => import('./components/tv/TvView');
const TvStart = lazy(() => loadTv().then((m) => ({ default: m.TvStart })));
const TvRoom = lazy(() => loadTv().then((m) => ({ default: m.TvRoom })));

function readRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room') ?? '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  } catch {
    return '';
  }
}

/** The screens that can be opened from their address. */
const DAILY_PAGES: Record<string, DailyPlay> = {
  '/daily': 'daily',
  '/practice/cities': 'cities',
  '/practice/countries': 'countries',
  '/football/daily': 'football',
  '/practice/footballers': 'footballers',
};
const LEARN_PAGE = '/mapple/learn';
const CREW_PAGE = '/crew';
const AUCTION_PAGE = '/auction';
/** The club, with everything there is to play in Squadle, and the auction's setup behind it. */
const FOOTBALL_PAGE = '/football';
const FOOTBALL_AUCTION = '/football/auction';
const CLUB_PAGES = ['season', 'season/daily', 'mystery', 'duel', 'album', 'trophies'] as const;
const readClubPage = (path = window.location.pathname): ClubPage | null => {
  if (path === FOOTBALL_PAGE || path === FOOTBALL_AUCTION || path === '/football/daily' || path === '/practice/footballers') return 'home';
  const code = /^\/football\/vs\/([a-z0-9-]{1,40})$/.exec(path)?.[1];
  return code ? `vs/${code}` : (CLUB_PAGES.find((page) => path === `${FOOTBALL_PAGE}/${page}`) ?? null);
};
const readJoinCode = () => (new URLSearchParams(window.location.search).get('join') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
/** What another app shared with Huhdle (`share_target` in the manifest). */
const readSharedText = () => {
  const params = new URLSearchParams(window.location.search);
  return ['title', 'text', 'url'].map((name) => params.get(name) ?? '').filter(Boolean).join('\n').slice(0, 5000);
};
const NOTES_PAGE = '/notes';
const TV_PAGE = '/tv';
const TIERS_PAGE = '/tiers';
/** Pages beside the start screen: the owner's notes, the tier list, a hangout (/h/K7PQ2X), and TV mode, with a room in addresses like /tv/K7PQ. */
const readSidePage = (path = window.location.pathname): string | null => {
  const room = /^\/tv\/([a-z0-9]{4})$/i.exec(path)?.[1].toUpperCase();
  const hangout = readHangoutCode(path);
  return room ? `${TV_PAGE}/${room}` : hangout ? `/h/${hangout}` : [NOTES_PAGE, TV_PAGE, TIERS_PAGE, HANGOUT_PAGE].includes(path) ? path : null;
};
/** The code of a friend's challenge, in links like /c/K7PQ2XM. */
const readChallenge = () => /^\/c\/([A-Z0-9]{7})$/i.exec(window.location.pathname)?.[1].toUpperCase() ?? null;
const isMapplePage = (path: string) => path === '/mapple' || path.startsWith('/mapple/');

/** Plays what a move sounds like, and keeps the step so it can be undone. */
function settleTurn(prev: AuctionGameState, next: AuctionGameState, move: 'bid' | 'pass'): AuctionGameState {
  if (next === prev) return prev;
  const { lastSold } = next;
  if (next.phase === 'SOLD_BANNER' && lastSold) {
    audio.playSold(lastSold.playerName, next.hotPotato ? undefined : lastSold.price, lastSold.city.name);
  } else if (next.phase === 'UNSOLD_BANNER') audio.playUnsold();
  else if (move === 'bid') audio.playBid(next.bidHistory.filter((b) => b.type === 'bid').length);
  else audio.playPass();
  return withUndo(prev, next);
}

function advance(prev: AuctionGameState): AuctionGameState {
  const next = nextLot(prev);
  if (next.phase === 'REVEAL_CEREMONY') audio.playScoreReveal(true);
  else audio.playReveal();
  return next;
}

/** Names one finished Squadle auction, so that the club is paid for it once. */
const clubKeyOf = (state: AuctionGameState, receiptId?: string) => `auction:${receiptId ?? state.botSeed ?? ''}`;

const isSettled = ({ phase }: AuctionGameState) => phase === 'SOLD_BANNER' || phase === 'UNSOLD_BANNER';

function LoadingNote({ children }: { children: string }) {
  return (
    <p role="status" className="atlas-late py-24 text-center text-sm text-[#434B3E] dark:text-[#B8B09E]">
      {children}
    </p>
  );
}

export default function App() {
  const initialUrlRoom = useMemo(() => readRoomCodeFromUrl(), []);
  // Fetched after the first screen, not at the end of a match: a deploy in between deletes the old file.
  useEffect(() => {
    const load = () => {
      loadFlags();
      void loadResults().catch(() => {}); // tried again when the results open
      void loadMapple().catch(() => {});
      void loadCrew().catch(() => {});
      void loadHangout().catch(() => {});
      void loadClub().catch(() => {});
    };
    if (document.readyState === 'complete') load();
    else window.addEventListener('load', load, { once: true });
    return () => window.removeEventListener('load', load);
  }, []);
  const [playFormat, setPlayFormat] = useState<PlayFormat>(
    initialUrlRoom ? 'online' : 'local'
  );
  /** The room in the address the player came with, until they leave it. */
  const [linkRoom, setLinkRoom] = useState(initialUrlRoom);
  const [daily, setDaily] = useState<{ play: DailyPlay; round: number } | null>(() => {
    const play = DAILY_PAGES[window.location.pathname];
    return play && !initialUrlRoom ? { play, round: 1 } : null;
  });
  /** The auction's setup page. It stays open underneath a match, a room or the Daily that was started there. */
  const [auction, setAuction] = useState(() => [AUCTION_PAGE, FOOTBALL_AUCTION].includes(window.location.pathname) || initialUrlRoom !== '');
  /** That page is Squadle's: the same auction, but of footballers. */
  const [football, setFootball] = useState(() => window.location.pathname === FOOTBALL_AUCTION && !initialUrlRoom);
  /** Null while Squadle is closed. Its club stays open underneath an auction, a Daily or a room that was started there. */
  const [clubPage, setClubPage] = useState<ClubPage | null>(() => (initialUrlRoom ? null : readClubPage()));
  /** Stays open underneath when Mapple, the Daily or a room is opened from it, so that they lead back to it. */
  const [crew, setCrew] = useState(() => window.location.pathname === CREW_PAGE && !initialUrlRoom);
  /** The address of a page nothing on the start screen leads to. */
  const [sidePage, setSidePage] = useState<string | null>(() => (initialUrlRoom ? null : readSidePage()));
  /** The crew in the address the player came with, until they join or put it away. */
  const [joinCode, setJoinCode] = useState(() => (crew ? readJoinCode() : ''));
  /** Kept until the player has said whether to save it. The address forgets it at once. */
  const [sharedText, setSharedText] = useState(() => (crew ? readSharedText() : ''));
  const forgetSharedText = useCallback(() => setSharedText(''), []);
  const forgetJoinCode = useCallback(() => setJoinCode(''), []);
  /** Takes the place of Mapple's list of games. */
  const [challenge, setChallenge] = useState(() => (initialUrlRoom ? null : readChallenge()));
  /** Null while Mapple is closed. */
  const [mapple, setMapple] = useState<MapplePhase | 'learn' | null>(() =>
    challenge ? 'home' : !isMapplePage(window.location.pathname) || initialUrlRoom ? null : window.location.pathname === LEARN_PAGE ? 'learn' : 'home'
  );
  /** Shared by Mapple's games and its Learn page, so moving between them keeps the continent. */
  const [mappleRegion, setMappleRegion] = useState<QuizRegion>('world');
  const [mappleHome, setMappleHome] = useState(0);
  const [mappleStartsDaily, setMappleStartsDaily] = useState(false);
  const [settings] = useState(loadSettings);
  const [commission, setCommission] = useState<CommissionId>(settings.commission);
  const [hotPotato, setHotPotato] = useState(settings.hotPotato);
  const [mode, setMode] = useState<GameMode>(settings.mode);
  const [brief, setBrief] = useState<CommissionId>(settings.brief);
  const [footballPotato, setFootballPotato] = useState(settings.footballPotato);
  const [era, setEra] = useState<Era>(settings.era);
  const [squadSize, setSquadSize] = useState(settings.squadSize);
  /** What the setup page puts up for sale. */
  const setupMode: GameMode = football ? 'footballers' : mode;
  const [savedNames, setSavedNames] = useState<string[]>(settings.names);
  const [savedBots, setSavedBots] = useState<boolean[]>(settings.bots);
  const [savedBudget, setSavedBudget] = useState<number>(settings.budget);
  const [savedPicks, setSavedPicks] = useState<number>(settings.picks);
  /** A match this browser left unfinished, offered on the start screen and the auction page. */
  const [unfinished, setUnfinished] = useState<AuctionGameState | null>(loadLocalMatch);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('meridian_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [sound, setSound] = useState<SoundSettings>(settings);
  const [soundOpen, setSoundOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [lastSyncStatus, setLastSyncStatus] = useState<CloudSyncStatus | null>(null);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [leaving, setLeaving] = useState<'ask' | 'stuck' | null>(null);
  const { user, profile, refreshProfile, setCloudStatus } = useAuth();
  const localRecordedKeyRef = useRef<string | null>(null);
  const clubPlayer = useDailyPlayer();
  useEffect(() => setClubPlayer(clubPlayer, user), [clubPlayer, user]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('is-switching-theme');
    root.classList.toggle('dark', theme === 'dark');
    void getComputedStyle(document.body).opacity; // makes the browser apply the new colours while transitions are off
    root.classList.remove('is-switching-theme');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0E141B' : '#F2E9D5');
    try {
      localStorage.setItem('meridian_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const mp = useMultiplayerRoom();
  /** Not after a refresh in a room: the clock may be running. */
  const [showSplash, setShowSplash] = useState(!sharedText && !mp.restoring);
  const inOnlineRoom = Boolean(mp.snapshot);
  const inOnlineLobby = Boolean(mp.snapshot && mp.snapshot.status === 'LOBBY');
  const inOnlineGame = Boolean(mp.snapshot && mp.snapshot.status === 'PLAYING' && mp.snapshot.gameState);
  const onlineRecordedKeyRef = useRef<string | null>(null);
  /** The room this device shows and sounds in full, although a TV is on: its player sits somewhere else. */
  const [fullRoom, setFullRoom] = useState('');
  const isPaddle = Boolean(mp.snapshot?.hasTv) && fullRoom !== mp.snapshot?.roomCode;
  const showEverything = () => setFullRoom(mp.snapshot?.roomCode ?? '');
  useAwake(inOnlineRoom && !inOnlineLobby);

  const [state, setState] = useState<AuctionGameState>(() => ({
    ...createNewGameState(settings.names, settings.mode),
    phase: 'SETUP',
  }));

  useEffect(() => {
    const { soundEnabled, voiceEnabled, musicVolume, effects, haptics } = sound;
    storeSettings({ soundEnabled, voiceEnabled, musicVolume, effects, haptics });
  }, [sound]);
  // In front of a TV one auctioneer is enough.
  useEffect(() => audio.apply({ ...sound, soundEnabled: sound.soundEnabled && !isPaddle }), [sound, isPaddle]);
  const toggleSound = () => setSound((s) => ({ ...s, soundEnabled: !s.soundEnabled }));

  // Silently bind the signed-in account to active room seat prior to RESULTS
  useEffect(() => {
    if (!inOnlineRoom || !mp.snapshot || !mp.playerId || !user || !user.emailVerified) return;
    if (mp.snapshot.gameState?.phase === 'RESULTS') return;
    const myMember = mp.snapshot.members.find((m) => m.id === mp.playerId);
    if (myMember?.boundUid) return;
    void user
      .getIdToken()
      .then((token) => mp.bindFirebaseIdentity(token))
      .catch(() => {});
  }, [inOnlineRoom, mp.snapshot, mp.playerId, mp.bindFirebaseIdentity, user]);

  // Save finished online match once to local Past Champions ledger + authoritative Render verification
  useEffect(() => {
    if (!inOnlineGame || !mp.snapshot?.gameState) {
      onlineRecordedKeyRef.current = null;
      return;
    }
    const gs = mp.snapshot.gameState;
    if (gs.phase !== 'RESULTS') {
      onlineRecordedKeyRef.current = null;
      return;
    }
    const matchKey = `${mp.snapshot.roomCode}-${gs.lotNumber}-${gs.players.map((p) => p.name).join(',')}`;
    if (onlineRecordedKeyRef.current === matchKey) return;
    onlineRecordedKeyRef.current = matchKey;

    const analytics = computeGameAnalytics(gs.players, gs.citiesPerPlayer, gs.startingBudget);
    const champ = analytics.standings[0];
    if (!champ) return;

    const event = clubEventOf(gs, analytics, mp.playerId, true);
    if (event) creditClub(event, clubKeyOf(gs, mp.snapshot.matchReceipt?.receiptId));

    const playedAt = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const receipt = mp.snapshot.matchReceipt ?? null;

    saveMatchRecord({
      id: `${receipt?.receiptId ?? `${Date.now()}-${gs.mode}-${champ.player.name}`}`,
      playedAt,
      mode: gs.mode,
      commission: gs.commission,
      hotPotato: gs.hotPotato,
      championName: champ.player.name,
      championScore: champ.totalScore,
      playerCount: gs.players.length,
      mvpName: analytics.mvpCity?.city.name ?? '—',
      mvpScore: analytics.mvpCity?.city.total ?? 0,
    });

    if (user) {
      void submitVerifiedOnlineMatch(
        user,
        mp.playerId,
        receipt,
        profile?.displayName ?? user.displayName ?? undefined
      ).then((res) => {
        setLastSyncStatus(res.status);
        setCloudStatus(res.status);
      });
    } else {
      setLastSyncStatus('guest');
    }
  }, [inOnlineGame, mp.snapshot, mp.playerId, user, profile?.displayName, setCloudStatus]);

  const handleStartGame = useCallback(
    (
      names: string[],
      selectedMode: GameMode,
      startingBudget = savedBudget,
      picksPerPlayer = savedPicks,
      bots = savedBots
    ) => {
      setSavedNames(names);
      setSavedBots(bots);
      setSavedBudget(startingBudget);
      setUnfinished(null);
      const isFootball = selectedMode === 'footballers';
      if (isFootball) {
        const size = nearestSquadSize(picksPerPlayer);
        setSquadSize(size);
        storeSettings({ names, bots, budget: startingBudget, brief, footballPotato, era, squadSize: size });
      } else {
        setMode(selectedMode);
        setSavedPicks(picksPerPlayer);
        storeSettings({ names, bots, mode: selectedMode, commission, hotPotato, budget: startingBudget, picks: picksPerPlayer });
      }
      const next = createNewGameState(
        names,
        selectedMode,
        sound.soundEnabled,
        sound.voiceEnabled,
        startingBudget,
        picksPerPlayer,
        isFootball ? brief : commission,
        isFootball ? footballPotato : hotPotato,
        undefined,
        era
      );
      setState({ ...next, players: seatBots(next.players, bots), botSeed: crypto.randomUUID() });
      countPlay(auctionCounted('local', next));
      audio.playReveal();
    },
    [sound.soundEnabled, sound.voiceEnabled, savedBudget, savedPicks, savedBots, commission, hotPotato, brief, footballPotato, era]
  );

  // Every move is kept, so a refresh, a crash or a closed tab costs nothing.
  useEffect(() => {
    if (isUnfinished(state)) storeLocalMatch(state);
    else if (state.phase === 'RESULTS') clearLocalMatch();
  }, [state]);

  const handleResumeMatch = () => {
    if (!unfinished) return;
    setUnfinished(null);
    setAuction(true);
    setFootball(unfinished.mode === 'footballers');
    if (unfinished.mode === 'footballers') {
      setClubPage('home');
      setBrief(unfinished.commission);
      setFootballPotato(unfinished.hotPotato);
      setEra(unfinished.era ?? 'all');
    } else {
      setMode(unfinished.mode);
      setCommission(unfinished.commission);
      setHotPotato(unfinished.hotPotato);
    }
    // A settled lot moves on when the auctioneer stops talking, and after a refresh nobody is talking.
    setState(isSettled(unfinished) ? advance(unfinished) : unfinished);
    window.scrollTo({ top: 0 });
  };

  const handleDiscardMatch = () => {
    setUnfinished(null);
    clearLocalMatch();
  };

  const handleStartFromHeader = () => {
    const form = document.getElementById('setup-form') as HTMLFormElement | null;
    if (form) {
      form.requestSubmit();
    } else {
      handleStartGame(savedNames, setupMode, savedBudget, football ? squadSize : savedPicks);
    }
  };

  const handleRevealComplete = useCallback(() => {
    setState((prev) => (prev.phase === 'REVEALING' ? { ...prev, phase: 'BIDDING' } : prev));
  }, []);

  const handlePlaceBid = useCallback((amount: number) => {
    setState((prev) => settleTurn(prev, placeBid(prev, amount), 'bid'));
  }, []);

  const handlePass = useCallback(() => {
    setState((prev) => settleTurn(prev, passTurn(prev), 'pass'));
  }, []);

  const handleBotTurn = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== 'BIDDING' || !prev.players.find((p) => p.id === prev.activePlayerId)?.bot) return prev;
      const amount = botMove(prev);
      return amount === null
        ? settleTurn(prev, passTurn(prev), 'pass')
        : settleTurn(prev, placeBid(prev, amount), 'bid');
    });
  }, []);

  const handleUndo = useCallback(() => setState(undoTurn), []);

  const handleNextLot = useCallback(() => setState((prev) => (isSettled(prev) ? advance(prev) : prev)), []);

  useEffect(() => {
    if (inOnlineRoom) {
      audio.setAnnouncementEndHandler(null);
      return;
    }
    audio.setAnnouncementEndHandler(() => {
      setState((prev) => (isSettled(prev) ? advance(prev) : prev));
    });
    return () => {
      audio.setAnnouncementEndHandler(null);
    };
  }, [inOnlineRoom]);

  const handleConfirmAutoAward = useCallback(() => {
    setState((prev) => {
      const granted = grantFreePicks(prev);
      if (granted === prev) return prev;
      audio.playSold();
      return advance(granted);
    });
  }, []);

  const handleStartRevealCeremony = useCallback(() => {
    audio.playScoreReveal(true);
    setState((prev) => ({ ...prev, phase: 'REVEAL_CEREMONY' }));
  }, []);

  const handleRevealCityIds = useCallback((ids: string[]) => {
    setState((prev) => ({ ...prev, revealedCityIds: ids }));
  }, []);

  const handleFinishToResults = useCallback(() => {
    audio.playVictory();
    setState((prev) => ({ ...prev, phase: 'RESULTS' }));
  }, []);

  // Save finished Pass & Play match once (local + optional Firebase cloud sync)
  useEffect(() => {
    if (inOnlineGame || state.phase !== 'RESULTS') {
      if (state.phase !== 'RESULTS') localRecordedKeyRef.current = null;
      return;
    }
    const matchKey = `local-${state.mode}-${state.lotNumber}-${state.players.map((p) => p.name).join(',')}`;
    if (localRecordedKeyRef.current === matchKey) return;
    localRecordedKeyRef.current = matchKey;
    countPlay(auctionCounted('local', state), 'finish');

    const analytics = computeGameAnalytics(
      state.players,
      state.citiesPerPlayer,
      state.startingBudget
    );
    const champ = analytics.standings[0];
    if (!champ) return;

    const playedAt = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    saveMatchRecord({
      id: `${Date.now()}-${state.mode}-${champ.player.name}`,
      playedAt,
      mode: state.mode,
      commission: state.commission,
      hotPotato: state.hotPotato,
      championName: champ.player.name,
      championScore: champ.totalScore,
      playerCount: state.players.length,
      mvpName: analytics.mvpCity?.city.name ?? '—',
      mvpScore: analytics.mvpCity?.city.total ?? 0,
    });

    const mine = ownStanding(state.players, analytics.standings);
    const event = clubEventOf(state, analytics, mine.player.id, false);
    if (event) creditClub(event, clubKeyOf(state));
    if (state.mode === 'footballers') {
      setLastSyncStatus(null); // stays in this browser: the database rules only know places
    } else if (user) {
      void saveLocalMatchToCloud(user, {
        matchId: `loc_${Date.now()}_${user.uid.slice(0, 8)}`,
        mode: state.mode,
        commission: state.commission,
        hotPotato: state.hotPotato,
        championName: champ.player.name,
        championScore: champ.totalScore,
        playerScore: mine.totalScore,
        maxScore: state.citiesPerPlayer * 500,
        playerCount: state.players.length,
        citiesPerPlayer: state.citiesPerPlayer,
        mvpName: analytics.mvpCity?.city.name ?? 'Unknown',
        mvpScore: Math.max(1, analytics.mvpCity?.city.total ?? 1),
        playedAt,
      }).then((res) => {
        setLastSyncStatus(res.status);
        setCloudStatus(res.status);
        if (res.status === 'synced') void refreshProfile(true);
      });
    } else {
      setLastSyncStatus('guest');
    }
  }, [inOnlineGame, state, user, refreshProfile, setCloudStatus]);

  const showDaily = !inOnlineRoom && daily !== null;
  const handlePlayDaily = (play: DailyPlay) => {
    mp.clearError();
    setDaily((prev) => ({ play, round: (prev?.round ?? 0) + 1 })); // a new round deals new practice lots
    window.scrollTo({ top: 0 });
  };

  const showMapple = !inOnlineRoom && mapple !== null;
  const showCrew = !inOnlineRoom && crew && !showMapple && !showDaily;
  const showSide = !inOnlineRoom && sidePage !== null && !showMapple && !showDaily;
  const showClub = !inOnlineRoom && clubPage !== null && !auction && !showMapple && !showDaily && !showSide;
  /** Fills the whole screen, without the menu bar. */
  const tvRoom = showSide && sidePage.startsWith(`${TV_PAGE}/`) ? sidePage.slice(4) : null;
  const hangoutCode = showSide ? readHangoutCode(sidePage) : null;
  const showOnTv = (code: string) => {
    setMapple(null);
    setSidePage(`${TV_PAGE}/${code}`);
  };

  /** The pages beside the start screen that have a guide. */
  const sideGuide = !showSide ? null : sidePage === TIERS_PAGE ? 'tiers' : hangoutCode || sidePage === HANGOUT_PAGE ? 'hangout' : null;

  const leaveRoom = () => {
    mp.leaveRoom();
    setLinkRoom('');
  };

  const isSetup = !inOnlineRoom && !showMapple && !showDaily && !showCrew && !showSide && !showClub && state.phase === 'SETUP';
  const isStart = isSetup && !auction;
  useEffect(() => setCalm(isStart), [isStart]);
  /** Mapple, alone or in a room. */
  const isQuiz = showMapple || Boolean(mp.snapshot?.settings.quiz);
  /** Leaving now would lose something: a room, a running quiz, an auction or its results. The Daily saves itself. */
  const asksFirst = inOnlineRoom || (showMapple ? mapple === 'playing' : !showDaily && !showCrew && !showSide && !showClub && !isSetup);

  const resetToSetup = () => {
    clearLocalMatch();
    setState({
      ...createNewGameState(savedNames, mode, sound.soundEnabled, sound.voiceEnabled, savedBudget, savedPicks, commission, hotPotato),
      phase: 'SETUP',
    });
  };

  const leavePage = () => {
    if (inOnlineRoom) leaveRoom();
    else if (showMapple && (mapple === 'home' || challenge)) {
      setMapple(null);
      setChallenge(null);
    }
    else if (showMapple && mapple === 'learn') setMapple('home');
    else if (showMapple) setMappleHome((n) => n + 1);
    else if (showDaily) setDaily(null);
    else if (showCrew) {
      setCrew(false);
      setJoinCode('');
      setSharedText('');
    } else if (showSide) setSidePage(tvRoom ? TV_PAGE : hangoutCode ? HANGOUT_PAGE : null);
    else if (showClub) setClubPage(clubPage === 'home' ? null : 'home');
    else if (isSetup) {
      setAuction(false);
      setLinkRoom('');
    } else resetToSetup();
  };

  const handleRequestRestart = () => {
    // These buttons say what they do, so they need no question.
    const isPlain = inOnlineLobby || (!inOnlineRoom && !showMapple && !showDaily && state.phase === 'RESULTS');
    if (asksFirst && !isPlain) setConfirmRestartOpen(true);
    else leavePage();
  };

  const handleConfirmRestart = () => {
    setConfirmRestartOpen(false);
    leavePage();
  };

  /** One step back, for Esc and the browser's Back button. */
  const goBack = (): BackAnswer => {
    const dialog = openDialog();
    if (dialog) {
      dialog.close();
      return 'stay';
    }
    if (isStart) return 'leave';
    if (asksFirst) {
      setConfirmRestartOpen(true);
      return 'stay';
    }
    leavePage();
    return 'moved';
  };

  const openMapple = (startsDaily = false) => {
    mp.clearError();
    setMappleStartsDaily(startsDaily);
    setMapple('home');
  };

  const openCrew = () => {
    mp.clearError();
    setCrew(true);
  };

  const openClub = (page: ClubPage = 'home') => {
    mp.clearError();
    setClubPage(page);
  };

  const openAuction = (isFootball = false) => {
    mp.clearError();
    setClubPage(isFootball ? 'home' : null);
    setFootball(isFootball);
    setAuction(true);
  };

  /** Our own dailies open here. The other games are links. */
  const playOwn = (game: ListedId) => {
    if (game === 'mapple') openMapple(true);
    else if (game === 'squadle') handlePlayDaily('football');
    else handlePlayDaily('daily');
  };

  const trail = ['/'];
  if (clubPage) trail.push(FOOTBALL_PAGE);
  if (clubPage && clubPage !== 'home') trail.push(`${FOOTBALL_PAGE}/${clubPage}`);
  if (auction) trail.push(linkRoom ? `/?room=${linkRoom}` : football ? FOOTBALL_AUCTION : AUCTION_PAGE);
  if (crew) trail.push(joinCode ? `${CREW_PAGE}?join=${joinCode}` : CREW_PAGE);
  if (sidePage?.startsWith(`${TV_PAGE}/`)) trail.push(TV_PAGE);
  if (sidePage && readHangoutCode(sidePage)) trail.push(HANGOUT_PAGE);
  if (sidePage) trail.push(sidePage);
  if (mapple !== null) trail.push(challenge ? `/c/${challenge}` : '/mapple');
  else if (daily) trail.push(daily.play === 'daily' ? '/daily' : daily.play === 'football' ? '/football/daily' : `/practice/${daily.play}`);
  if (mp.snapshot) trail.push(`/?room=${mp.snapshot.roomCode}`);
  else if (showMapple && mapple !== 'home' && !challenge) trail.push(mapple === 'learn' ? LEARN_PAGE : '/mapple/play');
  else if (!showMapple && !showDaily && !showCrew && !showSide && !showClub && !isSetup) trail.push(state.phase === 'RESULTS' ? '/results' : '/play');

  usePages(
    trail,
    () => {
      const answer = goBack();
      if (answer === 'leave') setLeaving('ask');
      return answer;
    },
    (path) => {
      if (path === LEARN_PAGE && (isStart || (showMapple && mapple === 'home'))) setMapple('learn');
      else if (DAILY_PAGES[path] && (isSetup || showClub)) handlePlayDaily(DAILY_PAGES[path]);
      else if (path === FOOTBALL_AUCTION && (isStart || showClub)) openAuction(true);
      else if (readClubPage(path) && (isStart || showClub)) openClub(readClubPage(path)!);
      else if (path !== NOTES_PAGE && readSidePage(path) && (isSetup || showSide)) setSidePage(readSidePage(path));
      else if (!isStart && !showCrew) return false;
      else if (path === CREW_PAGE && isStart) openCrew();
      else if (path === AUCTION_PAGE && isStart) openAuction();
      else if (path === '/mapple') openMapple();
      else if (DAILY_PAGES[path]) handlePlayDaily(DAILY_PAGES[path]);
      else return false;
      return true;
    }
  );
  const closeLeaving = () => {
    setLeaving(null);
    stayOnSite();
  };

  const depth = useRef(trail.length);
  useEffect(() => {
    const isBack = trail.length < depth.current;
    // A quiz starts with a sound of its own.
    if (isBack || (trail.length > depth.current && !trail.includes('/mapple/play'))) audio.playPage(isBack);
    depth.current = trail.length;
  }, [trail.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showSplash) return;
      if (e.key !== 'Escape') return runShortcut(e);
      if (e.defaultPrevented || e.repeat || e.isComposing || openDialog()) return; // a dialog closes itself
      e.preventDefault(); // or the browser would close the dialog this opens
      const focused = document.activeElement as HTMLElement | null;
      if (isTextField(focused) && focused?.dataset.esc !== 'leave') focused?.blur();
      else goBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** Seats a signed-in player with their account, so the match can count for them. */
  const withIdToken = (enter: (idToken: string | null) => void) => {
    if (!user?.emailVerified) return enter(null);
    void user.getIdToken().then(enter, () => enter(null));
  };
  const handleCreateRoom = (playerName: string, settings: Partial<RoomSettings>) => {
    storeSettings({ onlineName: playerName });
    withIdToken((token) => mp.createRoom(playerName, settings, token));
  };
  const startNight = (crewId: string, playerName: string, settings: Partial<RoomSettings>) =>
    withIdToken((token) => mp.createRoom(playerName, settings, token, { crewId, today: localDay() }));
  const handleJoinRoom = (roomCode: string, playerName: string) => {
    storeSettings({ onlineName: playerName });
    withIdToken((token) => mp.joinRoom(roomCode, playerName, token));
  };

  const handlePlayAgainSamePlayers = () => {
    const { players } = state;
    handleStartGame(
      players.map((p) => p.name),
      state.mode,
      state.startingBudget,
      state.citiesPerPlayer,
      players.map((p) => Boolean(p.bot))
    );
  };

  const handleRematchShuffled = () => {
    const seats = shuffle(state.players);
    handleStartGame(
      seats.map((p) => p.name),
      state.mode,
      state.startingBudget,
      state.citiesPerPlayer,
      seats.map((p) => Boolean(p.bot))
    );
  };

  const displayState = inOnlineGame && mp.snapshot?.gameState ? mp.snapshot.gameState : state;
  /** The game whose steps open the rules. */
  const isHotPotato = isSetup ? (football ? footballPotato : hotPotato) : mp.snapshot?.settings.hotPotato ?? displayState.hotPotato;
  const isFootball = showDaily ? isFootballPlay(daily.play) : isSetup ? football : (mp.snapshot?.settings.mode ?? displayState.mode) === 'footballers';
  const isDailyGuide = showDaily || (isSetup && playFormat === 'daily');
  const auctionGuide = showClub ? 'club' : isFootball
    ? isDailyGuide ? 'squadDaily' : isHotPotato ? 'squadPotato' : 'squad'
    : isDailyGuide ? 'daily' : isHotPotato ? 'hotPotato' : 'auction';

  const inQuiz = mp.snapshot?.race || (showMapple && mapple !== 'home' && mapple !== 'learn');
  const scene: MusicScene = inQuiz
    ? 'quiz'
    : showDaily
      ? 'auction'
      : inOnlineLobby || showMapple || showClub || displayState.phase === 'SETUP'
        ? 'home'
        : displayState.phase === 'REVEAL_CEREMONY'
          ? 'reveal'
          : displayState.phase === 'RESULTS'
            ? 'results'
            : 'auction';
  useEffect(() => audio.setScene(scene), [scene]);
  const activeMode = inOnlineLobby && mp.snapshot
    ? mp.snapshot.settings.mode
    : displayState.phase === 'SETUP'
      ? setupMode
      : displayState.mode;

  const confirmText = inOnlineRoom
    ? { title: 'Leave online room?', body: `You will exit the room and return to ${crew ? 'your crew' : clubPage && !auction ? 'your club' : auction ? 'the auction page' : 'the page before it'}.`, stay: 'Stay', leave: 'Leave Room' }
    : showMapple
      ? {
          title: 'Leave this quiz?',
          body: 'Your answers so far will not be saved. To see your result, press Give up instead.',
          stay: 'Keep Playing',
          leave: 'Leave',
        }
      : displayState.phase === 'RESULTS'
        ? { title: 'Leave the results?', body: 'You will return to the auction page.', stay: 'Stay', leave: 'Leave' }
        : {
            title: 'Leave current auction?',
            body: `Your current bids and claimed ${WORDS[displayState.mode].many} will be cleared and you will return to the player ledger.`,
            stay: 'Keep Playing',
            leave: 'Start Fresh',
          };

  const connectedByPlayerId = useMemo(() => {
    if (!mp.snapshot) return undefined;
    const map: Record<string, boolean> = {};
    mp.snapshot.members.forEach((m) => {
      map[m.id] = m.connected;
    });
    return map;
  }, [mp.snapshot]);

  const lotProgressText = inOnlineRoom && mp.snapshot
    ? displayState.phase === 'REVEAL_CEREMONY'
      ? `Room ${mp.snapshot.roomCode} · Reveal Ceremony`
      : displayState.phase === 'RESULTS'
        ? `Room ${mp.snapshot.roomCode} · Final Results`
        : `Room ${mp.snapshot.roomCode}`
    : displayState.phase === 'REVEAL_CEREMONY'
      ? `${WORDS[activeMode].Many} · Reveal Ceremony`
      : displayState.phase === 'RESULTS'
        ? `${WORDS[activeMode].Many} · Final Results`
        : undefined;

  /** The page underneath, for the button that leads back to it. */
  const auctionName = football ? 'Squadle' : 'Auctionle';

  const resume = (
    <>
      {/* The online form shows this itself. */}
      {mp.error && (isStart || playFormat !== 'online') && (
        <p role="alert" className="mb-4 rounded-lg border border-[#B84A35]/40 bg-[#B84A35]/10 px-3.5 py-2.5 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">
          {mp.error}
        </p>
      )}
      {mp.lastRoomCode && (
        <ResumeCard
          title={`You still have a seat in room ${mp.lastRoomCode}`}
          detail="Your place is kept while the room is open."
          action="Rejoin"
          onResume={mp.rejoinLastRoom}
          onDiscard={mp.forgetLastRoom}
        />
      )}
      {unfinished && (
        <ResumeCard
          title="Carry on where you stopped?"
          detail={describeMatch(unfinished)}
          action="Resume match"
          onResume={handleResumeMatch}
          onDiscard={handleDiscardMatch}
        />
      )}
    </>
  );

  return (
    <div className="relative min-h-screen bg-[#F2E9D5] text-[#1F2922] dark:bg-[#0E141B] dark:text-[#EAE3D2] flex flex-col transition-colors duration-250">
      {/* Subtle tactile printed paper grain overlay */}
      <div aria-hidden="true" className="paper-grain-overlay" />

      {/* Atlas frontispiece intro */}
      {showSplash && <LogoSplash onDone={() => setShowSplash(false)} />}

      <div className="relative z-10 flex min-h-screen flex-col">
        {tvRoom === null && <TopBar
          phase={inOnlineLobby || mp.snapshot?.race || showDaily || showMapple || showCrew || showSide || showClub ? 'REVEALING' : displayState.phase}
          mode={activeMode}
          theme={theme}
          soundEnabled={sound.soundEnabled && !isPaddle}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onToggleSound={isPaddle ? showEverything : toggleSound}
          onOpenSound={() => setSoundOpen(true)}
          backTo={showMapple && mapple !== 'home' && !challenge ? 'Mapple' : showMapple || showDaily ? (crew ? 'Crew' : auction ? auctionName : clubPage ? 'Squadle' : 'Huhdle') : showSide && auction ? auctionName : hangoutCode ? 'Hangout' : (showClub && clubPage !== 'home') || (isSetup && football) ? 'Squadle' : showClub || showCrew || showSide || (isSetup && !isStart) ? 'Huhdle' : undefined}
          isHome={isStart}
          onOpenRules={isStart || (showSide && !sideGuide) || (showMapple && mapple === 'learn') ? undefined : () => setRulesOpen(true)}
          onOpenCloud={() => setCloudOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          accountInitial={
            user
              ? (profile?.displayName || user.displayName || 'P').slice(0, 1).toUpperCase()
              : null
          }
          onRequestRestart={handleRequestRestart}
          lotProgressText={showCrew || showSide || showClub || showMapple ? undefined : showDaily ? (daily.play === 'daily' || daily.play === 'football' ? 'Daily' : 'Practice') : lotProgressText}
          hideHeaderStart={!inOnlineRoom && playFormat !== 'local'}
          restartLabel={inOnlineRoom ? 'Leave Room' : 'New Game'}
          onStartFromHeader={handleStartFromHeader}
        />}

        {inOnlineRoom && mp.connectionState === 'reconnecting' && (
          <div className="atlas-late pointer-events-none sticky top-16 z-30 flex h-0 justify-center">
            <p role="status" className="mt-2 h-fit rounded-lg border border-[#C6922C] bg-[#FFF5D6] px-3.5 py-2 text-sm font-semibold text-[#5B432E] shadow-[2px_3px_0_rgba(31,41,34,0.18)] dark:bg-[#2E2514] dark:text-[#E5B85B]">
              Connection lost. Trying again…
            </p>
          </div>
        )}

        <main className="flex-1">
          {mp.restoring ? (
            <div className="py-24 text-center">
              <p role="status" className="text-sm text-[#434B3E] dark:text-[#B8B09E]">
                Getting your seat back. The server may need up to a minute to wake.
              </p>
              <AtlasButton variant="paper" size="sm" className="mt-5" onClick={leaveRoom}>
                Leave the room
              </AtlasButton>
            </div>
          ) : inOnlineLobby && mp.snapshot ? (
            <OnlineLobbyView
              snapshot={mp.snapshot}
              playerId={mp.playerId}
              isHost={mp.isHost}
              error={mp.error}
              onUpdateSettings={mp.updateSettings}
              onKickMember={mp.kickMember}
              onStartGame={mp.startGame}
              onLeaveRoom={leaveRoom}
            />
          ) : mp.snapshot?.race ? (
            <Suspense fallback={<LoadingNote>Loading the map…</LoadingNote>}>
              <RaceView
                snapshot={mp.snapshot}
                playerId={mp.playerId}
                isHost={mp.isHost}
                onAnswers={mp.sendRaceAnswers}
                onPlayAgain={mp.playAgain}
                onBackToLobby={mp.backToLobby}
              />
            </Suspense>
          ) : showMapple && mapple === 'learn' ? (
            <Suspense fallback={<LoadingNote>Loading the map…</LoadingNote>}>
              <LearnView
                region={mappleRegion}
                onRegionChange={setMappleRegion}
                canSpeak={sound.soundEnabled && sound.voiceEnabled && 'speechSynthesis' in window}
                onQuiz={() => setMapple('home')}
              />
            </Suspense>
          ) : showMapple && challenge ? (
            <Suspense fallback={<LoadingNote>Loading the map…</LoadingNote>}>
              <ChallengeView key={challenge} code={challenge} onPhase={setMapple} onAllGames={() => setChallenge(null)} />
            </Suspense>
          ) : showMapple ? (
            <Suspense fallback={<LoadingNote>Loading the map…</LoadingNote>}>
              <MappleView
                onPhase={setMapple}
                startsDaily={crew || mappleStartsDaily}
                region={mappleRegion}
                onRegionChange={setMappleRegion}
                onLearn={() => setMapple('learn')}
                homeSignal={mappleHome}
                onOpenCloud={() => setCloudOpen(true)}
                onClearError={mp.clearError}
                renderRace={(quiz) => (
                  <OnlineEntryCard
                    settings={{ quiz }}
                    defaultName={settings.onlineName || savedNames[0]}
                    busy={mp.busy}
                    error={mp.error}
                    onClearError={mp.clearError}
                    onCreateRoom={handleCreateRoom}
                    onJoinRoom={handleJoinRoom}
                    onShowOnTv={showOnTv}
                  />
                )}
              />
            </Suspense>
          ) : showDaily ? (
            <DailyView
              key={daily.round}
              play={daily.play}
              onPlay={handlePlayDaily}
              onExit={() => setDaily(null)}
              onOpenCloud={() => setCloudOpen(true)}
            />
          ) : showCrew ? (
            <Suspense fallback={<LoadingNote>Opening your crew…</LoadingNote>}>
              <CrewView
                joinCode={joinCode}
                onJoinDone={forgetJoinCode}
                sharedText={sharedText}
                onSharedDone={forgetSharedText}
                onPlayOwn={playOwn}
                night={{ isOpening: mp.busy, error: mp.error, onStart: startNight }}
                isDark={theme === 'dark'}
                onOpenCloud={() => setCloudOpen(true)}
              />
            </Suspense>
          ) : showSide ? (
            <Suspense fallback={<LoadingNote>One moment…</LoadingNote>}>
              {tvRoom !== null ? (
                <TvRoom key={tvRoom} code={tvRoom} night={theme === 'dark'} soundOn={sound.soundEnabled} onToggleSound={toggleSound} onLeave={leavePage} />
              ) : sidePage === TV_PAGE ? (
                <TvStart night={theme === 'dark'} onOpen={showOnTv} />
              ) : sidePage === TIERS_PAGE ? (
                <TiersView />
              ) : sideGuide === 'hangout' ? (
                <HangoutView code={hangoutCode} onGo={(code) => setSidePage(code ? `/h/${code}` : HANGOUT_PAGE)} isDark={theme === 'dark'} />
              ) : (
                <NotesView onOpenCloud={() => setCloudOpen(true)} />
              )}
            </Suspense>
          ) : showClub ? (
            <Suspense fallback={<LoadingNote>Opening your club…</LoadingNote>}>
              <ClubView
                page={clubPage}
                onPage={openClub}
                night={theme === 'dark'}
                onAuction={() => openAuction(true)}
                onDailyAuction={() => handlePlayDaily('football')}
                resume={clubPage === 'home' ? resume : null}
                isGuest={!user}
                onOpenCloud={() => setCloudOpen(true)}
              />
            </Suspense>
          ) : isStart ? (
            <HomeView
              resume={resume}
              crewToday={crewToday(user?.uid)}
              onOpenAuction={() => openAuction()}
              onOpenFootball={() => openClub()}
              onOpenMapple={() => openMapple()}
              onOpenCrew={openCrew}
              onOpenHangout={() => setSidePage(HANGOUT_PAGE)}
              onOpenTiers={() => setSidePage(TIERS_PAGE)}
              onPlayOwn={playOwn}
              night={theme === 'dark'}
            />
          ) : (
            <>
              {displayState.phase === 'SETUP' && (
                <SetupView
                  key={football ? 'football' : 'places'}
                  mode={setupMode}
                  onModeChange={setMode}
                  commission={football ? brief : commission}
                  onCommissionChange={football ? setBrief : setCommission}
                  hotPotato={football ? footballPotato : hotPotato}
                  onHotPotatoChange={football ? setFootballPotato : setHotPotato}
                  era={era}
                  onEraChange={setEra}
                  resume={resume}
                  initialBots={savedBots}
                  onlineName={settings.onlineName}
                  initialNames={savedNames}
                  initialBudget={savedBudget}
                  initialPicksPerPlayer={football ? squadSize : savedPicks}
                  playFormat={playFormat}
                  onPlayFormatChange={setPlayFormat}
                  initialRoomCode={initialUrlRoom}
                  onlineBusy={mp.busy}
                  onlineError={mp.error}
                  onClearOnlineError={mp.clearError}
                  onCreateOnlineRoom={handleCreateRoom}
                  onJoinOnlineRoom={handleJoinRoom}
                  onShowOnTv={showOnTv}
                  onStart={(...match) => {
                    mp.clearError();
                    handleStartGame(...match);
                  }}
                  onPlayDaily={handlePlayDaily}
                />
              )}

              {(displayState.phase === 'REVEALING' ||
                displayState.phase === 'BIDDING' ||
                displayState.phase === 'SOLD_BANNER' ||
                displayState.phase === 'UNSOLD_BANNER' ||
                displayState.phase === 'AUTO_AWARD') && (
                <AuctionStage
                  state={displayState}
                  onlineMode={inOnlineGame}
                  myPlayerId={mp.playerId}
                  isHost={mp.isHost}
                  connectedByPlayerId={connectedByPlayerId}
                  isDozing={mp.snapshot?.members.some((m) => m.id === mp.playerId && m.isDozing)}
                  autoAwardSync={inOnlineGame ? mp.snapshot?.autoAwardSync : null}
                  turnDeadlineAt={inOnlineGame ? mp.snapshot?.turnDeadlineAt : null}
                  turnDurationMs={inOnlineGame ? mp.snapshot?.turnDurationMs : 10000}
                  serverTime={inOnlineGame ? mp.snapshot?.serverTime : undefined}
                  myLimit={mp.snapshot?.myLimit}
                  onSetLimit={mp.setLimit}
                  myNote={mp.snapshot?.myNote}
                  stamp={mp.snapshot?.stamp}
                  onStamp={mp.sendStamp}
                  onPlaceBid={inOnlineGame ? mp.placeBid : handlePlaceBid}
                  onPass={inOnlineGame ? mp.pass : handlePass}
                  onUndo={inOnlineGame ? mp.undo : handleUndo}
                  onBotTurn={handleBotTurn}
                  paused={rulesOpen || soundOpen || cloudOpen || shortcutsOpen || confirmRestartOpen || leaving !== null}
                  onRevealComplete={inOnlineGame ? mp.revealComplete : handleRevealComplete}
                  onNextLot={inOnlineGame ? mp.nextLot : handleNextLot}
                  onRevealAutoPickSlot={inOnlineGame ? mp.revealAutoPickSlot : undefined}
                  isPaddle={isPaddle}
                  onShowEverything={showEverything}
                  onConfirmAutoAward={inOnlineGame ? mp.confirmAutoAward : handleConfirmAutoAward}
                  onStartRevealCeremony={
                    inOnlineGame ? mp.startRevealCeremony : handleStartRevealCeremony
                  }
                />
              )}

              {displayState.phase === 'REVEAL_CEREMONY' && (
                <RevealCeremony
                  mode={displayState.mode}
                  commission={displayState.commission}
                  taste={displayState.taste}
                  hotPotato={displayState.hotPotato}
                  players={displayState.players}
                  citiesPerPlayer={displayState.citiesPerPlayer}
                  revealedCityIds={displayState.revealedCityIds}
                  onRevealCityIds={handleRevealCityIds}
                  onFinishToResults={inOnlineGame ? mp.revealFinish : handleFinishToResults}
                  onlineMode={inOnlineGame}
                  isHost={mp.isHost}
                  revealSync={inOnlineGame ? mp.snapshot?.revealSync : null}
                  onSyncStep={mp.revealStep}
                  onSyncToggleAuto={mp.revealToggleAuto}
                  onSyncSetPace={mp.revealSetPace}
                  onSyncAll={mp.revealAll}
                />
              )}

              {displayState.phase === 'RESULTS' && (
                <Suspense fallback={<LoadingNote>Loading results…</LoadingNote>}>
                  <ResultsView
                    state={displayState}
                    onlineMode={inOnlineGame}
                    isHost={mp.isHost}
                    matchReceipt={inOnlineGame ? mp.snapshot?.matchReceipt ?? null : null}
                    cloudSyncStatus={lastSyncStatus}
                    onOpenCloud={() => setCloudOpen(true)}
                    clubKey={clubKeyOf(displayState, inOnlineGame ? mp.snapshot?.matchReceipt?.receiptId : undefined)}
                    clubSeat={inOnlineGame ? mp.playerId : displayState.players.find((p) => !p.bot)?.id}
                    onPlayAgain={inOnlineGame ? mp.playAgain : handlePlayAgainSamePlayers}
                    onRematchShuffled={
                      inOnlineGame ? mp.rematchShuffled : handleRematchShuffled
                    }
                    onEditSetup={inOnlineGame ? mp.backToLobby : handleConfirmRestart}
                  />
                </Suspense>
              )}
            </>
          )}
        </main>
      </div>

      {isQuiz || showCrew || sideGuide ? (
        <GuideModal guide={sideGuide ?? (showCrew ? 'crew' : 'mapple')} open={rulesOpen} onClose={() => setRulesOpen(false)} />
      ) : (
        <RulesModal guide={auctionGuide} open={rulesOpen} onClose={() => setRulesOpen(false)} />
      )}
      <CloudModal open={cloudOpen} onClose={() => setCloudOpen(false)} />

      <SoundModal open={soundOpen} onClose={() => setSoundOpen(false)} sound={sound} onChange={setSound} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <Modal open={confirmRestartOpen} onClose={() => setConfirmRestartOpen(false)} label={confirmText.title} className="max-w-md p-6">
        <h3 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{confirmText.title}</h3>
        <p className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">{confirmText.body}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <AtlasButton variant="paper" size="sm" onClick={() => setConfirmRestartOpen(false)}>
            {confirmText.stay}
          </AtlasButton>
          <AtlasButton variant="terracotta" size="sm" onClick={handleConfirmRestart}>
            {confirmText.leave}
          </AtlasButton>
        </div>
      </Modal>

      <Modal open={leaving !== null} onClose={closeLeaving} label="Leave Huhdle?" className="max-w-md p-6">
        <h3 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
          {leaving === 'stuck' ? 'Nothing to go back to' : 'Leave Huhdle?'}
        </h3>
        <p className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">
          {leaving === 'stuck' ? 'Huhdle was the first page in this tab. Close the tab to leave.' : 'You will go back to the page you came from.'}
        </p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <AtlasButton variant="forest" size="sm" onClick={closeLeaving}>
            Stay
          </AtlasButton>
          {leaving === 'ask' && (
            <AtlasButton
              variant="paper"
              size="sm"
              onClick={() => {
                setLeaving(null);
                leaveSite(() => setLeaving('stuck'));
              }}
            >
              Leave
            </AtlasButton>
          )}
        </div>
      </Modal>
    </div>
  );
}

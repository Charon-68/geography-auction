import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { SetupView } from './components/SetupView';
import { DailyView, type DailyPlay } from './components/DailyView';
import type { MapplePhase } from './components/mapple/MappleView';
import { OnlineEntryCard, OnlineLobbyView } from './components/OnlineLobby';
import { nextOpenerId, pushLot, takeLot } from './engine/hotPotato';
import { AuctionStage } from './components/AuctionStage';
import { RevealCeremony } from './components/RevealCeremony';
import { RulesModal } from './components/RulesModal';
import { CloudModal } from './components/CloudModal';
import { Modal } from './components/Modal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SoundModal } from './components/SoundModal';
import { LogoSplash } from './components/MeridianLogo';
import { AtlasButton } from './components/AtlasControls';
import {
  AuctionGameState,
  CITIES_PER_PLAYER,
  CommissionId,
  GameMode,
  MIN_BID,
  MIN_INCREMENT,
  PlayFormat,
  Player,
  STARTING_BUDGET,
} from './types/game';
import {
  collectCitiesForAutoAward,
  computeGameAnalytics,
  createNewGameState,
  drawNextCity,
  getEligiblePlayers,
  getNextEligiblePlayerId,
} from './engine/auction';
import { isTextField, openDialog, runShortcut } from './utils/shortcuts';
import { audio, loadSoundSettings, saveSoundSettings } from './utils/sound';
import { saveMatchRecord } from './utils/history';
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

// The charts are a quarter of the bundle, and only the results need them.
const loadResults = () => import('./components/ResultsView');
const ResultsView = lazy(() => loadResults().then((m) => ({ default: m.ResultsView })));

// Mapple brings its own detailed map.
const loadMapple = () => import('./components/mapple/MappleView');
const MappleView = lazy(() => loadMapple().then((m) => ({ default: m.MappleView })));
const RaceView = lazy(() => loadMapple().then((m) => ({ default: m.RaceView })));

const INITIAL_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora'];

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
const DAILY_PAGES: Record<string, DailyPlay> = { '/daily': 'daily', '/practice/cities': 'cities', '/practice/countries': 'countries' };
const isMapplePage = (path: string) => path === '/mapple' || path.startsWith('/mapple/');

/** Hot Potato: the sound and the undo step for a push or a take. */
function settlePotato(prev: AuctionGameState, next: AuctionGameState): AuctionGameState {
  if (next === prev) return prev;
  if (next.phase === 'SOLD_BANNER') {
    audio.playSold(next.lastSold?.playerName, undefined, next.lastSold?.city.name);
    return next;
  }
  audio.playBid(next.bidHistory.length);
  const { currentBid, highestBidderId, passedPlayerIds, activePlayerId, bidHistory } = prev;
  const step = { currentBid, highestBidderId, passedPlayerIds, activePlayerId, bidHistory };
  return { ...next, lotUndoStack: [...prev.lotUndoStack, step] };
}

function LoadingNote({ children }: { children: string }) {
  return (
    <p role="status" className="py-24 text-center text-sm text-[#434B3E] dark:text-[#B8B09E]">
      {children}
    </p>
  );
}

export default function App() {
  const initialUrlRoom = useMemo(() => readRoomCodeFromUrl(), []);
  const [showSplash, setShowSplash] = useState(true);
  // Fetched after the first screen, not at the end of a match: a deploy in between deletes the old file.
  useEffect(() => {
    void loadResults().catch(() => {}); // tried again when the results open
    void loadMapple().catch(() => {});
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
  /** Null while Mapple is closed. */
  const [mapple, setMapple] = useState<MapplePhase | null>(() =>
    isMapplePage(window.location.pathname) && !initialUrlRoom ? 'home' : null
  );
  const [mappleHome, setMappleHome] = useState(0);
  const [commission, setCommission] = useState<CommissionId>('classic');
  const [hotPotato, setHotPotato] = useState(false);
  const [mode, setMode] = useState<GameMode>('cities');
  const [savedNames, setSavedNames] = useState<string[]>(INITIAL_NAMES);
  const [savedBudget, setSavedBudget] = useState<number>(STARTING_BUDGET);
  const [savedPicks, setSavedPicks] = useState<number>(CITIES_PER_PLAYER);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('meridian_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [sound, setSound] = useState(loadSoundSettings);
  const [soundOpen, setSoundOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [lastSyncStatus, setLastSyncStatus] = useState<CloudSyncStatus | null>(null);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [leaving, setLeaving] = useState<'ask' | 'stuck' | null>(null);
  const { user, profile, refreshProfile, setCloudStatus } = useAuth();
  const localRecordedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('meridian_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const mp = useMultiplayerRoom();
  const inOnlineRoom = Boolean(mp.snapshot);
  const inOnlineLobby = Boolean(mp.snapshot && mp.snapshot.status === 'LOBBY');
  const inOnlineGame = Boolean(mp.snapshot && mp.snapshot.status === 'PLAYING' && mp.snapshot.gameState);
  const onlineRecordedKeyRef = useRef<string | null>(null);

  const [state, setState] = useState<AuctionGameState>(() => ({
    ...createNewGameState(INITIAL_NAMES, 'cities', true, true, STARTING_BUDGET, CITIES_PER_PLAYER),
    phase: 'SETUP',
  }));

  useEffect(() => {
    audio.apply(sound);
    saveSoundSettings(sound);
  }, [sound]);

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

  const closeLotAsSold = useCallback(
    (
      prev: AuctionGameState,
      winnerId: string,
      finalPrice: number,
      bidHistory: AuctionGameState['bidHistory']
    ): AuctionGameState => {
      if (!prev.currentCity) return prev;
      const city = prev.currentCity;
      const winner = prev.players.find((p) => p.id === winnerId);
      if (!winner) return prev;

      const updatedPlayers = prev.players.map((p) =>
        p.id === winnerId
          ? {
              ...p,
              balance: p.balance - finalPrice,
              cities: [
                ...p.cities,
                {
                  city,
                  price: finalPrice,
                  lotNumber: prev.lotNumber,
                  isFreeAutoAward: false,
                  bidCount: bidHistory.filter((b) => b.type === 'bid').length,
                },
              ],
            }
          : p
      );

      audio.playSold(winner.name, finalPrice, city.name);

      return {
        ...prev,
        phase: 'SOLD_BANNER',
        players: updatedPlayers,
        soldCount: prev.soldCount + 1,
        previousWinnerId: winnerId,
        currentBid: finalPrice,
        highestBidderId: winnerId,
        bidHistory,
        lotUndoStack: [],
        lastSold: {
          city,
          playerId: winnerId,
          playerName: winner.name,
          price: finalPrice,
          wasAutoAward: false,
          lotNumber: prev.lotNumber,
        },
        lastUnsold: null,
      };
    },
    []
  );

  const handleStartGame = useCallback(
    (
      names: string[],
      selectedMode: GameMode,
      startingBudget = savedBudget,
      picksPerPlayer = savedPicks
    ) => {
      setSavedNames(names);
      setMode(selectedMode);
      setSavedBudget(startingBudget);
      setSavedPicks(picksPerPlayer);
      const next = createNewGameState(
        names,
        selectedMode,
        sound.on,
        sound.voice,
        startingBudget,
        picksPerPlayer,
        commission,
        hotPotato
      );
      setState(next);
      audio.playReveal();
    },
    [sound.on, sound.voice, savedBudget, savedPicks, commission, hotPotato]
  );

  const handleStartFromHeader = () => {
    const form = document.getElementById('setup-form') as HTMLFormElement | null;
    if (form) {
      form.requestSubmit();
    } else {
      handleStartGame(savedNames, mode, savedBudget, savedPicks);
    }
  };

  const handleScrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRevealComplete = useCallback(() => {
    setState((prev) => (prev.phase === 'REVEALING' ? { ...prev, phase: 'BIDDING' } : prev));
  }, []);

  const handlePlaceBid = useCallback(
    (amount: number) => {
      setState((prev) => {
        if (prev.phase !== 'BIDDING' || !prev.currentCity) return prev;
        if (prev.hotPotato) return settlePotato(prev, pushLot(prev, amount));
        const bidder = prev.players.find((p) => p.id === prev.activePlayerId);
        if (!bidder) return prev;

        const minReq = prev.currentBid === 0 ? MIN_BID : prev.currentBid + MIN_INCREMENT;
        if (amount < minReq || amount > bidder.balance) return prev;

        const snapshot = {
          currentBid: prev.currentBid,
          highestBidderId: prev.highestBidderId,
          passedPlayerIds: prev.passedPlayerIds,
          activePlayerId: prev.activePlayerId,
          bidHistory: prev.bidHistory,
        };

        const nextHistory: AuctionGameState['bidHistory'] = [
          ...prev.bidHistory,
          { playerId: bidder.id, playerName: bidder.name, amount, type: 'bid' },
        ];

        const nextPassed = [...prev.passedPlayerIds];
        let searchFrom = bidder.id;
        let nextActive: string | null = null;

        for (let guard = 0; guard < prev.players.length; guard++) {
          const candidateId = getNextEligiblePlayerId(
            prev.players,
            searchFrom,
            [...nextPassed, bidder.id],
            prev.citiesPerPlayer
          );
          if (!candidateId) {
            nextActive = null;
            break;
          }
          const candidate = prev.players.find((p) => p.id === candidateId);
          if (!candidate) break;
          if (candidate.balance < amount + MIN_INCREMENT) {
            nextPassed.push(candidate.id);
            nextHistory.push({
              playerId: candidate.id,
              playerName: candidate.name,
              amount: 0,
              type: 'pass',
            });
            searchFrom = candidate.id;
          } else {
            nextActive = candidate.id;
            break;
          }
        }

        if (!nextActive) {
          return closeLotAsSold(prev, bidder.id, amount, nextHistory);
        }

        const bidCount = nextHistory.filter((b) => b.type === 'bid').length;
        audio.playBid(bidCount);

        return {
          ...prev,
          currentBid: amount,
          highestBidderId: bidder.id,
          passedPlayerIds: nextPassed,
          activePlayerId: nextActive,
          bidHistory: nextHistory,
          lotUndoStack: [...prev.lotUndoStack, snapshot],
        };
      });
    },
    [closeLotAsSold]
  );

  const handlePass = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== 'BIDDING' || !prev.currentCity) return prev;
      if (prev.hotPotato) return settlePotato(prev, takeLot(prev));
      const passer = prev.players.find((p) => p.id === prev.activePlayerId);
      if (!passer) return prev;

      const snapshot = {
        currentBid: prev.currentBid,
        highestBidderId: prev.highestBidderId,
        passedPlayerIds: prev.passedPlayerIds,
        activePlayerId: prev.activePlayerId,
        bidHistory: prev.bidHistory,
      };

      const nextPassed = [...prev.passedPlayerIds, passer.id];
      const nextHistory: AuctionGameState['bidHistory'] = [
        ...prev.bidHistory,
        { playerId: passer.id, playerName: passer.name, amount: 0, type: 'pass' },
      ];

      if (prev.highestBidderId) {
        const nextActive = getNextEligiblePlayerId(
          prev.players,
          passer.id,
          [...nextPassed, prev.highestBidderId],
          prev.citiesPerPlayer
        );
        if (!nextActive) {
          return closeLotAsSold(prev, prev.highestBidderId, prev.currentBid, nextHistory);
        }
        audio.playPass();
        return {
          ...prev,
          passedPlayerIds: nextPassed,
          activePlayerId: nextActive,
          bidHistory: nextHistory,
          lotUndoStack: [...prev.lotUndoStack, snapshot],
        };
      }

      const nextActive = getNextEligiblePlayerId(
        prev.players,
        passer.id,
        nextPassed,
        prev.citiesPerPlayer
      );
      if (!nextActive) {
        audio.playUnsold();
        return {
          ...prev,
          phase: 'UNSOLD_BANNER',
          passedPlayerIds: nextPassed,
          bidHistory: nextHistory,
          lotUndoStack: [],
          lastUnsold: prev.currentCity,
          lastSold: null,
          unsoldHistory: [
            ...prev.unsoldHistory,
            {
              city: prev.currentCity,
              lotNumber: prev.lotNumber,
              isReplacement: prev.isReplacementLot,
            },
          ],
        };
      }

      audio.playPass();
      return {
        ...prev,
        passedPlayerIds: nextPassed,
        activePlayerId: nextActive,
        bidHistory: nextHistory,
        lotUndoStack: [...prev.lotUndoStack, snapshot],
      };
    });
  }, [closeLotAsSold]);

  const handleUndo = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== 'BIDDING' || prev.lotUndoStack.length === 0) return prev;
      const snapshot = prev.lotUndoStack[prev.lotUndoStack.length - 1];
      return {
        ...prev,
        currentBid: snapshot.currentBid,
        highestBidderId: snapshot.highestBidderId,
        passedPlayerIds: snapshot.passedPlayerIds,
        activePlayerId: snapshot.activePlayerId,
        bidHistory: snapshot.bidHistory,
        lotUndoStack: prev.lotUndoStack.slice(0, -1),
      };
    });
  }, []);

  const advanceAfterResolution = useCallback(
    (
      prev: AuctionGameState,
      players: Player[],
      deck: AuctionGameState['deck'],
      reserveDeck: AuctionGameState['reserveDeck'],
      soldCount: number,
      lotNumber: number,
      wasUnsold: boolean
    ): AuctionGameState => {
      const eligible = getEligiblePlayers(players, prev.citiesPerPlayer);

      if (eligible.length === 0) {
        audio.playScoreReveal(true);
        return {
          ...prev,
          players,
          deck,
          reserveDeck,
          soldCount,
          lotNumber,
          currentCity: null,
          phase: 'REVEAL_CEREMONY',
          autoAwardQueue: null,
        };
      }

      if (eligible.length === 1) {
        const sole = eligible[0];
        const needed = prev.citiesPerPlayer - sole.cities.length;
        const collected = collectCitiesForAutoAward(needed, null, deck, reserveDeck);
        audio.playReveal();
        return {
          ...prev,
          players,
          deck: collected.deck,
          reserveDeck: collected.reserveDeck,
          soldCount,
          lotNumber,
          currentCity: null,
          phase: 'AUTO_AWARD',
          autoAwardQueue: {
            playerId: sole.id,
            playerName: sole.name,
            cities: collected.awarded,
            reason: 'last_eligible',
          },
          bidHistory: [],
          passedPlayerIds: [],
          currentBid: 0,
          highestBidderId: null,
        };
      }

      const anyoneCanOpen = eligible.some((p) => p.balance >= MIN_BID);
      if (!anyoneCanOpen) {
        const target = [...eligible].sort((a, b) => a.cities.length - b.cities.length)[0];
        const collected = collectCitiesForAutoAward(1, null, deck, reserveDeck);
        audio.playReveal();
        return {
          ...prev,
          players,
          deck: collected.deck,
          reserveDeck: collected.reserveDeck,
          soldCount,
          lotNumber,
          currentCity: null,
          phase: 'AUTO_AWARD',
          autoAwardQueue: {
            playerId: target.id,
            playerName: target.name,
            cities: collected.awarded,
            reason: 'no_funds',
          },
          bidHistory: [],
          passedPlayerIds: [],
          currentBid: 0,
          highestBidderId: null,
        };
      }

      const drawn = drawNextCity(deck, reserveDeck);
      if (!drawn.city) {
        return {
          ...prev,
          players,
          deck: drawn.deck,
          reserveDeck: drawn.reserveDeck,
          soldCount,
          phase: 'REVEAL_CEREMONY',
        };
      }

      const openingPlayerId = nextOpenerId(prev, players, wasUnsold);

      audio.playReveal();

      return {
        ...prev,
        players,
        deck: drawn.deck,
        reserveDeck: drawn.reserveDeck,
        soldCount,
        lotNumber: lotNumber + 1,
        currentCity: drawn.city,
        isReplacementLot: wasUnsold,
        openingPlayerId,
        activePlayerId: openingPlayerId,
        currentBid: 0,
        highestBidderId: null,
        passedPlayerIds: [],
        bidHistory: [],
        lotUndoStack: [],
        lastSold: null,
        lastUnsold: null,
        autoAwardQueue: null,
        phase: 'REVEALING',
      };
    },
    []
  );

  const handleNextLot = useCallback(() => {
    setState((prev) => {
      const wasUnsold = prev.phase === 'UNSOLD_BANNER';
      return advanceAfterResolution(
        prev,
        prev.players,
        prev.deck,
        prev.reserveDeck,
        prev.soldCount,
        prev.lotNumber,
        wasUnsold
      );
    });
  }, [advanceAfterResolution]);

  useEffect(() => {
    if (inOnlineRoom) {
      audio.setAnnouncementEndHandler(null);
      return;
    }
    audio.setAnnouncementEndHandler(() => {
      setState((prev) => {
        if (prev.phase !== 'SOLD_BANNER' && prev.phase !== 'UNSOLD_BANNER') return prev;
        return advanceAfterResolution(
          prev,
          prev.players,
          prev.deck,
          prev.reserveDeck,
          prev.soldCount,
          prev.lotNumber,
          prev.phase === 'UNSOLD_BANNER'
        );
      });
    });
    return () => {
      audio.setAnnouncementEndHandler(null);
    };
  }, [advanceAfterResolution, inOnlineRoom]);

  const handleConfirmAutoAward = useCallback(() => {
    setState((prev) => {
      if (!prev.autoAwardQueue) return prev;
      const { playerId, cities } = prev.autoAwardQueue;
      const startLot = prev.lotNumber + 1;
      const updatedPlayers = prev.players.map((p) => {
        if (p.id !== playerId) return p;
        return {
          ...p,
          cities: [
            ...p.cities,
            ...cities.map((c, idx) => ({
              city: c,
              price: 0,
              lotNumber: startLot + idx,
              isFreeAutoAward: true,
              bidCount: 0,
            })),
          ],
        };
      });

      const nextSoldCount = prev.soldCount + cities.length;
      const nextLotNum = prev.lotNumber + cities.length;
      audio.playSold();

      return advanceAfterResolution(
        prev,
        updatedPlayers,
        prev.deck,
        prev.reserveDeck,
        nextSoldCount,
        nextLotNum,
        false
      );
    });
  }, [advanceAfterResolution]);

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

    if (user) {
      void saveLocalMatchToCloud(user, {
        matchId: `loc_${Date.now()}_${user.uid.slice(0, 8)}`,
        mode: state.mode,
        commission: state.commission,
        hotPotato: state.hotPotato,
        championName: champ.player.name,
        championScore: champ.totalScore,
        playerScore: champ.totalScore,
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
    setDaily((prev) => ({ play, round: (prev?.round ?? 0) + 1 })); // a new round deals new practice lots
    window.scrollTo({ top: 0 });
  };

  const showMapple = !inOnlineRoom && mapple !== null;

  const leaveRoom = () => {
    mp.leaveRoom();
    setLinkRoom('');
  };

  const isStart = !inOnlineRoom && !showMapple && !showDaily && state.phase === 'SETUP';
  /** Leaving now would lose something: a room, a running quiz, an auction or its results. The Daily saves itself. */
  const asksFirst = inOnlineRoom || (showMapple ? mapple === 'playing' : !showDaily && !isStart);

  const resetToSetup = () =>
    setState({
      ...createNewGameState(savedNames, mode, sound.on, sound.voice, savedBudget, savedPicks, commission, hotPotato),
      phase: 'SETUP',
    });

  const leavePage = () => {
    if (inOnlineRoom) leaveRoom();
    else if (showMapple && mapple === 'home') setMapple(null);
    else if (showMapple) setMappleHome((n) => n + 1);
    else if (showDaily) setDaily(null);
    else resetToSetup();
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

  const openMapple = () => {
    mp.clearError();
    setMapple('home');
  };

  const trail = [linkRoom ? `/?room=${linkRoom}` : '/'];
  if (mapple !== null) trail.push('/mapple');
  else if (daily) trail.push(daily.play === 'daily' ? '/daily' : `/practice/${daily.play}`);
  if (mp.snapshot) trail.push(`/?room=${mp.snapshot.roomCode}`);
  else if (showMapple && mapple !== 'home') trail.push('/mapple/play');
  else if (!showMapple && !showDaily && !isStart) trail.push(state.phase === 'RESULTS' ? '/results' : '/play');

  usePages(
    trail,
    () => {
      const answer = goBack();
      if (answer === 'leave') setLeaving('ask');
      return answer;
    },
    (path) => {
      if (!isStart) return false;
      if (path === '/mapple') openMapple();
      else if (DAILY_PAGES[path]) handlePlayDaily(DAILY_PAGES[path]);
      else return false;
      return true;
    }
  );
  const closeLeaving = () => {
    setLeaving(null);
    stayOnSite();
  };

  const section = mp.snapshot ? 'room' : trail[1] ?? '/';
  const isFirstSection = useRef(true);
  useEffect(() => {
    if (!isFirstSection.current) audio.playPage();
    isFirstSection.current = false;
  }, [section]);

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
  const handleCreateRoom = (playerName: string, settings: Partial<RoomSettings>) =>
    withIdToken((token) => mp.createRoom(playerName, settings, token));
  const handleJoinRoom = (roomCode: string, playerName: string) =>
    withIdToken((token) => mp.joinRoom(roomCode, playerName, token));

  const handlePlayAgainSamePlayers = () => {
    handleStartGame(
      state.players.map((p) => p.name),
      state.mode,
      state.startingBudget,
      state.citiesPerPlayer
    );
  };

  const handleRematchShuffled = () => {
    const names = state.players.map((p) => p.name);
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    handleStartGame(names, state.mode, state.startingBudget, state.citiesPerPlayer);
  };

  const displayState = inOnlineGame && mp.snapshot?.gameState ? mp.snapshot.gameState : state;

  const inQuiz = mp.snapshot?.race || (showMapple && mapple !== 'home');
  const scene: MusicScene = inQuiz
    ? 'quiz'
    : showDaily
      ? 'auction'
      : inOnlineLobby || showMapple || displayState.phase === 'SETUP'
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
      ? mode
      : displayState.mode;

  const confirmText = inOnlineRoom
    ? { title: 'Leave online room?', body: 'You will exit the room and return to the start screen.', stay: 'Stay', leave: 'Leave Room' }
    : showMapple
      ? {
          title: 'Leave this quiz?',
          body: 'Your answers so far will not be saved. To see your result, press Give up instead.',
          stay: 'Keep Playing',
          leave: 'Leave',
        }
      : displayState.phase === 'RESULTS'
        ? { title: 'Leave the results?', body: 'You will return to the start screen.', stay: 'Stay', leave: 'Leave' }
        : {
            title: 'Leave current auction?',
            body: `Your current bids and claimed ${
              displayState.mode === 'countries' ? 'countries' : 'cities'
            } will be cleared and you will return to the player ledger.`,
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
      ? `${activeMode === 'countries' ? 'Countries' : 'Cities'} · Reveal Ceremony`
      : displayState.phase === 'RESULTS'
        ? `${activeMode === 'countries' ? 'Countries' : 'Cities'} · Final Results`
        : undefined;

  return (
    <div className="relative min-h-screen bg-[#F2E9D5] text-[#1F2922] dark:bg-[#0E141B] dark:text-[#EAE3D2] flex flex-col transition-colors duration-250">
      {/* Subtle tactile printed paper grain overlay */}
      <div aria-hidden="true" className="paper-grain-overlay" />

      {/* Atlas frontispiece intro */}
      {showSplash && <LogoSplash onDone={() => setShowSplash(false)} />}

      <div className="relative z-10 flex min-h-screen flex-col">
        <TopBar
          phase={inOnlineLobby || mp.snapshot?.race || showDaily || showMapple ? 'REVEALING' : displayState.phase}
          mode={activeMode}
          theme={theme}
          soundEnabled={sound.on}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onToggleSound={() => setSound((s) => ({ ...s, on: !s.on }))}
          onOpenSound={() => setSoundOpen(true)}
          backTo={showMapple && mapple !== 'home' ? 'Mapple' : showMapple || showDaily ? 'Meridian' : undefined}
          onOpenRules={showMapple || mp.snapshot?.settings.quiz ? undefined : () => setRulesOpen(true)}
          onOpenCloud={() => setCloudOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          accountInitial={
            user
              ? (profile?.displayName || user.displayName || 'P').slice(0, 1).toUpperCase()
              : null
          }
          onRequestRestart={handleRequestRestart}
          lotProgressText={showMapple ? 'Mapple' : showDaily ? (daily.play === 'daily' ? 'Daily' : 'Practice') : lotProgressText}
          hideHeaderStart={!inOnlineRoom && playFormat !== 'local'}
          restartLabel={inOnlineRoom ? 'Leave Room' : 'New Game'}
          startLabel={hotPotato ? 'Start Game' : undefined}
          onStartFromHeader={handleStartFromHeader}
          onScrollToSection={handleScrollToSection}
        />

        <main className="flex-1">
          {inOnlineLobby && mp.snapshot ? (
            <OnlineLobbyView
              snapshot={mp.snapshot}
              playerId={mp.playerId}
              isHost={mp.isHost}
              connectionState={mp.connectionState}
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
          ) : showMapple ? (
            <Suspense fallback={<LoadingNote>Loading the map…</LoadingNote>}>
              <MappleView
                onPhase={setMapple}
                homeSignal={mappleHome}
                onOpenCloud={() => setCloudOpen(true)}
                onClearError={mp.clearError}
                renderRace={(quiz) => (
                  <OnlineEntryCard
                    settings={{ quiz }}
                    defaultName={savedNames[0]}
                    busy={mp.busy}
                    error={mp.error}
                    onClearError={mp.clearError}
                    onCreateRoom={handleCreateRoom}
                    onJoinRoom={handleJoinRoom}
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
          ) : (
            <>
              {displayState.phase === 'SETUP' && (
                <SetupView
                  mode={mode}
                  onModeChange={setMode}
                  commission={commission}
                  onCommissionChange={setCommission}
                  hotPotato={hotPotato}
                  onHotPotatoChange={setHotPotato}
                  initialNames={savedNames}
                  initialBudget={savedBudget}
                  initialPicksPerPlayer={savedPicks}
                  playFormat={playFormat}
                  onPlayFormatChange={setPlayFormat}
                  initialRoomCode={initialUrlRoom}
                  onlineBusy={mp.busy}
                  onlineError={mp.error}
                  onClearOnlineError={mp.clearError}
                  onCreateOnlineRoom={handleCreateRoom}
                  onJoinOnlineRoom={handleJoinRoom}
                  onStart={handleStartGame}
                  onPlayDaily={handlePlayDaily}
                  onOpenMapple={openMapple}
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
                  onRevealComplete={inOnlineGame ? mp.revealComplete : handleRevealComplete}
                  onNextLot={inOnlineGame ? mp.nextLot : handleNextLot}
                  onRevealAutoPickSlot={inOnlineGame ? mp.revealAutoPickSlot : undefined}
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

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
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

      <Modal open={leaving !== null} onClose={closeLeaving} label="Leave Meridian?" className="max-w-md p-6">
        <h3 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
          {leaving === 'stuck' ? 'Nothing to go back to' : 'Leave Meridian?'}
        </h3>
        <p className="mt-2 text-sm text-[#434B3E] dark:text-[#B8B09E]">
          {leaving === 'stuck' ? 'Meridian was the first page in this tab. Close the tab to leave.' : 'You will go back to the page you came from.'}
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

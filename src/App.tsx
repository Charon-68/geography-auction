import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TopBar } from './components/TopBar';
import { SetupView } from './components/SetupView';
import { AuctionStage } from './components/AuctionStage';
import { RevealCeremony } from './components/RevealCeremony';
import { ResultsView } from './components/ResultsView';
import { RulesModal } from './components/RulesModal';
import { LogoSplash } from './components/MeridianLogo';
import { AtlasButton } from './components/AtlasControls';
import {
  AuctionGameState,
  CITIES_PER_PLAYER,
  GameMode,
  MIN_BID,
  MIN_INCREMENT,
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
  getOpeningPlayerId,
} from './engine/auction';
import { audio } from './utils/sound';
import { saveMatchRecord } from './utils/history';

const INITIAL_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora'];

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [mode, setMode] = useState<GameMode>('cities');
  const [savedNames, setSavedNames] = useState<string[]>(INITIAL_NAMES);
  const [savedBudget, setSavedBudget] = useState<number>(STARTING_BUDGET);
  const [savedPicks, setSavedPicks] = useState<number>(CITIES_PER_PLAYER);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  const [state, setState] = useState<AuctionGameState>(() => ({
    ...createNewGameState(INITIAL_NAMES, 'cities', true, true, STARTING_BUDGET, CITIES_PER_PLAYER),
    phase: 'SETUP',
  }));

  useEffect(() => {
    audio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    audio.setVoiceEnabled(voiceEnabled);
  }, [voiceEnabled]);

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
        soundEnabled,
        voiceEnabled,
        startingBudget,
        picksPerPlayer
      );
      setState(next);
      audio.playReveal();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [soundEnabled, voiceEnabled, savedBudget, savedPicks]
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

      const preferredOpener = wasUnsold ? prev.openingPlayerId : prev.previousWinnerId;
      const openingPlayerId = getOpeningPlayerId(players, preferredOpener, prev.citiesPerPlayer);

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
  }, [advanceAfterResolution]);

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
    setState((prev) => {
      const analytics = computeGameAnalytics(
        prev.players,
        prev.citiesPerPlayer,
        prev.startingBudget
      );
      const champ = analytics.standings[0];
      if (champ) {
        saveMatchRecord({
          id: `${Date.now()}-${prev.mode}-${champ.player.name}`,
          playedAt: new Date().toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          }),
          mode: prev.mode,
          championName: champ.player.name,
          championScore: champ.totalScore,
          playerCount: prev.players.length,
          mvpName: analytics.mvpCity?.city.name ?? '—',
          mvpScore: analytics.mvpCity?.city.total ?? 0,
        });
      }
      return { ...prev, phase: 'RESULTS' };
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleRequestRestart = () => {
    if (state.phase === 'SETUP' || state.phase === 'RESULTS') {
      setState({
        ...createNewGameState(savedNames, mode, soundEnabled, voiceEnabled, savedBudget, savedPicks),
        phase: 'SETUP',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setConfirmRestartOpen(true);
  };

  const handleConfirmRestart = () => {
    setConfirmRestartOpen(false);
    setState({
      ...createNewGameState(savedNames, mode, soundEnabled, voiceEnabled, savedBudget, savedPicks),
      phase: 'SETUP',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

  const activeMode = state.phase === 'SETUP' ? mode : state.mode;

  const lotProgressText =
    state.phase === 'REVEAL_CEREMONY'
      ? `${activeMode === 'countries' ? 'Countries' : 'Cities'} · Reveal Ceremony`
      : state.phase === 'RESULTS'
        ? `${activeMode === 'countries' ? 'Countries' : 'Cities'} · Final Results`
        : undefined;

  return (
    <div className="relative min-h-screen bg-[#F2E9D5] text-[#1F2922] flex flex-col">
      {/* Subtle tactile printed paper grain overlay */}
      <div aria-hidden="true" className="paper-grain-overlay" />

      {/* Atlas frontispiece intro */}
      {showSplash && <LogoSplash onDone={() => setShowSplash(false)} />}

      <div className="relative z-10 flex min-h-screen flex-col">
        <TopBar
          phase={state.phase}
          mode={activeMode}
          soundEnabled={soundEnabled}
          voiceEnabled={voiceEnabled}
          onToggleSound={() => setSoundEnabled((v) => !v)}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          onOpenRules={() => setRulesOpen(true)}
          onRequestRestart={handleRequestRestart}
          lotProgressText={lotProgressText}
          onStartFromHeader={handleStartFromHeader}
          onScrollToSection={handleScrollToSection}
        />

        <main className="flex-1">
          {state.phase === 'SETUP' && (
            <SetupView
              mode={mode}
              onModeChange={setMode}
              initialNames={savedNames}
              initialBudget={savedBudget}
              initialPicksPerPlayer={savedPicks}
              onStart={handleStartGame}
            />
          )}

          {(state.phase === 'REVEALING' ||
            state.phase === 'BIDDING' ||
            state.phase === 'SOLD_BANNER' ||
            state.phase === 'UNSOLD_BANNER' ||
            state.phase === 'AUTO_AWARD') && (
            <AuctionStage
              state={state}
              onPlaceBid={handlePlaceBid}
              onPass={handlePass}
              onUndo={handleUndo}
              onRevealComplete={handleRevealComplete}
              onNextLot={handleNextLot}
              onConfirmAutoAward={handleConfirmAutoAward}
              onStartRevealCeremony={handleStartRevealCeremony}
            />
          )}

          {state.phase === 'REVEAL_CEREMONY' && (
            <RevealCeremony
              mode={state.mode}
              players={state.players}
              citiesPerPlayer={state.citiesPerPlayer}
              revealedCityIds={state.revealedCityIds}
              onRevealCityIds={handleRevealCityIds}
              onFinishToResults={handleFinishToResults}
            />
          )}

          {state.phase === 'RESULTS' && (
            <ResultsView
              state={state}
              onPlayAgain={handlePlayAgainSamePlayers}
              onRematchShuffled={handleRematchShuffled}
              onEditSetup={handleConfirmRestart}
            />
          )}
        </main>
      </div>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {/* Custom Restart Confirmation Modal */}
      <AnimatePresence>
        {confirmRestartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2922]/55 p-4"
            onClick={() => setConfirmRestartOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md atlas-plate rounded-xl p-6"
            >
              <h3 className="font-display-soft text-2xl font-bold text-[#1F2922]">
                Leave current auction?
              </h3>
              <p className="mt-2 text-sm text-[#434B3E]">
                Your current bids and claimed{' '}
                {state.mode === 'countries' ? 'countries' : 'cities'} will be cleared and you will
                return to the player ledger.
              </p>
              <div className="mt-6 flex items-center justify-end gap-3">
                <AtlasButton
                  variant="paper"
                  size="sm"
                  onClick={() => setConfirmRestartOpen(false)}
                >
                  Keep Playing
                </AtlasButton>
                <AtlasButton variant="terracotta" size="sm" onClick={handleConfirmRestart}>
                  Start Fresh
                </AtlasButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

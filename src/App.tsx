import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TopBar } from './components/TopBar';
import { SetupView } from './components/SetupView';
import { AuctionStage } from './components/AuctionStage';
import { RevealCeremony } from './components/RevealCeremony';
import { ResultsView } from './components/ResultsView';
import { RulesModal } from './components/RulesModal';
import { SpaceGlobeScene } from './components/SpaceGlobeScene';
import { StarCursorTracer } from './components/StarCursorTracer';
import { LogoSplash } from './components/MeridianLogo';
import { GlassPanel, JellyButton, LiquidGlassDefs } from './components/LiquidGlass';
import {
  AuctionGameState,
  CITIES_PER_PLAYER,
  GameMode,
  MIN_BID,
  MIN_INCREMENT,
  Player,
} from './types/game';
import {
  collectCitiesForAutoAward,
  createNewGameState,
  drawNextCity,
  getEligiblePlayers,
  getNextEligiblePlayerId,
  getOpeningPlayerId,
} from './engine/auction';
import { audio } from './utils/sound';

const INITIAL_NAMES = ['Aarav', 'Maya', 'Julian', 'Sora'];

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [mode, setMode] = useState<GameMode>('cities');
  const [savedNames, setSavedNames] = useState<string[]>(INITIAL_NAMES);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);

  const [state, setState] = useState<AuctionGameState>(() => ({
    ...createNewGameState(INITIAL_NAMES, 'cities', true, true),
    phase: 'SETUP',
  }));

  useEffect(() => {
    audio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    audio.setVoiceEnabled(voiceEnabled);
  }, [voiceEnabled]);

  const bumpPulse = () => setPulseKey((k) => k + 1);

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
      bumpPulse();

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
    (names: string[], selectedMode: GameMode) => {
      setSavedNames(names);
      setMode(selectedMode);
      const next = createNewGameState(names, selectedMode, soundEnabled, voiceEnabled);
      setState(next);
      audio.playReveal();
      bumpPulse();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [soundEnabled, voiceEnabled]
  );

  const handleStartFromHeader = () => {
    const form = document.getElementById('setup-form') as HTMLFormElement | null;
    if (form) {
      form.requestSubmit();
    } else {
      handleStartGame(savedNames, mode);
    }
  };

  const handleScrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRevealComplete = useCallback(() => {
    setState((prev) => (prev.phase === 'REVEALING' ? { ...prev, phase: 'BIDDING' } : prev));
  }, []);

  const handleForceHammerSold = useCallback(() => {
    setState((prev) => {
      if (prev.phase !== 'BIDDING' || !prev.highestBidderId) return prev;
      return closeLotAsSold(prev, prev.highestBidderId, prev.currentBid, prev.bidHistory);
    });
  }, [closeLotAsSold]);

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
        bumpPulse();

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
      bumpPulse();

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
    bumpPulse();
    setState((prev) => ({ ...prev, revealedCityIds: ids }));
  }, []);

  const handleFinishToResults = useCallback(() => {
    audio.playVictory();
    setState((prev) => ({ ...prev, phase: 'RESULTS' }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleRequestRestart = () => {
    if (state.phase === 'SETUP' || state.phase === 'RESULTS') {
      setState({
        ...createNewGameState(savedNames, mode, soundEnabled, voiceEnabled),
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
      ...createNewGameState(savedNames, mode, soundEnabled, voiceEnabled),
      phase: 'SETUP',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlayAgainSamePlayers = () => {
    handleStartGame(
      state.players.map((p) => p.name),
      state.mode
    );
  };

  const activeMode = state.phase === 'SETUP' ? mode : state.mode;
  const sceneVariant =
    state.phase === 'SETUP'
      ? 'hero'
      : state.phase === 'RESULTS' || state.phase === 'REVEAL_CEREMONY'
        ? 'results'
        : 'stage';

  const lotProgressText =
    state.phase === 'REVEAL_CEREMONY'
      ? `${activeMode === 'countries' ? 'Countries' : 'Cities'} · Reveal Ceremony`
      : state.phase === 'RESULTS'
        ? `${activeMode === 'countries' ? 'Countries' : 'Cities'} · Final Results`
        : `${activeMode === 'countries' ? 'Countries' : 'Cities'} · ${state.soldCount}/${state.totalTargetLots} Sold · Lot ${state.lotNumber} · ${CITIES_PER_PLAYER} each`;

  return (
    <div className="relative min-h-screen bg-black text-[#F5F2EB] flex flex-col">
      {/* Hidden SVG refraction filter definitions for Liquid Glass optics */}
      <LiquidGlassDefs />

      {/* Pitch-Black 3D Three.js Meridian Globe & Twinkling Starfield */}
      <SpaceGlobeScene pulseKey={pulseKey} mode={activeMode} variant={sceneVariant} />

      {/* Twinkling Starlight Cursor Tracer */}
      <StarCursorTracer mode={activeMode} />

      {/* Animated Meridian Logo Splash Intro */}
      {showSplash && <LogoSplash onDone={() => setShowSplash(false)} />}

      {/* Foreground App Shell */}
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
              onForceHammerSold={handleForceHammerSold}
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
            onClick={() => setConfirmRestartOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 26 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md"
            >
              <GlassPanel className="p-6">
                <h3 className="font-display text-xl font-semibold text-white">
                  Leave current auction?
                </h3>
                <p className="mt-2 text-sm text-[#98A2B3]">
                  Your current bids and acquired{' '}
                  {state.mode === 'countries' ? 'countries' : 'cities'} will be cleared and you’ll
                  return to table setup.
                </p>
                <div className="mt-6 flex items-center justify-end gap-3">
                  <JellyButton
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmRestartOpen(false)}
                  >
                    Keep Playing
                  </JellyButton>
                  <JellyButton variant="danger" size="sm" onClick={handleConfirmRestart}>
                    Start Fresh
                  </JellyButton>
                </div>
              </GlassPanel>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

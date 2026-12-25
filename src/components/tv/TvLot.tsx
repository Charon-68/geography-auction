import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { lastPushes } from '../../engine/hotPotato';
import { STAMPS, type RoomSnapshot } from '../../types/multiplayer';
import type { AuctionGameState, Player } from '../../types/game';
import { playerInk } from '../../utils/ink';
import { audio } from '../../utils/sound';
import { RollingCurrency } from '../AuctionStage';
import { CommissionNote } from '../Commission';
import { BODY, HEADING, MUTED } from '../DailyView';
import { LotCard, lotOnShow } from '../LotCard';
import { useLatestStamp } from '../OnlineDesk';
import { PlayerArt } from '../Tabletop';
import { Pitch } from '../football/Pitch';
import { WorldAtlasMap } from '../WorldAtlasMap';
import { useTicking, useTimeLeft } from './clock';

/** The one line that says what is going on, and the figure it is about. */
function news(state: AuctionGameState): { text: string; player?: Player } {
  const find = (id?: string | null) => state.players.find((p) => p.id === id);
  if (state.phase === 'SOLD_BANNER' && state.lastSold) {
    const { playerName, playerId } = state.lastSold;
    return { text: `${playerName} ${!state.hotPotato ? 'wins!' : state.currentBid > 0 ? 'is stuck' : 'keeps it'}`, player: find(playerId) };
  }
  if (state.phase === 'UNSOLD_BANNER') return { text: 'All passed' };
  if (state.isSealedLot) return { text: 'One secret bid each' };
  if (state.phase === 'REVEALING') {
    const opener = find(state.openingPlayerId);
    return { text: `${opener?.name} ${state.hotPotato ? 'starts' : 'opens'}`, player: opener };
  }
  const active = find(state.activePlayerId);
  return { text: active?.name ?? '', player: active };
}

export function TvLot({ snapshot, night }: { snapshot: RoomSnapshot; night: boolean }) {
  const state = snapshot.gameState!;
  const { hotPotato, players, citiesPerPlayer } = state;
  const lot = lotOnShow(state);
  const isBidding = state.phase === 'BIDDING';
  const isSold = state.phase === 'SOLD_BANNER';
  const leader = players.find((p) => p.id === (isSold ? state.lastSold?.playerId : state.highestBidderId));
  const price = isSold && !hotPotato ? state.lastSold!.price : state.currentBid;
  const { text, player } = news(state);

  const left = useTimeLeft(isBidding ? snapshot.turnDeadlineAt : null, snapshot.serverTime);
  useTicking(left);
  const share = left === null ? 0 : Math.min(1, left / (snapshot.turnDurationMs ?? 10_000));

  const revealedId = state.phase === 'REVEALING' ? state.currentCity?.id : undefined;
  useEffect(() => {
    if (revealedId) audio.playPlace(revealedId);
  }, [revealedId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <h1 className="sr-only">
        Lot {state.lotNumber}: {lot?.name}
      </h1>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1.22fr_1fr]">
        <div className="tv-postcard flex min-h-72 flex-col">
          <LotCard state={state} lot={lot} aspectClass="h-full" />
        </div>
        <div className="flex min-h-0 flex-col gap-4">
          <div className="flex min-h-40 flex-1 items-center overflow-hidden rounded-xl">
            {state.mode === 'footballers' ? (
              <Pitch player={player ?? leader ?? players[0]} size={citiesPerPlayer} isLarge className="tv-pitch h-full w-full" />
            ) : (
              <WorldAtlasMap compact showOrnament={false} highlightIsoCode={lot?.isoCode} highlightCountryName={lot?.country} players={players} className="h-full w-full" />
            )}
          </div>
          <CommissionNote id={state.commission} taste={state.taste} className="text-lg!" />
          <section
            className="atlas-plate rounded-xl px-6 py-5 transition-colors duration-300"
            style={player && { backgroundColor: `color-mix(in srgb, ${player.color} 13%, var(--atlas-plate))`, borderColor: player.color }}
          >
            <div className="flex items-end justify-between gap-6">
              <div>
                <p className={`text-lg ${BODY}`}>
                  {hotPotato ? (price > 0 ? 'Last push' : 'First push from') : isSold ? 'Hammer price' : price > 0 ? 'Highest bid' : state.isSealedLot ? 'Sealed, from' : 'Opening bid'}
                </p>
                <p className="font-mono-tabular text-7xl leading-none font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  <RollingCurrency value={price || 10} />
                </p>
              </div>
              {!isSold && leader && (
                <p className="min-w-0 text-right">
                  <span className={`block text-lg ${BODY}`}>{hotPotato ? 'Pushed by' : 'Leader'}</span>
                  <span className={`${HEADING} block truncate text-3xl`} style={{ color: playerInk(leader.color) }}>
                    {leader.name}
                  </span>
                </p>
              )}
            </div>
            <div className="mt-4 flex items-center gap-4">
              <p role="status" className={`${HEADING} min-w-0 flex-1 truncate text-4xl leading-tight`}>
                {text}
              </p>
              {left !== null && (
                <p className={`font-mono-tabular text-4xl font-bold ${left <= 3000 ? 'text-[#A03D2A] dark:text-[#E56A54]' : 'text-[#1F2922] dark:text-[#EAE3D2]'}`} aria-live="off">
                  {Math.ceil(left / 1000)}
                </p>
              )}
            </div>
            <div aria-hidden="true" className="mt-3 h-3 overflow-hidden rounded-full bg-[#1F2922]/12 dark:bg-white/12">
              <div
                className={`h-full rounded-full transition-[width] duration-100 ease-linear ${left !== null && left <= 3000 ? 'bg-[#B84A35] dark:bg-[#E56A54]' : 'bg-[#2E5A3E] dark:bg-[#52A875]'}`}
                style={{ width: `${share * 100}%` }}
              />
            </div>
          </section>
        </div>
      </div>
      <TvPlayers snapshot={snapshot} night={night} citiesPerPlayer={citiesPerPlayer} />
    </div>
  );
}

/** Everybody's money and places along the bottom, like the nameplates on a quiz show. */
function TvPlayers({ snapshot, night, citiesPerPlayer }: { snapshot: RoomSnapshot; night: boolean; citiesPerPlayer: number }) {
  const state = snapshot.gameState!;
  const stamp = useLatestStamp(snapshot.stamp ?? null);
  const pushes = state.hotPotato && state.phase === 'SOLD_BANNER' ? lastPushes(state.bidHistory) : null;
  const isCrowded = state.players.length > 5;
  return (
    <ul className="grid gap-3 max-lg:grid-cols-2!" style={{ gridTemplateColumns: `repeat(${state.players.length}, minmax(0, 1fr))` }}>
      {state.players.map((player) => {
        const isActive = state.phase === 'BIDDING' && player.id === state.activePlayerId;
        const isFull = player.cities.length >= citiesPerPlayer;
        const isOut = isFull || (['BIDDING', 'REVEALING'].includes(state.phase) && state.passedPlayerIds.includes(player.id));
        const isHere = snapshot.members.find((m) => m.id === player.id)?.connected;
        const paid = pushes && player.id !== state.lastSold?.playerId ? pushes.get(player.id) : undefined;
        return (
          <li
            key={player.id}
            className={`relative flex items-end gap-2 rounded-xl border-2 px-3 pt-2 pb-2.5 transition-[background-color,border-color] duration-200 ${isActive ? '' : 'border-[var(--atlas-border-rule)] bg-[var(--atlas-plate-soft)]'}`}
            style={isActive ? { borderColor: player.color, backgroundColor: `color-mix(in srgb, ${player.color} 18%, var(--atlas-plate))` } : undefined}
          >
            {!isCrowded && <PlayerArt players={[{ place: 1, color: player.color }]} night={night} className={`h-17 w-15 shrink-0 transition-opacity ${isOut ? 'opacity-50' : ''}`} />}
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2">
                {isCrowded && <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-sm border border-[#1F2922]/50 dark:border-white/25" style={{ backgroundColor: player.color }} />}
                <span className="truncate text-xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">{player.name}</span>
              </p>
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-mono-tabular text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  <RollingCurrency value={player.balance} />
                </span>
                <span className={`truncate text-base font-semibold ${paid ? 'text-[#A03D2A] dark:text-[#E5836B]' : MUTED}`}>
                  {paid ? `−$${paid}` : isFull ? 'Full' : isOut ? 'Passed' : isHere ? '' : 'Away'}
                </span>
              </p>
              <div aria-hidden="true" className="mt-1.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${citiesPerPlayer}, minmax(0, 1fr))` }}>
                {Array.from({ length: citiesPerPlayer }, (_, i) => (
                  <span key={i} className="h-2 rounded-sm border border-[#1F2922]/25 dark:border-white/10" style={{ backgroundColor: i < player.cities.length ? player.color : 'var(--atlas-track)' }} />
                ))}
              </div>
              <span className="sr-only">
                {player.cities.length} of {citiesPerPlayer}
              </span>
            </div>
            <AnimatePresence>
              {stamp?.playerId === player.id && (
                <motion.span
                  key={stamp.seq}
                  initial={{ scale: 1.8, opacity: 0, rotate: -12 }}
                  animate={{ scale: 1, opacity: 1, rotate: -5 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                  className="atlas-stamp absolute -top-7 right-2 px-3.5 py-1.5 text-xl text-[#A03D2A] dark:text-[#E5836B]"
                >
                  {STAMPS[stamp.stamp]}
                </motion.span>
              )}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Minus,
  Plus,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { formatClock, quizTotal, raceQuiz } from '../engine/mapple';
import type { RoomSettings, RoomSnapshot } from '../types/multiplayer';
import type { ConnectionState } from '../hooks/useMultiplayerRoom';
import { openRoomForTv } from '../hooks/useRoomScreen';
import { AtlasButton, AtlasSegmented } from './AtlasControls';
import { CommissionPicker } from './Commission';
import { GamePicker } from './GamePicker';
import { SquadSizePicker } from './football/SquadParts';
import { ShorterGame } from './ShorterGame';
import { WORDS } from '../utils/words';
import { QuizPicker } from './mapple/QuizPicker';
import { audio } from '../utils/sound';
import { copyText } from '../utils/share';

const BUDGET_PRESETS = [500, 1000, 1500, 2000];
const MIN_PICKS = 2;
const MAX_PICKS = 12;
const HIDDEN_OPTIONS = [
  { key: 'sealedLots', label: 'Sealed lots', hint: 'One lot in six is settled by secret maximums.' },
  { key: 'fieldNotes', label: 'Field notes', hint: 'Each player privately sees one factor of every lot.' },
] as const;

interface OnlineEntryCardProps {
  /** What a new room starts with. */
  settings: Partial<RoomSettings>;
  defaultName: string;
  initialRoomCode?: string;
  busy: boolean;
  error: string | null;
  onClearError: () => void;
  onCreateRoom: (playerName: string, settings: Partial<RoomSettings>) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  /** This screen is on a TV: it opened a room to show, and takes no seat in it. */
  onShowOnTv: (roomCode: string) => void;
}

export function OnlineEntryCard({
  settings,
  defaultName,
  initialRoomCode = '',
  busy,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onShowOnTv,
}: OnlineEntryCardProps) {
  const [subTab, setSubTab] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [playerName, setPlayerName] = useState(defaultName);
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase().slice(0, 4));
  const [slowRequest, setSlowRequest] = useState(false);
  const [tv, setTv] = useState<'opening' | { error: string } | null>(null);
  const isCountries = settings.mode === 'countries';

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(initialRoomCode.toUpperCase().slice(0, 4));
      setSubTab('join');
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (!busy) {
      setSlowRequest(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowRequest(true), 3000);
    return () => window.clearTimeout(timer);
  }, [busy]);

  const handleTv = async () => {
    onClearError();
    setTv('opening');
    const opened = await openRoomForTv(settings);
    if ('code' in opened) onShowOnTv(opened.code);
    else setTv(opened);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const safeName = playerName.trim() || 'Host';
    onCreateRoom(safeName, settings);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (cleanCode.length !== 4) return;
    const safeName = playerName.trim() || 'Player';
    onJoinRoom(cleanCode, safeName);
  };

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-baseline justify-between gap-4 pb-4 atlas-rule-b">
          <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Online Room</h2>
          <span className="font-mono-tabular text-xs font-medium text-[#66614F] dark:text-[#8A96A3]">2–8 players</span>
        </div>

        <div className="mt-5">
          <AtlasSegmented<'create' | 'join'>
            value={subTab}
            onChange={(next) => {
              onClearError();
              setSubTab(next);
            }}
            accent={isCountries ? 'ocean' : 'forest'}
            options={[
              { value: 'create', label: 'Create' },
              { value: 'join', label: 'Join Code' },
            ]}
          />
        </div>

        <form onSubmit={subTab === 'create' ? handleCreate : handleJoin} className="mt-6 space-y-5">
          <div>
            <label htmlFor="online-name" className="block text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-1.5">
              Your name
            </label>
            <input
              id="online-name"
              type="text"
              maxLength={22}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Enter nickname"
              className="h-12 w-full rounded-lg border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] px-3.5 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2] placeholder-[#8F7F63] dark:placeholder-[#6B7987] focus:border-[#1F2922] dark:focus:border-[#D9A744] focus:outline-none transition-colors"
            />
          </div>

          {subTab === 'join' && (
            <div>
              <label htmlFor="online-code" className="block text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-1.5">
                Room code
              </label>
              <input
                id="online-code"
                type="text"
                maxLength={4}
                autoComplete="off"
                autoCapitalize="characters"
                value={roomCode}
                onChange={(e) => {
                  const cleaned = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
                  setRoomCode(cleaned);
                  if (error) onClearError();
                }}
                placeholder="AB4K"
                className="h-14 w-full rounded-lg border-[1.5px] border-[#1F2922] dark:border-[#39485A] bg-[#FCF8EE] dark:bg-[#1C2733] px-4 text-center font-mono-tabular text-2xl font-bold tracking-[0.35em] text-[#1F2922] dark:text-[#EAE3D2] placeholder-[#BFA988] dark:placeholder-[#566473] focus:outline-none focus:ring-2 focus:ring-[#1F2922]/25 dark:focus:ring-[#D9A744]/40"
              />
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-[#B84A35]/40 bg-[#B84A35]/10 px-3.5 py-2.5 text-xs font-semibold text-[#A03D2A] dark:text-[#E5836B]">
              {error}
            </p>
          )}

          <div className="pt-2">
            <AtlasButton
              type="submit"
              aria-keyshortcuts="Enter"
              variant={isCountries ? 'ocean' : 'forest'}
              size="lg"
              disabled={busy || (subTab === 'join' && roomCode.length !== 4)}
              className="w-full text-base"
            >
              <span>
                {busy
                  ? slowRequest
                    ? 'Waking server…'
                    : subTab === 'create'
                      ? 'Creating…'
                      : 'Joining…'
                  : subTab === 'create'
                    ? 'Create Room'
                    : 'Join Room'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </AtlasButton>
          </div>
        </form>

        {subTab === 'create' && (
          <div className="mt-3 max-sm:hidden">{/* a phone is no TV */}
            <AtlasButton variant="paper" size="lg" disabled={tv === 'opening'} onClick={() => void handleTv()} className="w-full text-base">
              <Tv className="h-4 w-4" />
              <span>{tv === 'opening' ? 'Opening…' : 'Play on this TV'}</span>
            </AtlasButton>
            {tv !== null && tv !== 'opening' && (
              <p role="alert" className="mt-3 text-xs font-semibold text-[#A03D2A] dark:text-[#E5836B]">{tv.error}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface OnlineLobbyViewProps {
  snapshot: RoomSnapshot;
  playerId: string | null;
  isHost: boolean;
  error: string | null;
  onUpdateSettings: (settings: Partial<RoomSettings>) => void;
  onKickMember: (targetPlayerId: string) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
}

export function OnlineLobbyView({
  snapshot,
  playerId,
  isHost,
  error,
  onUpdateSettings,
  onKickMember,
  onStartGame,
  onLeaveRoom,
}: OnlineLobbyViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const { settings, members, roomCode } = snapshot;
  const isCountries = settings.mode === 'countries';
  const isFootball = settings.mode === 'footballers';
  const { many: unitLabel, Many: unitsEach } = WORDS[settings.mode];
  const totalLots = members.length * settings.citiesPerPlayer;
  const race = settings.quiz && raceQuiz(settings.quiz, '');
  const isAlone = members.filter((m) => m.connected).length < 2;

  const handleCopy = async (text: string, which: 'code' | 'link') => {
    await copyText(text);
    audio.playClick();
    if (which === 'code') {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${roomCode}`
      : `?room=${roomCode}`;

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        {/* Left: Room Code + Player Roster */}
        <section className="lg:col-span-7 atlas-plate rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 atlas-rule-b">
              <div>
                <div className="text-xs font-semibold text-[#66614F] dark:text-[#8A96A3]">Room Code</div>
                <div className="mt-1 flex items-center gap-3">
                  <span className="font-mono-tabular text-4xl sm:text-5xl font-bold tracking-[0.22em] text-[#1F2922] dark:text-[#EAE3D2]">
                    {roomCode}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AtlasButton
                  variant="paper"
                  size="sm"
                  onClick={() => void handleCopy(roomCode, 'code')}
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-[#2E5A3E] dark:text-[#6EC292]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Code'}</span>
                </AtlasButton>
                <AtlasButton
                  variant={isCountries ? 'ocean' : 'forest'}
                  size="sm"
                  onClick={() => void handleCopy(shareUrl, 'link')}
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? 'Link Copied' : 'Invite Link'}</span>
                </AtlasButton>
              </div>
            </div>

            {snapshot.crewName && (
              <p className="mt-4 text-sm text-[#434B3E] dark:text-[#B8B09E]">
                Game night of <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{snapshot.crewName}</strong>. The crew&rsquo;s first match of the week counts double, for every member who is signed in.
              </p>
            )}

            <div className="mt-6 flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                <Users className="h-4 w-4 text-[#434B3E] dark:text-[#B8B09E]" />
                <span>Players ({members.length}/8)</span>
              </div>
              <span className="font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">
                {race ? `${quizTotal(race)} ${race.questions ? 'questions' : 'countries'}` : `${totalLots} ${unitLabel}`}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {members.map((m) => {
                const isMe = m.id === playerId;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border-[1.5px] px-4 py-3 transition-colors ${
                      isMe
                        ? 'border-[#1F2922] dark:border-[#D9A744] bg-[#FCF8EE] dark:bg-[#1C2733] shadow-[2px_3px_0_rgba(31,41,34,0.12)] dark:shadow-[2px_3px_0_rgba(0,0,0,0.45)]'
                        : 'border-[#CBBBA0] dark:border-[#263240] bg-[#FAF4E6] dark:bg-[#121A22]'
                    } ${!m.connected ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-[#1F2922]/50 dark:border-white/25 shrink-0"
                        style={{ backgroundColor: m.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-sm text-[#1F2922] dark:text-[#EAE3D2]">
                        {m.name}
                      </span>
                      {isMe && (
                        <span className="font-mono-tabular text-[11px] font-semibold text-[#66614F] dark:text-[#8A96A3] shrink-0">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {m.isHost && (
                        <Crown
                          className="h-4 w-4 text-[#C6922C] dark:text-[#E5B85B]"
                          aria-label="Host"
                        />
                      )}
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          m.connected ? 'bg-[#2E5A3E] dark:bg-[#52A875]' : 'bg-[#B84A35] dark:bg-[#D96953]'
                        }`}
                        title={m.connected ? 'Online' : 'Offline'}
                      />
                      {isHost && !m.isHost && (
                        <button
                          type="button"
                          onClick={() => onKickMember(m.id)}
                          aria-label={`Remove ${m.name}`}
                          className="rounded p-0.5 text-[#66614F] dark:text-[#8A96A3] hover:bg-[#E8DCC2] dark:hover:bg-[#222F3D] hover:text-[#A03D2A] dark:hover:text-[#E5836B] transition-colors"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Dark on light in both themes: many phone cameras cannot read an inverted code */}
            <div className="mt-6 flex items-center gap-4">
              <QRCodeSVG
                value={shareUrl}
                size={132}
                level="M"
                marginSize={4}
                bgColor="#FCF8EE"
                fgColor="#1F2922"
                title={`QR code to join room ${roomCode}`}
                className="shrink-0 rounded-lg border border-[#CBBBA0] dark:border-[#263240]"
              />
              <div className="text-sm text-[#434B3E] dark:text-[#B8B09E]">
                <p>Scan with a phone camera to join this room.</p>
                {snapshot.hasTv ? (
                  <p className="mt-2 flex items-center gap-1.5 font-semibold text-[#2E5A3E] dark:text-[#6EC292]">
                    <Tv className="h-4 w-4 shrink-0" /> On the TV
                  </p>
                ) : (
                  <a href={`/tv/${roomCode}`} target="_blank" rel="noopener" className="mt-2 inline-flex min-h-6 items-center gap-1.5 font-semibold text-[#1F2922] underline underline-offset-4 max-sm:hidden dark:text-[#EAE3D2]">
                    <Tv className="h-4 w-4 shrink-0" /> Show it on a TV
                  </a>
                )}
              </div>
            </div>
            {!snapshot.hasTv && (
              <p className="mt-3 text-sm break-words text-[#434B3E] sm:hidden dark:text-[#B8B09E]">
                On a TV: <strong className="text-[#1F2922] dark:text-[#EAE3D2]">{window.location.host}/tv</strong>
              </p>
            )}
          </div>

          <div className="mt-8 pt-5 atlas-rule-t flex items-center justify-between gap-3">
            <AtlasButton variant="ghost" size="sm" onClick={onLeaveRoom}>
              <LogOut className="h-3.5 w-3.5" />
              <span>Leave</span>
            </AtlasButton>

            {isHost ? (
              <AtlasButton
                variant={isCountries ? 'ocean' : 'forest'}
                size="lg"
                disabled={isAlone}
                onClick={onStartGame}
                aria-keyshortcuts="Enter"
                className="max-[399px]:flex-1 max-[399px]:px-2 min-[400px]:min-w-[190px]"
              >
                <span>{isAlone ? 'Need 2+ Players' : race ? 'Start Race' : settings.hotPotato ? 'Start Game' : 'Start Auction'}</span>
                <ArrowRight className="h-4 w-4" />
              </AtlasButton>
            ) : (
              <span className="text-sm font-semibold text-[#434B3E] dark:text-[#B8B09E]">
                Waiting for host…
              </span>
            )}
          </div>
        </section>

        {/* Right: Host Settings (Read-only for guests) */}
        <aside className="lg:col-span-5 atlas-plate rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-baseline justify-between gap-4 pb-4 atlas-rule-b">
              <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">Settings</h2>
              <span className="text-xs font-medium text-[#66614F] dark:text-[#8A96A3]">
                {isHost ? 'Host' : 'Locked'}
              </span>
            </div>

            {settings.quiz ? (
              <div className="mt-6">
                <QuizPicker value={settings.quiz} onChange={isHost ? (quiz) => onUpdateSettings({ quiz }) : undefined} />
              </div>
            ) : (
            <div className="mt-6 space-y-6">
              <GamePicker isRoom hotPotato={settings.hotPotato} mode={settings.mode} era={settings.era} onChange={isHost ? onUpdateSettings : undefined} />
              <CommissionPicker mode={settings.mode} value={settings.commission} taste={settings.taste} onChange={isHost ? (commission) => onUpdateSettings({ commission }) : undefined} />

              <fieldset>
                <legend className="text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-2">Hidden information</legend>
                <div className="space-y-3">
                  {HIDDEN_OPTIONS.map(({ key, label, hint }) => {
                    const locked =
                      key === 'fieldNotes'
                        ? settings.commission !== 'classic' && `Classic ${isFootball ? 'brief' : 'commission'} only.`
                        : settings.hotPotato && 'Not in Hot Potato.';
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-3 text-sm ${isHost && !locked ? 'cursor-pointer' : ''} ${locked ? 'opacity-60' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={settings[key]}
                          disabled={!isHost || Boolean(locked)}
                          onChange={(e) => {
                            audio.playToggle(e.target.checked);
                            onUpdateSettings({ [key]: e.target.checked });
                          }}
                          className={`mt-0.5 h-5 w-5 shrink-0 ${isCountries ? 'accent-[#1E4D6B]' : 'accent-[#2E5A3E]'} dark:accent-[#D9A744]`}
                        />
                        <span className="text-[#434B3E] dark:text-[#B8B09E]">
                          <strong className="block text-[#1F2922] dark:text-[#EAE3D2]">{label}</strong>
                          {locked || hint}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <div className="text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-2">Buy-in each</div>
                <div className="font-mono-tabular text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                  ${settings.startingBudget.toLocaleString()}
                </div>
                {isHost && (
                  <div className="mt-3 grid grid-cols-4 gap-1.5">
                    {BUDGET_PRESETS.map((amt) => {
                      const active = settings.startingBudget === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => {
                            audio.playClick();
                            onUpdateSettings({ startingBudget: amt });
                          }}
                          className={`rounded-lg py-2 font-mono-tabular text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[#1F2922] dark:bg-[#D9A744] text-[#FAF4E6] dark:text-[#161F29]'
                              : 'bg-[#E8DCC2] dark:bg-[#0B1117] text-[#434B3E] dark:text-[#9CA8B5] hover:bg-[#DECDA8] dark:hover:bg-[#222F3D]'
                          }`}
                        >
                          ${amt >= 1000 ? `${amt / 1000}k` : amt}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2] mb-2">
                  {isFootball ? 'Squad size' : `${unitsEach} each`}
                </div>
                {isHost && isFootball ? (
                  <SquadSizePicker value={settings.citiesPerPlayer} onChange={(citiesPerPlayer) => onUpdateSettings({ citiesPerPlayer })} />
                ) : isHost ? (
                  <div className="flex items-center justify-between rounded-xl border-[1.5px] border-[#BFA988] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] p-1.5">
                    <button
                      type="button"
                      disabled={settings.citiesPerPlayer <= MIN_PICKS}
                      onClick={() => {
                        audio.playClick();
                        onUpdateSettings({
                          citiesPerPlayer: Math.max(MIN_PICKS, settings.citiesPerPlayer - 1),
                        });
                      }}
                      aria-label="Decrease picks per player"
                      className="inline-flex h-10 w-11 items-center justify-center rounded-lg bg-[#E8DCC2] dark:bg-[#0B1117] text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#DECDA8] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors"
                    >
                      <Minus className="h-4 w-4" strokeWidth={2.5} />
                    </button>
                    <span className="font-mono-tabular text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                      {settings.citiesPerPlayer}
                    </span>
                    <button
                      type="button"
                      disabled={settings.citiesPerPlayer >= MAX_PICKS}
                      onClick={() => {
                        audio.playClick();
                        onUpdateSettings({
                          citiesPerPlayer: Math.min(MAX_PICKS, settings.citiesPerPlayer + 1),
                        });
                      }}
                      aria-label="Increase picks per player"
                      className="inline-flex h-10 w-11 items-center justify-center rounded-lg bg-[#E8DCC2] dark:bg-[#0B1117] text-[#1F2922] dark:text-[#EAE3D2] hover:bg-[#DECDA8] dark:hover:bg-[#222F3D] disabled:opacity-35 transition-colors"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} />
                    </button>
                  </div>
                ) : (
                  <div className="font-mono-tabular text-3xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    {settings.citiesPerPlayer}
                  </div>
                )}
                {isHost && <ShorterGame isFootball={isFootball} players={members.length} picks={settings.citiesPerPlayer} onChange={(citiesPerPlayer) => onUpdateSettings({ citiesPerPlayer })} />}
              </div>
            </div>
            )}
          </div>

          {error && (
            <p className="mt-6 rounded-lg border border-[#B84A35]/40 bg-[#B84A35]/10 px-3.5 py-2.5 text-xs font-semibold text-[#A03D2A] dark:text-[#E5836B]">
              {error}
            </p>
          )}

          <div className="mt-8 pt-4 atlas-rule-t flex items-center justify-between font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">
            <span>{race ? 'Time limit' : 'Max score'}</span>
            <span className="font-bold text-[#1F2922] dark:text-[#EAE3D2]">
              {race ? formatClock(race.limitMs!) : (settings.citiesPerPlayer * 100).toLocaleString()}
            </span>
          </div>
        </aside>
      </motion.div>
    </div>
  );
}

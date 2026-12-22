import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Check,
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatPoints } from '../engine/auction';
import { useAuth } from '../contexts/AuthContext';
import {
  loadMyMatches,
  loadMyVerifiedMatches,
  loadServerLeaderboard,
  type CloudMatchRecord,
  type CloudSyncStatus,
} from '../services/cloudSync';
import type { ServerLeaderboardEntry, ServerVerifiedMatch } from '../types/multiplayer';
import { commissionTag } from '../engine/commissions';
import { liveDailyStreak } from '../utils/dailySave';
import { loadMatchHistory } from '../utils/history';
import { FIREBASE_USAGE_URL, isFirebaseConfigured } from '../lib/firebase';
import type { GameMode } from '../types/game';
import { AtlasButton, AtlasSegmented } from './AtlasControls';

interface CloudModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'leaderboard' | 'history';
}

export function CloudModal({ open, onClose, initialTab = 'leaderboard' }: CloudModalProps) {
  const {
    user,
    firebaseAvailable,
    cloudStatus,
    profile,
    authBusy,
    authError,
    signInWithGoogle,
    signOutUser,
    saveDisplayName,
    clearAuthError,
  } = useAuth();

  const [tab, setTab] = useState<'leaderboard' | 'history'>(initialTab);
  const [lbMode, setLbMode] = useState<'all' | GameMode>('all');
  const [lbItems, setLbItems] = useState<ServerLeaderboardEntry[]>([]);
  const [lbStatus, setLbStatus] = useState<CloudSyncStatus>('synced');
  const [lbCached, setLbCached] = useState(false);
  const [lbLoading, setLbLoading] = useState(false);

  const [verifiedItems, setVerifiedItems] = useState<ServerVerifiedMatch[]>([]);
  const [matchItems, setMatchItems] = useState<CloudMatchRecord[]>([]);
  const [matchCursor, setMatchCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [matchHasMore, setMatchHasMore] = useState(false);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchStatus, setMatchStatus] = useState<CloudSyncStatus>('guest');

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nameSaved, setNameSaved] = useState(false);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (profile?.displayName) setNameDraft(profile.displayName);
    else if (user?.displayName) setNameDraft(user.displayName.slice(0, 40));
  }, [profile?.displayName, user?.displayName]);

  const fetchLb = useCallback(
    async (force = false) => {
      setLbLoading(true);
      const res = await loadServerLeaderboard(lbMode, 20, force);
      setLbItems(res.items);
      setLbStatus(res.status);
      setLbCached(res.fromCache);
      setLbLoading(false);
    },
    [lbMode]
  );

  const fetchMatches = useCallback(
    async (append = false) => {
      if (!user) {
        setVerifiedItems([]);
        setMatchItems([]);
        setMatchCursor(null);
        setMatchHasMore(false);
        setMatchStatus('guest');
        return;
      }
      setMatchLoading(true);
      const [localRes, verifiedRes] = await Promise.all([
        loadMyMatches(user, 12, append ? matchCursor : null),
        append ? Promise.resolve(null) : loadMyVerifiedMatches(user, 20),
      ]);
      if (verifiedRes) setVerifiedItems(verifiedRes.items);
      setMatchItems((prev) => (append ? [...prev, ...localRes.items] : localRes.items));
      setMatchCursor(localRes.lastDoc);
      setMatchHasMore(localRes.hasMore);
      setMatchStatus(localRes.status);
      setMatchLoading(false);
    },
    [user, matchCursor]
  );

  useEffect(() => {
    if (!open) return;
    if (tab === 'leaderboard') {
      void fetchLb(false);
    } else if (user) {
      void fetchMatches(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, lbMode, user?.uid]);

  const handleSaveName = async () => {
    const ok = await saveDisplayName(nameDraft);
    if (ok) {
      setEditingName(false);
      setNameSaved(true);
      window.setTimeout(() => setNameSaved(false), 1800);
    }
  };

  const localHistory = loadMatchHistory();
  const dailyStreak = user ? liveDailyStreak(user.uid) : 0;
  const isQuota = cloudStatus === 'quota' || lbStatus === 'quota' || matchStatus === 'quota';
  const isOffline = !firebaseAvailable || lbStatus === 'offline' || matchStatus === 'offline';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2922]/55 dark:bg-black/70 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[86vh] overflow-y-auto atlas-plate rounded-2xl p-6 sm:p-7"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 pb-4 atlas-rule-b">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#CBBBA0] dark:border-[#324152] bg-[#FCF8EE] dark:bg-[#1C2733] text-[#1E4D6B] dark:text-[#7AB8DC]">
                  {isOffline ? <CloudOff className="h-5 w-5" /> : <Cloud className="h-5 w-5" />}
                </span>
                <div>
                  <h2 className="font-display-soft text-2xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">
                    Atlas Ledger & Cloud
                  </h2>
                  <p className="text-xs text-[#66614F] dark:text-[#8A96A3]">
                    Optional Google sync · Guest play always works free & offline
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close ledger"
                className="rounded-lg p-1.5 text-[#66614F] dark:text-[#8A96A3] hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733] transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quota / Offline Fallback Notice */}
            {isQuota && (
              <div className="mt-4 rounded-xl border border-[#C6922C]/60 bg-[#FFF5D6] dark:bg-[#2E2514] px-4 py-3 text-xs text-[#5B432E] dark:text-[#E5B85B]">
                Free daily Firestore quota reached (resets midnight Pacific). Your matches are
                safely saved in local storage.{' '}
                <a
                  href={FIREBASE_USAGE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold"
                >
                  Inspect database usage
                </a>
              </div>
            )}
            {!isFirebaseConfigured && !isQuota && (
              <div className="mt-4 rounded-xl border border-[#CBBBA0] dark:border-[#324152] bg-[#EFE5CE]/60 dark:bg-[#121A22] px-4 py-2.5 text-xs text-[#434B3E] dark:text-[#B8B09E]">
                Cloud sync is not configured for this environment yet — local history and guest multiplayer work normally.
              </div>
            )}
            {isFirebaseConfigured && isOffline && !isQuota && (
              <div className="mt-4 rounded-xl border border-[#CBBBA0] dark:border-[#324152] bg-[#EFE5CE]/60 dark:bg-[#121A22] px-4 py-2.5 text-xs text-[#434B3E] dark:text-[#B8B09E]">
                Cloud sync unavailable right now — showing local history and continuing seamlessly.
              </div>
            )}
            {authError && (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[#B84A35]/40 bg-[#B84A35]/10 px-4 py-2.5 text-xs text-[#B84A35] dark:text-[#E5836B]">
                <span>{authError}</span>
                <button type="button" onClick={clearAuthError} className="underline">
                  Dismiss
                </button>
              </div>
            )}

            {/* Account Card */}
            <div className="mt-5 rounded-xl border border-[#CBBBA0] dark:border-[#263240] bg-[#FCF8EE] dark:bg-[#1C2733] p-4">
              {user ? (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1E4D6B] dark:bg-[#2B6E96] text-xs font-bold text-[#FAF4E6] shrink-0">
                        {(profile?.displayName || user.displayName || 'P').slice(0, 1).toUpperCase()}
                      </span>
                      {editingName ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={nameDraft}
                            maxLength={40}
                            onChange={(e) => setNameDraft(e.target.value)}
                            className="h-8 w-40 rounded-lg border border-[#BFA988] dark:border-[#39485A] bg-[#FAF4E6] dark:bg-[#0E141B] px-2.5 text-sm font-semibold text-[#1F2922] dark:text-[#EAE3D2] focus:outline-none"
                          />
                          <AtlasButton variant="forest" size="sm" onClick={handleSaveName}>
                            Save
                          </AtlasButton>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingName(true)}
                          className="font-semibold text-sm text-[#1F2922] dark:text-[#EAE3D2] hover:underline truncate"
                          title="Click to edit public handle"
                        >
                          {profile?.displayName || user.displayName || 'Player'}
                        </button>
                      )}
                      {nameSaved && <Check className="h-4 w-4 text-[#2E5A3E] dark:text-[#52A875]" />}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono-tabular text-xs text-[#66614F] dark:text-[#8A96A3]">
                      <span>{profile?.gamesPlayed ?? 0} games</span>
                      <span>{profile?.wins ?? 0} wins</span>
                      <span>Best {formatPoints(profile?.bestScore ?? 0)}</span>
                      {dailyStreak > 0 && <span>Daily streak {dailyStreak}d</span>}
                    </div>
                  </div>

                  <AtlasButton
                    variant="ghost"
                    size="sm"
                    disabled={authBusy}
                    onClick={() => void signOutUser()}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </AtlasButton>
                </div>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <UserIcon className="h-5 w-5 text-[#66614F] dark:text-[#8A96A3] shrink-0" />
                    <div className="text-xs text-[#434B3E] dark:text-[#B8B09E]">
                      Playing as <strong className="text-[#1F2922] dark:text-[#EAE3D2]">Guest</strong>.
                      Sign in with Google to save matches across devices and post to the leaderboard.
                    </div>
                  </div>
                  <AtlasButton
                    variant="ocean"
                    size="sm"
                    disabled={authBusy}
                    onClick={() => void signInWithGoogle()}
                    className="shrink-0"
                  >
                    Sign in with Google
                  </AtlasButton>
                </div>
              )}
            </div>

            {/* Tabs */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <AtlasSegmented<'leaderboard' | 'history'>
                value={tab}
                onChange={setTab}
                accent="ocean"
                options={[
                  { value: 'leaderboard', label: 'Leaderboard' },
                  {
                    value: 'history',
                    label: user ? 'My Matches' : 'Local History',
                  },
                ]}
              />

              {tab === 'leaderboard' && (
                <div className="flex items-center gap-1.5">
                  {(['all', 'cities', 'countries'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setLbMode(m)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                        lbMode === m
                          ? 'bg-[#1F2922] dark:bg-[#D9A744] text-[#FAF4E6] dark:text-[#161F29]'
                          : 'text-[#66614F] dark:text-[#8A96A3] hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void fetchLb(true)}
                    title={lbCached ? 'Showing cached results (click to refresh)' : 'Refresh'}
                    className="ml-1 rounded-lg p-1.5 text-[#66614F] dark:text-[#8A96A3] hover:bg-[#E8DCC2] dark:hover:bg-[#1C2733]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${lbLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              )}
            </div>

            {/* Tab Content */}
            <div className="mt-4">
              {tab === 'leaderboard' && (
                <div className="rounded-xl border border-[#CBBBA0] dark:border-[#263240] overflow-hidden">
                  {lbLoading && lbItems.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[#66614F] dark:text-[#8A96A3]">
                      Loading top scores…
                    </p>
                  ) : lbItems.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#66614F] dark:text-[#8A96A3]">
                      <Trophy className="mx-auto mb-2 h-5 w-5 opacity-60" />
                      No server-verified online matches yet. Sign in and finish an online room match to rank.
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#EFE5CE]/65 dark:bg-[#0B1117]/65 text-[#434B3E] dark:text-[#B8B09E] atlas-rule-b">
                        <tr>
                          <th className="px-4 py-2.5">#</th>
                          <th className="px-4 py-2.5">Player</th>
                          <th className="px-4 py-2.5">Deck</th>
                          <th className="px-4 py-2.5 text-right">Score</th>
                          <th className="px-4 py-2.5 text-right">MVP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#CBBBA0]/50 dark:divide-[#263240]">
                        {lbItems.map((entry, idx) => (
                          <tr
                            key={entry.id}
                            className="hover:bg-[#EFE5CE]/35 dark:hover:bg-[#1C2733]/70"
                          >
                            <td className="px-4 py-2.5 font-mono-tabular font-bold text-[#66614F] dark:text-[#8A96A3]">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-2.5">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                                <span>{entry.displayName}</span>
                                {entry.serverVerified && (
                                  <span title="Verified by server HMAC receipt & replay protection">
                                    <ShieldCheck className="h-3.5 w-3.5 text-[#2E5A3E] dark:text-[#52A875]" />
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 capitalize text-[#66614F] dark:text-[#8A96A3]">
                              {entry.mode}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono-tabular">
                              <strong className="text-[#1F2922] dark:text-[#EAE3D2]">
                                {entry.normalizedPct.toFixed(1)}%
                              </strong>{' '}
                              <span className="text-[#66614F] dark:text-[#8A96A3]">
                                ({formatPoints(entry.score)})
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right text-[#434B3E] dark:text-[#B8B09E] truncate max-w-[120px]">
                              {entry.mvpName}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === 'history' && (
                <div className="space-y-2.5">
                  {user && (verifiedItems.length > 0 || matchItems.length > 0) ? (
                    <>
                      {verifiedItems.map((m) => (
                        <div
                          key={`v_${m.id}`}
                          className="flex items-center justify-between gap-4 rounded-xl border border-[#2E5A3E]/35 dark:border-[#52A875]/35 bg-[#FCF8EE] dark:bg-[#1C2733] px-4 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
                              <span className="truncate">
                                {m.won ? 'Won · ' : ''}
                                {m.championName}
                              </span>
                              {m.serverVerified && (
                                <span title="Verified by server HMAC receipt">
                                  <ShieldCheck className="h-3.5 w-3.5 text-[#2E5A3E] dark:text-[#52A875] shrink-0" />
                                </span>
                              )}
                            </div>
                            <div className="text-[#66614F] dark:text-[#8A96A3] capitalize">
                              {m.playedAt} · {m.mode}{commissionTag(m.commission)} · Online Verified · {m.playerCount}p
                            </div>
                          </div>
                          <div className="text-right font-mono-tabular shrink-0">
                            <div className="font-bold text-sm text-[#1F2922] dark:text-[#EAE3D2]">
                              {formatPoints(m.playerScore)} / {formatPoints(m.maxScore)}
                            </div>
                            <div className="text-[#66614F] dark:text-[#8A96A3] truncate max-w-[110px]">
                              MVP: {m.mvpName}
                            </div>
                          </div>
                        </div>
                      ))}
                      {matchItems.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-4 rounded-xl border border-[#CBBBA0] dark:border-[#263240] bg-[#FCF8EE] dark:bg-[#1C2733] px-4 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1F2922] dark:text-[#EAE3D2] truncate">
                              {m.won ? 'Won · ' : ''}
                              {m.championName}
                            </div>
                            <div className="text-[#66614F] dark:text-[#8A96A3] capitalize">
                              {m.playedAt} · {m.mode} · Local (unverified) · {m.playerCount}p
                            </div>
                          </div>
                          <div className="text-right font-mono-tabular shrink-0">
                            <div className="font-bold text-sm text-[#1F2922] dark:text-[#EAE3D2]">
                              {formatPoints(m.playerScore)} / {formatPoints(m.maxScore)}
                            </div>
                            <div className="text-[#66614F] dark:text-[#8A96A3] truncate max-w-[110px]">
                              MVP: {m.mvpName}
                            </div>
                          </div>
                        </div>
                      ))}
                      {matchHasMore && (
                        <div className="pt-2 text-center">
                          <AtlasButton
                            variant="paper"
                            size="sm"
                            disabled={matchLoading}
                            onClick={() => void fetchMatches(true)}
                          >
                            {matchLoading ? 'Loading…' : 'Load More'}
                          </AtlasButton>
                        </div>
                      )}
                    </>
                  ) : user && matchLoading ? (
                    <p className="p-6 text-center text-xs text-[#66614F] dark:text-[#8A96A3]">
                      Loading synced matches…
                    </p>
                  ) : localHistory.length > 0 ? (
                    localHistory.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between gap-4 rounded-xl border border-[#CBBBA0] dark:border-[#263240] bg-[#FCF8EE] dark:bg-[#1C2733] px-4 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1F2922] dark:text-[#EAE3D2] truncate">
                            {rec.championName}
                          </div>
                          <div className="text-[#66614F] dark:text-[#8A96A3] capitalize">
                            {rec.playedAt} · {rec.mode}{commissionTag(rec.commission)} · Local · {rec.playerCount}p
                          </div>
                        </div>
                        <div className="text-right font-mono-tabular shrink-0">
                          <div className="font-bold text-sm text-[#1F2922] dark:text-[#EAE3D2]">
                            {formatPoints(rec.championScore)}
                          </div>
                          <div className="text-[#66614F] dark:text-[#8A96A3] truncate max-w-[110px]">
                            MVP: {rec.mvpName}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="p-6 text-center text-xs text-[#66614F] dark:text-[#8A96A3]">
                      No finished matches yet. Play a round to start your ledger.
                    </p>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

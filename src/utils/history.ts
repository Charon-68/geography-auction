import type { CommissionId, GameMode } from '../types/game';

export interface SavedMatchRecord {
  id: string;
  playedAt: string;
  mode: GameMode;
  commission?: CommissionId;
  hotPotato?: boolean;
  championName: string;
  championScore: number;
  playerCount: number;
  mvpName: string;
  mvpScore: number;
}

const STORAGE_KEY = 'meridian_match_history_v1';
const MAX_RECORDS = 12;

export function loadMatchHistory(): SavedMatchRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECORDS) : [];
  } catch {
    return [];
  }
}

export function saveMatchRecord(record: SavedMatchRecord): SavedMatchRecord[] {
  try {
    const existing = loadMatchHistory().filter((r) => r.id !== record.id);
    const next = [record, ...existing].slice(0, MAX_RECORDS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function clearMatchHistory(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

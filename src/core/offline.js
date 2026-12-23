/**
 * Logika murni offline earnings.
 * - Batas maksimum: 12 jam (43.200 detik).
 * - Efisiensi: 80% (0.80).
 * - Konsisten menggunakan rumus combat & reward monster normal.
 * - Aman terhadap jam perangkat mundur/maju (clock skew) dan tidak menghasilkan nilai negatif.
 */

import { OFFLINE_CONFIG } from '../data/gameData.js';
import { estimateNormalCycleSeconds } from './combat.js';
import { getEffectivePlayerStats, getEnemyStats } from './progression.js';

/**
 * Menghitung hadiah offline dari selisih waktu `nowMs - state.lastActiveAt`.
 */
export function calculateOfflineEarnings(state, nowMs = Date.now()) {
  if (!state || typeof state !== 'object') {
    return { eligible: false, reason: 'INVALID_STATE' };
  }

  const lastAt = Number(state.lastActiveAt);
  if (!Number.isFinite(lastAt) || lastAt <= 0 || nowMs < lastAt) {
    return { eligible: false, reason: 'INVALID_TIMESTAMP' };
  }

  const rawSeconds = Math.floor((nowMs - lastAt) / 1000);
  if (rawSeconds < OFFLINE_CONFIG.minSecondsToReward) {
    return { eligible: false, reason: 'BELOW_MINIMUM', rawSeconds };
  }

  const wasCapped = rawSeconds > OFFLINE_CONFIG.maxSeconds;
  const cappedSeconds = Math.min(rawSeconds, OFFLINE_CONFIG.maxSeconds);
  const effectiveSeconds = Math.floor(cappedSeconds * OFFLINE_CONFIG.efficiency);

  const stage = Math.max(1, Math.floor(Number(state.progress?.stage) || 1));
  const playerStats = getEffectivePlayerStats(state.player?.level || 1, state.equipment?.weapon);
  const cycleSeconds = estimateNormalCycleSeconds(playerStats, stage);
  const normalRewards = getEnemyStats(stage, false);

  const estimatedKills = Math.max(0, Math.floor(effectiveSeconds / cycleSeconds));
  if (estimatedKills <= 0) {
    return { eligible: false, reason: 'ZERO_KILLS', rawSeconds, cappedSeconds };
  }

  const expGained = Math.floor(estimatedKills * normalRewards.exp);
  const goldGained = Math.floor(estimatedKills * normalRewards.gold);

  return {
    eligible: true,
    stage,
    rawSeconds,
    cappedSeconds,
    wasCapped,
    efficiency: OFFLINE_CONFIG.efficiency,
    effectiveSeconds,
    cycleSeconds: Math.round(cycleSeconds * 100) / 100,
    estimatedKills,
    expGained,
    goldGained,
    calculatedAt: nowMs,
  };
}

/**
 * Memformat durasi detik menjadi teks Bahasa Indonesia ringkas.
 */
export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;

  const parts = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (minutes > 0) parts.push(`${minutes} mnt`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} dtk`);
  return parts.join(' ');
}

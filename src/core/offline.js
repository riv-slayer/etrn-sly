/**
 * Logika murni offline earnings.
 * Simulasi mengikuti urutan auto-combat normal:
 * - Serangan pemain diproses sebelum serangan monster.
 * - Timer awal spawn: pemain 0.2s, monster 0.5s.
 * - Jeda respawn normal: 0.65s.
 * - HP aktual dibawa antar-kill dan dipulihkan sebesar killHealRatio.
 */

import { OFFLINE_CONFIG, PLAYER_CONFIG, COMBAT_CONFIG } from '../data/gameData.js';
import { computeDamage, estimateNormalCycleSeconds } from './combat.js';
import { getEffectivePlayerStats, getEnemyStats } from './progression.js';

const INITIAL_PLAYER_ATTACK_TIMER = 0.2;
const INITIAL_ENEMY_ATTACK_TIMER = 0.5;

/**
 * Menghitung hadiah offline dan memeriksa apakah karakter bertahan
 * sepanjang simulasi farming monster normal.
 */
export function calculateOfflineEarnings(state, nowMs = Date.now()) {
  if (!state || typeof state !== 'object') {
    return { eligible: false, reason: 'INVALID_STATE' };
  }

  const lastAt = Number(state.lastActiveAt);
  if (!Number.isFinite(lastAt) || lastAt <= 0 || !Number.isFinite(nowMs) || nowMs < lastAt) {
    return { eligible: false, reason: 'INVALID_TIMESTAMP' };
  }

  const rawSeconds = Math.floor((nowMs - lastAt) / 1000);
  if (rawSeconds < OFFLINE_CONFIG.minSecondsToReward) {
    return { eligible: false, reason: 'BELOW_MINIMUM', rawSeconds };
  }

  const rawLevel = state.player?.level ?? 1;
  const playerStats = getEffectivePlayerStats(rawLevel, state.equipment?.weapon);
  const rawHp = state.player?.currentHp;

  if (typeof rawHp !== 'number' || !Number.isFinite(rawHp) || rawHp < 0
      || !Number.isFinite(playerStats.maxHp) || playerStats.maxHp <= 0) {
    return { eligible: false, reason: 'INVALID_PLAYER_HP', rawSeconds };
  }
  if (rawHp === 0) {
    return { eligible: false, reason: 'SURVIVABILITY_TOO_LOW', rawSeconds };
  }

  // Nilai di atas Max HP hanya dikoreksi secara lokal; state save tidak dimutasi.
  const startingHp = Math.min(rawHp, playerStats.maxHp);
  const stage = Math.max(1, Math.floor(Number(state.progress?.stage) || 1));
  const monster = getEnemyStats(stage, false);
  const playerDamage = computeDamage(playerStats.atk, monster.def);
  const monsterDamage = computeDamage(monster.atk, playerStats.def);
  const hitsNeeded = Math.max(1, Math.ceil(monster.maxHp / playerDamage));
  const cycleSeconds = estimateNormalCycleSeconds(playerStats, stage, INITIAL_PLAYER_ATTACK_TIMER);

  if (![monster.maxHp, monster.atk, monster.def, monster.exp, monster.gold,
    playerDamage, monsterDamage, cycleSeconds].every(Number.isFinite)
      || monster.maxHp <= 0 || playerDamage <= 0 || monsterDamage <= 0 || cycleSeconds <= 0) {
    return { eligible: false, reason: 'INVALID_COMBAT_STATS', rawSeconds, stage };
  }

  const wasCapped = rawSeconds > OFFLINE_CONFIG.maxSeconds;
  const cappedSeconds = Math.min(rawSeconds, OFFLINE_CONFIG.maxSeconds);
  const effectiveSeconds = Math.floor(cappedSeconds * OFFLINE_CONFIG.efficiency);
  const simulation = simulateNormalFarming({
    durationSeconds: effectiveSeconds,
    startingHp,
    maxHp: playerStats.maxHp,
    monsterHp: monster.maxHp,
    monsterDamage,
    playerDamage,
  });

  if (!simulation.survived) {
    return {
      eligible: false,
      reason: 'SURVIVABILITY_TOO_LOW',
      stage,
      rawSeconds,
      cappedSeconds,
      effectiveSeconds,
      startingHp,
      hpAtDeath: simulation.hp,
      elapsedSeconds: Math.round(simulation.elapsedSeconds * 1000) / 1000,
    };
  }

  if (simulation.kills <= 0) {
    return { eligible: false, reason: 'ZERO_KILLS', rawSeconds, cappedSeconds };
  }

  return {
    eligible: true,
    stage,
    rawSeconds,
    cappedSeconds,
    wasCapped,
    efficiency: OFFLINE_CONFIG.efficiency,
    effectiveSeconds,
    cycleSeconds: Math.round(cycleSeconds * 100) / 100,
    estimatedKills: simulation.kills,
    expGained: Math.floor(simulation.kills * monster.exp),
    goldGained: Math.floor(simulation.kills * monster.gold),
    startingHp,
    endingHp: Math.floor(simulation.hp),
    calculatedAt: nowMs,
  };
}

/**
 * Event simulation of the existing combat order, without modifying live combat timers.
 * At equal timestamps, player attacks first; a killed monster cannot counterattack.
 */
function simulateNormalFarming({
  durationSeconds,
  startingHp,
  maxHp,
  monsterHp,
  monsterDamage,
  playerDamage,
}) {
  let elapsed = 0;
  let hp = startingHp;
  let kills = 0;
  let playerAttackTimer = INITIAL_PLAYER_ATTACK_TIMER;
  let enemyAttackTimer = INITIAL_ENEMY_ATTACK_TIMER;
  let enemyCurrentHp = monsterHp;

  while (elapsed < durationSeconds) {
    const untilPlayerAttack = Math.max(0, PLAYER_CONFIG.attackIntervalSec - playerAttackTimer);
    const untilEnemyAttack = Math.max(0, COMBAT_CONFIG.normalAttackIntervalSec - enemyAttackTimer);
    const step = Math.min(untilPlayerAttack, untilEnemyAttack);

    if (!Number.isFinite(step) || step < 0 || elapsed + step > durationSeconds) break;

    elapsed += step;
    playerAttackTimer += step;
    enemyAttackTimer += step;

    let enemyDefeated = false;
    if (playerAttackTimer >= PLAYER_CONFIG.attackIntervalSec) {
      playerAttackTimer -= PLAYER_CONFIG.attackIntervalSec;
      enemyCurrentHp = Math.max(0, enemyCurrentHp - playerDamage);
      enemyDefeated = enemyCurrentHp <= 0;
    }

    // Sama dengan updateCombat(): jika pemain membunuh monster, fungsi kembali
    // sebelum monster sempat menyerang pada frame tersebut.
    if (enemyDefeated) {
      kills += 1;
      hp = Math.min(maxHp, hp + Math.ceil(maxHp * PLAYER_CONFIG.killHealRatio));
      const respawnEnd = elapsed + COMBAT_CONFIG.respawnDelaySec;
      if (respawnEnd > durationSeconds) {
        elapsed = durationSeconds;
        break;
      }
      elapsed = respawnEnd;
      playerAttackTimer = INITIAL_PLAYER_ATTACK_TIMER;
      enemyAttackTimer = INITIAL_ENEMY_ATTACK_TIMER;
      enemyCurrentHp = monsterHp;
      continue;
    }

    if (enemyAttackTimer >= COMBAT_CONFIG.normalAttackIntervalSec) {
      enemyAttackTimer -= COMBAT_CONFIG.normalAttackIntervalSec;
      hp = Math.max(0, hp - monsterDamage);
      if (hp <= 0) {
        return { survived: false, hp: 0, kills, elapsedSeconds: elapsed };
      }
    }
  }

  return { survived: true, hp, kills, elapsedSeconds: elapsed };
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

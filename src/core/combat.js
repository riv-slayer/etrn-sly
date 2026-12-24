/**
 * Logika murni pertarungan: rumus damage, pembuatan monster/Boss, dan durasi siklus kill normal.
 * Dipakai bersama oleh auto-combat langsung dan kalkulator offline earnings.
 */

import {
  BOSS_MONSTER,
  COMBAT_CONFIG,
  NORMAL_MONSTERS,
  PLAYER_CONFIG,
} from '../data/gameData.js';
import { getEnemyStats } from './progression.js';

/**
 * Menghitung damage per serangan menggunakan pengurangan DEF proporsional:
 * FinalDamage = max(1, floor(ATK * (100 / (100 + max(0, targetDEF)))))
 */
export function computeDamage(attackerAtk, targetDef) {
  const atk = Math.max(1, Number(attackerAtk) || 1);
  const def = Math.max(0, Number(targetDef) || 0);
  const raw = atk * (COMBAT_CONFIG.defenseConstant / (COMBAT_CONFIG.defenseConstant + def));
  return Math.max(1, Math.floor(raw));
}

/**
 * Membuat instance monster normal atau Boss untuk area Padang Abu pada tingkat `stage`.
 */
export function createEnemyInstance(stage, isBoss = false, randomFn = Math.random) {
  const stats = getEnemyStats(stage, isBoss);
  const rPick = isBoss ? 0 : randomFn();
  const template = isBoss
    ? BOSS_MONSTER
    : NORMAL_MONSTERS[Math.floor((Number.isFinite(Number(rPick)) ? Math.max(0, Math.min(0.999999, Number(rPick))) : 0) * NORMAL_MONSTERS.length)];

  return {
    id: template.id,
    name: template.name,
    shape: template.shape,
    color: template.color,
    accent: template.accent,
    isBoss: Boolean(isBoss),
    stage,
    maxHp: stats.maxHp,
    currentHp: stats.maxHp,
    atk: stats.atk,
    def: stats.def,
    expReward: stats.exp,
    goldReward: stats.gold,
    attackIntervalSec: isBoss
      ? COMBAT_CONFIG.bossAttackIntervalSec
      : COMBAT_CONFIG.normalAttackIntervalSec,
  };
}

/**
 * Menghitung durasi rata-rata (detik) untuk mengalahkan 1 monster normal + waktu respawn.
 * Menjamin perhitungan offline konsisten dengan kecepatan farming normal aktual.
 */
export function estimateNormalCycleSeconds(playerStats, stage, initialPlayerAttackTimer = 0) {
  const monster = getEnemyStats(stage, false);
  const dmgPerHit = computeDamage(playerStats.atk, monster.def);
  const hitsNeeded = Math.max(1, Math.ceil(monster.maxHp / dmgPerHit));
  const initialTimer = Number.isFinite(initialPlayerAttackTimer)
    ? Math.max(0, Math.min(PLAYER_CONFIG.attackIntervalSec, initialPlayerAttackTimer))
    : 0;
  const combatTimeSec = (hitsNeeded * PLAYER_CONFIG.attackIntervalSec) - initialTimer;
  return combatTimeSec + COMBAT_CONFIG.respawnDelaySec;
}

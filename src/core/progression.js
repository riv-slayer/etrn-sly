/**
 * Logika murni progresi karakter, scaling monster/reward, format angka, dan sanitasi save.
 * Dipakai bersama oleh simulasi normal dan kalkulator offline agar selalu konsisten.
 */

import {
  COMBAT_CONFIG,
  DROP_CONFIG,
  MONSTER_SCALING,
  OFFLINE_CONFIG,
  PLAYER_CONFIG,
  RARITIES,
  SCHEMA_VERSION,
  VALIDATION_LIMITS,
} from '../data/gameData.js';
import { createStarterWeapon, sanitizeWeapon } from './equipment.js';

/**
 * Memformat angka besar menjadi bentuk ringkas yang mudah dibaca.
 */
export function formatNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);

  if (abs < 1000) return `${sign}${Math.floor(abs)}`;
  const suffixes = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc'];
  const tier = Math.floor(Math.log10(abs) / 3);
  if (tier >= suffixes.length) {
    return `${sign}${abs.toExponential(2)}`;
  }
  const scaled = abs / Math.pow(1000, tier);
  const formatted = scaled >= 100 ? scaled.toFixed(0) : scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2);
  return `${sign}${formatted.replace(/\.0+$/, '')}${suffixes[tier]}`;
}

/**
 * Menghitung kebutuhan EXP untuk naik dari `level` ke `level + 1`.
 */
export function getExpRequired(level) {
  const safeLevel = Math.max(1, Math.min(VALIDATION_LIMITS.maxLevel, Math.floor(Number(level) || 1)));
  return Math.max(1, Math.floor(PLAYER_CONFIG.baseExpReq * Math.pow(PLAYER_CONFIG.expGrowth, safeLevel - 1)));
}

/**
 * Menghitung statistik dasar karakter dari level (tanpa senjata).
 */
export function getPlayerBaseStats(level) {
  const safeLevel = Math.max(1, Math.min(VALIDATION_LIMITS.maxLevel, Math.floor(Number(level) || 1)));
  return {
    maxHp: Math.floor(PLAYER_CONFIG.baseHp + (safeLevel - 1) * PLAYER_CONFIG.hpPerLevel),
    atk: Math.floor(PLAYER_CONFIG.baseAtk + (safeLevel - 1) * PLAYER_CONFIG.atkPerLevel),
    def: Math.floor(PLAYER_CONFIG.baseDef + (safeLevel - 1) * PLAYER_CONFIG.defPerLevel),
  };
}

/**
 * Menghitung total statistik efektif karakter (dasar + senjata terpasang).
 */
export function getEffectivePlayerStats(level, weapon) {
  const base = getPlayerBaseStats(level);
  const bonusHp = weapon ? Math.max(0, Math.floor(Number(weapon.hpBonus) || 0)) : 0;
  const bonusAtk = weapon ? Math.max(0, Math.floor(Number(weapon.atkBonus) || 0)) : 0;
  const bonusDef = weapon ? Math.max(0, Math.floor(Number(weapon.defBonus) || 0)) : 0;

  return {
    baseHp: base.maxHp,
    baseAtk: base.atk,
    baseDef: base.def,
    bonusHp,
    bonusAtk,
    bonusDef,
    maxHp: base.maxHp + bonusHp,
    atk: base.atk + bonusAtk,
    def: base.def + bonusDef,
  };
}

/**
 * Sumber tunggal rumus scaling monster normal & Boss beserta reward EXP/Gold.
 */
export function getEnemyStats(stage, isBoss = false) {
  const safeStage = Math.max(1, Math.min(VALIDATION_LIMITS.maxStage, Math.floor(Number(stage) || 1)));
  const expFactor = safeStage - 1;

  const normalHp = MONSTER_SCALING.baseHp * Math.pow(MONSTER_SCALING.hpGrowth, expFactor);
  const normalAtk = MONSTER_SCALING.baseAtk * Math.pow(MONSTER_SCALING.atkGrowth, expFactor);
  const normalDef = MONSTER_SCALING.baseDef * Math.pow(MONSTER_SCALING.defGrowth, expFactor);
  const normalExp = MONSTER_SCALING.baseExp * Math.pow(MONSTER_SCALING.expGrowth, expFactor);
  const normalGold = MONSTER_SCALING.baseGold * Math.pow(MONSTER_SCALING.goldGrowth, expFactor);

  if (isBoss) {
    return {
      maxHp: Math.max(1, Math.floor(normalHp * MONSTER_SCALING.bossHpMult)),
      atk: Math.max(1, Math.floor(normalAtk * MONSTER_SCALING.bossAtkMult)),
      def: Math.max(0, Math.floor(normalDef * MONSTER_SCALING.bossDefMult)),
      exp: Math.max(1, Math.floor(normalExp * MONSTER_SCALING.bossExpMult)),
      gold: Math.max(1, Math.floor(normalGold * MONSTER_SCALING.bossGoldMult)),
    };
  }

  return {
    maxHp: Math.max(1, Math.floor(normalHp)),
    atk: Math.max(1, Math.floor(normalAtk)),
    def: Math.max(0, Math.floor(normalDef)),
    exp: Math.max(1, Math.floor(normalExp)),
    gold: Math.max(1, Math.floor(normalGold)),
  };
}

/**
 * Menambahkan EXP dan menangani level up (termasuk multi-level saat klaim offline).
 */
export function applyExpGain(player, expAmount) {
  const gained = Math.max(0, Math.floor(Number(expAmount) || 0));
  player.exp = clampCurrency(player.exp + gained);

  let levelsGained = 0;
  while (player.level < VALIDATION_LIMITS.maxLevel) {
    const req = getExpRequired(player.level);
    if (player.exp < req) break;
    player.exp -= req;
    player.level += 1;
    levelsGained += 1;
  }

  return {
    levelsGained,
    newLevel: player.level,
    newExp: player.exp,
  };
}

/**
 * Membuat save state awal untuk pemain baru.
 */
export function createInitialState(nowMs = Date.now()) {
  const starterWeapon = createStarterWeapon(nowMs);
  const effective = getEffectivePlayerStats(1, starterWeapon);

  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: nowMs,
    lastActiveAt: nowMs,
    player: {
      level: 1,
      exp: 0,
      gold: 0,
      currentHp: effective.maxHp,
    },
    progress: {
      stage: 1,
      waveKills: 0,
      autoRetryBoss: true,
    },
    equipment: {
      weapon: starterWeapon,
      dropHistory: [],
    },
    stats: {
      totalKills: 0,
      totalBossKills: 0,
      totalOfflineSecondsClaimed: 0,
    },
    pendingOffline: null,
  };
}

/**
 * Sanitasi menyeluruh terhadap data save yang dimuat dari browser (IndexedDB).
 * Mencegah crash, nilai NaN, negatif, atau manipulasi angka tak wajar.
 */
export function sanitizeSaveState(raw, nowMs = Date.now()) {
  const base = createInitialState(nowMs);
  if (!raw || typeof raw !== 'object') return base;

  const weapon = sanitizeWeapon(raw.equipment?.weapon, base.equipment.weapon);
  const level = clampInt(raw.player?.level, 1, VALIDATION_LIMITS.maxLevel, 1);
  const effective = getEffectivePlayerStats(level, weapon);

  const rawHistory = Array.isArray(raw.equipment?.dropHistory) ? raw.equipment.dropHistory : [];
  const dropHistory = rawHistory
    .slice(0, DROP_CONFIG.maxDropHistory)
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      name: typeof entry.name === 'string' ? entry.name.slice(0, VALIDATION_LIMITS.maxStringLen) : 'Senjata',
      rarity: RARITIES[entry.rarity] ? entry.rarity : 'common',
      powerScore: Number.isFinite(Number(entry.powerScore)) ? Math.max(0, Math.round(Number(entry.powerScore) * 10) / 10) : 0,
      equipped: Boolean(entry.equipped),
      stageTier: clampInt(entry.stageTier, 1, VALIDATION_LIMITS.maxStage, 1),
    }));

  const stage = clampInt(raw.progress?.stage, 1, VALIDATION_LIMITS.maxStage, 1);
  const waveKills = clampInt(raw.progress?.waveKills, 0, COMBAT_CONFIG.waveTarget, 0);
  const autoRetryBoss = typeof raw.progress?.autoRetryBoss === 'boolean'
    ? raw.progress.autoRetryBoss
    : true;

  const createdAt = isValidTimestamp(raw.createdAt) ? Math.floor(Number(raw.createdAt)) : nowMs;
  const lastActiveAt = isValidTimestamp(raw.lastActiveAt) ? Math.floor(Number(raw.lastActiveAt)) : nowMs;

  const rawHp = Number(raw.player?.currentHp);
  const currentHp = Number.isFinite(rawHp) && rawHp > 0
    ? Math.min(effective.maxHp, Math.floor(rawHp))
    : effective.maxHp;

  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt,
    lastActiveAt,
    player: {
      level,
      exp: clampCurrency(raw.player?.exp),
      gold: clampCurrency(raw.player?.gold),
      currentHp,
    },
    progress: {
      stage,
      waveKills,
      autoRetryBoss,
    },
    equipment: {
      weapon,
      dropHistory,
    },
    stats: {
      totalKills: clampInt(raw.stats?.totalKills, 0, 1e12, 0),
      totalBossKills: clampInt(raw.stats?.totalBossKills, 0, 1e9, 0),
      totalOfflineSecondsClaimed: clampInt(raw.stats?.totalOfflineSecondsClaimed, 0, 1e12, 0),
    },
    pendingOffline: sanitizePendingOffline(raw.pendingOffline),
  };
}

function sanitizePendingOffline(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const expGained = Math.floor(Number(raw.expGained) || 0);
  const goldGained = Math.floor(Number(raw.goldGained) || 0);
  const estimatedKills = Math.floor(Number(raw.estimatedKills) || 0);
  if (expGained <= 0 && goldGained <= 0) return null;

  return {
    eligible: true,
    stage: clampInt(raw.stage, 1, VALIDATION_LIMITS.maxStage, 1),
    rawSeconds: clampInt(raw.rawSeconds, 0, 365 * 24 * 3600 * 10, 0),
    cappedSeconds: clampInt(raw.cappedSeconds, 0, OFFLINE_CONFIG.maxSeconds, 0),
    wasCapped: Boolean(raw.wasCapped),
    efficiency: OFFLINE_CONFIG.efficiency,
    effectiveSeconds: clampInt(raw.effectiveSeconds, 0, OFFLINE_CONFIG.maxSeconds, 0),
    estimatedKills: Math.max(0, estimatedKills),
    expGained: clampCurrency(expGained),
    goldGained: clampCurrency(goldGained),
    startingHp: Number.isFinite(raw.startingHp) && raw.startingHp > 0
      ? Math.floor(raw.startingHp)
      : null,
    endingHp: Number.isFinite(raw.endingHp) && raw.endingHp > 0
      ? Math.floor(raw.endingHp)
      : null,
    calculatedAt: isValidTimestamp(raw.calculatedAt) ? Math.floor(Number(raw.calculatedAt)) : Date.now(),
  };
}

function clampInt(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

function clampCurrency(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(VALIDATION_LIMITS.maxCurrency, Math.floor(num));
}

function isValidTimestamp(val) {
  const num = Number(val);
  return Number.isFinite(num) && num > 1_577_836_800_000; // >= 2020-01-01
}

/**
 * Logika murni equipment (1 kategori: Senjata) — generator drop, skor, auto-equip, dan sanitasi.
 * Modul ini tidak bergantung pada DOM maupun penyimpanan browser.
 */

import {
  DROP_CONFIG,
  RARITIES,
  RARITY_ORDER,
  VALIDATION_LIMITS,
  WEAPON_TEMPLATES,
} from '../data/gameData.js';

/**
 * Menghitung skor kekuatan senjata secara deterministik.
 * Rumus: ATK * 3 + DEF * 2 + HP * 0.2
 */
export function calculateEquipmentScore(item) {
  if (!item || typeof item !== 'object') return 0;
  const atk = safeNonNegNumber(item.atkBonus);
  const def = safeNonNegNumber(item.defBonus);
  const hp = safeNonNegNumber(item.hpBonus);
  const { scoreWeights } = DROP_CONFIG;
  const raw = atk * scoreWeights.atk + def * scoreWeights.def + hp * scoreWeights.hp;
  return Math.round(raw * 10) / 10;
}

/**
 * Membuat senjata awal pemain agar statistik awal konsisten.
 */
export function createStarterWeapon(nowMs = Date.now()) {
  const weapon = {
    id: 'starter_pedang_kayu',
    name: 'Pedang Kayu',
    category: 'weapon',
    rarity: 'common',
    stageTier: 1,
    atkBonus: 3,
    defBonus: 1,
    hpBonus: 12,
    powerScore: 0,
    obtainedAt: nowMs,
  };
  weapon.powerScore = calculateEquipmentScore(weapon);
  return weapon;
}

/**
 * Memilih rarity berdasarkan bobot monster normal atau Boss.
 */
export function rollRarity(isBoss = false, randomFn = Math.random) {
  const weightKey = isBoss ? 'bossWeight' : 'normalWeight';
  const totalWeight = RARITY_ORDER.reduce((sum, key) => sum + RARITIES[key][weightKey], 0);
  const rRaw = Number(randomFn());
  const safeRand = Number.isFinite(rRaw) ? Math.max(0, Math.min(0.999999, rRaw)) : 0;
  let roll = safeRand * totalWeight;

  for (const key of RARITY_ORDER) {
    roll -= RARITIES[key][weightKey];
    if (roll < 0) return key;
  }
  return 'common';
}

/**
 * Menghasilkan senjata baru berdasarkan tingkat area farming saat ini.
 */
export function generateWeaponDrop(stage, isBoss = false, randomFn = Math.random, nowMs = Date.now()) {
  const safeStage = Math.max(1, Math.min(VALIDATION_LIMITS.maxStage, Math.floor(Number(stage) || 1)));
  const rarityId = rollRarity(isBoss, randomFn);
  const rarityInfo = RARITIES[rarityId] || RARITIES.common;
  const growth = Math.pow(DROP_CONFIG.stageGrowth, safeStage - 1);

  const varianceRange = DROP_CONFIG.rollVarianceMax - DROP_CONFIG.rollVarianceMin;
  const rollFactor = () => {
    const r = Number(randomFn());
    const safe = Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 0.5;
    return DROP_CONFIG.rollVarianceMin + safe * varianceRange;
  };

  const atkBonus = Math.max(1, Math.floor(DROP_CONFIG.baseAtk * growth * rarityInfo.multiplier * rollFactor()));
  const defBonus = Math.max(1, Math.floor(DROP_CONFIG.baseDef * growth * rarityInfo.multiplier * rollFactor()));
  const hpBonus = Math.max(5, Math.floor(DROP_CONFIG.baseHp * growth * rarityInfo.multiplier * rollFactor()));

  const templateIndex = Math.min(
    WEAPON_TEMPLATES.length - 1,
    Math.floor((safeStage - 1) / 3) + (rarityId === 'legendary' ? 1 : 0)
  );
  const baseName = WEAPON_TEMPLATES[templateIndex];
  const suffix = rarityId === 'common' ? '' : ` ${rarityInfo.label}`;

  const idRoll = randomFn();
  const item = {
    id: `wpn_${nowMs}_${Math.floor(Math.max(0, Math.min(0.999999, Number.isFinite(Number(idRoll)) ? Number(idRoll) : 0.1)) * 1e6)}`,
    name: `${baseName}${suffix}`,
    category: 'weapon',
    rarity: rarityInfo.id,
    stageTier: safeStage,
    atkBonus,
    defBonus,
    hpBonus,
    powerScore: 0,
    obtainedAt: nowMs,
  };
  item.powerScore = calculateEquipmentScore(item);
  return item;
}

/**
 * Menentukan apakah senjata drop lebih kuat daripada senjata yang sedang dipakai.
 */
export function evaluateAutoEquip(currentWeapon, candidateWeapon) {
  const currentScore = calculateEquipmentScore(currentWeapon);
  const candidateScore = calculateEquipmentScore(candidateWeapon);
  const scoreDiff = Math.round((candidateScore - currentScore) * 10) / 10;

  return {
    shouldEquip: candidateScore > currentScore,
    currentScore,
    candidateScore,
    scoreDiff,
  };
}

/**
 * Sanitasi objek senjata yang dimuat dari IndexedDB (tidak percaya mentah data browser).
 */
export function sanitizeWeapon(raw, fallback = null) {
  const baseFallback = fallback || createStarterWeapon();
  if (!raw || typeof raw !== 'object') return baseFallback;

  const rarity = RARITIES[raw.rarity] ? raw.rarity : 'common';
  const nameRaw = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = nameRaw ? nameRaw.slice(0, VALIDATION_LIMITS.maxStringLen) : baseFallback.name;
  const idRaw = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = idRaw ? idRaw.slice(0, VALIDATION_LIMITS.maxStringLen) : baseFallback.id;

  const stageTier = Math.max(
    1,
    Math.min(VALIDATION_LIMITS.maxStage, Math.floor(Number(raw.stageTier) || 1))
  );

  const weapon = {
    id,
    name,
    category: 'weapon',
    rarity,
    stageTier,
    atkBonus: clampWeaponStat(raw.atkBonus, baseFallback.atkBonus),
    defBonus: clampWeaponStat(raw.defBonus, baseFallback.defBonus),
    hpBonus: clampWeaponStat(raw.hpBonus, baseFallback.hpBonus),
    powerScore: 0,
    obtainedAt: Number.isFinite(Number(raw.obtainedAt)) && Number(raw.obtainedAt) > 0
      ? Math.floor(Number(raw.obtainedAt))
      : Date.now(),
  };
  weapon.powerScore = calculateEquipmentScore(weapon);
  return weapon;
}

function safeNonNegNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

function clampWeaponStat(val, fallbackVal) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallbackVal;
  return Math.min(VALIDATION_LIMITS.maxWeaponStat, Math.floor(num));
}

/**
 * Data statis dan parameter keseimbangan ETERNAL SLAYER (Phase 1 — Tahap 1).
 * Seluruh rumus di modul core membaca nilai dari file ini agar mudah diaudit.
 */

export const SCHEMA_VERSION = 1;

export const DB_CONFIG = Object.freeze({
  name: 'eternal_slayer_db',
  version: 1,
  storeName: 'save_state',
  primaryKey: 'primary_save',
});

export const AREA_INFO = Object.freeze({
  id: 'padang_abu',
  name: 'Padang Abu',
});

export const PLAYER_CONFIG = Object.freeze({
  baseHp: 120,
  baseAtk: 15,
  baseDef: 5,
  hpPerLevel: 30,
  atkPerLevel: 6,
  defPerLevel: 2,
  attackIntervalSec: 1.0,
  killHealRatio: 0.2,
  baseExpReq: 50,
  expGrowth: 1.24,
});

export const COMBAT_CONFIG = Object.freeze({
  waveTarget: 5,
  bossTimerSec: 30,
  respawnDelaySec: 0.65,
  maxDeltaSec: 0.1,
  normalAttackIntervalSec: 1.6,
  bossAttackIntervalSec: 1.3,
  defenseConstant: 100,
});

export const MONSTER_SCALING = Object.freeze({
  baseHp: 60,
  hpGrowth: 1.24,
  baseAtk: 8,
  atkGrowth: 1.2,
  baseDef: 2,
  defGrowth: 1.15,
  baseExp: 18,
  expGrowth: 1.2,
  baseGold: 10,
  goldGrowth: 1.2,
  bossHpMult: 4.5,
  bossAtkMult: 1.5,
  bossDefMult: 1.35,
  bossExpMult: 4.5,
  bossGoldMult: 5.0,
});

export const NORMAL_MONSTERS = Object.freeze([
  Object.freeze({
    id: 'slime_abu',
    name: 'Slime Abu',
    shape: 'slime',
    color: '#64748b',
    accent: '#94a3b8',
  }),
  Object.freeze({
    id: 'serigala_kerdil',
    name: 'Serigala Kerdil',
    shape: 'wolf',
    color: '#475569',
    accent: '#cbd5e1',
  }),
  Object.freeze({
    id: 'goblin_pening',
    name: 'Goblin Pening',
    shape: 'goblin',
    color: '#3f6212',
    accent: '#84cc16',
  }),
]);

export const BOSS_MONSTER = Object.freeze({
  id: 'raja_batu',
  name: 'Raja Batu',
  shape: 'boss',
  color: '#7f1d1d',
  accent: '#f97316',
});

export const RARITIES = Object.freeze({
  common: Object.freeze({
    id: 'common',
    label: 'Common',
    multiplier: 1.0,
    normalWeight: 68,
    bossWeight: 20,
    cssClass: 'common',
  }),
  rare: Object.freeze({
    id: 'rare',
    label: 'Rare',
    multiplier: 1.4,
    normalWeight: 24,
    bossWeight: 48,
    cssClass: 'rare',
  }),
  epic: Object.freeze({
    id: 'epic',
    label: 'Epic',
    multiplier: 1.95,
    normalWeight: 7,
    bossWeight: 25,
    cssClass: 'epic',
  }),
  legendary: Object.freeze({
    id: 'legendary',
    label: 'Legendary',
    multiplier: 2.7,
    normalWeight: 1,
    bossWeight: 7,
    cssClass: 'legendary',
  }),
});

export const RARITY_ORDER = Object.freeze(['common', 'rare', 'epic', 'legendary']);

export const WEAPON_TEMPLATES = Object.freeze([
  'Pedang Kayu',
  'Pedang Besi',
  'Bilah Baja',
  'Pedang Rune',
  'Pedang Abadi',
]);

export const DROP_CONFIG = Object.freeze({
  normalDropChance: 0.25,
  bossDropChance: 1.0,
  baseAtk: 4,
  baseDef: 1.5,
  baseHp: 18,
  stageGrowth: 1.19,
  rollVarianceMin: 0.9,
  rollVarianceMax: 1.15,
  scoreWeights: Object.freeze({
    atk: 3,
    def: 2,
    hp: 0.2,
  }),
  maxDropHistory: 5,
  maxCombatLog: 8,
});

export const OFFLINE_CONFIG = Object.freeze({
  maxSeconds: 12 * 3600,
  efficiency: 0.8,
  minSecondsToReward: 30,
});

export const FPS_CONFIG = Object.freeze({
  mobileTargetFps: 30,
  desktopTargetFps: 60,
});

export const SAVE_CONFIG = Object.freeze({
  autoSaveDebounceMs: 2500,
  heartbeatSaveMs: 15000,
});

/**
 * Catatan PM: maxStage = 10.000 adalah BATAS SEMENTARA khusus Phase 1.
 * Target jangka panjang proyek tetap 100.000 stage prosedural
 * (membutuhkan utilitas BigNumber/scaling bertahap sebelum melampaui batas float64).
 */
export const VALIDATION_LIMITS = Object.freeze({
  maxStage: 10000, // Batas sementara Phase 1 (target jangka panjang: 100.000 stage prosedural)
  maxLevel: 10000,
  maxCurrency: 1e30,
  maxWeaponStat: 1e20,
  maxStringLen: 80,
});

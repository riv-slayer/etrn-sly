import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOfflineEarnings } from '../src/core/offline.js';
import { createInitialState, getEffectivePlayerStats, sanitizeSaveState } from '../src/core/progression.js';

const NOW = 1_800_000_000_000;

function makeState({ seconds = 30, hp, stage = 1 } = {}) {
  const state = createInitialState(NOW - seconds * 1000);
  state.lastActiveAt = NOW - seconds * 1000;
  state.progress.stage = stage;
  if (hp !== undefined) state.player.currentHp = hp;
  return state;
}

test('valid HP survives normal farming and produces offline reward', () => {
  const state = makeState({ hp: 132 });
  const result = calculateOfflineEarnings(state, NOW);
  assert.equal(result.eligible, true);
  assert.ok(result.estimatedKills > 0);
  assert.ok(result.endingHp > 0);
  assert.equal(result.efficiency, 0.8);
});

test('zero HP is rejected as not survivable', () => {
  const result = calculateOfflineEarnings(makeState({ hp: 0 }), NOW);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'SURVIVABILITY_TOO_LOW');
});

test('low starting HP is rejected when the first enemy hit would kill', () => {
  const result = calculateOfflineEarnings(makeState({ hp: 1 }), NOW);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'SURVIVABILITY_TOO_LOW');
});

test('missing, null, string, boolean, object, non-finite and negative HP are invalid', () => {
  const invalidValues = [undefined, null, '100', true, {}, NaN, Infinity, -1];
  for (const hp of invalidValues) {
    const state = makeState();
    if (hp === undefined) delete state.player.currentHp;
    else state.player.currentHp = hp;
    const result = calculateOfflineEarnings(state, NOW);
    assert.equal(result.eligible, false, `expected rejection for HP=${String(hp)}`);
    assert.equal(result.reason, 'INVALID_PLAYER_HP', `wrong reason for HP=${String(hp)}`);
  }
});

test('HP above max is clamped locally without mutating save state', () => {
  const state = makeState({ hp: 9999 });
  const maxHp = getEffectivePlayerStats(state.player.level, state.equipment.weapon).maxHp;
  const result = calculateOfflineEarnings(state, NOW);
  assert.equal(result.eligible, true);
  assert.equal(result.startingHp, maxHp);
  assert.equal(state.player.currentHp, 9999);
});

test('offline duration is capped at 12 hours and uses 80 percent efficiency', () => {
  const state = makeState({ seconds: 24 * 3600, hp: 132 });
  const result = calculateOfflineEarnings(state, NOW);
  assert.equal(result.eligible, true);
  assert.equal(result.cappedSeconds, 12 * 3600);
  assert.equal(result.effectiveSeconds, Math.floor(12 * 3600 * 0.8));
  assert.equal(result.wasCapped, true);
});

test('less than the minimum offline duration is not rewarded', () => {
  const result = calculateOfflineEarnings(makeState({ seconds: 29, hp: 132 }), NOW);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'BELOW_MINIMUM');
});

test('offline simulation does not alter the active-combat initial timers', async () => {
  const combatSource = await import('../src/core/combat.js');
  const state = makeState({ hp: 132 });
  const playerStats = getEffectivePlayerStats(state.player.level, state.equipment.weapon);
  const cycle = combatSource.estimateNormalCycleSeconds(playerStats, 1, 0.2);
  const noOffsetCycle = combatSource.estimateNormalCycleSeconds(playerStats, 1, 0);
  assert.ok(cycle < noOffsetCycle);
  assert.equal(cycle, noOffsetCycle - 0.2);
});

test('full HP is rejected when sustained farming would eventually kill the player', () => {
  const result = calculateOfflineEarnings(makeState({ seconds: 3600, hp: 132, stage: 3 }), NOW);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'SURVIVABILITY_TOO_LOW');
});

test('pending offline sanitization preserves the simulated ending HP', () => {
  const state = makeState({ seconds: 30, hp: 132 });
  const reward = calculateOfflineEarnings(state, NOW);
  assert.equal(reward.eligible, true);
  state.pendingOffline = reward;
  const sanitized = sanitizeSaveState(state, NOW);
  assert.equal(sanitized.pendingOffline.endingHp, reward.endingHp);
  assert.equal(sanitized.pendingOffline.startingHp, reward.startingHp);
});

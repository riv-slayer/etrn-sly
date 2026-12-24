/**
 * Orkestrator utama ETERNAL SLAYER (Phase 1 — Tahap 1).
 * Menghubungkan state lokal IndexedDB, loop auto-combat (30 FPS mobile / 60 FPS desktop),
 * offline earnings anti-klaim-ganda, renderer Canvas 2D, dan UI controller.
 */

import {
  COMBAT_CONFIG,
  DROP_CONFIG,
  FPS_CONFIG,
  PLAYER_CONFIG,
  SAVE_CONFIG,
} from './data/gameData.js';
import { computeDamage, createEnemyInstance } from './core/combat.js';
import { evaluateAutoEquip, generateWeaponDrop } from './core/equipment.js';
import { calculateOfflineEarnings } from './core/offline.js';
import {
  applyExpGain,
  createInitialState,
  formatNumber,
  getEffectivePlayerStats,
  getExpRequired,
  sanitizeSaveState,
} from './core/progression.js';
import { clearGameState, loadGameState, saveGameState } from './storage/db.js';
import { CanvasRenderer } from './render/canvasRenderer.js';
import { UIController } from './ui/uiController.js';

function detectMobileDevice() {
  const coarse = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return coarse || uaMobile;
}

class EternalSlayerApp {
  constructor() {
    this.isMobile = detectMobileDevice();
    this.targetFps = this.isMobile ? FPS_CONFIG.mobileTargetFps : FPS_CONFIG.desktopTargetFps;
    this.frameIntervalMs = 1000 / this.targetFps;

    this.ui = new UIController();
    this.renderer = new CanvasRenderer(document.getElementById('battleCanvas'));

    this.state = createInitialState(Date.now());
    this.activeEnemy = null;
    this.playerAttackTimer = 0;
    this.enemyAttackTimer = 0;
    this.respawnTimer = 0;
    this.bossTimer = COMBAT_CONFIG.bossTimerSec;

    this.combatLogs = [];
    this.lastDropBanner = null;
    this.pausedForOfflineModal = false;

    this.lastFrameTime = 0;
    this.lastHeartbeatAt = Date.now();
    this.saveDebounceTimer = null;
    this.storageAvailable = true;
    this.isSaving = false;
    this.pendingSave = false;
  }

  async start() {
    this.ui.renderFpsTarget(this.targetFps, this.isMobile);
    this.ui.bindEvents({
      onChallengeBoss: () => this.challengeBossManually(),
      onToggleAutoRetry: () => this.toggleAutoRetryBoss(),
      onClaimOffline: () => this.claimOfflineReward(),
      onResetSave: () => this.resetLocalData(),
    });

    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.persistNow(true);
      }
    });
    window.addEventListener('pagehide', () => this.persistNow(true));
    window.addEventListener('beforeunload', () => this.persistNow(true));

    await this.loadInitialData();

    this.spawnEnemy(false);
    this.renderUI();
    this.lastFrameTime = performance.now();
    requestAnimationFrame((ts) => this.loop(ts));
  }

  async loadInitialData() {
    const nowMs = Date.now();
    const loadResult = await loadGameState();

    if (loadResult.storageMode === 'memory-fallback') {
      this.storageAvailable = false;
      this.ui.renderSaveStatus('Memori Sementara', true);
      this.ui.showStorageWarning(
        `Penyimpanan IndexedDB tidak dapat dipakai (${loadResult.error}). Progres hanya bertahan selama halaman ini tidak ditutup.`
      );
    }

    if (loadResult.data) {
      this.state = sanitizeSaveState(loadResult.data, nowMs);
      this.addLog('info', `Progres dimuat (Level ${this.state.player.level}, Tingkat ${this.state.progress.stage}).`);

      // Pending reward dari versi lama belum memiliki hasil survivability (endingHp).
      // Hitung ulang memakai durasi & HP logout yang tersimpan agar tidak melewati aturan Batch 2.
      const hasValidatedPending = this.state.pendingOffline
        && Number.isFinite(this.state.pendingOffline.endingHp)
        && this.state.pendingOffline.endingHp > 0;

      if (hasValidatedPending) {
        this.pausedForOfflineModal = true;
        this.ui.showOfflineModal(this.state.pendingOffline);
      } else {
        const offlineInput = {
          ...this.state,
          lastActiveAt: this.state.pendingOffline
            ? nowMs - (this.state.pendingOffline.rawSeconds * 1000)
            : loadResult.data.lastActiveAt,
          player: {
            ...this.state.player,
            currentHp: loadResult.data.player?.currentHp,
          },
        };
        const offlineReward = calculateOfflineEarnings(offlineInput, nowMs);
        if (offlineReward.eligible) {
          this.state.pendingOffline = offlineReward;
          this.state.lastActiveAt = nowMs;
          this.pausedForOfflineModal = true;
          await this.persistNow(false);
          this.ui.showOfflineModal(offlineReward);
        } else {
          this.state.pendingOffline = null;
          if (offlineReward.reason === 'SURVIVABILITY_TOO_LOW') {
            this.addLog('info', 'Hadiah offline tidak diberikan: karakter diproyeksikan kalah saat farming normal.');
          } else if (offlineReward.reason === 'INVALID_PLAYER_HP') {
            this.addLog('info', 'Hadiah offline tidak diberikan: data HP saat logout tidak valid.');
          }
          this.state.lastActiveAt = nowMs;
          await this.persistNow(false);
        }
      }
    } else {
      this.state = createInitialState(nowMs);
      this.addLog('info', 'Permainan baru dimulai di Padang Abu.');
      await this.persistNow(false);
    }

    const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
    if (
      !Number.isFinite(Number(this.state.player.currentHp))
      || this.state.player.currentHp <= 0
      || this.state.player.currentHp > effective.maxHp
    ) {
      this.state.player.currentHp = effective.maxHp;
    }
  }

  loop(timestamp) {
    const elapsedMs = timestamp - this.lastFrameTime;

    if (elapsedMs >= this.frameIntervalMs) {
      const dt = Math.min(COMBAT_CONFIG.maxDeltaSec, elapsedMs / 1000);
      this.lastFrameTime = timestamp - (elapsedMs % this.frameIntervalMs);

      if (!this.pausedForOfflineModal) {
        this.updateCombat(dt);
      }

      this.renderer.updateVisuals(dt);
      const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
      this.renderer.render({
        isBoss: Boolean(this.activeEnemy && this.activeEnemy.isBoss),
        enemy: this.activeEnemy,
        playerHp: this.state.player.currentHp,
        playerMaxHp: effective.maxHp,
      });

      this.renderUI();

      // Heartbeat agar lastActiveAt tetap segar meski tidak ada klik/event
      const nowMs = Date.now();
      if (!this.pausedForOfflineModal && nowMs - this.lastHeartbeatAt >= SAVE_CONFIG.heartbeatSaveMs) {
        this.lastHeartbeatAt = nowMs;
        this.state.lastActiveAt = nowMs;
        this.persistNow(false);
      }
    }

    requestAnimationFrame((ts) => this.loop(ts));
  }

  updateCombat(dt) {
    const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);

    if (!this.activeEnemy) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        const shouldSpawnBoss = this.state.progress.autoRetryBoss
          && this.state.progress.waveKills >= COMBAT_CONFIG.waveTarget;
        this.spawnEnemy(shouldSpawnBoss);
      }
      return;
    }

    if (this.activeEnemy.isBoss) {
      this.bossTimer -= dt;
      if (this.bossTimer <= 0) {
        this.handleBossFailure('Waktu habis! Kembali farming monster normal.');
        return;
      }
    }

    // Serangan otomatis karakter
    this.playerAttackTimer += dt;
    if (this.playerAttackTimer >= PLAYER_CONFIG.attackIntervalSec) {
      this.playerAttackTimer -= PLAYER_CONFIG.attackIntervalSec;
      const dmg = computeDamage(effective.atk, this.activeEnemy.def);
      this.activeEnemy.currentHp = Math.max(0, this.activeEnemy.currentHp - dmg);
      this.renderer.triggerHeroAttack(dmg, this.activeEnemy.isBoss);

      if (this.activeEnemy.currentHp <= 0) {
        this.handleEnemyDefeated(this.activeEnemy);
        return;
      }
    }

    // Serangan otomatis monster / Boss
    this.enemyAttackTimer += dt;
    if (this.enemyAttackTimer >= this.activeEnemy.attackIntervalSec) {
      this.enemyAttackTimer -= this.activeEnemy.attackIntervalSec;
      const dmg = computeDamage(this.activeEnemy.atk, effective.def);
      this.state.player.currentHp = Math.max(0, this.state.player.currentHp - dmg);
      this.renderer.triggerEnemyAttack(dmg);

      if (this.state.player.currentHp <= 0) {
        if (this.activeEnemy.isBoss) {
          this.handleBossFailure(`Kalah dari Boss ${this.activeEnemy.name}. Kembali farming monster normal.`);
        } else {
          this.state.player.currentHp = effective.maxHp;
          this.addLog('info', 'Kalah dari monster normal — HP dipulihkan dan lanjut farming.');
          this.renderer.triggerLabel('HP Pulih!', '#86efac');
          this.activeEnemy = null;
          this.respawnTimer = COMBAT_CONFIG.respawnDelaySec;
          this.scheduleSave();
        }
      }
    }
  }

  spawnEnemy(isBoss) {
    this.activeEnemy = createEnemyInstance(this.state.progress.stage, isBoss);
    this.playerAttackTimer = 0.2;
    this.enemyAttackTimer = 0.5;

    if (isBoss) {
      const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
      this.state.player.currentHp = effective.maxHp;
      this.bossTimer = COMBAT_CONFIG.bossTimerSec;
      this.addLog('boss', `Boss ${this.activeEnemy.name} (Tk. ${this.state.progress.stage}) muncul!`);
      this.renderer.triggerLabel('BOSS MUNCUL!', '#fca5a5');
    }
  }

  handleEnemyDefeated(enemy) {
    const { player, progress, stats } = this.state;
    const prevStage = progress.stage;

    player.gold += enemy.goldReward;
    const levelResult = applyExpGain(player, enemy.expReward);
    stats.totalKills += 1;

    this.addLog(
      'reward',
      `${enemy.name} kalah! +${formatNumber(enemy.expReward)} EXP, +${formatNumber(enemy.goldReward)} Gold.`
    );

    const effectiveAfterExp = getEffectivePlayerStats(player.level, this.state.equipment.weapon);
    if (levelResult.levelsGained > 0) {
      player.currentHp = effectiveAfterExp.maxHp;
      this.addLog('level', `Naik ke Level ${levelResult.newLevel}! HP pulih penuh.`);
      this.renderer.triggerLabel(`LEVEL ${levelResult.newLevel}!`, '#e9d5ff');
    } else if (!enemy.isBoss) {
      const healAmount = Math.ceil(effectiveAfterExp.maxHp * PLAYER_CONFIG.killHealRatio);
      player.currentHp = Math.min(effectiveAfterExp.maxHp, player.currentHp + healAmount);
    }

    // Cek drop equipment (senjata)
    const dropChance = enemy.isBoss ? DROP_CONFIG.bossDropChance : DROP_CONFIG.normalDropChance;
    if (Math.random() < dropChance) {
      this.handleWeaponDrop(prevStage, enemy.isBoss);
    }

    if (enemy.isBoss) {
      stats.totalBossKills += 1;
      progress.stage += 1;
      progress.waveKills = 0;
      const latestStats = getEffectivePlayerStats(player.level, this.state.equipment.weapon);
      player.currentHp = latestStats.maxHp;
      this.addLog('boss', `Boss dikalahkan! Naik ke Tingkat ${progress.stage}.`);
      this.renderer.triggerLabel(`TINGKAT ${progress.stage}!`, '#fde047');
      this.persistNow(true);
    } else {
      progress.waveKills = Math.min(COMBAT_CONFIG.waveTarget, progress.waveKills + 1);
      if (levelResult.levelsGained > 0) {
        this.persistNow(true);
      } else {
        this.scheduleSave();
      }
    }

    this.activeEnemy = null;
    this.respawnTimer = COMBAT_CONFIG.respawnDelaySec;
  }

  handleBossFailure(message) {
    const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
    this.state.player.currentHp = effective.maxHp;
    this.state.progress.waveKills = 0;
    this.activeEnemy = null;
    this.respawnTimer = COMBAT_CONFIG.respawnDelaySec;

    this.addLog('boss', message);
    this.renderer.triggerLabel('Kembali Farming', '#fca5a5');
    this.persistNow(true);
  }

  handleWeaponDrop(stage, isBoss) {
    const candidate = generateWeaponDrop(stage, isBoss);
    const compare = evaluateAutoEquip(this.state.equipment.weapon, candidate);

    if (compare.shouldEquip) {
      const prevStats = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
      this.state.equipment.weapon = candidate;
      const updatedStats = getEffectivePlayerStats(this.state.player.level, candidate);
      const maxHpDiff = Math.max(0, updatedStats.maxHp - prevStats.maxHp);
      const rawCurrentHp = Number(this.state.player.currentHp);
      const safeCurrentHp = Number.isFinite(rawCurrentHp)
        ? Math.max(0, Math.floor(rawCurrentHp))
        : updatedStats.maxHp;
      this.state.player.currentHp = Math.min(
        updatedStats.maxHp,
        safeCurrentHp + maxHpDiff
      );
      this.lastDropBanner = {
        equipped: true,
        text: `Auto-Equip: ${candidate.name} (Skor ${compare.candidateScore} > ${compare.currentScore}, +${compare.scoreDiff}).`,
      };
      this.addLog('equip', `Dapat & otomatis pakai ${candidate.name} (+${compare.scoreDiff} skor).`);
      this.renderer.triggerLabel('SENJATA BARU!', '#7dd3fc');
    } else {
      this.lastDropBanner = {
        equipped: false,
        text: `Drop: ${candidate.name} (Skor ${compare.candidateScore} vs ${compare.currentScore}) — lebih lemah, tetap pakai senjata lama.`,
      };
      this.addLog('equip', `Drop ${candidate.name} dilewati (skor lebih rendah).`);
    }

    this.state.equipment.dropHistory.unshift({
      name: candidate.name,
      rarity: candidate.rarity,
      powerScore: candidate.powerScore,
      equipped: compare.shouldEquip,
      stageTier: candidate.stageTier,
    });
    if (this.state.equipment.dropHistory.length > DROP_CONFIG.maxDropHistory) {
      this.state.equipment.dropHistory.length = DROP_CONFIG.maxDropHistory;
    }

    this.persistNow(true);
  }

  challengeBossManually() {
    if (this.pausedForOfflineModal) return;
    if (this.activeEnemy && this.activeEnemy.isBoss) return;
    this.spawnEnemy(true);
    this.renderUI();
  }

  toggleAutoRetryBoss() {
    this.state.progress.autoRetryBoss = !this.state.progress.autoRetryBoss;
    const statusText = this.state.progress.autoRetryBoss ? 'ON' : 'OFF';
    this.addLog('info', `Auto-Retry Boss diubah menjadi ${statusText}.`);
    this.persistNow(true);
    this.renderUI();
  }

  async claimOfflineReward() {
    const reward = this.state.pendingOffline;
    if (!reward) {
      this.pausedForOfflineModal = false;
      this.ui.hideOfflineModal();
      return;
    }

    // Ambil nilai reward lalu kosongkan pendingOffline sebelum simpan (anti klaim ganda)
    this.state.pendingOffline = null;
    this.state.player.gold += reward.goldGained;
    const levelResult = applyExpGain(this.state.player, reward.expGained);
    this.state.stats.totalKills += reward.estimatedKills;
    this.state.stats.totalOfflineSecondsClaimed += reward.cappedSeconds;
    this.state.lastActiveAt = Date.now();

    const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
    if (levelResult.levelsGained > 0) {
      this.state.player.currentHp = effective.maxHp;
    } else if (Number.isFinite(reward.endingHp) && reward.endingHp > 0) {
      this.state.player.currentHp = Math.min(effective.maxHp, Math.floor(reward.endingHp));
    }

    this.addLog(
      'reward',
      `Hadiah offline diklaim: +${formatNumber(reward.expGained)} EXP, +${formatNumber(reward.goldGained)} Gold (${reward.estimatedKills} kill).`
    );

    this.ui.hideOfflineModal();
    this.pausedForOfflineModal = false;
    await this.persistNow(false);
    this.renderUI();
  }

  async resetLocalData() {
    const confirmed = window.confirm(
      'Hapus seluruh progres lokal ETERNAL SLAYER dan mulai ulang dari Level 1?'
    );
    if (!confirmed) return;

    if (this.saveDebounceTimer) {
      window.clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
    }
    this.pendingSave = false;
    await clearGameState();
    this.state = createInitialState(Date.now());
    this.combatLogs = [];
    this.lastDropBanner = null;
    this.pausedForOfflineModal = false;
    this.ui.hideOfflineModal();
    this.addLog('info', 'Data lokal berhasil direset. Permainan baru dimulai.');
    this.spawnEnemy(false);
    await this.persistNow(false);
    this.renderUI();
  }

  addLog(type, text) {
    this.combatLogs.unshift({ type, text });
    if (this.combatLogs.length > DROP_CONFIG.maxCombatLog) {
      this.combatLogs.length = DROP_CONFIG.maxCombatLog;
    }
  }

  scheduleSave() {
    if (this.saveDebounceTimer) return;
    this.saveDebounceTimer = window.setTimeout(() => {
      this.saveDebounceTimer = null;
      this.persistNow(true);
    }, SAVE_CONFIG.autoSaveDebounceMs);
  }

  async persistNow(updateTimestamp = true) {
    if (this.saveDebounceTimer) {
      window.clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
    }
    if (this.isSaving) {
      this.pendingSave = true;
      return;
    }
    if (updateTimestamp && !this.pausedForOfflineModal) {
      this.state.lastActiveAt = Date.now();
    }

    this.isSaving = true;
    this.pendingSave = false;
    this.ui.renderSaveStatus('Menyimpan...', false);

    const res = await saveGameState(this.state);
    this.isSaving = false;

    if (res.ok) {
      this.storageAvailable = true;
      this.ui.renderSaveStatus('Tersimpan Lokal', false);
      this.ui.showStorageWarning('');
    } else {
      this.storageAvailable = false;
      this.ui.renderSaveStatus('Memori Sementara', true);
      this.ui.showStorageWarning(
        `Gagal menyimpan ke IndexedDB (${res.error}). Progres hanya tersimpan sementara.`
      );
    }

    if (this.pendingSave) {
      this.pendingSave = false;
      await this.persistNow(false);
    }
  }

  renderUI() {
    const effective = getEffectivePlayerStats(this.state.player.level, this.state.equipment.weapon);
    const expReq = getExpRequired(this.state.player.level);

    this.ui.renderStats(this.state.player, effective, expReq);
    this.ui.renderProgress(this.state.progress, this.activeEnemy, this.bossTimer);
    this.ui.renderEquipment(this.state.equipment, this.lastDropBanner);
    this.ui.renderCombatLog(this.combatLogs);
  }
}

function showFatalStartupError(error) {
  const banner = document.getElementById('storageWarning');
  if (banner) {
    banner.textContent = `Terjadi error saat memulai game: ${error instanceof Error ? error.message : String(error)}`;
    banner.classList.remove('hidden');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    const app = new EternalSlayerApp();
    app.start().catch((err) => showFatalStartupError(err));
  } catch (err) {
    showFatalStartupError(err);
  }
});

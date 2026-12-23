/**
 * Pengelola tampilan DOM (UI). Menggunakan textContent agar aman dari injeksi HTML.
 */

import { AREA_INFO, COMBAT_CONFIG, RARITIES } from '../data/gameData.js';
import { formatDuration } from '../core/offline.js';
import { formatNumber } from '../core/progression.js';

export class UIController {
  constructor() {
    this.lastLogSignature = '';
    this.lastDropSignature = '';
    this.el = {
      storageWarning: document.getElementById('storageWarning'),
      areaLabel: document.getElementById('areaLabel'),
      fpsBadge: document.getElementById('fpsBadge'),
      saveBadge: document.getElementById('saveBadge'),
      combatModeLabel: document.getElementById('combatModeLabel'),
      waveLabel: document.getElementById('waveLabel'),
      bossTimerWrap: document.getElementById('bossTimerWrap'),
      bossNameLabel: document.getElementById('bossNameLabel'),
      bossTimerText: document.getElementById('bossTimerText'),
      bossTimerBar: document.getElementById('bossTimerBar'),
      btnChallengeBoss: document.getElementById('btnChallengeBoss'),
      btnToggleAutoRetry: document.getElementById('btnToggleAutoRetry'),
      combatLog: document.getElementById('combatLog'),
      levelBadge: document.getElementById('levelBadge'),
      expText: document.getElementById('expText'),
      expBar: document.getElementById('expBar'),
      goldText: document.getElementById('goldText'),
      statHp: document.getElementById('statHp'),
      statHpBonus: document.getElementById('statHpBonus'),
      statAtk: document.getElementById('statAtk'),
      statAtkBonus: document.getElementById('statAtkBonus'),
      statDef: document.getElementById('statDef'),
      statDefBonus: document.getElementById('statDefBonus'),
      weaponRarityBadge: document.getElementById('weaponRarityBadge'),
      weaponCard: document.getElementById('weaponCard'),
      weaponName: document.getElementById('weaponName'),
      weaponTier: document.getElementById('weaponTier'),
      weaponAttrs: document.getElementById('weaponAttrs'),
      weaponScore: document.getElementById('weaponScore'),
      lastDropInfo: document.getElementById('lastDropInfo'),
      dropHistory: document.getElementById('dropHistory'),
      btnResetSave: document.getElementById('btnResetSave'),
      offlineModal: document.getElementById('offlineModal'),
      offStage: document.getElementById('offStage'),
      offRawDuration: document.getElementById('offRawDuration'),
      offCappedDuration: document.getElementById('offCappedDuration'),
      offEfficiency: document.getElementById('offEfficiency'),
      offKills: document.getElementById('offKills'),
      offExp: document.getElementById('offExp'),
      offGold: document.getElementById('offGold'),
      offCapNotice: document.getElementById('offCapNotice'),
      btnClaimOffline: document.getElementById('btnClaimOffline'),
    };
  }

  bindEvents(handlers) {
    this.el.btnChallengeBoss.addEventListener('click', handlers.onChallengeBoss);
    this.el.btnToggleAutoRetry.addEventListener('click', handlers.onToggleAutoRetry);
    this.el.btnClaimOffline.addEventListener('click', handlers.onClaimOffline);
    this.el.btnResetSave.addEventListener('click', handlers.onResetSave);
  }

  renderFpsTarget(targetFps, isMobile) {
    const label = isMobile ? 'Mobile' : 'Desktop';
    this.el.fpsBadge.textContent = `Target: ${targetFps} FPS (${label})`;
  }

  renderSaveStatus(text, isWarning = false) {
    this.el.saveBadge.textContent = text;
    this.el.saveBadge.className = isWarning ? 'badge badge-warn' : 'badge badge-ok';
  }

  showStorageWarning(message) {
    if (!message) {
      this.el.storageWarning.classList.add('hidden');
      this.el.storageWarning.textContent = '';
      return;
    }
    this.el.storageWarning.textContent = message;
    this.el.storageWarning.classList.remove('hidden');
  }

  renderStats(player, effectiveStats, expReq) {
    this.el.levelBadge.textContent = `Level ${player.level}`;
    this.el.expText.textContent = `${formatNumber(player.exp)} / ${formatNumber(expReq)}`;
    const pct = Math.max(0, Math.min(100, (player.exp / Math.max(1, expReq)) * 100));
    this.el.expBar.style.width = `${pct.toFixed(1)}%`;

    this.el.goldText.textContent = formatNumber(player.gold);

    this.el.statHp.textContent = `${formatNumber(player.currentHp)} / ${formatNumber(effectiveStats.maxHp)}`;
    this.el.statHpBonus.textContent = `+${formatNumber(effectiveStats.bonusHp)} dari senjata`;

    this.el.statAtk.textContent = formatNumber(effectiveStats.atk);
    this.el.statAtkBonus.textContent = `+${formatNumber(effectiveStats.bonusAtk)} dari senjata`;

    this.el.statDef.textContent = formatNumber(effectiveStats.def);
    this.el.statDefBonus.textContent = `+${formatNumber(effectiveStats.bonusDef)} dari senjata`;
  }

  renderProgress(progress, activeEnemy, bossTimerSec) {
    this.el.areaLabel.textContent = `Area: ${AREA_INFO.name} — Tingkat ${progress.stage}`;

    const isBoss = Boolean(activeEnemy && activeEnemy.isBoss);
    if (isBoss) {
      this.el.combatModeLabel.textContent = 'Pertarungan Boss';
      this.el.combatModeLabel.className = 'mode-pill mode-boss';
      this.el.waveLabel.textContent = 'Timer Boss Aktif';
      this.el.bossTimerWrap.classList.remove('hidden');
      this.el.bossNameLabel.textContent = `Boss: ${activeEnemy.name} (Tk. ${progress.stage})`;
      this.el.bossTimerText.textContent = `${Math.max(0, bossTimerSec).toFixed(1)} dtk`;
      const ratio = Math.max(0, Math.min(100, (bossTimerSec / COMBAT_CONFIG.bossTimerSec) * 100));
      this.el.bossTimerBar.style.width = `${ratio.toFixed(1)}%`;
      this.el.btnChallengeBoss.disabled = true;
      this.el.btnChallengeBoss.textContent = 'Sedang Melawan Boss';
    } else {
      this.el.combatModeLabel.textContent = 'Farming Normal';
      this.el.combatModeLabel.className = 'mode-pill mode-normal';
      const ready = progress.waveKills >= COMBAT_CONFIG.waveTarget;
      this.el.waveLabel.textContent = ready && !progress.autoRetryBoss
        ? `Gelombang: ${COMBAT_CONFIG.waveTarget} / ${COMBAT_CONFIG.waveTarget} (Siap)`
        : `Gelombang: ${progress.waveKills} / ${COMBAT_CONFIG.waveTarget}`;
      this.el.bossTimerWrap.classList.add('hidden');
      this.el.btnChallengeBoss.disabled = false;
      this.el.btnChallengeBoss.textContent = 'Lawan Boss';
    }

    const autoOn = Boolean(progress.autoRetryBoss);
    this.el.btnToggleAutoRetry.textContent = autoOn ? 'Auto-Retry Boss: ON' : 'Auto-Retry Boss: OFF';
    this.el.btnToggleAutoRetry.className = autoOn ? 'btn btn-toggle is-on' : 'btn btn-toggle';
    this.el.btnToggleAutoRetry.setAttribute('aria-pressed', autoOn ? 'true' : 'false');
  }

  renderEquipment(equipment, lastDropBanner) {
    const weapon = equipment.weapon;
    const rarity = RARITIES[weapon.rarity] || RARITIES.common;

    this.el.weaponRarityBadge.textContent = rarity.label;
    this.el.weaponRarityBadge.className = `rarity-badge rarity-${rarity.cssClass}`;
    this.el.weaponCard.className = `weapon-card rarity-border-${rarity.cssClass}`;

    this.el.weaponName.textContent = weapon.name;
    this.el.weaponTier.textContent = `Tk. ${weapon.stageTier}`;
    this.el.weaponAttrs.textContent = `ATK +${formatNumber(weapon.atkBonus)} • DEF +${formatNumber(weapon.defBonus)} • HP +${formatNumber(weapon.hpBonus)}`;
    this.el.weaponScore.textContent = formatNumber(weapon.powerScore);

    if (lastDropBanner) {
      this.el.lastDropInfo.textContent = lastDropBanner.text;
      this.el.lastDropInfo.className = lastDropBanner.equipped
        ? 'drop-banner is-equipped'
        : 'drop-banner is-skipped';
    }

    const dropSig = JSON.stringify(equipment.dropHistory);
    if (dropSig === this.lastDropSignature) return;
    this.lastDropSignature = dropSig;
    this.el.dropHistory.innerHTML = '';
    if (!equipment.dropHistory.length) {
      const li = document.createElement('li');
      li.className = 'drop-history-item';
      const label = document.createElement('span');
      label.textContent = 'Belum ada riwayat drop.';
      li.appendChild(label);
      this.el.dropHistory.appendChild(li);
      return;
    }

    for (const item of equipment.dropHistory) {
      const li = document.createElement('li');
      li.className = 'drop-history-item';
      const rInfo = RARITIES[item.rarity] || RARITIES.common;

      const left = document.createElement('span');
      left.textContent = `[${rInfo.label}] ${item.name} (Skor ${item.powerScore})`;

      const right = document.createElement('span');
      right.textContent = item.equipped ? 'Dipasang' : 'Dilewati';
      right.style.color = item.equipped ? '#86efac' : '#94a3b8';

      li.appendChild(left);
      li.appendChild(right);
      this.el.dropHistory.appendChild(li);
    }
  }

  renderCombatLog(logs) {
    const logSig = JSON.stringify(logs);
    if (logSig === this.lastLogSignature) return;
    this.lastLogSignature = logSig;
    this.el.combatLog.innerHTML = '';
    for (const entry of logs) {
      const li = document.createElement('li');
      li.className = `log-item log-${entry.type || 'info'}`;
      li.textContent = entry.text;
      this.el.combatLog.appendChild(li);
    }
  }

  showOfflineModal(reward) {
    this.el.offStage.textContent = `${AREA_INFO.name} — Tk. ${reward.stage}`;
    this.el.offRawDuration.textContent = formatDuration(reward.rawSeconds);
    this.el.offCappedDuration.textContent = formatDuration(reward.cappedSeconds);
    this.el.offEfficiency.textContent = `${Math.round(reward.efficiency * 100)}%`;
    this.el.offKills.textContent = `${formatNumber(reward.estimatedKills)} monster`;
    this.el.offExp.textContent = `+${formatNumber(reward.expGained)}`;
    this.el.offGold.textContent = `+${formatNumber(reward.goldGained)}`;

    if (reward.wasCapped) {
      this.el.offCapNotice.classList.remove('hidden');
    } else {
      this.el.offCapNotice.classList.add('hidden');
    }

    this.el.offlineModal.classList.remove('hidden');
  }

  hideOfflineModal() {
    this.el.offlineModal.classList.add('hidden');
  }
}

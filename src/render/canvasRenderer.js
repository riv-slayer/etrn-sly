/**
 * Renderer 2D prosedural ringan berbasis HTML5 Canvas.
 * Menampilkan 1 area farming (Padang Abu), hero beranimasi, monster/Boss,
 * efek tebasan, angka damage melayang, dan HP bar sederhana.
 */

import { formatNumber } from '../core/progression.js';

export class CanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 640;
    this.height = 280;
    this.floatingTexts = [];
    this.slashTimer = 0;
    this.heroLunge = 0;
    this.heroHitFlash = 0;
    this.enemyHitFlash = 0;
    this.enemyLunge = 0;
    this.animTime = 0;

    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const cssWidth = Math.max(280, Math.floor(rect.width));
    const cssHeight = Math.max(160, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssWidth;
    this.height = cssHeight;
    this.canvas.width = Math.floor(cssWidth * dpr);
    this.canvas.height = Math.floor(cssHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  triggerHeroAttack(damageValue, enemyIsBoss = false) {
    this.heroLunge = 1.0;
    this.slashTimer = 0.24;
    this.enemyHitFlash = 0.2;
    const x = this.width * 0.68 + (Math.random() - 0.5) * 20;
    const y = this.height * (enemyIsBoss ? 0.38 : 0.48);
    this.floatingTexts.push({
      text: `-${formatNumber(damageValue)}`,
      x,
      y,
      vy: -36,
      life: 0.75,
      maxLife: 0.75,
      color: '#fde047',
      size: enemyIsBoss ? 18 : 16,
    });
  }

  triggerEnemyAttack(damageValue) {
    this.enemyLunge = 1.0;
    this.heroHitFlash = 0.22;
    const x = this.width * 0.27 + (Math.random() - 0.5) * 16;
    const y = this.height * 0.47;
    this.floatingTexts.push({
      text: `-${formatNumber(damageValue)}`,
      x,
      y,
      vy: -32,
      life: 0.7,
      maxLife: 0.7,
      color: '#f87171',
      size: 15,
    });
  }

  triggerLabel(text, color = '#86efac') {
    this.floatingTexts.push({
      text,
      x: this.width * 0.5,
      y: this.height * 0.24,
      vy: -20,
      life: 1.05,
      maxLife: 1.05,
      color,
      size: 15,
    });
  }

  updateVisuals(dt) {
    this.animTime += dt;
    this.slashTimer = Math.max(0, this.slashTimer - dt);
    this.heroLunge = Math.max(0, this.heroLunge - dt * 4.5);
    this.heroHitFlash = Math.max(0, this.heroHitFlash - dt * 2.5);
    this.enemyHitFlash = Math.max(0, this.enemyHitFlash - dt * 2.5);
    this.enemyLunge = Math.max(0, this.enemyLunge - dt * 4.5);

    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  render(snapshot) {
    const { ctx, width, height } = this;
    if (!ctx) return;

    const groundY = height * 0.80;
    this.drawBackground(groundY, snapshot.isBoss);

    // Posisi dasar Hero & Musuh
    const heroBob = Math.sin(this.animTime * 4.5) * 3;
    const heroX = width * 0.26 + Math.sin(this.heroLunge * Math.PI) * 34;
    const heroY = groundY + heroBob;

    this.drawHero(heroX, heroY, snapshot.playerHp, snapshot.playerMaxHp);

    if (snapshot.enemy) {
      const enemyBob = Math.sin(this.animTime * 3.8 + 1.2) * (snapshot.enemy.isBoss ? 2 : 3.5);
      const enemyX = width * 0.7 - Math.sin(this.enemyLunge * Math.PI) * 28;
      const enemyY = groundY + enemyBob;
      this.drawEnemy(enemyX, enemyY, snapshot.enemy);

      if (this.slashTimer > 0) {
        this.drawSlashEffect(enemyX - (snapshot.enemy.isBoss ? 24 : 14), enemyY - 34);
      }
    } else {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Mencari monster berikutnya...', width * 0.68, groundY - 26);
    }

    this.drawFloatingTexts();
  }

  drawBackground(groundY, isBoss) {
    const { ctx, width, height } = this;

    // Langit Padang Abu (sedikit lebih gelap merah saat Boss)
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    if (isBoss) {
      sky.addColorStop(0, '#1e1022');
      sky.addColorStop(1, '#451a24');
    } else {
      sky.addColorStop(0, '#0f172a');
      sky.addColorStop(1, '#263449');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, groundY);

    // Bulan / kabut pucat
    ctx.beginPath();
    ctx.arc(width * 0.82, height * 0.22, 24, 0, Math.PI * 2);
    ctx.fillStyle = isBoss ? 'rgba(248, 113, 113, 0.25)' : 'rgba(226, 232, 240, 0.16)';
    ctx.fill();

    // Siluet bukit jauh
    ctx.fillStyle = isBoss ? '#2c1623' : '#1b263b';
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.quadraticCurveTo(width * 0.22, groundY - 58, width * 0.48, groundY - 12);
    ctx.quadraticCurveTo(width * 0.76, groundY - 72, width, groundY - 16);
    ctx.lineTo(width, groundY);
    ctx.closePath();
    ctx.fill();

    // Tanah area farming
    const ground = ctx.createLinearGradient(0, groundY, 0, height);
    ground.addColorStop(0, isBoss ? '#3b1f27' : '#2f3d32');
    ground.addColorStop(1, '#111827');
    ctx.fillStyle = ground;
    ctx.fillRect(0, groundY, width, height - groundY);

    // Garis cakrawala tanah
    ctx.fillStyle = isBoss ? '#7f1d1d' : '#4b5e4c';
    ctx.fillRect(0, groundY, width, 3);
  }

  drawHero(x, y, hp, maxHp) {
    const { ctx } = this;
    const isHit = this.heroHitFlash > 0;

    // Bayangan
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Jubah
    ctx.fillStyle = isHit ? '#fca5a5' : '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(x - 16, y - 4);
    ctx.lineTo(x - 6, y - 44);
    ctx.lineTo(x + 6, y - 44);
    ctx.lineTo(x - 2, y - 4);
    ctx.closePath();
    ctx.fill();

    // Badan
    ctx.fillStyle = isHit ? '#ef4444' : '#38bdf8';
    ctx.fillRect(x - 10, y - 42, 20, 32);

    // Kaki
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - 8, y - 10, 6, 10);
    ctx.fillRect(x + 2, y - 10, 6, 10);

    // Kepala
    ctx.fillStyle = isHit ? '#fecaca' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(x, y - 52, 11, 0, Math.PI * 2);
    ctx.fill();

    // Visor / ikat kepala
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(x - 9, y - 56, 18, 4);

    // Pedang
    ctx.save();
    ctx.translate(x + 11, y - 28);
    const swingAngle = this.heroLunge > 0 ? -0.45 + (1 - this.heroLunge) * 1.45 : -0.3;
    ctx.rotate(swingAngle);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-3, -6, 6, 10); // Gagang
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-2, -36, 4, 30); // Bilah
    ctx.restore();

    // HP Bar Hero
    this.drawHealthBar(x, y - 78, 66, hp, maxHp, '#22c55e', 'Hero');
  }

  drawEnemy(x, y, enemy) {
    const { ctx } = this;
    const isHit = this.enemyHitFlash > 0;
    const scale = enemy.isBoss ? 1.48 : 1.0;

    // Bayangan
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 24 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (enemy.shape === 'slime') {
      ctx.fillStyle = isHit ? '#ffffff' : enemy.color;
      ctx.beginPath();
      ctx.arc(0, -14, 18, Math.PI, 0);
      ctx.lineTo(18, -2);
      ctx.quadraticCurveTo(0, 4, -18, -2);
      ctx.closePath();
      ctx.fill();
      // Mata
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-8, -19, 4, 5);
      ctx.fillRect(1, -19, 4, 5);
    } else if (enemy.shape === 'wolf') {
      ctx.fillStyle = isHit ? '#ffffff' : enemy.color;
      ctx.fillRect(-20, -28, 36, 18);
      ctx.fillRect(-24, -40, 16, 16);
      // Telinga
      ctx.beginPath();
      ctx.moveTo(-22, -40);
      ctx.lineTo(-18, -49);
      ctx.lineTo(-14, -40);
      ctx.fill();
      ctx.fillRect(-16, -10, 6, 10);
      ctx.fillRect(6, -10, 6, 10);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-20, -35, 3, 3);
    } else if (enemy.shape === 'boss') {
      // Tubuh batu raksasa
      ctx.fillStyle = isHit ? '#fee2e2' : enemy.color;
      ctx.fillRect(-24, -46, 48, 38);
      ctx.fillStyle = isHit ? '#fecaca' : '#581c1c';
      ctx.fillRect(-29, -42, 8, 26);
      ctx.fillRect(21, -42, 8, 26);
      // Kaki
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(-18, -10, 12, 10);
      ctx.fillRect(6, -10, 12, 10);
      // Mata menyala
      ctx.fillStyle = enemy.accent;
      ctx.fillRect(-12, -36, 7, 5);
      ctx.fillRect(5, -36, 7, 5);
      // Mahkota Boss
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-16, -46);
      ctx.lineTo(-14, -58);
      ctx.lineTo(-5, -50);
      ctx.lineTo(0, -61);
      ctx.lineTo(5, -50);
      ctx.lineTo(14, -58);
      ctx.lineTo(16, -46);
      ctx.closePath();
      ctx.fill();
    } else {
      // Goblin
      ctx.fillStyle = isHit ? '#ffffff' : enemy.color;
      ctx.fillRect(-12, -34, 24, 24);
      ctx.beginPath();
      ctx.arc(0, -42, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-7, -10, 5, 10);
      ctx.fillRect(2, -10, 5, 10);
      ctx.fillStyle = enemy.accent;
      ctx.fillRect(-6, -45, 4, 3);
      ctx.fillRect(2, -45, 4, 3);
    }

    ctx.restore();

    const barWidth = enemy.isBoss ? 96 : 68;
    const barY = enemy.isBoss ? Math.max(20, y - 98) : Math.max(20, y - 68);
    this.drawHealthBar(
      x,
      barY,
      barWidth,
      enemy.currentHp,
      enemy.maxHp,
      enemy.isBoss ? '#f97316' : '#ef4444',
      enemy.name
    );
  }

  drawSlashEffect(x, y) {
    const { ctx } = this;
    const alpha = Math.max(0, this.slashTimer / 0.24);
    ctx.save();
    ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, 28, -0.9, 0.9);
    ctx.stroke();
    ctx.restore();
  }

  drawHealthBar(centerX, y, barWidth, hp, maxHp, fillColor, label) {
    const { ctx } = this;
    const safeMax = Math.max(1, maxHp);
    const ratio = Math.max(0, Math.min(1, hp / safeMax));
    const left = centerX - barWidth / 2;

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, centerX, y - 5);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(left, y, barWidth, 8);

    ctx.fillStyle = fillColor;
    ctx.fillRect(left + 1, y + 1, (barWidth - 2) * ratio, 6);

    ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(left, y, barWidth, 8);
  }

  drawFloatingTexts() {
    const { ctx } = this;
    ctx.textAlign = 'center';

    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${ft.size}px system-ui, sans-serif`;
      ctx.fillStyle = '#020617';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}

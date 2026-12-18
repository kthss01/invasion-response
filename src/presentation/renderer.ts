// Canvas 2D 렌더러. 시뮬레이션 상태를 읽어 그리기만 하며 상태를 변경하지 않는다.
// 연출(파동 고리, 피해 숫자, 화면 플래시)은 렌더러 내부 효과로만 관리한다.
import { COLORS } from '../content/content';
import type { Enemy, GameEvent, RunState } from '../simulation/state';
import { orbitBladePositions } from '../simulation/weapons';

interface Ring {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  life: number;
}

interface Burst {
  x: number;
  y: number;
  color: string;
  life: number;
  size: number;
}

const MAX_TEXTS = 60;
const MAX_BURSTS = 80;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private rings: Ring[] = [];
  private texts: FloatText[] = [];
  private bursts: Burst[] = [];
  private hurtFlash = 0;
  private shake = 0; // 화면 흔들림 남은 시간 (연출 전용, 판정과 무관)
  private levelPop = 0; // "LEVEL UP" 문구 남은 시간
  private pickupGlow = 0; // XP 획득 시 플레이어 주변 빛
  private scale = 1;
  private viewW = 1280;
  private viewH = 720;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(viewW: number, viewH: number): void {
    this.viewW = viewW;
    this.viewH = viewH;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.scale = Math.min(this.canvas.width / viewW, this.canvas.height / viewH);
  }

  reset(): void {
    this.rings.length = 0;
    this.texts.length = 0;
    this.bursts.length = 0;
    this.hurtFlash = 0;
    this.shake = 0;
    this.levelPop = 0;
    this.pickupGlow = 0;
  }

  handleEvents(events: readonly GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'pulse':
          this.rings.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.35, maxLife: 0.35 });
          break;
        case 'enemyHit':
          if (this.texts.length < MAX_TEXTS) {
            this.texts.push({
              x: ev.x + (Math.random() - 0.5) * 10,
              y: ev.y - 10,
              text: String(ev.amount),
              life: 0.5,
            });
          }
          break;
        case 'enemyKilled':
          if (this.bursts.length < MAX_BURSTS) {
            this.bursts.push({
              x: ev.x,
              y: ev.y,
              color: COLORS[ev.kind],
              life: 0.3,
              size: ev.kind === 'boss' ? 90 : 18,
            });
          }
          break;
        case 'playerHurt':
          this.hurtFlash = 0.25;
          this.shake = 0.18;
          break;
        case 'levelUp':
          this.levelPop = 1.0;
          break;
        case 'xpPicked':
          this.pickupGlow = 0.2;
          break;
        case 'bossDash':
          this.shake = Math.max(this.shake, 0.12);
          break;
        default:
          break;
      }
    }
  }

  /** 연출 효과의 시간 진행 (일시정지 중에는 호출하지 않는다) */
  updateEffects(dt: number): void {
    for (const r of this.rings) r.life -= dt;
    for (const t of this.texts) {
      t.life -= dt;
      t.y -= 30 * dt;
    }
    for (const b of this.bursts) b.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    this.texts = this.texts.filter((t) => t.life > 0);
    this.bursts = this.bursts.filter((b) => b.life > 0);
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.shake > 0) this.shake -= dt;
    if (this.levelPop > 0) this.levelPop -= dt;
    if (this.pickupGlow > 0) this.pickupGlow -= dt;
  }

  /** state 가 null 이면 배경만 그린다 (타이틀 화면). */
  render(state: RunState | null, time: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, cw, ch);

    const camX = state ? state.player.x : time * 20;
    const camY = state ? state.player.y : time * 12;

    // 논리 화면 영역(레터박스)으로 자르고 카메라 변환
    const vw = this.viewW * this.scale;
    const vh = this.viewH * this.scale;
    const ox = (cw - vw) / 2;
    const oy = (ch - vh) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, vw, vh);
    ctx.clip();
    ctx.translate(ox + vw / 2, oy + vh / 2);
    ctx.scale(this.scale, this.scale);
    // 화면 흔들림은 카메라에만 적용한다 (게임 판정 좌표는 그대로)
    const sh = this.shake > 0 ? this.shake * 30 : 0;
    ctx.translate(-camX + (sh ? Math.sin(time * 90) * sh : 0), -camY + (sh ? Math.cos(time * 77) * sh : 0));

    this.drawGround(camX, camY);
    if (state) {
      this.drawGems(state, time);
      this.drawTelegraph(state, time);
      this.drawEnemies(state);
      this.drawRings();
      this.drawProjectiles(state);
      this.drawOrbit(state);
      this.drawPlayer(state, time);
      this.drawPlayerFx(state);
      this.drawBursts();
      this.drawTexts();
    }
    ctx.restore();

    if (state) {
      this.drawBossPointer(state, ox, oy, vw, vh);
      if (this.hurtFlash > 0) {
        ctx.fillStyle = `rgba(255, 60, 80, ${Math.min(0.35, this.hurtFlash * 1.4)})`;
        ctx.fillRect(ox, oy, vw, vh);
      }
    }
  }

  private drawGround(camX: number, camY: number): void {
    const ctx = this.ctx;
    const halfW = this.viewW / 2 + 64;
    const halfH = this.viewH / 2 + 64;
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(camX - halfW, camY - halfH, halfW * 2, halfH * 2);
    const g = 64;
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const x0 = Math.floor((camX - halfW) / g) * g;
    const y0 = Math.floor((camY - halfH) / g) * g;
    for (let x = x0; x < camX + halfW; x += g) {
      ctx.moveTo(x, camY - halfH);
      ctx.lineTo(x, camY + halfH);
    }
    for (let y = y0; y < camY + halfH; y += g) {
      ctx.moveTo(camX - halfW, y);
      ctx.lineTo(camX + halfW, y);
    }
    ctx.stroke();
  }

  private inView(state: RunState, x: number, y: number, margin: number): boolean {
    return (
      Math.abs(x - state.player.x) < this.viewW / 2 + margin &&
      Math.abs(y - state.player.y) < this.viewH / 2 + margin
    );
  }

  private drawGems(state: RunState, time: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.xp;
    for (const g of state.gems) {
      if (!this.inView(state, g.x, g.y, 20)) continue;
      const s = g.value > 1 ? 7 : 5;
      const bob = Math.sin(time * 6 + g.x) * 1.5;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - s + bob);
      ctx.lineTo(g.x + s, g.y + bob);
      ctx.lineTo(g.x, g.y + s + bob);
      ctx.lineTo(g.x - s, g.y + bob);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawEnemies(state: RunState): void {
    const ctx = this.ctx;
    const p = state.player;
    for (const e of state.enemies) {
      if (!this.inView(state, e.x, e.y, e.radius + 10)) continue;
      ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : COLORS[e.kind];
      this.drawEnemyShape(e, p.x, p.y);
    }
    // 보스 HP 링
    const boss = state.boss;
    if (boss && boss.alive) {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 8, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * boss.hp) / boss.maxHp);
      ctx.stroke();
    }
  }

  private drawEnemyShape(e: Enemy, px: number, py: number): void {
    const ctx = this.ctx;
    const r = e.radius;
    ctx.beginPath();
    switch (e.kind) {
      case 'chaser':
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        break;
      case 'runner': {
        // 진행 방향을 가리키는 삼각형
        const a = Math.atan2(py - e.y, px - e.x);
        for (let i = 0; i < 3; i++) {
          const ang = a + (i * Math.PI * 2) / 3;
          const rr = i === 0 ? r * 1.3 : r;
          const x = e.x + Math.cos(ang) * rr;
          const y = e.y + Math.sin(ang) * rr;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        break;
      }
      case 'brute':
        ctx.rect(e.x - r, e.y - r, r * 2, r * 2);
        break;
      case 'boss':
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3 + Math.PI / 6;
          const x = e.x + Math.cos(ang) * r;
          const y = e.y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        break;
    }
    ctx.fill();
    if (e.kind === 'boss') {
      ctx.fillStyle = '#2a0710';
      ctx.beginPath();
      ctx.arc(e.x, e.y, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 보스 돌진 예고: 색상뿐 아니라 경로 띠, 화살표, "!" 표시로 구분한다. */
  private drawTelegraph(state: RunState, time: number): void {
    const boss = state.boss;
    if (!boss || !boss.alive || !boss.brain || boss.brain.mode !== 'telegraph') return;
    const ctx = this.ctx;
    const b = boss.brain;
    const len = state.balance.boss.dashDistance;
    const w = boss.radius * 2;
    const progress = Math.min(1, b.timer / state.balance.boss.telegraphTime);
    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(Math.atan2(b.dirY, b.dirX));
    ctx.fillStyle = 'rgba(255, 61, 110, 0.16)';
    ctx.fillRect(0, -w / 2, len, w);
    ctx.fillStyle = 'rgba(255, 61, 110, 0.35)';
    ctx.fillRect(0, -w / 2, len * progress, w);
    ctx.strokeStyle = COLORS.telegraph;
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(0, -w / 2, len, w);
    ctx.setLineDash([]);
    // 화살촉
    ctx.fillStyle = COLORS.telegraph;
    ctx.beginPath();
    ctx.moveTo(len + 24, 0);
    ctx.lineTo(len, -18);
    ctx.lineTo(len, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 느낌표
    const blink = Math.sin(time * 30) > 0 ? 1 : 0.6;
    ctx.fillStyle = `rgba(255,255,255,${blink})`;
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', boss.x, boss.y - boss.radius - 20);
  }

  private drawProjectiles(state: RunState): void {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.projectile;
    for (const pr of state.projectiles) {
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawOrbit(state: RunState): void {
    const blades = orbitBladePositions(state);
    if (blades.length === 0) return;
    const ctx = this.ctx;
    const r = state.balance.weapons.orbit.bladeRadius;
    ctx.strokeStyle = 'rgba(159, 227, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, state.balance.weapons.orbit.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = COLORS.orbit;
    for (const b of blades) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(state.orbitAngle * 2);
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(0, r * 0.45);
      ctx.lineTo(-r, 0);
      ctx.lineTo(0, -r * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private drawRings(): void {
    const ctx = this.ctx;
    for (const r of this.rings) {
      const t = 1 - r.life / r.maxLife;
      ctx.strokeStyle = `rgba(127, 208, 255, ${0.8 * (1 - t)})`;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (0.4 + 0.6 * t), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(127, 208, 255, ${0.12 * (1 - t)})`;
      ctx.fill();
    }
  }

  private drawPlayer(state: RunState, time: number): void {
    const ctx = this.ctx;
    const p = state.player;
    // 무적 중 깜빡임
    if (p.invuln > 0 && Math.sin(time * 40) < 0) ctx.globalAlpha = 0.45;
    ctx.fillStyle = COLORS.player;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#06202b';
    ctx.beginPath();
    ctx.arc(p.x + p.faceX * 6, p.y + p.faceY * 6, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // 수거 범위 표시
    ctx.strokeStyle = 'rgba(108, 240, 138, 0.12)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, state.balance.player.magnetRadius || state.balance.player.pickupRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawBursts(): void {
    const ctx = this.ctx;
    for (const b of this.bursts) {
      const t = 1 - b.life / 0.3;
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = 1 - t;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size * (0.5 + t), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawPlayerFx(state: RunState): void {
    const ctx = this.ctx;
    const p = state.player;
    if (this.pickupGlow > 0) {
      ctx.strokeStyle = `rgba(108, 240, 138, ${this.pickupGlow * 3})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 6 + (0.2 - this.pickupGlow) * 40, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.levelPop > 0) {
      const t = 1 - this.levelPop;
      ctx.globalAlpha = Math.min(1, this.levelPop * 2);
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText('LEVEL UP', p.x + 1, p.y - 30 - t * 24 + 1);
      ctx.fillStyle = '#6cf08a';
      ctx.fillText('LEVEL UP', p.x, p.y - 30 - t * 24);
      ctx.globalAlpha = 1;
    }
  }

  private drawTexts(): void {
    const ctx = this.ctx;
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life * 3);
      ctx.fillStyle = '#000';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  /** 화면 밖 보스 방향 표시 */
  private drawBossPointer(state: RunState, ox: number, oy: number, vw: number, vh: number): void {
    const boss = state.boss;
    if (!boss || !boss.alive) return;
    const dx = boss.x - state.player.x;
    const dy = boss.y - state.player.y;
    if (Math.abs(dx) < this.viewW / 2 && Math.abs(dy) < this.viewH / 2) return;
    const ctx = this.ctx;
    const a = Math.atan2(dy, dx);
    const cx = ox + vw / 2;
    const cy = oy + vh / 2;
    const k = Math.min((vw / 2 - 30) / Math.abs(Math.cos(a) || 1e-6), (vh / 2 - 30) / Math.abs(Math.sin(a) || 1e-6));
    const x = cx + Math.cos(a) * k;
    const y = cy + Math.sin(a) * k;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = COLORS.boss;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -12);
    ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

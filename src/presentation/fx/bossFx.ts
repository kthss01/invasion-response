// 보스 연출: 등장, 공격 예고, 손상 단계, 돌진, 처치.
// 시뮬레이션에 단계 신호가 없는 보스는 남은 HP(2/3, 1/3)로 손상 단계를 표시한다. 보스 행동은 바꾸지 않는다.
import { COLORS } from '../../content/content';
import type { Enemy, RunState } from '../../simulation/state';
import { drawLabel } from './bake';
import { BOSS_DEATH_SEC, bossKill, bossStyleFor } from './blastFx';
import { snapPx, type FxKit } from './kit';
import { fxRand, fxRange } from './rand';
import { fxLimits } from './settings';

/** 남은 HP 비율 → 손상 단계 (0 온전, 1 균열, 2 치명) */
export function damageStage(ratio: number): 0 | 1 | 2 {
  return ratio > 2 / 3 ? 0 : ratio > 1 / 3 ? 1 : 2;
}

export class BossFx {
  private boss: Enemy | null = null;
  private entered = false;
  private stage: 0 | 1 | 2 = 0;
  private corpse: { e: Enemy; left: number } | null = null;
  private leak = 0;
  private dust = 0;
  /** 검증용 집계 */
  readonly stats = { entrances: 0, stages: 0, deaths: 0 };

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.boss = this.corpse = null;
    this.entered = false;
    this.stage = 0;
    this.leak = this.dust = 0;
  }

  /** 처치 순간. 보스가 그려지던 개체를 넘겨받아 잠시 더 그린다 */
  died(e: Enemy): void {
    this.stats.deaths++;
    this.corpse = { e, left: BOSS_DEATH_SEC };
    bossKill(this.kit, e.x, e.y, e.radius, e.role);
  }

  dashed(): void {
    const b = this.boss;
    if (b) this.kit.burst(b.x, b.y, { n: 12, colors: ['#8c877e', '#57524b'], speed: [60, 160], life: [0.3, 0.6], size: [4, 2], angle: Math.atan2(-(b.brain?.dirY ?? 0), -(b.brain?.dirX ?? 0)), spread: 1.6, important: true });
  }

  update(dt: number): void {
    if (this.corpse && (this.corpse.left -= dt) <= 0) this.corpse = null;
    const b = this.boss;
    if (!b || !b.alive) return;
    const kit = this.kit;
    if (b.brain?.mode === 'dash' && (this.dust -= dt) <= 0) {
      this.dust = 0.04;
      kit.smoke(b.x + fxRange(-14, 14), b.y + b.radius * 0.5, 13, 0.45, '#6a6458', 0.35);
    }
    // 손상 단계가 깊을수록 연기와 불꽃이 자주 샌다
    if (this.stage > 0 && (this.leak -= dt) <= 0) {
      this.leak = (this.stage === 2 ? 0.14 : 0.32) / Math.max(0.35, fxLimits().density);
      const a = fxRand() * Math.PI * 2;
      const x = b.x + Math.cos(a) * b.radius * 0.6;
      const y = b.y + Math.sin(a) * b.radius * 0.6;
      kit.smoke(x, y, 9, 0.6, '#3a2430', 0.35);
      kit.burst(x, y, { n: this.stage * 2, colors: [bossStyleFor(b.role).fluid[0], '#ffd27a'], speed: [40, 120], life: [0.2, 0.4], streak: 1 });
    }
  }

  /** 등장·단계 변화 감지. 그리기 직전에 부른다 */
  track(state: RunState): void {
    const b = state.boss;
    if (b !== this.boss) {
      this.boss = b;
      this.entered = false;
      this.stage = b ? damageStage(b.hp / b.maxHp) : 0;
    }
    if (!b || !b.alive) return;
    const kit = this.kit;
    if (!this.entered && kit.visible(b.x, b.y, -b.radius)) {
      // 화면에 처음 들어온 순간: 땅울림 고리 + 먼지 + 균열
      this.entered = true;
      this.stats.entrances++;
      kit.ring(b.x, b.y, b.radius * 4.5, 0.6, '180, 172, 158', 10); // 흙먼지색: 빨강은 공격 예고 전용
      kit.later(0.12, () => kit.ring(b.x, b.y, b.radius * 3, 0.45, '255, 240, 210', 5));
      kit.burst(b.x, b.y, { n: 18, colors: ['#8c877e', '#57524b', '#3a342e'], speed: [80, 210], life: [0.4, 0.8], size: [4, 2], drag: 3.5, important: true });
      kit.decal(b.x, b.y, b.radius * 1.5, '#0c0808', 0.5, 12);
      kit.shake = Math.max(kit.shake, 0.22);
    }
    const s = damageStage(b.hp / b.maxHp);
    // 근원체는 실제 단계 신호(bossAction phase)가 있어 chapterFx 가 그린다
    if (s > this.stage && b.role !== 'origin') {
      this.stats.stages++;
      kit.flash(b.x, b.y, b.radius * 1.3, 0.1, '#ffffff');
      kit.ring(b.x, b.y, b.radius * 3.4, 0.4, s === 2 ? '255, 154, 58' : '255, 240, 220', 9);
      kit.burst(b.x, b.y, { n: 18, colors: [...bossStyleFor(b.role).fluid.slice(0, 2), '#fff0c2'], speed: [110, 300], life: [0.3, 0.6], size: [4, 2], streak: 1, important: true });
      kit.shake = Math.max(kit.shake, 0.16);
    }
    this.stage = s;
  }

  /** 처치 뒤 흔들리며 깜박이는 몸. 렌더러가 적과 같은 방법으로 그린다 */
  corpseView(): Enemy | null {
    const c = this.corpse;
    if (!c) return null;
    const j = 3 * (1 - c.left / BOSS_DEATH_SEC) + 1;
    return { ...c.e, x: snapPx(c.e.x + fxRange(-j, j)), y: snapPx(c.e.y + fxRange(-j, j)), hitFlash: Math.floor(c.left * 14) % 2 ? 0.1 : 0 };
  }

  /** 돌진 예고의 윗부분. 모든 이펙트를 그린 뒤 마지막에 불러 항상 보이게 한다 (강도 설정과 무관) */
  drawTelegraph(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
    const b = state.boss;
    if (!b || !b.alive || b.brain?.mode !== 'telegraph') return;
    const len = state.balance.boss.dashDistance;
    const w = b.radius * 2;
    const k = Math.min(1, b.brain.timer / state.balance.boss.telegraphTime);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.brain.dirY, b.brain.dirX));
    // 검은 테를 두른 붉은 경계선: 밝은 폭발 위에서도 어두운 바닥 위에서도 보인다
    for (const [style, lw] of [
      ['rgba(0, 0, 0, 0.75)', 6],
      [COLORS.telegraph, 3],
    ] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = lw;
      ctx.strokeRect(0, -w / 2, len, w);
    }
    // 진행 방향으로 흐르는 갈매기 무늬
    const gap = 46;
    const off = (time * 150) % gap;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (let x = off; x < len - 10; x += gap) {
      ctx.moveTo(x, -w * 0.26);
      ctx.lineTo(x + 15, 0);
      ctx.lineTo(x, w * 0.26);
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = '#ffd0dc';
    ctx.lineWidth = 4;
    ctx.stroke();
    // 돌진까지 남은 시간: 끝에서 차오르는 흰 선
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(len * k - 2, -w / 2, 4, w);
    ctx.restore();
    drawLabel(ctx, '!', b.x, b.y - b.radius - 30 - Math.abs(Math.sin(time * 14)) * 5, 34, '#ffffff');
  }
}

// 적 상태·분대 효과 가운데 표시가 없던 것: 기관총 제압(mgSlowLeft), 표적 공유(shareLeft), 연막 경계, 보호 장막 전개, 불티.
// 감속(제압 사격)·부식·표적 지정·불길·연막·장막의 기본 그림은 abilityFxView.ts 가 그린다.
import { ABILITY_FX, PIXEL } from '../../content/visuals';
import type { Enemy, RunState } from '../../simulation/state';
import { snapPx, type FxKit } from './kit';
import { fxRand } from './rand';
import { fxLimits } from './settings';

const PX = PIXEL.wuPerPx;

export type EnemyStatus = 'suppressed' | 'shared';

/** 새로 그려야 할 적 상태 (순수 함수) */
export function extraStatuses(e: Pick<Enemy, 'fx'>): EnemyStatus[] {
  const out: EnemyStatus[] = [];
  if ((e.fx?.mgSlowLeft ?? 0) > 0) out.push('suppressed');
  if ((e.fx?.shareLeft ?? 0) > 0) out.push('shared');
  return out;
}

export class StatusFx {
  private ember = 0;
  private sheltered = false;

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.ember = 0;
    this.sheltered = false;
  }

  /** 불길에서 오르는 불티, 장막이 켜지는 순간의 파문 */
  track(state: RunState): void {
    const on = state.squadFx.shelterLeft > 0;
    if (on && !this.sheltered) {
      for (const s of state.squad) {
        if (s.state !== 'active') continue;
        this.kit.ring(s.x, s.y, 34, 0.35, ABILITY_FX.shelter.rgb, 6);
      }
    }
    this.sheltered = on;
  }

  update(dt: number, state: RunState | null): void {
    if (!state || state.squadFx.fires.length === 0 || (this.ember -= dt) > 0) return;
    this.ember = 0.05 / fxLimits().density;
    for (const f of state.squadFx.fires) {
      const a = fxRand() * Math.PI * 2;
      const d = Math.sqrt(fxRand()) * f.radius * 0.9;
      this.kit.particle({ x: f.x + Math.cos(a) * d, y: f.y + Math.sin(a) * d, vx: (fxRand() - 0.5) * 24, vy: -35 - fxRand() * 40, life: 0.5 + fxRand() * 0.5, color: fxRand() < 0.5 ? ABILITY_FX.fire.core : ABILITY_FX.fire.mid });
    }
  }

  /** 연막이 막아 주는 범위: 바닥 점선 고리 (구름만으로는 경계가 흐리다) */
  drawGround(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    for (const z of state.squadFx.smokes) {
      if (!this.kit.visible(z.x, z.y, z.radius)) continue;
      ctx.globalAlpha = 0.75 * Math.min(1, z.left / ABILITY_FX.fadeSec);
      ctx.fillStyle = ABILITY_FX.smoke.light;
      const n = Math.round(z.radius / 5);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + at * 0.12;
        ctx.fillRect(snapPx(z.x + Math.cos(a) * z.radius), snapPx(z.y + Math.sin(a) * z.radius), PX * 2, PX);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawEnemies(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    // 제압: 머리 위에서 내려오는 두 겹 갈매기 (느려짐). 같은 색을 모아 한 경로로 긋는다
    ctx.beginPath();
    let any = false;
    const drop = Math.floor(at * 6) % 3;
    for (const e of state.enemies) {
      if (!e.alive || (e.fx?.mgSlowLeft ?? 0) <= 0 || !this.kit.visible(e.x, e.y, 0)) continue;
      any = true;
      const x = snapPx(e.x);
      const y = snapPx(e.y - e.radius - 12) + drop;
      for (const dy of [0, 5]) {
        ctx.moveTo(x - 5, y + dy);
        ctx.lineTo(x, y + dy + 4);
        ctx.lineTo(x + 5, y + dy);
      }
    }
    if (any) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#8fe3d0'; // 청록 = 아군이 건 효과
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // 표적 공유 (의무병): 몸 양옆의 하늘색 괄호
    ctx.fillStyle = '#7fe0ff';
    for (const e of state.enemies) {
      if (!e.alive || (e.fx?.shareLeft ?? 0) <= 0 || !this.kit.visible(e.x, e.y, 0)) continue;
      const d = e.radius + 5;
      for (const side of [-1, 1]) {
        const x = snapPx(e.x + side * d);
        ctx.fillRect(x, snapPx(e.y) - PX * 3, PX, PX * 6);
        ctx.fillRect(side < 0 ? x : x - PX, snapPx(e.y) - PX * 3, PX * 2, PX);
        ctx.fillRect(side < 0 ? x : x - PX, snapPx(e.y) + PX * 2, PX * 2, PX);
      }
    }
  }
}

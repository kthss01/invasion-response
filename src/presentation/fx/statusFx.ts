// 적 상태·분대 효과 가운데 표시가 없던 것: 기관총 제압(mgSlowLeft), 표적 공유(shareLeft), 경직탄(stunLeft), 탄막(jamLeft), 연막 경계, 보호 장막 전개, 불티.
// 감속(제압 사격)·부식·표적 지정·불길·연막·장막의 기본 그림은 abilityFxView.ts 가 그린다.
import { ABILITY_FX, PIXEL } from '../../content/visuals';
import type { Enemy, RunState } from '../../simulation/state';
import { maxStunMarks } from '../shift/crowd';
import { snapPx, type FxKit } from './kit';
import { fxRand } from './rand';
import { fxLimits } from './settings';

const PX = PIXEL.wuPerPx;
/** 탄막 표시를 모두 그리는 상한 [잠정]. 넘으면 셋에 하나만 그린다 */
const JAM_FULL = 40;
/** 제압 표시: 중화기병 색 */
const SUPPRESS = '#d9c36a';

export type EnemyStatus = 'suppressed' | 'shared' | 'stunned' | 'jammed';

/** 새로 그려야 할 적 상태 (순수 함수) */
export function extraStatuses(e: Pick<Enemy, 'fx'>): EnemyStatus[] {
  const out: EnemyStatus[] = [];
  if ((e.fx?.mgSlowLeft ?? 0) > 0) out.push('suppressed');
  if ((e.fx?.shareLeft ?? 0) > 0) out.push('shared');
  if ((e.fx?.stunLeft ?? 0) > 0) out.push('stunned');
  if ((e.fx?.jamLeft ?? 0) > 0) out.push('jammed');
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

  /** 수류탄에 밀려나는 적: 지나온 쪽으로 남는 흰 줄 (한 경로로 모아 긋는다) */
  private drawPushed(ctx: CanvasRenderingContext2D, state: RunState): void {
    let any = false;
    ctx.beginPath();
    for (const e of state.enemies) {
      const fx = e.fx;
      if (!e.alive || !fx || (fx.pushLeft ?? 0) <= 0 || !this.kit.visible(e.x, e.y, 0)) continue;
      const d = Math.hypot(fx.pushX!, fx.pushY!);
      if (d < 4) continue;
      any = true;
      const ux = fx.pushX! / d;
      const uy = fx.pushY! / d;
      const len = Math.min(34, 8 + d * 0.3);
      for (const off of [-0.5, 0.5]) {
        const x = e.x - ux * e.radius - uy * off * e.radius;
        const y = e.y - uy * e.radius + ux * off * e.radius;
        ctx.moveTo(x, y);
        ctx.lineTo(x - ux * len, y - uy * len);
      }
    }
    if (!any) return;
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  /** 연막에 분대를 놓친 무리: 머리 위 물음표. 많으면 id 로 나눠 셋에 하나만 그린다 */
  private drawLost(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    let left = maxStunMarks();
    for (const e of state.enemies) {
      if (!e.alive || (e.fx?.lostLeft ?? 0) <= 0 || e.id % 3 !== 0 || !this.kit.visible(e.x, e.y, 0)) continue;
      if (left-- <= 0) break;
      const x = snapPx(e.x);
      const y = snapPx(e.y - e.radius - 16 + Math.sin(at * 4 + e.id) * 2);
      for (const [color, m] of [['#10202a', 1], ['#e8eef2', 0]] as const) {
        ctx.fillStyle = color;
        for (const [px, py, w, h] of QUESTION) ctx.fillRect(x + (px - m) * PX, y + (py - m) * PX, (w + m * 2) * PX, (h + m * 2) * PX);
      }
    }
  }

  drawEnemies(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    this.drawPushed(ctx, state);
    this.drawLost(ctx, state, at);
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
      ctx.strokeStyle = SUPPRESS; // 중화기병의 색 (18 문서 0절 9). 주의 표시의 노랑보다 탁하고, 지휘 명령의 흰 갈매기와 방향·색이 다르다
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
    let stuns = maxStunMarks();
    // 탄막 표시는 무리가 크면 셋에 하나만 그린다 (빽빽한 무리 위를 빗금이 덮어 대원이 묻혔다)
    let jams = 0;
    for (const e of state.enemies) if (e.alive && (e.fx?.jamLeft ?? 0) > 0) jams++;
    const thin = jams > JAM_FULL;
    for (const e of state.enemies) {
      if (!e.alive || !e.fx || !this.kit.visible(e.x, e.y, 0)) continue;
      if ((e.fx.stunLeft ?? 0) > 0 && stuns-- > 0) drawStun(ctx, e, at);
      if ((e.fx.jamLeft ?? 0) > 0 && (e.fx.dazeLeft ?? 0) <= 0 && (!thin || e.id % 3 === 0)) drawJam(ctx, e, at);
    }
  }
}

/** 물음표 도트: [x, y, 너비, 높이] */
const QUESTION = [[-2, -4, 4, 1], [1, -3, 1, 2], [-1, -1, 2, 1], [-1, 0, 1, 1], [-1, 2, 1, 1]] as const;

/** 경직탄·섬광탄: 머리 둘레를 도는 별 세 개와 발을 붙잡은 짧은 막대 (멈춤) */
function drawStun(ctx: CanvasRenderingContext2D, e: Enemy, at: number): void {
  for (let k = 0; k < 3; k++) {
    const a = at * 5 + (k / 3) * Math.PI * 2;
    const x = snapPx(e.x + Math.cos(a) * (e.radius * 0.7 + 4));
    const y = snapPx(e.y - e.radius - 4 + Math.sin(a) * 4);
    ctx.fillStyle = '#10202a';
    ctx.fillRect(x - PX * 2, y - PX, PX * 5, PX * 3);
    ctx.fillRect(x - PX, y - PX * 2, PX * 3, PX * 5);
    ctx.fillStyle = '#e6fbff';
    ctx.fillRect(x - PX, y, PX * 3, PX);
    ctx.fillRect(x, y - PX, PX, PX * 3);
  }
  ctx.fillStyle = '#8fe3d0';
  for (const side of [-1, 1]) ctx.fillRect(snapPx(e.x + side * (e.radius + 3)) - PX, snapPx(e.y + e.radius * 0.6), PX * 2, PX * 4);
}

/** 탄막: 머리 위의 끊긴 조준점과 빗금 (조준할 수 없음). 제압 갈매기가 있으면 그 위로 올린다 */
function drawJam(ctx: CanvasRenderingContext2D, e: Enemy, at: number): void {
  const x = snapPx(e.x);
  const y = snapPx(e.y - e.radius - ((e.fx?.mgSlowLeft ?? 0) > 0 ? 28 : 16));
  const parts = [
    [-4, 0, 2, 1],
    [3, 0, 2, 1],
    [0, -4, 1, 2],
    [0, 3, 1, 2],
  ] as const;
  ctx.fillStyle = '#10202a';
  for (const [px, py, w, h] of parts) ctx.fillRect(x + (px - 1) * PX, y + (py - 1) * PX, (w + 2) * PX, (h + 2) * PX);
  for (let i = -4; i <= 4; i++) ctx.fillRect(x + (i - 1) * PX, y - (i + 1) * PX, PX * 3, PX * 3);
  ctx.fillStyle = '#8fe3d0';
  for (const [px, py, w, h] of parts) ctx.fillRect(x + px * PX, y + py * PX, w * PX, h * PX);
  ctx.fillStyle = Math.floor(at * 8) % 2 ? '#ffffff' : '#8fe3d0';
  for (let i = -4; i <= 4; i++) ctx.fillRect(x + i * PX, y - i * PX, PX, PX);
}

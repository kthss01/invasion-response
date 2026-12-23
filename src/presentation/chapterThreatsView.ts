// 챕터 4~7 표시 (작업 04) [잠정, 벡터 임시 그림]: 시민, 거점 구조물, 예고 구역, 연결선, 주재체 흰빛 막.
// objectiveView.ts 가 카메라 변환이 걸린 상태에서 부른다. 상태를 읽기만 한다. 전용 스프라이트·이펙트는
// combat-fx·battlefield-art 세션이 이 위에 덧그리거나 바꿀 수 있다(같은 상태 필드를 쓰면 된다).
import { CIVILIAN_NAME } from '../content/campaignText';
import type { Enemy, RunState } from '../simulation/state';
import { drawMarkedBar, drawModel } from './missionArt/view';

const MAGENTA = '#e05cff';
const CIVILIAN = '#f2f2e6';
const HAZARD = '#ff6b4a';
const PULSE = '#c98bff';

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

function hpBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, frac: number, color: string): void {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), 4);
}

/** 바닥: 예고 구역, 부서진 구조물 잔해, 기다리는 시민의 신호 고리 */
export function drawChapterUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  for (const h of state.hazards) {
    const k = 1 - Math.max(0, h.delayLeft) / Math.max(1e-6, h.delayMax);
    const color = h.kind === 'pulse' ? PULSE : HAZARD;
    ring(ctx, h.x, h.y, h.radius);
    ctx.fillStyle = h.kind === 'pulse' ? `rgba(201,139,255,${0.08 + 0.18 * k})` : `rgba(255,107,74,${0.08 + 0.22 * k})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    // 차오르는 안쪽 원: 다 차면 터진다
    ring(ctx, h.x, h.y, h.radius * k);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.7;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const o = state.objective;
  if (o.kind === 'rescue') {
    for (const c of o.civilians) {
      if (c.state !== 'waiting') continue;
      const v = time * 0.9 + (c.x + c.y) * 0.001;
      const r = 12 + (v - Math.floor(v)) * 30;
      ring(ctx, c.x, c.y, r);
      ctx.strokeStyle = `rgba(242,242,230,${0.6 * (1 - (v - Math.floor(v)))})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  if (o.kind === 'destroy') {
    // 몸은 alienView 가 그린다(outpost_spire). 부서진 자리에는 꺾인 기둥과 식어 가는 핵을 남긴다
    for (const e of o.structures) if (!e.alive) drawModel(ctx, 'spireWreck', e.x, e.y);
  }
}

function drawLinks(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const byId = new Map<number, Enemy>();
  for (const e of state.enemies) if (e.alive) byId.set(e.id, e);
  ctx.lineWidth = 2;
  for (const e of state.enemies) {
    const l = e.link;
    if (!e.alive || !l?.source) continue;
    if (l.targetId < 0) {
      // 연결 직전 0.6초: 짝 쪽으로 깜빡이는 점선 (03 예고)
      const mate = byId.get(l.partnerId);
      if (mate && l.delayLeft < 0.6 && Math.floor(time * 10) % 2 === 0) {
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = MAGENTA;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(mate.x, mate.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      continue;
    }
    const t = byId.get(l.targetId);
    if (!t) continue;
    ctx.strokeStyle = MAGENTA;
    ctx.globalAlpha = 0.6 + 0.3 * Math.sin(time * 8);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(t.x, t.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 원천 표시 (먼저 쏠 쪽)
    ring(ctx, e.x, e.y, e.radius + 4);
    ctx.stroke();
  }
  // 연결받는 개체의 자홍 테두리
  for (const e of state.enemies) {
    if (!e.alive || !(e.linkCount && e.linkCount > 0)) continue;
    ring(ctx, e.x, e.y, e.radius + 2);
    ctx.strokeStyle = MAGENTA;
    ctx.stroke();
  }
}

/** 야간 시야 (챕터 4, chapter.visibility): 분대 중심에서 시야 반경 밖을 어둡게. 목표 화살표·보스 막은 이 위에 그린다 */
function drawNight(ctx: CanvasRenderingContext2D, state: RunState): void {
  const v = state.chapter.visibility;
  if (!v) return;
  const p = state.player;
  const w = state.balance.world;
  const g = ctx.createRadialGradient(p.x, p.y, v * 0.55, p.x, p.y, v);
  g.addColorStop(0, 'rgba(4,6,14,0)');
  g.addColorStop(1, 'rgba(4,6,14,0.82)');
  ctx.fillStyle = g;
  ctx.fillRect(p.x - w.viewWidth, p.y - w.viewHeight, w.viewWidth * 2, w.viewHeight * 2);
}

/** 위: 연결선, 시민, 구조물 체력, 야간 시야, 흰빛 막 */
export function drawChapterOver(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  drawLinks(ctx, state, time);
  const o = state.objective;
  if (o.kind === 'rescue') {
    for (const c of o.civilians) {
      if (c.state === 'dead' || c.state === 'boarded') continue;
      const blink = c.invuln > 0 && Math.floor(time * 12) % 2 === 0;
      ctx.globalAlpha = blink ? 0.4 : 1;
      ring(ctx, c.x, c.y, 8);
      ctx.fillStyle = CIVILIAN;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = c.state === 'following' ? '#6cf08a' : '#ffd166';
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (c.hp < c.maxHp) hpBar(ctx, c.x, c.y - 16, 22, c.hp / c.maxHp, '#6cf08a');
      if (c.state === 'waiting') {
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = CIVILIAN;
        ctx.fillText(CIVILIAN_NAME, c.x, c.y - 20);
        // 꺼내는 중: 곁에 머문 시간만큼 고리가 찬다
        const need = Math.round((o.def.freeTime ?? 0) / state.balance.run.fixedDt);
        if (need > 0) {
          ring(ctx, c.x, c.y, o.def.findRadius);
          ctx.strokeStyle = 'rgba(255,209,102,0.35)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          if (c.freeTicks > 0) {
            ctx.beginPath();
            ctx.arc(c.x, c.y, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, c.freeTicks / need));
            ctx.strokeStyle = '#ffd166';
            ctx.lineWidth = 4;
            ctx.stroke();
          }
        }
      }
    }
  }
  if (o.kind === 'destroy') {
    for (const e of o.structures) if (e.alive) drawMarkedBar(ctx, 'target', e.x, e.y - e.radius - 40, 56, e.hp / e.maxHp, '#ff8c3c');
  }
  drawNight(ctx, state);
  const b = state.boss;
  if (b?.alive && b.ai && b.ai.wardLeft > 0) {
    ring(ctx, b.x, b.y, b.radius + 10 + Math.sin(time * 10) * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }
}

/** 화면 밖 목표 화살표 대상: 구조는 가장 가까운 기다리는 시민, 파괴는 가장 가까운 구조물 */
export function chapterPointer(state: RunState): { x: number; y: number; text: string } | null {
  const o = state.objective;
  const p = state.player;
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  const consider = (x: number, y: number) => {
    const d = (x - p.x) ** 2 + (y - p.y) ** 2;
    if (d < bd) {
      bd = d;
      best = { x, y };
    }
  };
  if (o.kind === 'rescue') {
    for (const c of o.civilians) if (c.state === 'waiting') consider(c.x, c.y);
    return best ? { ...(best as { x: number; y: number }), text: CIVILIAN_NAME } : null;
  }
  if (o.kind === 'destroy') {
    for (const e of o.structures) if (e.alive) consider(e.x, e.y);
    return best ? { ...(best as { x: number; y: number }), text: '구조물' } : null;
  }
  return null;
}

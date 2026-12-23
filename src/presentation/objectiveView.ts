// 작전 목표·원거리 개체 표시 (Canvas 2D). renderer.ts 가 카메라 변환이 걸린 상태에서 두 번 호출한다.
//  - drawObjectiveUnder: 바닥 표시물(후송 지점, 잔해, 확보 반경). 적보다 먼저 그린다.
//  - drawObjectiveOver: 적 탄, 원거리 조준 예고, 엘리트 보호막·게이지, 화면 밖 목표 화살표. 적·탄 다음에 그린다.
// 상태를 읽기만 하며, 애니메이션은 시뮬레이션 시간(time)을 쓴다.
// 표시물(적 탄·잔해·후송 표지·바닥 판·제압 고리)은 테마의 픽셀 스프라이트(drawExtraSprite)를 먼저 쓰고,
// 스프라이트를 끄거나 생성에 실패하면(false) 아래 벡터 그림으로 대신한다.
// 사격체·지휘 개체 본체 외형은 renderer.ts 가 e.ranged / e.elite 로 분기해 그리므로 여기서는 표시하지 않는다.
import { ELITE_NAME } from '../content/campaignText';
import { OBJECTIVE_COLORS } from '../content/visuals';
import type { Enemy, RunState } from '../simulation/state';
import { capturePriorityTarget } from '../simulation/weapons';
import { drawRivalShot } from './rivalView';
import { drawEnemyShotSprite, drawExtraSprite } from './sprites';
import { drawFieldObjectiveUnder, fieldObjectivePointer } from './fieldObjectiveView';
import { chapterPointer, drawChapterOver, drawChapterUnder } from './chapterThreatsView';

const ACID = OBJECTIVE_COLORS.acid;
const ACID_CORE = OBJECTIVE_COLORS.acidCore;
const GOAL = OBJECTIVE_COLORS.goal;
const EXTRACT = OBJECTIVE_COLORS.extract;
const SHIELD = OBJECTIVE_COLORS.shield;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  // 음수 반지름은 예외를 던져 프레임 루프 전체를 멈추게 하므로 0 으로 막는다.
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size = 13): void {
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function extractionLabel(state: RunState): string {
  return state.extraction?.cause === 'abort' ? '후송 지점 (철수)' : '후송 지점';
}

/** 후송 지점 바닥 표시 (점선 원 + 착륙판 + 표지) */
function drawEvacPad(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, open: boolean, text: string, time: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 3);
  circle(ctx, x, y, r);
  ctx.fillStyle = open ? `rgba(108, 240, 138, ${0.1 + 0.08 * pulse})` : 'rgba(150, 160, 175, 0.06)';
  ctx.fill();
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -time * 20;
  ctx.lineWidth = 3;
  ctx.strokeStyle = open ? EXTRACT : 'rgba(150, 160, 175, 0.5)';
  ctx.stroke();
  ctx.setLineDash([]);
  // 바닥 판과 중앙 표지 (스프라이트가 없으면 점선 원만으로 충분하다)
  drawExtraSprite(ctx, 'evacPad', x, y, { alpha: open ? 0.8 : 0.6 });
  drawExtraSprite(ctx, 'evacBeacon', x, y, { frame: open ? 1 : 0 });
  label(ctx, text, x, y - r - 14, open ? EXTRACT : '#98a2b5');
}

export function drawObjectiveUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  ctx.save();
  drawChapterUnder(ctx, state, time); // 챕터 4~7: 예고 구역·시민 신호·구조물 기단
  drawFieldObjectiveUnder(ctx, state, time); // 일반 작전: 확산 저지·호송
  // 후송 지점: 회수 목표는 처음부터 보이고(닫힘), 다른 목표는 열린 뒤(목표 달성·철수)에 나타난다
  const open = state.extraction;
  if (o.kind === 'recover') {
    const ex = o.extraction;
    const isOpen = o.extractionOpen || open !== null;
    const waiting = o.collected >= o.debris.length ? '후송기 도착 대기' : '잔해 회수 후 개방';
    drawEvacPad(ctx, ex.x, ex.y, ex.radius, isOpen, isOpen ? extractionLabel(state) : `후송 지점 (${waiting})`, time);
  } else if (open) {
    drawEvacPad(ctx, open.x, open.y, open.radius, true, extractionLabel(state), time);
  }
  if (o.kind === 'recover') {
    for (let i = 0; i < o.debris.length; i++) {
      const d = o.debris[i];
      if (d.collected) continue;
      // 신호 고리 + 회전하는 잔해 조각
      // 위상은 0~1 (음수 좌표에서도 음수가 되지 않도록 floor 사용 — % 는 부호를 유지한다)
      const v = time * 0.8 + (d.x + d.y) * 0.001;
      const ring = v - Math.floor(v);
      circle(ctx, d.x, d.y, 14 + ring * 34);
      ctx.strokeStyle = `rgba(255, 209, 102, ${0.6 * (1 - ring)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (drawExtraSprite(ctx, 'salvage', d.x, d.y, { time, seed: i })) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(time * 1.2);
      ctx.fillStyle = '#c9b27a';
      ctx.strokeStyle = GOAL;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(9, -2);
      ctx.lineTo(4, 11);
      ctx.lineTo(-8, 6);
      ctx.lineTo(-10, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (o.kind === 'capture' && o.target && o.suppressed && !o.captured) {
    const t = o.target;
    const r = o.def.holdRadius;
    circle(ctx, t.x, t.y, r);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.08)';
    ctx.fill();
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -time * 16;
    ctx.lineWidth = 2;
    ctx.strokeStyle = GOAL;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawRangedMarks(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  for (const e of state.enemies) {
    const r = e.ranged;
    // 본체 외형은 renderer 의 사격체 외형이 구분하므로, 여기서는 조준 예고만 그린다.
    if (!e.alive || !r || r.mode !== 'aim') continue;
    const cfg = state.balance.ranged[r.kind];
    const k = Math.min(1, r.timer / cfg.telegraphTime);
    const len = Math.min(cfg.shotRange, 360);
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = `rgba(166, 255, 77, ${0.35 + 0.5 * k})`;
    ctx.lineWidth = 2 + 2 * k;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(e.x + r.dirX * len, e.y + r.dirY * len);
    ctx.stroke();
    ctx.restore();
    const blink = Math.sin(time * 30) > 0 ? 1 : 0.6;
    label(ctx, '!', e.x, e.y - e.radius - 18, `rgba(166, 255, 77, ${blink})`, 20);
  }
}

function drawEnemyShots(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  for (let i = 0; i < state.enemyShots.length; i++) {
    const s = state.enemyShots[i];
    if (s.source === 'rival') {
      drawRivalShot(ctx, s);
      continue;
    }
    const sp = Math.hypot(s.vx, s.vy) || 1;
    // 짧은 꼬리
    ctx.strokeStyle = 'rgba(166, 255, 77, 0.35)';
    ctx.lineWidth = s.radius * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - (s.vx / sp) * s.radius * 3, s.y - (s.vy / sp) * s.radius * 3);
    ctx.stroke();
    if (drawEnemyShotSprite(ctx, s.x, s.y, Math.atan2(s.vy, s.vx), { time, radius: s.radius, seed: i })) continue; // 플라스마 탄 (03 3.5 A4)
    circle(ctx, s.x, s.y, s.radius);
    ctx.fillStyle = ACID;
    ctx.fill();
    circle(ctx, s.x, s.y, s.radius * 0.45);
    ctx.fillStyle = ACID_CORE;
    ctx.fill();
  }
  ctx.lineCap = 'butt';
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, ratio: number, color: string): void {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, ratio)), 4);
}

/**
 * 지휘 개체 조준 표식. 펄스 소총이 우선 조준 중(사거리 안)이면 밝게 회전하며 좁혀 드는 4각 조준선,
 * 사거리 밖이면 흐린 고정 조준선만 그려 둘을 구분한다.
 */
function drawLockMark(ctx: CanvasRenderingContext2D, t: Enemy, locked: boolean, time: number): void {
  const r = t.radius + (locked ? 16 + 3 * Math.sin(time * 8) : 20);
  const arm = Math.max(6, r * 0.35);
  ctx.save();
  ctx.translate(t.x, t.y);
  if (locked) ctx.rotate(time * 1.5);
  ctx.strokeStyle = locked ? `rgba(255, 92, 92, ${0.75 + 0.25 * Math.sin(time * 12)})` : 'rgba(255, 209, 102, 0.35)';
  ctx.lineWidth = locked ? 3 : 2;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(r - arm, r);
    ctx.lineTo(r, r);
    ctx.lineTo(r, r - arm);
    ctx.stroke();
  }
  if (locked) {
    // 중심 십자
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(5, 0);
    ctx.moveTo(0, -5);
    ctx.lineTo(0, 5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawElite(ctx: CanvasRenderingContext2D, state: RunState, t: Enemy, time: number): void {
  const o = state.objective;
  if (o.kind !== 'capture') return;
  const el = t.elite;
  const top = t.y - t.radius;
  if (!t.suppressed) {
    if (el && el.shieldMax > 0 && el.shield > 0) {
      const k = el.shield / el.shieldMax;
      circle(ctx, t.x, t.y, t.radius + 9);
      ctx.fillStyle = `rgba(127, 212, 255, ${0.08 + 0.12 * k})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(127, 212, 255, ${0.4 + 0.5 * k})`;
      ctx.lineWidth = 2 + Math.sin(time * 6) * 0.8;
      ctx.stroke();
    }
    const locked = capturePriorityTarget(state) === t;
    drawLockMark(ctx, t, locked, time);
    label(ctx, locked ? `◆ ${ELITE_NAME} · 우선 조준` : `◆ ${ELITE_NAME}`, t.x, top - 34, locked ? '#ff8a8a' : GOAL);
    if (el && el.shieldMax > 0) bar(ctx, t.x, top - 24, 60, el.shield / el.shieldMax, SHIELD);
    // HP 막대: 제압 임계값 위치에 눈금
    const w = 60;
    bar(ctx, t.x, top - 16, w, t.hp / t.maxHp, '#ff8a5c');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(t.x - w / 2 + (w * t.captureHp) / t.maxHp - 1, top - 18, 2, 8);
    return;
  }
  // 제압: 정지 고리 + 확보 게이지(원호)
  const k = o.holdTicks / o.holdTicksRequired;
  ctx.save();
  ctx.lineWidth = 5;
  if (!drawExtraSprite(ctx, 'captureLock', t.x, t.y, { time, radius: t.radius + 12, seed: t.id })) {
    circle(ctx, t.x, t.y, t.radius + 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.radius + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, k));
  ctx.strokeStyle = GOAL;
  ctx.stroke();
  ctx.restore();
  label(ctx, o.captured ? '확보 완료' : `무력화 — 확보 ${Math.floor(k * 100)}%`, t.x, top - 26, GOAL);
}

/** 화면 밖 목표를 가리키는 가장자리 화살표 (카메라가 플레이어 중심이라는 전제) */
function drawPointer(ctx: CanvasRenderingContext2D, state: RunState, tx: number, ty: number, color: string, text: string): void {
  const p = state.player;
  const halfW = state.balance.world.viewWidth / 2 - 36;
  const halfH = state.balance.world.viewHeight / 2 - 36;
  const dx = tx - p.x;
  const dy = ty - p.y;
  if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) return;
  const s = Math.min(halfW / Math.max(1e-6, Math.abs(dx)), halfH / Math.max(1e-6, Math.abs(dy)));
  const x = p.x + dx * s;
  const y = p.y + dy * s;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-8, -11);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 11);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
  const back = 26;
  const d = Math.hypot(dx, dy) || 1;
  label(ctx, text, x - (dx / d) * back, y - (dy / d) * back, color, 12);
}

export function drawObjectiveOver(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  ctx.save();
  drawRangedMarks(ctx, state, time);
  drawEnemyShots(ctx, state, time);
  const o = state.objective;
  const p = state.player;
  if (o.kind === 'capture' && o.target?.alive) drawElite(ctx, state, o.target, time);
  drawChapterOver(ctx, state, time); // 챕터 4~7: 연결선·시민·구조물 체력·흰빛 막
  const ex = state.extraction;
  const cp = ex ? null : (chapterPointer(state) ?? fieldObjectivePointer(state));
  if (cp) drawPointer(ctx, state, cp.x, cp.y, GOAL, cp.text);
  if (ex) {
    // 후송 지점이 열리면 화살표는 후송 지점 하나만 가리킨다
    drawPointer(ctx, state, ex.x, ex.y, EXTRACT, ex.cause === 'abort' ? '철수' : '후송');
  } else if (o.kind === 'capture' && o.target?.alive) {
    drawPointer(ctx, state, o.target.x, o.target.y, GOAL, ELITE_NAME);
  } else if (o.kind === 'recover') {
    if (o.collected >= o.debris.length) {
      drawPointer(ctx, state, o.extraction.x, o.extraction.y, EXTRACT, '후송');
    } else {
      // 가장 가까운 미회수 잔해 하나만 가리킨다.
      let best: { x: number; y: number } | null = null;
      let bd = Infinity;
      for (const d of o.debris) {
        if (d.collected) continue;
        const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2;
        if (dd < bd) {
          bd = dd;
          best = d;
        }
      }
      if (best) drawPointer(ctx, state, best.x, best.y, GOAL, '잔해');
    }
  }
  ctx.restore();
}

// 체력 칸 표시 (설계 docs/design/17-health-cells.md). 칸 규칙이 켜진 런에서만 쓰고, 상태를 읽기만 한다.
// - 대원 발밑: 체력 막대 자리에 칸, 그 오른쪽에 방패 모양 보호막.
// - 칸이 닳는 순간: 닳은 칸이 하얗게 떨어지고 발밑에서 고리가 퍼진다. 마지막 한 칸은 빨갛게 깜박인다.
// - 2칸이 닳는 공격: 예고 구역·돌진 길·저격선 위에 깨진 칸 두 개와 "2칸" 표시.
// 탄약 칸은 놋쇠색·파랑의 납작한 줄이고(ammoPips.ts), 체력 칸은 그보다 키가 크고 초록·빨강이다.
import { COLORS } from '../content/content';
import { CLASS_COLORS, PIXEL } from '../content/visuals';
import type { ClassId } from '../squad/contract';
import { isHeavyHazard } from '../simulation/healthCells';
import type { GameEvent, RunState, Soldier } from '../simulation/state';
import { visualSettings } from './visualSettings';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;

/** 칸 색. 카드(squadBar.css)와 같은 값이다 */
export const CELL_COLORS = { on: '#6cf08a', last: '#ff465a', off: '#3a1a20', shield: '#eef3ff', shieldEdge: '#8fa6d8' } as const;

/** 칸 변화가 보이는 시간(초) [잠정] */
const FX_TIME = { lost: 0.5, blocked: 0.4, healed: 0.6, shield: 0.5 } as const;
export type CellFxKind = keyof typeof FX_TIME;

export interface CellFx {
  kind: CellFxKind;
  /** 바뀐 칸 수 */
  n: number;
  /** 진행 0~1 */
  k: number;
}

export interface CellView {
  n: number;
  max: number;
  shield: number;
  fx: CellFx | null;
}

// ─── 이벤트 기록 (soldierActs.ts 와 같은 방식: 처음 읽을 때의 시뮬레이션 시간이 시작 시각) ───

const notes = new Map<number, { kind: CellFxKind; n: number; t0: number }>();
let lastTime = -1;

/** 렌더러가 이벤트를 받을 때 부른다 (squadFireFx.ts) */
export function noteCellEvents(events: readonly GameEvent[]): void {
  for (const ev of events) {
    if (ev.type === 'cellLost') notes.set(ev.index, { kind: 'lost', n: ev.cost, t0: -1 });
    else if (ev.type === 'cellBlocked' || ev.type === 'gearBlocked') notes.set(ev.index, { kind: 'blocked', n: 1, t0: -1 });
    else if (ev.type === 'cellHealed') notes.set(ev.index, { kind: 'healed', n: ev.cells, t0: -1 });
    else if (ev.type === 'shieldGained') notes.set(ev.index, { kind: 'shield', n: 1, t0: -1 });
  }
}

function fxOf(index: number, now: number): CellFx | null {
  if (now < lastTime) notes.clear(); // 새 런
  lastTime = now;
  const e = notes.get(index);
  if (!e) return null;
  if (e.t0 < 0) e.t0 = now;
  const k = (now - e.t0) / FX_TIME[e.kind];
  if (k < 1) return { kind: e.kind, n: e.n, k };
  notes.delete(index);
  return null;
}

/** 대원의 칸 표시값. 칸 규칙이 꺼진 런이면 null */
export function cellViewOf(s: Soldier, now: number): CellView | null {
  return s.cells ? { n: s.hp, max: s.maxHp, shield: s.cells.shield, fx: fxOf(s.index, now) } : null;
}

/** 글로 읽는 칸 (카드 설명) */
export function cellText(v: Pick<CellView, 'n' | 'max' | 'shield'>): string {
  return `체력 ${v.n}/${v.max}칸${v.shield > 0 ? ` · 보호막 ${v.shield} (다음 ${v.shield === 1 ? '한' : v.shield} 번을 막는다)` : ''}`;
}

// ─── 발밑 ───

const CELL_H = PX * 3;

/** 칸 하나의 너비. 칸이 많으면(기갑병) 좁힌다 */
export function cellWidth(max: number): number {
  return PX * (max <= 3 ? 3 : max <= 5 ? 2 : 1);
}

function shieldIcon(ctx: CanvasRenderingContext2D, x: number, y: number, fill: string): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - PX, y - PX, PX * 5, PX * 5);
  ctx.fillRect(x, y + PX * 4, PX * 3, PX);
  ctx.fillStyle = CELL_COLORS.shieldEdge;
  ctx.fillRect(x, y, PX * 3, PX * 3);
  ctx.fillRect(x + PX, y + PX * 3, PX, PX);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, PX * 2, PX * 2);
  ctx.fillRect(x + PX, y + PX * 2, PX, PX);
}

/** 체력 막대 자리에 칸을 그린다. drop = 발 기준점에서 내리는 거리(기갑병은 더 낮다). 오른쪽 끝 x 를 돌려준다 (강화 표시가 그 옆에 붙는다) */
export function drawCells(ctx: CanvasRenderingContext2D, s: { x: number; y: number; radius: number; classId: ClassId }, v: CellView, time: number, drop = s.radius + 4): number {
  const w = cellWidth(v.max);
  const total = v.max * w + (v.max - 1) * PX;
  const x0 = snap(s.x - total / 2);
  const y = snap(s.y + drop);
  const calm = visualSettings().reduceMotion;
  const last = v.n === 1 && v.max > 1;
  const blink = last && !calm && Math.floor(time * 5) % 2 === 1;
  const fx = v.fx;

  // 테두리: 마지막 한 칸이면 빨간 테가 깜박인다
  ctx.fillStyle = last && !blink ? CELL_COLORS.last : '#000000';
  ctx.fillRect(x0 - PX, y - PX, total + PX * 2, CELL_H + PX * 2);
  ctx.fillStyle = '#000000';
  ctx.fillRect(x0 - PX / 2, y - PX / 2, total + PX, CELL_H + PX);
  for (let i = 0; i < v.max; i++) {
    const healed = fx?.kind === 'healed' && i < v.n && i >= v.n - fx.n && fx.k < 0.6;
    ctx.fillStyle = i >= v.n ? CELL_COLORS.off : healed ? '#ffffff' : last ? (blink ? '#ff9aa6' : CELL_COLORS.last) : CELL_COLORS.on;
    ctx.fillRect(x0 + i * (w + PX), y, w, CELL_H);
  }
  // 병과 색 눈금 (누구의 칸인지)
  ctx.fillStyle = CLASS_COLORS[s.classId].accent;
  ctx.fillRect(x0 - PX * 3, y, PX, CELL_H);

  let right = x0 + total + PX * 2;
  const broke = fx?.kind === 'blocked';
  for (let i = 0; i < v.shield; i++) {
    shieldIcon(ctx, right + PX, y - PX / 2, fx?.kind === 'shield' && fx.k < 0.5 ? '#ffffff' : CELL_COLORS.shield);
    right += PX * 6;
  }

  if (fx?.kind === 'lost') {
    // 닳은 칸이 하얗게 떨어진다 (움직임 줄이기면 제자리에서 하얗게)
    ctx.save();
    ctx.globalAlpha = 1 - fx.k;
    const drop = calm ? 0 : snap(fx.k * fx.k * 22);
    for (let i = v.n; i < Math.min(v.max, v.n + fx.n); i++) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(x0 + i * (w + PX) - PX, y + drop - PX, w + PX * 2, CELL_H + PX * 2);
      ctx.fillStyle = fx.k < 0.35 ? '#ffffff' : CELL_COLORS.last;
      ctx.fillRect(x0 + i * (w + PX), y + drop, w, CELL_H);
    }
    ctx.restore();
    ring(ctx, s.x, s.y, s.radius + 8 + (calm ? 8 : fx.k * 34), '255, 70, 90', 1 - fx.k, fx.n > 1 ? 6 : 4);
  } else if (broke) {
    ring(ctx, s.x, s.y, s.radius + 8 + (calm ? 8 : fx!.k * 34), '238, 243, 255', 1 - fx!.k, 4);
  } else if (fx?.kind === 'shield') {
    ring(ctx, s.x, s.y, s.radius + 6 + (calm ? 0 : (1 - fx.k) * 16), '238, 243, 255', 1 - fx.k, 3);
  }
  return right;
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number, width: number): void {
  ctx.strokeStyle = `rgba(${rgb}, ${(0.9 * alpha).toFixed(3)})`;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

// ─── 2칸이 닳는 공격 ───

/** 지금 예고 중인 2칸 공격의 표시 자리 */
export function heavyMarks(state: RunState): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  if (state.launch.hpCells !== true) return out;
  for (const h of state.hazards) if (isHeavyHazard(h)) out.push(h.inner > 0 ? { x: h.x, y: h.y - (h.inner + h.radius) / 2 } : { x: h.x, y: h.y });
  const boss = state.boss;
  if (boss?.alive && boss.brain?.mode === 'telegraph') out.push(along(boss, boss.brain, state.balance.boss.dashDistance * 0.5));
  for (const e of state.enemies) {
    if (!e.alive) continue;
    if (e.breach?.phase === 'aim') out.push(along(e, e.breach, state.balance.breaker.dashDistance * 0.5));
    else if (e.rival?.mode === 'aim' && e.rival.attack === 'snipe') out.push(along(e, e.rival, 90));
  }
  return out;
}

function along(e: { x: number; y: number }, d: { dirX: number; dirY: number }, len: number): { x: number; y: number } {
  return { x: e.x + d.dirX * len, y: e.y + d.dirY * len };
}

/** 깨진 칸 두 개와 "2칸". 색만으로 구분하지 않도록 글자를 함께 쓴다 */
export function drawHeavyMarks(ctx: CanvasRenderingContext2D, state: RunState): void {
  const marks = heavyMarks(state);
  if (marks.length === 0) return;
  ctx.save();
  ctx.font = "bold 14px 'Cascadia Mono', 'D2Coding', Consolas, monospace";
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const m of marks) {
    const x = snap(m.x) - PX * 14;
    const y = snap(m.y) - PX * 5;
    ctx.fillStyle = COLORS.telegraph;
    ctx.fillRect(x - PX, y - PX, PX * 30, PX * 12);
    ctx.fillStyle = '#12060a';
    ctx.fillRect(x, y, PX * 28, PX * 10);
    for (let i = 0; i < 2; i++) {
      const cx = x + PX * (2 + i * 5);
      ctx.fillStyle = CELL_COLORS.last;
      ctx.fillRect(cx, y + PX * 2, PX * 4, PX * 6);
      // 금: 어두운 지그재그
      ctx.fillStyle = '#12060a';
      ctx.fillRect(cx + PX * 2, y + PX * 2, PX, PX * 2);
      ctx.fillRect(cx + PX, y + PX * 4, PX, PX * 2);
      ctx.fillRect(cx + PX * 2, y + PX * 6, PX, PX * 2);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillText('2칸', x + PX * 13, y + PX * 5 + 1);
  }
  ctx.restore();
}

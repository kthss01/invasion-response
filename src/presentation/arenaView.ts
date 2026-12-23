// 기지 방어전 표시 (docs/design/13-base-defense.md) [잠정, 벡터 임시 그림]: 방 이름, 장치, 침입 지점, 구역 지도. 바닥과 벽은 실내 맵 그림이 맡는다.
// 상태를 읽기만 하고 애니메이션은 시뮬레이션 시간을 쓴다.
import { roomAt, type Rect } from '../arena/plan';
import { OBJECTIVE_COLORS } from '../content/visuals';
import { DEVICE_RADIUS, type DefendBreach, type DefendDevice, type DefendObjectiveState } from '../simulation/defend';
import { ticksPerSecond, type RunState } from '../simulation/state';

const OK = OBJECTIVE_COLORS.extract;
const WARN = OBJECTIVE_COLORS.goal;
const DANGER = '#ff6b4a';
const LOST = '#5b616c';

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, size: number): void {
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

export function deviceColor(state: RunState, d: DefendDevice): string {
  if (d.hp <= 0) return LOST;
  if (d.hitTick >= 0 && state.tick - d.hitTick < ticksPerSecond(state.balance)) return DANGER;
  return d.hp / d.maxHp > 0.35 ? OK : WARN;
}

function drawBreach(ctx: CanvasRenderingContext2D, state: RunState, b: DefendBreach, time: number): void {
  if (b.state === 'closed') return;
  const warning = b.state === 'warning';
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(Math.atan2(b.dirY, b.dirX));
  if (!warning) {
    // 뚫린 구멍과 잔해
    ctx.fillStyle = b.state === 'open' ? '#050608' : '#15181d';
    ctx.beginPath();
    ctx.moveTo(-42, -95);
    ctx.lineTo(6, -72);
    ctx.lineTo(-6, -30);
    ctx.lineTo(16, 8);
    ctx.lineTo(-2, 44);
    ctx.lineTo(8, 80);
    ctx.lineTo(-42, 95);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = b.state === 'open' ? DANGER : LOST;
    ctx.stroke();
    ctx.fillStyle = '#6a7280';
    for (const [x, y, w] of [[22, -58, 16], [30, 20, 12], [18, 62, 18], [40, -14, 9]] as const) ctx.fillRect(x, y, w, w * 0.7);
  } else {
    // 침입 예고: 깜빡이는 띠와 금 간 벽
    ctx.globalAlpha = 0.45 + 0.4 * Math.sin(time * 9);
    ctx.fillStyle = 'rgba(255, 107, 74, 0.3)';
    ctx.fillRect(-40, -95, 150, 190);
    ctx.strokeStyle = DANGER;
    ctx.lineWidth = 4;
    ctx.strokeRect(-40, -95, 150, 190);
  }
  ctx.restore();
  if (warning) text(ctx, `침입 ${Math.max(1, Math.ceil((b.openTick - state.tick) / ticksPerSecond(state.balance)))}`, b.x + b.dirX * 50, b.y + b.dirY * 50, '#ffffff', 22);
}

function drawDevice(ctx: CanvasRenderingContext2D, state: RunState, o: DefendObjectiveState, d: DefendDevice, time: number): void {
  const color = deviceColor(state, d);
  const live = d.hp > 0;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(d.x - 36, d.y + 6, 72, 26);
  ctx.fillStyle = live ? '#46505f' : '#24272d';
  ctx.fillRect(d.x - 32, d.y - 22, 64, 48);
  ctx.fillStyle = live ? '#5d6a7d' : '#2e3239';
  ctx.fillRect(d.x - 32, d.y - 30, 64, 14);
  ctx.fillStyle = live ? color : '#16181c';
  ctx.globalAlpha = live ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
  ctx.fillRect(d.x - 20, d.y - 8, 40, 20);
  ctx.globalAlpha = 1;
  if (d.key && live) {
    ctx.strokeStyle = WARN;
    ctx.lineWidth = 2;
    ctx.strokeRect(d.x - 36, d.y - 34, 72, 64);
  }
  if (d.act <= o.act && live) {
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(d.x - 43, d.y - DEVICE_RADIUS - 19, 86, 10);
    ctx.fillStyle = color;
    ctx.fillRect(d.x - 42, d.y - DEVICE_RADIUS - 18, (84 * d.hp) / d.maxHp, 8);
  }
  if (!live) text(ctx, '파괴됨', d.x, d.y - 46, '#a5abb5', 16);
}

/** 방 이름, 장치와 침입 지점 (적보다 아래) */
export function drawDefendUnder(ctx: CanvasRenderingContext2D, state: RunState, o: DefendObjectiveState, time: number): void {
  const plan = state.launch.defense;
  if (plan) {
    for (const r of plan.rooms) text(ctx, r.name, (r.x0 + r.x1) / 2, r.y0 + 40, 'rgba(255,255,255,0.22)', 28);
    for (const r of plan.sealed) text(ctx, `${r.name} · 격벽 폐쇄`, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 'rgba(255,255,255,0.18)', 26);
  }
  for (const b of o.breaches) drawBreach(ctx, state, b, time);
  for (const d of o.devices) drawDevice(ctx, state, o, d, time);
}

const MAP_W = 190;
const MAP_H = 120;

/** 구역 지도가 화면 끝에서 떨어진 거리 */
export const PANEL_MARGIN = 14;

/** 구역 지도의 축척과 크기 (화면 배율 1 기준). 방이 하나면 그리지 않으므로 null */
export function defensePanelLayout(state: RunState, o: DefendObjectiveState): { x0: number; y0: number; k: number; mapH: number; w: number; h: number } | null {
  const plan = state.launch.defense;
  if (!plan || plan.rooms.length < 2) return null;
  const all = [...plan.rooms, ...plan.sealed];
  const x0 = Math.min(...all.map((r) => r.x0));
  const y0 = Math.min(...all.map((r) => r.y0));
  const spanY = Math.max(...all.map((r) => r.y1)) - y0;
  const k = Math.min(MAP_W / (Math.max(...all.map((r) => r.x1)) - x0), MAP_H / spanY);
  const mapH = spanY * k;
  return { x0, y0, k, mapH, w: MAP_W + 20, h: mapH + 24 + o.devices.length * 20 };
}

/** 구역 지도와 장치 상태 (화면 좌표). (right, bottom) = 오른쪽 아래 모서리, scale = 화면 배율. 방이 하나면 지도 없이 그리지 않는다 */
export function drawDefensePanel(ctx: CanvasRenderingContext2D, state: RunState, o: DefendObjectiveState, right: number, bottom: number, scale: number): void {
  const plan = state.launch.defense;
  const layout = defensePanelLayout(state, o);
  if (!plan || !layout) return;
  const { x0, y0, k, mapH, w, h } = layout;
  const counts = plan.rooms.map(() => 0);
  for (const e of state.enemies) {
    if (!e.alive) continue;
    const i = roomAt(plan, e.x, e.y);
    if (i >= 0) counts[i] += 1;
  }
  ctx.save();
  ctx.translate(right - w * scale, bottom - h * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(8, 10, 14, 0.72)';
  ctx.fillRect(0, 0, w, h);
  ctx.translate(10, 10);
  const box = (r: Rect): void => ctx.fillRect((r.x0 - x0) * k, (r.y0 - y0) * k, (r.x1 - r.x0) * k, (r.y1 - r.y0) * k);
  ctx.fillStyle = '#1d2128';
  for (const r of plan.sealed) box(r);
  plan.rooms.forEach((r, i) => {
    ctx.fillStyle = counts[i] > 0 ? '#6b3a32' : '#3c4552';
    box(r);
  });
  for (const d of o.devices) {
    ctx.fillStyle = deviceColor(state, d);
    ctx.fillRect((d.x - x0) * k - 3, (d.y - y0) * k - 3, 6, 6);
  }
  ctx.fillStyle = DANGER;
  for (const b of o.breaches) {
    if (b.state !== 'open' && b.state !== 'warning') continue;
    ctx.beginPath();
    ctx.arc((b.x - x0) * k, (b.y - y0) * k, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc((state.player.x - x0) * k, (state.player.y - y0) * k, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = 'bold 13px sans-serif';
  ctx.textBaseline = 'middle';
  o.devices.forEach((d, i) => {
    const ty = mapH + 16 + i * 20;
    ctx.fillStyle = d.act <= o.act || d.hp <= 0 ? deviceColor(state, d) : '#8d96a5';
    ctx.textAlign = 'left';
    ctx.fillText(d.name, 0, ty);
    ctx.textAlign = 'right';
    const n = counts[d.room];
    ctx.fillText(d.hp <= 0 ? '파괴됨' : `${n > 0 ? `적 ${n} · ` : ''}${Math.ceil((d.hp / d.maxHp) * 100)}%`, MAP_W, ty);
  });
  ctx.restore();
}

// 비밀 작전 표시 (계획 12 의 4절) [잠정]: 숨은 요원, 자료를 빼는 구역, 중계 장치, 본부의 방, 요원 표식.
// objectiveView.ts 가 카메라 변환이 걸린 상태에서 부른다. 상태를 읽기만 한다. 신호기 자체는 rivalView.ts 가 그린다. 장치 그림은 rivals/devices.ts.
import { COVERT, COVERT_AGENT_NAME } from '../content/covertMissions';
import { OBJECTIVE_COLORS } from '../content/visuals';
import { activeRelay } from '../simulation/covert/defend';
import { covertAgent, type Relay } from '../simulation/covert';
import { ticksPerSecond, type RunState } from '../simulation/state';
import { drawRoomFloor, drawStill, type RoomKind, type RoomState } from './rivals/stills';

const GOAL = OBJECTIVE_COLORS.goal;
const DONE = OBJECTIVE_COLORS.extract;
const DANGER = '#ff6b4a';
/** 요원 표식: 대원·응답회와 겹치지 않는 하늘색 */
const AGENT = '#8fe3ff';

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, color: string): void {
  ctx.font = '700 13px "Pretendard", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/** 구역: 점선 원과 진행 호 */
function zone(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, frac: number, time: number): void {
  circle(ctx, x, y, r);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.07)';
  ctx.fill();
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -time * 16;
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.setLineDash([]);
  if (frac <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac));
  ctx.lineWidth = 5;
  ctx.stroke();
}

/** 중계 장치. 지금 지키는 것만 화면과 접시가 움직인다. 넘어가면 어둡게 식는다 */
function drawRelay(ctx: CanvasRenderingContext2D, r: Relay, active: boolean, time: number): void {
  if (active) zone(ctx, r.x, r.y, COVERT.defend.radius, r.ticks > 0 ? DANGER : GOAL, r.ticks / r.need, time);
  drawStill(ctx, 'relay', r.x, r.y + 10, r.lost ? 2 : active ? 1 : 0, time, active ? 0.8 : 0);
}

/** 본부의 방: 타일 바닥과 모서리 기둥, 위쪽 벽에 기댄 선반(기록실)이나 큰 수신기(수신실) */
function drawRoom(ctx: CanvasRenderingContext2D, kind: RoomKind, x: number, y: number, name: string, state: RoomState, time: number): void {
  const r = 230;
  const color = state === 'done' ? DONE : state === 'open' ? GOAL : 'rgba(150, 160, 175, 0.5)';
  drawRoomFloor(ctx, kind, state, x, y, r);
  const off = state === 'open' ? 0 : 1;
  const top = y - r + 26;
  if (kind === 'archive') for (let i = 0; i < 6; i++) drawStill(ctx, 'archive', x - 170 + i * 68, top, off, time + i * 0.4, off ? 0 : 0.5);
  else drawStill(ctx, 'receiver', x, top + 6, off, time, off ? 0 : 0.4);
  ctx.setLineDash([16, 12]);
  ctx.lineDashOffset = state === 'open' ? -time * 20 : 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.strokeRect(x - r, y - r, r * 2, r * 2);
  ctx.setLineDash([]);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) drawStill(ctx, 'pillar', x + sx * r, y + sy * r + 8, off);
  text(ctx, name, x, y - r - 40, color);
}

export function drawCovertUnder(ctx: CanvasRenderingContext2D, state: RunState, time: number): void {
  const o = state.objective;
  if (o.kind !== 'covert') return;
  ctx.save();
  if (o.mode === 'extract') {
    for (const p of o.points) {
      if (!p.done && !o.failed) zone(ctx, p.x, p.y, COVERT.extract.radius, GOAL, p.ticks / p.need, time);
      else if (p.done) text(ctx, '자료 확보', p.x, p.y - 62, DONE);
    }
    if (o.hideout) drawHideout(ctx, o.hideout.x, o.hideout.y, o.hideout.leftTicks / ticksPerSecond(state.balance), time);
  } else if (o.mode === 'defend') {
    const now = activeRelay(o);
    for (const r of o.relays) drawRelay(ctx, r, r === now && !o.done && !o.failed, time);
  } else {
    drawRoom(ctx, 'archive', o.room.x, o.room.y, '기록실', o.stage === 0 ? 'locked' : o.stage <= 2 ? 'open' : 'done', time);
    drawRoom(ctx, 'receiver', o.hall.x, o.hall.y, '수신실', o.stage < 3 ? 'locked' : o.stage < 5 ? 'open' : 'done', time);
  }
  // 요원 발밑 고리: 활동 중이거나 쓰러졌거나 업혀 있어도 어디 있는지 보인다
  const a = covertAgent(state, o);
  if (a && a.state !== 'dead' && a.state !== 'extracted') {
    circle(ctx, a.x, a.y + 4, 19 + Math.sin(time * 4) * 1.5);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = a.state === 'active' ? AGENT : DANGER;
    ctx.stroke();
    text(ctx, COVERT_AGENT_NAME, a.x, a.y - 34, a.state === 'active' ? AGENT : DANGER);
  }
  ctx.restore();
}

/** 숨은 요원: 상자와 위장막 뒤에 웅크린 모습과 남은 시간 */
function drawHideout(ctx: CanvasRenderingContext2D, x: number, y: number, left: number, time: number): void {
  const v = (time * 0.7) % 1;
  circle(ctx, x, y, 20 + v * 60);
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(143, 227, 255, ${0.6 * (1 - v)})`;
  ctx.stroke();
  drawStill(ctx, 'hideout', x, y + 6, 0, time, 0.3);
  text(ctx, `${COVERT_AGENT_NAME} · ${Math.ceil(left)}초 뒤 들킴`, x, y - 38, left < 20 ? DANGER : AGENT);
}

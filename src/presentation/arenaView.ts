// 기지 방어전 표시 (docs/design/13-base-defense.md) [잠정]: 방 이름, 장치, 침입 지점, 구역 지도. 바닥과 벽은 실내 맵 그림이, 장치와 침입 지점 그림은 missionArt/ 가 맡는다.
// 상태를 읽기만 하고 애니메이션은 시뮬레이션 시간을 쓴다.
import { GARRISON_COLORS, drawGarrisonRow } from './garrisonView';
import { roomAt, type DefensePlan, type Rect } from '../arena/plan';
import type { FacilityId } from '../content/facilities';
import { OBJECTIVE_COLORS } from '../content/visuals';
import { BREACH_WARN, type DefendBreach, type DefendDevice, type DefendObjectiveState } from '../simulation/defend';
import { ticksPerSecond, type RunState } from '../simulation/state';
import type { ModelId } from './missionArt/models';
import { drawBreachPlate, drawIcon, drawMarkedBar, drawModel, drawSmoke, quarterOf } from './missionArt/view';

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

/** 침입 지점: 예고(벽의 금이 세 단계로 자라고 바닥 화살표가 들이닥칠 쪽을 가리킨다) → 뚫린 굴 → 메워진 굴 */
function drawBreach(ctx: CanvasRenderingContext2D, state: RunState, b: DefendBreach, time: number): void {
  if (b.state === 'closed') return;
  const left = (b.openTick - state.tick) / ticksPerSecond(state.balance);
  const look = b.state === 'open' ? 'open' : b.state === 'done' ? 'done' : left > (BREACH_WARN * 2) / 3 ? 'warn0' : left > BREACH_WARN / 3 ? 'warn1' : 'warn2';
  drawBreachPlate(ctx, look, b.x, b.y, quarterOf(b.dirX, b.dirY), time);
  if (b.state === 'warning') text(ctx, `침입 ${Math.max(1, Math.ceil(left))}`, b.x + b.dirX * 50, b.y + b.dirY * 50, '#ffffff', 22);
}

interface DeviceArt {
  whole: ModelId;
  hurt: ModelId;
  lost: ModelId;
}
const art = (whole: ModelId, hurt: ModelId, lost: ModelId = 'deviceLost'): DeviceArt => ({ whole, hurt, lost });
const LAB = art('deviceLab', 'deviceLabHurt');
const SHOP = art('deviceShop', 'deviceShopHurt');
const POWER = art('devicePower', 'devicePowerHurt');
const COMMS = art('deviceComms', 'deviceCommsHurt');
const HANGAR = art('deviceHangar', 'deviceHangarHurt');
const COMMAND = art('deviceCommand', 'deviceCommandHurt', 'deviceCommandLost');
/** 시설마다 하는 일이 비슷한 것끼리 같은 장치를 쓴다. 없는 시설은 통신 선반 */
const FACILITY_ART: Partial<Record<FacilityId, DeviceArt>> = {
  lab: LAB,
  containment: LAB,
  'gene-lab': LAB,
  'psi-lab': LAB,
  workshop: SHOP,
  'mech-lab': SHOP,
  foundry: SHOP,
  power: POWER,
  'power-thermal': POWER,
  'power-crystal': POWER,
};

function deviceArt(plan: DefensePlan | undefined, d: DefendDevice): DeviceArt {
  if (d.key) return COMMAND;
  const room = plan?.rooms[d.room];
  return room?.kind === 'hangar' ? HANGAR : ((room?.facility && FACILITY_ART[room.facility]) ?? COMMS);
}

/** 장치: 멀쩡함 → 손상(그을음·연기) → 파괴. 맞는 동안 막대 옆에 세모 표지가 붙는다. 판정 반경은 DEVICE_RADIUS 그대로다 */
function drawDevice(ctx: CanvasRenderingContext2D, state: RunState, o: DefendObjectiveState, d: DefendDevice, time: number): void {
  const look = deviceArt(state.launch.defense, d);
  if (d.hp <= 0) {
    drawModel(ctx, look.lost, d.x, d.y, 0, 0, 1);
    drawSmoke(ctx, d.x, d.y - 8, time, 4, true);
    text(ctx, '파괴됨', d.x, d.y - 50, '#a5abb5', 16);
    return;
  }
  const f = d.hp / d.maxHp;
  drawModel(ctx, f > 0.5 ? look.whole : look.hurt, d.x, d.y, time, 1, 1);
  if (f <= 0.5) drawSmoke(ctx, d.x + 14, d.y - 26, time, f > 0.25 ? 2 : 4, f <= 0.25);
  if (d.act > o.act) return;
  const top = d.y - (d.key ? 66 : 62);
  drawMarkedBar(ctx, 'guard', d.x, top, 84, f, deviceColor(state, d));
  if (deviceColor(state, d) === DANGER) drawIcon(ctx, 'halt', d.x + 56, top + 3);
}

/** 방 이름, 장치와 침입 지점 (적보다 아래) */
export function drawDefendUnder(ctx: CanvasRenderingContext2D, state: RunState, o: DefendObjectiveState, time: number): void {
  const plan = state.launch.defense;
  // 화면에서 먼 것은 그리지 않는다. 글자는 매 프레임 그리면 비싸다 (여유 = 글자 폭 절반, 장치와 침입 지점의 그림과 연기)
  const { viewWidth, viewHeight } = state.balance.world;
  const inView = (x: number, y: number, m: number): boolean => Math.abs(x - state.player.x) < viewWidth / 2 + m && Math.abs(y - state.player.y) < viewHeight / 2 + m;
  if (plan) {
    for (const r of plan.rooms) if (inView((r.x0 + r.x1) / 2, r.y0 + 40, 220)) text(ctx, r.name, (r.x0 + r.x1) / 2, r.y0 + 40, 'rgba(255,255,255,0.22)', 28);
    for (const r of plan.sealed) if (inView((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 260)) text(ctx, `${r.name} · 격벽 폐쇄`, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 'rgba(255,255,255,0.18)', 26);
  }
  for (const b of o.breaches) if (inView(b.x, b.y, 220)) drawBreach(ctx, state, b, time);
  for (const d of o.devices) if (inView(d.x, d.y, 220)) drawDevice(ctx, state, o, d, time);
}

const MAP_W = 190;
const MAP_H = 120;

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
  return { x0, y0, k, mapH, w: MAP_W + 20, h: mapH + 24 + (o.devices.length + (state.garrison ? 1 : 0)) * 20 };
}

/** 구역 지도와 장치 상태 (화면 좌표). (left, top) = 왼쪽 위 모서리 (자리는 defensePanelPlace.ts), scale = 배율. 방이 하나면 그리지 않는다 */
export function drawDefensePanel(ctx: CanvasRenderingContext2D, state: RunState, o: DefendObjectiveState, left: number, top: number, scale: number): void {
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
  ctx.translate(left, top);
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
  state.garrison?.groups.forEach((g, i) => {
    ctx.fillStyle = GARRISON_COLORS[i % GARRISON_COLORS.length];
    for (const a of g.members) if (a.state === 'active') ctx.fillRect((a.x - x0) * k - 1, (a.y - y0) * k - 1, 2, 2);
  });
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
  if (state.garrison) drawGarrisonRow(ctx, state, MAP_W, mapH + 16 + o.devices.length * 20);
  ctx.restore();
}

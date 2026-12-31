// 소형 장비 효과의 그림 (결정 101, simulation/gear.ts). 상태를 읽기만 한다. 애니메이션은 시뮬레이션 시간이라 정지 중에는 멈춘다.
// - 바닥(drawGearUnder): 번식 억제제 구름, 전개 장갑판과 기술병의 방벽, 기관총병의 총 방패 (19 문서 2.3절)
// - 적 위(drawScanMarks): 위장 감지기에 걸린 적
// - 대원 위(drawGearOver): 개인 보호막, 수리 드론과 수리 빛
// - 들고 서는 방패는 shieldView.ts (위를 향하면 바닥 쪽, 아래를 향하면 대원 위), 추진 보조 장치의 꼬리는 여기
// 아군이 만든 것이므로 하늘색·연두·흰색을 쓰고, 위험 예고의 빨강은 쓰지 않는다. 그라데이션은 쓰지 않는다.
import { PIXEL } from '../content/visuals';
import type { BroodMist, Plate } from '../simulation/gear';
import type { GameEvent, RunState, Soldier } from '../simulation/state';
import { drawDisc } from './fx/bake';
import type { FxKit } from './fx/kit';
import { drawShieldsOver, drawShieldsUnder, shieldFx } from './shieldView';
import { visualSettings } from './visualSettings';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;

const COLORS = { mist: '#b9e08a', mistDark: '#5f8a4a', plate: '#8f9bab', plateLight: '#d5deea', plateDark: '#4a5462', shield: '127, 212, 255', scan: '#7ff0ff', drone: '#e6edf5', heal: '#7dffa0' } as const;

/** 끝나기 1초 전부터 깜박인다 */
const blinkOff = (left: number, at: number): boolean => left < 1 && Math.floor(at * 8) % 2 === 0;

function mist(ctx: CanvasRenderingContext2D, z: BroodMist, at: number): void {
  const fade = Math.min(1, z.left);
  ctx.globalAlpha = 0.24 * fade;
  drawDisc(ctx, COLORS.mistDark, z.x, z.y, z.radius);
  const t = visualSettings().reduceMotion ? 0 : at;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + t * 0.15;
    ctx.globalAlpha = 0.2 * fade;
    drawDisc(ctx, COLORS.mist, z.x + Math.cos(a) * z.radius * 0.6, z.y + Math.sin(a) * z.radius * 0.6, z.radius * 0.36);
  }
  // 가장자리 점선: 어디까지 듣는지
  ctx.globalAlpha = 0.75 * fade;
  ctx.fillStyle = COLORS.mist;
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    ctx.fillRect(snap(z.x + Math.cos(a) * z.radius), snap(z.y + Math.sin(a) * z.radius), PX * 2, PX);
  }
  ctx.globalAlpha = 1;
}

/** 판의 네 귀퉁이를 잇는 면. lift 만큼 위로 올린다 */
function slab(ctx: CanvasRenderingContext2D, p: Plate, half: number, thick: number, lift: number, color: string): void {
  const [ex, ey, nx, ny] = [p.ux * half, p.uy * half, -p.uy * thick, p.ux * thick];
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(p.x - ex - nx, p.y - ey - ny - lift);
  ctx.lineTo(p.x + ex - nx, p.y + ey - ny - lift);
  ctx.lineTo(p.x + ex + nx, p.y + ey + ny - lift);
  ctx.lineTo(p.x - ex + nx, p.y - ey + ny - lift);
  ctx.closePath();
  ctx.fill();
}

/** 판의 모양: 전개 장갑판, 기술병의 방벽(높고 두껍다), 들고 다니는 총 방패(낮고 얇다) */
const PLATE_LOOK = {
  plain: { height: 14, thick: 1, body: COLORS.plateDark, top: COLORS.plate, light: COLORS.plateLight, band: '' },
  wall: { height: 22, thick: 1.25, body: '#3d4450', top: '#8f9bab', light: '#d5deea', band: '#c79bff' },
  shield: { height: 18, thick: 0.45, body: '#5a6472', top: '#aeb8c6', light: '#eef3f8', band: '#d9c36a' },
} as const;

function plate(ctx: CanvasRenderingContext2D, state: RunState, p: Plate, at: number): void {
  const c = state.balance.gear.plate;
  const look = PLATE_LOOK[p.look ?? 'plain'];
  const half = (p.length ?? c.length) / 2;
  const thick = (c.width / 2) * look.thick;
  const top = look.height;
  ctx.globalAlpha = blinkOff(p.left, at) ? 0.45 : 1;
  slab(ctx, p, half + PX, thick + PX, 0, '#11161a');
  for (let h = PX; h < top; h += PX) slab(ctx, p, half, thick, h, look.body);
  if (look.band) {
    // 병과 색 띠: 방벽은 허리에, 총 방패는 위쪽에 두른다
    const at0 = p.look === 'wall' ? Math.round(top * 0.4) : top - PX * 3;
    for (let h = at0; h < at0 + PX * 2; h += PX) slab(ctx, p, half, thick, h, look.band);
  }
  slab(ctx, p, half + PX, thick + PX, top, '#11161a');
  slab(ctx, p, half, thick, top, p.flash > 0 ? '#ffffff' : look.top);
  slab(ctx, p, half, thick * 0.35, top + 1, look.light);
  ctx.fillStyle = '#11161a';
  if (p.look === 'shield') {
    // 총 방패: 가운데의 총안과 양 끝의 손잡이 못
    ctx.fillRect(snap(p.x) - PX * 2, snap(p.y) - top + PX * 3, PX * 4, PX * 2);
    for (const k of [-0.85, 0.85]) ctx.fillRect(snap(p.x + p.ux * half * k) - PX / 2, snap(p.y + p.uy * half * k) - top + PX * 2, PX, PX * 2);
  } else {
    // 이음매: 방벽은 길이에 맞춰 촘촘히
    const n = p.look === 'wall' ? Math.max(3, Math.round(half / 22)) : 3;
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0 : (i / (n - 1)) * 1.5 - 0.75;
      ctx.fillRect(snap(p.x + p.ux * half * k) - PX / 2, snap(p.y + p.uy * half * k) - top - PX * 2, PX, PX * 4);
    }
    if (p.look === 'wall') {
      // 방벽의 버팀다리: 양 끝에서 안쪽으로 뻗는다
      for (const k of [-0.9, 0.9]) {
        const [x, y] = [snap(p.x + p.ux * half * k), snap(p.y + p.uy * half * k)];
        ctx.fillRect(x - PX * 2, y - PX, PX * 4, PX * 3);
        ctx.fillStyle = '#8f9bab';
        ctx.fillRect(x - PX, y, PX * 2, PX);
        ctx.fillStyle = '#11161a';
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** 추진 보조 장치로 튀어 나간 뒤 지난 비율 (0~1). 나가는 중이 아니면 -1 */
function thrustK(state: RunState): number {
  const t = state.squadFx.thrust;
  return t ? 1 - Math.max(0, t.left) / state.balance.gear.thrust.sec : -1;
}

/** 표현 전용: 마지막으로 그린 대원 자리 (squadThrust 이벤트에는 분대 가운데만 있다) */
const spots: { x: number; y: number }[] = [];

/** 튀어 나가는 대원 뒤의 속도선 (바닥) */
function thrustTrail(ctx: CanvasRenderingContext2D, state: RunState, inView: InView): void {
  const t = state.squadFx.thrust!;
  const len = 34 + 70 * thrustK(state);
  const [nx, ny] = [-t.dirY, t.dirX];
  for (const s of state.squad) {
    if (s.state !== 'active' || !inView(s.x, s.y, 120)) continue;
    for (const [side, k, color, alpha] of [[-7, 0.62, '#7fd4ff', 0.55], [0, 1, '#ffffff', 0.8], [7, 0.78, '#7fd4ff', 0.55]] as const) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      // 끊어진 픽셀 줄: 멀수록 성기다
      for (let d = 12; d < len * k; d += PX * (d < 40 ? 2 : 4)) ctx.fillRect(snap(s.x + nx * side - t.dirX * d) - PX, snap(s.y + 6 + ny * side - t.dirY * d) - PX, PX * 2, PX * 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** 등의 분사 불꽃 (대원 위) */
function thrustFlame(ctx: CanvasRenderingContext2D, state: RunState, s: Soldier, at: number): void {
  const t = state.squadFx.thrust!;
  const big = visualSettings().reduceMotion || Math.floor(at * 30) % 2 === 0;
  const [x, y] = [s.x - t.dirX * (s.radius + 2), s.y - 4 - t.dirY * (s.radius + 2)];
  for (const [d, r, color] of [[big ? 10 : 7, PX * 1.5, '#7fd4ff'], [5, PX * 2, '#bfe6ff'], [0, PX * 2, '#ffffff']] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(snap(x - t.dirX * d) - r, snap(y - t.dirY * d) - r, r * 2, r * 2);
  }
}

export function drawGearUnder(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: InView): void {
  spots.length = 0;
  for (const s of state.squad) if (s.state === 'active') spots.push({ x: s.x, y: s.y });
  if (state.squadFx.thrust) thrustTrail(ctx, state, inView);
  drawShieldsUnder(ctx, state, at, inView);
  for (const z of state.squadFx.mists ?? []) if (inView(z.x, z.y, z.radius)) mist(ctx, z, at);
  for (const p of state.squadFx.plates ?? []) if (inView(p.x, p.y, p.length ?? state.balance.gear.plate.length)) plate(ctx, state, p, at);
}

/** 위장 감지기에 걸린 적: 무리는 머리 위 작은 화살표, 특별한 적은 네 귀퉁이 꺾쇠까지 */
export function drawScanMarks(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: InView): void {
  ctx.fillStyle = COLORS.scan;
  for (const e of state.enemies) {
    const left = e.fx?.scanLeft ?? 0;
    if (!e.alive || left <= 0 || blinkOff(left, at) || !inView(e.x, e.y, e.radius + 20)) continue;
    const y = snap(e.y - e.radius - 10);
    ctx.fillRect(snap(e.x) - PX * 1.5, y, PX * 3, PX);
    ctx.fillRect(snap(e.x) - PX / 2, y + PX, PX, PX);
    if (e.horde || (e.kind !== 'boss' && !e.role && !e.ranged && e.variant !== 'elite' && !e.commander && e.captureHp <= 0)) continue;
    const d = e.radius + 5;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const [cx, cy] = [snap(e.x + sx * d), snap(e.y + sy * d)];
      ctx.fillRect(sx < 0 ? cx : cx - PX * 2, cy, PX * 3, PX);
      ctx.fillRect(cx, sy < 0 ? cy : cy - PX * 2, PX, PX * 3);
    }
  }
}

/** 개인 보호막: 준비됐으면 몸을 감싼 육각 테, 다시 차는 동안은 차오르는 만큼만 */
function bubble(ctx: CanvasRenderingContext2D, state: RunState, s: Soldier): void {
  const k = 1 - s.gear!.shieldLeft! / state.balance.gear.shieldSec;
  const R = s.radius + 11;
  const ready = k >= 1;
  ctx.fillStyle = `rgba(${COLORS.shield}, ${ready ? 0.85 : 0.35})`;
  const n = 30;
  for (let i = 0; i < Math.floor(n * k); i++) {
    const side = Math.floor(i / 5);
    const t = (i % 5) / 5;
    const a0 = (side / 6) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((side + 1) / 6) * Math.PI * 2 - Math.PI / 2;
    ctx.fillRect(snap(s.x + (Math.cos(a0) * (1 - t) + Math.cos(a1) * t) * R), snap(s.y - 4 + (Math.sin(a0) * (1 - t) + Math.sin(a1) * t) * R), PX, PX);
  }
}

/** 수리 드론의 자리: 주인 머리 위를 천천히 돈다 */
export function dronePoint(s: { x: number; y: number; index: number }, at: number): { x: number; y: number } {
  const a = at * 1.6 + s.index * 1.7;
  return { x: s.x + Math.cos(a) * 26, y: s.y - 34 + Math.sin(a) * 9 };
}

function drone(ctx: CanvasRenderingContext2D, state: RunState, s: Soldier, at: number): void {
  const g = s.gear!.drone!;
  const p = dronePoint(s, visualSettings().reduceMotion ? 0 : at);
  const t = state.squad[g.target];
  if (g.beamLeft > 0 && t) {
    ctx.globalAlpha = Math.min(1, g.beamLeft * 2);
    ctx.strokeStyle = COLORS.heal;
    ctx.lineWidth = PX * 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(t.x, t.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const [x, y] = [snap(p.x), snap(p.y)];
  ctx.fillStyle = '#11161a';
  ctx.fillRect(x - PX * 4, y - PX * 2, PX * 8, PX * 5);
  ctx.fillStyle = COLORS.drone;
  ctx.fillRect(x - PX * 3, y - PX, PX * 6, PX * 3);
  ctx.fillStyle = g.beamLeft > 0 ? '#ffffff' : COLORS.heal; // 초록 십자
  ctx.fillRect(x - PX / 2, y - PX, PX, PX * 3);
  ctx.fillRect(x - PX * 1.5, y, PX * 3, PX);
  // 도는 날개
  ctx.fillStyle = COLORS.plate;
  const w = Math.floor(at * 16) % 2 === 0 ? PX * 4 : PX * 2;
  ctx.fillRect(x - PX * 4 - w / 2 + PX, y - PX * 3, w, PX);
  ctx.fillRect(x + PX * 3 - w / 2 + PX, y - PX * 3, w, PX);
}

export function drawGearOver(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: InView): void {
  for (const s of state.squad) {
    if (!s.gear || s.state !== 'active' || !inView(s.x, s.y, 60)) continue;
    if (s.gear.shieldLeft !== undefined) bubble(ctx, state, s);
    if (s.gear.drone) drone(ctx, state, s, at);
  }
  if (state.squadFx.thrust) for (const s of state.squad) if (s.state === 'active' && inView(s.x, s.y, 60)) thrustFlame(ctx, state, s, at);
  drawShieldsOver(ctx, state, at, inView);
}

/** 분대가 튀어 나가는 순간: 대원마다 뒤로 뿜는 불꽃, 발밑 먼지 */
function thrustBurst(kit: FxKit, dirX: number, dirY: number, n: number): void {
  const back = Math.atan2(-dirY, -dirX);
  for (const p of spots) kit.burst(p.x - dirX * 10, p.y, { n, colors: ['#ffffff', '#bfe6ff', '#7fd4ff'], speed: [160, 380], life: [0.14, 0.32], size: [4, 3, 2], angle: back, spread: 0.7, streak: 3 });
}

/** 이벤트 → 한순간의 효과 (combatFx.ts 가 부른다) */
export function gearFx(kit: FxKit, ev: GameEvent): void {
  if (shieldFx(kit, ev)) return;
  switch (ev.type) {
    case 'squadThrust': {
      const calm = visualSettings().reduceMotion;
      kit.ring(ev.x, ev.y, 95, 0.35, COLORS.shield, 6);
      thrustBurst(kit, ev.dirX, ev.dirY, 5);
      for (const k of [-1, 0, 1]) kit.smoke(ev.x - ev.dirY * k * 30, ev.y + ev.dirX * k * 30 + 8, 22, 0.5, '#cfd6dd', 0.3, -ev.dirX * 90, -ev.dirY * 90);
      // 나가는 동안 꼬리가 이어진다
      if (!calm) for (const t of [0.09, 0.18, 0.27]) kit.later(t, () => thrustBurst(kit, ev.dirX, ev.dirY, 2));
      break;
    }
    case 'gearBlocked':
      if (ev.itemId === 'personal_shield') {
        kit.ring(ev.x, ev.y, 62, 0.35, COLORS.shield, 7);
        kit.burst(ev.x, ev.y, { n: 14, colors: ['#7fd4ff', '#ffffff'], speed: [90, 230], life: [0.25, 0.5], size: [4, 2], important: true });
      } else {
        const big = ev.itemId === 'impact_plate';
        kit.ring(ev.x, ev.y, big ? 90 : 46, 0.3, '213, 222, 234', big ? 9 : 5);
        kit.burst(ev.x, ev.y, { n: big ? 12 : 7, colors: ['#d5deea', '#ffd9a0'], speed: [80, 220], life: [0.15, 0.35], size: [3, 2], important: true });
      }
      break;
    case 'gearReady':
      kit.ring(ev.x, ev.y, 34, 0.3, COLORS.shield, 4);
      break;
    case 'scanPulse':
      kit.ring(ev.x, ev.y, ev.radius, 0.55, '127, 240, 255', 6);
      kit.later(0.12, () => kit.ring(ev.x, ev.y, ev.radius * 0.7, 0.45, '127, 240, 255', 3));
      break;
    case 'mistDeployed':
      kit.ring(ev.x, ev.y, ev.radius, 0.4, '185, 224, 138', 6);
      for (let k = 0; k < 6; k++) kit.smoke(ev.x, ev.y, ev.radius * 0.3, 0.6, COLORS.mist, 0.35, Math.cos((k / 3) * Math.PI) * ev.radius, Math.sin((k / 3) * Math.PI) * ev.radius);
      break;
    case 'plateDeployed':
      kit.ring(ev.x, ev.y, 60, 0.25, '213, 222, 234', 5);
      break;
    case 'plateBroken':
      kit.burst(ev.x, ev.y, { n: 18, colors: ['#8f9bab', '#d5deea', '#4a5462'], speed: [90, 280], life: [0.3, 0.6], size: [6, 3], important: true });
      break;
  }
}

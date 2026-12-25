// 전장의 기갑병 그리기: 상태 → 자세·방향을 고르고 시트에서 한 칸을 그린다. 상태를 바꾸지 않는다.
// 짧은 동작(주먹·발사·내려치기·일어서기)은 이벤트에서 시작하고 시뮬레이션 시간으로 흐른다(일시정지 중 정지).
import { PIXEL } from '../../content/visuals';
import { chooseRow } from '../aliens/choose';
import { drawMuzzleFx } from '../fx/weaponFx';
import { visualSettings } from '../visualSettings';
import { MECH_CELL, MECH_DIRS, mechCol, mechPoint, type MechLook, type MechPoseName } from './mechBody';
import { drawMechCell, type MechTone } from './mechSheets';

const PX = PIXEL.wuPerPx;
const SIZE = MECH_CELL * PX;
const snap = (v: number): number => Math.round(v / PX) * PX;
/** 머리 꼭대기의 높이 (중심에서 위로, 월드 단위). 분대장 표식·교란 고리를 이 위에 올린다 */
export const MECH_HEAD = 60;
/** 머리 위 표시(말풍선·탄약 표지)를 올릴 높이: 보병은 몸 반지름, 기갑병은 머리 꼭대기 */
export const headRise = (s: { radius: number; mech?: MechDraw }): number => (s.mech ? MECH_HEAD - 6 : s.radius);
/** 발밑 막대까지의 거리: 기갑병은 발이 더 아래에 있다 */
export const barDrop = (s: { radius: number; mech?: MechDraw }): number => (s.mech ? 34 : s.radius + 6);
/** 걷기: 초당 반복 수 (한 번에 두 걸음) */
export const MECH_WALK_RATE = 1.15;
const WALK_RATE = MECH_WALK_RATE;

/** 렌더러가 넘기는 기갑병 표시 상태 (SoldierDrawState.mech) */
export interface MechDraw {
  look: MechLook;
  /** 돌진 주먹으로 나가는 방향 */
  dash: { x: number; y: number } | null;
  /** 화염 방사 방향 */
  flame: { x: number; y: number } | null;
  /** 대원 빼내기·수리 진행 0~1 */
  hatch: number;
  repair: number;
}

type ActKind = 'punch' | 'launch' | 'slam' | 'raise';
const ACT_TIME: Readonly<Record<ActKind, number>> = { punch: 0.3, launch: 0.45, slam: 0.6, raise: 0.8 };
/** 내려치기: 팔을 들고 있는 시간(초). 땅의 금과 먼지는 이 뒤에 나온다 (mechMoves.ts) */
export const SLAM_WINDUP = 0.12;
const acts = new Map<string, { kind: ActKind; t0: number }>();
const rows = new Map<string, number>();
let lastTime = -1;

/** 능력이 발동했다: 그 대원의 동작을 시작한다 */
export function noteMechAct(id: string, kind: ActKind): void {
  acts.set(id, { kind, t0: -1 });
}

function actOf(id: string, time: number): { kind: ActKind; k: number } | null {
  if (time < lastTime) {
    // 새 런: 시간이 되감겼다
    acts.clear();
    rows.clear();
    stances.clear();
  }
  lastTime = time;
  const a = acts.get(id);
  if (!a) return null;
  if (a.t0 < 0) a.t0 = time;
  const k = (time - a.t0) / ACT_TIME[a.kind];
  if (k < 1) return { kind: a.kind, k };
  acts.delete(id);
  return null;
}

export interface MechSubject {
  id: string;
  x: number;
  y: number;
  faceX: number;
  faceY: number;
  aimX?: number;
  aimY?: number;
  moving: boolean;
  firing: boolean;
  hitFlash: boolean;
  spin?: number;
  act?: { kind: string; k: number } | null;
  mech?: MechDraw;
}

/** 지금 자세 [이름, 몇 번째 장] (순수 함수) */
export function mechPoseOf(s: Pick<MechSubject, 'moving' | 'firing' | 'act' | 'mech'>, act: { kind: ActKind; k: number } | null, time: number): [MechPoseName, number] {
  if (act?.kind === 'raise') return ['raise', act.k < 0.5 ? 0 : 1];
  if (s.mech?.dash || act?.kind === 'punch') return ['punch', s.mech?.dash && act?.kind !== 'punch' ? 0 : 1];
  if (act?.kind === 'slam') return ['slam', act.k < SLAM_WINDUP / ACT_TIME.slam ? 0 : 1];
  if (act?.kind === 'launch') return ['launch', 0];
  if (s.mech?.flame) return ['flame', 0];
  if (s.act?.kind === 'hit') return ['hurt', 0];
  if (s.moving) return ['walk', Math.floor(time * WALK_RATE * 6) % 6];
  if (s.firing) return ['fire', Math.floor(time * 20) % 2];
  return ['idle', 0];
}

/** 서 있는 기갑병 */
export function drawMech(ctx: CanvasRenderingContext2D, s: MechSubject, time: number): void {
  const m = s.mech!;
  const act = actOf(s.id, time);
  const [name, i] = mechPoseOf(s, act, time);
  const to = m.dash ?? m.flame ?? { x: s.aimX ?? s.faceX, y: s.aimY ?? s.faceY };
  const angle = Math.atan2(to.y, to.x);
  const dir = chooseRow(angle, rows.get(s.id) ?? -1);
  rows.set(s.id, dir);
  const calm = visualSettings().reduceMotion;
  const breath = name === 'idle' && !calm && Math.sin(time * 2.2) > 0.3 ? -PX : 0;
  // 발이 땅에 닿는 장(여섯 장 가운데 둘)에서 몸이 한 칸 내려앉는다: 걸음의 무게
  const stomp = name === 'walk' && !calm && i % 3 === 0 ? PX : 0;
  // 내리친 직후 두 장은 몸이 땅으로 더 눌린다
  const sink = act?.kind === 'slam' && name === 'slam' && i === 1 && act.k < 0.45 ? PX : 0;
  const x = snap(s.x);
  const y = snap(s.y) + breath + stomp + sink;
  stances.set(s.id, { dir, plain: name === 'idle' || name === 'walk' || name === 'fire', dy: y - snap(s.y) });
  drawMechCell(ctx, m.look, s.hitFlash ? 'flash' : 'normal', mechCol(name, i), dir, x, y, SIZE, time);
  if (s.firing && (name === 'fire' || name === 'walk' || name === 'idle')) {
    const [mx, my] = mechPoint('muzzle', dir);
    drawCannonFlash(ctx, m.look.tier, x + mx * PX, y + my * PX, angle, time);
    drawMuzzleFx(ctx, 'mg', m.look.tier, x + mx * PX, y + my * PX, angle, Math.max(0.6, s.spin ?? 0), time);
  }
}

const stances = new Map<string, { dir: number; plain: boolean; dy: number }>();
/** 마지막으로 그린 몸의 방향(시트 줄)과, 어깨가 제자리에 있는 자세인지 (어깨 등·분사 불꽃을 몸에 맞춰 얹을 때 쓴다) */
export function mechStanceOf(id: string): { dir: number; plain: boolean; dy: number } | undefined {
  return stances.get(id);
}

/** 기관포 불빛 (무기 단계) */
const CANNON_FLASH: Readonly<Record<string, readonly [string, string]>> = { conventional: ['#ff9a3a', '#fff6d0'], laser: ['#ff4a3c', '#ffe0d8'], pulse: ['#5fd3ff', '#f2fdff'] };

/** 기관포의 굵은 총구 불꽃: 앞으로 길게 뻗는 쐐기와 양옆으로 갈라진 짧은 날개. 소총의 작은 섬광과 크기부터 다르다 */
function drawCannonFlash(ctx: CanvasRenderingContext2D, tier: string, x: number, y: number, angle: number, time: number): void {
  const [outer, core] = CANNON_FLASH[tier] ?? CANNON_FLASH.conventional;
  const big = Math.floor(time * 30) % 2 === 0;
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const len = big ? 11 : 7;
  for (const [color, grow] of [[outer, 1], [core, 0]] as const) {
    ctx.fillStyle = color;
    for (let j = 0; j < len - grow * 3; j++) {
      // 쐐기: 총구에서 넓고 끝으로 갈수록 좁아진다
      const w = Math.max(1, Math.round((3 + grow) * (1 - j / len)));
      ctx.fillRect(snap(x + c * j * PX) - w * PX, snap(y + sn * j * PX) - w * PX, w * 2 * PX, w * 2 * PX);
    }
    if (!big) continue;
    for (const side of [-1, 1]) {
      const a = angle + side * 1.05;
      for (let j = 1; j < 5 - grow * 2; j++) ctx.fillRect(snap(x + Math.cos(a) * j * PX) - PX, snap(y + Math.sin(a) * j * PX) - PX, PX * 2, PX * 2);
    }
  }
}

/** 기지 화면의 서 있는 모습: 오른쪽 앞을 본다. 전투의 동작·방향 기록은 건드리지 않는다 */
export function drawMechFigure(ctx: CanvasRenderingContext2D, look: MechLook, x: number, y: number): void {
  drawMechCell(ctx, look, 'normal', mechCol('idle'), 1, x, y, SIZE, -performance.now());
}

/** 주저앉은 기갑병. wreck = 버려진 슈트 (불이 모두 꺼진 잿빛) */
export function drawMechDown(ctx: CanvasRenderingContext2D, s: Pick<MechSubject, 'id' | 'x' | 'y' | 'hitFlash'>, look: MechLook, time: number, wreck: boolean, alpha = 1): void {
  let dir = rows.get(s.id) ?? 1;
  // 등을 보이고 쓰러지면 알아보기 어렵다: 앞쪽 다섯 방향으로 돌린다
  if (dir > 4) dir = dir === 6 ? 2 : MECH_DIRS - dir;
  const tone: MechTone = wreck ? 'wreck' : s.hitFlash ? 'flash' : 'normal';
  ctx.globalAlpha = alpha;
  drawMechCell(ctx, look, tone, mechCol('down'), dir, snap(s.x), snap(s.y), SIZE, time);
  ctx.globalAlpha = 1;
  if (visualSettings().reduceMotion) return;
  // 가늘게 오르는 연기와 이따금 튀는 불꽃
  for (let i = 0; i < 4; i++) {
    const k = (time * 0.45 + i / 4) % 1;
    ctx.fillStyle = `rgba(96, 100, 106, ${(wreck ? 0.3 : 0.5) * (1 - k)})`;
    const w = PX * (2 + Math.floor(k * 3));
    ctx.fillRect(snap(s.x - 8 + Math.sin(time + i * 2) * 5) - w / 2, snap(s.y - 16 - k * 34), w, w);
  }
  if (!wreck && Math.floor(time * 7) % 5 < 2) {
    ctx.fillStyle = '#e2f2ff';
    const f = Math.floor(time * 14) % 3;
    ctx.fillRect(snap(s.x + 10 + f * 4), snap(s.y - 10 - f * 3), PX, PX);
    ctx.fillRect(snap(s.x + 6 - f * 2), snap(s.y - 6 + f * 2), PX, PX);
  }
}

/** 수리(파랑, 렌치)·빼내기(노랑, 위 화살표) 진행 막대 */
export function drawMechWork(ctx: CanvasRenderingContext2D, x: number, y: number, m: MechDraw): void {
  const repair = m.repair > 0;
  const k = repair ? m.repair : m.hatch;
  if (k <= 0) return;
  const w = 36;
  const x0 = snap(x - w / 2) + PX * 3;
  const y0 = snap(y + 38);
  ctx.fillStyle = '#07070c';
  ctx.fillRect(x0 - PX * 7, y0 - PX * 2, w + PX * 8, PX * 6);
  ctx.fillStyle = '#26323e';
  ctx.fillRect(x0, y0, w, PX * 2);
  ctx.fillStyle = repair ? '#5aa8ff' : '#ffd166';
  ctx.fillRect(x0, y0, snap(w * Math.min(1, k)), PX * 2);
  const i = x0 - PX * 6;
  if (repair) {
    for (const [a, b] of [[0, 0], [3, 0], [0, 1], [3, 1], [1, 2], [2, 2], [1, 3], [2, 3]] as const) ctx.fillRect(i + a * PX, y0 + (b - 1) * PX, PX, PX);
  } else {
    ctx.fillRect(i + PX, y0 - PX, PX * 2, PX * 4);
    ctx.fillRect(i, y0, PX * 4, PX);
  }
}

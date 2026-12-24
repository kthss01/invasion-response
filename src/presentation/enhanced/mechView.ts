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
export const MECH_HEAD = 52;
/** 머리 위 표시(말풍선·탄약 표지)를 올릴 높이: 보병은 몸 반지름, 기갑병은 머리 꼭대기 */
export const headRise = (s: { radius: number; mech?: MechDraw }): number => (s.mech ? MECH_HEAD - 6 : s.radius);
/** 발밑 막대까지의 거리: 기갑병은 발이 더 아래에 있다 */
export const barDrop = (s: { radius: number; mech?: MechDraw }): number => (s.mech ? 30 : s.radius + 6);
/** 걷기: 초당 반복 수 */
const WALK_RATE = 1.15;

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
const ACT_TIME: Readonly<Record<ActKind, number>> = { punch: 0.3, launch: 0.45, slam: 0.5, raise: 0.8 };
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
  if (act?.kind === 'slam') return ['slam', act.k < 0.3 ? 0 : 1];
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
  const x = snap(s.x);
  const y = snap(s.y) + breath;
  drawMechCell(ctx, m.look, s.hitFlash ? 'flash' : 'normal', mechCol(name, i), dir, x, y, SIZE, time);
  // 발을 디딜 때마다 발밑에 흙먼지
  if (name === 'walk' && !calm) {
    const k = (time * WALK_RATE * 2) % 1;
    if (k < 0.4) {
      const side = Math.floor(time * WALK_RATE * 2) % 2 ? 1 : -1;
      ctx.fillStyle = `rgba(150, 146, 136, ${0.5 * (1 - k / 0.4)})`;
      for (const e of [-1, 1]) ctx.fillRect(snap(x + side * 10 + e * (8 + k * 16)) - PX, y + 24 - snap(k * 6), PX * 3, PX * 2);
    }
  }
  if (s.firing && (name === 'fire' || name === 'walk' || name === 'idle')) {
    const [mx, my] = mechPoint('muzzle', dir);
    drawMuzzleFx(ctx, 'mg', m.look.tier, x + mx * PX, y + my * PX, angle, Math.max(0.6, s.spin ?? 0), time);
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
  const y0 = snap(y + 34);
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

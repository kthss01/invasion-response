// 지하 칸 그림: 시설 방 내부(사람·기계), 빈 굴, 굴착·공사 현장, 굴착 가능한 암반, 지열 분출, 승강 통로.
// 모든 좌표는 칸 원점 기준 픽셀 단위(45 × 33)다. 그림체: 굵은 외곽선, 큰 머리 인원, 왼쪽 위에서 오는 빛.
// 원작 화면·아트는 모사하지 않는다. 연구·제작 연출은 활동 상태(BaseActivity)가 있을 때만 움직인다.
import { SHAFT_COL, facilityDef, type FacilityId } from '../../content/facilities';
import type { BaseActivity, CellStatus } from './model';
import { CELL_H, CELL_W, FLOOR_Y, LAMP, LAMP_DIM, OUTLINE, type Pen, TOKEN, hash, hash01, label, step, wave } from './pixel';

const W = CELL_W;
const H = CELL_H;
const FY = FLOOR_Y;

export interface RoomPalette {
  wall: string;
  lower: string;
  floor: string;
  accent: string;
}

export const PALETTE: Record<FacilityId, RoomPalette> = {
  lift: { wall: '#1a2329', lower: '#141c21', floor: '#11181c', accent: TOKEN.action },
  lab: { wall: '#1d3a4c', lower: '#163040', floor: '#c8d4da', accent: '#7fd4ff' },
  workshop: { wall: '#3b3020', lower: '#2f2618', floor: '#4a4236', accent: TOKEN.action },
  uplink: { wall: '#17342c', lower: '#122a23', floor: '#223630', accent: TOKEN.safe },
  'uplink-large': { wall: '#143a31', lower: '#0f2e27', floor: '#203a33', accent: TOKEN.safe },
  power: { wall: '#34311d', lower: '#2a2716', floor: '#3a3a30', accent: TOKEN.caution },
  'power-thermal': { wall: '#3d2418', lower: '#311c12', floor: '#3a2e28', accent: '#ff8a3d' },
  'power-crystal': { wall: '#2c1f42', lower: '#231835', floor: '#2e2a3a', accent: TOKEN.tech },
  'officer-school': { wall: '#2b3522', lower: '#222a1a', floor: '#5a4630', accent: '#a6ff4d' },
  foundry: { wall: '#3d211a', lower: '#301912', floor: '#3a302c', accent: '#ff7a4a' },
  containment: { wall: '#16303a', lower: '#11262e', floor: '#263238', accent: TOKEN.ally },
  'psi-lab': { wall: '#2b1c40', lower: '#221532', floor: '#2c2838', accent: '#c58bff' },
  'gene-lab': { wall: '#16382c', lower: '#112c23', floor: '#b9cfc4', accent: '#6dffb0' },
  'mech-lab': { wall: '#2c3238', lower: '#22272c', floor: '#3f454a', accent: '#ffb14a' },
  'signal-decoder': { wall: '#19223f', lower: '#131a33', floor: '#252a3a', accent: TOKEN.ally },
  'gate-chamber': { wall: '#3a1622', lower: '#2e111b', floor: '#2e2428', accent: TOKEN.risk },
};

// ─── 사람 ───

const SKINS = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69', '#ffdbac'];
const HAIRS = ['#2a1a10', '#6b4423', '#14110f', '#a0522d', '#d8c078', '#8a8a8a'];

export type Pose = 'stand' | 'walk' | 'sit' | 'work' | 'point';

/** 손상된 방은 사람이 대피해 비어 있다: 내부를 그리는 동안 인원을 숨긴다 */
let crewHidden = false;

export interface PersonStyle {
  suit: string;
  pants?: string;
  /** 머리 장식: 안전모·헤드셋·용접 가면·모자 */
  hat?: 'helmet' | 'headset' | 'mask' | 'cap' | 'none';
  hatColor?: string;
  /** 가운 (연구원) */
  coat?: boolean;
}

/**
 * 큰 머리 인원 (높이 14). x 는 몸 왼쪽, fy 는 발바닥 y. facing 1 = 오른쪽.
 * seed 로 피부·머리색과 숨쉬기 위상을 정한다. 서 있을 때도 숨 쉬듯 1픽셀 오르내린다.
 */
export function person(p: Pen, x: number, fy: number, pose: Pose, facing: 1 | -1, style: PersonStyle, t: number, seed: number, busy = true): void {
  if (crewHidden) return;
  const skin = SKINS[seed % SKINS.length];
  const hair = HAIRS[(seed >>> 3) % HAIRS.length];
  const ph = hash01(seed, 1) * 6.28;
  const breathe = Math.sin(t * 1.9 + ph) > 0.55 ? 1 : 0;
  const sit = pose === 'sit';
  const walkFrame = pose === 'walk' ? step(t, 6, 2, ph) : 0;
  const by = sit ? 2 : 0; // 앉으면 몸이 내려간다
  const top = fy - 14 + by + breathe;
  const pants = style.pants ?? '#2b3440';
  const front = facing > 0 ? x + 3 : x;
  const back = facing > 0 ? x : x + 3;

  // 다리
  if (sit) {
    // 허벅지는 앞으로, 정강이는 아래로
    p.px(x - 1, fy - 5, 6, 3, OUTLINE);
    p.px(facing > 0 ? x : x - 2, fy - 4, 6, 1, pants);
    const shin = facing > 0 ? x + 4 : x - 2;
    p.px(shin - 1, fy - 4, 3, 4, OUTLINE);
    p.px(shin, fy - 3, 1, 3, pants);
  } else {
    p.px(x - 1, fy - 4, 6, 4, OUTLINE);
    const l1 = walkFrame === 1 ? 1 : 0;
    p.px(x + l1, fy - 4, 1, 4, pants);
    p.px(x + 3 - l1, fy - 4, 1, 4, pants);
    p.px(x + 1, fy - 4, 2, 1, pants);
  }
  // 몸통
  const bodyTop = top + 6;
  const bodyH = fy - 4 + (sit ? -1 : 0) - bodyTop;
  p.px(x - 1, bodyTop - 1, 6, bodyH + 2, OUTLINE);
  p.px(x, bodyTop, 4, bodyH, style.coat ? '#e3ecef' : style.suit);
  if (style.coat) {
    p.px(x + 1, bodyTop, 2, 2, style.suit); // 가운 안 옷깃
    p.px(x, bodyTop + bodyH, 4, 1, '#e3ecef');
  } else p.px(x, bodyTop + bodyH - 1, 4, 1, '#00000040'); // 허리띠
  // 팔: 일하는 중이면 앞으로 뻗어 움직인다
  const armCol = style.coat ? '#c7d3d8' : shade(style.suit);
  if (pose === 'work') {
    const f = busy ? step(t, 5, 2, ph) : 0;
    p.px(front + facing, bodyTop + 1 + f, 2, 1, OUTLINE);
    p.px(front + (facing > 0 ? 1 : -1), bodyTop + 1 + f, 1, 1, armCol);
    p.px(front + facing * 2, bodyTop + 1 + f, 1, 1, skin);
  } else if (pose === 'point') {
    p.px(front + (facing > 0 ? 1 : -2), bodyTop - 2, 2, 1, OUTLINE);
    p.px(front + (facing > 0 ? 1 : -1), bodyTop - 1, 1, 2, armCol);
    p.px(front + (facing > 0 ? 2 : -2), bodyTop - 2, 1, 1, skin);
  } else {
    p.px(front, bodyTop + 1, 1, 3, armCol);
    p.px(front, bodyTop + 3, 1, 1, skin);
  }
  // 머리 (큰 머리)
  p.px(x - 1, top - 1, 6, 7, OUTLINE);
  p.px(x, top, 4, 5, skin);
  p.px(x, top, 4, 1, hair);
  p.px(back, top + 1, 1, 2, hair);
  p.px(front, top + 2, 1, 1, OUTLINE); // 눈
  p.px(x + 1, top + 4, 2, 1, '#00000022'); // 턱 그늘
  const hat = style.hat ?? 'none';
  const hc = style.hatColor ?? '#ffd166';
  if (hat === 'helmet') {
    p.px(x - 1, top - 2, 6, 2, OUTLINE);
    p.px(x, top - 1, 4, 1, hc);
    p.px(front + (facing > 0 ? 1 : -1), top, 1, 1, hc); // 챙
  } else if (hat === 'cap') {
    p.px(x, top - 1, 4, 1, hc);
    p.px(front + facing, top, 1, 1, hc);
  } else if (hat === 'headset') {
    p.px(back, top + 2, 1, 2, '#1b1f22');
    p.px(x, top - 1, 4, 1, '#1b1f22');
    p.px(front, top + 3, 1, 1, TOKEN.safe);
  } else if (hat === 'mask') {
    p.px(front - (facing > 0 ? 1 : 0), top + 1, 2, 3, '#2d3336');
    p.px(front - (facing > 0 ? 1 : 0), top + 2, 2, 1, '#7fe0ff');
  }
}

function shade(color: string): string {
  // #rrggbb → 20% 어둡게
  const n = parseInt(color.slice(1, 7), 16);
  const r = Math.round(((n >> 16) & 255) * 0.78);
  const g = Math.round(((n >> 8) & 255) * 0.78);
  const b = Math.round((n & 255) * 0.78);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const SCIENTIST: PersonStyle = { suit: '#3a6a8a', coat: true, pants: '#33414f' };
const ENGINEER: PersonStyle = { suit: '#c8742c', pants: '#5a3a1c', hat: 'helmet', hatColor: '#ffd166' };
const WELDER: PersonStyle = { suit: '#b0662a', pants: '#5a3a1c', hat: 'mask' };
const OPERATOR: PersonStyle = { suit: '#3d5a4a', pants: '#24302a', hat: 'headset' };
const SOLDIER: PersonStyle = { suit: '#4d5c3a', pants: '#333d27', hat: 'cap', hatColor: '#3c4a2c' };
const OFFICER: PersonStyle = { suit: '#2e3e57', pants: '#202a3a', hat: 'cap', hatColor: '#1c2638' };

/** 방 안을 천천히 오가는 사람: 걸음과 멈춤을 반복한다 */
function wanderer(p: Pen, x0: number, x1: number, style: PersonStyle, t: number, seed: number): void {
  const period = 9 + (seed % 5);
  const ph = hash01(seed, 7) * period;
  const k = ((t + ph) % period) / period; // 0~1
  // 0~0.35 오른쪽 걷기, 0.35~0.5 멈춤, 0.5~0.85 왼쪽 걷기, 0.85~1 멈춤
  let pos: number;
  let pose: Pose = 'walk';
  let facing: 1 | -1 = 1;
  if (k < 0.35) pos = k / 0.35;
  else if (k < 0.5) {
    pos = 1;
    pose = 'stand';
  } else if (k < 0.85) {
    pos = 1 - (k - 0.5) / 0.35;
    facing = -1;
  } else {
    pos = 0;
    pose = 'stand';
    facing = -1;
  }
  person(p, Math.round(x0 + (x1 - x0) * pos), FY, pose, facing, style, t, seed);
}

// ─── 방 틀 ───

/** 방 틀: 굵은 외곽선, 둥근 모서리, 벽 판넬, 아랫벽, 천장등과 빛 원뿔, 바닥. level 0 = 꺼짐, 1 = 켜짐 */
export function roomShell(p: Pen, pal: RoomPalette, level: number): void {
  p.px(0, 0, W, H, OUTLINE);
  p.px(1, 1, W - 2, H - 2, pal.wall);
  // 벽 판넬 이음새
  for (let x = 11; x < W - 2; x += 11) {
    p.px(x, 3, 1, FY - 9, '#00000030');
    p.px(x + 1, 3, 1, FY - 9, '#ffffff0c');
  }
  // 아랫벽 (허리 판)
  p.px(1, FY - 7, W - 2, 7, pal.lower);
  p.px(1, FY - 7, W - 2, 1, '#ffffff14');
  // 천장
  p.px(1, 1, W - 2, 2, '#0b0f13');
  // 바닥
  p.px(1, FY, W - 2, H - 1 - FY, pal.floor);
  p.px(1, FY, W - 2, 1, '#ffffff22');
  p.px(1, FY + 1, W - 2, H - 2 - FY, '#00000038');
  for (let x = 3; x < W - 2; x += 4) p.px(x, FY + 2, 2, 1, '#00000030');
  // 왼쪽 위에서 오는 빛: 왼쪽·위 안쪽 가장자리를 밝게, 오른쪽 아래를 어둡게
  p.px(1, 3, 1, FY - 3, '#ffffff16');
  p.px(W - 2, 3, 1, FY - 3, '#0000003a');
  // 둥근 모서리
  p.px(1, 1, 1, 1, OUTLINE);
  p.px(W - 2, 1, 1, 1, OUTLINE);
  p.px(1, H - 2, 1, 1, OUTLINE);
  p.px(W - 2, H - 2, 1, 1, OUTLINE);
  // 천장등 2개
  for (const lx of [10, 32]) {
    p.px(lx - 1, 2, 6, 1, '#2a3238');
    p.px(lx, 3, 4, 1, level > 0 ? LAMP : LAMP_DIM);
  }
  if (level > 0) {
    // 빛 원뿔 (아래로 넓어지는 반투명 사다리꼴)
    for (const lx of [10, 32]) {
      for (let y = 4; y < FY; y++) {
        const spread = Math.floor((y - 4) / 3);
        p.alpha(lx - spread, y, 4 + spread * 2, 1, LAMP, 0.05 * level);
      }
      p.alpha(lx - 6, FY, 16, 1, LAMP, 0.25 * level);
    }
  }
}

/** 조명을 낮춘 대기 상태 덮개 */
function dim(p: Pen, a: number): void {
  p.alpha(1, 3, W - 2, H - 4, '#02060a', a);
}

// ─── 시설 내부 ───

export interface RoomContext {
  t: number;
  seed: number;
  activity: BaseActivity | undefined;
  /** 이 칸이 지열 칸인가 */
  thermal: boolean;
}

/** 이 방의 일이 지금 진행 중인가 (연출이 움직이는가) */
export function roomBusy(id: FacilityId, a: BaseActivity | undefined): boolean {
  switch (id) {
    case 'lab':
      return !!a?.research;
    case 'psi-lab':
      return !!a?.research || !!a?.enhancing?.includes('psi');
    case 'gene-lab':
      return !!a?.enhancing?.includes('gene');
    case 'mech-lab':
      return !!a?.enhancing?.includes('mech');
    case 'workshop':
      return !!a?.engineering;
    case 'foundry':
      return !!(a?.foundry ?? a?.engineering);
    case 'containment':
      return (a?.captives ?? 0) > 0;
    default:
      return true; // 발전·관제·해독·관문·훈련은 늘 돌아간다
  }
}

/** 완공된 시설 방 하나를 그린다 */
export function drawFacilityRoom(p: Pen, id: FacilityId, rc: RoomContext): void {
  const pal = PALETTE[id];
  const busy = roomBusy(id, rc.activity);
  roomShell(p, pal, busy ? 1 : 0.45);
  if (rc.thermal && id !== 'power-thermal') thermalVent(p, rc.t, 20);
  switch (id) {
    case 'lab':
      labRoom(p, pal, rc, busy);
      break;
    case 'gene-lab':
      geneRoom(p, pal, rc, busy);
      break;
    case 'mech-lab':
      mechRoom(p, pal, rc, busy);
      break;
    case 'workshop':
      workshopRoom(p, pal, rc, busy);
      break;
    case 'uplink':
    case 'uplink-large':
      uplinkRoom(p, pal, rc, id === 'uplink-large');
      break;
    case 'power':
    case 'power-thermal':
    case 'power-crystal':
      powerRoom(p, pal, rc, id);
      break;
    case 'officer-school':
      schoolRoom(p, pal, rc);
      break;
    case 'foundry':
      foundryRoom(p, pal, rc, busy);
      break;
    case 'containment':
      containmentRoom(p, pal, rc, busy);
      break;
    case 'psi-lab':
      psiRoom(p, pal, rc, busy);
      break;
    case 'signal-decoder':
      decoderRoom(p, pal, rc);
      break;
    case 'gate-chamber':
      gateRoom(p, pal, rc);
      break;
    case 'lift':
      break;
  }
  if (!busy) dim(p, 0.28);
  label(p, facilityDef(id).short, pal.accent);
  if (!busy && id !== 'containment') label(p, '대기', TOKEN.ink3, W - 12, 2, 9);
}

function labRoom(p: Pen, pal: RoomPalette, rc: RoomContext, busy: boolean): void {
  const { t, seed } = rc;
  // 벽 화면: 연구 중이면 그래프가 흐른다
  p.box(17, 6, 12, 8, '#0c1c26');
  for (let i = 0; i < 10; i++) {
    const v = busy ? Math.round(2 + 2.5 * Math.sin(i * 0.9 + t * 3)) : 2;
    p.px(18 + i, 12 - v, 1, v, i % 3 ? pal.accent : '#c8fff0');
  }
  if (busy) p.px(18 + step(t, 4, 10), 7, 1, 6, '#ffffff55');
  // 실험대 + 현미경 + 플라스크
  p.box(3, FY - 8, 13, 2, '#c9d3d8');
  p.px(4, FY - 6, 1, 6, '#5a6a74');
  p.px(14, FY - 6, 1, 6, '#5a6a74');
  p.px(5, FY - 14, 3, 6, OUTLINE);
  p.px(6, FY - 13, 1, 5, '#7d8d98');
  p.px(5, FY - 10, 3, 1, '#3a4a5a');
  p.px(8, FY - 13, 1, 1, '#9fb3c0');
  const flaskColors = [pal.accent, TOKEN.tech, '#a6ff4d'];
  for (let i = 0; i < 3; i++) {
    const fx = 10 + i * 2;
    p.px(fx, FY - 12, 1, 4, '#d9eef6');
    p.px(fx, FY - 10, 1, 2, flaskColors[i]);
    if (busy && step(t, 3, 4, i) === 0) p.px(fx, FY - 13, 1, 1, '#ffffff');
  }
  // 표본 수조: 떠 있는 외계 표본과 거품
  p.box(33, 5, 9, FY - 6, '#123c44');
  p.px(33, 5, 9, 2, '#5b6c74');
  p.px(33, FY - 3, 9, 2, '#5b6c74');
  p.alpha(34, 7, 2, FY - 11, '#ffffff', 0.12);
  const bob = Math.round(Math.sin(t * 0.9 + seed) * 1);
  p.px(36, 10 + bob, 4, 4, '#2c5a52');
  p.px(37, 11 + bob, 1, 1, '#0a1a18');
  p.px(39, 11 + bob, 1, 1, '#0a1a18');
  p.px(37, 14 + bob, 2, 5, '#24504a');
  if (busy) {
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.8 + i / 3) % 1;
      p.px(35 + ((i * 2) % 5), Math.round(FY - 5 - k * (FY - 13)), 1, 1, '#c8fff0');
    }
  }
  // 연구원: 하나는 현미경 앞에서 일하고, 하나는 화면 앞을 오간다
  person(p, 17, FY, 'work', -1, SCIENTIST, t, seed, busy);
  if (seed % 2 === 0) {
    if (busy) wanderer(p, 20, 27, SCIENTIST, t, seed + 3);
    else person(p, 24, FY, 'stand', 1, SCIENTIST, t, seed + 3);
  }
}

function workshopRoom(p: Pen, _pal: RoomPalette, rc: RoomContext, busy: boolean): void {
  const { t, seed } = rc;
  // 공구판
  p.box(3, 6, 12, 7, '#2a2216');
  p.px(5, 8, 1, 4, '#9aa6ab');
  p.px(4, 8, 3, 1, '#9aa6ab');
  p.px(8, 7, 1, 5, '#7d6a4a');
  p.px(7, 7, 3, 2, '#9aa6ab');
  p.px(11, 8, 3, 1, '#9aa6ab');
  p.px(12, 8, 1, 4, '#9aa6ab');
  // 천장 레일과 기중기: 제작 중이면 상자를 나른다
  p.px(2, 4, W - 4, 1, '#6d5a3c');
  const cx = busy ? 22 + Math.round(Math.sin(t * 0.7 + seed) * 12) : 37;
  p.box(cx - 2, 4, 5, 2, '#8d7a52');
  const drop = busy ? 9 + Math.round(wave(t, 0.7, seed) * 4) : 8;
  p.px(cx, 6, 1, drop, '#3a3a3a');
  p.box(cx - 3, 6 + drop, 7, 4, '#8a6230');
  p.px(cx - 3, 7 + drop, 7, 1, TOKEN.caution);
  // 작업대와 바이스
  p.box(3, FY - 7, 14, 2, '#6d5a3c');
  p.px(4, FY - 5, 2, 5, '#3a2f20');
  p.px(14, FY - 5, 2, 5, '#3a2f20');
  p.px(6, FY - 10, 4, 3, '#7d8a90');
  // 조립 중인 무인기 (받침대 위)
  p.box(25, FY - 4, 8, 4, '#3a3f44');
  p.box(23, FY - 10, 12, 4, '#7d8a90');
  p.px(24, FY - 10, 10, 1, '#a7b6bd');
  p.px(21, FY - 12, 4, 1, '#5a6066');
  p.px(33, FY - 12, 4, 1, '#5a6066');
  const rotor = busy ? step(t, 10, 2) : 0;
  p.px(rotor ? 20 : 22, FY - 13, rotor ? 6 : 2, 1, '#cfd8dc');
  p.px(rotor ? 32 : 34, FY - 13, rotor ? 6 : 2, 1, '#cfd8dc');
  // 용접공: 제작 중이면 불꽃이 튄다
  person(p, 37, FY, 'work', -1, WELDER, t, seed, busy);
  if (busy && step(t, 12, 3, seed) !== 0) {
    for (let i = 0; i < 4; i++) {
      const h = hash(Math.floor(t * 12), i, seed);
      p.px(34 - (h % 3), FY - 9 - ((h >>> 4) % 4), 1, 1, i % 2 ? '#ffffff' : TOKEN.caution);
    }
    p.alpha(31, FY - 12, 6, 6, '#bfe9ff', 0.25);
  }
  if (seed % 2 === 1) person(p, 10, FY, busy ? 'work' : 'stand', 1, ENGINEER, t, seed + 5, busy);
}

function uplinkRoom(p: Pen, pal: RoomPalette, rc: RoomContext, large: boolean): void {
  const { t, seed } = rc;
  // 레이더 화면 (가운데): 회전하는 주사선과 신호
  const rx = large ? 22 : 18;
  p.box(rx - 7, 5, 15, 12, '#071a12');
  const cx = rx;
  const cy = 11;
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2;
    p.px(cx + Math.round(Math.cos(ang) * 5.5), cy + Math.round(Math.sin(ang) * 4.5), 1, 1, '#1f5a3a');
  }
  const sweep = t * 1.6 + seed;
  for (let r = 1; r <= 5; r++) p.px(cx + Math.round(Math.cos(sweep) * r), cy + Math.round(Math.sin(sweep) * r * 0.8), 1, 1, pal.accent);
  for (let i = 0; i < 3; i++) {
    const ang = hash01(seed, i) * 6.28;
    const d = 2 + (hash(seed, i, 2) % 3);
    const age = ((sweep - ang) % 6.283 + 6.283) % 6.283;
    if (age < 2.5) p.px(cx + Math.round(Math.cos(ang) * d), cy + Math.round(Math.sin(ang) * d * 0.8), 1, 1, age < 0.8 ? '#ffffff' : pal.accent);
  }
  // 옆 화면: 세계 지도 점
  const maps = large ? [4, 31] : [4, 27];
  for (const mx of maps) {
    p.box(mx, 6, 9, 6, '#0b2218');
    for (let i = 0; i < 6; i++) p.px(mx + (hash(mx, i) % 9), 6 + (hash(mx, i, 3) % 6), 1, 1, '#2f7a52');
    if (step(t, 2, 3, mx) === 0) p.px(mx + 4, 8, 1, 1, TOKEN.risk);
  }
  // 서버 선반
  p.box(W - 7, 6, 4, FY - 7, '#141a1c');
  for (let y = 8; y < FY - 2; y += 3) p.px(W - 6, y, 1, 1, step(t, 3, 3, y) ? pal.accent : '#2a4a3a');
  // 조종대와 운용원
  p.box(5, FY - 7, large ? 30 : 24, 2, '#1d2b25');
  for (let i = 0; i < (large ? 7 : 5); i++) p.px(7 + i * 4, FY - 8, 2, 1, step(t, 2, 4, i) ? '#3a6a52' : pal.accent);
  p.px(6, FY - 5, 1, 5, '#141c18');
  person(p, 10, FY, 'sit', 1, OPERATOR, t, seed);
  p.px(8, FY - 4, 4, 1, '#22282b'); // 의자
  p.px(9, FY - 3, 1, 3, '#22282b');
  if (large) person(p, 24, FY, 'sit', 1, OPERATOR, t, seed + 2);
  else if (seed % 2 === 0) wanderer(p, 24, 32, OFFICER, t, seed + 9);
}

function powerRoom(p: Pen, pal: RoomPalette, rc: RoomContext, id: FacilityId): void {
  const { t, seed } = rc;
  if (id === 'power-crystal') {
    // 결정 발전: 상하 방출판 사이에 떠 있는 보라 결정
    p.box(9, 4, 14, 2, '#4a4060');
    p.box(9, FY - 3, 14, 3, '#4a4060');
    const glow = wave(t, 2.2, seed);
    p.alpha(8, 6, 16, FY - 9, pal.accent, 0.12 + glow * 0.12);
    const by = Math.round(Math.sin(t * 1.2) * 1);
    p.px(14, 9 + by, 4, 1, OUTLINE);
    p.px(13, 10 + by, 6, 10, OUTLINE);
    p.px(14, 10 + by, 4, 9, pal.accent);
    p.px(14, 10 + by, 1, 6, '#f0dcff');
    p.px(17, 12 + by, 1, 6, '#7a5ab8');
    p.px(14, 20 + by, 4, 1, OUTLINE);
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.7 + i / 3) % 1;
      p.alpha(10 + i * 5, Math.round(FY - 4 - k * 18), 1, 2, '#e8d8ff', 1 - k);
    }
  } else {
    // 터빈 발전기: 둥근 덮개 안에서 날개가 돈다
    const hot = id === 'power-thermal';
    p.box(3, 7, 19, FY - 8, hot ? '#3a2a22' : '#2d2c22');
    p.px(3, 7, 19, 1, '#ffffff1c');
    const cx = 12;
    const cy = 15;
    for (let a = 0; a < 20; a++) {
      const ang = (a / 20) * Math.PI * 2;
      p.px(cx + Math.round(Math.cos(ang) * 6), cy + Math.round(Math.sin(ang) * 6), 1, 1, '#5a5a48');
    }
    const spin = t * 5;
    for (let b = 0; b < 3; b++) {
      const ang = spin + (b * Math.PI * 2) / 3;
      for (let r = 1; r <= 5; r++) p.px(cx + Math.round(Math.cos(ang) * r), cy + Math.round(Math.sin(ang) * r), 1, 1, pal.accent);
    }
    p.px(cx - 1, cy - 1, 3, 3, '#ffffff');
    p.alpha(cx - 3, cy - 3, 7, 7, pal.accent, 0.25 + 0.15 * wave(t, 6));
    // 위험 줄무늬 바닥
    for (let x = 3; x < 22; x += 4) {
      p.px(x, FY, 2, 1, TOKEN.caution);
      p.px(x + 2, FY, 2, 1, OUTLINE);
    }
    if (hot) thermalVent(p, t, 30);
  }
  // 배관과 계기판
  p.px(22, 9, W - 25, 2, '#5d6a70');
  p.px(22, 9, W - 25, 1, '#8a979c');
  p.px(W - 5, 9, 2, 6, '#5d6a70');
  p.box(27, 13, 12, 7, '#1d1f1a');
  for (let i = 0; i < 2; i++) {
    const gx = 29 + i * 5;
    p.px(gx, 14, 3, 3, '#cfd4c8');
    const needle = step(t, 1.5, 3, i + seed);
    p.px(gx + needle, 15, 1, 1, TOKEN.risk);
  }
  for (let i = 0; i < 4; i++) p.px(29 + i * 2, 18, 1, 1, step(t, 3, 4) > i ? pal.accent : '#3a3a22');
  // 점검하는 기술자
  wanderer(p, 25, 36, ENGINEER, t, seed);
}

function schoolRoom(p: Pen, pal: RoomPalette, rc: RoomContext): void {
  const { t, seed } = rc;
  // 깃발
  p.px(3, 5, 1, FY - 5, '#8d9aa0');
  p.box(4, 5, 7, 4, pal.accent);
  p.px(4, 7, 7, 1, '#4f7a22');
  // 작전판 (홀로그램): 지형선과 화살표
  p.box(14, 5, 24, 10, '#0e2016');
  for (let x = 0; x < 24; x++) p.px(14 + x, 10 + Math.round(Math.sin(x / 3) * 1.5), 1, 1, '#2f6a3a');
  const ax = 18 + step(t, 2, 12);
  p.px(ax, 8, 3, 1, pal.accent);
  p.px(ax + 2, 7, 1, 3, pal.accent);
  p.px(32, 7, 2, 2, TOKEN.risk);
  // 교관과 생도 2명
  person(p, 11, FY, 'point', 1, OFFICER, t, seed);
  person(p, 22, FY, 'sit', -1, SOLDIER, t, seed + 4);
  person(p, 31, FY, 'sit', -1, SOLDIER, t, seed + 8);
  p.px(19, FY - 6, 5, 1, '#5a4630');
  p.px(28, FY - 6, 5, 1, '#5a4630');
}

function foundryRoom(p: Pen, pal: RoomPalette, rc: RoomContext, busy: boolean): void {
  const { t, seed } = rc;
  // 벽돌 용광로와 굴뚝
  p.box(8, 1, 4, 6, '#3a2a22');
  p.box(3, 7, 15, FY - 7, '#5a2f22');
  for (let y = 8; y < FY; y += 2) for (let x = 3 + ((y / 2) % 2) * 2; x < 18; x += 4) p.px(x, y, 3, 1, '#4a261b');
  const fl = busy ? step(t, 7, 3, seed) : 0;
  p.box(6, FY - 10, 9, 6, '#1a0a06');
  const fire = busy ? [TOKEN.caution, '#ff9a3d', pal.accent][fl] : '#6a2a18';
  p.px(7, FY - 7, 7, 3, fire);
  p.px(8 + fl, FY - 9, 2, 2, busy ? '#fff2c0' : '#8a3a20');
  if (busy) p.alpha(4, FY - 13, 14, 12, '#ff9a3d', 0.18);
  // 쇳물 국자와 거푸집
  p.px(24, 4, 1, 7, '#3a3a3a');
  p.box(21, 11, 7, 4, '#4a4a4a');
  if (busy) {
    p.px(22, 11, 5, 1, '#ffb84a');
    const pour = step(t, 8, 2);
    p.px(27, 13, 1, FY - 16, pour ? '#ffd166' : '#ff9a3d');
  }
  p.box(24, FY - 3, 8, 3, '#2a2420');
  if (busy) p.px(25, FY - 3, 6, 1, '#ff7a4a');
  // 모루와 망치질하는 장인
  p.box(35, FY - 5, 6, 2, '#5d646a');
  p.px(37, FY - 3, 2, 3, '#3d4246');
  person(p, 31, FY, 'work', 1, ENGINEER, t, seed, busy);
  if (busy && step(t, 5, 2, seed) === 1) {
    p.px(36, FY - 7, 1, 1, '#ffffff');
    p.px(38, FY - 8, 1, 1, TOKEN.caution);
  }
}

function containmentRoom(p: Pen, pal: RoomPalette, rc: RoomContext, occupied: boolean): void {
  const { t, seed } = rc;
  // 제어판
  p.box(3, FY - 11, 7, 11, '#141e24');
  p.box(4, FY - 10, 5, 3, '#0a2a3a');
  p.px(5, FY - 9, 1 + step(t, 2, 3), 1, pal.accent);
  // 수용 칸: 틀 + 에너지 장막
  p.box(13, 4, 22, FY - 4, '#0b1a22');
  p.px(13, 4, 22, 2, '#4a5a64');
  p.px(13, FY - 2, 22, 2, '#4a5a64');
  if (occupied) {
    // 서성이는 포로 (회녹색 피부, 큰 머리, 검은 눈)
    const k = wave(t, 0.4, seed);
    const ax = 17 + Math.round(k * 10);
    const breathe = Math.sin(t * 1.5) > 0.6 ? 1 : 0;
    p.px(ax - 1, 8 + breathe, 8, 7, OUTLINE);
    p.px(ax, 9 + breathe, 6, 5, '#7d9a86');
    p.px(ax + 1, 11 + breathe, 2, 2, OUTLINE);
    p.px(ax + 4, 11 + breathe, 2, 2, OUTLINE);
    if (step(t, 1, 5, seed) === 0) p.px(ax + 1, 11 + breathe, 1, 1, '#c8ffe8');
    p.px(ax + 1, 15, 4, 7, OUTLINE);
    p.px(ax + 2, 15, 2, 6, '#6a8472');
    p.px(ax + 1, FY - 4, 1, 4, '#5a7262');
    p.px(ax + 4, FY - 4, 1, 4, '#5a7262');
  }
  // 장막 세로줄: 아래에서 위로 흐른다
  const pulse = 0.35 + 0.25 * wave(t, 2, seed);
  p.alpha(14, 6, 20, FY - 8, pal.accent, occupied ? pulse * 0.5 : 0.12);
  for (let i = 0; i < 6; i++) {
    const x = 15 + i * 3.5;
    p.alpha(Math.round(x), 6, 1, FY - 8, '#bfe2ff', occupied ? 0.55 : 0.25);
    const ky = 6 + ((Math.floor(t * 8) + i * 5) % (FY - 8));
    if (occupied) p.px(Math.round(x), ky, 1, 2, '#ffffff');
  }
  // 경비
  person(p, 38, FY, 'stand', -1, SOLDIER, t, seed);
  if (!occupied) label(p, '비어 있음', TOKEN.ink3, 16, 14, 9);
}

function psiRoom(p: Pen, pal: RoomPalette, rc: RoomContext, busy: boolean): void {
  const { t, seed } = rc;
  // 고리 방출기와 시험 의자
  const g = busy ? wave(t, 2.5, seed) : 0.2;
  for (let a = 0; a < 20; a++) {
    const ang = (a / 20) * Math.PI * 2;
    p.px(22 + Math.round(Math.cos(ang) * 7), 9 + Math.round(Math.sin(ang) * 2), 1, 1, pal.accent);
  }
  p.alpha(16, 11, 13, FY - 13, pal.accent, 0.08 + g * 0.2);
  p.box(18, FY - 6, 8, 2, '#3a2a4d');
  p.px(24, FY - 12, 2, 6, '#3a2a4d');
  person(p, 19, FY, 'sit', 1, { suit: '#5a5a6e', pants: '#3a3a48' }, t, seed + 2);
  if (busy) for (let i = 0; i < 3; i++) p.alpha(18 + i * 3, 4 + step(t, 3, 4, i), 1, 1, '#ffffff', 0.8);
  p.box(4, FY - 9, 8, 9, '#1d1428');
  p.px(5, FY - 8, 6, 3, busy ? pal.accent : '#3a2a4d');
  person(p, 34, FY, 'work', -1, SCIENTIST, t, seed, busy);
}

/** 유전자 연구실 (09 강화 병사): 가운데 겔 수조에 뜬 대원, 왼쪽 이중 나선 투영, 오른쪽 다섯 부위 인체도 */
function geneRoom(p: Pen, pal: RoomPalette, rc: RoomContext, busy: boolean): void {
  const { t, seed } = rc;
  const gel = '#5a8cff';
  // 이중 나선 투영기
  p.box(4, FY - 4, 10, 4, '#24443a');
  p.px(6, FY - 5, 6, 1, busy ? pal.accent : '#3a6a56');
  const turn = busy ? t * 1.8 : 0.6;
  for (let i = 0; i < 14; i++) {
    const y = FY - 7 - i;
    const c = Math.cos(turn + i * 0.5);
    if (i % 3 === 1) p.alpha(9 - Math.round(Math.abs(c) * 3), y, Math.round(Math.abs(c) * 6) + 1, 1, '#d9ffe9', busy ? 0.4 : 0.15);
    p.px(9 + Math.round(c * 4), y, 1, 1, busy ? pal.accent : '#3a6a56');
    p.px(9 - Math.round(c * 4), y, 1, 1, busy ? gel : '#2f4470');
  }
  // 겔 수조
  p.box(18, 6, 11, FY - 7, '#12265c');
  p.px(18, 5, 11, 3, '#7b8d94');
  p.px(18, FY - 3, 11, 3, '#7b8d94');
  p.px(19, 5, 9, 1, '#c4d2d6');
  p.alpha(19, 8, 9, FY - 11, gel, 0.35 + (busy ? 0.2 * wave(t, 1.4, seed) : 0));
  if (busy) {
    // 떠 있는 대원: 눈과 혈관이 차례로 빛난다
    const y = 9 + (Math.sin(t * 0.9) > 0 ? 1 : 0);
    const body = '#0a1430';
    p.px(22, y, 3, 3, body);
    p.px(21, y + 4, 5, 5, body);
    p.px(20, y + 4, 1, 4, body);
    p.px(26, y + 4, 1, 4, body);
    p.px(21, y + 9, 2, 5, body);
    p.px(24, y + 9, 2, 5, body);
    const lit = step(t, 3, 5);
    const spots: readonly [number, number, number, number][] = [[22, 0, 3, 1], [22, 1, 3, 1], [23, 5, 1, 2], [20, 6, 7, 1], [21, 10, 5, 1]];
    spots.forEach(([x, dy, w, h], i) => p.alpha(x, y + dy, w, h, '#e6f0ff', i === lit ? 0.95 : 0.3));
    for (let i = 0; i < 4; i++) p.px(19 + ((i * 3 + 1) % 9), Math.round(FY - 4 - ((t * 0.7 + i / 4) % 1) * (FY - 13)), 1, 1, '#e6f0ff');
  }
  p.alpha(19, 8, 1, FY - 11, '#ffffff', 0.35);
  // 부위 인체도
  p.box(33, 7, 9, 12, '#0d241c');
  p.px(36, 8, 3, 2, '#3f8f6c');
  p.px(35, 11, 5, 3, '#3f8f6c');
  p.px(36, 14, 1, 4, '#3f8f6c');
  p.px(38, 14, 1, 4, '#3f8f6c');
  const on = busy ? step(t, 1, 5) : -1;
  ([[37, 8], [38, 9], [37, 12], [35, 13], [36, 16]] as const).forEach(([x, y], i) => p.px(x, y, 1, 1, i === on ? '#ffffff' : pal.accent));
  person(p, 35, FY, 'work', -1, SCIENTIST, t, seed, busy);
}

/** 기갑 연구실 (09 강화 병사): 천장에 매단 슈트가 방 가운데를 채우고, 한 팔은 기중기에 걸려 있다. 왼쪽 용접공, 오른쪽 충전 선반 */
function mechRoom(p: Pen, pal: RoomPalette, rc: RoomContext, busy: boolean): void {
  const { t, seed } = rc;
  const [dark, mid, light] = ['#4d5964', '#8d9aa6', '#c4ced7'];
  // 정비 틀: 경고 줄무늬 기둥과 천장 들보, 사슬
  for (const x of [13, 33]) for (let y = 4; y < FY; y++) p.px(x, y, 2, 1, Math.floor((y + x) / 2) % 2 ? '#d9a528' : '#23272b');
  p.px(12, 4, 24, 2, '#59636c');
  for (const x of [20, 27]) for (let y = 6; y < 11; y++) p.px(x, y, 1, 1, y % 2 ? '#a7b6bd' : '#3a4248');
  // 다리와 발
  for (const x of [19, 25]) {
    p.box(x, FY - 8, 4, 7, dark);
    p.px(x, FY - 8, 3, 3, mid);
    p.px(x - 1, FY - 2, 6, 2, OUTLINE);
    p.px(x, FY - 2, 4, 1, mid);
  }
  // 몸통과 열린 조종칸
  p.box(19, 10, 10, 10, mid);
  p.px(19, 10, 10, 1, light);
  p.px(21, 12, 6, 6, '#11171c');
  p.px(22, 13, 4, 1, busy ? '#5aa8ff' : '#2b4a66');
  p.px(23, 15, 2, 1, busy && step(t, 2, 2) ? '#e2f2ff' : '#2b4a66');
  // 어깨 상자
  p.box(15, 9, 4, 6, mid);
  p.px(15, 9, 4, 1, light);
  p.box(29, 9, 4, 6, mid);
  p.px(29, 9, 4, 1, light);
  p.px(15, 11, 4, 1, pal.accent);
  // 왼팔은 달려 있고, 기관포가 달린 오른팔은 기중기가 올리고 내린다
  p.box(16, 16, 2, 6, dark);
  const lift = busy ? Math.round(wave(t, 0.6, seed) * 3) : 3;
  p.px(31, 6, 1, 9 + lift, '#3a4248');
  p.box(29, 15 + lift, 5, 4, dark);
  p.px(29, 15 + lift, 5, 1, mid);
  p.box(34, 16 + lift, 6, 2, '#343a42');
  p.px(34, 16 + lift, 6, 1, '#98a3ae');
  // 충전 선반
  p.box(38, 7, 4, 7, '#1a2026');
  for (let i = 0; i < 3; i++) p.px(39, 8 + i * 2, busy ? 1 + ((step(t, 2, 3) + i) % 3 > 0 ? 1 : 0) : 1, 1, '#5aa8ff');
  // 용접공과 불꽃
  person(p, 6, FY, 'work', 1, WELDER, t, seed, busy);
  if (busy && step(t, 12, 3, seed) !== 0) {
    for (let i = 0; i < 4; i++) {
      const h = hash(Math.floor(t * 12), i, seed);
      p.px(13 + (h % 4), FY - 9 - ((h >>> 4) % 4), 1, 1, i % 2 ? '#ffffff' : TOKEN.caution);
    }
    p.alpha(12, FY - 12, 6, 6, '#bfe9ff', 0.25);
  }
  person(p, 38, FY, 'stand', -1, ENGINEER, t, seed + 5);
}

function decoderRoom(p: Pen, pal: RoomPalette, rc: RoomContext): void {
  const { t, seed } = rc;
  p.box(4, 5, 30, 10, '#081028');
  for (let x = 0; x < 30; x++) {
    const y = 10 + Math.round(Math.sin(x * 0.6 + t * 4) * 2 * Math.sin(x * 0.13 + t));
    p.px(4 + x, y, 1, 1, pal.accent);
  }
  // 문자열 해독 줄
  for (let i = 0; i < 6; i++) p.px(6 + i * 4, 6, 2, 1, (Math.floor(t * 3) + i) % 4 ? '#3a4a7a' : TOKEN.caution);
  // 테이프 선반 (돌아가는 릴)
  p.box(37, 6, 6, FY - 7, '#141a2a');
  for (let i = 0; i < 2; i++) {
    const ry = 9 + i * 7;
    p.px(38, ry, 4, 4, '#2a3550');
    const f = step(t, 6, 2, i);
    p.px(f ? 39 : 38, ry + (f ? 0 : 1), f ? 2 : 4, f ? 4 : 2, '#8a9ac8');
  }
  p.box(6, FY - 7, 26, 2, '#2a3550');
  person(p, 14, FY, 'sit', 1, OPERATOR, t, seed);
  person(p, 26, FY, 'sit', 1, OPERATOR, t, seed + 6);
}

function gateRoom(p: Pen, pal: RoomPalette, rc: RoomContext): void {
  const { t, seed } = rc;
  const cx = 22;
  const cy = 15;
  // 소용돌이 안쪽
  p.alpha(cx - 7, cy - 9, 15, 18, '#ff9aa5', 0.15 + 0.12 * wave(t, 3));
  for (let i = 0; i < 10; i++) {
    const ang = t * 2 + (i / 10) * Math.PI * 2;
    const r = 2 + ((i * 3) % 6);
    p.px(cx + Math.round(Math.cos(ang) * r * 0.8), cy + Math.round(Math.sin(ang) * r), 1, 1, i % 2 ? '#ffd0d6' : pal.accent);
  }
  // 고리
  for (let a = 0; a < 32; a++) {
    const ang = (a / 32) * Math.PI * 2;
    const x = cx + Math.round(Math.cos(ang) * 9);
    const y = cy + Math.round(Math.sin(ang) * 11);
    p.px(x - 1, y, 2, 1, a % 4 === step(t, 6, 4) ? '#ffffff' : '#7a2a36');
  }
  // 경고등과 경비 2명
  p.px(3, 4, 2, 2, step(t, 2, 2) ? TOKEN.risk : '#4a1a20');
  p.px(W - 5, 4, 2, 2, step(t, 2, 2) ? '#4a1a20' : TOKEN.risk);
  person(p, 5, FY, 'stand', 1, SOLDIER, t, seed);
  person(p, 36, FY, 'stand', -1, SOLDIER, t, seed + 1);
}

// ─── 지열·빈 굴·공사 ───

/** 바닥의 지열 분출구: 주황 틈과 김 */
export function thermalVent(p: Pen, t: number, x: number): void {
  p.box(x, FY - 1, 10, 2, '#1a0e08');
  for (let i = 0; i < 4; i++) p.px(x + 1 + i * 2, FY - 1, 1, 2, step(t, 4, 3, i) ? '#ff8a3d' : '#ffd166');
  steam(p, t, x + 2, FY - 2, 10);
}

/** 위로 오르며 옅어지는 김 3갈래 */
function steam(p: Pen, t: number, x: number, y: number, rise: number): void {
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.55 + i / 3) % 1;
    const sx = x + i * 3 + Math.round(Math.sin(t * 2 + i) * 1.5);
    p.alpha(sx, Math.round(y - k * rise), 2 + Math.round(k * 2), 2, '#e9e2d6', 0.55 * (1 - k));
  }
}

/** 암반 속 지열 균열: 빛나는 주황 틈과 김 (방 틀 없이 흙 위에 그린다) */
export function thermalCrack(p: Pen, t: number): void {
  const glow = 0.55 + 0.35 * Math.sin(t * 2.6);
  const path: [number, number][] = [
    [12, 30],
    [14, 27],
    [13, 24],
    [16, 21],
    [19, 22],
    [22, 18],
    [25, 20],
    [28, 16],
    [31, 17],
    [33, 13],
  ];
  for (const [x, y] of path) {
    p.px(x - 1, y - 1, 4, 3, '#1a0904');
  }
  for (const [x, y] of path) {
    p.alpha(x, y, 2, 1, '#ff8a3d', glow);
    p.alpha(x + 1, y, 1, 1, '#ffe08a', glow);
  }
  steam(p, t, 26, 14, 12);
}

/** 굴착된 빈 칸: 거친 굴 벽, 버팀목, 작업등 */
export function emptyCave(p: Pen, t: number, seed: number, thermal: boolean): void {
  p.px(0, 0, W, H, '#0e1215');
  // 거친 가장자리 (흙이 삐죽 나온 굴 벽)
  for (let x = 0; x < W; x++) {
    const a = 1 + (hash(x, seed, 1) % 2);
    const b = 1 + (hash(x, seed, 2) % 2);
    p.px(x, 0, 1, a, '#1d1712');
    p.px(x, H - b, 1, b, '#1d1712');
  }
  for (let y = 0; y < H; y++) {
    p.px(0, y, 1 + (hash(y, seed, 3) % 2), 1, '#1d1712');
    p.px(W - 1 - (hash(y, seed, 4) % 2), y, 1 + (hash(y, seed, 4) % 2), 1, '#1d1712');
  }
  // 뒷벽 암반 결
  for (let i = 0; i < 30; i++) p.px(2 + (hash(i, seed, 5) % (W - 4)), 2 + (hash(i, seed, 6) % (H - 6)), 2, 1, '#171b1e');
  // 바닥 자갈
  p.px(1, FY, W - 2, H - 1 - FY, '#1a1714');
  for (let i = 0; i < 8; i++) p.px(3 + (hash(i, seed, 7) % (W - 6)), FY, 2, 1, '#2a241e');
  // 버팀목 (나무 기둥 + 들보)
  p.px(4, 4, 2, FY - 4, '#5a4128');
  p.px(W - 6, 4, 2, FY - 4, '#5a4128');
  p.px(3, 3, W - 6, 2, '#6d5032');
  p.px(3, 3, W - 6, 1, '#8a6a42');
  // 삼각대 작업등과 작은 빛
  p.px(13, FY - 9, 1, 9, '#3a3a3a');
  p.px(11, FY - 1, 5, 1, '#3a3a3a');
  p.px(12, FY - 11, 4, 2, OUTLINE);
  const flick = step(t, 9, 23, seed) === 0 ? LAMP_DIM : LAMP;
  p.px(13, FY - 10, 2, 1, flick);
  for (let y = FY - 9; y < FY; y++) {
    const s = Math.floor((y - (FY - 9)) / 2);
    p.alpha(14, y, 3 + s * 2, 1, LAMP, 0.06);
  }
  // 상자
  p.box(30, FY - 4, 6, 4, '#4a3a24');
  p.px(30, FY - 3, 6, 1, '#3a2a18');
  p.box(33, FY - 7, 4, 3, '#5a4a2e');
  if (thermal) thermalVent(p, t, 20);
  label(p, '빈 칸', TOKEN.ink3);
}

/** 경고 줄무늬 띠 (노랑·검정 비스듬한 칸) */
export function hazardBand(p: Pen, y: number, h: number, x0 = 1, x1 = W - 1): void {
  for (let x = x0; x < x1; x++) {
    for (let k = 0; k < h; k++) {
      p.px(x, y + k, 1, 1, Math.floor((x + k) / 3) % 2 ? TOKEN.caution : '#1a1a14');
    }
  }
}

/** 칸 테두리 점선 */
export function dashedRect(p: Pen, color: string, inset = 1): void {
  for (let x = inset; x < W - inset; x += 4) {
    p.px(x, inset, 2, 1, color);
    p.px(x, H - inset - 1, 2, 1, color);
  }
  for (let y = inset; y < H - inset; y += 4) {
    p.px(inset, y, 1, 2, color);
    p.px(W - inset - 1, y, 1, 2, color);
  }
}

/** 진행 막대 (칸 아래쪽) */
export function progressBar(p: Pen, frac: number, color: string): void {
  p.px(2, H - 3, W - 4, 2, '#000000b0');
  p.px(2, H - 3, Math.max(0, Math.round((W - 4) * frac)), 2, color);
  p.px(2, H - 3, Math.max(0, Math.round((W - 4) * frac)), 1, '#ffffff40');
}

/** 곡괭이 표시 */
export function pickaxe(p: Pen, x: number, y: number, color: string): void {
  // 비스듬한 자루 + 휜 쇠머리 (9 × 9)
  for (let k = 0; k < 7; k++) p.px(x + 6 - k, y + 2 + k, 1, 1, '#b08458');
  p.px(x + 2, y, 4, 1, color);
  p.px(x + 1, y + 1, 1, 1, color);
  p.px(x + 6, y + 1, 2, 1, color);
  p.px(x + 8, y + 2, 1, 2, color);
}

/** 굴착 가능한 암반: 모서리 꺾쇠와 곡괭이 (흙은 지층 바탕이 그대로 보인다) */
export function diggableMark(p: Pen, t: number): void {
  const a = 0.55 + 0.25 * wave(t, 1.6);
  const c = TOKEN.ink2;
  const L = 5;
  const prev = p.g.globalAlpha;
  p.g.globalAlpha = prev * a;
  for (const [x, y, sx, sy] of [
    [1, 1, 1, 1],
    [W - 2, 1, -1, 1],
    [1, H - 2, 1, -1],
    [W - 2, H - 2, -1, -1],
  ] as const) {
    p.px(sx > 0 ? x : x - L + 1, y, L, 1, c);
    p.px(x, sy > 0 ? y : y - L + 1, 1, L, c);
  }
  pickaxe(p, W / 2 - 4, H / 2 - 4, c);
  p.g.globalAlpha = prev;
}

/** 굴착 대기 */
export function digWait(p: Pen): void {
  p.alpha(1, 1, W - 2, H - 2, '#000000', 0.25);
  dashedRect(p, TOKEN.caution);
  pickaxe(p, W / 2 - 4, H / 2 - 3, TOKEN.caution);
  label(p, '굴착 대기', TOKEN.caution);
}

/** 굴착 중: 승강 통로 쪽부터 파 들어간 굴 + 굴착기 + 흙먼지 */
export function digging(p: Pen, st: CellStatus, t: number, seed: number): void {
  const frac = Math.max(0.18, st.progress);
  const cut = Math.max(10, Math.round(W * frac));
  const fromLeft = st.col > SHAFT_COL; // 통로에서 먼 쪽으로 파 나간다
  const x0 = fromLeft ? 0 : W - cut;
  const face = fromLeft ? x0 + cut : x0;
  // 파낸 굴
  p.px(x0, 1, cut, H - 2, '#0f1316');
  p.px(x0, FY, cut, H - 1 - FY, '#1a1714');
  for (let y = 1; y < H - 1; y++) p.px(face - (fromLeft ? 1 : 0) + (hash(y, seed) % 2) * (fromLeft ? -1 : 1), y, 1, 1, '#2a2119');
  // 버팀목
  for (let x = fromLeft ? x0 + 3 : face + 3; x < (fromLeft ? face - 6 : W - 2); x += 10) {
    p.px(x, 3, 1, FY - 3, '#6d5032');
    p.px(x - 2, 3, 6, 1, '#8a6a42');
  }
  // 굴착기: 노란 차체 + 회전 드릴 머리
  const dir = fromLeft ? 1 : -1;
  const bx = fromLeft ? face - 15 : face + 3;
  p.box(bx, FY - 8, 12, 6, TOKEN.caution);
  p.px(bx, FY - 8, 12, 1, '#fff0b0');
  p.px(bx + 2, FY - 6, 3, 2, '#2a3238');
  p.box(bx + 1, FY - 2, 3, 2, '#22282b');
  p.box(bx + 8, FY - 2, 3, 2, '#22282b');
  const hx = fromLeft ? bx + 12 : bx - 3;
  const spin = step(t, 10, 2, seed);
  p.box(hx, FY - 9, 3, 8, '#8d9aa0');
  for (let k = 0; k < 4; k++) p.px(hx + (dir > 0 ? 3 : -1), FY - 9 + k * 2 + spin, 1, 1, '#cfd8dc');
  // 흙먼지와 튀는 돌
  for (let i = 0; i < 5; i++) {
    const k = (t * 1.4 + i / 5) % 1;
    const dx = Math.round(k * 6) * -dir;
    p.alpha(face + dx + (dir > 0 ? -2 : 1), FY - 6 - Math.round(k * 8) + (i % 3), 2, 2, '#a08a70', 0.6 * (1 - k));
  }
  // 광부 (안전모 등)
  person(p, fromLeft ? bx - 6 : bx + 16, FY, 'work', dir as 1 | -1, ENGINEER, t, seed);
  progressBar(p, st.progress, TOKEN.action);
  label(p, `굴착 ${st.job?.daysLeft ?? 0}일`, TOKEN.caution);
}

/** 공사 중(또는 공사 대기): 비계·경고 줄무늬·설계 홀로그램 */
export function construction(p: Pen, st: CellStatus, t: number, seed: number, activity: BaseActivity | undefined): void {
  const id = st.facility!;
  const pal = PALETTE[id];
  const active = st.phase === 'building';
  roomShell(p, { wall: '#1a2125', lower: '#151b1e', floor: '#2a2a26', accent: pal.accent }, active ? 0.6 : 0);
  // 설계 홀로그램: 완공될 방을 옅게 비춘다 (진행만큼 아래에서부터 차오른다)
  const prev = p.g.globalAlpha;
  p.g.globalAlpha = prev * (active ? 0.22 + 0.4 * st.progress : 0.18);
  drawFacilityInterior(p, id, { t: active ? t : 0, seed, activity, thermal: false });
  p.g.globalAlpha = prev;
  for (let y = 4; y < FY; y += 2) p.alpha(1, y, W - 2, 1, '#7fd4ff', 0.06);
  // 비계
  for (const x of [5, 22, 39]) {
    p.px(x, 4, 1, FY - 4, '#b8913a');
    for (let y = 8; y < FY; y += 7) p.px(x - 3, y, 7, 1, '#8a6a2a');
  }
  hazardBand(p, 3, 2);
  hazardBand(p, FY, 2);
  if (active) {
    // 일꾼: 비계 위 용접 + 바닥 운반
    const sparkOn = step(t, 10, 3, seed) !== 0;
    person(p, 14, FY - 7, 'work', 1, WELDER, t, seed, true);
    if (sparkOn) {
      for (let i = 0; i < 3; i++) {
        const h = hash(Math.floor(t * 10), i, seed);
        p.px(19 + (h % 3), FY - 16 + ((h >>> 3) % 4), 1, 1, i ? TOKEN.caution : '#ffffff');
      }
    }
    wanderer(p, 26, 36, ENGINEER, t, seed + 1);
    progressBar(p, st.progress, pal.accent);
    label(p, `${facilityDef(id).short} ${st.job?.daysLeft ?? 0}일`, pal.accent);
  } else {
    dashedRect(p, TOKEN.caution);
    label(p, `${facilityDef(id).short} 대기`, TOKEN.caution);
  }
}

/** 방 틀 없이 내부(소품·사람)만 그린다 (설계 홀로그램·미리보기용) */
export function drawFacilityInterior(p: Pen, id: FacilityId, rc: RoomContext): void {
  const pal = PALETTE[id];
  const busy = roomBusy(id, rc.activity);
  switch (id) {
    case 'lab':
      return labRoom(p, pal, rc, busy);
    case 'gene-lab':
      return geneRoom(p, pal, rc, busy);
    case 'mech-lab':
      return mechRoom(p, pal, rc, busy);
    case 'workshop':
      return workshopRoom(p, pal, rc, busy);
    case 'uplink':
    case 'uplink-large':
      return uplinkRoom(p, pal, rc, id === 'uplink-large');
    case 'power':
    case 'power-thermal':
    case 'power-crystal':
      return powerRoom(p, pal, rc, id);
    case 'officer-school':
      return schoolRoom(p, pal, rc);
    case 'foundry':
      return foundryRoom(p, pal, rc, busy);
    case 'containment':
      return containmentRoom(p, pal, rc, busy);
    case 'psi-lab':
      return psiRoom(p, pal, rc, busy);
    case 'signal-decoder':
      return decoderRoom(p, pal, rc);
    case 'gate-chamber':
      return gateRoom(p, pal, rc);
    case 'lift':
      return;
  }
}

// ─── 손상·수리 (기지 방어전, 13-base-defense 4.2절 [잠정]) ───

/** 벽의 갈라진 금: 위에서 아래로 꺾이며 내려간다 */
function crack(p: Pen, x0: number, y0: number, len: number, seed: number): void {
  let x = x0;
  let y = y0;
  for (let k = 0; k < len; k++) {
    p.px(x, y, 1, 1, OUTLINE);
    p.px(x + 1, y, 1, 1, '#ffffff1c');
    if (k % 4 === 2) p.px(x - 1, y + 1, 1, 1, OUTLINE); // 잔금
    y += 1 + (hash(seed, k) % 2);
    x += (hash(seed, k, 1) % 3) - 1;
  }
}

/** 위로 오르다 천장 아래에 고이는 연기 */
function smoke(p: Pen, t: number, x: number, y: number, amount: number): void {
  for (let i = 0; i < 5; i++) {
    const k = (t * 0.32 + i / 5) % 1;
    const sx = Math.round(x + Math.sin(t * 0.9 + i * 1.7) * 2 + k * 7);
    const sy = Math.round(y - k * (y - 4));
    const s = 3 + Math.round(k * 4);
    p.alpha(sx, sy, s, s - 1, i % 2 ? '#4a4a50' : '#5c5a5e', amount * (1 - k));
  }
  p.alpha(2, 3, W - 4, 3, '#3a3a40', amount * (0.35 + 0.15 * wave(t, 0.7)));
}

/** 작은 불길 */
function flames(p: Pen, t: number, x: number, y: number): void {
  const f = step(t, 9, 3, x);
  p.alpha(x - 2, y - 6, 9, 7, '#ff7a3a', 0.18);
  p.px(x, y - 2, 5, 2, '#ff7a3a');
  p.px(x + 1 - (f === 1 ? 1 : 0), y - 4, 3, 2, f === 2 ? TOKEN.caution : '#ff9a3d');
  p.px(x + 2 + (f === 0 ? 1 : 0), y - 6 + f, 1, 2, '#fff2c0');
}

/**
 * 손상된 시설 방: 조명이 꺼지고 기계가 멈추며 사람은 대피했다. 그을음·벽 균열·떨어진 천장 판·잔해,
 * 끊어진 전선의 불꽃, 깜빡이는 빨간 비상등, 연기. 수리 중이면 작업등·비계·용접공과 진행 막대.
 * 색만으로 구분하지 않도록 "손상"·"수리" 글자를 함께 쓴다.
 */
export function damagedRoom(p: Pen, id: FacilityId, st: CellStatus, rc: RoomContext): void {
  const pal = PALETTE[id];
  const { t, seed } = rc;
  const repairing = st.job?.kind === 'repair' && st.job.active;
  roomShell(p, pal, repairing ? 0.35 : 0);
  crewHidden = true;
  drawFacilityInterior(p, id, { t: 0, seed, activity: undefined, thermal: false });
  crewHidden = false;
  if (rc.thermal && id !== 'power-thermal') thermalVent(p, t, 20);
  p.alpha(1, 3, W - 2, H - 4, '#05070a', repairing ? 0.42 : 0.58);
  // 그을음 얼룩
  for (let i = 0; i < 3; i++) {
    const bx = 4 + (hash(seed, i, 41) % (W - 14));
    const by = 5 + (hash(seed, i, 42) % 12);
    p.alpha(bx, by, 7, 3, '#0a0806', 0.55);
    p.alpha(bx + 1, by - 1, 5, 5, '#0a0806', 0.4);
  }
  // 벽 균열 두 줄
  crack(p, 6 + (seed % 8), 3, 12, seed);
  crack(p, 30 + (seed % 6), 4, 9, seed + 7);
  // 떨어진 천장 판 (한쪽이 매달려 비스듬하다)
  for (let k = 0; k < 9; k++) p.px(24 + k, 3 + Math.floor(k * 0.9), 2, 1, k === 0 ? '#5a646a' : '#3d464c');
  // 바닥 잔해
  for (let i = 0; i < 7; i++) {
    const rx = 3 + (hash(seed, i, 43) % (W - 8));
    p.px(rx, FY - 1 - (i % 2), 2 + (i % 2), 1 + (i % 2), i % 3 ? '#4a4844' : '#6a625a');
  }
  // 끊어진 전선과 튀는 불꽃
  const wx = 15 + (seed % 5);
  p.px(wx, 3, 1, 6, '#1a1a1a');
  p.px(wx + 1, 8, 1, 2, '#1a1a1a');
  if (step(t, 7, 5, seed) < 2) {
    p.px(wx + 1, 10, 1, 1, '#ffffff');
    p.px(wx + 2 - step(t, 13, 3), 11, 1, 1, TOKEN.caution);
    p.alpha(wx - 2, 7, 6, 6, '#bfe9ff', 0.2);
  }
  // 빨간 비상등 (천장 가운데, 깜빡이며 아래로 붉은 빛)
  const on = step(t, repairing ? 1.2 : 2, 2, seed) === 0;
  p.px(W / 2 - 2, 2, 4, 2, OUTLINE);
  p.px(W / 2 - 1, 3, 2, 1, on ? TOKEN.risk : '#4a1a20');
  if (on) for (let y = 4; y < FY; y += 2) p.alpha(W / 2 - 1 - Math.floor(y / 4), y, 2 + Math.floor(y / 4) * 2, 2, TOKEN.risk, 0.07);
  if (repairing) {
    // 수리: 작업등, 위험 줄무늬 바닥, 비계, 균열을 메우는 용접공과 자재를 나르는 기술자
    smoke(p, t, 8, FY - 6, 0.25);
    p.px(38, FY - 9, 1, 9, '#3a3a3a');
    p.box(36, FY - 11, 4, 2, '#22282b');
    p.px(37, FY - 10, 2, 1, LAMP);
    for (let y = FY - 8; y < FY; y++) p.alpha(32 - (y - FY + 8), y, 8 + (y - FY + 8), 1, LAMP, 0.06);
    hazardBand(p, FY, 2);
    p.px(5, 6, 1, FY - 6, '#b8913a');
    p.px(2, 14, 8, 1, '#8a6a2a');
    person(p, 7, 14, 'work', 1, WELDER, t, seed, true);
    if (step(t, 10, 3, seed) !== 0) {
      for (let i = 0; i < 3; i++) {
        const h = hash(Math.floor(t * 10), i, seed);
        p.px(11 + (h % 3), 6 + ((h >>> 3) % 4), 1, 1, i ? TOKEN.caution : '#ffffff');
      }
    }
    wanderer(p, 18, 30, ENGINEER, t, seed + 2);
    progressBar(p, st.progress, TOKEN.action);
    label(p, `${facilityDef(id).short} 수리 ${st.job!.daysLeft}일`, TOKEN.caution);
  } else {
    smoke(p, t, 8, FY - 5, 0.6);
    flames(p, t, 6, FY);
    if (st.job?.kind === 'repair') dashedRect(p, TOKEN.caution);
    const waiting = st.job?.kind === 'repair';
    label(p, `${facilityDef(id).short} ${waiting ? '수리 대기' : '손상'}`, waiting ? TOKEN.caution : TOKEN.risk);
  }
}

// ─── 승강 통로 ───

/** 승강 통로 칸: 수직 갱도, 레일, 케이블, 층 승강장 */
export function liftShaft(p: Pen, floor: number, built: boolean, t: number): void {
  p.px(0, 0, W, H, OUTLINE);
  p.px(1, 0, W - 2, H, built ? '#151d22' : '#101518');
  // 갱도 벽 리벳 판
  for (let y = 2; y < H; y += 6) {
    p.px(2, y, 6, 1, '#202a30');
    p.px(W - 8, y, 6, 1, '#202a30');
  }
  // 레일
  p.px(13, 0, 2, H, '#4a5a62');
  p.px(W - 15, 0, 2, H, '#4a5a62');
  p.px(13, 0, 1, H, '#6d7c84');
  p.px(W - 15, 0, 1, H, '#6d7c84');
  if (!built) {
    // 사다리만 있는 빈 갱도
    for (let y = 2; y < H; y += 3) p.px(19, y, 7, 1, '#5a4128');
    p.px(19, 0, 1, H, '#5a4128');
    p.px(25, 0, 1, H, '#5a4128');
    return;
  }
  // 케이블
  p.px(21, 0, 1, H, '#2a3238');
  p.px(24, 0, 1, H, '#2a3238');
  // 승강장: 양쪽 문틀과 바닥 경고선
  p.px(1, FY, W - 2, 2, '#2a3439');
  for (let x = 1; x < 12; x++) p.px(x, FY, 1, 1, Math.floor(x / 2) % 2 ? TOKEN.caution : '#1a1a14');
  for (let x = W - 12; x < W - 1; x++) p.px(x, FY, 1, 1, Math.floor(x / 2) % 2 ? TOKEN.caution : '#1a1a14');
  p.box(2, FY - 12, 8, 12, '#0c1114');
  p.box(W - 10, FY - 12, 8, 12, '#0c1114');
  // 층 표시등
  p.box(4, 4, 7, 5, '#0b0f12');
  label(p, `B${floor}`, TOKEN.action, 4, 4, 8);
  p.px(W - 7, 5, 3, 2, step(t, 1.2, 2, floor) ? TOKEN.action : '#4a3a1a');
}

/** 승강기 차량 (칸 원점 기준 아님: 펜은 차량 왼쪽 위) */
export function elevatorCar(p: Pen, t: number): void {
  p.px(0, -2, 1, 2, '#2a3238');
  p.box(0, 0, 15, 12, '#5a6a72');
  p.px(0, 0, 15, 1, '#8a9aa2');
  p.px(2, 2, 11, 6, '#1a2329');
  p.px(2, 2, 11, 2, LAMP);
  p.alpha(2, 4, 11, 4, LAMP, 0.25);
  // 타고 있는 사람 머리
  p.px(5, 4, 3, 3, SKINS[Math.floor(t / 9) % SKINS.length]);
  p.px(5, 4, 3, 1, HAIRS[Math.floor(t / 9) % HAIRS.length]);
  p.px(9, 5, 3, 3, '#4d5c3a');
  p.px(0, 10, 15, 2, TOKEN.caution);
  for (let x = 1; x < 15; x += 3) p.px(x, 10, 1, 2, '#1a1a14');
}

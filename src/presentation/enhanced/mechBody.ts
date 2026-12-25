// 기갑병의 몸 (09 강화 병사 계획 4절). 외계인 그림과 같은 입체 뼈대(aliens/raster.ts)로 짜서 빛·외곽선·픽셀 크기가 전장과 맞는다.
// 순수 계산이며 DOM 을 쓰지 않는다. 모양·색은 모두 [잠정]이고 원작 기체를 옮기지 않은 자체 도안이다.
//
// 갑주 돌격체와 헷갈리지 않게 하는 네 가지:
//   1. 둥근 껍질이 아니라 각진 상자 판과 곧게 선 두 다리
//   2. 어깨 사이로 사람 머리(철모와 파란 바이저)가 보인다
//   3. 오른팔이 통째로 회전식 기관포라 한쪽으로 길게 튀어나온다
//   4. 보라가 아닌 강철색 몸 + 아군의 파란 등
// 원래 병과는 왼쪽 어깨판의 색과 가슴의 작은 띠로만 알린다.
import { CLASS_COLORS } from '../../content/visuals';
import type { ClassId, WeaponTier } from '../../squad/contract';
import type { OfficerGrade } from '../soldier/officerLook';
import { Rig, glow, mat, rasterize, type Material, type Pixels, type Vec } from '../aliens/raster';

/** 슈트 단계: 1 골격형 · 2 장갑형 · 3 중장갑형 */
export type MechStage = 1 | 2 | 3;
/** 단계마다 고르는 장비. null = 아직 없음 */
export interface MechGear {
  arm: 'fist' | 'flamer' | null;
  shoulder: 'grenade' | 'mist' | null;
  back: 'mine' | 'shock' | null;
}
export interface MechLook {
  stage: MechStage;
  classId: ClassId;
  tier: WeaponTier;
  gear: MechGear;
  /** 장교 차림 (soldier/officerLook.ts). 없거나 0 이면 보통 기갑병 */
  officer?: OfficerGrade;
}

export type MechPoseName = 'idle' | 'walk' | 'fire' | 'hurt' | 'punch' | 'flame' | 'launch' | 'slam' | 'down' | 'raise';
export interface MechPose {
  name: MechPoseName;
  k: number;
}

/** 몸 배율 [잠정]: 대원 곁에서 "거대한 놈"으로 읽히도록 뼈대를 통째로 키운다 (18 문서 5절) */
export const MECH_SCALE = 1.18;
/** 셀 한 변과 발밑 자리 (아트 픽셀). 대원 셀은 24px */
export const MECH_CELL = 80;
export const MECH_GROUND = 14;
/** 미리 구울 방향 수. 0 = 화면 오른쪽, 시계 방향 */
export const MECH_DIRS = 8;

/** 시트의 열 순서 */
export const MECH_POSES: readonly MechPose[] = [
  { name: 'idle', k: 0 },
  ...[0, 1, 2, 3, 4, 5].map((i) => ({ name: 'walk' as const, k: i / 6 })),
  { name: 'fire', k: 0 },
  { name: 'fire', k: 1 },
  { name: 'hurt', k: 1 },
  { name: 'punch', k: 0 },
  { name: 'punch', k: 1 },
  { name: 'flame', k: 1 },
  { name: 'launch', k: 1 },
  { name: 'slam', k: 0 },
  { name: 'slam', k: 1 },
  { name: 'down', k: 1 },
  { name: 'raise', k: 0.35 },
  { name: 'raise', k: 0.7 },
];
export const MECH_COLS = MECH_POSES.length;
export function mechCol(name: MechPoseName, i = 0): number {
  return MECH_POSES.findIndex((p) => p.name === name) + i;
}

export function mechKey(l: MechLook): string {
  return `${l.stage}|${l.classId}|${l.tier}|${l.gear.arm ?? '-'}|${l.gear.shoulder ?? '-'}|${l.gear.back ?? '-'}${l.officer ? `|o${l.officer}` : ''}`;
}

// ---------- 색 ----------
const FRAME = mat('#14181e', '#262d36', '#414b57', '#66727f');
const JOINT = mat('#0f1216', '#1d2228', '#323a43', '#535e6a');
const BARREL = mat('#1a1d22', '#343a42', '#5c656f', '#98a3ae');
const SOOTY = mat('#17130f', '#2f2821', '#544a3e', '#7b6f60');
const DEAD_LAMP = mat('#1b222a', '#262f39', '#313c48', '#3d4a58');
/** 아군 등불: 파랑 (10 문서 3절 --c-ally) */
const LAMP = glow('#5aa8ff', '#e2f2ff');
const PILOT_FLAME = glow('#ff9a3a', '#ffe9b8');
const MIST = glow('#7fd9e8', '#eafcff');
const COIL = glow('#7fc4ff', '#ffffff');

/** 단계별 장갑색: 올리브 강철 → 밝은 회색 강철 → 청백 합금 */
const PLATES: Readonly<Record<MechStage, Material>> = {
  1: mat('#2e3322', '#4e5638', '#78825a', '#a4ae82'),
  2: mat('#38414b', '#5d6974', '#8d9aa6', '#c4ced7'),
  3: mat('#46546a', '#74859f', '#adbdd2', '#e9f1fb'),
};
/** 기관포 불빛 (무기 단계 색: 노랑 → 빨강 → 청록) */
const TIER_LIGHT: Readonly<Record<WeaponTier, Material>> = {
  conventional: mat('#5a3d12', '#94691f', '#cf9c37', '#f7d984'),
  laser: glow('#ff4a3c', '#ffc0b0'),
  pulse: glow('#5fd3ff', '#e8fbff'),
};

function hexMix(hex: string, to: number, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * k).toString(16).padStart(2, '0'));
  return `#${c.join('')}`;
}
const classMats = new Map<ClassId, Material>();
function classMat(id: ClassId): Material {
  let m = classMats.get(id);
  if (!m) {
    const { accent } = CLASS_COLORS[id];
    m = mat(hexMix(accent, 0, 0.62), hexMix(accent, 0, 0.35), accent, hexMix(accent, 255, 0.45));
    classMats.set(id, m);
  }
  return m;
}

// ---------- 몸 ----------
const TAU = Math.PI * 2;

/** 기관포 총구 (몸 좌표). mechPoint 로 화면 자리를 얻는다 */
const MUZZLE: Vec = [21.5, 12, 17.6];
/** 왼손(주먹·화염 방사구) 자리 */
const LEFT_HAND: Vec = [16, -12, 17];
/** 왼쪽 어깨 발사기 */
const SHOULDER_TUBE: Vec = [0, -11, 33];

interface Frame {
  /** 윗몸 높이 변화·앞뒤 기울기·좌우 기울기 */
  dz: number;
  dx: number;
  pitch: number;
  roll: number;
}

function frameOf(p: MechPose): Frame {
  const a = p.k * TAU;
  switch (p.name) {
    case 'walk': // 두 걸음마다 쿵 하고 내려앉는다
      return { dz: Math.abs(Math.sin(a)) * 1.6 - 0.6, dx: 0, pitch: 0.05, roll: Math.cos(a) * 0.05 };
    case 'fire':
      return { dz: -0.6, dx: p.k > 0 ? -0.9 : -0.2, pitch: p.k > 0 ? -0.06 : 0, roll: 0 };
    case 'hurt':
      return { dz: -0.4, dx: -1.8, pitch: -0.2, roll: 0.06 };
    case 'punch':
      return p.k > 0 ? { dz: -1.6, dx: 3.4, pitch: 0.24, roll: 0 } : { dz: -1, dx: -2, pitch: -0.12, roll: 0 };
    case 'flame':
      return { dz: -1, dx: -0.4, pitch: 0.04, roll: 0 };
    case 'launch':
      return { dz: -1.8, dx: -0.8, pitch: 0.14, roll: 0 };
    case 'slam':
      return p.k > 0 ? { dz: -4.4, dx: 0.6, pitch: 0.3, roll: 0 } : { dz: 0.8, dx: -0.6, pitch: -0.14, roll: 0 };
    case 'down':
      return { dz: -8.6, dx: 1.2, pitch: 0.52, roll: 0.16 };
    case 'raise':
      return { dz: -8.6 * (1 - p.k) - 0.4, dx: 1.2 * (1 - p.k), pitch: 0.52 * (1 - p.k), roll: 0.16 * (1 - p.k) };
    default:
      return { dz: 0, dx: 0, pitch: 0, roll: 0 };
  }
}

function legsOf(g: Rig, l: MechLook, p: MechPose, f: Frame, plate: Material): void {
  const heavy = l.stage;
  const kneel = p.name === 'down' ? 1 : p.name === 'raise' ? 1 - p.k : 0;
  for (const s of [-1, 1]) {
    const a = p.k * TAU + (s > 0 ? Math.PI : 0);
    const walking = p.name === 'walk';
    const wide = p.name === 'slam' || p.name === 'punch' ? 1.4 : 0;
    let fx = walking ? Math.cos(a) * 5 : s * (p.name === 'punch' ? -4.4 : 1.2);
    const fz = walking ? Math.max(0, Math.sin(a)) * 3.4 : 0;
    // 쓰러짐: 오른 무릎을 꿇고 왼발을 앞에 짚은 채 주저앉는다
    fx += kneel * (s > 0 ? -5.4 : 4.6);
    const y = s * (5 + wide + (heavy - 1) * 0.3);
    const hipZ = 14 + f.dz;
    const kneeX = fx * 0.45 + 2.6 - kneel * (s > 0 ? 1.4 : 0);
    const kneeZ = Math.max(2.6, (hipZ + fz) * 0.52 - kneel * (s > 0 ? 2.4 : 0));
    g.part().limb([f.dx * 0.4, s * 4.2, hipZ], 2.6, [kneeX, y, kneeZ + 0.6], 2.2, JOINT);
    g.part().limb([kneeX, y, kneeZ], 2.2, [fx - 0.4, y, fz + 2.4], 1.8, FRAME);
    // 정강이판과 무릎판: 단계가 오를수록 두꺼워진다
    g.part().at([(kneeX + fx) / 2 + 0.9, y, (kneeZ + fz) / 2 + 1.2], { pitch: Math.atan2(kneeX - fx, Math.max(2, kneeZ - fz)) }, () => g.box([0, 0, 0], [1.6 + heavy * 0.35, 2.2 + heavy * 0.35, 3.0 + heavy * 0.3], plate));
    if (heavy > 1) g.part().box([kneeX + 1.7, y, kneeZ + 1.3], [1.4, 2 + heavy * 0.2, 1.5], plate);
    // 넓적한 발
    g.part().box([fx + 1, y, fz + 1.3], [4.6, 2.9 + heavy * 0.2, 1.4], FRAME);
    g.box([fx + 3.4, y, fz + 2.2], [2, 2.6 + heavy * 0.2, 0.9], plate);
  }
}

function torso(g: Rig, l: MechLook, plate: Material, lamp: Material): void {
  const n = l.stage;
  const mark = classMat(l.classId);
  // 골반과 허리
  g.part().box([0, 0, 14.6], [3, 4.6, 1.8], JOINT);
  g.part().ball([0, 0, 17.4], [2.8, 3.6, 2.4], FRAME);
  // 가슴: 앞으로 튀어나온 각진 판
  g.part().box([0, 0, 22.6], [4.2, 5.6 + n * 0.4, 4.4], n === 1 ? FRAME : plate);
  g.part().at([4.4, 0, 22.2], { pitch: 0.22 }, () => g.box([0, 0, 0], [1.4, 4.8 + n * 0.5, 3.4], plate));
  // 병과 띠와 가슴등
  g.part().box([6.2, 0, 24.8], [0.5, 3.6, 0.8], mark);
  g.ball([6.2, 0, 21.4], [0.8, 1.5, 1.1], lamp);
  // 등짐: 동력부와 배기관 둘
  g.part().box([-5.6, 0, 23], [2.6 + n * 0.3, 4.8, 4.6 + n * 0.3], FRAME);
  for (const s of [-1, 1]) {
    g.part().limb([-7, s * 3.4, 23], 1.3, [-11, s * 5.4, 28 + n * 0.5], 1.2, BARREL);
    g.ball([-11.6, s * 5.7, 28.8 + n * 0.5], 0.9, n === 1 ? SOOTY : lamp);
  }
}

/** 조종 대원의 머리. 1단계는 쇠틀 사이로 맨 철모가, 3단계는 장갑 두건 속 바이저만 보인다 */
function head(g: Rig, l: MechLook, plate: Material, lamp: Material): void {
  const n = l.stage;
  g.part().ball([1.6, 0, 31.4], [3.3, 3.3, 3.4], n === 3 ? plate : FRAME);
  g.part().limb([4.6, -2.3, 31.2], 1.15, [4.6, 2.3, 31.2], 1.15, lamp);
  if (n === 1) {
    // 쇠틀
    for (const s of [-1, 1]) g.part().joint([3.6, s * 4.8, 26.6], [2.2, s * 4.6, 35.2], [-3, s * 3.6, 32], [0.6, 0.6, 0.6], plate);
    g.limb([2.2, -4.6, 35.4], 0.6, [2.2, 4.6, 35.4], 0.6, plate);
  } else {
    // 목을 둘러싼 판
    g.part().box([4.2, 0, 27], [1, 4.2, 1.2], plate);
    for (const s of [-1, 1]) g.part().box([0.6, s * 4.6, 28.4], [3.6, 0.9, 1.7 + n * 0.3], plate);
    if (n === 3) {
      g.part().at([0.6, 0, 34.8], { pitch: 0.12 }, () => g.box([0, 0, 0], [3.8, 1.1, 1.1], plate)); // 볏
      g.part().limb([-2.4, 3, 32], 0.45, [-3.6, 3.4, 40], 0.4, BARREL); // 안테나
      g.ball([-3.6, 3.4, 40.4], 0.8, lamp);
    }
  }
}

function shoulders(g: Rig, l: MechLook, p: MechPose, plate: Material, lamp: Material): void {
  const n = l.stage;
  const mark = classMat(l.classId);
  for (const s of [-1, 1]) {
    const w = 2.6 + n * 0.55;
    g.part().ball([0, s * 8, 25.4], 2.6, JOINT);
    g.part().at([0, s * (10.6 + n * 0.5), 26.2 + n * 0.2], { roll: s * (0.16 + n * 0.05) }, () => {
      g.box([0, 0, 0], [3.4 + n * 0.55, w, 2 + n * 0.45], plate);
      // 왼쪽 어깨판 윗면 = 원래 병과의 색
      if (s < 0) g.box([0.2, 0, 2.2 + n * 0.45], [2.6 + n * 0.4, w * 0.72, 0.5], mark);
      if (n === 3) g.box([3.9, 0, -0.6], [0.5, w * 0.6, 0.6], lamp);
    });
  }
  const up = p.name === 'launch' ? 2.4 : 0;
  if (l.gear.shoulder === 'grenade') {
    // 네 구멍 유탄 상자 (왼쪽 어깨 뒤)
    g.part().at([-5, -11, 31 + up], { pitch: -0.3 }, () => {
      g.box([0, 0, 0], [4, 2.7, 2.2], FRAME);
      for (const y of [-1.2, 1.2]) for (const z of [-0.9, 0.9]) g.ball([4.1, y, z], 0.85, up ? PILOT_FLAME : SOOTY);
    });
  } else if (l.gear.shoulder === 'mist') {
    // 수리 안개 통 두 개와 분사구
    for (const y of [-13, -9.8]) g.part().limb([-5, y, 27], 1.6, [-5, y, 32.4 + up * 0.4], 1.6, l.stage === 3 ? plate : BARREL);
    g.part().box([-5, -11.4, 30], [1.9, 3.4, 0.6], MIST);
    if (up) g.part().ball([-5, -11.4, 35.6], [2, 3, 1.2], MIST);
  }
  if (l.gear.back === 'mine') {
    // 등 오른쪽의 원반 거치대
    for (let i = 0; i < 3; i++) {
      g.part().ball([-8.8, 5.4, 19 + i * 3.6], [2.4, 2.7, 1.2], FRAME);
      g.ball([-10.4, 5.4, 19.4 + i * 3.6], [0.8, 0.9, 0.7], lamp);
    }
  } else if (l.gear.back === 'shock') {
    // 등의 방전 기둥 둘
    for (const s of [-1, 1]) {
      g.part().limb([-8.6, s * 6, 22], 1.1, [-9.6, s * 7, 35], 0.8, BARREL);
      for (let i = 0; i < 3; i++) g.ball([-8.9 - i * 0.25, s * (6.2 + i * 0.25), 25.4 + i * 3.6], [1.7, 1.7, 0.75], p.name === 'slam' ? COIL : lamp);
    }
  }
}

/** 계급 도장과 장교 장식의 흰 칠 */
const RANK_PAINT = mat('#6f7780', '#a9b2bc', '#e9edf1', '#ffffff');

/**
 * 장교 표시 (18 문서 4.4절). 계급이 오르면 하나씩 는다:
 * 소위 = 오른쪽 어깨판의 계급 도장(막대 1)과 두 어깨판의 흰 테두리 → 중위 = 막대 2와 등의 긴 안테나·깃 →
 * 대위 = 마름모 1과 허리 양옆의 자락 판 → 소령 = 마름모 2, 왼쪽 어깨의 망토 판, 투구의 흰 볏.
 */
function officerMarks(g: Rig, l: MechLook): void {
  const og = l.officer ?? 0;
  if (!og) return;
  const n = l.stage;
  const w = 2.6 + n * 0.55;
  for (const s of [-1, 1]) {
    g.part().at([0, s * (10.6 + n * 0.5), 26.2 + n * 0.2], { roll: s * (0.16 + n * 0.05) }, () => {
      const top = 2 + n * 0.45;
      // 바깥 테두리
      g.box([0, s * (w + 0.1), top - 0.5], [3.6 + n * 0.55, 0.5, 0.6], RANK_PAINT);
      g.box([3.5 + n * 0.55, 0, top - 0.5], [0.5, w + 0.1, 0.6], RANK_PAINT);
      if (s < 0) return;
      // 도장: 막대(소위·중위) 또는 마름모(대위·소령)
      const count = og === 1 || og === 3 ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const x = count === 1 ? 0 : i * 2.6 - 1.3;
        if (og <= 2) g.part().box([x, -0.2, top + 0.4], [0.6, w * 0.62, 0.45], RANK_PAINT);
        else g.part().at([x, -0.2, top + 0.4], { yaw: Math.PI / 4 }, () => g.box([0, 0, 0], [1.05, 1.05, 0.45], RANK_PAINT));
      }
    });
  }
  if (og >= 2) {
    // 등의 긴 안테나와 깃
    g.part().limb([-6.4, -2.4, 27], 0.5, [-8.2, -3, 42.6], 0.4, BARREL);
    g.part().box([-10, -3, 41.4], [1.7, 0.35, 1.2], RANK_PAINT);
    g.part().box([-9.6, -3, 39.7], [1.2, 0.35, 0.5], classMat(l.classId));
  }
  if (og >= 3) {
    // 허리 양옆과 뒤의 자락 판 (흰 밑단)
    for (const s of [-1, 1]) {
      g.part().box([0.2, s * 7.4, 11.6], [3.2, 0.7, 2.8], FRAME);
      g.part().box([0.2, s * 7.6, 9.2], [3.4, 0.8, 0.7], RANK_PAINT);
    }
    g.part().box([-3.6, 0, 11.6], [0.7, 5.6, 2.8], FRAME);
    g.part().box([-3.8, 0, 9.2], [0.8, 5.8, 0.7], RANK_PAINT);
  }
  if (og >= 4) {
    // 왼쪽 어깨에서 늘어진 망토 판과 투구의 흰 볏
    const y = -(13.6 + n * 1.05);
    g.part().box([-0.8, y, 21.4], [3.6, 0.6, 4.2], classMat(l.classId));
    g.part().box([-0.8, y - 0.1, 17.2], [3.8, 0.7, 0.6], RANK_PAINT);
    g.part().box([0.6, 0, 35.8 + (n === 3 ? 1.2 : 0)], [3.2, 0.6, 1.3], RANK_PAINT);
  }
}

/** 오른팔: 회전식 기관포 */
function gunArm(g: Rig, l: MechLook, p: MechPose, plate: Material): void {
  const light = TIER_LIGHT[l.tier];
  const slump = p.name === 'down' ? 1 : p.name === 'raise' ? 1 - p.k : p.name === 'slam' && p.k > 0 ? 0.5 : 0;
  const back = p.name === 'fire' && p.k > 0 ? 1.4 : p.name === 'punch' && p.k > 0 ? 4 : 0;
  const swing = p.name === 'walk' ? Math.cos(p.k * TAU) * 0.7 : 0;
  const y = MUZZLE[1];
  g.part().limb([0, y - 1, 24], 2.4, [1 - back * 0.4, y, 19.4], 2.2, JOINT);
  g.part().at([2 - back + swing, y, 17.8 - slump * 2], { pitch: slump * 0.7 }, () => {
    g.box([1, 0, 0], [5, 2.9, 2.9], plate);
    g.part().box([0.6, 3.2, -0.4], [3.4, 0.6, 1.9], light); // 탄통 불빛
    g.part().box([6.6, 0, 0], [1.2, 2.5, 2.5], FRAME);
    // 다발 총열
    const turn = p.name === 'fire' ? p.k * 0.6 : 0;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + turn;
      g.part().limb([7, Math.cos(a) * 1.7, Math.sin(a) * 1.7], 0.8, [18, Math.cos(a) * 1.7, Math.sin(a) * 1.7], 0.75, BARREL);
    }
    g.part().box([14.6, 0, 0], [0.8, 2.6, 2.6], FRAME);
    if (l.tier !== 'conventional') g.part().ball([18.6, 0, 0], [0.7, 1.3, 1.3], light);
  });
}

/** 왼팔: 돌진 주먹(크고 네모난 주먹) 또는 화염 방사구. 없으면 집게손 */
function toolArm(g: Rig, l: MechLook, p: MechPose, plate: Material, lamp: Material): void {
  const flamer = l.gear.arm === 'flamer';
  const y = LEFT_HAND[1];
  let elbow: Vec = [1.6, y - 1, 19];
  let hand: Vec = [6.6, y + 0.4, 15.6];
  if (p.name === 'punch') {
    elbow = p.k > 0 ? [7, y, 21.4] : [-4.4, y - 1.6, 21];
    hand = p.k > 0 ? [16, y + 3, 20] : [-3.4, y - 0.6, 16.4];
  } else if (p.name === 'flame') {
    elbow = [3, y - 0.6, 19];
    hand = [10, y + 0.8, 18];
  } else if (p.name === 'slam') {
    elbow = p.k > 0 ? [5, y - 0.6, 17] : [2, y - 1.6, 28];
    hand = p.k > 0 ? [8.6, y + 1.2, 6.4] : [5, y, 34];
  } else if (p.name === 'walk') {
    const s = Math.cos(p.k * TAU + Math.PI) * 2;
    elbow = [1.6 + s * 0.5, y - 1, 19];
    hand = [6 + s, y + 0.4, 15.6];
  } else if (p.name === 'down' || p.name === 'raise') {
    const k = p.name === 'down' ? 1 : 1 - p.k;
    hand = [6.6 + k * 1.4, y + 0.4, 15.6 - k * 5];
  }
  g.part().limb([0, y + 1, 24], 2.3, elbow, 2.1, JOINT);
  g.part().limb(elbow, 2.3, hand, 2.4, l.stage > 1 ? plate : FRAME);
  if (flamer) {
    g.part().box([hand[0] + 0.6, hand[1], hand[2]], [3, 2.5, 2.4], plate);
    g.part().limb([hand[0] + 3, hand[1], hand[2]], 1.5, [hand[0] + 7, hand[1], hand[2]], 1.1, SOOTY);
    g.ball([hand[0] + 7.8, hand[1], hand[2]], p.name === 'flame' ? 1.8 : 0.9, PILOT_FLAME);
    // 연료통
    g.part().limb([hand[0] - 2.4, hand[1] - 2.8, hand[2] - 0.6], 1.3, [hand[0] + 2, hand[1] - 2.8, hand[2] - 0.6], 1.3, SOOTY);
  } else if (l.gear.arm === 'fist') {
    g.part().box([hand[0] + 1.6, hand[1], hand[2]], [3.6, 3.6, 3.4], plate);
    g.part().box([hand[0] + 5.4, hand[1], hand[2]], [0.9, 3.2, 2.8], FRAME); // 마디 판
    g.part().box([hand[0] - 0.6, hand[1] - 3.8, hand[2]], [2, 0.6, 1], p.name === 'punch' ? COIL : lamp);
  } else {
    g.part().ball(hand, 2.4, FRAME);
    for (const s of [-1, 1]) g.part().limb([hand[0] + 1, hand[1] + s * 1.4, hand[2]], 1, [hand[0] + 4.4, hand[1] + s * 1, hand[2] - 0.4], 0.8, FRAME);
  }
}

export function drawMechBody(g: Rig, l: MechLook, p: MechPose): void {
  const plate = PLATES[l.stage];
  const off = p.name === 'down' || (p.name === 'raise' && p.k < 0.5);
  const lamp = off ? DEAD_LAMP : LAMP;
  const f = frameOf(p);
  legsOf(g, l, p, f, plate);
  g.at([f.dx, 0, 14 + f.dz], { pitch: f.pitch, roll: f.roll }, () =>
    g.at([0, 0, -14], {}, () => {
      torso(g, l, plate, lamp);
      head(g, l, plate, lamp);
      shoulders(g, l, p, plate, lamp);
      officerMarks(g, l);
      toolArm(g, l, p, plate, lamp);
      gunArm(g, l, p, plate);
    }),
  );
}

/** 외형 하나의 한 자세·한 방향 */
export function bakeMech(l: MechLook, pose: MechPose, dir: number): Pixels {
  const g = new Rig();
  g.at([0, 0, 0], { scale: MECH_SCALE }, () => drawMechBody(g, l, pose));
  return rasterize(g, (dir / MECH_DIRS) * TAU, { cell: MECH_CELL, ground: MECH_GROUND, shadow: [15, 7], outline: '#07070c', outlinePx: 1 });
}

/** 몸 좌표 → 셀 가운데에서 벗어난 화면 자리 (아트 픽셀). 총구 섬광·분사 효과를 붙일 때 쓴다 */
export function mechPoint(which: 'muzzle' | 'hand' | 'shoulder', dir: number): [number, number] {
  return mechSpot(which === 'muzzle' ? MUZZLE : which === 'hand' ? LEFT_HAND : SHOULDER_TUBE, dir);
}

/** 몸 좌표 한 점의 화면 자리 (아트 픽셀, 셀 가운데 기준) */
export function mechSpot([x, y, z]: Vec, dir: number): [number, number] {
  const a = (dir / MECH_DIRS) * TAU;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = MECH_SCALE;
  return [(c * x - s * y) * k, MECH_GROUND + ((s * x + c * y) * 0.5 - z * 0.866) * k];
}

/** 막아서기의 어깨 등 자리 (몸 좌표): 두 어깨판 윗면에 안쪽부터 번갈아 놓는다 */
export function mechLampSpot(i: number, stage: MechStage): Vec {
  const side = i % 2 ? 1 : -1;
  return [1.2, side * (9.4 + stage * 0.5 + Math.floor(i / 2) * 3.4), 29.4 + stage * 0.65];
}

/** 등 분사구 자리 (몸 좌표) */
export const MECH_JETS: readonly Vec[] = [[-11.6, -5.7, 28.8], [-11.6, 5.7, 28.8]];

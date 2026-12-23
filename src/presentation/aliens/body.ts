// 외계인 몸을 짜는 공용 부품: 자세 형식, 걷는 다리, 휘두르는 팔, 감각 띠, 계통 색.
// 색 예약(03 적 설계 2.11): 대원 파랑·시료 청록·후송 초록·목표 금색은 몸에 쓰지 않는다. 자홍 = 정신, 연두 = 외계 무기, 진홍 = 위험.
import { glow, mat, type Material, type Rig, type Vec } from './raster';

/**
 * 자세. move = 이동(k 는 0~1 걸음 위상), wind = 공격 준비, strike = 공격, hurt = 맞음, die = 쓰러짐(k 1 = 바닥)
 */
export type PoseName = 'move' | 'wind' | 'strike' | 'hurt' | 'die';
export interface Pose {
  name: PoseName;
  k: number;
}

/** 같은 몸에 덧붙는 변화 */
export interface Trim {
  /** 정예: 장비와 덧판이 붙는다 */
  elite?: boolean;
  /** 무리장: 감각 띠 두 줄과 볏 */
  leader?: boolean;
  /** 굳음: 무리장을 잃은 무리원. 띠와 눈의 빛이 꺼지고 몸이 회색이 된다 (굽는 단계에서 색만 바꾼다) */
  frozen?: boolean;
  /** 혼성 계통(챕터 6~7): 둥지 덩굴이 몸을 감고 자란다 */
  nest?: boolean;
  /** 겉모습 단계: 보스 0~2, 갑주 돌격체 0~1(갑주 깨짐), 상태가 있는 적은 상태 번호 */
  stage?: number;
}

export type Draw = (g: Rig, pose: Pose, trim: Trim) => void;

export const TAU = Math.PI * 2;

// ---------- 색 ----------
export const SKIN = mat('#45405a', '#6f6a85', '#a7a3b8', '#d6d2e4');
export const SUIT = mat('#211c30', '#372f4c', '#52486c', '#75699a');
export const PLATE = mat('#261d30', '#3a2e48', '#5b4a6e', '#8674a0');
export const PSI = glow('#e070ff', '#ffd6ff');
export const PSI_DIM = mat('#5a2f6e', '#7a3f96', '#9a4fbc', '#c06ade');
export const FLAME = glow('#ffb347', '#fff0c2');
export const PLASMA = glow('#a6ff4d', '#f4ffe0');
export const TUBE = mat('#1f232c', '#2d313d', '#474d5e', '#6d7488');
export const RED = glow('#ff5a4a', '#ffd0c8');
export const CRIMSON = glow('#ff3d6e', '#ffd0d8');
export const IVORY = mat('#6e6450', '#a89c7a', '#d9cfae', '#f3ecd2');
export const FLESH = mat('#5a1c28', '#8a2834', '#b8323c', '#e0606a');
export const SPORE = glow('#ff8a8a', '#ffe0dc');
export const STEEL = mat('#3b4048', '#646c76', '#9aa3ad', '#cdd4dc');
export const IRON = mat('#1c1f25', '#2c3037', '#484e58', '#6d7682');
export const LENS = glow('#ff9a3c', '#ffe0b0');
export const VINE = mat('#341a42', '#4a2660', '#6b3a86', '#9458b4');
/** 정예 장비: 검붉은 덧판 */
export const VETERAN = mat('#3a0f18', '#5e1a26', '#8e2a38', '#c8505a');

// ---------- 자세 도우미 ----------
export const isMove = (p: Pose): boolean => p.name === 'move';
/** 걸음 위상 (이동이 아니면 멈춘 다리) */
export function gait(p: Pose): number {
  return p.name === 'move' ? p.k * TAU : 0;
}

/** 자세에 맞춰 몸 전체를 기울이고 넘어뜨린다. hover 는 떠 있는 높이(죽으면 떨어진다) */
export function stance(g: Rig, p: Pose, hover: number, body: () => void): void {
  if (p.name === 'die') {
    // 뒤로 넘어가 등을 바닥에 댄다. 떠 있던 것은 떨어지며 옆으로 기운다
    if (hover > 0) g.at([-p.k * 2, 0, hover * (1 - p.k)], { roll: p.k * 0.5, pitch: -p.k * 0.3 }, body);
    else g.at([-p.k * 1.5, 0, p.k * 1.5], { pitch: -p.k * 1.45, roll: p.k * 0.25 }, body);
    return;
  }
  const pitch = p.name === 'hurt' ? -0.32 : p.name === 'wind' ? -0.14 : p.name === 'strike' ? 0.3 : 0;
  const x = p.name === 'hurt' ? -1.2 : p.name === 'wind' ? -0.8 : p.name === 'strike' ? 1.2 : 0;
  g.at([x, 0, hover], { pitch }, body);
}

/** 네발·기는 몸: 뒤로 넘어지지 않고 주저앉으며 옆으로 기운다. r = 몸 반지름(px) */
export function topple(g: Rig, p: Pose, r: number, body: () => void): void {
  if (p.name === 'die') g.at([0, 0, -p.k * r * 0.16], { roll: p.k * 0.55 }, body);
  else if (p.name === 'hurt') g.at([-r * 0.1, 0, 0], { pitch: -0.12 }, body);
  else body();
}

export interface LegSpec {
  hip: number;
  width: number;
  stride: number;
  lift: number;
  r: number;
  /** 무릎이 앞(+)·뒤(-)로 꺾이는 정도 */
  knee?: number;
  /** 발 크기 */
  foot?: number;
  x?: number;
}

/** 두 다리 걷기 */
export function legs(g: Rig, p: Pose, s: LegSpec, m: Material, footMat: Material = m): void {
  const a = gait(p);
  const x0 = s.x ?? 0;
  for (const side of [-1, 1]) {
    const f = a + (side > 0 ? Math.PI : 0);
    const planted = p.name !== 'move';
    const fx = x0 + (planted ? side * s.stride * 0.55 : Math.cos(f) * s.stride);
    const fz = planted ? 0 : Math.max(0, Math.sin(f)) * s.lift;
    const foot = s.foot ?? s.r * 1.15;
    const hip: Vec = [x0, side * s.width, s.hip];
    const end: Vec = [fx, side * s.width * 1.15, fz + foot * 0.8];
    const knee: Vec = [(hip[0] + end[0]) / 2 + (s.knee ?? s.r), side * s.width * 1.3, (hip[2] + end[2]) / 2 + 0.3];
    g.part().joint(hip, knee, end, [s.r * 1.15, s.r, s.r * 0.85], m);
    g.ball([fx + foot * 0.5, side * s.width * 1.15, fz + foot * 0.55], [foot * 1.35, foot * 0.9, foot * 0.65], footMat);
  }
}

export interface ArmSpec {
  /** 어깨 자리 [x, y(바깥쪽 양수), z] */
  shoulder: Vec;
  /** 팔 길이 (어깨 → 손) */
  reach: number;
  r: number;
  /** 손 재질·크기 */
  hand?: Material;
  handR?: number;
  /** 갈퀴 손가락 */
  claw?: Material;
  /** 이 쪽 팔만 (-1 왼쪽, 1 오른쪽) */
  only?: -1 | 1;
}

/** 두 팔: 이동 중엔 다리와 엇갈려 흔들고, 준비 때 머리 위로 치켜들고, 공격 때 앞으로 내리친다 */
export function arms(g: Rig, p: Pose, s: ArmSpec, m: Material): void {
  const a = gait(p);
  for (const side of [-1, 1]) {
    if (s.only && s.only !== side) continue;
    const L = s.reach;
    const sh: Vec = [s.shoulder[0], side * s.shoulder[1], s.shoulder[2]];
    let el: Vec;
    let ha: Vec;
    if (p.name === 'wind') {
      const lift = 0.75 + p.k * 0.25;
      el = [sh[0] - L * 0.05, sh[1] + side * L * 0.55, sh[2] + L * 0.2 * lift];
      ha = [sh[0] + L * 0.15, sh[1] + side * L * 0.72, sh[2] + L * 0.95 * lift];
    } else if (p.name === 'strike') {
      el = [sh[0] + L * 0.5, sh[1] + side * L * 0.15, sh[2] - L * 0.05];
      ha = [sh[0] + L * 1.0, sh[1] - side * L * 0.1, sh[2] - L * 0.35];
    } else if (p.name === 'hurt') {
      el = [sh[0] + L * 0.2, sh[1] + side * L * 0.5, sh[2] + L * 0.05];
      ha = [sh[0] + L * 0.55, sh[1] + side * L * 0.75, sh[2] + L * 0.2];
    } else if (p.name === 'die') {
      el = [sh[0] - L * 0.05, sh[1] + side * L * 0.5, sh[2] + L * 0.1];
      ha = [sh[0] - L * 0.1, sh[1] + side * L * 0.8, sh[2] + L * 0.45];
    } else {
      const sw = Math.cos(a + (side > 0 ? 0 : Math.PI)) * L * 0.28;
      el = [sh[0] + L * 0.1 + sw * 0.4, sh[1] + side * L * 0.24, sh[2] - L * 0.42];
      ha = [sh[0] + L * 0.5 + sw, sh[1] + side * L * 0.1, sh[2] - L * 0.62];
    }
    g.part().joint(sh, el, ha, [s.r * 1.1, s.r * 0.9, s.r * 0.85], m);
    if (s.hand) g.ball(ha, s.handR ?? s.r * 1.5, s.hand);
    if (s.claw) {
      const cr = Math.max(0.5, s.r * 0.6);
      const len = L * 0.26;
      g.limb(ha, cr, [ha[0] + len, ha[1] + side * len * 0.5, ha[2] - len * 0.3], cr * 0.8, s.claw);
      g.limb(ha, cr, [ha[0] + len, ha[1] - side * len * 0.5, ha[2] - len * 0.5], cr * 0.8, s.claw);
    }
  }
}

/** 앞쪽 가로 감각 띠 (선발대 계통의 얼굴): 머리 앞면을 따라 굽은 빛 줄 */
export function band(g: Rig, x: number, halfW: number, z: number, r: number, m: Material, bend = 1.1): void {
  g.limb([x - bend, -halfW, z], r, [x, 0, z], r, m);
  g.limb([x, 0, z], r, [x - bend, halfW, z], r, m);
}

/** 둥지 덩굴 (혼성 계통): 등에서 솟아 어깨로 감기는 덩굴 세 가닥과 포자 하나 */
export function vines(g: Rig, z: number, w: number, back: number): void {
  g.part();
  g.limb([-back, 0, z], w * 0.2, [-back * 1.5, w * 0.35, z + w * 0.9], w * 0.13, VINE);
  g.limb([-back, -w * 0.3, z], w * 0.2, [-back * 1.35, -w * 0.9, z + w * 0.65], w * 0.13, VINE);
  g.limb([-back * 0.6, -w * 0.75, z], w * 0.17, [back * 0.9, -w * 0.2, z - w * 0.5], w * 0.15, VINE);
  g.limb([-back * 0.6, w * 0.75, z], w * 0.17, [back * 0.9, w * 0.45, z - w * 0.7], w * 0.15, VINE);
  g.ball([-back * 1.5, w * 0.35, z + w * 1.0], Math.max(0.7, w * 0.2), PSI);
}

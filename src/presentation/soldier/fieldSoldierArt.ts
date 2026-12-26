// 필드 대원 픽셀 시트 (결정 57, docs/design/10-art-direction.md) — 순수 함수: DOM 없이 RGBA 배열을 만든다.
// 장난감 병정처럼 두툼한 비율(큰 철모·넓은 견갑·짧은 다리)로 공용 요원 그림 없이 직접 그린다.
// 병과는 색을 빼도 실루엣으로 구분된다:
//   신병 = 둥근 철모·작은 배낭 / 돌격병 = 볏 달린 철모·고글·가슴 탄입대, 배낭 없음 /
//   기관총병 = 넓은 철모·뺨 보호대·큰 견갑·굵은 다리·등의 탄띠 상자 (보병·로켓병·기술병은 임시 몸: 아래 BUILDS) / 저격병 = 뾰족한 두건·밑단이 넓은 위장 망토 /
//   의무병 = 안테나·큰 의료 배낭(머리 뒤로 솟음)·완장.
// 방어구 단계(armorLook.ts)는 판 색과 견갑 크기·목 보호대·허벅지 판으로, 무기 단계는 허리 동력 전지·철모 발광으로 보인다.
// 빛은 왼쪽 위(밝은 면 한쪽 + 어두운 외곽선). 원작 그림을 보고 그리지 않은 자체 도안이며 색·비율은 [잠정].
//
// 몸집이 다른 대원(09 문서의 기계화 병사)은 BodyKind 를 늘리고 BODY_LAYOUTS·BODY_PAINTERS 에 셀 크기와
// 그리기 함수를 등록하면 같은 시트 규칙(행 = 방향, 열 = FIELD_FRAMES)으로 그릴 수 있다. 지금은 보병만 있다.
import { CLASS_COLORS } from '../../content/visuals';
import type { ClassId, WeaponTier } from '../../squad/contract';
import { GENE_INK, PSI_MARK, marksKey, type GeneLook } from '../enhanced/marks';
import { SKIN_TONES } from '../portrait/soldierLook';
import { ARMOR_PALETTES, type ArmorTier } from './armorLook';
import type { OfficerGrade } from './officerLook';

/** 몸집 종류. 'infantry' = 보병. 기계화 병사 등은 그림을 만들 때 추가한다 */
export type BodyKind = 'infantry';

export interface BodyLayout {
  /** 셀 한 변 (아트 픽셀) */
  cell: number;
  /** 구울 때 기준 판정 반지름 (실제 반지름 비율로 확대) */
  baseRadius: number;
}

export const BODY_LAYOUTS: Readonly<Record<BodyKind, BodyLayout>> = {
  infantry: { cell: 24, baseRadius: 14 },
};

/** 시트 행 = 방향 */
export const FIELD_ROWS = { down: 0, up: 1, left: 2, right: 3 } as const;

/** 시트 열 = 자세 프레임 */
export const FIELD_FRAMES = {
  idle: [0, 1],
  run: [2, 3, 4, 5],
  recoil: 6,
  reload: [7, 8],
  throw: [9, 10],
  heal: [11, 12],
  hit: 13,
  kneel: 14,
  carry: [15, 16, 17, 18],
  /** 누운 몸 (아래 행만 쓴다. 그릴 때 90° 돌린다) */
  lying: 19,
} as const;
export const FIELD_COLS = 20;

export interface FieldSoldierSpec {
  classId: ClassId;
  armor: ArmorTier;
  tier: WeaponTier;
  /** 피부색 번호 (soldierLook.skin, 초상과 같은 사람) */
  skin: number;
  body?: BodyKind;
  /** 유전자 강화의 작은 표시 (enhanced/marks.ts). 없으면 그대로 */
  gene?: GeneLook;
  /** 장교 차림 (officerLook.ts). 없거나 0 이면 보통 대원 */
  officer?: OfficerGrade;
  /** 감응병. 장교일 때만 겉모습이 달라진다 (가슴의 보라 띠) */
  psi?: boolean;
}

export function fieldSpecKey(s: FieldSoldierSpec): string {
  return `${s.body ?? 'infantry'}|${s.classId}|${s.armor}|${s.tier}|${s.skin}${marksKey({ gene: s.gene })}${s.officer ? `|o${s.officer}${s.psi ? 'p' : ''}` : s.psi ? '|p' : ''}`;
}

// ---------- 색 ----------
const OUTLINE = '#07090c';
const GLOVE = '#2a2826';
const BELT = '#3a3128';
const METAL = '#2a2f36';
const EYE = '#16161c';
const LENS = '#1d2a33';
const GLINT = '#9fe3ff';
const POUCH = '#5a4a34';
const CLOAK = ['#43593a', '#2c3c27'] as const;
const PACK = ['#6b6f5a', '#4a4d3e'] as const;
const MED_PACK = ['#e4e4dc', '#b4b4aa'] as const;
const RED = '#d8333d';
const WHITE = '#f1efe6';
const TUBE = ['#4a523e', '#323828'] as const;
/** 기관총병 등의 탄띠 상자: [몸체, 그늘, 놋쇠 탄띠] */
const AMMO_BOX = ['#46503c', '#2c3327', '#e6c452'] as const;
/** 기술병 등의 공구 상자와 접힌 포탑: [몸체, 그늘, 경고 띠] */
const TOOL_BOX = ['#69717e', '#434a55', '#ffd166'] as const;

/**
 * 임시 몸 (작업 10, 결정 109): 새 병과의 몸은 아직 없어 가장 비슷한 옛 병과의 몸을 빌린다.
 * 보병 = 신병 몸, 로켓병 = 옛 중화기병 몸(로켓 통), 기술병 = 돌격병 몸. 색과 등 장비만 병과마다 다르다.
 * 진짜 몸이 생기면 이 표와 아래의 등 장비 분기를 바꾼다.
 */
type Build = 'rookie' | 'assault' | 'heavy' | 'sniper' | 'support';
const BUILDS: Readonly<Record<ClassId, Build>> = {
  rookie: 'rookie',
  assault: 'assault',
  infantry: 'rookie',
  rocketeer: 'heavy',
  heavy: 'heavy',
  sniper: 'sniper',
  support: 'support',
  engineer: 'assault',
};
function buildOf(s: FieldSoldierSpec): Build {
  return BUILDS[s.classId];
}
/** 무기 단계 동력 전지: [몸체, 불빛] */
const CELL_COLORS: Readonly<Record<WeaponTier, readonly [string, string | null]>> = {
  conventional: ['#6a5236', null],
  laser: ['#e7ebef', '#ff5a4a'],
  pulse: ['#2b3442', '#5fd3ff'],
};
/** 밝기 처리에서 빼는 발광 색 */
const GLOWS = new Set([GENE_INK.eye, GENE_INK.vein, PSI_MARK.eye, '#ff5a4a', '#5fd3ff', '#7ff7e0', GLINT, RED]);

// ---------- 그림판 ----------
class Pad {
  readonly px: (string | null)[];
  ox = 0;
  oy = 0;
  /** 셀 밖에 찍으려던 칸 수 (검증용) */
  spill = 0;
  constructor(readonly size: number) {
    this.px = new Array(size * size).fill(null);
  }
  set(x: number, y: number, c: string): void {
    const X = x + this.ox;
    const Y = y + this.oy;
    if (X < 0 || Y < 0 || X >= this.size || Y >= this.size) {
      this.spill++;
      return;
    }
    this.px[Y * this.size + X] = c;
  }
  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return null;
    return this.px[y * this.size + x];
  }
  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  /** 이미 칠한 칸만 덧칠 */
  over(x: number, y: number, c: string): void {
    const X = x + this.ox;
    const Y = y + this.oy;
    if (this.get(X, Y) !== null) this.set(x, y, c);
  }
  at(dx: number, dy: number): void {
    this.ox = dx;
    this.oy = dy;
  }
}

// ---------- 자세 ----------
type View = 'front' | 'back' | 'side';
type Legs = 'stand' | 'run0' | 'run1' | 'run2' | 'run3' | 'kneel' | 'spread';
/** 팔 자세: hold 총 잡기 · hip 허리(탄창 꺼내기) · chest 가슴(장전) · up 머리 위(투척 준비) · forward 앞으로 뻗음(투척)
 *  · out 옆으로 벌림(피격·누움) · carry 어깨 위로(업기) · low 앞 아래(치료) */
type Arm = 'hold' | 'hip' | 'chest' | 'up' | 'forward' | 'out' | 'carry' | 'low';

interface Pose {
  legs: Legs;
  /** 윗몸 이동: fwd = 보는 쪽으로(+) / 뒤로(−), lift = 위로(+) */
  fwd: number;
  lift: number;
  /** 머리만 추가 이동 (fwd) */
  headFwd: number;
  near: Arm;
  far: Arm;
}

const P = (legs: Legs, near: Arm, far: Arm, fwd = 0, lift = 0, headFwd = 0): Pose => ({ legs, near, far, fwd, lift, headFwd });

/** FIELD_FRAMES 순서의 자세 */
const POSES: readonly Pose[] = [
  P('stand', 'hold', 'hold'), // 0 서 있기
  P('stand', 'hold', 'hold', 0, -1), // 1 숨 내쉼
  P('run0', 'hold', 'hold', 0, 0), // 2 달리기
  P('run1', 'hold', 'hold', 0, 1),
  P('run2', 'hold', 'hold', 0, 0),
  P('run3', 'hold', 'hold', 0, 1),
  P('stand', 'hold', 'hold', -1, 0), // 6 사격 반동
  P('stand', 'hip', 'hold'), // 7 장전: 허리에서 탄 꺼냄
  P('stand', 'chest', 'hold', 0, 0, 0), // 8 장전: 총에 끼움
  P('stand', 'up', 'hold', -1, 0, -1), // 9 투척 준비
  P('stand', 'forward', 'hold', 1, 0, 1), // 10 투척
  P('kneel', 'low', 'low', 1), // 11 치료
  P('kneel', 'chest', 'low', 1), // 12
  P('stand', 'out', 'out', -1, 0, -1), // 13 피격
  P('kneel', 'hold', 'hold'), // 14 무릎 쏴
  P('run0', 'carry', 'carry', 1, -1), // 15 업고 가기 (몸을 숙임)
  P('run1', 'carry', 'carry', 1, 0),
  P('run2', 'carry', 'carry', 1, -1),
  P('run3', 'carry', 'carry', 1, 0),
  P('spread', 'out', 'out'), // 19 누움
];

interface Colors {
  fab: string;
  fabS: string;
  trim: string;
  a: string;
  aS: string;
  aHi: string;
  glow: string | null;
  skin: string;
  skinS: string;
  cell: readonly [string, string | null];
}

function colorsOf(s: FieldSoldierSpec): Colors {
  const c = CLASS_COLORS[s.classId];
  const a = ARMOR_PALETTES[s.armor];
  const sk = SKIN_TONES[((s.skin % SKIN_TONES.length) + SKIN_TONES.length) % SKIN_TONES.length];
  return { fab: c.main, fabS: c.shade, trim: c.accent, a: a.main, aS: a.shade, aHi: a.hi, glow: a.glow, skin: sk[0], skinS: sk[1], cell: CELL_COLORS[s.tier] };
}

// ---------- 다리 ----------
function legsFront(p: Pad, s: FieldSoldierSpec, c: Colors, legs: Legs): void {
  const heavy = buildOf(s) === 'heavy';
  const lx = heavy ? 7 : 8;
  const rx = 13;
  const w = heavy ? 4 : 3;
  const leg = (x: number, top: number, bottom: number, shade: boolean): void => {
    p.rect(x, top, w, Math.max(0, bottom - top - 1), shade ? c.fabS : c.fab);
    p.rect(x, bottom - 1, w, 2, GLOVE); // 장화
    if (s.armor >= 1) p.rect(x, top + 1, w, 1, c.a); // 무릎 보호대
    if (s.armor >= 2) p.rect(x, top, w, 1, c.aS); // 허벅지 판
  };
  if (legs === 'kneel') {
    leg(lx, 19, 21, false);
    p.rect(rx, 20, w, 2, GLOVE);
    p.rect(rx, 19, w, 1, s.armor >= 1 ? c.a : c.fabS);
    return;
  }
  if (legs === 'spread') {
    leg(lx - 1, 17, 21, false);
    leg(rx + 1, 17, 21, true);
    return;
  }
  const liftL = legs === 'run0' ? 1 : 0;
  const liftR = legs === 'run2' ? 1 : 0;
  leg(lx, 17, 21 - liftL, false);
  leg(rx, 17, 21 - liftR, true);
}

function legsSide(p: Pad, s: FieldSoldierSpec, c: Colors, legs: Legs): void {
  const w = buildOf(s) === 'heavy' ? 3 : 2;
  // 뒤 다리(그늘) → 앞 다리
  const seg = (x: number, y: number, h: number, shade: boolean): void => p.rect(x, y, w, h, shade ? c.fabS : c.fab);
  const boot = (x: number, y: number, len: number): void => p.rect(x, y, len, 2, GLOVE);
  switch (legs) {
    case 'run0':
    case 'run2': {
      const back = legs === 'run0';
      // 뒤로 뻗은 다리
      seg(10, 17, 2, back);
      seg(8, 19, 1, back);
      boot(7, 19, 3);
      // 앞으로 뻗은 다리
      seg(12, 17, 2, !back);
      seg(13, 19, 1, !back);
      boot(13, 20, 4);
      if (s.armor >= 1) p.rect(13, 18, w, 1, c.a);
      break;
    }
    case 'run1':
    case 'run3': {
      const back = legs === 'run1';
      seg(10, 17, 2, back); // 접어 든 다리
      boot(9, 19, 3);
      seg(12, 17, 3, !back); // 디딘 다리
      boot(12, 20, 4);
      if (s.armor >= 1) p.rect(12, 18, w, 1, c.a);
      break;
    }
    case 'kneel':
      // 앞 무릎은 세우고 뒷무릎은 땅에
      p.rect(12, 19, 4, w, c.fab); // 허벅지 (가로)
      seg(15, 20, 1, false);
      boot(15, 21, 3);
      p.rect(9, 21, 4, 1, c.fabS); // 땅에 댄 정강이
      boot(6, 20, 3);
      if (s.armor >= 1) p.rect(14, 19, 2, 1, c.a);
      break;
    default:
      seg(10, 17, 3, true);
      seg(12, 17, 3, false);
      boot(10, 20, 5);
      if (s.armor >= 1) p.rect(12, 18, w, 1, c.a);
  }
}

// ---------- 팔 ----------
/** 앞·뒤 모습 팔. side = -1 화면 왼쪽 팔, +1 오른쪽 팔 */
function armFront(p: Pad, s: FieldSoldierSpec, c: Colors, arm: Arm, side: -1 | 1, view: View): void {
  const heavy = buildOf(s) === 'heavy';
  const sx = side < 0 ? (heavy ? 4 : 5) : heavy ? 18 : 17; // 어깨 아래 팔 위치 (2칸 폭의 왼쪽 x)
  const sleeve = side < 0 ? c.fab : c.fabS;
  const hand = view === 'back' ? null : GLOVE;
  const block = (x: number, y: number, w: number, h: number, col: string): void => {
    const X = side < 0 ? x : 24 - x - w;
    p.rect(X, y, w, h, col);
  };
  switch (arm) {
    case 'hold':
      p.rect(sx, 11, 2, 3, sleeve);
      block(7, 13, 2, 2, sleeve);
      if (hand) block(9, 14, 2, 1, hand);
      break;
    case 'hip':
      p.rect(sx, 11, 2, 5, sleeve);
      if (hand) p.rect(sx, 16, 2, 1, hand);
      break;
    case 'chest':
      p.rect(sx, 11, 2, 2, sleeve);
      block(7, 12, 3, 2, sleeve);
      if (hand) block(10, 11, 2, 2, hand);
      break;
    case 'up':
      p.rect(sx, 6, 2, 6, sleeve);
      if (hand) p.rect(sx, 4, 2, 2, hand);
      break;
    case 'forward':
      p.rect(sx, 11, 2, 3, sleeve);
      block(6, 14, 2, 2, sleeve);
      if (hand) block(6, 16, 2, 2, hand);
      break;
    case 'out':
      block(2, 11, 4, 2, sleeve);
      if (hand) block(0, 11, 2, 2, hand);
      break;
    case 'carry':
      p.rect(sx, 8, 2, 4, sleeve);
      if (hand) p.rect(sx, 7, 2, 1, hand);
      break;
    case 'low':
      p.rect(sx, 11, 2, 3, sleeve);
      block(7, 14, 2, 3, sleeve);
      if (hand) block(8, 17, 2, 1, hand);
      break;
  }
  // 의무병 완장 (왼쪽 팔)
  if (buildOf(s) === 'support' && side < 0 && arm !== 'out' && arm !== 'up') {
    p.rect(sx, 12, 2, 1, WHITE);
    p.set(sx + (view === 'back' ? 1 : 0), 12, RED);
  }
}

/** 옆모습 팔 (오른쪽을 본다). near = 앞팔, far = 몸 뒤 팔(그늘) */
function armSide(p: Pad, s: FieldSoldierSpec, c: Colors, arm: Arm, near: boolean): void {
  const sl = near ? c.fab : c.fabS;
  const d = near ? 0 : -1; // 뒤 팔은 한 칸 뒤
  const r = (x: number, y: number, w: number, h: number, col: string): void => p.rect(x + d, y, w, h, col);
  switch (arm) {
    case 'hold':
      r(11, 11, 2, 3, sl);
      r(13, 13, 2, 2, sl);
      r(15, 13, 1, 2, GLOVE);
      break;
    case 'hip':
      r(11, 11, 2, 5, sl);
      r(11, 16, 2, 1, GLOVE);
      break;
    case 'chest':
      r(11, 11, 2, 2, sl);
      r(12, 13, 2, 1, sl);
      r(14, 12, 1, 2, GLOVE);
      break;
    case 'up':
      r(10, 7, 2, 5, sl);
      r(9, 4, 2, 3, sl);
      r(8, 3, 2, 1, GLOVE);
      break;
    case 'forward':
      r(11, 11, 6, 2, sl);
      r(17, 11, 2, 2, GLOVE);
      break;
    case 'out':
      r(7, 10, 5, 2, sl);
      r(5, 9, 2, 2, GLOVE);
      break;
    case 'carry':
      r(11, 8, 2, 4, sl);
      r(12, 7, 2, 1, GLOVE);
      break;
    case 'low':
      r(11, 11, 2, 3, sl);
      r(13, 14, 2, 3, sl);
      r(15, 17, 2, 1, GLOVE);
      break;
  }
  if (near && buildOf(s) === 'support' && arm !== 'out' && arm !== 'up') {
    p.rect(11, 12, 2, 1, WHITE);
    p.set(12, 12, RED);
  }
}

// ---------- 등 장비 (몸 뒤) ----------
function backGearBehindFront(p: Pad, s: FieldSoldierSpec, view: View): void {
  if (s.classId === 'rocketeer') {
    // 어깨 위로 솟은 로켓 통 (앞모습: 오른쪽 어깨 뒤, 뒷모습: 왼쪽)
    const x = view === 'back' ? 2 : 19;
    p.rect(x, 2, 3, 10, TUBE[0]);
    p.rect(x, 5, 3, 1, TUBE[1]);
    p.rect(x, 9, 3, 1, TUBE[1]);
    p.rect(x, 1, 3, 1, METAL);
  } else if (s.classId === 'heavy' && view === 'front') {
    // 어깨 너머로 보이는 탄띠 상자 모서리 (왼쪽 어깨 뒤)
    p.rect(4, 7, 5, 4, AMMO_BOX[0]);
    p.rect(4, 7, 5, 1, AMMO_BOX[1]);
    p.rect(5, 9, 3, 1, AMMO_BOX[2]);
  } else if (s.classId === 'engineer') {
    // 등에 접어 멘 포탑: 어깨 위로 솟은 총열과 접은 다리 (앞모습: 왼쪽 어깨 뒤, 뒷모습: 오른쪽)
    const x = view === 'back' ? 18 : 4;
    p.rect(x, 3, 2, 8, TOOL_BOX[1]);
    p.rect(x, 2, 2, 2, TOOL_BOX[0]);
    p.rect(x, 6, 2, 1, TOOL_BOX[2]);
    p.rect(view === 'back' ? x - 2 : x + 2, 6, 1, 5, METAL);
  } else if (s.classId === 'infantry' && view === 'front') {
    // 배낭 위에 가로로 얹은 모포 말이 (목 양옆으로 끝이 보인다. 신병과 실루엣으로 갈린다)
    p.rect(5, 8, 14, 2, PACK[0]);
    p.rect(5, 9, 14, 1, PACK[1]);
  } else if (buildOf(s) === 'support' && view === 'front') {
    // 머리 뒤로 솟은 의료 배낭 윗부분
    p.rect(6, 8, 12, 3, MED_PACK[1]);
    p.rect(6, 8, 12, 1, MED_PACK[0]);
  } else if (buildOf(s) === 'sniper') {
    // 망토 밑단 (다리 뒤)
    for (let y = 12; y <= 19; y++) {
      const half = y < 15 ? 6 : 7;
      for (let x = 12 - half; x < 12 + half; x++) {
        if (y >= 18 && x > 7 && x < 16) continue; // 밑단 갈라짐
        p.set(x, y, (x + y) % 3 === 0 ? CLOAK[1] : CLOAK[0]);
      }
    }
  }
}

function backGearSide(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  switch (buildOf(s)) {
    case 'heavy':
      if (s.classId === 'rocketeer') {
        for (let y = 2; y <= 14; y++) p.rect(7 - Math.floor((14 - y) / 7), y, 3, 1, y === 5 || y === 10 ? TUBE[1] : TUBE[0]);
        p.rect(6, 1, 3, 1, METAL);
        p.rect(7, 11, 3, 4, PACK[1]);
      } else {
        // 탄띠 상자: 등에 붙은 네모 상자와 어깨로 넘어오는 놋쇠 탄띠
        p.rect(4, 9, 5, 8, AMMO_BOX[0]);
        p.rect(4, 9, 5, 1, AMMO_BOX[1]);
        p.rect(4, 16, 5, 1, AMMO_BOX[1]);
        p.rect(5, 12, 3, 1, AMMO_BOX[2]);
        p.rect(7, 8, 4, 1, AMMO_BOX[2]);
      }
      break;
    case 'support':
      p.rect(5, 10, 4, 7, MED_PACK[0]);
      p.rect(5, 16, 4, 1, MED_PACK[1]);
      p.rect(6, 12, 2, 3, RED);
      p.rect(5, 13, 4, 1, RED);
      p.rect(6, 2, 1, 8, METAL); // 안테나
      p.set(6, 1, GLINT);
      break;
    case 'sniper':
      for (let y = 10; y <= 19; y++) {
        const x0 = 8 - Math.floor((y - 10) / 3);
        for (let x = x0; x <= 10; x++) p.set(x, y, (x + y) % 3 === 0 ? CLOAK[1] : CLOAK[0]);
      }
      break;
    case 'rookie':
      p.rect(7, 11, 3, 4, PACK[0]);
      p.rect(7, 14, 3, 1, PACK[1]);
      if (s.classId === 'infantry') {
        // 배낭 위의 모포 말이
        p.rect(6, 8, 4, 3, PACK[0]);
        p.rect(6, 10, 4, 1, PACK[1]);
      }
      break;
    case 'assault':
      if (s.classId === 'engineer') {
        // 공구 상자 위에 접어 얹은 포탑: 뒤로 비스듬히 솟은 총열
        p.rect(5, 11, 5, 6, TOOL_BOX[0]);
        p.rect(5, 16, 5, 1, TOOL_BOX[1]);
        p.rect(5, 13, 5, 1, TOOL_BOX[2]);
        p.rect(6, 6, 2, 5, TOOL_BOX[1]);
        p.rect(5, 3, 2, 4, TOOL_BOX[1]);
        p.rect(5, 2, 2, 1, TOOL_BOX[0]);
        p.rect(8, 8, 1, 3, METAL);
      }
      break;
  }
  void c;
}

// ---------- 몸통·머리 ----------
function torsoFront(p: Pad, s: FieldSoldierSpec, c: Colors, view: View): void {
  const heavy = buildOf(s) === 'heavy';
  const x0 = heavy ? 6 : 7;
  const w = heavy ? 12 : 10;
  p.rect(10, 10, 4, 1, c.fabS); // 목
  p.rect(x0, 11, w, 5, c.fab);
  // 조끼·흉갑
  if (buildOf(s) === 'sniper' && view === 'front') {
    // 망토 앞자락 사이로 보이는 흉갑
    p.rect(x0, 11, w, 5, CLOAK[0]);
    p.rect(10, 11, 4, 4, c.a);
    p.rect(10, 14, 4, 1, c.aS);
  } else if (view === 'back') {
    p.rect(x0 + 1, 11, w - 2, 4, c.a);
  } else {
    p.rect(x0 + 1, 11, w - 2, 4, c.a);
    p.rect(x0 + 1, 13, w - 2, 1, c.aS);
    if (s.armor === 0) {
      p.rect(9, 13, 2, 1, c.aS);
      p.rect(13, 13, 2, 1, c.aS);
    }
    if (c.glow) p.rect(11, 12, 2, 1, c.glow);
  }
  if (s.armor >= 2) p.rect(9, 10, 6, 1, c.a); // 목 보호대
  // 허리띠와 무기 단계 동력 전지(오른쪽 허리)
  p.rect(x0, 16, w, 1, BELT);
  if (view !== 'back') {
    p.rect(11, 16, 2, 1, '#8a7a52');
    p.rect(14, 15, 2, 2, c.cell[0]);
    if (c.cell[1]) p.set(15, 15, c.cell[1]);
  } else {
    p.rect(8, 15, 2, 2, c.cell[0]);
    if (c.cell[1]) p.set(8, 15, c.cell[1]);
  }
  // 돌격병 가슴 탄입대
  if (buildOf(s) === 'assault' && view === 'front') {
    for (const x of [8, 11, 14]) {
      p.rect(x, 13, 2, 2, POUCH);
      p.set(x, 13, '#7a6448');
    }
  }
  // 뒷모습 등 장비
  if (view === 'back') {
    if (buildOf(s) === 'rookie') {
      p.rect(9, 11, 6, 5, PACK[0]);
      p.rect(9, 15, 6, 1, PACK[1]);
      p.rect(10, 12, 4, 1, PACK[1]);
      if (s.classId === 'infantry') {
        // 배낭 위의 모포 말이 (어깨보다 넓다)
        p.rect(5, 9, 14, 2, PACK[0]);
        p.rect(5, 10, 14, 1, PACK[1]);
        p.set(8, 9, c.trim);
        p.set(15, 9, c.trim);
      }
    } else if (buildOf(s) === 'support') {
      p.rect(7, 9, 10, 8, MED_PACK[0]);
      p.rect(7, 16, 10, 1, MED_PACK[1]);
      p.rect(11, 10, 2, 6, RED);
      p.rect(9, 12, 6, 2, RED);
      p.rect(15, 1, 1, 8, METAL);
      p.set(15, 0, GLINT);
    } else if (s.classId === 'engineer') {
      // 공구 상자 (경고 띠) — 접힌 포탑은 몸 뒤 그림이 어깨 위로 올린다
      p.rect(8, 10, 8, 6, TOOL_BOX[0]);
      p.rect(8, 15, 8, 1, TOOL_BOX[1]);
      p.rect(8, 12, 8, 1, TOOL_BOX[2]);
      p.rect(11, 10, 2, 1, METAL);
    } else if (buildOf(s) === 'assault') {
      // 엇갈린 멜빵
      for (let i = 0; i < 5; i++) {
        p.set(8 + i, 11 + i, BELT);
        p.set(15 - i, 11 + i, BELT);
      }
    } else if (s.classId === 'rocketeer') {
      p.rect(8, 11, 8, 5, PACK[1]);
      p.rect(9, 12, 6, 1, PACK[0]);
    } else if (s.classId === 'heavy') {
      // 탄띠 상자: 넓은 네모 상자와 놋쇠 탄띠 두 줄
      p.rect(7, 9, 10, 8, AMMO_BOX[0]);
      p.rect(7, 9, 10, 1, AMMO_BOX[1]);
      p.rect(7, 16, 10, 1, AMMO_BOX[1]);
      p.rect(8, 11, 8, 1, AMMO_BOX[2]);
      p.rect(8, 13, 8, 1, AMMO_BOX[2]);
    } else if (buildOf(s) === 'sniper') {
      for (let y = 9; y <= 16; y++) for (let x = x0; x < x0 + w; x++) p.set(x, y, (x + y) % 3 === 0 ? CLOAK[1] : CLOAK[0]);
    }
  }
}

function pauldronsFront(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  if (buildOf(s) === 'sniper') {
    // 두건이 어깨를 덮는다
    p.rect(6, 9, 12, 2, CLOAK[0]);
    p.rect(5, 10, 14, 1, CLOAK[1]);
    return;
  }
  const big = (buildOf(s) === 'heavy' ? 1 : 0) + (s.armor >= 2 ? 1 : 0);
  if (s.armor === 0 && buildOf(s) !== 'heavy') {
    // 천 어깨 (견갑 없음)
    p.rect(6, 10, 2, 2, c.fab);
    p.rect(16, 10, 2, 2, c.fab);
    p.set(6, 11, c.trim);
    p.set(17, 11, c.trim);
    return;
  }
  const w = 3 + big;
  const top = 10 - big;
  for (const left of [true, false]) {
    const x = left ? 8 - w : 16;
    p.rect(x, top + 1, w, 2 + big, c.a);
    p.rect(left ? x + 1 : x, top, w - 1, 1, c.a);
    p.rect(x, top + 2 + big, w, 1, c.trim); // 병과 색 줄
    if (c.glow) p.set(left ? x : x + w - 1, top + 1, c.glow);
  }
}

/** 눈 색: 감응병은 보라로, 유전자 강화(뇌·눈)면 푸르게 빛난다 */
function eyeOf(s: FieldSoldierSpec): string {
  return s.psi ? PSI_MARK.eye : s.gene?.eyes ? GENE_INK.eye : EYE;
}

function headFront(p: Pad, s: FieldSoldierSpec, c: Colors, view: View): void {
  const back = view === 'back';
  if (buildOf(s) === 'sniper') {
    // 뾰족한 두건
    p.rect(11, 2, 2, 1, CLOAK[0]);
    p.rect(10, 3, 4, 1, CLOAK[0]);
    p.rect(9, 4, 6, 1, CLOAK[0]);
    p.rect(8, 5, 8, 5, CLOAK[0]);
    if (!back) {
      p.rect(10, 6, 4, 4, c.skinS);
      p.rect(10, 7, 4, 2, c.skin);
      p.set(10, 7, eyeOf(s));
      p.set(13, 7, LENS); // 조준 단안경
      p.set(13, 6, GLINT);
    } else {
      for (let y = 5; y < 10; y++) p.set(8 + (y % 2) * 7, y, CLOAK[1]);
    }
    return;
  }
  const heavy = buildOf(s) === 'heavy';
  // 얼굴
  if (!back) {
    p.rect(9, 7, 6, 3, c.skin);
    p.rect(9, 7, 6, 1, c.skinS); // 챙 그늘
    p.set(10, 8, eyeOf(s));
    p.set(13, 8, eyeOf(s));
    p.rect(11, 9, 2, 1, c.skinS);
    if (s.gene?.veins) for (const y of [9, 10]) p.over(9, y, GENE_INK.vein); // 뺨에서 목으로 (실루엣 밖으로 새지 않게)
  } else {
    p.rect(9, 7, 6, 3, c.fabS); // 뒷목
  }
  // 철모
  const x0 = heavy ? 7 : 8;
  const w = heavy ? 10 : 8;
  p.rect(x0 + 1, 3, w - 2, 1, c.a);
  p.rect(x0, 4, w, 2, c.a);
  p.rect(x0 - 1, 6, w + 2, 1, c.aS); // 챙
  if (back) p.rect(x0, 6, w, 2, c.a);
  if (heavy && !back) {
    p.rect(8, 7, 1, 3, c.a); // 뺨 보호대
    p.rect(15, 7, 1, 3, c.a);
  }
  if (s.armor >= 2 && !back) p.rect(x0 + 1, 4, w - 2, 1, c.aHi);
  // 병과 머리 장비
  if (buildOf(s) === 'assault') {
    p.rect(11, 2, 2, 1, c.aS); // 볏
    p.rect(11, 1, 2, 1, c.trim);
    if (!back) {
      p.rect(9, 7, 6, 1, LENS); // 고글
      p.set(10, 7, GLINT);
    } else p.rect(8, 6, 8, 1, BELT);
  } else if (buildOf(s) === 'rookie') {
    p.rect(x0, 5, w, 1, s.classId === 'infantry' ? c.trim : c.aS); // 철모 띠 (보병은 병과 색)
  } else if (buildOf(s) === 'support') {
    p.rect(back ? 15 : 8, 0, 1, 4, METAL); // 안테나
    p.set(back ? 15 : 8, 0, GLINT);
    if (!back) {
      p.rect(11, 4, 2, 2, WHITE);
      p.set(11, 4, RED);
      p.set(12, 5, RED);
    }
  }
  // 무기 단계 철모 발광
  if (c.cell[1] && !back) p.set(x0 + w - 1, 5, c.cell[1]);
}

function torsoSide(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  const heavy = buildOf(s) === 'heavy';
  p.rect(11, 10, 3, 1, c.fabS); // 목
  p.rect(heavy ? 9 : 10, 11, heavy ? 6 : 5, 5, c.fab);
  if (buildOf(s) === 'sniper') {
    p.rect(10, 11, 5, 5, CLOAK[0]);
    p.rect(13, 11, 2, 4, c.a);
  } else {
    p.rect(heavy ? 10 : 11, 11, heavy ? 5 : 4, 4, c.a);
    p.rect(heavy ? 10 : 11, 13, heavy ? 5 : 4, 1, c.aS);
    if (c.glow) p.set(14, 12, c.glow);
  }
  if (buildOf(s) === 'assault') {
    p.rect(14, 13, 1, 2, POUCH);
  }
  if (s.armor >= 2) p.rect(11, 10, 3, 1, c.a);
  p.rect(heavy ? 9 : 10, 16, heavy ? 6 : 5, 1, BELT);
  p.rect(13, 15, 2, 2, c.cell[0]);
  if (c.cell[1]) p.set(14, 15, c.cell[1]);
}

function pauldronSide(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  if (buildOf(s) === 'sniper') {
    p.rect(10, 9, 5, 2, CLOAK[0]);
    return;
  }
  const big = (buildOf(s) === 'heavy' ? 1 : 0) + (s.armor >= 2 ? 1 : 0);
  if (s.armor === 0 && buildOf(s) !== 'heavy') {
    p.rect(11, 10, 2, 2, c.fab);
    p.set(11, 11, c.trim);
    return;
  }
  // 옆모습 견갑은 얼굴을 가리지 않게 위로 한 칸까지만 올리고, 크기는 뒤쪽으로 늘린다
  const top = 10 - Math.min(1, big);
  p.rect(10 - big, top, 4 + big, 2 + big, c.a);
  p.rect(10 - big, top, 4 + big, 1, c.aHi);
  p.rect(10 - big, top + 1 + big, 4 + big, 1, c.trim);
  if (c.glow) p.set(13, top, c.glow);
}

function headSide(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  if (buildOf(s) === 'sniper') {
    p.rect(9, 3, 2, 1, CLOAK[0]); // 두건 끝 (뒤로)
    p.rect(9, 4, 6, 1, CLOAK[0]);
    p.rect(9, 5, 7, 5, CLOAK[0]);
    p.rect(13, 6, 3, 3, c.skin);
    p.set(14, 7, eyeOf(s));
    p.set(15, 7, LENS);
    p.set(16, 7, GLINT);
    p.rect(8, 2, 2, 1, CLOAK[1]);
    return;
  }
  const heavy = buildOf(s) === 'heavy';
  // 얼굴 옆
  p.rect(11, 7, 2, 3, c.fabS);
  p.rect(13, 7, 3, 3, c.skin);
  p.set(16, 8, c.skin); // 코
  p.set(14, 7, c.skinS);
  p.set(15, 7, eyeOf(s));
  p.set(14, 9, c.skinS);
  if (s.gene?.veins) for (const y of [9, 10]) p.over(13, y, GENE_INK.vein);
  // 철모
  p.rect(10, 3, 6, 1, c.a);
  p.rect(9, 4, 8, 2, c.a);
  p.rect(heavy ? 8 : 9, 6, heavy ? 10 : 9, 1, c.aS);
  p.rect(9, 6, 3, 2, c.a); // 뒤쪽 목 덮개
  if (heavy) p.rect(13, 8, 1, 2, c.a); // 뺨 보호대
  if (s.armor >= 2) p.rect(10, 4, 6, 1, c.aHi);
  if (buildOf(s) === 'assault') {
    p.rect(11, 2, 3, 1, c.aS);
    p.rect(12, 1, 2, 1, c.trim);
    p.rect(14, 7, 3, 1, LENS);
    p.set(16, 7, GLINT);
  } else if (buildOf(s) === 'rookie') {
    p.rect(9, 5, 8, 1, s.classId === 'infantry' ? c.trim : c.aS);
  } else if (buildOf(s) === 'support') {
    p.rect(10, 0, 1, 4, METAL);
    p.set(10, 0, GLINT);
    p.rect(13, 4, 2, 2, WHITE);
    p.set(13, 4, RED);
  }
  if (c.cell[1]) p.set(9, 5, c.cell[1]);
}

// ---------- 장교 차림 (18 문서 4.4절) ----------
// 계급이 오르면 하나씩 는다: 소위 = 지휘관 모자(저격병은 베레)와 흰 견장 → 중위 = 등의 긴 안테나와 깃 →
// 대위 = 무릎까지 오는 겉옷 자락 → 소령 = 한쪽 어깨의 짧은 망토와 은줄.
// 병과는 그대로 읽힌다: 돌격병 = 모자 위 깃털과 고글, 중화기병 = 넓은 모자·뺨 보호대·로켓 통,
// 저격병 = 벗어 내린 두건과 망토, 의무병 = 모자의 적십자·안테나·의료 배낭. 색은 흰색·은색 + 병과 색 [잠정].
const SILVER = '#c9d2dc';
const VISOR = '#15181d';
const HAIR = '#2b241f';
const SASH = ['#a88bff', '#e9e5ff'] as const;

const gradeOf = (s: FieldSoldierSpec): OfficerGrade => s.officer ?? 0;

/** 색을 어둡게(k < 0) 또는 밝게(k > 0) */
function tone(hex: string, k: number): string {
  const to = k < 0 ? 0 : 255;
  return `#${rgb(hex)
    .map((v) => Math.round(v + (to - v) * Math.abs(k)).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** 셀 위쪽을 넘지 않는 가장 높은 줄 (안테나·깃털이 잘리지 않고 짧아지게) */
const topRow = (p: Pad, y: number): number => Math.max(y, 1 - p.oy);

function officerFace(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  p.rect(9, 7, 6, 3, c.skin);
  p.rect(9, 7, 6, 1, c.skinS); // 챙 그늘
  p.set(10, 8, eyeOf(s));
  p.set(13, 8, eyeOf(s));
  p.rect(11, 9, 2, 1, c.skinS);
  if (s.gene?.veins) for (const y of [9, 10]) p.over(9, y, GENE_INK.vein);
}

/** 앞·뒤 모습의 장교 머리: 철모 대신 지휘관 모자 (저격병은 베레) */
function officerHeadFront(p: Pad, s: FieldSoldierSpec, c: Colors, view: View): void {
  const back = view === 'back';
  const g = gradeOf(s);
  const m = (x: number, w: number): number => (back ? 24 - x - w : x);
  if (back) {
    p.rect(9, 6, 6, 2, HAIR);
    p.rect(9, 8, 6, 2, c.fabS); // 뒷목
  } else officerFace(p, s, c);
  if (buildOf(s) === 'sniper') {
    // 베레: 한쪽으로 처진다
    p.rect(m(9, 6), 3, 6, 1, c.fab);
    p.rect(m(8, 9), 4, 9, 1, c.fab);
    p.rect(m(8, 10), 5, 10, 1, c.fabS);
    p.rect(8, 6, 8, 1, BELT);
    if (!back) {
      p.rect(9, 4, 2, 2, g >= 4 ? SILVER : WHITE); // 모표
      p.set(13, 8, LENS); // 조준 단안경
      p.set(13, 7, GLINT);
    }
    return;
  }
  const heavy = buildOf(s) === 'heavy';
  const x0 = heavy ? 7 : 8;
  const w = heavy ? 10 : 8;
  p.rect(x0, 2, w, 1, c.fab);
  p.rect(x0 - 1, 3, w + 2, 1, c.fab);
  p.rect(x0 - 1, 4, w + 2, 1, c.fabS);
  p.rect(x0, 5, w, 1, WHITE); // 흰 띠
  if (g >= 4) p.rect(x0, 2, w, 1, WHITE); // 소령: 흰 정수리 테
  if (!back) {
    p.rect(x0, 6, w, 1, VISOR); // 챙
    p.rect(11, 3, 2, 2, SILVER); // 모표
    if (heavy) {
      p.rect(8, 7, 1, 3, c.a); // 뺨 보호대
      p.rect(15, 7, 1, 3, c.a);
    }
    if (c.cell[1]) p.set(x0 + w - 1, 5, c.cell[1]);
  }
  if (buildOf(s) === 'assault') {
    // 볏 대신 깃털
    for (let y = topRow(p, 0); y <= 1; y++) p.rect(11, y, 2, 1, y === 0 ? WHITE : c.trim);
    if (!back) {
      p.rect(9, 7, 6, 1, LENS); // 고글
      p.set(10, 7, GLINT);
    } else p.rect(8, 6, 8, 1, BELT);
  } else if (buildOf(s) === 'support') {
    const ax = back ? 15 : 8;
    for (let y = topRow(p, 0); y <= 1; y++) p.set(ax, y, y === 0 ? GLINT : METAL); // 안테나
    if (!back) {
      p.rect(11, 3, 2, 2, WHITE);
      p.set(11, 3, RED);
      p.set(12, 4, RED);
    }
  }
}

function officerHeadSide(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  const g = gradeOf(s);
  p.rect(11, 7, 2, 3, c.fabS);
  p.rect(13, 7, 3, 3, c.skin);
  p.set(16, 8, c.skin); // 코
  p.set(14, 7, c.skinS);
  p.set(15, 7, eyeOf(s));
  p.set(14, 9, c.skinS);
  if (s.gene?.veins) for (const y of [9, 10]) p.over(13, y, GENE_INK.vein);
  p.rect(10, 6, 3, 2, HAIR); // 뒤통수
  if (buildOf(s) === 'sniper') {
    p.rect(11, 3, 5, 1, c.fab);
    p.rect(9, 4, 8, 1, c.fab);
    p.rect(8, 5, 9, 1, c.fabS); // 뒤로 처진다
    p.rect(11, 6, 6, 1, BELT);
    p.rect(15, 4, 1, 2, g >= 4 ? SILVER : WHITE);
    p.set(15, 7, LENS);
    p.set(16, 7, GLINT);
    return;
  }
  p.rect(10, 2, 6, 1, c.fab);
  p.rect(9, 3, 8, 1, c.fab);
  p.rect(9, 4, 8, 1, c.fabS);
  p.rect(9, 5, 8, 1, WHITE);
  if (g >= 4) p.rect(10, 2, 6, 1, WHITE);
  p.rect(13, 6, 6, 1, VISOR); // 앞으로 내민 챙
  p.rect(16, 3, 1, 2, SILVER);
  if (buildOf(s) === 'heavy') p.rect(13, 8, 1, 2, c.a);
  if (buildOf(s) === 'assault') {
    for (let y = topRow(p, 0); y <= 1; y++) p.rect(12, y, 2, 1, y === 0 ? WHITE : c.trim);
    p.rect(14, 7, 3, 1, LENS);
    p.set(16, 7, GLINT);
  } else if (buildOf(s) === 'support') {
    for (let y = topRow(p, 0); y <= 1; y++) p.set(10, y, y === 0 ? GLINT : METAL);
    p.rect(14, 3, 2, 2, WHITE);
    p.set(14, 3, RED);
  }
  if (c.cell[1]) p.set(9, 5, c.cell[1]);
}

/** 흰 견장 (앞·뒤). 견갑 윗면이나 천 어깨 위에 얹는다 */
function epaulettesFront(p: Pad, s: FieldSoldierSpec): void {
  if (buildOf(s) === 'sniper') {
    p.rect(7, 8, 10, 1, CLOAK[1]); // 벗어 내린 두건이 목에 걸린다
    p.rect(6, 9, 2, 1, WHITE);
    p.rect(16, 9, 2, 1, WHITE);
    p.set(5, 10, SILVER);
    p.set(18, 10, SILVER);
    return;
  }
  const big = (buildOf(s) === 'heavy' ? 1 : 0) + (s.armor >= 2 ? 1 : 0);
  if (s.armor === 0 && buildOf(s) !== 'heavy') {
    p.rect(5, 10, 3, 1, WHITE);
    p.rect(16, 10, 3, 1, WHITE);
    p.set(5, 11, SILVER);
    p.set(18, 11, SILVER);
    return;
  }
  const w = 3 + big;
  const top = 10 - big;
  p.rect(8 - w, top, w, 1, WHITE);
  p.rect(16, top, w, 1, WHITE);
  p.set(8 - w, top + 1, SILVER);
  p.set(15 + w, top + 1, SILVER);
}

function epauletteSide(p: Pad, s: FieldSoldierSpec): void {
  if (buildOf(s) === 'sniper') {
    p.rect(8, 8, 3, 3, CLOAK[1]); // 벗어 내린 두건
    p.rect(8, 8, 2, 1, CLOAK[0]);
    p.rect(11, 9, 3, 1, WHITE);
    return;
  }
  const big = (buildOf(s) === 'heavy' ? 1 : 0) + (s.armor >= 2 ? 1 : 0);
  if (s.armor === 0 && buildOf(s) !== 'heavy') {
    p.rect(10, 10, 4, 1, WHITE);
    p.set(10, 11, SILVER);
    return;
  }
  p.rect(10 - big, 10 - Math.min(1, big), 4 + big, 1, WHITE);
}

/** 등의 긴 무전기 안테나와 작은 깃 (앞·뒤). 로켓 통이나 의무병 안테나의 반대쪽에 세운다 */
function antennaFront(p: Pad, s: FieldSoldierSpec, c: Colors, view: View): void {
  const left = (buildOf(s) === 'heavy') !== (view === 'back');
  const x = left ? 4 : 19;
  const top = topRow(p, 1);
  p.rect(x, top, 1, 12 - top, METAL);
  pennant(p, s, c, left ? x - 1 : x + 1, top, left ? -1 : 1);
}

/** 안테나 끝의 깃. 대위부터는 한 줄 더 크다 (전투 중에는 발밑 막대가 겉옷 자락을 가리므로 머리 위에서도 계급이 보이게) */
function pennant(p: Pad, s: FieldSoldierSpec, c: Colors, x: number, top: number, dir: -1 | 1): void {
  const big = gradeOf(s) >= 3;
  const row = (y: number, len: number, col: string): void => {
    for (let i = 0; i < len; i++) p.set(x + dir * i, y, col);
  };
  row(top, 3, WHITE);
  row(top + 1, big ? 3 : 2, c.trim);
  if (big) row(top + 2, 3, WHITE);
}

function antennaSide(p: Pad, s: FieldSoldierSpec, c: Colors): void {
  // 의무병은 배낭의 안테나에 깃만 단다
  const x = buildOf(s) === 'heavy' ? 4 : buildOf(s) === 'support' ? 6 : 7;
  const top = topRow(p, 1);
  if (buildOf(s) !== 'support') p.rect(x, top, 1, 13 - top, METAL);
  if (buildOf(s) === 'heavy') p.rect(4, 11, 3, 1, METAL);
  pennant(p, s, c, x - 1, top, -1);
}

/** 무릎까지 오는 겉옷 자락 (윗몸을 따라 움직인다). 무릎 꿇으면 짧게 접힌다 */
function coatFront(p: Pad, s: FieldSoldierSpec, c: Colors, view: View, legs: Legs): void {
  const heavy = buildOf(s) === 'heavy';
  const x0 = heavy ? 6 : 7;
  const w = heavy ? 12 : 10;
  const rows = legs === 'kneel' ? 2 : 3;
  const coat = tone(c.fabS, -0.35);
  for (let i = 0; i < rows; i++) {
    const y = 17 + i;
    const flare = i === rows - 1 ? 2 : i;
    const hem = i === rows - 1;
    for (let x = x0 - flare; x < x0 + w + flare; x++) {
      const split = view === 'front' && i > 0 && (x === 11 || x === 12);
      if (split) continue;
      p.set(x, y, hem ? WHITE : coat);
    }
  }
  if (view === 'back') for (let i = 1; i < rows; i++) p.rect(11, 17 + i, 2, 1, VISOR); // 뒤트임
  else {
    p.set(10, 17, c.fabS); // 앞섶
    p.set(13, 17, c.fabS);
  }
}

function coatSide(p: Pad, c: Colors, legs: Legs): void {
  const rows = legs === 'kneel' ? 2 : 3;
  const fly = legs === 'stand' || legs === 'kneel' || legs === 'spread' ? 0 : 1; // 달리면 뒤로 날린다
  const coat = tone(c.fabS, -0.35);
  for (let i = 0; i < rows; i++) {
    const x0 = i === 0 ? 10 : (i === rows - 1 ? 7 : 8) - fly;
    const x1 = i === 0 ? 14 : 14 - fly;
    p.rect(x0, 17 + i, x1 - x0 + 1, 1, i === rows - 1 ? WHITE : coat);
  }
}

/** 한쪽 어깨의 짧은 망토와 가슴의 은줄 (소령). 앞모습은 화면 왼쪽, 뒷모습은 오른쪽 어깨 */
function capeFront(p: Pad, c: Colors, view: View, near: Arm): void {
  const back = view === 'back';
  const m = (x: number, w: number): number => (back ? 24 - x - w : x);
  const short = near === 'up' || near === 'carry';
  const cape = c.trim;
  const capeS = tone(c.trim, -0.3);
  const spans: [number, number][] = back
    ? [[6, 9], [5, 9], [4, 9], [4, 10], [4, 10], [4, 10], [4, 10], [5, 10]]
    : [[6, 8], [5, 8], [4, 8], [4, 8], [4, 8], [4, 8], [4, 8], [5, 7]];
  const n = short ? 4 : spans.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = spans[i];
    const y = 9 + i;
    // 주름: 한 칸 걸러 어두운 줄, 밑단은 흰 줄
    for (let x = a; x <= b; x++) p.set(m(x, 1), y, i === n - 1 ? WHITE : i > 1 && (b - x) % 2 === 0 ? capeS : cape);
  }
  p.set(m(8, 1), 9, SILVER); // 걸쇠
  if (!back) {
    // 가슴의 은줄
    p.set(9, 11, SILVER);
    p.set(10, 12, SILVER);
    p.set(11, 12, SILVER);
    p.set(12, 11, SILVER);
  }
}

function capeSide(p: Pad, c: Colors, near: Arm): void {
  const short = near === 'up' || near === 'carry' || near === 'out';
  const capeS = tone(c.trim, -0.3);
  const n = short ? 4 : 7;
  for (let i = 0; i < n; i++) {
    const x0 = i === 0 ? 10 : 9;
    const x1 = i === n - 1 && !short ? 11 : 12;
    for (let x = x0; x <= x1; x++) p.set(x, 9 + i, i === n - 1 ? WHITE : i > 1 && (x1 - x) % 2 === 0 ? capeS : c.trim);
  }
  p.set(13, 9, SILVER);
}

/** 감응 장교의 보라 띠: 어깨에서 허리로 비스듬히 */
function sashFront(p: Pad, s: FieldSoldierSpec, view: View): void {
  const heavy = buildOf(s) === 'heavy';
  const back = view === 'back';
  for (let i = 0; i < 5; i++) {
    const x = (heavy ? 16 : 15) - i * 2;
    const X = back ? 24 - x - 2 : x;
    p.rect(X, 11 + i, 2, 1, SASH[0]);
    p.over(back ? X - 1 : X + 2, 11 + i, SASH[1]);
  }
}

function sashSide(p: Pad): void {
  for (let i = 0; i < 5; i++) p.set(14 - Math.floor(i / 2) - (i === 4 ? 1 : 0), 11 + i, i % 2 ? SASH[0] : SASH[1]);
  p.rect(11, 15, 3, 1, SASH[0]);
}

// ---------- 프레임 그리기 ----------
function paintFrame(s: FieldSoldierSpec, c: Colors, view: View, pose: Pose, size: number): Pad {
  const p = new Pad(size);
  const off = (size - 24) / 2;
  // 보는 쪽 기준 이동 → 화면 이동
  const kneel = pose.legs === 'kneel' ? 2 : 0;
  let ux = 0;
  let uy = -pose.lift + kneel;
  let hx = 0;
  let hy = 0;
  if (view === 'side') {
    ux = pose.fwd;
    hx = pose.headFwd;
  } else if (view === 'front') {
    uy += pose.fwd;
    hy = pose.headFwd;
  } else {
    uy -= pose.fwd;
    hy = -pose.headFwd;
  }
  const lower = (): void => p.at(off, off);
  const upper = (): void => p.at(off + ux, off + uy);
  const head = (): void => p.at(off + ux + hx, off + uy + hy);
  const g = gradeOf(s);
  if (view === 'side') {
    upper();
    armSide(p, s, c, pose.far, false);
    backGearSide(p, s, c);
    if (g >= 2) antennaSide(p, s, c);
    lower();
    legsSide(p, s, c, pose.legs);
    upper();
    if (g >= 3) coatSide(p, c, pose.legs);
    torsoSide(p, s, c);
    if (g && s.psi) sashSide(p);
    head();
    if (g) officerHeadSide(p, s, c);
    else headSide(p, s, c);
    upper();
    pauldronSide(p, s, c);
    if (g) epauletteSide(p, s);
    armSide(p, s, c, pose.near, true);
    if (g >= 4) capeSide(p, c, pose.near);
  } else {
    upper();
    backGearBehindFront(p, s, view);
    if (g >= 2) antennaFront(p, s, c, view);
    lower();
    legsFront(p, s, c, pose.legs);
    upper();
    if (g >= 3) coatFront(p, s, c, view, pose.legs);
    torsoFront(p, s, c, view);
    if (g && s.psi) sashFront(p, s, view);
    // 뒷모습에서는 팔이 몸 옆에, 앞모습에서는 몸 앞에
    armFront(p, s, c, pose.near, -1, view);
    armFront(p, s, c, pose.far, 1, view);
    pauldronsFront(p, s, c);
    if (g) epaulettesFront(p, s);
    if (g >= 4) capeFront(p, c, view, pose.near);
    head();
    if (g) officerHeadFront(p, s, c, view);
    else headFront(p, s, c, view);
  }
  p.at(0, 0);
  return p;
}

/** 검증용: 모든 방향·자세에서 셀 밖에 찍으려던 칸 수 */
export function fieldSpill(spec: FieldSoldierSpec): number {
  const cell = BODY_LAYOUTS[spec.body ?? 'infantry'].cell;
  const c = colorsOf(spec);
  let n = 0;
  for (const pose of POSES) for (const view of ['front', 'back', 'side'] as const) n += paintFrame(spec, c, view, pose, cell).spill;
  return n;
}

type Rgb = [number, number, number];
function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** 왼쪽 위 빛 + 1px 외곽선 → RGBA 셀 */
function shadeAndOutline(p: Pad, flash: boolean): Uint8ClampedArray {
  const n = p.size;
  const out = new Uint8ClampedArray(n * n * 4);
  const filled = (x: number, y: number): boolean => p.get(x, y) !== null;
  const white: Rgb = [255, 255, 255];
  const black: Rgb = [0, 0, 0];
  const ol = rgb(OUTLINE);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const col = p.get(x, y);
      const o = (y * n + x) * 4;
      if (col === null) {
        if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) {
          out.set([ol[0], ol[1], ol[2], 255], o);
        }
        continue;
      }
      let v = rgb(col);
      if (flash) v = white;
      else if (!GLOWS.has(col)) {
        if (!filled(x, y - 1) || !filled(x - 1, y)) v = mix(v, white, 0.2);
        else if (!filled(x, y + 1) || !filled(x + 1, y)) v = mix(v, black, 0.18);
      }
      out.set([Math.round(v[0]), Math.round(v[1]), Math.round(v[2]), 255], o);
    }
  }
  return out;
}

export interface FieldSheetPixels {
  width: number;
  height: number;
  cell: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** 시트 한 장 (행 = 방향 4, 열 = FIELD_FRAMES 20). flash = 피격 흰색 변형 */
export function renderFieldSoldier(spec: FieldSoldierSpec, flash = false): FieldSheetPixels {
  const layout = BODY_LAYOUTS[spec.body ?? 'infantry'];
  const cell = layout.cell;
  const width = cell * FIELD_COLS;
  const height = cell * 4;
  const data = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  const c = colorsOf(spec);
  const blit = (src: Uint8ClampedArray, col: number, row: number, mirror: boolean): void => {
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const sx = mirror ? cell - 1 - x : x;
        const so = (y * cell + sx) * 4;
        const d = ((row * cell + y) * width + col * cell + x) * 4;
        data[d] = src[so];
        data[d + 1] = src[so + 1];
        data[d + 2] = src[so + 2];
        data[d + 3] = src[so + 3];
      }
    }
  };
  POSES.forEach((pose, col) => {
    const front = shadeAndOutline(paintFrame(spec, c, 'front', pose, cell), flash);
    const back = shadeAndOutline(paintFrame(spec, c, 'back', pose, cell), flash);
    const side = shadeAndOutline(paintFrame(spec, c, 'side', pose, cell), flash);
    blit(front, col, FIELD_ROWS.down, false);
    blit(back, col, FIELD_ROWS.up, false);
    blit(side, col, FIELD_ROWS.left, true);
    blit(side, col, FIELD_ROWS.right, false);
  });
  return { width, height, cell, data };
}

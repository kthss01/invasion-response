// 절차 생성 대원 초상화 (흉상, 32×32 픽셀). 순수 함수: DOM 없이 RGBA 배열을 만든다(테스트·서버 없이 검증 가능).
// 층: 배경 → 등 장비(KITS 의 back) → 어깨·방어구(방어구 단계 색 + 병과 색 장식) → 목·얼굴(외모 조합) → 머리카락·수염·흉터
//     → 머리 장비 → 계급장 → 상태(부상·위급·피로·쓰러짐·전사) → 검은 외곽선.
// 병과는 색을 빼고도 머리 장비와 등·어깨 장비의 모양으로 갈린다 (전장 몸 fieldSoldierArt.ts 와 같은 장비):
//   신병 = 밋밋한 둥근 철모 · 돌격병 = 볏 철모와 고글, 한쪽 어깨에만 솟은 방호판, 산탄 탄띠
//   보병 = 들어 올린 야간투시경, 등 뒤에 가로로 얹은 모포 말이 · 로켓병 = 낮은 철모와 큰 귀마개, 등을 가로지르는 발사관(왼쪽 위 탄두, 오른쪽 아래 나팔 꽁무니)
//   기관총병 = 넓은 철모·뺨 보호대·두꺼운 견갑·탄띠 상자와 놋쇠 탄띠 · 저격병 = 두건·위장 망토·조준 단안경
//   의무병 = 적십자 철모·헤드셋·완장, 머리 양옆으로 솟은 흰 의료 배낭 · 기술병 = 평평한 챙의 각진 안전모와 젖힌 용접 가리개, 공구 배낭과 고리 안테나, 어깨끈의 렌치
// 얼굴(drawFace·drawHair)은 병과와 무관하다. 시민 초상(civilians/civilianPortrait.ts takeFace)이 신병·돌격병 그림의 12~20행에서 얼굴을 따 가므로
// 돌격병의 그 행에는 x 5 안쪽(얼굴·귀·긴 머리 자리)으로 장비를 들이지 않는다.
// 방향: XCOM 분위기의 2D 픽셀 + 살짝 카툰(결정 24). 원작 초상·아트를 보고 그리지 않은 자체 도안이며 색·비율은 [잠정].
import { CLASS_COLORS } from '../../content/visuals';
import { ARMOR_PALETTES, type ArmorTier } from '../soldier/armorLook';
import { officerGrade, type OfficerGrade } from '../soldier/officerLook';
import type { ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import { drawFaceMarks, drawMechBust, drawMechHelmet, type EnhancedMarks } from '../enhanced/marks';
import { EYE_COLORS, HAIR_COLORS, SKIN_TONES, type SoldierLook } from './soldierLook';

export const PORTRAIT_PX = 32;

/**
 * 초상에 드러나는 몸 상태.
 * fit 멀쩡함 · hurt 체력 절반 아래(반창고) · critical 4분의 1 아래(피 흘림, 붉은 배경) ·
 * wounded 기지 부상 회복 중(머리 붕대·팔걸이) · down 쓰러짐(눈 감음, 빛바램) · dead 전사(눈 감음, 잿빛)
 */
export type PortraitCondition = 'fit' | 'hurt' | 'critical' | 'wounded' | 'down' | 'dead';

export interface PortraitSpec {
  look: SoldierLook;
  classId: ClassId;
  tier: WeaponTier;
  rank: RankIndex;
  condition: PortraitCondition;
  /** 피로(눈 밑 그늘·땀방울). 지금은 피로 수치가 없어 아무도 켜지 않는다(메타에 피로가 생기면 연결) */
  tired?: boolean;
  /** 의무병 강화(분대 설계 12.10)를 받는 중: 배경 테두리에 초록 십자 빛 */
  buffed?: boolean;
  /** 장착 방어구 겉모습 단계 (결정 57, 필드 대원과 같은 색표). 없으면 기본 */
  armor?: ArmorTier;
  /** 복장: 대원(기본) 또는 파일럿(비행복·비행 헬멧·하늘 배경, 공중전) */
  outfit?: 'soldier' | 'pilot';
  /** 강화 병사 표시 (enhanced/marks.ts). 없으면 강화 없는 대원 */
  marks?: EnhancedMarks;
}

/** 방어구 색 = 장착 방어구 단계(armorLook), 발광 장식 = 무기 단계 */
function armorOf(s: PortraitSpec): { main: string; shade: string; hi: string; glow: string; seam: string | null } {
  const a = ARMOR_PALETTES[s.armor ?? 0];
  return { main: a.main, shade: a.shade, hi: a.hi, glow: TIER_ARMOR[s.tier].glow, seam: a.glow };
}

/** 무기 단계별 색: 기본·그늘·밝은 쪽·발광 장식. 초상의 방어구 색은 결정 57부터 장착 방어구(armorOf)를 쓰고 여기서는 발광만 쓴다 */
export const TIER_ARMOR: Record<WeaponTier, { main: string; shade: string; hi: string; glow: string }> = {
  conventional: { main: '#5d6b4a', shade: '#3e4832', hi: '#7f8c63', glow: '#d9c36a' },
  laser: { main: '#c4cad3', shade: '#8a93a0', hi: '#eceff3', glow: '#ff5a4a' },
  pulse: { main: '#2f3a4a', shade: '#1c2330', hi: '#4a5a72', glow: '#5fd3ff' },
};

const OUTLINE = '#07090c';
const SCLERA = '#f1efe6';
const MOUTH = '#6e2f2a';
const SCAR = '#d98c86';
const BLOOD = '#b3262f';
const BANDAGE = '#ebe6da';
const BANDAGE_SHADE = '#bdb6a6';
const CROSS_RED = '#d8333d';
const CLOAK = { main: '#43593a', shade: '#2c3c27', hi: '#5c7a4f' };
const METAL = '#2a2f36';
const GOLD = '#f0cf62';
const SILVER = '#d7dde4';
const BRASS = ['#d9b84a', '#8f7a2c'] as const;
const HAZARD = '#ffd166';

const HARNESS = '#3b3228';
const STEEL = { main: '#6b7480', shade: '#454c56', hi: '#a3adb8' };
const WARHEAD = { main: '#55693a', shade: '#374726', hi: '#7f9658' };
const BEDROLL = { main: '#8a7f5a', shade: '#5e563c', hi: '#b3a77c' };
const MED_PACK = { main: '#d8d2bf', shade: '#a39c88', hi: '#f1eee2' };
const TOOL_PACK = { main: '#6b5a3e', shade: '#463a28', hi: '#8f7b58' };
const SHELL_RED = '#c8452e';
const HARD_HAT = { main: '#e8b830', shade: '#a67c1c', hi: '#ffe08a' };
const WELD_GLASS = ['#2f6b5e', '#8ff0d8'] as const;
const NVG_LENS = ['#3d5a4c', '#7dffb0'] as const;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 32×32 그림판 (색 문자열 또는 비어 있음) */
class Canvas32 {
  readonly px: (string | null)[] = new Array(PORTRAIT_PX * PORTRAIT_PX).fill(null);

  set(x: number, y: number, c: string): void {
    if (x < 0 || y < 0 || x >= PORTRAIT_PX || y >= PORTRAIT_PX) return;
    this.px[y * PORTRAIT_PX + x] = c;
  }

  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= PORTRAIT_PX || y >= PORTRAIT_PX) return null;
    return this.px[y * PORTRAIT_PX + x];
  }

  /** 좌우 대칭으로 찍는다 (x 와 31-x) */
  sym(x: number, y: number, c: string): void {
    this.set(x, y, c);
    this.set(PORTRAIT_PX - 1 - x, y, c);
  }

  /** 가로 줄 [x0, x1] */
  row(y: number, x0: number, x1: number, c: string): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) this.row(y + j, x, x + w - 1, c);
  }

  /** 이미 칠한 칸만 덧칠한다 (그늘·무늬가 실루엣 밖으로 새지 않게) */
  over(x: number, y: number, c: string): void {
    if (this.get(x, y) !== null) this.set(x, y, c);
  }
}

// ---------- 얼굴 모양: 행별 [왼쪽 x, 오른쪽 x] ----------
const FACE_ROWS: Record<SoldierLook['face'], [number, number, number][]> = {
  // [y, x0, x1]
  round: [
    [8, 11, 20],
    [9, 10, 21],
    ...rows(10, 17, 9, 22),
    [18, 10, 21],
    [19, 11, 20],
    [20, 13, 18],
  ],
  square: [[8, 10, 21], ...rows(9, 18, 9, 22), [19, 10, 21], [20, 12, 19]],
  narrow: [[8, 11, 20], ...rows(9, 17, 10, 21), [18, 11, 20], [19, 12, 19], [20, 13, 18]],
};

function rows(y0: number, y1: number, x0: number, x1: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let y = y0; y <= y1; y++) out.push([y, x0, x1]);
  return out;
}

function faceSpan(face: SoldierLook['face'], y: number): [number, number] | null {
  const r = FACE_ROWS[face].find(([fy]) => fy === y);
  return r ? [r[1], r[2]] : null;
}

// ---------- 층별 그리기 ----------

/** 기관총병: 어깨 너머의 탄띠 상자 (몸보다 먼저 그린다) */
function drawAmmoBox(p: Canvas32, s: PortraitSpec): void {
  const a = armorOf(s);
  p.rect(1, 13, 7, 9, a.shade);
  p.row(13, 1, 7, a.hi);
  p.row(16, 2, 6, METAL);
  p.set(4, 18, BRASS[0]);
  p.set(5, 18, BRASS[0]);
}

/** 기관총병: 상자에서 어깨를 넘어 가슴으로 내려오는 놋쇠 탄띠 (몸 위에 그린다) */
function drawAmmoBelt(p: Canvas32): void {
  for (let i = 0; i < 11; i++) {
    const x = 5 + i;
    const y = 21 + i;
    p.over(x, y, i % 2 ? BRASS[1] : BRASS[0]);
    p.over(x + 1, y, i % 2 ? BRASS[0] : BRASS[1]);
  }
}

/** 보병: 등 뒤 군장 위에 가로로 얹은 모포 말이. 어깨 위 양옆으로 끝이 보인다 (몸보다 먼저 그린다) */
function drawBedroll(p: Canvas32): void {
  for (let y = 17; y <= 21; y++) {
    const inset = y === 17 || y === 21 ? 1 : 0;
    p.row(y, 3 + inset, 28 - inset, y === 17 ? BEDROLL.hi : y >= 20 ? BEDROLL.shade : BEDROLL.main);
  }
  // 말린 끝의 소용돌이와 묶은 끈
  for (const x of [4, 27]) p.set(x, 19, BEDROLL.shade);
  for (const x of [6, 25]) for (let y = 17; y <= 21; y++) p.set(x, y, HARNESS);
}

/** 로켓병 발사관의 윗줄 (두께 4). 왼쪽 위에서 오른쪽 아래로 등을 가로지른다 */
function tubeTop(x: number): number {
  return 6 + Math.round(x * 0.55);
}

/** 로켓병: 왼쪽 어깨 위로 솟은 탄두, 머리 뒤를 지나 오른쪽 어깨 뒤로 내려간 나팔꼴 꽁무니 (몸보다 먼저 그린다) */
function drawLauncher(p: Canvas32, s: PortraitSpec): void {
  const span = (x: number, y0: number, y1: number, c: { main: string; shade: string; hi: string }): void => {
    for (let y = y0; y <= y1; y++) p.set(x, y, y === y0 ? c.hi : y === y1 ? c.shade : c.main);
  };
  for (let x = 6; x <= 24; x++) span(x, tubeTop(x), tubeTop(x) + 3, STEEL);
  // 탄두와 병과 색 고리
  for (const [x, y0, y1] of [[0, 7, 9], [1, 6, 10], [2, 5, 11], [3, 4, 12], [4, 3, 13]] as const) span(x, y0, y1, WARHEAD);
  p.set(0, 8, HAZARD);
  for (let y = 5; y <= 12; y++) p.set(5, y, CLASS_COLORS[s.classId].accent);
  // 꽁무니: 뒤로 갈수록 벌어지고 끝에 밝은 테
  for (const [x, y0, y1] of [[25, 20, 24], [26, 19, 25], [27, 19, 27]] as const) span(x, y0, y1, STEEL);
  for (let y = 18; y <= 28; y++) p.set(28, y, STEEL.hi);
}

/** 의무병: 머리 양옆 뒤로 솟은 네모난 흰 의료 배낭 (몸보다 먼저 그린다) */
function drawMedPack(p: Canvas32): void {
  p.row(10, 4, 27, MED_PACK.hi);
  for (let y = 11; y <= 23; y++) {
    p.row(y, 3, 28, MED_PACK.main);
    p.set(27, y, MED_PACK.shade);
    p.set(28, y, MED_PACK.shade);
  }
  p.row(13, 3, 28, MED_PACK.shade); // 덮개 선
  // 왼쪽 옆면의 적십자, 오른쪽 옆면의 잠금쇠
  p.row(17, 4, 6, CROSS_RED);
  p.set(5, 16, CROSS_RED);
  p.set(5, 18, CROSS_RED);
  p.rect(26, 16, 2, 2, METAL);
}

/** 기술병: 오른쪽 어깨 뒤의 공구 배낭과 끝에 고리가 달린 얇은 안테나. 중위부터는 이 안테나에 장교 깃을 단다 (몸보다 먼저 그린다) */
function drawToolPack(p: Canvas32, s: PortraitSpec, g: OfficerGrade): void {
  for (let y = 5; y <= 13; y++) p.set(28, y, METAL);
  p.row(1, 27, 29, SILVER);
  for (const y of [2, 3]) {
    p.set(26, y, SILVER);
    p.set(30, y, STEEL.main);
  }
  p.row(4, 27, 29, STEEL.main);
  if (g >= 2) {
    p.rect(29, 6, 3, 2, CAP_BAND);
    p.rect(29, 8, 2, 1, CLASS_COLORS[s.classId].accent);
  }
  p.rect(25, 14, 6, 10, TOOL_PACK.main);
  p.row(14, 25, 30, TOOL_PACK.hi);
  for (let y = 15; y <= 23; y++) p.set(30, y, TOOL_PACK.shade);
  p.row(17, 25, 30, HAZARD);
  p.row(18, 25, 30, METAL);
  p.rect(26, 20, 3, 2, TOOL_PACK.shade);
}

/**
 * 병과별 등 장비와 장교 안테나 자리. 병과마다 자기 차림이 있고 다른 병과의 차림을 빌리지 않는다.
 * back 은 몸보다 먼저 그려 어깨와 머리 뒤로 비치는 장비다. antennaX 는 중위부터 서는 안테나 기둥의 x 로,
 * 등 장비가 오른쪽 끝까지 오는 병과는 한 칸 띄운 30 에 세우고 깃을 안쪽으로 단다. null 이면 병과의 안테나에 깃을 단다(기술병).
 * 머리 장비는 drawHelmet·drawHood, 몸 위 장비는 drawBody, 장교 모자에 남는 병과 표식은 drawOfficerCap 이 병과마다 그린다.
 * 전장 몸(fieldSoldierArt.ts)과 같은 장비를 쓴다.
 */
interface Kit {
  back?: (p: Canvas32, s: PortraitSpec, g: OfficerGrade) => void;
  antennaX: number | null;
}
const KITS: Readonly<Record<ClassId, Kit>> = {
  rookie: { antennaX: 28 },
  assault: { antennaX: 28 },
  infantry: { back: drawBedroll, antennaX: 30 },
  rocketeer: { back: drawLauncher, antennaX: 30 },
  heavy: { back: drawAmmoBox, antennaX: 28 },
  sniper: { antennaX: 28 },
  support: { back: drawMedPack, antennaX: 30 },
  engineer: { back: drawToolPack, antennaX: null },
};

/** 돌격병의 방호판 [y, x0, x1]. 화면 왼쪽 어깨에만 솟는다 */
const PAULDRON: readonly (readonly [number, number, number])[] = [
  [13, 0, 1],
  [14, 0, 3],
  [15, 0, 4],
  [16, 0, 5],
  [17, 0, 5],
  [18, 0, 5],
  [19, 0, 5],
  [20, 0, 5],
  [21, 0, 8],
  [22, 0, 10],
  [23, 0, 10],
  [24, 0, 9],
  [25, 0, 7],
  [26, 0, 4],
];

function drawBody(p: Canvas32, s: PortraitSpec, skin: readonly [string, string, string]): void {
  const a = armorOf(s);
  const cls = CLASS_COLORS[s.classId];
  const heavy = s.classId === 'heavy';
  // 목
  p.rect(13, 19, 6, 5, skin[0]);
  p.row(19, 13, 18, skin[1]);
  p.set(18, 20, skin[1]);
  p.set(18, 21, skin[1]);
  // 어깨 (사다리꼴)
  const spans: [number, number][] = heavy
    ? [
        [23, 5],
        [24, 3],
        [25, 1],
        [26, 1],
        [27, 1],
        [28, 1],
        [29, 1],
        [30, 1],
        [31, 1],
      ]
    : [
        [23, 8],
        [24, 6],
        [25, 4],
        [26, 3],
        [27, 3],
        [28, 3],
        [29, 3],
        [30, 3],
        [31, 3],
      ];
  for (const [y, x0] of spans) p.row(y, x0, PORTRAIT_PX - 1 - x0, a.main);
  // 그늘(오른쪽 아래)과 밝은 쪽(어깨 윗면)
  for (const [y, x0] of spans) {
    p.set(PORTRAIT_PX - 1 - x0, y, a.shade);
    if (y >= 27) p.set(PORTRAIT_PX - 2 - x0, y, a.shade);
  }
  p.row(spans[0][0], spans[0][1] + 1, PORTRAIT_PX - 2 - spans[0][1], a.hi);
  // 깃 (병과 색 장식)
  p.row(22, 11, 20, cls.shade);
  p.row(23, 11, 20, cls.main);
  p.set(12, 24, cls.main);
  p.set(19, 24, cls.main);
  // 가슴판
  p.rect(11, 25, 10, 7, a.shade);
  p.row(25, 11, 20, a.hi);

  if (heavy) {
    // 두꺼운 견갑 (양 어깨 둥근 판 + 리벳)
    for (const side of [0, 1] as const) {
      const x0 = side === 0 ? 1 : 23;
      p.rect(x0, 21, 8, 6, a.main);
      p.row(21, x0 + 1, x0 + 6, a.hi);
      p.row(26, x0, x0 + 7, a.shade);
      p.set(x0 + 2, 23, METAL);
      p.set(x0 + 5, 23, METAL);
    }
    // 가슴 장갑판 가로 이음매
    p.row(28, 11, 20, a.main);
    p.row(30, 11, 20, a.main);
    p.set(15, 27, METAL);
    p.set(16, 27, METAL);
  } else if (s.classId === 'assault') {
    // 한쪽 어깨에만 크게 솟은 방호판. 20행 위로는 x 5 안쪽으로 들이지 않는다 (파일 머리 주석)
    for (const [y, x0, x1] of PAULDRON) {
      p.row(y, x0, x1, y === 25 ? a.shade : a.main);
      p.set(x1, y, a.shade);
    }
    // 윗 가장자리의 밝은 테, 병과 색 띠, 리벳
    for (const [x, y] of [[0, 13], [1, 13], [2, 14], [3, 14], [4, 15], [5, 16], [6, 21], [7, 21], [8, 21], [9, 22], [10, 22]] as const) p.set(x, y, a.hi);
    for (let i = 0; i < 6; i++) {
      p.set(i, 17 + Math.floor(i / 2), cls.accent);
      p.set(i, 18 + Math.floor(i / 2), cls.shade);
    }
    p.set(2, 23, METAL);
    p.set(7, 23, METAL);
    for (const [y, , x1] of PAULDRON) if (y >= 24) p.set(x1, y, METAL);
    // 가슴을 가로지르는 산탄 탄띠 (붉은 탄과 놋쇠 밑동)
    for (let i = 0; i < 8; i++) {
      const x = 21 - Math.round(i * 1.4);
      const shell = i % 2 === 0;
      p.over(x + 1, 24 + i, HARNESS);
      p.over(x, 24 + i, shell ? BRASS[0] : HARNESS);
      p.over(x - 1, 24 + i, shell ? SHELL_RED : HARNESS);
      p.over(x - 2, 24 + i, shell ? SHELL_RED : HARNESS);
    }
  } else if (s.classId === 'infantry') {
    // 군장 멜빵과 탄입대 셋
    for (let y = 24; y <= 31; y++) {
      p.over(10, y, HARNESS);
      p.over(21, y, HARNESS);
    }
    for (const x of [12, 15, 18]) {
      p.rect(x, 28, 2, 3, cls.shade);
      p.row(28, x, x + 1, cls.main);
    }
  } else if (s.classId === 'rocketeer') {
    // 발사관 멜빵 (관과 같은 쪽으로 기운다)
    for (let i = 0; i < 8; i++) {
      const x = 9 + Math.round(i * 1.4);
      p.over(x, 24 + i, HARNESS);
      p.over(x + 1, 24 + i, HARNESS);
    }
    p.rect(13, 27, 2, 2, SILVER);
  } else if (s.classId === 'engineer') {
    // 공구 배낭 어깨끈과 거기 끼운 렌치, 허리의 경고색 공구 띠
    p.rect(8, 24, 3, 8, HARNESS);
    p.set(8, 24, SILVER);
    p.set(10, 24, SILVER);
    p.row(25, 8, 10, SILVER);
    for (let y = 26; y <= 30; y++) p.set(9, y, SILVER);
    for (let x = 11; x <= 20; x++) p.set(x, 30, x % 2 ? HAZARD : METAL);
  } else if (s.classId === 'sniper') {
    // 위장 망토 (어깨를 덮는 천 + 술 장식)
    for (const [y, x0] of spans) {
      p.row(y, x0, x0 + 6, CLOAK.main);
      p.row(y, PORTRAIT_PX - 7 - x0, PORTRAIT_PX - 1 - x0, CLOAK.main);
    }
    for (let x = 3; x <= 28; x += 3) p.over(x, 24 + ((x * 7) % 3), CLOAK.hi);
    for (let x = 4; x <= 27; x += 4) p.over(x, 27 + ((x * 5) % 4), CLOAK.shade);
    p.set(11, 25, CLOAK.shade);
    p.set(20, 25, CLOAK.shade);
  } else if (s.classId === 'support') {
    // 적십자 완장 (화면 왼쪽 팔)
    p.rect(3, 26, 6, 4, BANDAGE);
    p.row(27, 4, 7, CROSS_RED);
    p.row(28, 4, 7, CROSS_RED);
    p.set(5, 26, CROSS_RED);
    p.set(6, 26, CROSS_RED);
    p.set(5, 29, CROSS_RED);
    p.set(6, 29, CROSS_RED);
    // 의료 가방 끈
    for (let i = 0; i < 7; i++) p.set(20 - i, 25 + i, cls.shade);
  }
  // 방어구 단계 모양 (결정 57): 강화 이상 가슴판 이음매, 합금 이상 목 보호대, 최상위 결정 이음매 발광
  const armor = s.armor ?? 0;
  if (armor >= 1 && s.classId !== 'sniper') {
    p.row(28, 12, 19, a.main);
    p.set(12, 26, METAL);
    p.set(19, 26, METAL);
  }
  if (armor >= 2) {
    p.row(21, 12, 19, a.main);
    p.row(22, 11, 20, a.shade);
    p.set(12, 21, a.hi);
  }
  if (a.seam) {
    p.row(27, 13, 18, a.seam);
    p.set(15, 29, a.seam);
    p.set(16, 29, a.seam);
  }
  // 단계 발광 장식 (레이저·펄스: 가슴 등)
  if (s.tier !== 'conventional') {
    p.set(15, 26, a.glow);
    p.set(16, 26, a.glow);
  }
}

function drawFace(p: Canvas32, s: PortraitSpec, skin: readonly [string, string, string]): void {
  const l = s.look;
  for (const [y, x0, x1] of FACE_ROWS[l.face]) {
    p.row(y, x0, x1, skin[0]);
    p.set(x1, y, skin[1]); // 오른쪽 그늘
  }
  // 왼쪽 볼 밝은 쪽
  for (let y = 10; y <= 13; y++) {
    const sp = faceSpan(l.face, y);
    if (sp) p.set(sp[0] + 1, y, skin[2]);
  }
  // 귀
  for (let y = 13; y <= 15; y++) {
    const sp = faceSpan(l.face, y);
    if (!sp) continue;
    p.set(sp[0] - 1, y, skin[0]);
    p.set(sp[1] + 1, y, skin[1]);
  }
  // 턱 밑 그늘
  const last = FACE_ROWS[l.face][FACE_ROWS[l.face].length - 1];
  p.row(last[0], last[1], last[2], skin[1]);

  const closed = s.condition === 'down' || s.condition === 'dead';
  const expr = expressionOf(s.condition);
  const iris = EYE_COLORS[l.eye];
  const lookRight = (l.seed & 1) === 1;
  // 눈두덩 그늘
  for (const x of [12, 13, 18, 19]) p.set(x, 13, skin[1]);
  if (closed) {
    for (const x of [12, 13, 18, 19]) p.set(x, 14, skin[1]);
    p.set(12, 15, OUTLINE);
    p.set(13, 15, OUTLINE);
    p.set(18, 15, OUTLINE);
    p.set(19, 15, OUTLINE);
  } else {
    p.set(12, 14, lookRight ? SCLERA : iris);
    p.set(13, 14, lookRight ? iris : SCLERA);
    p.set(18, 14, lookRight ? SCLERA : iris);
    p.set(19, 14, lookRight ? iris : SCLERA);
    p.set(lookRight ? 13 : 12, 15, OUTLINE);
    p.set(lookRight ? 19 : 18, 15, OUTLINE);
    if (expr === 'pain') {
      // 부상: 한쪽 눈을 찡그린다
      p.set(12, 14, skin[1]);
      p.set(13, 14, skin[1]);
      p.set(12, 15, OUTLINE);
      p.set(13, 15, OUTLINE);
    } else if (expr === 'agony') {
      // 위급: 눈을 크게 뜬다 (아래 흰자)
      p.set(lookRight ? 12 : 13, 15, SCLERA);
      p.set(lookRight ? 18 : 19, 15, SCLERA);
    }
  }
  // 코
  p.set(16, 15, skin[1]);
  p.set(16, 16, skin[1]);
  p.set(15, 17, skin[1]);
  p.set(16, 17, skin[1]);
  // 입 (표정: 보통 = 외모의 입, 부상 = 꽉 다문 입꼬리 내림, 위급 = 이를 악물고 벌린 입)
  const mouthY = 18;
  if (expr === 'pain') {
    p.row(mouthY, 14, 17, MOUTH);
    p.set(13, mouthY + 1, MOUTH);
    p.set(18, mouthY + 1, MOUTH);
  } else if (expr === 'agony') {
    p.rect(14, mouthY, 4, 2, '#3a1414');
    p.row(mouthY, 14, 17, SCLERA);
    p.set(13, mouthY + 1, MOUTH);
    p.set(18, mouthY + 1, MOUTH);
  } else if (l.mouth === 'smirk') {
    p.row(mouthY, 14, 16, MOUTH);
    p.set(17, mouthY - 1, MOUTH);
  } else if (l.mouth === 'frown') {
    p.row(mouthY, 14, 17, MOUTH);
    p.set(13, mouthY + 1, skin[1]);
    p.set(18, mouthY + 1, skin[1]);
  } else {
    p.row(mouthY, 14, 17, MOUTH);
  }
  // 눈썹
  const [hair, hairShade] = HAIR_COLORS[l.hair];
  const browColor = l.hairStyle === 'bald' ? hairShade : hair;
  if (expr === 'pain') {
    // 찌푸림: 안쪽 끝이 내려간 V
    p.row(11, 11, 12, browColor);
    p.row(12, 13, 14, browColor);
    p.row(12, 17, 18, browColor);
    p.row(11, 19, 20, browColor);
    p.set(15, 12, skin[1]); // 미간 주름
  } else if (expr === 'agony') {
    // 고통: 안쪽 끝이 올라간 ㅅ
    p.row(12, 11, 12, browColor);
    p.row(11, 13, 14, browColor);
    p.row(11, 17, 18, browColor);
    p.row(12, 19, 20, browColor);
    p.set(15, 12, skin[1]);
    p.set(16, 12, skin[1]);
  } else if (l.brow === 'flat') {
    p.row(12, 11, 14, browColor);
    p.row(12, 17, 20, browColor);
  } else if (l.brow === 'angled') {
    p.row(11, 11, 12, browColor);
    p.row(12, 13, 14, browColor);
    p.row(12, 17, 18, browColor);
    p.row(11, 19, 20, browColor);
  } else {
    p.row(11, 11, 14, browColor);
    p.row(12, 11, 14, browColor);
    p.row(11, 17, 20, browColor);
    p.row(12, 17, 20, browColor);
  }
  // 얼굴 표식
  if (l.mark === 'freckles') {
    for (const [x, y] of [
      [11, 16],
      [13, 16],
      [12, 17],
      [18, 16],
      [20, 16],
      [19, 17],
    ]) {
      p.set(x, y, skin[1]);
    }
  } else if (l.mark === 'mole') {
    p.set(19, 17, OUTLINE);
  } else if (l.mark === 'paint') {
    // 위장 페인트 (눈 밑 두 줄)
    p.row(16, 10, 13, CLOAK.shade);
    p.row(16, 18, 21, CLOAK.shade);
    p.set(11, 17, CLOAK.shade);
    p.set(20, 17, CLOAK.shade);
  }
  // 수염
  if (l.beard === 'stubble') {
    for (let y = 16; y <= 20; y++) {
      const sp = faceSpan(l.face, y);
      if (!sp) continue;
      for (let x = sp[0]; x <= sp[1]; x++) if ((x + y) % 2 === 0 && (y >= 19 || x <= 12 || x >= 19)) p.over(x, y, skin[1]);
    }
  } else if (l.beard === 'mustache') {
    p.row(17, 14, 17, hair);
    p.set(13, 18, hair);
    p.set(18, 18, hair);
  } else if (l.beard === 'goatee') {
    p.row(19, 14, 17, hair);
    p.row(20, 15, 16, hairShade);
    p.set(14, 17, hair);
    p.set(17, 17, hair);
  } else if (l.beard === 'full') {
    for (let y = 15; y <= 20; y++) {
      const sp = faceSpan(l.face, y);
      if (!sp) continue;
      p.set(sp[0], y, hair);
      p.set(sp[1], y, hairShade);
      if (y >= 17) p.set(sp[0] + 1, y, hair);
      if (y >= 17) p.set(sp[1] - 1, y, hairShade);
    }
    p.row(17, 14, 17, hair);
    p.row(19, 13, 18, hair);
    p.row(20, 13, 18, hairShade);
    p.row(18, 14, 17, MOUTH);
  }
  // 흉터
  if (l.scar === 'cheek') {
    p.set(20, 15, SCAR);
    p.set(20, 16, SCAR);
    p.set(21, 17, SCAR);
  } else if (l.scar === 'brow') {
    for (let y = 10; y <= 13; y++) p.set(19, y, SCAR);
  } else if (l.scar === 'nose') {
    p.row(16, 14, 17, SCAR);
  } else if (l.scar === 'lip') {
    p.set(15, 17, SCAR);
    p.set(15, 19, SCAR);
  }
}

/** 표정: 보통(fit·부상 회복 중) · 부상(hurt) · 위급(critical). 쓰러짐·전사는 눈을 감는다 */
export type Expression = 'calm' | 'pain' | 'agony';
export function expressionOf(c: PortraitCondition): Expression {
  return c === 'hurt' ? 'pain' : c === 'critical' ? 'agony' : 'calm';
}

/** 철모 아래로 보이는 머리카락 (구레나룻·긴 머리). 두건이면 앞머리 */
function drawHair(p: Canvas32, s: PortraitSpec, hooded: boolean): void {
  const l = s.look;
  if (l.hairStyle === 'bald') return;
  const [hair, shade] = HAIR_COLORS[l.hair];
  if (hooded) {
    if (l.hairStyle === 'buzz') return;
    p.row(9, 11, 20, hair);
    p.row(10, 11, 13, hair);
    if (l.hairStyle === 'side' || l.hairStyle === 'long') p.row(10, 11, 16, hair);
    p.set(20, 10, shade);
    return;
  }
  const sp = faceSpan(l.face, 12) ?? [9, 22];
  if (l.hairStyle === 'buzz') {
    p.set(sp[0], 11, shade);
    p.set(sp[1], 11, shade);
    return;
  }
  // 구레나룻
  for (let y = 11; y <= 13; y++) {
    const r = faceSpan(l.face, y);
    if (!r) continue;
    p.set(r[0], y, hair);
    p.set(r[1], y, shade);
  }
  if (l.hairStyle === 'side') {
    // 한쪽으로 넘긴 앞머리
    p.row(11, sp[0], sp[0] + 4, hair);
    p.set(sp[0] + 1, 12, hair);
  } else if (l.hairStyle === 'long') {
    for (let y = 12; y <= 21; y++) {
      p.set(sp[0] - 1, y, hair);
      p.set(sp[0] - 2, y + 1, shade);
      p.set(sp[1] + 1, y, shade);
      p.set(sp[1] + 2, y + 1, shade);
    }
  }
}

type Dome = readonly (readonly [number, number])[];
/** 철모 돔 [y, 왼쪽 x]: 둥근 기본 · 넓은 기관총병 · 낮은 로켓병 · 윗면이 평평한 기술병 안전모 */
const DOME_ROUND: Dome = [[3, 12], [4, 10], [5, 9], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8]];
const DOME_WIDE: Dome = [[2, 11], [3, 8], [4, 7], [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6]];
const DOME_LOW: Dome = [[4, 12], [5, 10], [6, 9], [7, 9], [8, 9], [9, 9], [10, 9]];
const DOME_BOXY: Dome = [[3, 9], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [9, 8]];

/** 로켓병의 큰 귀마개 (철모와 장교 모자에서 같은 자리) */
function drawEarCups(p: Canvas32, s: PortraitSpec): void {
  const cls = CLASS_COLORS[s.classId];
  for (const x0 of [4, 23]) {
    p.row(10, x0 + 1, x0 + 3, STEEL.shade);
    p.rect(x0, 11, 5, 6, METAL);
    p.row(17, x0 + 1, x0 + 3, METAL);
    p.row(11, x0, x0 + 4, STEEL.shade);
    p.rect(x0 + 1, 12, 3, 4, cls.main);
    p.row(15, x0 + 1, x0 + 3, cls.shade);
    p.set(x0 + 1, 12, '#ffffff');
  }
}

/** 보병의 들어 올린 야간투시경: 철모 앞 받침에서 위로 젖힌 두 대롱. lit = 하사부터 렌즈가 켜진다 */
function drawNightVision(p: Canvas32, lit: boolean): void {
  p.rect(14, 7, 4, 2, METAL);
  p.rect(15, 4, 2, 3, STEEL.shade);
  p.row(3, 11, 20, METAL);
  for (const x0 of [11, 18]) {
    p.rect(x0, 0, 3, 3, METAL);
    p.set(x0, 0, STEEL.shade);
    p.set(x0 + 1, 1, NVG_LENS[lit ? 1 : 0]);
    if (lit) p.set(x0 + 1, 2, NVG_LENS[1]);
  }
}

function drawHelmet(p: Canvas32, s: PortraitSpec): void {
  const a = armorOf(s);
  const cls = CLASS_COLORS[s.classId];
  const c = s.classId;
  const heavy = c === 'heavy';
  const medic = c === 'support';
  const dome = heavy ? DOME_WIDE : c === 'rocketeer' ? DOME_LOW : c === 'engineer' ? DOME_BOXY : DOME_ROUND;
  // 의무병의 흰 철모와 기술병의 경고색 안전모는 방어구 단계와 상관없이 제 색이다
  const body = medic ? '#d9dde2' : c === 'engineer' ? HARD_HAT.main : a.main;
  const bodyShade = medic ? '#a9b0b8' : c === 'engineer' ? HARD_HAT.shade : a.shade;
  const bodyHi = c === 'engineer' ? HARD_HAT.hi : a.hi;
  for (const [y, x0] of dome) {
    p.row(y, x0, PORTRAIT_PX - 1 - x0, body);
    p.set(PORTRAIT_PX - 1 - x0, y, bodyShade);
    p.set(PORTRAIT_PX - 2 - x0, y, bodyShade);
  }
  // 윗면 반사광
  const top = dome[1];
  p.row(top[0], top[1] + 2, top[1] + 5, bodyHi);
  p.set(top[1] + 1, top[0] + 1, bodyHi);
  // 챙(테): 기술병은 양옆으로 넓게 나온 평평한 두 줄, 로켓병은 돔 너비 그대로
  if (c === 'engineer') {
    p.row(10, 5, 26, body);
    p.row(10, 6, 12, bodyHi);
    p.row(11, 5, 26, bodyShade);
  } else {
    const rimX = heavy ? 5 : c === 'rocketeer' ? 9 : 7;
    p.row(11, rimX, PORTRAIT_PX - 1 - rimX, bodyShade);
  }
  if (heavy) {
    p.row(12, 6, 25, a.shade);
    // 뺨 보호대
    for (let y = 12; y <= 17; y++) {
      p.set(6, y, a.main);
      p.set(7, y, a.main);
      p.set(8, y, a.shade);
      p.set(23, y, a.shade);
      p.set(24, y, a.main);
      p.set(25, y, a.shade);
    }
    p.set(7, 14, METAL);
    p.set(24, 14, METAL);
  } else {
    // 턱끈
    for (let y = 16; y <= 18; y++) {
      const sp = faceSpan(s.look.face, y);
      if (!sp) continue;
      p.set(sp[0], y, METAL);
      p.set(sp[1], y, METAL);
    }
  }
  if (c === 'assault') {
    // 철모 위 고글 (병과 강조색 렌즈)
    p.row(8, 8, 23, METAL);
    p.rect(10, 7, 5, 3, METAL);
    p.rect(17, 7, 5, 3, METAL);
    p.row(8, 11, 13, cls.accent);
    p.row(8, 18, 20, cls.accent);
    p.set(11, 8, '#ffe0cc');
    p.set(18, 8, '#ffe0cc');
    // 정수리에서 이마로 내려오는 볏
    for (let y = 0; y <= 6; y++) {
      p.set(15, y, cls.accent);
      p.set(16, y, cls.shade);
    }
    for (let y = 1; y <= 3; y++) {
      p.set(14, y, cls.main);
      p.set(17, y, cls.shade);
    }
  } else if (medic) {
    // 이마의 적십자
    p.rect(13, 4, 6, 6, '#f4f5f6');
    p.rect(15, 5, 2, 4, CROSS_RED);
    p.rect(14, 6, 4, 2, CROSS_RED);
    // 헤드셋: 오른쪽 귀 덮개 + 마이크 대
    p.rect(22, 12, 2, 4, METAL);
    p.set(22, 16, METAL);
    p.set(21, 17, METAL);
    p.set(20, 18, '#59626e');
  } else if (c === 'infantry') {
    p.over(10, 7, a.shade);
    p.over(21, 6, a.shade);
    p.over(20, 9, a.hi);
    drawNightVision(p, s.rank >= 2);
  } else if (c === 'rocketeer') {
    drawEarCups(p, s);
  } else if (c === 'engineer') {
    // 위로 젖힌 용접 가리개: 안전모 위로 솟은 어두운 판과 보는 창
    p.rect(11, 0, 10, 6, METAL);
    p.row(0, 12, 19, STEEL.shade);
    p.rect(13, 1, 6, 3, WELD_GLASS[0]);
    p.row(1, 14, 15, WELD_GLASS[1]);
    for (const x of [9, 22]) {
      p.set(x, 7, METAL);
      p.set(x === 9 ? 10 : 21, 6, METAL);
    }
  } else if (c === 'rookie') {
    // 위장 덮개 무늬
    p.over(11, 6, a.shade);
    p.over(15, 5, a.shade);
    p.over(19, 7, a.shade);
    p.over(13, 9, a.shade);
    p.over(21, 9, a.hi);
  } else if (heavy) {
    // 병과 색 띠
    p.row(9, 7, 24, cls.shade);
  }
  // 단계 발광 (레이저·펄스: 철모 옆 표시등)
  if (s.tier !== 'conventional' && !medic) {
    p.set(heavy ? 7 : 9, 9, a.glow);
    p.set(heavy ? 24 : 22, 9, a.glow);
  }
}

function drawHood(p: Canvas32, s: PortraitSpec): void {
  // 저격병 두건: 얼굴 둘레를 감싸고 어깨로 흘러내린다
  const outer: [number, number][] = [
    [3, 12],
    [4, 10],
    [5, 9],
    [6, 8],
    [7, 7],
    [8, 7],
    [9, 7],
    [10, 6],
    [11, 6],
    [12, 6],
    [13, 6],
    [14, 6],
    [15, 6],
    [16, 6],
    [17, 6],
    [18, 6],
    [19, 7],
    [20, 7],
    [21, 8],
    [22, 9],
  ];
  for (const [y, x0] of outer) {
    for (let x = x0; x <= PORTRAIT_PX - 1 - x0; x++) {
      const sp = faceSpan(s.look.face, y);
      const inFace = sp && y >= 9 && x >= sp[0] && x <= sp[1];
      if (!inFace) p.set(x, y, CLOAK.main);
    }
    p.set(PORTRAIT_PX - 1 - x0, y, CLOAK.shade);
  }
  // 얼굴 둘레 그늘 (두건 안쪽)
  for (let y = 9; y <= 20; y++) {
    const sp = faceSpan(s.look.face, y);
    if (!sp) continue;
    p.set(sp[0] - 1, y, CLOAK.shade);
    p.set(sp[1] + 1, y, CLOAK.shade);
  }
  p.row(8, 11, 20, CLOAK.shade);
  // 술 장식 (위장망)
  for (const [x, y] of [
    [9, 5],
    [22, 6],
    [7, 9],
    [24, 11],
    [6, 14],
    [25, 16],
    [7, 19],
  ]) {
    p.set(x, y, CLOAK.hi);
  }
  // 조준 단안경 (오른쪽 눈): 금속 고리 + 단계 색 렌즈
  const glow = armorOf(s).glow;
  p.rect(17, 13, 4, 3, METAL);
  p.set(18, 14, glow);
  p.set(19, 14, s.tier === 'conventional' ? '#ff7a5c' : glow);
  p.row(13, 21, 23, METAL);
}

// ---------- 장교 차림 (18 문서 4.4절, 필드 대원 fieldSoldierArt.ts 와 같은 차림) ----------
// 소위 = 지휘관 모자(저격병은 베레)와 흰 견장 → 중위 = 등의 안테나와 깃 → 대위 = 세운 겉옷 깃 → 소령 = 한쪽 어깨 망토와 은줄.
const CAP_VISOR = '#15181d';
const CAP_BAND = '#f1efe6';
const CAP_BAND_SHADE = '#c9d2dc';
const SASH = { main: '#8f7bff', hi: '#e9e5ff', deep: '#3a2f8f' };

function tone(hex: string, k: number): string {
  const to = k < 0 ? 0 : 255;
  return `#${rgb(hex)
    .map((v) => Math.round(v + (to - v) * Math.abs(k)).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** 등 뒤의 안테나와 깃 (몸보다 먼저 그린다). 기둥이 오른쪽 끝에 가까우면 깃을 안쪽으로 단다 */
function drawOfficerAntenna(p: Canvas32, s: PortraitSpec, x = 28): void {
  const cls = CLASS_COLORS[s.classId];
  const inward = x > 28;
  for (let y = 2; y <= 24; y++) p.set(x, y, METAL);
  p.set(x, 1, '#9fe3ff');
  p.rect(inward ? x - 3 : x + 1, 2, 3, 2, CAP_BAND);
  p.rect(inward ? x - 2 : x + 1, 4, 2, 1, cls.accent);
}

/** 몸 위의 장교 차림: 겉옷 깃, 망토와 은줄, 감응 장교의 보라 띠 */
function drawOfficerBody(p: Canvas32, s: PortraitSpec, g: OfficerGrade): void {
  const cls = CLASS_COLORS[s.classId];
  const coat = tone(cls.shade, -0.35);
  if (s.marks?.psi) {
    // 오른쪽 어깨에서 왼쪽 허리로
    for (let i = 0; i < 9; i++) {
      const x = 20 - i;
      p.over(x, 23 + i, SASH.hi);
      p.over(x - 1, 23 + i, SASH.main);
      p.over(x - 2, 23 + i, SASH.main);
      p.over(x - 3, 23 + i, SASH.deep);
    }
  }
  if (g >= 3) {
    // 세운 겉옷 깃: 목 양옆의 어두운 날개, 바깥 가장자리에 흰 줄
    for (const [y, x0] of [[20, 11], [21, 10], [22, 9], [23, 8], [24, 8], [25, 9], [26, 10], [27, 11]] as const) {
      p.row(y, x0, 12, coat);
      p.row(y, 19, 31 - x0, coat);
      p.set(x0, y, CAP_BAND);
      p.set(31 - x0, y, CAP_BAND);
    }
  }
  if (g >= 4) {
    // 화면 왼쪽 어깨의 짧은 망토 (주름 + 흰 밑단)
    const cape = cls.accent;
    const fold = tone(cls.accent, -0.3);
    for (let y = 22; y <= 31; y++) {
      const x1 = Math.min(11, 7 + Math.floor((y - 22) / 2));
      const x0 = Math.max(0, 6 - (y - 22) * 2);
      for (let x = x0; x <= x1; x++) p.set(x, y, x === x1 ? CAP_BAND : (x1 - x) % 3 === 2 ? fold : cape);
    }
    p.row(22, 5, 8, tone(cls.accent, 0.35));
    // 걸쇠와 가슴의 은줄
    p.rect(8, 23, 2, 2, SILVER);
    for (const [x, y] of [[10, 25], [11, 26], [12, 27], [13, 28], [14, 28], [15, 28], [16, 27], [17, 26], [18, 25]] as const) p.set(x, y, SILVER);
  }
}

/** 흰 견장: 어깨선 위로 한 칸 솟는다. 계급장 칸을 가리지 않게 맨 나중에 그린다 */
function drawEpaulettes(p: Canvas32, s: PortraitSpec, g: OfficerGrade): void {
  if (s.classId === 'heavy') {
    for (const x0 of [1, 23]) {
      if (g >= 4 && x0 === 1) continue; // 망토 쪽
      p.rect(x0 + 1, 20, 6, 2, CAP_BAND);
      p.row(21, x0 + 1, x0 + 6, CAP_BAND_SHADE);
    }
    return;
  }
  if (g < 4) {
    p.row(22, 7, 10, CAP_BAND);
    p.row(23, 5, 10, CAP_BAND);
    for (const x of [5, 7, 9]) p.set(x, 24, CAP_BAND_SHADE);
  }
  p.row(22, 21, 24, CAP_BAND);
  p.row(23, 21, 26, CAP_BAND);
  for (const x of [22, 24, 26]) p.set(x, 24, CAP_BAND_SHADE);
}

/** 철모 대신 쓰는 지휘관 모자. 저격병은 베레를 쓰고 두건을 목에 내린다. 모자에도 병과의 머리 장비가 작게 남는다 */
function drawOfficerCap(p: Canvas32, s: PortraitSpec, g: OfficerGrade): void {
  const a = armorOf(s);
  const cls = CLASS_COLORS[s.classId];
  const hi = tone(cls.main, 0.35);
  if (s.classId === 'sniper') {
    // 목에 내린 두건
    for (const [y, x0, x1] of [[20, 8, 11], [21, 7, 12], [22, 7, 12]] as const) {
      p.row(y, x0, x1, CLOAK.main);
      p.row(y, 31 - x1, 31 - x0, CLOAK.main);
      p.set(31 - x0, y, CLOAK.shade);
    }
    p.set(8, 21, CLOAK.hi);
    // 한쪽으로 처진 베레
    const beret: [number, number, number][] = [[3, 12, 19], [4, 9, 22], [5, 8, 24], [6, 7, 25], [7, 7, 26], [8, 8, 26]];
    for (const [y, x0, x1] of beret) {
      p.row(y, x0, x1, cls.main);
      p.set(x1, y, cls.shade);
      p.set(x1 - 1, y, cls.shade);
    }
    p.row(8, 20, 26, cls.shade);
    p.row(4, 11, 15, hi);
    p.row(9, 8, 23, '#3a3128');
    p.row(10, 8, 23, '#241e18');
    p.rect(10, 5, 3, 3, g >= 4 ? SILVER : CAP_BAND);
    p.set(11, 6, cls.accent);
    // 조준 단안경 (두건을 쓴 저격병과 같은 것)
    const glow = a.glow;
    p.rect(17, 13, 4, 3, METAL);
    p.set(18, 14, glow);
    p.set(19, 14, s.tier === 'conventional' ? '#ff7a5c' : glow);
    p.row(13, 21, 23, METAL);
    return;
  }
  const heavy = s.classId === 'heavy';
  const wd = heavy ? 1 : 0;
  // 위가 넓고 납작한 모자
  const crown: [number, number][] = [[2, 10], [3, 7], [4, 6], [5, 6], [6, 7]];
  for (const [y, x0] of crown) {
    p.row(y, x0 - wd, 31 - x0 + wd, y === 6 ? cls.shade : cls.main);
    p.set(31 - x0 + wd, y, cls.shade);
    p.set(30 - x0 + wd, y, cls.shade);
  }
  p.row(3, 9, 14, hi);
  if (g >= 4) p.row(2, 10 - wd, 21 + wd, CAP_BAND); // 소령: 흰 정수리 테
  // 흰 띠와 검은 챙
  p.row(7, 8 - wd, 23 + wd, CAP_BAND);
  p.row(8, 8 - wd, 23 + wd, CAP_BAND_SHADE);
  p.row(9, 8 - wd, 23 + wd, '#2a313b');
  p.row(10, 7 - wd, 24 + wd, CAP_VISOR);
  p.row(9, 9, 15, '#5a6574'); // 챙의 윤
  if (s.classId === 'support') {
    // 모자 앞의 적십자
    p.rect(13, 3, 6, 5, '#f4f5f6');
    p.rect(15, 3, 2, 5, CROSS_RED);
    p.rect(14, 4, 4, 2, CROSS_RED);
    // 헤드셋
    p.rect(22, 12, 2, 4, METAL);
    p.set(22, 16, METAL);
    p.set(21, 17, METAL);
    p.set(20, 18, '#59626e');
  } else if (s.classId === 'assault') {
    // 모자에 올려 쓴 고글과 정수리의 깃털
    p.row(5, 6, 25, METAL);
    p.rect(10, 4, 5, 3, METAL);
    p.rect(17, 4, 5, 3, METAL);
    p.row(5, 11, 13, cls.accent);
    p.row(5, 18, 20, cls.accent);
    p.set(11, 5, '#ffe0cc');
    p.set(18, 5, '#ffe0cc');
    p.rect(14, 0, 4, 2, cls.accent);
    p.row(0, 15, 16, CAP_BAND);
    p.rect(15, 2, 2, 1, cls.accent);
  } else if (s.classId === 'engineer') {
    // 모자 위로 젖힌 용접 가리개
    p.rect(12, 0, 8, 5, METAL);
    p.rect(13, 1, 6, 3, WELD_GLASS[0]);
    p.row(1, 14, 15, WELD_GLASS[1]);
    p.row(5, 14, 17, HARD_HAT.main);
  } else {
    // 모표
    p.rect(14, 4, 4, 4, SILVER);
    p.rect(15, 5, 2, 2, cls.accent);
    if (g >= 4) {
      p.set(13, 6, SILVER);
      p.set(18, 6, SILVER);
    }
    if (s.classId === 'infantry') {
      // 모자 위에 접어 올린 투시경
      for (const x0 of [11, 18]) {
        p.rect(x0, 0, 3, 2, METAL);
        p.set(x0 + 1, 0, NVG_LENS[1]);
      }
      p.row(1, 14, 17, STEEL.shade);
    }
  }
  if (s.classId === 'rocketeer') drawEarCups(p, s);
  if (heavy) {
    // 뺨 보호대 (철모 때와 같은 자리)
    for (let y = 12; y <= 17; y++) {
      p.set(6, y, a.main);
      p.set(7, y, a.main);
      p.set(8, y, a.shade);
      p.set(23, y, a.shade);
      p.set(24, y, a.main);
      p.set(25, y, a.shade);
    }
    p.set(7, 14, METAL);
    p.set(24, 14, METAL);
  }
  if (s.tier !== 'conventional') {
    p.set(8 - wd, 8, a.glow);
    p.set(23 + wd, 8, a.glow);
  }
}

/**
 * 계급이 오를수록 달라지는 머리 장비 (결정 57): 하사(2)부터 철모 옆 야간 투시 장치, 중사(3)부터 왼쪽 무전 마이크.
 * 장교(4~)는 철모를 벗고 지휘관 모자를 쓰므로(drawOfficerCap) 마이크만 남는다. 두건(저격병)은 마이크로 대신한다.
 * 보병은 이미 철모에 투시경이 있어 하사부터 그 렌즈가 켜진다(drawNightVision). 장치를 하나 더 달지 않는다
 */
function drawRankGear(p: Canvas32, s: PortraitSpec, hooded: boolean): void {
  const officer = officerGrade(s.rank) > 0;
  if (!officer && s.rank >= 2 && !hooded && s.classId !== 'infantry') {
    p.rect(8, 6, 3, 3, METAL);
    p.set(9, 7, '#9fe3ff');
    p.set(10, 5, METAL);
  }
  if (officer || s.rank >= 3) {
    p.rect(8, 13, 1, 4, METAL);
    p.set(9, 17, METAL);
    p.set(10, 18, '#59626e');
  }
}

// ---------- 파일럿 복장 (공중전, 결정 47·48 의 파일럿 초상) ----------
const FLIGHT_SUIT = { main: '#6f7d6a', shade: '#4c5849', hi: '#8e9c88' };
const LIFE_VEST = '#d9a23a';
const PILOT_HELMET = { main: '#d9dde2', shade: '#a9b0b8', hi: '#f4f6f8' };
const VISOR = '#2b3a52';
/** 헬멧 줄무늬 색 (파일럿마다 다름, 외모 시드) */
const HELMET_STRIPES = ['#d8333d', '#3f7fd6', '#e0a030', '#3fae6a', '#8a5ad6', '#e06a2a'];

function drawPilotBody(p: Canvas32, skin: readonly [string, string, string]): void {
  const a = FLIGHT_SUIT;
  p.rect(13, 19, 6, 5, skin[0]);
  p.row(19, 13, 18, skin[1]);
  const spans: [number, number][] = [
    [23, 7],
    [24, 5],
    [25, 4],
    [26, 3],
    [27, 3],
    [28, 3],
    [29, 3],
    [30, 3],
    [31, 3],
  ];
  for (const [y, x0] of spans) {
    p.row(y, x0, PORTRAIT_PX - 1 - x0, a.main);
    p.set(PORTRAIT_PX - 1 - x0, y, a.shade);
  }
  p.row(23, 8, 23, a.hi);
  // 세운 깃과 지퍼
  p.row(22, 12, 19, a.shade);
  p.rect(12, 23, 2, 2, a.hi);
  p.rect(18, 23, 2, 2, a.hi);
  for (let y = 24; y < 32; y++) p.set(16, y, METAL);
  // 구명조끼 띠와 낙하산 멜빵
  p.rect(9, 25, 3, 7, LIFE_VEST);
  p.rect(20, 25, 3, 7, LIFE_VEST);
  for (let i = 0; i < 6; i++) {
    p.set(12 + i, 26 + i, HARNESS);
    p.set(19 - i, 26 + i, HARNESS);
  }
  // 왼쪽 가슴 조종사 날개 휘장
  p.row(28, 4, 8, SILVER);
  p.row(27, 5, 7, SILVER);
  p.set(6, 29, GOLD);
}

function drawPilotHelmet(p: Canvas32, s: PortraitSpec): void {
  const h = PILOT_HELMET;
  const dome: [number, number][] = [
    [2, 11],
    [3, 9],
    [4, 8],
    [5, 7],
    [6, 7],
    [7, 7],
    [8, 7],
    [9, 7],
    [10, 7],
    [11, 7],
    [12, 7],
  ];
  for (const [y, x0] of dome) {
    p.row(y, x0, PORTRAIT_PX - 1 - x0, h.main);
    p.set(PORTRAIT_PX - 1 - x0, y, h.shade);
  }
  // 귀 덮개 (얼굴 양옆)
  for (let y = 12; y <= 17; y++) {
    p.set(7, y, h.main);
    p.set(8, y, h.shade);
    p.set(23, y, h.shade);
    p.set(24, y, h.main);
  }
  p.row(3, 12, 15, h.hi);
  // 가운데 줄무늬 (파일럿마다 색)
  const stripe = HELMET_STRIPES[s.look.seed % HELMET_STRIPES.length];
  for (let y = 2; y <= 9; y++) {
    p.set(15, y, stripe);
    p.set(16, y, stripe);
  }
  // 올려 둔 차양 (어두운 유리 + 반사)
  p.row(8, 8, 23, VISOR);
  p.row(9, 8, 23, VISOR);
  p.row(10, 9, 22, '#1b2536');
  p.set(10, 8, '#9fe3ff');
  p.set(11, 8, '#9fe3ff');
  // 한쪽에 걸어 둔 산소 마스크와 호스
  p.rect(4, 15, 3, 4, METAL);
  p.set(5, 16, '#59626e');
  p.set(5, 19, METAL);
  p.set(6, 20, METAL);
  p.set(7, 21, METAL);
  // 단계 발광은 없다 (무기 단계 무관)
}

function drawRank(p: Canvas32, rank: RankIndex): void {
  if (rank <= 0) return;
  // 오른쪽 어깨(화면 오른쪽) 계급 패치
  const x0 = 22;
  const y0 = 24;
  p.rect(x0 - 1, y0 - 1, 7, 7, '#14181d');
  if (rank <= 3) {
    // 부사관: 갈매기 1~3개 (위로 뾰족한 두 줄 꺾쇠, 사이 한 줄 띄움)
    for (let i = 0; i < rank; i++) {
      const y = y0 + 4 - i * 2 - (rank === 1 ? 1 : 0);
      p.row(y, x0 + 1, x0 + 3, SILVER);
      p.set(x0, y + 1, SILVER);
      p.set(x0 + 4, y + 1, SILVER);
    }
    return;
  }
  // 장교: 금빛 막대(소위 1·중위 2) 또는 마름모(대위 1·소령 2)
  if (rank <= 5) {
    for (let i = 0; i < rank - 3; i++) p.row(y0 + 1 + i * 2, x0, x0 + 4, GOLD);
    return;
  }
  const n = rank - 5;
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? x0 + 2 : x0 + 1 + i * 2;
    const cy = n === 1 ? y0 + 2 : y0 + 1 + i * 2;
    p.set(cx, cy - 1, GOLD);
    p.set(cx - 1, cy, GOLD);
    p.set(cx, cy, '#fff3b8');
    p.set(cx + 1, cy, GOLD);
    p.set(cx, cy + 1, GOLD);
  }
}

function drawCondition(p: Canvas32, s: PortraitSpec, skin: readonly [string, string, string]): void {
  const c = s.condition;
  if (c === 'hurt') {
    // 뺨 반창고 + 긁힌 자국
    p.rect(10, 16, 3, 2, BANDAGE);
    p.set(11, 16, BANDAGE_SHADE);
    p.set(20, 11, BLOOD);
  } else if (c === 'critical') {
    // 이마에서 흘러내리는 피 + 멍
    for (let y = 11; y <= 16; y++) p.set(19 + (y > 13 ? 1 : 0), y, BLOOD);
    p.set(20, 17, BLOOD);
    p.set(12, 15, skin[1]);
    p.set(11, 14, '#6b4a6e');
    p.set(11, 15, '#6b4a6e');
  } else if (c === 'wounded') {
    // 머리 붕대 + 팔걸이
    const sp = faceSpan(s.look.face, 11) ?? [9, 22];
    p.row(11, sp[0], sp[1], BANDAGE);
    p.row(12, sp[0], sp[0] + 3, BANDAGE_SHADE);
    p.set(sp[1] - 2, 11, BLOOD);
    for (let i = 0; i < 8; i++) {
      p.over(8 + i * 2, 31 - i, BANDAGE);
      p.over(9 + i * 2, 31 - i, BANDAGE);
    }
  }
  if (s.tired && c !== 'dead') {
    // 피로: 눈 밑 그늘 + 땀방울
    for (const x of [12, 13, 18, 19]) p.set(x, 16, skin[1]);
    p.set(22, 9, '#bfe6ff');
    p.set(22, 10, '#7fc4f0');
  }
}

/** 4방향 이웃이 칠해진 빈칸을 검은 외곽선으로 */
function outline(p: Canvas32): void {
  const marks: number[] = [];
  for (let y = 0; y < PORTRAIT_PX; y++) {
    for (let x = 0; x < PORTRAIT_PX; x++) {
      if (p.get(x, y) !== null) continue;
      if (p.get(x - 1, y) !== null || p.get(x + 1, y) !== null || p.get(x, y - 1) !== null || p.get(x, y + 1) !== null) {
        if (![p.get(x - 1, y), p.get(x + 1, y), p.get(x, y - 1), p.get(x, y + 1)].every((v) => v === null || v === OUTLINE)) marks.push(y * PORTRAIT_PX + x);
      }
    }
  }
  for (const i of marks) p.px[i] = OUTLINE;
}

/** 병과 배경 무늬 (결정 57): 색이 아니라 무늬로도 병과를 알 수 있게 아주 옅게 */
export function classBackdrop(classId: ClassId, x: number, y: number): number {
  switch (classId) {
    case 'rookie': // 훈련장 격자
      return x % 5 === 2 || y % 5 === 2 ? 7 : 0;
    case 'assault': // 돌진 사선
      return (x - y + 64) % 7 === 0 || (x - y + 64) % 7 === 1 ? 9 : 0;
    case 'infantry': // 갈매기 줄
      return (y + Math.abs((x % 10) - 5)) % 8 === 0 ? 9 : 0;
    case 'rocketeer': // 큰 동심 폭발 고리
      return Math.abs(Math.hypot(x - 26, y - 26) % 8) < 1 ? 9 : 0;
    case 'heavy': // 아래쪽 경고 띠
      return y >= 26 && Math.floor((x + y) / 2) % 2 === 0 ? 12 : y % 8 === 0 ? 5 : 0;
    case 'sniper': {
      // 조준경 고리와 십자선
      const d = Math.hypot(x - 15.5, y - 14);
      return Math.abs(d - 13) < 0.6 || x === 15 || y === 14 ? 9 : 0;
    }
    case 'support': // 작은 십자
      return (x % 8 === 4 && y % 8 >= 3 && y % 8 <= 5) || (y % 8 === 4 && x % 8 >= 3 && x % 8 <= 5) ? 9 : 0;
    case 'engineer': {
      // 왼쪽 위 귀퉁이의 톱니바퀴 (신병의 모눈과 헷갈리지 않게)
      const d = Math.hypot(x - 4.5, y - 5.5);
      const tooth = Math.floor((Math.atan2(y - 5.5, x - 4.5) + Math.PI) / (Math.PI / 5)) % 2 === 0;
      return (d >= 5 && d < 7.5) || (d >= 7.5 && d < 9.5 && tooth) || d < 1.6 ? 11 : 0;
    }
  }
}

function background(s: PortraitSpec, x: number, y: number): Rgb {
  if (s.outfit === 'pilot') {
    // 하늘: 위는 짙은 남색, 아래로 갈수록 청록, 옅은 구름 띠
    const k = y / 31;
    const cloud = (y === 20 || y === 21) && (x * 7 + y * 3) % 11 < 6 ? 14 : 0;
    const base: Rgb = s.condition === 'dead' ? [18, 18, 20] : [Math.round(16 + 20 * k + cloud), Math.round(28 + 44 * k + cloud), Math.round(52 + 40 * k + cloud)];
    if (s.buffed && (x === 0 || y === 0 || x === PORTRAIT_PX - 1 || y === PORTRAIT_PX - 1)) return [108, 240, 138];
    return base;
  }
  const base: Rgb = s.condition === 'critical' ? [58, 18, 24] : s.condition === 'dead' ? [18, 18, 20] : [14, 21, 25];
  const cls = rgb(CLASS_COLORS[s.classId].shade);
  // 아래로 갈수록 병과 색이 비친다 + 병과 무늬
  const k = Math.max(0, (y - 12) / 20) * 0.38;
  const stripe = classBackdrop(s.classId, x, y);
  const out: Rgb = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = Math.round(base[i] * (1 - k) + cls[i] * k + stripe);
  if (s.buffed && (x === 0 || y === 0 || x === PORTRAIT_PX - 1 || y === PORTRAIT_PX - 1)) return [108, 240, 138];
  return out;
}

/** 배경을 뺀 인물 그림 (외곽선 포함) */
function paint(s: PortraitSpec): Canvas32 {
  const p = new Canvas32();
  const skin = SKIN_TONES[s.look.skin];
  if (s.outfit === 'pilot') {
    drawPilotBody(p, skin);
    drawFace(p, s, skin);
    drawHair(p, s, false);
    drawPilotHelmet(p, s);
    drawRank(p, s.rank);
  } else if (s.marks?.mech) {
    // 기갑 장교: 슈트는 그대로 두고 등의 안테나와 어깨판의 흰 테두리만 더한다 (전장 슈트와 같은 표시)
    const g = officerGrade(s.rank);
    if (g >= 2) drawOfficerAntenna(p, s);
    drawMechBust(p, s.marks.mech, s.classId);
    drawFace(p, s, skin);
    drawMechHelmet(p, s.marks.mech);
    if (g) {
      p.row(18, 0, 8, CAP_BAND);
      p.row(18, 23, 31, CAP_BAND);
    }
    drawRank(p, s.rank);
  } else {
    const g = officerGrade(s.rank);
    // 장교는 두건·철모 대신 모자를 쓴다
    const hooded = s.classId === 'sniper' && g === 0;
    const kit = KITS[s.classId];
    kit.back?.(p, s, g);
    if (g >= 2 && kit.antennaX !== null) drawOfficerAntenna(p, s, kit.antennaX);
    drawBody(p, s, skin);
    if (s.classId === 'heavy') drawAmmoBelt(p);
    if (g) drawOfficerBody(p, s, g);
    if (hooded) drawHood(p, s);
    drawFace(p, s, skin);
    drawHair(p, s, hooded);
    if (g) {
      drawOfficerCap(p, s, g);
    } else if (hooded) {
      // 두건 테두리를 머리카락 위에 다시 (앞머리가 두건 밖으로 나오지 않게)
      p.row(8, 11, 20, CLOAK.shade);
    } else {
      drawHelmet(p, s);
    }
    drawRankGear(p, s, hooded);
    if (s.marks) drawFaceMarks(p, s.marks, s.condition === 'down' || s.condition === 'dead', s.classId === 'sniper');
    drawRank(p, s.rank);
    if (g) drawEpaulettes(p, s, g);
  }
  drawCondition(p, s, skin);
  outline(p);
  return p;
}

/** 배경을 뺀 모양 (32×32, 인물 칸 = 1). 병과가 색 없이 형태로 갈리는지 볼 때 쓴다 */
export function portraitMask(s: PortraitSpec): Uint8Array {
  return Uint8Array.from(paint(s).px, (c) => (c === null ? 0 : 1));
}

/** 초상 RGBA (32×32×4). 배경까지 채워진 불투명 그림 */
export function renderPortrait(s: PortraitSpec): Uint8ClampedArray<ArrayBuffer> {
  const p = paint(s);
  const out = new Uint8ClampedArray(PORTRAIT_PX * PORTRAIT_PX * 4);
  const fade = s.condition === 'dead' ? 1 : s.condition === 'down' ? 0.55 : 0;
  const dim = s.condition === 'dead' ? 0.55 : s.condition === 'down' ? 0.85 : 1;
  for (let y = 0; y < PORTRAIT_PX; y++) {
    for (let x = 0; x < PORTRAIT_PX; x++) {
      const c = p.get(x, y);
      let v: Rgb = c ? rgb(c) : background(s, x, y);
      if (c && fade > 0) {
        const g = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11;
        v = [v[0] + (g - v[0]) * fade, v[1] + (g - v[1]) * fade, v[2] + (g - v[2]) * fade].map((n) => n * dim) as Rgb;
      }
      const o = (y * PORTRAIT_PX + x) * 4;
      out[o] = v[0];
      out[o + 1] = v[1];
      out[o + 2] = v[2];
      out[o + 3] = 255;
    }
  }
  return out;
}

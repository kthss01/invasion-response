// 절차 생성 대원 초상화 (흉상, 32×32 픽셀). 순수 함수: DOM 없이 RGBA 배열을 만든다(테스트·서버 없이 검증 가능).
// 층: 배경 → (등 장비: 로켓병 로켓 통, 기관총병 탄띠 상자, 기술병 접힌 포탑) → 어깨·방어구(무기 단계 색 + 병과 색 장식) → 목·얼굴(외모 조합) → 머리카락·수염·흉터
//     → 머리 장비(병과 실루엣) → 계급장 → 상태(부상·위급·피로·쓰러짐·전사) → 검은 외곽선.
// 병과 실루엣: 신병 = 기본 철모, 돌격병 = 고글 철모·가슴 멜빵, 기관총병 = 큰 철모·뺨 보호대·두꺼운 견갑·탄띠,
//             저격병 = 두건·위장 망토·조준 단안경, 의무병 = 적십자 철모·적십자 완장·무전 헤드셋.
//             보병·로켓병·기술병은 임시 차림이다 (아래 KITS): 신병 + 병과 색 철모 띠 / 기관총병 몸 + 로켓 통 / 돌격병 + 접힌 포탑.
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

/**
 * 임시 차림 (작업 10, 결정 109): 새 병과의 흉상은 아직 없어 가장 비슷한 옛 병과의 차림을 빌린다.
 * 보병 = 신병 차림, 로켓병 = 옛 중화기병 차림(로켓 통), 기술병 = 돌격병 차림. 색, 배경 무늬, 등 장비만 병과마다 다르다.
 * 전장 몸(fieldSoldierArt.ts BUILDS)과 같은 짝이다.
 */
type Kit = 'rookie' | 'assault' | 'heavy' | 'sniper' | 'support';
const KITS: Readonly<Record<ClassId, Kit>> = {
  rookie: 'rookie',
  assault: 'assault',
  infantry: 'rookie',
  rocketeer: 'heavy',
  heavy: 'heavy',
  sniper: 'sniper',
  support: 'support',
  engineer: 'assault',
};
function kitOf(s: PortraitSpec): Kit {
  return KITS[s.classId];
}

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

/** 기술병: 등에 접어 멘 포탑의 총열과 다리 (오른쪽 어깨 너머, 몸보다 먼저 그린다) */
function drawFoldedTurret(p: Canvas32, s: PortraitSpec): void {
  const a = armorOf(s);
  p.rect(25, 8, 3, 14, a.shade);
  p.rect(25, 8, 1, 14, a.main);
  p.rect(24, 6, 5, 2, METAL);
  p.row(12, 25, 27, HAZARD);
  p.row(13, 25, 27, METAL);
  for (let y = 12; y <= 21; y++) p.set(29, y, METAL); // 접은 다리
  p.set(29, 11, a.hi);
}

function drawRocketTube(p: Canvas32, s: PortraitSpec): void {
  // 로켓병 대표 장비: 왼쪽 어깨 너머로 비스듬히 솟은 로켓 통
  const a = armorOf(s);
  for (let i = 0; i < 12; i++) {
    const x = 2 + Math.floor(i / 2);
    const y = 9 + i;
    p.set(x, y, a.shade);
    p.set(x + 1, y, a.main);
    p.set(x + 2, y, a.main);
    p.set(x + 3, y, a.shade);
  }
  // 통 입구 고리
  p.row(8, 2, 5, METAL);
  p.row(9, 2, 5, a.hi);
  p.set(3, 9, METAL);
  p.set(4, 9, METAL);
}

function drawBody(p: Canvas32, s: PortraitSpec, skin: readonly [string, string, string]): void {
  const a = armorOf(s);
  const cls = CLASS_COLORS[s.classId];
  const heavy = kitOf(s) === 'heavy';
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
  } else if (kitOf(s) === 'assault') {
    // 가슴 멜빵(X자 띠)과 탄띠 주머니
    for (let i = 0; i < 7; i++) {
      p.set(10 + i, 25 + i, METAL);
      p.set(21 - i, 25 + i, METAL);
    }
    p.rect(6, 29, 3, 2, cls.shade);
    p.rect(23, 29, 3, 2, cls.shade);
  } else if (kitOf(s) === 'sniper') {
    // 위장 망토 (어깨를 덮는 천 + 술 장식)
    for (const [y, x0] of spans) {
      p.row(y, x0, x0 + 6, CLOAK.main);
      p.row(y, PORTRAIT_PX - 7 - x0, PORTRAIT_PX - 1 - x0, CLOAK.main);
    }
    for (let x = 3; x <= 28; x += 3) p.over(x, 24 + ((x * 7) % 3), CLOAK.hi);
    for (let x = 4; x <= 27; x += 4) p.over(x, 27 + ((x * 5) % 4), CLOAK.shade);
    p.set(11, 25, CLOAK.shade);
    p.set(20, 25, CLOAK.shade);
  } else if (kitOf(s) === 'support') {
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
  if (armor >= 1 && kitOf(s) !== 'sniper') {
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

function drawHelmet(p: Canvas32, s: PortraitSpec): void {
  const a = armorOf(s);
  const cls = CLASS_COLORS[s.classId];
  const heavy = kitOf(s) === 'heavy';
  const medic = kitOf(s) === 'support';
  // 철모 돔
  const dome: [number, number][] = heavy
    ? [
        [2, 11],
        [3, 8],
        [4, 7],
        [5, 6],
        [6, 6],
        [7, 6],
        [8, 6],
        [9, 6],
        [10, 6],
      ]
    : [
        [3, 12],
        [4, 10],
        [5, 9],
        [6, 8],
        [7, 8],
        [8, 8],
        [9, 8],
        [10, 8],
      ];
  const body = medic ? '#d9dde2' : a.main;
  const bodyShade = medic ? '#a9b0b8' : a.shade;
  for (const [y, x0] of dome) {
    p.row(y, x0, PORTRAIT_PX - 1 - x0, body);
    p.set(PORTRAIT_PX - 1 - x0, y, bodyShade);
    p.set(PORTRAIT_PX - 2 - x0, y, bodyShade);
  }
  // 윗면 반사광
  const top = dome[1];
  p.row(top[0], top[1] + 2, top[1] + 5, a.hi);
  p.set(top[1] + 1, top[0] + 1, a.hi);
  // 챙(테)
  const rimY = heavy ? 11 : 11;
  const rimX = heavy ? 5 : 7;
  p.row(rimY, rimX, PORTRAIT_PX - 1 - rimX, bodyShade);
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
    for (let y = 12; y <= 18; y++) {
      const sp = faceSpan(s.look.face, y);
      if (!sp) continue;
      if (y >= 16) {
        p.set(sp[0], y, METAL);
        p.set(sp[1], y, METAL);
      }
    }
  }
  if (kitOf(s) === 'assault') {
    // 철모 위 고글 (병과 강조색 렌즈)
    p.row(8, 8, 23, METAL);
    p.rect(10, 7, 5, 3, METAL);
    p.rect(17, 7, 5, 3, METAL);
    p.row(8, 11, 13, cls.accent);
    p.row(8, 18, 20, cls.accent);
    p.set(11, 8, '#ffe0cc');
    p.set(18, 8, '#ffe0cc');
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
  } else if (s.classId === 'infantry') {
    // 병과 색 철모 띠와 가운데 표식
    p.row(9, 9, 22, cls.shade);
    p.row(10, 8, 23, cls.accent);
    p.set(15, 6, cls.accent);
    p.set(16, 6, cls.accent);
  } else if (kitOf(s) === 'rookie') {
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

/** 등 뒤의 안테나와 깃 (몸보다 먼저 그린다) */
function drawOfficerAntenna(p: Canvas32, s: PortraitSpec): void {
  const cls = CLASS_COLORS[s.classId];
  for (let y = 2; y <= 24; y++) p.set(28, y, METAL);
  p.set(28, 1, '#9fe3ff');
  p.rect(29, 2, 3, 1, CAP_BAND);
  p.rect(29, 3, 3, 1, CAP_BAND);
  p.rect(29, 4, 2, 1, cls.accent);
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
  if (kitOf(s) === 'heavy') {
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

/** 철모 대신 쓰는 지휘관 모자. 저격병은 베레를 쓰고 두건을 목에 내린다 */
function drawOfficerCap(p: Canvas32, s: PortraitSpec, g: OfficerGrade): void {
  const a = armorOf(s);
  const cls = CLASS_COLORS[s.classId];
  const hi = tone(cls.main, 0.35);
  if (kitOf(s) === 'sniper') {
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
  const heavy = kitOf(s) === 'heavy';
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
  if (kitOf(s) === 'support') {
    // 모자 앞의 적십자
    p.rect(13, 3, 6, 5, '#f4f5f6');
    p.rect(15, 3, 2, 5, CROSS_RED);
    p.rect(14, 4, 4, 2, CROSS_RED);
    // 헤드셋
    p.rect(22, 12, 2, 4, METAL);
    p.set(22, 16, METAL);
    p.set(21, 17, METAL);
    p.set(20, 18, '#59626e');
  } else if (kitOf(s) === 'assault') {
    // 모자에 올려 쓴 고글과 정수리의 깃털
    p.row(5, 6, 25, METAL);
    p.rect(10, 4, 5, 3, METAL);
    p.rect(17, 4, 5, 3, METAL);
    p.row(5, 11, 13, cls.accent);
    p.row(5, 18, 20, cls.accent);
    p.set(11, 5, '#ffe0cc');
    p.set(18, 5, '#ffe0cc');
    p.rect(15, 0, 2, 1, CAP_BAND);
    p.rect(15, 1, 2, 2, cls.accent);
  } else {
    // 모표
    p.rect(14, 4, 4, 4, SILVER);
    p.rect(15, 5, 2, 2, cls.accent);
    if (g >= 4) {
      p.set(13, 6, SILVER);
      p.set(18, 6, SILVER);
    }
  }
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
 * 계급이 오를수록 달라지는 머리·목 장비 (결정 57): 하사(2)부터 철모 옆 야간 투시 장치, 중사(3)부터 왼쪽 무전 마이크.
 * 장교(4~)는 철모를 벗고 지휘관 모자를 쓰므로(drawOfficerCap) 마이크만 남는다. 두건(저격병)은 마이크로 대신한다
 */
function drawRankGear(p: Canvas32, s: PortraitSpec, hooded: boolean): void {
  const r = s.rank;
  const cls = CLASS_COLORS[s.classId];
  if (officerGrade(r) > 0) {
    p.rect(8, 13, 1, 4, METAL);
    p.set(9, 17, METAL);
    p.set(10, 18, '#59626e');
    return;
  }
  if (r >= 2 && !hooded) {
    p.rect(8, 6, 3, 3, METAL);
    p.set(9, 7, '#9fe3ff');
    p.set(10, 5, METAL);
  }
  if (r >= 3) {
    p.rect(8, 13, 1, 4, METAL);
    p.set(9, 17, METAL);
    p.set(10, 18, '#59626e');
  }
  if (r >= 4) {
    if (hooded) {
      p.set(15, 22, GOLD);
      p.set(16, 22, GOLD);
    } else {
      const rimX = kitOf(s) === 'heavy' ? 5 : 7;
      for (let x = rimX + 1; x < PORTRAIT_PX - 1 - rimX; x += 2) p.set(x, 11, '#c9a640');
    }
  }
  if (r >= 6) {
    p.row(21, 11, 20, cls.main);
    p.row(22, 10, 21, cls.shade);
    p.set(19, 23, cls.main);
    p.set(19, 24, cls.shade);
  }
}

// ---------- 파일럿 복장 (공중전, 결정 47·48 의 파일럿 초상) ----------
const FLIGHT_SUIT = { main: '#6f7d6a', shade: '#4c5849', hi: '#8e9c88' };
const HARNESS = '#3b3228';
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

/** 초상 RGBA (32×32×4). 배경까지 채워진 불투명 그림 */
export function renderPortrait(s: PortraitSpec): Uint8ClampedArray<ArrayBuffer> {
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
    const hooded = kitOf(s) === 'sniper' && g === 0;
    if (s.classId === 'rocketeer') drawRocketTube(p, s);
    else if (s.classId === 'heavy') drawAmmoBox(p, s);
    else if (s.classId === 'engineer') drawFoldedTurret(p, s);
    if (g >= 2) drawOfficerAntenna(p, s);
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
    if (s.marks) drawFaceMarks(p, s.marks, s.condition === 'down' || s.condition === 'dead', kitOf(s) === 'sniper');
    drawRank(p, s.rank);
    if (g) drawEpaulettes(p, s, g);
  }
  drawCondition(p, s, skin);
  outline(p);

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

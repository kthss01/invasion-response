// 병과 그림 모음표 (scripts/class-sheet.mjs 가 PNG 로 뽑는다). DOM 없이 도는 순수 함수이며 게임 화면은 이 파일을 쓰지 않는다.
// 병과가 형태로 갈리는지 눈으로 보려고 같은 줄을 색과 검은 실루엣으로 함께 낸다. 칸 순서는 언제나 CLASS_ORDER 다.
import type { ClassId, RankIndex } from '../../squad/contract';
import { PORTRAIT_PX, portraitMask, renderPortrait, type PortraitSpec } from '../portrait/portraitArt';
import { soldierLook } from '../portrait/soldierLook';
import type { ArmorTier } from './armorLook';
import { FIELD_FRAMES, FIELD_ROWS, renderFieldSoldier, type FieldSoldierSpec } from './fieldSoldierArt';
import type { OfficerGrade } from './officerLook';

export interface Plate {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export const CLASS_ORDER: readonly ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];

const GROUND = [78, 84, 74] as const;
const PAPER = [214, 214, 206] as const;

function plate(w: number, h: number, bg: readonly [number, number, number]): Plate {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...bg, 255], i * 4);
  return { w, h, data };
}

/** src 의 (sx, sy) 칸을 out 의 (x, y)에 얹는다. silhouette = 색을 빼고 검게 */
function stamp(out: Plate, src: Uint8ClampedArray, sw: number, sx: number, sy: number, n: number, x: number, y: number, silhouette: boolean): void {
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = ((sy + j) * sw + sx + i) * 4;
      if (!src[o + 3]) continue;
      out.data.set(silhouette ? [16, 18, 20, 255] : [src[o], src[o + 1], src[o + 2], 255], ((y + j) * out.w + x + i) * 4);
    }
  }
}

const DIRS = [FIELD_ROWS.down, FIELD_ROWS.right, FIELD_ROWS.up] as const;

/** 병과(가로) × 앞·옆·뒤(세로). 위 절반은 색, 아래 절반은 실루엣 */
function fieldDirs(o: Partial<FieldSoldierSpec> = {}): Plate {
  const n = 24;
  const top = plate(CLASS_ORDER.length * n, DIRS.length * 2 * n, PAPER);
  for (let i = 0; i < top.w * DIRS.length * n; i++) top.data.set([...GROUND, 255], i * 4);
  CLASS_ORDER.forEach((classId, c) => {
    const px = renderFieldSoldier({ classId, armor: 1, tier: 'conventional', skin: c % 6, ...o });
    DIRS.forEach((row, r) => {
      stamp(top, px.data, px.width, 0, row * n, n, c * n, r * n, false);
      stamp(top, px.data, px.width, 0, row * n, n, c * n, (DIRS.length + r) * n, true);
    });
  });
  return top;
}

/** 병과(세로) × 자세 20칸(가로). 한 방향 */
function fieldPoses(row: number): Plate {
  const n = 24;
  const cols = FIELD_FRAMES.lying + 1;
  const out = plate(cols * n, CLASS_ORDER.length * n, GROUND);
  CLASS_ORDER.forEach((classId, r) => {
    const px = renderFieldSoldier({ classId, armor: 1, tier: 'conventional', skin: r % 6 });
    for (let c = 0; c < cols; c++) stamp(out, px.data, px.width, c * n, row * n, n, c * n, r * n, false);
  });
  return out;
}

/** 병과(가로) × 장교 등급 1~4(세로), 앞모습과 옆모습 */
function fieldOfficers(): Plate {
  const n = 24;
  const out = plate(CLASS_ORDER.length * n, 8 * n, GROUND);
  CLASS_ORDER.forEach((classId, c) => {
    for (const g of [1, 2, 3, 4] as const) {
      const px = renderFieldSoldier({ classId, armor: 2, tier: 'laser', skin: c % 6, officer: g as OfficerGrade });
      stamp(out, px.data, px.width, 0, FIELD_ROWS.down * n, n, c * n, (g - 1) * n, false);
      stamp(out, px.data, px.width, 0, FIELD_ROWS.right * n, n, c * n, (g + 3) * n, false);
    }
  });
  return out;
}

/** 병과(가로) × 방어구 0~3(세로), 앞모습 */
function fieldArmors(): Plate {
  const n = 24;
  const out = plate(CLASS_ORDER.length * n, 4 * n, GROUND);
  CLASS_ORDER.forEach((classId, c) => {
    for (const a of [0, 1, 2, 3] as const) {
      const px = renderFieldSoldier({ classId, armor: a as ArmorTier, tier: 'pulse', skin: c % 6 });
      stamp(out, px.data, px.width, 0, 0, n, c * n, a * n, false);
    }
  });
  return out;
}

/** 초상: 병과(가로) × 계급·방어구·상태(세로). 얼굴은 칸마다 같은 사람. 위 절반은 색, 아래 절반은 배경을 뺀 실루엣 */
function portraits(): Plate {
  const n = PORTRAIT_PX + 2;
  const rows: readonly Partial<PortraitSpec>[] = [
    { rank: 1 as RankIndex },
    { rank: 3 as RankIndex, armor: 1 },
    { rank: 3 as RankIndex, armor: 3, tier: 'pulse' },
    { rank: 4 as RankIndex, armor: 1 },
    { rank: 5 as RankIndex, armor: 2, tier: 'laser' },
    { rank: 7 as RankIndex, armor: 3, tier: 'pulse' },
    { rank: 2 as RankIndex, condition: 'critical' },
    { rank: 2 as RankIndex, condition: 'wounded' },
  ];
  const out = plate(CLASS_ORDER.length * n, rows.length * 2 * n, PAPER);
  for (let i = 0; i < out.w * rows.length * n; i++) out.data.set([0, 0, 0, 255], i * 4);
  rows.forEach((o, r) => CLASS_ORDER.forEach((classId, c) => {
    const spec: PortraitSpec = { look: soldierLook(`병과 미리보기 ${c}`), classId, tier: 'conventional', rank: 0, condition: 'fit', armor: 0, ...o };
    stamp(out, renderPortrait(spec), PORTRAIT_PX, 0, 0, PORTRAIT_PX, c * n + 1, r * n + 1, false);
    const mask = portraitMask(spec);
    const shape = new Uint8ClampedArray(mask.length * 4);
    mask.forEach((m, i) => {
      shape[i * 4 + 3] = m * 255;
    });
    stamp(out, shape, PORTRAIT_PX, 0, 0, PORTRAIT_PX, c * n + 1, (rows.length + r) * n + 1, true);
  }));
  return out;
}

export const SHEETS: Readonly<Record<string, () => Plate>> = {
  'field-dirs': () => fieldDirs(),
  'field-dirs-basic': () => fieldDirs({ armor: 0 }),
  'field-poses-front': () => fieldPoses(FIELD_ROWS.down),
  'field-poses-side': () => fieldPoses(FIELD_ROWS.right),
  'field-officers': () => fieldOfficers(),
  'field-armors': () => fieldArmors(),
  portraits: () => portraits(),
};

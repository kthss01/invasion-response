// 강화 병사 그림 모음표 조립 (scripts/enhanced-sheet.mjs 전용, 게임 코드에서는 부르지 않는다)
import { bakeCell, variant } from '../aliens/bake';
import { LOOKS } from '../aliens/catalog';
import { Plate } from '../art/paint';
import { BODY_LAYOUTS, FIELD_FRAMES, renderFieldSoldier } from '../soldier/fieldSoldierArt';
import { PORTRAIT_PX, renderPortrait, type PortraitCondition } from '../portrait/portraitArt';
import { soldierLook } from '../portrait/soldierLook';
import type { EnhancedMarks } from './marks';
import { MECH_CELL, MECH_POSES, bakeMech, type MechGear, type MechLook, type MechStage } from './mechBody';
import type { ClassId, WeaponTier } from '../../squad/contract';

export type { Plate };

const GEARS: Readonly<Record<MechStage, MechGear>> = {
  1: { arm: 'fist', shoulder: null, back: null },
  2: { arm: 'flamer', shoulder: 'grenade', back: null },
  3: { arm: 'fist', shoulder: 'mist', back: 'shock' },
};
export const mechSample = (stage: MechStage, classId: ClassId = 'assault', tier: WeaponTier = 'conventional', gear: MechGear = GEARS[stage]): MechLook => ({ stage, classId, tier, gear });

function stamp(out: Plate, px: Uint8ClampedArray, n: number, x: number, y: number, silhouette: boolean): void {
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4;
      const a = px[o + 3] / 255;
      if (a === 0) continue;
      if (silhouette) {
        if (a === 1) out.set(x + i, y + j, '#14141a');
      } else out.set(x + i, y + j, `#${((px[o] << 16) | (px[o + 1] << 8) | px[o + 2]).toString(16).padStart(6, '0')}`, a);
    }
  }
}

function plate(w: number, h: number, silhouette: boolean): Plate {
  const p = new Plate(w, h);
  p.rect(0, 0, w, h, silhouette ? '#c8ccd4' : '#1b1c25');
  return p;
}

/** 기갑병: 단계마다 한 줄. 여덟 방향 또는 모든 자세 */
export function mechSheet(kind: 'dirs' | 'poses', silhouette = false): Plate {
  const n = MECH_CELL;
  const looks = [mechSample(1), mechSample(2, 'support', 'laser'), mechSample(3, 'sniper', 'pulse')];
  const cols = kind === 'dirs' ? 8 : MECH_POSES.length;
  const out = plate(cols * n, looks.length * n, silhouette);
  looks.forEach((l, r) => {
    for (let c = 0; c < cols; c++) stamp(out, kind === 'dirs' ? bakeMech(l, MECH_POSES[0], [2, 1, 0, 7, 6, 5, 4, 3][c]) : bakeMech(l, MECH_POSES[c], 1), n, c * n, r * n, silhouette);
  });
  return out;
}

/** 크기 비교: 대원, 기갑병 셋, 갑주 돌격체, 강습체, 돌파체. 발밑 자리를 맞춘다 */
export function scaleSheet(silhouette = false): Plate {
  const n = 68;
  const out = plate(n * 7, n * 2, silhouette);
  for (const [row, dir] of [[0, 2], [1, 0]] as const) {
    const s = renderFieldSoldier({ classId: 'heavy', armor: 1, tier: 'conventional', skin: 1 }, false);
    const cell = BODY_LAYOUTS.infantry.cell;
    const one = new Uint8ClampedArray(cell * cell * 4);
    const line = dir === 2 ? 0 : 3;
    for (let j = 0; j < cell; j++) one.set(s.data.subarray(((line * cell + j) * s.width + FIELD_FRAMES.idle[0] * cell) * 4, ((line * cell + j) * s.width + (FIELD_FRAMES.idle[0] + 1) * cell) * 4), j * cell * 4);
    stamp(out, one, cell, (n - cell) / 2, row * n + (n - cell) / 2, silhouette);
    ([1, 2, 3] as const).forEach((st, i) => stamp(out, bakeMech(mechSample(st), MECH_POSES[0], dir), MECH_CELL, (i + 1) * n, row * n, silhouette));
    (['brute', 'trooper', 'breaker'] as const).forEach((id, i) => {
      const c = LOOKS[id].cell;
      stamp(out, bakeCell(variant(id), { name: 'move', k: 0 }, dir), c, (4 + i) * n + (n - c) / 2, row * n + (n - c) / 2, silhouette);
    });
  }
  return out;
}

/** 초상: 줄마다 강화 종류, 칸마다 병과와 상태 */
export function portraitSheet(): Plate {
  const rows: readonly (EnhancedMarks | undefined)[] = [undefined, { mech: 1 }, { mech: 2 }, { mech: 3 }, { psi: true }, { gene: { eyes: true, veins: true } }, { psi: true, gene: { eyes: true, veins: true } }];
  const cols: readonly (readonly [ClassId, PortraitCondition])[] = [['rookie', 'fit'], ['assault', 'fit'], ['heavy', 'fit'], ['sniper', 'fit'], ['support', 'fit'], ['assault', 'critical'], ['support', 'down'], ['heavy', 'dead']];
  const n = PORTRAIT_PX + 2;
  const out = plate(cols.length * n, rows.length * n, false);
  rows.forEach((marks, r) => cols.forEach(([classId, condition], c) => {
    const px = renderPortrait({ look: soldierLook(`미리보기 ${c}`), classId, tier: 'conventional', rank: (c % 8) as 0, condition, armor: 1, marks });
    stamp(out, px, PORTRAIT_PX, c * n + 1, r * n + 1, false);
  }));
  return out;
}

/** 유전자 강화 필드 표시: 위 = 없음, 아래 = 있음. 병과마다 앞·옆·뒤 */
export function geneSheet(): Plate {
  const cell = BODY_LAYOUTS.infantry.cell;
  const classes: readonly ClassId[] = ['rookie', 'assault', 'heavy', 'sniper', 'support'];
  const out = plate(classes.length * 3 * cell, 2 * cell, false);
  [undefined, { eyes: true, veins: true }].forEach((gene, r) => classes.forEach((classId, c) => {
    const s = renderFieldSoldier({ classId, armor: 1, tier: 'conventional', skin: 1, gene }, false);
    [0, 3, 1].forEach((line, i) => {
      const one = new Uint8ClampedArray(cell * cell * 4);
      for (let j = 0; j < cell; j++) one.set(s.data.subarray((line * cell + j) * s.width * 4, ((line * cell + j) * s.width + cell) * 4), j * cell * 4);
      stamp(out, one, cell, (c * 3 + i) * cell, r * cell, false);
    });
  }));
  return out;
}

export const SHEETS: Readonly<Record<string, () => Plate>> = {
  'mech-dirs': () => mechSheet('dirs'),
  'mech-poses': () => mechSheet('poses'),
  'mech-scale': () => scaleSheet(),
  'mech-scale-silhouette': () => scaleSheet(true),
  portraits: () => portraitSheet(),
  gene: () => geneSheet(),
};

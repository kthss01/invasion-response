// 시트 미리보기 조립 (scripts/alien-sheet.mjs 전용, 게임 코드에서는 부르지 않는다)
import { bakeCell, variantsOf, type AlienVariant } from './bake';
import { EXTRA_POSES, LOOKS } from './catalog';
import type { Pose } from './body';

export interface Sheet {
  w: number;
  h: number;
  data: Uint8ClampedArray;
  rows: string[];
}

const all = Object.keys(LOOKS) as (keyof typeof LOOKS)[];
const isBig = (k: keyof typeof LOOKS): boolean => LOOKS[k].radius >= 30;
const isCrowd = (k: string): boolean => /^(chaser|runner|brute)/.test(k);
/** 큰 배율 시트의 묶음 */
export const GROUPS = {
  crowd: all.filter(isCrowd),
  special: all.filter((k) => !isCrowd(k) && !isBig(k)),
  boss: all.filter(isBig),
};

/** key 면 대표 자세(앞·대각·옆·뒤, 준비·공격·맞음·쓰러짐)만 */
export function buildSheet(o: { only?: string[]; allDirs?: boolean; key?: boolean; silhouette?: boolean }): Sheet {
  const list: AlienVariant[] = all.filter((k) => !o.only?.length || o.only.includes(k)).flatMap((k) => variantsOf(k));
  const cells: { v: AlienVariant; row: { px: Uint8ClampedArray; n: number }[] }[] = list.map((v) => {
    const f = LOOKS[v.look].frames;
    const shots: [Pose, number][] = [];
    const dirs = o.allDirs ? [2, 1, 0, 7, 6, 5, 4, 3] : [2, 1, 0, 6];
    for (const d of dirs) shots.push([{ name: 'move', k: 0 }, d]);
    if (!o.key) for (let i = 0; i < f; i++) shots.push([{ name: 'move', k: i / f }, 1]);
    for (const [i, p] of EXTRA_POSES.entries()) if (!o.key || [1, 2, 3, 6].includes(i)) shots.push([p, 1]);
    return { v, row: shots.map(([p, d]) => ({ px: bakeCell(v, p, d), n: LOOKS[v.look].cell })) };
  });
  const w = Math.max(...cells.map((c) => c.row.reduce((s, x) => s + x.n + 2, 2)));
  const h = cells.reduce((s, c) => s + c.row[0].n + 2, 2);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(o.silhouette ? [200, 204, 212, 255] : [27, 28, 37, 255], i * 4);
  let y = 2;
  for (const c of cells) {
    let x = 2;
    for (const { px, n } of c.row) {
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const s = (j * n + i) * 4;
          const a = px[s + 3];
          if (a === 0) continue;
          const d = ((y + j) * w + x + i) * 4;
          if (o.silhouette) {
            if (a === 255) data.set([20, 20, 26, 255], d);
          } else for (let q = 0; q < 3; q++) data[d + q] = Math.round((px[s + q] * a + data[d + q] * (255 - a)) / 255);
        }
      }
      x += n + 2;
    }
    y += c.row[0].n + 2;
  }
  return { w, h, data, rows: list.map((v) => v.key) };
}

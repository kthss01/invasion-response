// 기갑병 시트 저장소: 외형(단계·병과·무기 단계·장비)마다 한 장을 두고, 필요해진 칸만 굽는다.
// 외계인 그림(aliens/sheets.ts)과 같은 방식이다. 한 프레임에 굽는 시간을 정해 두어 등장 순간에도 끊기지 않는다.
import { drained } from '../aliens/bake';
import { whitened } from '../aliens/sheets';
import { MECH_CELL, MECH_COLS, MECH_DIRS, MECH_POSES, bakeMech, mechKey, type MechLook } from './mechBody';

/** 한 프레임에 새 칸을 굽는 데 쓰는 시간 상한 (ms) */
const BUDGET_MS = 2;
/** 외형 수 상한 (한 장 약 2.8MB). 넘으면 가장 오래된 것부터 버린다 */
const MAX_SHEETS = 10;

/** normal = 평소, flash = 피격 번쩍임, wreck = 버려진 잔해 */
export type MechTone = 'normal' | 'flash' | 'wreck';

interface Sheet {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  ready: Uint8Array;
}

const sheets = new Map<string, Sheet>();
let frame = -1;
let spent = 0;
/** 검증용 집계 */
export const mechSheetStats = { baked: 0, ms: 0 };

function sheetOf(key: string): Sheet | null {
  const hit = sheets.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = MECH_COLS * MECH_CELL;
  canvas.height = MECH_DIRS * MECH_CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (sheets.size >= MAX_SHEETS) sheets.delete(sheets.keys().next().value as string);
  const s: Sheet = { canvas, ctx, ready: new Uint8Array(MECH_COLS * MECH_DIRS) };
  sheets.set(key, s);
  return s;
}

/** 칸을 (x, y) 중심에 그린다. time 은 프레임 구분용. 그리지 못하면 false */
export function drawMechCell(ctx: CanvasRenderingContext2D, look: MechLook, tone: MechTone, col: number, dir: number, x: number, y: number, size: number, time: number): boolean {
  const s = sheetOf(tone === 'normal' ? mechKey(look) : `${mechKey(look)}|${tone}`);
  if (!s) return false;
  if (time !== frame) {
    frame = time;
    spent = 0;
  }
  let c = col;
  if (!s.ready[dir * MECH_COLS + c]) {
    // 시간이 없으면 같은 방향의 이미 구운 칸으로 잠깐 대신한다. 하나도 없으면 반드시 굽는다
    const row = dir * MECH_COLS;
    const any = spent >= BUDGET_MS ? s.ready.subarray(row, row + MECH_COLS).indexOf(1) : -1;
    if (any >= 0) c = any;
    else {
      const t = performance.now();
      let px = bakeMech(look, MECH_POSES[c], dir);
      if (tone === 'flash') px = whitened(px);
      else if (tone === 'wreck') px = drained(px);
      s.ctx.putImageData(new ImageData(px, MECH_CELL, MECH_CELL), c * MECH_CELL, row / MECH_COLS * MECH_CELL);
      s.ready[row + c] = 1;
      const ms = performance.now() - t;
      spent += ms;
      mechSheetStats.baked += 1;
      mechSheetStats.ms += ms;
    }
  }
  ctx.drawImage(s.canvas, c * MECH_CELL, dir * MECH_CELL, MECH_CELL, MECH_CELL, x - size / 2, y - size / 2, size, size);
  return true;
}

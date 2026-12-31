import { describe, expect, it } from 'vitest';
import { BACKGROUNDS } from '../src/content/rescue';
import { renderCivilianPortrait } from '../src/presentation/civilians/civilianPortrait';
import { CIVILIAN_CELL, CIVILIAN_COLS, CIVILIAN_FRAMES, CIVILIAN_ROWS, civilianLook, civilianPixels, civilianSpill, renderCivilian } from '../src/presentation/civilians/civilianArt';

const key = (look: number, col: number, row: number, hurt = false): string => civilianPixels(look, col, row, hurt).map((c) => c ?? '.').join('');
const count = (px: (string | null)[]): number => px.filter((c) => c !== null).length;

describe('시민 그림', () => {
  it('어떤 사람도 셀 밖으로 삐져나오지 않는다', () => {
    for (let look = 0; look < 1024; look += 7) expect(civilianSpill(look), `look ${look}`).toBe(0);
  });

  it('자세마다 그림이 다르고 빈 칸이 없다', () => {
    for (const look of [0, 5, 77, 300, 1023]) {
      for (const row of Object.values(CIVILIAN_ROWS)) {
        const seen = new Set<string>();
        for (let col = 0; col < CIVILIAN_COLS; col++) {
          expect(count(civilianPixels(look, col, row)), `look ${look} 열 ${col} 행 ${row}`).toBeGreaterThan(40);
          seen.add(key(look, col, row));
        }
        expect(seen.size).toBe(CIVILIAN_COLS);
      }
    }
  });

  it('look 이 다르면 여러 모습이 나온다', () => {
    const shapes = new Set<string>();
    const outfits = new Set<string>();
    const builds = new Set<number>();
    const hairs = new Set<string>();
    for (let look = 0; look < 200; look++) {
      shapes.add(key(look, 0, CIVILIAN_ROWS.down));
      const l = civilianLook(look);
      outfits.add(l.outfit);
      builds.add(l.build);
      hairs.add(`${l.hair}|${l.hat}`);
    }
    expect(shapes.size).toBeGreaterThan(150);
    expect(outfits.size).toBe(8);
    expect(builds.size).toBe(3);
    expect(hairs.size).toBeGreaterThan(6);
    expect(civilianLook(5)).toEqual(civilianLook(5));
  });

  it('쓰러진 몸은 비어 있지 않고 서 있는 사람보다 낮고 넓다', () => {
    const box = (col: number): { w: number; h: number } => {
      const xs: number[] = [];
      const ys: number[] = [];
      civilianPixels(3, col, CIVILIAN_ROWS.right).forEach((c, i) => {
        if (!c) return;
        xs.push(i % CIVILIAN_CELL);
        ys.push(Math.floor(i / CIVILIAN_CELL));
      });
      return { w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
    };
    const lying = box(CIVILIAN_FRAMES.lying);
    const stand = box(CIVILIAN_FRAMES.idle[0]);
    expect(lying.w).toBeGreaterThan(stand.w + 6);
    expect(lying.h).toBeLessThan(stand.h - 6);
  });

  it('다친 모습과 맞는 순간의 흰 그림이 따로 있다', () => {
    expect(key(9, 0, CIVILIAN_ROWS.down, true)).not.toBe(key(9, 0, CIVILIAN_ROWS.down));
    const sheet = renderCivilian(9);
    const flash = renderCivilian(9, false, true);
    expect(sheet.width).toBe(CIVILIAN_CELL * CIVILIAN_COLS);
    expect(sheet.height).toBe(CIVILIAN_CELL * 4);
    expect(Buffer.from(flash.data).equals(Buffer.from(sheet.data))).toBe(false);
  });

  it('구조한 사람의 초상은 직업 14종이 서로 다른 그림이다', () => {
    const seen = new Set(BACKGROUNDS.map((b) => Buffer.from(renderCivilianPortrait('rescued-1', b.id)).toString('base64')));
    expect(BACKGROUNDS.length).toBe(14);
    expect(seen.size).toBe(14);
    expect(Buffer.from(renderCivilianPortrait('rescued-1', 'cook')).equals(Buffer.from(renderCivilianPortrait('rescued-2', 'cook')))).toBe(false);
  });
});

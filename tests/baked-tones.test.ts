// HUD 의 흑백 초상 굽기 (첫 사용 끊김을 피하려고 CSS filter 대신 쓴다)
import { describe, expect, it } from 'vitest';
import { greyPixels } from '../src/presentation/hud/bakedTones';

const fill = (w: number, h: number, c: readonly number[]): Uint8ClampedArray => Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => c[i % 4]);

describe('흑백 초상', () => {
  it('색을 없애고 어둡게 하되 빈 칸은 그대로 비워 둔다', () => {
    const px = fill(32, 32, [200, 80, 40, 255]);
    px[3] = 0;
    greyPixels(px, 32, 32, 0.75, false);
    expect(px[4]).toBe(px[5]);
    expect(px[5]).toBe(px[6]);
    expect(px[4]).toBeLessThan(200);
    expect(px[3]).toBe(0);
  });

  it('전사하면 가운데를 지나는 검은 사선 띠를 넣고 구석은 남긴다', () => {
    const px = fill(32, 32, [200, 200, 200, 255]);
    greyPixels(px, 32, 32, 0.45, true);
    const at = (x: number, y: number): number => px[(y * 32 + x) * 4];
    expect(at(16, 14)).toBe(0);
    expect(at(2, 24)).toBe(0); // 왼쪽 아래로 이어진다
    expect(at(0, 0)).toBe(90);
    expect(at(31, 31)).toBe(90);
  });
});

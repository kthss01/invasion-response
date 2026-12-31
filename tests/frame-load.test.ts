// 끊김 개선 (결정 119): 자동 조절 단계, 캔버스 배율, 적 그림의 여백 자르기
import { describe, expect, it } from 'vitest';
import { canvasRatio, FrameLoad, LOAD, PIXEL_BUDGET } from '../src/presentation/frameLoad';
import { limitsFor, lightened } from '../src/presentation/fx/settings';
import { DEFAULT_VISUAL } from '../src/presentation/visualSettings';
import { LOOKS } from '../src/presentation/aliens/catalog';
import { solidBox } from '../src/presentation/aliens/sheets';

/** 같은 간격의 프레임을 sec 초 동안 넣고, 단계가 바뀐 횟수를 돌려준다 */
function run(load: FrameLoad, ms: number, sec: number): number {
  let changes = 0;
  for (let t = 0; t < sec * 1000; t += ms) if (load.note(ms)) changes++;
  return changes;
}

/** 1단계가 될 때까지 느린 프레임을 넣는다 */
function slowTo1(load: FrameLoad): void {
  for (let i = 0; i < 500 && load.level < 1; i++) load.note(30);
}

describe('자동 조절 단계', () => {
  it('60Hz 와 120Hz 로 잘 도는 화면은 줄이지 않는다', () => {
    for (const ms of [16.7, 8.3]) {
      const load = new FrameLoad();
      expect(run(load, ms, 60)).toBe(0);
      expect(load.level).toBe(0);
    }
  });

  it('느리면 한 단계씩 줄이고 두 단계에서 멈춘다', () => {
    const load = new FrameLoad();
    run(load, 30, 2.5);
    expect(load.level).toBe(1);
    run(load, 30, 30);
    expect(load.level).toBe(2);
  });

  it('한 번 길게 멈춘 것(창 전환)만으로는 줄이지 않는다', () => {
    const load = new FrameLoad();
    run(load, 16.7, 5);
    load.note(4000);
    run(load, 16.7, 5);
    expect(load.level).toBe(0);
  });

  it('여유가 이어지면 되돌리고, 되돌린 뒤 다시 느려지면 더 오래 기다린다', () => {
    const load = new FrameLoad();
    slowTo1(load);
    run(load, 16.7, LOAD.calmSec + 4);
    expect(load.level).toBe(0);
    slowTo1(load);
    expect(load.level).toBe(1);
    run(load, 16.7, LOAD.calmSec + 4);
    expect(load.level).toBe(1);
    run(load, 16.7, LOAD.calmSec + 4);
    expect(load.level).toBe(0);
  });
});

describe('줄이는 양', () => {
  it('고해상도 화면만 단계의 픽셀 수에 맞춰 낮춘다', () => {
    expect(canvasRatio(1440, 900, 2, 0)).toBe(2);
    expect(canvasRatio(1440, 900, 3, 0)).toBe(2);
    expect(1440 * 900 * canvasRatio(1440, 900, 2, 1) ** 2).toBeCloseTo(PIXEL_BUDGET[1], -2);
    expect(canvasRatio(1366, 768, 1, 2)).toBe(1);
  });

  it('효과 양은 단계마다 줄고 섬광 밝기는 그대로다', () => {
    const base = limitsFor(DEFAULT_VISUAL);
    expect(lightened(base, 0)).toBe(base);
    expect(lightened(base, 1).particles).toBeLessThan(base.particles);
    expect(lightened(base, 2).particles).toBeLessThan(lightened(base, 1).particles);
    expect(lightened(base, 2).flash).toBe(base.flash);
  });
});

describe('적 그림의 여백 자르기', () => {
  it('그림이 있는 가장 작은 네모를 찾는다', () => {
    const n = 6;
    const px = new Uint8ClampedArray(n * n * 4);
    for (const [x, y] of [[2, 1], [4, 3]]) px[(y * n + x) * 4 + 3] = 90;
    expect(solidBox(px, n)).toEqual([2, 1, 3, 3]);
    expect(solidBox(new Uint8ClampedArray(n * n * 4), n)).toEqual([0, 0, 0, 0]);
  });

  it('칸 크기가 저장하는 수(255)를 넘지 않는다', () => {
    for (const look of Object.values(LOOKS)) expect(look.cell).toBeLessThanOrEqual(255);
  });
});

import { describe, expect, it } from 'vitest';
import { placeDefensePanel } from '../src/presentation/defensePanelPlace';

const bars = { left: 12, top: 98, right: 350, bottom: 154 };
const map = (right: number, bottom: number) => ({ left: 12, top: 166, right, bottom });
const deep = { w: 210, h: 201 };

describe('기지 방어전 구역 지도의 자리', () => {
  it('미니맵이 오른쪽에 있으면 체력 줄 바로 아래에 놓는다', () => {
    const p = placeDefensePanel(deep, 1, 720, [bars]);
    expect(p).toMatchObject({ left: 12, top: 160, scale: 1 });
  });

  it('1280 화면의 깊은 기지: 미니맵 아래, 두 줄 무전(545) 위에 들어간다', () => {
    const p = placeDefensePanel(deep, 1, 720, [bars, map(212, 335)]);
    expect(p.top).toBeGreaterThan(335);
    expect(p.bottom).toBeLessThan(545);
    expect(p.scale).toBeGreaterThan(0.85);
  });

  it('미니맵을 크게 펼쳐 아래가 모자라면 지도 오른쪽에 원래 크기로 놓는다', () => {
    const p = placeDefensePanel(deep, 1, 720, [bars, map(332, 481)]);
    expect(p).toMatchObject({ left: 338, bottom: 481, scale: 1 });
  });

  it('화면이 크면 큰 미니맵 아래에도 들어간다', () => {
    const p = placeDefensePanel({ w: 210, h: 161 }, 1.5, 1080, [bars, map(492, 617)]);
    expect(p.top).toBe(623);
    expect(p.bottom).toBeLessThanOrEqual(905);
  });
});

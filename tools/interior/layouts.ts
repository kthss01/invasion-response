// 측정용 맵: 비행체, 그리고 기지 방어전이 요구한 가장 큰 크기 (약 6720×3200, 방 7열 × 5줄에 세로 통로)
import { INTERIORS } from '../../src/content/interiors';
import { InteriorBuilder, type InteriorLayout } from '../../src/interior/layout';

export function hugeBase(): InteriorLayout {
  const b = new InteriorBuilder(170, 82);
  b.room('shaft', 73, 1, 23, 80);
  for (let f = 0; f < 5; f++) {
    for (let c = 0; c < 6; c++) {
      const x = c < 3 ? 1 + c * 24 : 97 + (c - 3) * 24;
      b.room(`r${f}-${c}`, x, 1 + f * 16, 23, 15);
      const doorX = c < 3 ? x + 23 : x - 1;
      b.door({ id: `d${f}-${c}`, cx: doorX, cy: 1 + f * 16 + 5, w: 1, h: 5, open: true, hp: 300 });
    }
  }
  return b.build('base', 84, 41);
}

export function perfLayouts(): Record<string, InteriorLayout | null> {
  return { '벽 없음': null, '비행체 (86×54칸)': INTERIORS.ship(7), '가장 큰 기지 (170×82칸)': hugeBase() };
}

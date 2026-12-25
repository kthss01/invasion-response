import { describe, expect, it } from 'vitest';
import type { MonthlyReportRow } from '../src/presentation/command/model';
import { panicMark, topShifts } from '../src/presentation/command/reportMap';

describe('월간 보고의 한눈 보기', () => {
  const row = (regionId: string, before: number, after: number, left = false): MonthlyReportRow => ({ regionId, panicBefore: before as MonthlyReportRow['panicBefore'], panicAfter: after as MonthlyReportRow['panicAfter'], satellite: false, funding: 0, left });

  it('떠난 곳, 변화 폭, 지금 공포 순으로 다섯 곳', () => {
    const rows = [row('a', 2, 2), row('b', 1, 4), row('c', 5, 5, true), row('d', 3, 2), row('e', 4, 4), row('f', 0, 0), row('g', 1, 1)];
    expect(topShifts(rows).map((r) => r.regionId)).toEqual(['c', 'b', 'd', 'e', 'a']);
  });

  it('공포 단계마다 무늬가 다르다 (색 없이도 구분)', () => {
    const fill = (p: number): number => {
      let n = 0;
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (panicMark(p, x, y)) n++;
      return n;
    };
    expect(fill(0)).toBe(0);
    expect(fill(2)).toBeGreaterThan(0);
    expect(fill(4)).toBeGreaterThan(fill(2));
    expect(fill(5)).toBeGreaterThan(fill(4));
  });
});

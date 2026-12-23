import { describe, expect, it } from 'vitest';
import { gunStatChips } from '../src/presentation/base/model';
import type { GunStatsView } from '../src/content/guns';

const base: GunStatsView = { damage: 7, fireInterval: 1, burst: 3, pellets: 1, magazine: 30, reloadTime: 1.6, range: 400, pierce: 0, borrowed: false };

describe('출격 칸 총 수치 비교 (결정 52)', () => {
  it('기준 없으면 비교 표시 없음, 관통 0 은 생략', () => {
    const chips = gunStatChips(base);
    expect(chips.map((c) => c.key)).toEqual(['damage', 'interval', 'magazine', 'reload', 'range']);
    expect(chips.every((c) => c.delta === null)).toBe(true);
  });

  it('피해는 총피해(피해×알), 간격·장전은 짧을수록 나음', () => {
    const shotgun: GunStatsView = { ...base, damage: 2, pellets: 6, fireInterval: 0.8, burst: 1, magazine: 6, reloadTime: 2, range: 240, pierce: 1 };
    const by = Object.fromEntries(gunStatChips(shotgun, false, base).map((c) => [c.key, c.delta]));
    expect(by).toEqual({ damage: 'up', interval: 'down', magazine: 'down', reload: 'down', range: 'down', pierce: 'up' });
  });
});

import { describe, expect, it } from 'vitest';
import { BALANCE, xpToNext } from '../src/content/balance';

describe('밸런스 데이터', () => {
  it('요구 XP 공식: 6 + 3 × (레벨 - 1)', () => {
    expect(xpToNext(1)).toBe(6);
    expect(xpToNext(2)).toBe(9);
    expect(xpToNext(10)).toBe(33);
  });

  it('생성 시간표가 0초부터 제한 시간까지 빈틈없이 이어진다', () => {
    const s = BALANCE.spawn.schedule;
    expect(s[0].from).toBe(0);
    for (let i = 1; i < s.length; i++) expect(s[i].from).toBe(s[i - 1].to);
    expect(s[s.length - 1].to).toBe(BALANCE.run.timeLimit);
  });

  it('무기 레벨별 배열 길이가 최대 레벨과 일치한다', () => {
    const w = BALANCE.weapons;
    expect(w.projectile.damage).toHaveLength(w.projectile.maxLevel);
    expect(w.orbit.damage).toHaveLength(w.orbit.maxLevel);
    expect(w.orbit.blades).toHaveLength(w.orbit.maxLevel);
    expect(w.pulse.damage).toHaveLength(w.pulse.maxLevel);
    expect(w.pulse.radius).toHaveLength(w.pulse.maxLevel);
  });
});

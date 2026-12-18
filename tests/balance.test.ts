import { describe, expect, it } from 'vitest';
import { BALANCE, xpToNext } from '../src/content/balance';
import { validateBalance } from '../src/content/validate';

describe('밸런스 데이터', () => {
  it('현재 데이터가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
  });

  it('요구 XP 공식: 6 + 3 × (레벨 - 1)', () => {
    expect(xpToNext(1)).toBe(6);
    expect(xpToNext(2)).toBe(9);
    expect(xpToNext(10)).toBe(33);
  });

  it('검증기는 잘못된 데이터를 잡아낸다', () => {
    const b = structuredClone(BALANCE);
    b.weapons.pulse.damage = [10, Number.NaN];
    b.spawn.schedule[2].from = 125;
    b.enemies.runner.hp = -1;
    (b.spawn.schedule[0].weights as Record<string, number>).ghost = 1;
    const errors = validateBalance(b);
    expect(errors.some((e) => e.includes('weapons.pulse.damage: 길이'))).toBe(true);
    expect(errors.some((e) => e.includes('NaN'))).toBe(true);
    expect(errors.some((e) => e.includes('spawn.schedule[2]'))).toBe(true);
    expect(errors.some((e) => e.includes('enemies.runner.hp'))).toBe(true);
    expect(errors.some((e) => e.includes('없는 적 ID ghost'))).toBe(true);
  });
});

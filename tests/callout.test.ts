// 능력 이름표의 동시 상한, 우선순위, 되풀이 간격 (src/presentation/fx/callout.ts)
import { describe, expect, it } from 'vitest';
import { CALLOUT, Callouts, type Callout } from '../src/presentation/fx/callout';

const plate = (key: string, rank: 2 | 3 = 2, index?: number): Callout => ({ key, rank, text: key, color: '#fff', ...(index === undefined ? {} : { index }) });
const icon = (key: string, index?: number): Callout => ({ key, rank: 1, icon: 'heal', color: '#fff', ...(index === undefined ? {} : { index }) });
const keys = (c: Callouts): string[] => c.items.map((it) => it.key);

describe('능력 이름표', () => {
  it('이름표는 둘, 아이콘은 셋까지만 뜬다', () => {
    const c = new Callouts();
    expect([plate('a'), plate('b'), plate('c')].map((p) => c.push(p))).toEqual([true, true, false]);
    expect([icon('d'), icon('e'), icon('f'), icon('g')].map((p) => c.push(p))).toEqual([true, true, true, false]);
  });

  it('분대 스킬과 지휘 명령은 먼저 떠 있던 큰 능력을 밀어낸다', () => {
    const c = new Callouts();
    c.push(plate('a'));
    c.update(0.2);
    c.push(plate('b'));
    expect(c.push(plate('squad_battery', 3))).toBe(true);
    expect(keys(c)).toEqual(['b', 'squad_battery']); // 더 오래된 쪽이 빠진다
    expect(c.push(plate('order_charge', 3))).toBe(true);
    expect(c.push(plate('order_fire', 3))).toBe(false); // 같은 등급끼리는 밀어내지 않는다
  });

  it('같은 능력은 keyGap, 같은 대원은 ownerGap 이 지나야 다시 뜬다', () => {
    const c = new Callouts();
    expect(c.push(plate('a', 2, 0))).toBe(true);
    expect(c.push(plate('b', 2, 0))).toBe(false); // 같은 대원
    expect(c.push(plate('order_hold', 3, 0))).toBe(true); // 분대 스킬·명령은 대원 간격을 따지지 않는다
    c.update(CALLOUT.ownerGap + 0.01);
    expect(keys(c)).toEqual(['order_hold']); // 큰 능력은 사라지고, 분대 스킬·명령은 더 오래(bigSec) 떠 있는다
    c.update(CALLOUT.bigSec - CALLOUT.ownerGap);
    expect(c.items.length).toBe(0);
    expect(c.push(plate('a', 2, 1))).toBe(false); // 같은 능력
    expect(c.push(plate('b', 2, 0))).toBe(true);
    c.update(CALLOUT.keyGap);
    expect(c.push(plate('a', 2, 1))).toBe(true);
  });

  it('비우면 간격도 함께 잊는다', () => {
    const c = new Callouts();
    c.push(plate('a', 2, 0));
    c.clear();
    expect(c.items.length).toBe(0);
    expect(c.push(plate('a', 2, 0))).toBe(true);
  });
});

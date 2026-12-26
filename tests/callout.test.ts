// 능력 이름표의 동시 상한, 우선순위, 되풀이 간격 (src/presentation/fx/callout.ts)
import { describe, expect, it } from 'vitest';
import { CALLOUT, Callouts, emblemOffset, placeCallouts, type Callout } from '../src/presentation/fx/callout';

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

  it('새 행동의 표식은 이름표와 자리를 다투지 않고, 대원마다 하나만 뜬다', () => {
    const c = new Callouts();
    const act = (key: string, index: number, rank: 1 | 2 = 1): Callout => ({ key, rank, icon: 'heal', color: '#fff', index, emblem: 'sniper' });
    c.push(plate('a'));
    c.push(plate('b'));
    c.push(icon('small', 0));
    expect(c.push(act('mark:0', 0))).toBe(true); // 이름표가 꽉 차도 뜨고, 같은 대원의 작은 아이콘은 거둔다
    expect(keys(c)).toEqual(['a', 'b', 'mark:0']);
    expect(c.push(act('breath:0', 0, 2))).toBe(true); // 이어 나간 행동이 앞선 표식을 바꾼다 (전에는 대원 간격에 막혔다)
    expect(keys(c)).toEqual(['a', 'b', 'breath:0']);
    expect(c.push(act('guard:0', 0))).toBe(false); // 이름이 붙은 큰 스킬은 갓 뜬 동안 작은 스킬에 밀리지 않는다
    expect(keys(c)).toEqual(['a', 'b', 'breath:0']);
    expect(c.push(icon('late', 0))).toBe(false); // 표식이 뜬 대원의 작은 아이콘은 잠시 쉰다
    for (let i = 1; i <= CALLOUT.emblems; i++) {
      c.update(0.01);
      c.push(act(`x:${i}`, i));
    }
    expect(c.items.filter((it) => it.emblem).map((it) => it.key)).toEqual(['x:1', 'x:2', 'x:3', 'x:4']); // 넷이 넘으면 오래된 것부터
    expect(c.push(plate('order_charge', 3, 1))).toBe(true); // 지휘 명령은 그대로 뜬다
  });

  it('표식은 분대 가운데에서 그 대원 쪽 바깥에 선다', () => {
    expect(emblemOffset(0, 0, 14)[1]).toBeLessThan(-40); // 가운데 대원은 머리 위
    expect(emblemOffset(0, -40, 14)[1]).toBeLessThan(-40);
    expect(emblemOffset(-40, 0, 14)[0]).toBeLessThan(-40);
    expect(emblemOffset(40, 0, 14)[0]).toBeGreaterThan(40);
    const below = emblemOffset(0, 40, 14); // 아래쪽 대원은 체력 띠를 피해 옆으로
    expect(Math.abs(below[0])).toBeGreaterThan(40);
    expect(below[1]).toBeGreaterThan(0);
  });

  it('지휘 명령의 이름표는 이미 그려진 본부 지원의 이름과 무전 대사를 피한다', () => {
    const banner = { rank: 99, ax: 0, ay: -136, w: 220, h: 58 };
    const order = { rank: 3, ax: 10, ay: -115, w: 150, h: 40 };
    for (const top of [-Infinity, -190]) {
      const at = placeCallouts([order, banner], top);
      expect(at[1]).toEqual({ x: 0, y: -136 }); // 본부 지원은 움직이지 않는다
      expect(Math.abs(at[0].y - at[1].y)).toBeGreaterThanOrEqual((order.h + banner.h) / 2);
      expect(at[0].y - order.h / 2).toBeGreaterThanOrEqual(top);
    }
  });

  it('비우면 간격도 함께 잊는다', () => {
    const c = new Callouts();
    c.push(plate('a', 2, 0));
    c.clear();
    expect(c.items.length).toBe(0);
    expect(c.push(plate('a', 2, 0))).toBe(true);
  });
});

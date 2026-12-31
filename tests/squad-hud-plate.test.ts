// 작전 HUD 의 분대 이름판과 지휘 명령 칸, 지휘 무전 (18 문서 2·4절): 상태에서 읽는 값만 본다 (DOM 없이)
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { COMMAND_ORDERS } from '../src/content/commandOrders';
import { squadBarModel } from '../src/presentation/hud/squadBarModel';
import { squadPlateModel } from '../src/presentation/hud/squadPlate';
import { commandRadio } from '../src/presentation/objectiveText';
import { storyLaunch } from '../src/simulation/launch';
import { createRunState, type RunState } from '../src/simulation/state';
import type { RunLaunch } from '../src/squad/contract';
import { noFire, quietBalance, soldier } from './helpers';

function field(more: Partial<RunLaunch> = {}): RunState {
  const squad = [soldier({ id: 'a', name: '가', classId: 'assault', rank: 6 }), soldier({ id: 'b', name: '나', classId: 'heavy', rank: 3 }), soldier({ id: 'c', name: '다', classId: 'sniper', rank: 1 })];
  return createRunState(1, quietBalance(noFire), { ...storyLaunch(CHAPTERS[0], 1, squad), ...more }, CHAPTERS[0]);
}

describe('분대 이름판', () => {
  it('분대 없이 나간 작전에는 없다', () => {
    expect(squadPlateModel(field())).toBeNull();
  });

  it('표식 색, 누적 레벨, 고유 스킬의 단계와 준비된 정도를 읽는다', () => {
    const s = field({ survivorShift: {}, squadPlan: { squadId: 'q1', name: '1분대', emblem: 'ring', specialty: 'battery', level: 7 } });
    const run = s.squadSkill!;
    run.cooldownLeft = run.cooldownMax / 4;
    const m = squadPlateModel(s)!;
    expect(m).toMatchObject({ name: '1분대', emblem: 'ring', color: '#58b8ff', level: 7, elite: false });
    expect(m.skill).toMatchObject({ id: 'battery', name: '포병 사격 Ⅲ', rank: 3, uses: 0 });
    expect(m.skill!.ready).toBeCloseTo(0.75);
    run.cooldownLeft = 0;
    expect(squadPlateModel(s)!.skill!.ready).toBe(1);
  });

  it('정예 분대(누적 레벨 10)는 겹테두리, 뱀서 전환이 꺼진 작전은 스킬 칸이 없다', () => {
    const s = field({ squadPlan: { squadId: 'q1', name: '1분대', emblem: 'spark', specialty: 'frost', level: 10 } });
    expect(squadPlateModel(s)).toMatchObject({ level: 10, elite: true, skill: null });
  });
});

describe('대원 카드의 지휘 명령 칸', () => {
  it('지휘 명령이 없는 작전에는 없다', () => {
    expect(squadBarModel(field()).every((m) => m.order === null)).toBe(true);
  });

  it('지휘하는 대원의 카드에만 그 병과의 명령이 보이고, 다음 명령까지 찬다', () => {
    const s = field({ commandOrders: true });
    const c = s.command!;
    Object.assign(c, { cooldownLeft: 10, cooldownMax: 40 });
    const cards = squadBarModel(s);
    expect(cards.map((m) => m.order?.id ?? null)).toEqual(['order_charge', null, null]);
    expect(cards[0].order).toMatchObject({ name: COMMAND_ORDERS.assault.name, acting: false, active: 0 });
    expect(cards[0].order!.ready).toBeCloseTo(0.75);
  });

  it('명령이 걸려 있는 동안은 남은 시간을 보이고, 지휘 대행이면 그렇게 적는다', () => {
    const s = field({ commandOrders: true });
    Object.assign(s.command!, { order: 'order_charge', left: 2, total: 5, index: 1, acting: true });
    const cards = squadBarModel(s);
    expect(cards[0].order).toBeNull();
    expect(cards[1].order).toMatchObject({ id: 'order_fire', ready: 0, acting: true });
    expect(cards[1].order!.active).toBeCloseTo(0.4);
  });
});

describe('지휘 무전', () => {
  it('명령은 명령한 대원의 이름과 계급으로, 명령마다 다른 말로 나간다', () => {
    const s = field({ commandOrders: true });
    const say = (id: 'order_charge' | 'order_hold') => commandRadio(s, [{ type: 'commandOrder', id, index: 0, senior: true, x: 0, y: 0, tx: 0, ty: 0 }])[0];
    expect(say('order_charge')).toBe('가 대위: 전원, 돌격 앞으로!');
    expect(say('order_hold')).toMatch(/^가 대위: 버텨라/);
    expect(say('order_charge')).not.toBe(say('order_hold'));
  });

  it('지휘가 넘어가는 순간, 돌아오는 순간, 이어받을 대원이 없는 순간을 알린다', () => {
    const s = field({ commandOrders: true });
    const pass = (to: number, back: boolean) => commandRadio(s, [{ type: 'commandHandover', from: 0, to, back, x: 0, y: 0 }])[0];
    expect(pass(1, false)).toBe('지휘 공백 — 나 병장이 지휘를 넘겨받는다.');
    expect(pass(0, true)).toBe('분대장 복귀 — 가 대위가 다시 지휘한다.');
    expect(pass(-1, false)).toMatch(/지휘를 이어받을 대원이 없다/);
    expect(commandRadio(s, [{ type: 'squadLevelUp', level: 2, x: 0, y: 0 }])).toEqual([]);
  });
});

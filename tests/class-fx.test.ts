// 병과 능력의 전장 그림 (src/presentation/fx/classFx.ts): 능력마다 보이는 모습이 정해져 있는가, 이름표는 드문 것만 받는가
import { describe, expect, it } from 'vitest';
import { ABILITIES, COMBAT_CLASSES } from '../src/content/classes';
import { CLASS_SHOW, hot, shotStyle } from '../src/presentation/fx/classFx';
import { placeCallouts } from '../src/presentation/fx/callout';

const classAbilities = ABILITIES.filter((a) => (COMBAT_CLASSES as readonly string[]).includes(a.classId));
const st = (id: string, activeLeft: number, stacks?: number) => ({ id, activeLeft, cooldownLeft: 0, cooldownMax: 0, ...(stacks === undefined ? {} : { stacks }) });

describe('병과 능력이 보이는 모습', () => {
  it('네 병과의 능력은 하나도 빠짐없이 표에 있고, 표에 남는 능력도 없다', () => {
    expect(classAbilities.map((a) => a.id).filter((id) => !CLASS_SHOW[id])).toEqual([]);
    expect(Object.keys(CLASS_SHOW).filter((id) => !classAbilities.some((a) => a.id === id))).toEqual([]);
    for (const sh of Object.values(CLASS_SHOW)) expect(sh.how.length).toBeGreaterThan(5);
  });

  it('이름표는 병과마다 드물고 결정적인 것 몇 개만 받는다', () => {
    for (const c of COMBAT_CLASSES) {
      const plates = classAbilities.filter((a) => a.classId === c && CLASS_SHOW[a.id].rank === 2);
      expect(plates.length).toBeGreaterThanOrEqual(1);
      expect(plates.length).toBeLessThanOrEqual(5);
    }
    // 늘 도는 것은 이름표를 받지 않는다
    for (const id of ['assault_close_quarters', 'heavy_rocket_launcher', 'heavy_suppress', 'support_medic_kit', 'support_combat_stim', 'sniper_mark']) expect(CLASS_SHOW[id].rank).toBeLessThan(2);
    for (const id of ['heavy_barrage', 'assault_hold_on', 'support_lifeline', 'sniper_marksman', 'support_morale', 'heavy_firestorm']) expect(CLASS_SHOW[id].rank).toBe(2);
  });

  it('총 쏘는 모습은 켠 능력을 따른다', () => {
    expect(shotStyle({ abilities: [], abilityStates: [] })).toEqual({ buck: false, wide: false, sweep: false, twin: false });
    expect(shotStyle({ abilities: ['assault_buckshot'], abilityStates: [] }).buck).toBe(true);
    expect(shotStyle({ abilities: ['assault_wide_spread'], abilityStates: [] }).wide).toBe(true);
    expect(shotStyle({ abilities: ['sniper_twin_shot'], abilityStates: [] }).twin).toBe(true);
    expect(shotStyle({ abilities: ['heavy_suppress'], abilityStates: [st('heavy_suppress', 0)] }).sweep).toBe(false);
    expect(shotStyle({ abilities: ['heavy_suppress'], abilityStates: [st('heavy_suppress', 1)] }).sweep).toBe(true);
  });

  it('몸 둘레의 열기는 선봉이 가득 찼거나 광란 돌격으로 돌입이 이어질 때만 오른다', () => {
    expect(hot({ abilityStates: [st('assault_spearhead', 2, 9)], fx: {} as never }, 10)).toBe(false);
    expect(hot({ abilityStates: [st('assault_spearhead', 2, 10)], fx: {} as never }, 10)).toBe(true);
    expect(hot({ abilityStates: [st('assault_spearhead', 0, 10)], fx: {} as never }, 10)).toBe(false);
    expect(hot({ abilityStates: [st('assault_close_quarters', 1)], fx: { frenzyExtra: 0 } as never }, 10)).toBe(false);
    expect(hot({ abilityStates: [st('assault_close_quarters', 1)], fx: { frenzyExtra: 0.5 } as never }, 10)).toBe(true);
  });
});

describe('이름표 자리', () => {
  it('겹치면 낮은 등급이 위로 비키고, 겹치지 않으면 바란 자리에 그대로 선다', () => {
    const at = placeCallouts([
      { rank: 2, ax: 0, ay: 0, w: 80, h: 30 },
      { rank: 3, ax: 10, ay: 5, w: 120, h: 40 },
      { rank: 1, ax: 300, ay: 0, w: 24, h: 24 },
    ]);
    expect(at[1]).toEqual({ x: 10, y: 5 }); // 높은 등급이 자리를 먼저 잡는다
    expect(at[0].y).toBeLessThanOrEqual(5 - (40 + 30) / 2); // 낮은 등급은 그 위로
    expect(at[2]).toEqual({ x: 300, y: 0 });
  });

  it('셋이 한 자리를 바라도 서로 겹치지 않는다', () => {
    const boxes = [0, 1, 2].map(() => ({ rank: 2, ax: 0, ay: 0, w: 80, h: 30 }));
    const at = placeCallouts(boxes);
    const ys = at.map((p) => p.y).sort((a, b) => a - b);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(30);
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(30);
  });

  it('화면 위쪽 HUD 의 아랫변을 주면 그 위로는 올라가지 않는다: 넘는 자리는 내리고, 비킬 때는 아래로 비킨다', () => {
    const top = -100;
    const boxes = [
      { rank: 2, ax: 0, ay: -180, w: 80, h: 30 }, // 위쪽 HUD 뒤에 선 대원의 이름표
      { rank: 2, ax: 10, ay: -150, w: 80, h: 30 },
      { rank: 3, ax: 0, ay: -90, w: 120, h: 40 },
    ];
    const at = placeCallouts(boxes, top);
    at.forEach((p, i) => expect(p.y - boxes[i].h / 2).toBeGreaterThanOrEqual(top));
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(Math.abs(at[i].y - at[j].y)).toBeGreaterThanOrEqual((boxes[i].h + boxes[j].h) / 2);
    expect(placeCallouts(boxes)[0].y).toBe(-180); // 줄이 없으면 예전과 같다
  });
});

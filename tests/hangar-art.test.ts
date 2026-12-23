// 격납고 그림 (결정 89): 장착과 상태가 실제로 다른 그림이 되는지, 자리 계산이 화면 폭에 맞는지 본다. 판정과는 상관없다.
import { describe, expect, it } from 'vitest';
import { AIR_MISSILES, AIR_MODULES, AIR_WEAPONS } from '../src/content/aircraft';
import { CRAFT_CAMERAS, renderCraftPicture, type CraftPictureLook } from '../src/presentation/hangar/craftView';
import { HANGAR_H, bayCenters, renderHangar, renderHangarBackground, type HangarBayView } from '../src/presentation/hangar/hangarArt';

const BASE: CraftPictureLook = { hullType: 'interceptor', weapon: 'air-cannon', missile: 'air-missile' };
const hashOf = (d: Uint8ClampedArray): number => {
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return h >>> 0;
};
const small = (look: CraftPictureLook): number => hashOf(renderCraftPicture(look, CRAFT_CAMERAS.small).data);

describe('기체 그림', () => {
  it('주무장·미사일·모듈마다 겉모습이 다르다', () => {
    const adv = { ...BASE, hullType: 'interceptor-adv' };
    expect(new Set(Object.keys(AIR_WEAPONS).map((weapon) => small({ ...adv, weapon }))).size).toBe(Object.keys(AIR_WEAPONS).length);
    expect(new Set([null, ...Object.keys(AIR_MISSILES)].map((missile) => small({ ...BASE, missile }))).size).toBe(Object.keys(AIR_MISSILES).length + 1);
    const large = (id: string) => hashOf(renderCraftPicture({ ...BASE, modules: [id] }, CRAFT_CAMERAS.bay).data);
    expect(new Set(Object.keys(AIR_MODULES).map(large)).size).toBe(Object.keys(AIR_MODULES).length);
  });

  it('손상과 빈 미사일 걸이가 보이고, 같은 입력은 같은 그림이다', () => {
    expect(small({ ...BASE, damage: 2 })).not.toBe(small(BASE));
    expect(small({ ...BASE, missileReady: false })).not.toBe(small(BASE));
    expect(small(BASE)).toBe(small({ ...BASE }));
  });
});

describe('격납고 배경', () => {
  it('칸 상태마다 그림이 다르고 화면을 빈틈없이 채운다', () => {
    const one = (b: HangarBayView) => renderHangar(200, [b]);
    const states: HangarBayView[] = [
      { state: 'ready', look: BASE },
      { state: 'repairing', look: { ...BASE, damage: 1 } },
      { state: 'rearming', look: { ...BASE, missileReady: false } },
      { state: 'order', look: BASE, progress: 0.4 },
      { state: 'empty' },
    ];
    const plates = states.map(one);
    expect(new Set(plates.map((p) => hashOf(p.data))).size).toBe(states.length);
    for (const p of plates) expect(p.covered()).toBe(200 * HANGAR_H);
  });

  it('발진문이 열리면 달라진다', () => {
    const at = (door: number) => hashOf(renderHangarBackground(200, [{ state: 'ready', door }]).data);
    expect(new Set([at(0), at(0.5), at(1)]).size).toBe(3);
  });

  it('칸은 화면 안에 고르게 놓이고 넓은 화면에서는 가운데로 모인다', () => {
    for (const w of [530, 640, 960]) {
      const c = bayCenters(w, 4);
      expect(c[0]).toBeGreaterThan(50);
      expect(c[3]).toBeLessThan(w - 50);
      expect(Math.abs(c[0] + c[3] - w)).toBeLessThanOrEqual(1);
    }
  });
});

// 품목 그림 (결정 68): 새 품목을 더하고 그림을 잊으면 여기서 알려 준다. 그림은 src/presentation/art/ 에 더한다.
import { describe, expect, it } from 'vitest';
import { AIR_MISSILES, AIR_MODULES, AIR_WEAPONS } from '../src/content/aircraft';
import { FACILITIES } from '../src/content/facilities';
import { FOUNDRY_PROJECTS } from '../src/content/foundry';
import { GUN_IDS } from '../src/content/guns';
import { ITEMS } from '../src/content/items';
import { ENEMY_RESEARCH, RESEARCH, STARTING_MATERIALS, UFO_PARTS } from '../src/content/research';
import { hasItemArt, renderItem } from '../src/presentation/art/itemArt';
import { hasFacilityArt } from '../src/presentation/art/artView';
import { GUN_SHAPES } from '../src/presentation/art/gunModels';

/** 창고·비용·제작·개량에 나올 수 있는 모든 키 */
function allKeys(): string[] {
  const keys = new Set<string>([...ITEMS.map((i) => i.id), ...FOUNDRY_PROJECTS.map((f) => f.id), ...Object.keys(STARTING_MATERIALS), 'fragment', 'rare', 'satellite']);
  for (const p of UFO_PARTS) keys.add(`craft:${p}`);
  for (const e of ENEMY_RESEARCH) {
    if (e.autopsy) keys.add(`specimen:${e.id}`);
    if (e.capturable) keys.add(`captive:${e.id}`);
    if (e.armed) keys.add(`weapon:${e.id}`);
  }
  for (const id of [...Object.keys(AIR_WEAPONS), ...Object.keys(AIR_MISSILES), ...Object.keys(AIR_MODULES), 'interceptor-adv']) keys.add(`part:${id}`);
  const costs = [...RESEARCH.map((r) => r.cost), ...FOUNDRY_PROJECTS.map((f) => f.cost), ...FACILITIES.map((f) => f.items ?? {})];
  for (const c of costs) for (const k of Object.keys(c)) if (!k.endsWith(':*') || k === 'weapon:*') keys.add(k);
  return [...keys];
}

const hash = (d: Uint8ClampedArray): string => {
  let h = 2166136261;
  for (const v of d) h = Math.imul(h ^ v, 16777619);
  return (h >>> 0).toString(16);
};

describe('품목 그림', () => {
  it('모든 장비·재료·노획물·유해·포로·개량 과제에 그림이 있다', () => {
    expect(allKeys().filter((k) => !hasItemArt(k)), '그림이 없는 품목 — src/presentation/art/ 에 모형을 더한다').toEqual([]);
  });

  it('모든 시설에 그림이 있다', () => {
    expect(FACILITIES.map((f) => f.id).filter((id) => !hasFacilityArt(id))).toEqual([]);
    expect(hasFacilityArt('nope')).toBe(false);
  });

  it('모르는 품목은 그림이 없다고 답한다', () => {
    for (const id of ['', 'nope', 'specimen:nope', 'armor_nope', 'constructor']) {
      expect(hasItemArt(id), id).toBe(false);
      expect(renderItem(id, 28, 28), id).toBeNull();
    }
  });

  it('총 9종과 기갑병 전용 기관포에 모양 정의가 있다', () => {
    expect(Object.keys(GUN_SHAPES).sort()).toEqual([...GUN_IDS, 'rotaryCannon'].sort());
  });

  it('목록 크기에서도 칸을 충분히 채우고, 장비끼리 그림이 겹치지 않는다', () => {
    const seen = new Map<string, string>();
    for (const i of ITEMS) {
      const [w, h] = i.slot === 'weapon' ? [48, 28] : [28, 28];
      const art = renderItem(i.id, w, h)!;
      expect(art.covered() / (w * h), `${i.id} 채운 비율`).toBeGreaterThan(0.12);
      const k = hash(art.data);
      expect(seen.get(k), `${i.id} 와 같은 그림`).toBeUndefined();
      seen.set(k, i.id);
    }
  });

  it('같은 품목은 언제나 같은 그림이다', () => {
    expect(hash(renderItem('core', 28, 28)!.data)).toBe(hash(renderItem('core', 28, 28)!.data));
  });
});

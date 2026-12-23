// 연구 그림 (결정 68): 새 연구를 더하고 그림을 잊으면 여기서 알려 준다. 표는 src/presentation/art/researchArt.ts 의 STATIC_ART.
import { describe, expect, it } from 'vitest';
import { ENEMY_RESEARCH, RESEARCH } from '../src/content/research';
import { hasItemArt } from '../src/presentation/art/itemArt';
import { alienLook } from '../src/presentation/art/alienModel';
import { renderResearch, researchArt, researchEnemy } from '../src/presentation/art/researchArt';

const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => a.every((v, i) => v === b[i]);
const key = (d: Uint8ClampedArray): string => {
  let h = 2166136261;
  for (const v of d) h = Math.imul(h ^ v, 16777619);
  return (h >>> 0).toString(16);
};

describe('연구 그림', () => {
  it('모든 연구에 그림이 있다', () => {
    expect(RESEARCH.filter((r) => !researchArt(r.id)).map((r) => r.id), '그림이 없는 연구 — researchArt.ts 의 STATIC_ART 에 더한다').toEqual([]);
  });

  it('그림에 얹는 품목과 적은 모두 모형이 있다', () => {
    for (const r of RESEARCH) {
      const a = researchArt(r.id)!;
      expect(a.enemy !== undefined || a.item !== undefined, r.id).toBe(true);
      if (a.item) expect(hasItemArt(a.item), `${r.id} → ${a.item}`).toBe(true);
      if (a.extra) expect(hasItemArt(a.extra), `${r.id} → ${a.extra}`).toBe(true);
      if (a.enemy) expect(alienLook(a.enemy), `${r.id} → ${a.enemy}`).not.toBeNull();
    }
  });

  it('해부는 수조나 분해대, 심문은 수용실에 그 적이 있다', () => {
    for (const e of ENEMY_RESEARCH) {
      if (e.autopsy) {
        expect(['tank', 'bench'], e.id).toContain(researchArt(`autopsy:${e.id}`)!.scene);
        expect(researchEnemy(`autopsy:${e.id}`)).toBe(e.id);
      }
      if (e.interrogation) expect(researchArt(`interrogate:${e.id}`), e.id).toEqual({ scene: 'cell', enemy: e.id });
    }
  });

  it('목록 크기 그림이 빈틈없이 차고 연구마다 다르다', () => {
    const seen = new Map<string, string>();
    for (const r of RESEARCH) {
      const p = renderResearch(r.id, 36, 28)!;
      expect(p.covered(), r.id).toBe(36 * 28);
      const k = key(p.data);
      expect(seen.get(k), `${r.id} 와 같은 그림`).toBeUndefined();
      seen.set(k, r.id);
    }
  });

  it('만나지 못한 적은 실루엣이라 원래 그림과 다르다', () => {
    for (const id of ['autopsy:brute', 'autopsy:walker', 'interrogate:warden']) {
      const open = renderResearch(id, 144, 84)!;
      const masked = renderResearch(id, 144, 84, { masked: true })!;
      expect(masked.covered(), id).toBe(144 * 84);
      expect(same(open.data, masked.data), id).toBe(false);
    }
  });

  it('모르는 연구는 그림이 없다', () => {
    for (const id of ['nope', 'autopsy:nope', 'constructor']) expect(renderResearch(id, 36, 28), id).toBeNull();
  });
});

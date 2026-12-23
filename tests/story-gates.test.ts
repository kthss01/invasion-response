// 스토리 관문이 진행을 막지 않는가 (작업 04 완료 조건: 새 캠페인이 챕터 7·엔딩까지 간다).
// 관문 조건(연구·시설·물품)을 선행 연구·시설 비용·제작법까지 따라가며,
// 한 번만 얻는 스토리 노획물(artifact:*)이 쓰이기 전에 들어오고 쓰는 양이 얻는 양을 넘지 않는지 정적으로 검사한다.
// 일반 재료(시료·합금·핵·파편·희귀)와 유해·노획 무기(처치로 반복 획득)는 반복 수급된다고 본다.
import { describe, expect, it } from 'vitest';
import { findChapter } from '../src/content/chapters';
import { FACILITIES } from '../src/content/facilities';
import { ITEMS } from '../src/content/items';
import { STORY_MISSIONS } from '../src/content/missions';
import { findResearch, RESEARCH } from '../src/content/research';

type Bag = Record<string, number>;

/** 한 번만 얻는(스토리 미션 노획으로만 들어오는) 재료인가 */
const once = (key: string): boolean => key.startsWith('artifact:') || key.startsWith('captive:');

function facilityForUnlock(): Map<string, (typeof FACILITIES)[number]> {
  const m = new Map<string, (typeof FACILITIES)[number]>();
  for (const f of FACILITIES) m.set(f.id, f);
  return m;
}

/** 관문 n(=챕터 n+1 직전)까지 필요한 연구 전부 (선행 포함) + 필요한 시설 + 제작품 */
function closure(upTo: number): { research: Set<string>; facilities: Set<string>; items: Set<string> } {
  const research = new Set<string>();
  const facilities = new Set<string>();
  const items = new Set<string>();
  const facs = facilityForUnlock();
  const addResearch = (id: string): void => {
    if (research.has(id)) return;
    const def = findResearch(id);
    expect(def, `연구 ${id} 가 없다`).toBeDefined();
    research.add(id);
    for (const p of def!.prereqs) addResearch(p);
    for (const group of def!.prereqsAny ?? []) addResearch(group[0]);
    if (def!.requiresFacility) addFacility(def!.requiresFacility);
  };
  const addFacility = (id: string): void => {
    if (facilities.has(id)) return;
    const f = facs.get(id);
    expect(f, `시설 ${id} 가 없다`).toBeDefined();
    facilities.add(id);
    if (f!.unlock) for (const r of RESEARCH) if (r.unlocks.includes(f!.unlock)) addResearch(r.id);
  };
  for (const m of STORY_MISSIONS.slice(0, upTo + 1)) {
    for (const r of m.gate.research) addResearch(r);
    for (const f of m.gate.facilities) addFacility(f);
    for (const id of Object.keys(m.gate.items)) {
      const item = ITEMS.find((i) => i.id === id);
      expect(item, `물품 ${id} 가 없다`).toBeDefined();
      items.add(id);
      if (item!.unlock) {
        const by = RESEARCH.filter((r) => r.unlocks.includes(item!.unlock!));
        expect(by.length, `${id} 제작법을 여는 연구가 없다`).toBeGreaterThan(0);
        addResearch(by[0].id);
      }
    }
  }
  return { research, facilities, items };
}

/** 그 묶음이 쓰는 한 번뿐인 재료 */
function onceCost(c: ReturnType<typeof closure>): Bag {
  const out: Bag = {};
  const add = (bag: Partial<Record<string, number>> | undefined) => {
    for (const [k, n] of Object.entries(bag ?? {})) if (once(k) && n) out[k] = (out[k] ?? 0) + n;
  };
  for (const id of c.research) add(findResearch(id)!.cost);
  for (const id of c.facilities) add(FACILITIES.find((f) => f.id === id)!.items as Bag | undefined);
  for (const id of c.items) add(ITEMS.find((i) => i.id === id)!.craftCost as Bag | undefined);
  return out;
}

/** 챕터 1..n 스토리 노획물 합 */
function storyLoot(n: number): Bag {
  const out: Bag = {};
  for (const m of STORY_MISSIONS.slice(0, n)) for (const [k, v] of Object.entries(m.storyLoot)) out[k] = (out[k] ?? 0) + (v ?? 0);
  return out;
}

describe('스토리 관문 진행 가능성', () => {
  it('모든 스토리 미션에 시뮬레이션 챕터가 있다', () => {
    for (const m of STORY_MISSIONS) expect(findChapter(m.chapterId), m.chapterId).toBeDefined();
  });

  it('관문마다 필요한 한 번뿐인 노획물은 그 앞 챕터들에서 충분히 얻는다 (연구 비용 + 시설 비용 + 제작 비용)', () => {
    for (let g = 1; g < STORY_MISSIONS.length; g++) {
      const need = onceCost(closure(g));
      const have = storyLoot(g); // 관문 g 는 챕터 g 까지 끝낸 뒤 연다
      for (const [k, n] of Object.entries(need)) {
        expect(have[k] ?? 0, `관문 ${g}: ${k} 필요 ${n}`).toBeGreaterThanOrEqual(n);
      }
    }
  });

  it('전략층 조건 문구(pendingStrategy)는 G1 첫 격추·G6 자원 대원에 있고, 판정은 G1 첫 격추(firstShootdown)만 한다', () => {
    // G1 은 결정 51의 6으로 판정한다(1장 뒤 보장 정찰선이 있어 막히지 않는다). G6 은 화면 문구다 (strategy-layer 와 맞춤)
    expect(STORY_MISSIONS.filter((m) => m.gate.firstShootdown).map((m) => m.number)).toEqual([2]);
    const withStrategy = STORY_MISSIONS.filter((m) => m.gate.pendingStrategy !== undefined).map((m) => m.number);
    expect(withStrategy).toEqual([2, 7]);
  });
});

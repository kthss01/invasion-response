// 분대 메타 콘텐츠(병과·장비·연구·미션·이름) 참조 무결성 검증.
import { describe, expect, it } from 'vitest';
import { ABILITIES, CLASS_RULES, COMBAT_CLASSES, FIXED_ABILITY_RANKS, NICKNAMES, RANK_XP, abilityOptions } from '../src/content/classes';
import { ITEMS, STARTING_INVENTORY, WEAPON_TIERS, findItem, weaponDisplayName } from '../src/content/items';
import { AREAS, ARTIFACT_REWARDS, GENERAL_MISSIONS, REGIONS, findRegionByName, STORY_MISSIONS, STORY_CHAPTER_COUNT, storyMissionPlayable } from '../src/content/missions';
import { FAMILY_NAMES, GIVEN_NAMES } from '../src/content/names';
import { RESEARCH, SQUAD_SIZE_UPGRADES, TRAINING_PROJECTS, findResearch } from '../src/content/research';
import { CHAPTERS } from '../src/content/chapters';
import { OFFICER_MIN_RANK, SQUAD_SIZE, type RankIndex } from '../src/squad/contract';

const SNAKE = /^[a-z][a-z0-9_]*$/;

describe('병과·계급·능력', () => {
  it('계급 8개(사병 4 + 장교 4), 경험치 기준이 증가한다', () => {
    expect(RANK_XP).toHaveLength(8);
    expect(RANK_XP[0]).toBe(0);
    for (let i = 1; i < RANK_XP.length; i++) expect(RANK_XP[i]).toBeGreaterThan(RANK_XP[i - 1]);
    expect(OFFICER_MIN_RANK).toBe(4);
  });

  it('신병 포함 5병과 규칙이 있고, 성장 범위가 올바르다', () => {
    expect(CLASS_RULES.map((c) => c.id).sort()).toEqual(['assault', 'heavy', 'rookie', 'sniper', 'support']);
    for (const c of CLASS_RULES) {
      for (const [lo, hi] of Object.values(c.growth)) expect(lo).toBeLessThanOrEqual(hi);
    }
  });

  it('전투 병과마다 일병·소령은 고정 능력 1개, 상병~대위는 2택', () => {
    expect(FIXED_ABILITY_RANKS).toEqual([1, 7]);
    for (const cls of COMBAT_CLASSES) {
      for (let r = 1; r <= 7; r++) {
        expect(abilityOptions(cls, r as RankIndex)).toHaveLength(FIXED_ABILITY_RANKS.includes(r as RankIndex) ? 1 : 2);
      }
      expect(abilityOptions(cls, 0)).toHaveLength(0);
    }
    expect(abilityOptions('rookie', 1)).toHaveLength(0);
    expect(ABILITIES).toHaveLength(COMBAT_CLASSES.length * 12);
  });

  it('병과별 별명 후보가 있고 중복이 없다', () => {
    for (const cls of COMBAT_CLASSES) {
      expect(NICKNAMES[cls].length).toBeGreaterThanOrEqual(4);
      expect(new Set(NICKNAMES[cls]).size).toBe(NICKNAMES[cls].length);
    }
  });

  it('능력 ID 는 고유한 snake_case 이고 병과 접두어를 가진다', () => {
    const ids = ABILITIES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ABILITIES) {
      expect(a.id).toMatch(SNAKE);
      expect(a.id.startsWith(`${a.classId}_`)).toBe(true);
    }
  });
});

describe('장비', () => {
  it('장비 ID 는 고유한 snake_case 이다', () => {
    const ids = ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(SNAKE));
  });

  it('기본 지급·노획물이 아닌 장비는 제작 비용이 있고, 연구 참조가 존재한다', () => {
    for (const item of ITEMS) {
      if (item.standard || item.slot === 'artifact') {
        expect(item.craftCost).toBeUndefined();
        continue;
      }
      expect(item.craftCost).toBeDefined();
      if (item.research) expect(findResearch(item.research)).toBeDefined();
    }
  });

  it('무기 단계 재고 장비가 단계와 맞다', () => {
    for (const t of WEAPON_TIERS) {
      if (!t.stockItem) continue;
      expect(findItem(t.stockItem)?.weaponTier).toBe(t.tier);
    }
  });

  it('시작 무기 표시명은 "재래식 소총", 3단계는 "펄스 소총"이다', () => {
    expect(weaponDisplayName('conventional', 'rookie')).toBe('재래식 소총');
    expect(weaponDisplayName('pulse', 'rookie')).toBe('펄스 소총');
    expect(weaponDisplayName('laser', 'assault')).toBe('레이저 산탄총');
  });

  it('시작 재고는 존재하는 제작 장비만 쓴다', () => {
    for (const id of Object.keys(STARTING_INVENTORY)) expect(findItem(id)?.standard).toBeFalsy();
  });
});

describe('연구·훈련 시설', () => {
  it('연구 ID 고유, 선행 연구·해금 장비 참조가 존재하고, 순환이 없다', () => {
    const ids = RESEARCH.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RESEARCH) {
      expect(r.missions).toBeGreaterThan(0);
      for (const id of Object.keys(r.costItems ?? {})) expect(findItem(id)?.slot).toBe('artifact');
      r.requires.forEach((p) => expect(ids.indexOf(p)).toBeLessThan(ids.indexOf(r.id))); // 앞에 정의된 것만 → 순환 없음
      r.unlocksItems.forEach((i) => expect(findItem(i)?.research).toBe(r.id));
    }
  });

  it('장교 훈련 과제: ID 고유, 장교 계급 조건, 효과가 있다', () => {
    expect(new Set(TRAINING_PROJECTS.map((t) => t.id)).size).toBe(TRAINING_PROJECTS.length);
    for (const t of TRAINING_PROJECTS) {
      expect(t.id).toMatch(SNAKE);
      expect(t.minRank).toBeGreaterThanOrEqual(OFFICER_MIN_RANK);
      expect(Object.keys(t.effect).length).toBeGreaterThan(0);
    }
  });

  it('분대 확장은 4 → 5 → 6, 장교 계급 조건', () => {
    expect(SQUAD_SIZE_UPGRADES.map((u) => u.size)).toEqual([5, 6]);
    SQUAD_SIZE_UPGRADES.forEach((u) => expect(u.minRank).toBeGreaterThanOrEqual(OFFICER_MIN_RANK));
    expect(SQUAD_SIZE_UPGRADES.at(-1)?.size).toBe(SQUAD_SIZE.max);
  });
});

describe('미션·이름', () => {
  it('스토리 미션 7개, 번호 순서', () => {
    expect(STORY_CHAPTER_COUNT).toBe(7);
    STORY_MISSIONS.forEach((m, i) => expect(m.number).toBe(i + 1));
  });

  it('노획물 보상은 노획물 장비를 가리킨다', () => {
    for (const reward of Object.values(ARTIFACT_REWARDS)) {
      for (const id of Object.keys(reward ?? {})) expect(findItem(id)?.slot).toBe('artifact');
    }
  });

  it('챕터 데이터가 있는 스토리 미션만 실행 가능하다', () => {
    for (const m of STORY_MISSIONS) {
      expect(storyMissionPlayable(m)).toBe(CHAPTERS.some((c) => c.id === m.chapterId));
    }
    expect(storyMissionPlayable(STORY_MISSIONS[0])).toBe(true);
  });

  it('지역·이름 목록이 충분하고 중복이 없다', () => {
    expect(new Set(REGIONS.map((r) => r.id)).size).toBe(REGIONS.length);
    expect(new Set(REGIONS.map((r) => r.name)).size).toBe(REGIONS.length);
    REGIONS.forEach((r) => {
      expect(r.id).toMatch(SNAKE);
      expect(AREAS.some((a) => a.id === r.area)).toBe(true);
      expect(findRegionByName(r.name)).toBe(r);
    });
    // 일반 미션은 서로 다른 권역에서 뜨므로 권역 수가 미션 수 이상이어야 한다
    expect(AREAS.length).toBeGreaterThanOrEqual(GENERAL_MISSIONS.count[1]);
    expect(new Set(FAMILY_NAMES).size).toBe(FAMILY_NAMES.length);
    expect(new Set(GIVEN_NAMES).size).toBe(GIVEN_NAMES.length);
    expect(FAMILY_NAMES.length * GIVEN_NAMES.length).toBeGreaterThan(500);
  });
});

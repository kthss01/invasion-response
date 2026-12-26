// 분대 메타 콘텐츠(병과·장비·연구·미션·이름) 참조 무결성 검증.
import { MISSION_XP } from '../src/meta/promotion';
import { BALANCE } from '../src/content/balance';
import { describe, expect, it } from 'vitest';
import { ABILITIES, CLASS_RULES, COMBAT_CLASSES, FIXED_ABILITY_RANKS, NICKNAMES, RANK_XP, HUD_ABILITY_SLOTS, WEAPON_MAGAZINES, abilityOptions, commandBonus, findAbility, hudAbilities, weaponInfo } from '../src/content/classes';
import { ITEMS, STARTING_INVENTORY, WEAPON_TIERS, findItem, weaponDisplayName } from '../src/content/items';
import { GUNS, TARGET_PRIORITIES, gunAllowed, gunDisplayName, gunItemId, gunStats, gunStockItem, parseGunItemId } from '../src/content/guns';
import { AREAS, GENERAL_EXTRA_REWARDS, GENERAL_MISSIONS, REGIONS, findRegionByName, STORY_MISSIONS, STORY_CHAPTER_COUNT, storyMissionPlayable } from '../src/content/missions';
import { FAMILY_NAMES, GIVEN_NAMES } from '../src/content/names';
import { ENEMY_RESEARCH, RESEARCH, SQUAD_SIZE_UPGRADES, TRAINING_PROJECTS, explosiveDropMultiplier, findResearch } from '../src/content/research';
import { CHAPTERS } from '../src/content/chapters';
import { CLASS_DEFAULT_GUN, OFFICER_MIN_RANK, SQUAD_SIZE, type RankIndex } from '../src/squad/contract';

const SNAKE = /^[a-z][a-z0-9_]*$/;

// 04 전략층 설계의 FacilityId (8.3)·요격기 기체·부품 ID (4.6·4.7)
const FACILITY_IDS_04 = ['lift', 'lab', 'workshop', 'uplink', 'uplink-large', 'power', 'power-thermal', 'power-crystal', 'officer-school', 'foundry', 'containment', 'psi-lab', 'gene-lab', 'mech-lab', 'signal-decoder', 'gate-chamber'];
const PART_IDS_04 = ['interceptor-adv', 'air-cannon', 'air-laser', 'air-pulse', 'air-disruptor', 'air-lance', 'air-missile-heavy', 'mod-aim', 'mod-dodge', 'mod-track', 'mod-plating', 'mod-thruster', 'mod-fcs'];

describe('병과·계급·능력', () => {
  it('계급 8개(사병 4 + 장교 4), 경험치 기준이 증가한다', () => {
    expect(RANK_XP).toHaveLength(8);
    expect(RANK_XP[0]).toBe(0);
    for (let i = 1; i < RANK_XP.length; i++) expect(RANK_XP[i]).toBeGreaterThan(RANK_XP[i - 1]);
    // 결정 26: 첫 진급은 대략 3~4번째 작전 (최대 경험치면 3번째, 보통 30 안팎이면 4번째)
    const maxPerMission = MISSION_XP.killCap * MISSION_XP.perKill + MISSION_XP.bonus.success;
    expect(Math.ceil(RANK_XP[1] / maxPerMission)).toBe(3);
    expect(Math.ceil(RANK_XP[1] / 30)).toBe(4);
    expect(OFFICER_MIN_RANK).toBe(4);
  });

  it('신병 포함 여덟 병과 규칙이 있고, 성장 범위가 올바르다', () => {
    expect(CLASS_RULES.map((c) => c.id).sort()).toEqual(['rookie', ...COMBAT_CLASSES].sort());
    expect(COMBAT_CLASSES).toHaveLength(7);
    for (const c of CLASS_RULES) {
      for (const [lo, hi] of Object.values(c.growth)) expect(lo).toBeLessThanOrEqual(hi);
    }
  });

  it('전투 병과마다 일병은 고정 능력 하나, 상병~소령은 2택 (19 문서 2.1)', () => {
    expect(FIXED_ABILITY_RANKS).toEqual([1]);
    for (const cls of COMBAT_CLASSES) {
      for (let r = 1; r <= 7; r++) {
        const fixed = FIXED_ABILITY_RANKS.includes(r as RankIndex);
        expect(abilityOptions(cls, r as RankIndex)).toHaveLength(fixed ? 1 : 2);
      }
      expect(abilityOptions(cls, 0)).toHaveLength(0);
    }
    expect(abilityOptions('rookie', 1)).toHaveLength(0);
    expect(ABILITIES).toHaveLength(COMBAT_CLASSES.length * 13);
  });

  it('의무병 (19 문서 2.3): 일병은 의무 드론, 뒤 갈래는 2~7계급이 모두 드론을 바꾼다', () => {
    expect(abilityOptions('support', 1).map((a) => a.id)).toEqual(['support_medic_kit']);
    for (let r = 2; r <= 7; r++) {
      const [, drone] = abilityOptions('support', r as RankIndex);
      expect(drone.id).toMatch(/drone/);
    }
  });

  it('병과별 별명 후보가 있고 중복이 없다', () => {
    for (const cls of COMBAT_CLASSES) {
      expect(NICKNAMES[cls].length).toBeGreaterThanOrEqual(4);
      expect(new Set(NICKNAMES[cls]).size).toBe(NICKNAMES[cls].length);
    }
  });

  it('능력 ID 는 고유한 snake_case 이고 병과 접두어를 가진다 (중화기병에게서 넘어온 로켓 능력만 heavy_ 그대로, 저장 호환)', () => {
    const ids = ABILITIES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ABILITIES) {
      expect(a.id).toMatch(SNAKE);
      expect(a.id.startsWith(`${a.classId}_`) || (a.classId === 'rocketeer' && a.id.startsWith('heavy_'))).toBe(true);
    }
  });
});

describe('장비', () => {
  it('장비 ID 는 고유한 snake_case 이다', () => {
    const ids = ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(SNAKE));
  });

  it('기본 지급이 아닌 장비는 제작 비용이 있고, 해금 키는 craft:<id>(진입 열쇠만 05 표기 craft:nest-key, 갑주 방패는 옛 보강판의 키) 이며 그것을 여는 연구가 있다', () => {
    for (const item of ITEMS) {
      if (item.standard) {
        expect(item.craftCost).toBeUndefined();
        continue;
      }
      expect(item.craftCost).toBeDefined();
      if (item.unlock && !item.gun) {
        expect(item.unlock.startsWith('craft:')).toBe(true);
        expect(item.unlock.slice(6).replace(/-/g, '_')).toBe(item.id === 'carapace_shield' ? 'carapace_plate' : item.id);
        expect(RESEARCH.some((r) => r.unlocks.includes(item.unlock!))).toBe(true);
      }
    }
  });

  it('병과 주무기(결정 21): 신병·보병 돌격소총, 돌격병 산탄총, 저격병 저격총, 기관총병 기관총, 로켓병 카빈 + 로켓. 단계는 피해·연사·탄속만 올린다', () => {
    const kinds = Object.fromEntries((['rookie', ...COMBAT_CLASSES] as const).map((c) => [c, weaponInfo(c, 'conventional').kind]));
    expect(kinds).toEqual({ rookie: 'rifle', assault: 'shotgun', infantry: 'rifle', rocketeer: 'rifle', heavy: 'mg', sniper: 'sniperRifle', support: 'rifle', engineer: 'rifle' });
    expect(weaponInfo('rocketeer', 'conventional').secondary).toBe('rocket');
    expect(weaponInfo('assault', 'conventional').secondary).toBeUndefined();
    let prev = weaponInfo('sniper', 'conventional');
    for (const tier of ['laser', 'pulse'] as const) {
      const w = weaponInfo('sniper', tier);
      expect(w.damageMul).toBeGreaterThan(prev.damageMul);
      expect(w.fireRateMul).toBeGreaterThan(prev.fireRateMul);
      expect(w.projectileSpeedMul).toBeGreaterThan(prev.projectileSpeedMul);
      expect([w.magazine, w.reloadSec]).toEqual([prev.magazine, prev.reloadSec]); // 탄창·장전은 단계와 무관
      prev = w;
    }
  });

  it('장전(결정 28): 무기별 탄창·장전, 확장 탄창 +50%, 빠른 손 −25%', () => {
    expect(weaponInfo('rookie', 'laser')).toMatchObject({ magazine: 60, reloadSec: 1.6, reloadPerRound: false });
    expect(weaponInfo('assault', 'pulse')).toMatchObject({ magazine: 10, reloadSec: 0.32, reloadPerRound: true });
    expect(weaponInfo('sniper', 'conventional')).toMatchObject({ magazine: 8, reloadSec: 2.2 });
    // 경기관총(계열 기본 총) 탄 120·장전 2.5초 (결정 35, 12.3). 표시 표는 시뮬레이션 수치와 같다
    expect(weaponInfo('heavy', 'conventional')).toMatchObject({ magazine: 120, reloadSec: 2.5 });
    for (const [k, m] of Object.entries(WEAPON_MAGAZINES)) {
      const w = BALANCE.squadWeapons[k as keyof typeof WEAPON_MAGAZINES];
      expect([m.magazine, m.reloadSec, m.reloadPerRound], k).toEqual([w.magazine, w.reloadTime, w.reloadPerRound]);
    }
    const mag = findItem('extended_mag')!;
    expect(mag.effect.magazineMul).toBe(1.5);
    expect(mag.unlock).toBeUndefined();
    expect(weaponInfo('rookie', 'conventional', { magazineMul: mag.effect.magazineMul, reloadMul: 0.75 })).toMatchObject({ magazine: 90, reloadSec: 1.2 });
    // 결정 54: 단순 장전 능력(빠른 손)은 행동형 능력으로 바뀌었고, 장전 보정 능력은 탄띠 급탄이 남는다
    for (const id of ['heavy_ammo_belt']) expect(findAbility(id), id).toBeDefined();
    for (const id of ['assault_quick_hands', 'sniper_quick_hands']) expect(findAbility(id), id).toBeUndefined();
    expect(findItem('grenade')?.effect.cooldown).toBeGreaterThan(0); // 수류탄: 횟수 제한 없이 쿨타임 (결정 94)
  });

  it('능력 트리(07): 병과마다 13개, 발동 방식이 자동(패시브·쿨다운·작전당 횟수)이고 아이콘이 있다', () => {
    for (const cls of COMBAT_CLASSES) {
      const list = ABILITIES.filter((x) => x.classId === cls);
      expect(list).toHaveLength(13);
      for (const ab of list) {
        expect(ab.icon).toMatch(/^[a-z0-9-]+$/);
        const t = ab.trigger;
        if (t.kind === 'cooldown') expect(t.cooldownSec).toBeGreaterThan(0);
        if (t.kind === 'perMission') expect(t.uses).toBeGreaterThan(0);
        if (t.kind === 'perMission') expect(ab.rank).toBeGreaterThanOrEqual(2); // 위급 능력은 2계급 이상
      }
      // 일병 고정 능력은 병과 핵심 행동 (기관총병의 제압 사격만 늘 켜져 있다)
      expect(abilityOptions(cls, 1)[0].trigger.kind).toBe(cls === 'heavy' ? 'passive' : 'cooldown');
    }
  });

  it('HUD 능력 순서: 쿨다운·횟수 능력 먼저(계급 높은 순), 그다음 패시브, 모르는 ID 제외', () => {
    const ids = ['heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_pinning_fire', 'heavy_barrage', 'ghost_ability'];
    expect(hudAbilities(ids).map((a) => a.id)).toEqual(['heavy_barrage', 'heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_pinning_fire']);
    expect(HUD_ABILITY_SLOTS).toBe(4);
  });

  it('분대장 보너스: 장교(4계급~)만, 계급이 오를수록 커진다', () => {
    expect(commandBonus(3)).toBeNull();
    let prev = commandBonus(4)!;
    for (const r of [5, 6, 7] as const) {
      const b = commandBonus(r)!;
      expect(b.aim).toBeGreaterThan(prev.aim);
      expect(b.bleedOutSec).toBeGreaterThan(prev.bleedOutSec);
      prev = b;
    }
  });

  it('총기 × 단계 재고 장비(결정 35): 9종 × 3단계, 계열 기본 총과 카빈의 재래식만 무한 지급, 단계 해금 키는 연구가 연다', () => {
    expect(GUNS).toHaveLength(9);
    for (const g of GUNS) {
      for (const t of WEAPON_TIERS) {
        const item = findItem(gunItemId(g.id, t.tier))!;
        expect(item.gun).toBe(g.id);
        expect(item.weaponTier).toBe(t.tier);
        expect(item.classes).toEqual(g.classes);
        expect(item.standard === true).toBe(t.tier === 'conventional' && g.standard === true);
        expect(gunStockItem(g.id, t.tier)).toBe(item.standard ? undefined : item.id);
        expect(parseGunItemId(item.id)).toEqual({ gun: g.id, tier: t.tier });
        for (const k of [item.unlock, ...(item.requires ?? [])].filter((x) => x !== undefined)) {
          expect(RESEARCH.some((r) => r.unlocks.includes(k!)), k).toBe(true);
        }
      }
    }
    // 사격 방식(결정 81): 총 정의에 고르는 방식이 없다
    for (const g of GUNS) expect('fireModes' in g, g.id).toBe(false);
    expect(Object.keys(TARGET_PRIORITIES)).toEqual(['nearest', 'dangerous', 'ranged', 'tough', 'finisher', 'cluster']);
    // 무한 지급하는 재래식 총 (19 문서 2절: 카빈도 기본 총이 됐다), 병과마다 기본 총을 쓸 수 있다
    expect(GUNS.filter((g) => g.standard).map((g) => g.id)).toEqual(['assaultRifle', 'carbine', 'pumpShotgun', 'sniperRifle', 'hmg']);
    for (const cls of ['rookie', ...COMBAT_CLASSES] as const) expect(gunAllowed(CLASS_DEFAULT_GUN[cls], cls)).toBe(true);
    // 재래식: 처음부터 제작 1종(전투소총) + 연구 해금 3종 [잠정]
    expect(GUNS.filter((g) => !g.standard && !g.unlock).map((g) => g.id)).toEqual(['battleRifle']);
    expect(GUNS.filter((g) => g.unlock).map((g) => g.id)).toEqual(['autoShotgun', 'dmr', 'lmg']);
    // 병과 대표 무기 (결정 43, 12.7): 돌격병은 산탄총만, 기관총병 기본은 중기관총
    expect(GUNS.filter((g) => g.classes.includes('assault')).map((g) => g.family)).toEqual(['shotgun', 'shotgun']);
    expect(GUNS.filter((g) => g.classes.includes('infantry')).map((g) => g.id)).toEqual(['assaultRifle', 'battleRifle']);
    for (const cls of ['rocketeer', 'support'] as const) expect(GUNS.filter((g) => g.classes.includes(cls)).map((g) => g.id)).toEqual(['carbine']);
    expect(GUNS.filter((g) => g.classes.includes('engineer')).map((g) => g.id)).toEqual(['carbine', 'autoShotgun']);
    expect(CLASS_DEFAULT_GUN.heavy).toBe('hmg');
    expect(gunStats('lmg', 'conventional')).toMatchObject({ magazine: BALANCE.squadWeapons.mg.magazine, borrowed: false });
  });

  it('총기 표시 수치는 시뮬레이션 balance 에서 읽고 단계 배율을 곱한다', () => {
    const c = gunStats('assaultRifle', 'conventional');
    const p = gunStats('assaultRifle', 'pulse');
    expect(c.borrowed).toBe(false);
    expect(p.damage).toBeGreaterThan(c.damage);
    expect(p.fireInterval).toBeLessThan(c.fireInterval);
    expect(gunStats('lmg', 'conventional').magazine).toBeGreaterThan(gunStats('sniperRifle', 'conventional').magazine);
    expect(gunDisplayName('dmr', 'laser')).toBe('레이저 지정사수 소총');
  });

  it('시작 무기 표시명은 "재래식 소총", 3단계는 "펄스 소총"이다', () => {
    expect(weaponDisplayName('conventional', 'rookie')).toBe('재래식 돌격소총');
    expect(weaponDisplayName('pulse', 'rookie')).toBe('펄스 돌격소총');
    expect(weaponDisplayName('laser', 'assault')).toBe('레이저 산탄총');
  });

  it('시작 재고는 존재하는 제작 장비만 쓴다', () => {
    for (const id of Object.keys(STARTING_INVENTORY)) expect(findItem(id)?.standard).toBeFalsy();
  });
});

describe('연구·훈련 시설', () => {
  it('연구 ID 고유, 선행 연구가 존재하고 순환이 없으며, 모든 연구에 도달할 수 있다', () => {
    const ids = RESEARCH.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RESEARCH) {
      expect(r.baseRp).toBeGreaterThan(0);
      expect(r.report.length).toBeGreaterThan(0);
      [...r.prereqs, ...(r.prereqsAny ?? []).flat(), ...(r.rpDiscounts ?? []).map((d) => d.by)].forEach((p) => expect(findResearch(p), `${r.id} → ${p}`).toBeDefined());
    }
    // 선행을 모두 끝낸 연구부터 하나씩 끝내 나가면 전부 끝난다 (순환이 있으면 남는다)
    const done = new Set<string>();
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const r of RESEARCH) {
        if (done.has(r.id)) continue;
        if (r.prereqs.every((p) => done.has(p)) && (r.prereqsAny ?? []).every((g) => g.some((p) => done.has(p)))) {
          done.add(r.id);
          progressed = true;
        }
      }
    }
    expect(RESEARCH.filter((r) => !done.has(r.id)).map((r) => r.id)).toEqual([]);
  });

  it('해금 키는 계약 UnlockId 형식이고 craft: 해금은 장비를 가리킨다. 시작 재료 키는 계약의 ItemKey 형식이다', () => {
    for (const r of RESEARCH) {
      for (const u of r.unlocks) {
        expect(u).toMatch(/^(tier|craft|foundry|facility|part|codex|chapter|gun):[a-z0-9_-]+$/);
        // craft: 해금은 장비를 가리킨다. 단계 해금 키(craft:weapon_laser·weapon_pulse)는 총기 × 단계 장비가 함께 쓴다 (결정 35)
        if (u.startsWith('craft:')) expect(ITEMS.some((i) => i.unlock === u || i.requires?.includes(u)), u).toBe(true);
        if (u.startsWith('gun:')) expect(GUNS.some((g) => g.unlock === u), u).toBe(true);
        if (u.startsWith('facility:')) expect(FACILITY_IDS_04).toContain(u.slice(9));
        if (u.startsWith('part:')) expect(PART_IDS_04).toContain(u.slice(5));
        if (u.startsWith('tier:')) expect(['laser', 'pulse']).toContain(u.slice(5));
      }
      for (const k of Object.keys(r.cost)) expect(k).toMatch(/^(sample|alloy|core|fragment|rare|gel|craft:ufo-(power|nav)|(specimen|captive|weapon|artifact):[a-z_*-]+)$/);
    }
  });

  it('적 24종(03 안정 ID): 숙주·근원체는 해부가 없고, 생포 불가 적은 심문이 없다. 해부·심문은 적 ID 로 생성된다', () => {
    expect(ENEMY_RESEARCH).toHaveLength(24);
    expect(new Set(ENEMY_RESEARCH.map((e) => e.id)).size).toBe(24);
    for (const e of ENEMY_RESEARCH) {
      expect(e.id).toMatch(SNAKE);
      expect(findResearch(`autopsy:${e.id}`) !== undefined).toBe(e.autopsy !== undefined);
      expect(findResearch(`interrogate:${e.id}`) !== undefined).toBe(e.capturable && e.interrogation !== undefined);
      if (!e.capturable) expect(e.interrogation).toBeUndefined();
    }
    expect(findResearch('autopsy:host')).toBeUndefined();
    expect(findResearch('autopsy:origin')).toBeUndefined();
    expect(findResearch('interrogate:chaser')).toBeUndefined();
    expect(findResearch('interrogate:warden')?.grantsCredit).toBe('laser');
    expect(findResearch('interrogate:warden')?.requiresFacility).toBe('containment');
    expect(findResearch('autopsy:chaser')?.unlocks).toContain('facility:containment');
  });

  it('폭발 처치(결정 20): 무기 파편만 파괴, 정밀 회수 기법이면 절반', () => {
    expect(explosiveDropMultiplier('fragment')).toBe(0);
    expect(explosiveDropMultiplier('fragment', { salvage: true })).toBe(0.5);
    for (const m of ['sample', 'alloy', 'core', 'rare']) expect(explosiveDropMultiplier(m)).toBe(1);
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

  it('스토리 관문: 관문 0~6 순서, 조건 연구·시설·제작품이 존재한다', () => {
    STORY_MISSIONS.forEach((m, i) => expect(m.gate.gate).toBe(i));
    // chapter:<chapterId> 해금은 그 챕터 관문의 첫 연구(관문 연구)에만 있고, G1~G6 마다 하나씩이다
    const chapterUnlocks = RESEARCH.flatMap((r) => r.unlocks.filter((u) => u.startsWith('chapter:')).map((u) => ({ id: r.id, chapter: u.slice(8) })));
    expect(chapterUnlocks.map((x) => x.chapter).sort()).toEqual(STORY_MISSIONS.slice(1).map((m) => m.chapterId));
    for (const x of chapterUnlocks) expect(STORY_MISSIONS.find((m) => m.chapterId === x.chapter)?.gate.research[0]).toBe(x.id);
    for (const m of STORY_MISSIONS) {
      m.gate.research.forEach((id) => expect(findResearch(id), id).toBeDefined());
      m.gate.facilities.forEach((f) => expect(RESEARCH.some((r) => r.unlocks.includes(`facility:${f}`)), f).toBe(true));
      Object.keys(m.gate.items).forEach((id) => expect(findItem(id)?.unlock).toBeDefined());
    }
  });

  it('스토리 노획물은 다음 관문 연구의 재료가 된다', () => {
    const costKeys = new Set(RESEARCH.flatMap((r) => Object.keys(r.cost)));
    for (const m of STORY_MISSIONS) {
      for (const k of Object.keys(m.storyLoot)) {
        if (k.startsWith('artifact:') || k.startsWith('captive:') || k.startsWith('specimen:')) expect(costKeys.has(k), k).toBe(true);
      }
    }
    expect(Object.values(GENERAL_EXTRA_REWARDS).every((b) => Object.keys(b).every((k) => k === 'fragment' || k === 'rare'))).toBe(true);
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

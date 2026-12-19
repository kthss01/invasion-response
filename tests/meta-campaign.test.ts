// 캠페인 생성, 신병 모집, 진급·능력, 장비, 제작, 연구, 분대 확장 규칙.
import { describe, expect, it } from 'vitest';
import { COMBAT_CLASSES, NICKNAMES, RANK_XP, RECRUIT, RECRUIT_STATS, STAT_CAP, abilityOptions, classRule } from '../src/content/classes';
import { CLASS_DEFAULT_GUN, SUPPORTED_MISSION_KINDS, SQUAD_SIZE } from '../src/squad/contract';
import type { CombatClassId } from '../src/content/classes';
import {
  setFireMode,
  setTargetPriority,
  chooseClass,
  classChoicePending,
  pendingClassChoices,
  adoptClassGun,
  gunOptions,
  gunUnlocked,
  chooseAbility,
  classAssignmentWeights,
  craft,
  craftableItems,
  dismissSoldier,
  effectiveStats,
  equip,
  listTraining,
  purchaseTraining,
  squadLeader,
  newCampaign,
  pendingAbilityChoices,
  recruit,
  toDeployed,
  upgradeSquadSize,
  type CampaignState,
} from '../src/meta';
import { promoteIfReady } from '../src/meta/promotion';
import { err, ok, rich, withFacilities } from './meta-helpers';

function withResearch(c: CampaignState, ...ids: string[]): CampaignState {
  const out = structuredClone(c);
  out.research.done.push(...ids);
  return out;
}

describe('새 캠페인', () => {
  it('같은 시드는 같은 캠페인, 다른 시드는 다른 명단', () => {
    expect(JSON.stringify(newCampaign(42))).toBe(JSON.stringify(newCampaign(42)));
    expect(newCampaign(42).roster.map((s) => s.name)).not.toEqual(newCampaign(43).roster.map((s) => s.name));
  });

  it('신병 6~8명, 모두 병과 없음·계급 0·재래식 장비·조준 범위 안', () => {
    const sizes = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const c = newCampaign(seed);
      sizes.add(c.roster.length);
      expect(c.roster.length).toBeGreaterThanOrEqual(RECRUIT.initialRoster[0]);
      expect(c.roster.length).toBeLessThanOrEqual(RECRUIT.initialRoster[1]);
      expect(new Set(c.roster.map((s) => s.id)).size).toBe(c.roster.length);
      for (const s of c.roster) {
        expect(s).toMatchObject({ classId: 'rookie', rank: 0, xp: 0, status: 'ready', abilities: [], shotsFired: 0, shotsHit: 0, defense: 0 });
        expect(s.nickname).toBeUndefined();
        expect(s.loadout).toEqual({ weaponTier: 'conventional', gun: 'assaultRifle', fireMode: 'burst', armor: 'armor_basic', items: [] });
      expect(s.targetPriority).toBe('nearest');
        for (const k of ['aim', 'maxHp', 'mobility', 'will'] as const) {
          expect(s[k]).toBeGreaterThanOrEqual(RECRUIT_STATS[k][0]);
          expect(s[k]).toBeLessThanOrEqual(RECRUIT_STATS[k][1]);
        }
      }
    }
    expect(sizes.size).toBeGreaterThan(1);
  });

  it('분대 4칸, 위협도 0, 미션 목록 = 스토리 1 + 일반 2~3 (지원 종류 안)', () => {
    const c = newCampaign(7);
    expect(c.squadSize).toBe(SQUAD_SIZE.initial);
    expect(c.threat).toBe(0);
    const story = c.missions.filter((m) => m.story);
    const general = c.missions.filter((m) => !m.story);
    expect(story).toHaveLength(1);
    expect(story[0].chapterId).toBe('ch1-first-signal');
    expect(general.length).toBeGreaterThanOrEqual(2);
    expect(general.length).toBeLessThanOrEqual(3);
    for (const m of general) {
      expect(SUPPORTED_MISSION_KINDS).toContain(m.kind);
      expect(m.threatOnIgnore).toBeGreaterThan(0);
    }
    expect(new Set(general.map((m) => m.region)).size).toBe(general.length);
  });

  it('rosterSize 옵션', () => {
    expect(newCampaign(1, { rosterSize: 3 }).roster).toHaveLength(3);
  });
});

describe('병영: 신병 모집·해고', () => {
  it('모집은 자원을 쓰고 신병을 더한다. 입력은 바뀌지 않는다', () => {
    const c = newCampaign(5);
    const before = JSON.stringify(c);
    const r = ok(recruit(c));
    expect(JSON.stringify(c)).toBe(before);
    expect(r.campaign.roster).toHaveLength(c.roster.length + 1);
    expect(r.soldier.classId).toBe('rookie');
    expect(r.campaign.materials.sample).toBe(c.materials.sample - (RECRUIT.cost.sample ?? 0));
  });

  it('자원 부족·명단 가득', () => {
    const c = newCampaign(5);
    c.materials.sample = 0;
    expect(err(recruit(c))).toBe('not_enough_materials');
    const full = rich(newCampaign(5, { rosterSize: RECRUIT.rosterMax }));
    expect(err(recruit(full))).toBe('roster_full');
  });

  it('해고하면 장비가 재고로 돌아온다', () => {
    let c = newCampaign(5);
    const id = c.roster[0].id;
    c = ok(equip(c, id, 'item', 'grenade')).campaign;
    expect(c.inventory.grenade).toBe(1);
    c = ok(dismissSoldier(c, id)).campaign;
    expect(c.roster.some((s) => s.id === id)).toBe(false);
    expect(c.inventory.grenade).toBe(2);
    expect(c.memorial).toHaveLength(0);
  });
});

describe('진급', () => {
  /** 신병을 일병 경험치로 올리고 병과를 골라 일병으로 만든다 (결정 37) */
  function toPrivate(c: CampaignState, index: number, cls: CombatClassId = 'assault'): CampaignState {
    c.roster[index].xp = Math.max(c.roster[index].xp, RANK_XP[1]);
    return ok(chooseClass(c, c.roster[index].id, cls)).campaign;
  }

  it('훈련 의지 단련 과정: 진급할 때 의지가 2 더 오른다 (같은 시드 비교)', () => {
    const plain = newCampaign(12);
    const trained = newCampaign(12);
    trained.training = ['training_iron_resolve'];
    const a = toPrivate(plain, 0).roster[0];
    const b = toPrivate(trained, 0).roster[0];
    expect(b.will).toBe(Math.min(STAT_CAP.will, a.will + 2));
  });

  it('신병은 일병 경험치에 닿으면 병과 선택 대기가 되고, 저절로 진급하지 않는다 (결정 37)', () => {
    const c = newCampaign(11);
    const s = c.roster[0];
    s.xp = RANK_XP[1] - 1;
    expect(classChoicePending(s)).toBe(false);
    expect(err(chooseClass(c, s.id, 'sniper'))).toBe('no_class_choice');
    s.xp = RANK_XP[1] + 500;
    expect(promoteIfReady(c, s, 10)).toBeNull();
    expect(s).toMatchObject({ rank: 0, classId: 'rookie' });
    expect(classChoicePending(s)).toBe(true);
    expect(pendingClassChoices(c)).toEqual([s.id]);
    expect(err(chooseClass(c, s.id, 'rookie' as CombatClassId))).toBe('invalid_class');
    expect(err(chooseClass(c, 'nobody', 'sniper'))).toBe('unknown_soldier');
    const deployed = structuredClone(c);
    deployed.activeMission = { offer: c.missions[0], squadIds: [s.id] };
    expect(err(chooseClass(deployed, s.id, 'sniper'))).toBe('mission_in_progress');
  });

  it('병과 선택 = 일병 진급: 고른 병과 + 특성, 능력치 상승, 병과 기본 능력, 병과 기본 총. 다음 계급은 다음 작전 뒤', () => {
    for (const cls of COMBAT_CLASSES) {
      const c = newCampaign(11);
      const before = { ...c.roster[0] };
      c.roster[0].xp = RANK_XP[3];
      const r = ok(chooseClass(c, before.id, cls));
      const s = r.campaign.roster[0];
      const n = r.notice;
      expect(s.rank).toBe(1);
      expect(s.classId).toBe(cls);
      expect(n.assignedClass).toBe(cls);
      expect(s.loadout.gun).toBe(CLASS_DEFAULT_GUN[cls]);
      const rule = classRule(cls);
      const g = rule.growth;
      expect(s.aim - before.aim).toBeGreaterThanOrEqual(g.aim[0]);
      expect(s.aim - before.aim).toBeLessThanOrEqual(g.aim[1]);
      const hpGain = s.maxHp - before.maxHp - rule.trait.maxHp;
      expect(hpGain).toBeGreaterThanOrEqual(g.maxHp[0]);
      expect(hpGain).toBeLessThanOrEqual(g.maxHp[1]);
      expect(s.defense).toBe(before.defense + rule.trait.defense);
      expect(n).toMatchObject({ fromRank: 0, toRank: 1, aimGain: s.aim - before.aim });
      expect(n.statGains).toEqual({ aim: s.aim - before.aim, maxHp: s.maxHp - before.maxHp, will: s.will - before.will, mobility: s.mobility - before.mobility });
      // 고정 능력을 모두 얻는다 (의무병은 의무 장비 + 야전 지휘, 결정 45)
      const base = abilityOptions(cls, 1).map((a) => a.id);
      expect(base).toHaveLength(cls === 'support' ? 2 : 1);
      expect(s.abilities).toEqual(base);
      expect(n.grantedAbilities).toEqual(base);
      expect(pendingAbilityChoices(s)).toEqual([]);
      expect(classChoicePending(s)).toBe(false);
      // 남은 경험치는 다음 작전 뒤 진급에 쓰인다 (원본은 바뀌지 않는다)
      expect(c.roster[0].classId).toBe('rookie');
    }
  });

  it('병장이 되면 병과 별명, 소령이 되면 최종 능력', () => {
    const c = toPrivate(newCampaign(12), 0, 'sniper');
    const s = c.roster[0];
    s.xp = RANK_XP[3];
    promoteIfReady(c, s, 2);
    expect(s.rank).toBe(3);
    expect(NICKNAMES.sniper).toContain(s.nickname);
    s.xp = RANK_XP[7];
    const n = promoteIfReady(c, s, 4)!;
    expect(s.rank).toBe(7);
    const final = abilityOptions(s.classId, 7)[0].id;
    expect(n.grantedAbilities).toEqual([final]);
    expect(s.abilities).toContain(final);
    // 상병~대위의 2택은 아직 고르지 않았다
    expect(pendingAbilityChoices(s).every((a) => a.rank === 2)).toBe(true);
  });

  it('작전당 1계급만 오르고, 조준·의지는 상한 100', () => {
    const c = toPrivate(newCampaign(11), 0);
    const s = c.roster[0];
    s.xp = 100000;
    s.aim = 99;
    s.will = 99;
    promoteIfReady(c, s);
    expect(s.rank).toBe(2);
    expect(s.aim).toBe(STAT_CAP.aim);
    expect(s.will).toBe(STAT_CAP.will);
    promoteIfReady(c, s, 10);
    expect(s.rank).toBe(7);
    expect(promoteIfReady(c, s, 10)).toBeNull();
  });

  it('병과 인원 가중치(추천 표시용): 적은 병과일수록 무겁다', () => {
    const c = newCampaign(3, { rosterSize: 8 });
    c.roster.slice(0, 4).forEach((s) => (s.classId = 'assault'));
    c.roster[4].classId = 'heavy';
    const w = classAssignmentWeights(c.roster);
    expect(w.assault).toBeLessThan(w.heavy);
    expect(w.heavy).toBeLessThan(w.sniper);
    expect(w.sniper).toBe(w.support);
  });

  it('상병~대위는 계급마다 능력 2택 1', () => {
    let c = toPrivate(newCampaign(11), 0, 'heavy');
    const s = c.roster[0];
    s.xp = RANK_XP[3];
    promoteIfReady(c, s, 2);
    expect(s.rank).toBe(3);
    const base = s.abilities[0];
    const opts = pendingAbilityChoices(s);
    expect(opts).toHaveLength(2);
    expect(opts.every((a) => a.rank === 2 && a.classId === s.classId)).toBe(true);
    expect(err(chooseAbility(c, s.id, 'not_an_ability'))).toBe('invalid_ability');
    c = ok(chooseAbility(c, s.id, opts[1].id)).campaign;
    const next = pendingAbilityChoices(c.roster[0]);
    expect(next.every((a) => a.rank === 3)).toBe(true);
    // 다른 계급의 능력은 고를 수 없다
    expect(err(chooseAbility(c, s.id, opts[0].id))).toBe('invalid_ability');
    c = ok(chooseAbility(c, s.id, next[0].id)).campaign;
    expect(c.roster[0].abilities).toEqual([base, opts[1].id, next[0].id]);
    expect(err(chooseAbility(c, s.id, next[1].id))).toBe('no_pending_ability');
    expect(err(chooseAbility(c, 'nobody', next[1].id))).toBe('unknown_soldier');
  });
});

describe('장비', () => {
  it('소형 장비: 재고에서 꺼내고, 교체하면 이전 장비가 재고로', () => {
    let c = newCampaign(2);
    const id = c.roster[0].id;
    c = ok(equip(c, id, 'item', 'medkit')).campaign;
    expect(c.roster[0].loadout.items).toEqual(['medkit']);
    expect(c.inventory.medkit).toBeUndefined();
    c = ok(equip(c, id, 'item', 'grenade')).campaign;
    expect(c.roster[0].loadout.items).toEqual(['grenade']);
    expect(c.inventory).toEqual({ medkit: 1, grenade: 1 });
    c = ok(equip(c, id, 'item', null)).campaign;
    expect(c.roster[0].loadout.items).toEqual([]);
    expect(c.inventory).toEqual({ medkit: 1, grenade: 2 });
  });

  it('장착한 장비는 다른 대원이 쓸 수 없다 (재고 수량)', () => {
    let c = newCampaign(2);
    c = ok(equip(c, c.roster[0].id, 'item', 'medkit')).campaign;
    expect(err(equip(c, c.roster[1].id, 'item', 'medkit'))).toBe('out_of_stock');
  });

  it('칸·종류·해금 검사', () => {
    const c = newCampaign(2);
    const id = c.roster[0].id;
    expect(err(equip(c, id, 'item', 'armor_reinforced'))).toBe('wrong_slot');
    expect(err(equip(c, id, 'armor', 'medkit'))).toBe('wrong_slot');
    expect(err(equip(c, id, 'item', 'nothing'))).toBe('unknown_item');
    expect(err(equip(c, id, 'item', 'nest_key'))).toBe('wrong_slot'); // 장착하지 않는 제작품
    expect(err(equip(c, id, 'item', 'stun_device'))).toBe('locked'); // 연구 전
    expect(err(equip(c, id, 'item', 'medkit', 1))).toBe('invalid_slot_index');
    expect(err(equip(c, id, 'weapon', 'plasma'))).toBe('unknown_item');
    expect(err(equip(c, id, 'weapon', 'medkit'))).toBe('wrong_slot');
    expect(err(equip(c, id, 'weapon', 'laser'))).toBe('locked');
    expect(err(equip(c, 'ghost', 'weapon', 'laser'))).toBe('unknown_soldier');
  });

  it('무기 단계: 연구 → 제작(총기 × 단계) → 장착, 재래식으로 바꾸면 재고 반환', () => {
    let c = rich(newCampaign(2));
    const id = c.roster[0].id;
    expect(err(craft(c, 'gun_assault_rifle_laser'))).toBe('locked');
    c = withResearch(c, 'tier:laser');
    expect(err(equip(c, id, 'weapon', 'laser'))).toBe('out_of_stock');
    c = ok(craft(c, 'gun_assault_rifle_laser')).campaign;
    c = ok(equip(c, id, 'weapon', 'laser')).campaign;
    expect(c.roster[0].loadout.weaponTier).toBe('laser');
    expect(toDeployed(c.roster[0]).loadout).toMatchObject({ weaponTier: 'laser', gun: 'assaultRifle' });
    expect(c.inventory.gun_assault_rifle_laser).toBeUndefined();
    c = ok(equip(c, id, 'weapon', null)).campaign;
    expect(c.roster[0].loadout.weaponTier).toBe('conventional');
    expect(c.inventory.gun_assault_rifle_laser).toBe(1);
  });

  it('총기 종류(결정 35): 병과 제한, 처음부터 제작 2종, 연구 해금, 총 바꾸면 재고 교환', () => {
    let c = rich(newCampaign(2));
    const rookie = c.roster[0];
    // 신병은 돌격소총·카빈만. 카빈은 처음부터 제작 가능
    expect(gunOptions(c, rookie).map((o) => o.gun.id)).toEqual(['assaultRifle', 'assaultRifle', 'assaultRifle', 'carbine', 'carbine', 'carbine']);
    expect(err(equip(c, rookie.id, 'weapon', 'gun_pump_shotgun_conventional'))).toBe('class_restricted');
    expect(err(equip(c, rookie.id, 'weapon', 'gun_carbine_conventional'))).toBe('out_of_stock');
    c = ok(craft(c, 'gun_carbine_conventional')).campaign;
    c = ok(equip(c, rookie.id, 'weapon', 'gun_carbine_conventional')).campaign;
    expect(c.roster[0].loadout).toMatchObject({ gun: 'carbine', weaponTier: 'conventional' });
    expect(c.inventory.gun_carbine_conventional).toBeUndefined();
    // 단계만 바꾸면 지금 총의 그 단계 재고를 쓴다
    c = withResearch(c, 'tier:laser');
    expect(err(equip(c, rookie.id, 'weapon', 'laser'))).toBe('out_of_stock');
    // 기본 총으로 돌아가면 카빈 재고가 돌아온다
    c = ok(equip(c, rookie.id, 'weapon', 'gun_assault_rifle_conventional')).campaign;
    expect(c.roster[0].loadout.gun).toBe('assaultRifle');
    expect(c.inventory.gun_carbine_conventional).toBe(1);
    // 연구 해금 총: 중화기병 경기관총(이동형 대안)은 외계 합금 분석 뒤 (결정 43: 기본은 중기관총)
    let h = rich(newCampaign(3));
    h.roster[0] = { ...h.roster[0], classId: 'heavy', rank: 1, loadout: { ...h.roster[0].loadout, gun: 'hmg' } };
    expect(err(craft(h, 'gun_lmg_conventional'))).toBe('locked');
    expect(gunUnlocked(h, 'lmg')).toBe(false);
    expect(gunUnlocked(h, 'hmg')).toBe(true);
    h = withResearch(h, 'analysis:alloy');
    h = ok(craft(h, 'gun_lmg_conventional')).campaign;
    h = ok(equip(h, h.roster[0].id, 'weapon', 'gun_lmg_conventional')).campaign;
    expect(toDeployed(h.roster[0]).loadout.gun).toBe('lmg');
    // 펄스 경기관총은 펄스 단계 해금과 총기 해금이 모두 필요하다
    expect(err(craft(h, 'gun_lmg_pulse'))).toBe('locked');
    expect(ok(craft(withResearch(h, 'tier:pulse'), 'gun_lmg_pulse')).campaign.inventory.gun_lmg_pulse).toBe(1);
    // 돌격병은 소총을 들 수 없다 (결정 43)
    const a = rich(newCampaign(3));
    a.roster[0] = { ...a.roster[0], classId: 'assault', rank: 1, loadout: { ...a.roster[0].loadout, gun: 'pumpShotgun' } };
    expect(err(equip(a, a.roster[0].id, 'weapon', 'gun_assault_rifle_conventional'))).toBe('class_restricted');
  });

  it('사격 방식(결정 38): 총이 쓸 수 있는 방식만, 총을 바꾸면 못 쓰는 방식은 새 총의 기본 방식', () => {
    let c = rich(newCampaign(5));
    const id = c.roster[0].id;
    expect(err(setFireMode(c, id, 'slug'))).toBe('invalid_fire_mode');
    expect(err(setFireMode(c, 'ghost', 'auto'))).toBe('unknown_soldier');
    c = ok(setFireMode(c, id, 'auto')).campaign;
    expect(toDeployed(c.roster[0]).loadout.fireMode).toBe('auto');
    // 카빈도 연발을 쓸 수 있으니 유지
    c = ok(craft(c, 'gun_carbine_conventional')).campaign;
    c = ok(equip(c, id, 'weapon', 'gun_carbine_conventional')).campaign;
    expect(c.roster[0].loadout.fireMode).toBe('auto');
    // 단발로 바꾼 뒤 돌격소총으로 돌아가도 단발 유지, 3점사는 카빈이 못 쓴다
    c = ok(equip(c, id, 'weapon', 'gun_assault_rifle_conventional')).campaign;
    c = ok(setFireMode(c, id, 'burst')).campaign;
    c = ok(equip(c, id, 'weapon', 'gun_carbine_conventional')).campaign;
    expect(c.roster[0].loadout.fireMode).toBe('auto');
    // 병과가 정해지면 새 총의 기본 방식 (중화기: 경기관총 지속 사격)
    c.roster[0].xp = RANK_XP[1];
    const h = ok(chooseClass(c, id, 'heavy')).campaign.roster[0];
    expect(h.loadout).toMatchObject({ gun: 'hmg', fireMode: 'sustained' });
    const deployed = structuredClone(c);
    deployed.activeMission = { offer: c.missions[0], squadIds: [id] };
    expect(err(setFireMode(deployed, id, 'single'))).toBe('mission_in_progress');
  });

  it('표적 우선순위(결정 39): 신병은 가장 가까운 적, 병과를 고르면 병과 기본값. 직접 바꾼 값은 유지', () => {
    let c = newCampaign(5);
    const [a, b] = c.roster;
    expect(toDeployed(a).targetPriority).toBe('nearest');
    expect(err(setTargetPriority(c, a.id, 'weakest' as 'nearest'))).toBe('invalid_target_priority');
    c = ok(setTargetPriority(c, b.id, 'cluster')).campaign;
    c.roster[0].xp = RANK_XP[1];
    c.roster[1].xp = RANK_XP[1];
    c = ok(chooseClass(c, a.id, 'sniper')).campaign;
    c = ok(chooseClass(c, b.id, 'support')).campaign;
    expect(c.roster[0].targetPriority).toBe('dangerous');
    expect(c.roster[1].targetPriority).toBe('cluster');
    expect(toDeployed(c.roster[1]).targetPriority).toBe('cluster');
  });

  it('병과가 정해질 때 총을 맞춘다: 신병 기본 총은 새 병과 기본 총, 못 쓰는 제작 총은 재고로', () => {
    let c = rich(newCampaign(4));
    c = ok(craft(c, 'gun_carbine_conventional')).campaign;
    c = ok(equip(c, c.roster[0].id, 'weapon', 'gun_carbine_conventional')).campaign;
    const s = c.roster[0];
    adoptClassGun(c, s, 'heavy');
    expect(s.loadout).toMatchObject({ gun: 'hmg', weaponTier: 'conventional' });
    expect(c.inventory.gun_carbine_conventional).toBe(1);
    const t = c.roster[1];
    adoptClassGun(c, t, 'assault');
    expect(t.loadout.gun).toBe('pumpShotgun');
  });

  it('방어구: 연구 후 제작·장착, 기본 방탄복으로 되돌리면 재고 반환', () => {
    let c = withResearch(rich(newCampaign(2)), 'analysis:alloy');
    const id = c.roster[0].id;
    c = ok(craft(c, 'armor_reinforced', 2)).campaign;
    expect(c.inventory.armor_reinforced).toBe(2);
    c = ok(equip(c, id, 'armor', 'armor_reinforced')).campaign;
    expect(c.inventory.armor_reinforced).toBe(1);
    c = ok(equip(c, id, 'armor', null)).campaign;
    expect(c.roster[0].loadout.armor).toBe('armor_basic');
    expect(c.inventory.armor_reinforced).toBe(2);
  });
});

describe('정비소·연구실·훈련 시설', () => {
  it('제작은 자원을 수량만큼 쓴다', () => {
    const c = newCampaign(2);
    c.materials = { sample: 25, alloy: 0, core: 0 };
    expect(err(craft(c, 'medkit', 2))).toBe('not_enough_materials');
    const r = ok(craft(c, 'grenade', 2));
    expect(r.campaign.materials.sample).toBe(5);
    expect(r.campaign.inventory.grenade).toBe(4);
    expect(err(craft(c, 'armor_basic'))).toBe('unknown_item');
    expect(craftableItems(c).map((i) => i.id)).not.toContain('weapon_laser');
    expect(craftableItems(c).map((i) => i.id)).toContain('scope'); // 조준경은 처음부터 (05)
  });

  it('병과 전용 장비는 그 병과만 장착한다', () => {
    let c = withResearch(rich(newCampaign(2)), 'autopsy:breaker');
    c = ok(craft(c, 'impact_plate', 2)).campaign;
    const [a, b] = c.roster;
    a.classId = 'assault';
    b.classId = 'sniper';
    expect(err(equip(c, b.id, 'item', 'impact_plate'))).toBe('class_restricted');
    expect(ok(equip(c, a.id, 'item', 'impact_plate')).campaign.roster[0].loadout.items).toEqual(['impact_plate']);
  });

  it('분대 확장 4 → 5 → 6: 자원 + 장교 조건 (소위, 대위)', () => {
    let c = rich(newCampaign(2));
    c.roster[0].rank = 4;
    expect(err(upgradeSquadSize(c))).toBe('no_facility'); // 장교 훈련 시설이 먼저
    c = withFacilities(c, 'officer-school');
    c.roster[0].rank = 3;
    expect(err(upgradeSquadSize(c))).toBe('rank_requirement');
    c.roster[0].rank = 4;
    const poor = structuredClone(c);
    poor.materials = { sample: 0, alloy: 0, core: 0 };
    expect(err(upgradeSquadSize(poor))).toBe('not_enough_materials');
    c = ok(upgradeSquadSize(c)).campaign;
    expect(c.squadSize).toBe(5);
    expect(err(upgradeSquadSize(c))).toBe('rank_requirement'); // II 는 대위
    c.roster[0].rank = 6;
    const r = ok(upgradeSquadSize(c));
    expect(r.size).toBe(6);
    expect(err(upgradeSquadSize(r.campaign))).toBe('squad_size_max');
  });
});

describe('장교: 분대장·훈련 과제', () => {
  it('분대장은 가장 높은 장교, 장교가 없으면 null', () => {
    const c = newCampaign(2);
    const [a, b, d] = c.roster;
    a.rank = 3;
    expect(squadLeader([a, b, d])).toBeNull(); // 병장은 장교가 아니다
    b.rank = 4;
    d.rank = 6;
    expect(squadLeader([a, b, d])?.id).toBe(d.id);
    b.rank = 6;
    expect(squadLeader([a, b, d])?.id).toBe(b.id); // 같은 계급이면 앞 순서
  });

  it('훈련 과제: 장교 계급 조건, 자원, 한 번만', () => {
    let c = rich(newCampaign(2));
    c.roster[0].rank = 4;
    expect(listTraining(c).every((t) => t.state === 'locked')).toBe(true); // 시설 없음
    expect(err(purchaseTraining(c, 'training_field_rehab'))).toBe('no_facility');
    c = withFacilities(c, 'officer-school');
    c.roster[0].rank = 3;
    expect(listTraining(c).every((t) => t.state === 'locked')).toBe(true);
    expect(err(purchaseTraining(c, 'training_field_rehab'))).toBe('rank_requirement');
    c.roster[0].rank = 4;
    expect(err(purchaseTraining({ ...c, materials: { sample: 0, alloy: 0, core: 0 } }, 'training_field_rehab'))).toBe('not_enough_materials');
    c = ok(purchaseTraining(c, 'training_field_rehab')).campaign;
    expect(c.training).toEqual(['training_field_rehab']);
    expect(listTraining(c).find((t) => t.def.id === 'training_field_rehab')?.state).toBe('done');
    expect(listTraining(c).find((t) => t.def.id === 'training_after_action')?.state).toBe('locked'); // 중위 필요
    expect(err(purchaseTraining(c, 'training_field_rehab'))).toBe('training_done');
    expect(err(purchaseTraining(c, 'nope'))).toBe('unknown_item');
  });

  it('선발 입대 과정: 새 신병이 일병 진급 대기로 입대해 바로 병과를 고른다', () => {
    let c = withFacilities(rich(newCampaign(2)), 'officer-school');
    c.roster[0].rank = 4;
    c = ok(purchaseTraining(c, 'training_veteran_intake')).campaign;
    const r = ok(recruit(c));
    expect(classChoicePending(r.soldier)).toBe(true);
    const s = ok(chooseClass(r.campaign, r.soldier.id, 'support')).campaign.roster.find((x) => x.id === r.soldier.id)!;
    expect(s).toMatchObject({ rank: 1, classId: 'support' });
    expect(s.abilities).toEqual(['support_medic_kit', 'support_field_command']);
  });
});

describe('실효 능력치', () => {
  it('방어구·소형 장비 효과를 더한다 (조준 상한 100)', () => {
    let c = withResearch(rich(newCampaign(2)), 'armor:alloy');
    const id = c.roster[0].id;
    c = ok(craft(c, 'armor_alloy')).campaign;
    c = ok(craft(c, 'scope')).campaign;
    c = ok(equip(c, id, 'armor', 'armor_alloy')).campaign;
    c = ok(equip(c, id, 'item', 'scope')).campaign;
    const s = c.roster[0];
    expect(effectiveStats(s)).toEqual({
      aim: Math.min(STAT_CAP.aim, s.aim + 10),
      maxHp: s.maxHp + 40,
      mobility: s.mobility - 10,
      will: s.will,
      defense: s.defense + 20,
    });
    // 런에 넘기는 값은 기본 능력치 (시뮬레이션이 장비 효과를 더한다)
    expect(toDeployed(s).maxHp).toBe(s.maxHp);
  });
});

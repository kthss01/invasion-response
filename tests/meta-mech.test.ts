// 기갑병의 기지 규칙 (강화 병사 09 4절): 개조 조건과 잃는 것, 슈트·기관포 올리기, 슈트를 잃은 뒤, 저장 왕복
import { describe, expect, it } from 'vitest';
import { TIER_UNLOCK } from '../src/content/guns';
import { MECH_CANNON_COST, MECH_CONVERT, MECH_SEATS, MECH_SUIT_COST } from '../src/content/mech';
import { findResearch, RESEARCH } from '../src/content/research';
import { buildSuit, canDeploy, chooseMission, convertToMech, equip, mechConvertInfo, mechWorkshop, newCampaign, parseSave, passDays, serializeSave, squadSeats, toDeployed, upgradeCannon } from '../src/meta';
import type { CampaignState } from '../src/meta';
import { mechBayView } from '../src/presentation/base/mechView';
import { err, ok, withFacilities } from './meta-helpers';

/** 기갑 연구실과 재료가 있고, 첫 대원이 조준경을 낀 상병 돌격병인 캠페인 */
function lab(): CampaignState {
  const c = withFacilities(newCampaign(11), 'mech-lab');
  c.materials.sample = 400;
  c.materials.alloy = 400;
  c.materials.core = 20;
  c.stores.gel = 200;
  Object.assign(c.roster[0], { classId: 'assault', rank: 2, abilities: ['assault_breach_fire'], enhance: { genes: { legs: 'spring_legs' }, psi: { gifted: true, tests: 1, level: 1, xp: 3, picks: [] } } });
  c.roster[0].loadout = { weaponTier: 'conventional', gun: 'assaultRifle', armor: 'armor_basic', items: ['scope'] };
  return c;
}
const id = (c: CampaignState): string => c.roster[0].id;
const rec = (c: CampaignState) => c.roster[0].enhance!.mech!;
/** 개조가 끝난 캠페인 */
function converted(pick = 'mech_flamer'): CampaignState {
  const c = lab();
  return ok(passDays(ok(convertToMech(c, id(c), pick)).campaign, MECH_CONVERT.days)).campaign;
}
const unlock = (c: CampaignState, ...keys: string[]): CampaignState => {
  for (const k of keys) c.research.done.push(RESEARCH.find((r) => (r.unlocks as readonly string[]).includes(k))!.id);
  return c;
};

describe('기갑병 개조', () => {
  it('확인 전에 잃는 것을 알려 주고, 사흘 뒤 기갑병이 된다. 낀 장비는 창고로 돌아간다', () => {
    const c = lab();
    const info = mechConvertInfo(c, id(c))!;
    expect(info.block).toBeNull();
    expect(info.loss).toEqual({ abilities: ['assault_breach_fire'], genes: ['spring_legs'], psi: true });
    const scopes = c.inventory.scope ?? 0;
    let r = ok(convertToMech(c, id(c), 'mech_flamer')).campaign;
    expect(c.roster[0].status).toBe('ready'); // 원본은 그대로
    expect(r.stores.gel).toBe(200 - MECH_SUIT_COST[1].cost.gel!);
    expect(r.inventory.scope).toBe(scopes + 1);
    expect(r.roster[0].status).toBe('enhancing');
    expect(err(equip(r, id(r), 'item', 'scope'))).toBe('mech_gear'); // 개조 중에 끼운 장비가 묶이지 않게
    r = ok(passDays(r, MECH_CONVERT.days - 1)).campaign;
    expect(r.roster[0].enhance?.mech).toBeUndefined();
    r = ok(passDays(r, 1)).campaign;
    expect(r.roster[0].enhance).toEqual({ mech: { suit: 1, picks: ['mech_flamer'], weaponTier: 'conventional' } });
    expect(r.roster[0].abilities).toEqual(['assault_breach_fire']); // 기록은 남고 쓰지 않는다
    expect(toDeployed(r.roster[0])).toMatchObject({ mech: { suit: 1, picks: ['mech_flamer'] }, abilities: [], rank: 2 });
    expect(mechConvertInfo(r, id(r))).toBeNull();
    expect(err(convertToMech(r, id(r), 'mech_flamer'))).toBe('mech_already');
  });

  it('시설, 계급, 재료가 모자라거나 능력을 잘못 고르면 시작하지 않는다', () => {
    const c = lab();
    expect(err(convertToMech(c, id(c), 'mech_mines'))).toBe('invalid_ability');
    expect(err(convertToMech({ ...c, stores: {} }, id(c), 'mech_flamer'))).toBe('not_enough_materials');
    const rookie = structuredClone(c);
    Object.assign(rookie.roster[0], { classId: 'rookie', rank: 0 });
    expect(mechConvertInfo(rookie, id(c))!.block).toBe('rank_requirement');
    const bare = newCampaign(11);
    expect(mechConvertInfo(bare, id(bare))!.block).toBe('no_facility');
  });
});

describe('정비소의 기갑 작업', () => {
  it('슈트는 한 단계씩 올리고, 단계마다 능력을 고른다. 연구가 먼저다', () => {
    let c = converted();
    expect(mechWorkshop(c, id(c))!.suit).toMatchObject({ tier: 2, rebuild: false, needs: 'craft:armor_alloy', block: 'locked' });
    c = unlock(c, 'craft:armor_alloy', 'craft:armor_top');
    expect(err(buildSuit(c, id(c)))).toBe('invalid_ability');
    c = ok(buildSuit(c, id(c), 'mech_repair_mist')).campaign;
    c = ok(buildSuit(c, id(c), 'mech_shock')).campaign;
    expect(rec(c)).toEqual({ suit: 3, picks: ['mech_flamer', 'mech_repair_mist', 'mech_shock'], weaponTier: 'conventional' });
    expect(err(buildSuit(c, id(c), 'mech_shock'))).toBe('mech_max');
  });

  it('슈트를 잃으면 출격할 수 없고, 절반 재료로 같은 단계와 능력을 되찾는다', () => {
    let c = unlock(converted(), 'craft:armor_alloy');
    c = ok(buildSuit(c, id(c), 'mech_grenade')).campaign;
    rec(c).suit = 0;
    expect(canDeploy(c.roster[0])).toBe(false);
    expect(err(chooseMission(c, c.missions[0].id, [id(c)]))).toBe('soldier_unavailable');
    const gel = c.stores.gel;
    c = ok(buildSuit(c, id(c))).campaign;
    expect(rec(c)).toMatchObject({ suit: 2, picks: ['mech_flamer', 'mech_grenade'] });
    expect(gel - c.stores.gel).toBe(Math.ceil(MECH_SUIT_COST[2].cost.gel! / 2));
    expect(canDeploy(c.roster[0])).toBe(true);
  });

  it('기관포는 무기 연구를 따라 오르고 출격 데이터에 들어간다', () => {
    let c = converted();
    expect(err(upgradeCannon(c, id(c)))).toBe('locked');
    c = ok(upgradeCannon(unlock(c, 'craft:weapon_laser', 'craft:weapon_pulse'), id(c))).campaign;
    expect(toDeployed(c.roster[0]).loadout.weaponTier).toBe('laser');
    c = ok(upgradeCannon(c, id(c))).campaign;
    expect(err(upgradeCannon(c, id(c)))).toBe('mech_max');
    expect(err(upgradeCannon(c, c.roster[1].id))).toBe('not_mech');
  });

  it('병과 장비는 낄 수 없고, 저장하고 열어도 그대로다', () => {
    const c = converted();
    expect(err(equip(c, id(c), 'item', 'scope'))).toBe('mech_gear');
    const r = parseSave(serializeSave(c, '2026-12-24T00:00:00.000Z'));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.campaign.roster[0]).toEqual(c.roster[0]);
  });

  it('수송기 자리는 MECH_SEATS 를 따르고, 조건 연구가 실제로 있다', () => {
    const c = converted();
    expect(squadSeats(c.roster.slice(0, 3))).toBe(2 + MECH_SEATS);
    expect([MECH_CANNON_COST.laser.unlock, MECH_CANNON_COST.pulse.unlock]).toEqual([TIER_UNLOCK.laser, TIER_UNLOCK.pulse]);
    expect(findResearch('analysis:mech-frame')!.unlocks).toContain('facility:mech-lab');
    for (const k of ['craft:armor_alloy', 'craft:armor_top', 'craft:weapon_laser', 'craft:weapon_pulse']) expect(RESEARCH.some((r) => (r.unlocks as readonly string[]).includes(k)), k).toBe(true);
  });
});

describe('기갑 화면 데이터 (mechView)', () => {
  it('개조 칸은 잃는 것과 막힌 이유를, 작업대는 다음 단계와 모자란 연구를 알려 준다', () => {
    const c = lab();
    const cand = mechBayView(c).candidates[id(c)];
    expect(cand.block).toBeNull();
    expect(cand.losses).toHaveLength(4); // 병과 능력, 장비, 유전자, 감응
    expect(cand.options.map((o) => o.id)).toEqual(['mech_charge_punch', 'mech_flamer']);
    expect(mechBayView({ ...c, stores: { gel: 5 } }).candidates[id(c)].block).toBe('재료 부족: 공생 겔 10');
    const m = converted();
    const u = mechBayView(m).units[0];
    expect(u).toMatchObject({ suit: 1, cannon: '재래식 회전식 기관포', nextCannon: { name: '레이저 회전식 기관포' } });
    expect(u.nextSuit!.block).toMatch(/^연구 필요: /);
    rec(m).suit = 0;
    expect(mechBayView(m).units[0]).toMatchObject({ suitName: '슈트 없음', nextSuit: { rebuild: true, block: null } });
    expect(mechBayView(newCampaign(11)).open).toBe(false); // 연구 전에는 화면에 나오지 않는다
  });
});

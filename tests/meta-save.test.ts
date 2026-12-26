// 캠페인 저장: 직렬화 왕복, 손상·미래 버전·마이그레이션, 알 수 없는 ID 격리, 저장소 어댑터 예외 처리.
import { describe, expect, it } from 'vitest';
import {
  BACKUP_KEY,
  MIGRATIONS,
  SAVE_KEY,
  SCHEMA_VERSION,
  applyMissionReport,
  chooseMission,
  createCampaignSavePort,
  equip,
  load,
  newCampaign,
  parseSave,
  save,
  serializeSave,
  type CampaignState,
  type StorageLike,
} from '../src/meta';
import { ok } from './meta-helpers';
import { V11_ABILITY_MAP } from '../src/meta/save';
import { chooseAbility, pendingAbilityRanks } from '../src/meta/promotion';
import { findAbility } from '../src/content/classes';
import { legacyBaseLayout } from '../src/meta/base';
import { facilityEffects } from '../src/meta/facilities';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  failSet: Error | null = null;
  failGet: Error | null = null;
  getItem(key: string): string | null {
    if (this.failGet) throw this.failGet;
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw this.failSet;
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const NOW = '2026-12-18T00:00:00.000Z';

function playedCampaign(): CampaignState {
  let c = newCampaign(2026);
  c = ok(equip(c, c.roster[0].id, 'item', 'medkit')).campaign;
  const story = c.missions.find((m) => m.story)!;
  c = ok(chooseMission(c, story.id, c.roster.slice(0, 4).map((s) => s.id))).campaign;
  const ids = c.activeMission!.squadIds;
  c = ok(applyMissionReport(c, {
    missionId: story.id,
    outcome: 'success',
    soldiers: ids.map((id, i) => ({ id, outcome: i === 3 ? 'kia' : i === 2 ? 'wounded' : 'ok', kills: 30, damageTaken: 80, downedCount: i === 2 ? 1 : 0, shotsFired: 90, shotsHit: 50 })),
    materialsGained: { alloy: 3 },
    timeSec: 280,
  })).campaign;
  return c;
}

function fileOf(c: CampaignState): Record<string, unknown> {
  return JSON.parse(serializeSave(c, NOW)) as Record<string, unknown>;
}

describe('저장 형식', () => {
  it('왕복: 저장한 캠페인을 그대로 불러온다', () => {
    const c = playedCampaign();
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign).toEqual(c);
    expect(r.updatedAt).toBe(NOW);
    expect(r.migratedFrom).toBeNull();
    expect(r.repaired).toEqual([]);
  });

  it('출격 중 상태도 저장된다', () => {
    let c = newCampaign(3);
    c = ok(chooseMission(c, c.missions[0].id, [c.roster[0].id])).campaign;
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status === 'success' && r.campaign.activeMission).toEqual(c.activeMission);
  });

  it('저장 크기가 64KiB 이하 (명단 20명·기록 100개 가정)', () => {
    const c = newCampaign(9, { rosterSize: 20 });
    for (let i = 0; i < 100; i++) c.log.push({ missionNumber: i, missionId: `op_${i}`, title: '고요한 서리 작전', story: false, outcome: 'success', kia: 0 });
    for (let i = 0; i < 40; i++) c.memorial.push({ id: `s${100 + i}`, name: '김민준', nickname: '천둥', classId: 'heavy', rank: 5, officer: true, kills: 500, missions: 9, missionId: 'op_1', missionTitle: '고요한 서리 작전', missionNumber: 9 });
    expect(serializeSave(c, NOW).length).toBeLessThan(64 * 1024);
  });

  it('없음 / 손상(JSON·구조) / 미래 버전', () => {
    expect(parseSave(null).status).toBe('missing');
    expect(parseSave('{not json').status).toBe('invalid');
    expect(parseSave('[]').status).toBe('invalid');
    expect(parseSave('{}').status).toBe('invalid');
    const f = fileOf(newCampaign(1));
    expect(parseSave(JSON.stringify({ ...f, campaign: { ...(f.campaign as object), roster: 'x' } })).status).toBe('invalid');
    expect(parseSave(JSON.stringify({ ...f, campaign: { ...(f.campaign as object), squadSize: 9 } })).status).toBe('invalid');
    const future = parseSave(JSON.stringify({ ...f, schemaVersion: SCHEMA_VERSION + 1 }));
    expect(future).toEqual({ status: 'futureVersion', schemaVersion: SCHEMA_VERSION + 1 });
  });

  it('대원 ID 중복, 출격 분대가 명단에 없음 → 손상', () => {
    const c = newCampaign(1);
    const dup = structuredClone(c);
    dup.roster[1].id = dup.roster[0].id;
    expect(parseSave(serializeSave(dup, NOW)).status).toBe('invalid');
    const ghost = structuredClone(c);
    ghost.activeMission = { offer: c.missions[0], squadIds: ['ghost'] };
    expect(parseSave(serializeSave(ghost, NOW)).status).toBe('invalid');
  });

  /** 현재 캠페인을 저장 형식 2 모양으로 되돌린다 (연구 확장 이전) */
  function asV2(c: CampaignState): Record<string, unknown> {
    const f = fileOf(c);
    const camp = { ...(f.campaign as Record<string, unknown>) };
    delete camp.stores;
    delete camp.day;
    delete camp.hour;
    delete camp.staffing;
    delete camp.base;
    delete camp.foundry;
    delete camp.contacts;
    delete camp.interceptorMemorial;
    delete camp.ufosShotDown;
    delete camp.strategy;
    camp.interceptors = [];
    camp.research = { completed: [], active: null };
    camp.roster = (camp.roster as { loadout: Record<string, unknown> }[]).map((s) => {
      const loadout = { ...s.loadout };
      delete loadout.gun;
      delete loadout.fireMode;
      const rest: Record<string, unknown> = { ...s };
      delete rest.targetPriority;
      return { ...rest, loadout };
    });
    return { ...f, schemaVersion: 2, campaign: camp };
  }

  it('마이그레이션 1 → … → 15: 훈련 과제·요격기 명단, 연구 확장 필드, 기지, 개량 공방, 요격기·접촉, 전략층, 총기, 사격 방식·표적 우선순위, 병과 대표 무기, 능력 두 갈래, 캠페인 시각, 요격기 파일럿, 미사일 칸, 구조 후보를 차례로 반영한다', () => {
    const c = newCampaign(5);
    const v2 = asV2(c);
    const v1: Record<string, unknown> = { ...v2, schemaVersion: 1, campaign: { ...(v2.campaign as object) } };
    const camp = v1.campaign as Record<string, unknown>;
    delete camp.training;
    delete camp.interceptors;
    const r = parseSave(JSON.stringify(v1));
    expect(r.status).toBe('success');
    if (r.status === 'success') {
      expect(r.migratedFrom).toBe(1);
      // 6 → 7 은 새 전략층 상태로 시작한다 (납치 묶음 일련번호만 새 캠페인과 다르다)
      expect(r.campaign).toEqual({ ...c, strategy: { ...c.strategy, abductionSerial: 1 } });
    }
    expect(SCHEMA_VERSION).toBe(19);
  });

  it('마이그레이션 13 → 14 (결정 56): 주무장 칸의 유도 미사일은 미사일 칸으로, 다른 무장은 그대로 두고 기본 미사일을 더한다. 내구·모듈·전적은 유지', () => {
    const c = newCampaign(5);
    const old = JSON.parse(serializeSave(c, NOW));
    const [a, b] = old.campaign.interceptors;
    delete a.missilePart;
    delete b.missilePart;
    Object.assign(a, { weaponPart: 'air-missile', moduleParts: ['mod-dodge'], hull: 41, kills: 3, sorties: 5, status: 'repairing', repairDays: 4 });
    Object.assign(b, { weaponPart: 'air-laser', moduleParts: ['mod-plating'], kills: 2 });
    const r = parseSave(JSON.stringify({ ...old, schemaVersion: 13 }));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.migratedFrom).toBe(13);
    expect(r.campaign.interceptors).toEqual([
      { ...a, weaponPart: 'air-cannon', missilePart: 'air-missile' },
      { ...b, weaponPart: 'air-laser', missilePart: 'air-missile' },
    ]);
    // 비운 미사일 칸은 저장·불러오기 뒤에도 비어 있다
    const empty = structuredClone(r.campaign);
    empty.interceptors[0].missilePart = null;
    const again = parseSave(serializeSave(empty, NOW));
    expect(again.status === 'success' && again.campaign.interceptors[0].missilePart).toBeNull();
  });

  it('마이그레이션 7 → 8 (결정 35): 대원은 병과 기본 총(기관총 → 경기관총), 단계 재고는 제작 비용을 재료로 돌려준다', () => {
    const c = newCampaign(6);
    c.roster[0].classId = 'heavy';
    c.roster[0].rank = 1;
    c.roster[0].loadout.weaponTier = 'laser';
    c.roster[1].classId = 'sniper';
    c.roster[1].rank = 1;
    const f = fileOf(c);
    const camp = f.campaign as Record<string, unknown>;
    camp.roster = (camp.roster as { loadout: Record<string, unknown> }[]).map((s) => {
      const loadout = { ...s.loadout };
      delete loadout.gun;
      delete loadout.fireMode;
      const rest: Record<string, unknown> = { ...s };
      delete rest.targetPriority;
      return { ...rest, loadout };
    });
    camp.inventory = { ...(camp.inventory as object), weapon_laser: 2, weapon_pulse: 1 };
    const r = parseSave(JSON.stringify({ ...f, schemaVersion: 7 }));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.migratedFrom).toBe(7);
    // 기관총은 경기관총이 되었다가(7 → 8) 9 → 10 에서 같은 단계 중기관총이 된다 (결정 43)
    expect(r.campaign.roster[0].loadout).toMatchObject({ gun: 'hmg', weaponTier: 'laser' });
    expect(r.campaign.roster[1].loadout.gun).toBe('sniperRifle');
    expect(r.campaign.roster[2].loadout.gun).toBe('assaultRifle');
    expect(r.campaign.inventory.weapon_laser).toBeUndefined();
    expect(r.campaign.quarantine).toEqual({});
    expect(r.campaign.materials).toEqual({
      sample: c.materials.sample + 20,
      alloy: c.materials.alloy + 20 + 20,
      core: c.materials.core + 1,
    });
  });

  it('마이그레이션 8 → 9 (결정 38·39): 사격 방식은 총 기본 방식, 표적 우선순위는 병과 기본값', () => {
    const c = newCampaign(6);
    Object.assign(c.roster[0], { classId: 'sniper', rank: 1 });
    c.roster[0].loadout.gun = 'dmr';
    Object.assign(c.roster[1], { classId: 'heavy', rank: 1 });
    c.roster[1].loadout.gun = 'lmg';
    const f = fileOf(c);
    const camp = f.campaign as { roster: Record<string, unknown>[] };
    for (const s of camp.roster) {
      delete s.targetPriority;
      delete (s.loadout as Record<string, unknown>).fireMode;
    }
    const r = parseSave(JSON.stringify({ ...f, schemaVersion: 8 }));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.roster[0]).toMatchObject({ targetPriority: 'dangerous', loadout: { gun: 'dmr' } });
    expect(r.campaign.roster[1]).toMatchObject({ targetPriority: 'tough', loadout: { gun: 'hmg' } });
    expect(r.campaign.roster[2]).toMatchObject({ targetPriority: 'nearest', loadout: { gun: 'assaultRifle' } });
    // 사격 방식은 결정 81로 없앴다: 마이그레이션이 채운 값도 불러오며 버린다
    for (const s of r.campaign.roster) expect('fireMode' in s.loadout).toBe(false);
    expect(r.repaired).toEqual([]);
  });

  it('마이그레이션 9 → 10 (결정 43·45): 돌격병 소총 → 펌프 산탄총(소총은 창고로), 경기관총 → 같은 단계 중기관총, 의무병 능력 다시 고르기', () => {
    const c = newCampaign(6);
    const [a, b, h, m] = c.roster;
    Object.assign(a, { classId: 'assault', rank: 1, abilities: ['assault_close_quarters'] });
    a.loadout = { ...a.loadout, gun: 'battleRifle', weaponTier: 'laser', ...{ fireMode: 'single' } }; // 옛 저장의 사격 방식 (결정 81로 버린다)
    Object.assign(b, { classId: 'assault', rank: 1, abilities: ['assault_close_quarters'] });
    b.loadout = { ...b.loadout, gun: 'assaultRifle', weaponTier: 'conventional', ...{ fireMode: 'auto' } };
    Object.assign(h, { classId: 'heavy', rank: 1, abilities: ['heavy_rocket_launcher'] });
    h.loadout = { ...h.loadout, gun: 'lmg', weaponTier: 'pulse', ...{ fireMode: 'shortBurst' } };
    Object.assign(m, { classId: 'support', rank: 3, abilities: ['support_medic_kit', 'support_long_smoke', 'support_stabilize_reach'] });
    m.loadout = { ...m.loadout, gun: 'assaultRifle' };
    c.inventory = { ...c.inventory, gun_hmg_conventional: 2, gun_battle_rifle_conventional: 1 };
    const r = parseSave(JSON.stringify({ ...fileOf(c), schemaVersion: 9 }));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    const [ra, rb, rh, rm] = r.campaign.roster;
    expect(ra.loadout).toMatchObject({ gun: 'pumpShotgun', weaponTier: 'conventional' });
    expect(rb.loadout).toMatchObject({ gun: 'pumpShotgun', weaponTier: 'conventional' });
    expect(rh.loadout).toMatchObject({ gun: 'hmg', weaponTier: 'pulse' });
    for (const s of [ra, rb, rh]) expect('fireMode' in s.loadout).toBe(false);
    // 의무병: 선택 능력을 비운다 → 2·3계급을 다시 고른다. 총은 새 병과 표에 맞춰 카빈이 된다 (18 → 19)
    expect(rm.abilities).toEqual(['support_medic_kit']);
    expect(rm.loadout).toMatchObject({ gun: 'carbine', weaponTier: 'conventional' });
    expect(r.campaign.inventory).toMatchObject({ gun_battle_rifle_laser: 1, gun_battle_rifle_conventional: 1 });
    expect(r.campaign.inventory.gun_hmg_conventional).toBeUndefined();
    expect(r.campaign.materials.sample).toBe(c.materials.sample + 16);
    expect(r.campaign.quarantine).toEqual({});
  });

  it('마이그레이션 10 → 11 (결정 54): 바뀐 능력은 새 능력으로 옮기고, 짝이 없는 능력은 격리해 다시 고르게 한다. 이어서 18 → 19 가 일곱 병과의 표에 맞춘다', () => {
    const c = newCampaign(7);
    const [a, h, sn, x] = c.roster;
    Object.assign(a, { classId: 'assault', rank: 5, abilities: ['assault_close_quarters', 'assault_breach_fire', 'assault_tough', 'assault_buckshot', 'assault_plating'] });
    Object.assign(h, { classId: 'heavy', rank: 5, abilities: ['heavy_rocket_launcher', 'heavy_long_burst', 'heavy_extra_rocket', 'heavy_ammo_belt', 'heavy_bulwark'] });
    Object.assign(sn, { classId: 'sniper', rank: 5, abilities: ['sniper_marksman', 'sniper_swift_reload', 'sniper_far_sight', 'sniper_twin_shot', 'sniper_quick_hands'] });
    Object.assign(x, { classId: 'assault', rank: 3, abilities: ['assault_close_quarters', 'assault_breach_fire', 'assault_old_gone'] });
    const r = parseSave(JSON.stringify({ ...fileOf(c), schemaVersion: 10 }));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    const [ra, rh, rs, rx] = r.campaign.roster;
    expect(ra.abilities).toEqual(['assault_close_quarters', 'assault_grit', 'assault_buckshot', 'assault_counter']);
    expect(rh).toMatchObject({ classId: 'heavy', abilities: ['heavy_spin_up', 'heavy_suppress', 'heavy_pinning_fire'] });
    expect(rs.abilities).toEqual(['sniper_marksman', 'sniper_stagger', 'sniper_twin_shot']);
    expect([ra, rh, rs].map(pendingAbilityRanks)).toEqual([[3], [4, 5], [2, 4]]);
    // 짝이 없는 옛 능력은 격리되고 그 계급을 다시 고른다
    expect(rx.abilities).toEqual(['assault_close_quarters']);
    expect(pendingAbilityRanks(rx)).toEqual([2, 3]);
    expect(r.campaign.quarantine['ability:assault_old_gone']).toBeDefined();
    for (const from of Object.keys(V11_ABILITY_MAP)) expect(findAbility(from)).toBeUndefined();
  });

  it('마이그레이션 18 → 19 (19 문서 2.2): 로켓 갈래의 중화기병은 로켓병이 되고, 사라진 능력의 계급만 공짜로 다시 고른다', () => {
    const c = newCampaign(8);
    const [rocket, gunner, medic, pilot, tie] = c.roster;
    Object.assign(rocket, { classId: 'heavy', rank: 7, xp: 900, kills: 77, targetPriority: 'tough', abilities: ['heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_pinning_fire', 'heavy_corrode', 'heavy_shockwave', 'heavy_barrage', 'heavy_firestorm'] });
    rocket.loadout = { ...rocket.loadout, gun: 'hmg', weaponTier: 'laser' };
    rocket.enhance = { genes: { eyes: 'far_eye' } };
    Object.assign(gunner, { classId: 'heavy', rank: 4, abilities: ['heavy_rocket_launcher', 'heavy_spin_up', 'heavy_pinning_fire', 'heavy_corrode'] });
    gunner.loadout = { ...gunner.loadout, gun: 'lmg', weaponTier: 'pulse' };
    Object.assign(medic, { classId: 'support', rank: 3, abilities: ['support_medic_kit', 'support_field_command', 'support_field_care', 'support_target_share'] });
    medic.loadout = { ...medic.loadout, gun: 'battleRifle', weaponTier: 'conventional' };
    Object.assign(pilot, { classId: 'heavy', rank: 5, abilities: [], enhance: { mech: { suit: 2, picks: ['mech_flamer', 'mech_mines'] } } });
    pilot.loadout = { ...pilot.loadout, gun: 'hmg' };
    Object.assign(tie, { classId: 'heavy', rank: 1, abilities: ['heavy_rocket_launcher'] });
    tie.loadout = { ...tie.loadout, gun: 'hmg' };
    c.memorial = [{ id: 'm1', name: '옛 대원', classId: 'heavy', rank: 3, officer: false, kills: 4, missions: 2, missionId: 'x', missionTitle: '시험', missionNumber: 1 }];
    c.inventory = { ...c.inventory, gun_carbine_conventional: 2 };
    const r = parseSave(JSON.stringify({ ...fileOf(c), schemaVersion: 18 }));
    if (r.status !== 'success') return expect.fail(r.status);
    expect([r.repaired, r.campaign.quarantine]).toEqual([[], {}]);
    const [a, b, m, p, t] = r.campaign.roster;
    // 로켓 갈래 넷, 기관총 갈래 하나 → 로켓병. 계급·경험치·기록·유전자는 그대로, 총은 같은 단계의 새 기본 총
    expect(a).toMatchObject({ classId: 'rocketeer', rank: 7, xp: 900, kills: 77, enhance: { genes: { eyes: 'far_eye' } }, loadout: { gun: 'carbine', weaponTier: 'laser' } });
    expect(a.abilities).toEqual(['heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_shockwave', 'heavy_barrage', 'heavy_firestorm']);
    expect(pendingAbilityRanks(a)).toEqual([2, 4]);
    // 기관총 갈래가 더 많으면 기관총병으로 남고, 새 1계급 능력(제압 사격)을 갖는다
    expect(b).toMatchObject({ classId: 'heavy', loadout: { gun: 'lmg', weaponTier: 'pulse' } });
    expect(b.abilities).toEqual(['heavy_spin_up', 'heavy_pinning_fire']);
    expect(pendingAbilityRanks(b)).toEqual([2, 4]);
    // 의무병: 손에 들었던 전투소총은 창고로 돌아온다
    expect(m.abilities).toEqual(['support_medic_kit', 'support_field_care']);
    expect(m.loadout.gun).toBe('carbine');
    expect(r.campaign.inventory).toMatchObject({ gun_battle_rifle_conventional: 1 });
    // 재래식 카빈은 무한 지급이 되어 재고는 재료로 돌아온다
    expect(r.campaign.inventory.gun_carbine_conventional).toBeUndefined();
    expect(r.campaign.materials.sample).toBeGreaterThan(c.materials.sample);
    // 기갑병의 슈트는 그대로, 갈래를 고르기 전이면 기관총병
    expect(p).toMatchObject({ classId: 'heavy', abilities: [], enhance: { mech: { suit: 2, picks: ['mech_flamer', 'mech_mines'] } } });
    expect(t).toMatchObject({ classId: 'heavy', abilities: ['heavy_pinning_fire'] });
    expect(r.campaign.memorial[0].classId).toBe('heavy');
    // 비운 계급은 진급 대기와 같다: 바로 고를 수 있고 비용이 없다
    const picked = chooseAbility(r.campaign, a.id, 'rocketeer_guided');
    expect(picked.ok && picked.campaign.materials).toEqual(r.campaign.materials);
  });

  it('옛 저장의 사격 방식(결정 81로 없앰)은 문제없이 읽고 버린다. 모르는 표적 우선순위는 기본값으로 고친다', () => {
    const c = newCampaign(6);
    const f = fileOf(c);
    const roster = (f.campaign as { roster: Record<string, unknown>[] }).roster;
    (roster[0].loadout as Record<string, unknown>).fireMode = 'slug'; // 총에 안 맞는 옛 값
    (roster[2].loadout as Record<string, unknown>).fireMode = 'auto'; // 맞는 옛 값
    roster[1].targetPriority = 'weakest';
    const r = parseSave(JSON.stringify(f));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect('fireMode' in r.campaign.roster[0].loadout).toBe(false);
    expect('fireMode' in r.campaign.roster[2].loadout).toBe(false);
    expect(r.campaign.roster[1].targetPriority).toBe('nearest');
    expect(r.repaired).toHaveLength(1); // 버리는 사격 방식은 수리로 세지 않는다
  });

  it('병과가 쓸 수 없는 총·모르는 총은 병과 기본 총으로 고친다', () => {
    const c = newCampaign(6);
    c.roster[0].loadout.gun = 'hmg';
    const f = fileOf(c);
    ((f.campaign as { roster: { loadout: Record<string, unknown> }[] }).roster[1].loadout).gun = 'railgun';
    const r = parseSave(JSON.stringify(f));
    expect(r.status === 'success' && r.campaign.roster[0].loadout.gun).toBe('assaultRifle');
    expect(r.status === 'success' && r.campaign.roster[1].loadout.gun).toBe('assaultRifle');
    expect(r.status === 'success' && r.campaign.quarantine).toEqual({ 'gun:railgun': 1 });
  });

  it('마이그레이션 2 → 3: 단순형 연구 ID 대응, 노획 무기, 진행한 스토리의 관문, 날짜', () => {
    const c = newCampaign(5);
    const v2 = asV2(c);
    const camp = v2.campaign as Record<string, unknown>;
    camp.research = { completed: ['research_laser', 'research_optics'], active: { id: 'research_alloy_armor', progress: 1 } };
    camp.inventory = { medkit: 1, alien_weapon: 2 };
    camp.storyProgress = 2;
    camp.missionsFlown = 4;
    const r = parseSave(JSON.stringify(v2));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.migratedFrom).toBe(2);
    const m = r.campaign;
    // research_optics 는 대응이 없어 격리 (조준경은 이제 처음부터 제작 가능)
    expect(m.research.done).toEqual(['tier:laser', 'story:signal-analysis', 'story:wreck-analysis', 'autopsy:chaser', 'equipment:stun-device']);
    expect(m.quarantine['research:research_optics']).toBe(1);
    expect(m.research.active).toBe('armor:alloy');
    expect(m.research.started).toEqual({ 'armor:alloy': 15 }); // 1작전 × 3일 × 5 RP
    expect(m.inventory).toEqual({ medkit: 1 });
    expect(m.stores).toEqual({ 'weapon:warden': 2 });
    expect(m.day).toBe(12);
    expect(m.staffing).toEqual({ scientists: 5, labs: 0, labAdjacency: 0 });
    // 3 → 4: 과도기 규칙으로 있던 격리 수용실(해부 완료)을 1층 빈 칸에 놓는다
    expect(m.base.cells.filter((x) => x.facility).map((x) => `${x.floor}:${x.col}:${x.facility}`)).toEqual(['1:0:power', '1:1:power', '1:2:uplink', '1:3:lift', '1:4:containment']);
  });

  it('마이그레이션 3 → 4: 기지가 없으면 새 기지 + 이미 쓰던 시설(장교 훈련 시설·수용실·해독실·관문실)', () => {
    const c = newCampaign(6);
    const f = fileOf(c);
    const camp = f.campaign as Record<string, unknown>;
    delete camp.base;
    camp.training = ['training_field_rehab'];
    camp.research = { ...(camp.research as object), done: ['autopsy:chaser', 'story:signal-decode'] };
    delete camp.foundry;
    const r = parseSave(JSON.stringify({ ...f, schemaVersion: 3 }));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.migratedFrom).toBe(3);
    const placed = r.campaign.base.cells.filter((x) => x.facility && x.col >= 4).map((x) => x.facility);
    expect(placed).toEqual(['officer-school', 'containment', 'signal-decoder']);
    expect(r.campaign.base.cells.filter((x) => x.thermal)).toEqual(c.base.cells.filter((x) => x.thermal)); // 지열 칸은 시드 그대로
    expect(facilityEffects(r.campaign.base).powerFree).toBeGreaterThanOrEqual(0); // 모자란 전력은 발전실로 보충
  });

  it('마이그레이션 기지: 시설 4개를 놓아도 여유 전력은 0 이상 (발전실 보충)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const layout = legacyBaseLayout(seed, ['officer-school', 'containment', 'signal-decoder', 'gate-chamber']);
      expect(facilityEffects(layout).powerFree).toBeGreaterThanOrEqual(0);
      expect(layout.cells.filter((x) => x.facility && ['officer-school', 'containment', 'signal-decoder', 'gate-chamber'].includes(x.facility))).toHaveLength(4);
      expect(layout.cells.filter((x) => x.facility === 'power-thermal').every((x) => x.thermal)).toBe(true);
    }
  });

  it('기지: 알 수 없는 시설은 격리하고, 모양이 틀리면 손상', () => {
    const c = newCampaign(8);
    const f = fileOf(c);
    const base = (f.campaign as { base: { cells: { facility?: string }[] } }).base;
    base.cells[4].facility = 'old-hangar';
    base.cells[4] = { ...base.cells[4], excavated: true } as never;
    const r = parseSave(JSON.stringify(f));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.base.cells[4].facility).toBeUndefined();
    expect(r.campaign.quarantine['facility:old-hangar']).toBe(1);
    expect(r.repaired.some((x) => x.includes('old-hangar'))).toBe(true);
    const broken = fileOf(c);
    (broken.campaign as { base: { cells: unknown[] } }).base.cells.pop();
    expect(parseSave(JSON.stringify(broken)).status).toBe('invalid');
  });

  it('마이그레이션은 순서대로 이어지고, 경로가 없으면 손상', () => {
    const c = newCampaign(5);
    // 가상의 다음 형식(현재 + 1): 위협도 필드 이름이 danger 였던 현재 형식을 고친다고 가정한다. 형식 번호가 오를 때 고치지 않아도 되게 SCHEMA_VERSION 으로 센다
    const next = SCHEMA_VERSION + 1;
    const old = fileOf(c);
    const camp = old.campaign as Record<string, unknown>;
    camp.danger = camp.threat;
    delete camp.threat;
    const migrations = {
      ...MIGRATIONS,
      [SCHEMA_VERSION]: (d: Record<string, unknown>) => {
        const { danger, ...rest } = d.campaign as Record<string, unknown>;
        return { ...d, schemaVersion: next, campaign: { ...rest, threat: danger } };
      },
    };
    const r = parseSave(JSON.stringify(old), migrations, next);
    expect(r.status === 'success' && r.campaign).toEqual(c);
    // 형식 2에서 다음 형식까지 차례로 거친다
    const v2 = asV2(c);
    const c2 = v2.campaign as Record<string, unknown>;
    c2.danger = c2.threat;
    delete c2.threat;
    const r2 = parseSave(JSON.stringify(v2), migrations, next);
    expect(r2.status === 'success' && r2.migratedFrom).toBe(2);
    expect(parseSave(JSON.stringify(old), MIGRATIONS, next).status).toBe('invalid'); // 현재 → 다음 경로 없음
    expect(parseSave(JSON.stringify(old)).status).toBe('invalid'); // 마이그레이션 없이 현재 검증에 걸림
    expect(parseSave(JSON.stringify({ ...old, schemaVersion: 0 })).status).toBe('invalid');
  });

  it('연구 진행 상태와 연구 재료도 왕복하고, 알 수 없는 키는 격리한다', () => {
    const c = newCampaign(7);
    c.research = { active: 'tier:laser', queue: ['analysis:core', 'research_gone'], started: { 'tier:laser': 12.5, 'analysis:alloy': 3 }, done: ['analysis:fragments'], credits: ['laser', 'psi' as never] };
    c.stores = { fragment: 4, 'specimen:chaser': 1, 'captive:warden': 1, 'weapon:warden': 1, 'artifact:comm-device': 1, 'specimen:origin': 1, 'captive:chaser': 1, 'specimen:ghost': 2 };
    c.day = 21;
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.research).toEqual({ active: 'tier:laser', queue: ['analysis:core'], started: { 'tier:laser': 12.5, 'analysis:alloy': 3 }, done: ['analysis:fragments'], credits: ['laser'] });
    expect(r.campaign.stores).toEqual({ fragment: 4, 'specimen:chaser': 1, 'captive:warden': 1, 'weapon:warden': 1, 'artifact:comm-device': 1 });
    expect(r.campaign.quarantine).toEqual({
      'research:research_gone': 1,
      'credit:psi': 1,
      'store:specimen:origin': 1, // 근원체는 유해가 없다
      'store:captive:chaser': 1, // 잿빛 척후체는 생포할 수 없다
      'store:specimen:ghost': 2,
    });
    expect(r.campaign.day).toBe(21);
  });

  it('요격기 명단과 훈련 과제도 저장·검증된다', () => {
    const c = newCampaign(8);
    c.training = ['training_field_rehab', 'training_removed'];
    c.interceptors = [{ id: 'i1', name: '매-1', hullType: 'hull_basic', hull: 80, hullMax: 100, speed: 300, agility: 50, weaponPart: 'part_cannon', moduleParts: [], kills: 2, sorties: 3, status: 'repairing', repairDays: 2 }];
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.interceptors).toEqual(c.interceptors);
    expect(r.campaign.training).toEqual(['training_field_rehab']);
    expect(r.campaign.quarantine['training:training_removed']).toBe(1);
    const bad = structuredClone(c);
    (bad.interceptors[0] as { status: string }).status = 'flying';
    expect(parseSave(serializeSave(bad, NOW)).status).toBe('invalid');
  });

  it('알 수 없는 장비·연구·능력 ID 는 지우지 않고 격리한다', () => {
    const c = newCampaign(6);
    c.inventory.old_gun = 2;
    c.roster[0].loadout.armor = 'armor_legacy';
    c.roster[0].loadout.items = ['ancient_charm'];
    c.roster[1].abilities = ['removed_ability'];
    c.research.done = ['tier:laser', 'research_gone'];
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.inventory.old_gun).toBeUndefined();
    expect(r.campaign.roster[0].loadout).toEqual({ weaponTier: 'conventional', gun: 'assaultRifle', armor: 'armor_basic', items: [] });
    expect(r.campaign.roster[1].abilities).toEqual([]);
    expect(r.campaign.research.done).toEqual(['tier:laser']);
    expect(r.campaign.quarantine).toEqual({
      'item:old_gun': 2,
      'item:armor_legacy': 1,
      'item:ancient_charm': 1,
      'ability:removed_ability': 1,
      'research:research_gone': 1,
    });
    expect(r.repaired).toHaveLength(5);
    // 격리 내용도 저장·왕복된다
    const again = parseSave(serializeSave(r.campaign, NOW));
    expect(again.status === 'success' && again.campaign.quarantine).toEqual(r.campaign.quarantine);
  });
});

describe('저장소 어댑터', () => {
  it('저장 → 불러오기, 키 접두어', () => {
    const mem = new MemoryStorage();
    const port = createCampaignSavePort({ storage: () => mem, now: () => NOW });
    expect(load(port).status).toBe('missing');
    const c = playedCampaign();
    const res = save(c, port);
    expect(res.ok).toBe(true);
    expect([...mem.data.keys()]).toEqual([SAVE_KEY]);
    expect(SAVE_KEY.startsWith('survivors-lab:save')).toBe(true);
    const r = load(port);
    expect(r.status === 'success' && r.campaign).toEqual(c);
  });

  it('저장소를 쓸 수 없음 / 읽기 예외 / 용량 초과 → 결과로 알리고 던지지 않는다', () => {
    const blocked = createCampaignSavePort({ storage: () => { throw new Error('SecurityError'); } });
    expect(blocked.load().status).toBe('unavailable');
    expect(blocked.save(newCampaign(1))).toMatchObject({ ok: false, reason: 'unavailable' });

    const mem = new MemoryStorage();
    const port = createCampaignSavePort({ storage: () => mem, now: () => NOW });
    mem.failGet = new Error('denied');
    expect(port.load().status).toBe('unavailable');
    mem.failGet = null;
    const quota = new Error('full');
    quota.name = 'QuotaExceededError';
    mem.failSet = quota;
    expect(port.save(newCampaign(1))).toMatchObject({ ok: false, reason: 'quota' });
    mem.failSet = new Error('other');
    expect(port.save(newCampaign(1))).toMatchObject({ ok: false, reason: 'error' });
  });

  it('미래 버전 저장은 덮어쓰지 않는다', () => {
    const mem = new MemoryStorage();
    const future = JSON.stringify({ ...fileOf(newCampaign(1)), schemaVersion: 99 });
    mem.data.set(SAVE_KEY, future);
    const port = createCampaignSavePort({ storage: () => mem, now: () => NOW });
    expect(port.load()).toEqual({ status: 'futureVersion', schemaVersion: 99 });
    expect(port.save(newCampaign(2))).toMatchObject({ ok: false, reason: 'futureVersion' });
    expect(mem.data.get(SAVE_KEY)).toBe(future);
    // 사용자가 명시적으로 초기화하면 원본을 백업하고 지운다
    expect(port.reset().ok).toBe(true);
    expect(mem.data.get(BACKUP_KEY)).toBe(future);
    expect(mem.data.has(SAVE_KEY)).toBe(false);
  });

  it('손상된 저장은 백업한 뒤 덮어쓴다', () => {
    const mem = new MemoryStorage();
    mem.data.set(SAVE_KEY, '{broken');
    const port = createCampaignSavePort({ storage: () => mem, now: () => NOW });
    expect(port.load().status).toBe('invalid');
    expect(port.save(newCampaign(4)).ok).toBe(true);
    expect(mem.data.get(BACKUP_KEY)).toBe('{broken');
    expect(port.load().status).toBe('success');
  });
});

describe('카빈이 기본 지급이 된 뒤의 옛 저장 (19 문서 3절)', () => {
  it('만들어 둔 재래식 카빈은 제작 재료로 돌려주고, 들고 있던 총과 다른 단계의 카빈은 그대로다', () => {
    const c = newCampaign(7);
    c.roster[0].loadout.gun = 'carbine';
    const before = c.materials.sample;
    c.inventory.gun_carbine_conventional = 2;
    c.inventory.gun_carbine_laser = 1;
    const once = parseSave(serializeSave(c, NOW));
    if (once.status !== 'success') throw new Error('불러오기 실패');
    expect(once.campaign.materials.sample).toBe(before + 16);
    expect(once.campaign.inventory.gun_carbine_conventional).toBeUndefined();
    expect(once.campaign.inventory.gun_carbine_laser).toBe(1);
    expect(once.campaign.roster[0].loadout.gun).toBe('carbine');
    // 다시 불러와도 또 돌려주지 않는다
    const twice = parseSave(serializeSave(once.campaign, NOW));
    if (twice.status !== 'success') throw new Error('불러오기 실패');
    expect(twice.campaign.materials.sample).toBe(before + 16);
  });
});

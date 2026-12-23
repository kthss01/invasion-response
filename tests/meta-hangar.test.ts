// 요격기 격납고 (결정 47·48): 부품 해금, 무장·모듈 교체, 긴급 수리, 성능 비교
import { describe, expect, it } from 'vitest';
import { AIR_CONTROL, AIR_MISSILES, AIR_WEAPONS, PILOT_SKILL_EFFECT } from '../src/content/aircraft';
import {
  equipMissile,
  equipModules,
  equipWeapon,
  interceptorStats,
  missileOptions,
  moduleOptions,
  newCampaign,
  partUnlocked,
  RUSH_REPAIR_ALLOY_PER_DAY,
  rushRepair,
  rushRepairCost,
  weaponOptions,
} from '../src/meta';
import { statDelta } from '../src/presentation/air/hangar';
import { err, ok } from './meta-helpers';

describe('부품 해금', () => {
  it('재래식 무장(기관포, 소형·중형 미사일)은 처음부터, 레이저와 대형 미사일은 연구 후, 융합 창은 상위 요격기 전용', () => {
    const c = newCampaign(1);
    expect(partUnlocked(c, 'air-missile')).toBe(true);
    expect(partUnlocked(c, 'air-cannon')).toBe(true);
    expect(partUnlocked(c, 'air-missile-multi')).toBe(true);
    expect(partUnlocked(c, 'air-laser')).toBe(false);
    expect(missileOptions(c).find((o) => o.id === 'air-missile-heavy')).toMatchObject({ usable: false, reason: '연구 필요' });
    c.research.done.push('tier:laser');
    expect(partUnlocked(c, 'air-missile-heavy')).toBe(true);
    expect(partUnlocked(c, 'air-laser')).toBe(true);
    c.research.done.push('analysis:lance');
    const lance = weaponOptions(c, c.interceptors[0]).find((o) => o.id === 'air-lance')!;
    expect(lance).toMatchObject({ usable: false, reason: '상위 요격기 전용' });
    expect(partUnlocked(c, 'nothing')).toBe(false);
  });

  it('모듈은 처음엔 모두 잠겨 있고 이유가 붙는다', () => {
    const c = newCampaign(2);
    const opts = moduleOptions(c);
    expect(opts.every((o) => !o.usable && o.reason)).toBe(true);
    c.research.done.push('autopsy:invasion_leader');
    expect(moduleOptions(c).find((o) => o.id === 'mod-track')!.usable).toBe(true);
  });
});

describe('교체와 수리', () => {
  it('무장 교체: 대기 기체는 재무장 1일, 같은 무장이면 그대로, 잠긴 무장은 거절', () => {
    const c = newCampaign(3);
    const id = c.interceptors[0].id;
    expect(ok(equipWeapon(c, id, 'air-cannon')).campaign.interceptors[0].status).toBe('ready');
    expect(err(equipWeapon(c, id, 'air-laser'))).toBe('unknown_part');
    expect(err(equipWeapon(c, id, 'air-missile'))).toBe('unknown_part'); // 미사일은 주무장 칸에 못 단다
    c.research.done.push('tier:laser');
    const r = ok(equipWeapon(c, id, 'air-laser')).campaign;
    expect(r.interceptors[0]).toMatchObject({ weaponPart: 'air-laser', missilePart: 'air-missile', status: 'rearming', repairDays: 1 });
    expect(err(equipWeapon(c, 'nope', 'air-cannon'))).toBe('unknown_interceptor');
  });

  it('미사일 교체 (결정 56): 비울 수 있고, 주무장과 함께 바꿔도 재무장 1일, 주무장은 미사일 칸에 못 단다', () => {
    const c = newCampaign(3);
    const id = c.interceptors[0].id;
    expect(ok(equipMissile(c, id, 'air-missile')).campaign.interceptors[0].status).toBe('ready');
    const a = ok(equipMissile(c, id, null)).campaign;
    expect(a.interceptors[0]).toMatchObject({ weaponPart: 'air-cannon', missilePart: null, status: 'rearming', repairDays: 1 });
    c.research.done.push('tier:laser');
    const b = ok(equipWeapon(ok(equipMissile(c, id, 'air-missile-heavy')).campaign, id, 'air-laser')).campaign;
    expect(b.interceptors[0]).toMatchObject({ weaponPart: 'air-laser', missilePart: 'air-missile-heavy', status: 'rearming', repairDays: 1 });
    expect(err(equipMissile(newCampaign(3), id, 'air-missile-heavy'))).toBe('unknown_part');
    expect(err(equipMissile(c, id, 'air-cannon'))).toBe('unknown_part');
  });

  it('정비 중 무장 교체는 남은 정비에 포함 (정비 일수 그대로)', () => {
    const c = newCampaign(4);
    c.interceptors[0].status = 'repairing';
    c.interceptors[0].repairDays = 4;
    const r = ok(equipWeapon(c, c.interceptors[0].id, 'air-cannon')).campaign;
    expect(r.interceptors[0]).toMatchObject({ status: 'repairing', repairDays: 4 });
  });

  it('모듈: 칸 수 안·중복 불가·해금된 것만, 바로 적용', () => {
    const c = newCampaign(5);
    c.research.done.push('autopsy:invasion_leader', 'interrogate:controller');
    const id = c.interceptors[0].id;
    expect(ok(equipModules(c, id, ['mod-track'])).campaign.interceptors[0].moduleParts).toEqual(['mod-track']);
    expect(err(equipModules(c, id, ['mod-track', 'mod-aim']))).toBe('unknown_part'); // 기본 요격기 1칸
    expect(err(equipModules(c, id, ['mod-plating']))).toBe('unknown_part');
    expect(ok(equipModules(c, id, [])).campaign.interceptors[0].moduleParts).toEqual([]);
  });

  it('긴급 수리: 남은 정비 하루당 합금 3, 내구 가득·바로 출격 가능, 합금이 모자라면 거절', () => {
    const c = newCampaign(6);
    const i = c.interceptors[0];
    expect(rushRepairCost(i)).toBeNull();
    i.status = 'repairing';
    i.repairDays = 3;
    i.hull = 20;
    expect(rushRepairCost(i)).toBe(3 * RUSH_REPAIR_ALLOY_PER_DAY);
    c.materials.alloy = 8;
    expect(err(rushRepair(c, i.id))).toBe('not_enough_materials');
    c.materials.alloy = 10;
    const r = ok(rushRepair(c, i.id)).campaign;
    expect(r.materials.alloy).toBe(1);
    expect(r.interceptors[0]).toMatchObject({ status: 'ready', repairDays: 0, hull: i.hullMax });
  });
});

describe('성능 비교', () => {
  it('파일럿 숙련이 기동·화력·피해 감소·회피 재사용에 반영된다 (공중전과 같은 식)', () => {
    const c = newCampaign(7);
    const i = c.interceptors[0];
    const p = structuredClone(c.pilots[0]);
    p.skills = { aim: 0, maneuver: 0, composure: 0 };
    const base = interceptorStats(i, p);
    p.skills = { aim: 5, maneuver: 4, composure: 2 };
    const ace = interceptorStats(i, p);
    expect(ace.agility).toBe(Math.min(100, base.agility + 4 * PILOT_SKILL_EFFECT.maneuverAgility));
    expect(ace.bossDps).toBeGreaterThan(base.bossDps);
    expect(ace.armorPct).toBe(5);
    expect(ace.rollCooldown).toBeLessThan(base.rollCooldown);
    expect(base.rollCooldown).toBe(AIR_CONTROL.rollCooldown);
    const w = AIR_WEAPONS['air-cannon'];
    const m = AIR_MISSILES['air-missile'];
    const gun = (w.damage * w.count) / w.interval;
    expect(base.bossDps).toBe(Math.round(gun + (m.damage * m.count) / m.reload));
    expect(interceptorStats(i, null, 'air-cannon', [], null).bossDps).toBe(Math.round(gun));
  });

  it('바꿔 볼 장비로 계산하고, 비교 문구는 좋아지면 ▲', () => {
    const c = newCampaign(8);
    const i = c.interceptors[0];
    const cannon = interceptorStats(i, null, 'air-cannon');
    expect(cannon.range).toBe(AIR_WEAPONS['air-cannon'].range);
    expect(statDelta('속도', 300, 345, true)).toEqual({ text: '속도 300 → 345 ▲', tone: 'up' });
    expect(statDelta('회피 재사용(초)', 3, 2.5, false).tone).toBe('up');
    expect(statDelta('사거리', 500, 260, true).tone).toBe('down');
    expect(statDelta('내구', 100, 100, true)).toEqual({ text: '내구 100', tone: 'same' });
  });
});

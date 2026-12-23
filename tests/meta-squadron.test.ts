// 편대 출격과 요격기 제작 (결정 56, 04 4.15 · 06 5.3): 편대 한도, 여러 기체 출격 입력, 기체별 손실·수리·전적, 제작 주문, 편성 창 규칙
import { describe, expect, it } from 'vitest';
import { createAirRun, stepAir } from '../src/air/air';
import { makeLeader, toggleWing } from '../src/app/interceptPicker';
import { craftDebriefLines } from '../src/app/commandAdapter';
import { INTERCEPTOR_HANGAR_MAX, INTERCEPTOR_ORDERS } from '../src/content/ufos';
import {
  airLaunchFor,
  applyAirReport,
  interceptorOrderBlock,
  interceptorOrderCost,
  newCampaign,
  orderInterceptor,
  parseSave,
  passDays,
  serializeSave,
  squadronLimit,
  type CampaignState,
} from '../src/meta';
import type { AirCrewResult, AirReport } from '../src/squad/contract';
import { err, ok } from './meta-helpers';

const NOW = '2026-12-23T00:00:00.000Z';

function ready(seed: number, shotDown = 1): CampaignState {
  const c = newCampaign(seed);
  c.ufosShotDown = shotDown;
  c.contacts.push({ id: 'ufo_t', ufoClass: 'scoutLarge', bossHpFrac: 1, detectedDay: c.day, endsDay: c.day + 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' });
  return c;
}

function crewReport(c: CampaignState, crew: Partial<AirCrewResult>[], over: Partial<AirReport> = {}): AirReport {
  const full = crew.map((k, i): AirCrewResult => ({
    interceptorId: c.interceptors[i].id,
    pilotId: c.pilots[i].id,
    survived: true,
    hullAfter: c.interceptors[i].hullMax,
    escortKills: 0,
    damageTaken: 0,
    bossDamage: 0,
    ...k,
  }));
  return {
    contactId: 'ufo_t', interceptorId: full[0].interceptorId, outcome: 'shotDown', hullAfter: full[0].hullAfter, bossHpFracAfter: 0,
    escortKills: full.reduce((n, k) => n + k.escortKills, 0), damageTaken: 0, disruptorKill: false,
    crashSite: { ufoClass: 'scoutLarge', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 },
    timeSec: 40, pilotId: full[0].pilotId, crew: full, ...over,
  };
}

describe('편대 출격 입력', () => {
  it('한도: 처음 1기 → 첫 격추 뒤 2기 → 비행체 기술 분석 뒤 3기', () => {
    const c = newCampaign(1);
    expect(squadronLimit(c)).toBe(1);
    c.ufosShotDown = 1;
    expect(squadronLimit(c)).toBe(2);
    c.research.done.push('analysis:craft');
    expect(squadronLimit(c)).toBe(3);
  });

  it('동료 기체도 정비·파일럿을 확인하고, 한도 초과와 중복은 거절한다', () => {
    const c = ready(2);
    const [a, b] = c.interceptors.map((i) => i.id);
    expect(err(airLaunchFor(ready(2, 0), 'ufo_t', a, [b]))).toBe('squadron_limit');
    expect(err(airLaunchFor(c, 'ufo_t', a, [a]))).toBe('squadron_limit');
    expect(err(airLaunchFor(c, 'ufo_t', a, ['nope']))).toBe('unknown_interceptor');
    const busy = structuredClone(c);
    busy.interceptors[1].status = 'repairing';
    expect(err(airLaunchFor(busy, 'ufo_t', a, [b]))).toBe('interceptor_unavailable');
    const hurt = structuredClone(c);
    hurt.pilots[1].status = 'wounded';
    expect(err(airLaunchFor(hurt, 'ufo_t', a, [b]))).toBe('pilot_unavailable');
    const { launch } = ok(airLaunchFor(c, 'ufo_t', b, [a]));
    expect(launch.interceptor.id).toBe(b);
    expect(launch.wing?.map((w) => [w.interceptor.id, w.pilot?.interceptorId])).toEqual([[a, a]]);
    expect(ok(airLaunchFor(c, 'ufo_t', a)).launch.wing).toBeUndefined();
  });

  it('메타 출격 입력이 그대로 2기 공중전이 되고, 그 결과를 반영한다', () => {
    const c = ready(3);
    const { launch, campaign } = ok(airLaunchFor(c, 'ufo_t', c.interceptors[0].id, [c.interceptors[1].id]));
    const s = createAirRun(launch);
    expect(s.craft.map((k) => k.id)).toEqual(c.interceptors.map((i) => i.id));
    for (let i = 0; i < 60; i++) stepAir(s);
    const r = ok(applyAirReport(campaign, crewReport(c, [{}, {}], { outcome: 'aborted', crashSite: null, bossHpFracAfter: 0.8 })));
    expect(r.campaign.interceptors.map((i) => i.sorties)).toEqual([1, 1]);
  });
});

describe('편대 결과 반영', () => {
  it('기체마다 전적·수리를 따로 적고, 캠페인 격추 수는 한 번만 오른다', () => {
    const c = ready(4);
    const half = Math.round(c.interceptors[1].hullMax / 2);
    const r = ok(applyAirReport(c, crewReport(c, [{ escortKills: 5, bossDamage: 300 }, { escortKills: 3, bossDamage: 100, hullAfter: half, damageTaken: 50 }])));
    expect(r.campaign.interceptors[0]).toMatchObject({ kills: 1, sorties: 1, escortKills: 5, status: 'rearming', repairDays: 1 });
    expect(r.campaign.interceptors[1]).toMatchObject({ kills: 1, sorties: 1, escortKills: 3, damageTaken: 50, hull: half, status: 'repairing', repairDays: 4 });
    expect(r.campaign.ufosShotDown).toBe(2);
    expect(r.debrief.craft.map((k) => [k.lost, k.repairDays, k.bossShare])).toEqual([[false, 1, 0.75], [false, 4, 0.25]]);
    const lines = craftDebriefLines(r.debrief);
    expect(lines[0]).toBe(`${c.interceptors[0].name} 귀환 · 정비 1일 · 처치 5 · 모선 피해 75%`);
    expect(lines).toHaveLength(2);
  });

  it('격추했어도 잃은 기체는 추모 기록으로 가고, 파일럿은 탈출해 배치가 풀린다. 살아남은 기체는 귀환한다', () => {
    const c = ready(5);
    const r = ok(applyAirReport(c, crewReport(c, [{ survived: false, hullAfter: 0 }, {}])));
    expect(r.campaign.interceptors.map((i) => i.id)).toEqual([c.interceptors[1].id]);
    expect(r.campaign.interceptorMemorial.map((m) => m.id)).toEqual([c.interceptors[0].id]);
    expect(r.debrief).toMatchObject({ lost: true, repairDays: 0 });
    expect(r.debrief.crashMission).not.toBeNull();
    expect(r.campaign.pilots[0]).toMatchObject({ status: 'wounded', interceptorId: null });
    expect(craftDebriefLines(r.debrief).at(-1)).toContain('비상 탈출');
  });

  it('편대를 모두 잃으면 기체가 모두 빠지고 접촉은 남은 HP 로 남는다. 모르는 기체가 섞이면 거절한다', () => {
    const c = ready(6);
    const lost = { survived: false, hullAfter: 0 };
    const r = ok(applyAirReport(c, crewReport(c, [lost, lost], { outcome: 'lost', bossHpFracAfter: 0.6, crashSite: null })));
    expect(r.campaign.interceptors).toEqual([]);
    expect(r.campaign.contacts[0].bossHpFrac).toBe(0.6);
    expect(r.campaign.ufosShotDown).toBe(1);
    expect(err(applyAirReport(c, crewReport(c, [{}, { interceptorId: 'nope' }])))).toBe('unknown_interceptor');
  });
});

describe('요격기 제작 (06 5.3)', () => {
  it('자금을 내고 7일 뒤 새 기체와 조종사가 온다. 저장·불러오기를 거쳐도 결과가 같다', () => {
    const c = newCampaign(7);
    c.materials.sample = 500;
    const cost = interceptorOrderCost(c, INTERCEPTOR_ORDERS.interceptor).sample!;
    const o = ok(orderInterceptor(c, 'interceptor')).campaign;
    expect(o.materials.sample).toBe(500 - cost);
    expect(o.interceptorOrders).toMatchObject([{ hullType: 'interceptor', daysLeft: 7 }]);
    const saved = parseSave(serializeSave(o, NOW));
    expect(saved.status === 'success' && saved.campaign).toEqual(o);
    expect(ok(passDays(o, 6)).campaign.interceptors).toHaveLength(2);
    const done = ok(passDays(o, 7)).campaign;
    expect(done.interceptorOrders).toEqual([]);
    expect(done.interceptors[2]).toMatchObject({ id: 'icpt_3', hullType: 'interceptor', weaponPart: 'air-cannon', missilePart: 'air-missile', status: 'ready' });
    expect(done.pilots[2]).toMatchObject({ id: 'pilot_3', interceptorId: 'icpt_3', status: 'ready' });
    expect(new Set(done.pilots.map((p) => p.callsign)).size).toBe(3);
    if (saved.status === 'success') expect(ok(passDays(saved.campaign, 7)).campaign).toEqual(done);
  });

  it('기체를 잃은 뒤에는 남은 파일럿이 새 기체를 타고, 잃은 기체의 번호를 다시 쓰지 않는다', () => {
    const c = newCampaign(8);
    c.materials.sample = 500;
    const gone = c.interceptors.pop()!;
    c.interceptorMemorial.push({ id: gone.id, name: gone.name, hullType: gone.hullType, sorties: 1, kills: 0, lostDay: 0, ufoClass: 'scoutSmall' });
    c.pilots[1].interceptorId = null;
    const done = ok(passDays(ok(orderInterceptor(c, 'interceptor')).campaign, 7)).campaign;
    expect(done.interceptors.map((i) => i.id)).toEqual(['icpt_1', 'icpt_3']);
    expect(done.pilots).toHaveLength(2);
    expect(done.pilots[1].interceptorId).toBe('icpt_3');
  });

  it('주문 불가: 자리 없음(주문 포함), 자금 부족, 연구하지 않은 상위 요격기', () => {
    let c = newCampaign(9);
    c.materials.sample = 0;
    expect(interceptorOrderBlock(c, 'interceptor')).toBe('not_enough_materials');
    c.materials.sample = 1000;
    expect(interceptorOrderBlock(c, 'interceptor-adv')).toBe('unknown_part');
    c.research.done.push('analysis:craft');
    expect(interceptorOrderBlock(c, 'interceptor-adv')).toBe('not_enough_engineers');
    while (c.interceptors.length + (c.interceptorOrders?.length ?? 0) < INTERCEPTOR_HANGAR_MAX) c = ok(orderInterceptor(c, 'interceptor')).campaign;
    expect(err(orderInterceptor(c, 'interceptor'))).toBe('hangar_full');
  });
});

describe('편성 창 규칙', () => {
  it('누르면 넣고 빼고, 자리가 없으면 마지막 동료와 바꾼다. 편대장 지정은 맨 앞으로', () => {
    expect(toggleWing(['a'], 'b', 2)).toEqual(['a', 'b']);
    expect(toggleWing(['a', 'b'], 'c', 2)).toEqual(['a', 'c']);
    expect(toggleWing(['a', 'b'], 'a', 2)).toEqual(['b']);
    expect(toggleWing(['a'], 'b', 1)).toEqual(['b']);
    expect(makeLeader(['a', 'b'], 'b', 2)).toEqual(['b', 'a']);
    expect(makeLeader(['a', 'b'], 'c', 2)).toEqual(['c', 'a']);
  });
});

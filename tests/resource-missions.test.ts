// 자원 미션: 보급품 확보(시료 중심)·잔해 수집(합금 중심) (결정 51)
import { describe, expect, it } from 'vitest';
import { RESOURCE_MISSION } from '../src/content/strategy';
import { applyMissionReport, chooseMission, newCampaign, nowHour, parseSave, passDays, passHours, serializeSave } from '../src/meta';
import type { CampaignState } from '../src/meta';
import { advanceResourceMissions, createResourceMission, isResourceOrigin, resourceMissionKind, type StrategyEvent } from '../src/meta/strategy';
import type { MissionReport } from '../src/squad/contract';
import { ok } from './meta-helpers';

function resourceMissions(c: CampaignState) {
  return c.missions.filter((m) => isResourceOrigin(m.origin));
}

function report(c: CampaignState, outcome: MissionReport['outcome']): MissionReport {
  const ids = c.activeMission!.squadIds;
  return {
    missionId: c.activeMission!.offer.id,
    outcome,
    soldiers: ids.map((id) => ({ id, outcome: outcome === 'failed' ? 'kia' : 'ok', kills: 10, damageTaken: 0, downedCount: 0, shotsFired: 50, shotsHit: 30 })),
    materialsGained: {},
    timeSec: 300,
  };
}

describe('자원 미션 (결정 51)', () => {
  it('모자란 쪽을 채운다: 합금이 시료의 절반보다 적으면 잔해 수집, 아니면 보급품 확보', () => {
    const c = newCampaign(1);
    c.materials.sample = 60;
    c.materials.alloy = 10;
    expect(resourceMissionKind(c)).toBe('salvage');
    c.materials.alloy = 40;
    expect(resourceMissionKind(c)).toBe('supply');
  });

  it('회수 목표·난이도 1·공포 없음·72시간 시한, 보상은 종류별', () => {
    const c = newCampaign(2);
    const rngBefore = c.rngCounter;
    const m = createResourceMission(c, 'salvage')!;
    expect(m).toMatchObject({ kind: 'recover', origin: 'salvage', difficulty: 1, threatOnIgnore: 0, story: false, rewards: RESOURCE_MISSION.rewards.salvage });
    expect(m.expiresAtHour).toBe(nowHour(c) + RESOURCE_MISSION.deadlineHours);
    expect(c.rngCounter).toBe(rngBefore); // 다른 사건의 난수를 흔들지 않는다
    const s = createResourceMission(c, 'supply')!;
    expect(s.rewards).toEqual(RESOURCE_MISSION.rewards.supply);
    expect(s.id).not.toBe(m.id);
  });

  it('주기 제한: 한 번에 하나, 다음 것은 시한 + 간격 뒤. 한 달에 3~4개를 넘지 않는다', () => {
    let c = newCampaign(3);
    let made = 0;
    for (let d = 0; d < 30; d++) {
      const r = ok(passDays(c, 1));
      made += r.strategyEvents.filter((e) => e.kind === 'resourceMission').length;
      expect(resourceMissions(r.campaign).length).toBeLessThanOrEqual(1);
      c = r.campaign;
    }
    expect(made).toBeGreaterThanOrEqual(2);
    expect(made).toBeLessThanOrEqual(4);
  });

  it('바로 끝내도 다음 자원 미션은 주기가 되어야 생긴다 (무한 반복 방지)', () => {
    const c = newCampaign(4);
    c.day = RESOURCE_MISSION.firstDay;
    c.missions = [];
    const events: StrategyEvent[] = [];
    advanceResourceMissions(c, events);
    expect(resourceMissions(c)).toHaveLength(1);
    const next = c.strategy.nextResourceDay;
    expect(next - c.day).toBeGreaterThanOrEqual(Math.ceil(RESOURCE_MISSION.deadlineHours / 24) + RESOURCE_MISSION.intervalDays);
    // 미션을 지워도(끝냄) 그날 안에는 다시 생기지 않는다
    c.missions = [];
    advanceResourceMissions(c, events);
    expect(resourceMissions(c)).toHaveLength(0);
    c.day = next;
    advanceResourceMissions(c, events);
    expect(resourceMissions(c)).toHaveLength(1);
  });

  it('방치해도 공포는 오르지 않고 조용히 사라진다', () => {
    const c = newCampaign(5);
    c.missions = [];
    const m = createResourceMission(c, 'supply')!;
    c.missions.push(m);
    const panicBefore = c.strategy.regions.map((r) => r.panic);
    const r = ok(passHours(c, RESOURCE_MISSION.deadlineHours));
    expect(resourceMissions(r.campaign).some((x) => x.id === m.id)).toBe(false);
    expect(r.strategyEvents.some((e) => e.kind === 'missionIgnored')).toBe(false);
    expect(r.campaign.strategy.regions.map((x) => x.panic)).toEqual(panicBefore);
  });

  it('성공하면 보상 + 연구 재료, 실패해도 공포는 그대로', () => {
    const c = newCampaign(6);
    c.missions = [];
    const m = createResourceMission(c, 'salvage')!;
    c.missions.push(m);
    const before = { ...c.materials };
    const launched = ok(chooseMission(c, m.id, [c.roster[0].id])).campaign;
    const r = ok(applyMissionReport(launched, report(launched, 'success')));
    expect(r.campaign.materials.alloy - before.alloy).toBeGreaterThanOrEqual(RESOURCE_MISSION.rewards.salvage.alloy!);
    expect(r.campaign.stores.fragment ?? 0).toBeGreaterThanOrEqual(RESOURCE_MISSION.extra.salvage.fragment);
    const c2 = newCampaign(6);
    c2.missions = [createResourceMission(c2, 'supply')!];
    const panic = c2.strategy.regions.map((x) => x.panic);
    const l2 = ok(chooseMission(c2, c2.missions[0].id, [c2.roster[0].id])).campaign;
    const f = ok(applyMissionReport(l2, report(l2, 'aborted')));
    expect(f.campaign.strategy.regions.map((x) => x.panic)).toEqual(panic);
  });

  it('저장·불러오기: 자원 미션과 다음 날짜를 보존한다', () => {
    const c = newCampaign(7);
    c.missions.push(createResourceMission(c, 'salvage')!);
    c.strategy.nextResourceDay = 12;
    const r = parseSave(serializeSave(c, 'now'));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(resourceMissions(r.campaign)[0].origin).toBe('salvage');
    expect(r.campaign.strategy.nextResourceDay).toBe(12);
  });
});

// 구조 후보와 영입·귀향, 막힘 방지 (결정 50).
import { describe, expect, it } from 'vitest';
import { RECRUIT } from '../src/content/classes';
import { RESCUE_MISSION, RESCUE_RULES, RESCUE_SUPPORT } from '../src/content/rescue';
import {
  abandonActiveMission,
  applyMissionReport,
  candidateRegionName,
  chooseMission,
  enlistCandidate,
  newCampaign,
  passDays,
  returnCandidate,
  supportCount,
  type CampaignState,
} from '../src/meta';
import { parseSave, serializeSave } from '../src/meta/save';
import { canDeploy } from '../src/meta/enhance';
import { WOUND } from '../src/meta/missions';
import { createRescueMission } from '../src/meta/strategy';
import type { MissionOffer, MissionReport, SoldierRunOutcome } from '../src/squad/contract';

const AT = '2026-12-23T00:00:00.000Z';

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

/** 구조 요청이 목록에 있는 캠페인 */
function withRescue(seed = 3, rosterSize = 6): { c: CampaignState; offer: MissionOffer } {
  const c = newCampaign(seed, { rosterSize });
  const offer = createRescueMission(c)!;
  c.missions.push(offer);
  return { c, offer };
}

function report(squad: readonly { id: string }[], offer: MissionOffer, boarded: number[], outcome: MissionReport['outcome'] = 'success', soldier: SoldierRunOutcome = 'ok'): MissionReport {
  return {
    missionId: offer.id,
    outcome,
    soldiers: squad.map((s) => ({ id: s.id, outcome: soldier, kills: 1, damageTaken: 0, downedCount: 0, shotsFired: 10, shotsHit: 5 })),
    materialsGained: {},
    timeSec: 100,
    rescue: { total: 4, boarded, lost: 0 },
  };
}

function rescued(seed: number, boarded: number[], outcome: MissionReport['outcome'] = 'success', soldier: SoldierRunOutcome = 'ok', rosterSize = 6) {
  const { c, offer } = withRescue(seed, rosterSize);
  const go = ok(chooseMission(c, offer.id, c.roster.slice(0, 4).map((s) => s.id)));
  const r = report(go.launch.squad, offer, boarded, outcome, soldier);
  return { before: go.campaign, offer, report: r, ...ok(applyMissionReport(go.campaign, r)) };
}

describe('구조 결과 → 영입 후보', () => {
  it('시민을 셋 이상 잃으면 그 지역 공포가 1 오르고, 그보다 적으면 그대로다 (결정 116)', () => {
    const change = (lost: number): number => {
      const { c, offer } = withRescue();
      const go = ok(chooseMission(c, offer.id, c.roster.slice(0, 4).map((s) => s.id)));
      const r = report(go.launch.squad, offer, [], 'aborted');
      r.rescue!.lost = lost;
      const panic = (x: CampaignState): number => x.strategy.regions.find((g) => g.id === offer.regionId)!.panic;
      return panic(ok(applyMissionReport(go.campaign, r)).campaign) - panic(go.campaign);
    };
    expect(change(2)).toBe(0);
    expect(change(3)).toBe(1);
  });

  it('수송기에 탄 사람만 후보가 되고, 같은 시드는 같은 사람을 만든다', () => {
    const a = rescued(3, [2, 0]);
    expect(a.campaign.rescue.candidates).toHaveLength(2);
    expect(a.debrief.rescue).toMatchObject({ total: 4, lost: 0 });
    expect(a.debrief.rescue!.candidates).toEqual(a.campaign.rescue.candidates);
    expect(rescued(3, [0, 2]).campaign.rescue.candidates).toEqual(a.campaign.rescue.candidates);
    // 같은 생존자(번호 0)는 몇 명을 더 구했든 같은 사람이다
    expect(rescued(3, [0]).campaign.rescue.candidates[0].name).toBe(a.campaign.rescue.candidates[0].name);
    for (const x of a.campaign.rescue.candidates) expect(candidateRegionName(x)).not.toBe('지역 미상');
  });

  it('아무도 태우지 못하면 후보가 없고, 철수해도 탄 사람은 남는다', () => {
    expect(rescued(3, [], 'aborted').campaign.rescue.candidates).toEqual([]);
    const one = rescued(3, [1], 'aborted');
    expect(one.campaign.rescue.candidates).toHaveLength(1);
    expect(one.debrief.materials).toEqual({});
  });

  it('전멸하면 보고에 사람이 있어도 후보가 없다', () => {
    const r = rescued(3, [0, 1, 2], 'failed', 'kia');
    expect(r.campaign.rescue.candidates).toEqual([]);
    expect(r.debrief.kia).toHaveLength(4);
  });

  it('작전 중 새로고침(중단)은 구조 0명이고 후보가 생기지 않는다', () => {
    const { c, offer } = withRescue();
    const go = ok(chooseMission(c, offer.id, [c.roster[0].id]));
    const r = ok(abandonActiveMission(go.campaign));
    expect(r.debrief.outcome).toBe('aborted');
    expect(r.campaign.rescue.candidates).toEqual([]);
  });

  it('같은 보고를 두 번 반영하지 않고, 틀린 번호·중복은 버린다', () => {
    const r = rescued(3, [0, 0, 1, 9, -1, 1.5]);
    expect(r.campaign.rescue.candidates).toHaveLength(2);
    expect(applyMissionReport(r.campaign, r.report)).toEqual({ ok: false, error: 'no_active_mission' });
  });

  it('구조 작전이 아닌 미션의 구조 보고는 무시한다', () => {
    const c = newCampaign(3, { rosterSize: 6 });
    const offer: MissionOffer = { ...createRescueMission(c)!, kind: 'recover', origin: 'supply' };
    c.missions.push(offer);
    const go = ok(chooseMission(c, offer.id, [c.roster[0].id]));
    expect(ok(applyMissionReport(go.campaign, report(go.launch.squad, offer, [0, 1]))).campaign.rescue.candidates).toEqual([]);
  });

  it('여러 시드에서 입대를 원하는 사람과 원하지 않는 사람이 모두 나온다', () => {
    const all = Array.from({ length: 30 }, (_, i) => rescued(i + 1, [0, 1, 2, 3]).campaign.rescue.candidates).flat();
    const share = all.filter((x) => x.willing).length / all.length;
    expect(share).toBeGreaterThan(RESCUE_RULES.willingChance - 0.15);
    expect(share).toBeLessThan(RESCUE_RULES.willingChance + 0.15);
    expect(new Set(all.map((x) => x.aptitude)).size).toBe(5);
  });
});

describe('영입과 귀향', () => {
  const find = (willing: boolean) => {
    for (let seed = 1; seed < 60; seed++) {
      const c = rescued(seed, [0, 1, 2, 3]).campaign;
      const x = c.rescue.candidates.find((v) => v.willing === willing);
      if (x) return { c, x };
    }
    throw new Error('후보 없음');
  };

  it('영입하면 같은 ID·이름·능력치의 신병이 되고 비용은 없다', () => {
    const { c, x } = find(true);
    const r = ok(enlistCandidate(c, x.id));
    expect(r.soldier).toMatchObject({ id: x.id, name: x.name, aim: x.aim, maxHp: x.maxHp, classId: 'rookie', rank: 0, status: 'ready' });
    expect(r.campaign.roster.at(-1)!.id).toBe(x.id);
    expect(r.campaign.materials).toEqual(c.materials);
    expect(r.campaign.rescue).toMatchObject({ enlisted: 1, returned: 0 });
    expect(r.campaign.rescue.candidates).toHaveLength(3);
    expect(enlistCandidate(r.campaign, x.id)).toEqual({ ok: false, error: 'unknown_candidate' });
  });

  it('입대를 원하지 않는 시민은 영입할 수 없다', () => {
    const { c, x } = find(false);
    expect(enlistCandidate(c, x.id)).toEqual({ ok: false, error: 'candidate_unwilling' });
    expect(ok(returnCandidate(c, x.id)).campaign.rescue.returned).toBe(1);
  });

  it('명단이 가득 차면 영입을 막고 후보는 그대로 기다린다. 자리가 나면 영입된다', () => {
    const { c, x } = find(true);
    while (c.roster.length < RECRUIT.rosterMax) c.roster.push({ ...structuredClone(c.roster[0]), id: `fill${c.roster.length}` });
    expect(enlistCandidate(c, x.id)).toEqual({ ok: false, error: 'roster_full' });
    expect(c.rescue.candidates.some((v) => v.id === x.id)).toBe(true);
    c.roster.pop();
    expect(enlistCandidate(c, x.id).ok).toBe(true);
  });

  it('귀향: 작전마다 첫 사람은 지역 공포 −1, 다음 사람은 시료', () => {
    const { c } = find(true);
    const [a, b] = c.rescue.candidates;
    const region = c.strategy.regions.find((r) => r.id === a.regionId)!;
    region.panic = 3;
    region.left = false;
    const first = ok(returnCandidate(c, a.id));
    expect(first.reward).toEqual({ kind: 'panic', regionId: a.regionId });
    expect(first.campaign.strategy.regions.find((r) => r.id === a.regionId)!.panic).toBe(2);
    const second = ok(returnCandidate(first.campaign, b.id));
    expect(second.reward).toEqual({ kind: 'sample', amount: RESCUE_RULES.returnSample });
    expect(second.campaign.materials.sample).toBe(c.materials.sample + RESCUE_RULES.returnSample);
    expect(second.campaign.strategy.regions.find((r) => r.id === a.regionId)!.panic).toBe(2);
  });

  it('공포가 없는 지역이면 처음부터 시료를 받는다', () => {
    const { c } = find(true);
    const a = c.rescue.candidates[0];
    c.strategy.regions.find((r) => r.id === a.regionId)!.panic = 0;
    expect(ok(returnCandidate(c, a.id)).reward.kind).toBe('sample');
  });
});

describe('저장', () => {
  it('고르기 전에 저장하고 다시 열어도 후보가 같고, 이어서 고를 수 있다', () => {
    const { campaign } = rescued(3, [0, 1, 2, 3]);
    const load = parseSave(serializeSave(campaign, AT));
    if (load.status !== 'success') throw new Error(load.status);
    expect(load.campaign).toEqual(campaign);
    expect(load.repaired).toEqual([]);
    const id = campaign.rescue.candidates.find((x) => x.willing)!.id;
    expect(enlistCandidate(load.campaign, id)).toEqual(enlistCandidate(campaign, id));
  });

  it('형식 14 저장은 대원을 그대로 두고 빈 후보 목록으로 열린다', () => {
    const c = newCampaign(5);
    const old = JSON.parse(serializeSave(c, AT));
    old.schemaVersion = 14;
    delete old.campaign.rescue;
    const load = parseSave(JSON.stringify(old));
    if (load.status !== 'success') throw new Error(load.status);
    expect(load.migratedFrom).toBe(14);
    expect(load.campaign.roster).toEqual(c.roster);
    expect(load.campaign.rescue).toEqual({ candidates: [], nextMissionDay: RESCUE_MISSION.firstDay, enlisted: 0, returned: 0 });
  });
});

describe('구조 요청 일정과 막힘 방지', () => {
  it('구조 요청은 한 번에 하나만 생기고, 놓쳐도 공포가 오르지 않는 미션이다', () => {
    let c = newCampaign(11);
    let made = 0;
    for (let d = 0; d < 30; d++) {
      const r = ok(passDays(c, 1));
      c = r.campaign;
      made += r.strategyEvents.filter((e) => e.kind === 'rescueMission').length;
      expect(c.missions.filter((m) => m.origin === 'rescue').length).toBeLessThanOrEqual(1);
      expect(r.strategyEvents.some((e) => e.kind === 'missionIgnored' && e.missionId.startsWith('rescue_'))).toBe(false);
    }
    expect(made).toBeGreaterThanOrEqual(2);
    expect(made).toBeLessThanOrEqual(4);
  });

  it('전멸해 대원이 없어도 구조 요청이 바로 생기고, 지원 대원만으로 출격해 다시 명단을 채운다', () => {
    const { c, offer } = withRescue(4, 4);
    const go = ok(chooseMission(c, offer.id, c.roster.map((s) => s.id)));
    const lost = ok(applyMissionReport(go.campaign, report(go.launch.squad, offer, [], 'failed', 'kia')));
    expect(lost.campaign.roster).toHaveLength(0);
    const next = lost.campaign.missions.find((m) => m.origin === 'rescue')!;
    expect(next).toBeDefined();
    expect(lost.debrief.strategyEvents.some((e) => e.kind === 'rescueMission' && e.urgent)).toBe(true);
    expect(supportCount(lost.campaign, next)).toBe(RESCUE_SUPPORT.fillTo);

    const again = ok(chooseMission(lost.campaign, next.id, []));
    expect(again.launch.squad).toHaveLength(4);
    expect(again.launch.threat).toBeLessThanOrEqual(RESCUE_SUPPORT.threatCap);
    // 출격 중에 저장하고 다시 열 수 있다
    expect(parseSave(serializeSave(again.campaign, AT)).status).toBe('success');
    const home = ok(applyMissionReport(again.campaign, report(again.launch.squad, next, [0, 1])));
    expect(home.campaign.roster).toHaveLength(0);
    const volunteer = home.campaign.rescue.candidates.find((x) => x.willing);
    expect(volunteer).toBeDefined();
    expect(ok(enlistCandidate(home.campaign, volunteer!.id)).campaign.roster).toHaveLength(1);
  });

  it('전원 부상이어도 구조 작전을 치르면 회복이 진행된다', () => {
    const { c, offer } = withRescue(4, 5);
    for (const s of c.roster) {
      s.status = 'wounded';
      s.woundMissions = 1;
    }
    const go = ok(chooseMission(c, offer.id, []));
    const home = ok(applyMissionReport(go.campaign, report(go.launch.squad, offer, [0, 1])));
    expect(home.debrief.recovered).toHaveLength(5);
  });

  it('전원이 가장 길게 다쳐도, 구조 작전에 거듭 실패해도 회복이 끝나 다시 나갈 수 있다 (결정 91)', () => {
    for (const outcome of ['success', 'failed'] as const) {
      let c = newCampaign(4, { rosterSize: 8 });
      for (const s of c.roster) {
        s.status = 'wounded';
        s.woundMissions = WOUND.max;
      }
      let flights = 0;
      for (let day = 0; day < 40 && !c.roster.every(canDeploy); day++) {
        c = ok(passDays(c, 1)).campaign;
        const offer = c.missions.find((m) => m.origin === 'rescue');
        expect(offer, `${day}일째 구조 요청`).toBeDefined();
        // 다친 대원 없이 지원 대원만 보낸다
        const go = ok(chooseMission(c, offer!.id, []));
        c = ok(applyMissionReport(go.campaign, report(go.launch.squad, offer!, [], outcome, outcome === 'failed' ? 'kia' : 'ok'))).campaign;
        flights++;
      }
      expect(c.roster).toHaveLength(8);
      expect(c.roster.every(canDeploy)).toBe(true);
      expect(flights).toBe(WOUND.max);
    }
  });

  it('슈트를 잃은 기갑병과 시술 중인 대원은 나갈 수 있는 대원으로 세지 않아, 이들만 남아도 구조 요청이 있다', () => {
    const c = newCampaign(4, { rosterSize: 5 });
    c.missions = c.missions.filter((m) => m.origin !== 'rescue');
    c.roster.forEach((s, i) => {
      if (i === 0) s.status = 'enhancing';
      else s.enhance = { mech: { suit: 0, picks: [], weaponTier: 'conventional' } };
    });
    const next = ok(passDays(c, 1)).campaign;
    const offer = next.missions.find((m) => m.origin === 'rescue')!;
    expect(offer).toBeDefined();
    expect(supportCount(next, offer)).toBe(RESCUE_SUPPORT.fillTo);
    expect(chooseMission(next, offer.id, []).ok).toBe(true);
  });

  it('대원이 넉넉하면 지원 대원은 오지 않고, 다른 미션에는 언제나 오지 않는다', () => {
    const { c, offer } = withRescue(4, 6);
    expect(supportCount(c, offer)).toBe(0);
    expect(chooseMission(c, offer.id, [])).toEqual({ ok: false, error: 'invalid_squad' });
    for (const s of c.roster) s.status = 'wounded';
    expect(supportCount(c, c.missions[0])).toBe(0);
  });
});

// 미션 목록, 출격(RunLaunch), 작전 결과 반영(경험치·부상·전사·자원·위협도·스토리·연구).
import { describe, expect, it } from 'vitest';
import { RANK_XP } from '../src/content/classes';
import { STORY_MISSIONS, THREAT, findRegionByName } from '../src/content/missions';
import type { MissionReport, SoldierRunResult } from '../src/squad/contract';
import {
  MISSION_XP,
  abandonActiveMission,
  applyMissionReport,
  chooseMission,
  equip,
  listMissions,
  newCampaign,
  nextStoryMission,
  startResearch,
  woundDuration,
  type CampaignState,
} from '../src/meta';
import { refreshMissions } from '../src/meta/missions';
import { err, ok, rich, withFacilities } from './meta-helpers';

function squadOf(c: CampaignState, n = 4): string[] {
  return c.roster.filter((s) => s.status === 'ready').slice(0, n).map((s) => s.id);
}

function report(c: CampaignState, outcome: MissionReport['outcome'], per: Partial<Record<string, Partial<SoldierRunResult>>> = {}, materialsGained: MissionReport['materialsGained'] = {}): MissionReport {
  const active = c.activeMission!;
  return {
    missionId: active.offer.id,
    outcome,
    soldiers: active.squadIds.map((id) => ({ id, outcome: 'ok', kills: 10, damageTaken: 0, downedCount: 0, shotsFired: 40, shotsHit: 25, ...per[id] })),
    materialsGained,
    timeSec: 300,
  };
}

function launchStory(c: CampaignState, n = 4) {
  const story = c.missions.find((m) => m.story)!;
  return ok(chooseMission(c, story.id, squadOf(c, n)));
}

describe('작전실: 미션 선택', () => {
  it('일반 미션을 고르면 나머지 일반 미션이 사라지고 위협도가 오른다', () => {
    const c = newCampaign(21);
    const generals = c.missions.filter((m) => !m.story);
    const chosen = generals[0];
    const ignoredThreat = generals.slice(1).reduce((s, m) => s + m.threatOnIgnore, 0);
    const r = ok(chooseMission(c, chosen.id, squadOf(c)));
    expect(r.threatDelta).toBe(ignoredThreat);
    expect(r.campaign.threat).toBe(ignoredThreat);
    expect(listMissions(r.campaign).every((m) => m.story)).toBe(true);
    expect(r.campaign.activeMission?.offer.id).toBe(chosen.id);
    expect(r.launch.mission).toEqual(chosen);
    expect(r.launch.threat).toBe(ignoredThreat);
    expect(r.launch.squad.map((s) => s.id)).toEqual(squadOf(c));
  });

  it('일반 미션은 3개, 서로 다른 권역의 지역에서 뜬다', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const generals = newCampaign(seed).missions.filter((m) => !m.story);
      expect(generals).toHaveLength(3);
      const areas = generals.map((m) => findRegionByName(m.region)?.area);
      expect(areas.every((x) => x !== undefined)).toBe(true);
      expect(new Set(areas).size).toBe(3);
    }
  });

  it('스토리 미션을 고르면 일반 미션은 남고 위협도는 그대로', () => {
    const c = newCampaign(21);
    const r = launchStory(c);
    expect(r.threatDelta).toBe(0);
    expect(r.campaign.missions.filter((m) => !m.story)).toHaveLength(c.missions.filter((m) => !m.story).length);
    expect(r.launch.mission.chapterId).toBe('ch1-first-signal');
  });

  it('분대 검증: 인원 1~squadSize, 중복 없음, 출격 가능', () => {
    const c = newCampaign(21, { rosterSize: 8 });
    const id = c.missions[0].id;
    const all = c.roster.map((s) => s.id);
    expect(err(chooseMission(c, id, []))).toBe('invalid_squad');
    expect(err(chooseMission(c, id, all.slice(0, 5)))).toBe('invalid_squad');
    expect(err(chooseMission(c, id, [all[0], all[0]]))).toBe('invalid_squad');
    expect(err(chooseMission(c, id, ['ghost']))).toBe('unknown_soldier');
    expect(err(chooseMission(c, 'nope', all.slice(0, 1)))).toBe('unknown_mission');
    const w = structuredClone(c);
    w.roster[0].status = 'wounded';
    w.roster[0].woundMissions = 2;
    expect(err(chooseMission(w, id, all.slice(0, 1)))).toBe('soldier_unavailable');
    const one = ok(chooseMission(c, id, all.slice(0, 1)));
    expect(err(chooseMission(one.campaign, one.campaign.missions[0].id, all.slice(1, 2)))).toBe('mission_in_progress');
    // 출격 중인 대원은 장비를 바꿀 수 없다
    expect(err(equip(one.campaign, all[0], 'item', 'medkit'))).toBe('mission_in_progress');
  });
});

describe('작전 결과 반영', () => {
  it('성공: 경험치·처치·출격 수, 보상 + 수거 자원, 스토리 진행, 다음 스토리 미션', () => {
    const c0 = newCampaign(31);
    const l = launchStory(c0);
    const c = l.campaign;
    const [a] = c.activeMission!.squadIds;
    const rep = report(c, 'success', { [a]: { kills: 100 } }, { sample: 7 });
    const r = ok(applyMissionReport(c, rep));
    const s = r.campaign.roster.find((x) => x.id === a)!;
    const xp = MISSION_XP.killCap + MISSION_XP.bonus.success + MISSION_XP.storySuccess + MISSION_XP.noLoss; // 스토리 성공 + 전사자 없음
    expect(r.debrief.xpGained[a]).toBe(xp);
    expect(s).toMatchObject({ kills: 100, missions: 1, shotsFired: 40, shotsHit: 25 });
    expect(s.xp).toBe(xp);
    expect(s.rank).toBe(xp >= RANK_XP[1] ? 1 : 0);
    expect(r.debrief.promotions.some((p) => p.soldierId === a)).toBe(xp >= RANK_XP[1]);
    // 챕터 1 보장 노획물: 에너지 시료(G1 재료) + 군집체·침공 지휘체 유해 (런 노획 보고가 없어도 첫 해부를 할 수 있다)
    const ch1Loot = { 'artifact:energy-sample': 1, 'specimen:chaser': 1, 'specimen:invasion_leader': 1 };
    expect(r.debrief.loot).toEqual(ch1Loot);
    expect(r.campaign.stores).toEqual(ch1Loot);
    const reward = STORY_MISSIONS[0].rewards.sample ?? 0;
    expect(r.campaign.materials.sample).toBe(c.materials.sample + reward + 7);
    expect(r.debrief.materials.sample).toBe(reward + 7);
    expect(r.campaign.storyProgress).toBe(1);
    expect(r.debrief.storyAdvanced).toBe(true);
    expect(r.campaign.activeMission).toBeNull();
    expect(r.campaign.missionsFlown).toBe(1);
    // 챕터 2는 G1(침공 신호 분석)을 끝내야 목록에 나온다
    expect(r.campaign.missions.some((m) => m.story)).toBe(false);
    expect(nextStoryMission(r.campaign)).toMatchObject({ def: { chapterId: 'ch2-crash-site' }, gate: { met: false, missingResearch: ['story:signal-analysis'] } });
    expect(r.campaign.log).toEqual([{ missionNumber: 1, missionId: 'story_1', title: '첫 신호', story: true, outcome: 'success', kia: 0 }]);
  });

  it('같은 보고는 두 번 반영되지 않는다, 잘못된 보고는 거부', () => {
    const l = launchStory(newCampaign(31));
    const c = l.campaign;
    const rep = report(c, 'success');
    expect(err(applyMissionReport(c, { ...rep, missionId: 'other' }))).toBe('mission_mismatch');
    expect(err(applyMissionReport(c, { ...rep, soldiers: rep.soldiers.slice(1) }))).toBe('report_mismatch');
    expect(err(applyMissionReport(c, { ...rep, soldiers: [...rep.soldiers.slice(1), { ...rep.soldiers[1] }] }))).toBe('report_mismatch');
    const done = ok(applyMissionReport(c, rep)).campaign;
    expect(err(applyMissionReport(done, rep))).toBe('no_active_mission');
  });

  it('전사: 명단 삭제(경험치·계급 소실), 추모 등록, 장비 분실', () => {
    let c = rich(newCampaign(41));
    const victim = c.roster[0];
    victim.xp = 700;
    victim.rank = 5;
    victim.nickname = '매눈';
    victim.kills = 50;
    victim.missions = 4;
    victim.classId = 'sniper';
    c = ok(equip(c, victim.id, 'item', 'grenade')).campaign;
    const stockBefore = c.inventory.grenade;
    c = launchStory(c).campaign;
    const r = ok(applyMissionReport(c, report(c, 'success', { [victim.id]: { outcome: 'kia', kills: 5 } })));
    expect(r.campaign.roster.some((s) => s.id === victim.id)).toBe(false);
    expect(r.campaign.memorial).toEqual([
      { id: victim.id, name: victim.name, nickname: '매눈', classId: 'sniper', rank: 5, officer: true, kills: 55, missions: 5, missionId: 'story_1', missionTitle: '첫 신호', missionNumber: 1 },
    ]);
    expect(r.debrief.kia).toHaveLength(1);
    expect(r.debrief.lostItems).toEqual(['grenade']);
    expect(r.campaign.inventory.grenade).toBe(stockBefore);
    expect(r.debrief.xpGained[victim.id]).toBeUndefined();
    expect(r.campaign.log[0].kia).toBe(1);
  });

  it('부상: 기간은 쓰러진 횟수·받은 피해에 비례, 출격하지 않은 작전마다 회복', () => {
    const w = (damageTaken: number, downedCount: number) => woundDuration({ id: 'x', outcome: 'wounded', kills: 0, damageTaken, downedCount, shotsFired: 0, shotsHit: 0 });
    expect(w(0, 1)).toBe(2);
    expect(w(250, 2)).toBe(5);
    expect(w(9999, 9)).toBe(5);
    expect(w(-5, NaN)).toBe(1);

    let c = newCampaign(51, { rosterSize: 8 });
    c = launchStory(c).campaign;
    const [hurt] = c.activeMission!.squadIds;
    let r = ok(applyMissionReport(c, report(c, 'success', { [hurt]: { outcome: 'wounded', downedCount: 1 } })));
    expect(r.debrief.wounded).toEqual([{ soldierId: hurt, missions: 2 }]);
    let s = r.campaign.roster.find((x) => x.id === hurt)!;
    expect(s).toMatchObject({ status: 'wounded', woundMissions: 2 });
    // 부상자 빼고 다시 두 번 출격
    for (let i = 0; i < 2; i++) {
      c = r.campaign;
      const squad = c.roster.filter((x) => x.status === 'ready').slice(0, 4).map((x) => x.id);
      expect(squad).not.toContain(hurt);
      c = ok(chooseMission(c, c.missions[0].id, squad)).campaign;
      r = ok(applyMissionReport(c, report(c, 'success')));
      s = r.campaign.roster.find((x) => x.id === hurt)!;
    }
    expect(s).toMatchObject({ status: 'ready', woundMissions: 0 });
    expect(r.debrief.recovered).toContain(hurt);
  });

  it('철수: 수거 자원만, 위협도 상승, 스토리 그대로 / 전멸: 자원 없음, 위협도 더 상승', () => {
    let c = launchStory(newCampaign(61)).campaign;
    const a = ok(applyMissionReport(c, report(c, 'aborted', {}, { alloy: 4 })));
    expect(a.debrief.materials).toEqual({ alloy: 4 });
    expect(a.campaign.threat).toBe(THREAT.onAborted);
    expect(a.campaign.storyProgress).toBe(0);
    expect(a.debrief.xpGained[c.activeMission!.squadIds[0]]).toBe(10 + MISSION_XP.bonus.aborted);
    expect(a.campaign.missions.find((m) => m.story)?.chapterId).toBe('ch1-first-signal'); // 재도전 가능

    c = launchStory(a.campaign).campaign;
    const all = Object.fromEntries(c.activeMission!.squadIds.map((id) => [id, { outcome: 'kia' as const }]));
    const f = ok(applyMissionReport(c, report(c, 'failed', all, { sample: 50 })));
    expect(f.debrief.materials).toEqual({});
    expect(f.campaign.threat).toBe(THREAT.onAborted + THREAT.onFailed);
    expect(f.campaign.memorial).toHaveLength(4);
    expect(f.campaign.roster).toHaveLength(a.campaign.roster.length - 4);
  });

  it('일반 미션 성공은 위협도를 1 낮추고, 종류별 확장 재료(포획: 파편)를 준다', () => {
    let c = newCampaign(73);
    c.missions = c.missions.map((m) => (m.story ? m : { ...m, kind: 'capture' as const }));
    const g = c.missions.find((m) => !m.story)!;
    c = ok(chooseMission(c, g.id, squadOf(c))).campaign;
    const threat = c.threat;
    expect(threat).toBeGreaterThan(0);
    const r = ok(applyMissionReport(c, report(c, 'success')));
    expect(r.campaign.threat).toBe(threat + THREAT.onGeneralSuccess);
    expect(r.debrief.threatDelta).toBe(THREAT.onGeneralSuccess);
    expect(r.debrief.loot).toEqual({ fragment: 2 * g.difficulty });
    expect(r.campaign.stores.fragment).toBe(2 * g.difficulty);
  });

  it('사격·명중 수는 누적되고, 명중은 사격을 넘지 않는다', () => {
    let c = launchStory(newCampaign(74)).campaign;
    const [a] = c.activeMission!.squadIds;
    c = ok(applyMissionReport(c, report(c, 'success', { [a]: { shotsFired: 10, shotsHit: 99 } }))).campaign;
    expect(c.roster.find((s) => s.id === a)).toMatchObject({ shotsFired: 10, shotsHit: 10 });
  });

  it('훈련 과제: 부상 기간 단축, 처치 경험치 상한 증가', () => {
    let c = newCampaign(76);
    c.training = ['training_field_rehab', 'training_after_action'];
    c = launchStory(c).campaign;
    const [a, b] = c.activeMission!.squadIds;
    const r = ok(applyMissionReport(c, report(c, 'success', { [a]: { kills: 200 }, [b]: { outcome: 'wounded', downedCount: 2 } })));
    expect(r.debrief.xpGained[a]).toBe(MISSION_XP.killCap + 10 + MISSION_XP.bonus.success + MISSION_XP.storySuccess + MISSION_XP.noLoss);
    expect(r.debrief.wounded).toEqual([{ soldierId: b, missions: 2 }]); // 1 + 2 - 1
  });

  it('훈련 과제: 출혈 시간 연장은 RunLaunch.campaignMods 로 넘어간다', () => {
    const base = newCampaign(77);
    expect(launchStory(base).launch.campaignMods).toBeUndefined(); // 보정 없으면 필드도 없다
    const c = { ...base, training: ['training_bleed_control'] };
    expect(launchStory(c).launch.campaignMods).toEqual({ bleedOutBonusSec: 10 });
  });

  it('일반 미션을 다 쓰면 새 일반 미션이 생긴다', () => {
    let c = newCampaign(71);
    const g = c.missions.find((m) => !m.story)!;
    c = ok(chooseMission(c, g.id, squadOf(c))).campaign;
    expect(c.missions.some((m) => !m.story)).toBe(false);
    const r = ok(applyMissionReport(c, report(c, 'success')));
    const generals = r.campaign.missions.filter((m) => !m.story);
    expect(generals.length).toBeGreaterThanOrEqual(2);
    expect(generals.every((m) => m.id !== g.id)).toBe(true);
    expect(r.debrief.storyAdvanced).toBe(false);
    expect(Object.keys(r.debrief.materials).length).toBeGreaterThan(0);
  });

  it('작전 1회 = 3일만큼 연구가 진행되어 디브리핑에 완료가 뜬다', () => {
    let c = newCampaign(81);
    c.stores['specimen:chaser'] = 1;
    c.staffing.scientists = 10; // 하루 10 RP → 외계 생체 기초(20 RP)는 둘째 날 완료
    c = ok(startResearch(c, 'autopsy:chaser')).campaign;
    c = launchStory(c).campaign;
    const r = ok(applyMissionReport(c, report(c, 'success')));
    expect(r.debrief.researchCompleted).toEqual(['autopsy:chaser']);
    expect(r.campaign.research.done).toContain('autopsy:chaser');
    expect(r.campaign.day).toBe(3);
  });

  it('스토리 관문: 조건을 채워야 다음 스토리 미션이 나온다 (G2 = 추락선 잔해 분석 + 외계 생체 기초 + 제압 충격기 + 격리 수용실)', () => {
    const c = newCampaign(92);
    c.storyProgress = 2;
    refreshMissions(c, false);
    const next = nextStoryMission(c)!;
    expect(next.def.number).toBe(3);
    expect(next.playable).toBe(true);
    expect(next.gate).toMatchObject({
      gate: 2,
      met: false,
      missingResearch: ['story:wreck-analysis', 'autopsy:chaser', 'equipment:stun-device'],
      missingFacilities: ['containment'],
    });
    expect(c.missions.some((m) => m.story)).toBe(false);
    c.research.done.push('story:wreck-analysis', 'autopsy:chaser', 'equipment:stun-device');
    expect(nextStoryMission(c)!.gate).toMatchObject({ met: false, missingResearch: [], missingFacilities: ['containment'] }); // 해금만으로는 부족
    c.base = withFacilities(c, 'containment').base;
    expect(nextStoryMission(c)!.gate.met).toBe(true);
    refreshMissions(c, false);
    expect(c.missions.find((m) => m.story)?.chapterId).toBe('ch3-hunt');
  });

  it('G1: 침공 신호 분석이 필요하고, 첫 격추는 전략층 전까지 검사하지 않고 표시만 한다', () => {
    const c = newCampaign(93);
    c.storyProgress = 1;
    expect(nextStoryMission(c)!.gate).toMatchObject({ gate: 1, met: false, missingResearch: ['story:signal-analysis'], pendingStrategy: '첫 비행체 격추 (요격 공중전)' });
    c.research.done.push('story:signal-analysis');
    expect(nextStoryMission(c)!.gate).toMatchObject({ gate: 1, met: true, pendingStrategy: '첫 비행체 격추 (요격 공중전)' });
  });

  it('챕터 데이터가 없는 스토리 미션은 목록에 없고 "준비 중"으로 알린다', () => {
    const c = newCampaign(91);
    c.storyProgress = 3; // 챕터 4는 아직 시뮬레이션에 없다
    refreshMissions(c, false);
    const next = nextStoryMission(c)!;
    expect(next.def.number).toBe(4);
    expect(next.playable).toBe(false);
    expect(c.missions.some((m) => m.story)).toBe(false);
    expect(c.missions.length).toBeGreaterThanOrEqual(2);
  });

  it('출격 중 새로고침: abandonActiveMission 은 전원 무사 철수로 처리', () => {
    const c = launchStory(newCampaign(95)).campaign;
    const r = ok(abandonActiveMission(c));
    expect(r.debrief.outcome).toBe('aborted');
    expect(r.campaign.activeMission).toBeNull();
    expect(r.campaign.memorial).toHaveLength(0);
    expect(err(abandonActiveMission(r.campaign))).toBe('no_active_mission');
  });

  it('결정성: 같은 시드·같은 행동이면 같은 결과', () => {
    const play = (): string => {
      let c = newCampaign(123);
      for (let i = 0; i < 6; i++) {
        const m = c.missions[c.missions.length - 1];
        c = ok(chooseMission(c, m.id, squadOf(c))).campaign;
        c = ok(applyMissionReport(c, report(c, 'success', {}, { sample: 3 }))).campaign;
      }
      return JSON.stringify(c);
    };
    expect(play()).toBe(play());
  });
});

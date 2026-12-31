// 연구 규칙(docs/design/05-research.md): 속도 공식, 크레딧, 전환·대기열, 하루 1건 완료, 해금·시설, 연구 재료(노획) 반영.
import { describe, expect, it } from 'vitest';
import { findResearch } from '../src/content/research';
import type { MissionReport, RunLoot } from '../src/squad/contract';
import {
  applyMissionReport,
  builtFacilities,
  chooseMission,
  craft,
  dequeueResearch,
  enqueueResearch,
  isUnlocked,
  listResearch,
  newCampaign,
  passDays,
  requiredRp,
  researchPointsPerDay,
  researchStatus,
  researchView,
  startResearch,
  type CampaignState,
} from '../src/meta';
import { refreshMissions } from '../src/meta/missions';
import { err, ok, rich, withFacilities } from './meta-helpers';

function def(id: string) {
  const d = findResearch(id);
  if (!d) throw new Error(id);
  return d;
}

function base(seed = 1): CampaignState {
  return rich(newCampaign(seed));
}

describe('연구 속도와 필요 연구량', () => {
  it('일일 연구량 = (과학자 + 앞의 10명까지 한 번 더) × (1 + 0.2 × 연구동 + 0.1 × 인접 쌍)', () => {
    expect(researchPointsPerDay({ scientists: 5, labs: 0, labAdjacency: 0 })).toBe(10);
    expect(researchPointsPerDay({ scientists: 10, labs: 1, labAdjacency: 0 })).toBe(24);
    expect(researchPointsPerDay({ scientists: 10, labs: 2, labAdjacency: 1 })).toBe(30);
    expect(researchPointsPerDay({ scientists: 15, labs: 0, labAdjacency: 0 })).toBe(25); // 11명째부터는 한 번만
    expect(researchPointsPerDay({ scientists: 0, labs: 3, labAdjacency: 2 })).toBe(0);
  });

  it('크레딧 하나당 50%, 겹치면 곱, 하한 25%. all 은 모든 연구에 맞는다', () => {
    const c = base();
    const laser = def('tier:laser');
    expect(requiredRp(c, laser)).toBe(60);
    c.research.credits = ['laser'];
    expect(requiredRp(c, laser)).toBe(30);
    c.research.credits = ['laser', 'armor'];
    expect(requiredRp(c, laser)).toBe(30); // 분야가 다른 크레딧은 적용되지 않는다
    c.research.credits = ['laser', 'all'];
    expect(requiredRp(c, laser)).toBe(15);
    c.research.credits = ['laser', 'laser', 'all'];
    expect(requiredRp(c, laser)).toBe(15); // 하한 25%
  });

  it('다른 연구 보정: 선봉 돌파체 해부 → 추락선 잔해 분석 −20%, 근원 좌표 계산은 보정이 곱으로 겹친다', () => {
    const c = base();
    expect(requiredRp(c, def('story:wreck-analysis'))).toBe(40);
    c.research.done.push('autopsy:invasion_leader');
    expect(requiredRp(c, def('story:wreck-analysis'))).toBe(32);
    expect(requiredRp(c, def('story:source-coordinates'))).toBe(120);
    c.research.done.push('interrogate:controller', 'interrogate:nest_controller');
    expect(requiredRp(c, def('story:source-coordinates'))).toBeCloseTo(120 * 0.8 * 0.8);
  });
});

describe('목록·상태·시작', () => {
  it('해부·심문·스토리 연구는 재료가 있을 때만 보인다', () => {
    const c = base();
    const ids = () => listResearch(c).map((v) => v.def.id);
    expect(ids()).not.toContain('autopsy:chaser');
    expect(ids()).toContain('analysis:fragments');
    expect(ids()).not.toContain('story:signal-analysis');
    c.stores['specimen:chaser'] = 1;
    expect(ids()).toContain('autopsy:chaser');
    expect(err(startResearch(c, 'autopsy:runner'))).toBe('locked'); // 보이지 않는 연구
  });

  it('상태: 선행 미충족 locked, 재료 부족 blocked, 착수 가능 available', () => {
    const c = newCampaign(2);
    expect(researchStatus(c, def('tier:laser'))).toBe('locked');
    expect(researchStatus(c, def('analysis:fragments'))).toBe('blocked'); // 파편 10 필요
    c.stores.fragment = 10;
    expect(researchStatus(c, def('analysis:fragments'))).toBe('available');
  });

  it('시작하면 재료를 한 번 낸다. 바꿔도 진행도가 남고, 다시 시작할 때 재료를 내지 않는다', () => {
    let c = base();
    c.stores['specimen:chaser'] = 1;
    c = ok(startResearch(c, 'autopsy:chaser')).campaign;
    expect(c.stores['specimen:chaser']).toBeUndefined();
    c = ok(passDays(c, 1)).campaign; // 10 RP
    c = ok(startResearch(c, 'analysis:alloy')).campaign;
    expect(c.materials.alloy).toBe(9999 - 5);
    expect(c.research).toMatchObject({ active: 'analysis:alloy', started: { 'autopsy:chaser': 10, 'analysis:alloy': 0 } });
    c = ok(startResearch(c, 'autopsy:chaser')).campaign; // 유해가 없어도 이미 착수한 연구라 다시 시작할 수 있다
    expect(c.materials.alloy).toBe(9999 - 5);
    expect(researchView(c, def('autopsy:chaser'))).toMatchObject({ progress: 10, required: 20, daysLeft: 1, paid: true });
    const r = ok(passDays(c, 1));
    expect(r.completed).toEqual(['autopsy:chaser']);
    expect(err(startResearch(r.campaign, 'autopsy:chaser'))).toBe('research_done');
  });

  it('재료 부족·잠김·알 수 없는 연구', () => {
    const c = newCampaign(2);
    expect(err(startResearch(c, 'analysis:fragments'))).toBe('not_enough_materials');
    expect(err(startResearch(c, 'tier:laser'))).toBe('locked');
    expect(err(startResearch(c, 'nope'))).toBe('unknown_item');
  });

  it('노획 무기 분석은 어떤 노획 무기든 하나를 쓴다 (weapon:*)', () => {
    let c = base();
    c.research.done.push('analysis:fragments', 'analysis:alloy', 'tier:laser');
    expect(researchStatus(c, def('analysis:captured-weapon'))).toBe('blocked');
    c.stores['weapon:trooper'] = 1;
    c.stores['weapon:warden'] = 2;
    c = ok(startResearch(c, 'analysis:captured-weapon')).campaign;
    expect(c.stores['weapon:trooper']).toBeUndefined(); // 이름순으로 trooper 를 먼저 쓴다
    expect(c.stores['weapon:warden']).toBe(2);
  });
});

describe('대기열과 시간 진행', () => {
  it('대기열 3칸, 중복·초과 거부, 빼기', () => {
    let c = base();
    c = ok(startResearch(c, 'analysis:alloy')).campaign;
    expect(err(enqueueResearch(c, 'analysis:alloy'))).toBe('already_queued');
    c.stores.fragment = 99;
    c.stores['specimen:chaser'] = 1;
    c.stores['specimen:runner'] = 1;
    c.stores['specimen:brute'] = 1;
    for (const id of ['analysis:fragments', 'autopsy:chaser', 'autopsy:runner']) c = ok(enqueueResearch(c, id)).campaign;
    expect(err(enqueueResearch(c, 'autopsy:brute'))).toBe('queue_full');
    expect(err(enqueueResearch(c, 'tier:laser'))).toBe('locked');
    c = ok(dequeueResearch(c, 'autopsy:chaser')).campaign;
    expect(c.research.queue).toEqual(['analysis:fragments', 'autopsy:runner']);
    expect(err(dequeueResearch(c, 'autopsy:chaser'))).toBe('not_queued');
  });

  it('하루에 하나만 끝나고, 남은 연구량은 대기열 다음 연구로 넘어간다. 재료가 모자란 항목은 건너뛴다', () => {
    let c = newCampaign(3);
    c.materials.alloy = 5;
    c.staffing.scientists = 20; // 하루 30 RP
    c.stores['specimen:chaser'] = 1;
    c.stores['specimen:runner'] = 1;
    c = ok(startResearch(c, 'analysis:alloy')).campaign; // 25 RP, 합금 5를 씀
    c = ok(enqueueResearch(c, 'analysis:fragments')).campaign; // 파편이 없어 건너뜀
    c = ok(enqueueResearch(c, 'autopsy:chaser')).campaign; // 20 RP
    c = ok(enqueueResearch(c, 'autopsy:runner')).campaign; // 20 RP
    let r = ok(passDays(c, 1));
    expect(r.completed).toEqual(['analysis:alloy']);
    expect(r.campaign.research.active).toBe('autopsy:chaser');
    expect(r.campaign.research.started['autopsy:chaser']).toBe(5); // 30 − 25
    expect(r.campaign.research.queue).toEqual(['analysis:fragments', 'autopsy:runner']);
    r = ok(passDays(r.campaign, 2));
    expect(r.completed).toEqual(['autopsy:chaser', 'autopsy:runner']);
    expect(r.campaign.day).toBe(3);
    expect(r.campaign.research.active).toBeNull();
    expect(r.campaign.research.queue).toEqual(['analysis:fragments']);
  });

  it('완료 효과: 해금 키, 시설 건설 허가(완공은 기지 공사), 제작 가능 장비', () => {
    let c = base();
    c.stores['specimen:chaser'] = 1;
    expect(err(craft(c, 'stun_device'))).toBe('locked');
    c = ok(startResearch(c, 'autopsy:chaser')).campaign;
    c = ok(passDays(c, 4)).campaign;
    expect(isUnlocked(c, 'codex:chaser')).toBe(true);
    expect(isUnlocked(c, 'facility:containment')).toBe(true);
    expect(builtFacilities(c)).toEqual(['power', 'uplink', 'lift']); // 해금만으로는 지어지지 않는다
    c = ok(startResearch(c, 'equipment:stun-device')).campaign;
    c = ok(passDays(c, 5)).campaign;
    expect(c.research.done).toEqual(['autopsy:chaser', 'equipment:stun-device']);
    expect(ok(craft(c, 'stun_device')).campaign.inventory.stun_device).toBe(1);
  });

  it('심문: 격리 수용실이 있어야 하고, 끝나면 크레딧을 얻어 관련 연구가 빨라진다', () => {
    let c = base();
    c.stores['captive:warden'] = 1;
    expect(researchStatus(c, def('interrogate:warden'))).toBe('locked');
    c.research.done.push('autopsy:chaser');
    expect(researchStatus(c, def('interrogate:warden'))).toBe('locked'); // 해금만으로는 부족, 수용실 완공 필요
    c = withFacilities(c, 'containment');
    c = ok(startResearch(c, 'interrogate:warden')).campaign;
    expect(c.stores['captive:warden']).toBeUndefined(); // 포로는 소모된다
    const r = ok(passDays(c, 8));
    expect(r.completed).toEqual(['interrogate:warden']);
    expect(r.campaign.research.credits).toEqual(['laser']);
    expect(requiredRp(r.campaign, def('tier:laser'))).toBe(30);
    expect(isUnlocked(r.campaign, 'chapter:ch4-night-of-fear')).toBe(true); // G3
  });
});

describe('작전 노획 반영 (05 7절)', () => {
  function run(c: CampaignState, outcome: MissionReport['outcome'], loot?: RunLoot, kind?: 'recover') {
    if (kind) c.missions = c.missions.map((m) => (m.story ? m : { ...m, kind }));
    const g = c.missions.find((m) => !m.story)!;
    const l = ok(chooseMission(c, g.id, c.roster.slice(0, 2).map((s) => s.id))).campaign;
    const report: MissionReport = {
      missionId: g.id,
      outcome,
      soldiers: l.activeMission!.squadIds.map((id) => ({ id, outcome: 'ok', kills: 5, damageTaken: 0, downedCount: 0, shotsFired: 10, shotsHit: 5 })),
      materialsGained: {},
      timeSec: 100,
    };
    if (loot) report.loot = loot;
    return { offer: g, r: ok(applyMissionReport(l, report)) };
  }

  const LOOT: RunLoot = {
    killsByEnemy: { chaser: 120, runner: 3, host: 4, brute: 0, ghost: 9 },
    explosiveKillsByEnemy: { chaser: 30 },
    captives: ['warden', 'trooper', 'spitter', 'chaser'],
    items: { fragment: 6, rare: 1, 'artifact:comm-device': 1, sample: 50, 'specimen:chaser': 1, 'specimen:runner': 1, 'specimen:host': 1, 'weapon:warden': 1, 'weapon:chaser': 1, 'captive:linker': 1, 'craft:ufo-nav': 1, 'craft:nest-key': 1 },
  };

  it('회수 재료는 보고 그대로(유해·노획 무기 포함, 처치 수로 계산하지 않음), 포로는 수용 한도까지·넘치면 유해, 강습체는 투척탄', () => {
    const c = withFacilities(newCampaign(11), 'containment'); // 격리 수용실 (자리 2)
    const { offer, r } = run(c, 'aborted', LOOT, 'recover');
    expect(offer.story).toBe(false);
    expect(r.debrief.loot).toEqual({
      'captive:warden': 1,
      'captive:trooper': 1,
      'specimen:spitter': 1, // 수용실이 가득 차 유해로
      fragment: 6,
      rare: 1,
      'artifact:comm-device': 1,
      'specimen:chaser': 1,
      'specimen:runner': 1,
      'weapon:warden': 1,
      'craft:ufo-nav': 1,
      // 숙주 유해·무장하지 않은 적의 노획 무기·items 의 포로·제작법 키·기본 재료는 무시
    });
    expect(r.debrief.captivesConverted).toEqual(['spitter']);
    expect(r.debrief.items).toEqual({ alien_grenade: 2 });
    expect(r.campaign.inventory.alien_grenade).toBe(2);
    expect(r.campaign.materials.sample).toBe(c.materials.sample); // loot.items 의 기본 재료는 무시 (materialsGained 로 보낸다)
  });

  it('수용실이 없으면 포로는 모두 유해가 되고, 전멸이면 아무것도 없다', () => {
    const { r } = run(newCampaign(12), 'aborted', { killsByEnemy: {}, explosiveKillsByEnemy: {}, captives: ['warden'], items: {} });
    expect(r.debrief.loot).toEqual({ 'specimen:warden': 1 });
    expect(r.debrief.captivesConverted).toEqual(['warden']);
    const failed = run(newCampaign(12), 'failed', LOOT).r;
    expect(failed.debrief.loot).toEqual({});
  });

  it('성공한 일반 미션은 확장 재료 보상을 더 받는다 (철수는 없음)', () => {
    const { offer, r } = run(newCampaign(13), 'success', undefined, 'recover');
    expect(r.debrief.loot).toEqual({ fragment: 2 * offer.difficulty, rare: offer.difficulty });
  });

  it('스토리 보장 노획물은 런이 이미 보고한 만큼은 더 주지 않는다 (챕터 3: 지휘 개체 포로·노획 무기)', () => {
    const r0 = newCampaign(14);
    r0.storyProgress = 2;
    r0.research.done.push('story:wreck-analysis', 'autopsy:chaser', 'equipment:stun-device');
    r0.base = withFacilities(r0, 'containment').base;
    refreshMissions(r0, false);
    const ch3 = r0.missions.find((m) => m.story)!;
    expect(ch3.chapterId).toBe('ch3-hunt');
    const l = ok(chooseMission(r0, ch3.id, [r0.roster[0].id])).campaign;
    const r = ok(applyMissionReport(l, {
      missionId: ch3.id, outcome: 'success', materialsGained: {}, timeSec: 1,
      soldiers: [{ id: r0.roster[0].id, outcome: 'ok', kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0 }],
      loot: { killsByEnemy: {}, explosiveKillsByEnemy: {}, captives: ['warden'], items: {} },
    }));
    expect(r.debrief.loot).toEqual({ 'captive:warden': 1, 'weapon:warden': 1 });
    expect(r.campaign.storyProgress).toBe(3);
    // 다음 관문: 지휘 개체 심문
    expect(listResearch(r.campaign).find((v) => v.def.id === 'interrogate:warden')?.status).toBe('available');
  });
});

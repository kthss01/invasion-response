// 미션 시한과 캠페인 시계 (결정 51의 5: 시한이 일 단위로 계산되어 실제 시각과 어긋나고, 출격하면 3일이 지나
// 48시간짜리 추락지가 사라지던 문제의 재현·회귀 테스트)
import { describe, expect, it } from 'vitest';
import { CAMPAIGN_START_HOUR, MISSION_HOURS } from '../src/content/research';
import { STRATEGY_EVENTS } from '../src/content/strategy';
import { applyAirReport, applyMissionReport, chooseMission, newCampaign, nowHour, parseSave, passDays, passHours, serializeSave, startResearch } from '../src/meta';
import type { CampaignState } from '../src/meta';
import type { AirReport, MissionReport } from '../src/squad/contract';
import { ok } from './meta-helpers';
import { ensureFirstScout } from '../src/meta/strategy';

function withContact(c: CampaignState): CampaignState {
  const out = structuredClone(c);
  out.contacts.push({ id: 'ufo_t', ufoClass: 'scoutSmall', bossHpFrac: 1, detectedDay: out.day, endsDay: out.day + 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' });
  return out;
}

function shotDown(c: CampaignState): AirReport {
  return {
    contactId: 'ufo_t',
    interceptorId: c.interceptors[0].id,
    outcome: 'shotDown',
    hullAfter: c.interceptors[0].hullMax,
    bossHpFracAfter: 0,
    escortKills: 0,
    damageTaken: 0,
    disruptorKill: false,
    crashSite: { ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 },
    timeSec: 60,
  };
}

function success(c: CampaignState): MissionReport {
  const ids = c.activeMission!.squadIds;
  return {
    missionId: c.activeMission!.offer.id,
    outcome: 'success',
    soldiers: ids.map((id) => ({ id, outcome: 'ok', kills: 10, damageTaken: 0, downedCount: 0, shotsFired: 50, shotsHit: 30 })),
    materialsGained: {},
    timeSec: 300,
  };
}

describe('캠페인 시계 (시간 단위)', () => {
  it('새 캠페인은 시작 시각에서 출발하고 nowHour = day × 24 + hour', () => {
    const c = newCampaign(1);
    expect(c.hour).toBe(CAMPAIGN_START_HOUR);
    expect(nowHour(c)).toBe(c.day * 24 + CAMPAIGN_START_HOUR);
  });

  it('passHours: 자정을 한 번 넘으면 하루 진행이 한 번 돌고 시각이 이어진다', () => {
    const c = newCampaign(1);
    c.hour = 20;
    const r = ok(passHours(c, 6));
    expect(r.campaign.day).toBe(c.day + 1);
    expect(r.campaign.hour).toBe(2);
    const r2 = ok(passHours(r.campaign, 5));
    expect(r2.campaign.day).toBe(c.day + 1);
    expect(r2.campaign.hour).toBe(7);
  });

  it('passDays(n) = passHours(24n): 시각은 그대로, 날짜만 n 일', () => {
    const c = newCampaign(1);
    c.hour = 15;
    const r = ok(passDays(c, 2));
    expect(r.campaign.day).toBe(c.day + 2);
    expect(r.campaign.hour).toBe(15);
  });

  it('저장·불러오기는 시각을 보존한다', () => {
    const c = newCampaign(1);
    c.hour = 17;
    const loaded = parseSave(serializeSave(c, 'now'));
    expect(loaded.status).toBe('success');
    if (loaded.status === 'success') expect(loaded.campaign.hour).toBe(17);
  });
});

describe('미션 시한 (재현)', () => {
  it('추락지 48시간은 격추한 실제 시각부터 센다 (예전: 그날 0시부터라 20시에 격추하면 28시간뿐)', () => {
    const c = withContact(newCampaign(4));
    c.hour = 20;
    const r = ok(applyAirReport(c, shotDown(c)));
    expect(r.debrief.crashMission!.expiresAtHour).toBe(c.day * 24 + 20 + 48);
  });

  it('48시간 추락지는 다른 지상 작전 한 번을 다녀와도 남는다 (예전: 작전 1회 = 3일이라 사라졌다)', () => {
    const c = withContact(newCampaign(4));
    const r = ok(applyAirReport(c, shotDown(c)));
    const crashId = r.debrief.crashMission!.id;
    const other = r.campaign.missions.find((m) => m.origin === 'abduction')!;
    const chosen = ok(chooseMission(r.campaign, other.id, [r.campaign.roster[0].id])).campaign;
    const back = ok(applyMissionReport(chosen, success(chosen))).campaign;
    expect(nowHour(back)).toBe(nowHour(c) + MISSION_HOURS);
    expect(back.missions.some((m) => m.id === crashId)).toBe(true);
  });

  it('시한은 자정이 아니라 그 시각에 끝난다: 추락지는 조용히, 납치는 미대응 처리(공포)와 함께', () => {
    const c = withContact(newCampaign(4));
    c.hour = 9;
    const r = ok(applyAirReport(c, shotDown(c)));
    const crash = r.debrief.crashMission!;
    const abduction = r.campaign.missions.find((m) => m.origin === 'abduction')!;
    const cc = structuredClone(r.campaign);
    // 둘 다 지금부터 5시간 뒤 끝나게 둔다 (같은 날 안)
    for (const m of cc.missions) if (m.id === crash.id || m.groupId === abduction.groupId) m.expiresAtHour = nowHour(cc) + 5;
    const before = ok(passHours(cc, 4));
    expect(before.campaign.missions.some((m) => m.id === crash.id)).toBe(true);
    const after = ok(passHours(before.campaign, 1));
    expect(after.campaign.day).toBe(cc.day);
    expect(after.campaign.missions.some((m) => m.id === crash.id)).toBe(false);
    expect(after.campaign.missions.some((m) => m.groupId === abduction.groupId)).toBe(false);
    expect(after.strategyEvents.some((e) => e.kind === 'missionIgnored' && e.origin === 'abduction')).toBe(true);
  });

  it('전략층 사건의 시한은 생긴 시각부터 센다: 하루 진행에서 생긴 납치는 그날 0시 + 시한', () => {
    let c = newCampaign(4);
    c.missions = [];
    // 다음 납치가 생기는 날까지 하루씩 진행
    for (let i = 0; i < 40 && !c.missions.some((m) => m.origin === 'abduction'); i++) c = ok(passDays(c, 1)).campaign;
    const a = c.missions.find((m) => m.origin === 'abduction')!;
    expect(a.expiresAtHour).toBe(c.day * 24 + STRATEGY_EVENTS.abductionDeadlineHours);
    // 다른 작전 한 번(MISSION_HOURS)을 다녀와도 12시간 이상 남는다
    expect(STRATEGY_EVENTS.abductionDeadlineHours).toBeGreaterThanOrEqual(MISSION_HOURS + 12);
  });
});

describe('첫 격추 관문 보장 정찰선 (결정 51의 6)', () => {
  it('1장 뒤 격추가 없고 요격할 접촉이 없으면 본부 지역에 탐지된 작은 정찰선이 나오고, 놓치면 다시 나온다', () => {
    let c = newCampaign(21);
    c.storyProgress = 1;
    c.contacts = [];
    const seen: string[] = [];
    for (let d = 0; d < 12; d++) {
      const r = ok(passDays(c, 1));
      for (const k of r.newContacts) if (k.id.startsWith('ufo_g1_')) seen.push(k.id);
      c = r.campaign;
      // 언제든 요격할 접촉이 하나는 있거나 곧 다시 생긴다 (최대 공백 = retryDays)
    }
    expect(seen.length).toBeGreaterThanOrEqual(2);
    const g1 = c.contacts.find((k) => k.id.startsWith('ufo_g1_')) ?? null;
    if (g1) expect(g1).toMatchObject({ ufoClass: 'scoutSmall', detected: true, purpose: 'scout', regionId: c.strategy.hqRegion });
  });

  it('1장 전, 이미 격추했거나 다른 접촉이 있으면 띄우지 않는다', () => {
    const c = newCampaign(22);
    c.contacts = [];
    c.storyProgress = 0;
    expect(ensureFirstScout(structuredClone(c))).toBeNull();
    const shot = structuredClone(c);
    shot.storyProgress = 1;
    shot.ufosShotDown = 1;
    expect(ensureFirstScout(shot)).toBeNull();
    const busy = structuredClone(c);
    busy.storyProgress = 1;
    busy.contacts.push({ id: 'ufo_x', ufoClass: 'abductor', bossHpFrac: 1, detectedDay: busy.day, endsDay: busy.day + 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' });
    expect(ensureFirstScout(busy)).toBeNull();
    const ready = structuredClone(c);
    ready.storyProgress = 1;
    expect(ensureFirstScout(ready)).toMatchObject({ ufoClass: 'scoutSmall', detected: true });
    expect(ensureFirstScout(ready)).toBeNull(); // 하나 있으면 더 띄우지 않는다
  });
});

describe('시간 진행 뒤 스토리 작전 갱신 (qa-ci 버그 보고 2)', () => {
  it('상황판에서 시간을 흘려 관문 연구가 끝나면 다른 작전을 다녀오지 않아도 스토리 작전이 나온다', () => {
    let c = newCampaign(31);
    c.storyProgress = 1;
    c.ufosShotDown = 1;
    c.missions = c.missions.filter((m) => !m.story);
    c.stores['artifact:energy-sample'] = 1;
    c = ok(startResearch(c, 'story:signal-analysis')).campaign;
    expect(c.missions.some((m) => m.story)).toBe(false);
    for (let d = 0; d < 20 && !c.research.done.includes('story:signal-analysis'); d++) c = ok(passDays(c, 1)).campaign;
    expect(c.research.done).toContain('story:signal-analysis');
    expect(c.missions.find((m) => m.story)?.chapterId).toBe('ch2-crash-site');
  });
});

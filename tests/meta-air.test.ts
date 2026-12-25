// 요격기·비행체 접촉·공중전 결과 (04 4.2~4.11): 시작 요격기, 접촉 일정, 출격, 결과 반영, 추락지·잔해 지대 미션, 저장
import { describe, expect, it } from 'vitest';
import { HULLS } from '../src/content/aircraft';
import { AIR_RUN } from '../src/content/airWaves';
import { CRASH_SITES, DAYS_PER_MONTH, DEBRIS_FIELDS, UFO_CONTACTS, UFO_NAMES } from '../src/content/ufos';
import {
  activeContacts,
  airLaunchFor,
  alienStage,
  applyAirReport,
  applyMissionReport,
  chooseMission,
  contactSchedule,
  gelCansFor,
  missionExtraRewards,
  newCampaign,
  parseSave,
  passDays,
  serializeSave,
  startingInterceptors,
  ufoClassesAt,
} from '../src/meta';
import type { CampaignState } from '../src/meta';
import type { AirReport, UfoClass } from '../src/squad/contract';
import { err, ok } from './meta-helpers';
import { legacyThreat, regionState } from '../src/meta/strategy';
import { PANIC } from './strategy-helpers';

function withContact(c: CampaignState, ufoClass: 'scoutSmall' | 'abductor' = 'scoutSmall'): CampaignState {
  const out = structuredClone(c);
  out.contacts.push({ id: 'ufo_t', ufoClass, bossHpFrac: 1, detectedDay: out.day, endsDay: out.day + 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' });
  return out;
}

function report(c: CampaignState, over: Partial<AirReport> = {}): AirReport {
  return {
    contactId: 'ufo_t',
    interceptorId: c.interceptors[0].id,
    outcome: 'shotDown',
    hullAfter: c.interceptors[0].hullMax,
    bossHpFracAfter: 0,
    escortKills: 12,
    damageTaken: 0,
    disruptorKill: false,
    crashSite: { ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 },
    timeSec: 70,
    ...over,
  };
}

/** 미사일로 끝내 공중에서 폭파한 결과 (src/air buildAirReport 가 만드는 모양) */
const BREAKUP: AirReport['crashSite'] = { ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: AIR_RUN.debrisExpiresHours, salvageFrac: 0, breakup: true };

describe('요격기와 접촉 생성', () => {
  it('새 캠페인은 기본 요격기 2기 (등급 값 ±5%, 호출명), 시드가 같으면 같다', () => {
    const c = newCampaign(21);
    expect(c.interceptors).toHaveLength(2);
    expect(c.interceptors).toEqual(newCampaign(21).interceptors);
    expect(c.interceptors).toEqual(startingInterceptors(21));
    const h = HULLS.interceptor;
    for (const i of c.interceptors) {
      expect(i).toMatchObject({ hullType: 'interceptor', weaponPart: 'air-cannon', missilePart: 'air-missile', status: 'ready', kills: 0, sorties: 0 });
      expect(i.hull).toBe(i.hullMax);
      expect(Math.abs(i.hullMax - h.hullMax)).toBeLessThanOrEqual(h.hullMax * 0.05 + 1);
      expect(Math.abs(i.speed - h.speed)).toBeLessThanOrEqual(h.speed * 0.05 + 1);
      expect(i.name).toMatch(/^\S+ \d$/);
    }
  });

  it('달마다 시드로 2~4기, 그 달 3일째부터, 진척 단계에 맞는 등급', () => {
    for (const month of [0, 1, 2, 5]) {
      const s = contactSchedule(7, month);
      expect(s).toEqual(contactSchedule(7, month));
      expect(s.length).toBeGreaterThanOrEqual(2);
      expect(s.length).toBeLessThanOrEqual(4);
      for (const x of s) {
        expect(x.day).toBeGreaterThanOrEqual(month * DAYS_PER_MONTH + UFO_CONTACTS.firstDayOfMonth);
        expect(x.day).toBeLessThan((month + 1) * DAYS_PER_MONTH);
        expect(ufoClassesAt(month)).toContain(x.ufoClass);
      }
    }
    expect(ufoClassesAt(0)).toEqual(['scoutSmall']);
    expect(ufoClassesAt(4)).toEqual(['scoutSmall', 'scoutLarge', 'abductor', 'transport', 'warship']);
  });

  it('날이 지나면 일정대로 접촉이 나타나고(지역·탐지는 전략층), 놓치면 사라지며 공포가 오른다', () => {
    const c = newCampaign(8);
    const schedule = contactSchedule(8, 0);
    const r = ok(passDays(c, DAYS_PER_MONTH - 1));
    const appeared = schedule.filter((s) => s.day <= DAYS_PER_MONTH - 1);
    // 탐지한 접촉만 새 접촉으로 알린다. 탐지하지 못한 접촉은 사라질 때 월말 공포 +1 로 쌓인다
    expect(r.newContacts.every((k) => k.detected === true && typeof k.regionId === 'string')).toBe(true);
    const hiddenOpen = r.campaign.contacts.filter((k) => k.detected === false).length;
    const hiddenGone = Object.values(r.campaign.strategy.undetected).reduce((a, b) => a + b, 0);
    expect(r.newContacts.length + hiddenOpen + hiddenGone).toBe(appeared.length);
    expect(activeContacts(r.campaign).every((k) => k.detected !== false)).toBe(true);
    expect(r.campaign.threat).toBe(legacyThreat(r.campaign.strategy));
    expect(alienStage(r.campaign)).toBe(0);
    expect(alienStage({ ...r.campaign, day: 65 })).toBe(2);
  });
});

describe('공중전 출격과 결과 (applyAirReport)', () => {
  it('출격: 접촉·요격기·정비 상태를 확인하고 AirLaunch 를 만든다', () => {
    const c = withContact(newCampaign(3));
    expect(err(airLaunchFor(c, 'nope', c.interceptors[0].id))).toBe('unknown_contact');
    expect(err(airLaunchFor(c, 'ufo_t', 'nope'))).toBe('unknown_interceptor');
    const r = ok(airLaunchFor(c, 'ufo_t', c.interceptors[0].id));
    expect(r.launch.contact).toEqual({ id: 'ufo_t', ufoClass: 'scoutSmall', bossHpFrac: 1 });
    expect(r.launch.interceptor).toEqual(c.interceptors[0]);
    expect(r.launch.alienStage).toBe(0);
    expect(r.campaign.rngCounter).toBe(c.rngCounter + 1);
    const busy = structuredClone(c);
    busy.interceptors[0].status = 'repairing';
    expect(err(airLaunchFor(busy, 'ufo_t', busy.interceptors[0].id))).toBe('interceptor_unavailable');
  });

  it('출격: 요격기 무장 개량을 마치고 개량 공방이 있으면 AirLaunch.foundry 에 실린다 (05 5.2)', () => {
    const c = withContact(newCampaign(3));
    expect(ok(airLaunchFor(c, 'ufo_t', c.interceptors[0].id)).launch.foundry).toBeUndefined();
    const done = structuredClone(c);
    done.foundry.done.push('foundry:interceptor-guns', 'foundry:air-repair');
    // 개량 공방 시설이 없으면 효과가 꺼져 있다
    expect(ok(airLaunchFor(done, 'ufo_t', done.interceptors[0].id)).launch.foundry).toBeUndefined();
    const cell = done.base.cells.find((x) => x.floor === 1 && x.col === 4)!;
    cell.facility = 'foundry';
    cell.excavated = true;
    // 수리 기간 과제는 공중전 안 효과가 아니라 싣지 않는다
    expect(ok(airLaunchFor(done, 'ufo_t', done.interceptors[0].id)).launch.foundry).toEqual(['foundry:interceptor-guns']);
  });

  it('격추: 격추 수·요격정 처치 누계, 접촉 제거, 그 지역 공포 −1·방치 해제, 추락지 회수 미션(48시간)이 생기고 다른 미션을 고르면 남는다', () => {
    const c = withContact(newCampaign(4));
    const reg = regionState(c.strategy, 'eu-west')!;
    reg.panic = 3;
    reg.neglected = true;
    const r = ok(applyAirReport(c, report(c)));
    const icpt = r.campaign.interceptors[0];
    expect(icpt).toMatchObject({ kills: 1, sorties: 1, escortKills: 12, status: 'rearming', repairDays: 1 });
    expect(r.campaign.contacts).toEqual([]);
    expect(r.campaign.ufosShotDown).toBe(1);
    expect(regionState(r.campaign.strategy, 'eu-west')).toMatchObject({ panic: 3 + PANIC.ufoShotDown, neglected: false });
    expect(r.campaign.threat).toBe(legacyThreat(r.campaign.strategy));
    const crash = r.debrief.crashMission!;
    expect(crash).toMatchObject({ kind: 'recover', origin: 'crash', ufoClass: 'scoutSmall', story: false, expiresAtHour: c.day * 24 + c.hour + 48, salvageFrac: 0.5, rewards: { alloy: CRASH_SITES.scoutSmall.alloy } });
    expect(r.campaign.missions.some((m) => m.id === crash.id)).toBe(true);
    // 납치를 골라도 추락지는 남는다 (미대응 공포에도 들어가지 않는다)
    const g = r.campaign.missions.find((m) => m.origin === 'abduction')!;
    const l = ok(chooseMission(r.campaign, g.id, [r.campaign.roster[0].id])).campaign;
    expect(l.missions.some((m) => m.id === crash.id)).toBe(true);
  });

  it('추락지 회수 성공: 합금 + 비행체 부품 × 보존 비율(내림)', () => {
    const c = withContact(newCampaign(5));
    const r = ok(applyAirReport(c, report(c, { crashSite: { ufoClass: 'abductor', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 } })));
    const crash = r.debrief.crashMission!;
    const l = ok(chooseMission(r.campaign, crash.id, [r.campaign.roster[0].id])).campaign;
    const done = ok(applyMissionReport(l, {
      missionId: crash.id, outcome: 'success', materialsGained: {}, timeSec: 1,
      soldiers: [{ id: l.roster[0].id, outcome: 'ok', kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0 }],
    }));
    // 접촉은 scoutSmall 이었지만 crashSite 의 등급이 아니라 접촉 등급을 쓴다
    expect(done.debrief.loot).toEqual({ 'craft:ufo-power': 1, 'craft:ufo-nav': 1, rare: 1 }); // 공명 결정 2 × 0.5 (결정 51 후속 공급 +30%)
    expect(done.debrief.materials.alloy).toBe(CRASH_SITES.scoutSmall.alloy);
  });

  it('이탈: 보스 남은 HP 를 접촉에 남기고, 피해만큼 수리한다 (격납고 정비 교범은 −30%)', () => {
    const c = withContact(newCampaign(6));
    const hullMax = c.interceptors[0].hullMax;
    const r = ok(applyAirReport(c, report(c, { outcome: 'escaped', hullAfter: Math.round(hullMax / 2), bossHpFracAfter: 0.4, crashSite: null })));
    expect(r.campaign.contacts[0]).toMatchObject({ bossHpFrac: 0.4, engaged: true });
    expect(r.campaign.interceptors[0]).toMatchObject({ status: 'repairing', repairDays: 4 });
    expect(activeContacts(r.campaign)).toHaveLength(1);
    // 다른 요격기로 재교전하면 남은 HP 를 이어받는다
    expect(ok(airLaunchFor(r.campaign, 'ufo_t', r.campaign.interceptors[1].id)).launch.contact.bossHpFrac).toBe(0.4);
    // 수리는 하루씩 줄어 끝나면 내구가 차고 출격 가능
    const later = ok(passDays(r.campaign, 4)).campaign;
    expect(later.interceptors[0]).toMatchObject({ status: 'ready', repairDays: 0, hull: hullMax });
    // 개량 과제가 켜져 있으면 4일 → 3일
    const fast = structuredClone(c);
    fast.foundry.done.push('foundry:air-repair');
    fast.base.cells.find((x) => x.floor === 1 && x.col === 4)!.facility = 'foundry';
    fast.base.cells.find((x) => x.floor === 1 && x.col === 4)!.excavated = true;
    expect(ok(applyAirReport(fast, report(fast, { outcome: 'escaped', hullAfter: Math.round(hullMax / 2), bossHpFracAfter: 0.4, crashSite: null }))).campaign.interceptors[0].repairDays).toBe(3);
  });

  it('기체 손실: 명단에서 빠지고 추모 기록에 남는다', () => {
    const c = withContact(newCampaign(7));
    const lostId = c.interceptors[0].id;
    const r = ok(applyAirReport(c, report(c, { outcome: 'lost', hullAfter: 0, bossHpFracAfter: 0.7, crashSite: null })));
    expect(r.debrief.lost).toBe(true);
    expect(r.campaign.interceptors.map((i) => i.id)).not.toContain(lostId);
    expect(r.campaign.interceptorMemorial).toEqual([{ id: lostId, name: c.interceptors[0].name, hullType: 'interceptor', sorties: 1, kills: 0, lostDay: c.day, ufoClass: 'scoutSmall' }]);
    expect(r.campaign.contacts[0].bossHpFrac).toBe(0.7);
  });

  it('추락지 미션은 대응 시한(48시간 = 2일)이 지나면 사라진다', () => {
    const c = withContact(newCampaign(9));
    const r = ok(applyAirReport(c, report(c)));
    const id = r.debrief.crashMission!.id;
    expect(ok(passDays(r.campaign, 1)).campaign.missions.some((m) => m.id === id)).toBe(true);
    expect(ok(passDays(r.campaign, 2)).campaign.missions.some((m) => m.id === id)).toBe(false);
  });

  it('첫 격추를 하기 전 출격에는 firstKill 이 실리고(무엇으로 끝내든 추락), 한 대라도 격추한 뒤에는 실리지 않는다', () => {
    const c = withContact(newCampaign(3));
    expect(ok(airLaunchFor(c, 'ufo_t', c.interceptors[0].id)).launch.firstKill).toBe(true);
    // 이탈·손실은 격추가 아니라 다음 출격도 첫 격추다
    const missed = ok(applyAirReport(c, report(c, { outcome: 'escaped', bossHpFracAfter: 0.4, crashSite: null }))).campaign;
    expect(ok(airLaunchFor(missed, 'ufo_t', missed.interceptors[1].id)).launch.firstKill).toBe(true);
    const after = withContact(ok(applyAirReport(c, report(c))).campaign);
    expect('firstKill' in ok(airLaunchFor(after, 'ufo_t', after.interceptors[1].id)).launch).toBe(false);
  });

  it('공중 폭파: 추락지 대신 잔해 지대 회수 미션(72시간)이 그 지역에 생기고, 격추의 다른 결과는 추락과 같다', () => {
    const c = withContact(newCampaign(4));
    const r = ok(applyAirReport(c, report(c, { crashSite: BREAKUP })));
    const offer = r.debrief.crashMission!;
    const id = `debris_${c.nextMissionSerial}`;
    expect(offer).toEqual({
      id,
      origin: 'debris',
      title: `잔해 지대 — ${UFO_NAMES.scoutSmall}`,
      region: '잔해 낙하 지대',
      regionId: 'eu-west',
      kind: 'recover',
      difficulty: DEBRIS_FIELDS.scoutSmall.difficulty,
      story: false,
      rewards: { alloy: DEBRIS_FIELDS.scoutSmall.alloy },
      threatOnIgnore: 0,
      seed: offer.seed,
      ufoClass: 'scoutSmall',
      expiresAtHour: c.day * 24 + c.hour + 72,
    });
    expect(r.campaign.missions.find((m) => m.id === id)).toEqual(offer);
    // 추락으로 끝낸 같은 출격과 견주면 그 미션 하나만 다르다
    const crashed = ok(applyAirReport(c, report(c)));
    const rest = (x: CampaignState): unknown => ({ ...x, missions: x.missions.filter((m) => m.origin !== 'crash' && m.origin !== 'debris') });
    expect(rest(r.campaign)).toEqual(rest(crashed.campaign));
    expect({ ...r.debrief, crashMission: null }).toEqual({ ...crashed.debrief, crashMission: null });
  });

  it('잔해 회수 성공: 등급표의 합금과 부품을 줄이지 않고 받는다. 추락지보다 합금이 많고 부품은 적다', () => {
    const c = withContact(newCampaign(5), 'abductor');
    const r = ok(applyAirReport(c, report(c, { crashSite: { ...BREAKUP!, ufoClass: 'abductor' } })));
    const offer = r.debrief.crashMission!;
    expect(missionExtraRewards(offer)).toEqual(DEBRIS_FIELDS.abductor.parts);
    const l = ok(chooseMission(r.campaign, offer.id, [r.campaign.roster[0].id])).campaign;
    const done = ok(applyMissionReport(l, {
      missionId: offer.id, outcome: 'success', materialsGained: {}, timeSec: 1,
      soldiers: [{ id: l.roster[0].id, outcome: 'ok', kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0 }],
    }));
    expect(done.debrief.loot).toEqual({ 'craft:ufo-power': 1, 'craft:ufo-nav': 1 });
    expect(done.debrief.materials.alloy).toBe(DEBRIS_FIELDS.abductor.alloy);
    for (const u of Object.keys(UFO_NAMES) as UfoClass[]) {
      expect(DEBRIS_FIELDS[u].alloy, u).toBeGreaterThan(CRASH_SITES[u].alloy);
      // 실제로 받는 추락지는 부품이 절반만 남는다 (포나 미사일로 떨어뜨릴 때의 보존율, src/air/air.ts). 그것과 견줘도 부품은 엄격히 적어야 맞바꿈이 된다
      const crash = missionExtraRewards({ ...offer, origin: 'crash', ufoClass: u, salvageFrac: 0.5 }) as Record<string, number>;
      for (const [k, n] of Object.entries(DEBRIS_FIELDS[u].parts)) expect(n, `${u} ${k}`).toBeLessThanOrEqual(crash[k] ?? 0);
      const sum = (bag: Record<string, number>): number => Object.values(bag).reduce((a, n) => a + n, 0);
      expect(sum(DEBRIS_FIELDS[u].parts as Record<string, number>), u).toBeLessThan(sum(crash));
    }
  });

  it('잔해 지대는 72시간(3일)이 지나면 불이익 없이 사라진다', () => {
    const c = withContact(newCampaign(9));
    const r = ok(applyAirReport(c, report(c, { crashSite: BREAKUP })));
    const id = r.debrief.crashMission!.id;
    expect(ok(passDays(r.campaign, 2)).campaign.missions.some((m) => m.id === id)).toBe(true);
    const later = ok(passDays(r.campaign, 3));
    expect(later.campaign.missions.some((m) => m.id === id)).toBe(false);
    // 잔해 지대가 처음부터 없던 캠페인과 사흘 뒤가 같다 (공포·사건 모두)
    const none = structuredClone(r.campaign);
    none.missions = none.missions.filter((m) => m.id !== id);
    const same = ok(passDays(none, 3));
    expect(later.campaign).toEqual(same.campaign);
    expect(later.strategyEvents).toEqual(same.strategyEvents);
  });

  it('겔 통은 추락지와 잔해 지대에 같은 확률로 놓인다 (격추 방법이 겔 공급을 바꾸지 않는다)', () => {
    const c = withContact(newCampaign(5));
    c.storyProgress = 3;
    const offer = ok(applyAirReport(c, report(c, { crashSite: BREAKUP }))).debrief.crashMission!;
    for (let seed = 1; seed <= 60; seed++) {
      const at = { ...offer, seed: seed * 7919 };
      expect(gelCansFor(c, at)).toBe(gelCansFor(c, { ...at, origin: 'crash' }));
    }
  });

  it('저장 왕복: 잔해 지대 미션이 그대로 남는다', () => {
    const c = withContact(newCampaign(10));
    const r = ok(applyAirReport(c, report(c, { crashSite: BREAKUP })));
    const saved = parseSave(serializeSave(r.campaign, '2026-12-19T00:00:00.000Z'));
    expect(saved.status === 'success' && saved.campaign).toEqual(r.campaign);
  });

  it('저장 왕복 (접촉·추모·추락지 미션 필드), 형식 5 저장에는 시작 요격기를 준다', () => {
    const c = withContact(newCampaign(10));
    const r = ok(applyAirReport(c, report(c, { outcome: 'lost', hullAfter: 0, bossHpFracAfter: 0.5, crashSite: null })));
    const r2 = ok(applyAirReport(withContact({ ...r.campaign, contacts: [] }), report(r.campaign)));
    const saved = parseSave(serializeSave(r2.campaign, '2026-12-19T00:00:00.000Z'));
    expect(saved.status === 'success' && saved.campaign).toEqual(r2.campaign);
    const old = JSON.parse(serializeSave(newCampaign(10), '2026-12-19T00:00:00.000Z')) as { schemaVersion: number; campaign: Record<string, unknown> };
    old.schemaVersion = 5;
    old.campaign.interceptors = [];
    delete old.campaign.contacts;
    delete old.campaign.interceptorMemorial;
    delete old.campaign.ufosShotDown;
    const m = parseSave(JSON.stringify(old));
    expect(m.status === 'success' && m.campaign.interceptors).toEqual(startingInterceptors(10));
  });
});

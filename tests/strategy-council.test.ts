// 전략층 나머지 규칙 (04 2.5·3.3·3.6·4.11): 착륙지 강습, 협약 특수 임무, 협약 요청, 어려움 난이도.
import { describe, expect, it } from 'vitest';
import { COUNCIL_REQUEST, DEFECTION, PANIC, STRATEGY_EVENTS } from '../src/content/strategy';
import { CRASH_SITES } from '../src/content/ufos';
import { crashSalvage, missionExtraRewards, newCampaign, parseSave, passDays, serializeSave, type CampaignState, type UfoContactState } from '../src/meta';
import {
  advanceStrategyDay,
  contactExpired,
  createCouncilMission,
  createCouncilRequest,
  fulfillCouncilRequest,
  missionResultPanic,
  newStrategyState,
  placeContact,
  requestBlock,
  runMonthlyReport,
  strategySchedule,
  type CouncilRequest,
  type StrategyEvent,
} from '../src/meta/strategy';
import { err, ok } from './meta-helpers';

const NOW = '2026-12-19T00:00:00.000Z';

function region(c: CampaignState, id: string) {
  return c.strategy.regions.find((r) => r.id === id)!;
}

function landingContact(over: Partial<UfoContactState> = {}): UfoContactState {
  return { id: 'ufo_0_0', ufoClass: 'abductor', bossHpFrac: 1, detectedDay: 0, endsDay: 2, engaged: false, regionId: 'eu-west', detected: true, purpose: 'land', ...over };
}

describe('착륙지 강습 (04 4.11)', () => {
  it('요격하지 않은 착륙 비행체 → 착륙지 작전(부품 100%), 공포는 아직 오르지 않는다', () => {
    const c = newCampaign(3);
    const events: StrategyEvent[] = [];
    contactExpired(c, landingContact(), events);
    const m = c.missions.find((x) => x.origin === 'landed')!;
    expect(m).toMatchObject({ regionId: 'eu-west', ufoClass: 'abductor', salvageFrac: 1 });
    expect(m.expiresAtHour).toBe(c.day * 24 + c.hour + STRATEGY_EVENTS.landedDeadlineHours);
    expect(events).toContainEqual({ kind: 'landed', missionId: m.id, regionId: 'eu-west', contactId: 'ufo_0_0' });
    expect(region(c, 'eu-west').panic).toBe(PANIC.start);
    expect(c.strategy.missedStreak).toBe(1);
    expect(crashSalvage(m)).toEqual(CRASH_SITES.abductor.parts);
    expect(missionExtraRewards(m)).toEqual(CRASH_SITES.abductor.parts);
  });

  it('교전했거나 정찰 목적이면 착륙지가 생기지 않는다', () => {
    const c = newCampaign(3);
    contactExpired(c, landingContact({ engaged: true }), []);
    contactExpired(c, landingContact({ purpose: 'scout', id: 'ufo_0_1' }), []);
    expect(c.missions.some((x) => x.origin === 'landed')).toBe(false);
    expect(region(c, 'eu-west').panic).toBe(PANIC.start + PANIC.ufoMissed); // 정찰선 미요격만
  });

  it('착륙지 무시 = 미요격(+2·방치), 성공 = 격추(−1·방치 해제)', () => {
    const c = newCampaign(4);
    contactExpired(c, landingContact(), []);
    const m = c.missions.find((x) => x.origin === 'landed')!;
    c.missions = [m]; // 첫 납치 묶음의 시한(같은 날)과 섞이지 않게
    c.day = m.expiresAtHour! / 24;
    const events = advanceStrategyDay(c);
    expect(events).toContainEqual({ kind: 'missionIgnored', missionId: m.id, origin: 'landed', regionId: 'eu-west', panic: { 'eu-west': PANIC.ufoMissed } });
    expect(region(c, 'eu-west')).toMatchObject({ panic: PANIC.start + PANIC.ufoMissed, neglected: true });
    missionResultPanic(c, m, 'success', null, []);
    expect(region(c, 'eu-west')).toMatchObject({ panic: PANIC.start + PANIC.ufoMissed + PANIC.ufoShotDown, neglected: false });
  });

  it('비행체의 약 30%가 착륙 목적이 된다 (시드·ID 로 결정)', () => {
    const c = newCampaign(21);
    let land = 0;
    for (let i = 0; i < 300; i++) {
      const k = landingContact({ id: `ufo_x_${i}`, purpose: undefined, regionId: undefined });
      placeContact(c, k);
      if (k.purpose === 'land') land += 1;
      const again = landingContact({ id: `ufo_x_${i}`, purpose: undefined, regionId: undefined });
      placeContact(c, again);
      expect(again.purpose).toBe(k.purpose);
    }
    expect(land / 300).toBeGreaterThan(STRATEGY_EVENTS.landingChance - 0.1);
    expect(land / 300).toBeLessThan(STRATEGY_EVENTS.landingChance + 0.1);
  });
});

describe('협약 특수 임무 (04 3.6)', () => {
  it('일정: 첫 달에는 없고 1개월 차부터 13~27일에 1회, 거점 습격 후 2회', () => {
    expect(strategySchedule(5, 0, false).councilDays).toEqual([]);
    for (let m = 1; m < 6; m++) {
      const days = strategySchedule(5, m, false).councilDays;
      expect(days).toHaveLength(1);
      expect(days[0] - m * 30).toBeGreaterThanOrEqual(13);
      expect(days[0] - m * 30).toBeLessThanOrEqual(27);
      expect(strategySchedule(5, m, true).councilDays).toHaveLength(2);
    }
  });

  it('공포 2 이상 지역을 우선 고르고, 성공하면 인력 보상', () => {
    const c = newCampaign(6);
    region(c, 'sa-south').panic = 3;
    const m = createCouncilMission(c)!;
    expect(m).toMatchObject({ origin: 'council', regionId: 'sa-south' });
    expect(m.staffReward?.count).toBe(STRATEGY_EVENTS.councilStaffReward);
    const sci = c.staffing.scientists;
    const eng = c.strategy.engineersGained;
    const events: StrategyEvent[] = [];
    missionResultPanic(c, m, 'success', null, events);
    expect(region(c, 'sa-south').panic).toBe(3 + PANIC.councilSuccess);
    expect(c.staffing.scientists + c.strategy.engineersGained).toBe(sci + eng + STRATEGY_EVENTS.councilStaffReward);
    expect(events.some((e) => e.kind === 'staffGained' && e.source === 'council')).toBe(true);
  });

  it('무시 +2, 실패 +1, 실패에는 인력 보상이 없다', () => {
    const c = newCampaign(7);
    const m = createCouncilMission(c)!;
    const before = region(c, m.regionId!).panic;
    c.missions = [m];
    c.day = m.expiresAtHour! / 24;
    advanceStrategyDay(c);
    expect(region(c, m.regionId!).panic).toBe(before + PANIC.councilIgnored);
    const sci = c.staffing.scientists;
    missionResultPanic(c, m, 'failed', null, []);
    expect(region(c, m.regionId!).panic).toBe(Math.min(5, before + PANIC.councilIgnored + PANIC.councilFailed));
    expect(c.staffing.scientists).toBe(sci);
  });

  it('일정 날짜에 하루 진행으로 생긴다', () => {
    const c = newCampaign(8);
    const day = strategySchedule(8, 1, false).councilDays[0];
    const r = ok(passDays(c, day));
    expect(r.campaign.missions.some((m) => m.origin === 'council')).toBe(true);
    expect(r.strategyEvents.some((e) => e.kind === 'council')).toBe(true);
  });
});

describe('협약 요청 (04 2.5, 06 7.3)', () => {
  function withRequest(c: CampaignState, req: Partial<CouncilRequest>): CouncilRequest {
    const r: CouncilRequest = {
      id: 'req_t',
      regionId: 'na-east',
      kind: 'item',
      key: 'alloy',
      quantity: 10,
      rewardFunds: 30,
      rewardStaff: { kind: 'engineers', count: 1 },
      createdDay: c.day,
      expiresDay: c.day + 20,
      ...req,
    };
    c.strategy.requests.push(r);
    return r;
  }

  it('첫 요청은 20~27일, 이후 20~27일 간격으로 생긴다', () => {
    const c = newCampaign(9);
    const first = c.strategy.nextRequestDay;
    expect(first).toBeGreaterThanOrEqual(COUNCIL_REQUEST.intervalDays);
    expect(first).toBeLessThanOrEqual(COUNCIL_REQUEST.intervalDays + COUNCIL_REQUEST.jitterDays);
    const r = ok(passDays(c, first));
    expect(r.campaign.strategy.requests).toHaveLength(1);
    expect(r.strategyEvents.some((e) => e.kind === 'councilRequest')).toBe(true);
    const next = r.campaign.strategy.nextRequestDay - first;
    expect(next).toBeGreaterThanOrEqual(20);
    expect(next).toBeLessThanOrEqual(27);
  });

  it('물품 요청 보상 = ceil(처분가 × 수량 × 1.3~1.5)', () => {
    for (let s = 1; s < 30; s++) {
      const c = newCampaign(s);
      const r = createCouncilRequest(c)!;
      if (r.kind !== 'item') continue;
      const base = { alloy: 2, fragment: 1, rare: 3, core: 40, 'craft:ufo-power': 60, 'craft:ufo-nav': 30 }[r.key!]! * r.quantity;
      expect(r.rewardFunds).toBeGreaterThanOrEqual(Math.ceil(base * 1.3));
      expect(r.rewardFunds).toBeLessThanOrEqual(Math.ceil(base * 1.5));
      expect(r.expiresDay - r.createdDay).toBe(COUNCIL_REQUEST.deadlineDays);
    }
  });

  it('물품 납품: 재고에서 빠지고 자금·인력·공포 −1, 모자라면 거절', () => {
    const c = newCampaign(10);
    c.materials.alloy = 5;
    withRequest(c, {});
    expect(requestBlock(c, 'req_t')).toBe('not_enough_materials');
    expect(err(fulfillCouncilRequest(c, 'req_t'))).toBe('not_enough_materials');
    c.materials.alloy = 12;
    const funds = c.materials.sample;
    const r = ok(fulfillCouncilRequest(c, 'req_t'));
    expect(r.campaign.materials.alloy).toBe(2);
    expect(r.campaign.materials.sample).toBe(funds + 30);
    expect(r.campaign.strategy.engineersGained).toBe(c.strategy.engineersGained + 1);
    expect(region(r.campaign, 'na-east').panic).toBe(PANIC.start + PANIC.requestFulfilled);
    expect(r.campaign.strategy.requests).toHaveLength(0);
    expect(err(fulfillCouncilRequest(r.campaign, 'req_t'))).toBe('unknown_item');
  });

  it('확장 재료 요청은 창고(stores)에서 낸다', () => {
    const c = newCampaign(10);
    withRequest(c, { key: 'craft:ufo-nav', quantity: 1 });
    expect(requestBlock(c, 'req_t')).toBe('not_enough_materials');
    c.stores['craft:ufo-nav'] = 2;
    expect(ok(fulfillCouncilRequest(c, 'req_t')).campaign.stores['craft:ufo-nav']).toBe(1);
  });

  it('위성 요청: 재고 위성을 그 지역에 발사(소유 유지), 재고 없으면 거절', () => {
    const c = newCampaign(11);
    withRequest(c, { kind: 'satellite', key: undefined, quantity: 1, regionId: 'eu-north' });
    c.strategy.satelliteStock = 0;
    expect(requestBlock(c, 'req_t')).toBe('no_satellite');
    c.strategy.satelliteStock = 1;
    const r = ok(fulfillCouncilRequest(c, 'req_t'));
    expect(region(r.campaign, 'eu-north').satellite).toBe('launching');
    expect(r.campaign.strategy.satelliteStock).toBe(0);
    expect(region(r.campaign, 'eu-north').panic).toBe(Math.max(0, PANIC.start + PANIC.satelliteLaunched + PANIC.requestFulfilled));
  });

  it('기한이 지나면 벌칙 없이 사라진다', () => {
    const c = newCampaign(12);
    withRequest(c, { expiresDay: 3 });
    c.missions = []; // 첫 납치 묶음의 시한(36시간)이 같이 지나 공포가 섞이지 않게
    c.day = 3;
    const events = advanceStrategyDay(c);
    expect(c.strategy.requests).toHaveLength(0);
    expect(events).toContainEqual({ kind: 'requestExpired', requestId: 'req_t', regionId: 'na-east' });
    expect(region(c, 'na-east').panic).toBe(PANIC.start);
  });
});

describe('어려움 난이도 (04 3.3)', () => {
  it('본부 밖 7곳이 공포 2로 시작하고, 시드가 같으면 같은 지역', () => {
    const hard = newCampaign(15, { difficulty: 'hard' });
    expect(hard.strategy.difficulty).toBe('hard');
    const high = hard.strategy.regions.filter((r) => r.panic === PANIC.hardStartHigh).map((r) => r.id);
    expect(high).toHaveLength(PANIC.hardStartHighRegions);
    expect(high).not.toContain(hard.strategy.hqRegion);
    expect(newCampaign(15, { difficulty: 'hard' }).strategy.regions).toEqual(hard.strategy.regions);
    expect(newCampaign(15).strategy.regions.every((r) => r.panic === PANIC.start)).toBe(true);
    expect(newCampaign(15).strategy.difficulty).toBe('normal');
  });

  it('한 달 최대 이탈: 보통 2곳, 어려움 3곳', () => {
    for (const [difficulty, max] of [
      ['normal', DEFECTION.maxPerMonth],
      ['hard', DEFECTION.maxPerMonthHard],
    ] as const) {
      const c = newCampaign(16, { difficulty });
      for (const r of c.strategy.regions) if (r.id !== c.strategy.hqRegion) Object.assign(r, { panic: 5, neglected: true });
      const report = runMonthlyReport(c, 1, []);
      expect(report.leftRegions).toHaveLength(max);
    }
  });
});

describe('저장', () => {
  it('요청·난이도는 저장·불러오기 왕복한다', () => {
    let c = newCampaign(17, { difficulty: 'hard' });
    c = ok(passDays(c, c.strategy.nextRequestDay)).campaign;
    expect(c.strategy.requests.length).toBe(1);
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status).toBe('success');
    if (r.status === 'success') expect(r.campaign.strategy).toEqual(c.strategy);
  });

  it('새 필드가 없는 형식 7 저장은 보통 난이도·요청 없음·오늘 + 20일로 채운다', () => {
    const c = ok(passDays(newCampaign(18), 5)).campaign;
    const f = JSON.parse(serializeSave(c, NOW)) as { campaign: { strategy: Record<string, unknown> } };
    for (const k of ['difficulty', 'requests', 'nextRequestDay', 'requestSerial']) delete f.campaign.strategy[k];
    const r = parseSave(JSON.stringify(f));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.strategy).toMatchObject({ difficulty: 'normal', requests: [], nextRequestDay: 5 + 20, requestSerial: 1 });
  });

  it('new 전략층 기본값 (시드 없이도 결정적)', () => {
    expect(newStrategyState()).toEqual(newStrategyState());
  });
});

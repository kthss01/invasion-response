// 전략층 (04 3절): 지역 공포, 납치·테러, 위성 커버·권역 보너스, 월간 보고, 이탈·패배, 결정성.
import { describe, expect, it } from 'vitest';
import { STRATEGY_AREAS, STRATEGY_EVENTS, STRATEGY_REGIONS } from '../src/content/strategy';
import { DAYS_PER_MONTH } from '../src/content/ufos';
import { applyMissionReport, chooseMission, newCampaign, parseSave, passDays, serializeSave, type CampaignState, type UfoContactState } from '../src/meta';
import {
  activeAreaBonuses,
  advanceStrategyDay,
  applyPanic,
  areaBonusActive,
  areaFullyCovered,
  campaignLost,
  contactExpired,
  createAbductionGroup,
  createTerrorMission,
  isDetected,
  launchSatellite,
  legacyThreat,
  monthlyUpkeep,
  orderSatellites,
  panicIfIgnored,
  placeContact,
  regionState,
  regionsLeft,
  reportGrade,
  runMonthlyReport,
  satelliteCapacity,
  strategyOverview,
  strategySchedule,
  type StrategyEvent,
} from '../src/meta/strategy';
import type { MissionReport } from '../src/squad/contract';
import { err, ok, rich } from './meta-helpers';
import { DEFECTION, MONTHLY_REPORT, PANIC, SATELLITE, areaOfRegion } from './strategy-helpers';

const NOW = '2026-12-19T00:00:00.000Z';

function reg(c: CampaignState, id: string) {
  return regionState(c.strategy, id)!;
}

/** 모든 지역 위성 없음·공포 고정 (본부 위성 포함 지움) */
function bare(seed = 1, panic = 1): CampaignState {
  const c = newCampaign(seed);
  for (const r of c.strategy.regions) {
    r.satellite = 'none';
    r.panic = panic;
  }
  return c;
}

function cover(c: CampaignState, ...ids: string[]): void {
  for (const id of ids) reg(c, id).satellite = 'active';
}

describe('전략층 상태', () => {
  it('새 캠페인: 15지역 공포 1, 본부 지역 위성 가동, 위성 재고, 위협도 호환 0', () => {
    const c = newCampaign(1);
    expect(c.strategy.regions.map((r) => r.id)).toEqual(STRATEGY_REGIONS.map((r) => r.id));
    expect(c.strategy.regions.every((r) => r.panic === PANIC.start && !r.left && !r.neglected)).toBe(true);
    expect(reg(c, c.strategy.hqRegion).satellite).toBe('active');
    expect(c.strategy.regions.filter((r) => r.satellite !== 'none')).toHaveLength(1);
    expect(c.strategy.satelliteStock).toBe(SATELLITE.startingStock);
    expect(c.threat).toBe(0);
    expect(newCampaign(1, { hqRegion: 'eu-west' }).strategy.hqRegion).toBe('eu-west');
    expect(newCampaign(1, { hqRegion: 'nowhere' }).strategy.hqRegion).toBe('asia-east');
  });

  it('권역 데이터: 5권역 × 3지역, 지원금 20~60', () => {
    expect(STRATEGY_AREAS).toHaveLength(5);
    for (const a of STRATEGY_AREAS) expect(STRATEGY_REGIONS.filter((r) => r.area === a.id)).toHaveLength(3);
    expect(STRATEGY_REGIONS.every((r) => r.funding >= 20 && r.funding <= 60)).toBe(true);
    expect(new Set(STRATEGY_REGIONS.map((r) => r.id)).size).toBe(15);
  });

  it('위협도 호환 값 = 이탈 수 + Σ(공포 − 1) / 3', () => {
    const c = bare();
    reg(c, 'na-west').panic = 4; // +3
    reg(c, 'sa-east').panic = 2; // +1
    reg(c, 'eu-east').left = true;
    expect(legacyThreat(c.strategy)).toBe(1 + 1);
  });
});

describe('공포 사건 (04 3.3)', () => {
  it('납치 미대응: 지역 +2(같은 권역 대응 시 +1), 권역 나머지 +1, 방치, 부정 사건 1', () => {
    const c = bare();
    const events: StrategyEvent[] = [];
    applyPanic(c, { kind: 'abductionIgnored', regionId: 'na-west' }, events);
    expect(reg(c, 'na-west')).toMatchObject({ panic: 3, neglected: true });
    expect(reg(c, 'na-east').panic).toBe(2);
    expect(reg(c, 'central-am').panic).toBe(2);
    expect(reg(c, 'sa-east').panic).toBe(1);
    expect(c.strategy.negatives).toBe(1);
    const d = bare();
    applyPanic(d, { kind: 'abductionIgnored', regionId: 'na-west', answeredArea: true });
    expect(reg(d, 'na-west').panic).toBe(1 + PANIC.abductionIgnoredAnswered);
  });

  it('공포는 0~5 로 묶이고, 격추·위성 발사는 방치를 지운다', () => {
    const c = bare(1, 5);
    reg(c, 'mideast').neglected = true;
    applyPanic(c, { kind: 'ufoMissed', regionId: 'mideast' });
    expect(reg(c, 'mideast').panic).toBe(5);
    applyPanic(c, { kind: 'ufoShotDown', regionId: 'mideast' });
    expect(reg(c, 'mideast')).toMatchObject({ panic: 4, neglected: false });
    const z = bare(1, 0);
    applyPanic(z, { kind: 'abductionSuccess', regionId: 'mideast' });
    expect(reg(z, 'mideast').panic).toBe(0);
  });

  it('테러 미대응·실패: 지역 즉시 이탈(위성 회수), 같은 권역 +2 / 성공: 지역 −2·권역 −1·방치 해제', () => {
    const c = bare(1, 2);
    cover(c, 'eu-west');
    const events: StrategyEvent[] = [];
    applyPanic(c, { kind: 'terrorLost', regionId: 'eu-west' }, events);
    expect(reg(c, 'eu-west')).toMatchObject({ left: true, satellite: 'none' });
    expect(reg(c, 'eu-north').panic).toBe(4);
    expect(events).toEqual([{ kind: 'regionLeft', regionId: 'eu-west', cause: 'terror' }]);
    const s = bare(1, 3);
    reg(s, 'eu-west').neglected = true;
    applyPanic(s, { kind: 'terrorSuccess', regionId: 'eu-west' });
    expect(reg(s, 'eu-west')).toMatchObject({ panic: 1, neglected: false });
    expect(reg(s, 'eu-east').panic).toBe(2);
  });

  it('외계 거점 습격 성공: 이탈하지 않은 전 지역 −2', () => {
    const c = bare(1, 4);
    reg(c, 'oceania').left = true;
    applyPanic(c, { kind: 'alienBaseCleared' });
    expect(c.strategy.regions.filter((r) => !r.left).every((r) => r.panic === 2)).toBe(true);
    expect(reg(c, 'oceania').panic).toBe(4);
  });

  it('미대응 미리보기(panicIfIgnored)는 상태를 바꾸지 않는다', () => {
    const c = newCampaign(3);
    const abd = c.missions.find((m) => m.origin === 'abduction')!;
    const before = JSON.stringify(c);
    const p = panicIfIgnored(c, abd);
    expect(p[abd.regionId!]).toBe(PANIC.abductionIgnored);
    expect(Object.values(p).filter((v) => v === PANIC.abductionIgnoredArea)).toHaveLength(2);
    expect(JSON.stringify(c)).toBe(before);
  });
});

describe('위성 (04 3.4)', () => {
  it('제작 주문: 기술자 5명·100 자금, 12일 뒤 재고 (수량과 기간 무관)', () => {
    const c = rich(newCampaign(2), 500);
    expect(err(orderSatellites(c, 0))).toBe('invalid_quantity');
    expect(err(orderSatellites({ ...c, materials: { ...c.materials, sample: 150 } }, 2))).toBe('not_enough_materials');
    const r = ok(orderSatellites(c, 3));
    expect(r.campaign.materials.sample).toBe(500 - 300);
    const before = r.campaign.strategy.satelliteStock;
    const d11 = ok(passDays(r.campaign, SATELLITE.buildDays - 1));
    expect(d11.campaign.strategy.satelliteStock).toBe(before);
    const d12 = ok(passDays(d11.campaign, 1));
    expect(d12.campaign.strategy.satelliteStock).toBe(before + 3);
    expect(d12.strategyEvents).toContainEqual({ kind: 'satelliteBuilt', quantity: 3 });
  });

  it('발사: 재고 −1, 관제 용량 검사, 즉시 공포 −2, 2일 뒤 가동 (사건)', () => {
    const c = newCampaign(2);
    c.strategy.satelliteStock = 2; // 재고가 남아도 관제 용량에서 막히는지 본다
    reg(c, 'na-east').panic = 3;
    reg(c, 'na-east').neglected = true;
    expect(satelliteCapacity(c)).toBe(2); // 시작 기지: 관제소 1
    const r = ok(launchSatellite(c, 'na-east'));
    expect(reg(r.campaign, 'na-east')).toMatchObject({ satellite: 'launching', panic: 1, neglected: false, onlineDay: c.day + 2 });
    expect(r.campaign.strategy.satelliteStock).toBe(c.strategy.satelliteStock - 1);
    // 용량 2 = 본부 + 이번 위성
    expect(err(launchSatellite(r.campaign, 'sa-east'))).toBe('satellite_capacity');
    expect(err(launchSatellite(r.campaign, 'na-east'))).toBe('region_unavailable');
    expect(err(launchSatellite(r.campaign, 'mars'))).toBe('unknown_region');
    const empty = structuredClone(c);
    empty.strategy.satelliteStock = 0;
    expect(err(launchSatellite(empty, 'na-east'))).toBe('no_satellite');
    const d1 = ok(passDays(r.campaign, 1));
    expect(reg(d1.campaign, 'na-east').satellite).toBe('launching');
    const d2 = ok(passDays(d1.campaign, 1));
    expect(reg(d2.campaign, 'na-east').satellite).toBe('active');
    expect(d2.strategyEvents).toContainEqual({ kind: 'satelliteOnline', regionId: 'na-east' });
  });

  it('권역 3지역을 모두 덮으면 권역 보너스, 본부 권역은 늘 켜짐, 한 곳이 이탈하면 잃는다', () => {
    const c = bare();
    expect(activeAreaBonuses(c)).toEqual(['area_apac']); // 본부 권역(동아시아)
    cover(c, 'na-west', 'na-east');
    expect(areaBonusActive(c.strategy, 'area_na')).toBe(false);
    cover(c, 'central-am');
    expect(areaFullyCovered(c.strategy, 'area_na')).toBe(true);
    expect(activeAreaBonuses(c)).toEqual(['area_na', 'area_apac']);
    reg(c, 'central-am').left = true;
    expect(areaBonusActive(c.strategy, 'area_na')).toBe(false);
  });

  it('위성 지역은 납치가 생기지 않는다 (발사한 달 예외), 비행체를 탐지한다', () => {
    const c = bare();
    for (const r of c.strategy.regions) if (r.id !== 'na-west' && r.id !== 'sa-east' && r.id !== 'eu-east') r.satellite = 'active';
    const offers = createAbductionGroup(structuredClone(c));
    expect(offers.map((m) => m.regionId).sort()).toEqual(['eu-east', 'na-west', 'sa-east']);
    // 위성 없는 지역이 1곳 이하면 납치가 없다
    const one = bare();
    for (const r of one.strategy.regions) if (r.id !== 'na-west') r.satellite = 'active';
    expect(createAbductionGroup(one)).toEqual([]);
    // 이번 달 발사한 위성 지역은 예외로 납치 대상
    reg(one, 'sa-east').launchedMonth = 0;
    expect(createAbductionGroup(one).map((m) => m.regionId).sort()).toEqual(['na-west', 'sa-east']);
    // 탐지: 위성 지역 + 본부 권역
    expect(isDetected(c.strategy, 'eu-west')).toBe(true);
    expect(isDetected(c.strategy, 'na-west')).toBe(false);
    expect(isDetected(c.strategy, 'oceania')).toBe(true);
  });

  it('위성 사냥선: 탐지 접촉을 2회 연속 놓치고 위성 3기 이상이면 사냥선, 놓치면 그 지역 위성 파괴', () => {
    const c = bare();
    cover(c, 'na-west', 'na-east', 'eu-west');
    c.strategy.missedStreak = SATELLITE.hunterAfterMissed;
    const k: UfoContactState = { id: 'ufo_x', ufoClass: 'scoutSmall', bossHpFrac: 1, detectedDay: 0, endsDay: 1, engaged: false };
    placeContact(c, k);
    expect(k).toMatchObject({ ufoClass: 'hunter', purpose: 'huntSatellite', detected: true });
    expect(['na-west', 'na-east', 'eu-west']).toContain(k.regionId);
    expect(c.strategy.missedStreak).toBe(0);
    const events: StrategyEvent[] = [];
    contactExpired(c, k, events);
    expect(reg(c, k.regionId!)).toMatchObject({ satellite: 'none', neglected: true });
    expect(events[0]).toEqual({ kind: 'satelliteLost', regionId: k.regionId });
    expect(reg(c, k.regionId!).panic).toBe(1 + PANIC.satelliteLost + PANIC.ufoMissed);
  });

  it('탐지하지 못한 접촉은 사라질 때 월말 공포 +1 로 쌓인다', () => {
    const c = bare();
    const k = { id: 'ufo_y', ufoClass: 'scoutSmall' as const, bossHpFrac: 1, detectedDay: 0, endsDay: 1, engaged: false, regionId: 'sa-south', detected: false };
    contactExpired(c, k, []);
    expect(c.strategy.undetected).toEqual({ 'sa-south': 1 });
    expect(reg(c, 'sa-south').panic).toBe(1);
  });
});

describe('월간 협약 보고 (04 3.5)', () => {
  it('등급: A=0, B=1, C=2~3, D=4~5, F=6+, 이탈 2곳 이상이면 한 등급 아래', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 9].map((n) => reportGrade(n, 0))).toEqual(['A', 'B', 'C', 'C', 'D', 'D', 'F', 'F']);
    expect(reportGrade(0, 2)).toBe('B');
    expect(reportGrade(6, 2)).toBe('F');
  });

  it('지원금 = (기본 150 + 위성 지역 지원금) × 권역 보너스, 인력 보상, 유지비, 정산', () => {
    const c = bare(4);
    c.materials.sample = 1000;
    cover(c, 'na-west', 'na-east', 'central-am', 'eu-west'); // 북미 전체(과학자 2+3+5) + 유럽 1(과학자 2)
    const sci = c.staffing.scientists;
    const events: StrategyEvent[] = [];
    const upkeep = monthlyUpkeep(c);
    const r = runMonthlyReport(c, 1, events);
    const regionFunding = 40 + 60 + 20 + 60;
    expect(r.regionFunding).toBe(regionFunding);
    // 본부 권역(아시아·태평양) 재정 분담 협정 ×1.3
    expect(r.baseFunding + r.regionFunding + r.bonusFunding).toBe(Math.round((150 + regionFunding) * MONTHLY_REPORT.fundingBonusMul));
    expect(r.scientistsGained).toBe(2 + 3 + 5 + 2);
    expect(c.staffing.scientists).toBe(sci + 12);
    expect(r.upkeep).toBe(upkeep);
    expect(r.net).toBe(r.baseFunding + r.regionFunding + r.bonusFunding - upkeep);
    expect(c.materials.sample).toBe(1000 + r.net);
    expect(r.grade).toBe('A');
    expect(c.strategy.gradeBonus).toBe(true);
    expect(c.strategy.lastReport).toEqual(r);
    expect(events).toEqual([{ kind: 'monthlyReport', report: r }]);
    expect(r.rows).toHaveLength(15);
    expect(r.rows.find((x) => x.regionId === 'na-west')).toMatchObject({ funding: 40, satellite: true, left: false });
    expect(r.rows.find((x) => x.regionId === 'sa-east')).toMatchObject({ funding: 0, satellite: false });
  });

  it('기술자 보상은 기술자 총수에 더해지고, 적자는 자금 0 에서 멈추며 부정 사건이 된다', () => {
    const c = bare(5);
    cover(c, 'sa-north'); // 남미 = 기술자형
    c.materials.sample = 0;
    c.interceptors = [...c.interceptors, ...c.interceptors, ...c.interceptors].map((x, i) => ({ ...x, id: `i${i}` })); // 유지비를 지원금보다 크게
    const r = runMonthlyReport(c, 1, []);
    expect(r.engineersGained).toBe(2);
    expect(c.strategy.engineersGained).toBe(2);
    if (r.net < 0) {
      expect(r.deficit).toBe(true);
      expect(c.materials.sample).toBe(0);
      expect(r.negatives).toBeGreaterThanOrEqual(1);
    }
  });

  it('월말 공포 감소: 위성 지역 공포 5는 반드시 1 내려간다, 위성 없는 지역은 그대로', () => {
    const c = bare(6, 5);
    cover(c, 'eu-north');
    reg(c, 'eu-north').neglected = true;
    runMonthlyReport(c, 1, []);
    expect(reg(c, 'eu-north')).toMatchObject({ panic: 4, left: false });
  });

  it('이탈: 공포 5·방치 지역은 반드시, 한 달 최대 2곳 / 탐지 못한 활동은 +1', () => {
    const c = bare(7, 3);
    for (const id of ['na-west', 'sa-east', 'eu-east', 'af-north']) Object.assign(reg(c, id), { panic: 5, neglected: true });
    c.strategy.undetected = { oceania: 2 };
    const events: StrategyEvent[] = [];
    const r = runMonthlyReport(c, 1, events);
    expect(r.leftRegions).toHaveLength(DEFECTION.maxPerMonth);
    expect(regionsLeft(c.strategy)).toBe(DEFECTION.maxPerMonth);
    expect(events.filter((e) => e.kind === 'regionLeft')).toHaveLength(2);
    expect(reg(c, 'oceania').panic).toBe(4);
    expect(c.strategy.undetected).toEqual({});
    // 이탈 2곳 → 부정 사건 2 → C, 한 등급 아래 → D
    expect(r.grade).toBe('D');
  });

  it('이탈 7곳이면 캠페인 패배 (사건 campaignLost), 패배 뒤에는 새 납치·테러가 없다', () => {
    const c = bare(8, 3);
    for (const r of c.strategy.regions.slice(0, DEFECTION.loseAt - 1)) r.left = true;
    const events: StrategyEvent[] = [];
    applyPanic(c, { kind: 'terrorLost', regionId: c.strategy.regions[DEFECTION.loseAt].id }, events);
    expect(campaignLost(c)).toBe(true);
    expect(c.strategy.lost).toBe(true);
    expect(events.map((e) => e.kind)).toEqual(['regionLeft', 'campaignLost']);
    // 패배한 캠페인은 한 달을 흘려도 새 사건을 만들지 않는다
    const missions = c.missions.length;
    for (let d = 0; d < DAYS_PER_MONTH; d++) {
      c.day += 1;
      advanceStrategyDay(c);
    }
    expect(c.missions.filter((m) => m.origin === 'abduction' || m.origin === 'terror').length).toBeLessThanOrEqual(missions);
  });

  it('달이 바뀌는 날(30일 24시) 하루 진행에서 보고가 나온다', () => {
    const c = newCampaign(9);
    const r = ok(passDays(c, DAYS_PER_MONTH));
    const reports = r.strategyEvents.filter((e) => e.kind === 'monthlyReport');
    expect(reports).toHaveLength(1);
    expect(r.campaign.strategy.lastReport?.month).toBe(1);
    expect(strategyOverview(r.campaign).lastReport?.month).toBe(1);
  });
});

describe('사건 일정 (04 3.6)', () => {
  it('납치 월 2회(전반·후반), 테러는 짝수 달(1개월 차 제외)·거점 습격 후 매달, 시드로만 정해진다', () => {
    for (const seed of [1, 2, 3]) {
      for (let month = 0; month < 6; month++) {
        const s = strategySchedule(seed, month, false);
        expect(s).toEqual(strategySchedule(seed, month, false));
        expect(s.abductionDays).toHaveLength(2);
        expect(s.abductionDays[0]).toBeLessThan(s.abductionDays[1]);
        expect(s.abductionDays.every((d) => d >= month * 30 && d < (month + 1) * 30)).toBe(true);
        expect(s.terrorDay !== null).toBe(month % 2 === 1);
        expect(strategySchedule(seed, month, true).terrorDay !== null).toBe(month >= 1);
      }
    }
  });

  it('일정 날짜가 되면 납치 묶음이 생기고, 시한이 지나면 미대응 공포가 반영된다', () => {
    const c = newCampaign(11);
    c.missions = c.missions.filter((m) => m.story);
    const plan = strategySchedule(11, 0, false);
    const day = plan.abductionDays[0];
    const r = ok(passDays(c, day));
    const ev = r.strategyEvents.find((e) => e.kind === 'abduction');
    expect(ev).toBeDefined();
    const group = r.campaign.missions.filter((m) => m.origin === 'abduction');
    expect(group).toHaveLength(3);
    expect(group.every((m) => m.expiresAtHour === day * 24 + STRATEGY_EVENTS.abductionDeadlineHours)).toBe(true);
    const after = ok(passDays(r.campaign, 4));
    expect(after.campaign.missions.some((m) => group.some((g) => g.id === m.id))).toBe(false);
    expect(after.strategyEvents.filter((e) => e.kind === 'missionIgnored')).toHaveLength(3);
    for (const g of group) expect(reg(after.campaign, g.regionId!).panic).toBeGreaterThanOrEqual(1 + PANIC.abductionIgnored);
  });

  it('테러 미션: 공포가 높은 지역이 잘 뽑히고, 실패하면 지역 이탈', () => {
    const c = bare(12, 0);
    reg(c, 'af-south').panic = 5;
    const counts: Record<string, number> = {};
    for (let i = 0; i < 200; i++) {
      const t = createTerrorMission(c)!;
      counts[t.regionId!] = (counts[t.regionId!] ?? 0) + 1;
    }
    expect(counts['af-south']).toBeGreaterThan(30); // 가중치 6 / 20
    const t = createTerrorMission(c)!;
    expect(t).toMatchObject({ origin: 'terror', kind: 'eliminate' });
    c.missions.push(t);
    const squad = c.roster.slice(0, 4).map((s) => s.id);
    const l = ok(chooseMission(c, t.id, squad)).campaign;
    const rep: MissionReport = {
      missionId: t.id,
      outcome: 'failed',
      soldiers: squad.map((id) => ({ id, outcome: 'kia', kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0 })),
      materialsGained: {},
      timeSec: 10,
    };
    const r = ok(applyMissionReport(l, rep));
    expect(reg(r.campaign, t.regionId!).left).toBe(true);
    expect(r.debrief.strategyEvents).toContainEqual({ kind: 'regionLeft', regionId: t.regionId, cause: 'terror' });
    expect(areaOfRegion(t.regionId!)).toBeDefined();
  });
});

describe('결정성과 저장', () => {
  it('같은 시드·같은 행동이면 같은 전략층 결과 (석 달)', () => {
    const play = (): string => {
      let c = newCampaign(77);
      c = ok(launchSatellite(c, 'na-east')).campaign;
      for (let i = 0; i < 9; i++) c = ok(passDays(c, 10)).campaign;
      return JSON.stringify(c.strategy) + JSON.stringify(c.missions) + c.materials.sample + c.rngCounter;
    };
    expect(play()).toBe(play());
  });

  it('전략층 상태는 저장·불러오기 왕복한다 (위성 주문·궤도 진입·보고 포함)', () => {
    let c = rich(newCampaign(13), 800);
    c = ok(orderSatellites(c, 1)).campaign;
    c = ok(launchSatellite(c, 'eu-west')).campaign;
    c = ok(passDays(c, DAYS_PER_MONTH)).campaign;
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.strategy).toEqual(c.strategy);
    expect(r.campaign.threat).toBe(legacyThreat(c.strategy));
  });

  it('저장의 전략층 모양이 틀리면 손상, 모르는 지역은 버리고 빠진 지역은 채운다', () => {
    const c = newCampaign(14);
    const f = JSON.parse(serializeSave(c, NOW)) as { campaign: { strategy: { regions: unknown[]; hqRegion: string } } };
    const broken = structuredClone(f);
    broken.campaign.strategy.hqRegion = 'mars';
    expect(parseSave(JSON.stringify(broken)).status).toBe('invalid');
    const partial = structuredClone(f);
    partial.campaign.strategy.regions = [...partial.campaign.strategy.regions.slice(1), { id: 'atlantis', panic: 1, satellite: 'none', left: false, neglected: false }];
    const r = parseSave(JSON.stringify(partial));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.strategy.regions.map((x) => x.id)).toEqual(STRATEGY_REGIONS.map((x) => x.id));
    expect(r.repaired.some((t) => t.includes('atlantis'))).toBe(true);
  });
});

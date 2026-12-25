// 지휘소 어댑터: 캠페인 전략층 → 지구 상황판 뷰 모델(04 7.7), 감시 진행 → 전략층 사건 카드.
import { describe, expect, it } from 'vitest';
import { advanceCommand, airResultAlert, campaignToCommandVm, contactAlert, createCommandClock, interceptTarget, newStoryAlerts, pruneAlerts, reportView, strategyAlerts, ufoIdentified, UFO_UNKNOWN_NAME } from '../src/app/commandAdapter';
import { itemName } from '../src/content/content';
import { applyAirReport, missionGains, newCampaign, parseSave, passDays, resourceShortages, serializeSave, ufoSightKey, type CampaignState, type UfoContactState } from '../src/meta';
import { contactExpired, createCouncilMission, createResourceMission, launchSatellite, runMonthlyReport, strategySchedule, type StrategyEvent } from '../src/meta/strategy';
import { canLaunchSatellite, missionCategory, regionById } from '../src/presentation/command/model';
import type { AirReport } from '../src/squad/contract';
import { ok } from './meta-helpers';
import { PANIC } from './strategy-helpers';

describe('지휘소 뷰 모델 (실제 전략층)', () => {
  it('지역 공포·위성·권역·이탈·외계 진척을 전략층에서 옮긴다', () => {
    const c = newCampaign(5);
    c.strategy.regions.find((r) => r.id === 'eu-east')!.panic = 4;
    c.strategy.regions.find((r) => r.id === 'mideast')!.left = true;
    const vm = campaignToCommandVm(c, createCommandClock());
    expect(vm.regions).toHaveLength(15);
    expect(regionById(vm, 'eu-east')?.panic).toBe(4);
    expect(regionById(vm, 'mideast')?.left).toBe(true);
    expect(regionById(vm, c.strategy.hqRegion)?.satellite).toBe('active');
    expect(vm.hqRegionId).toBe(c.strategy.hqRegion);
    expect(vm.regionsLeft).toBe(1);
    expect(vm.regionsLeftLimit).toBe(7);
    expect(vm.satellites).toEqual({ active: 1, launching: 0, capacity: 2, inStock: c.strategy.satelliteStock });
    expect(vm.areas.find((a) => a.id === 'area_apac')).toMatchObject({ covered: 1, total: 3, bonusActive: true, startArea: true });
    expect(vm.alienStage).toBe(0);
    expect(canLaunchSatellite(vm, regionById(vm, 'na-east'))).toBe(true);
    expect(vm.report).toBeNull();
  });

  it('납치 핀: 지역·묶음 ID·시한·미대응 공포 미리보기', () => {
    const c = newCampaign(6);
    const vm = campaignToCommandVm(c, createCommandClock());
    const pins = vm.missions.filter((m) => m.origin === 'abduction');
    expect(pins).toHaveLength(3);
    for (const p of pins) {
      const offer = c.missions.find((m) => m.id === p.id)!;
      expect(p.regionId).toBe(offer.regionId);
      expect(p.groupId).toBe(offer.groupId);
      expect(p.panicIfIgnored[p.regionId]).toBe(PANIC.abductionIgnored);
      expect(p.hoursLeft).toBe(offer.expiresAtHour! - 8); // 08:00 시작
    }
    // 결정 49: 스토리 핀은 본부가 아니라 시드로 정한 지역 (1장은 본부와 같은 권역)
    const story = vm.missions.find((m) => m.origin === 'story')!;
    expect(story.regionId).not.toBe(c.strategy.hqRegion);
    expect(regionById(vm, story.regionId)?.area).toBe(regionById(vm, c.strategy.hqRegion)?.area);
    expect(story.chapter).toBe(1);
    expect(campaignToCommandVm(c, createCommandClock()).missions.find((m) => m.origin === 'story')?.regionId).toBe(story.regionId);
  });

  it('궤도 진입 위성·월간 보고가 예정 목록에, 지난 보고가 보고서로', () => {
    let c = ok(launchSatellite(newCampaign(7), 'na-east')).campaign;
    const clock = createCommandClock();
    let vm = campaignToCommandVm(c, clock);
    expect(regionById(vm, 'na-east')?.satellite).toBe('launching');
    expect(vm.scheduled.some((x) => x.kind === 'satellite' && x.hoursLeft === 2 * 24 - 8)).toBe(true);
    expect(vm.scheduled.some((x) => x.kind === 'report' && x.hoursLeft === 30 * 24 - 8)).toBe(true);
    c = structuredClone(c);
    const r = runMonthlyReport(c, 1, []);
    vm = campaignToCommandVm(c, clock);
    expect(vm.report).toEqual(reportView(r));
    expect(vm.report!.baseFunding + vm.report!.rows.reduce((s, x) => s + x.funding, 0) - vm.report!.upkeep).toBe(r.net);
  });

  it('감시 진행: 일정 날짜에 납치 카드가 뜨고 시간이 멈춘다', () => {
    const c = newCampaign(8);
    const day = strategySchedule(8, 0, false).abductionDays[0];
    const clock = createCommandClock();
    clock.running = true;
    let cur = c;
    let card;
    for (let i = 0; i < 40 && !card; i++) {
      const r = advanceCommand(cur, clock, 24);
      cur = r.campaign;
      card = clock.alerts.find((a) => a.type === 'abduction');
      clock.alerts = clock.alerts.filter((a) => a.type === 'abduction');
    }
    expect(card).toBeDefined();
    expect(cur.day).toBe(day);
    expect(card!.actions[0].id).toBe('openAbduction');
    expect(clock.running).toBe(false);
  });

  it('달이 바뀌면 월간 보고 카드, 패배한 캠페인은 시간이 흐르지 않는다', () => {
    const c = ok(passDays(newCampaign(9), 29)).campaign;
    const clock = createCommandClock();
    c.hour = 0;
    advanceCommand(c, clock, 24);
    expect(clock.alerts.some((a) => a.type === 'monthlyReport')).toBe(true);
    const lost = structuredClone(c);
    lost.strategy.lost = true;
    const before = lost.day;
    const r = advanceCommand(lost, createCommandClock(), 240);
    expect(r.daysPassed).toBe(0);
    expect(r.campaign.day).toBe(before);
  });

  it('감시 진행 시각은 캠페인(c.hour)에 있고, 프레임마다 들어오는 소수 시간을 모아 1시간씩 넘긴다', () => {
    const c = newCampaign(8);
    c.missions = [];
    const clock = createCommandClock();
    let cur = c;
    for (let i = 0; i < 10; i++) cur = advanceCommand(cur, clock, 0.25).campaign;
    expect(cur.hour).toBe(c.hour + 2);
    expect(clock.carry).toBeCloseTo(0.5);
    expect(clock.hourOfDay).toBeCloseTo(c.hour + 2.5);
  });

  it('미션 시한은 자정이 아니라 그 시각에 끝난다 (미대응은 사건 카드 없이 지도에서 사라진다)', () => {
    const c = newCampaign(8);
    const g = c.missions.find((m) => m.origin === 'abduction')!;
    for (const m of c.missions) if (m.groupId === g.groupId) m.expiresAtHour = c.day * 24 + c.hour + 3;
    const clock = createCommandClock();
    const two = advanceCommand(c, clock, 2).campaign;
    expect(two.missions.some((m) => m.groupId === g.groupId)).toBe(true);
    const three = advanceCommand(two, clock, 1).campaign;
    expect(three.day).toBe(c.day);
    expect(three.missions.some((m) => m.groupId === g.groupId)).toBe(false);
  });

  it('협약 특수 임무·착륙지·협약 요청 카드와 작전 핀', () => {
    const c = newCampaign(10);
    const clock = createCommandClock();
    const council = createCouncilMission(c)!;
    c.missions.push(council);
    const events: StrategyEvent[] = [{ kind: 'council', missionId: council.id, regionId: council.regionId! }];
    contactExpired(c, { id: 'ufo_0_0', ufoClass: 'scoutLarge', bossHpFrac: 1, detectedDay: 0, endsDay: 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'land' }, events);
    c.strategy.requests.push({ id: 'req_1', regionId: 'na-east', kind: 'item', key: 'alloy', quantity: 20, rewardFunds: 56, rewardStaff: { kind: 'engineers', count: 1 }, createdDay: 0, expiresDay: 20 });
    events.push({ kind: 'councilRequest', request: c.strategy.requests[0] });
    const cards = strategyAlerts(clock, c, events);
    expect(cards.map((a) => a.type)).toEqual(['councilMission', 'ufoLanded', 'councilRequest']);
    expect(cards[0].actions[0].id).toBe('openMission');
    expect(cards[1].regionId).toBe('eu-west');
    expect(cards[2].actions[0].id).toBe('openEngineering');
    expect(cards[2].body.join(' ')).toContain('외계 합금 20');
    const vm = campaignToCommandVm(c, clock);
    const pin = vm.missions.find((m) => m.id === council.id)!;
    expect(pin.origin).toBe('council');
    expect(pin.rewardsText.some((t) => /과학자|기술자/.test(t))).toBe(true);
    expect(pin.panicIfIgnored[council.regionId!]).toBe(2);
    const landed = vm.missions.find((m) => m.origin === 'landed')!;
    expect(landed.regionId).toBe('eu-west');
    expect(landed.panicIfIgnored['eu-west']).toBe(2);
  });

  it('착륙 목적 비행체 탐지 카드는 착륙지를 알린다', () => {
    const c = newCampaign(11);
    const a = contactAlert(createCommandClock(), c, { id: 'ufo_0_0', ufoClass: 'scoutSmall', bossHpFrac: 1, detectedDay: 0, endsDay: 2, engaged: false, regionId: 'asia-east', detected: true, purpose: 'land' });
    expect(a.title).toContain('하강');
    expect(a.body.join(' ')).toContain('착륙지');
  });

  it('격추 결과: 포로 끝내면 추락지, 미사일로 끝내면 잔해 지대 — 카드 종류·제목과 지도 핀 분류가 다르고 작전이 사라지면 카드도 없다', () => {
    const c = newCampaign(11);
    c.contacts.push({ id: 'ufo_t', ufoClass: 'transport', bossHpFrac: 1, detectedDay: 0, endsDay: 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' });
    const shoot = (crashSite: AirReport['crashSite']) =>
      ok(applyAirReport(c, { contactId: 'ufo_t', interceptorId: c.interceptors[0].id, outcome: 'shotDown', hullAfter: c.interceptors[0].hullMax, bossHpFracAfter: 0, escortKills: 3, damageTaken: 0, disruptorKill: false, crashSite, timeSec: 60 }));
    const cases = [
      { crashSite: { ufoClass: 'transport', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 }, type: 'crashSite', title: '비행체 격추 — 추락지 확인', category: 'crash', hours: 48, days: 2 },
      { crashSite: { ufoClass: 'transport', missionKind: 'recover', expiresInHours: 72, salvageFrac: 0, breakup: true }, type: 'debrisSite', title: '비행체 공중 폭파 — 잔해 지대 확인', category: 'debris', hours: 72, days: 3 },
    ] as const;
    for (const k of cases) {
      const r = shoot(k.crashSite);
      const clock = createCommandClock();
      const card = airResultAlert(clock, r.debrief);
      const id = r.debrief.crashMission!.id;
      expect(card).toMatchObject({ type: k.type, title: k.title, targetId: id, regionId: 'eu-west', airOutcome: 'shotDown' });
      expect(card.actions[0].id).toBe('openMission');
      const pin = campaignToCommandVm(r.campaign, clock).missions.find((m) => m.id === id)!;
      expect(pin).toMatchObject({ regionId: 'eu-west', hoursLeft: k.hours, panicIfIgnored: {} });
      expect(missionCategory(pin)).toBe(k.category);
      clock.alerts = [card];
      pruneAlerts(r.campaign, clock);
      expect(clock.alerts).toContain(card);
      pruneAlerts(ok(passDays(r.campaign, k.days)).campaign, clock);
      expect(clock.alerts).not.toContain(card);
    }
  });
});

describe('비행체의 정체 (처음 보는 급은 이름과 위협을 가린다)', () => {
  const contact = (over: Partial<UfoContactState> = {}): UfoContactState => ({ id: 'ufo_x', ufoClass: 'transport', bossHpFrac: 1, detectedDay: 0, endsDay: 1, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout', ...over });
  const sortie = { day: 3, ufoClass: 'transport', outcome: 'shotDown', craft: '1호기', escortKills: 4, xp: 10 } as const;
  /** 17 형식 저장으로 되돌려 다시 연다 (조우 기록이 없던 때) */
  const reopen = (c: CampaignState, version = 17): CampaignState => {
    const file = JSON.parse(serializeSave(c, '2026-01-01T00:00:00.000Z')) as { schemaVersion: number; campaign: Partial<CampaignState> };
    file.schemaVersion = version;
    if (version < 18) delete file.campaign.encountered;
    const r = parseSave(JSON.stringify(file));
    if (r.status !== 'success') throw new Error(r.status);
    return r.campaign;
  };

  it('옛 저장: 파일럿이 격추했던 급은 이전할 때 조우 기록에 적히고, 만난 적 없는 급은 그대로 모른다', () => {
    const c = newCampaign(3);
    c.pilots[0].log = [sortie];
    const back = reopen(c);
    expect(back.encountered).toContain(ufoSightKey('transport'));
    expect(ufoIdentified(back, contact())).toBe(true);
    expect(ufoIdentified(back, contact({ ufoClass: 'warship' }))).toBe(false);
  });

  it('이미 18 형식인 저장도 파일럿 기록과 남은 회수 작전의 급은 안다', () => {
    const c = newCampaign(3);
    expect(ufoIdentified(c, contact())).toBe(false);
    c.pilots[0].log = [sortie];
    expect(ufoIdentified(reopen(c, 18), contact())).toBe(true);
    const d = newCampaign(3);
    d.missions.push({ id: 'landed_1', origin: 'landed', kind: 'eliminate', title: '착륙지', region: '착륙지', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 1, ufoClass: 'abductor' });
    expect(ufoIdentified(d, contact({ ufoClass: 'abductor' }))).toBe(true);
  });

  it('위성 사냥선 카드는 제목과 뷰 모델이 같은 말을 한다', () => {
    const c = newCampaign(11);
    c.contacts.push(contact({ ufoClass: 'hunter', purpose: 'huntSatellite' }));
    const view = campaignToCommandVm(c, createCommandClock()).contacts.find((k) => k.id === 'ufo_x')!;
    expect(contactAlert(createCommandClock(), c, c.contacts.at(-1)!).title).toContain('위성 사냥선');
    expect(view.ufoName).toBe('위성 사냥선');
  });

  it('요격기 선택 창: 모르는 급은 이름을 가리고 급을 넘기지 않는다', () => {
    const c = newCampaign(11);
    expect(interceptTarget(c, contact())).toEqual({ ufoName: UFO_UNKNOWN_NAME });
    c.encountered = [ufoSightKey('transport')];
    expect(interceptTarget(c, contact())).toEqual({ ufoName: '수송선', ufoClass: 'transport' });
  });
});

describe('자원 미션·놓친 작전 (결정 51)', () => {
  it('보상 줄은 성공하면 받는 것을 모두 적는다 (무기 파편, 비행체 부품)', () => {
    const c = newCampaign(11);
    const offer = createResourceMission(c, 'salvage')!;
    c.missions.push(offer, { ...offer, id: 'debris_1', origin: 'debris', kind: 'recover', ufoClass: 'transport', rewards: { alloy: 45 } });
    for (const m of campaignToCommandVm(c, createCommandClock()).missions) {
      const gains = missionGains(c.missions.find((x) => x.id === m.id)!);
      for (const [k, n] of Object.entries(gains)) expect(m.rewardsText, m.id).toContain(`${itemName(k)} +${n}`);
    }
    expect(missionGains(offer).fragment).toBeGreaterThan(0);
  });

  it('"채울 수 있다"는 정말 채워지는 재료에만 쓴다. 모자라지만 이것만으로 부족하면 보탬이 된다고 한다', () => {
    const say = (left: number): string => {
      const c = newCampaign(11);
      const offer = createResourceMission(c, 'salvage')!;
      c.missions.push(offer);
      c.materials.alloy = 0;
      const short = resourceShortages(c).find((s) => s.key === 'alloy')!;
      // 작전 하나로 left 만큼 남도록 가진 합금을 맞춘다
      offer.rewards = { alloy: Math.max(1, short.shortBy - left) };
      return strategyAlerts(createCommandClock(), c, [{ kind: 'resourceMission', missionId: offer.id, origin: 'salvage', regionId: offer.regionId! }])[0].body[0];
    };
    expect(say(0)).toMatch(/외계 합금.*채울 수 있다/);
    expect(say(1)).not.toMatch(/외계 합금.*채울 수 있다/);
    expect(say(1)).not.toMatch(/\(를\)/);
  });

  it('자원 미션: 자원 분류 핀, 브리핑 재료 힌트(모자람 표시), 생길 때 카드', () => {
    const c = newCampaign(11);
    c.materials.alloy = 0;
    const offer = createResourceMission(c, 'salvage')!;
    c.missions.push(offer);
    const vm = campaignToCommandVm(c, createCommandClock());
    const pin = vm.missions.find((m) => m.id === offer.id)!;
    expect(pin.origin).toBe('supply');
    expect(pin.gains?.length).toBeGreaterThan(0);
    expect(pin.gains?.every((g) => g.amount > 0 && g.name.length > 0)).toBe(true);
    const alerts = strategyAlerts(createCommandClock(), c, [{ kind: 'resourceMission', missionId: offer.id, origin: 'salvage', regionId: offer.regionId! }]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: 'resourceMission', targetId: offer.id, regionId: offer.regionId });
    expect(alerts[0].title).toContain('합금 수집');
    expect(alerts[0].actions[0].id).toBe('openMission');
  });

  it('시한이 지나 놓친 작전은 한 번에 카드 하나로 묶는다', () => {
    const c = newCampaign(12);
    const events: StrategyEvent[] = [
      { kind: 'missionIgnored', missionId: 'a', origin: 'abduction', regionId: 'eu-west' },
      { kind: 'missionIgnored', missionId: 'b', origin: 'terror', regionId: 'sa-east' },
    ];
    const alerts = strategyAlerts(createCommandClock(), c, events);
    expect(alerts.map((a) => a.type)).toEqual(['missionLost']);
    expect(alerts[0].title).toContain('2건');
    expect(alerts[0].body[0]).toContain('납치');
    expect(alerts[0].body[0]).toContain('테러');
  });
});

describe('새 스토리 작전 카드 (관문 충족 → 바로 생김, a51a69c)', () => {
  it('진행 전후 missions 를 비교해 새 story 작전마다 카드 하나, 이미 있던 작전은 카드 없음', () => {
    const after = newCampaign(13);
    const story = after.missions.find((m) => m.story)!;
    const before = { ...after, missions: after.missions.filter((m) => m.id !== story.id) };
    const alerts = newStoryAlerts(createCommandClock(), before, after);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: 'storyMission', targetId: story.id });
    expect(alerts[0].title).toContain('1장');
    expect(alerts[0].regionId).not.toBe(after.strategy.hqRegion);
    expect(newStoryAlerts(createCommandClock(), after, after)).toHaveLength(0);
  });
});

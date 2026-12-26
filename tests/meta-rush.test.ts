// 서둘러 끝내기(결정 118)와 옛 기간으로 시작한 일 줄이기: 견적, 지불, 끝난 결과, 거절, 저장 불러오기
import { describe, expect, it } from 'vitest';
import { EXCAVATION, facilityDef } from '../src/content/facilities';
import { PSI_TEST } from '../src/content/psi';
import { SATELLITE } from '../src/content/strategy';
import {
  enqueueResearch,
  excavateCell,
  newCampaign,
  orderInterceptor,
  parseSave,
  passDays,
  rushFinish,
  rushQuote,
  serializeSave,
  startFoundry,
  startResearch,
  type CampaignState,
} from '../src/meta';
import { shortenJobs } from '../src/meta/pace';
import { err, ok, rich, withFacilities } from './meta-helpers';

const NOW = '2026-12-26T00:00:00.000Z';
const base = (): CampaignState => rich(newCampaign(1), 1000);

describe('서둘러 끝내기 (결정 118)', () => {
  it('연구: 값은 남은 날에 비례하고, 끝나면 대기열의 다음 연구가 시작된다. 재료는 더 내지 않는다', () => {
    let c = base();
    c.stores['specimen:chaser'] = 1;
    c = ok(startResearch(c, 'analysis:alloy')).campaign;
    c = ok(enqueueResearch(c, 'autopsy:chaser')).campaign;
    const target = { kind: 'research', id: 'analysis:alloy' } as const;
    const q = rushQuote(c, target)!;
    expect(q).toMatchObject({ after: 1000 - q.cost, ok: true });
    const later = rushQuote(ok(passDays(c, 1)).campaign, target)!;
    expect(later.daysLeft).toBe(q.daysLeft - 1);
    expect(later.cost).toBeLessThan(q.cost);
    // 대기열에 있는 연구는 서두를 수 없다
    expect(rushQuote(c, { kind: 'research', id: 'autopsy:chaser' })).toBeNull();
    const alloy = c.materials.alloy;
    const r = ok(rushFinish(c, target));
    expect(r.done.completed).toEqual(['analysis:alloy']);
    expect(r.campaign.materials).toMatchObject({ sample: q.after, alloy });
    expect(r.campaign.research).toMatchObject({ active: 'autopsy:chaser', done: expect.arrayContaining(['analysis:alloy']) });
    expect(r.campaign.day).toBe(c.day);
    expect(c.research.active).toBe('analysis:alloy'); // 원본은 그대로
  });

  it('자금이 모자라면 값은 보이지만 끝낼 수 없다', () => {
    const c = ok(startResearch(base(), 'analysis:alloy')).campaign;
    c.materials.sample = 5;
    const target = { kind: 'research', id: 'analysis:alloy' } as const;
    expect(rushQuote(c, target)).toMatchObject({ ok: false });
    expect(rushQuote(c, target)!.after).toBeLessThan(0);
    expect(err(rushFinish(c, target))).toBe('not_enough_materials');
  });

  it('굴착: 칸이 바로 뚫리고 기다리던 굴착이 시작된다. 기다리는 공사는 서두를 수 없다', () => {
    const order = (c: CampaignState, col: number): CampaignState => {
      const r = excavateCell(c, 1, col);
      if (!r.ok) throw new Error(r.error);
      return r.campaign;
    };
    const c = order(order(base(), 4), 5);
    const [first, second] = c.base.jobs;
    expect(rushQuote(c, { kind: 'base', id: second.id })).toBeNull();
    expect(err(rushFinish(c, { kind: 'base', id: second.id }))).toBe('not_queued');
    const r = ok(rushFinish(c, { kind: 'base', id: first.id }));
    expect(r.done.baseEvents.map((e) => e.kind)).toEqual(['excavated', 'started']);
    expect(r.campaign.base.jobs).toMatchObject([{ id: second.id, active: true, daysLeft: EXCAVATION.days }]);
  });

  it('개량 공방 과제: 공방이 있어야 서두를 수 있다', () => {
    let c = withFacilities(base(), 'foundry');
    c.storyProgress = 2;
    c.research.done.push('analysis:fragments');
    c = ok(startFoundry(c, 'foundry:salvage')).campaign;
    const target = { kind: 'foundry', id: 'foundry:salvage' } as const;
    expect(ok(rushFinish(c, target)).done.foundryCompleted).toEqual(['foundry:salvage']);
    const none = structuredClone(c);
    for (const cell of none.base.cells) if (cell.facility === 'foundry') delete cell.facility;
    expect(rushQuote(none, target)).toBeNull();
  });

  it('위성은 재고로, 요격기는 격납고로 바로 온다', () => {
    let c = base();
    c.strategy.satelliteOrders.push({ id: 90, quantity: 2, days: SATELLITE.buildDays, daysLeft: 3 });
    const stock = c.strategy.satelliteStock;
    const sat = ok(rushFinish(c, { kind: 'satellite', id: 90 }));
    expect(sat.campaign.strategy.satelliteStock).toBe(stock + 2);
    expect(sat.campaign.strategy.satelliteOrders).toEqual([]);
    c = ok(orderInterceptor(c, 'interceptor')).campaign;
    const craft = ok(rushFinish(c, { kind: 'interceptor', id: c.interceptorOrders![0].id }));
    expect(craft.campaign.interceptors).toHaveLength(c.interceptors.length + 1);
    expect(craft.campaign.interceptorOrders).toEqual([]);
  });

  it('마지막 조건을 서둘러 채우면 스토리 작전이 바로 나온다', () => {
    const c = base();
    c.storyProgress = 5;
    c.inventory.nest_key = 1;
    c.missions = c.missions.filter((m) => !m.story);
    c.research.active = 'story:nest-key';
    c.research.started['story:nest-key'] = 0;
    const r = ok(rushFinish(c, { kind: 'research', id: 'story:nest-key' }));
    expect(r.campaign.missions.some((m) => m.story)).toBe(true);
  });
});

describe('옛 기간으로 시작한 일 (결정 118)', () => {
  it('불러오면 남은 날이 새 기간의 비율로 줄고, 다시 불러와도 더 줄지 않는다', () => {
    const c = base();
    c.base.jobs.push(
      { id: 1, kind: 'excavate', floor: 1, col: 4, days: 5, daysLeft: 5, active: true, paid: { funds: 10, items: {} } },
      { id: 2, kind: 'repair', floor: 1, col: 2, facility: 'uplink', days: 30, daysLeft: 20, active: false, paid: { funds: 0, items: {} } },
    );
    c.base.nextJobId = 3;
    c.strategy.satelliteOrders.push({ id: 90, quantity: 1, days: 12, daysLeft: 6 });
    c.roster[0].status = 'enhancing';
    c.enhanceJobs = [{ soldierId: c.roster[0].id, kind: 'psi', days: 7, daysLeft: 7, paid: {} }];
    const once = parseSave(serializeSave(c, NOW));
    if (once.status !== 'success') throw new Error(once.status);
    const d = once.campaign;
    expect(d.base.jobs[0]).toMatchObject({ days: EXCAVATION.days, daysLeft: EXCAVATION.days });
    expect(d.base.jobs[1]).toMatchObject({ days: 30, daysLeft: 20 }); // 수리 기간은 정의가 따로 없어 그대로
    expect(d.strategy.satelliteOrders[0]).toMatchObject({ days: SATELLITE.buildDays, daysLeft: SATELLITE.buildDays / 2 });
    expect(d.enhanceJobs[0]).toMatchObject({ days: PSI_TEST.days, daysLeft: PSI_TEST.days });
    const twice = parseSave(serializeSave(d, NOW));
    expect(twice.status === 'success' && twice.campaign).toEqual(d);
  });

  it('거의 끝난 일도 하루는 남고, 새 기간보다 짧게 시작한 일은 건드리지 않는다', () => {
    const c = base();
    const lab = facilityDef('lab').days;
    c.base.jobs.push(
      { id: 1, kind: 'build', floor: 1, col: 4, facility: 'lab', days: 10, daysLeft: 1, active: true, paid: { funds: 60, items: {} } },
      { id: 2, kind: 'build', floor: 1, col: 5, facility: 'lab', days: lab - 1, daysLeft: lab - 1, active: true, paid: { funds: 60, items: {} } },
    );
    shortenJobs(c);
    expect(c.base.jobs).toMatchObject([{ days: lab, daysLeft: 1 }, { days: lab - 1, daysLeft: lab - 1 }]);
  });
});

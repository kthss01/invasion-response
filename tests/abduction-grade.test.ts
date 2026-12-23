// 월말 등급의 납치 집계: 묶음 단위 (결정 51 후속, level-design·campaign-flow 동의).
// 묶음에서 하나라도 대응하면 0건, 셋 다 놓치면 1건. 지역 공포와 missionIgnored 사건은 지역마다 그대로다.
import { describe, expect, it } from 'vitest';
import { PANIC } from '../src/content/strategy';
import { chooseMission, newCampaign } from '../src/meta';
import { regionState } from '../src/meta/strategy';
import { expireOffers } from '../src/meta/strategy/day';
import { ok } from './meta-helpers';

describe('납치 집계 (월말 등급)', () => {
  it('묶음 하나에 대응하면 나머지 미대응은 부정 사건·월간 사건에 세지 않고 공포만 오른다', () => {
    const c = newCampaign(21);
    const group = c.missions.filter((m) => m.origin === 'abduction');
    expect(group).toHaveLength(3);
    const [chosen, ...ignored] = group;
    const r = ok(chooseMission(c, chosen.id, [c.roster[0].id]));
    expect(r.campaign.strategy.negatives).toBe(c.strategy.negatives);
    expect(r.campaign.strategy.monthEvents.abductionIgnored).toBeUndefined();
    for (const m of ignored) expect(regionState(r.campaign.strategy, m.regionId)!.panic).toBe(PANIC.start + PANIC.abductionIgnored);
    const evs = r.strategyEvents.filter((e) => e.kind === 'missionIgnored');
    expect(evs).toHaveLength(2);
    expect(evs.every((e) => e.kind === 'missionIgnored' && e.panic && Object.keys(e.panic).length > 0)).toBe(true);
  });

  it('묶음 셋을 모두 놓치면 1건, 지역 공포와 사건은 셋 다', () => {
    const c = structuredClone(newCampaign(21));
    const group = c.missions.filter((m) => m.origin === 'abduction');
    const at = group[0].expiresAtHour!;
    c.day = Math.floor(at / 24);
    c.hour = at % 24;
    const events = expireOffers(c);
    expect(c.strategy.negatives).toBe(1);
    expect(c.strategy.monthEvents.abductionIgnored).toBe(1);
    expect(events.filter((e) => e.kind === 'missionIgnored')).toHaveLength(3);
    for (const m of group) expect(regionState(c.strategy, m.regionId)!.panic).toBe(PANIC.start + PANIC.abductionIgnored);
  });

  it('묶음이 따로 만료되면 마지막 하나만 센다', () => {
    const c = structuredClone(newCampaign(21));
    const group = c.missions.filter((m) => m.origin === 'abduction');
    const at = group[0].expiresAtHour!;
    group[0].expiresAtHour = at - 2;
    c.day = Math.floor((at - 2) / 24);
    c.hour = (at - 2) % 24;
    expireOffers(c);
    expect(c.strategy.negatives).toBe(0);
    c.day = Math.floor(at / 24);
    c.hour = at % 24;
    expireOffers(c);
    expect(c.strategy.negatives).toBe(1);
    expect(c.strategy.monthEvents.abductionIgnored).toBe(1);
  });
});

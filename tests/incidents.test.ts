// 상황 사건 (결정 74): 데이터 약속, 결정성, 시간 분할 불변, 선택의 대가와 후속 소식, 저장.
import { describe, expect, it } from 'vitest';
import { effectText, incidentHint } from '../src/app/campaignNews';
import { advanceCommand, campaignToCommandVm, createCommandClock, incidentResultAlert, pruneAlerts } from '../src/app/commandAdapter';
import { SPEAKERS } from '../src/content/commandLines';
import { INCIDENT, INCIDENTS, findIncident } from '../src/content/incidents';
import { newCampaign, nextIncidentHour, nowHour, passHours, resolveIncident, type CampaignState } from '../src/meta';
import { parseSave, serializeSave } from '../src/meta/save';

const pass = (c: CampaignState, h: number): CampaignState => {
  const r = passHours(c, h);
  if (!r.ok) throw new Error(r.error);
  return r.campaign;
};

/** 첫 사건이 뜰 때까지 진행 */
function untilIncident(seed: number): CampaignState {
  let c = newCampaign(seed);
  for (let i = 0; i < 300 && !c.strategy.incidents.pending; i++) c = pass(c, 1);
  return c;
}

/** 정한 사건을 기다리는 캠페인 */
function waiting(id: string, regionId?: string, seed = 1): CampaignState {
  const c = newCampaign(seed);
  c.materials.sample = 100;
  c.materials.alloy = 100;
  c.stores.fragment = 20;
  c.strategy.incidents = { nextHour: nowHour(c), serial: 1, pending: { incidentId: id, serial: 1, hour: nowHour(c), ...(regionId ? { regionId } : {}) }, later: [], seen: [id] };
  return c;
}

describe('상황 사건 데이터', () => {
  it('ID 가 겹치지 않고, 마지막 선택지는 대가도 효과도 없다', () => {
    expect(new Set(INCIDENTS.map((d) => d.id)).size).toBe(INCIDENTS.length);
    for (const d of INCIDENTS) {
      expect(SPEAKERS[d.who]).toBeTruthy();
      expect(d.options.length).toBeGreaterThanOrEqual(2);
      const last = d.options.at(-1)!;
      expect(last.cost, d.id).toBeUndefined();
      expect(last.later, d.id).toBeUndefined();
      expect(last.outcomes.every((o) => o.effect === undefined), d.id).toBe(true);
      expect(new Set(d.options.map((o) => o.id)).size).toBe(d.options.length);
    }
  });

  it('기지 안의 일은 지역을 말하거나 공포를 움직이지 않는다', () => {
    for (const d of INCIDENTS.filter((x) => x.place === 'base')) {
      expect(JSON.stringify(d), d.id).not.toContain('{region}');
      for (const o of d.options.flatMap((x) => [...x.outcomes, ...(x.later?.outcomes ?? [])])) expect(o.effect?.panic, d.id).toBeUndefined();
    }
  });

  it('고르기 전 안내에 비용·확률·후속 소식이 나온다', () => {
    const o = findIncident('reporter')!.options[0];
    expect(incidentHint(o)).toBe('60% 공포 −1 / 40% 공포 +1');
    expect(incidentHint(findIncident('refugees')!.options[0])).toBe('시료 −14 → 공포 −1 → 4일 뒤 소식');
    expect(incidentHint(findIncident('refugees')!.options[1])).toBe('아무 일도 일어나지 않는다');
    expect(effectText({ alloy: 9, panic: 1 })).toBe('합금 +9 · 공포 +1');
  });
});

describe('상황 사건 규칙', () => {
  it('첫 사건은 며칠 안에 자정이 아닌 시각에도 일어나고, 같은 시드는 같은 사건이다', () => {
    const hours = Array.from({ length: 12 }, (_, i) => {
      const a = untilIncident(i + 1);
      const p = a.strategy.incidents.pending!;
      expect(p.hour - nowHour(newCampaign(i + 1))).toBeGreaterThanOrEqual(INCIDENT.firstHours);
      expect(p.hour - nowHour(newCampaign(i + 1))).toBeLessThan(INCIDENT.firstHours + INCIDENT.firstJitterHours);
      expect(untilIncident(i + 1).strategy.incidents).toEqual(a.strategy.incidents);
      return p.hour % 24;
    });
    expect(hours.some((h) => h !== 0)).toBe(true);
  });

  it('시간을 어떻게 나눠 흘려도 결과가 같다', () => {
    const whole = pass(newCampaign(9), 24 * 20);
    let split = newCampaign(9);
    for (const h of [5, 7, 13, 24, 1, 50, 30]) split = pass(split, h);
    split = pass(split, 24 * 20 - 130);
    expect(split).toEqual(whole);
  });

  it('작전·접촉의 난수를 건드리지 않는다: 사건에 답해도 rngCounter 가 그대로다', () => {
    const c = waiting('scrap-dealer', 'eu-west');
    const r = resolveIncident(c, 'buy');
    expect(r.ok && r.campaign.rngCounter).toBe(c.rngCounter);
  });

  it('선택: 비용을 내고 결과를 받는다. 재료가 모자라면 거절', () => {
    const c = waiting('scrap-dealer', 'eu-west');
    const r = resolveIncident(c, 'buy');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.campaign.materials).toMatchObject({ sample: 82, alloy: 112 });
    expect(r.campaign.strategy.incidents.pending).toBeNull();
    expect(r.campaign.strategy.incidents.nextHour).toBeGreaterThanOrEqual(nowHour(c) + INCIDENT.gapHours);
    const seized = resolveIncident(c, 'seize');
    expect(seized.ok && seized.result.panic).toEqual({ 'eu-west': 1 });
    const poor = structuredClone(c);
    poor.materials.sample = 3;
    expect(resolveIncident(poor, 'buy')).toEqual({ ok: false, error: 'not_enough_materials' });
    expect(resolveIncident(poor, 'turn-away').ok).toBe(true);
    expect(resolveIncident(poor, 'nope').ok).toBe(false);
    expect(resolveIncident(newCampaign(1), 'buy').ok).toBe(false);
  });

  it('후속 소식은 정한 날에 한 번 온다', () => {
    const c = waiting('fever', 'eu-west');
    const r = resolveIncident(c, 'team');
    if (!r.ok) throw new Error(r.error);
    expect(r.result.laterDays).toBe(3);
    const before = passHours(r.campaign, 71);
    expect(before.ok && before.strategyEvents.some((e) => e.kind === 'incidentLater')).toBe(false);
    if (!before.ok) return;
    const after = passHours(before.campaign, 1);
    if (!after.ok) return;
    expect(after.strategyEvents.filter((e) => e.kind === 'incidentLater')).toHaveLength(1);
    expect(after.campaign.stores.fragment).toBe(24);
    expect(after.campaign.strategy.incidents.later).toHaveLength(0);
  });

  it('답하지 않고 이틀이 지나면 넘긴 것으로 본다', () => {
    const c = waiting('reporter', 'eu-west');
    const next = pass(c, INCIDENT.expireHours);
    expect(next.strategy.incidents.pending).toBeNull();
    expect(next.strategy.incidents.serial).toBe(2);
  });

  it('두 달 동안 여러 번 일어나고 같은 사건이 되풀이되지 않는다', () => {
    for (const seed of [1, 2, 3]) {
      let c = newCampaign(seed);
      for (let i = 0; i < 60 * 24; i += 6) {
        c = pass(c, 6);
        const p = c.strategy.incidents.pending;
        if (p) {
          const r = resolveIncident(c, findIncident(p.incidentId)!.options.at(-1)!.id);
          if (r.ok) c = r.campaign;
        }
      }
      const seen = c.strategy.incidents.seen;
      expect(seen.length).toBeGreaterThanOrEqual(6);
      expect(new Set(seen).size).toBe(seen.length);
    }
  });
});

describe('상황 사건 저장·화면', () => {
  it('기다리는 사건과 후속 소식이 저장을 거쳐도 같다. 이 필드가 없는 저장도 읽는다', () => {
    const c = waiting('fever', 'eu-west');
    const r = resolveIncident(c, 'team');
    if (!r.ok) throw new Error(r.error);
    const both = structuredClone(r.campaign);
    both.strategy.incidents.pending = { incidentId: 'letters', serial: 2, hour: nowHour(c), regionId: 'sa-east' };
    const back = parseSave(serializeSave(both, '2026-01-01T00:00:00.000Z'));
    expect(back.status === 'success' && back.campaign.strategy.incidents).toEqual(both.strategy.incidents);
    const old = JSON.parse(serializeSave(newCampaign(1), '2026-01-01T00:00:00.000Z')) as Record<string, unknown>;
    const drop = (o: unknown): void => {
      if (typeof o !== 'object' || o === null) return;
      const rec = o as Record<string, unknown>;
      delete rec.incidents;
      delete rec.monthEvents;
      Object.values(rec).forEach(drop);
    };
    drop(old);
    const read = parseSave(JSON.stringify(old));
    expect(read.status).toBe('success');
    if (read.status === 'success') expect(pass(read.campaign, 24 * 5).strategy.incidents.seen.length).toBe(1);
  });

  it('감시 진행이 사건 시각에서 멈추고 카드가 뜬다. 답하면 결과 카드로 바뀐다', () => {
    let c = newCampaign(4);
    const clock = createCommandClock();
    for (let i = 0; i < 60 && !clock.alerts.some((a) => a.type === 'incident'); i++) {
      clock.alerts = [];
      const due = nextIncidentHour(c)!;
      c = advanceCommand(c, clock, 200).campaign;
      if (clock.alerts.some((a) => a.type === 'incident')) expect(nowHour(c)).toBe(due);
    }
    const card = campaignToCommandVm(c, clock).alerts.find((a) => a.type === 'incident')!;
    expect(card.voice!.line.length).toBeGreaterThan(0);
    expect(card.body.join('')).not.toContain('{region}');
    const last = card.actions.at(-1)!;
    expect(last).toMatchObject({ id: 'chooseIncident', hint: '아무 일도 일어나지 않는다' });
    const r = resolveIncident(c, last.targetId!);
    if (!r.ok) throw new Error(r.error);
    expect(incidentResultAlert(clock, r.campaign, r.result).news![0].text.length).toBeGreaterThan(0);
    pruneAlerts(r.campaign, clock);
    expect(clock.alerts.some((a) => a.type === 'incident')).toBe(false);
  });

  it('카드 없이 남은 사건은 이어하기에서 카드를 다시 만든다. 두 번 만들지는 않는다', () => {
    const c = waiting('dismantle');
    const clock = createCommandClock();
    pruneAlerts(c, clock);
    pruneAlerts(c, clock);
    expect(clock.alerts.filter((a) => a.type === 'incident')).toHaveLength(1);
    c.stores.fragment = 0;
    const act = campaignToCommandVm(c, clock).alerts[0].actions[0];
    expect(act.disabled).toBe(true);
    expect(act.hint).toContain('재료 부족');
  });
});

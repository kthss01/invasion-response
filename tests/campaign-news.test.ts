// 캠페인 흐름의 소식 (결정 74): 고르지 않은 곳의 결과, 작전 중 생긴 사건, 월말 평가의 근거, 연구 완료 보고.
import { describe, expect, it } from 'vitest';
import { eventNews, incidentHint, panicShifts, percents, reportFirst, reportStory, researchPicks } from '../src/app/campaignNews';
import { advanceCommand, campaignToCommandVm, createCommandClock, dayAlerts, panicWarningAlerts, pruneAlerts, returnAlerts, strategyAlerts } from '../src/app/commandAdapter';
import { AFTERMATH_LINES, EVENT_VOICES, GRADE_LINES, LEFT_BEHIND_LINES, MONTH_EVENT_LABELS, STORY_BRIEFS, pickLine } from '../src/content/commandLines';
import { INCIDENTS } from '../src/content/incidents';
import { STORY_MISSIONS } from '../src/content/missions';
import { RESEARCH } from '../src/content/research';
import { applyMissionReport, chooseMission, newCampaign, passHours, type CampaignState, type StrategyEvent } from '../src/meta';
import { parseSave, serializeSave } from '../src/meta/save';
import { createAbductionGroup, runMonthlyReport } from '../src/meta/strategy';
import type { MissionReport } from '../src/squad/contract';

function report(c: CampaignState, outcome: MissionReport['outcome'] = 'success'): MissionReport {
  const a = c.activeMission!;
  return {
    missionId: a.offer.id,
    outcome,
    soldiers: a.squadIds.map((id) => ({ id, outcome: 'ok', kills: 5, damageTaken: 0, downedCount: 0, shotsFired: 10, shotsHit: 5 })),
    materialsGained: {},
    timeSec: 100,
  };
}

/** 납치 세 곳 가운데 첫 곳으로 출격한 캠페인 */
function sortie(seed = 5): CampaignState {
  const c = newCampaign(seed);
  c.missions.push(...createAbductionGroup(c));
  const m = c.missions.find((x) => x.origin === 'abduction')!;
  const r = chooseMission(c, m.id, c.roster.slice(0, 2).map((s) => s.id));
  if (!r.ok) throw new Error(r.error);
  return r.campaign;
}

describe('고르지 않은 곳에서 벌어진 일', () => {
  it('출격할 때 포기한 두 곳과 실제로 오른 공포를 진행 중 작전에 남기고, 저장해도 그대로다', () => {
    const c = sortie();
    expect(c.activeMission!.leftBehind).toHaveLength(2);
    for (const l of c.activeMission!.leftBehind!) expect(l.panic[l.regionId]).toBeGreaterThan(0);
    const back = parseSave(serializeSave(c, '2026-01-01T00:00:00.000Z'));
    expect(back.status).toBe('success');
    if (back.status === 'success') expect(back.campaign.activeMission!.leftBehind).toEqual(c.activeMission!.leftBehind);
  });

  it('귀환 보고 카드: 다녀온 곳 1 + 고르지 않은 곳 2, 공포 전 → 후가 실제 값과 맞는다', () => {
    const before = sortie();
    const r = applyMissionReport(before, report(before));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const cards = returnAlerts(createCommandClock(), before, r.campaign, r.debrief, before.activeMission!.offer);
    const card = cards.find((a) => a.type === 'missionAftermath')!;
    expect(card.news!.map((n) => n.tone)).toEqual(['good', 'bad', 'bad']);
    expect(card.regionIds).toHaveLength(3);
    for (const n of card.news!) {
      expect(n.text).not.toContain('{region}');
      expect(n.shifts[0].after - n.shifts[0].before).toBeGreaterThanOrEqual(n.tone === 'bad' ? 1 : -1);
    }
    // 마지막 소식의 값은 지금 공포와 같다
    const panic = (id: string): number => r.campaign.strategy.regions.find((x) => x.id === id)!.panic;
    expect(card.news!.flatMap((n) => n.shifts).some((s) => s.after === panic(s.regionId))).toBe(true);
    expect(card.actions.at(-1)!.id).toBe('dismiss');
  });

  it('작전에 나간 12시간 동안 생긴 사건도 카드가 된다', () => {
    // 납치·테러·요청이 나오는 날까지 작전만 이어서 나간다: 메타가 낸 사건 종류마다 카드가 있어야 한다
    let c = newCampaign(3);
    const cardFor: Record<string, string> = { abduction: 'abduction', terror: 'terror', council: 'councilMission', monthlyReport: 'monthlyReport', councilRequest: 'councilRequest', resourceMission: 'resourceMission', rescueMission: 'rescueMission' };
    let seen = 0;
    for (let i = 0; i < 160; i++) {
      const m = c.missions.find((x) => !x.story) ?? c.missions[0];
      if (!m) {
        const p = passHours(c, 24);
        if (p.ok) c = p.campaign;
        continue;
      }
      const ids = c.roster.filter((s) => s.status === 'ready').slice(0, 2).map((s) => s.id);
      const go = chooseMission(c, m.id, ids);
      if (!go.ok) break;
      const r = applyMissionReport(go.campaign, report(go.campaign));
      if (!r.ok) break;
      const types = returnAlerts(createCommandClock(), go.campaign, r.campaign, r.debrief, m).map((a) => a.type as string);
      for (const e of r.debrief.strategyEvents) {
        if (!cardFor[e.kind]) continue;
        expect(types).toContain(cardFor[e.kind]);
        seen += 1;
      }
      for (const k of r.debrief.newContacts) expect(types, k.id).toContain('ufoDetected');
      c = r.campaign;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('공포를 거꾸로 되짚는다: 같은 지역이 두 번 오르면 차례대로 이어진다', () => {
    const c = newCampaign(1);
    c.strategy.regions.find((r) => r.id === 'eu-west')!.panic = 4;
    const [a, b] = panicShifts(c, [
      { regionId: 'eu-west', panic: { 'eu-west': 2 } },
      { regionId: 'eu-west', panic: { 'eu-west': 1 } },
    ]);
    expect([a[0].before, a[0].after, b[0].before, b[0].after]).toEqual([1, 3, 3, 4]);
  });

  it('요격하지 않은 비행체와 시한을 넘긴 작전은 한 카드의 소식으로 묶는다', () => {
    const c = newCampaign(12);
    const events: StrategyEvent[] = [
      { kind: 'missionIgnored', missionId: 'a', origin: 'abduction', regionId: 'eu-west', panic: { 'eu-west': 2 } },
      { kind: 'contactLost', contactId: 'k', regionId: 'sa-east', panic: { 'sa-east': 2 } },
    ];
    const cards = strategyAlerts(createCommandClock(), c, events);
    expect(cards).toHaveLength(1);
    expect(cards[0].news).toHaveLength(2);
    expect(strategyAlerts(createCommandClock(), c, [events[1]])[0].title).toContain('놓친 비행체');
    expect(eventNews(c, events).visited).toHaveLength(0);
  });

  it('이미 끝난 작전의 카드는 지운다', () => {
    const c = newCampaign(5);
    const group = createAbductionGroup(c);
    c.missions.push(...group);
    const clock = createCommandClock();
    clock.alerts = strategyAlerts(clock, c, [{ kind: 'abduction', groupId: group[0].groupId!, missionIds: group.map((m) => m.id) }]);
    pruneAlerts(c, clock);
    expect(clock.alerts).toHaveLength(1);
    c.missions = c.missions.filter((m) => !m.groupId);
    pruneAlerts(c, clock);
    expect(clock.alerts).toHaveLength(0);
  });
});

describe('납치 세 곳의 보상', () => {
  it('세 곳의 보상 성격이 서로 다르고, 같은 시드면 같다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const group = createAbductionGroup(newCampaign(seed));
      expect(group.length).toBe(3);
      const kind = (m: (typeof group)[number]): string => m.staffReward?.kind ?? (m.rewards.alloy ? 'materials' : 'sampleOnly');
      const staff = group.map(kind).filter((k) => k === 'scientists' || k === 'engineers');
      expect(staff.length).toBeGreaterThanOrEqual(1);
      expect(new Set(staff).size).toBe(staff.length);
      for (const m of group) expect(Object.values(m.rewards).every((n) => Number.isInteger(n) && n! > 0)).toBe(true);
      expect(createAbductionGroup(newCampaign(seed))).toEqual(group);
    }
  });

  it('인력 보상이 걸린 납치에 성공하면 인력을 받는다', () => {
    const c = newCampaign(5);
    c.missions.push(...createAbductionGroup(c));
    const m = c.missions.find((x) => x.staffReward)!;
    const go = chooseMission(c, m.id, c.roster.slice(0, 2).map((s) => s.id));
    if (!go.ok) throw new Error(go.error);
    const people = (x: CampaignState): number => x.staffing.scientists + x.strategy.engineersGained;
    const win = applyMissionReport(go.campaign, report(go.campaign));
    const lose = applyMissionReport(go.campaign, report(go.campaign, 'failed'));
    expect(win.ok && people(win.campaign)).toBe(people(c) + 1);
    expect(lose.ok && people(lose.campaign)).toBe(people(c));
  });
});

describe('월말 평가', () => {
  it('그달의 일을 세어 보고에 담고 비운다', () => {
    const c = newCampaign(2);
    c.strategy.monthEvents = { abductionIgnored: 2, ufoShotDown: 3 };
    const events: StrategyEvent[] = [];
    const r = runMonthlyReport(c, 1, events);
    expect(r.events).toEqual({ abductionIgnored: 2, ufoShotDown: 3 });
    expect(c.strategy.monthEvents).toEqual({});
    const s = reportStory(r);
    expect(s.deeds).toEqual(expect.arrayContaining([{ tone: 'bad', label: '모두 놓친 납치 묶음', count: 2 }, { tone: 'good', label: '비행체 격추', count: 3 }]));
    expect(s.comment!.length).toBeGreaterThan(0);
  });

  it('평가 카드가 그 평가에서 떠난 지역보다 먼저 온다', () => {
    const c = newCampaign(2);
    for (const r of c.strategy.regions.slice(3, 6)) Object.assign(r, { panic: 5, neglected: true });
    const events: StrategyEvent[] = [];
    runMonthlyReport(c, 1, events);
    expect(events.at(-1)!.kind).toBe('monthlyReport');
    const kinds = reportFirst(events).map((e) => e.kind);
    expect(kinds[0]).toBe('monthlyReport');
    expect(kinds.filter((k) => k === 'regionLeft').length).toBe(events.filter((e) => e.kind === 'regionLeft').length);
    expect(kinds).toHaveLength(events.length);
  });

  it('평가 5일 전, 공포 4 이상인 지역이 있을 때만 한 번 경고한다', () => {
    const before = newCampaign(4);
    before.day = 24;
    const after = structuredClone(before);
    after.day = 25;
    expect(panicWarningAlerts(createCommandClock(), before, after)).toHaveLength(0);
    after.strategy.regions[4].panic = 5;
    const cards = panicWarningAlerts(createCommandClock(), before, after);
    expect(cards).toHaveLength(1);
    expect(cards[0].title).toContain('5일');
    const next = structuredClone(after);
    next.day = 26;
    expect(panicWarningAlerts(createCommandClock(), after, next)).toHaveLength(0);
  });
});

describe('이탈 경고의 말과 규칙', () => {
  const lines = (set: (c: CampaignState) => void): string[] => {
    const before = newCampaign(4);
    before.day = 24;
    const after = structuredClone(before);
    after.day = 25;
    set(after);
    const [card] = panicWarningAlerts(createCommandClock(), before, after);
    return [...card.body, ...card.news!.map((n) => n.text)];
  };

  it('반드시 떠난다고 말하지 않고, 한 달 상한을 난이도에 맞춰 적는다', () => {
    const risk = (difficulty: 'normal' | 'hard') => lines((c) => {
      c.strategy.difficulty = difficulty;
      for (const r of c.strategy.regions.slice(3, 9)) Object.assign(r, { panic: 5, neglected: true, satellite: 'none' });
    });
    expect(risk('normal')[0]).toContain('많아야 2곳');
    expect(risk('hard')[0]).toContain('많아야 3곳');
    expect(risk('normal').join()).not.toContain('반드시');
    // 규칙도 그렇다: 여섯 곳이 모두 위험해도 두 곳까지만 떠난다
    const c = newCampaign(4);
    for (const r of c.strategy.regions.slice(3, 9)) Object.assign(r, { panic: 5, neglected: true, satellite: 'none' });
    runMonthlyReport(c, 1, []);
    expect(c.strategy.regions.filter((r) => r.left)).toHaveLength(2);
  });

  it('위성이 지키는 지역은 떠나지 않는다고 적고, 판정에서도 떠나지 않는다', () => {
    const set = (c: CampaignState): void => { Object.assign(c.strategy.regions[4], { panic: 5, neglected: true, satellite: 'active' }); };
    expect(lines(set)[1]).toContain('떠나지 않는다');
    for (let seed = 1; seed <= 20; seed++) {
      const c = newCampaign(seed);
      set(c);
      runMonthlyReport(c, 1, []);
      expect(c.strategy.regions[4].left, `시드 ${seed}`).toBe(false);
    }
  });
});

describe('사건 카드의 확률', () => {
  it('결과가 여럿이면 합이 100이고, 실제 무게와 1% 넘게 다르지 않다', () => {
    let seen = 0;
    for (const def of INCIDENTS) {
      for (const o of def.options) {
        if (o.outcomes.length < 2) continue;
        seen++;
        const total = o.outcomes.reduce((n, x) => n + x.weight, 0);
        const shown = percents(o.outcomes.map((x) => x.weight));
        expect(shown.reduce((n, p) => n + p, 0), def.id).toBe(100);
        o.outcomes.forEach((x, i) => expect(Math.abs(shown[i] - (x.weight / total) * 100), def.id).toBeLessThan(1));
        for (const p of shown) expect(incidentHint(o), def.id).toContain(`${p}%`);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(5);
    expect(percents([3, 1])).toEqual([75, 25]);
    expect(percents([1, 1, 1])).toEqual([34, 33, 33]);
  });
});

describe('연구 완료 보고', () => {
  it('보고 글·열린 것·다음 과제를 카드에 담는다', () => {
    const c = newCampaign(6);
    const def = RESEARCH.find((r) => r.id === 'story:signal-analysis')!;
    const clock = createCommandClock();
    clock.alerts = dayAlerts(clock, { completed: [def.id], foundryCompleted: [], baseEvents: [] });
    const a = campaignToCommandVm(c, clock).alerts[0];
    expect(a.title).toBe('연구 완료');
    expect(a.body).toEqual([def.name, ...def.report]);
    expect(a.targetId).toBe(def.id); // 카드가 이 ID로 그림과 열린 것을 그린다
    expect(a.voice!.who).toBe('연구 책임');
    expect(a.picks ?? []).toEqual(researchPicks(c));
    for (const p of a.picks ?? []) expect(p.actionId).toBe('startResearch');
  });
});

describe('글 데이터', () => {
  it('모든 문구가 비어 있지 않고, 지역 소식에는 지역 이름 자리가 있다', () => {
    for (const lines of [...Object.values(LEFT_BEHIND_LINES), ...Object.values(AFTERMATH_LINES).flatMap((x) => [x.success, x.failed])]) {
      expect(lines.length).toBeGreaterThan(0);
      for (const t of lines) expect(t).toContain('{region}');
    }
    for (const v of Object.values(EVENT_VOICES)) expect(v.lines.every((t) => t.trim().length > 0)).toBe(true);
    for (const v of Object.values(GRADE_LINES)) expect(v.length).toBeGreaterThan(0);
    for (const m of STORY_MISSIONS) if (m.number < STORY_MISSIONS.length) expect(STORY_BRIEFS[m.number].body.length).toBeGreaterThan(0);
    expect(Object.keys(MONTH_EVENT_LABELS)).toContain('abductionIgnored');
    expect(pickLine(['가', '나', '다'], 'x')).toBe(pickLine(['가', '나', '다'], 'x'));
  });

  it('감시 진행으로 생긴 카드에는 기지 사람의 말이 붙는다', () => {
    let c = newCampaign(7);
    const clock = createCommandClock();
    const seen: string[] = [];
    for (let i = 0; i < 200 && c.day < 20; i++) {
      clock.alerts = [];
      c = advanceCommand(c, clock, 24).campaign;
      for (const a of clock.alerts) if (EVENT_VOICES[a.type]) seen.push(a.voice?.line ?? '');
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((t) => t.length > 0)).toBe(true);
  });
});

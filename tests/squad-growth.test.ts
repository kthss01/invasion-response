// 분대 특기, 누적 레벨, 분대장 임명 (docs/design/18-identity-overhaul.md 2~4절): 자료, 기지 규칙, 저장, 출격.
import { describe, expect, it } from 'vitest';
import { COMMAND_ORDERS, COMMAND_ORDER_LIST, commandInterval } from '../src/content/commandOrders';
import { COMBAT_ROLES, combatRole, recordRole } from '../src/content/roles';
import { SQUAD_LEVELS, SQUAD_LEVEL_MAX, SQUAD_POINTS, legacySquadPoints, sortiePoints, squadLevel, squadLevelProgress, squadPerks } from '../src/content/squadLevels';
import { SQUAD_SPECIALTIES, SQUAD_SPECIALTY_IDS } from '../src/content/squadSpecialties';
import { SQUAD_ROSTER } from '../src/content/squads';
import { COMBOS, TACTICS } from '../src/content/survivorShift';
import {
  abandonActiveMission,
  applyMissionReport,
  appointSquadLeader,
  assignToSquad,
  chooseMission,
  createSquad,
  dismissSoldier,
  newCampaign,
  parseSave,
  serializeSave,
  setSquadSpecialty,
  squadBenefit,
  type CampaignState,
} from '../src/meta';
import { createRecruit } from '../src/meta/campaign';
import { FATIGUE } from '../src/content/fatigue';
import type { MissionReport, RankIndex } from '../src/squad/contract';
import { createRunState } from '../src/simulation/state';
import { err, ok } from './meta-helpers';

const NOW = '2026-12-25T00:00:00.000Z';

/** 명단 n명. officers 의 자리는 장교 */
function camp(n = 8, officers: Record<number, RankIndex> = {}): CampaignState {
  const c = newCampaign(7, { rosterSize: Math.min(n, 6) });
  while (c.roster.length < n) c.roster.push(createRecruit(c));
  for (const [i, rank] of Object.entries(officers)) Object.assign(c.roster[Number(i)], { classId: 'assault', rank });
  return c;
}

const ids = (c: CampaignState, ...i: number[]): string[] => i.map((k) => c.roster[k].id);

function fly(c: CampaignState, squad: string[], report: Partial<MissionReport> = {}) {
  const offer = c.missions.find((m) => m.origin !== 'rescue')!;
  const l = ok(chooseMission(c, offer.id, squad));
  const soldiers = squad.map((id) => ({ id, outcome: 'ok' as const, kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0 }));
  const r = ok(applyMissionReport(l.campaign, { missionId: offer.id, outcome: 'success', soldiers, materialsGained: {}, timeSec: 60, ...report }));
  return { launch: l.launch, campaign: r.campaign, debrief: r.debrief };
}

describe('자료', () => {
  it('특기는 분대 수보다 많고, 시작 전술과 짝은 저마다 다른 조합을 이룬다', () => {
    expect(SQUAD_SPECIALTIES.length).toBeGreaterThan(SQUAD_ROSTER.maxSquads);
    expect(new Set(SQUAD_SPECIALTIES.map((s) => s.name)).size).toBe(SQUAD_SPECIALTIES.length);
    expect(new Set(SQUAD_SPECIALTIES.map((s) => s.skill.name)).size).toBe(SQUAD_SPECIALTIES.length);
    const combos = SQUAD_SPECIALTIES.map((s) => Object.values(COMBOS).find((c) => c.pair.includes(s.tactic) && c.pair.includes(s.partner)));
    expect(combos.every((c) => c !== undefined)).toBe(true);
    expect(new Set(combos).size).toBe(SQUAD_SPECIALTIES.length);
    const names = new Set(Object.values(TACTICS).map((t) => t.name));
    for (const s of SQUAD_SPECIALTIES) expect(names.has(s.skill.name), s.skill.name).toBe(false); // 전술과 이름이 섞이지 않는다
  });

  it('누적 레벨은 점수에 따라 오르고 혜택은 줄지 않는다', () => {
    expect(SQUAD_LEVELS.map((l) => l.level)).toEqual(Array.from({ length: SQUAD_LEVEL_MAX }, (_, i) => i + 1));
    for (let i = 1; i < SQUAD_LEVELS.length; i++) expect(SQUAD_LEVELS[i].points).toBeGreaterThan(SQUAD_LEVELS[i - 1].points);
    for (const l of SQUAD_LEVELS) {
      expect(squadLevel(l.points)).toBe(l.level);
      if (l.points > 0) expect(squadLevel(l.points - 1)).toBe(l.level - 1);
    }
    for (let i = 1; i < SQUAD_LEVEL_MAX; i++) {
      const [a, b] = [squadPerks(i), squadPerks(i + 1)];
      expect(b, `레벨 ${i + 1}에서 달라지는 것이 있다`).not.toEqual(a);
      expect(b.skillRank >= a.skillRank && b.startRank >= a.startRank && b.rerolls >= a.rerolls && b.fatigueMul <= a.fatigueMul && b.cooldownMul <= a.cooldownMul).toBe(true);
    }
    expect(squadLevelProgress(52)).toMatchObject({ level: 2, from: 30, to: 75, next: { level: 3 } });
    expect(squadLevelProgress(9999)).toMatchObject({ level: SQUAD_LEVEL_MAX, to: null, frac: 1, next: null });
  });

  it('작전 점수: 이른 분대 레벨에 성공 점수를 더하고, 전멸과 섞인 분대는 절반이며, 결과 없는 작전은 0점이다', () => {
    expect(sortiePoints({ battleLevel: 12, outcome: 'success', mixed: false })).toBe(12 + SQUAD_POINTS.success);
    expect(sortiePoints({ battleLevel: 99, outcome: 'success', mixed: false })).toBe(SQUAD_POINTS.battleMax + SQUAD_POINTS.success);
    expect(sortiePoints({ battleLevel: 9, outcome: 'aborted', mixed: false })).toBe(9);
    expect(sortiePoints({ battleLevel: 9, outcome: 'failed', mixed: false })).toBe(4);
    expect(sortiePoints({ battleLevel: 9, outcome: 'success', mixed: true })).toBe(9);
    expect(sortiePoints({ outcome: 'success', mixed: false })).toBe(0);
    expect(sortiePoints({ battleLevel: Number.NaN, outcome: 'success', mixed: false })).toBe(0);
  });

  it('직업은 기갑 > 감응 > 병과 순이고, 직업마다 지휘 명령이 다르다', () => {
    expect(combatRole({ classId: 'heavy' })).toBe('heavy');
    expect(combatRole({ classId: 'heavy', psi: {} })).toBe('psi');
    expect(combatRole({ classId: 'heavy', psi: {}, mech: {} })).toBe('mech');
    expect(combatRole({ classId: 'rookie' })).toBeNull();
    expect(recordRole({ classId: 'sniper', enhance: { psi: { tested: true, level: 0, xp: 0, picks: [] } } as never })).toBe('sniper');
    expect(COMBAT_ROLES.map((r) => COMMAND_ORDERS[r].role)).toEqual([...COMBAT_ROLES]);
    expect(new Set(COMMAND_ORDER_LIST.map((o) => o.name)).size).toBe(COMBAT_ROLES.length);
    // 계급이 오를수록 자주 나가고, 대행은 드물게 나간다
    const every = ([4, 5, 6, 7] as const).map((r) => commandInterval(COMMAND_ORDERS.assault, r));
    expect([...every].sort((a, b) => b - a)).toEqual(every);
    expect(commandInterval(COMMAND_ORDERS.support, 4)).toBeGreaterThan(every[0]);
    expect(commandInterval(COMMAND_ORDERS.assault, 4, 1.5)).toBeLessThan(every[0]);
    expect(commandInterval(COMMAND_ORDERS.assault, 4, 1, true)).toBeGreaterThan(every[0]);
  });
});

describe('특기와 분대장', () => {
  it('새 분대는 아직 아무도 맡지 않은 특기로 시작하고, 다른 분대의 특기는 고를 수 없다', () => {
    let c = camp();
    while (c.squads.length < SQUAD_ROSTER.maxSquads) c = ok(createSquad(c)).campaign;
    expect(new Set(c.squads.map((q) => q.specialty)).size).toBe(SQUAD_ROSTER.maxSquads);
    const [a, b] = c.squads;
    expect(err(setSquadSpecialty(c, a.id, b.specialty))).toBe('specialty_taken');
    expect(err(setSquadSpecialty(c, a.id, 'nope'))).toBe('invalid_specialty');
    expect(err(setSquadSpecialty(c, 'q99', a.specialty))).toBe('unknown_squad');
    const free = SQUAD_SPECIALTY_IDS.find((id) => !c.squads.some((q) => q.specialty === id))!;
    const next = ok(setSquadSpecialty(c, a.id, free)).campaign;
    expect(next.squads[0].specialty).toBe(free);
    expect(c.squads[0].specialty).not.toBe(free); // 원본은 그대로
  });

  it('분대장은 그 분대의 장교만 맡고, 임명하면 계급이 더 높은 장교 대신 지휘한다', () => {
    const c = camp(8, { 0: 6, 1: 4 });
    const q = c.squads[0].id;
    expect(squadBenefit(c.squads, c.roster.slice(0, 3)).leaderId).toBe(c.roster[0].id);
    expect(err(appointSquadLeader(c, q, c.roster[2].id))).toBe('not_officer');
    expect(err(appointSquadLeader(c, q, c.roster[7].id))).toBe('not_in_squad');
    expect(err(appointSquadLeader(c, q, 'nobody'))).toBe('unknown_soldier');
    const named = ok(appointSquadLeader(c, q, c.roster[1].id)).campaign;
    const { launch, debrief } = fly(named, ids(named, 0, 1, 2));
    expect(debrief.squad.leaderId).toBe(named.roster[1].id);
    expect(launch.leaderId).toBe(named.roster[1].id);
    expect(createRunState(1, undefined, launch).commandLeader).toBe(1);
    // 임명한 분대장이 나가지 않으면 자동 규칙으로 돌아간다
    const away = fly(named, ids(named, 0, 2));
    expect(away.launch.leaderId).toBeUndefined();
    expect(away.debrief.squad.leaderId).toBe(named.roster[0].id);
    expect(createRunState(1, undefined, away.launch).commandLeader).toBe(0);
    expect(ok(appointSquadLeader(named, q, null)).campaign.squads[0].leaderId).toBeUndefined();
  });

  it('분대를 떠난 대원은 분대장에서도 물러난다', () => {
    const c = camp(8, { 0: 4 });
    const named = ok(appointSquadLeader(c, c.squads[0].id, c.roster[0].id)).campaign;
    const made = ok(createSquad(named));
    expect(ok(assignToSquad(made.campaign, c.roster[0].id, made.squadId)).campaign.squads.every((q) => q.leaderId === undefined)).toBe(true);
    expect(ok(dismissSoldier(named, c.roster[0].id)).campaign.squads[0].leaderId).toBeUndefined();
  });
});

describe('누적 점수', () => {
  it('한 분대로 나가면 특기와 누적 레벨을 들고 가고, 이른 분대 레벨만큼 점수가 쌓인다', () => {
    const c = camp();
    c.squads[0].points = 28;
    const { launch, campaign, debrief } = fly(c, ids(c, 0, 1), { squadLevel: 12 });
    const q = c.squads[0];
    expect(launch.squadPlan).toEqual({ squadId: q.id, name: q.name, emblem: q.emblem, specialty: q.specialty, level: 1 });
    expect(campaign.squads[0].points).toBe(28 + 22);
    expect(debrief.squadGrowth).toEqual({ squadId: q.id, gained: 22, pointsBefore: 28, pointsAfter: 50, levelBefore: 1, levelAfter: 2 });
    expect(campaign.squads[0]).toMatchObject({ sorties: 1, successes: 1 });
  });

  it('다른 대원이 섞이면 특기를 들고 가지 못하고 절반만 받으며, 예비 인원만 나가면 아무 분대도 받지 않는다', () => {
    const c = camp();
    const mixed = fly(c, ids(c, 0, 1, 7), { squadLevel: 12 });
    expect(mixed.launch.squadPlan).toBeUndefined();
    expect(mixed.debrief.squadGrowth).toMatchObject({ gained: 11 });
    const reserve = fly(c, ids(c, 6, 7), { squadLevel: 12 });
    expect(reserve.launch.squadPlan).toBeUndefined();
    expect(reserve.debrief.squadGrowth).toBeUndefined();
    expect(reserve.campaign.squads[0].points).toBe(0);
  });

  it('결과 없이 돌아온 작전은 점수가 없다', () => {
    const c = camp();
    const offer = c.missions.find((m) => m.origin !== 'rescue')!;
    const r = ok(abandonActiveMission(ok(chooseMission(c, offer.id, ids(c, 0, 1))).campaign));
    expect(r.campaign.squads[0]).toMatchObject({ sorties: 1, points: 0 });
  });

  it('누적 레벨 6부터 작전 뒤 쌓이는 피로가 준다', () => {
    const tired = (points: number, squad: number[]): number => {
      const c = camp();
      c.squads[0].points = points;
      const r = fly(c, ids(c, ...squad), { squadLevel: 5 }).campaign;
      return r.roster[0].fatigue ?? 0;
    };
    const at6 = SQUAD_LEVELS[5].points;
    expect(tired(at6 - 1, [0, 1])).toBe(FATIGUE.perSortie); // 이 작전으로 레벨 6이 돼도 다음 출격부터
    expect(tired(at6, [0, 1])).toBeCloseTo(FATIGUE.perSortie * 0.8, 5);
    expect(tired(at6, [0, 1, 7])).toBe(FATIGUE.perSortie); // 섞이면 받지 못한다
  });
});

describe('저장 형식 18', () => {
  it('특기·점수·분대장은 저장했다 불러와도 그대로다', () => {
    let c = camp(8, { 0: 4 });
    c = ok(createSquad(c)).campaign;
    c = ok(setSquadSpecialty(c, c.squads[0].id, 'frost')).campaign;
    c = ok(appointSquadLeader(c, c.squads[0].id, c.roster[0].id)).campaign;
    c.squads[0].points = 260;
    const r = parseSave(serializeSave(c, NOW));
    expect(r.status === 'success' && r.campaign.squads).toEqual(c.squads);
  });

  it('형식 17 저장은 출격 기록을 점수로 바꾸고 특기를 겹치지 않게 정한다', () => {
    let c = camp();
    c = ok(createSquad(c)).campaign;
    const f = JSON.parse(serializeSave(c, NOW));
    f.schemaVersion = 17;
    Object.assign(f.campaign.squads[0], { sorties: 5, successes: 4 });
    Object.assign(f.campaign.squads[1], { sorties: 90, successes: 80 });
    for (const q of f.campaign.squads) for (const k of ['specialty', 'points', 'leaderId']) delete q[k];
    const r = parseSave(JSON.stringify(f));
    if (r.status !== 'success') return expect.fail(r.status);
    expect(r.repaired).toEqual([]);
    expect(r.campaign.squads.map((q) => q.points)).toEqual([legacySquadPoints(5, 4), SQUAD_POINTS.legacy.max]);
    expect(legacySquadPoints(5, 4)).toBe(120);
    expect(new Set(r.campaign.squads.map((q) => q.specialty)).size).toBe(2);
    expect(r.campaign.squads.every((q) => q.leaderId === undefined)).toBe(true);
  });

  it('겹치거나 모르는 특기, 음수 점수, 장교가 아닌 분대장은 고쳐 불러온다', () => {
    let c = camp();
    c = ok(createSquad(c)).campaign;
    const f = JSON.parse(serializeSave(c, NOW));
    Object.assign(f.campaign.squads[0], { specialty: 'nope', points: -5, leaderId: c.roster[0].id });
    Object.assign(f.campaign.squads[1], { specialty: 'battery', points: 'x', leaderId: 'ghost' });
    const r = parseSave(JSON.stringify(f));
    if (r.status !== 'success') return expect.fail(r.status);
    expect(new Set(r.campaign.squads.map((q) => q.specialty)).size).toBe(2);
    expect(r.campaign.squads.map((q) => q.points)).toEqual([0, 0]);
    expect(r.campaign.squads.every((q) => q.leaderId === undefined)).toBe(true);
  });
});

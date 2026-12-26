// 분대 배속·혜택·출격 기록과 피로도 (docs/design/16-squads-and-fatigue.md)
import { describe, expect, it } from 'vitest';
import { FATIGUE, fatigueStage, fatigueText } from '../src/content/fatigue';
import { SQUAD_ROSTER } from '../src/content/squads';
import {
  applyMissionReport,
  assignToSquad,
  chooseMission,
  createSquad,
  disbandSquad,
  dismissSoldier,
  newCampaign,
  parseSave,
  passDays,
  renameSquad,
  serializeSave,
  squadBenefit,
  squadOf,
  toDeployed,
  type CampaignState,
} from '../src/meta';
import { abilityOptions, type CombatClassId } from '../src/content/classes';
import { createRecruit } from '../src/meta/campaign';
import { applyFatigue } from '../src/meta/fatigue';
import { adoptClassGun } from '../src/meta/promotion';
import type { MissionReport, RankIndex, SoldierRunResult } from '../src/squad/contract';
import { createRunState } from '../src/simulation/state';
import { err, ok } from './meta-helpers';

const NOW = '2026-12-24T00:00:00.000Z';

/** 병과 총과 고정 능력까지 맞춘 대원으로 만든다 (저장 검증이 고칠 것이 없게) */
function promoteTo(c: CampaignState, i: number, classId: CombatClassId, rank: RankIndex): void {
  const s = c.roster[i];
  adoptClassGun(c, s, classId);
  Object.assign(s, { classId, rank, abilities: abilityOptions(classId, 1).map((a) => a.id) });
}

/** 명단 n명, 첫 대원은 소위 */
function camp(n = 8, officer = true): CampaignState {
  const c = newCampaign(7, { rosterSize: Math.min(n, 6) });
  while (c.roster.length < n) c.roster.push(createRecruit(c));
  if (officer) promoteTo(c, 0, 'assault', 4);
  return c;
}

function fly(c: CampaignState, ids: string[], outcome: MissionReport['outcome'] = 'success', per: Record<string, Partial<SoldierRunResult>> = {}) {
  const offer = c.missions.find((m) => m.origin !== 'rescue')!;
  const l = ok(chooseMission(c, offer.id, ids));
  const r = ok(
    applyMissionReport(l.campaign, {
      missionId: offer.id,
      outcome,
      soldiers: ids.map((id) => ({ id, outcome: 'ok', kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0, ...per[id] })),
      materialsGained: {},
      timeSec: 60,
    }),
  );
  return { launch: l.launch, campaign: r.campaign, debrief: r.debrief };
}

const ids = (c: CampaignState, ...i: number[]): string[] => i.map((k) => c.roster[k].id);

describe('분대 편성', () => {
  it('새 캠페인은 1분대를 가지고 시작하고 정원을 넘는 대원은 예비 인원이다', () => {
    const c = newCampaign(3, { rosterSize: SQUAD_ROSTER.capacity + 2 });
    expect(c.squads).toHaveLength(1);
    expect(c.squads[0]).toMatchObject({ name: '1분대', sorties: 0, successes: 0, kills: 0, fallenIds: [] });
    expect(c.squads[0].memberIds).toEqual(c.roster.slice(0, SQUAD_ROSTER.capacity).map((s) => s.id));
    expect(squadOf(c.squads, c.roster[SQUAD_ROSTER.capacity].id)).toBeUndefined();
  });

  it('대원은 한 분대에만 속한다: 옮기면 앞 분대에서 빠지고, 정원이 차면 막힌다', () => {
    const c = camp(SQUAD_ROSTER.capacity + 1);
    c.squads[0].memberIds = c.roster.slice(0, SQUAD_ROSTER.capacity).map((s) => s.id);
    const made = ok(createSquad(c));
    const a = c.roster[0].id;
    const g = c.roster[SQUAD_ROSTER.capacity].id;
    const moved = ok(assignToSquad(made.campaign, a, made.squadId)).campaign;
    expect(moved.squads.map((q) => q.memberIds.includes(a))).toEqual([false, true]);
    expect(err(assignToSquad(c, g, c.squads[0].id))).toBe('squad_full');
    const back = ok(assignToSquad(moved, a, null)).campaign;
    expect(squadOf(back.squads, a)).toBeUndefined();
    expect(err(assignToSquad(c, a, 'q99'))).toBe('unknown_squad');
    expect(err(assignToSquad(c, 'nobody', null))).toBe('unknown_soldier');
  });

  it('이름은 공백을 다듬고 1~12자, 다른 분대와 겹치지 않아야 한다', () => {
    const c = ok(createSquad(camp())).campaign;
    const id = c.squads[0].id;
    expect(ok(renameSquad(c, id, '  새벽  조 ')).campaign.squads[0].name).toBe('새벽 조');
    expect(err(renameSquad(c, id, '   '))).toBe('invalid_squad_name');
    expect(err(renameSquad(c, id, '가'.repeat(13)))).toBe('invalid_squad_name');
    expect(err(renameSquad(c, id, c.squads[1].name))).toBe('squad_name_taken');
  });

  it('분대 수에 한도가 있고, 비어 있는 분대만 해체하며, 마지막 분대는 남는다', () => {
    let c = camp();
    expect(err(disbandSquad(c, c.squads[0].id))).toBe('squad_not_empty');
    while (c.squads.length < SQUAD_ROSTER.maxSquads) c = ok(createSquad(c)).campaign;
    expect(new Set(c.squads.map((q) => q.id)).size).toBe(SQUAD_ROSTER.maxSquads);
    expect(err(createSquad(c))).toBe('squad_limit');
    c = ok(disbandSquad(c, c.squads[3].id)).campaign;
    const again = ok(createSquad(c));
    expect(new Set(again.campaign.squads.map((q) => q.id)).size).toBe(4);
    const alone = camp();
    alone.squads[0].memberIds = [];
    expect(err(disbandSquad(alone, alone.squads[0].id))).toBe('last_squad');
  });

  it('해고한 대원은 분대에서 빠진다', () => {
    const c = camp();
    const id = c.roster[1].id;
    expect(squadOf(ok(dismissSoldier(c, id)).campaign.squads, id)).toBeUndefined();
  });
});

describe('분대 혜택', () => {
  it('모두 같은 분대이고 장교가 있으면 받는다. 적은 인원으로 나가도 유지한다', () => {
    const c = camp();
    const { launch, debrief } = fly(c, ids(c, 0, 1));
    expect(debrief.squad).toEqual({ status: 'active', squadId: c.squads[0].id, leaderId: c.roster[0].id, outsiders: [] });
    expect(launch.squadBonus).toBeUndefined();
    expect(createRunState(1, undefined, launch).commandLeader).toBe(0);
  });

  it('예비 인원이나 다른 분대가 섞이면 장교가 있어도 지휘 보너스가 꺼진다', () => {
    const c = camp();
    const { launch, debrief } = fly(c, ids(c, 0, 1, 7));
    expect(debrief.squad).toMatchObject({ status: 'mixed', leaderId: null, outsiders: [c.roster[7].id] });
    expect(launch.squadBonus).toBe(false);
    expect(createRunState(1, undefined, launch).commandLeader).toBe(-1);
    const made = ok(createSquad(c));
    const two = ok(assignToSquad(made.campaign, c.roster[1].id, made.squadId)).campaign;
    expect(squadBenefit(two.squads, two.roster.slice(0, 3))).toMatchObject({ status: 'mixed', squadId: 'q1', outsiders: [c.roster[1].id] });
  });

  it('장교가 없거나 예비 인원뿐이거나 비었으면 이유를 구분한다', () => {
    const c = camp(8, false);
    expect(squadBenefit(c.squads, c.roster.slice(0, 3)).status).toBe('no_officer');
    expect(squadBenefit(c.squads, c.roster.slice(6)).status).toBe('reserve');
    expect(squadBenefit(c.squads, []).status).toBe('empty');
  });
});

describe('출격 기록', () => {
  it('출격·성공은 인원이 많은 분대에, 처치와 전사자는 소속 분대에 쌓인다', () => {
    const made = ok(createSquad(camp()));
    const base = ok(assignToSquad(made.campaign, made.campaign.roster[3].id, made.squadId)).campaign;
    const [a, b, lent] = ids(base, 0, 1, 3);
    const r = fly(base, [a, b, lent], 'success', { [a]: { kills: 10 }, [b]: { kills: 4, outcome: 'kia' }, [lent]: { kills: 7 } });
    const [q1, q2] = r.campaign.squads;
    expect(q1).toMatchObject({ sorties: 1, successes: 1, kills: 14, fallenIds: [b] });
    expect(q1.memberIds).not.toContain(b);
    expect(q2).toMatchObject({ sorties: 0, successes: 0, kills: 7, fallenIds: [] });
    expect(r.campaign.memorial.some((m) => m.id === b)).toBe(true);
  });

  it('철수는 출격만 늘고, 예비 인원만 나가면 어느 분대에도 쌓이지 않는다', () => {
    const c = camp();
    expect(fly(c, ids(c, 0), 'aborted').campaign.squads[0]).toMatchObject({ sorties: 1, successes: 0 });
    expect(fly(c, ids(c, 6, 7)).campaign.squads[0]).toMatchObject({ sorties: 0, kills: 0 });
  });
});

describe('피로도', () => {
  it('출격하면 쌓이고 쉬는 날마다 풀린다. 쓰러지면 더 쌓인다', () => {
    const c = camp();
    const [a, b] = ids(c, 0, 1);
    const r = fly(c, [a, b], 'success', { [b]: { downedCount: 1, outcome: 'wounded' } }).campaign;
    const f = (x: CampaignState, id: string): number => x.roster.find((s) => s.id === id)!.fatigue ?? 0;
    expect(f(r, a)).toBe(FATIGUE.perSortie);
    expect(f(r, b)).toBe(FATIGUE.perSortie + FATIGUE.downed);
    expect(f(ok(passDays(r, 1)).campaign, a)).toBe(FATIGUE.perSortie - FATIGUE.recoverPerDay);
    const rested = ok(passDays(r, 5)).campaign;
    expect('fatigue' in rested.roster[0]).toBe(false);
  });

  it('지친 대원은 능력치가 떨어진 채 출격하고, 기록은 바뀌지 않는다', () => {
    const c = camp();
    const s = c.roster[0];
    const fresh = toDeployed(s);
    expect(toDeployed({ ...s, fatigue: 49 })).toEqual(fresh);
    const tired = toDeployed({ ...s, fatigue: 50 });
    expect(tired).toMatchObject({ aim: s.aim - 5, maxHp: s.maxHp, tired: true });
    expect(tired.mobility).toBeLessThan(fresh.mobility);
    expect(toDeployed({ ...s, fatigue: 100 }).aim).toBe(s.aim - 10);
  });

  it('탈진하면 체력 수치 규칙에서는 최대 체력이 줄고, 체력 칸 규칙에서는 줄지 않는다. 설명도 같이 바뀐다 (결정 91)', () => {
    const base = { ...toDeployed(camp().roster[0]), maxHp: 135, aim: 70, mobility: 100 };
    const by = (cells: boolean) => {
      const d = { ...base };
      applyFatigue(d, 100, cells);
      return d;
    };
    expect(by(false)).toMatchObject({ maxHp: 122, aim: 60, mobility: 90, tired: true });
    expect(by(true)).toMatchObject({ maxHp: 135, aim: 60, mobility: 90, tired: true });
    expect(fatigueText(fatigueStage(100), false)).toContain('체력 -10%');
    expect(fatigueText(fatigueStage(100), true)).toBe('조준 -10, 기동 -10%, 부상 회복 1작전 더');
  });

  it('모두 피로 100이어도 출격할 수 있고 100을 넘지 않는다. 탈진 상태의 부상은 1작전 길다', () => {
    const c = camp();
    const a = c.roster[0].id;
    const hurt = { [a]: { outcome: 'wounded' as const, downedCount: 1 } };
    const usual = fly(c, [a], 'success', hurt).campaign.roster[0].woundMissions;
    for (const s of c.roster) s.fatigue = 100;
    const r = fly(c, ids(c, 0, 1, 2, 3), 'success', hurt).campaign;
    expect(r.roster[0].woundMissions).toBe(usual + 1);
    expect(r.roster[0].fatigue).toBe(100);
    expect(fatigueStage(100).id).toBe('exhausted');
  });
});

describe('저장 형식 17', () => {
  it('형식 16 저장은 지금 명단의 계급 높은 순으로 첫 분대를 만든다', () => {
    const c = camp(8, false);
    promoteTo(c, 7, 'heavy', 3);
    const old = JSON.parse(serializeSave(c, NOW));
    old.schemaVersion = 16;
    delete old.campaign.squads;
    delete old.campaign.nextSquadSerial;
    const r = parseSave(JSON.stringify(old));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.migratedFrom).toBe(16);
    expect(r.repaired).toEqual([]);
    expect(r.campaign.squads).toHaveLength(1);
    expect(r.campaign.squads[0].memberIds).toEqual([c.roster[7], ...c.roster.slice(0, 7)].map((s) => s.id));
  });

  it('형식 15 저장은 16을 거쳐 17까지 열리고, 형식 16의 강화 상태와 진행 중 작업은 그대로 넘어간다', () => {
    const c = camp(8, false);
    c.roster[1].enhance = { genes: { eyes: 'far_eye' }, psi: { gifted: true, tests: 1, level: 2, xp: 40, picks: [] } };
    c.roster[2].status = 'enhancing';
    c.enhanceJobs = [{ soldierId: c.roster[2].id, kind: 'psi', days: 10, daysLeft: 4, paid: {} }];
    const strip = (version: number) => {
      const old = JSON.parse(serializeSave(c, NOW));
      old.schemaVersion = version;
      for (const key of ['squads', 'nextSquadSerial', 'recruitOrder']) delete old.campaign[key];
      return old;
    };
    const v16 = parseSave(JSON.stringify(strip(16)));
    if (v16.status !== 'success') throw new Error(v16.status);
    expect(v16.repaired).toEqual([]);
    expect(v16.campaign.enhanceJobs).toEqual(c.enhanceJobs);
    expect(v16.campaign.roster.map((s) => [s.enhance, s.status])).toEqual(c.roster.map((s) => [s.enhance, s.status]));

    const old = strip(15);
    delete old.campaign.enhanceJobs;
    for (const s of old.campaign.roster) {
      delete s.enhance;
      s.status = 'ready';
    }
    const v15 = parseSave(JSON.stringify(old));
    if (v15.status !== 'success') throw new Error(v15.status);
    expect(v15).toMatchObject({ migratedFrom: 15, repaired: [] });
    expect(v15.campaign.enhanceJobs).toEqual([]);
    expect(v15.campaign.recruitOrder).toBeNull();
    expect(v15.campaign.squads).toHaveLength(1);
    expect(v15.campaign.squads[0].memberIds).toHaveLength(8);
  });

  it('배속·이름·기록·피로가 저장과 불러오기 뒤에도 같다', () => {
    let c = ok(createSquad(camp())).campaign;
    c = ok(renameSquad(c, 'q2', '새벽조')).campaign;
    c = fly(c, ids(c, 0, 1)).campaign;
    const r = parseSave(serializeSave(c, NOW));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.repaired).toEqual([]);
    expect(r.campaign).toEqual(c);
  });

  it('겹친 배속, 없는 대원, 범위를 벗어난 피로는 고쳐 읽는다', () => {
    const c = ok(createSquad(camp())).campaign;
    const raw = JSON.parse(serializeSave(c, NOW));
    raw.campaign.squads[1].memberIds = [c.roster[0].id, 'ghost', c.roster[7].id];
    raw.campaign.roster[0].fatigue = 500;
    raw.campaign.nextSquadSerial = 1;
    const r = parseSave(JSON.stringify(raw));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.campaign.squads[1].memberIds).toEqual([c.roster[7].id]);
    expect(r.campaign.roster[0].fatigue).toBe(100);
    expect(r.campaign.nextSquadSerial).toBe(3);
    raw.campaign.squads = [];
    const none = parseSave(JSON.stringify(raw));
    if (none.status !== 'success') throw new Error(none.status);
    expect(none.campaign.squads).toHaveLength(1);
  });
});

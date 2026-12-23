// 느린 일반 모집과 구조 우대 (결정 84, docs/design/16-squads-and-fatigue.md 4절), 분대 표식 (결정 90)
import { describe, expect, it } from 'vitest';
import { RANK_XP, RECRUIT } from '../src/content/classes';
import { RECRUITMENT } from '../src/content/recruitment';
import { RESCUE_RULES } from '../src/content/rescue';
import { SQUAD_EMBLEMS, SQUAD_ROSTER } from '../src/content/squads';
import { createSquad, enlistCandidate, newCampaign, parseSave, passDays, recruitBlock, requestRecruit, serializeSave, setSquadEmblem, squadOf, type CampaignState } from '../src/meta';
import { createRecruit } from '../src/meta/campaign';
import { sceneOrder } from '../src/presentation/squads/model';
import { err, ok } from './meta-helpers';

const AT = '2026-12-24T00:00:00.000Z';
const camp = (): CampaignState => newCampaign(11, { rosterSize: 6 });
const fill = (c: CampaignState, n: number): void => {
  while (c.roster.length < n) c.roster.push(createRecruit(c));
};

describe('일반 모집', () => {
  it('비용을 내고 신청하면 정한 날 뒤 신병 한 명이 예비 인원으로 온다', () => {
    const c = camp();
    const asked = ok(requestRecruit(c)).campaign;
    expect(asked.materials.sample).toBe(c.materials.sample - RECRUITMENT.cost.sample!);
    expect(c.recruitOrder).toBeNull();
    const before = ok(passDays(asked, RECRUITMENT.days - 1));
    expect(before.recruitsArrived).toEqual([]);
    expect(before.campaign.recruitOrder?.daysLeft).toBe(1);
    const after = ok(passDays(before.campaign, 1));
    expect(after.recruitsArrived).toHaveLength(1);
    const s = after.campaign.roster.at(-1)!;
    expect(after.campaign.roster).toHaveLength(7);
    expect(s).toMatchObject({ id: after.recruitsArrived[0].id, classId: 'rookie', rank: 0, xp: 0, status: 'ready' });
    expect(squadOf(after.campaign.squads, s.id)).toBeUndefined();
    expect(after.campaign.recruitOrder).toBeNull();
  });

  it('한 번에 한 명만 진행하고, 재료가 모자라거나 명단이 가득 차면 막힌다', () => {
    const c = camp();
    expect(err(requestRecruit(ok(requestRecruit(c)).campaign))).toBe('recruit_in_progress');
    c.materials.sample = RECRUITMENT.cost.sample! - 1;
    expect(recruitBlock(c)).toBe('not_enough_materials');
    fill(c, RECRUIT.rosterMax);
    expect(recruitBlock(c)).toBe('roster_full');
  });

  it('기다리는 사이 명단이 차면 버리지 않고 자리가 날 때 온다', () => {
    const c = ok(requestRecruit(camp())).campaign;
    fill(c, RECRUIT.rosterMax);
    const wait = ok(passDays(c, RECRUITMENT.days + 2)).campaign;
    expect(wait.roster).toHaveLength(RECRUIT.rosterMax);
    expect(wait.recruitOrder?.daysLeft).toBe(0);
    wait.roster.pop();
    expect(ok(passDays(wait, 1)).recruitsArrived).toHaveLength(1);
  });

  it('같은 시드는 같은 신병을 주고, 다른 무작위를 흔들지 않는다', () => {
    const run = () => ok(passDays(ok(requestRecruit(camp())).campaign, RECRUITMENT.days)).campaign;
    expect(run().roster.at(-1)).toEqual(run().roster.at(-1));
    const plain = ok(passDays(camp(), RECRUITMENT.days)).campaign;
    expect(run().rngCounter).toBe(plain.rngCounter);
    expect(run().missions.map((m) => m.seed)).toEqual(plain.missions.map((m) => m.seed));
  });

  it('구조한 사람은 바로 합류하고 일반 신병보다 경험이 많다', () => {
    const c = camp();
    c.rescue.candidates.push({ id: 's90', name: '구한 사람', background: 'nurse', aptitude: 'steady', willing: true, aim: 65, maxHp: 100, mobility: 220, will: 45, missionId: 'm', missionTitle: 't', rescuedDay: 0, calmed: false });
    const s = ok(enlistCandidate(c, 's90')).soldier;
    expect(s.xp).toBe(RESCUE_RULES.enlistXp);
    expect(s.xp).toBeLessThan(RANK_XP[1]);
  });

  it('선발 입대 과정은 두 길에 모두 적용된다', () => {
    const c = camp();
    c.training.push('training_veteran_intake');
    const known = ok(passDays(ok(requestRecruit(c)).campaign, RECRUITMENT.days)).campaign.roster.at(-1)!;
    expect(known.xp).toBe(RANK_XP[1]);
  });

  it('진행 중인 모집을 저장하고 다시 읽는다. 읽을 수 없는 값은 없는 것으로 본다', () => {
    const c = ok(passDays(ok(requestRecruit(camp())).campaign, 3)).campaign;
    const raw = serializeSave(c, AT);
    const back = parseSave(raw);
    expect(back.status === 'success' && back.campaign.recruitOrder).toEqual({ days: RECRUITMENT.days, daysLeft: RECRUITMENT.days - 3 });
    const bad = JSON.parse(raw);
    bad.campaign.recruitOrder = 'x';
    const fixed = parseSave(JSON.stringify(bad));
    expect(fixed.status === 'success' && fixed.campaign.recruitOrder).toBeNull();
  });
});

describe('분대 표식', () => {
  it('분대마다 다른 표식을 받고, 다른 분대의 표식은 고를 수 없다', () => {
    let c = camp();
    while (c.squads.length < SQUAD_ROSTER.maxSquads) c = ok(createSquad(c)).campaign;
    expect(new Set(c.squads.map((q) => q.emblem)).size).toBe(SQUAD_ROSTER.maxSquads);
    expect(err(setSquadEmblem(c, 'q1', c.squads[1].emblem))).toBe('emblem_taken');
    expect(err(setSquadEmblem(c, 'q1', 'none'))).toBe('invalid_emblem');
    const free = SQUAD_EMBLEMS.find((e) => !c.squads.some((q) => q.emblem === e.id))!;
    expect(ok(setSquadEmblem(c, 'q1', free.id)).campaign.squads[0].emblem).toBe(free.id);
  });

  it('표식 그림은 모두 9×9 이고 색과 모양이 서로 다르다', () => {
    for (const e of SQUAD_EMBLEMS) expect(e.art.length === 9 && e.art.every((r) => r.length === 9)).toBe(true);
    expect(new Set(SQUAD_EMBLEMS.map((e) => e.color)).size).toBe(SQUAD_EMBLEMS.length);
    expect(new Set(SQUAD_EMBLEMS.map((e) => e.art.join(''))).size).toBe(SQUAD_EMBLEMS.length);
  });

  it('저장의 표식이 없거나 겹치면 남은 표식을 준다', () => {
    const c = ok(createSquad(camp())).campaign;
    const raw = JSON.parse(serializeSave(c, AT));
    raw.campaign.squads[1].emblem = raw.campaign.squads[0].emblem;
    const r = parseSave(JSON.stringify(raw));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.campaign.squads[0].emblem).toBe(c.squads[0].emblem);
    expect(r.campaign.squads[1].emblem).not.toBe(c.squads[0].emblem);
  });
});

describe('분대 그림의 자리', () => {
  it('계급이 높은 대원이 가운데, 빈자리는 양 끝이다', () => {
    const c = camp();
    const members = c.roster.slice(0, 3);
    members[2].rank = 4;
    const order = sceneOrder(members, 6);
    expect(order).toHaveLength(6);
    expect(order[2]).toBe(members[2]);
    expect(order[0]).toBeNull();
    expect(order[5]).toBeNull();
    expect(order.filter(Boolean)).toHaveLength(3);
  });
});

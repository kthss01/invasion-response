// 출격 인원이 들고 나가는 분대 혜택 셋: 고유 스킬, 지휘 명령, 계급 보너스 (18 문서 2·3·4절, src/presentation/squads/model.ts)
import { describe, expect, it } from 'vitest';
import { SQUAD_LEVELS } from '../src/content/squadLevels';
import { appointSquadLeader, newCampaign, setSquadSpecialty } from '../src/meta';
import { squadOf } from '../src/meta/squads';
import { campaignToBaseVm } from '../src/presentation/base/campaignAdapter';
import { buildDebrief, outcomeSub } from '../src/presentation/base/debrief';
import { createMockBase, createMockDebrief } from '../src/presentation/base/mock';
import { sceneOrder, sortiePerks, squadLeaderOf, squadMembers } from '../src/presentation/squads/model';
import type { ClassId, RankIndex } from '../src/squad/contract';

/** 1분대 앞의 네 명을 병과·계급으로 꾸민 캠페인 */
function campaign(jobs: readonly [ClassId, RankIndex][]) {
  const c = newCampaign(7);
  const own = c.roster.filter((s) => squadOf(c.squads, s.id)?.id === c.squads[0].id);
  jobs.forEach(([classId, rank], i) => Object.assign(own[i], { classId, rank }));
  return { c, own: own.slice(0, jobs.length) };
}

describe('출격 인원의 분대 혜택', () => {
  it('한 분대로 나가면 고유 스킬이 켜지고, 단계는 누적 레벨을 따른다', () => {
    const { c, own } = campaign([['assault', 1], ['heavy', 1]]);
    c.squads[0].specialty = 'storm';
    c.squads[0].points = SQUAD_LEVELS[3].points;
    const p = sortiePerks(campaignToBaseVm(c), own);
    expect(p.skill).toMatchObject({ on: true, rank: 2, level: 4 });
    expect(p.skill.specialty?.skill.name).toBe('공중 폭격');
    expect(p.command).toBeNull(); // 장교도 병장도 없다
    expect(p.rankBonus).toBeNull();
  });

  it('장교가 있으면 그 병과의 명령과 계급 보너스를, 없으면 병장이 대행으로 명령만 낸다', () => {
    const officer = campaign([['assault', 3], ['sniper', 5]]);
    const a = sortiePerks(campaignToBaseVm(officer.c), officer.own);
    expect(a.command).toMatchObject({ acting: false, order: { id: 'order_focus' } });
    expect(a.command?.leader.id).toBe(officer.own[1].id);
    expect(a.rankBonus).toContain('조준');

    const sergeant = campaign([['support', 2], ['heavy', 3], ['assault', 3]]);
    const b = sortiePerks(campaignToBaseVm(sergeant.c), sergeant.own);
    expect(b.command).toMatchObject({ acting: true, order: { id: 'order_fire' } }); // 병장이 둘이면 앞자리
    expect(b.rankBonus).toBeNull();
  });

  it('다른 대원이 한 명이라도 섞이면 셋 다 꺼지고 누구 때문인지 남는다', () => {
    const { c, own } = campaign([['assault', 5], ['heavy', 3], ['sniper', 1]]);
    const reserve = c.roster.find((s) => !squadOf(c.squads, s.id)) ?? { ...own[2], id: 'guest', name: '손님' };
    if (!c.roster.includes(reserve)) c.roster.push(reserve);
    const p = sortiePerks(campaignToBaseVm(c), [...own, reserve]);
    expect(p.skill.on).toBe(false);
    expect(p.skill.specialty?.id).toBe(c.squads[0].specialty); // 무엇이 꺼졌는지는 보여 준다
    expect(p.command).toBeNull();
    expect(p.rankBonus).toBeNull();
    expect(p.outsiders.map((s) => s.id)).toEqual([reserve.id]);
  });

  it('임명한 분대장이 화면에서도 분대장이고 그림의 가운데 선다', () => {
    const { c, own } = campaign([['assault', 6], ['support', 4], ['heavy', 2]]);
    const named = appointSquadLeader(c, c.squads[0].id, own[1].id);
    if (!named.ok) throw new Error(named.error);
    const vm = campaignToBaseVm(named.campaign);
    const squad = vm.squads![0];
    expect(squadLeaderOf(vm, squad)?.id).toBe(own[1].id);
    expect(sceneOrder(squadMembers(vm, squad).slice(0, 6), 6, own[1].id)[2]?.id).toBe(own[1].id);
    expect(sortiePerks(vm, squadMembers(vm, squad)).command?.order.id).toBe('order_hold');
  });

  it('특기를 바꾸면 보기에도 바로 나온다', () => {
    const { c, own } = campaign([['assault', 1]]);
    const r = setSquadSpecialty(c, c.squads[0].id, 'frost');
    if (!r.ok) throw new Error(r.error);
    expect(sortiePerks(campaignToBaseVm(r.campaign), own).skill.specialty?.id).toBe('frost');
  });
});

describe('귀환 결과의 까닭', () => {
  const d = createMockDebrief(createMockBase());
  it('실패한 까닭을 구별해 적고, 까닭이 없으면 결과의 기본 글을 쓴다', () => {
    const sub = (failure?: 'wiped' | 'missed_ship' | 'timeout'): string => outcomeSub(buildDebrief({ ...d.report, outcome: 'failed', ...(failure ? { failure } : {}) }, d.mission, d.before));
    expect(new Set([sub('wiped'), sub('missed_ship'), sub('timeout')]).size).toBe(3);
    expect(sub('timeout')).toContain('제한 시간');
    expect(sub()).toBe(sub('wiped'));
  });
});

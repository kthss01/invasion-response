// 분대 화면과 출격 준비가 쓰는 순수 함수 (결정 80·90, 16 문서): 분대로 칸 채우기, 빈칸, 혜택 문구, 이름 검사.
import { describe, expect, it } from 'vitest';
import { assignToSquad, chooseMission, createSquad, newCampaign, type CampaignState } from '../src/meta';
import { createRecruit } from '../src/meta/campaign';
import { campaignActions, campaignToBaseVm } from '../src/presentation/base/campaignAdapter';
import { buildLaunch, initialUiState } from '../src/presentation/base/model';
import { SQUAD_LEVELS } from '../src/content/squadLevels';
import { SQUAD_SPECIALTIES } from '../src/content/squadSpecialties';
import { benefitText, commandTiming, defaultSquadId, fillVacancies, keepSlots, levelCells, skillCooldownSec, slotBenefit, slotsUntouched, squadNameBlock, squadPerksOf, squadSlots } from '../src/presentation/squads/model';
import { ok } from './meta-helpers';

/** 명단 8명: q1 에 6명, 예비 2명. 첫 대원은 소위 */
function camp(): CampaignState {
  const c = newCampaign(7, { rosterSize: 6 });
  while (c.roster.length < 8) c.roster.push(createRecruit(c));
  c.roster[0].rank = 4;
  return c;
}
const wound = (c: CampaignState, i: number): void => void Object.assign(c.roster[i], { status: 'wounded', woundMissions: 2 });

describe('출격 칸', () => {
  it('고른 분대의 대원만 계급 순으로 채우고, 모자라면 빈칸으로 둔다', () => {
    const c = camp();
    wound(c, 1);
    wound(c, 2);
    wound(c, 3);
    const vm = campaignToBaseVm(c);
    const slots = initialUiState(vm).slots;
    expect(slots).toHaveLength(vm.squadSize);
    expect(slots.slice(0, 3)).toEqual([c.roster[0].id, c.roster[4].id, c.roster[5].id]);
    expect(slots.slice(3).every((x) => x === null)).toBe(true);
  });

  it('탈진한 대원은 뒤로 미루지만, 모두 탈진이면 그대로 나간다', () => {
    const c = camp();
    c.roster[0].fatigue = 90;
    const first = squadSlots(campaignToBaseVm(c), 'q1');
    expect(first).not.toContain(c.roster[0].id);
    for (const s of c.roster) s.fatigue = 100;
    const all = squadSlots(campaignToBaseVm(c), 'q1');
    expect(all.every((x) => x !== null)).toBe(true);
    expect(all[0]).toBe(c.roster[0].id);
  });

  it('빈칸은 예비 인원부터 채우고 다른 분대는 그다음이다', () => {
    let c = camp();
    c = ok(createSquad(c)).campaign;
    c = ok(assignToSquad(c, c.roster[6].id, 'q2')).campaign;
    for (const i of [2, 3, 4, 5]) wound(c, i);
    const vm = campaignToBaseVm(c);
    const filled = fillVacancies(vm, 'q1', squadSlots(vm, 'q1'));
    expect(filled).toEqual([c.roster[0].id, c.roster[1].id, c.roster[7].id, c.roster[6].id]);
  });

  it('손대지 않은 칸은 캠페인이 바뀌면 다시 채우고, 손댄 칸은 고른 대원을 지킨다', () => {
    const c = camp();
    const before = campaignToBaseVm(c);
    const ui = initialUiState(before);
    wound(c, 0);
    const after = campaignToBaseVm(c);
    expect(keepSlots(before, after, ui)).toEqual(squadSlots(after, 'q1'));
    const touched = [c.roster[0].id, c.roster[7].id, null, null];
    expect(slotsUntouched(before, 'q1', touched)).toBe(false);
    expect(keepSlots(before, after, { squadId: 'q1', slots: touched })).toEqual([null, c.roster[7].id, null, null]);
  });

  it('고른 분대가 없어지면 출격할 대원이 많은 분대로 바꾼다', () => {
    const c = ok(createSquad(camp())).campaign;
    const vm = campaignToBaseVm(c);
    expect(defaultSquadId(vm, 'q2')).toBe('q2');
    expect(defaultSquadId(vm, 'q9')).toBe('q1');
  });

  it('분대원이 모두 쉬어도 예비 인원으로 채워 출격할 수 있다', () => {
    const c = camp();
    for (const i of [0, 1, 2, 3, 4, 5]) wound(c, i);
    const vm = campaignToBaseVm(c);
    const ui = { ...initialUiState(vm), missionId: c.missions[0].id };
    expect(buildLaunch(vm, ui)).toBeNull();
    const launch = buildLaunch(vm, { ...ui, slots: fillVacancies(vm, 'q1', ui.slots) });
    expect(launch?.squad.map((s) => s.id)).toEqual([c.roster[6].id, c.roster[7].id]);
  });
});

describe('분대 혜택 표시', () => {
  it('화면의 판정이 실제 출격의 판정과 같다', () => {
    const c = camp();
    const vm = campaignToBaseVm(c);
    const own = squadSlots(vm, 'q1');
    const mixed = [...own.slice(0, 3), c.roster[7].id];
    for (const [slots, on] of [[own, true], [mixed, false]] as const) {
      const t = benefitText(vm, slotBenefit(vm, slots));
      expect(t.on).toBe(on);
      const run = ok(chooseMission(c, c.missions[0].id, slots as string[])).launch;
      expect(run.squadBonus !== false).toBe(on);
    }
    expect(benefitText(vm, slotBenefit(vm, mixed)).detail).toContain(`${c.roster[7].name}(예비 인원)`);
  });
});

describe('특기 · 누적 레벨 · 지휘 칸', () => {
  it('임명한 분대장은 계급이 낮아도 출격 칸에 먼저 선다', () => {
    const c = camp();
    Object.assign(c.roster[1], { rank: 6, classId: 'heavy' });
    Object.assign(c.roster[5], { rank: 4, classId: 'assault' });
    c.squads[0].leaderId = c.roster[5].id;
    const vm = campaignToBaseVm(c);
    const slots = squadSlots(vm, 'q1');
    expect(slots[0]).toBe(c.roster[5].id);
    expect(slots[1]).toBe(c.roster[1].id);
    expect(squadPerksOf(vm, vm.squads![0]).command?.leader.id).toBe(c.roster[5].id);
  });

  it('누적 레벨 띠: 연 칸, 다음 칸 하나, 나머지는 잠김', () => {
    const at = (points: number): string => levelCells(points).map((x) => x.state[0]).join('');
    expect(at(0)).toBe('onllllllll');
    expect(at(SQUAD_LEVELS[4].points)).toBe('ooooonllll');
    expect(at(SQUAD_LEVELS[9].points + 50)).toBe('oooooooooo');
    const cells = levelCells(SQUAD_LEVELS[1].points - 7);
    expect(cells[1].need).toBe(7);
    expect(cells[0].need).toBe(0);
  });

  it('고유 스킬 대기는 누적 10에서 짧아진다', () => {
    const sp = SQUAD_SPECIALTIES[0];
    expect(skillCooldownSec(sp, 1)).toBe(sp.skill.cooldownSec);
    expect(skillCooldownSec(sp, 10)).toBeLessThan(sp.skill.cooldownSec);
  });

  it('장교가 없으면 병장이 대행하고 명령이 드물게 나간다', () => {
    const c = camp();
    Object.assign(c.roster[0], { rank: 3, classId: 'assault' });
    const acting = squadPerksOf(campaignToBaseVm(c), campaignToBaseVm(c).squads![0]);
    expect(acting.command?.acting).toBe(true);
    expect(acting.rankBonus).toBeNull();
    c.roster[0].rank = 4;
    const led = squadPerksOf(campaignToBaseVm(c), campaignToBaseVm(c).squads![0]);
    expect(led.command?.acting).toBe(false);
    expect(commandTiming(acting.command!).everySec).toBeGreaterThan(commandTiming(led.command!).everySec);
  });
});

describe('이름과 편성 행동', () => {
  it('빈 이름, 긴 이름, 겹친 이름을 막는 까닭을 보인다', () => {
    const squads = [{ id: 'q1', name: '1분대' }, { id: 'q2', name: '번개' }];
    expect(squadNameBlock(squads, 'q1', '   ')).toContain('적어야');
    expect(squadNameBlock(squads, 'q1', '가'.repeat(13))).toContain('12자');
    expect(squadNameBlock(squads, 'q1', ' 번개 ')).toContain('다른 분대');
    expect(squadNameBlock(squads, 'q2', '번개')).toBeNull();
  });

  it('만들기·배속·이름·해체가 메타 규칙을 거친다', () => {
    const c = camp();
    const made = campaignActions.squadCreate(c);
    if (!made.ok) throw new Error(made.message);
    const moved = campaignActions.squadAssign(made.campaign, c.roster[7].id, made.squadId);
    if (!moved.ok) throw new Error(moved.message);
    const vm = campaignToBaseVm(moved.campaign);
    expect(vm.squads?.map((q) => q.memberIds.length)).toEqual([6, 1]);
    expect(campaignActions.squadDisband(moved.campaign, made.squadId)).toMatchObject({ ok: false });
    expect(campaignActions.squadRename(moved.campaign, 'q1', made.campaign.squads[1].name)).toMatchObject({ ok: false });
  });
});

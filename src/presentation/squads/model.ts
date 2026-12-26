// 분대 화면과 출격 준비가 함께 쓰는 순수 함수 (결정 80·90, 16 문서). DOM 을 쓰지 않는다.
// 혜택 판정은 메타 squadBenefit 을 그대로 불러 화면과 실제 출격이 어긋나지 않게 한다.
// base/model.ts 가 이 파일을 쓰므로 여기서는 그쪽의 타입만 가져온다.
import { suitMissing } from '../base/mechView';
import { commandBonus } from '../../content/classes';
import { COMMAND, COMMAND_ORDERS, commandInterval, type CommandOrderDef } from '../../content/commandOrders';
import { RANK_NAMES } from '../../content/content';
import { recordRole } from '../../content/roles';
import { SQUAD_LEVELS, squadLevel, squadPerks, type SquadLevelDef } from '../../content/squadLevels';
import { findSquadSpecialty, type SquadSkillRank, type SquadSpecialtyDef } from '../../content/squadSpecialties';
import { SQUAD_ROSTER } from '../../content/squads';
import { RECRUIT } from '../../content/classes';
import { canDeploy } from '../../meta/enhance';
import { restForecast } from '../../meta/fatigue';
import { pickSortie, restSwaps, stageIndex, type RestSwap } from '../../meta/sortiePick';
import { cleanSquadName, musterLeader, squadBenefit, squadOf, type SquadBenefit } from '../../meta/squads';
import { SQUAD_SIZE, type SoldierRecord } from '../../squad/contract';
import type { BaseUiState, BaseViewModel, SquadView } from '../base/model';

type SquadVm = Pick<BaseViewModel, 'squads' | 'roster' | 'squadSize'>;
type Slots = readonly (string | null)[];

export const RESERVE_NAME = '예비 인원';

/** 대원이 출격할 수 없는 까닭 (나갈 수 있으면 null) */
export function deployBlockText(s: SoldierRecord): string | null {
  if (canDeploy(s)) return null;
  if (s.status === 'wounded') return `부상 — ${s.woundMissions}작전 쉼`;
  if (s.status === 'enhancing') return '강화 작업 중';
  if (suitMissing(s)) return '슈트 없음 — 정비소에서 다시 만든다';
  return '출격 불가';
}

/** 소속 이름. 분대 정보가 없으면(목업) null */
export function squadNameOf(vm: Pick<BaseViewModel, 'squads'>, soldierId: string): string | null {
  if (!vm.squads) return null;
  return squadOf(vm.squads, soldierId)?.name ?? RESERVE_NAME;
}

export function squadMembers(vm: SquadVm, squad: SquadView): SoldierRecord[] {
  return squad.memberIds.flatMap((id) => vm.roster.find((s) => s.id === id) ?? []);
}

/** 그림에서 설 자리: 분대장(없으면 계급이 가장 높은 대원)이 가운데, 계급이 낮을수록 바깥, 빈자리는 양 끝 (null) */
export function sceneOrder(members: readonly SoldierRecord[], capacity: number, leaderId?: string): (SoldierRecord | null)[] {
  const out: (SoldierRecord | null)[] = Array.from({ length: Math.max(capacity, members.length) }, () => null);
  const mid = Math.floor((out.length - 1) / 2);
  const seats = out.map((_, i) => i).sort((a, b) => Math.abs(a - mid - 0.1) - Math.abs(b - mid - 0.1));
  [...members].sort((a, b) => Number(b.id === leaderId) - Number(a.id === leaderId) || b.rank - a.rank).forEach((s, i) => (out[seats[i]] = s));
  return out;
}

/** 이 분대의 분대장: 임명한 장교, 없으면 소속 대원 가운데 계급이 가장 높은 장교 (쉬는 중이어도 표시한다). 장교가 없으면 null */
export function squadLeaderOf(vm: SquadVm, squad: SquadView): SoldierRecord | null {
  return musterLeader(squad, squadMembers(vm, squad));
}

/** 처음 고를 분대: 이전 선택이 남아 있으면 그대로, 아니면 출격할 수 있는 대원이 가장 많은 분대 */
export function defaultSquadId(vm: SquadVm, previous?: string | null): string | null {
  if (!vm.squads || vm.squads.length === 0) return null;
  if (previous && vm.squads.some((q) => q.id === previous)) return previous;
  const ready = (q: SquadView): number => squadMembers(vm, q).filter(canDeploy).length;
  return vm.squads.reduce((best, q) => (ready(q) > ready(best) ? q : best)).id;
}

const slotCount = (vm: SquadVm): number => Math.max(0, Math.min(vm.squadSize, SQUAD_SIZE.max));

/** 빈칸에 넣을 차례: 덜 지친 단계 먼저, 그다음 계급 높은 순 (같으면 명단 순) */
function byReadiness(a: SoldierRecord, b: SoldierRecord): number {
  return stageIndex(a.fatigue) - stageIndex(b.fatigue) || b.rank - a.rank;
}

/** 고른 분대로 출격 칸을 채운다: 덜 지친 대원부터, 분대장과 병과 구성은 되도록 지킨다 (19 문서 8절, 메타 pickSortie). 다른 분대나 예비 인원으로는 채우지 않는다 */
export function squadSlots(vm: SquadVm, squadId: string): (string | null)[] {
  const squad = vm.squads?.find((q) => q.id === squadId);
  const ready = squad ? pickSortie(vm.roster.filter((s) => squad.memberIds.includes(s.id) && canDeploy(s)), slotCount(vm), squad.leaderId) : [];
  return Array.from({ length: slotCount(vm) }, (_, i) => ready[i]?.id ?? null);
}

/** 빈칸에 넣을 수 있는 대원: 같은 분대 → 예비 인원 → 다른 분대 */
export function fillCandidates(vm: SquadVm, squadId: string, slots: Slots): SoldierRecord[] {
  const group = (s: SoldierRecord): number => {
    const own = squadOf(vm.squads ?? [], s.id);
    return own?.id === squadId ? 0 : own ? 2 : 1;
  };
  return vm.roster.filter((s) => canDeploy(s) && !slots.includes(s.id)).sort((a, b) => group(a) - group(b) || byReadiness(a, b));
}

export function fillVacancies(vm: SquadVm, squadId: string, slots: Slots): (string | null)[] {
  const pool = fillCandidates(vm, squadId, slots);
  return slots.map((id) => id ?? pool.shift()?.id ?? null);
}

// ─── 교대조 (19 문서 8절) ─────────────────────────────────

/** 분대를 셋으로 나눈다: 다음에 나갈 대원, 쉬는 교대조, 부상 등으로 나갈 수 없는 대원 */
export interface Rotation {
  going: SoldierRecord[];
  bench: SoldierRecord[];
  out: SoldierRecord[];
}

/** slots 를 주면 그 칸에 있는 대원이 나가는 것으로 보고, 없으면 자동 채움이 고를 대원으로 나눈다 */
export function rotationOf(vm: SquadVm, squad: SquadView, slots: Slots = squadSlots(vm, squad.id)): Rotation {
  const members = squadMembers(vm, squad);
  const going = slots.flatMap((id) => members.find((s) => s.id === id) ?? []);
  const rest = members.filter((s) => !going.includes(s));
  return { going, bench: rest.filter(canDeploy).sort((a, b) => (a.fatigue ?? 0) - (b.fatigue ?? 0) || b.rank - a.rank), out: rest.filter((s) => !canDeploy(s)) };
}

export interface SlotSwap extends RestSwap<SoldierRecord> {
  slot: number;
}

/** 지친 대원이 있는 칸마다 대신 나갈 쉰 분대원 (칸 차례) */
export function slotSwaps(vm: SquadVm, squadId: string, slots: Slots): SlotSwap[] {
  const squad = vm.squads?.find((q) => q.id === squadId);
  if (!squad) return [];
  const going = slots.flatMap((id) => vm.roster.find((s) => s.id === id) ?? []);
  return restSwaps(going, rotationOf(vm, squad, slots).bench, squad.leaderId)
    .map((x) => ({ ...x, slot: slots.indexOf(x.out.id) }))
    .sort((a, b) => a.slot - b.slot);
}

/** 쉰 대원으로 바꾼 칸. only 를 주면 그 칸 하나만 바꾼다 */
export function swapRested(vm: SquadVm, squadId: string, slots: Slots, only?: number): (string | null)[] {
  const next = slots.slice();
  for (const x of slotSwaps(vm, squadId, slots)) if (only === undefined || only === x.slot) next[x.slot] = x.in.id;
  return next;
}

/** 쉬면 언제 회복되는가 (짧은 글). 피로가 없으면 null */
export function restText(s: Pick<SoldierRecord, 'fatigue'>): string | null {
  const f = restForecast(s.fatigue);
  if (f.clear === 0) return null;
  return f.normal > 0 ? `${f.normal}일 뒤 정상` : `${f.clear}일 뒤 다 풀림`;
}

/** 분대에 사람이 모자랄 때의 안내 (모자라지 않으면 null) */
export interface CrewAdvice {
  /** risk 출격 칸도 다 못 채운다 · caution 교대할 사람이 없다 · note 교대조가 반도 안 된다 */
  tone: 'risk' | 'caution' | 'note';
  title: string;
  text: string;
  /** fill 예비 인원으로 채우기 · barracks 병영에서 모집하고 구조한 사람을 영입 */
  act: 'fill' | 'barracks';
}

export function crewAdvice(vm: SquadVm & Pick<BaseViewModel, 'recruitment' | 'rescue'>, squad: SquadView): CrewAdvice | null {
  const members = squadMembers(vm, squad);
  const room = squad.capacity - members.length;
  if (room <= 0) return null;
  const seats = slotCount(vm);
  const spare = members.length - seats;
  const tone = spare < 0 ? 'risk' : spare === 0 ? 'caution' : 'note';
  const enough = spare >= Math.ceil(seats / 2);
  const title = enough ? `빈자리 ${room}개` : spare < 0 ? `출격 ${seats}명에 ${-spare}명이 모자라다` : spare === 0 ? '교대할 사람이 없다' : `교대조가 ${spare}명뿐이다`;
  const reserve = vm.roster.filter((s) => !squadOf(vm.squads ?? [], s.id)).length;
  if (reserve > 0) return { tone, title, text: `예비 인원 ${reserve}명이 있다. 배속하면 번갈아 나가며 쉴 수 있다`, act: 'fill' };
  // 교대조가 넉넉하고 채울 사람도 없으면 재촉하지 않는다
  if (enough) return null;
  if (vm.roster.length >= RECRUIT.rosterMax) return { tone, title, text: `명단이 가득 찼다 (${RECRUIT.rosterMax}명). 다른 분대에서 옮겨 온다`, act: 'barracks' };
  const waiting = vm.rescue?.candidates.filter((x) => x.enlistBlock === null).length ?? 0;
  const order = vm.recruitment?.daysLeft ?? null;
  const text = waiting > 0
    ? `구조한 사람 ${waiting}명이 입대를 기다린다. 병영에서 영입한다`
    : order !== null
      ? `모집한 신병이 ${order}일 뒤 온다. 구조 요청 작전에서 사람을 구해도 늘릴 수 있다`
      : vm.rescue?.request
        ? '지금 구조 요청 작전이 있다. 구한 사람을 영입하거나 병영에서 일반 모집을 신청한다'
        : `병영에서 일반 모집을 신청하거나(${vm.recruitment?.days ?? 10}일에 1명), 구조 요청 작전에서 사람을 구한다`;
  return { tone, title, text, act: 'barracks' };
}

const same = (a: Slots, b: Slots): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** 플레이어가 칸을 손대지 않았는가 */
export function slotsUntouched(vm: SquadVm, squadId: string, slots: Slots): boolean {
  return same(slots, squadSlots(vm, squadId));
}

/**
 * 캠페인이 바뀐 뒤의 출격 칸. 손대지 않은 칸은 분대로 다시 채우고, 손댄 칸은 고른 대원을 지킨다.
 * 예비 인원을 말없이 끼워 넣으면 분대 혜택이 꺼지므로 빈칸은 비워 둔다.
 */
export function keepSlots(before: SquadVm, after: SquadVm, ui: Pick<BaseUiState, 'squadId' | 'slots'>): (string | null)[] {
  const squadId = defaultSquadId(after, ui.squadId);
  if (!squadId) return ui.slots.slice();
  if (squadId !== ui.squadId || slotsUntouched(before, squadId, ui.slots)) return squadSlots(after, squadId);
  const ready = new Set(after.roster.filter(canDeploy).map((s) => s.id));
  return Array.from({ length: slotCount(after) }, (_, i) => {
    const id = ui.slots[i] ?? null;
    return id && ready.has(id) ? id : null;
  });
}

/** 이 칸 배치로 나가면 분대 혜택을 받는가 (메타 출격 규칙과 같은 함수) */
export function slotBenefit(vm: SquadVm, slots: Slots): SquadBenefit {
  const members = slots.flatMap((id) => vm.roster.find((s) => s.id === id) ?? []);
  return squadBenefit(vm.squads ?? [], members);
}

/** 이 인원이 들고 나가는 분대 혜택 셋 (18 문서 2·4절). 분대 화면과 출격 준비가 같은 함수를 쓴다 */
export interface SortiePerks {
  /** 고유 스킬: 한 분대로만 나가면 장교가 없어도 켜진다. 꺼져 있어도 어느 분대의 것인지는 남긴다 */
  skill: { on: boolean; specialty: SquadSpecialtyDef | null; rank: SquadSkillRank; level: number };
  /** 지휘 명령: 장교가 없으면 병장이 대행한다 (acting) */
  command: { leader: SoldierRecord; acting: boolean; order: CommandOrderDef } | null;
  /** 장교의 계급 보너스 글 (병장 대행에는 없다) */
  rankBonus: string | null;
  /** 그 분대 소속이 아닌 대원. 한 명이라도 있으면 셋 다 꺼진다 */
  outsiders: SoldierRecord[];
}

export function sortiePerks(vm: SquadVm, members: readonly SoldierRecord[]): SortiePerks {
  const b = squadBenefit(vm.squads ?? [], members);
  const squad = vm.squads?.find((q) => q.id === b.squadId);
  const on = b.status === 'active' || b.status === 'no_officer';
  const officer = members.find((s) => s.id === b.leaderId);
  const leader = officer ?? (on ? members.find((s) => s.rank === COMMAND.succession.minRank) : undefined);
  const role = leader && recordRole(leader);
  const level = squadLevel(squad?.points ?? 0);
  return {
    skill: { on, specialty: findSquadSpecialty(squad?.specialty) ?? null, rank: squadPerks(level).skillRank, level },
    command: leader && role ? { leader, acting: !officer, order: COMMAND_ORDERS[role] } : null,
    rankBonus: officer ? bonusText(officer.rank) : null,
    outsiders: members.filter((s) => b.outsiders.includes(s.id)),
  };
}

/** 이 분대가 소속 대원만으로 나갈 때 켜지는 것. 쉬는 대원은 함께 나가지 못하므로 뺀다 */
export function squadPerksOf(vm: SquadVm, squad: SquadView): SortiePerks {
  return sortiePerks(vm, squadMembers(vm, squad).filter(canDeploy));
}

/** 지휘 명령의 간격과 지속 시간(초). 개량 공방의 간격 보정은 넣지 않은 기본값이다 */
export function commandTiming(cmd: NonNullable<SortiePerks['command']>): { everySec: number; forSec: number } {
  const rank = cmd.leader.rank;
  return { everySec: Math.round(commandInterval(cmd.order, rank, 1, cmd.acting)), forSec: cmd.order.sec[rank >= COMMAND.seniorRank ? 1 : 0] };
}

/** 고유 스킬이 다시 나갈 때까지의 시간(초). 누적 레벨 10이면 짧아진다 */
export function skillCooldownSec(specialty: SquadSpecialtyDef, level: number): number {
  return Math.round(specialty.skill.cooldownSec * squadPerks(level).cooldownMul * 10) / 10;
}

/** 누적 레벨 띠의 한 칸: 열렸다 · 다음에 열린다 · 아직 멀었다 */
export interface LevelCell {
  def: SquadLevelDef;
  state: 'open' | 'next' | 'locked';
  /** 이 칸까지 더 모아야 하는 점수 (열렸으면 0) */
  need: number;
}

export function levelCells(points: number): LevelCell[] {
  const level = squadLevel(points);
  return SQUAD_LEVELS.map((def) => ({ def, state: def.level <= level ? 'open' : def.level === level + 1 ? 'next' : 'locked', need: Math.max(0, def.points - points) }));
}

/** 분대장 계급 보너스 설명 (장교 계급마다 다르다) */
export function bonusText(rank: SoldierRecord['rank']): string {
  const b = commandBonus(rank);
  return b ? `조준 +${b.aim}, 출혈 시간 +${b.bleedOutSec}초, 의지 +${b.will}` : '';
}

export interface BenefitText {
  on: boolean;
  title: string;
  detail: string;
}

/** 두 명까지 적고 나머지는 인원만 (안내가 두 줄을 넘지 않게) */
const listed = (names: string[]): string => (names.length > 2 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}명` : names.join(', '));

export function benefitText(vm: SquadVm, b: SquadBenefit): BenefitText {
  const nameOf = (id: string): string => vm.roster.find((s) => s.id === id)?.name ?? id;
  const squad = vm.squads?.find((q) => q.id === b.squadId)?.name ?? '';
  switch (b.status) {
    case 'active': {
      const leader = vm.roster.find((s) => s.id === b.leaderId)!;
      return { on: true, title: '분대 혜택 받음', detail: `분대장 ${leader.name} ${RANK_NAMES[leader.rank]} — ${bonusText(leader.rank)}` };
    }
    case 'no_officer':
      return { on: false, title: '분대 혜택 없음', detail: `${squad}에서 나가는 장교가 없다. 소위 이상이 함께 가면 받는다` };
    case 'mixed':
      return { on: false, title: '분대 혜택 없음', detail: `${squad} 소속이 아닌 대원: ${listed(b.outsiders.map((id) => `${nameOf(id)}(${squadNameOf(vm, id)})`))}` };
    case 'reserve':
      return { on: false, title: '분대 혜택 없음', detail: '예비 인원만 출격한다. 출격 기록도 분대에 남지 않는다' };
    case 'empty':
      return { on: false, title: '분대 혜택 없음', detail: '출격할 대원이 없다' };
  }
}

/** 이름을 바꿀 수 없는 까닭 (메타 renameSquad 와 같은 조건). 바꿀 수 있으면 null */
export function squadNameBlock(squads: readonly Pick<SquadView, 'id' | 'name'>[], squadId: string, raw: string): string | null {
  const name = cleanSquadName(raw);
  if (name.length === 0) return '이름을 적어야 한다';
  if ([...name].length > SQUAD_ROSTER.nameMax) return `이름은 ${SQUAD_ROSTER.nameMax}자까지 쓸 수 있다`;
  if (squads.some((q) => q.id !== squadId && q.name === name)) return '다른 분대가 쓰는 이름이다';
  return null;
}

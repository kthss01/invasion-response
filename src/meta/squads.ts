// 분대 배속 규칙 (16 문서 1·2절, 18 문서 2~4절): 분대 만들기·이름·배속·해체, 특기와 분대장, 분대 혜택 판정, 출격 기록과 누적 점수.
// 분대는 캠페인 내내 남는다. 대원은 한 분대에만 속하고, 어느 분대에도 없으면 예비 인원이다.
import { SQUAD_EMBLEMS, SQUAD_ROSTER, defaultSquadName, findSquadEmblem, type SquadEmblemId } from '../content/squads';
import { sortiePoints, squadLevel } from '../content/squadLevels';
import { SQUAD_SPECIALTIES, findSquadSpecialty, type SquadSpecialtyId } from '../content/squadSpecialties';
import { OFFICER_MIN_RANK, type MissionReport, type RankIndex, type SquadPlan } from '../squad/contract';
import { squadLeader } from './campaign';
import { stageIndex } from './sortiePick';
import type { CampaignState, MetaResult, SquadRecord } from './types';

type Ranked = { id: string; rank: RankIndex };

/** 아직 쓰지 않은 첫 표식. 표식은 최대 분대 수보다 많다 */
export function freeEmblem(squads: readonly Pick<SquadRecord, 'emblem'>[]): SquadEmblemId {
  return (SQUAD_EMBLEMS.find((e) => !squads.some((q) => q.emblem === e.id)) ?? SQUAD_EMBLEMS[0]).id;
}

/** 아직 아무 분대도 맡지 않은 첫 특기. 특기는 최대 분대 수보다 많다 */
export function freeSpecialty(squads: readonly { specialty?: unknown }[]): SquadSpecialtyId {
  return (SQUAD_SPECIALTIES.find((d) => !squads.some((q) => q.specialty === d.id)) ?? SQUAD_SPECIALTIES[0]).id;
}

function emptySquad(serial: number, name: string, emblem: SquadEmblemId, specialty: SquadSpecialtyId): SquadRecord {
  return { id: `q${serial}`, name, emblem, memberIds: [], sorties: 0, successes: 0, kills: 0, fallenIds: [], specialty, points: 0 };
}

/** 첫 분대: 계급 높은 순(같으면 명단 순)으로 정원까지. 새 캠페인과 옛 저장이 함께 쓴다 */
export function foundingSquads(roster: readonly Ranked[]): Pick<CampaignState, 'squads' | 'nextSquadSerial'> {
  const first = emptySquad(1, defaultSquadName(1), SQUAD_EMBLEMS[0].id, SQUAD_SPECIALTIES[0].id);
  first.memberIds = roster
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.rank - a.s.rank || a.i - b.i)
    .slice(0, SQUAD_ROSTER.capacity)
    .map(({ s }) => s.id);
  return { squads: [first], nextSquadSerial: 2 };
}

export function squadOf<T extends Pick<SquadRecord, 'memberIds'>>(squads: readonly T[], soldierId: string): T | undefined {
  return squads.find((q) => q.memberIds.includes(soldierId));
}

// ─── 편성 ────────────────────────────────────────────────

export function createSquad(campaign: CampaignState): MetaResult<{ squadId: string }> {
  if (campaign.squads.length >= SQUAD_ROSTER.maxSquads) return { ok: false, error: 'squad_limit' };
  const c = structuredClone(campaign);
  let name = defaultSquadName(c.nextSquadSerial);
  // 플레이어가 다른 분대에 이미 붙인 이름이면 다음 번호로 넘긴다
  for (let n = c.nextSquadSerial + 1; c.squads.some((q) => q.name === name); n++) name = defaultSquadName(n);
  const squad = emptySquad(c.nextSquadSerial, name, freeEmblem(c.squads), freeSpecialty(c.squads));
  c.nextSquadSerial += 1;
  c.squads.push(squad);
  return { ok: true, campaign: c, squadId: squad.id };
}

/** 이름 다듬기: 앞뒤 공백을 빼고 이어진 공백과 줄바꿈은 하나로 */
export function cleanSquadName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function renameSquad(campaign: CampaignState, squadId: string, name: string): MetaResult {
  const next = cleanSquadName(name);
  if (!campaign.squads.some((q) => q.id === squadId)) return { ok: false, error: 'unknown_squad' };
  if (next.length === 0 || [...next].length > SQUAD_ROSTER.nameMax) return { ok: false, error: 'invalid_squad_name' };
  if (campaign.squads.some((q) => q.id !== squadId && q.name === next)) return { ok: false, error: 'squad_name_taken' };
  const c = structuredClone(campaign);
  c.squads.find((q) => q.id === squadId)!.name = next;
  return { ok: true, campaign: c };
}

/** 표식 바꾸기. 분대를 표식으로 알아보게 하려고 겹치지 않게 한다 */
export function setSquadEmblem(campaign: CampaignState, squadId: string, emblemId: string): MetaResult {
  if (!campaign.squads.some((q) => q.id === squadId)) return { ok: false, error: 'unknown_squad' };
  const emblem = findSquadEmblem(emblemId);
  if (!emblem) return { ok: false, error: 'invalid_emblem' };
  if (campaign.squads.some((q) => q.id !== squadId && q.emblem === emblem.id)) return { ok: false, error: 'emblem_taken' };
  const c = structuredClone(campaign);
  c.squads.find((q) => q.id === squadId)!.emblem = emblem.id;
  return { ok: true, campaign: c };
}

/** 특기 바꾸기. 비용이 없고 언제든 바꾼다. 분대마다 다르게 싸우도록 다른 분대와 겹치지 않게 한다 */
export function setSquadSpecialty(campaign: CampaignState, squadId: string, specialtyId: string): MetaResult {
  if (!campaign.squads.some((q) => q.id === squadId)) return { ok: false, error: 'unknown_squad' };
  const def = findSquadSpecialty(specialtyId);
  if (!def) return { ok: false, error: 'invalid_specialty' };
  if (campaign.squads.some((q) => q.id !== squadId && q.specialty === def.id)) return { ok: false, error: 'specialty_taken' };
  const c = structuredClone(campaign);
  c.squads.find((q) => q.id === squadId)!.specialty = def.id;
  return { ok: true, campaign: c };
}

/** 분대장 임명. null 이면 자동(출격한 장교 가운데 계급이 가장 높은 대원)으로 돌린다 */
export function appointSquadLeader(campaign: CampaignState, squadId: string, soldierId: string | null): MetaResult {
  const squad = campaign.squads.find((q) => q.id === squadId);
  if (!squad) return { ok: false, error: 'unknown_squad' };
  if (soldierId !== null) {
    const s = campaign.roster.find((x) => x.id === soldierId);
    if (!s) return { ok: false, error: 'unknown_soldier' };
    if (!squad.memberIds.includes(soldierId)) return { ok: false, error: 'not_in_squad' };
    if (s.rank < OFFICER_MIN_RANK) return { ok: false, error: 'not_officer' };
  }
  const c = structuredClone(campaign);
  const q = c.squads.find((x) => x.id === squadId)!;
  if (soldierId === null) delete q.leaderId;
  else q.leaderId = soldierId;
  return { ok: true, campaign: c };
}

/** 비어 있는 분대만 해체한다. 마지막 한 분대는 남긴다 */
export function disbandSquad(campaign: CampaignState, squadId: string): MetaResult {
  const squad = campaign.squads.find((q) => q.id === squadId);
  if (!squad) return { ok: false, error: 'unknown_squad' };
  if (squad.memberIds.length > 0) return { ok: false, error: 'squad_not_empty' };
  if (campaign.squads.length <= 1) return { ok: false, error: 'last_squad' };
  const c = structuredClone(campaign);
  c.squads = c.squads.filter((q) => q.id !== squadId);
  return { ok: true, campaign: c };
}

/** 대원을 분대에 배속한다(다른 분대에 있었으면 옮긴다). squadId 가 null 이면 예비 인원으로 뺀다 */
export function assignToSquad(campaign: CampaignState, soldierId: string, squadId: string | null): MetaResult {
  if (!campaign.roster.some((s) => s.id === soldierId)) return { ok: false, error: 'unknown_soldier' };
  if (campaign.activeMission?.squadIds.includes(soldierId)) return { ok: false, error: 'mission_in_progress' };
  const target = squadId === null ? null : campaign.squads.find((q) => q.id === squadId);
  if (target === undefined) return { ok: false, error: 'unknown_squad' };
  if (target?.memberIds.includes(soldierId)) return { ok: true, campaign: structuredClone(campaign) };
  if (target && target.memberIds.length >= SQUAD_ROSTER.capacity) return { ok: false, error: 'squad_full' };
  const c = structuredClone(campaign);
  leaveSquad(c, soldierId);
  if (squadId !== null) c.squads.find((q) => q.id === squadId)!.memberIds.push(soldierId);
  return { ok: true, campaign: c };
}

/** 빈자리를 예비 인원으로 채운다: 덜 지친 단계 먼저, 그다음 계급이 높은 순. 부상으로 쉬는 대원도 넣는다(소속은 회복을 막지 않는다) */
export function fillSquad(campaign: CampaignState, squadId: string): MetaResult<{ added: string[] }> {
  const squad = campaign.squads.find((q) => q.id === squadId);
  if (!squad) return { ok: false, error: 'unknown_squad' };
  const room = SQUAD_ROSTER.capacity - squad.memberIds.length;
  if (room <= 0) return { ok: false, error: 'squad_full' };
  const reserve = campaign.roster.filter((s) => !squadOf(campaign.squads, s.id) && !campaign.activeMission?.squadIds.includes(s.id));
  const idx = (s: (typeof reserve)[number]): number => Number(s.status !== 'ready') * 10 + stageIndex(s.fatigue);
  const added = reserve.sort((a, b) => idx(a) - idx(b) || b.rank - a.rank).slice(0, room).map((s) => s.id);
  const c = structuredClone(campaign);
  c.squads.find((q) => q.id === squadId)!.memberIds.push(...added);
  return { ok: true, campaign: c, added };
}

/** 분대에서 뺀다 (복사본에만). 전사·해고·전출. 임명한 분대장이었으면 자동으로 돌아간다 */
export function leaveSquad(c: CampaignState, soldierId: string): void {
  for (const q of c.squads) {
    q.memberIds = q.memberIds.filter((id) => id !== soldierId);
    if (q.leaderId === soldierId) delete q.leaderId;
  }
}

// ─── 분대 혜택 ───────────────────────────────────────────

export interface SquadBenefit {
  /**
   * active 받는다 · no_officer 같은 분대지만 장교가 없다 · mixed 다른 분대나 예비 인원이 섞였다 ·
   * reserve 예비 인원뿐이다 · empty 고른 대원이 없다
   */
  status: 'active' | 'no_officer' | 'mixed' | 'reserve' | 'empty';
  /** 가장 많은 인원을 보낸 분대. 출격 횟수가 여기에 쌓인다 */
  squadId: string | null;
  /** 혜택을 주는 장교 (active 일 때만) */
  leaderId: string | null;
  /** 그 분대 소속이 아닌 출격 대원 */
  outsiders: string[];
}

type Muster = Pick<SquadRecord, 'id' | 'memberIds' | 'leaderId'>;

/** 이 인원의 분대장: 임명한 장교가 함께 나가면 그 대원, 아니면 계급이 가장 높은 장교 */
export function musterLeader<T extends Ranked>(squad: Pick<SquadRecord, 'leaderId'> | null | undefined, members: readonly T[]): T | null {
  const named = squad?.leaderId === undefined ? undefined : members.find((s) => s.id === squad.leaderId && s.rank >= OFFICER_MIN_RANK);
  return named ?? squadLeader(members);
}

/** 이 인원으로 나가면 분대 혜택을 받는가. 출격 준비 화면과 출격 규칙이 같은 함수를 쓴다 */
export function squadBenefit(squads: readonly Muster[], members: readonly Ranked[]): SquadBenefit {
  if (members.length === 0) return { status: 'empty', squadId: null, leaderId: null, outsiders: [] };
  let main: Muster | null = null;
  let most = 0;
  for (const q of squads) {
    const n = members.filter((s) => q.memberIds.includes(s.id)).length;
    if (n > most) {
      main = q;
      most = n;
    }
  }
  if (!main) return { status: 'reserve', squadId: null, leaderId: null, outsiders: members.map((s) => s.id) };
  const outsiders = members.filter((s) => !main.memberIds.includes(s.id)).map((s) => s.id);
  if (outsiders.length > 0) return { status: 'mixed', squadId: main.id, leaderId: null, outsiders };
  const leader = musterLeader(main, members);
  return { status: leader ? 'active' : 'no_officer', squadId: main.id, leaderId: leader?.id ?? null, outsiders };
}

/**
 * 이 인원으로 나갈 때 작전에 들고 가는 특기와 누적 레벨 (18 문서 2·3절). 한 분대로만 나가면 장교가 없어도 들고 간다.
 * 다른 분대나 예비 인원이 섞이면 null
 */
export function squadPlan(squads: readonly SquadRecord[], benefit: SquadBenefit): SquadPlan | null {
  if (benefit.status !== 'active' && benefit.status !== 'no_officer') return null;
  const q = squads.find((x) => x.id === benefit.squadId);
  return q ? { squadId: q.id, name: q.name, emblem: q.emblem, specialty: q.specialty, level: squadLevel(q.points) } : null;
}

// ─── 출격 기록 ───────────────────────────────────────────

/** 작전 한 번으로 늘어난 누적 점수 */
export interface SquadGrowth {
  squadId: string;
  gained: number;
  pointsBefore: number;
  pointsAfter: number;
  levelBefore: number;
  levelAfter: number;
}

/**
 * 작전 결과를 분대 기록에 적는다 (복사본에만, 전사자가 분대에서 빠지기 전에 부른다).
 * 출격·성공·누적 점수는 가장 많은 인원을 보낸 분대에, 처치·전사자는 그 대원의 소속 분대에 쌓인다.
 */
export function recordSortie(c: CampaignState, report: Pick<MissionReport, 'outcome' | 'soldiers' | 'squadLevel'>): { benefit: SquadBenefit; growth: SquadGrowth | null } {
  const members = report.soldiers.flatMap((r) => c.roster.filter((s) => s.id === r.id));
  const benefit = squadBenefit(c.squads, members);
  const main = c.squads.find((q) => q.id === benefit.squadId);
  if (main) {
    main.sorties += 1;
    if (report.outcome === 'success') main.successes += 1;
  }
  const growth = main ? addPoints(main, sortiePoints({ battleLevel: report.squadLevel, outcome: report.outcome, mixed: benefit.status === 'mixed' })) : null;
  for (const r of report.soldiers) {
    const own = squadOf(c.squads, r.id);
    if (!own) continue;
    if (Number.isFinite(r.kills)) own.kills += Math.max(0, Math.floor(r.kills));
    if (r.outcome === 'kia') {
      own.fallenIds.push(r.id);
      leaveSquad(c, r.id);
    }
  }
  return { benefit, growth };
}

function addPoints(q: SquadRecord, gained: number): SquadGrowth | null {
  if (gained <= 0) return null;
  const pointsBefore = q.points;
  q.points += gained;
  return { squadId: q.id, gained, pointsBefore, pointsAfter: q.points, levelBefore: squadLevel(pointsBefore), levelAfter: squadLevel(q.points) };
}

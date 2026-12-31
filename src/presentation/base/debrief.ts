// 디브리핑(귀환 결과) 화면: 런 결과(MissionReport)와 작전 전·후 명단을 묶어 "우리 분대가 겪고 돌아온 일"을 그림 한 장과 대원별 기록으로 보인다.
// 머리의 장면 띠(debriefScene.ts)에 출격한 대원이 돌아온 모습으로 서고, 그 아래에 대원 줄, 오른쪽에 분대의 성장(누적 레벨)과 전리품이 온다.
// buildDebrief 는 순수 함수(테스트 대상), renderDebrief 는 "보기 → DOM" 순수 렌더, DebriefScreen 은 표시·키 입력만 맡는다.
import { PANIC } from '../../content/strategy';
import './debrief.css';
import { BALANCE } from '../../content/balance';
import { abilityName, cellRules } from '../../content/cellText';
import { MECH_NAME } from '../../content/mech';
import { recordMarks, type EnhancedMarks } from '../enhanced/marks';
import { armorTierOf, type ArmorTier } from '../soldier/armorLook';
import { audio } from '../../audio';
import { CLASS_NAMES, MISSION_KIND_NAMES, RANK_NAMES, itemName } from '../../content/content';
import { lootKindOf } from '../../content/visuals';
import { lootIcon } from '../lootView';
import { activeSpriteBank } from '../sprites';
import type {
  ClassId,
  MaterialId,
  MissionOffer,
  MissionReport,
  RankIndex,
  ResourceBag,
  SoldierRecord,
  SoldierRunOutcome,
  SoldierRunResult,
  WeaponTier,
} from '../../squad/contract';
import { button, classBadge, el, rankBadge, type BaseRenderOptions } from './view';
import { fatigueStage } from '../../content/fatigue';
import { findSquadEmblem, type SquadEmblemId } from '../../content/squads';
import { findSquadSpecialty, type SquadSpecialtyId } from '../../content/squadSpecialties';
import { SQUAD_LEVELS, SQUAD_LEVEL_MAX, SQUAD_POINTS, squadLevelProgress, squadPerks, type SquadLevelDef } from '../../content/squadLevels';
import { COMMAND_ORDERS, findCommandOrder, type CommandOrderId } from '../../content/commandOrders';
import { recordRole } from '../../content/roles';
import { TACTICS } from '../../content/survivorShift';
import type { SquadGrowth } from '../../meta/squads';
import { fatigueTag } from './viewParts';
import { RANK_XP, findAbility, isOfficerRank } from '../../content/classes';
import { pendingAbilityRanks } from '../../meta/promotion';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { tacticIcon } from '../shift/tacticArt';
import { squadEmblem } from '../squads/emblem';
import { sceneCanvas } from '../stage/player';
import { visualSettings } from '../visualSettings';
import { ORIGIN_NAMES } from '../command/model';
import { debriefScene } from './debriefScene';

/** 병과 선택 대기 (메타 classChoicePending 과 같은 판정: 신병·이등병·일병 경험치 도달) */
function classChoiceWaiting(s: SoldierRecord): boolean {
  return s.classId === 'rookie' && s.rank === 0 && s.xp >= RANK_XP[1];
}

/** 이번 작전에서 가장 눈에 띈 한 가지. 대원마다 하나까지, 한 가지는 한 명에게만 준다 */
export type DebriefHighlight = 'kills' | 'aim' | 'untouched' | 'anchor' | 'stoodUp';

export interface DebriefSoldierView {
  id: string;
  name: string;
  nickname?: string;
  classId: ClassId;
  tier: WeaponTier;
  rank: RankIndex;
  /** 방어구 겉모습 단계 (결정 57, 초상이 병영·HUD 와 같게) */
  armor?: ArmorTier;
  /** 강화 표시 (초상) */
  marks?: EnhancedMarks;
  outcome: SoldierRunOutcome;
  /** 부상이면 회복까지 남은 작전 수 */
  woundMissions: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  /** 명중률 0~1, 사격이 없으면 null */
  accuracy: number | null;
  downedCount: number;
  /** 기갑병이면 슈트를 지켰는가 (잃었으면 false). 기갑병이 아니면 없다 */
  suitKept?: boolean;
  damageTaken: number;
  /** 체력 칸 규칙으로 싸운 작전이면 true: damageTaken 이 잃은 칸 수다 */
  cells?: boolean;
  /** 다친 까닭 (체력 칸 규칙). 부상이 아니면 없다 */
  woundCause?: string;
  /** 작전 뒤 피로 (결정 80) */
  fatigue?: number;
  /** 이번 작전으로 얻은 경험치 (작전 후 명단이 있을 때) */
  xpGained: number | null;
  /** 진급했으면 새 계급 */
  promotedTo: RankIndex | null;
  /** 첫 진급으로 병과가 배정됐으면 새 병과 */
  newClass: ClassId | null;
  /** 이번 진급으로 자동으로 얻은 고정 능력 이름 (소령 최종 능력 등, 여러 개일 수 있다 — 결정 45) */
  grantedAbilities?: string[];
  /** grantedAbilities 와 같은 순서의 능력 ID (아이콘) */
  grantedAbilityIds?: string[];
  /** 이번 작전으로 병과 선택 대기가 됐다 (결정 37: 신병이 일병 경험치를 채움, 병영에서 고른다) */
  classChoiceReady?: boolean;
  /** 작전 뒤 고를 능력이 남았다 (결정 54: 귀환 결과에서 바로 스킬 트리로) */
  abilityChoiceReady?: boolean;
  /** 이번 작전으로 오른 감응 단계 (강화 병사 09 6절, 능력은 병영의 강화 창에서 고른다) */
  psiLevelUp?: number;
  /** 이번 작전으로 처음 장교가 됐다: 이제 내리는 지휘 명령 (18 문서 4.2절) */
  officerOrder?: CommandOrderId;
  /** 이번 작전에서 가장 눈에 띈 한 가지 */
  highlight?: DebriefHighlight;
  /** 출격 당시 기록 (장면 띠의 전신 그림). 손으로 만든 보기에는 없을 수 있다 */
  record?: SoldierRecord;
}

export interface DebriefView {
  missionTitle: string;
  missionKind: string;
  region: string;
  outcome: MissionReport['outcome'];
  timeSec: number;
  /** 회수 전리품 (결정 27): 대원이 확보한 것 / 성공 시 회수반이 수거한 현장 잔여분 */
  loot: { secured: [string, number][]; recovered: [string, number][]; reward?: [string, number][] };
  soldiers: DebriefSoldierView[];
  /** 출격한 분대의 누적 기록과 이번 혜택 (결정 80). 예비 인원만 나갔으면 없다 */
  squad?: {
    name: string;
    sorties: number;
    successes: number;
    kills: number;
    benefit: boolean;
    emblem: SquadEmblemId;
    specialty: SquadSpecialtyId;
    mixed: boolean;
    /** 이번 작전으로 늘어난 누적 점수 (18 문서 3절). 늘지 않았으면 없다 */
    growth?: SquadGrowth;
    /** 작전 뒤의 누적 점수. 점수가 늘지 않은 작전에도 레벨 막대를 그리려고 둔다 */
    points?: number;
  };
  /** 이번 작전에서 이른 분대 레벨 (전투 중에만 오르는 레벨, 누적 점수의 바탕). 분대 레벨이 없는 작전이면 없다 */
  squadLevel?: number;
  /** 성공하지 못한 까닭. 스스로 철수했으면 없다 */
  failure?: MissionReport['failure'];
  /** 일반 구조 작전: 현장 인원과 수송기에 탄 사람 (결정 50) */
  /** lost = 쓰러져 죽은 시민, shaken = 너무 많이 잃어 그 지역의 공포가 올랐다 */
  rescue?: { total: number; saved: number; lost: number; shaken: boolean };
  /**
   * 회수 작전에서 모은 조각: 모은 수 / 수송기를 부르는 데 필요한 수 / 현장의 전체 수.
   * scattered = 공중 폭파로 흩어진 잔해 지대 (다 모으지 않아도 되고, 더 모으면 합금이 는다)
   */
  pieces?: { found: number; need: number; total: number; scattered: boolean };
  /** 분대 합계 */
  totals: { kills: number; accuracy: number | null; kia: number; wounded: number; promoted: number };
}

/**
 * 결과 보고 + 출격 전 명단 (+ 메타 반영 후 명단) → 디브리핑 보기.
 * after 가 없으면 경험치·진급은 비워 둔다. 전사자는 after 에 없어도 된다(추모 명단으로 옮겨짐).
 */
/** 전리품 나눔: secured = 대원이 주워 확보한 것, recovered = 성공 시 회수반이 수거한 현장 잔여분 */
export interface DebriefLootSplit {
  secured: ResourceBag;
  recovered?: ResourceBag;
  /** 성공하면 받는 작전 보상 (회수 작전의 합금과 부품 등). 현장에서 주운 것이 아니라 따로 적는다 */
  reward?: ResourceBag;
}

function bagEntries(bag: ResourceBag | undefined): [string, number][] {
  return Object.entries(bag ?? {}).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0);
}

/** 다친 까닭 (simulation/healthCells.ts cellWoundMissions 와 같은 순서: 쓰러짐이 먼저) */
export function woundCause(r: Pick<SoldierRunResult, 'downedCount'>): string {
  if (r.downedCount > 0) return r.downedCount > 1 ? `${r.downedCount}번 쓰러졌다` : '쓰러졌다';
  return `마지막 ${BALANCE.hpCells.wound.hurtAt}칸까지 몰렸다`;
}

/** 명중률로 눈에 띄려면 적어도 이만큼은 쏴야 한다 [잠정] */
const AIM_MIN_SHOTS = 30;

type HighlightInput = Pick<DebriefSoldierView, 'id' | 'outcome' | 'kills' | 'shotsFired' | 'accuracy' | 'downedCount' | 'damageTaken'>;

/**
 * 대원마다 가장 눈에 띈 한 가지를 고른다 (혼자 나간 작전에는 견줄 사람이 없어 주지 않는다).
 * 순서: 가장 많이 처치 → 가장 잘 맞힘 → 한 번도 안 맞음 → 가장 많이 맞고도 걸어서 돌아옴 → 쓰러졌다 일어섬. 같으면 앞자리 대원이다.
 */
export function pickHighlights(soldiers: readonly HighlightInput[]): Map<string, DebriefHighlight> {
  const out = new Map<string, DebriefHighlight>();
  if (soldiers.length < 2) return out;
  const free = (s: HighlightInput): boolean => !out.has(s.id);
  const best = (list: readonly HighlightInput[], score: (s: HighlightInput) => number): HighlightInput | undefined =>
    list.reduce<HighlightInput | undefined>((top, s) => (!top || score(s) > score(top) ? s : top), undefined);
  const give = (s: HighlightInput | undefined, h: DebriefHighlight): void => {
    if (s) out.set(s.id, h);
  };
  give(best(soldiers.filter((s) => s.kills > 0), (s) => s.kills), 'kills');
  give(best(soldiers.filter((s) => free(s) && s.shotsFired >= AIM_MIN_SHOTS && s.accuracy !== null), (s) => s.accuracy ?? 0), 'aim');
  // 모두가 안 맞은 작전이면 "한 번도 안 맞음"은 눈에 띄는 일이 아니다
  if (soldiers.some((s) => s.damageTaken > 0)) {
    give(best(soldiers.filter((s) => free(s) && s.outcome === 'ok' && s.damageTaken === 0 && s.downedCount === 0 && s.kills > 0), (s) => s.kills), 'untouched');
  }
  give(best(soldiers.filter((s) => free(s) && s.outcome === 'ok' && s.damageTaken > 0 && s.downedCount === 0), (s) => s.damageTaken), 'anchor');
  give(best(soldiers.filter((s) => free(s) && s.outcome !== 'kia' && s.downedCount > 0), (s) => s.downedCount), 'stoodUp');
  return out;
}

export function buildDebrief(
  report: MissionReport,
  mission: Pick<MissionOffer, 'title' | 'kind' | 'region' | 'origin'>,
  before: readonly SoldierRecord[],
  after?: readonly SoldierRecord[],
  lootSplit?: DebriefLootSplit,
): DebriefView {
  const beforeById = new Map(before.map((s) => [s.id, s]));
  const afterById = new Map((after ?? []).map((s) => [s.id, s]));
  // 칸 규칙의 보고에는 쉬는 작전 수가 들어 있다. 전멸하면 그 값이 없으므로 지금 규칙을 본다
  const cells = cellRules() || report.soldiers.some((r) => r.woundMissions !== undefined);
  const soldiers: DebriefSoldierView[] = [];
  for (const r of report.soldiers) {
    const b = beforeById.get(r.id);
    if (!b) continue;
    const a = r.outcome === 'kia' ? undefined : afterById.get(r.id);
    const promoted = a && a.rank > b.rank ? a.rank : null;
    // 능력 선택은 기지에서만 하므로 작전 전후 차이는 진급으로 자동 얻은 고정 능력이다
    const granted = a ? a.abilities.filter((id) => !b.abilities.includes(id)) : [];
    const role = a && isOfficerRank(a.rank) && !isOfficerRank(b.rank) ? recordRole(a) : null;
    soldiers.push({
      id: r.id,
      name: b.name,
      nickname: a?.nickname ?? b.nickname,
      // 출격 당시 병과로 표시하고, 첫 진급 병과 배정은 newClass 로 따로 알린다
      classId: b.classId,
      tier: b.loadout.weaponTier,
      rank: b.rank,
      armor: armorTierOf(b.loadout.armor),
      marks: recordMarks(b.enhance),
      outcome: r.outcome,
      woundMissions: a?.woundMissions ?? 0,
      kills: r.kills,
      shotsFired: r.shotsFired,
      shotsHit: r.shotsHit,
      accuracy: r.shotsFired > 0 ? r.shotsHit / r.shotsFired : null,
      downedCount: r.downedCount,
      ...(b.enhance?.mech ? { suitKept: !r.suitLost } : {}),
      damageTaken: r.damageTaken,
      ...(cells ? { cells } : {}),
      ...(cells && r.outcome === 'wounded' ? { woundCause: woundCause(r) } : {}),
      ...(a?.fatigue ? { fatigue: a.fatigue } : {}),
      xpGained: a ? Math.max(0, a.xp - b.xp) : null,
      promotedTo: promoted,
      newClass: a && a.classId !== b.classId ? a.classId : null,
      grantedAbilities: granted.map(abilityName),
      grantedAbilityIds: granted,
      classChoiceReady: !!a && classChoiceWaiting(a) && !classChoiceWaiting(b),
      abilityChoiceReady: !!a && pendingAbilityRanks(a).length > 0,
      ...((a?.enhance?.psi?.level ?? 0) > (b.enhance?.psi?.level ?? 0) ? { psiLevelUp: a!.enhance!.psi!.level } : {}),
      ...(role ? { officerOrder: COMMAND_ORDERS[role].id } : {}),
      record: b,
    });
  }
  const marks = pickHighlights(soldiers);
  for (const s of soldiers) {
    const h = marks.get(s.id);
    if (h) s.highlight = h;
  }
  const fired = soldiers.reduce((n, s) => n + s.shotsFired, 0);
  const hit = soldiers.reduce((n, s) => n + s.shotsHit, 0);
  return {
    missionTitle: mission.title,
    // 격추로 생긴 작전은 어디서 온 것인지가 종류보다 먼저다 (지구본의 핀·브리핑 머리와 같은 이름)
    missionKind: mission.origin === 'crash' || mission.origin === 'debris' || mission.origin === 'grounded' ? ORIGIN_NAMES[mission.origin] : MISSION_KIND_NAMES[mission.kind],
    region: mission.region,
    outcome: report.outcome,
    timeSec: report.timeSec,
    loot: lootSplit
      ? {
          secured: report.outcome === 'failed' ? [] : bagEntries(lootSplit.secured),
          recovered: report.outcome === 'success' ? bagEntries(lootSplit.recovered) : [],
          ...(report.outcome === 'success' && bagEntries(lootSplit.reward).length > 0 ? { reward: bagEntries(lootSplit.reward) } : {}),
        }
      : {
          // 나눔 정보가 없으면 보고서의 재료 전부를 확보분으로 본다
          secured: [...(Object.entries(report.materialsGained) as [MaterialId, number][]), ...bagEntries(report.loot?.items)].filter(
            ([, n]) => n > 0,
          ),
          recovered: [],
        },
    soldiers,
    ...(report.squadLevel !== undefined ? { squadLevel: report.squadLevel } : {}),
    ...(report.failure ? { failure: report.failure } : {}),
    ...(report.rescue ? { rescue: { total: report.rescue.total, saved: report.outcome === 'failed' ? 0 : report.rescue.boarded.length, lost: report.rescue.lost, shaken: mission.origin === 'rescue' && report.rescue.lost >= PANIC.civiliansLostAt } } : {}),
    totals: {
      kills: soldiers.reduce((n, s) => n + s.kills, 0),
      accuracy: fired > 0 ? hit / fired : null,
      kia: soldiers.filter((s) => s.outcome === 'kia').length,
      wounded: soldiers.filter((s) => s.outcome === 'wounded').length,
      promoted: soldiers.filter((s) => s.promotedTo !== null).length,
    },
  };
}

const OUTCOME_TITLES: Record<MissionReport['outcome'], string> = {
  success: '작전 성공',
  aborted: '작전 철수',
  failed: '작전 실패',
};

const OUTCOME_SUBS: Record<MissionReport['outcome'], string> = {
  success: '목표 달성 후 분대 탈출 완료',
  aborted: '목표 달성 전 철수 — 보상 없음',
  failed: '분대 전멸 — 현장 연락 두절',
};

const FAILURE_SUBS: Record<NonNullable<MissionReport['failure']>, string> = {
  wiped: '분대 전멸 — 현장 연락 두절',
  missed_ship: '수송기에 아무도 타지 못했다',
  timeout: '제한 시간 안에 목표를 이루지 못했다',
};

/** 결과 도장 아래의 까닭 한 줄 */
export function outcomeSub(view: Pick<DebriefView, 'outcome' | 'failure'>): string {
  return view.failure ? FAILURE_SUBS[view.failure] : OUTCOME_SUBS[view.outcome];
}

export function formatAccuracy(a: number | null): string {
  return a === null ? '—' : `${Math.round(a * 100)}%`;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 이번 점수가 어떻게 나왔는가 (content/squadLevels.ts sortiePoints 와 같은 셈) */
export interface GrowthParts {
  /** 점수가 된 분대 레벨 (상한까지). 분대 레벨을 모르면 null */
  battle: number | null;
  /** 성공 점수 */
  success: number;
  /** 절반이 된 까닭 */
  halved: ('failed' | 'mixed')[];
  gained: number;
}

export function growthParts(view: Pick<DebriefView, 'outcome' | 'squadLevel' | 'squad'>): GrowthParts | null {
  const q = view.squad;
  if (!q?.growth) return null;
  return {
    battle: view.squadLevel === undefined ? null : Math.min(SQUAD_POINTS.battleMax, Math.max(0, Math.floor(view.squadLevel))),
    success: view.outcome === 'success' ? SQUAD_POINTS.success : 0,
    halved: [...(view.outcome === 'failed' ? (['failed'] as const) : []), ...(q.mixed ? (['mixed'] as const) : [])],
    gained: q.growth.gained,
  };
}

/** 점수가 늘지 않은 까닭 한 줄 */
function noGrowthText(view: DebriefView): string {
  if (view.squadLevel === undefined) return '분대 레벨이 없는 작전이라 누적 점수가 쌓이지 않았다';
  return '이번 작전에서는 누적 점수가 쌓이지 않았다';
}

// ─── 그림 조각 ───────────────────────────────────────────

/** 12×12 능력 아이콘을 두 배로 보인다. 모르는 아이콘이면 빈 칸 */
function pixIcon(id: string, cls = ''): HTMLElement {
  const wrap = el('span', `db-icon${cls ? ` ${cls}` : ''}`, undefined, { 'aria-hidden': 'true' });
  const c = abilityIconCanvas(id);
  if (c) wrap.append(c);
  return wrap;
}

const HIGHLIGHTS: Record<DebriefHighlight, { icon: string; text: string }> = {
  kills: { icon: 'crosshair', text: '최다 처치' },
  aim: { icon: 'scope', text: '명사수' },
  untouched: { icon: 'dodge', text: '무피해' },
  anchor: { icon: 'plate', text: '끝까지 버팀' },
  stoodUp: { icon: 'heart', text: '다시 일어섬' },
};

/** 결과 도장: 초록 복귀 · 노랑 부상 · 빨강 전사. 색과 함께 글과 기호가 다르다 */
function fateStamp(s: DebriefSoldierView): HTMLElement {
  if (s.outcome === 'kia') return el('span', 'chip debrief-kia', '✕ 전사');
  if (s.outcome === 'wounded') return el('span', 'chip debrief-wounded', s.woundMissions > 0 ? `✚ 부상 · ${s.woundMissions}작전` : '✚ 부상');
  return el('span', 'chip extract', '✓ 복귀');
}

/** 새 계급장: 계급 표식을 크게 그리고 이름을 노란 표시로 붙인다 */
function promotionMark(to: RankIndex): HTMLElement {
  const box = el('span', 'debrief-rankup');
  box.append(rankBadge(to), el('span', 'chip goal', `진급 → ${RANK_NAMES[to]}`));
  return box;
}

/** 처음 장교가 된 대원: 이제 내리는 지휘 명령과 그 장면 */
function officerPanel(s: DebriefSoldierView, row: HTMLElement): HTMLElement | null {
  const order = findCommandOrder(s.officerOrder);
  if (!order) return null;
  const box = el('div', 'debrief-officer');
  const text = el('div', 'debrief-officer-text');
  const head = el('strong');
  head.append(el('span', 'db-chevrons', undefined, { 'aria-hidden': 'true' }), el('span', undefined, `이제 지휘 명령을 내린다 — ${order.name}`));
  text.append(head, el('span', undefined, `${order.when}: ${order.text}`));
  box.append(sceneCanvas(order.id, row, { small: true }), text);
  return box;
}

function soldierRow(s: DebriefSoldierView, opts: BaseRenderOptions, onSkillTree?: (soldierId: string) => void): HTMLElement {
  // 생사가 먼저 보이게 (결정 52): 줄 왼쪽 띠 색 = 귀환 초록 · 부상 노랑 · 전사 빨강
  const row = el('div', `debrief-row fate-${s.outcome}${s.outcome === 'kia' ? ' kia' : ''}`, undefined, { 'data-soldier': s.id });
  const who = el('div', 'debrief-who');
  const portrait = opts.portrait?.(s.classId, s.tier, { id: s.id, rank: s.rank, armor: s.armor, marks: s.marks, tired: s.outcome !== 'kia' && fatigueStage(s.fatigue).id !== 'fresh', condition: s.outcome === 'kia' ? 'dead' : s.outcome === 'wounded' ? 'wounded' : 'fit' });
  if (portrait) who.append(portrait);
  const names = el('div', 'debrief-names');
  const job = el('span', 'debrief-job');
  // 기갑·감응 병과표는 이름까지 말하므로 계급만 적는다 (넓은 병과표가 생사 도장을 덮지 않게)
  const e = s.record?.enhance;
  const named = e?.mech || e?.psi?.gifted;
  const title = s.suitKept === undefined ? CLASS_NAMES[s.classId] : MECH_NAME;
  job.append(classBadge(s.classId, e), el('span', undefined, named ? RANK_NAMES[s.rank] : `${title} · ${RANK_NAMES[s.rank]}`));
  names.append(el('strong', undefined, s.nickname ? `${s.name} 「${s.nickname}」` : s.name), job);
  // 눈에 띈 한 가지: 이름 아래의 작은 훈장
  if (s.highlight) {
    const h = HIGHLIGHTS[s.highlight];
    const medal = el('span', 'debrief-medal');
    medal.append(pixIcon(h.icon), el('span', undefined, h.text));
    names.append(medal);
  }
  who.append(names);
  row.append(who);

  const fate = el('div', 'debrief-fate');
  fate.append(fateStamp(s));
  if (s.woundCause) fate.append(el('span', 'debrief-cause', `부상 까닭: ${s.woundCause}`));
  if (s.outcome === 'kia') fate.append(el('span', 'debrief-cause', '추모 명단에 기록됨'));
  row.append(fate);

  const stat = (k: string, v: string, cls = '', sub?: string): HTMLElement => {
    const c = el('div', `debrief-stat${cls ? ` ${cls}` : ''}`);
    c.append(el('span', 'debrief-k', k), el('strong', undefined, v));
    if (sub) c.append(el('span', 'debrief-sub', sub));
    return c;
  };
  row.append(
    stat('처치', String(s.kills), `kills${s.highlight === 'kills' ? ' top' : ''}`),
    stat('명중률', formatAccuracy(s.accuracy), `accuracy${s.highlight === 'aim' ? ' top' : ''}`, `${s.shotsHit}/${s.shotsFired}발`),
    stat('쓰러짐', String(s.downedCount), s.downedCount > 0 ? 'warn' : 'zero'),
    s.cells ? stat('잃은 칸', `${s.damageTaken}칸`, `lost-cells${s.damageTaken > 0 ? '' : ' zero'}`) : stat('피해', String(Math.round(s.damageTaken)), s.damageTaken > 0 ? '' : 'zero'),
  );

  const promo = el('div', 'debrief-promo');
  if (s.promotedTo !== null) {
    promo.append(promotionMark(s.promotedTo));
    if (s.newClass) promo.append(el('span', 'chip', `병과 배정: ${CLASS_NAMES[s.newClass]}`));
    (s.grantedAbilities ?? []).forEach((name, i) => {
      const chip = el('span', 'chip ability-granted');
      const icon = findAbility(s.grantedAbilityIds?.[i] ?? '')?.icon;
      if (icon) chip.append(pixIcon(icon, 'small'));
      chip.append(el('span', undefined, `능력 획득: ${name}`));
      promo.append(chip);
    });
  } else if (s.xpGained !== null && s.outcome !== 'kia') {
    promo.append(el('span', 'debrief-xp', `경험치 +${s.xpGained}`));
    if (s.classChoiceReady) promo.append(el('span', 'chip goal class-ready', '병과 선택 대기 — 병영에서'));
  }
  if (s.suitKept === false && s.outcome !== 'kia') promo.append(el('span', 'chip debrief-wounded', '슈트를 잃었다 — 정비소에서 다시 만든다'));
  if (s.psiLevelUp) promo.append(el('span', 'chip goal psi-level-up', `감응 ${s.psiLevelUp}단계 — 병영에서 고른다`, { title: '감응 능력은 병영의 강화 창에서 고른다' }));
  if (fatigueStage(s.fatigue).id !== 'fresh') promo.append(fatigueTag(s)!);
  // 고를 능력이 남은 대원은 귀환 결과에서 바로 스킬 트리로 간다 (결정 54)
  if (s.abilityChoiceReady && onSkillTree) {
    const b = button('능력 고르기', () => onSkillTree(s.id), 'ui-btn debrief-skilltree');
    b.title = '스킬 트리에서 새 능력을 고른다';
    b.prepend(el('span', 'db-dot', undefined, { 'aria-hidden': 'true' }));
    promo.append(b);
  }
  row.append(promo);
  const officer = officerPanel(s, row);
  if (officer) row.append(officer);
  return row;
}

/** 회수반이 가지 못한 까닭 (성공이면 회수반 줄이 대신 나온다) */
const LOOT_NOTES: Record<Exclude<MissionReport['outcome'], 'success'>, string> = {
  aborted: '철수 — 현장에 남은 전리품은 포기했다',
  failed: '전리품을 회수하지 못했다',
};

/** 전리품 한 칸: 그림과 개수. 이름은 가리키면 나오고 보조 기술에는 그대로 읽힌다 */
function lootChip(key: string, n: number): HTMLElement {
  const name = itemName(key);
  const chip = el('span', 'debrief-loot-chip', undefined, { 'data-loot': key, title: `${name} +${n}` });
  const kind = lootKindOf(key);
  if (kind) chip.append(lootIcon(activeSpriteBank(), kind));
  chip.append(el('span', kind ? 'debrief-loot-name has-icon' : 'debrief-loot-name', name), el('strong', 'ui-num', `+${n}`));
  return chip;
}

/** 회수 전리품: 확보(대원 수거) 줄 + 회수반 수거 줄 + 결과별 안내 */
function lootSection(view: DebriefView): HTMLElement {
  const sec = el('section', 'debrief-loot', undefined, { 'aria-label': '전리품' });
  const row = (label: string, entries: [string, number][], cls: string): void => {
    const r = el('div', `debrief-loot-row ${cls}`);
    r.append(el('span', 'debrief-k', label));
    const list = el('div', 'debrief-loot-list');
    if (entries.length === 0) list.append(el('span', 'debrief-none', '없음'));
    for (const [k, n] of entries) list.append(lootChip(k, n));
    r.append(list);
    sec.append(r);
  };
  row('전리품 · 대원이 확보', view.loot.secured, 'secured');
  if (view.outcome === 'success') row('전리품 · 회수반이 현장에서 수거', view.loot.recovered, 'recovered');
  else sec.append(el('p', 'debrief-loot-note', LOOT_NOTES[view.outcome]));
  // 작전 보상: 회수 작전의 합금처럼 성공하면 받는 몫. 전에는 어디에도 보이지 않았다
  if (view.outcome === 'success' && view.loot.reward?.length) row('작전 보상 · 성공해서 받음', view.loot.reward, 'reward');
  return sec;
}

/** 누적 레벨의 혜택 그림: 고유 스킬은 장면, 전술 혜택은 그 전술 아이콘, 나머지는 뜻이 가까운 아이콘 */
function perkArt(def: SquadLevelDef, specialty: SquadSpecialtyId, emblem: SquadEmblemId, host: HTMLElement): { art: HTMLElement; title: string; text: string; tag?: string } {
  const spec = findSquadSpecialty(specialty);
  const before = squadPerks(def.level - 1);
  const now = squadPerks(def.level);
  if (spec && now.skillRank !== before.skillRank) {
    return { art: sceneCanvas(`squad_${spec.id}`, host, { autoplay: true }), tag: def.name, title: spec.skill.name, text: spec.skill.ranks[now.skillRank - 1] };
  }
  const icon = (c: HTMLElement): HTMLElement => {
    const wrap = el('span', 'db-icon big', undefined, { 'aria-hidden': 'true' });
    wrap.append(c);
    return wrap;
  };
  if (spec && now.startRank !== before.startRank) {
    return { art: icon(tacticIcon(spec.tactic)), title: `${def.name} — ${TACTICS[spec.tactic].name}`, text: def.text };
  }
  if (spec && now.partnerFirst !== before.partnerFirst) {
    return { art: icon(tacticIcon(spec.partner)), title: `${def.name} — ${TACTICS[spec.partner].name}`, text: def.text };
  }
  if (now.elite) return { art: icon(squadEmblem(emblem)), title: def.name, text: def.text };
  return { art: pixIcon(now.rerolls !== before.rerolls ? 'reload' : 'steady', 'big'), title: def.name, text: def.text };
}

/** 분대의 성장: 표식, 이름, 누적 레벨 막대가 이번 점수만큼 차오르고, 레벨이 오르면 새 혜택을 크게 보인다 */
function squadSection(view: DebriefView): HTMLElement | null {
  const q = view.squad;
  if (!q) return null;
  const sec = el('section', 'debrief-growth');
  const color = findSquadEmblem(q.emblem)?.color;
  if (color) sec.style.setProperty('--sq', color);
  const spec = findSquadSpecialty(q.specialty);

  const head = el('div', 'debrief-growth-head');
  const line = el('p', 'debrief-squad');
  line.append(
    el('strong', undefined, q.name),
    el('span', 'debrief-squad-record', `${q.sorties}번째 출격 · 성공 ${q.successes}회 · 처치 ${q.kills.toLocaleString('en-US')}`),
    el('span', q.benefit ? 'debrief-squad-benefit on' : 'debrief-squad-benefit', q.benefit ? '✓ 분대 혜택을 받았다' : '분대 혜택 없이 출격했다'),
  );
  head.append(squadEmblem(q.emblem), line);
  if (spec) head.append(el('span', 'ui-tag debrief-specialty', spec.name, { title: `분대 특기: ${spec.name} — ${spec.line}` }));
  sec.append(head);

  const g = q.growth;
  const points = g?.pointsAfter ?? q.points;
  if (points === undefined) return sec;
  const p = squadLevelProgress(points);
  const up = !!g && g.levelAfter > g.levelBefore;
  if (up) sec.classList.add('level-up');

  // 레벨 숫자와 막대: 전부터 있던 점수는 흐리게, 이번에 얻은 점수는 분대 색으로 차오른다
  const level = el('div', 'debrief-level');
  const num = el('div', 'debrief-level-num');
  const digits = el('span', 'debrief-level-digits');
  if (up && g) digits.append(el('s', undefined, String(g.levelBefore)), el('span', 'db-arrow', '▸', { 'aria-hidden': 'true' }));
  digits.append(el('strong', 'ui-num', String(p.level)));
  num.append(el('span', 'debrief-k', '누적 레벨'), digits);
  const bar = el('div', 'debrief-level-bar', undefined, { role: 'img', 'aria-label': p.to === null ? `누적 레벨 ${p.level} (최고)` : `누적 레벨 ${p.level}, 다음 레벨까지 ${p.to - points}점` });
  const span = p.to === null ? 1 : p.to - p.from;
  const start = p.to === null ? 1 : Math.max(0, (g ? g.pointsBefore : points) - p.from) / span;
  const old = el('i', 'old');
  old.style.width = `${start * 100}%`;
  const gain = el('i', 'gain');
  gain.style.left = `${start * 100}%`;
  gain.style.width = `${Math.max(0, p.frac - start) * 100}%`;
  bar.append(old, gain);
  const count = el('span', 'debrief-level-count ui-num', p.to === null ? `${points}점 · 최고 레벨` : `${points} / ${p.to}점`);
  level.append(num, bar, count);
  sec.append(level);

  // 레벨 길: 지나온 칸은 채우고 이번에 오른 칸은 빛난다
  const road = el('div', 'debrief-road', undefined, { 'aria-hidden': 'true' });
  for (const l of SQUAD_LEVELS) {
    const cls = l.level < p.level ? 'done' : l.level === p.level ? (up ? 'now new' : 'now') : '';
    road.append(el('i', cls, String(l.level), { title: `누적 레벨 ${l.level}: ${l.name}` }));
  }
  sec.append(road);

  // 이번 점수의 내역
  const parts = growthParts(view);
  const sum = el('p', 'debrief-gain');
  if (parts) {
    sum.append(el('strong', 'ui-num', `+${parts.gained}점`));
    const terms: string[] = [];
    if (parts.battle !== null) terms.push(`분대 레벨 ${parts.battle}`);
    if (parts.success > 0) terms.push(`성공 ${parts.success}`);
    if (terms.length > 0) sum.append(el('span', undefined, terms.join(' + ')));
    if (parts.halved.includes('failed')) sum.append(el('span', 'debrief-half', '½ 작전 실패로 절반'));
    if (parts.halved.includes('mixed')) sum.append(el('span', 'debrief-half', '½ 다른 대원이 섞여 절반'));
  } else {
    sum.classList.add('none');
    sum.append(el('span', undefined, noGrowthText(view)));
  }
  sec.append(sum);

  // 새로 열린 혜택(크게) 또는 다음 혜택(작게)
  if (up && g) {
    for (const def of SQUAD_LEVELS.filter((l) => l.level > g.levelBefore && l.level <= g.levelAfter)) {
      const box = el('div', 'debrief-unlock');
      const perk = perkArt(def, q.specialty, q.emblem, box);
      const text = el('div', 'debrief-unlock-text');
      text.append(el('span', 'debrief-unlock-tag', `레벨 ${def.level} · ${perk.tag ?? '새 혜택'}`), el('strong', undefined, perk.title), el('span', undefined, perk.text));
      box.append(perk.art, text);
      sec.append(box);
    }
  } else if (p.next && p.to !== null && p.level < SQUAD_LEVEL_MAX) {
    sec.append(el('p', 'debrief-next', `다음 — 누적 레벨 ${p.next.level} 「${p.next.name}」까지 ${p.to - points}점`));
  }
  return sec;
}

/**
 * 모은 조각: 조각 하나가 칸 하나다. 필요한 수까지는 노란 칸, 더 모은 것은 초록 칸(합금이 는다), 못 모은 것은 빈 칸.
 * 필요한 수 뒤에 금을 그어 "여기까지면 됐다"를 보인다.
 */
function piecesFact(p: NonNullable<DebriefView['pieces']>): HTMLElement {
  const extra = Math.max(0, p.found - p.need);
  const label = `조각 ${p.found}개를 모았다 (필요 ${p.need}, 현장 ${p.total})${extra > 0 ? ` — 더 모은 ${extra}개만큼 합금이 는다` : ''}`;
  const c = el('span', 'debrief-fact debrief-pieces', undefined, { title: label });
  const pips = el('span', 'db-pips', undefined, { role: 'img', 'aria-label': label });
  for (let i = 0; i < p.total; i++) {
    pips.append(el('i', `${i < p.found ? (i < p.need ? 'got' : 'got extra') : ''}${i === p.need && p.need < p.total ? ' after-need' : ''}`.trim()));
  }
  c.append(el('span', 'debrief-k', p.scattered ? '잔해 조각' : '선체 조각'), pips, el('strong', 'ui-num', `${p.found} / ${p.total}`));
  if (p.need < p.total) c.append(el('span', 'debrief-k', `필요 ${p.need}`));
  return c;
}

/** 귀환 결과 그리기 옵션. backdrop = 그 작전의 현장 그림 칸 (장면 띠 뒤에 깐다) */
export interface DebriefRenderOptions extends BaseRenderOptions {
  backdrop?: HTMLElement | null;
}

/** 디브리핑 화면 DOM */
export function renderDebrief(view: DebriefView, onContinue: () => void, opts: DebriefRenderOptions = {}, onSkillTree?: (soldierId: string) => void): HTMLElement {
  // 움직임 줄이기면 막대와 도장이 끝난 상태로 보인다
  const root = el('div', `debrief outcome-${view.outcome}${visualSettings().reduceMotion ? ' no-motion' : ''}`);
  const scroll = el('div', 'debrief-scroll');

  // 머리: 장면 띠 위에 작전 이름과 결과 도장, 띠 아래 끝에 한 줄 요약
  const band = debriefScene(
    view.outcome,
    view.soldiers.map((s) => ({ id: s.id, name: s.name, outcome: s.outcome, record: s.record, fatigue: s.fatigue })),
    opts.backdrop,
    // 성공해야 조각이 수송기까지 온다
    view.pieces && view.outcome === 'success' ? { count: view.pieces.found, scattered: view.pieces.scattered } : undefined,
  );
  const head = el('header', 'debrief-head');
  const title = el('div', 'debrief-title');
  title.append(el('span', 'debrief-k', `작전 보고 · ${view.missionKind} · ${view.region}`), el('h2', undefined, view.missionTitle));
  const stamp = el('div', 'debrief-stamp');
  stamp.append(el('strong', undefined, OUTCOME_TITLES[view.outcome]), el('span', undefined, outcomeSub(view)));
  head.append(title, stamp);
  band.append(head);

  // 사람 먼저 (결정 52): 분대 생사 → 진급 → 전투 수치
  const caption = el('div', 'debrief-caption');
  const back = view.soldiers.length - view.totals.kia - view.totals.wounded;
  const fate = el('span', 'debrief-tally');
  fate.append(
    el('span', `fate-ok${back ? '' : ' zero'}`, `✓ 귀환 ${back}`),
    el('span', `fate-wounded${view.totals.wounded ? '' : ' zero'}`, `✚ 부상 ${view.totals.wounded}`),
    el('span', `fate-kia${view.totals.kia ? '' : ' zero'}`, `✕ 전사 ${view.totals.kia}`),
  );
  caption.append(fate);
  const item = (k: string, v: string, cls = ''): void => {
    const c = el('span', `debrief-fact${cls ? ` ${cls}` : ''}`);
    c.append(el('span', 'debrief-k', k), el('strong', 'ui-num', v));
    caption.append(c);
  };
  if (view.rescue) item('구조', `${view.rescue.saved} / ${view.rescue.total}명`);
  if (view.rescue && view.rescue.lost > 0) item('잃은 시민', `${view.rescue.lost}명${view.rescue.shaken ? ` · 지역 공포 +${PANIC.civiliansLost}` : ''}`);
  if (view.pieces) caption.append(piecesFact(view.pieces));
  if (view.totals.promoted > 0) item('진급', `${view.totals.promoted}명`, 'promoted');
  item('작전 시간', formatTime(view.timeSec));
  item('처치', view.totals.kills.toLocaleString('en-US'));
  item('명중률', formatAccuracy(view.totals.accuracy));
  if (view.squadLevel !== undefined) item('분대 레벨', String(view.squadLevel));
  band.append(caption);
  scroll.append(band);

  const body = el('div', 'debrief-body');
  const list = el('div', 'debrief-list');
  const spots = [...band.querySelectorAll<HTMLElement>('[data-figure]')];
  for (const s of view.soldiers) {
    const row = soldierRow(s, opts, onSkillTree);
    // 줄을 가리키면 장면 띠의 그 대원이 밝아진다
    const spot = spots.find((x) => x.dataset.figure === s.id);
    if (spot) {
      row.addEventListener('pointerenter', () => spot.classList.add('on'));
      row.addEventListener('pointerleave', () => spot.classList.remove('on'));
    }
    list.append(row);
  }
  const side = el('aside', 'debrief-side');
  const squad = squadSection(view);
  if (squad) side.append(squad);
  else side.append(el('p', 'debrief-nosquad', '한 분대로 나간 작전이 아니라 분대 기록과 누적 점수는 쌓이지 않았다'));
  side.append(lootSection(view));
  body.append(list, side);
  scroll.append(body);
  root.append(scroll);

  const foot = el('footer', 'debrief-foot');
  const saved = view.rescue?.saved ?? 0;
  foot.append(el('span', 'debrief-key', 'Enter'), button(saved > 0 ? `본부로 복귀 — 구조한 ${saved}명 만나기` : '본부로 복귀', onContinue, 'primary debrief-continue'));
  root.append(foot);
  return root;
}

/** 디브리핑 표시기: Enter 로 복귀. 그리기는 renderDebrief 에 맡긴다 */
export class DebriefScreen {
  private readonly root: HTMLDivElement;
  private onDone: (() => void) | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.finish();
    }
  };

  constructor(
    host: HTMLElement,
    private readonly options: BaseRenderOptions = {},
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen base-screen debrief-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /**
   * onSkillTree: 진급 대원의 "능력 고르기" 버튼 (결정 54). 누르면 디브리핑을 닫고 호출한다.
   * backdrop: 그 작전의 현장 그림 칸 (장면 띠 뒤에 깐다. 없으면 폐허 윤곽)
   */
  show(view: DebriefView, onDone: () => void, onSkillTree?: (soldierId: string) => void, backdrop?: HTMLElement | null): void {
    this.onDone = onDone;
    const tree = onSkillTree
      ? (id: string) => {
          this.onDone = null;
          this.hide();
          onSkillTree(id);
        }
      : undefined;
    this.root.replaceChildren(renderDebrief(view, () => this.finish(), { ...this.options, backdrop }, tree));
    this.root.classList.remove('hidden');
    audio.debrief(view.totals); // 전사 추모·진급음 (src/audio)
    document.addEventListener('keydown', this.onKey);
    this.root.querySelector<HTMLButtonElement>('.debrief-continue')?.focus();
  }

  hide(): void {
    this.root.classList.add('hidden');
    // 장면 띠와 스킬 그림이 가려진 채 돌지 않게 비운다
    this.root.replaceChildren();
    document.removeEventListener('keydown', this.onKey);
  }

  private finish(): void {
    const done = this.onDone;
    this.onDone = null;
    this.hide();
    done?.();
  }
}

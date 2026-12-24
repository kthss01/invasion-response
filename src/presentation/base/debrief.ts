// 디브리핑(작전 보고) 화면: 런 결과(MissionReport)와 작전 전·후 명단을 묶어 대원별 이번 작전 기록을 보여준다.
// 처치 수, 명중률(명중 / 사격), 쓰러진 횟수, 받은 피해, 복귀·부상·전사, 진급(계급 상승·병과 배정).
// buildDebrief 는 순수 함수(테스트 대상), renderDebrief 는 "보기 → DOM" 순수 렌더, DebriefScreen 은 표시·키 입력만 맡는다.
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
import type { SquadEmblemId } from '../../content/squads';
import type { SquadSpecialtyId } from '../../content/squadSpecialties';
import type { SquadGrowth } from '../../meta/squads';
import { fatigueTag } from './viewParts';
import { RANK_XP } from '../../content/classes';
import { pendingAbilityRanks } from '../../meta/promotion';

/** 병과 선택 대기 (메타 classChoicePending 과 같은 판정: 신병·이등병·일병 경험치 도달) */
function classChoiceWaiting(s: SoldierRecord): boolean {
  return s.classId === 'rookie' && s.rank === 0 && s.xp >= RANK_XP[1];
}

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
  /** 이번 작전으로 병과 선택 대기가 됐다 (결정 37: 신병이 일병 경험치를 채움, 병영에서 고른다) */
  classChoiceReady?: boolean;
  /** 작전 뒤 고를 능력이 남았다 (결정 54: 귀환 결과에서 바로 스킬 트리로) */
  abilityChoiceReady?: boolean;
  /** 이번 작전으로 오른 감응 단계 (강화 병사 09 6절, 능력은 병영의 강화 창에서 고른다) */
  psiLevelUp?: number;
}

export interface DebriefView {
  missionTitle: string;
  missionKind: string;
  region: string;
  outcome: MissionReport['outcome'];
  timeSec: number;
  /** 회수 전리품 (결정 27): 대원이 확보한 것 / 성공 시 회수반이 수거한 현장 잔여분 */
  loot: { secured: [string, number][]; recovered: [string, number][] };
  soldiers: DebriefSoldierView[];
  /** 출격한 분대의 누적 기록과 이번 혜택 (결정 80). 예비 인원만 나갔으면 없다 */
  squad?: { name: string; sorties: number; successes: number; kills: number; benefit: boolean; emblem: SquadEmblemId; specialty: SquadSpecialtyId; mixed: boolean; /** 이번 작전으로 늘어난 누적 점수 (18 문서 3절). 늘지 않았으면 없다 */ growth?: SquadGrowth };
  /** 성공하지 못한 까닭. 스스로 철수했으면 없다 */
  failure?: MissionReport['failure'];
  /** 일반 구조 작전: 현장 인원과 수송기에 탄 사람 (결정 50) */
  rescue?: { total: number; saved: number };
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
}

function bagEntries(bag: ResourceBag | undefined): [string, number][] {
  return Object.entries(bag ?? {}).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0);
}

/** 다친 까닭 (simulation/healthCells.ts cellWoundMissions 와 같은 순서: 쓰러짐이 먼저) */
export function woundCause(r: Pick<SoldierRunResult, 'downedCount'>): string {
  if (r.downedCount > 0) return r.downedCount > 1 ? `${r.downedCount}번 쓰러졌다` : '쓰러졌다';
  return `마지막 ${BALANCE.hpCells.wound.hurtAt}칸까지 몰렸다`;
}

export function buildDebrief(
  report: MissionReport,
  mission: Pick<MissionOffer, 'title' | 'kind' | 'region'>,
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
      // 능력 선택은 기지에서만 하므로 작전 전후 차이는 진급으로 자동 얻은 고정 능력이다
      grantedAbilities: a ? a.abilities.filter((id) => !b.abilities.includes(id)).map(abilityName) : [],
      classChoiceReady: !!a && classChoiceWaiting(a) && !classChoiceWaiting(b),
      abilityChoiceReady: !!a && pendingAbilityRanks(a).length > 0,
      ...((a?.enhance?.psi?.level ?? 0) > (b.enhance?.psi?.level ?? 0) ? { psiLevelUp: a!.enhance!.psi!.level } : {}),
    });
  }
  const fired = soldiers.reduce((n, s) => n + s.shotsFired, 0);
  const hit = soldiers.reduce((n, s) => n + s.shotsHit, 0);
  return {
    missionTitle: mission.title,
    missionKind: MISSION_KIND_NAMES[mission.kind],
    region: mission.region,
    outcome: report.outcome,
    timeSec: report.timeSec,
    loot: lootSplit
      ? {
          secured: report.outcome === 'failed' ? [] : bagEntries(lootSplit.secured),
          recovered: report.outcome === 'success' ? bagEntries(lootSplit.recovered) : [],
        }
      : {
          // 나눔 정보가 없으면 보고서의 재료 전부를 확보분으로 본다
          secured: [...(Object.entries(report.materialsGained) as [MaterialId, number][]), ...bagEntries(report.loot?.items)].filter(
            ([, n]) => n > 0,
          ),
          recovered: [],
        },
    soldiers,
    ...(report.failure ? { failure: report.failure } : {}),
    ...(report.rescue ? { rescue: { total: report.rescue.total, saved: report.outcome === 'failed' ? 0 : report.rescue.boarded.length } } : {}),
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

function outcomeTag(s: DebriefSoldierView): HTMLElement {
  if (s.outcome === 'kia') return el('span', 'chip debrief-kia', '전사');
  if (s.outcome === 'wounded') return el('span', 'chip debrief-wounded', s.woundMissions > 0 ? `부상 · ${s.woundMissions}작전` : '부상');
  return el('span', 'chip extract', '복귀');
}

function soldierRow(s: DebriefSoldierView, opts: BaseRenderOptions, onSkillTree?: (soldierId: string) => void): HTMLElement {
  // 생사가 먼저 보이게 (결정 52): 줄 왼쪽 띠 색 = 귀환 초록 · 부상 노랑 · 전사 빨강
  const row = el('div', `debrief-row fate-${s.outcome}${s.outcome === 'kia' ? ' kia' : ''}`, undefined, { 'data-soldier': s.id });
  const who = el('div', 'debrief-who');
  const portrait = opts.portrait?.(s.classId, s.tier, { id: s.id, rank: s.rank, armor: s.armor, marks: s.marks, tired: s.outcome !== 'kia' && fatigueStage(s.fatigue).id !== 'fresh', condition: s.outcome === 'kia' ? 'dead' : s.outcome === 'wounded' ? 'wounded' : 'fit' });
  if (portrait) who.append(portrait);
  const names = el('div');
  names.append(
    el('strong', undefined, s.nickname ? `${s.name} 「${s.nickname}」` : s.name),
    el('span', 'term-label', `${s.suitKept === undefined ? CLASS_NAMES[s.classId] : MECH_NAME} · ${RANK_NAMES[s.rank]}`),
  );
  const badges = el('div', 'debrief-badges');
  badges.append(classBadge(s.classId), rankBadge(s.rank));
  who.append(names, badges);
  row.append(who, outcomeTag(s));
  const stat = (k: string, v: string, cls = ''): HTMLElement => {
    const c = el('div', `debrief-stat${cls ? ` ${cls}` : ''}`);
    c.append(el('span', 'term-label', k), el('strong', undefined, v));
    return c;
  };
  row.append(
    stat('처치', String(s.kills), 'kills'),
    stat('명중률', formatAccuracy(s.accuracy), 'accuracy'),
    stat('사격', `${s.shotsHit}/${s.shotsFired}`),
    stat('쓰러짐', String(s.downedCount), s.downedCount > 0 ? 'warn' : ''),
    s.cells ? stat('잃은 칸', `${s.damageTaken}칸`, 'lost-cells') : stat('피해', String(Math.round(s.damageTaken))),
  );
  const promo = el('div', 'debrief-promo');
  if (s.promotedTo !== null) {
    promo.append(el('span', 'chip goal', `진급 → ${RANK_NAMES[s.promotedTo]}`));
    if (s.newClass) promo.append(el('span', 'chip', `병과 배정: ${CLASS_NAMES[s.newClass]}`));
    for (const name of s.grantedAbilities ?? []) promo.append(el('span', 'chip ability-granted', `능력 획득: ${name}`));
  } else if (s.xpGained !== null && s.outcome !== 'kia') {
    promo.append(el('span', 'term-label', `경험치 +${s.xpGained}`));
    if (s.classChoiceReady) promo.append(el('span', 'chip goal class-ready', '병과 선택 대기 — 병영에서'));
  } else if (s.outcome === 'kia') {
    promo.append(el('span', 'term-label', '추모 명단에 기록됨'));
  }
  if (s.woundCause) promo.prepend(el('span', 'debrief-cause', `부상 까닭: ${s.woundCause}`));
  if (s.suitKept === false && s.outcome !== 'kia') promo.append(el('span', 'chip debrief-wounded', '슈트를 잃었다 — 정비소에서 다시 만든다'));
  if (s.psiLevelUp) promo.append(el('span', 'chip goal psi-level-up', `감응 ${s.psiLevelUp}단계 — 능력 선택은 병영에서`));
  if (fatigueStage(s.fatigue).id !== 'fresh') promo.append(fatigueTag(s)!);
  // 고를 능력이 남은 대원은 귀환 결과에서 바로 스킬 트리로 간다 (결정 54)
  if (s.abilityChoiceReady && onSkillTree) promo.append(button('능력 고르기 — 스킬 트리', () => onSkillTree(s.id), 'ui-btn debrief-skilltree'));
  row.append(promo);
  return row;
}

const LOOT_NOTES: Record<MissionReport['outcome'], string> = {
  success: '작전 성공 — 회수반이 현장에 남은 전리품을 모두 수거했다',
  aborted: '철수 — 현장에 남은 전리품은 포기했다 (확보분만 귀환)',
  failed: '분대 전멸 — 전리품을 회수하지 못했다',
};

function lootChip(key: string, n: number): HTMLElement {
  const chip = el('span', 'chip debrief-loot-chip', undefined, { 'data-loot': key });
  const kind = lootKindOf(key);
  if (kind) chip.append(lootIcon(activeSpriteBank(), kind));
  chip.append(el('span', undefined, `${itemName(key)} +${n}`));
  return chip;
}

/** 회수 전리품: 확보(대원 수거) 줄 + 회수반 수거 줄 + 결과별 안내 */
function lootSection(view: DebriefView): HTMLElement {
  const sec = el('div', 'debrief-loot');
  const row = (label: string, entries: [string, number][], cls: string): void => {
    const r = el('div', `debrief-loot-row ${cls}`);
    r.append(el('span', 'term-label', label));
    if (entries.length === 0) r.append(el('span', 'subtitle', '없음'));
    for (const [k, n] of entries) r.append(lootChip(k, n));
    sec.append(r);
  };
  row('확보 (대원 수거)', view.loot.secured, 'secured');
  if (view.outcome === 'success') row('회수반 수거', view.loot.recovered, 'recovered');
  sec.append(el('p', 'subtitle debrief-loot-note', LOOT_NOTES[view.outcome]));
  return sec;
}

/** 디브리핑 화면 DOM */
export function renderDebrief(view: DebriefView, onContinue: () => void, opts: BaseRenderOptions = {}, onSkillTree?: (soldierId: string) => void): HTMLElement {
  const root = el('div', `debrief outcome-${view.outcome}`);
  const head = el('header', 'debrief-head');
  const title = el('div');
  title.append(
    el('span', 'term-label', `작전 보고 · ${view.missionKind} · ${view.region}`),
    el('h2', undefined, view.missionTitle),
  );
  const stamp = el('div', 'debrief-stamp');
  stamp.append(el('strong', undefined, OUTCOME_TITLES[view.outcome]), el('span', undefined, outcomeSub(view)));
  head.append(title, stamp);
  root.append(head);

  const sum = el('div', 'debrief-summary');
  const item = (k: string, v: string): void => {
    const c = el('div', 'term-box');
    c.append(el('span', 'term-label', k), el('strong', undefined, v));
    sum.append(c);
  };
  // 사람 먼저 (결정 52): 분대 생사 → 진급 → 전투 수치. 대원 목록이 전리품보다 위
  const fate = el('div', 'term-box debrief-fate');
  const back = view.soldiers.length - view.totals.kia - view.totals.wounded;
  const nums = el('strong');
  nums.append(
    el('span', 'fate-ok', `귀환 ${back}`),
    el('span', `fate-wounded${view.totals.wounded ? '' : ' zero'}`, `부상 ${view.totals.wounded}`),
    el('span', `fate-kia${view.totals.kia ? '' : ' zero'}`, `전사 ${view.totals.kia}`),
  );
  fate.append(el('span', 'term-label', `분대 ${view.soldiers.length}명`), nums);
  sum.append(fate);
  if (view.rescue) item('구조', `${view.rescue.saved} / ${view.rescue.total}명`);
  item('진급', `${view.totals.promoted}명`);
  item('분대 처치', String(view.totals.kills));
  item('분대 명중률', formatAccuracy(view.totals.accuracy));
  item('작전 시간', formatTime(view.timeSec));
  root.append(sum);
  if (view.squad) {
    const q = view.squad;
    const line = el('p', 'debrief-squad');
    line.append(el('strong', undefined, q.name), el('span', undefined, `${q.sorties}번째 출격 · 성공 ${q.successes}회 · 누적 처치 ${q.kills}`), el('span', q.benefit ? 'tone-safe' : 'subtitle', q.benefit ? '분대 혜택을 받았다' : '분대 혜택 없이 출격했다'));
    root.append(line);
  }

  const list = el('div', 'debrief-list');
  for (const s of view.soldiers) list.append(soldierRow(s, opts, onSkillTree));
  root.append(list);

  root.append(lootSection(view));

  const foot = el('footer', 'debrief-foot');
  const saved = view.rescue?.saved ?? 0;
  foot.append(button(saved > 0 ? `본부로 복귀 — 구조한 ${saved}명 만나기` : '본부로 복귀', onContinue, 'primary debrief-continue'));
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

  /** onSkillTree: 진급 대원의 "스킬 트리" 버튼 (결정 54). 누르면 디브리핑을 닫고 호출한다 */
  show(view: DebriefView, onDone: () => void, onSkillTree?: (soldierId: string) => void): void {
    this.onDone = onDone;
    const tree = onSkillTree
      ? (id: string) => {
          this.onDone = null;
          this.hide();
          onSkillTree(id);
        }
      : undefined;
    this.root.replaceChildren(renderDebrief(view, () => this.finish(), this.options, tree));
    this.root.classList.remove('hidden');
    audio.debrief(view.totals); // 전사 추모·진급음 (src/audio)
    document.addEventListener('keydown', this.onKey);
    this.root.querySelector<HTMLButtonElement>('.debrief-continue')?.focus();
  }

  hide(): void {
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
  }

  private finish(): void {
    const done = this.onDone;
    this.onDone = null;
    this.hide();
    done?.();
  }
}

// 디브리핑(작전 보고) 화면: 런 결과(MissionReport)와 작전 전·후 명단을 묶어 대원별 이번 작전 기록을 보여준다.
// 처치 수, 명중률(명중 / 사격), 쓰러진 횟수, 받은 피해, 복귀·부상·전사, 진급(계급 상승·병과 배정).
// buildDebrief 는 순수 함수(테스트 대상), renderDebrief 는 "보기 → DOM" 순수 렌더, DebriefScreen 은 표시·키 입력만 맡는다.
import { audio } from '../../audio';
import { CLASS_NAMES, MATERIAL_NAMES, MISSION_KIND_NAMES, RANK_NAMES } from '../../content/content';
import type {
  ClassId,
  MaterialId,
  MissionOffer,
  MissionReport,
  RankIndex,
  SoldierRecord,
  SoldierRunOutcome,
  WeaponTier,
} from '../../squad/contract';
import { button, classBadge, el, rankBadge, type BaseRenderOptions } from './view';

export interface DebriefSoldierView {
  id: string;
  name: string;
  nickname?: string;
  classId: ClassId;
  tier: WeaponTier;
  rank: RankIndex;
  outcome: SoldierRunOutcome;
  /** 부상이면 회복까지 남은 작전 수 */
  woundMissions: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  /** 명중률 0~1, 사격이 없으면 null */
  accuracy: number | null;
  downedCount: number;
  damageTaken: number;
  /** 이번 작전으로 얻은 경험치 (작전 후 명단이 있을 때) */
  xpGained: number | null;
  /** 진급했으면 새 계급 */
  promotedTo: RankIndex | null;
  /** 첫 진급으로 병과가 배정됐으면 새 병과 */
  newClass: ClassId | null;
}

export interface DebriefView {
  missionTitle: string;
  missionKind: string;
  region: string;
  outcome: MissionReport['outcome'];
  timeSec: number;
  materials: [MaterialId, number][];
  soldiers: DebriefSoldierView[];
  /** 분대 합계 */
  totals: { kills: number; accuracy: number | null; kia: number; wounded: number; promoted: number };
}

/**
 * 결과 보고 + 출격 전 명단 (+ 메타 반영 후 명단) → 디브리핑 보기.
 * after 가 없으면 경험치·진급은 비워 둔다. 전사자는 after 에 없어도 된다(추모 명단으로 옮겨짐).
 */
export function buildDebrief(
  report: MissionReport,
  mission: Pick<MissionOffer, 'title' | 'kind' | 'region'>,
  before: readonly SoldierRecord[],
  after?: readonly SoldierRecord[],
): DebriefView {
  const beforeById = new Map(before.map((s) => [s.id, s]));
  const afterById = new Map((after ?? []).map((s) => [s.id, s]));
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
      outcome: r.outcome,
      woundMissions: a?.woundMissions ?? 0,
      kills: r.kills,
      shotsFired: r.shotsFired,
      shotsHit: r.shotsHit,
      accuracy: r.shotsFired > 0 ? r.shotsHit / r.shotsFired : null,
      downedCount: r.downedCount,
      damageTaken: r.damageTaken,
      xpGained: a ? Math.max(0, a.xp - b.xp) : null,
      promotedTo: promoted,
      newClass: a && a.classId !== b.classId ? a.classId : null,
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
    materials: (Object.entries(report.materialsGained) as [MaterialId, number][]).filter(([, n]) => n > 0),
    soldiers,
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

function soldierRow(s: DebriefSoldierView, opts: BaseRenderOptions): HTMLElement {
  const row = el('div', `debrief-row${s.outcome === 'kia' ? ' kia' : ''}`, undefined, { 'data-soldier': s.id });
  const who = el('div', 'debrief-who');
  const portrait = opts.portrait?.(s.classId, s.tier);
  if (portrait) who.append(portrait);
  const names = el('div');
  names.append(
    el('strong', undefined, s.nickname ? `${s.name} 「${s.nickname}」` : s.name),
    el('span', 'term-label', `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}`),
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
    stat('피해', String(Math.round(s.damageTaken))),
  );
  const promo = el('div', 'debrief-promo');
  if (s.promotedTo !== null) {
    promo.append(el('span', 'chip goal', `진급 → ${RANK_NAMES[s.promotedTo]}`));
    if (s.newClass) promo.append(el('span', 'chip', `병과 배정: ${CLASS_NAMES[s.newClass]}`));
  } else if (s.xpGained !== null && s.outcome !== 'kia') {
    promo.append(el('span', 'term-label', `경험치 +${s.xpGained}`));
  } else if (s.outcome === 'kia') {
    promo.append(el('span', 'term-label', '추모 명단에 기록됨'));
  }
  row.append(promo);
  return row;
}

/** 디브리핑 화면 DOM */
export function renderDebrief(view: DebriefView, onContinue: () => void, opts: BaseRenderOptions = {}): HTMLElement {
  const root = el('div', `debrief outcome-${view.outcome}`);
  const head = el('header', 'debrief-head');
  const title = el('div');
  title.append(
    el('span', 'term-label', `작전 보고 · ${view.missionKind} · ${view.region}`),
    el('h2', undefined, view.missionTitle),
  );
  const stamp = el('div', 'debrief-stamp');
  stamp.append(el('strong', undefined, OUTCOME_TITLES[view.outcome]), el('span', undefined, OUTCOME_SUBS[view.outcome]));
  head.append(title, stamp);
  root.append(head);

  const sum = el('div', 'debrief-summary');
  const item = (k: string, v: string): void => {
    const c = el('div', 'term-box');
    c.append(el('span', 'term-label', k), el('strong', undefined, v));
    sum.append(c);
  };
  item('작전 시간', formatTime(view.timeSec));
  item('분대 처치', String(view.totals.kills));
  item('분대 명중률', formatAccuracy(view.totals.accuracy));
  item('부상 / 전사', `${view.totals.wounded} / ${view.totals.kia}`);
  item('진급', `${view.totals.promoted}명`);
  root.append(sum);

  if (view.materials.length > 0) {
    const mats = el('div', 'debrief-mats');
    mats.append(el('span', 'term-label', '회수 자원'));
    for (const [m, n] of view.materials) mats.append(el('span', `chip mat-${m}`, `${MATERIAL_NAMES[m]} +${n}`));
    root.append(mats);
  }

  const list = el('div', 'debrief-list');
  for (const s of view.soldiers) list.append(soldierRow(s, opts));
  root.append(list);

  const foot = el('footer', 'debrief-foot');
  foot.append(button('기지로 복귀', onContinue, 'primary debrief-continue'));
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

  show(view: DebriefView, onDone: () => void): void {
    this.onDone = onDone;
    this.root.replaceChildren(renderDebrief(view, () => this.finish(), this.options));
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

// 요격기 선택·편대 편성 창 (앱 통합): 지휘소 위에 띄워 접촉 하나에 보낼 기체를 고른다.
// 한 대만 보낼 수 있으면 누르는 즉시 출격하고, 편대(결정 56)면 기체를 넣고 뺀 뒤 출격 버튼(Enter)으로 보낸다.
// 탐지 카드의 "요격기 출격"과 지도·상황 목록의 비행체 클릭(재요격)이 이 창을 연다.
// 모양은 지휘소 사건 카드(command.css 의 cmd-modal·event-card·ev-opt)를 그대로 쓴다.
import './interceptPicker.css';
import { AIR_MISSILES, AIR_WEAPONS, HULLS, resolveLoadout } from '../content/aircraft';
import type { WingGap } from '../meta';
import { wingGapList, wingSeats } from '../presentation/hangar/wingSeats';
import type { WingSeatView } from '../presentation/hangar/model';
import type { InterceptorRecord, PilotRecord, UfoClass } from '../squad/contract';
import { pilotSkillsText, pilotTitle } from '../presentation/air/pilotText';
import { airThreat, airThreatText } from '../presentation/air/threatText';

export interface InterceptChoice {
  contactId: string;
  ufoName: string;
  /** 출격 전 위험 표시용 (결정 71). 없으면 표시하지 않는다 */
  ufoClass?: UfoClass;
  regionName: string;
  /** 접촉 종료까지 남은 시간 */
  hoursLeft: number;
  /** 남은 보스 HP 비율 (재교전이면 1 미만) */
  bossHpFrac: number;
  interceptors: readonly InterceptorRecord[];
  /** 기체별 배치 파일럿과 출격 불가 이유 (결정 47). 없으면 기체 상태만 본다 */
  crew?: Readonly<Record<string, { pilot: PilotRecord | null; blocker: string | null }>>;
  /** 함께 출격할 수 있는 최대 기체 수 (결정 56, 메타 squadronLimit). 없으면 1 */
  limit?: number;
  /** 처음 편성 (격납고에서 짜 둔 편대에서 나갈 수 있는 기체, 메타 launchWing) */
  plan?: readonly string[];
  /** 고른 기체를 앉힌 편대 자리 그림 (19 문서 8절) */
  seats?(ids: readonly string[]): readonly WingSeatView[];
  /** 열린 자리를 다 채우지 못하는 까닭과 푸는 곳 */
  gaps?: readonly WingGap[];
}

/**
 * 편성에서 기체 하나를 누른 결과 (순수 함수, 테스트용). 첫 번째가 편대장기다.
 * 이미 있으면 빼고, 없으면 더한다. 자리가 없으면 마지막 동료와 바꾼다 (한 자리면 그 기체로 바꾼다).
 */
export function toggleWing(squad: readonly string[], id: string, limit: number): string[] {
  if (squad.includes(id)) return squad.filter((x) => x !== id);
  return [...squad.slice(0, Math.max(0, limit - 1)), id];
}

/** 편대장기로 올린다. 편대에 없던 기체면 자리를 만들어 넣는다 */
export function makeLeader(squad: readonly string[], id: string, limit: number): string[] {
  return [id, ...squad.filter((x) => x !== id)].slice(0, limit);
}

/** 기체 한 줄 설명 (순수 함수, 테스트용). crew 가 있으면 배치 파일럿과 출격 불가 이유를 함께 쓴다 */
export function interceptorLine(i: InterceptorRecord, crew?: { pilot: PilotRecord | null; blocker: string | null }): { title: string; detail: string; ready: boolean } {
  const hull = HULLS[i.hullType]?.name ?? i.hullType;
  // 옛 저장(주무장 칸의 미사일)도 실제로 싣는 무장으로 보여 준다
  const load = resolveLoadout(i);
  const missile = load.missilePart ? AIR_MISSILES[load.missilePart]?.name : null;
  const weapon = `${AIR_WEAPONS[load.weaponPart]?.name ?? load.weaponPart}${missile ? ` + ${missile}` : ''}`;
  const ready = crew ? crew.blocker === null : i.status === 'ready';
  const state = ready ? '출격 가능' : crew?.blocker ?? `${i.status === 'rearming' ? '재무장' : '정비'} ${i.repairDays}일`;
  const pilot = crew ? (crew.pilot ? ` · 조종 ${pilotTitle(crew.pilot)} [${pilotSkillsText(crew.pilot)}]` : ' · 조종사 없음') : '';
  return {
    title: `${i.name} · ${hull}`,
    detail: `내구 ${Math.round(i.hull)} / ${Math.round(i.hullMax)} · ${weapon} · 격추 ${i.kills}${pilot} · ${state}`,
    ready,
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class InterceptPicker {
  private root: HTMLDivElement | null = null;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);
  private choice: InterceptChoice | null = null;
  /** 편성 중인 기체 ID. 첫 번째가 편대장기 */
  private squad: string[] = [];
  private onPick: ((interceptorId: string, wingIds: string[]) => void) | null = null;
  private onHangar: (() => void) | null = null;

  constructor(private readonly host: HTMLElement) {}

  get visible(): boolean {
    return this.root !== null;
  }

  private get limit(): number {
    return Math.max(1, this.choice?.limit ?? 1);
  }

  private ready(i: InterceptorRecord): boolean {
    return interceptorLine(i, this.choice?.crew?.[i.id]).ready;
  }

  /** 창을 연다. 출격하면 onPick(편대장기, 동료들), 취소하면 아무것도 부르지 않고 닫는다 */
  open(choice: InterceptChoice, onPick: (interceptorId: string, wingIds: string[]) => void, onHangar?: () => void): void {
    this.close();
    this.choice = choice;
    this.onPick = onPick;
    this.onHangar = onHangar ?? null;
    // 처음에는 출격 가능한 기체를 자리만큼 채워 둔다
    this.squad = this.limit > 1 ? [...(choice.plan ?? choice.interceptors.filter((i) => this.ready(i)).map((i) => i.id))].slice(0, this.limit) : [];
    this.render();
    // 지휘소 화면의 키(Space 감시 진행 등)보다 먼저 받는다
    document.addEventListener('keydown', this.onKey, true);
    (this.root?.querySelector('.intercept-go:not([disabled]), .intercept-opt:not([disabled]), .intercept-hangar') as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }

  private render(): void {
    const choice = this.choice;
    if (!choice) return;
    const wing = this.limit > 1;
    const heading = wing ? '편대 편성' : '요격기 선택';
    const head = el('div', 'ev-head');
    const titles = el('div');
    titles.append(el('h2', undefined, heading), el('span', 'ev-time', `${choice.regionName} 상공 · ${choice.ufoName}`));
    head.append(titles);
    const body = el('div', 'ev-body');
    const hp = choice.bossHpFrac < 1 ? ` · 남은 HP ${Math.round(choice.bossHpFrac * 100)}% (재교전)` : '';
    body.append(el('p', 'ev-lead', `접촉 종료까지 ${Math.max(0, Math.floor(choice.hoursLeft))}시간${hp}`));
    if (choice.ufoClass) body.append(this.threatLine(choice.ufoClass));
    if (choice.seats) {
      // 한 대만 나갈 때는 누르면 바로 출격하므로 잠긴 자리와 조건만 보인다
      const lone = choice.plan?.[0];
      body.append(wingSeats(choice.seats(wing ? this.squad : lone ? [lone] : []), wing ? { size: 'small', onSeat: (n) => this.tapSeat(n) } : { size: 'small' }));
    }
    const gaps = wing ? wingGapList(choice.gaps ?? []) : null;
    if (gaps) body.append(gaps);
    const opts = el('div', 'buttons ev-options intercept-list');
    choice.interceptors.forEach((i, n) => opts.append(wing ? this.wingRow(i, n) : this.singleRow(i, n)));
    if (choice.interceptors.length === 0) body.append(el('p', 'ev-lead', '격납고에 기체가 없다. 격납고에서 새 요격기를 주문한다.'));
    if (wing) {
      const go = el('button', 'ev-opt primary intercept-go', `출격 (Enter) — ${this.squad.length} / ${this.limit}기`);
      go.type = 'button';
      go.disabled = this.squad.length === 0;
      go.addEventListener('click', () => this.launch());
      opts.append(go);
    }
    if (this.onHangar) {
      // 격납고에서 배치·장비를 바꾸고 돌아오면 앱이 이 창을 다시 연다 (결정 47)
      const hangar = el('button', 'ev-opt intercept-hangar', '격납고 (H) — 파일럿 배치·장비 교체');
      hangar.type = 'button';
      hangar.addEventListener('click', () => this.goHangar());
      opts.append(hangar);
    }
    const cancel = el('button', 'ev-opt intercept-cancel', '취소 (Esc)');
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    opts.append(cancel);
    // 편성을 바꿀 때는 카드 안쪽만 바꾼다 (창 전체를 바꾸면 등장 애니메이션이 되풀이되어 깜박인다)
    if (this.root) {
      this.root.firstElementChild?.replaceChildren(head, body, opts);
      return;
    }
    const back = el('div', 'cmd-modal intercept-picker');
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-label', heading);
    const card = el('div', 'panel event-card ev-ufoDetected');
    card.append(head, body, opts);
    back.append(card);
    // 지휘소 화면 안에 붙여야 같은 스타일 범위(.command-screen)가 적용된다
    (this.host.querySelector('.command-screen') ?? this.host).append(back);
    this.root = back;
  }

  /** 위험 표시 (결정 71): 편대면 고른 기체, 한 대면 출격 가능한 기체 가운데 상위 기체 우선 */
  private threatLine(ufoClass: UfoClass): HTMLElement {
    const list = this.choice?.interceptors ?? [];
    const squad = this.limit > 1
      ? this.squad.map((id) => list.find((i) => i.id === id)).filter((i): i is InterceptorRecord => !!i)
      : list.filter((i) => this.ready(i)).sort((a, b) => Number(b.hullType !== 'interceptor') - Number(a.hullType !== 'interceptor')).slice(0, 1);
    const t = airThreat(ufoClass, squad, squad[0] ? this.choice?.crew?.[squad[0].id]?.pilot : null);
    return el('p', `ev-lead intercept-threat threat-${t.level}`, airThreatText(t));
  }

  private singleRow(i: InterceptorRecord, n: number): HTMLElement {
    const line = interceptorLine(i, this.choice?.crew?.[i.id]);
    const b = el('button', `ev-opt intercept-opt${n === 0 && line.ready ? ' primary' : ''}`);
    b.type = 'button';
    b.dataset.interceptor = i.id;
    b.disabled = !line.ready;
    b.append(el('b', undefined, `${n + 1}. ${line.title}`), el('small', undefined, line.detail));
    b.addEventListener('click', () => this.pick([i.id]));
    return b;
  }

  /** 편대 편성 한 줄: 누르면 넣고 빼기, 오른쪽 버튼으로 편대장 지정 */
  private wingRow(i: InterceptorRecord, n: number): HTMLElement {
    const line = interceptorLine(i, this.choice?.crew?.[i.id]);
    const at = this.squad.indexOf(i.id);
    const row = el('div', 'intercept-row');
    const b = el('button', `ev-opt intercept-opt${at >= 0 ? ' is-on' : ''}`);
    b.type = 'button';
    b.dataset.interceptor = i.id;
    b.disabled = !line.ready;
    b.setAttribute('aria-pressed', String(at >= 0));
    const role = at === 0 ? '편대장 · 직접 조종' : at > 0 ? `동료 ${at}` : line.ready ? '대기' : '출격 불가';
    b.append(el('b', undefined, `${n + 1}. ${line.title}`), el('small', undefined, line.detail), el('span', 'intercept-role', role));
    b.addEventListener('click', () => this.setSquad(toggleWing(this.squad, i.id, this.limit), i.id));
    const lead = el('button', 'ev-opt intercept-lead', '편대장');
    lead.type = 'button';
    lead.disabled = !line.ready || at === 0;
    lead.setAttribute('aria-label', `${i.name} 편대장으로`);
    lead.addEventListener('click', () => this.setSquad(makeLeader(this.squad, i.id, this.limit), i.id));
    row.append(b, lead);
    return row;
  }

  /** 자리를 누르면 그 기체를 뺀다. 빈자리면 아직 고르지 않은 첫 기체를 넣는다 */
  private tapSeat(seat: number): void {
    const id = this.squad[seat] ?? this.choice?.interceptors.find((i) => this.ready(i) && !this.squad.includes(i.id))?.id;
    if (id) this.setSquad(toggleWing(this.squad, id, this.limit), id);
  }

  private setSquad(squad: string[], focusId: string): void {
    this.squad = squad;
    this.render();
    (this.root?.querySelector(`.intercept-opt[data-interceptor="${focusId}"]`) as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }

  close(): void {
    this.root?.remove();
    this.root = null;
    this.choice = null;
    this.squad = [];
    this.onPick = null;
    this.onHangar = null;
    document.removeEventListener('keydown', this.onKey, true);
  }

  private launch(): void {
    if (this.squad.length > 0) this.pick([...this.squad]);
  }

  private pick(ids: string[]): void {
    const cb = this.onPick;
    this.close();
    cb?.(ids[0], ids.slice(1));
  }

  private goHangar(): void {
    const cb = this.onHangar;
    this.close();
    cb?.();
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.root || !this.choice) return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.code === 'KeyH' && this.onHangar) {
      e.preventDefault();
      this.goHangar();
      return;
    }
    // Enter: 취소·격납고·편대장 버튼에 초점이 있으면 그 버튼이 눌리게 둔다
    if (e.key === 'Enter' && this.limit > 1 && !(document.activeElement?.matches('.intercept-cancel, .intercept-hangar, .intercept-lead') ?? false)) {
      e.preventDefault();
      this.launch();
      return;
    }
    const n = Number(e.key);
    if (e.key !== ' ' && Number.isInteger(n) && n >= 1 && n <= this.choice.interceptors.length) {
      e.preventDefault();
      const i = this.choice.interceptors[n - 1];
      if (!this.ready(i)) return;
      if (this.limit > 1) this.setSquad(toggleWing(this.squad, i.id, this.limit), i.id);
      else this.pick([i.id]);
    }
  }
}

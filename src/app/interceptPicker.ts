// 요격기 선택 창 (앱 통합): 지휘소 위에 띄워 접촉 하나에 보낼 기체를 고른다.
// 탐지 카드의 "요격기 출격"과 지도·상황 목록의 비행체 클릭(재요격)이 이 창을 연다.
// 모양은 지휘소 사건 카드(command.css 의 cmd-modal·event-card·ev-opt)를 그대로 쓴다.
import './interceptPicker.css';
import { AIR_MISSILES, AIR_WEAPONS, HULLS, resolveLoadout } from '../content/aircraft';
import type { InterceptorRecord, PilotRecord } from '../squad/contract';
import { pilotSkillsText, pilotTitle } from '../presentation/air/pilotText';

export interface InterceptChoice {
  contactId: string;
  ufoName: string;
  regionName: string;
  /** 접촉 종료까지 남은 시간 */
  hoursLeft: number;
  /** 남은 보스 HP 비율 (재교전이면 1 미만) */
  bossHpFrac: number;
  interceptors: readonly InterceptorRecord[];
  /** 기체별 배치 파일럿과 출격 불가 이유 (결정 47). 없으면 기체 상태만 본다 */
  crew?: Readonly<Record<string, { pilot: PilotRecord | null; blocker: string | null }>>;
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
  private onPick: ((interceptorId: string) => void) | null = null;
  private onHangar: (() => void) | null = null;

  constructor(private readonly host: HTMLElement) {}

  get visible(): boolean {
    return this.root !== null;
  }

  /** 창을 연다. 기체를 고르면 onPick, 취소하면 아무것도 부르지 않고 닫는다 */
  open(choice: InterceptChoice, onPick: (interceptorId: string) => void, onHangar?: () => void): void {
    this.close();
    this.choice = choice;
    this.onPick = onPick;
    this.onHangar = onHangar ?? null;
    const back = el('div', 'cmd-modal intercept-picker');
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-label', '요격기 선택');
    const card = el('div', 'panel event-card ev-ufoDetected');
    const head = el('div', 'ev-head');
    const titles = el('div');
    titles.append(el('h2', undefined, '요격기 선택'), el('span', 'ev-time', `${choice.regionName} 상공 · ${choice.ufoName}`));
    head.append(titles);
    const body = el('div', 'ev-body');
    const hp = choice.bossHpFrac < 1 ? ` · 남은 HP ${Math.round(choice.bossHpFrac * 100)}% (재교전)` : '';
    body.append(el('p', 'ev-lead', `접촉 종료까지 ${Math.max(0, Math.floor(choice.hoursLeft))}시간${hp}`));
    const opts = el('div', 'buttons ev-options intercept-list');
    choice.interceptors.forEach((i, n) => {
      const line = interceptorLine(i, choice.crew?.[i.id]);
      const b = el('button', `ev-opt intercept-opt${n === 0 && line.ready ? ' primary' : ''}`);
      b.type = 'button';
      b.dataset.interceptor = i.id;
      b.disabled = !line.ready;
      b.append(el('b', undefined, `${n + 1}. ${line.title}`), el('small', undefined, line.detail));
      b.addEventListener('click', () => this.pick(i.id));
      opts.append(b);
    });
    if (choice.interceptors.length === 0) body.append(el('p', 'ev-lead', '격납고에 기체가 없다.'));
    const cancel = el('button', 'ev-opt intercept-cancel', '취소 (Esc)');
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.close());
    if (this.onHangar) {
      // 격납고에서 배치·장비를 바꾸고 돌아오면 앱이 이 창을 다시 연다 (결정 47)
      const hangar = el('button', 'ev-opt intercept-hangar', '격납고 (H) — 파일럿 배치·장비 교체');
      hangar.type = 'button';
      hangar.addEventListener('click', () => this.goHangar());
      opts.append(hangar);
    }
    opts.append(cancel);
    card.append(head, body, opts);
    back.append(card);
    // 지휘소 화면 안에 붙여야 같은 스타일 범위(.command-screen)가 적용된다
    (this.host.querySelector('.command-screen') ?? this.host).append(back);
    this.root = back;
    // 지휘소 화면의 키(Space 감시 진행 등)보다 먼저 받는다
    document.addEventListener('keydown', this.onKey, true);
    (opts.querySelector('button:not([disabled])') as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }

  close(): void {
    this.root?.remove();
    this.root = null;
    this.choice = null;
    this.onPick = null;
    this.onHangar = null;
    document.removeEventListener('keydown', this.onKey, true);
  }

  private pick(interceptorId: string): void {
    const cb = this.onPick;
    this.close();
    cb?.(interceptorId);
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
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= this.choice.interceptors.length) {
      e.preventDefault();
      const i = this.choice.interceptors[n - 1];
      if (interceptorLine(i, this.choice.crew?.[i.id]).ready) this.pick(i.id);
    }
  }
}

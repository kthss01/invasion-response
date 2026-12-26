// 구조한 사람의 앞길 (결정 50): 후보마다 대원 영입 또는 시민 귀향을 고르는 창.
// 규칙은 메타(src/meta/rescue.ts)가 판정하고, 이 화면은 보기 모델(RescueView)만 읽는다. 지금 고르지 않아도 병영에서 다시 연다.
import './rescue.css';
import { civilianPortraitCanvas } from '../civilians/civilianPortrait';
import type { RescueRow, RescueView } from './model';
import { button, el, type BaseRenderOptions } from './view';

export interface RescueUi {
  /** 귀향 확인을 기다리는 후보 */
  confirming: string | null;
  /** 방금 고른 결과 */
  last: { text: string; tone: 'enlist' | 'return' } | null;
}

export interface RescueCallbacks {
  onEnlist(id: string): void;
  onAskReturn(id: string): void;
  onCancelReturn(): void;
  onReturn(id: string): void;
  onClose(): void;
}

function candidateCard(row: RescueRow, ui: RescueUi, cb: RescueCallbacks, opts: BaseRenderOptions): HTMLElement {
  const card = el('article', 'ui-card rescue-card', undefined, { 'data-candidate': row.id });
  const head = el('div', 'rescue-head');
  // 아직 대원이 아니다: 철모 대신 직업에 맞는 옷차림의 초상 (얼굴은 영입한 뒤의 대원 초상과 같다)
  const portrait = opts.portrait ? civilianPortraitCanvas(row.id, row.backgroundId) : null;
  if (portrait) head.append(portrait);
  const who = el('div', 'rescue-who');
  who.append(el('h3', undefined, row.name), el('span', 'rescue-from', `${row.background} · ${row.region}`));
  who.append(el('span', `ui-tag ${row.willing ? 'tone-ally' : 'tone-caution'}`, row.willing ? '입대를 원함' : '집으로 가길 원함'));
  head.append(who);
  card.append(head);

  const apt = el('p', 'rescue-aptitude');
  apt.append(el('strong', undefined, row.aptitude), ` — ${row.aptitudeText}${row.suggests ? ` · ${row.suggests}에 어울린다` : ''}`);
  card.append(apt);
  const stats = el('dl', 'rescue-stats');
  for (const [k, v] of row.stats) {
    const cell = el('div');
    cell.append(el('dt', undefined, k), el('dd', 'ui-num', String(v)));
    stats.append(cell);
  }
  card.append(stats);

  const foot = el('div', 'rescue-actions');
  if (ui.confirming === row.id) {
    foot.append(
      el('p', 'rescue-note', `${row.name} — 집으로 돌려보낸다. 되돌릴 수 없다. 보상: ${row.returnText}`),
      button('취소', () => cb.onCancelReturn(), 'ui-btn ghost rescue-cancel'),
      button('귀향 확정', () => cb.onReturn(row.id), 'ui-btn primary rescue-return-confirm'),
    );
  } else {
    foot.append(
      el('p', 'rescue-note', row.enlistBlock ?? `귀향 보상: ${row.returnText}`),
      button('귀향', () => cb.onAskReturn(row.id), 'ui-btn rescue-return'),
      button('대원으로 영입', () => cb.onEnlist(row.id), `ui-btn rescue-enlist${row.enlistBlock ? '' : ' primary'}`, row.enlistBlock !== null),
    );
  }
  card.append(foot);
  return card;
}

export function renderRescue(view: RescueView, ui: RescueUi, cb: RescueCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const box = el('section', 'rescue-window', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': '구조한 사람들' });
  const head = el('header', 'rescue-title');
  const title = el('div');
  title.append(
    el('h2', undefined, '구조한 사람들'),
    el('p', 'rescue-sub', '대원으로 영입하거나 집으로 돌려보낸다. 귀향도 성과다. 지금 정하지 않아도 병영에서 다시 고를 수 있다.'),
  );
  const full = view.roster.count >= view.roster.max;
  title.append(el('span', `ui-tag ${full ? 'tone-risk' : 'tone-ally'}`, `명단 ${view.roster.count} / ${view.roster.max}${full ? ' — 가득 참' : ''}`));
  head.append(title, button('나중에 정하기', () => cb.onClose(), 'ui-btn rescue-close'));
  box.append(head);
  const live = el('p', `rescue-last${ui.last ? ` is-${ui.last.tone}` : ''}`, ui.last?.text ?? '', { role: 'status' });
  box.append(live);
  if (view.candidates.length === 0) {
    const done = el('div', 'rescue-empty');
    done.append(el('p', undefined, '답을 기다리는 사람이 없다.'), button('병영으로', () => cb.onClose(), 'ui-btn primary rescue-done'));
    box.append(done);
    (head.querySelector('.rescue-close') as HTMLElement).remove();
    return box;
  }
  const list = el('div', 'rescue-list');
  for (const row of view.candidates) list.append(candidateCard(row, ui, cb, opts));
  box.append(list);
  return box;
}

export interface RescueActions {
  enlist(id: string): void;
  returnHome(id: string): void;
  closed?(): void;
}

/** 표시·키 입력. 고른 뒤 새 보기 모델은 기지 화면이 update 로 넣어 준다 */
export class RescueOverlay {
  private readonly root: HTMLDivElement;
  private view: RescueView | null = null;
  private ui: RescueUi = { confirming: null, last: null };
  /** 메타에 넘긴 선택. 후보가 목록에서 사라지면 성공한 것이다 */
  private sent: { row: RescueRow; choice: 'enlist' | 'return' } | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (this.ui.confirming) this.setUi({ confirming: null });
    else this.close();
  };

  constructor(
    host: HTMLElement,
    private readonly actions: RescueActions,
    private readonly options: BaseRenderOptions = {},
  ) {
    this.root = document.createElement('div');
    this.root.className = 'rescue-overlay hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(view: RescueView): void {
    this.view = view;
    this.ui = { confirming: null, last: null };
    this.sent = null;
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey, true);
    this.render();
    (this.root.querySelector('.rescue-enlist:not(:disabled), .rescue-return, .rescue-done') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  update(view: RescueView): void {
    if (!this.visible) return;
    this.view = view;
    const sent = this.sent;
    this.sent = null;
    if (sent && !view.candidates.some((x) => x.id === sent.row.id)) {
      this.ui = {
        confirming: null,
        last:
          sent.choice === 'enlist'
            ? { tone: 'enlist', text: `${sent.row.name} — 신병으로 입대했다. 병영 명단에서 볼 수 있다.` }
            : { tone: 'return', text: `${sent.row.name} — 집으로 돌아갔다. ${sent.row.returnText}` },
      };
    }
    this.render();
    if (sent) (this.root.querySelector('.rescue-enlist:not(:disabled), .rescue-return, .rescue-done') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    document.removeEventListener('keydown', this.onKey, true);
    this.actions.closed?.();
  }

  private setUi(patch: Partial<RescueUi>): void {
    this.ui = { ...this.ui, ...patch };
    this.render();
    if (this.ui.confirming) (this.root.querySelector('.rescue-return-confirm') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private send(id: string, choice: 'enlist' | 'return'): void {
    const row = this.view?.candidates.find((x) => x.id === id);
    if (!row) return;
    this.sent = { row, choice };
    if (choice === 'enlist') this.actions.enlist(id);
    else this.actions.returnHome(id);
  }

  private render(): void {
    if (!this.view) return;
    const top = this.root.querySelector('.rescue-list')?.scrollTop ?? 0;
    this.root.replaceChildren(
      renderRescue(
        this.view,
        this.ui,
        {
          onEnlist: (id) => this.send(id, 'enlist'),
          onAskReturn: (id) => this.setUi({ confirming: id }),
          onCancelReturn: () => this.setUi({ confirming: null }),
          onReturn: (id) => this.send(id, 'return'),
          onClose: () => this.close(),
        },
        this.options,
      ),
    );
    const list = this.root.querySelector('.rescue-list');
    if (list) list.scrollTop = top;
  }
}

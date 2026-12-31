// 출격 칸의 대원 고르기 창 (그림 중심 개편): 브라우저 기본 선택 상자 대신 명단 초상을 눌러 고른다.
// 출격할 수 없는 대원(부상 등)은 이유와 함께 막힌 채 보인다. 이미 다른 칸에 있는 대원을 고르면 서로 자리를 바꾼다(기존 규칙 그대로).
// 키보드: 방향키·Home·End 로 초상 사이를 옮기고 Enter 로 고른다. Esc 는 닫기. 상태는 바꾸지 않고 콜백으로만 알린다.
import { cellPips, soldierCells } from '../cells/soldierCells';
import './squadPicker.css';
import { RANK_NAMES } from '../../content/content';
import { deployBlockText, restText } from '../squads/model';
import type { SoldierRecord } from '../../squad/contract';
import { isDeployable } from './model';
import { jobName } from './mechView';
import { button, classBadge, el, fatigueTag, rankBadge, rosterSubject, type BaseRenderOptions } from './viewParts';

export interface SquadPickerChoice {
  /** 고른 칸 (0부터) */
  slot: number;
  /** 고른 대원. null = 칸 비우기 */
  soldierId: string | null;
}

export class SquadPicker {
  private readonly root: HTMLDivElement;
  private slot = 0;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly pick: (c: SquadPickerChoice) => void,
    private readonly options: BaseRenderOptions = {},
    private readonly closed?: (slot: number) => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'squad-picker-overlay hidden';
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** slot 칸의 대원을 고른다. slots = 지금 칸 배치 (같은 대원이 다른 칸에 있으면 "교체"). squadOf = 소속 분대 이름. home = 출격할 분대 이름: 그 분대가 아닌 대원에는 혜택이 꺼진다고 적는다 */
  open(roster: readonly SoldierRecord[], slots: readonly (string | null)[], slot: number, squadOf?: (id: string) => string | null, home: string | null = null): void {
    this.slot = slot;
    const current = slots[slot] ?? null;
    const win = el('section', 'squad-picker ui-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${slot + 1}번 칸 대원 고르기` });
    const head = el('header', 'sp-head');
    head.append(el('h2', undefined, `${slot + 1}번 칸 대원`), el('span', 'subtitle', home ? `${home} 대원끼리만 나가야 분대 혜택이 켜진다 · 방향키와 Enter, Esc 닫기` : '방향키로 옮기고 Enter 로 고른다 · Esc 닫기'), button('닫기 (Esc)', () => this.close(), 'ui-btn ghost sp-close'));
    const grid = el('div', 'sp-grid', undefined, { role: 'listbox', 'aria-label': '대원 명단' });
    // 출격 가능한 대원을 앞에
    const order = [...roster].sort((a, b) => Number(!isDeployable(a)) - Number(!isDeployable(b)));
    for (const s of order) {
      const block = deployBlockText(s);
      const other = slots.indexOf(s.id);
      const b = button('', () => (block ? undefined : this.choose(s.id)), `sp-soldier${s.id === current ? ' current' : ''}${block ? ' blocked' : ''}`);
      b.dataset.soldier = s.id;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(s.id === current));
      if (block) b.setAttribute('aria-disabled', 'true');
      const portrait = this.options.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
      if (portrait) b.append(portrait);
      const name = el('span', 'sp-name');
      name.append(classBadge(s.classId, s.enhance), el('strong', undefined, s.name), rankBadge(s.rank));
      const state = block ?? (s.id === current ? '지금 이 칸' : other >= 0 ? `${other + 1}번 칸과 교체` : '대기');
      const own = squadOf?.(s.id);
      const tired = fatigueTag(s);
      const cells = soldierCells(s);
      const stats = el('span', 'sp-sub ui-num', cells ? undefined : `체력 ${s.maxHp} · 조준 ${s.aim} · 기동 ${s.mobility}`);
      if (cells) stats.append(cellPips(cells), el('br'), `조준 ${s.aim} · 기동 ${s.mobility}`);
      b.append(name, el('span', 'sp-sub', `${jobName(s)} · ${RANK_NAMES[s.rank]}`), ...(own ? [el('span', 'sp-sub sp-squad', own)] : []), stats, el('span', `sp-state${block ? ' tone-danger' : other >= 0 && s.id !== current ? ' tone-goal' : ''}`, state));
      // 피로와 함께, 쉬면 며칠 뒤 회복되는지 (19 문서 8절)
      const rest = restText(s);
      if (tired) {
        const row = el('span', 'sp-tired');
        row.append(tired, ...(rest ? [el('span', 'sp-rest', rest)] : []));
        b.append(row);
      }
      // 출격할 분대 밖의 대원: 고르면 고유 스킬·지휘·계급 보너스가 꺼진다 (결정 80)
      if (home && !block && own !== home) b.append(el('span', 'sp-off', '분대 혜택 꺼짐', { title: `${home} 소속이 아니다. 함께 나가면 고유 스킬·지휘 명령·계급 보너스가 꺼진다` }));
      grid.append(b);
    }
    const empty = button('', () => this.choose(null), `sp-soldier sp-empty${current === null ? ' current' : ''}`);
    empty.dataset.soldier = '';
    empty.setAttribute('role', 'option');
    empty.append(el('span', 'sp-empty-mark', '—'), el('strong', undefined, '칸 비우기'));
    grid.append(empty);
    win.append(head, grid);
    this.root.replaceChildren(win);
    if (!this.visible) document.addEventListener('keydown', this.onKey, true);
    this.root.classList.remove('hidden');
    // 빈 칸이면 "칸 비우기"가 아니라 첫 출격 가능 대원에 초점
    const first = (grid.querySelector('.sp-soldier.current:not(.sp-empty)') ?? grid.querySelector('.sp-soldier:not(.blocked)')) as HTMLElement | null;
    first?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    document.removeEventListener('keydown', this.onKey, true);
    this.closed?.(this.slot);
  }

  private choose(id: string | null): void {
    const slot = this.slot;
    this.close();
    this.pick({ slot, soldierId: id });
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }
    const items = [...this.root.querySelectorAll<HTMLElement>('.sp-soldier')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus({ preventScroll: true });
      return;
    }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? this.columns() : e.key === 'ArrowUp' ? -this.columns() : 0;
    if (step !== 0) {
      e.preventDefault();
      e.stopPropagation();
      const next = at < 0 ? 0 : Math.max(0, Math.min(items.length - 1, at + step));
      items[next]?.focus({ preventScroll: true });
      return;
    }
    // 숫자 키 탭 전환 등 기지 단축키가 창 뒤에서 돌지 않게 막는다 (Enter·Space·Tab 은 단추 기본 동작)
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Tab') e.stopPropagation();
  }

  /** 격자 한 줄의 칸 수 (위·아래 방향키) */
  private columns(): number {
    const items = [...this.root.querySelectorAll<HTMLElement>('.sp-soldier')];
    if (items.length < 2) return 1;
    const top = items[0].offsetTop;
    const n = items.findIndex((i) => i.offsetTop !== top);
    return n < 0 ? items.length : n;
  }
}

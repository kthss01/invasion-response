// 기지 화면 컨트롤러: 화면 선택 상태(탭·선택 작전·선택 대원·출격 슬롯)만 들고, 그리기는 view.ts 순수 함수에 맡긴다.
// 캠페인 상태를 바꾸는 행동(장착·진급·모집·제작·연구·확장·출격)은 BaseActions 로 넘기고,
// 소유자(app.ts, 작업 A)가 메타 규칙(작업 B)을 적용한 뒤 update(vm) 으로 새 뷰 모델을 넣어 준다.
import './base.css';
import type { RunLaunch } from '../../squad/contract';
import { buildLaunch, fillSlots, initialUiState, setSlot, type BaseTab, type BaseUiState, type BaseViewModel, type EquipChange } from './model';
import { TAB_ORDER, renderBase, type BaseCallbacks, type BaseRenderOptions } from './view';

export interface BaseActions {
  equip(soldierId: string, change: EquipChange): void;
  promote(soldierId: string, abilityId: string): void;
  recruit(): void;
  craft(id: string): void;
  research(id: string): void;
  squadUpgrade(size: number): void;
  /** 출격. 확인(checkLaunch)을 통과한 입력만 넘긴다 */
  launch(launch: RunLaunch): void;
  /** 타이틀로 */
  exit(): void;
}

export class BaseScreen {
  private vm: BaseViewModel | null = null;
  private ui: BaseUiState | null = null;
  private readonly root: HTMLDivElement;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: BaseActions,
    private readonly options: BaseRenderOptions = {},
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen base-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 현재 화면 선택 상태 (검증용 복사본) */
  get uiState(): BaseUiState | null {
    return this.ui ? { ...this.ui, slots: this.ui.slots.slice() } : null;
  }

  show(vm: BaseViewModel, tab: BaseTab = 'hub'): void {
    this.vm = vm;
    this.ui = { ...initialUiState(vm), ...(this.ui ? { missionId: this.ui.missionId, soldierId: this.ui.soldierId } : {}), tab };
    this.ui.slots = fillSlots(vm.roster, vm.squadSize, this.ui.slots);
    if (this.ui.missionId && !vm.missions.some((m) => m.id === this.ui!.missionId)) this.ui.missionId = null;
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey);
    this.render();
  }

  hide(): void {
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
  }

  /** 캠페인 상태가 바뀐 뒤 새 뷰 모델로 다시 그린다 (선택 상태는 유지·보정) */
  update(vm: BaseViewModel): void {
    this.vm = vm;
    if (!this.ui) this.ui = initialUiState(vm);
    this.ui.slots = fillSlots(vm.roster, vm.squadSize, this.ui.slots);
    if (this.ui.missionId && !vm.missions.some((m) => m.id === this.ui!.missionId)) this.ui.missionId = null;
    if (this.ui.soldierId && !vm.roster.some((s) => s.id === this.ui!.soldierId)) this.ui.soldierId = vm.roster[0]?.id ?? null;
    if (this.visible) this.render();
  }

  private setUi(patch: Partial<BaseUiState>): void {
    if (!this.ui) return;
    this.ui = { ...this.ui, ...patch };
    this.render();
  }

  private callbacks(): BaseCallbacks {
    const a = this.actions;
    return {
      onTab: (tab) => this.setUi({ tab, showMemorial: false }),
      onSelectMission: (id) => this.setUi({ missionId: this.ui?.missionId === id ? null : id }),
      onSelectSoldier: (id) => this.setUi({ soldierId: id }),
      onSlot: (index, soldierId) => this.ui && this.setUi({ slots: setSlot(this.ui.slots, index, soldierId) }),
      onEquip: (id, change) => a.equip(id, change),
      onPromote: (id, ability) => a.promote(id, ability),
      onRecruit: () => a.recruit(),
      onCraft: (id) => a.craft(id),
      onResearch: (id) => a.research(id),
      onSquadUpgrade: (size) => a.squadUpgrade(size),
      onToggleMemorial: () => this.setUi({ showMemorial: !this.ui?.showMemorial }),
      onLaunch: () => {
        if (!this.vm || !this.ui) return;
        const launch = buildLaunch(this.vm, this.ui);
        if (launch) a.launch(launch);
      },
      onExit: () => a.exit(),
    };
  }

  private render(): void {
    if (!this.vm || !this.ui) return;
    // 다시 그린 뒤에도 같은 자리의 입력 요소에 초점을 돌려준다
    const focusKey = focusKeyOf(document.activeElement);
    this.root.replaceChildren(renderBase(this.vm, this.ui, this.callbacks(), this.options));
    if (focusKey) (this.root.querySelector(focusKey) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible || e.repeat) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'SELECT' || t.tagName === 'INPUT')) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= TAB_ORDER.length) {
      e.preventDefault();
      this.setUi({ tab: TAB_ORDER[n - 1], showMemorial: false });
    } else if (e.key === 'Escape' && this.ui?.tab !== 'hub') {
      e.preventDefault();
      this.setUi({ tab: 'hub', showMemorial: false });
    }
  }
}

/** 초점 복원용 선택자: 데이터 속성과 클래스가 같은 요소를 다시 찾는다 */
function focusKeyOf(node: Element | null): string | null {
  if (!(node instanceof HTMLElement) || !node.closest('.base-screen')) return null;
  const owner = node.closest('[data-slot],[data-tab],[data-mission],[data-soldier],[data-craft],[data-research],[data-size],[data-ability]') as HTMLElement | null;
  if (!owner) return null;
  const attr = Object.keys(owner.dataset)[0];
  const sel = `[data-${attr.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${owner.dataset[attr]}"]`;
  if (owner === node) return sel;
  const cls = node.className.split(' ')[0];
  return cls ? `${sel} .${cls}` : sel;
}

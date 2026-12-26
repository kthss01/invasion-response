// 기지 화면 컨트롤러: 화면 선택 상태(탭·선택 작전·선택 대원·출격 슬롯)만 들고, 그리기는 view.ts 순수 함수에 맡긴다.
// 캠페인 상태를 바꾸는 행동(장착·진급·모집·제작·연구·확장·출격)은 BaseActions 로 넘기고,
// 소유자(app.ts, 작업 A)가 메타 규칙(작업 B)을 적용한 뒤 update(vm) 으로 새 뷰 모델을 넣어 준다.
import './base.css';
import './facilities.css';
import type { EnhanceKind, RunLaunch, TargetPriority } from '../../squad/contract';
import type { CombatClassId } from '../../content/classes';
import { BaseBuildScreen, type BaseBuildActions } from '../basebuild/screen';
import { MATERIAL_NAMES } from '../../content/content';
import { buildLaunch, costEntries, fillSlots, initialUiState, setSlot, type BaseTab, type BaseUiState, type BaseViewModel, type EquipChange } from './model';
import { TAB_ORDER, renderBase, type BaseCallbacks, type BaseRenderOptions } from './view';
import { RescueOverlay } from './rescue';
import { SkillTreeOverlay } from '../skilltree/view';
import { LoadoutOverlay } from '../loadout/view';
import type { LoadoutSlot } from '../loadout/model';
import { EnhanceOverlay, type EnhanceActions } from '../enhance/view';
import { SquadPicker } from './squadPicker';
import type { CampaignState } from '../../meta/types';
import type { RushTarget } from '../../meta/rush';
import type { ProgressGo } from '../progress/model';
import { HangarView } from '../hangar/hangarView';
import { defaultSquadId, fillVacancies, keepSlots, squadNameOf, squadSlots, swapRested } from '../squads/model';

export interface BaseActions {
  equip(soldierId: string, change: EquipChange): void;
  /** 장비를 모두 벗겨 창고로 (결정 67, 메타 unequipAll). 없으면 장비 창에 버튼을 그리지 않는다 */
  unequipAll?(soldierId: string): void;
  promote(soldierId: string, abilityId: string): void;
  /** 유전자 시술과 강화 취소 (강화 병사 09, 메타 beginGene·cancelEnhance). 없으면 강화 버튼을 그리지 않는다 */
  enhance?: Pick<EnhanceActions, 'gene' | 'cancel' | 'psi'>;
  /** 일병 진급 병과 선택 (결정 37, 메타 chooseClass). 없으면 병과 선택 칸을 그리지 않는다 */
  chooseClass?(soldierId: string, classId: CombatClassId): void;
  /** 구조한 사람 영입·귀향 (결정 50, 메타 enlistCandidate·returnCandidate) */
  rescue: { enlist(candidateId: string): void; returnHome(candidateId: string): void };
  craft(id: string): void;
  research(id: string): void;
  squadUpgrade(size: number): void;
  /** 출격. 확인(checkLaunch)을 통과한 입력만 넘긴다 */
  launch(launch: RunLaunch): void;
  /** 타이틀로 */
  exit(): void;
  /**
   * 기지 건설 행동 (기지 건설 세션 src/meta/facilities 규칙을 적용한 뒤 update(vm) 으로 vm.base 를 갱신).
   * 없으면 "기지 건설" 메뉴는 안내만 보인다
   */
  baseBuild?: Omit<BaseBuildActions, 'close'>;
  /** 지구본(기본 화면)으로 (결정 93). 왼쪽 메뉴 맨 위·Esc·G. 없으면 메뉴를 숨기고 Esc 는 첫 메뉴로 간다 */
  openCommand?(): void;
  /** 격납고 메뉴에서 기체·파일럿이 바뀌었다 (결정 89). 규칙이 받아들인 새 캠페인을 넘긴다. 없으면 격납고 메뉴는 안내만 보인다 */
  hangarChange?(c: CampaignState): void;
  /** 개량 공방 과제 시작·취소 (squad-meta startFoundry·cancelFoundry). 없으면 버튼을 숨긴다 */
  /** 서둘러 끝내기 (결정 118, 메타 rushFinish). 없으면 단추를 그리지 않는다 */
  rush?(target: RushTarget): void;
  foundryStart?(id: string): void;
  foundryCancel?(id: string): void;
  /** 기갑병 (09 4절, 메타 convertToMech·cancelEnhance·buildSuit·upgradeCannon). 없으면 개조 칸을 그리지 않는다 */
  mech?: { convert(soldierId: string, pick: string): void; cancel(soldierId: string): void; suit(soldierId: string, pick?: string): void; cannon(soldierId: string): void };
  /** 표적 우선순위 (결정 39, 메타 setTargetPriority). 없으면 읽기 전용으로 보인다 */
  targetPriority?(soldierId: string, priority: TargetPriority): void;
  /** 협약 요청 납품 (메타 fulfillCouncilRequest). 없으면 버튼을 숨긴다 */
  fulfillRequest?(requestId: string): void;
  /** 장교 훈련 과제 이수 (메타 purchaseTraining). 없으면 버튼을 숨긴다 */
  training?(trainingId: string): void;
  /** 능력 재훈련 (결정 54, 메타 retrainAbilities). 없으면 스킬 트리에 재훈련 칸을 그리지 않는다 */
  retrain?(soldierId: string): void;
  /** 분대 편성 (결정 80·90, 메타 createSquad·renameSquad·disbandSquad·assignToSquad). 없으면 분대 메뉴가 읽기 전용이다 */
  squads?: {
    create(): void;
    rename(squadId: string, name: string): void;
    disband(squadId: string): void;
    emblem(squadId: string, emblemId: string): void;
    /** 특기 바꾸기, 분대장 임명 (null = 계급이 가장 높은 장교로 되돌린다) */
    specialty(squadId: string, specialtyId: string): void;
    leader(squadId: string, soldierId: string | null): void;
    assign(soldierId: string, squadId: string | null): void;
    /** 빈자리를 예비 인원으로 채운다 (메타 fillSquad) */
    fill(squadId: string): void;
  };
  /** 일반 모집 신청 (결정 84, 메타 requestRecruit) */
  requestRecruit?(): void;
  /** 위성 제작 주문 (메타 orderSatellites) */
  orderSatellites?(quantity: number): void;
}

export class BaseScreen {
  private vm: BaseViewModel | null = null;
  private ui: BaseUiState | null = null;
  private readonly root: HTMLDivElement;
  private build: BaseBuildScreen | null = null;
  /** 스킬 트리 (결정 54). 처음 열 때 만든다 */
  private tree: SkillTreeOverlay | null = null;
  /** 구조한 사람 창 (결정 50). 처음 열 때 만든다 */
  private rescue: RescueOverlay | null = null;
  /** 대원 장비 창 (결정 67). 처음 열 때 만든다 */
  private loadout: LoadoutOverlay | null = null;
  /** 대원 강화 창 (강화 병사 09). 처음 열 때 만든다 */
  private enhance: EnhanceOverlay | null = null;
  private squadPicker: SquadPicker | null = null;
  /** 격납고 메뉴 (결정 89). 처음 열 때 만들고 다시 그려도 이어 쓴다 */
  private hangar: HangarView | null = null;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: BaseActions,
    private readonly options: BaseRenderOptions = {},
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen base-screen hidden';
    host.append(this.root);
    this.host = host;
  }

  private readonly host: HTMLElement;

  /** 기지 건설 단면도가 보이는가 */
  get buildVisible(): boolean {
    return this.build?.visible ?? false;
  }

  /** 기지 건설 단면도 (검증용, 연 적이 없으면 null) */
  get buildScreen(): BaseBuildScreen | null {
    return this.build;
  }

  /** "기지 건설" 메뉴의 내용 (결정 93). 다시 그려도 같은 단면도를 이어 쓴다. vm.base·actions.baseBuild 가 없으면 null */
  private buildPanel(): HTMLElement | null {
    const b = this.actions.baseBuild;
    if (!this.vm?.base || !b) return null;
    this.build ??= new BaseBuildScreen(this.host, { ...b, ...(this.actions.rush ? { rush: (id: number) => this.actions.rush?.({ kind: 'base', id }) } : {}) }, true);
    if (!this.build.visible) {
      this.build.show(this.vm.base);
      this.build.select(null);
    }
    return this.build.root;
  }

  /** 연구실에서 그 연구의 보고서를 연다 */
  openResearch(researchId: string): void {
    this.setUi({ tab: 'lab', researchId, showMemorial: false });
  }

  /** 진행 상황에서 고른 일의 자리로 (결정 118): 작업대·연구·대원·기지 칸을 고른 채 연다 */
  focusOn(go: ProgressGo): void {
    this.setUi({
      tab: go.tab,
      showMemorial: false,
      ...(go.engTab ? { engTab: go.engTab } : {}),
      ...(go.researchId ? { researchId: go.researchId } : {}),
      ...(go.soldierId ? { soldierId: go.soldierId, barracksView: 'soldiers' as const, classPick: null } : {}),
    });
    if (go.cell) this.build?.select(go.cell);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 스킬 트리가 떠 있는가 */
  get skillTreeVisible(): boolean {
    return this.tree?.visible ?? false;
  }

  /**
   * 대원 스킬 트리를 연다 (결정 54). previewClass 를 주면 병과 선택 전 신병에게 그 병과 트리를 미리 보인다.
   * 병영 탭으로 옮기고 그 대원을 고른다. 능력 고르기는 actions.promote(메타 chooseAbility)로 넘긴다
   */
  openSkillTree(soldierId: string, previewClass?: CombatClassId): void {
    const s = this.vm?.roster.find((x) => x.id === soldierId);
    if (!s) return;
    if (this.ui && (this.ui.tab !== 'barracks' || this.ui.soldierId !== soldierId)) this.setUi({ tab: 'barracks', soldierId, showMemorial: false });
    this.tree ??= new SkillTreeOverlay(this.host, {
      choose: (id, ability) => this.actions.promote(id, ability),
      ...(this.actions.retrain
        ? {
            retrain: (id: string) => this.actions.retrain?.(id),
            retrainInfo: (id: string) => {
              const r = this.vm?.retrain?.[id];
              return r ? { ...r, costText: costEntries(r.cost).map(([m, n]) => `${MATERIAL_NAMES[m]} ${n}`).join(' · ') } : null;
            },
          }
        : {}),
      closed: () => (this.root.querySelector('.open-skilltree') as HTMLElement | null)?.focus({ preventScroll: true }),
    });
    this.tree.open(s, previewClass);
  }

  get loadoutVisible(): boolean {
    return this.loadout?.visible ?? false;
  }

  /** 대원 장비 창을 지금 화면(병영·출격 준비) 위에 연다 (결정 67) */
  openLoadout(soldierId: string, slot?: LoadoutSlot): void {
    if (!this.vm) return;
    const a = this.actions;
    this.loadout ??= new LoadoutOverlay(
      this.host,
      {
        equip: (id, change) => a.equip(id, change),
        ...(a.targetPriority ? { targetPriority: (id: string, p: TargetPriority) => a.targetPriority?.(id, p) } : {}),
        ...(a.unequipAll ? { unequipAll: (id: string) => a.unequipAll?.(id) } : {}),
        moved: (id) => this.setUi({ soldierId: id, classPick: null }),
        closed: (id) => ((this.root.querySelector(`[data-loadout="${id}"]`) ?? this.root.querySelector('.open-loadout')) as HTMLElement | null)?.focus({ preventScroll: true }),
      },
      this.options,
    );
    this.loadout.open(this.vm, soldierId, slot);
  }

  get enhanceVisible(): boolean {
    return this.enhance?.visible ?? false;
  }

  /** 대원 강화 창을 병영 위에 연다 (강화 병사 09) */
  openEnhance(soldierId: string, tab?: EnhanceKind): void {
    const a = this.actions.enhance;
    if (!this.vm?.enhance || !a) return;
    this.enhance ??= new EnhanceOverlay(
      this.host,
      {
        gene: (id, gene) => a.gene(id, gene),
        cancel: (id) => a.cancel(id),
        base: () => this.callbacks(),
        psi: a.psi,
        moved: (id) => this.setUi({ soldierId: id, classPick: null }),
        closed: () => (this.root.querySelector('.open-enhance') as HTMLElement | null)?.focus({ preventScroll: true }),
      },
      this.options,
    );
    this.enhance.open(this.vm, soldierId, tab);
  }

  /** 출격 칸 대원 고르기 창 (초상 명단). 고르면 그 칸에 놓고(다른 칸에 있던 대원이면 자리를 바꾼다), 닫으면 그 칸의 초상에 초점 */
  openSquadPicker(slot: number): void {
    if (!this.vm || !this.ui) return;
    this.squadPicker ??= new SquadPicker(
      this.host,
      (c) => this.callbacks().onSlot(c.slot, c.soldierId),
      this.options,
      (at) => (this.root.querySelector(`[data-pick="${at}"]`) as HTMLElement | null)?.focus({ preventScroll: true }),
    );
    const vm = this.vm;
    const ui = this.ui;
    this.squadPicker.open(vm.roster, ui.slots, slot, (id) => squadNameOf(vm, id), vm.squads?.find((q) => q.id === ui.squadId)?.name ?? null);
  }

  private hangarPanel(): HTMLElement | null {
    const c = this.vm?.hangarCampaign;
    if (!c || !this.actions.hangarChange) return null;
    this.hangar ??= new HangarView(this.host, { onChange: (next) => this.actions.hangarChange?.(next) });
    this.hangar.update(c);
    return this.hangar.root;
  }

  get rescueVisible(): boolean {
    return this.rescue?.visible ?? false;
  }

  /** 구조한 사람의 영입·귀향 창을 병영 위에 연다 (결정 50) */
  openRescue(): void {
    if (!this.vm) return;
    if (this.ui && this.ui.tab !== 'barracks') this.setUi({ tab: 'barracks', showMemorial: false });
    this.rescue ??= new RescueOverlay(
      this.host,
      {
        enlist: (id) => this.actions.rescue.enlist(id),
        returnHome: (id) => this.actions.rescue.returnHome(id),
        closed: () => (this.root.querySelector('.open-rescue') as HTMLElement | null)?.focus({ preventScroll: true }),
      },
      this.options,
    );
    this.rescue.open(this.vm.rescue);
  }

  /** 현재 화면 선택 상태 (검증용 복사본) */
  get uiState(): BaseUiState | null {
    return this.ui ? { ...this.ui, slots: this.ui.slots.slice() } : null;
  }

  show(vm: BaseViewModel, tab: BaseTab = 'hub', missionId?: string): void {
    this.vm = vm;
    const old = this.ui;
    this.ui = { ...initialUiState(vm), ...(old ? { missionId: old.missionId, soldierId: old.soldierId, viewSquadId: old.viewSquadId } : {}), tab };
    const squadId = defaultSquadId(vm, old?.squadId);
    if (squadId) Object.assign(this.ui, { squadId, slots: squadSlots(vm, squadId) });
    else this.ui.slots = fillSlots(vm.roster, vm.squadSize, this.ui.slots);
    if (missionId !== undefined) this.ui.missionId = missionId; // 지휘소 브리핑 "출격 준비로" (결정 49)
    if (this.ui.missionId && !vm.missions.some((m) => m.id === this.ui!.missionId)) this.ui.missionId = null;
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey);
    this.render();
  }

  hide(): void {
    this.build?.hide();
    this.tree?.close();
    this.rescue?.close();
    this.loadout?.close();
    this.hangar?.dismiss();
    this.enhance?.close();
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
  }

  /** 캠페인 상태가 바뀐 뒤 새 뷰 모델로 다시 그린다 (선택 상태는 유지·보정) */
  update(vm: BaseViewModel): void {
    const before = this.vm;
    this.vm = vm;
    if (!this.ui) this.ui = initialUiState(vm);
    if (vm.squads) {
      this.ui.slots = keepSlots(before ?? vm, vm, this.ui);
      this.ui.squadId = defaultSquadId(vm, this.ui.squadId);
      // 방금 만든 분대를 바로 보여 준다
      const made = before?.squads && vm.squads.find((q) => !before.squads!.some((o) => o.id === q.id));
      if (made) this.ui.viewSquadId = made.id;
    } else this.ui.slots = fillSlots(vm.roster, vm.squadSize, this.ui.slots);
    if (this.ui.missionId && !vm.missions.some((m) => m.id === this.ui!.missionId)) this.ui.missionId = null;
    if (this.ui.soldierId && !vm.roster.some((s) => s.id === this.ui!.soldierId)) this.ui.soldierId = vm.roster[0]?.id ?? null;
    if (this.build?.visible && vm.base) this.build.update(vm.base);
    if (this.visible) this.render();
    this.rescue?.update(vm.rescue);
    this.loadout?.update(vm);
    this.enhance?.update(vm);
    // 스킬 트리에서 능력을 고른 뒤 새 대원 상태로 다시 그린다
    const treeSoldier = this.tree?.soldierId ? vm.roster.find((s) => s.id === this.tree!.soldierId) : undefined;
    if (treeSoldier) this.tree!.update(treeSoldier);
  }

  private setUi(patch: Partial<BaseUiState>): void {
    if (!this.ui) return;
    this.ui = { ...this.ui, ...patch };
    this.render();
  }

  /** 분대를 골라 출격 칸을 그 분대로 채운다 */
  private pickSquad(squadId: string, patch: Partial<BaseUiState> = {}): void {
    if (this.vm) this.setUi({ ...patch, squadId, slots: squadSlots(this.vm, squadId) });
  }

  private callbacks(): BaseCallbacks {
    const a = this.actions;
    const sq = a.squads;
    return {
      onTab: (tab) => this.setUi({ tab, showMemorial: false }),
      onSelectMission: (id) => this.setUi({ missionId: this.ui?.missionId === id ? null : id }),
      onSelectSoldier: (id) => this.setUi({ soldierId: id, classPick: null }),
      onSlot: (index, soldierId) => this.ui && this.setUi({ slots: setSlot(this.ui.slots, index, soldierId) }),
      onEquip: (id, change) => a.equip(id, change),
      onOpenLoadout: (id, slot) => this.openLoadout(id, slot),
      onOpenEnhance: a.enhance ? (id, tab) => this.openEnhance(id, tab) : undefined,
      onPickSoldier: (slot) => this.openSquadPicker(slot),
      onPromote: (id, ability) => a.promote(id, ability),
      onOpenSkillTree: (id, preview) => this.openSkillTree(id, preview),
      onPickClass: a.chooseClass ? (cls) => this.setUi({ classPick: cls }) : undefined,
      onChooseClass: a.chooseClass
        ? (id, cls) => {
            if (this.ui) this.ui.classPick = null;
            a.chooseClass?.(id, cls);
          }
        : undefined,
      onOpenRescue: () => this.openRescue(),
      onPrepareMission: (id) => this.setUi({ tab: 'launch', missionId: id }),
      onCraft: (id) => a.craft(id),
      onResearch: (id) => a.research(id),
      onSquadUpgrade: (size) => a.squadUpgrade(size),
      onToggleMemorial: () => this.setUi({ showMemorial: !this.ui?.showMemorial }),
      onEngTab: (engTab) => this.setUi({ engTab }),
      onPickCraft: (craftId) => this.setUi({ craftId }),
      onPickResearch: (researchId) => this.openResearch(researchId),
      onFold: (key) => {
        const open = this.ui?.openFolds ?? [];
        this.setUi({ openFolds: open.includes(key) ? open.filter((k) => k !== key) : [...open, key] });
      },
      onLaunch: () => {
        if (!this.vm || !this.ui) return;
        const launch = buildLaunch(this.vm, this.ui);
        if (launch) a.launch(launch);
      },
      onPickSquad: (id) => this.pickSquad(id),
      onFillVacancies: () => {
        if (this.vm && this.ui?.squadId) this.setUi({ slots: fillVacancies(this.vm, this.ui.squadId, this.ui.slots) });
      },
      onSwapRested: (slot) => {
        if (this.vm && this.ui?.squadId) this.setUi({ slots: swapRested(this.vm, this.ui.squadId, this.ui.slots, slot) });
      },
      onShowSoldier: (soldierId) => this.setUi({ tab: 'barracks', barracksView: 'soldiers', soldierId, showMemorial: false, classPick: null }),
      onRequestRecruit: a.requestRecruit ? () => a.requestRecruit?.() : undefined,
      onViewSquad: (viewSquadId) => this.setUi({ viewSquadId }),
      onSquadLaunch: (id) => this.pickSquad(id, { tab: 'launch' }),
      ...(sq ? { onSquadCreate: () => sq.create(), onSquadRename: sq.rename, onSquadDisband: sq.disband, onSquadEmblem: sq.emblem, onSquadAssign: sq.assign, onSquadSpecialty: sq.specialty, onSquadLeader: sq.leader, onSquadFill: sq.fill } : {}),
      onExit: () => a.exit(),
      buildPanel: () => this.buildPanel(),
      onOpenBuild: a.baseBuild ? () => this.setUi({ tab: 'hub', showMemorial: false }) : undefined,
      onOpenCommand: a.openCommand ? () => a.openCommand?.() : undefined,
      hangarPanel: () => this.hangarPanel(),
      onBarracksView: (barracksView) => this.setUi({ barracksView, showMemorial: false }),
      onOpenPilot: (id) => {
        this.hangarPanel();
        this.hangar?.openPilot(id);
      },
      onRush: a.rush ? (target) => a.rush?.(target) : undefined,
      onFoundryStart: a.foundryStart ? (id) => a.foundryStart?.(id) : undefined,
      onFoundryCancel: a.foundryCancel ? (id) => a.foundryCancel?.(id) : undefined,
      onMechConvert: a.mech ? (id, pick) => a.mech?.convert(id, pick) : undefined,
      onMechCancel: a.mech ? (id) => a.mech?.cancel(id) : undefined,
      onBuildSuit: a.mech ? (id, pick) => a.mech?.suit(id, pick) : undefined,
      onUpgradeCannon: a.mech ? (id) => a.mech?.cannon(id) : undefined,
      onOrderSatellite: a.orderSatellites ? (q) => a.orderSatellites?.(q) : undefined,
      onFulfillRequest: a.fulfillRequest ? (id) => a.fulfillRequest?.(id) : undefined,
      onTraining: a.training ? (id) => a.training?.(id) : undefined,
      onTargetPriority: a.targetPriority ? (id, p) => a.targetPriority?.(id, p) : undefined,
    };
  }

  private render(): void {
    if (!this.vm || !this.ui) return;
    if (this.ui.tab !== 'hub') this.build?.hide();
    // 다시 그린 뒤에도 같은 자리의 입력 요소에 초점을 돌려준다
    const focusKey = focusKeyOf(document.activeElement);
    // 같은 탭을 다시 그릴 때는 보던 자리를 지킨다 (아래쪽 줄을 골라도 맨 위로 튀지 않게)
    const oldTab = this.root.querySelector<HTMLElement>('.base')?.dataset.tab;
    const top = oldTab === this.ui.tab ? (this.root.querySelector('.base-main')?.scrollTop ?? 0) : 0;
    this.root.replaceChildren(renderBase(this.vm, this.ui, this.callbacks(), this.options));
    const main = this.root.querySelector('.base-main');
    if (main && top > 0) main.scrollTop = top;
    if (focusKey) (this.root.querySelector(focusKey) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible || e.repeat || this.skillTreeVisible || this.rescueVisible || this.loadoutVisible || this.enhanceVisible || this.squadPicker?.visible || this.hangar?.modalOpen) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'SELECT' || t.tagName === 'INPUT')) return;
    // 기지 건설 단면도가 화살표와 (고른 칸이 있을 때) Esc 를 먼저 쓴다
    if (this.ui?.tab === 'hub' && this.build?.handleKey(e)) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= TAB_ORDER.length) {
      e.preventDefault();
      this.setUi({ tab: TAB_ORDER[n - 1], showMemorial: false });
    } else if ((e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      this.setUi({ tab: 'hub', showMemorial: false });
    } else if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && this.ui?.tab === 'barracks' && !this.ui.showMemorial && this.ui.barracksView !== 'pilots') {
      const id = this.ui.soldierId ?? this.vm?.roster[0]?.id;
      if (id) {
        e.preventDefault();
        this.openLoadout(id);
      }
    } else if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && this.ui?.tab === 'barracks' && !this.ui.showMemorial && this.vm?.enhance && this.actions.enhance) {
      const id = this.ui.soldierId ?? this.vm.roster[0]?.id;
      if (id) {
        e.preventDefault();
        this.openEnhance(id);
      }
    } else if ((((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey) || e.key === 'Escape') && this.actions.openCommand) {
      e.preventDefault();
      this.actions.openCommand();
    } else if (e.key === 'Escape' && this.ui?.tab !== 'hub') {
      e.preventDefault();
      this.setUi({ tab: 'hub', showMemorial: false });
    }
  }
}

/** 초점 복원용 선택자: 데이터 속성과 클래스가 같은 요소를 다시 찾는다 */
function focusKeyOf(node: Element | null): string | null {
  if (!(node instanceof HTMLElement) || !node.closest('.base-screen')) return null;
  const owner = node.closest('[data-slot],[data-tab],[data-mission],[data-soldier],[data-squad],[data-craft],[data-research],[data-size],[data-ability],[data-eng],[data-fold],[data-bay],[data-pilot],[data-barracks]') as HTMLElement | null;
  if (!owner) return null;
  const attr = Object.keys(owner.dataset)[0];
  const sel = `[data-${attr.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${owner.dataset[attr]}"]`;
  if (owner === node) return sel;
  const cls = node.className.split(' ')[0];
  return cls ? `${sel} .${cls}` : sel;
}

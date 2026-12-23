// 기지 화면 공용 조각: 콜백·그리기 옵션 타입, DOM 도우미, 재료 비용·병과·계급 표식, 사격 방식·표적 칸.
// 지휘실·출격 준비(view.ts)와 시설 화면(정비소·연구실·훈련소·병영)이 함께 쓴다. 상태를 바꾸지 않는다.
import { armorTierOf } from '../soldier/armorLook';
import { CLASS_NAMES, CLASS_SHORT, MATERIAL_NAMES, RANK_NAMES } from '../../content/content';
import type { CellStatus } from '../basebuild/model';
import type { ClassId, FireMode, MissionOffer, RankIndex, SoldierRecord, TargetPriority, WeaponTier } from '../../squad/contract';
import { FIRE_MODES, TARGET_PRIORITIES, TARGET_PRIORITY_IDS } from '../../content/guns';
import { fireModeIcon, targetIcon } from './tacticIcons';
import { costEntries, isOfficer, soldierFireMode, soldierFireModes, soldierTarget, type BaseTab, type BaseViewModel, type Cost, type EngTab, type EquipChange } from './model';
import type { CombatClassId } from '../../content/classes';
import type { PortraitSubject } from '../portrait/portrait';

export interface BaseCallbacks {
  onTab(tab: BaseTab): void;
  onSelectMission(id: string): void;
  onSelectSoldier(id: string): void;
  onSlot(index: number, soldierId: string | null): void;
  onEquip(soldierId: string, change: EquipChange): void;
  /** 대원 장비 창 열기 (결정 67, presentation/loadout). 병영과 출격 준비가 같은 창을 쓴다. slot 을 주면 그 칸이 열린다 */
  onOpenLoadout?(soldierId: string, slot?: 'weapon' | 'armor' | 'item'): void;
  /** 출격 칸의 대원 고르기 창 (초상 명단). 없으면 초상 단추가 막힌다 */
  onPickSoldier?(slot: number): void;
  onPromote(soldierId: string, abilityId: string): void;
  /** 스킬 트리 열기 (결정 54). previewClass 가 있으면 병과 선택 전 미리보기. 없으면 버튼을 숨긴다 */
  onOpenSkillTree?(soldierId: string, previewClass?: CombatClassId): void;
  /** 병과 선택 1단계: 병과를 고르면 확인 칸이 뜬다 (null = 취소) */
  onPickClass?(classId: CombatClassId | null): void;
  /** 병과 선택 2단계: 확인 → chooseClass (되돌릴 수 없음) */
  onChooseClass?(soldierId: string, classId: CombatClassId): void;
  /** 구조한 사람의 영입·귀향 창 (결정 50) */
  onOpenRescue(): void;
  /** 작전을 고르고 출격 준비로 */
  onPrepareMission(missionId: string): void;
  onCraft(id: string): void;
  onResearch(id: string): void;
  onSquadUpgrade(size: number): void;
  onToggleMemorial(): void;
  /** 정비소 작업대 바꾸기 · 제작품 고르기 · 접힘 칸 펼치기 (화면 상태만 바꾼다, 결정 57) */
  onEngTab?(tab: EngTab): void;
  onPickCraft?(id: string): void;
  /** 연구 고르기 (오른쪽 큰 그림·설명). 다른 탭에서 부르면 연구실로 옮긴다 */
  onPickResearch?(id: string): void;
  onFold?(key: string): void;
  /** 지휘실 지하 격자 모든 층 펼치기·접기 */
  onToggleHubFloors?(): void;
  onLaunch(): void;
  onExit(): void;
  /** 지휘실 지하 격자 칸 (vm.base 가 있을 때). 없으면 칸 클릭은 무시 */
  onBaseCell?(floor: number, col: number, status: CellStatus): void;
  /** "기지 건설" 단면도 화면 열기. 없으면 버튼을 숨긴다 */
  onOpenBuild?(): void;
  /** 지구 상황판(지휘소) 열기 (앱 통합, 작업 A). 없으면 버튼을 숨긴다 */
  onOpenCommand?(): void;
  /** 격납고 메뉴의 내용 (결정 89, presentation/hangar). 다시 그려도 같은 화면을 이어 쓴다. 없으면 안내만 보인다 */
  hangarPanel?(): HTMLElement | null;
  /** 개량 공방 과제 시작·취소 (vm.foundry 가 있을 때) */
  onFoundryStart?(id: string): void;
  onFoundryCancel?(id: string): void;
  /** 기갑병 개조 시작(1단계 능력)·취소, 슈트와 기관포 올리기 (vm.mech 가 있을 때) */
  onMechConvert?(soldierId: string, pick: string): void;
  onMechCancel?(soldierId: string): void;
  onBuildSuit?(soldierId: string, pick?: string): void;
  onUpgradeCannon?(soldierId: string): void;
  /** 사격 방식·표적 우선순위 (없으면 읽기 전용) */
  onFireMode?(soldierId: string, mode: FireMode): void;
  onTargetPriority?(soldierId: string, priority: TargetPriority): void;
  /** 협약 요청 납품 */
  onFulfillRequest?(requestId: string): void;
  /** 장교 훈련 과제 이수 */
  onTraining?(trainingId: string): void;
  /** 위성 제작 주문 (수량) */
  onOrderSatellite?(quantity: number): void;
}

export interface BaseRenderOptions {
  /** 대원 초상(절차 생성 흉상, sprites.ts soldierPortrait)을 만드는 함수. who 로 대원마다 얼굴·계급장·부상 표시. 없으면 병과 표식만 표시 */
  portrait?: (classId: ClassId, tier: WeaponTier, who?: PortraitSubject) => HTMLElement | null;
  /** 작전 장면 그림 칸 (작전실 카드·큰 그림). 없으면 그림 없이 글만 */
  missionScene?: (m: MissionOffer, className?: string) => HTMLElement;
}

/** 명단 대원 → 초상 대상 (얼굴 시드·계급장·부상 붕대) */
export function rosterSubject(s: SoldierRecord): PortraitSubject {
  return { id: s.id, rank: s.rank, condition: s.status === 'wounded' ? 'wounded' : 'fit', armor: armorTierOf(s.loadout.armor) }; // 같은 방어구 겉모습 (결정 57)
}

export type Attrs = Record<string, string>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
  attrs?: Attrs,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function button(label: string, onClick: () => void, className = '', disabled = false): HTMLButtonElement {
  const b = el('button', className || undefined, label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

export function costView(cost: Cost, have?: BaseViewModel['materials']): HTMLElement {
  const wrap = el('span', 'cost');
  const entries = costEntries(cost);
  if (entries.length === 0) wrap.append(el('span', 'chip', '무료'));
  for (const [m, n] of entries) {
    const short = have !== undefined && have[m] < n;
    wrap.append(el('span', `chip mat-${m}${short ? ' short' : ''}`, `${MATERIAL_NAMES[m]} ${n}`));
  }
  return wrap;
}

export function classBadge(classId: ClassId): HTMLElement {
  return el('span', `class-badge cls-${classId}`, CLASS_SHORT[classId], { title: CLASS_NAMES[classId] });
}

/** 계급장 (자체 표식): 사병은 호박색 줄 1~3개, 장교는 금색 사각 1~4개, 이등병은 빈 줄 */
export function rankBadge(rank: RankIndex): HTMLElement {
  const officer = isOfficer(rank);
  const b = el('span', `rank-badge${officer ? ' officer' : ''}`, undefined, { title: RANK_NAMES[rank], 'aria-label': RANK_NAMES[rank] });
  const n = officer ? rank - 3 : Math.max(1, rank);
  for (let i = 0; i < n; i++) b.append(el('i', rank === 0 ? 'none' : undefined));
  return b;
}

export function sectionHead(title: string, sub?: string): HTMLElement {
  const h = el('div', 'base-head');
  h.append(el('h2', undefined, title));
  if (sub) h.append(el('p', 'subtitle', sub));
  return h;
}

/**
 * 사격 방식(결정 38, 총마다 2~3가지)과 표적 우선순위(결정 39, 6종). 출격 준비 칸과 병영 상세에 같은 모양으로 쓴다.
 * 고른 항목의 설명 한 줄을 아래에 적는다. 콜백이 없으면 버튼을 끈 채 현재 값만 보인다.
 */
export function tacticsBlock(s: SoldierRecord, cb: Pick<BaseCallbacks, 'onFireMode' | 'onTargetPriority'>): HTMLElement {
  const box = el('div', 'tactics');
  const mode = soldierFireMode(s);
  const fire = el('div', 'tactic-row fire-modes', undefined, { role: 'group', 'aria-label': '사격 방식' });
  fire.append(el('span', 'term-label', '사격'));
  for (const m of soldierFireModes(s)) {
    const on = m === mode;
    const b = button('', () => !on && cb.onFireMode?.(s.id, m), `tactic-btn fire-mode${on ? ' on' : ''}`, !cb.onFireMode && !on);
    b.dataset.mode = m;
    b.title = FIRE_MODES[m].description;
    b.setAttribute('aria-pressed', String(on));
    b.append(fireModeIcon(m), el('span', undefined, FIRE_MODES[m].name));
    fire.append(b);
  }
  box.append(fire, el('span', 'tactic-desc fire-desc', FIRE_MODES[mode].description));
  const target = soldierTarget(s);
  const tgt = el('div', 'tactic-row targets', undefined, { role: 'group', 'aria-label': '표적 우선순위' });
  tgt.append(el('span', 'term-label', '표적'));
  for (const p of TARGET_PRIORITY_IDS) {
    const on = p === target;
    const b = button('', () => !on && cb.onTargetPriority?.(s.id, p), `tactic-btn target${on ? ' on' : ''}`, !cb.onTargetPriority && !on);
    b.dataset.target = p;
    b.title = `${TARGET_PRIORITIES[p].name}: ${TARGET_PRIORITIES[p].description}`;
    b.setAttribute('aria-label', TARGET_PRIORITIES[p].name);
    b.setAttribute('aria-pressed', String(on));
    b.append(targetIcon(p));
    tgt.append(b);
  }
  box.append(tgt, el('span', 'tactic-desc target-desc', `${TARGET_PRIORITIES[target].name} — ${TARGET_PRIORITIES[target].description}`));
  return box;
}

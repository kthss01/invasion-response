// 기지 화면 공용 조각: 콜백·그리기 옵션 타입, DOM 도우미, 재료 비용·병과·계급 표식, 표적 칸.
// 출격 준비(view.ts)와 시설 화면(정비소·연구실·훈련소·병영)이 함께 쓴다. 상태를 바꾸지 않는다.
import { recordMarks } from '../enhanced/marks';
import { fatigueStage, fatigueText } from '../../content/fatigue';
import { armorTierOf } from '../soldier/armorLook';
import { CLASS_NAMES, CLASS_SHORT, MATERIAL_NAMES, RANK_NAMES } from '../../content/content';
import { MECH_NAME, MECH_SHORT } from '../../content/mech';
import type { ClassId, EnhanceKind, MissionOffer, RankIndex, SoldierEnhance, SoldierRecord, TargetPriority, WeaponTier } from '../../squad/contract';
import './classBadge.css';
import { TARGET_PRIORITIES, TARGET_PRIORITY_IDS } from '../../content/guns';
import { targetIcon } from './tacticIcons';
import { costEntries, isOfficer, soldierTarget, type BaseTab, type BaseViewModel, type Cost, type EngTab, type EquipChange } from './model';
import type { CombatClassId } from '../../content/classes';
import type { PortraitSubject } from '../portrait/portrait';
import type { RushTarget } from '../../meta/rush';
import { rushButton } from '../progress/rushButton';

export interface BaseCallbacks {
  onTab(tab: BaseTab): void;
  onSelectMission(id: string): void;
  onSelectSoldier(id: string): void;
  onSlot(index: number, soldierId: string | null): void;
  onEquip(soldierId: string, change: EquipChange): void;
  /** 대원 장비 창 열기 (결정 67, presentation/loadout). 병영과 출격 준비가 같은 창을 쓴다. slot 을 주면 그 칸이 열린다 */
  onOpenLoadout?(soldierId: string, slot?: 'weapon' | 'armor' | 'item'): void;
  /** 대원 강화 창 열기 (강화 병사 09, presentation/enhance). vm.enhance 가 있을 때만 버튼이 보인다 */
  onOpenEnhance?(soldierId: string, tab?: EnhanceKind): void;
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
  onLaunch(): void;
  /** 출격 준비에서 분대 고르기: 그 분대로 칸을 다시 채운다 (결정 80) */
  onPickSquad?(squadId: string): void;
  /** 남은 빈칸을 예비 인원·다른 분대로 채운다 (분대 혜택은 꺼진다) */
  onFillVacancies?(): void;
  /** 지친 대원을 쉰 분대원으로 바꾼다 (19 문서 8절). slot 을 주면 그 칸만 */
  onSwapRested?(slot?: number): void;
  /** 분대의 빈자리를 예비 인원으로 채운다 */
  onSquadFill?(squadId: string): void;
  /** 분대 메뉴 (결정 90). viewSquad 는 화면 상태만, 나머지는 메타 규칙을 부른다 */
  onViewSquad?(squadId: string): void;
  onSquadLaunch?(squadId: string): void;
  onSquadCreate?(): void;
  onSquadRename?(squadId: string, name: string): void;
  onSquadDisband?(squadId: string): void;
  onSquadEmblem?(squadId: string, emblemId: string): void;
  /** 특기 바꾸기 (무료, 언제든). 다른 분대가 쓰는 특기는 메타가 막는다 */
  onSquadSpecialty?(squadId: string, specialtyId: string): void;
  /** 분대장 임명. null 이면 계급이 가장 높은 장교로 되돌린다 */
  onSquadLeader?(squadId: string, soldierId: string | null): void;
  /** 병영의 대원 창으로 (분대 그림에서 대원을 누를 때) */
  onShowSoldier?(soldierId: string): void;
  /** 일반 모집 신청 (결정 84) */
  onRequestRecruit?(): void;
  onSquadAssign?(soldierId: string, squadId: string | null): void;
  onExit(): void;
  /** "기지 건설" 메뉴의 내용 (결정 93, presentation/basebuild). 다시 그려도 같은 단면도를 이어 쓴다. 없으면 안내만 보인다 */
  buildPanel?(): HTMLElement | null;
  /** "기지 건설" 메뉴 열기. 없으면 버튼을 숨긴다 */
  onOpenBuild?(): void;
  /** 지구본(기본 화면)으로 (결정 93). 없으면 버튼을 숨긴다 */
  onOpenCommand?(): void;
  /** 격납고 메뉴의 내용 (결정 89, presentation/hangar). 다시 그려도 같은 화면을 이어 쓴다. 없으면 안내만 보인다 */
  hangarPanel?(): HTMLElement | null;
  /** 병영의 지상 대원 | 파일럿 구역 전환, 파일럿 창 열기 (결정 89) */
  onBarracksView?(view: 'soldiers' | 'pilots'): void;
  onOpenPilot?(pilotId: string): void;
  /** 개량 공방 과제 시작·취소 (vm.foundry 가 있을 때) */
  onFoundryStart?(id: string): void;
  /** 서둘러 끝내기 (결정 118, vm.rush 에 값이 있는 일) */
  onRush?(target: RushTarget): void;
  onFoundryCancel?(id: string): void;
  /** 기갑병 개조 시작(1단계 능력)·취소, 슈트와 기관포 올리기 (vm.mech 가 있을 때) */
  onMechConvert?(soldierId: string, pick: string): void;
  onMechCancel?(soldierId: string): void;
  onBuildSuit?(soldierId: string, pick?: string): void;
  onUpgradeCannon?(soldierId: string): void;
  /** 표적 우선순위 (없으면 읽기 전용) */
  onTargetPriority?(soldierId: string, priority: TargetPriority): void;
  /** 협약 요청 납품 */
  onFulfillRequest?(requestId: string): void;
  /** 장교 훈련 과제 이수 */
  onTraining?(trainingId: string): void;
  /** 위성 제작 주문 (수량) */
  onOrderSatellite?(quantity: number): void;
}

/** 그 일의 서둘러 끝내기 단추 (결정 118). 서두를 수 없는 일이면 null */
export function rushFor(vm: Pick<BaseViewModel, 'rush'>, cb: Pick<BaseCallbacks, 'onRush'>, key: string): HTMLButtonElement | null {
  const r = vm.rush?.[key];
  return r && cb.onRush ? rushButton(r, (t) => t.kind !== 'repair' && cb.onRush?.(t)) : null;
}

export interface BaseRenderOptions {
  /** 대원 초상(절차 생성 흉상, sprites.ts soldierPortrait)을 만드는 함수. who 로 대원마다 얼굴·계급장·부상 표시. 없으면 병과 표식만 표시 */
  portrait?: (classId: ClassId, tier: WeaponTier, who?: PortraitSubject) => HTMLElement | null;
  /** 작전 장면 그림 칸 (작전실 카드·큰 그림). 없으면 그림 없이 글만 */
  missionScene?: (m: MissionOffer, className?: string) => HTMLElement;
}

/** 명단 대원 → 초상 대상 (얼굴 시드·계급장·부상 붕대) */
export function rosterSubject(s: SoldierRecord): PortraitSubject {
  return { id: s.id, rank: s.rank, condition: s.status === 'wounded' ? 'wounded' : 'fit', armor: armorTierOf(s.loadout.armor), marks: recordMarks(s.enhance), tired: fatigueStage(s.fatigue).id !== 'fresh' }; // 같은 방어구 겉모습 (결정 57)
}

/** 피로 표시 (결정 80). 피로가 없으면 null. 정상 단계는 수치만 흐리게 보인다 */
export function fatigueTag(s: Pick<SoldierRecord, 'fatigue'>): HTMLElement | null {
  if (!s.fatigue) return null;
  const stage = fatigueStage(s.fatigue);
  const text = stage.id === 'fresh' ? `피로 ${s.fatigue}` : `${stage.name} · 피로 ${s.fatigue}`;
  return el('span', `fatigue-tag is-${stage.id}`, text, { title: fatigueText(stage) });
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

/** 기갑 병과표의 도안 (9×7): 넓은 어깨 상자, 작은 머리, 곧게 선 두 다리. o = 주황 등 */
const MECH_GLYPH = ['...###...', '###.o.###', '#########', '##.###.##', '...###...', '..##.##..', '.###.###.'];

function mechGlyph(): HTMLCanvasElement {
  const c = el('canvas', 'mech-glyph', undefined, { 'aria-hidden': 'true' });
  c.width = 9;
  c.height = 7;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  MECH_GLYPH.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue;
      ctx.fillStyle = row[x] === 'o' ? '#ffb84a' : '#c4ced7';
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return c;
}

/**
 * 병과표. enhance 를 넘기면 강화 병사는 따로 보인다 (18 문서 5·6절):
 * 기갑병 = 슈트 도안 + '기갑' + 작은 글의 출신 병과, 감응병 = 보라 각진 테의 '감응·돌격' + 단계 수만큼의 마름모.
 */
export function classBadge(classId: ClassId, enhance?: SoldierEnhance): HTMLElement {
  if (enhance?.mech) {
    const b = el('span', 'class-badge cls-mech', undefined, { title: `${MECH_NAME} · ${CLASS_NAMES[classId]} 출신` });
    b.append(mechGlyph(), el('b', undefined, MECH_SHORT), el('i', `cls-${classId}`, CLASS_SHORT[classId]));
    return b;
  }
  const psi = enhance?.psi?.gifted ? enhance.psi.level : 0;
  if (psi > 0) {
    const b = el('span', 'class-badge is-psi', undefined, { title: `감응병 ${psi}단계 · ${CLASS_NAMES[classId]}` });
    const inner = el('span', 'psi-in');
    const pips = el('span', 'psi-pips', undefined, { 'aria-hidden': 'true' });
    for (let i = 0; i < psi; i++) pips.append(el('i'));
    const from = el('span', 'psi-from');
    from.append('·', el('span', `cls-${classId}`, CLASS_SHORT[classId]));
    inner.append(el('b', undefined, '감응'), from, pips);
    b.append(inner);
    return b;
  }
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
 * 표적 우선순위(결정 39, 6종). 출격 준비 칸과 병영 상세에 같은 모양으로 쓴다. 사격 방식 선택은 결정 81로 없앴다(총마다 하나).
 * 고른 항목의 설명 한 줄을 아래에 적는다. 콜백이 없으면 버튼을 끈 채 현재 값만 보인다.
 */
export function tacticsBlock(s: SoldierRecord, cb: Pick<BaseCallbacks, 'onTargetPriority'>): HTMLElement {
  const box = el('div', 'tactics');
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

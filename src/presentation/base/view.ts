// 기지 화면: "뷰 모델 + 화면 선택 상태 → DOM" 순수 렌더 함수. 상태를 바꾸지 않고, 사용자의 행동은 콜백으로만 알린다.
// 화면 톤은 현장 작전 단말기(style.css)를 따르고, 기지 전용 배치는 base.css 에 둔다.
// 첫 메뉴 'hub' 는 기지 건설(단면도)이다. 할 일·알림·위기는 지구본의 '본부' 칸에 있다 (결정 93). 원작 아트·UI 배치·로고는 모사하지 않는다.
import { cellPips, soldierCells } from '../cells/soldierCells';
import { CLASS_NAMES, DIFFICULTY_NAMES, MATERIAL_NAMES, missionGoal, MISSION_KIND_NAMES, RANK_NAMES } from '../../content/content';
import { CLASS_WEAPON_KIND } from '../../content/visuals';
import { SQUAD_SIZE } from '../../squad/contract';
import { findGun } from '../../content/guns';
import { checkLaunch, launchSupport, isDeployable, squadLeaderId, type BaseTab, type BaseUiState, type BaseViewModel, type LoadoutOption, gunStatsText, gunStatChips, weaponStatText, type GunOptionView } from './model';
import { LOADOUT_SLOT_NAMES, equippedOption, loadoutOf, optionArtId, type LoadoutSlot } from '../loadout/model';
import { itemPicture, researchPicture } from '../art/artView';
import type { SoldierRecord } from '../../squad/contract';
import { renderBarracks } from './barracksView';
import { renderOps } from './opsView';
import { renderEngineering } from './engineeringView';
import { renderLab } from './labView';
import { renderTraining } from './trainingView';
import { hangarSummary } from '../hangar/model';
import { pilotsWaiting } from './pilotBarracks';
import './launch.css';
import './basePhone.css';
import { findSquadSpecialty } from '../../content/squadSpecialties';
import { MECH_GUN, MECH_GUN_NAME, MECH_SUIT_NAMES, findMechAbility, mechAbilityIds } from '../../content/mech';
import { findPsiAbility, psiAbilitiesOf } from '../../content/psi';
import { gunStats } from '../../content/guns';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { squadIcon } from '../squads/icons';
import { emblemColor, levelTag, sortieStrip, squadCrest } from '../squads/perks';
import { squadLineup } from '../squads/scene';
import { renderSquads } from '../squads/view';
import { deployBlockText, fillCandidates, restText, slotBenefit, slotSwaps, slotsUntouched, sortiePerks, squadMembers, type SlotSwap } from '../squads/model';
import { fatigueStage } from '../../content/fatigue';
import { jobName } from './mechView';
import { pixelImg } from '../command/pixel';
import { NAV_ICONS, noticeFacility, type NavIconId } from './navIcons';
import { type BaseCallbacks, type BaseRenderOptions, rosterSubject, el, button, classBadge, fatigueTag, rankBadge, sectionHead, tacticsBlock } from './viewParts';

// 다른 화면(디브리핑·패배·엔딩)이 view 에서 가져가던 이름은 그대로 둔다
export { button, classBadge, el, rankBadge } from './viewParts';
export type { BaseCallbacks, BaseRenderOptions } from './viewParts';

export const TAB_ORDER: readonly BaseTab[] = ['hub', 'ops', 'barracks', 'engineering', 'lab', 'training', 'hangar', 'squads', 'launch'];

export const TAB_NAMES: Record<BaseTab, string> = {
  hub: '기지 건설',
  ops: '작전실',
  barracks: '병영',
  engineering: '정비소',
  lab: '연구실',
  training: '장교 훈련소',
  hangar: '격납고',
  squads: '분대',
  launch: '출격 준비',
};

function difficultyPips(d: 1 | 2 | 3): HTMLElement {
  const w = el('span', 'pips', undefined, { title: DIFFICULTY_NAMES[d] });
  for (let i = 1; i <= 3; i++) w.append(el('i', i <= d ? 'on' : undefined));
  return w;
}

// ---------- 공통 틀 ----------

/** 기지 화면 전체. 이전 DOM 을 버리고 새로 만든다(메뉴 화면이라 비용이 작다). */
export function renderBase(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const root = el('div', 'base', undefined, { 'data-tab': ui.tab });
  root.append(renderTopBar(vm, cb), renderNav(vm, ui, cb));
  const main = el('main', 'base-main');
  if (vm.notices && vm.notices.length > 0) {
    const n = el('div', 'base-notices', undefined, { role: 'status' });
    n.append(el('span', 'term-label', '■ 본부 알림'));
    for (const t of vm.notices) n.append(noticeChip(vm, t, opts));
    // 방금 끝난 연구는 그림으로도 알리고, 누르면 연구실에서 보고서를 연다
    for (const id of vm.finishedResearch ?? []) {
      const pic = researchPicture(id, { label: true });
      if (!pic || !cb.onPickResearch) continue;
      const b = button('', () => cb.onPickResearch?.(id), 'ui-btn notice-research');
      b.dataset.finished = id;
      b.append(pic, el('span', undefined, '보고서 보기'));
      n.append(b);
    }
    main.append(n);
  }
  main.append(renderTab(vm, ui, cb, opts));
  root.append(main);
  return root;
}

/** 메뉴·알림의 16×16 도트 아이콘 (화면 2배 = 32px) */
function navIcon(id: NavIconId, className = 'nav-icon'): HTMLImageElement {
  return pixelImg(`nav-${id}`, NAV_ICONS[id], 2, className);
}

/** 본부 알림 칩: 대원 이야기면 초상, 시설 이야기면 그 시설 아이콘을 앞에 둔다 */
function noticeChip(vm: BaseViewModel, text: string, opts: BaseRenderOptions): HTMLElement {
  const chip = el('span', 'chip extract');
  const who = vm.roster.find((s) => text.includes(s.name));
  const face = who ? opts.portrait?.(who.classId, who.loadout.weaponTier, rosterSubject(who)) : null;
  const facility = face ? null : noticeFacility(text);
  if (face) face.classList.add('notice-pic');
  const pic = face ?? (facility ? navIcon(facility, 'notice-pic') : null);
  if (pic) {
    chip.classList.add('with-art');
    chip.append(pic);
  }
  chip.append(text);
  return chip;
}

function renderTopBar(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const bar = el('header', 'base-top');
  const name = el('div', 'base-name');
  name.append(el('span', 'term-label', '■ 기지 단말기'), el('strong', undefined, vm.baseName));
  const mats = el('div', 'base-mats');
  for (const m of ['sample', 'alloy', 'core'] as const) {
    const c = el('span', `mat mat-${m}`);
    const pic = itemPicture(m, { size: 'icon' });
    if (pic) c.append(pic);
    const text = el('span', 'mat-text');
    text.append(el('span', 'mat-name', MATERIAL_NAMES[m]), el('b', undefined, String(vm.materials[m])));
    c.append(text);
    mats.append(c);
  }
  const threat = el('div', 'base-threat', undefined, { title: '위협도: 높을수록 외계체가 거세진다' });
  threat.append(el('span', 'term-label', `위협도 ${vm.threat} / ${vm.threatMax}`));
  const meter = el('div', 'threat-meter');
  for (let i = 0; i < vm.threatMax; i++) meter.append(el('i', i < vm.threat ? (i >= vm.threatMax * 0.7 ? 'on hot' : 'on') : undefined));
  threat.append(meter);
  const story = el('span', 'chip goal', vm.storyProgress);
  bar.append(name, mats, threat, story, button('타이틀로', () => cb.onExit(), 'base-exit'));
  return bar;
}

function navBadge(vm: BaseViewModel, tab: BaseTab): string | null {
  const psi = vm.enhance?.psi?.gifted.filter((g) => g.choices.length > 0).length ?? 0;
  const waiting = vm.promotions.length + (vm.classChoice?.pending.length ?? 0) + psi;
  if (tab === 'barracks' && waiting > 0) return String(waiting);
  const perks = pilotsWaiting(vm.hangarCampaign);
  if (tab === 'hangar' && perks > 0) return String(perks);
  if (tab === 'ops' && vm.missions.length > 0) return String(vm.missions.length);
  return null;
}

function renderNav(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const nav = el('nav', 'base-nav');
  if (cb.onOpenCommand) {
    const globe = button('', () => cb.onOpenCommand?.(), 'nav-item nav-globe');
    globe.title = '지구본으로 (G 또는 Esc)';
    globe.append(navIcon('globe'), el('span', 'nav-name', '지구본'), el('span', 'nav-key', 'G'));
    nav.append(globe);
  }
  TAB_ORDER.forEach((tab, i) => {
    const b = button('', () => cb.onTab(tab), `nav-item${ui.tab === tab ? ' active' : ''}`);
    b.dataset.tab = tab;
    b.append(navIcon(tab), el('span', 'nav-name', TAB_NAMES[tab]));
    const badge = navBadge(vm, tab);
    if (badge) b.append(el('span', 'nav-badge', badge));
    b.append(el('span', 'nav-key', `${i + 1}`));
    if (ui.tab === tab) b.setAttribute('aria-current', 'page');
    nav.append(b);
  });
  return nav;
}

function renderTab(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  switch (ui.tab) {
    case 'hub':
      return renderHub(cb);
    case 'ops':
      return renderOps(vm, ui, cb, opts);
    case 'barracks':
      return renderBarracks(vm, ui, cb, opts);
    case 'engineering':
      return renderEngineering(vm, ui, cb);
    case 'lab':
      return renderLab(vm, ui, cb);
    case 'training':
      return renderTraining(vm, ui, cb);
    case 'hangar':
      return renderHangarTab(vm, cb);
    case 'squads':
      return renderSquads(vm, ui, cb, opts);
    case 'launch':
      return renderLaunch(vm, ui, cb, opts);
  }
}

/** 격납고 (결정 89): 내용은 presentation/hangar 의 HangarView 가 그린다 */
function renderHangarTab(vm: BaseViewModel, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section hangar');
  const panel = cb.hangarPanel?.() ?? null;
  sec.append(sectionHead('격납고', vm.hangarCampaign ? hangarSummary(vm.hangarCampaign) : undefined), panel ?? el('p', 'ui-card is-quiet', '격납고 정보가 없다.'));
  return sec;
}

// ---------- 기지 건설 ----------

/** 기지 건설 (결정 93): 단면도·굴착·건설·전력·대기열만 둔다. 내용은 presentation/basebuild 가 그린다 */
function renderHub(cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section hub');
  const panel = cb.buildPanel?.() ?? null;
  if (panel) sec.append(panel);
  else sec.append(sectionHead('기지 건설'), el('p', 'ui-card is-quiet', '기지 건설 정보가 없다.'));
  return sec;
}

// ---------- 작전실: opsView.ts ----------

// ---------- 출격 준비 ----------

/** 장비 그림 칸: 누르면 그 칸이 열린 장비 창 (병영과 같은 창, 결정 67). 막힌 이유와 바꾸기는 창이 맡는다 */
function gearTile(s: SoldierRecord, slot: LoadoutSlot, o: LoadoutOption | undefined, cb: BaseCallbacks): HTMLElement {
  const label = LOADOUT_SLOT_NAMES[slot];
  const b = button('', () => cb.onOpenLoadout?.(s.id, slot), `gear-tile equip-${slot}`, !cb.onOpenLoadout);
  b.dataset.equip = slot;
  b.dataset.value = o?.key ?? '';
  b.title = `${label} 바꾸기${o ? ` — ${o.desc}` : ''}`;
  b.setAttribute('aria-label', `${s.name} ${label}: ${o?.name ?? '비움'} — 바꾸기`);
  const art = el('span', `gear-art gear-art-${slot}`);
  const id = o ? optionArtId(o) : null;
  const pic = id ? itemPicture(id, { size: slot === 'weapon' ? 'wide' : 'icon' }) : null;
  if (pic) art.append(pic);
  const text = el('span', 'gear-text');
  text.append(el('span', 'term-label', label), el('strong', undefined, o?.name ?? '비움'));
  b.append(art, text);
  return b;
}

/** 대원 고르기 단추 (초상을 누르면 명단 초상 창, 출격 준비 그림 중심) */
function pickButton(index: number, cb: BaseCallbacks, label: string): HTMLButtonElement {
  const b = button('', () => cb.onPickSoldier?.(index), 'slot-pick-btn', !cb.onPickSoldier);
  b.dataset.pick = String(index);
  b.setAttribute('aria-label', label);
  b.title = label;
  return b;
}

const TIER_SHORT: Record<SoldierRecord['loadout']['weaponTier'], string> = { conventional: '재래식', laser: '레이저', pulse: '펄스' };

/** 능력 그림 한 칸 (전투 카드와 같은 12×12 그림 글자). 그림이 없는 능력은 건너뛴다 */
function abilityMark(icon: string, name: string): HTMLElement | null {
  const c = abilityIconCanvas(icon);
  if (!c) return null;
  c.classList.add('slot-ab-icon');
  c.title = name;
  return c;
}

/** 기갑병의 장비 칸: 총 대신 기관포, 방어구 대신 슈트, 소형 장비 대신 슈트의 능력. 누르면 기갑 개조 창이 열린다 */
function mechTile(s: SoldierRecord, kind: 'cannon' | 'suit' | 'skills', label: string, name: string, art: (HTMLElement | null)[], cb: BaseCallbacks): HTMLElement {
  const b = button('', () => (cb.onOpenEnhance ? cb.onOpenEnhance(s.id, 'mech') : cb.onOpenLoadout?.(s.id)), `gear-tile mech-tile mech-${kind}`, !cb.onOpenEnhance && !cb.onOpenLoadout);
  b.dataset.mech = kind;
  b.title = `${label}: ${name} — 기갑 개조 창 열기`;
  b.setAttribute('aria-label', `${s.name} ${label}: ${name}`);
  const box = el('span', `gear-art gear-art-${kind === 'cannon' ? 'weapon' : kind === 'suit' ? 'armor' : 'skills'}`);
  box.append(...art.filter((x) => x !== null));
  const text = el('span', 'gear-text');
  // 슈트 능력은 그림이 곧 이름이다: 이름을 한 줄에 늘어놓으면 '막아서…'로 잘려, 이름표만 두고 이름은 그림마다 가리켜 읽는다
  text.append(el('span', 'term-label', label));
  if (kind !== 'skills') text.append(el('strong', undefined, name));
  b.append(box, text);
  return b;
}

function mechBoxes(s: SoldierRecord, mech: NonNullable<NonNullable<SoldierRecord['enhance']>['mech']>, cb: BaseCallbacks): [HTMLElement, HTMLElement] {
  const suit = Math.max(1, mech.suit) as 1 | 2 | 3;
  const wBox = el('div', 'slot-weapon');
  wBox.append(mechTile(s, 'cannon', '기관포', `${TIER_SHORT[mech.weaponTier]} ${MECH_GUN_NAME}`, [itemPicture(`mech_cannon_${mech.weaponTier}`, { size: 'wide' })], cb));
  const stats = el('div', 'weapon-stat gun-stats');
  for (const c of gunStatChips(gunStats(MECH_GUN, mech.weaponTier))) stats.append(el('span', 'gun-stat', c.text, { 'data-stat': c.key }));
  const info = el('div', 'gun-info');
  info.append(stats);
  wBox.append(info);
  const skills = mechAbilityIds({ suit, picks: mech.picks }, s.classId).flatMap((id) => findMechAbility(id) ?? []);
  const gBox = el('div', 'slot-gear');
  gBox.append(
    mechTile(s, 'suit', '슈트', MECH_SUIT_NAMES[suit], [itemPicture(`mech_suit_${suit}`, { size: 'icon' })], cb),
    mechTile(s, 'skills', '슈트 능력', skills.map((a) => a.name).join(' · '), skills.map((a) => abilityMark(a.icon, a.name)), cb),
  );
  return [wBox, gBox];
}

/**
 * 감응병 표시: 초상 아래에 얹는 보라 띠. 단계마다 능력이 하나씩이라 능력 그림의 수가 곧 단계다.
 * 이름 옆 줄은 장비 단추와 피로로 이미 차 있어, 칸 높이를 늘리지 않으려고 초상에 얹는다 (결정 52: 6명 한 화면)
 */
function psiTag(psi: NonNullable<NonNullable<SoldierRecord['enhance']>['psi']>): HTMLElement {
  const defs = psiAbilitiesOf(psi).flatMap((id) => findPsiAbility(id) ?? []);
  const text = `감응 ${psi.level}단계 — ${defs.map((a) => a.name).join(', ')}`;
  const tag = el('span', 'slot-psi', undefined, { title: text, role: 'img', 'aria-label': text, 'data-psi': String(psi.level) });
  tag.append(el('span', 'slot-psi-mark', '감'));
  for (const a of defs) {
    const mark = abilityMark(a.icon, a.name);
    if (mark) tag.append(mark);
  }
  return tag;
}

/** 지친 대원의 칸에 붙는 줄: 대신 나갈 쉰 분대원의 얼굴·이름·상태. 누르면 그 칸만 바뀐다 (19 문서 8절) */
function swapOffer(index: number, x: SlotSwap, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const s = x.in;
  const b = button('', () => cb.onSwapRested?.(index), 'slot-swap', !cb.onSwapRested);
  b.dataset.swap = String(index);
  const stage = fatigueStage(s.fatigue);
  const label = `${index + 1}번 칸: ${x.out.name}(${fatigueStage(x.out.fatigue).name}) 대신 ${s.name}(${jobName(s)}, ${stage.name}) 내보내기`;
  b.setAttribute('aria-label', label);
  b.title = `${label}. ${x.out.name}은 쉬면서 회복한다`;
  const who = el('span', 'slot-swap-who');
  who.append(classBadge(s.classId, s.enhance), el('strong', undefined, s.name), rankBadge(s.rank));
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  b.append(el('span', 'slot-swap-lead', '대신 나갈 사람'), ...(face ? [face] : []), who, fatigueTag(s) ?? el('span', 'fatigue-tag is-fresh', stage.name));
  if (!x.sameRole) b.append(el('span', 'slot-swap-role', '병과가 다르다'));
  b.append(el('span', 'slot-swap-go', '바꾸기'));
  return b;
}

function slotCard(vm: BaseViewModel, ui: BaseUiState, index: number, cb: BaseCallbacks, opts: BaseRenderOptions, leader: string | null, acting: string | null = null, rested?: SlotSwap): HTMLElement {
  const id = ui.slots[index] ?? null;
  const s = id ? vm.roster.find((x) => x.id === id) : undefined;
  const card = el('div', `slot-card${s ? '' : ' empty'}${s && s.id === leader ? ' leader' : ''}`);
  card.dataset.slot = String(index);
  card.append(el('span', 'slot-no', `${index + 1}`));
  if (!s) {
    const add = pickButton(index, cb, `${index + 1}번 칸에 대원 배치`);
    add.classList.add('slot-add');
    add.append(el('span', 'slot-add-mark', '+', { 'aria-hidden': 'true' }), el('span', undefined, '대원 배치'));
    const whoBox = el('div', 'slot-who');
    whoBox.append(add, el('p', 'ui-text', '빈 칸 — 초상을 눌러 대원을 고르세요'));
    card.append(whoBox);
    return card;
  }
  // 대원: 초상을 누르면 대원 바꾸기 (결정 52의 초상 먼저). 이름 아래 병과·계급·핵심 수치
  const head = el('div', 'slot-head slot-who');
  const swap = pickButton(index, cb, `${index + 1}번 칸 대원 바꾸기 (지금 ${s.name})`);
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) swap.append(portrait);
  else swap.append(classBadge(s.classId));
  const psi = s.enhance?.psi;
  if (psi && psi.level > 0) swap.append(psiTag(psi));
  swap.append(el('span', 'slot-pick-hint', '바꾸기'));
  head.append(swap);
  const t = el('div', 'slot-id');
  const nameLine = el('div', 'slot-name');
  nameLine.append(classBadge(s.classId, s.enhance), el('strong', undefined, s.name), rankBadge(s.rank));
  if (s.id === leader) nameLine.append(el('span', 'leader-mark chip goal', '분대장'));
  else if (s.id === acting) nameLine.append(el('span', 'leader-mark acting-mark chip', '지휘 대행', { title: '장교가 없어 병장이 지휘를 대행한다' }));
  // 수치는 칸마다 따로 두어 좁아도 잘리지 않고 줄을 바꾼다
  const stats = el('div', 'slot-stats ui-num', undefined, { title: `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}` });
  const cells = soldierCells(s);
  for (const [k, v] of [['체력', cells ? cellPips(cells) : String(s.maxHp)], ['조준', String(s.aim)], ['기동', String(s.mobility)]] as const) {
    const chip = el('span', 'slot-stat');
    chip.append(el('i', undefined, k), ' ', v);
    stats.append(chip);
  }
  t.append(nameLine, stats);
  // 피로는 장비 단추와 한 줄에 두어 칸 높이를 늘리지 않는다 (결정 52: 6명 한 화면)
  const tools = el('div', 'slot-tools');
  if (cb.onOpenLoadout) {
    const open = button('장비 창', () => cb.onOpenLoadout?.(s.id), 'ui-btn open-loadout');
    open.dataset.loadout = s.id;
    open.title = '장비 창 열기 (총·방어구·소형 장비·표적)';
    tools.append(open);
  }
  const tired = fatigueTag(s);
  if (tired) tools.append(tired);
  // 지친 대원만: 쉬면 며칠 뒤 정상인지. 안 지친 대원의 칸은 그대로 둔다
  const rest = fatigueStage(s.fatigue).id === 'fresh' ? null : restText(s);
  if (rest) tools.append(el('span', 'slot-rest', `쉬면 ${rest}`));
  if (tools.childElementCount > 0) t.append(tools);
  head.append(t);
  card.append(head);
  const offer = rested ? [swapOffer(index, rested, cb, opts)] : [];
  if (rested) card.classList.add('has-swap');
  const mech = s.enhance?.mech;
  if (mech) {
    card.append(...mechBoxes(s, mech, cb), tacticsBlock(s, cb), ...offer);
    return card;
  }
  // 장비: 그림 칸을 누르면 그 칸이 열린 장비 창. 선택지와 막힌 이유는 병영 장비 창과 같은 목록이다 (결정 67)
  const gear = loadoutOf(vm, s);
  const guns = vm.gunOptions?.[s.id];
  const wBox = el('div', 'slot-weapon');
  wBox.append(gearTile(s, 'weapon', equippedOption(gear, 'weapon'), cb));
  const held = guns?.find((o) => o.equipped);
  if (held) {
    // 비교 기준: 같은 단계의 병과 기본 총 (지금 총이 기본 총이면 비교 없음)
    const base = guns?.find((o) => o.tier === held.tier && findGun(o.gun)?.standard && o.gun !== held.gun);
    wBox.append(gunInfo(held, base));
  } else {
    const ws = weaponStatText(vm.weaponStats?.[CLASS_WEAPON_KIND[s.classId]]);
    if (ws) wBox.append(el('span', 'term-label weapon-stat', ws));
  }
  const gBox = el('div', 'slot-gear');
  gBox.append(gearTile(s, 'armor', equippedOption(gear, 'armor'), cb), gearTile(s, 'item', equippedOption(gear, 'item'), cb));
  card.append(wBox, gBox, tacticsBlock(s, cb), ...offer);
  return card;
}

/** 들고 있는 총의 수치 칸과 성격 (결정 52: 병과 기본 총과 비교해 ▲ 나음 / ▼ 못함). borrowed 면 임시 수치 표시 */
function gunInfo(o: GunOptionView, base?: GunOptionView): HTMLElement {
  const box = el('div', 'gun-info');
  const stats = el('div', 'weapon-stat gun-stats', undefined, { title: base ? `${base.name} 대비 ▲ 나음 · ▼ 못함` : gunStatsText(o.stats, o.perShell) });
  for (const c of gunStatChips(o.stats, o.perShell, base?.stats)) {
    const chip = el('span', `gun-stat${c.delta ? ` ${c.delta}` : ''}`, undefined, { 'data-stat': c.key });
    chip.append(c.text);
    if (c.delta) chip.append(el('b', 'gun-delta', c.delta === 'up' ? '▲' : '▼'));
    stats.append(chip);
  }
  // 수치 옆 한 줄은 성격 설명보다 "언제 좋은가"를 보인다 (19 문서 3절). 설명은 툴팁으로 남긴다
  box.append(stats, el('span', 'gun-desc', findGun(o.gun)?.good ?? o.desc, { title: o.desc }));
  if (o.stats.borrowed) box.append(el('span', 'gun-borrowed', '수치 임시: 같은 계열 기본 총 기준'));
  return box;
}

/** 분대 고르기 줄: 분대, 혜택을 받는지와 이유, 자리를 비운 대원, 빈칸 채우기 */
function squadRow(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, swaps: readonly SlotSwap[]): HTMLElement | null {
  const squad = vm.squads?.find((q) => q.id === ui.squadId);
  if (!vm.squads || !squad) return null;
  const row = el('div', 'launch-squad');
  const tabs = el('div', 'sq-tabs', undefined, { role: 'group', 'aria-label': '출격할 분대' });
  for (const q of vm.squads) {
    const members = squadMembers(vm, q);
    const b = button('', () => cb.onPickSquad?.(q.id), `sq-tab${q.id === squad.id ? ' on' : ''}`, !cb.onPickSquad);
    b.dataset.squad = q.id;
    b.setAttribute('aria-pressed', String(q.id === squad.id));
    b.append(squadCrest(q));
    // 분대 메뉴와 같은 전신 그림. 분대가 많으면 줄이 넘치므로 고른 분대만 보인다
    if (q.id === squad.id || vm.squads.length <= 2) b.append(squadLineup(members));
    b.append(el('strong', undefined, q.name));
    const sp = findSquadSpecialty(q.specialty);
    if (sp) {
      const icon = squadIcon(sp.id, emblemColor(q));
      icon.title = `특기: ${sp.name} — ${sp.skill.name}`;
      b.append(icon);
    }
    b.append(levelTag(q.points), el('span', 'ui-num', `${members.filter(isDeployable).length}/${members.length}`, { title: '출격할 수 있는 대원 / 분대원' }));
    b.title = `${q.name} — 출격할 수 있는 대원 ${members.filter(isDeployable).length}명`;
    tabs.append(b);
  }
  // 켜진 것 셋: 고유 스킬, 지휘 명령, 계급 보너스. 섞이면 빗금으로 꺼진 것을 보인다
  const benefit = sortieStrip(vm, ui.slots);
  const on = benefit.classList.contains('is-on');
  const fill = el('div', 'sq-fill');
  const open = ui.slots.filter((id) => id === null).length;
  if (open > 0 && fillCandidates(vm, squad.id, ui.slots).length > 0) {
    const b = button(`빈칸 ${open}개 채우기`, () => cb.onFillVacancies?.(), 'ui-btn sq-fill-btn');
    b.title = '예비 인원, 다른 분대 순으로 채운다. 다른 대원이 섞이면 분대 혜택이 꺼진다';
    fill.append(b);
  }
  // 지친 대원을 쉰 분대원으로 한 번에 바꾼다. 바꿀 사람이 없으면 아래 안내 줄에 까닭을 적는다
  if (swaps.length > 0) {
    const b = button(`쉰 대원으로 바꾸기 ${swaps.length}명`, () => cb.onSwapRested?.(), 'ui-btn sq-swap-btn', !cb.onSwapRested);
    b.title = swaps.map((x) => `${x.slot + 1}번 칸 ${x.out.name} → ${x.in.name}`).join(', ');
    fill.append(b);
  }
  if (!slotsUntouched(vm, squad.id, ui.slots)) fill.append(button('분대원으로 되돌리기', () => cb.onPickSquad?.(squad.id), 'ui-btn ghost sq-reset-btn'));
  // 둘째 줄: 혜택 | 쉬는 분대원 | 빈칸 채우기. 분대 단추가 첫 줄을 다 쓴다 (분대 넷도 한 줄)
  const perks = el('div', 'launch-perks');
  perks.append(benefit);
  row.append(tabs, perks);
  const out = squadMembers(vm, squad).filter((s) => !isDeployable(s));
  const worn = ui.slots.filter((id) => fatigueStage(vm.roster.find((s) => s.id === id)?.fatigue).id !== 'fresh').length;
  const noSwap = worn > 0 && swaps.length === 0 ? `지친 대원 ${worn}명 — 대신 나갈 쉰 분대원이 없다` : '';
  if (open > 0 || out.length > 0 || noSwap) {
    const why = out.length > 0 ? `쉬는 분대원: ${out.map((s) => `${s.name}(${deployBlockText(s)})`).join(', ')}` : open > 0 ? `${squad.name}에 더 나갈 대원이 없다` : '';
    const vacancy = open > 0 ? `빈자리 ${open}칸 — ${why}.${on ? ' 비운 채로 나가도 분대 혜택은 그대로다' : ''}` : why;
    const text = [noSwap, vacancy].filter((x) => x).join(' · ');
    // 혜택 줄의 오른쪽에 한 줄로 둔다. 길어서 잘리면 가리켜 읽는다
    perks.append(el('p', 'sq-absent', text, { title: text }));
  }
  if (fill.childElementCount > 0) perks.append(fill);
  return row;
}

function renderLaunch(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section launch');
  const mission = vm.missions.find((m) => m.id === ui.missionId);
  // 머리줄 오른쪽에 출격 버튼과 문제 목록 (결정 52: 아래 고정 바를 없애 6명 칸이 한 화면에 들어오게)
  const head = sectionHead('출격 준비', mission ? `${mission.title} · ${MISSION_KIND_NAMES[mission.kind]} · ${mission.region}` : '작전이 선택되지 않았습니다');
  head.classList.add('launch-head');
  // 분대 줄이 들어가면 작전 이름과 목표를 제목 옆에 모아 6명 칸이 한 화면에 들어오게 한다
  if (vm.squads) head.classList.add('is-compact');
  sec.append(head);
  // 다른 분대가 섞이면 분대장 보너스가 없으므로 분대장 표시도 하지 않는다 (결정 80)
  const leader = vm.squads ? slotBenefit(vm, ui.slots).leaderId : squadLeaderId(vm.roster, ui.slots);
  // 장교가 없으면 병장이 지휘를 대행한다 (18 문서 4.3)
  const command = vm.squads ? sortiePerks(vm, ui.slots.flatMap((id) => vm.roster.find((s) => s.id === id) ?? [])).command : null;
  const acting = command?.acting ? command.leader.id : null;
  const info = el('div', 'launch-info');
  if (mission) {
    const brief = el('div', 'launch-brief');
    brief.append(el('span', 'ui-label', '목표'), el('span', undefined, missionGoal(mission)), difficultyPips(mission.difficulty));
    if (vm.squads) head.append(brief);
    else info.append(brief);
  }
  if (!vm.squads) info.append(
    el(
      'p',
      `launch-leader ${leader ? 'tone-goal' : 'subtitle'}`,
      leader
        ? `분대장: ${vm.roster.find((s) => s.id === leader)!.name} — 활동 중이면 분대 전체가 지휘 보너스를 받는다`
        : '분대장 없음 — 장교(소위 이상)를 배치하면 지휘 보너스를 받는다',
    ),
  );
  const support = launchSupport(vm, mission);
  if (support > 0) info.append(el('p', 'launch-support tone-ally', `협약 지원 대원 ${support}명이 함께 간다 — 명단에는 남지 않는다. 우리 대원 없이도 출격할 수 있다`));
  if (info.childElementCount > 0) sec.append(info);
  const swaps = ui.squadId ? slotSwaps(vm, ui.squadId, ui.slots) : [];
  const picker = squadRow(vm, ui, cb, swaps);
  if (picker) sec.append(picker);
  const slots = el('div', 'slot-grid');
  for (let i = 0; i < SQUAD_SIZE.max; i++) {
    if (i < vm.squadSize) slots.append(slotCard(vm, ui, i, cb, opts, leader, acting, swaps.find((x) => x.slot === i)));
    else {
      const locked = el('div', 'slot-card locked');
      locked.append(el('span', 'slot-no', `${i + 1}`), el('p', 'subtitle', '잠김 — 장교 훈련소에서 분대 확장'));
      slots.append(locked);
    }
  }
  const check = checkLaunch(vm, ui);
  const foot = el('div', 'launch-foot');
  if (!check.ok) {
    const probs = el('ul', 'launch-problems');
    for (const p of check.problems) probs.append(el('li', 'tone-danger', p));
    foot.append(probs);
  }
  const go = el('div', 'buttons');
  // 지구본에서 작전을 골라 왔으면 지구본으로 돌아간다. 작전실은 왼쪽 메뉴에 있다 (결정 93)
  const back = cb.onOpenCommand;
  go.append(back ? button('지구본으로', () => back(), 'launch-back') : button('작전실로', () => cb.onTab('ops'), 'launch-back'), button('출격', () => cb.onLaunch(), 'primary launch-go', !check.ok));
  foot.append(go);
  head.append(foot);
  sec.append(slots);
  return sec;
}

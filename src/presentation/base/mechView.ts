// 기갑병 화면 데이터 (강화 병사 09 4절): 캠페인 → 병영의 개조 칸과 정비소의 기갑 작업대가 읽는 값. 순수 함수이고 DOM 을 모른다.
import { BALANCE } from '../../content/balance';
import { abilityName, everyNth, withCellText } from '../../content/cellText';
import { findAbility } from '../../content/classes';
import { CLASS_NAMES, itemName } from '../../content/content';
import { findGene } from '../../content/genes';
import { MECH_GUN_NAME, MECH_NAME, MECH_SUIT_NAMES, findMechAbility, mechAbilityIds, mechOptions, mechTrace, type MechSuitTier } from '../../content/mech';
import { RESEARCH } from '../../content/research';
import { MATERIAL_IDS } from '../../meta/campaign';
import { META_ERROR_TEXT, enhanceJobOf, isUnlocked, mechConvertInfo, mechWorkshop, type CampaignState, type MechWork } from '../../meta';
import type { ResourceBag, SoldierRecord, UnlockId, WeaponTier } from '../../squad/contract';
import { soldierCells } from '../cells/soldierCells';
import { triggerText } from '../skilltree/model';

export interface CostRow {
  key: string;
  need: number;
  have: number;
}

export interface MechOptionView {
  /** 능력 ID. 장면 그림(presentation/stage)의 ID 이기도 하다 */
  id: string;
  name: string;
  desc: string;
  /** 언제 나가는가 한 줄 */
  when: string;
  /** 아이콘 ID (hud/abilityIcons). 없으면 빈 글 */
  icon: string;
}

/** 바뀌는 수치 한 줄 */
export interface MechStatLine {
  label: string;
  from: string;
  to: string;
}

/** 개조할 수 있는(또는 조건이 모자란) 대원 */
export interface MechCandidateView {
  days: number;
  cost: CostRow[];
  /** 원래 병과 이름 */
  from: string;
  /** 슈트를 입으면 누구나 얻는 것: 막아서기, 기관포, 원래 병과의 흔적 */
  gains: MechOptionView[];
  /** 지금 몸 → 1단계 슈트의 수치 */
  stats: MechStatLine[];
  /** 잃는 병과 능력 (아이콘으로 보인다) */
  lost: { id: string; name: string; icon: string }[];
  options: MechOptionView[];
  /** 개조하면 잃는 것. 줄마다 한 가지 */
  losses: string[];
  /** 그대로 남는 것 */
  keeps: string;
  /** 막힌 이유 (없으면 시작할 수 있다) */
  block: string | null;
}

/** 정비소에서 만들 것 하나 */
export interface MechWorkView {
  name: string;
  cost: CostRow[];
  block: string | null;
  /** 지금 → 만든 뒤의 수치 */
  changes: MechStatLine[];
}

export interface MechUnitView {
  id: string;
  name: string;
  from: string;
  /** 0 = 슈트를 잃었다 */
  suit: number;
  suitName: string;
  abilities: MechOptionView[];
  cannon: string;
  /** 지금 기관포 단계 */
  cannonTier: WeaponTier;
  /** 기관포가 하는 일 (장면과 한 줄). 다 올린 기관포 칸이 보인다 */
  gun: MechOptionView;
  nextSuit: (MechWorkView & { tier: MechSuitTier; rebuild: boolean; options: MechOptionView[] }) | null;
  nextCannon: (MechWorkView & { tier: WeaponTier }) | null;
}

export interface MechBayView {
  /** 기갑 연구실이 해금됐거나 기갑병이 있다. 아니면 화면에 아무것도 그리지 않는다 */
  open: boolean;
  candidates: Record<string, MechCandidateView>;
  /** 개조 중인 대원 → 남은 날 */
  jobs: Record<string, { daysLeft: number; days: number; pick?: MechOptionView }>;
  units: MechUnitView[];
}

const TIER_NAMES: Record<WeaponTier, string> = { conventional: '재래식', laser: '레이저', pulse: '펄스' };

/** 표시용 병과 이름: 기갑병이면 기갑병, 아니면 병과 */
export function jobName(s: Pick<SoldierRecord, 'classId' | 'enhance'>): string {
  return s.enhance?.mech ? MECH_NAME : CLASS_NAMES[s.classId];
}

/** 슈트를 잃어 출격할 수 없는 기갑병인가 */
export function suitMissing(s: Pick<SoldierRecord, 'enhance'>): boolean {
  return s.enhance?.mech?.suit === 0;
}

function costRows(c: CampaignState, bag: ResourceBag): CostRow[] {
  return Object.entries(bag).map(([key, n]) => ({ key, need: n ?? 0, have: (MATERIAL_IDS as readonly string[]).includes(key) ? c.materials[key as keyof CampaignState['materials']] : (c.stores[key] ?? 0) }));
}

function lackText(rows: readonly CostRow[]): string {
  return `재료 부족: ${rows.filter((r) => r.have < r.need).map((r) => `${itemName(r.key)} ${r.need - r.have}`).join(', ')}`;
}

/** 능력 한 줄: 이름, 설명, 언제, 아이콘. 글은 체력 칸 규칙에 맞춘 것 */
function ability(id: string): MechOptionView {
  const a = withCellText(findMechAbility(id)!);
  const sec = a.trigger.kind === 'cooldown' ? `${a.trigger.cooldownSec}초마다 · ` : '';
  const when = MECH_WHEN[id];
  return { id, name: a.name, desc: a.description, when: when ? (id === 'mech_guard' ? when : sec + when) : triggerText(a), icon: a.icon ?? '' };
}

/** 언제 나가는가: 병과 능력의 공통 조건 글은 기갑병의 수치와 달라서 여기서 수치로 적는다 [잠정]. 없는 것(흔적)은 공통 글을 쓴다 */
const M = BALANCE.mech;
const MECH_WHEN: Readonly<Record<string, string>> = {
  mech_guard: `맞을 때마다 등 하나 · ${M.guard.charge}개면 내리친다`,
  mech_charge_punch: `반경 ${M.punch.triggerRadius} 안에 적 ${M.punch.triggerCount} 이상`,
  mech_flamer: `반경 ${M.flamer.triggerRadius} 안에 적 ${M.flamer.triggerCount} 이상`,
  mech_grenade: `중간 거리에 적 ${M.grenade.minCluster} 이상이 모이면`,
  mech_repair_mist: '다친 대원이 있으면',
  mech_mines: `적 ${M.mines.senseCount} 이상이 다가오면`,
  mech_shock: `반경 ${M.shock.triggerRadius} 안에 적 ${M.shock.triggerCount} 이상`,
};

const options = (tier: MechSuitTier): MechOptionView[] => mechOptions(tier).map((a) => ability(a.id));

/** 기관포는 능력 표에 없다: 장면(mech_gun)에 붙일 글을 여기 둔다 [잠정] */
const GUN_GAIN: MechOptionView = { id: 'mech_gun', name: MECH_GUN_NAME, desc: '걸으면서도 그대로 퍼부어 가까운 무리를 넓게 쓸어 낸다', when: '늘 쏜다 · 가까운 거리', icon: '' };

/** 그 슈트를 입은 몸의 수치: 체력(칸 규칙이면 칸), 공격 막기, 기동. suit 0 = 슈트 없는 지금 몸 */
function bodyStats(s: SoldierRecord, suit: 0 | MechSuitTier): string[] {
  const rec: SoldierRecord = suit === 0 ? s : { ...s, enhance: { mech: { suit, picks: s.enhance?.mech?.picks ?? [], weaponTier: s.enhance?.mech?.weaponTier ?? 'conventional' } } };
  const stat = suit === 0 ? null : BALANCE.mech.suits[suit];
  const cells = soldierCells(rec);
  const cut = s.defense / 100 + (stat?.armor ?? 0);
  return [
    cells ? `${cells.cells}칸${cells.shield > 0 ? ` + 보호막 ${cells.shield}` : ''}` : String(s.maxHp + (stat?.hp ?? 0)),
    cut > 0 ? everyNth(cut) : '막지 못한다',
    String(Math.round(s.mobility + (stat?.mobility ?? 0))),
  ];
}

function suitChanges(s: SoldierRecord, from: 0 | MechSuitTier, to: MechSuitTier): MechStatLine[] {
  const a = bodyStats(s, from);
  const b = bodyStats(s, to);
  return ['체력', '공격 막기', '기동'].map((label, i) => ({ label, from: a[i], to: b[i] })).filter((x) => x.from !== x.to);
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function cannonChanges(from: WeaponTier, to: WeaponTier): MechStatLine[] {
  const a = BALANCE.weaponTiers[from];
  const b = BALANCE.weaponTiers[to];
  return [
    { label: '피해', from: pct(a.damageMul), to: pct(b.damageMul) },
    { label: '연사', from: pct(1 / a.cooldownMul), to: pct(1 / b.cooldownMul) },
    { label: '탄속', from: pct(a.speedMul), to: pct(b.speedMul) },
  ];
}

function researchFor(unlock: UnlockId): string {
  return RESEARCH.find((r) => r.unlocks.includes(unlock))?.name ?? '필요한 연구';
}

function work(c: CampaignState, name: string, w: MechWork, changes: MechStatLine[]): MechWorkView {
  const cost = costRows(c, w.cost);
  const block = w.block === null ? null : w.block === 'locked' && w.needs ? `연구 필요: ${researchFor(w.needs)}` : w.block === 'no_facility' ? '기갑 연구실이 없다' : w.block === 'not_enough_materials' ? lackText(cost) : META_ERROR_TEXT[w.block];
  return { name, cost, block, changes };
}

function candidate(c: CampaignState, s: SoldierRecord): MechCandidateView | null {
  const info = mechConvertInfo(c, s.id);
  if (!info || s.classId === 'rookie' || s.status === 'enhancing') return null;
  const cost = costRows(c, info.cost);
  const losses = [`${CLASS_NAMES[s.classId]} 능력${info.loss.abilities.length > 0 ? `: ${info.loss.abilities.map(abilityName).join(', ')}` : ''}`, '병과 총, 방어구, 소형 장비 (낀 것은 창고로 돌아간다)'];
  if (info.loss.genes.length > 0) losses.push(`유전자 강화: ${info.loss.genes.map((id) => findGene(id)?.name ?? id).join(', ')}`);
  if (info.loss.psi) losses.push('감응 재능');
  const block = info.block === null ? null : info.block === 'no_facility' ? '기갑 연구실을 먼저 짓는다' : info.block === 'not_enough_materials' ? lackText(cost) : info.block === 'soldier_unavailable' ? '부상이 낫고 기지에 있어야 한다' : META_ERROR_TEXT[info.block];
  const trace = mechTrace(s.classId);
  return {
    days: info.days,
    cost,
    from: CLASS_NAMES[s.classId],
    gains: [ability('mech_guard'), GUN_GAIN, ...(trace ? [ability(trace.id)] : [])],
    stats: suitChanges(s, 0, 1),
    lost: info.loss.abilities.map((id) => ({ id, name: abilityName(id), icon: findAbility(id)?.icon ?? '' })),
    options: options(1),
    losses,
    keeps: '이름, 얼굴, 계급, 능력치, 기록',
    block,
  };
}

function unit(c: CampaignState, s: SoldierRecord): MechUnitView | null {
  const m = s.enhance?.mech;
  const shop = mechWorkshop(c, s.id);
  if (!m || !shop) return null;
  const ids = mechAbilityIds({ suit: Math.max(1, m.suit || m.picks.length) as MechSuitTier, picks: m.picks }, s.classId);
  return {
    id: s.id,
    name: s.name,
    from: CLASS_NAMES[s.classId],
    suit: m.suit,
    suitName: m.suit === 0 ? '슈트 없음' : MECH_SUIT_NAMES[m.suit],
    abilities: ids.map(ability),
    cannon: `${TIER_NAMES[m.weaponTier]} ${MECH_GUN_NAME}`,
    cannonTier: m.weaponTier,
    gun: GUN_GAIN,
    nextSuit: shop.suit && {
      ...work(c, shop.suit.rebuild ? `${MECH_SUIT_NAMES[shop.suit.tier]} 다시 만들기` : MECH_SUIT_NAMES[shop.suit.tier], shop.suit, shop.suit.rebuild ? [] : suitChanges(s, m.suit as MechSuitTier, shop.suit.tier)),
      tier: shop.suit.tier,
      rebuild: shop.suit.rebuild,
      options: shop.suit.rebuild ? [] : options(shop.suit.tier),
    },
    nextCannon: shop.cannon && { ...work(c, `${TIER_NAMES[shop.cannon.tier]} ${MECH_GUN_NAME}`, shop.cannon, cannonChanges(m.weaponTier, shop.cannon.tier)), tier: shop.cannon.tier },
  };
}

export function mechBayView(c: CampaignState): MechBayView {
  const units = c.roster.map((s) => unit(c, s)).filter((u) => u !== null);
  const jobs: MechBayView['jobs'] = {};
  const candidates: MechBayView['candidates'] = {};
  for (const s of c.roster) {
    const job = enhanceJobOf(c, s.id);
    const picked = job?.mech?.pick;
    if (job?.kind === 'mech') jobs[s.id] = { daysLeft: job.daysLeft, days: job.days, ...(picked && findMechAbility(picked) ? { pick: ability(picked) } : {}) };
    const v = candidate(c, s);
    if (v) candidates[s.id] = v;
  }
  return { open: isUnlocked(c, 'facility:mech-lab') || units.length > 0 || Object.keys(jobs).length > 0, candidates, jobs, units };
}

// 기갑병 화면 데이터 (강화 병사 09 4절): 캠페인 → 병영의 개조 칸과 정비소의 기갑 작업대가 읽는 값. 순수 함수이고 DOM 을 모른다.
import { abilityName, withCellText } from '../../content/cellText';
import { CLASS_NAMES, itemName } from '../../content/content';
import { findGene } from '../../content/genes';
import { MECH_GUN_NAME, MECH_NAME, MECH_SUIT_NAMES, findMechAbility, mechAbilityIds, mechOptions, type MechSuitTier } from '../../content/mech';
import { RESEARCH } from '../../content/research';
import { MATERIAL_IDS } from '../../meta/campaign';
import { META_ERROR_TEXT, enhanceJobOf, isUnlocked, mechConvertInfo, mechWorkshop, type CampaignState, type MechWork } from '../../meta';
import type { ResourceBag, SoldierRecord, UnlockId, WeaponTier } from '../../squad/contract';

export interface CostRow {
  key: string;
  need: number;
  have: number;
}

export interface MechOptionView {
  id: string;
  name: string;
  desc: string;
}

/** 개조할 수 있는(또는 조건이 모자란) 대원 */
export interface MechCandidateView {
  days: number;
  cost: CostRow[];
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
  nextSuit: (MechWorkView & { rebuild: boolean; options: MechOptionView[] }) | null;
  nextCannon: MechWorkView | null;
}

export interface MechBayView {
  /** 기갑 연구실이 해금됐거나 기갑병이 있다. 아니면 화면에 아무것도 그리지 않는다 */
  open: boolean;
  candidates: Record<string, MechCandidateView>;
  /** 개조 중인 대원 → 남은 날 */
  jobs: Record<string, { daysLeft: number; days: number }>;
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

const options = (tier: MechSuitTier): MechOptionView[] => mechOptions(tier).map((a) => withCellText(a)).map((a) => ({ id: a.id, name: a.name, desc: a.description }));

function researchFor(unlock: UnlockId): string {
  return RESEARCH.find((r) => r.unlocks.includes(unlock))?.name ?? '필요한 연구';
}

function work(c: CampaignState, name: string, w: MechWork): MechWorkView {
  const cost = costRows(c, w.cost);
  const block = w.block === null ? null : w.block === 'locked' && w.needs ? `연구 필요: ${researchFor(w.needs)}` : w.block === 'no_facility' ? '기갑 연구실이 없다' : w.block === 'not_enough_materials' ? lackText(cost) : META_ERROR_TEXT[w.block];
  return { name, cost, block };
}

function candidate(c: CampaignState, s: SoldierRecord): MechCandidateView | null {
  const info = mechConvertInfo(c, s.id);
  if (!info || s.classId === 'rookie' || s.status === 'enhancing') return null;
  const cost = costRows(c, info.cost);
  const losses = [`${CLASS_NAMES[s.classId]} 능력${info.loss.abilities.length > 0 ? `: ${info.loss.abilities.map(abilityName).join(', ')}` : ''}`, '병과 총, 방어구, 소형 장비 (낀 것은 창고로 돌아간다)'];
  if (info.loss.genes.length > 0) losses.push(`유전자 강화: ${info.loss.genes.map((id) => findGene(id)?.name ?? id).join(', ')}`);
  if (info.loss.psi) losses.push('감응 재능');
  const block = info.block === null ? null : info.block === 'no_facility' ? '기갑 연구실을 먼저 짓는다' : info.block === 'not_enough_materials' ? lackText(cost) : info.block === 'soldier_unavailable' ? '부상이 낫고 기지에 있어야 한다' : META_ERROR_TEXT[info.block];
  return { days: info.days, cost, options: options(1), losses, keeps: '이름, 얼굴, 계급, 능력치, 기록', block };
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
    abilities: ids.map((id) => withCellText(findMechAbility(id)!)).map((a) => ({ id: a.id, name: a.name, desc: a.description })),
    cannon: `${TIER_NAMES[m.weaponTier]} ${MECH_GUN_NAME}`,
    nextSuit: shop.suit && { ...work(c, shop.suit.rebuild ? `${MECH_SUIT_NAMES[shop.suit.tier]} 다시 만들기` : MECH_SUIT_NAMES[shop.suit.tier], shop.suit), rebuild: shop.suit.rebuild, options: shop.suit.rebuild ? [] : options(shop.suit.tier) },
    nextCannon: shop.cannon && work(c, `${TIER_NAMES[shop.cannon.tier]} ${MECH_GUN_NAME}`, shop.cannon),
  };
}

export function mechBayView(c: CampaignState): MechBayView {
  const units = c.roster.map((s) => unit(c, s)).filter((u) => u !== null);
  const jobs: MechBayView['jobs'] = {};
  const candidates: MechBayView['candidates'] = {};
  for (const s of c.roster) {
    const job = enhanceJobOf(c, s.id);
    if (job?.kind === 'mech') jobs[s.id] = { daysLeft: job.daysLeft, days: job.days };
    const v = candidate(c, s);
    if (v) candidates[s.id] = v;
  }
  return { open: isUnlocked(c, 'facility:mech-lab') || units.length > 0 || Object.keys(jobs).length > 0, candidates, jobs, units };
}

// 대원 강화 창의 표시 모델 (강화 병사 09): 유전자 강화·기갑 개조·감응이 같은 창의 탭으로 들어간다.
// 메타 규칙(src/meta/enhance.ts)의 판정을 글과 수치로 바꾸기만 한다. DOM 을 쓰지 않는 순수 모듈이다.
import { everyNth, marrowCells, marrowSec, reviveCells, withCellText } from '../../content/cellText';
import { soldierCells } from '../cells/soldierCells';
import { itemName } from '../../content/content';
import { findGene, GENE_FX, GENE_SLOTS, GENE_SLOT_NAMES, genesOf, type GeneDef } from '../../content/genes';
import { findResearch } from '../../content/research';
import { META_ERROR_TEXT, ENHANCE_CANCEL_REFUND, ENHANCE_FACILITY, enhanceJobOf, geneBlock, type CampaignState } from '../../meta';
import { hasFacility } from '../../meta/research';
import type { EnhanceKind, GeneSlot, ResourceBag, SoldierRecord } from '../../squad/contract';
import { buildPsiLab, psiKnown, type PsiLabView } from '../base/psiLabModel';

/** 전후 비교 한 줄. from 이 없으면 새로 얻는 것이다 */
export interface EnhanceChange {
  label: string;
  from: string;
  to: string;
}

export interface EnhanceCostView {
  key: string;
  name: string;
  need: number;
  have: number;
}

export interface GeneOptionView {
  id: string;
  name: string;
  short: string;
  description: string;
  /** current 지금 가진 것 · working 시술 중 · open 고를 수 있음 · blocked 지금은 안 됨 · locked 해부가 먼저 */
  state: 'current' | 'working' | 'open' | 'blocked' | 'locked';
  /** blocked·locked 의 이유 */
  reason: string | null;
  /** 먼저 끝내야 하는 해부 연구 (그림도 이 ID 로 그린다) */
  autopsy: { id: string; name: string; done: boolean };
  cost: EnhanceCostView[];
  days: number;
  changes: EnhanceChange[];
}

export interface GeneSlotView {
  slot: GeneSlot;
  name: string;
  /** 지금 가진 유전자 이름 */
  current: string | null;
  options: GeneOptionView[];
}

export interface EnhanceJobView {
  kind: EnhanceKind;
  title: string;
  days: number;
  daysLeft: number;
  /** 시설이 없어 멈춰 있다 */
  paused: boolean;
  /** 지금 취소하면 돌려받는 재료 */
  refund: string;
}

export interface SoldierEnhanceView {
  job: EnhanceJobView | null;
  genes: GeneSlotView[];
}

/** 처음 여는 순서: 겔 분석 → 연구실 → 해부 */
export interface EnhanceStepView {
  text: string;
  done: boolean;
}

export interface EnhanceView {
  /** 창에 보일 탭. 그 강화를 아직 들어 보지 못했으면 빠진다 */
  tabs: EnhanceKind[];
  /** 유전자 연구실이 없을 때 할 일. 있으면 빈 배열 */
  geneSteps: EnhanceStepView[];
  soldiers: Record<string, SoldierEnhanceView>;
  /** 감응 탭 (감응 시험·성장·능력 2택). 감응을 아직 모르면 없다 */
  psi?: PsiLabView;
}

export const ENHANCE_TAB_NAMES: Readonly<Record<EnhanceKind, string>> = { gene: '유전자 강화', mech: '기갑 개조', psi: '감응' };

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** 이 대원이 이 유전자를 얻으면 달라지는 것. 같은 부위에 다른 유전자가 있으면 그것이 사라진다는 줄을 붙인다 */
export function geneChanges(s: SoldierRecord, id: string): EnhanceChange[] {
  const slot = findGene(id)?.slot;
  const old = slot ? s.enhance?.genes?.[slot] : undefined;
  const lost = old && old !== id ? findGene(old) : undefined;
  return [...geneEffects(s, id), ...(lost ? [{ label: lost.name, from: '있음', to: '사라진다' }] : [])];
}

/** 수치는 GENE_FX 에서 그대로 읽고, 유전자가 없는 몸과 견준다 */
function geneEffects(s: SoldierRecord, id: string): EnhanceChange[] {
  const F = GENE_FX;
  const max = soldierCells(s)?.cells; // 체력 칸 규칙이면 이 대원의 최대 칸
  switch (id) {
    case 'mind_wall':
      return [
        { label: '의지', from: String(s.will), to: String(s.will + F.mindWall.will) },
        { label: '정신 교란 시간', from: '100%', to: pct(F.mindWall.mindMul) },
      ];
    case 'mind_recoil':
      return [
        { label: '교란을 건 적', from: '그대로', to: `HP −${pct(F.mindRecoil.hpFrac)}, ${F.mindRecoil.stunSec}초 멈춤` },
        { label: '정신 교란 시간', from: '100%', to: pct(F.mindRecoil.mindMul) },
        { label: '조준', from: String(s.aim), to: String(s.aim + F.mindRecoil.aim) },
      ];
    case 'tracking_eye':
      return [{ label: '빗맞힌 다음 탄의 퍼짐', from: '100%', to: pct(F.trackingEye.spreadMul) }];
    case 'far_eye':
      return [{ label: `먼 적 ${F.farEye.every}번째 명중`, from: '피해 ×1', to: `피해 ×${F.farEye.damageMul}` }];
    case 'second_heart':
      return [{ label: '쓰러지면', from: '구조를 기다린다', to: `${F.secondHeart.delaySec}초 뒤 ${max ? `${reviveCells(max, F.secondHeart.hpFrac)}칸으로` : `HP ${pct(F.secondHeart.hpFrac)}로`} 일어난다` }];
    case 'battle_rush':
      return [{ label: `${F.battleRush.kills}명 처치마다`, from: '없음', to: `주변 피해 +${pct(F.battleRush.damageMul - 1)}, ${F.battleRush.sec}초` }];
    case 'sensing_skin':
      if (max) return [{ label: '이동 중 맞는 원거리 공격', from: '막지 못한다', to: `${everyNth(1 - F.sensingSkin.rangedMul)} 막는다` }];
      return [{ label: '이동 중 원거리 피해', from: '100%', to: pct(F.sensingSkin.rangedMul) }];
    case 'camo_skin':
      return [{ label: `${F.camoSkin.stillSec}초 멈추면`, from: '가까우면 노린다', to: '다른 대원을 먼저 노린다' }];
    case 'spring_legs':
      return [
        { label: '기동', from: String(s.mobility), to: String(Math.round(s.mobility * F.springLegs.mobilityMul * 10) / 10) },
        { label: '동료를 업으면', from: '분대가 느려진다', to: '느려지지 않는다' },
      ];
    case 'marrow_legs':
      return [
        { label: `${F.marrowLegs.calmSec}초 맞지 않으면`, from: '회복 없음', to: max ? `약 ${marrowSec()}초마다 1칸, ${marrowCells(max)}칸까지` : `HP ${pct(F.marrowLegs.capFrac)}까지 회복` },
        { label: '부상 기간', from: '100%', to: pct(F.marrowLegs.woundMul) },
      ];
    default:
      return [];
  }
}

const stock = (c: CampaignState, key: string): number => (key in c.materials ? c.materials[key as keyof typeof c.materials] : (c.stores[key] ?? 0));

export function costViews(c: CampaignState, cost: ResourceBag): EnhanceCostView[] {
  return Object.entries(cost)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([key, n]) => ({ key, name: itemName(key), need: n!, have: stock(c, key) }));
}

function geneOption(c: CampaignState, s: SoldierRecord, def: GeneDef): GeneOptionView {
  const cost = costViews(c, def.cost);
  const autopsy = { id: def.autopsy, name: findResearch(def.autopsy)?.name ?? def.autopsy, done: c.research.done.includes(def.autopsy) };
  const block = geneBlock(c, s, def.id);
  const short = cost.filter((x) => x.have < x.need);
  let state: GeneOptionView['state'] = 'open';
  let reason: string | null = null;
  if (enhanceJobOf(c, s.id)?.gene?.id === def.id) state = 'working';
  else if (block === 'gene_active') state = 'current';
  else if (block === 'locked') {
    state = 'locked';
    reason = `먼저 할 연구: ${autopsy.name}`;
  } else if (block) {
    state = 'blocked';
    reason = META_ERROR_TEXT[block];
  } else if (short.length > 0) {
    state = 'blocked';
    reason = `모자란 재료: ${short.map((x) => `${x.name} ${x.need - x.have}`).join(', ')}`;
  }
  return { id: def.id, name: def.name, short: def.short, description: withCellText(def).description, state, reason, autopsy, cost, days: def.days, changes: geneChanges(s, def.id) };
}

function jobView(c: CampaignState, s: SoldierRecord): EnhanceJobView | null {
  const j = enhanceJobOf(c, s.id);
  if (!j) return null;
  const gene = j.gene ? genesOf(j.gene.slot).find((g) => g.id === j.gene!.id) : undefined;
  const title = gene ? `${GENE_SLOT_NAMES[gene.slot]} — ${gene.name}` : j.mech ? `기갑 ${j.mech.suit}단계` : '감응 시험';
  const back = Object.entries(j.paid)
    .map(([k, n]) => [k, Math.floor(n * ENHANCE_CANCEL_REFUND)] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${itemName(k)} ${n}`);
  return { kind: j.kind, title, days: j.days, daysLeft: j.daysLeft, paused: !hasFacility(c, ENHANCE_FACILITY[j.kind]), refund: back.join(', ') };
}

export function soldierEnhanceView(c: CampaignState, s: SoldierRecord): SoldierEnhanceView {
  return {
    job: jobView(c, s),
    genes: GENE_SLOTS.map((slot) => {
      const options = genesOf(slot).map((g) => geneOption(c, s, g));
      const id = s.enhance?.genes?.[slot];
      return { slot, name: GENE_SLOT_NAMES[slot], current: options.find((o) => o.id === id)?.name ?? null, options };
    }),
  };
}

/** 유전자 강화를 알고 있는가: 겔을 얻었거나, 분석했거나, 연구실이 있거나, 이미 받은 대원이 있다 */
export function geneKnown(c: CampaignState): boolean {
  return (c.stores.gel ?? 0) > 0 || c.research.done.includes('analysis:gel') || c.research.started['analysis:gel'] !== undefined || hasFacility(c, 'gene-lab') || c.roster.some((s) => s.enhance?.genes !== undefined);
}

/** 캠페인 → 강화 창. 아직 아무 강화도 모르면 undefined (병영에 버튼을 그리지 않는다) */
export function enhanceView(c: CampaignState, open: { mech?: boolean } = {}): EnhanceView | undefined {
  // 새 탭은 여기와 view.ts 의 PANELS 에 짝으로 더한다. open 은 그 강화의 화면 데이터가 정한 "보일 때가 됐는가"다
  const tabs: EnhanceKind[] = [...(geneKnown(c) ? (['gene'] as const) : []), ...(open.mech ? (['mech'] as const) : [])];
  const psi = psiKnown(c) ? buildPsiLab(c) : undefined;
  if (psi) tabs.push('psi');
  if (tabs.length === 0) return undefined;
  const lab = hasFacility(c, 'gene-lab');
  return {
    tabs,
    geneSteps: lab
      ? []
      : [
          { text: '연구실에서 공생 겔 분석 (겔 5)', done: c.research.done.includes('analysis:gel') },
          { text: '기지에 유전자 연구실 건설', done: false },
          { text: '부위에 맞는 외계체 해부', done: c.roster.length > 0 && GENE_SLOTS.some((x) => genesOf(x).some((g) => c.research.done.includes(g.autopsy))) },
        ],
    soldiers: Object.fromEntries(c.roster.map((s) => [s.id, soldierEnhanceView(c, s)])),
    ...(psi ? { psi } : {}),
  };
}

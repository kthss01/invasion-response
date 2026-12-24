// 시설 화면(정비소·연구실·훈련소)이 보여 줄 설명 데이터 (결정 57): 만들면 좋아지는 수치, 끝나면 열리는 것, 조건과 대상 대원.
// 캠페인과 콘텐츠 표를 읽기만 하는 순수 함수다. 규칙과 수치는 메타·콘텐츠가 정한다.
import { cellRules, gearCellEffects, withCellText } from '../../content/cellText';
import { AIR_MISSILES, AIR_MODULES, AIR_WEAPONS, HULLS } from '../../content/aircraft';
import { CLASS_NAMES, RANK_NAMES } from '../../content/content';
import { findFacility, type FacilityId } from '../../content/facilities';
import { findFoundryProject } from '../../content/foundry';
import { GUNS, TIER_UNLOCK, findGun, gunDisplayName, gunItemId, gunStats } from '../../content/guns';
import { ITEMS, findItem, type ItemDef, type ItemEffect } from '../../content/items';
import { STORY_MISSIONS } from '../../content/missions';
import { RESEARCH, findResearch, type ResearchDef, type SquadSizeUpgradeDef, type TrainingEffect } from '../../content/research';
import { bagCount, hasOfficerSchool, nextStoryMission, researchVisible, type CampaignState, type ResearchView as MetaResearchView } from '../../meta';
import type { GunId, RankIndex, SoldierRecord, WeaponTier } from '../../squad/contract';
import { alienLook } from '../art/alienModel';
import { hasItemArt } from '../art/itemArt';
import { researchArt, researchEnemy } from '../art/researchArt';
import { GENE_SLOT_NAMES, GENES } from '../../content/genes';
import { geneKnown } from '../enhance/model';
import { gunStatChips, isDeployable, soldierGun, type CraftView, type RequirementView, type ResearchPrereqView, type ResearchView, type StoryGateView, type TrainingTarget, type UnlockItemView } from './model';

const signed = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
const percent = (n: number): number => Math.round(n * 100);

/** 장비 효과를 읽을 수 있는 수치로. 수치가 없으면 빈 배열. 체력 칸 규칙이면 체력·피해 감소 대신 칸과 보호막을 적는다 */
export function effectTexts(e: ItemEffect, id = ''): string[] {
  const cells = cellRules();
  const out: string[] = cells ? gearCellEffects(id) : [];
  if (e.maxHp && !cells) out.push(`최대 HP ${signed(e.maxHp)}`);
  if (e.damageReduction && !cells) out.push(`받는 피해 −${percent(e.damageReduction)}%`);
  if (e.aim) out.push(`조준 ${signed(e.aim)}`);
  if (e.will) out.push(`의지 ${signed(e.will)}`);
  if (e.rangeMul) out.push(`사거리 ${signed(percent(e.rangeMul - 1))}%`);
  if (e.magazineMul) out.push(`탄창 ${signed(percent(e.magazineMul - 1))}%`);
  if (e.mobility) out.push(`기동 ${signed(e.mobility)}`);
  if (e.cooldown) out.push(`재사용 ${e.cooldown}초`);
  return out;
}

/** 이 해금 키를 여는 연구 중 아직 끝나지 않은 것의 이름 */
function researchFor(c: CampaignState, key: string): string[] {
  return RESEARCH.filter((r) => r.unlocks.includes(key) && !c.research.done.includes(r.id)).map((r) => r.name);
}

const GEAR_USE: Record<ItemDef['slot'], string> = {
  weapon: '출격 준비에서 주무기로 장착',
  armor: '출격 준비에서 방어구 칸에 장착',
  item: '출격 준비에서 소형 장비 칸에 장착',
  artifact: '스토리 작전에 쓴다. 대원은 장착하지 않는다',
};

/** 많은 것부터 "이름 N명". 셋까지만 */
function countNames(names: readonly string[]): string {
  const n = new Map<string, number>();
  for (const x of names) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}명`).join(' · ');
}

/** 그 병과 대원이 지금 가장 많이 쓰는 총. 이 총(같은 단계)만 쓰거나 대원이 없으면 null */
function carriedGun(c: CampaignState, d: ItemDef): { gun: GunId; tier: WeaponTier; cls: string } | null {
  const n = new Map<string, { gun: GunId; tier: WeaponTier; cls: string; n: number }>();
  for (const s of c.roster) {
    if (s.classId === 'rookie' || !d.classes?.includes(s.classId)) continue;
    const gun = soldierGun(s);
    const tier = s.loadout.weaponTier;
    if (gun === d.gun && tier === d.weaponTier) continue;
    const e = n.get(`${gun}/${tier}`) ?? { gun, tier, cls: CLASS_NAMES[s.classId], n: 0 };
    e.n++;
    n.set(`${gun}/${tier}`, e);
  }
  return [...n.values()].sort((a, b) => b.n - a.n)[0] ?? null;
}

/** 제작품 한 줄에 붙일 설명 */
export function craftDetail(c: CampaignState, d: ItemDef): Partial<CraftView> {
  const out: Partial<CraftView> = { group: d.slot, use: GEAR_USE[d.slot] };
  if (d.gun && d.weaponTier) {
    const def = findGun(d.gun);
    const base = GUNS.find((g) => g.family === def?.family && g.standard);
    // 지금 대원이 쓰는 총과 비교한다. 쓸 대원이 아직 없으면 같은 계열의 기본 총과 (결정 68)
    const now = carriedGun(c, d);
    const ref = now ?? (base ? { gun: base.id, tier: 'conventional' as const } : null);
    if (ref) {
      out.chips = gunStatChips(gunStats(d.gun, d.weaponTier), false, gunStats(ref.gun, ref.tier));
      out.versus = now ? `${now.cls}이 지금 쓰는 ${gunDisplayName(now.gun, now.tier)}` : `기본 ${gunDisplayName(ref.gun, ref.tier)}`;
    }
  } else {
    const effects = effectTexts(d.effect, d.id);
    if (effects.length > 0) out.effects = effects;
    const worn = c.roster.flatMap((s) => (d.slot === 'armor' ? [s.loadout.armor] : d.slot === 'item' ? s.loadout.items : []));
    if (worn.length > 0) out.now = countNames(worn.map((id) => findItem(id)?.name ?? id));
    else if (d.slot === 'item') out.now = '아무도 끼지 않음';
  }
  if (d.classes) out.classes = d.classes.filter((k) => k !== 'rookie').map((k) => CLASS_NAMES[k]);
  const keys = [d.unlock, ...(d.requires ?? [])].filter((k): k is string => k !== undefined);
  const research = [...new Set(keys.flatMap((k) => researchFor(c, k)))];
  if (research.length > 0) out.research = research;
  if (nextStoryMission(c)?.gate.missingItems[d.id]) out.story = true;
  return out;
}

/** 연구 완료 효과 키 → 사람이 읽을 이름. 화면에 보일 뜻이 없는 키는 null */
export function unlockText(key: string): string | null {
  const [kind, id] = key.split(/:(.*)/);
  switch (kind) {
    case 'tier': {
      const tier = (Object.keys(TIER_UNLOCK) as (keyof typeof TIER_UNLOCK)[]).find((t) => TIER_UNLOCK[t] === key);
      return tier === 'laser' ? '레이저 무기 제작' : tier === 'pulse' ? '펄스 무기 제작' : null;
    }
    case 'gun': {
      const gun = GUNS.find((g) => g.unlock === key);
      return gun ? `${gun.name} 제작` : null;
    }
    case 'craft': {
      const item = ITEMS.find((i) => i.unlock === key && i.slot !== 'weapon');
      return item ? `${item.name} 제작` : null;
    }
    case 'foundry': {
      const p = findFoundryProject(key);
      return p ? `개량 「${p.name}」` : null;
    }
    case 'facility': {
      const f = findFacility(id);
      return f ? `시설 「${f.name}」` : null;
    }
    case 'part': {
      const part = AIR_WEAPONS[id] ?? AIR_MISSILES[id] ?? AIR_MODULES[id] ?? HULLS[id];
      return part ? `요격기 「${part.name}」` : null;
    }
    case 'chapter': {
      const m = STORY_MISSIONS.find((x) => x.chapterId === id);
      return m ? `스토리 작전 「${m.title}」의 조건` : null;
    }
    default:
      return null;
  }
}

/** 연구가 연 것을 어디서 무엇에 쓰는지 한 줄. 모르는 키는 undefined */
function unlockUse(key: string): string | undefined {
  const [kind, id] = key.split(/:(.*)/);
  switch (kind) {
    case 'tier':
      return '정비소 · 모든 병과의 총을 이 단계로 만든다';
    case 'gun': {
      const gun = GUNS.find((g) => g.unlock === key);
      if (!gun) return undefined;
      const users = gun.classes.filter((k) => k !== 'rookie').map((k) => CLASS_NAMES[k]);
      return `정비소 · ${gun.description}${users.length > 0 ? ` (${users.join(', ')})` : ''}`;
    }
    case 'craft': {
      const item = ITEMS.find((i) => i.unlock === key && i.slot !== 'weapon');
      return item && `정비소 · ${withCellText(item).description}`;
    }
    case 'foundry': {
      const p = findFoundryProject(key);
      return p && `개량 공방 · ${withCellText(p).description}`;
    }
    case 'facility': {
      const f = findFacility(id);
      return f && `기지 건설 · ${f.blurb}`;
    }
    case 'part':
      return HULLS[id] ? '격납고 · 새 요격기 기체' : '격납고 · 요격기에 단다';
    case 'chapter':
      return '작전실 · 조건을 채우면 출격할 수 있다';
    default:
      return undefined;
  }
}

/** 연구 완료 효과 키 → 이름·쓰는 곳·그림. 보일 뜻이 없는 키는 null */
export function unlockItem(key: string): UnlockItemView | null {
  const text = unlockText(key);
  if (text === null) return null;
  const out: UnlockItemView = { text };
  const use = unlockUse(key)?.replace(/\.$/, '');
  if (use) out.use = use;
  const [kind, id] = key.split(/:(.*)/);
  if (kind === 'facility') return { ...out, facility: id as FacilityId };
  let item: string | undefined;
  if (kind === 'tier') {
    const tier = (Object.keys(TIER_UNLOCK) as (keyof typeof TIER_UNLOCK)[]).find((t) => TIER_UNLOCK[t] === key);
    const gun = GUNS.find((g) => g.standard);
    if (tier && gun) item = gunItemId(gun.id, tier);
  } else if (kind === 'gun') {
    const gun = GUNS.find((g) => g.unlock === key);
    if (gun) item = gunItemId(gun.id, 'conventional');
  } else if (kind === 'craft') item = ITEMS.find((i) => i.unlock === key && i.slot !== 'weapon')?.id;
  else if (kind === 'foundry' || kind === 'part') item = key;
  if (item !== undefined && hasItemArt(item)) out.item = item;
  return out;
}

/** 연구 종류 이름. 기계는 해부가 아니라 분해라고 부른다 */
export function researchKindName(def: ResearchDef): string {
  switch (def.kind) {
    case 'autopsy':
      return researchArt(def.id)?.scene === 'bench' ? '분해' : '해부';
    case 'interrogation':
      return '심문';
    case 'equipment':
      return '장비';
    case 'facility':
      return '시설';
    case 'story':
      return '침공 추적';
    default:
      return '기술 분석';
  }
}

/** 만난 적이 있는 적인가: 해부·심문을 했거나, 유해·포로·무기가 창고에 있거나, 작전에서 조우했다 */
export function enemyKnown(c: CampaignState, enemyId: string): boolean {
  const studied = [`autopsy:${enemyId}`, `interrogate:${enemyId}`];
  if (studied.some((id) => c.research.done.includes(id) || c.research.started[id] !== undefined)) return true;
  if (['specimen', 'captive', 'weapon'].some((k) => (c.stores[`${k}:${enemyId}`] ?? 0) > 0)) return true;
  const look = alienLook(enemyId)?.look;
  return look !== undefined && (c.encountered ?? []).includes(look);
}

/** 이 연구의 그림을 실루엣으로 가려야 하는가 */
export function researchMasked(c: CampaignState, id: string): boolean {
  const enemy = researchEnemy(id);
  return enemy !== null && !enemyKnown(c, enemy);
}

function linkView(c: CampaignState, id: string, any = false): ResearchPrereqView {
  const p: ResearchPrereqView = { id, name: findResearch(id)?.name ?? id, done: c.research.done.includes(id) };
  if (any) p.any = true;
  if (researchMasked(c, id)) p.masked = true;
  return p;
}

/** 이 연구를 끝내야 할 수 있는 연구. 아직 목록에 없는 것(노획물을 얻어야 드러나는 스토리 연구)은 미리 알리지 않는다 */
function nextViews(c: CampaignState, def: ResearchDef): ResearchPrereqView[] {
  return RESEARCH.filter((r) => (r.prereqs.includes(def.id) || r.prereqsAny?.some((g) => g.includes(def.id))) && !c.research.done.includes(r.id) && researchVisible(c, r)).map((r) => linkView(c, r.id));
}

function prereqViews(c: CampaignState, def: ResearchDef): ResearchPrereqView[] {
  const view = (id: string, any: boolean): ResearchPrereqView => linkView(c, id, any);
  return [...def.prereqs.map((id) => view(id, false)), ...(def.prereqsAny ?? []).flatMap((g) => g.map((id) => view(id, true)))];
}

/** 다음 스토리 작전에 필요한 연구: 직접 조건(gate)과 그 선행(path) 중 아직 끝나지 않은 것 */
export function storyResearch(c: CampaignState): Map<string, 'gate' | 'path'> {
  const out = new Map<string, 'gate' | 'path'>();
  const done = new Set(c.research.done);
  const walk = (id: string): void => {
    for (const p of findResearch(id)?.prereqs ?? []) {
      if (done.has(p) || out.has(p)) continue;
      out.set(p, 'path');
      walk(p);
    }
  };
  const missing = nextStoryMission(c)?.gate.missingResearch ?? [];
  for (const id of missing) out.set(id, 'gate');
  for (const id of missing) walk(id);
  return out;
}

/** 연구 한 줄에 붙일 설명 */
export function researchDetail(c: CampaignState, v: MetaResearchView, story: ReadonlyMap<string, 'gate' | 'path'>): Partial<ResearchView> {
  const out: Partial<ResearchView> = {};
  const unlocks = v.def.unlocks.map(unlockText).filter((t): t is string => t !== null);
  if (unlocks.length > 0) out.unlocks = [...new Set(unlocks)];
  const items = v.def.unlocks.map(unlockItem).filter((u): u is UnlockItemView => u !== null);
  // 이 해부가 여는 유전자 강화 (강화 병사 09). 강화를 아직 모르면 알리지 않는다
  if (geneKnown(c)) for (const g of GENES) if (g.autopsy === v.def.id) items.push({ text: `유전자 강화: ${g.name}`, use: `${GENE_SLOT_NAMES[g.slot]} · ${g.short}`, icon: `gene-${g.id}` });
  if (items.length > 0) out.unlockItems = items.filter((u, i) => items.findIndex((x) => x.text === u.text) === i);
  out.kindName = researchKindName(v.def);
  if (researchMasked(c, v.def.id)) out.masked = true;
  const next = nextViews(c, v.def);
  if (next.length > 0) out.next = next;
  if (v.status === 'done') out.report = [...v.def.report];
  else {
    const prereqs = prereqViews(c, v.def);
    if (prereqs.length > 0) out.prereqs = prereqs;
    const have: Record<string, number> = {};
    for (const k of Object.keys(v.def.cost)) {
      // 'weapon:*' = 그 종류 아무거나
      const sum = Object.entries(c.stores).reduce((n, [s, x]) => (s.startsWith(k.slice(0, -1)) ? n + x : n), 0);
      have[k] = k.endsWith(':*') ? sum : bagCount(c, k);
    }
    out.itemHave = have;
  }
  const s = story.get(v.def.id);
  if (s) out.story = s;
  if (v.status !== 'done') out.days = v.daysLeft;
  if (v.queuePos !== undefined) out.queuePos = v.queuePos;
  return out;
}

/** 다음 스토리 작전의 관문: 조건마다 채웠는지. 캠페인을 끝냈으면 null */
export function storyGateView(c: CampaignState): StoryGateView | null {
  const next = nextStoryMission(c);
  if (!next) return null;
  const { def, gate } = next;
  const needs: StoryGateView['needs'] = [];
  for (const id of def.gate.research) needs.push({ kind: 'research', id, text: `연구 「${findResearch(id)?.name ?? id}」`, met: !gate.missingResearch.includes(id) });
  for (const id of def.gate.facilities) needs.push({ kind: 'facility', id, text: `시설 「${findFacility(id)?.name ?? id}」`, met: !gate.missingFacilities.includes(id) });
  for (const id of Object.keys(def.gate.items)) needs.push({ kind: 'item', id, text: `제작 「${findItem(id)?.name ?? id}」`, met: gate.missingItems[id] === undefined });
  if (def.gate.firstShootdown) needs.push({ kind: 'strategy', text: def.gate.pendingStrategy ?? '첫 비행체 격추', met: gate.missingStrategy.length === 0 });
  return { chapter: def.number, title: def.title, needs };
}

/** 명단에서 계급이 가장 높은 대원 (같으면 명단 앞쪽) */
function topSoldier(roster: readonly SoldierRecord[]): SoldierRecord | undefined {
  return roster.reduce<SoldierRecord | undefined>((best, s) => (!best || s.rank > best.rank ? s : best), undefined);
}

function rankNeed(c: CampaignState, minRank: RankIndex): RequirementView {
  const top = topSoldier(c.roster);
  const met = top !== undefined && top.rank >= minRank;
  const detail = top ? (met ? `${top.name} ${RANK_NAMES[top.rank]}` : `지금 가장 높은 계급은 ${RANK_NAMES[top.rank]}`) : '대원이 없다';
  return { text: `${RANK_NAMES[minRank]} 이상 1명`, met, detail };
}

/** 훈련소 전체에 걸리는 조건. 화면이 안내 카드 하나로 모아 보인다 */
export const SCHOOL_NEED = '장교 훈련 시설';
const schoolNeed = (c: CampaignState): RequirementView => ({ text: SCHOOL_NEED, met: hasOfficerSchool(c) });

/** 훈련 과정의 조건 */
export function trainingNeeds(c: CampaignState, minRank: RankIndex): RequirementView[] {
  return [rankNeed(c, minRank), schoolNeed(c)];
}

/** 분대 확장의 조건. 순서대로만 확장할 수 있다 */
export function upgradeNeeds(c: CampaignState, u: SquadSizeUpgradeDef): RequirementView[] {
  const out = [rankNeed(c, u.minRank), schoolNeed(c)];
  if (u.size > c.squadSize + 1) out.push({ text: `분대 ${u.size - 1}명 확장 먼저`, met: false });
  return out;
}

/** 훈련 과정의 효과를 받는 대원 */
export function trainingTarget(e: TrainingEffect, roster: readonly SoldierRecord[]): TrainingTarget {
  if (e.woundReduction) return { label: '앞으로 부상하는 대원', names: [] };
  if (e.recruitRank1) return { label: '앞으로 영입하는 신병', names: [] };
  if (e.willGrowthBonus) return { label: '앞으로 진급하는 대원', names: [] };
  if (e.abilityRetrain) return { label: '능력을 고른 대원', names: roster.filter((s) => s.rank >= 2 && s.abilities.length > 0).map((s) => s.name) };
  return { label: '출격하는 모든 대원', names: roster.filter(isDeployable).map((s) => s.name) };
}

// 캠페인 진행 순서대로 놓은 측정 조건 (결정 53, docs/design/08-level-design.md).
// 위협도는 실제 출격과 같게 "외계 진척 단계(개월) + 미션 난이도"로 둔다(src/meta/missions.ts launchThreat).
// 대원 능력치는 병과 특성 + 진급 상승 평균(classes.ts CLASS_RULES)을 더해 실제 명단에 가깝게 만든다.
import { applyFatigue } from '../../src/meta/fatigue';
import { CHAPTERS } from '../../src/content/chapters';
import { grantFinalPsi } from '../../src/content/psi';
import { ABILITIES, CLASS_RULES, FIXED_ABILITY_RANKS } from '../../src/content/classes';
import { findItem } from '../../src/content/items';
import { findGene } from '../../src/content/genes';
import { mechOptions } from '../../src/content/mech';
import { FOUNDRY_PROJECTS } from '../../src/content/foundry';
import { SQUAD_EMBLEMS } from '../../src/content/squads';
import { SQUAD_SPECIALTIES, findSquadSpecialty, type SquadSpecialtyId } from '../../src/content/squadSpecialties';
import { GENERAL_OPERATIONS } from '../../src/content/operations';
import { defaultSquad, storyLaunch } from '../../src/simulation/launch';
import type { ClassId, DeployedSoldier, MissionKind, PsiLevel, RankIndex, RunLaunch, UfoClass, WeaponTier } from '../../src/squad/contract';

export interface Stage {
  id: string;
  label: string;
  classes: ClassId[];
  rank: RankIndex;
  tier: WeaponTier;
  armor: string;
  items: string[];
  mods?: boolean;
  threat: number;
  difficulty: 1 | 2 | 3;
}

const MIX4: ClassId[] = ['assault', 'heavy', 'sniper', 'support'];
// 19 문서 2절 뒤: 다섯째와 여섯째는 새 병과다 (전에는 돌격병과 중화기병이 하나씩 더). --classes 로 나머지 병과를 잰다
const MIX5: ClassId[] = [...MIX4, 'infantry'];
const MIX6: ClassId[] = [...MIX5, 'rocketeer'];

export const STAGES: readonly Stage[] = [
  { id: 'A', label: '첫 작전 (신병)', classes: ['rookie', 'rookie', 'rookie', 'rookie'], rank: 0, tier: 'conventional', armor: 'armor_basic', items: [], threat: 1, difficulty: 1 },
  { id: 'B', label: '1개월 (일병)', classes: MIX4, rank: 1, tier: 'conventional', armor: 'armor_basic', items: ['grenade'], threat: 1, difficulty: 1 },
  { id: 'C', label: '2개월 (상병)', classes: MIX4, rank: 2, tier: 'conventional', armor: 'armor_reinforced', items: ['medkit'], threat: 3, difficulty: 2 },
  { id: 'D', label: '3개월 (병장·레이저)', classes: MIX4, rank: 3, tier: 'laser', armor: 'armor_reinforced', items: ['medkit'], threat: 4, difficulty: 2 },
  { id: 'E', label: '4개월 (소위·레이저 5인)', classes: MIX5, rank: 4, tier: 'laser', armor: 'armor_alloy', items: ['medkit'], threat: 6, difficulty: 3 },
  { id: 'F', label: '5개월 (중위·펄스 5인)', classes: MIX5, rank: 5, tier: 'pulse', armor: 'armor_alloy', items: ['medkit', 'grenade'], threat: 7, difficulty: 3 },
  { id: 'G', label: '7개월 (소령·펄스 6인)', classes: MIX6, rank: 7, tier: 'pulse', armor: 'armor_alloy', items: ['medkit', 'grenade'], mods: true, threat: 9, difficulty: 3 },
];

/**
 * 자원 측정 도구의 210일 캠페인에서 옮긴 날짜별 단계 (docs/worklogs/2026-12-23-resource-economy.md 9절, 시드 10개 평균을 반올림. 2026-12-24 다시 잰 값은 레벨 디자인 일지 3.15).
 * 대문자 = 기본(아무도 다치지 않는 상한), 소문자 = 부상(성공마다 1명 부상, 8작전마다 전사하는 하한). 방어구·소형 장비는 A~G 에서 옮긴 가정이다.
 * 위협도·난이도는 그 시기의 일반 작전(납치·협약 임무) 값이다. 난이도 1 로 고정된 구조·잔해 수집은 이보다 쉽다
 */
export const CAMPAIGN_STAGES: readonly Stage[] = [
  { id: 'P', label: '60일 상한', classes: MIX6, rank: 5, tier: 'laser', armor: 'armor_reinforced', items: ['medkit'], threat: 4, difficulty: 2 },
  { id: 'Q', label: '90일 상한', classes: MIX6, rank: 6, tier: 'laser', armor: 'armor_reinforced', items: ['medkit'], threat: 5, difficulty: 2 },
  { id: 'R', label: '120일 상한', classes: MIX6, rank: 7, tier: 'laser', armor: 'armor_alloy', items: ['medkit'], threat: 7, difficulty: 3 },
  { id: 'S', label: '150일 상한', classes: MIX6, rank: 7, tier: 'pulse', armor: 'armor_alloy', items: ['medkit', 'grenade'], threat: 7.5, difficulty: 3 },
  { id: 'T', label: '210일 상한', classes: MIX6, rank: 7, tier: 'pulse', armor: 'armor_alloy', items: ['medkit', 'grenade'], mods: true, threat: 8.5, difficulty: 3 },
  { id: 'p', label: '60일 하한', classes: MIX5, rank: 3, tier: 'laser', armor: 'armor_reinforced', items: ['medkit'], threat: 4, difficulty: 2 },
  { id: 'q', label: '90일 하한', classes: MIX6, rank: 4, tier: 'laser', armor: 'armor_reinforced', items: ['medkit'], threat: 5, difficulty: 2 },
  { id: 'r', label: '120일 하한', classes: MIX6, rank: 5, tier: 'laser', armor: 'armor_alloy', items: ['medkit'], threat: 7, difficulty: 3 },
  { id: 's', label: '150일 하한', classes: MIX6, rank: 5, tier: 'pulse', armor: 'armor_alloy', items: ['medkit', 'grenade'], threat: 7.5, difficulty: 3 },
  { id: 't', label: '210일 하한', classes: MIX6, rank: 5, tier: 'pulse', armor: 'armor_alloy', items: ['medkit', 'grenade'], mods: true, threat: 8.5, difficulty: 3 },
];

export function findStage(id: string): Stage {
  const st = [...STAGES, ...CAMPAIGN_STAGES].find((s) => s.id === id);
  if (!st) throw new Error(`없는 측정 단계: ${id}`);
  return st;
}

const mid = (r: readonly [number, number]): number => (r[0] + r[1]) / 2;

/** 능력 비교용 선택: 병과·계급마다 -1(능력 없음)·0·1(갈래)을 시드에서 독립으로 뽑는다. 같은 병과 대원은 같은 선택을 쓴다 (결정적) */
export function abilityMix(classId: ClassId, rank: number, seed: number): -1 | 0 | 1 {
  let h = Math.imul(seed, 0x9e3779b1) ^ Math.imul(CLASS_RULES.findIndex((c) => c.id === classId) * 16 + rank + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((((h ^ (h >>> 16)) >>> 0) % 3) - 1) as -1 | 0 | 1;
}

function member(st: Stage, base: DeployedSoldier, classId: ClassId, i: number, seed: number, mix = false, line?: 0 | 1 | 'none', picks: Record<string, 0 | 1> = {}): DeployedSoldier {
  const rule = CLASS_RULES.find((c) => c.id === classId)!;
  const abilities: string[] = [];
  for (let r = 1; r <= st.rank; r++) {
    const opts = ABILITIES.filter((a) => a.classId === classId && a.rank === r);
    if (opts.length === 0) continue;
    if (FIXED_ABILITY_RANKS.includes(r as RankIndex)) abilities.push(...opts.map((a) => a.id));
    else if (picks[classId + r] !== undefined) abilities.push(...opts.filter((a) => a.line === picks[classId + r]).map((a) => a.id));
    else if (line !== undefined) abilities.push(...opts.filter((a) => a.line === line).map((a) => a.id));
    else if (mix) abilities.push(...opts.filter((a) => a.line === abilityMix(classId, r, seed)).map((a) => a.id));
    else abilities.push(opts[((seed * 2654435761 + i * 97 + r * 13) >>> 0) % opts.length].id); // 결정적. 시드 홀짝으로만 갈려 대원마다 조합이 두 가지뿐이다 — 능력별 비교에는 쓸 수 없다
  }
  return {
    ...base,
    classId,
    rank: st.rank,
    aim: Math.min(100, Math.round(base.aim + mid(rule.growth.aim) * st.rank)),
    maxHp: Math.round(base.maxHp + rule.trait.maxHp + mid(rule.growth.maxHp) * st.rank),
    mobility: Math.round(base.mobility + rule.trait.mobility + mid(rule.growth.mobility) * st.rank),
    will: Math.min(100, Math.round(base.will + mid(rule.growth.will) * st.rank)),
    defense: base.defense + rule.trait.defense,
    abilities,
    loadout: { weaponTier: st.tier, armor: st.armor, items: st.items.slice() },
  };
}

/** 캠페인 측정이 남긴 출격: 진급 능력을 고르지 않는 정책이라 비어 있는 계급을 member 와 같은 방식으로 채운다 */
export function fillAbilities(launch: RunLaunch, seed: number): RunLaunch {
  const l = structuredClone(launch);
  l.squad.forEach((m, i) => {
    for (let r = 1; r <= m.rank; r++) {
      const opts = ABILITIES.filter((a) => a.classId === m.classId && a.rank === r);
      if (opts.length === 0 || opts.some((a) => m.abilities.includes(a.id))) continue;
      m.abilities.push(opts[((seed * 2654435761 + i * 97 + r * 13) >>> 0) % opts.length].id);
    }
  });
  return l;
}

export interface LaunchOptions {
  /** 대원 순서대로 드는 소형 장비 (한 명에 하나, '-' 는 빈손). 없으면 단계의 items 를 모두가 든다. 캠페인의 소형 장비 칸은 1개다 */
  gear?: string[];
  /** 체력 칸 규칙 (설계 17) */
  hpCells?: boolean;
  classes?: ClassId[];
  threat?: number;
  /** 미션 난이도 덮어쓰기. 스토리 작전은 content/missions.ts 의 난이도가 정해져 있다 (챕터 5~7 은 3) */
  difficulty?: 1 | 2 | 3;
  tier?: WeaponTier;
  armor?: string;
  /** 분대 계급 덮어쓰기 (실제 캠페인의 진급 속도에 맞춰 볼 때) */
  rank?: RankIndex;
  /** 병과별 2~6계급 갈래 고정: 0·1 = 그 갈래만, none = 1·7계급 고정 능력만. 지정하지 않은 병과는 기본 선택 */
  lines?: Partial<Record<ClassId, 0 | 1 | 'none'>>;
  /** 병과·계급 하나의 갈래 고정 (예: { assault2: 0 }). lines·mixAbilities 보다 먼저 적용한다. 같은 시드에서 능력 하나만 바꿔 비교할 때 쓴다 */
  picks?: Record<string, 0 | 1>;
  /** 능력을 시드마다 독립으로 섞는다 (scripts/level-abilities.mjs) */
  mixAbilities?: boolean;
  /** 감응병 (09 6절): 뒤쪽 대원부터 n 명에게 이 단계와 능력을 준다 */
  psi?: { count: number; level: PsiLevel; picks: string[] };
  /** 유전자 강화 (09 5절): 앞쪽 대원부터 n 명에게 이 유전자들을 준다 (부위마다 하나) */
  genes?: { count: number; ids: string[] };
  /** 기갑병으로 바꿀 대원 (병과 순서대로 앞에서부터 하나씩). 슈트 단계는 무기 단계를 따른다 (재래식 1·레이저 2·펄스 3) */
  mechs?: ClassId[];
  /** 슈트 능력 고정. 없으면 시드마다 섞는다 */
  mechPicks?: string[];
  /** 전장의 일반인 (결정 85) */
  bystanders?: boolean;
  /** 현장 이름 (content/missions.ts REGIONS). 장소를 고정해 비교할 때 */
  region?: string;
  /** 분대 전원의 피로 0~100 (16 문서 3절). 지침·탈진이 승률에 주는 영향을 볼 때 */
  fatigue?: number;
  /** 분대 전원에서 뺄 능력 id (예: 7계급 고정 능력을 하나씩 끄며 비교) */
  drop?: string[];
  /** 분대 특기와 누적 레벨 1~10 (18 문서 2·3절). 뱀서 전환을 켠 판에서만 뜻이 있다. mix 면 시드마다 여섯 특기를 돌아가며 쓴다 */
  specialty?: SquadSpecialtyId | 'mix';
  grade?: number;
  /** 장교의 지휘 명령과 승계 (18 문서 4절). 분대에 장교(계급 4 이상)가 있어야 한다 */
  command?: boolean;
}

/** 떨어진 비행체의 전장 (19 문서 12절): 추락 현장·잔해 지대·불시착 + 등급. 예: crash:warship */
export type WreckKind = `${'crash' | 'debris' | 'grounded'}:${UfoClass}`;

/** chapterNumber 자리에 임무 종류를 주면 그 종류의 일반 작전(content/operations.ts)을, WreckKind 를 주면 떨어진 비행체의 전장을 만든다 */
export function stageLaunch(st0: Stage, chapterNumber: number | MissionKind | WreckKind, seed: number, opt: LaunchOptions = {}): RunLaunch {
  const st: Stage = { ...st0, ...(opt.classes ? { classes: opt.classes } : {}), ...(opt.tier ? { tier: opt.tier } : {}), ...(opt.armor ? { armor: opt.armor } : {}), ...(opt.rank !== undefined ? { rank: opt.rank } : {}) };
  const [origin, ufoClass] = typeof chapterNumber === 'string' && chapterNumber.includes(':') ? (chapterNumber.split(':') as ['crash' | 'debris' | 'grounded', UfoClass]) : [];
  const general = origin ? (origin === 'grounded' ? 'raid' : 'recover') : typeof chapterNumber === 'string' ? (chapterNumber as MissionKind) : null;
  const chapter = origin ? CHAPTERS[1] : general ? GENERAL_OPERATIONS[general] : CHAPTERS.find((c) => c.number === chapterNumber);
  if (!chapter) throw new Error(`없는 작전: ${chapterNumber}`);
  for (const id of [st.armor, ...st.items]) if (!findItem(id)) throw new Error(`없는 장비: ${id}`);
  const squad = defaultSquad(st.classes.length).map((d, i) => member(st, d, st.classes[i], i, seed, opt.mixAbilities, opt.lines?.[st.classes[i]], opt.picks));
  if (opt.gear) squad.forEach((m, i) => (m.loadout.items = opt.gear![i] && opt.gear![i] !== '-' ? [opt.gear![i]] : []));
  if (opt.drop) for (const m of squad) m.abilities = m.abilities.filter((a) => !opt.drop!.includes(a));
  if (opt.psi) for (const m of squad.slice(-opt.psi.count)) m.psi = { level: opt.psi.level, picks: opt.psi.picks.slice() };
  if (opt.genes) for (const m of squad.slice(0, opt.genes.count)) m.genes = Object.fromEntries(opt.genes.ids.map((id) => [findGene(id)!.slot, id]));
  for (const c of opt.mechs ?? []) {
    const m = squad.find((d) => d.classId === c && !d.mech);
    if (!m) throw new Error(`기갑병으로 바꿀 ${c} 대원이 없다`);
    const suit = ({ conventional: 1, laser: 2, pulse: 3 } as const)[st.tier];
    const picks = opt.mechPicks ?? ([1, 2, 3] as const).map((t) => mechOptions(t)[(seed >> (t - 1)) & 1].id);
    Object.assign(m, { mech: { suit, picks }, targetPriority: 'nearest' });
  }
  if (opt.fatigue) for (const m of squad) applyFatigue(m, opt.fatigue, opt.hpCells);
  const l = storyLaunch(chapter, seed, general ? squad : grantFinalPsi(squad, chapter.id), opt.threat ?? st.threat);
  l.mission.difficulty = opt.difficulty ?? st.difficulty;
  if (opt.hpCells) l.hpCells = true;
  if (general) delete l.mission.chapterId;
  if (origin) Object.assign(l.mission, { kind: general, origin, ufoClass });
  l.mission.story = !general && st.id === 'A' && chapter.number <= 2; // 이후 단계는 일반 미션으로 본다 (첫 작전 완화를 받지 않는다)
  if (opt.region) l.mission.region = opt.region;
  if (opt.bystanders) l.bystanders = true;
  if (opt.command) l.commandOrders = true;
  if (opt.specialty) {
    const id = opt.specialty === 'mix' ? SQUAD_SPECIALTIES[seed % SQUAD_SPECIALTIES.length].id : opt.specialty;
    if (!findSquadSpecialty(id)) throw new Error(`없는 분대 특기: ${id}`);
    l.squadPlan = { squadId: 'q1', name: '측정 분대', emblem: SQUAD_EMBLEMS[0].id, specialty: id, level: opt.grade ?? 1 };
  }
  if (st.mods) l.campaignMods = { bleedOutBonusSec: 10, salvage: true, reloadMul: 0.8, magazineMul: 1.25, commandBonusMul: 1.5, foundry: FOUNDRY_PROJECTS.map((p) => p.id) };
  return l;
}

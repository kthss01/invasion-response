// 테스트 모드 대원의 "강화" 줄 등록 틀 (감응병·기갑병 등 강화 병사 세션이 함께 쓴다).
// 강화 하나 = 단계(0 없음 ~ N) + 단계마다 고른 능력. 세션은 아래 SANDBOX_AUGMENTS 에 정의를 하나 더하고,
// 런으로 옮기는 일(src/sandbox/launch.ts 의 toDeployedSoldier 에서 s.augments?.<key> 읽기)만 따로 넣는다.
// 화면(대원 칸의 줄)과 정규화(깨진 값·없는 능력 정리)는 이 틀이 맡는다. DOM·저장소를 쓰지 않는 순수 모듈이다.
// 기본값(강화 없음)이면 설정에 augments 가 생기지 않아 예전 저장·결과가 그대로다.
import { psiOptions, type PsiAbilityLevel } from '../content/psi';
import { MECH_NAME, mechOptions, type MechSuitTier } from '../content/mech';
import { findGene, GENE_SLOTS, GENE_SLOT_NAMES, genesOf } from '../content/genes';
import type { ClassId, GeneSlot, RankIndex } from '../squad/contract';

/** 대원 한 명의 강화 하나: 단계와 단계마다 고른 능력 ID */
export interface SandboxAugmentPick {
  /** 0 = 없음, 1~tierNames.length */
  tier: number;
  /** 고를 수 있는(선택지 2개 이상) 단계마다 하나, 낮은 단계부터 */
  picks: string[];
}

export interface SandboxAugmentOption {
  id: string;
  name: string;
  /** 버튼 툴팁 */
  description?: string;
}

export interface SandboxAugmentDef {
  /** 설정 키 (augments.<key>). 영문 소문자, 예: 'psi', 'mech' */
  key: string;
  /** 줄 이름, 예: '감응', '기갑병' */
  label: string;
  /** 단계 이름 (1단계부터). 길이가 최고 단계다 */
  tierNames: readonly string[];
  /** 그 단계에서 얻는 능력. 1개면 고정, 2개 이상이면 하나를 고른다. 0개면 그 단계는 능력 줄이 없다 */
  options(tier: number): readonly SandboxAugmentOption[];
  /** 이 병과·계급이 쓸 수 있는가. 없으면 모두. 못 쓰면 줄을 그리지 않고 설정에서도 지운다 */
  allowed?(classId: ClassId, rank: RankIndex): boolean;
  /** 같은 묶음의 강화는 한 대원에 하나만 (예: 'body'). 새로 켠 쪽이 남는다. 없으면 겹쳐도 된다 */
  group?: string;
  /** 이 강화들 중 하나가 켜져 있으면 쓸 수 없다 (예: 유전자는 기갑병과 함께 못 씀). 화면은 줄을 끄고, 정리할 때 지운다 */
  conflicts?: readonly string[];
  /** 같은 이름끼리 대원 칸에서 접는 칸 하나로 모은다 (예: '유전자 강화'). 켠 것이 있으면 펼친 채 보인다 */
  fold?: string;
}

/** 유전자 강화의 설정 키: geneBrain, geneEyes, geneHeart, geneSkin, geneLegs */
export const geneAugmentKey = (slot: GeneSlot): string => `gene${slot[0].toUpperCase()}${slot.slice(1)}`;

/**
 * 테스트 대원이 켠 유전자 → 출격 대원의 genes (없으면 undefined). 부위마다 줄 하나이고 "단계"가 그 부위의 첫째·둘째 유전자다.
 */
export function geneAugments(augments: Record<string, SandboxAugmentPick> | undefined): Partial<Record<GeneSlot, string>> | undefined {
  const out: Partial<Record<GeneSlot, string>> = {};
  for (const slot of GENE_SLOTS) {
    const g = genesOf(slot)[(augments?.[geneAugmentKey(slot)]?.tier ?? 0) - 1];
    if (g) out[slot] = g.id;
  }
  return Object.keys(out).length ? out : undefined;
}

/** 유전자 ID 목록 → 테스트 대원의 augments (상황 카드용) */
export function geneConfig(...ids: string[]): Record<string, SandboxAugmentPick> {
  return Object.fromEntries(ids.flatMap((id) => {
    const g = findGene(id);
    return g ? [[geneAugmentKey(g.slot), { tier: genesOf(g.slot).indexOf(g) + 1, picks: [] }]] : [];
  }));
}

/**
 * 등록된 강화. 세션마다 정의를 하나씩 더한다 (콘텐츠 데이터에서 이름·능력을 읽는 것을 권한다).
 * 순서가 대원 칸의 줄 순서다.
 */
export const SANDBOX_AUGMENTS: SandboxAugmentDef[] = [
  // 감응 (09 6절): 1단계 고정, 2·3단계 둘 중 하나. 기갑병은 감응을 쓸 수 없어 같은 묶음이다
  { key: 'psi', label: '감응', tierNames: ['1단계', '2단계', '3단계'], group: 'body', options: (t) => psiOptions(t as PsiAbilityLevel) },
  { key: 'mech', label: MECH_NAME, tierNames: ['1단계', '2단계', '3단계'], group: 'body', options: (t) => mechOptions(t as MechSuitTier), allowed: (classId) => classId !== 'rookie' },
  // 유전자 (09 5절): 부위마다 한 줄에 "없음 / 첫째 / 둘째". 감응과는 함께 쓰고, 기갑병이면 런에서 무시된다
  ...GENE_SLOTS.map((slot): SandboxAugmentDef => ({ key: geneAugmentKey(slot), label: `유전자 · ${GENE_SLOT_NAMES[slot]}`, tierNames: genesOf(slot).map((g) => g.name), options: () => [], conflicts: ['mech'], fold: '유전자 강화' })),
];

export function findAugment(key: string): SandboxAugmentDef | undefined {
  return SANDBOX_AUGMENTS.find((d) => d.key === key);
}

/** 한 강화의 값 정리: 단계를 범위 안으로, 고른 능력은 그 단계 이하 각 단계의 선택지 중 하나만 (없으면 첫 선택지) */
export function normalizeAugmentPick(def: SandboxAugmentDef, x: unknown): SandboxAugmentPick {
  const o = typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  const raw = typeof o.tier === 'number' && Number.isFinite(o.tier) ? Math.round(o.tier) : 0;
  const tier = Math.min(def.tierNames.length, Math.max(0, raw));
  const wanted = Array.isArray(o.picks) ? o.picks.filter((v): v is string => typeof v === 'string') : [];
  const picks: string[] = [];
  for (let k = 1; k <= tier; k++) {
    const opts = def.options(k);
    if (opts.length < 2) continue;
    picks.push((opts.find((a) => wanted.includes(a.id)) ?? opts[0]).id);
  }
  return { tier, picks };
}

/**
 * 대원의 강화 전체 정리. 등록되지 않은 키·못 쓰는 병과·단계 0 은 지운다.
 * 같은 group 이 둘 이상 켜져 있으면 prefer(방금 켠 것), 없으면 등록 순서의 마지막 것만 남긴다.
 * conflicts 에 적은 강화가 함께 켜져 있으면 그 줄은 지운다 (기갑병이면 유전자를 지운다).
 * 남는 것이 없으면 undefined (설정에 키를 만들지 않는다)
 */
export function normalizeAugments(x: unknown, classId: ClassId, rank: RankIndex, prefer?: string): Record<string, SandboxAugmentPick> | undefined {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return undefined;
  const src = x as Record<string, unknown>;
  const out: Record<string, SandboxAugmentPick> = {};
  const groupOwner = new Map<string, string>();
  for (const def of SANDBOX_AUGMENTS) {
    if (!(def.key in src) || (def.allowed && !def.allowed(classId, rank))) continue;
    const v = normalizeAugmentPick(def, src[def.key]);
    if (v.tier === 0) continue;
    if (def.group) {
      const owner = groupOwner.get(def.group);
      if (owner && owner === prefer) continue;
      if (owner) delete out[owner];
      groupOwner.set(def.group, def.key);
    }
    out[def.key] = v;
  }
  for (const def of SANDBOX_AUGMENTS) if (out[def.key] && def.conflicts?.some((k) => out[k])) delete out[def.key];
  return Object.keys(out).length ? out : undefined;
}

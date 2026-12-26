// 개량 공방 과제 (연구 설계 05 5.2 표, 실행 규칙은 장비 제작 설계 06 6절). 모든 수치는 [잠정].
// - 연구가 `foundry:<과제 ID>` 해금 키를 열면 과제를 시작할 수 있다(05 5.1: 연구는 해금만, 개량은 영구 규칙 개선).
// - 자금은 06 6.1 제안대로 기본 일수 × 20. 캠페인 자금이 생기기 전에는 에너지 시료 1:1 로 낸다(src/meta/base.ts).
// - 효과는 완료 후 개량 공방이 남아 있을 때만 켜진다(04 1.2). 런에 넘기는 값은 RunLaunch.campaignMods 로 모은다.
import type { CreditCategory, ResourceBag } from '../squad/contract';
import { RELOAD_MODS } from './classes';

/** 개량 효과. 메타가 계산해 넘기는 값만 숫자로 두고, 나머지는 과제 ID 로 시뮬레이션·다른 규칙이 읽는다 */
export interface FoundryEffect {
  /** 폭발 처치 파편 손실 100% → 50% (campaignMods.salvage) */
  salvage?: true;
  /** 모든 총기 장전 시간 배율 (campaignMods.reloadMul) */
  reloadMul?: number;
  /** 모든 총기 탄창 배율 (campaignMods.magazineMul) */
  magazineMul?: number;
  /** 쓰러짐 출혈 시간 가산(초) (campaignMods.bleedOutBonusSec 에 더한다) */
  bleedOutBonusSec?: number;
  /** 조준경 조준 보너스 가산 (+10 → +15). 장비 효과는 시뮬레이션이 적용하므로 campaignMods.foundry 목록으로 넘긴다 */
  scopeAimBonus?: number;
  /** 분대장 지휘 보너스 배율 (07 3절, campaignMods.commandBonusMul) */
  commandBonusMul?: number;
}

export interface FoundryProjectDef {
  /** 과제 ID = 해금 키 'foundry:<id>' 의 뒷부분이 아니라 키 전체 (예: 'foundry:salvage') */
  id: string;
  name: string;
  description: string;
  /** 이 과제를 여는 연구 (표시용. 실제 조건은 해금 키 id) */
  prereq: string;
  /** 시작할 때 내는 재료 (자금 제외) */
  cost: ResourceBag;
  minEngineers: number;
  baseDays: number;
  creditTags: CreditCategory[];
  effect: FoundryEffect;
  /** 다른 영역이 적용하는 효과 (표시용 메모): sim = 작전 시뮬레이션, air = 요격 공중전, base = 기지 건설, craft = 제작 해금 */
  appliedBy: 'meta' | 'sim' | 'air' | 'base' | 'craft';
}

/** 과제 자금 = 기본 일수 × 20 [잠정]. 결정 118에서 기간을 절반으로 줄이며 자금은 지키려고 10 → 20 */
export const FOUNDRY_FUNDS_PER_DAY = 20;

/** 진행 중 취소 환불 비율 (06 6.2 제안: 자금·재료 50%) */
export const FOUNDRY_CANCEL_REFUND = 0.5;

/** 기간 공식 계수 (06 6.2 = 05 5.1): 기본 일수 × 0.5^크레딧(하한 25%) × max(0.5, 1 − 0.02 × (기술자 − 최소 인원)) */
export const FOUNDRY_TIME = { creditFactor: 0.5, creditFloor: 0.25, perExtraEngineer: 0.02, staffFloor: 0.5 } as const;

export const FOUNDRY_PROJECTS: readonly FoundryProjectDef[] = [
  {
    id: 'foundry:medkit-plus', name: '구급 키트 개량', description: '구급 키트가 안정화와 함께 독을 풀고 HP 30%를 회복시킨다.',
    prereq: 'autopsy:mimic', cost: { sample: 40 }, minEngineers: 5, baseDays: 3, creditTags: ['bio'], effect: {}, appliedBy: 'sim',
  },
  {
    id: 'foundry:scope-plus', name: '조준경 개량', description: '조준경의 조준 보너스 +10 → +15.',
    prereq: 'analysis:fragments', cost: { fragment: 15 }, minEngineers: 10, baseDays: 3, creditTags: ['laser'], effect: { scopeAimBonus: 5 }, appliedBy: 'sim',
  },
  {
    id: 'foundry:mag-feed', name: '급탄 장치', description: '모든 총기의 장전 시간 −20% (산탄총은 한 발 장전 시간).',
    prereq: 'autopsy:trooper', cost: { fragment: 10, alloy: 10 }, minEngineers: 10, baseDays: 4, creditTags: [],
    effect: { reloadMul: RELOAD_MODS.foundryMagFeedReloadMul }, appliedBy: 'meta',
  },
  {
    id: 'foundry:extended-mag', name: '대용량 탄창', description: '모든 총기의 탄창 +25%. 소형 장비 확장 탄창과 겹친다.',
    prereq: 'tier:laser', cost: { alloy: 20, fragment: 10 }, minEngineers: 12, baseDays: 4, creditTags: ['laser'],
    effect: { magazineMul: RELOAD_MODS.foundryExtendedMagMul }, appliedBy: 'meta',
  },
  {
    id: 'foundry:heavy-barrel', name: '기관총 냉각 총열', description: '기관총을 오래 쏠 때 퍼짐이 절반 속도로 늘어난다.',
    prereq: 'autopsy:elite_trooper', cost: { alloy: 20, fragment: 15 }, minEngineers: 12, baseDays: 4, creditTags: ['pulse'], effect: {}, appliedBy: 'sim',
  },
  {
    id: 'foundry:salvage', name: '정밀 회수 기법', description: '폭발로 처치해도 무기 파편을 절반은 건진다 (손실 100% → 50%).',
    prereq: 'analysis:fragments', cost: { alloy: 15 }, minEngineers: 8, baseDays: 3, creditTags: [], effect: { salvage: true }, appliedBy: 'meta',
  },
  {
    id: 'foundry:stun-plus', name: '제압 충격기 강화', description: '제압 가능 HP 기준 25% → 40%, 재사용 대기 절반.',
    prereq: 'equipment:stun-device', cost: { alloy: 10, core: 1 }, minEngineers: 10, baseDays: 3, creditTags: [], effect: {}, appliedBy: 'sim',
  },
  {
    id: 'foundry:bleed-out', name: '응급 지혈 교범', description: '쓰러진 대원의 출혈 시간 +10초.',
    prereq: 'autopsy:infector', cost: { sample: 60 }, minEngineers: 5, baseDays: 3, creditTags: ['bio'], effect: { bleedOutBonusSec: 10 }, appliedBy: 'meta',
  },
  {
    id: 'foundry:rocket-plus', name: '로켓 탄두 개량', description: '중화기병 로켓 폭발 반경 +20%.',
    prereq: 'autopsy:unfolder', cost: { fragment: 20, alloy: 10 }, minEngineers: 12, baseDays: 4, creditTags: [], effect: {}, appliedBy: 'sim',
  },
  {
    id: 'foundry:acid-coating', name: '플라스마 분산 코팅', // ID 는 저장 호환을 위해 유지 (결정 32)
    description: '받는 원거리 피해 −15%.',
    prereq: 'autopsy:spitter', cost: { alloy: 20 }, minEngineers: 10, baseDays: 4, creditTags: ['armor'], effect: {}, appliedBy: 'sim',
  },
  {
    id: 'foundry:command-link', name: '지휘 체계 분석', description: '분대장 지휘 보너스 +50%.',
    prereq: 'autopsy:warden', cost: { core: 1, sample: 80 }, minEngineers: 12, baseDays: 4, creditTags: [], effect: { commandBonusMul: 1.5 }, appliedBy: 'meta',
  },
  {
    id: 'foundry:construction', name: '건설 공법 개량', description: '시설 건설 기간 −20%.',
    prereq: 'autopsy:walker', cost: { alloy: 50, core: 2 }, minEngineers: 30, baseDays: 7, creditTags: [], effect: {}, appliedBy: 'base',
  },
  {
    id: 'foundry:autocannon', name: '연속 기관포', description: '요격기 무장 연속 기관포 제작 해금.',
    prereq: 'analysis:fragments', cost: { fragment: 20 }, minEngineers: 10, baseDays: 3, creditTags: ['aero'], effect: {}, appliedBy: 'craft',
  },
  {
    id: 'foundry:fire-control', name: '요격기 사격 통제', description: '요격기 보조 모듈 사격 통제기 제작 해금.',
    prereq: 'analysis:craft', cost: { alloy: 15, 'craft:ufo-nav': 1 }, minEngineers: 12, baseDays: 4, creditTags: ['aero'], effect: {}, appliedBy: 'craft',
  },
  {
    id: 'foundry:interceptor-guns', name: '요격기 무장 개량', description: '요격기 무장 피해 +15%.',
    prereq: 'analysis:craft', cost: { alloy: 30, rare: 5 }, minEngineers: 15, baseDays: 5, creditTags: ['aero'], effect: {}, appliedBy: 'air',
  },
  {
    id: 'foundry:air-repair', name: '격납고 정비 교범', description: '요격기 수리 기간 −30%.',
    prereq: 'analysis:alloy', cost: { alloy: 20 }, minEngineers: 8, baseDays: 3, creditTags: ['aero'], effect: {}, appliedBy: 'air',
  },
];

export function findFoundryProject(id: string): FoundryProjectDef | undefined {
  return FOUNDRY_PROJECTS.find((p) => p.id === id);
}

/** 과제 자금 (기본 일수 × 10) */
export function foundryFunds(def: FoundryProjectDef): number {
  return def.baseDays * FOUNDRY_FUNDS_PER_DAY;
}

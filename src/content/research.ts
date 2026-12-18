// 연구·훈련 시설 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 5.2·7절.
// 연구는 자원을 내고 시작하며, 작전을 치를 때마다 1씩 진행된다(시간 단위 = 작전). 한 번에 하나만 진행한다.
// 연구가 끝나면 해당 장비를 정비소에서 제작할 수 있다. 명칭과 수치는 모두 [잠정]이다.
import type { MaterialId, RankIndex } from '../squad/contract';
import type { Cost } from './items';

export interface ResearchDef {
  id: string;
  name: string; // [잠정]
  description: string;
  cost: Cost;
  /** 연구에 소모하는 노획물·장비 (장비 ID → 수량) */
  costItems?: Readonly<Record<string, number>>;
  /** 완료까지 필요한 작전 수 */
  missions: number;
  /** 선행 연구 ID */
  requires: readonly string[];
  /** 완료해야 하는 스토리 챕터 수 (예: 2 → 챕터 2 성공 이후) */
  storyProgress: number;
  /** 완료하면 제작 가능해지는 장비 ID (items.ts) */
  unlocksItems: readonly string[];
}

export const RESEARCH: readonly ResearchDef[] = [
  {
    id: 'research_optics', name: '정밀 광학', description: '조준경 제작',
    cost: { sample: 30 }, missions: 1, requires: [], storyProgress: 0, unlocksItems: ['scope'],
  },
  {
    id: 'research_reinforced_armor', name: '강화 방호 소재', description: '강화 방호복 제작',
    cost: { sample: 30, alloy: 10 }, missions: 1, requires: [], storyProgress: 1, unlocksItems: ['armor_reinforced'],
  },
  {
    // 설계 5.2: 외계 합금 + 시료, 챕터 2 보상 이후
    id: 'research_laser', name: '집속 광선 무기', description: '무기 2단계(레이저) 제작',
    cost: { sample: 40, alloy: 20 }, missions: 2, requires: [], storyProgress: 2, unlocksItems: ['weapon_laser'],
  },
  {
    id: 'research_alloy_armor', name: '외계 합금 가공', description: '외계 합금 장갑 제작',
    cost: { alloy: 40, core: 1 }, missions: 2, requires: ['research_reinforced_armor'], storyProgress: 3,
    unlocksItems: ['armor_alloy'],
  },
  {
    // 설계 5.2: 핵심 부품 + 노획한 외계 무기 (원작의 "노획 무기 + 파편 + 희귀 원료" 구조)
    id: 'research_pulse', name: '펄스 에너지 응용', description: '무기 3단계(펄스) 제작',
    cost: { alloy: 40, core: 3 }, costItems: { alien_weapon: 2 }, missions: 3, requires: ['research_laser'], storyProgress: 3, unlocksItems: ['weapon_pulse'],
  },
];

export interface SquadSizeUpgradeDef {
  /** 업그레이드 후 분대 크기 */
  size: 5 | 6;
  name: string; // [잠정]
  cost: Cost;
  /** 명단에 이 계급 이상의 대원이 한 명 이상 있어야 한다 */
  minRank: RankIndex;
}

/** 장교 훈련 시설: 분대 확장 I(5명, 소위 이상 보유), II(6명, 대위 이상 보유). 비용 = 자원 + 장교 조건 [잠정] (설계 3.2) */
export const SQUAD_SIZE_UPGRADES: readonly SquadSizeUpgradeDef[] = [
  { size: 5, name: '분대 확장 I', cost: { sample: 60, alloy: 15 }, minRank: 4 },
  { size: 6, name: '분대 확장 II', cost: { sample: 100, alloy: 40, core: 2 }, minRank: 6 },
];

/** 장교 훈련 과제 효과 (메타 규칙이 적용한다) */
export interface TrainingEffect {
  /** 새 신병이 일병(병과 배정 완료)으로 입대한다 */
  recruitRank1?: boolean;
  /** 부상 기간(작전 수) 감소. 최소 1은 남는다 */
  woundReduction?: number;
  /** 작전당 처치 경험치 상한 가산 */
  killXpCapBonus?: number;
  /** 쓰러짐 출혈 시간 가산(초). 런에 RunLaunch.campaignMods.bleedOutBonusSec 로 넘긴다 */
  bleedOutBonusSec?: number;
}

export interface TrainingProjectDef {
  id: string;
  name: string; // [잠정] 자체 명칭
  description: string;
  cost: Cost;
  /** 명단에 이 계급 이상의 장교가 한 명 이상 있어야 한다 */
  minRank: RankIndex;
  effect: TrainingEffect;
}

/**
 * 장교 훈련 시설의 그 밖의 과제 (설계 3.2: 신병이 일병으로 입대, 부상 회복 단축, 출혈 시간 연장, 처치 경험치 증가) [잠정].
 * 한 번 이수하면 캠페인 끝까지 유지된다.
 */
export const TRAINING_PROJECTS: readonly TrainingProjectDef[] = [
  {
    id: 'training_field_rehab', name: '야전 재활 과정', description: '부상 회복 기간 1작전 단축 (최소 1)',
    cost: { sample: 60, alloy: 10 }, minRank: 4, effect: { woundReduction: 1 },
  },
  {
    id: 'training_veteran_intake', name: '선발 입대 과정', description: '새 신병이 일병으로 입대 (병과 배정·기본 능력)',
    cost: { sample: 80, alloy: 20 }, minRank: 4, effect: { recruitRank1: true },
  },
  {
    id: 'training_bleed_control', name: '지혈 숙달 과정', description: '쓰러진 대원의 출혈 시간 +10초',
    cost: { sample: 70, alloy: 15 }, minRank: 5, effect: { bleedOutBonusSec: 10 },
  },
  {
    id: 'training_after_action', name: '전투 사후 분석', description: '작전당 처치 경험치 상한 +20',
    cost: { sample: 70, alloy: 20, core: 1 }, minRank: 5, effect: { killXpCapBonus: 20 },
  },
];

export function findTraining(id: string): TrainingProjectDef | undefined {
  return TRAINING_PROJECTS.find((t) => t.id === id);
}

/** 새 캠페인 시작 자원 [잠정] */
export const STARTING_MATERIALS: Readonly<Record<MaterialId, number>> = { sample: 60, alloy: 0, core: 0 };

export function findResearch(id: string): ResearchDef | undefined {
  return RESEARCH.find((r) => r.id === id);
}

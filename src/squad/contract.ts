// 분대 시스템 세션 간 공통 계약 (타입 전용)
// 설계: docs/design/02-squad-system.md · 구현 명세: docs/tasks/03-squad-system.md
// 이 파일을 바꾸려면 세 작업(시뮬레이션·메타·기지 UI)에 모두 영향이 가므로 작업 일지에 근거를 남긴다.
// 모든 명칭과 수치는 [잠정]이다.

/** 병과. 신병은 첫 진급 때 네 병과 중 하나로 배정된다. */
export type ClassId = 'rookie' | 'assault' | 'heavy' | 'sniper' | 'support';

/** 무기 단계: 재래식 → 레이저 → 펄스 */
export type WeaponTier = 'conventional' | 'laser' | 'pulse';

/** 기지 자원 */
export type MaterialId = 'sample' | 'alloy' | 'core';

/** 계급 단계: 0 이등병(병과 미배정), 1 일병, 2 상병, 3 병장, 4~7 장교(소위·중위·대위·소령). XCOM 8계급 구조 */
export type RankIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 이 계급 이상이 장교다 */
export const OFFICER_MIN_RANK = 4;

/** 명단 상태. 전사자는 명단에서 빠지고 추모 명단으로 옮겨진다. */
export type SoldierStatus = 'ready' | 'wounded';

export interface Loadout {
  weaponTier: WeaponTier;
  /** 방어구 ID (content 데이터) */
  armor: string;
  /** 소형 장비 ID 목록 (기본 1칸) */
  items: string[];
}

/** 기지 명단의 대원 기록 (저장 대상) */
export interface SoldierRecord {
  id: string;
  name: string;
  classId: ClassId;
  rank: RankIndex;
  /** 조준 능력치 (XCOM의 Aim에 해당). 높을수록 발사 각도 흩어짐이 줄어든다. 진급 때 오른다. */
  aim: number;
  xp: number;
  /** 계급마다 고른 능력 ID */
  abilities: string[];
  kills: number;
  missions: number;
  status: SoldierStatus;
  /** 부상 회복까지 남은 작전 수 */
  woundMissions: number;
  loadout: Loadout;
}

/** 출격하는 대원 (런에 넘기는 값, 저장 기록의 부분 집합) */
export interface DeployedSoldier {
  id: string;
  name: string;
  classId: ClassId;
  rank: RankIndex;
  aim: number;
  abilities: string[];
  loadout: Loadout;
}

export const SQUAD_SIZE = { initial: 4, max: 6 } as const;

/** 미션 종류. 방어 외에는 모두 "목표 → 후송 지점 탈출"로 끝난다. */
export type MissionKind = 'recover' | 'rescue' | 'destroy' | 'capture' | 'eliminate' | 'defend';

/** 시뮬레이션이 현재 지원하는 미션 종류. 메타 쪽 일반 미션 생성은 이 목록 안에서만 고른다. 시뮬레이션이 종류를 추가하면 여기도 늘린다. */
export const SUPPORTED_MISSION_KINDS: readonly MissionKind[] = ['recover', 'capture', 'eliminate'];

/** 작전실 미션 목록의 한 항목 */
export interface MissionOffer {
  id: string;
  kind: MissionKind;
  title: string;
  region: string;
  /** 1~3 */
  difficulty: 1 | 2 | 3;
  /** 스토리 미션이면 chapterId 가 있다 (src/content/chapters.ts 의 id) */
  story: boolean;
  chapterId?: string;
  rewards: Partial<Record<MaterialId, number>>;
  /** 이 일반 미션을 고르지 않았을 때 오르는 위협도 */
  threatOnIgnore: number;
  /** 런 시드 */
  seed: number;
}

/** 기지 → 런 시작 입력 */
export interface RunLaunch {
  mission: MissionOffer;
  squad: DeployedSoldier[];
  /** 캠페인 위협도 (0 이상, 스폰 강도에 반영) */
  threat: number;
}

/** 대원별 작전 결과. 남겨진 쓰러진 대원과 전멸 시 쓰러진 대원은 kia 다. */
export type SoldierRunOutcome = 'ok' | 'wounded' | 'kia';

export interface SoldierRunResult {
  id: string;
  outcome: SoldierRunOutcome;
  kills: number;
  damageTaken: number;
  /** 작전 중 쓰러진 횟수 */
  downedCount: number;
}

/** 런 → 기지 결과 보고 */
export interface MissionReport {
  missionId: string;
  /** success: 목표 달성 후 탈출, aborted: 목표 전 철수, failed: 전멸 */
  outcome: 'success' | 'aborted' | 'failed';
  soldiers: SoldierRunResult[];
  /** 작전 중 수거한 자원 (성공 보상과 별도) */
  materialsGained: Partial<Record<MaterialId, number>>;
  timeSec: number;
}

// 미션 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 8절, 스토리: docs/research/story-arc-proposal-claude.md 2절.
// 작전실 목록 = 스토리 미션(7챕터, 순서대로 열림) + 일반 미션(무작위 2~3개).
// 일반 미션 하나를 고르면 나머지는 사라지고, 고르지 않은 미션의 threatOnIgnore 만큼 위협도가 오른다.
// 지역·작전명은 자체 가안이며 실제 지명이나 원작 명칭을 쓰지 않는다. 모든 명칭과 수치는 [잠정]이다.
import type { MaterialId, MissionKind } from '../squad/contract';
import { findChapter } from './chapters';

export interface StoryMissionDef {
  /** 챕터 번호 1~7 */
  number: number;
  /** src/content/chapters.ts 의 챕터 id. 그 챕터가 아직 없으면 스토리 미션은 "준비 중"으로 잠긴다. */
  chapterId: string;
  title: string; // [잠정]
  kind: MissionKind;
  region: string;
  difficulty: 1 | 2 | 3;
  rewards: Partial<Record<MaterialId, number>>;
}

// 챕터 1(생존)은 설계 8절에 따라 "지휘체 처치 → 탈출"(섬멸)로 본다.
// 챕터 4~7의 chapterId 는 시뮬레이션이 챕터를 추가할 때 같은 id 를 쓰도록 미리 정한 가안이다.
export const STORY_MISSIONS: readonly StoryMissionDef[] = [
  { number: 1, chapterId: 'ch1-first-signal', title: '첫 신호', kind: 'eliminate', region: '도시 외곽', difficulty: 1, rewards: { sample: 40 } },
  { number: 2, chapterId: 'ch2-crash-site', title: '추락 지점', kind: 'recover', region: '추락 현장', difficulty: 1, rewards: { sample: 20, alloy: 30 } },
  { number: 3, chapterId: 'ch3-hunt', title: '사냥', kind: 'capture', region: '송신 중계소', difficulty: 2, rewards: { sample: 30, core: 2 } },
  { number: 4, chapterId: 'ch4-night-of-fear', title: '공포의 밤', kind: 'rescue', region: '도심 주거 구역', difficulty: 2, rewards: { sample: 40, alloy: 20 } },
  { number: 5, chapterId: 'ch5-backtrace', title: '역추적', kind: 'destroy', region: '지상 거점', difficulty: 3, rewards: { alloy: 20, core: 3 } },
  { number: 6, chapterId: 'ch6-nest', title: '둥지', kind: 'eliminate', region: '외계 거점 내부', difficulty: 3, rewards: { alloy: 30, core: 3 } },
  { number: 7, chapterId: 'ch7-source', title: '근원', kind: 'eliminate', region: '근원', difficulty: 3, rewards: {} },
];

export const STORY_CHAPTER_COUNT = STORY_MISSIONS.length;

/** 스토리 미션을 지금 시뮬레이션이 실행할 수 있는가 (챕터 데이터가 있는가) */
export function storyMissionPlayable(def: StoryMissionDef): boolean {
  return findChapter(def.chapterId) !== undefined;
}

/** 일반 미션 생성 규칙 [잠정] */
export const GENERAL_MISSIONS = {
  /** 한 번에 뜨는 일반 미션 수 [최소, 최대]. 원작은 보통 세 곳에서 동시에 뜬다(설계 1·8절) */
  count: [3, 3] as const,
  /** 난이도별 보상 (종류별 기본값 × 난이도) */
  rewardsPerDifficulty: {
    recover: { sample: 15, alloy: 5 },
    rescue: { sample: 20 },
    destroy: { alloy: 10 },
    capture: { sample: 10, alloy: 5 },
    eliminate: { sample: 10, alloy: 10 },
    defend: { sample: 15 },
  } as Readonly<Record<MissionKind, Partial<Record<MaterialId, number>>>>,
  /** 난이도 3 포획·섬멸에는 핵심 부품 1개를 더한다 */
  coreAtDifficulty: 3,
  /** 고르지 않았을 때 오르는 위협도 (난이도 1, 2, 3) */
  threatOnIgnore: [1, 1, 2] as const,
} as const;

/** 작전 성공 시 확보하는 노획물 (미션 종류 → 장비 ID·수량) [잠정]. 설계 5.2: 포획·회수 미션에서 외계 무기 노획 */
export const ARTIFACT_REWARDS: Readonly<Partial<Record<MissionKind, Readonly<Record<string, number>>>>> = {
  recover: { alien_weapon: 1 },
  capture: { alien_weapon: 1 },
};

/**
 * 위협도 변화 [잠정]. 설계 8절: 원작은 지역별 공포(고르지 않은 곳 +2, 고른 곳 감소)지만,
 * 전략층(지역·위성) 설계 전까지는 단일 위협도로 단순화한다. 위협도 최대일 때의 결과는 미결정(설계 10절 4).
 */
export const THREAT = {
  /** 일반 미션 성공 시 감소 (원작: 대응한 지역 공포 감소) */
  onGeneralSuccess: -1,
  /** 목표 전 철수 */
  onAborted: 1,
  /** 전멸 */
  onFailed: 2,
  /** 화면 표시용 기준치. 이 값을 넘어도 지금은 아무 일도 일어나지 않는다. */
  display: 10,
} as const;

/**
 * 일반 미션 지역과 권역 [잠정, 자체 가상 지명].
 * 원작은 나라별 공포와 대륙 단위 전파(고르지 않은 곳 +2, 같은 대륙 +1, 고른 곳 감소)가 있다(설계 8절).
 * 지금은 단일 위협도만 쓰지만, 전략층(docs/design/04-strategy-layer.md)이 지역 공포를 도입할 때
 * 지역 id·권역 id 를 그대로 쓸 수 있도록 데이터를 이 구조로 둔다. 일반 미션은 서로 다른 권역에서 뜬다.
 */
export interface AreaDef {
  id: string;
  name: string;
}

export interface RegionDef {
  id: string;
  name: string;
  area: string;
}

export const AREAS: readonly AreaDef[] = [
  { id: 'area_north', name: '북부 권역' },
  { id: 'area_coast', name: '해안 권역' },
  { id: 'area_metro', name: '도심 권역' },
  { id: 'area_inland', name: '내륙 권역' },
];

export const REGIONS: readonly RegionDef[] = [
  { id: 'north_harbor', name: '북부 항만 구역', area: 'area_north' },
  { id: 'north_dam', name: '댐 관리 구역', area: 'area_north' },
  { id: 'north_mine', name: '폐광 입구', area: 'area_north' },
  { id: 'north_relay', name: '산간 송신소', area: 'area_north' },
  { id: 'coast_refinery', name: '외곽 정유 단지', area: 'area_coast' },
  { id: 'coast_windbreak', name: '해안 방풍림', area: 'area_coast' },
  { id: 'coast_hangar', name: '항공 정비창', area: 'area_coast' },
  { id: 'coast_warehouse', name: '강변 물류 창고', area: 'area_coast' },
  { id: 'metro_market', name: '구시가지 시장', area: 'area_metro' },
  { id: 'metro_depot', name: '지하철 차량 기지', area: 'area_metro' },
  { id: 'metro_campus', name: '대학 연구동', area: 'area_metro' },
  { id: 'inland_railyard', name: '폐쇄된 철도 조차장', area: 'area_inland' },
  { id: 'inland_agri', name: '농업 연구 단지', area: 'area_inland' },
  { id: 'inland_rest_stop', name: '고속도로 휴게소', area: 'area_inland' },
  { id: 'inland_pump', name: '공단 배수장', area: 'area_inland' },
];

/** MissionOffer.region(표시명)으로 지역 찾기. 스토리 미션 지역은 목록에 없다. */
export function findRegionByName(name: string): RegionDef | undefined {
  return REGIONS.find((r) => r.name === name);
}

/** 작전명 = 앞말 + 뒷말 + "작전". 예: "잿빛 등대 작전" */
export const OPERATION_NAME_PARTS = {
  first: ['잿빛', '붉은', '고요한', '깊은', '푸른', '젖은', '차가운', '마지막', '긴', '흰', '검은', '낮은'],
  second: ['등대', '바람', '여울', '창', '그림자', '울타리', '불꽃', '종', '파도', '갈대', '돌', '서리'],
} as const;

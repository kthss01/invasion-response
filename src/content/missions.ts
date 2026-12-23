// 미션 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 8절, 스토리 관문: docs/design/05-research.md 4.6,
// 스토리: docs/research/story-arc-proposal-claude.md 2절.
// 작전실 목록 = 스토리 미션(7챕터, 관문이 열리면 순서대로 나옴) + 일반 미션(무작위 3개).
// 일반 미션 하나를 고르면 나머지는 사라지고, 고르지 않은 미션의 threatOnIgnore 만큼 위협도가 오른다.
// 지역·작전명은 자체 가안이며 실제 지명이나 원작 명칭을 쓰지 않는다. 모든 명칭과 수치는 [잠정]이다.
import type { MaterialId, MissionKind, ResearchId, ResourceBag } from '../squad/contract';
import { findChapter } from './chapters';

/**
 * 스토리 관문 (05 4.6 관문 G1~G6, 챕터 1은 관문 0 = 조건 없음). 조건을 모두 채워야 그 챕터의 스토리 미션이 작전실에 나온다.
 * 시설은 전략층(04)이 들어오기 전까지 "그 시설을 여는 연구를 끝냄"으로 본다(과도기).
 */
export interface StoryGate {
  /** 05 문서의 관문 번호 */
  gate: number;
  /** 끝내야 하는 연구 */
  research: readonly ResearchId[];
  /** 있어야 하는 시설 (FacilityId) */
  facilities: readonly string[];
  /** 재고에 있어야 하는 제작품 (장비 ID → 수량). 소모하지 않는다 */
  items: Readonly<Record<string, number>>;
  /** 전략층 조건의 표시 문구. firstShootdown 처럼 판정하는 조건이 없으면 표시만 한다 (G6 자원 대원) */
  pendingStrategy?: string;
  /** 비행체를 한 번 이상 격추해야 한다 (G1, 결정 51의 6). 1장 뒤 정찰선이 반드시 나오도록 전략층이 보장한다 */
  firstShootdown?: true;
}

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
  /** 이 챕터를 여는 관문 */
  gate: StoryGate;
  /**
   * 성공하면 보장하는 노획물 (05 4.6). 런이 보고한 노획(loot)과 합쳐 이 수량에 못 미치면 채워 준다.
   * 런 쪽 노획 보고가 아직 없어도 스토리가 막히지 않게 하는 장치다.
   */
  storyLoot: ResourceBag;
}

const NO_GATE = { research: [], facilities: [], items: {} } as const;

// 챕터 1(생존)은 설계 8절에 따라 "지휘체 처치 → 탈출"(섬멸)로 본다.
// 챕터 4~7의 chapterId 는 시뮬레이션이 챕터를 추가할 때 같은 id 를 쓰도록 미리 정한 가안이다.
// 관문 연구·노획물·시설 ID 는 05 개정 2(bb94fb2)·04 5.2와 같다. 관문 연구가 여는 chapter:<chapterId> 해금은 기록용이고,
// 실제 판정은 이 표의 gate 조건으로 한다 (둘의 일치는 tests/meta-content 가 검사한다).
export const STORY_MISSIONS: readonly StoryMissionDef[] = [
  {
    number: 1, chapterId: 'ch1-first-signal', title: '첫 신호', kind: 'eliminate', region: '도시 외곽', difficulty: 1, rewards: { sample: 40, alloy: 10 },
    gate: { gate: 0, ...NO_GATE },
    // 에너지 시료는 G1 재료. 유해 2구는 시뮬레이션 노획 보고(RunLoot) 전의 과도기 보장 (G2의 외계 생체 기초 재료)
    // 합금 10: 결정 51 — 첫 성공 뒤 합금 장비(조준경·방탄 조끼, 합금 5) 하나를 살 수 있게 [잠정]
    storyLoot: { 'artifact:energy-sample': 1, 'specimen:chaser': 1, 'specimen:invasion_leader': 1 },
  },
  {
    number: 2, chapterId: 'ch2-crash-site', title: '추락 지점', kind: 'recover', region: '추락 현장', difficulty: 1, rewards: { sample: 20, alloy: 30 },
    gate: { gate: 1, research: ['story:signal-analysis'], facilities: [], items: {}, pendingStrategy: '첫 비행체 격추 (요격 공중전)', firstShootdown: true },
    storyLoot: { 'artifact:crash-core': 1 },
  },
  {
    number: 3, chapterId: 'ch3-hunt', title: '사냥', kind: 'capture', region: '송신 중계소', difficulty: 2, rewards: { sample: 30, core: 2 },
    gate: { gate: 2, research: ['story:wreck-analysis', 'autopsy:chaser', 'equipment:stun-device'], facilities: ['containment'], items: {} },
    storyLoot: { 'captive:warden': 1, 'weapon:warden': 1 },
  },
  {
    number: 4, chapterId: 'ch4-night-of-fear', title: '공포의 밤', kind: 'rescue', region: '도심 주거 구역', difficulty: 2, rewards: { sample: 40, alloy: 20 },
    gate: { gate: 3, research: ['interrogate:warden'], facilities: ['containment'], items: {} },
    storyLoot: { 'artifact:comm-device': 1 },
  },
  {
    number: 5, chapterId: 'ch5-backtrace', title: '역추적', kind: 'destroy', region: '지상 거점', difficulty: 3, rewards: { alloy: 20, core: 3 },
    gate: { gate: 4, research: ['story:signal-decode'], facilities: ['signal-decoder'], items: {} },
    storyLoot: { 'artifact:nest-core': 1 },
  },
  {
    number: 6, chapterId: 'ch6-nest', title: '둥지', kind: 'eliminate', region: '외계 거점 내부', difficulty: 3, rewards: { alloy: 30, core: 3 },
    gate: { gate: 5, research: ['story:nest-key'], facilities: [], items: { nest_key: 1 } },
    // 둥지 통제 장치는 근원 좌표 계산(연구 비용 1)과 진입 관문실(시설 비용 1)에 하나씩 쓰인다 → 2개 (작업 04 관문 검사)
    storyLoot: { 'artifact:nest-device': 2 },
  },
  {
    number: 7, chapterId: 'ch7-source', title: '근원', kind: 'eliminate', region: '근원', difficulty: 3, rewards: {},
    gate: { gate: 6, research: ['story:source-coordinates'], facilities: ['gate-chamber'], items: {}, pendingStrategy: '자원 대원 1명 지정' },
    storyLoot: {},
  },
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
    defuse: { sample: 20 },
    escort: { alloy: 10 },
    raid: { alloy: 10 },
  } as Readonly<Record<MissionKind, Partial<Record<MaterialId, number>>>>,
  /** 난이도 3 포획·섬멸에는 핵심 부품 1개를 더한다 */
  coreAtDifficulty: 3,
  /** 고르지 않았을 때 오르는 위협도 (난이도 1, 2, 3) */
  threatOnIgnore: [1, 1, 2] as const,
} as const;

/**
 * 일반 미션 성공 시 더 받는 확장 재료 (종류별 기본값 × 난이도) [잠정]. 05 7.3: 회수·파괴는 공명 결정(rare), 섬멸·방어는 파편.
 * 미션 보상(MissionOffer.rewards)은 계약상 기본 3종만 담으므로, 확장 재료는 메타가 종류·난이도로 계산한다.
 */
export const GENERAL_EXTRA_REWARDS: Readonly<Record<MissionKind, ResourceBag>> = {
  recover: { fragment: 2, rare: 1 },
  rescue: {},
  destroy: { rare: 1 },
  capture: { fragment: 2 },
  eliminate: { fragment: 3 },
  defend: { fragment: 3 },
  defuse: { rare: 1 },
  escort: { fragment: 3 },
  raid: { fragment: 3, rare: 1 },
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

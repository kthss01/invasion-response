// 전장 장소(결정 24·52): 미션·챕터·지역 → 장소 ID. 순수 함수이며 시뮬레이션과 게임 난수를 쓰지 않는다.
// 장소는 바닥 그림과 낮은 엄폐물 자리를 정한다(simulation/cover.ts). 이동에는 영향이 없다.
import { REGIONS } from '../content/missions';
import type { MissionOffer } from '../squad/contract';
import { hash3 } from './noise';

export type PlaceId =
  | 'suburb' // 도시 외곽 (챕터 1)
  | 'downtown' // 도심 주거 구역 (챕터 4)
  | 'industrial' // 산업 구역
  | 'research' // 연구 단지
  | 'crash' // 추락지 (챕터 2)
  | 'forest' // 숲·산간 송신소 (챕터 3)
  | 'farmland' // 농지
  | 'outpost' // 외계 지상 거점 (챕터 5)
  | 'nest' // 외계 거점 내부 (챕터 6)
  | 'source' // 근원 (챕터 7)
  | 'debris'; // 공중 폭파한 비행체의 잔해가 떨어진 곳

/** 화면 표시명 [잠정]. 순서가 장소별 배치 시드에 들어가므로(scenes.ts) 새 장소는 끝에 더한다 */
export const PLACE_NAMES: Readonly<Record<PlaceId, string>> = {
  suburb: '도시 외곽',
  downtown: '도심 주거 구역',
  industrial: '산업 구역',
  research: '연구 단지',
  crash: '추락 현장',
  forest: '산간 숲',
  farmland: '농지',
  outpost: '외계 지상 거점',
  nest: '외계 거점 내부',
  source: '근원',
  debris: '잔해 낙하 지대',
};

export const PLACE_IDS = Object.keys(PLACE_NAMES) as PlaceId[];

/** 장소 배치 시드: 같은 런 시드라도 장소마다 배치가 달라지게 섞는다. 게임 RNG 는 건드리지 않는다 */
export function sceneSeed(place: PlaceId, runSeed: number): number {
  return hash3(runSeed, PLACE_IDS.indexOf(place), 0x7e11a) | 0;
}

/** 스토리 챕터 id → 장소 (src/content/missions.ts STORY_MISSIONS 의 chapterId·region 과 맞춘다) */
export const CHAPTER_PLACES: Readonly<Record<string, PlaceId>> = {
  'ch1-first-signal': 'suburb',
  'ch2-crash-site': 'crash',
  'ch3-hunt': 'forest',
  'ch4-night-of-fear': 'downtown',
  'ch5-backtrace': 'outpost',
  'ch6-nest': 'nest',
  'ch7-source': 'source',
};

/** 일반 미션 현장 id(REGIONS) → 장소 */
export const SITE_PLACES: Readonly<Record<string, PlaceId>> = {
  north_harbor: 'industrial',
  north_dam: 'industrial',
  north_mine: 'forest',
  north_relay: 'forest',
  coast_refinery: 'industrial',
  coast_windbreak: 'forest',
  coast_hangar: 'industrial',
  coast_warehouse: 'industrial',
  metro_market: 'downtown',
  metro_depot: 'industrial',
  metro_campus: 'research',
  inland_railyard: 'industrial',
  inland_agri: 'farmland',
  inland_rest_stop: 'suburb',
  inland_pump: 'industrial',
};

/** 현장을 알 수 없는 미션(테스트 모드 '시험장' 등)이 시드로 고르는 후보 */
const FALLBACK: readonly PlaceId[] = ['suburb', 'industrial', 'forest', 'research', 'farmland', 'downtown'];

type PlaceInput = Pick<MissionOffer, 'story' | 'chapterId' | 'origin' | 'region'>;

export function placeForMission(m: PlaceInput, seed: number): PlaceId {
  if (m.story && m.chapterId && CHAPTER_PLACES[m.chapterId]) return CHAPTER_PLACES[m.chapterId];
  if (m.origin === 'crash' || m.origin === 'debris') return m.origin;
  if (m.origin === 'grounded') return 'crash'; // 바닥은 실내 맵이 그린다. 환경음과 표시가 쓰는 장소
  if (m.origin === 'landed') return 'farmland'; // 외딴 농지에 내려앉은 비행체 (눌린 원형 무늬)
  // region 은 "지역 · 현장명" 또는 현장명이다
  const site = REGIONS.find((r) => m.region.endsWith(r.name));
  if (site && SITE_PLACES[site.id]) return SITE_PLACES[site.id];
  return FALLBACK[hash3(seed, 17, 0x51) % FALLBACK.length];
}

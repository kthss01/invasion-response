// 작전(챕터) 기능에 쓰는 표시 문구. 모두 [잠정] 임시 표시명이며, 원작 고유 명칭을 쓰지 않는다.
// 테마 계층의 content.ts 와 분리해 둔다(파일 소유 분리). 표시명이 확정되면 content.ts 로 옮길 수 있다.
import type { RangedKind } from './balance';
import type { ObjectiveKind } from './chapters';

/** 원거리 사격 개체 표시명 [잠정] */
export const RANGED_NAMES: Record<RangedKind, string> = {
  spitter: '잿빛 사수', // 개정 전 산성 사격체 (03 개정 2, 결정 32)
};

/** 포획 대상 엘리트 표시명 [잠정] */
export const ELITE_NAME = '지휘 개체';

/** 목표 종류 이름 [잠정] */
export const OBJECTIVE_NAMES: Record<ObjectiveKind, string> = {
  survive: '생존',
  recover: '회수',
  capture: '포획',
  rescue: '구조',
  destroy: '파괴',
  defuse: '확산 저지',
  escort: '호송',
  covert: '비밀 작전',
  defend: '방어',
  raid: '비행체 돌입',
};

/** 챕터 4~7 적·보스·목표물 표시명 [잠정] (03 3.0 의 임시 이름, 안정 ID → 이름) */
export const CHAPTER_ENEMY_NAMES: Record<string, string> = {
  linker: '연결체',
  infector: '번식체',
  host: '숙주',
  repair_drone: '보수 드론',
  glider: '강하체',
  controller: '통제체',
  trooper: '강습체',
  breaker: '돌파체',
  brood_mother: '번식 모체',
  walker: '중보행 포대',
  nest_controller: '둥지 통제체',
  overseer: '주재체',
  origin: '근원체',
  outpost_spire: '거점 구조물',
};

/** 구조 목표의 시민 표시명 [잠정] */
export const CIVILIAN_NAME = '시민';

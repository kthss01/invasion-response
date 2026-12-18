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
};

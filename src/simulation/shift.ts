// 뱀서 전환: 분대 레벨, 경험치 조각, 전술 (docs/design/15-survivor-shift.md, 결정 79).
// RunLaunch.survivorShift 가 있는 런에서만 state.shift 가 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 분대 레벨은 전투마다 1에서 시작하고 런과 함께 사라진다. 대원별 경험치·계급·저장 형식과 섞지 않는다.
import type { TacticId } from '../content/survivorShift';
import type { RunLaunch } from '../squad/contract';

/** 바닥에 떨어진 경험치 조각 */
export interface ShiftShard {
  id: number;
  x: number;
  y: number;
  /** 담긴 경험치. 합쳐진 조각은 1보다 크다 */
  value: number;
  alive: boolean;
  /** 떨어진 틱 (표시 연출용) */
  tick: number;
  /** 끌려오는 중 */
  pulled: boolean;
}

/** 뱀서 전환 진행 상태 (표시층은 읽기만 한다) */
export interface ShiftRun {
  /** 분대 레벨 (1부터) */
  level: number;
  /** 이번 레벨에서 모은 경험치와 다음 레벨까지 필요한 경험치 */
  xp: number;
  xpNext: number;
  shards: ShiftShard[];
  /** 전술별 단계 (0 = 없음, 최대 TACTIC_MAX_RANK) */
  tactics: Record<TacticId, number>;
  /** 고르는 중인 전술 (state.phase === 'levelup' 일 때만 1~3개, 아니면 빈 배열) */
  choices: TacticId[];
  /** 고른 기록 (순서대로) */
  picks: { tick: number; id: TacticId; rank: number }[];
}

/** 이 출격에 뱀서 전환을 적용하는가. 기지 방어전에는 적용하지 않는다 */
export function shiftEnabled(launch: RunLaunch): boolean {
  return launch.survivorShift !== undefined && !launch.defense;
}

export function createShift(): ShiftRun {
  return {
    level: 1,
    xp: 0,
    xpNext: 1,
    shards: [],
    tactics: { pierce: 0, chainBlast: 0, escortDrone: 0, shockwave: 0, rapidReload: 0, fieldAid: 0 },
    choices: [],
    picks: [],
  };
}

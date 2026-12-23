// 요격기 파일럿 수치 (결정 47·48). 파일럿은 기체와 따로 있는 인물이고, 귀환한 뒤에만 성장한다. 모두 [잠정].
// 숙련이 공중전에 주는 효과는 src/content/aircraft.ts 의 PILOT_SKILL_EFFECT 에 있다.
import type { PilotSkills } from '../squad/contract';

/** 시작 파일럿 수. 시작 요격기와 같은 수로 한 명씩 배치한다 */
export const STARTING_PILOTS = 2;

/** 시작 숙련 합 (조준·기동·침착에 시드로 나눈다, 한 항목 최대 2) */
export const STARTING_SKILL_POINTS = 3;

/** 계급 이름 (0부터). 자체 표기이며 실제 군 계급 체계를 그대로 따르지 않는다 */
export const PILOT_RANKS: readonly string[] = ['신임', '부조종', '조종', '선임', '편대장', '에이스'];

/** 다음 계급에 필요한 누적 경험 (PILOT_RANKS 와 같은 길이). 계급이 오르면 숙련 1점 */
export const PILOT_RANK_XP: readonly number[] = [0, 4, 10, 18, 30, 46];

/** 귀환 후 경험 [잠정] */
export const PILOT_XP = {
  /** 살아 돌아온 출격 */
  sortie: 1,
  /** 작은 비행체 이만큼 처치마다 +1 */
  escortKillsPerXp: 5,
  /** 모선 격추 */
  shotDown: 3,
  /** 철수(aborted)는 출격 경험만 */
} as const;

/** 출격 뒤 휴식 일수 (기체 재무장 1일과 맞춘다) */
export const PILOT_REST_DAYS = 1;

/** 기체를 잃고 탈출했을 때 부상 회복 일수. 탈출은 지금은 항상 성공 (구조 미션은 후속) */
export const PILOT_WOUND_DAYS = 6;

/** 숙련이 같을 때 올리는 순서 */
export const PILOT_SKILL_ORDER: readonly (keyof PilotSkills)[] = ['aim', 'maneuver', 'composure'];

export const PILOT_SKILL_NAMES: Readonly<Record<keyof PilotSkills, string>> = { aim: '조준', maneuver: '기동', composure: '침착' };

/** 파일럿 호출부호 (자체 목록, 요격기 호출명과 겹치지 않게) */
export const PILOT_CALLSIGNS: readonly string[] = ['서리', '파도', '등불', '바람', '모래', '별똥', '돌개', '노을', '은하', '천둥', '안개', '새벽'];

export const PILOT_STATUS_NAMES = { ready: '대기', resting: '휴식', wounded: '부상' } as const;

// 구조 요청과 영입 후보 (결정 50). 문구와 수치는 모두 [잠정]이다.
// 규칙: src/meta/rescue.ts(후보·영입·귀향), src/meta/strategy/rescues.ts(구조 요청 생성), src/content/rescueMission.ts(작전 정의)
import type { ClassId } from '../squad/contract';

/** 구조 요청 미션 [잠정]. 자원 미션(RESOURCE_MISSION)과 같은 방식: 한 번에 하나, 놓쳐도 공포는 오르지 않는다 */
export const RESCUE_MISSION = {
  firstDay: 3,
  intervalDays: 6,
  jitterDays: 2,
  deadlineHours: 72,
  difficulty: 1 as const,
  rewards: { sample: 10 },
  title: '구조 요청',
  sites: ['고립된 대피소', '막힌 지하 상가', '버려진 휴게소', '무너진 학교', '정전된 병원'] as readonly string[],
} as const;

/**
 * 막힘 방지 [잠정] (검토 문서 2026-12-19 6.1절의 지원팀 안): 출격 가능한 대원이 모자라도 구조 요청에는 나갈 수 있다.
 * - 출격 가능 대원이 guaranteeBelow 명보다 적으면 구조 요청이 늘 하나 있다.
 *   fillTo 와 같게 둔다: 넷을 못 채우는 날에는 늘 넷이 갈 수 있는 작전이 있다 (결정 91, 전에는 3)
 * - 구조 요청에 나갈 때 출격 가능 대원이 fillTo 명보다 적으면 모자란 만큼 협약 지원 대원이 함께 간다.
 *   지원 대원은 명단에 남지 않고 경험치도 없다. 지원 대원이 끼면 위협도는 threatCap 을 넘지 않는다.
 */
export const RESCUE_SUPPORT = { guaranteeBelow: 4, fillTo: 4, threatCap: 2 } as const;

/** 후보·귀향 규칙 [잠정] */
export const RESCUE_RULES = {
  /** 입대 의사가 있을 확률 */
  willingChance: 0.65,
  /** 영입할 때 이미 가진 경험치. 일병까지 100 이므로 작전 한 번이면 병과를 고른다 (결정 84: 구하러 갈 이유) */
  enlistXp: 60,
  /** 명단이 이보다 적으면 작전마다 적어도 한 명은 입대를 원한다 (막힘 방지) */
  sureVolunteerBelow: 4,
  /** 같은 작전의 첫 귀향이 지역 공포를 낮추지 못할 때(공포 0·이탈)와 그 뒤 귀향마다 받는 시료 */
  returnSample: 4,
} as const;

export type AptitudeId = 'none' | 'marksman' | 'sturdy' | 'swift' | 'steady';

export interface AptitudeDef {
  id: AptitudeId;
  name: string;
  /** 화면 설명 한 줄 */
  text: string;
  bonus: { aim?: number; maxHp?: number; mobility?: number; will?: number };
  /** 어울리는 병과 (안내만, 강제하지 않는다) */
  suggests: ClassId | null;
}

export const APTITUDES: readonly AptitudeDef[] = [
  { id: 'none', name: '평범함', text: '두드러진 적성은 없다', bonus: {}, suggests: null },
  { id: 'marksman', name: '눈썰미', text: '조준 +4', bonus: { aim: 4 }, suggests: 'sniper' },
  { id: 'sturdy', name: '강한 체력', text: '체력 +12', bonus: { maxHp: 12 }, suggests: 'heavy' },
  { id: 'swift', name: '빠른 발', text: '이동 +10', bonus: { mobility: 10 }, suggests: 'assault' },
  { id: 'steady', name: '침착함', text: '의지 +8', bonus: { will: 8 }, suggests: 'support' },
];

export interface BackgroundDef {
  id: string;
  name: string;
  aptitude: AptitudeId;
}

/** 후보의 배경. 적성은 배경에서 나온다 */
export const BACKGROUNDS: readonly BackgroundDef[] = [
  { id: 'nurse', name: '간호사', aptitude: 'steady' },
  { id: 'firefighter', name: '소방관', aptitude: 'sturdy' },
  { id: 'courier', name: '우편 배달원', aptitude: 'swift' },
  { id: 'ranger', name: '산림 감시원', aptitude: 'marksman' },
  { id: 'teacher', name: '교사', aptitude: 'steady' },
  { id: 'carpenter', name: '목수', aptitude: 'sturdy' },
  { id: 'cyclist', name: '자전거 선수', aptitude: 'swift' },
  { id: 'surveyor', name: '측량 기사', aptitude: 'marksman' },
  { id: 'cook', name: '요리사', aptitude: 'none' },
  { id: 'driver', name: '버스 기사', aptitude: 'steady' },
  { id: 'farmer', name: '농부', aptitude: 'sturdy' },
  { id: 'student', name: '대학생', aptitude: 'none' },
  { id: 'clerk', name: '가게 점원', aptitude: 'none' },
  { id: 'electrician', name: '전기 기사', aptitude: 'none' },
];

export function findAptitude(id: string): AptitudeDef | undefined {
  return APTITUDES.find((a) => a.id === id);
}

export function findBackground(id: string): BackgroundDef | undefined {
  return BACKGROUNDS.find((b) => b.id === id);
}

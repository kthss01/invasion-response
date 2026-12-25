// 분대 누적 레벨 (docs/design/18-identity-overhaul.md 3절). 이름과 수치는 모두 [잠정]이다.
// 작전마다 1부터 오르는 "분대 레벨"(survivorShift.ts)이 점수가 되어 분대에 쌓인다. 화면에서는 둘을 "분대 레벨"과 "누적 레벨"로 늘 구별해 쓴다.
// 능력치는 올리지 않는다. 고유 스킬과 고르는 폭이 자란다.
import type { MissionReport } from '../squad/contract';
import type { SquadSkillRank } from './squadSpecialties';

export interface SquadLevelDef {
  level: number;
  /** 이 레벨에 이르는 누적 점수 */
  points: number;
  /** 새로 열리는 혜택 */
  name: string;
  text: string;
}

export const SQUAD_LEVELS: readonly SquadLevelDef[] = [
  { level: 1, points: 0, name: '고유 스킬 Ⅰ', text: '특기의 고유 스킬을 쓴다' },
  { level: 2, points: 30, name: '준비된 전술', text: '특기의 시작 전술을 1단계로 들고 싸움을 시작한다' },
  { level: 3, points: 75, name: '짝 맞추기', text: '첫 전술 고르기에 특기의 짝 전술이 반드시 나온다' },
  { level: 4, points: 130, name: '고유 스킬 Ⅱ', text: '고유 스킬이 2단계로 자란다' },
  { level: 5, points: 195, name: '작전 변경', text: '전술 후보를 한 작전에 한 번 다시 뽑는다' },
  { level: 6, points: 270, name: '교대 근무', text: '작전 뒤 쌓이는 피로가 20% 준다' },
  { level: 7, points: 355, name: '고유 스킬 Ⅲ', text: '고유 스킬이 3단계로 자란다' },
  { level: 8, points: 450, name: '준비된 전술 Ⅱ', text: '시작 전술을 2단계로 들고 싸움을 시작한다' },
  { level: 9, points: 560, name: '작전 변경 Ⅱ', text: '전술 후보를 한 작전에 두 번 다시 뽑는다' },
  { level: 10, points: 700, name: '정예 분대', text: '고유 스킬의 대기 시간이 25% 준다 (방전 폭풍은 번개가 3분의 1 더 번진다). 분대 표식에 테두리가 생긴다' },
];

export const SQUAD_LEVEL_MAX = SQUAD_LEVELS.length;

/** 누적 점수 → 누적 레벨 (1~10) */
export function squadLevel(points: number): number {
  let level = 1;
  for (const l of SQUAD_LEVELS) if (points >= l.points) level = l.level;
  return level;
}

export interface SquadLevelProgress {
  level: number;
  points: number;
  /** 이 레벨이 시작한 점수와 다음 레벨의 점수. 마지막 레벨이면 to 는 null */
  from: number;
  to: number | null;
  /** 이 레벨 안에서 찬 정도 0~1 */
  frac: number;
  /** 다음에 열리는 혜택 */
  next: SquadLevelDef | null;
}

export function squadLevelProgress(points: number): SquadLevelProgress {
  const level = squadLevel(points);
  const from = SQUAD_LEVELS[level - 1].points;
  const next = SQUAD_LEVELS[level] ?? null;
  return { level, points, from, to: next?.points ?? null, frac: next ? (points - from) / (next.points - from) : 1, next };
}

/** 그 레벨에서 켜져 있는 혜택. 규칙은 이 값만 읽는다 */
export interface SquadPerks {
  skillRank: SquadSkillRank;
  /** 시작 전술의 단계 (0 = 없음) */
  startRank: 0 | 1 | 2;
  /** 첫 고르기에 짝 전술이 반드시 나온다 */
  partnerFirst: boolean;
  /** 전술 후보를 다시 뽑는 횟수 */
  rerolls: 0 | 1 | 2;
  /** 작전 뒤 쌓이는 피로 배율 */
  fatigueMul: number;
  /** 고유 스킬 대기 시간 배율. 방전 폭풍은 대기 시간 대신 번지는 수가 는다 (simulation/squadSkill.ts castStorm) */
  cooldownMul: number;
  /** 정예 분대 (표식 테두리) */
  elite: boolean;
}

export function squadPerks(level: number): SquadPerks {
  return {
    skillRank: level >= 7 ? 3 : level >= 4 ? 2 : 1,
    startRank: level >= 8 ? 2 : level >= 2 ? 1 : 0,
    partnerFirst: level >= 3,
    rerolls: level >= 9 ? 2 : level >= 5 ? 1 : 0,
    fatigueMul: level >= 6 ? 0.8 : 1,
    cooldownMul: level >= 10 ? 0.75 : 1,
    elite: level >= 10,
  };
}

export const SQUAD_POINTS = {
  /** 한 작전에서 점수가 되는 분대 레벨 상한 */
  battleMax: 30,
  success: 10,
  failedMul: 0.5,
  /** 다른 분대나 예비 인원이 섞였을 때 */
  mixedMul: 0.5,
  /** 이 규칙이 생기기 전의 기록을 점수로 바꾸는 값과 상한 (저장 형식 17 → 18) */
  legacy: { sortie: 16, success: 10, max: 450 },
} as const;

/**
 * 작전 한 번의 점수. battleLevel 은 이번 작전에서 이른 분대 레벨이다.
 * 결과 보고 없이 돌아온 작전에는 battleLevel 이 없어 0점이다: 출격과 새로고침을 되풀이해 점수를 쌓을 수 없다
 */
export function sortiePoints(r: { battleLevel?: number; outcome: MissionReport['outcome']; mixed: boolean }): number {
  if (r.battleLevel === undefined || !Number.isFinite(r.battleLevel)) return 0;
  const base = Math.min(SQUAD_POINTS.battleMax, Math.max(0, Math.floor(r.battleLevel))) + (r.outcome === 'success' ? SQUAD_POINTS.success : 0);
  return Math.floor(base * (r.outcome === 'failed' ? SQUAD_POINTS.failedMul : 1) * (r.mixed ? SQUAD_POINTS.mixedMul : 1));
}

/** 누적 레벨이 없던 저장의 분대 기록 → 점수 */
export function legacySquadPoints(sorties: number, successes: number): number {
  const l = SQUAD_POINTS.legacy;
  return Math.min(l.max, sorties * l.sortie + successes * l.success);
}

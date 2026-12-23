// 출격 전 위험 표시 (결정 71): 요격기 선택·편대 편성 창에서 접촉 등급과 고른 기체로 위험도를 알려 준다.
// 기본 장비로는 어려운 등급(전투함·지휘함)을 미리 알 수 있게 하는 것이 목적이다. 판정에는 쓰지 않는다.
// 기준은 tools/air-balance.sim.ts 측정이다 (작업 일지 2026-12-23-air-pilots 7절) [잠정].
import { AIR_MISSILES, AIR_WEAPONS, DEFAULT_AIR_WEAPON, resolveLoadout } from '../../content/aircraft';
import type { InterceptorRecord, PilotRecord, UfoClass } from '../../squad/contract';

/** 등급 기본 위협 (1 낮음 ~ 5 매우 높음) [잠정] */
const CLASS_THREAT: Record<UfoClass, number> = {
  scoutSmall: 1,
  scoutLarge: 1,
  hunter: 2,
  abductor: 2,
  transport: 3,
  warship: 4,
  command: 5,
};

export interface AirThreat {
  /** 1 낮음 · 2 보통 · 3 높음 · 4 이상 매우 높음 */
  level: number;
  label: string;
  /** 위협이 높을 때 무엇을 갖추면 나아지는지 (낮으면 빈 문자열) */
  advice: string;
}

const LABELS = ['낮음', '낮음', '보통', '높음', '매우 높음'];

/**
 * 고른 기체(첫 번째가 편대장기)와 파일럿으로 위협을 낮춘다.
 * 편대 1기 추가 −1, 편대장기가 상위 기체면 −1, 편대장 숙련 합 3 이상이면 −1.
 * 기체를 아직 고르지 않았으면 등급 기본값을 보여 준다.
 */
export function airThreat(ufoClass: UfoClass, squad: readonly InterceptorRecord[], leadPilot?: PilotRecord | null): AirThreat {
  const base = CLASS_THREAT[ufoClass] ?? 3;
  const lead = squad[0];
  let level = base;
  const missing: string[] = [];
  if (lead) {
    level -= Math.max(0, squad.length - 1);
    if (squad.length < 2) missing.push('편대');
    if (lead.hullType !== 'interceptor') level -= 1;
    else missing.push('상위 기체');
    const sk = leadPilot?.skills;
    const skillSum = sk ? sk.aim + sk.maneuver + sk.composure : 0;
    if (skillSum >= 3) level -= 1;
    else missing.push('숙련 파일럿');
    // 기본 무장(기관포)만 실었으면 중후반 등급에서 한 단계 더 위험하다
    const load = resolveLoadout(lead);
    if (base >= 3 && (AIR_WEAPONS[load.weaponPart]?.id ?? DEFAULT_AIR_WEAPON) === DEFAULT_AIR_WEAPON && !(load.missilePart && AIR_MISSILES[load.missilePart])) {
      level += 1;
      missing.unshift('상위 무장');
    }
  }
  level = Math.max(1, Math.min(4, level));
  const label = LABELS[level];
  const advice = level >= 3 && base >= 3 ? `기본 장비로는 어렵다 — ${missing.slice(0, 2).join('·') || '편대'} 권장` : '';
  return { level, label, advice };
}

/** 창 머리글에 붙일 한 줄 */
export function airThreatText(t: AirThreat): string {
  return `위협 ${t.label}${t.advice ? ` · ${t.advice}` : ''}`;
}

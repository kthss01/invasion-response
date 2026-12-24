// 비행 특기 (결정 89): 계급이 오를 때 둘 중 하나를 고르고 되돌릴 수 없다. 이름·효과·수치 모두 [잠정].
// 숙련(조준·기동·침착)은 저절로 오르고, 특기는 조종사마다 싸우는 방식을 가른다. 없어도 공중전을 이길 수 있어야 한다.

export interface PilotPerkDef {
  id: string;
  name: string;
  desc: string;
}

/** 특기 효과 수치 */
export const PERK_FX = {
  /** 여분 유인탄: 최대 개수 +1, 충전 시간 배율 */
  flareAdd: 1,
  flareRecharge: 0.75,
  /** 빠른 재장전: 미사일 재장전 배율 */
  missileReload: 0.88,
  /** 회피 반격: 회피 기동 뒤 이 시간(초) 동안 피해 배율 */
  counterTime: 2,
  counterDamage: 1.25,
  /** 추력 관리: 부스트 소모·회복 배율 */
  boostDrain: 0.7,
  boostRegen: 1.3,
  /** 호위기 사냥·급소 사격 */
  escortDamage: 1.15,
  partDamage: 1.3,
  /** 버티기: 출격마다 한 번, 내구 1 을 남기고 이 시간(초) 동안 무적 */
  lastStandInvuln: 2,
  /** 편대 지휘: 편대장기일 때 동료의 피해 배율 */
  wingDamage: 1.15,
} as const;

const pct = (mul: number): number => Math.round(Math.abs(mul - 1) * 100);

/** 계급(PILOT_RANKS 의 번호)마다 고를 수 있는 두 특기. 에이스는 새 특기 대신 숙련만 오른다 */
export const PILOT_PERK_PAIRS: Readonly<Record<number, readonly [PilotPerkDef, PilotPerkDef]>> = {
  1: [
    { id: 'spare-flares', name: '여분 유인탄', desc: `유인탄을 ${PERK_FX.flareAdd}개 더 싣고, 충전이 ${pct(PERK_FX.flareRecharge)}% 빨라진다.` },
    { id: 'quick-reload', name: '빠른 재장전', desc: `미사일 재장전이 ${pct(PERK_FX.missileReload)}% 빨라진다.` },
  ],
  2: [
    { id: 'roll-counter', name: '회피 반격', desc: `회피 기동을 쓴 뒤 ${PERK_FX.counterTime}초 동안 피해 +${pct(PERK_FX.counterDamage)}%.` },
    { id: 'thrust-control', name: '추력 관리', desc: `부스트를 ${pct(PERK_FX.boostDrain)}% 덜 쓰고, 회복이 ${pct(PERK_FX.boostRegen)}% 빨라진다.` },
  ],
  3: [
    { id: 'escort-hunter', name: '호위기 사냥', desc: `작은 비행체에 주는 피해 +${pct(PERK_FX.escortDamage)}%.` },
    { id: 'weak-point', name: '급소 사격', desc: `모선의 포탑과 출격구에 주는 피해 +${pct(PERK_FX.partDamage)}%.` },
  ],
  4: [
    { id: 'last-stand', name: '버티기', desc: `출격마다 한 번, 격추될 피해를 받아도 내구 1로 버티고 ${PERK_FX.lastStandInvuln}초 동안 피해를 받지 않는다.` },
    { id: 'wing-lead', name: '편대 지휘', desc: `편대장기로 출격하면 동료 기체가 주는 피해 +${pct(PERK_FX.wingDamage)}%.` },
  ],
};

/** 특기를 고르는 계급 (낮은 순) */
export const PERK_RANKS: readonly number[] = Object.keys(PILOT_PERK_PAIRS).map(Number);

const BY_ID = new Map(PERK_RANKS.flatMap((r) => PILOT_PERK_PAIRS[r].map((p) => [p.id, { ...p, rank: r }] as const)));

export function findPerk(id: string): (PilotPerkDef & { rank: number }) | null {
  return BY_ID.get(id) ?? null;
}

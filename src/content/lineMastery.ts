// 갈래 전문화 (18 문서 1.2): 2~6계급에서 고른 다섯 능력 가운데 한 갈래가 4개면 1단계, 5개면 2단계다 (2단계는 1단계에 더한다).
// 가진 능력에서 세므로 저장하지 않는다. 효과는 출격할 때 simulation/squad.ts createSoldier 가 건다. 기갑병은 병과 능력을 쓰지 않으므로 없다.
// 칭호와 수치는 모두 [잠정]이다.
import type { ClassId } from '../squad/contract';
import { BALANCE } from './balance';
import { everyNth } from './cellText';
import { findAbility, type CombatClassId } from './classes';

/** 효과의 크기. 화면의 글(LINE_MASTERY)도 여기서 읽는다 */
export const MASTERY_FX = {
  /** 돌격 돌파: 가까운 적(squad.closeFireRadius)에게 주는 피해. 돌입이 끝날 때 둘레의 적을 밀어내고 피해 (× 무기 단계) */
  breach: { closeDamageMul: 1.06, burst: { radius: 90, push: 80, damage: 15 } },
  /** 돌격 생존: 방어(%) */
  survival: { defense: 5 },
  /** 중화기 로켓: 폭발 반경, 로켓 쿨다운 */
  rocket: { radiusMul: 1.06, cooldownMul: 0.92 },
  /** 중화기 기관총: 퍼짐, 탄창 */
  gunner: { spreadMul: 0.92, magazineMul: 1.15 },
  /** 저격 한 발 처치: 정예·지휘·보스에게 주는 피해, 정밀 사수가 빨라지는 시간(초) */
  marksman: { eliteDamageMul: 1.08, cooldownSec: 1 },
  /** 저격 분대 엄호: 사거리, 엄호 경계가 빨라지는 시간(초), 경직탄 둘레에 더하는 반경 */
  overwatch: { rangeMul: 1.05, cooldownSec: 1, staggerRadius: 20 },
  /** 의무 회복: 의무 장비의 범위, 빨라지는 시간(초) */
  rescue: { radiusMul: 1.1, cooldownSec: 1.5 },
  /** 의무 보호·강화: 야전 지휘 반경, 보호막을 두르고 시작하는 대원 수 */
  backing: { radiusMul: 1.15, shields: 2 },
};

export interface LineMasteryDef {
  /** 칭호 */
  title: string;
  /** 1단계, 2단계에서 얻는 것 */
  stages: readonly [string, string];
}

const pct = (mul: number): string => `${mul < 1 ? '−' : '+'}${Math.round(Math.abs(mul - 1) * 100)}%`;
const X = MASTERY_FX;

/** 무기 단계를 따르는 피해를 숫자로: "20 (레이저 27, 펄스 36)" */
export function tierDamageText(damage: number): string {
  const at = (tier: 'laser' | 'pulse'): number => Math.round(damage * BALANCE.weaponTiers[tier].damageMul);
  return `${damage} (레이저 ${at('laser')}, 펄스 ${at('pulse')})`;
}

/** 병과 → 갈래(CLASS_LINES 순서) → 칭호와 효과 */
export const LINE_MASTERY: Readonly<Record<CombatClassId, readonly [LineMasteryDef, LineMasteryDef]>> = {
  assault: [
    { title: '돌파 전문', stages: [`반경 ${BALANCE.squad.closeFireRadius} 안의 적에게 피해 ${pct(X.breach.closeDamageMul)}`, `돌입이 끝날 때 둘레 ${X.breach.burst.radius}의 적을 밀어내고 피해 ${tierDamageText(X.breach.burst.damage)}`] },
    { title: '생존 전문', stages: [`막기 +${X.survival.defense}%: 맞을 공격을 ${everyNth(X.survival.defense / 100)} 더 막는다`, '보호막 1칸을 두르고 작전을 시작한다'] },
  ],
  heavy: [
    { title: '폭파 전문', stages: [`로켓 폭발 반경 ${pct(X.rocket.radiusMul)}`, `로켓 쿨다운 ${pct(X.rocket.cooldownMul)}`] },
    { title: '제압 전문', stages: [`퍼짐 ${pct(X.gunner.spreadMul)}`, `탄창 ${pct(X.gunner.magazineMul)}`] },
  ],
  sniper: [
    { title: '저격 전문', stages: [`정예·지휘 개체·보스에게 피해 ${pct(X.marksman.eliteDamageMul)}`, `정밀 사수 쿨다운 −${X.marksman.cooldownSec}초`] },
    { title: '엄호 전문', stages: [`사거리 ${pct(X.overwatch.rangeMul)}`, `엄호 경계 쿨다운 −${X.overwatch.cooldownSec}초, 경직탄 둘레 +${X.overwatch.staggerRadius}`] },
  ],
  support: [
    { title: '구명 전문', stages: [`의무 장비 범위 ${pct(X.rescue.radiusMul)}`, `의무 장비 주기 −${X.rescue.cooldownSec}초`] },
    { title: '지원 전문', stages: [`야전 지휘 반경 ${pct(X.backing.radiusMul)}`, `분대에서 체력이 가장 낮은 ${X.backing.shields}명이 보호막 1칸을 두르고 시작한다`] },
  ],
};

/** 2~6계급에서 갈래마다 고른 능력 수 */
export function lineCounts(classId: ClassId, abilityIds: readonly string[]): [number, number] {
  const out: [number, number] = [0, 0];
  for (const id of new Set(abilityIds)) {
    const a = findAbility(id);
    if (a?.classId === classId && a.line !== undefined) out[a.line]++;
  }
  return out;
}

export interface LineMastery {
  line: 0 | 1;
  /** 이 갈래에서 고른 능력 수 (1~5) */
  count: number;
  /** 0 이면 아직 전문화가 아니다 */
  stage: 0 | 1 | 2;
  def: LineMasteryDef;
}

/**
 * 더 많이 고른 갈래(같으면 앞 갈래)와 전문화 단계. 갈래 능력이 없거나 신병이면 null.
 * 화면은 고를 능력을 더해 불러 "고르면 어떻게 되는가"를 보인다: lineMastery(classId, [...ids, candidate])
 */
export function lineMastery(classId: ClassId, abilityIds: readonly string[]): LineMastery | null {
  if (classId === 'rookie') return null;
  const counts = lineCounts(classId, abilityIds);
  const line = counts[1] > counts[0] ? 1 : 0;
  const count = counts[line];
  if (count === 0) return null;
  return { line, count, stage: count >= 5 ? 2 : count === 4 ? 1 : 0, def: LINE_MASTERY[classId][line] };
}

/** 작전 중 대원의 전문화 (Soldier.mastery). 1단계 이상인 대원에게만 있다 */
export interface SoldierMastery {
  line: 0 | 1;
  stage: 1 | 2;
}

/** 대원 s 가 병과 classId 의 갈래 line 전문화를 stage 단계까지 얻었는가 */
export function mastered(s: { classId: ClassId; mastery?: SoldierMastery }, classId: CombatClassId, line: 0 | 1, stage: 1 | 2): boolean {
  return s.mastery !== undefined && s.classId === classId && s.mastery.line === line && s.mastery.stage >= stage;
}

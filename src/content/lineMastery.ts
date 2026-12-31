// 갈래 전문화 (18 문서 1.2, 19 문서 2.1): 2~6계급에서 고른 다섯 능력 가운데 한 갈래가 4개면 1단계, 5개면 2단계다 (2단계는 1단계에 더한다).
// 가진 능력에서 세므로 저장하지 않는다. 효과는 출격할 때 simulation/squad.ts createSoldier 가 건다. 기갑병은 병과 능력을 쓰지 않으므로 없다.
// 칭호와 수치는 모두 [잠정]이다.
import type { ClassId } from '../squad/contract';
import { BALANCE } from './balance';
import { everyNth } from './cellText';
import { findAbility, LINE_RANKS, type CombatClassId } from './classes';

/** 효과의 크기. 화면의 글(LINE_MASTERY)도 여기서 읽는다 */
export const MASTERY_FX = {
  /** 돌격 돌파: 가까운 적(squad.closeFireRadius)에게 주는 피해. 근접 제압이 끝날 때 둘레의 적을 밀어내고 피해 (× 무기 단계) */
  breach: { closeDamageMul: 1.06, burst: { radius: 90, push: 80, damage: 15 } },
  /** 돌격 방호: 방어(%) */
  survival: { defense: 5 },
  /** 보병 속사: 퍼짐, 집중 사격이 빨라지는 시간(초) */
  rifleman: { spreadMul: 0.92, cooldownSec: 1.5 },
  /** 보병 유탄: 유탄 폭발 반경, 유탄 쿨다운이 빨라지는 시간(초) */
  grenadier: { radiusMul: 1.08, cooldownSec: 1 },
  /** 로켓 광역 폭파: 폭발 반경, 로켓 쿨다운 */
  rocket: { radiusMul: 1.06, cooldownMul: 0.92 },
  /** 로켓 대장갑: 정예·지휘·보스에게 주는 피해, 유도탄이 빨라지는 시간(초) */
  hunter: { eliteDamageMul: 1.08, cooldownSec: 1.5 },
  /** 기관총 탄막: 퍼짐, 탄창 */
  gunner: { spreadMul: 0.92, magazineMul: 1.15 },
  /** 기관총 거치: 방어(%), 보호막 */
  bulwark: { defense: 5 },
  /** 저격 처단: 정예·지휘·보스에게 주는 피해, 정밀 사수가 빨라지는 시간(초) */
  marksman: { eliteDamageMul: 1.08, cooldownSec: 1 },
  /** 저격 감시: 사거리, 엄호 경계가 빨라지는 시간(초), 경직탄 둘레에 더하는 반경 */
  overwatch: { rangeMul: 1.05, cooldownSec: 1, staggerRadius: 20 },
  /** 의무 치료 드론: 의무 드론의 범위, 빨라지는 시간(초) */
  rescue: { radiusMul: 1.1, cooldownSec: 1.5 },
  /** 의무 공격 드론: 드론이 주는 피해, 급강하가 빨라지는 시간(초) */
  pilot: { damageMul: 1.12, cooldownSec: 1.5 },
  /** 기술 포탑: 포탑이 주는 피해, 더 서 있는 시간(초) */
  gunsmith: { damageMul: 1.1, lifeSec: 2 },
  /** 기술 폭발물: 폭약과 자폭의 반경, 지향성 폭약이 빨라지는 시간(초) */
  sapper: { radiusMul: 1.08, cooldownSec: 1.5 },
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
    { title: '돌파 전문', stages: [`반경 ${BALANCE.squad.closeFireRadius} 안의 적에게 피해 ${pct(X.breach.closeDamageMul)}`, `근접 제압이 끝날 때 둘레 ${X.breach.burst.radius}의 적을 밀어내고 피해 ${tierDamageText(X.breach.burst.damage)}`] },
    { title: '방호 전문', stages: [`막기 +${X.survival.defense}%: 맞을 공격을 ${everyNth(X.survival.defense / 100)} 더 막는다`, '보호막 1칸을 두르고 작전을 시작한다'] },
  ],
  infantry: [
    { title: '속사 전문', stages: [`퍼짐 ${pct(X.rifleman.spreadMul)}`, `집중 사격 쿨다운 −${X.rifleman.cooldownSec}초`] },
    { title: '유탄 전문', stages: [`유탄 폭발 반경 ${pct(X.grenadier.radiusMul)}`, `유탄 능력의 쿨다운 −${X.grenadier.cooldownSec}초`] },
  ],
  rocketeer: [
    { title: '폭파 전문', stages: [`로켓 폭발 반경 ${pct(X.rocket.radiusMul)}`, `로켓 쿨다운 ${pct(X.rocket.cooldownMul)}`] },
    { title: '대장갑 전문', stages: [`정예·지휘 개체·보스에게 피해 ${pct(X.hunter.eliteDamageMul)}`, `유도탄 쿨다운 −${X.hunter.cooldownSec}초`] },
  ],
  heavy: [
    { title: '제압 전문', stages: [`퍼짐 ${pct(X.gunner.spreadMul)}`, `탄창 ${pct(X.gunner.magazineMul)}`] },
    { title: '거치 전문', stages: [`막기 +${X.bulwark.defense}%: 맞을 공격을 ${everyNth(X.bulwark.defense / 100)} 더 막는다`, '보호막 1칸을 두르고 작전을 시작한다'] },
  ],
  sniper: [
    { title: '저격 전문', stages: [`정예·지휘 개체·보스에게 피해 ${pct(X.marksman.eliteDamageMul)}`, `정밀 사수 쿨다운 −${X.marksman.cooldownSec}초`] },
    { title: '엄호 전문', stages: [`사거리 ${pct(X.overwatch.rangeMul)}`, `엄호 경계 쿨다운 −${X.overwatch.cooldownSec}초, 경직탄 둘레 +${X.overwatch.staggerRadius}`] },
  ],
  support: [
    { title: '구명 전문', stages: [`의무 드론이 가는 거리 ${pct(X.rescue.radiusMul)}`, `의무 드론 주기 −${X.rescue.cooldownSec}초`] },
    { title: '드론 전문', stages: [`드론이 주는 피해 ${pct(X.pilot.damageMul)}`, `급강하 쿨다운 −${X.pilot.cooldownSec}초`] },
  ],
  engineer: [
    { title: '포탑 전문', stages: [`포탑이 주는 피해 ${pct(X.gunsmith.damageMul)}`, `포탑이 ${X.gunsmith.lifeSec}초 더 서 있는다`] },
    { title: '폭파 공병', stages: [`폭약과 자폭의 반경 ${pct(X.sapper.radiusMul)}`, `지향성 폭약 쿨다운 −${X.sapper.cooldownSec}초`] },
  ],
};

/** 2~6계급에서 갈래마다 고른 능력 수. 소령의 마지막 능력은 세지 않는다 */
export function lineCounts(classId: ClassId, abilityIds: readonly string[]): [number, number] {
  const out: [number, number] = [0, 0];
  for (const id of new Set(abilityIds)) {
    const a = findAbility(id);
    if (a?.classId === classId && a.line !== undefined && LINE_RANKS.includes(a.rank)) out[a.line]++;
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

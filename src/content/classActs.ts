// 병과 능력이 하는 일의 수치 (19 문서 2.3절) [잠정]. 쿨다운·지속·횟수는 classes.ts 의 trigger 에 있다.
// 거리는 월드 단위, 시간은 초, 각도는 rad. 피해는 모두 × 무기 단계 × 뱀서 전환 배율이다 (simulation/classActs.ts actDamage).
export const CLASS_ACTS = {
  /** 바탕 없이 고른 소령 능력이 함께 준 쿨다운 능력은 이만큼 드물게 나간다 */
  grantedCooldownMul: 1.6,
  // ─── 돌격병 ───
  /** 근접 제압: shots 발(연속 제압이면 rapid)을 gap 간격으로 좌우 arc 에 나눠 쏜다. 앞의 무리를 밀어낸다(첫 발은 push, 그 뒤는 nudge) */
  closeBlast: { shots: 4, rapid: 7, gap: 0.14, arc: 0.45, reach: 130, half: 1.05, push: 70, nudge: 22, sweepPush: 45 },
  /** 관통 산탄: 줄지은 쪽으로 곧게. 맞은 적은 옆으로 side 만큼 밀린다 */
  slug: { damage: 45, range: 420, half: 9, side: 40, minCount: 3 },
  dragonBreath: { reach: 170, half: 0.55, damage: 10, zones: 5, radius: 42, sec: 3, dps: 14 },
  frenzy: { kills: 4, within: 3, fireRateBonus: 0.8 },
  holdOn: { radius: 190, push: 160, damage: 20 },
  /** 선봉: 동료가 함께 쏘는 한 발의 피해 배율 */
  spearhead: { damageMul: 0.5 },
  guardian: { radius: 120, push: 90, damage: 15 },
  // ─── 보병 ───
  /** 집중 사격: 연사 ×rateMul 로 좌우 arc 를 period 초에 한 번씩 쓴다. longSec = 긴 연사의 지속 */
  focus: { rateMul: 2.2, arc: 0.3, period: 1.3, turnPerSec: 2.2, longSec: 5, killSec: 0.35, killMax: 4 },
  coverFire: { fireRateBonus: 0.6 },
  twinTarget: { damageMul: 0.6 },
  grenade: { range: 380, minDistance: 70, radius: 62, damage: 26, push: 45, speed: 430, minCount: 3 },
  flashShell: { radius: 95 },
  cluster: { count: 4, spread: 52, radius: 36, damage: 12, delay: 0.22 },
  volley: { count: 4, arc: 0.95, reach: 210 },
  thermobaric: { radiusMul: 1.35 },
  holdLine: { ahead: 130, half: 170, depth: 46, damage: 20, stunSec: 1, gap: 0.05 },
  // ─── 로켓병 ───
  guided: { range: 560, radius: 45, damage: 110, speed: 400, turn: 7, count: 3 },
  swarm: { shots: 8, gap: 0.07, range: 460, radius: 32, damage: 16, speed: 380, turn: 9 },
  backblast: { reach: 120, half: 0.87, push: 90, damage: 20 },
  tandem: { delay: 0.35, mul: 0.6 },
  topAttack: { range: 640, sec: 1.1, lock: 0.35, radius: 75, damage: 220 },
  // ─── 기관총병 ───
  heRounds: { every: 12, radius: 42, damage: 14 },
  gunShield: { ahead: 46, turnPerSec: 3, length: 96 },
  fortress: { distance: 78, length: 120, damageMul: 1.2, spreadMul: 0.6 },
  lockdown: { hits: 6, sec: 1.2 },
  /** 전방위 사격: 둘레를 네 쪽으로 나눠 sides 쪽 이상에 모두 count 이상 있으면. gap 초마다 한 발씩 turns 바퀴 */
  ringFire: { radius: 190, sides: 3, count: 8, gap: 0.05, turns: 2 },
  allyCover: { radius: 140, fireRateBonus: 0.5 },
  // ─── 저격병 ───
  finisher: { hpBelow: 0.4, damageMul: 0.7 },
  flare: { range: 420, radius: 150, minCount: 4, slowMul: 0.7 },
  breath: { shots: 5, gap: 0.3 },
  watchZone: { radius: 250, gap: 0.4 },
  allGuard: { targets: 3 },
  // ─── 의무병 ───
  drone: { speed: 500, hover: 34, care: 0.35, range: 320, orbit: 58, fireGap: 0.35, fireRange: 150, damage: 6 },
  dive: { range: 340, minCount: 3, speed: 760, radius: 60, damage: 26 },
  emp: { radius: 130, sec: 1.5 },
  overdrive: { radius: 74, spin: 5.5, gap: 0.08, range: 270, damage: 5 },
  // ─── 기술병 ───
  turret: { ahead: 58, side: 36, range: 300, fireGap: 0.3, damage: 5, follow: 74, speed: 300 },
  shoulder: { range: 240, gap: 0.45, damage: 4 },
  turretRocket: { gap: 3, range: 320, radius: 50, damage: 22, minCount: 3 },
  heavyTurret: { ahead: 52, range: 460, gap: 1.4, radius: 60, damage: 34, flight: 0.4 },
  selfDestruct: { radius: 85, damage: 45, push: 70 },
  crate: { radius: 90, sec: 12, uses: 8 },
  claymore: { ahead: 92, arm: 0.4, trigger: 45, reach: 130, half: 0.75, damage: 40, max: 3 },
  shrapnel: { count: 8, damage: 14, range: 190, speed: 520 },
  barricade: { ahead: 88, length: 190 },
  lineCharge: { count: 5, first: 74, step: 54, delay: 0.45, gap: 0.12, radius: 55, damage: 42, range: 330 },
  minefield: { every: 70, max: 10, arm: 0.6, trigger: 26, radius: 48, damage: 26 },
} as const;

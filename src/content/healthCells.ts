// 체력 칸 규칙의 수치 (글은 cellText.ts, 저장된 체력을 칸으로 바꾸는 계산은 cellFit.ts. 설계: docs/design/17-health-cells.md). 모든 수치와 이름은 [잠정]이다.
// 규칙은 src/simulation/healthCells.ts 가 적용한다. RunLaunch.hpCells 가 없으면 아무것도 쓰지 않는다.

/** 칸 규칙 수치. balance.ts 의 BALANCE.hpCells 로 들어가 측정 도구가 바꿔 볼 수 있다 */
export const HP_CELLS_BALANCE = {
  /** 기본 칸, 저장된 최대 체력이 bodyFrom 을 넘는 bodyPer 마다 +1, 몸과 방어구를 합친 상한 */
  base: 3,
  bodyFrom: 90,
  bodyPer: 40,
  max: 5,
  /** 보호막 칸 상한 (방어구 + 의무병) */
  shieldMax: 3,
  /** 체력 수치로 적힌 회복을 칸으로 바꾸는 비율: 이만큼 모이면 1칸 */
  hpPerCell: 35,
  /** 예고가 있는 큰 공격이 닳게 하는 칸 */
  heavyCost: 2,
  /**
   * 맞은 뒤 무적(초). 위협도 피해 배율이 클수록 짧아진다: invuln / 배율^threatPow, invulnMin 이상 invulnMax 이하.
   * mulMax: 재빠른 몸놀림의 무적 배율 상한
   */
  invuln: 2.1,
  invulnMin: 0.8,
  invulnMax: 3,
  threatPow: 0.35,
  mulMax: 1.5,
  /** 맞은 순간 주변 적을 밀어내는 반경과 거리 */
  push: { radius: 130, dist: 80 },
  /** 대원이 쓰러진 순간: 둘레의 적을 크게 밀어내고, 서 있는 대원 모두 잠깐 무적이 된다 (연쇄로 무너지지 않게) */
  downPush: { radius: 240, dist: 180, squadInvuln: 3 },
  /** 쓰러지거나 전사한 동료 한 명마다 남은 대원의 맞은 뒤 무적이 이만큼 길어진다 (0.5 = 절반 더), 상한(초) */
  fallenInvuln: 1,
  fallenInvulnMax: 4,
  /**
   * 맞을 때마다 쌓이는 막기: 차례로 1칸, 2칸, 3칸 이상 남았을 때. 1이 되면 한 번을 막는다. 칸이 적을수록 잘 막아서, 다치기는 쉽고 한꺼번에 무너지기는 어렵다.
   * 뱀서 전환의 많은 적과 함께 켠 런은 접촉에 따로 정한 값(survivorShift.ts cellGuard)을 쓰고 이 값은 쓰지 않는다
   */
  guardByCells: [0.9, 0.2, 0],
  /** 뱀서 전환이 빠지고 칸만 켜지는 작전에서 더 막는 몫 (목표 종류 → 1칸, 2칸, 3칸 이상). 대군이 몰려오는 방어전과 사람이 조준해 쏘는 비밀 작전은 피할 틈이 적다 (결정 91) [잠정] */
  guardByKind: { defend: [0, 0.65, 0.65], covert: [0, 0.3, 0.35] } as Partial<Record<string, readonly number[]>>,
  /** 쓰러진 대원의 출혈 시간 배율. 쉽게 쓰러지는 대신 구할 시간이 길다 */
  bleedMul: 1.6,
  /** 숨 고르기: calmSec 동안 맞지 않으면 1칸 회복, upTo 칸까지만. 의무병이 없어도 마지막 1칸으로 계속 버티지 않게 한다 */
  breather: { calmSec: 9, upTo: 2 },
  /** 감응병의 약한 몸 (09 6절의 최대 체력 −10% 자리): 숨 고르기에 걸리는 시간 배율. 10%는 칸으로 바꾸면 대부분 사라진다 */
  psiBreathMul: 2,
  /**
   * 첫 스토리 작전의 완화 (chapters.ts storyEase 가 있는 작전). 피해 완화 배율은 한 번에 1칸인 규칙에서 뜻이 없으므로
   * 보호막을 주고, 맞은 뒤 무적을 늘리고, 숨 고르기를 빠르게 가득 찰 때까지 한다
   */
  ease: { shield: 2, calmSec: 5, upTo: 3, invulnMul: 1.5 },
  /** 계속 닳는 바닥 피해: 이 시간(초)을 머물 때마다 1칸 */
  groundSec: 1.5,
  /** 방어구·소형 장비가 주는 칸과 보호막. 표에 없는 장비는 칸을 바꾸지 않는다 */
  gear: {
    armor_reinforced: { cells: 0, shield: 1 },
    armor_alloy: { cells: 1, shield: 0 },
    armor_top: { cells: 1, shield: 1 },
    vest: { cells: 0, shield: 1 },
    carapace_plate: { cells: 0, shield: 1 },
  } as Record<string, { cells: number; shield: number }>,
  /** 기갑병 슈트가 조종사의 칸 위에 더하는 칸 (단계별, max 상한과 별개). 슈트 방어(%)는 가끔 막기로 쌓인다 */
  suitCells: { 1: 3, 2: 4, 3: 5 } as Record<1 | 2 | 3, number>,
  /** 구급 키트 회복 칸 */
  medkitCells: 2,
  /** 투지: 가까운 적을 kills 번 처치하면 1칸. 회복한 뒤 restSec 동안은 세지 않는다 */
  grit: { kills: 20, restSec: 20 },
  /**
   * 의무 장비(회복): interval 초마다 다친 대원 한 명을 1칸. 맞은 지 calmSec 이 지난 대원만 치료하고,
   * 치료받은 대원은 restSec 동안 다시 받지 못한다(의무병이 여럿이어도 함께 센다)
   */
  medic: { interval: 14, calmSec: 3, restSec: 20, fieldCarePatients: 2, rallyCells: 2, lifelineHeals: 2, massHealBelow: 0.5 },
  /** 전투 자극제(보호): 반경 안에서 보호막이 없는 대원에게 1칸. 의무병이 준 보호막이 깨지면 restSec 동안 다시 받지 못한다 */
  ward: { restSec: 24, ammoShareRestMul: 0.7, combatCareTargets: 2, breakPushMul: 1.6 },
  /** 부상(쉬는 작전 수): 작전 중 한 번이라도 hurtAt 칸 이하로 몰렸으면 hurt (치료받아도 남는다), 쓰러졌다 돌아오면 downed + (쓰러진 횟수 − 1) */
  wound: { hurtAt: 1, hurt: 1, downed: 2 },
};

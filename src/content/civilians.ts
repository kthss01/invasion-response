// 구조 대상 시민의 수치 (19 문서 7절, 결정 116). 모두 [잠정]이다. 규칙은 src/simulation/civilians.ts.
// 보상도 불이익도 없는 전장의 일반인(content/bystanders.ts, 결정 85)과는 다른 사람들이다.

/** 시민의 체력 칸. 한 번 맞을 때마다 한 칸 닳는다 */
export const CIVILIAN_HP = 2;

export const CIVILIANS = {
  radius: 10,
  /** 탄에 맞는 반지름: 서 있을 때와 몸을 낮췄을 때 */
  shotRadius: 8,
  lowShotRadius: 5,
  /** 맞은 뒤 다시 다치지 않는 시간(초)과, 그때 둘레의 적을 밀어내는 반경·거리 */
  invuln: 4,
  push: { radius: 90, dist: 70 },
  /** 이 시간(초) 동안 맞지 않으면 한 칸 회복한다 (숨을 고른다) */
  recover: 9,
  /** 따라오는 줄: 맨 앞 사람이 분대 중심에서 떨어진 거리와 사람 사이 간격 */
  lineFirst: 42,
  lineGap: 20,
  /** 분대가 이 시간(초) 넘게 멈추면 대원들 사이로 모인다. 안쪽 네 자리와 그 바깥 자리의 반경 */
  gatherAfter: 0.35,
  gatherRadius: 18,
  gatherOuter: 48,
  /** 사람끼리 이보다 가까워지지 않는다 */
  apart: 18,
  /** 자리에서 이만큼 넘게 뒤처지면 뛴다. 뛰는 속도는 분대의 sprintMul 배, 적어도 sprintMin */
  behind: 50,
  sprintMul: 1.45,
  sprintMin: 165,
  /** 적이 이 안에 오면 몸을 낮추고, 멀어진 뒤에도 lowHold 초 동안 유지한다 */
  lowRadius: 120,
  lowHold: 0.6,
  /** 따라오는 동안 이 안의 적에게서 비켜서는 최대 거리 */
  dodgeRadius: 80,
  dodge: 16,
  /** 기다리는 사람: 분대가 이 안에 보이면 손을 흔들고, 적이 hideRadius 안이면 웅크린다 */
  waveRadius: 420,
  hideRadius: 150,
  /** 맞은 자세와 쓰러지는 자세의 길이(초, 표시용) */
  hitTime: 0.35,
  fallTime: 0.45,
  boardTime: 0.7,
  /** 다쳤다는 무전의 최소 간격(초) */
  warnGap: 14,
} as const;

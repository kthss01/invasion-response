// 인간 적 조직 "응답회" 1단계 데이터 (계획 12, 결정 58). 테스트 모드에서만 나온다. 모든 수치는 [잠정].
// 1단계 범위: 침투원 한 조의 거리 유지·교대 사격·집중 사격·후퇴. 다른 병과·신호기·전리품은 사용자 확인 뒤에 만든다.

/** 함께 나오는 외계 무리 비율 선택지 (평소 생성 속도 대비, 계획 12 의 3.5) */
export const RIVAL_CROWD_RATIOS: readonly number[] = [0, 0.4, 0.7];

export const RIVAL_NAMES = {
  faction: '응답회',
  agent: '응답회 침투원',
} as const;

export const RIVAL = {
  agent: {
    hp: 60,
    radius: 12,
    speed: 130, // 분대(약 220)보다 느리다: 쫓으면 반드시 따라잡는다
    holdDistance: 300,
    holdBand: 40, // 유지 거리 ± 이 값 안이면 옆으로 돈다
    fireRange: 420,
  },
  cell: {
    size: 4,
    maxSize: 5, // 돌아온 사람을 더한 상한
    firstArrival: 8, // 첫 조가 나타나는 시각(초)
    nextDelay: 14, // 한 조가 사라진 뒤 다음 조까지(초)
    lastCall: 15, // 수송기 착륙까지 이만큼도 안 남았으면 새 조가 오지 않는다(초)
    lateral: 70, // 등장할 때 옆 간격
    spacing: 110, // 조원끼리 벌리려는 거리
    engageDistance: 460, // 조 중심이 이 안에 들어오면 교전
    regroupDistance: 1000, // 이보다 뒤처지면 화면 밖 앞쪽에서 다시 나타난다
  },
  /** 교대 사격: 둘이 멈춰 쏘는 동안 나머지는 자리를 옮긴다 */
  fire: { maxShooters: 2, swapTime: 3.4, interval: 1.1, stagger: 0.4, telegraph: 0.6, damage: 8, speed: 340, radius: 5, range: 640 },
  /**
   * 집중 사격: 예고선 여러 개가 대원 한 명에게 모인 뒤 함께 쏜다. 방향은 예고를 시작할 때 고정한다.
   * 대원은 맞은 뒤 0.75초 무적이라 한 사람에게는 한 발만 들어간다 → 한 발이 신병 체력(100)의 20%
   */
  volley: { interval: 8, telegraph: 1, minShooters: 2, maxShooters: 3, damage: 20, speed: 420 },
  /**
   * 앞서 겨누기: 분대가 움직이는 방향으로 탄이 닿을 때 있을 자리를 얼마나 앞서 겨누는가 (0 = 지금 자리, 1 = 예상 자리).
   * 예고 뒤에는 방향이 고정되므로, 예고를 보고 방향을 바꾸면 빗나간다. 일반 사격은 자리 번호가 홀수인 사람만 앞서 겨눈다
   */
  lead: { volley: 0.9, odd: 0.8, even: 0 },
  /** 후퇴: 처음 인원의 이 비율 이하가 되면 물러난다. 화면 밖으로 나가면 사라지고 다음 조에 섞여 돌아온다 */
  withdraw: { atFrac: 0.5, speedMul: 1.25, offscreen: 60 },
  radio: {
    arrive: '관제: 사람이다. 무장한 인원이 접근한다. 외계인이 아니다.',
    withdraw: '관제: 저들이 물러난다. 놓치면 다음 조에 섞여 돌아온다.',
  },
} as const;

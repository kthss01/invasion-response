// 시각 표현 데이터: 표시 ID → 스프라이트 셀 크기·프레임 수·애니메이션 속도·배율.
// 그림 자체는 presentation/shapes.ts 의 자체 제작 벡터 실루엣을 시작 시 한 번 구워(bake) 쓴다.
// 외부 이미지 에셋은 사용하지 않는다(public/assets/ATTRIBUTION.md 참고).
// 이 파일은 순수 데이터이며 DOM·Canvas 를 사용하지 않는다. 판정 반지름과는 독립이다.

export type AlienKind = 'chaser' | 'runner' | 'brute' | 'boss';

export interface SpriteSpec {
  /** 셀 한 변 길이(월드 단위). 실루엣이 판정 반지름 밖으로 나가는 부분까지 담는다. */
  cell: number;
  /** 구울 때 기준 반지름(월드 단위). 실제 개체 반지름이 다르면 그 비율로 확대·축소해 그린다. */
  baseRadius: number;
  /** 애니메이션 프레임 수 (1 = 정지 그림) */
  frames: number;
  /** 초당 애니메이션 주기 수 (시뮬레이션 시간 기준) */
  cyclesPerSecond: number;
}

/** 적 실루엣. baseRadius 는 BALANCE 의 충돌 반지름과 같게 둔다(다르면 비율로 보정). */
export const ALIEN_SPRITES: Record<AlienKind, SpriteSpec> = {
  chaser: { cell: 36, baseRadius: 12, frames: 8, cyclesPerSecond: 1.8 },
  runner: { cell: 40, baseRadius: 10, frames: 8, cyclesPerSecond: 2.6 },
  brute: { cell: 52, baseRadius: 18, frames: 8, cyclesPerSecond: 0.9 },
  boss: { cell: 132, baseRadius: 40, frames: 12, cyclesPerSecond: 0.5 },
};

/** 요원: 판정 반지름 × scale 크기로 그린다. 프레임은 걸음 위상. */
export const AGENT_SPRITE = { cell: 48, baseRadius: 14, scale: 1.2, frames: 8, stridesPerSecond: 14 / (Math.PI * 2) };

/** 에너지 시료: 작은 것(값 1)·큰 것(값 2 이상) 두 크기 */
export const SAMPLE_SPRITE = { cell: 28, sizes: [5, 7] as const };

/** 방어 드론: 표시등 꺼짐/켜짐 2프레임 */
export const DRONE_SPRITE = { cell: 32, baseRadius: 12 };

/** 펄스 탄 */
export const ROUND_SPRITE = { cellW: 28, cellH: 12, baseRadius: 5 };

/** 배경 장식 타일 */
export const GROUND = { tile: 128, variants: 16, laneEvery: 6 };

/** 스프라이트를 구울 때의 해상도 배율 (고DPI 화면에서도 선명하도록) */
export const SPRITE_RES = 2;

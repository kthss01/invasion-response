// 시각 표현 데이터: 표시 ID → 스프라이트 셀 크기·프레임 수·애니메이션 속도·배율.
// 그림은 두 갈래다.
// - 외계체·시료·드론·탄: presentation/shapes.ts 의 자체 제작 벡터 실루엣을 시작 시 저해상도로 래스터화해
//   팔레트 양자화 + 1px 외곽선을 입힌 픽셀 스프라이트로 굽는다(16방향을 미리 구워 회전 없이 그림).
// - 요원·바닥 장식: 사용자 승인된 CC0 에셋(MurphysDad Sci-Fi Facility Asset Pack, public/assets/ATTRIBUTION.md).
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
  chaser: { cell: 36, baseRadius: 12, frames: 4, cyclesPerSecond: 1.8 },
  runner: { cell: 40, baseRadius: 10, frames: 4, cyclesPerSecond: 2.6 },
  brute: { cell: 52, baseRadius: 18, frames: 4, cyclesPerSecond: 0.9 },
  boss: { cell: 132, baseRadius: 40, frames: 8, cyclesPerSecond: 0.5 },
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

/** 픽셀 스프라이트 공통: 아트 1픽셀 = 월드 2단위 (16px 캐릭터 ≈ 32wu, 시설 팩 해상도와 맞춤) */
export const PIXEL = {
  wuPerPx: 2,
  /** 미리 구울 진행 방향 수 (회전한 픽셀이 깨지지 않도록 방향별로 따로 래스터화) */
  dirs: 16,
  /** 래스터화 후 이 값 이상의 알파만 불투명 픽셀로 남긴다 (0~255) */
  alphaCut: 96,
  outline: '#000000',
};

/**
 * 외계체별 양자화 팔레트 (shapes.ts 가 쓰는 색 + 그림자색). 래스터화된 픽셀을 가장 가까운 색으로 맞춘다.
 * 시설 팩처럼 적은 색 수와 검은 외곽선을 유지하기 위함.
 */
export const ALIEN_PALETTES: Record<AlienKind, string[]> = {
  chaser: ['#a95fe0', '#7a46a8', '#5a2f78', '#3b2150', '#e4ff6a'],
  runner: ['#f0b545', '#b07a20', '#7a4d10', '#e4ff6a'],
  brute: ['#d8703c', '#94461f', '#7a3816', '#5a2a12', '#e8a982', '#e4ff6a'],
  boss: ['#ff3d6e', '#a3214f', '#8a1638', '#5c1230', '#3a0a1c', '#e4ff6a', '#9fb84a'],
};
export const SAMPLE_PALETTE = ['#3ff0d2', '#d8fff7', '#1f8f80'];
export const DRONE_PALETTE = ['#9fe3ff', '#3d5f78', '#ffffff', '#2b6f9a'];
export const ROUND_PALETTE = ['#bff4ff', '#ffffff', '#7fd0ff'];

/** 외부 이미지 에셋 (Vite BASE_URL 기준 상대 경로. 루트 절대 경로 금지) */
export const IMAGE_ASSETS = {
  agent: 'assets/sprites/guard_white_spritesheet.png',
  tiles: 'assets/tiles/tileset.png',
  doodads: 'assets/tiles/doodads_spritesheet.png',
} as const;
export type ImageAssetId = keyof typeof IMAGE_ASSETS;

/**
 * 요원 시트(16px 셀, 4열 × 7행): 0행 아래, 1행 위, 2행 왼쪽, 3행 오른쪽을 보는 걷기 4프레임.
 * 4~6행(놀람 연출)은 쓰지 않는다. 흰 방호복을 파란 계열 전투복으로 색 치환한다(실행 시 1회).
 */
export const AGENT_SHEET = {
  cell: 16,
  frames: 4,
  rows: { down: 0, up: 1, left: 2, right: 3 },
  framesPerSecond: 8,
  recolor: [
    ['#ffffff', '#9fd0ff'],
    ['#afafaf', '#4f86c6'],
  ] as [string, string][],
};

/** 바닥 장식에 쓰는 시설 팩 셀 (16px 단위 [열, 행], 가로 칸 수). 벽 조각은 장애물로 보일 수 있어 쓰지 않는다. */
export const DECOR_CELLS = {
  plate: { sheet: 'tiles', col: 2, row: 2, w: 1 },
  goo: { sheet: 'doodads', col: 5, row: 3, w: 1 },
  gooBig: { sheet: 'doodads', col: 5, row: 4, w: 1 },
  hazard: { sheet: 'doodads', col: 0, row: 3, w: 1 },
  radiation: { sheet: 'doodads', col: 3, row: 1, w: 1 },
  warning: { sheet: 'doodads', col: 4, row: 1, w: 1 },
  vent: { sheet: 'doodads', col: 0, row: 2, w: 3 },
  debrisA: { sheet: 'doodads', col: 1, row: 4, w: 1 },
  debrisB: { sheet: 'doodads', col: 2, row: 4, w: 1 },
  chip: { sheet: 'doodads', col: 5, row: 2, w: 1 },
} as const satisfies Record<string, { sheet: 'tiles' | 'doodads'; col: number; row: number; w: number }>;
export type DecorId = keyof typeof DECOR_CELLS;

/** 픽셀 바닥 색 (아스팔트) */
export const PIXEL_GROUND = { base: '#1b1c25', light: '#23242f', dark: '#15151c', seam: '#272936' };

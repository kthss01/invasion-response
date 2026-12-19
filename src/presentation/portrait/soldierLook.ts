// 대원 외모 조합 (절차 생성 초상화의 재료). 순수 함수: DOM·Math.random 없이 대원 id 만으로 정해진다.
// 같은 id 는 언제나 같은 얼굴이 된다(병영·출격 준비·작전 HUD·결과 화면이 같은 사람으로 보이게).
// 병과가 바뀌어도(신병 → 일병 병과 선택) 얼굴은 그대로이고 장비만 바뀐다.
// 원작 초상화·아트를 참고해 그리지 않는다. 모든 색·비율은 이 프로젝트의 자체 조합이며 [잠정]이다.

/** 피부색: [기본, 그늘, 밝은 쪽] */
export const SKIN_TONES: readonly (readonly [string, string, string])[] = [
  ['#f2d0b1', '#d4a585', '#fbe3cc'],
  ['#e8b98f', '#c48d66', '#f4cfab'],
  ['#d29a6c', '#a8714a', '#e3b38a'],
  ['#b07a50', '#875735', '#c79469'],
  ['#8a5a3a', '#653f26', '#a3714d'],
  ['#5e3c27', '#42291a', '#77503a'],
];

/** 머리색: [기본, 그늘] */
export const HAIR_COLORS: readonly (readonly [string, string])[] = [
  ['#1e1b1a', '#0c0a0a'], // 검정
  ['#4a3324', '#2d1e15'], // 짙은 갈색
  ['#7a5434', '#523720'], // 갈색
  ['#a8552e', '#76391c'], // 적갈색
  ['#d8b36a', '#a8853e'], // 금발
  ['#9b9b96', '#6c6c68'], // 회색
];

/** 눈동자 색 */
export const EYE_COLORS: readonly string[] = ['#3b2516', '#5a3a1e', '#3f6fa8', '#4f8a4a', '#6b7178', '#8a6a2e'];

export type FaceShape = 'round' | 'square' | 'narrow';
export type HairStyle = 'buzz' | 'short' | 'side' | 'long' | 'bald';
export type BrowStyle = 'flat' | 'angled' | 'thick';
export type Beard = 'none' | 'stubble' | 'mustache' | 'goatee' | 'full';
export type Scar = 'none' | 'cheek' | 'brow' | 'nose' | 'lip';
export type Mouth = 'neutral' | 'smirk' | 'frown';
export type FaceMark = 'none' | 'freckles' | 'mole' | 'paint';

export interface SoldierLook {
  /** 조합에 쓴 시드 (검증·디버그용) */
  seed: number;
  skin: number;
  hair: number;
  eye: number;
  face: FaceShape;
  hairStyle: HairStyle;
  brow: BrowStyle;
  beard: Beard;
  scar: Scar;
  mouth: Mouth;
  mark: FaceMark;
}

/** 문자열 → 32비트 시드 (FNV-1a + 섞기). 결정적이며 플랫폼과 무관하다 */
export function lookSeed(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** 시드에서 차례로 값을 뽑는 작은 난수기 (mulberry32) */
function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, list: readonly T[]): T {
  return list[Math.floor(r() * list.length) % list.length];
}

/** 가중치 표에서 고른다 ([값, 가중치]) */
function weighted<T>(r: () => number, table: readonly (readonly [T, number])[]): T {
  const total = table.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [v, w] of table) {
    x -= w;
    if (x < 0) return v;
  }
  return table[table.length - 1][0];
}

/** 대원 id → 외모. 같은 id 는 항상 같은 결과 */
export function soldierLook(id: string): SoldierLook {
  const seed = lookSeed(id);
  const r = stream(seed);
  const skin = Math.floor(r() * SKIN_TONES.length) % SKIN_TONES.length;
  const hair = weighted(r, [
    [0, 4],
    [1, 4],
    [2, 3],
    [3, 2],
    [4, 2],
    [5, 1],
  ] as const);
  const eye = Math.floor(r() * EYE_COLORS.length) % EYE_COLORS.length;
  const face = pick<FaceShape>(r, ['round', 'square', 'narrow']);
  const hairStyle = weighted<HairStyle>(r, [
    ['buzz', 3],
    ['short', 4],
    ['side', 3],
    ['long', 2],
    ['bald', 1],
  ]);
  const brow = pick<BrowStyle>(r, ['flat', 'angled', 'thick']);
  const beard = weighted<Beard>(r, [
    ['none', 9],
    ['stubble', 4],
    ['mustache', 2],
    ['goatee', 2],
    ['full', 2],
  ]);
  const scar = weighted<Scar>(r, [
    ['none', 12],
    ['cheek', 2],
    ['brow', 2],
    ['nose', 1],
    ['lip', 1],
  ]);
  const mouth = weighted<Mouth>(r, [
    ['neutral', 5],
    ['smirk', 2],
    ['frown', 2],
  ]);
  const mark = weighted<FaceMark>(r, [
    ['none', 9],
    ['freckles', 2],
    ['mole', 2],
    ['paint', 1],
  ]);
  return { seed, skin, hair, eye, face, hairStyle, brow, beard, scar, mouth, mark };
}

/** 외모 요약 키 (서로 다른 얼굴인지 비교할 때) */
export function lookKey(l: SoldierLook): string {
  return [l.skin, l.hair, l.eye, l.face, l.hairStyle, l.brow, l.beard, l.scar, l.mouth, l.mark].join('|');
}

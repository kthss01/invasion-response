// 시민 픽셀 시트 [잠정] — 순수 함수: DOM 없이 RGBA 배열을 만든다. 구조 대상 시민과 전장의 일반인이 함께 쓴다.
// 대원(soldier/fieldSoldierArt.ts)과 같은 규칙이다: 24px 셀, 아트 픽셀 2wu, 왼쪽 위 빛, 1px 어두운 외곽선, 행 = 방향.
// 대원과 구별되는 점: 철모·총·전투복이 없고, 머리와 얼굴이 드러나며, 옷 색이 밝고 제각각이다. 외계인의 보라는 쓰지 않는다.
// 모두 어른이다. 피와 상처는 그리지 않는다. 다친 사람은 팔을 감싸 쥐고 흰 붕대 띠를 둘렀다.
// 원작이나 다른 게임의 그림을 옮기지 않은 자체 도안이며 색·비율은 [잠정]이다.
import { SKIN_TONES } from '../portrait/soldierLook';

export const CIVILIAN_CELL = 24;

/** 시트 행 = 방향 */
export const CIVILIAN_ROWS = { down: 0, up: 1, left: 2, right: 3 } as const;

/** 시트 열 = 자세 프레임 */
export const CIVILIAN_FRAMES = {
  idle: [0, 1],
  /** 두 팔을 들어 흔든다 */
  wave: [2, 3, 4],
  /** 겁먹고 뛴다 */
  run: [5, 6, 7, 8],
  /** 몸을 낮춰 걷는다 */
  sneak: [9, 10, 11, 12],
  /** 웅크려 머리를 감싼다 */
  cower: [13, 14],
  /** 맞는 순간: 몸이 젖혀진다 */
  hit: 15,
  /** 쓰러지는 중: 무릎이 꺾임 → 뒤로 넘어감 */
  fall: [16, 17],
  /** 쓰러져 남은 몸 (옆으로 누움. 돌리지 않은 별도 그림) */
  lying: 18,
  /** 손을 짚고 일어나는 중 (일반인용) */
  rise: 19,
} as const;
export const CIVILIAN_COLS = 20;

export type CivilianOutfit = 'suit' | 'worker' | 'hoodie' | 'shirt' | 'dress' | 'coat' | 'scrubs' | 'apron';
export type CivilianHair = 'short' | 'long' | 'tied' | 'bald';
export type CivilianHat = 'none' | 'cap' | 'hardhat' | 'hood';
export type CivilianBag = 'none' | 'pack' | 'sling';

export interface CivilianLook {
  outfit: CivilianOutfit;
  /** 몸집: 0 마름, 1 보통, 2 큼 */
  build: 0 | 1 | 2;
  /** 키: -1 작음, 0 보통, 1 큼 */
  tall: -1 | 0 | 1;
  skin: number;
  hair: CivilianHair;
  hat: CivilianHat;
  /** 회색 머리 (나이 든 사람) */
  old: boolean;
  beard: boolean;
  glasses: boolean;
  bag: CivilianBag;
  shortSleeves: boolean;
  hairColor: string;
  top: string;
  bottom: string;
  /** 옷마다 뜻이 다른 강조색: 넥타이, 조끼 띠, 목도리, 앞치마 */
  accent: string;
  hatColor: string;
}

// ---------- 색 ----------
const OUTLINE = '#07090c';
const EYE = '#16161c';
const MOUTH = '#4a221c';
const WHITE = '#f1efe6';
const BANDAGE = '#f6f4ec';
const SHOES = ['#2c2622', '#4a3a2c', '#e6e2d8', '#3a3f4a'] as const;
const PACK = ['#b8553a', '#3f6f9f', '#55595f', '#c79a3c'] as const;
const FRAME = '#33343c';

const HAIRS = ['#1e1b1a', '#3a2a20', '#6a4528', '#a8743a', '#d8b060', '#b3502c'] as const;
const GRAYS = ['#a9a9a6', '#d9d8d0'] as const;

/** 옷별 색: [윗옷, 아래옷] 과 강조색. 대원의 녹색과 외계인의 보라는 피한다 */
const DENIM = ['#3f5f8f', '#2f3a52', '#55595f', '#8a7a5a', '#6b5a48'] as const;
const OUTFITS: Readonly<Record<CivilianOutfit, { tops: readonly string[]; bottoms: readonly string[]; accents: readonly string[] }>> = {
  suit: { tops: ['#2f3a52', '#3d3d45', '#5b4a3c', '#727a86'], bottoms: ['#262d40', '#2e2e34', '#453a30', '#555c66'], accents: ['#b8323c', '#2f6fa8', '#c9a13f'] },
  worker: { tops: ['#f08a24', '#e8c62c'], bottoms: ['#3a4560', '#4c4c52'], accents: ['#f4f0c8'] },
  hoodie: { tops: ['#c44b4b', '#3f7fb8', '#d9a23a', '#8d969f', '#e07a9a', '#2f8f96', '#d8d2c2'], bottoms: DENIM, accents: [WHITE] },
  shirt: { tops: ['#e8e2d0', '#e0b23c', '#d2553f', '#5fa8d8', '#f0a8b4', '#f08a4a', '#3f8f9a', '#d86a8a'], bottoms: DENIM, accents: [WHITE, '#2f3a52', '#d2553f'] },
  dress: { tops: ['#d2553f', '#e0b23c', '#3f8f9a', '#f0a8b4', '#e8e2d0', '#2f5f9f', '#e07a3a'], bottoms: ['#2c2622'], accents: ['#2c2622', WHITE, '#c9a13f'] },
  coat: { tops: ['#9a7650', '#6b3f3a', '#4a5568', '#b8a888', '#34495e'], bottoms: ['#2e2e34', '#3a4560', '#453a30'], accents: ['#d2553f', '#e8e2d0', '#e0b23c', '#3f8f9a'] },
  scrubs: { tops: ['#7fc4c0', '#8fb8e0', '#e8a8b8', '#e6ebe8'], bottoms: ['#6fb0ac', '#7ba4cc', '#d494a4', '#cfd6d2'], accents: [WHITE] },
  apron: { tops: ['#e8e2d0', '#5fa8d8', '#d2553f', '#e0b23c', '#55595f'], bottoms: DENIM, accents: ['#efe9da', '#c9a878', '#3a3a40', '#a8323a'] },
};
const OUTFIT_ORDER: readonly CivilianOutfit[] = ['shirt', 'hoodie', 'suit', 'dress', 'coat', 'worker', 'scrubs', 'apron', 'shirt', 'hoodie', 'dress'];
const HARDHATS = ['#f2c81e', '#f2f2ea', '#e2702a'] as const;
const CAPS = ['#b8323c', '#2f5f9f', '#e8e2d0', '#33343c', '#e0b23c'] as const;

/** look 과 항목 번호로 서로 무관한 수를 뽑는다 (0 이상 n 미만) */
function pick(look: number, salt: number, n: number): number {
  let h = Math.imul((look | 0) + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  return ((h ^ (h >>> 16)) >>> 0) % n;
}

/** look(0~1023) → 옷·몸집·머리·피부. 같은 번호는 언제나 같은 사람이다 */
export function civilianLook(look: number): CivilianLook {
  const at = <T>(list: readonly T[], salt: number): T => list[pick(look, salt, list.length)];
  const outfit = at(OUTFIT_ORDER, 1);
  const set = OUTFITS[outfit];
  const i = pick(look, 2, set.tops.length);
  const old = pick(look, 3, 6) === 0;
  const skirt = outfit === 'dress';
  let hair: CivilianHair = at(skirt ? ['long', 'long', 'tied', 'short'] : ['short', 'short', 'short', 'long', 'tied', 'bald'], 4);
  if (old && pick(look, 5, 3) === 0 && !skirt) hair = 'bald';
  let hat: CivilianHat = 'none';
  if (outfit === 'worker') hat = pick(look, 6, 8) === 0 ? 'none' : 'hardhat';
  else if (outfit === 'hoodie') hat = at(['none', 'none', 'hood', 'cap'] as const, 6);
  else if (outfit === 'shirt' || outfit === 'apron') hat = pick(look, 6, 5) === 0 ? 'cap' : 'none';
  const bag: CivilianBag = outfit === 'worker' || outfit === 'apron' || outfit === 'scrubs' ? 'none' : at(['none', 'none', 'none', 'pack', 'sling'] as const, 7);
  return {
    outfit,
    build: at([0, 1, 1, 2] as const, 8),
    tall: at([-1, 0, 0, 1] as const, 9),
    skin: pick(look, 10, SKIN_TONES.length),
    hair,
    hat,
    old,
    beard: !skirt && hair !== 'long' && pick(look, 11, 5) === 0,
    glasses: pick(look, 12, 6) === 0,
    bag,
    shortSleeves: outfit === 'shirt' || outfit === 'dress' || outfit === 'scrubs' || (outfit === 'apron' && pick(look, 13, 2) === 0),
    hairColor: old ? at(GRAYS, 14) : at(HAIRS, 14),
    top: set.tops[i],
    bottom: outfit === 'scrubs' ? set.bottoms[i] : outfit === 'suit' ? set.bottoms[i] : at(set.bottoms, 15),
    accent: at(set.accents, 16),
    hatColor: hat === 'hardhat' ? at(HARDHATS, 17) : at(CAPS, 17),
  };
}

function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (s: number): string => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))).toString(16).padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}

// ---------- 그림판 ----------
class Pad {
  readonly px: (string | null)[];
  ox = 0;
  oy = 0;
  /** 셀 밖에 찍으려던 칸 수 (검증용) */
  spill = 0;
  constructor(readonly size: number) {
    this.px = new Array<string | null>(size * size).fill(null);
  }
  set(x: number, y: number, c: string): void {
    const X = x + this.ox;
    const Y = y + this.oy;
    // 외곽선이 들어갈 한 칸을 남긴다
    if (X < 1 || Y < 1 || X >= this.size - 1 || Y >= this.size - 1) {
      this.spill++;
      return;
    }
    this.px[Y * this.size + X] = c;
  }
  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return null;
    return this.px[y * this.size + x];
  }
  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  /** 굵기 w 의 선. 점마다 w×h 를 찍는다 (h 를 주지 않으면 w×w) */
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: string, h = w): void {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const k = n === 0 ? 0 : i / n;
      this.rect(Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k), w, h, c);
    }
  }
  at(dx: number, dy: number): void {
    this.ox = dx;
    this.oy = dy;
  }
}

// ---------- 몸 치수와 색 ----------
type View = 'front' | 'back' | 'side';

interface Body {
  l: CivilianLook;
  /** 앞모습 몸통의 왼쪽·오른쪽 끝과 너비 */
  tx0: number;
  tx1: number;
  tw: number;
  /** 옆모습 몸통의 왼쪽 끝과 두께 */
  sx0: number;
  sw: number;
  /** 팔·다리 굵기 */
  aw: number;
  lw: number;
  /** 엉덩이 높이 (키가 크면 위로) */
  hip: number;
  skin: string;
  skinS: string;
  hair: string;
  hairS: string;
  top: string;
  topS: string;
  sleeve: string;
  leg: string;
  legS: string;
  shoe: string;
  pack: string;
  hurt: boolean;
}

function bodyOf(l: CivilianLook, look: number, hurt: boolean): Body {
  const big = l.build === 2;
  const tw = big ? 8 : 6;
  const sk = SKIN_TONES[l.skin % SKIN_TONES.length];
  const bare = l.outfit === 'dress';
  return {
    l,
    tx0: 12 - tw / 2,
    tx1: 11 + tw / 2,
    tw,
    sx0: big ? 9 : 10,
    sw: l.build === 0 ? 4 : big ? 6 : 5,
    aw: l.build === 0 ? 1 : 2,
    lw: big ? 3 : 2,
    hip: 17 - l.tall,
    skin: sk[0],
    skinS: sk[1],
    hair: l.hairColor,
    hairS: tone(l.hairColor, 0.7),
    top: l.top,
    topS: tone(l.top, 0.76),
    // 작업 조끼 아래의 셔츠는 조끼와 다른 색이다
    sleeve: l.outfit === 'worker' ? '#5d7896' : l.top,
    leg: bare ? sk[0] : l.bottom,
    legS: bare ? sk[1] : tone(l.bottom, 0.76),
    shoe: SHOES[pick(look, 20, SHOES.length)],
    pack: PACK[pick(look, 21, PACK.length)],
    hurt,
  };
}

// ---------- 머리 (기준 자리 x9~14, y4~9) ----------
interface Face {
  /** 벌린 입 (겁먹음) */
  mouth?: boolean;
  /** 감은 눈 */
  shut?: boolean;
}

function headFront(p: Pad, b: Body, view: View, f: Face): void {
  const { l } = b;
  const back = view === 'back';
  p.rect(10, 4, 4, 1, b.skin);
  p.rect(9, 5, 6, 5, b.skin);
  const hairy = l.hair !== 'bald';
  if (back) {
    if (hairy) {
      p.rect(10, 4, 4, 1, b.hair);
      p.rect(9, 5, 6, l.hair === 'long' ? 7 : 4, b.hair);
      p.rect(11, 6, 2, l.hair === 'long' ? 5 : 2, b.hairS);
      if (l.hair === 'tied') p.rect(11, 2, 2, 2, b.hair);
    } else if (l.old) p.rect(9, 7, 6, 2, b.hair);
  } else {
    if (hairy) {
      p.rect(10, 4, 4, 1, b.hair);
      p.rect(9, 5, 6, 1, b.hair);
      p.set(9, 6, b.hair);
      p.set(14, 6, b.hair);
      if (l.hair === 'long') {
        p.rect(9, 6, 1, 6, b.hair);
        p.rect(14, 6, 1, 6, b.hair);
      }
      if (l.hair === 'tied') p.rect(11, 2, 2, 2, b.hair);
    } else if (l.old) {
      p.rect(9, 6, 1, 2, b.hair);
      p.rect(14, 6, 1, 2, b.hair);
    }
    if (l.glasses) p.rect(9, 7, 6, 1, FRAME);
    p.set(10, 7, f.shut ? b.skinS : EYE);
    p.set(13, 7, f.shut ? b.skinS : EYE);
    if (l.beard) {
      p.rect(10, 9, 4, 1, b.hair);
      p.set(9, 8, b.hair);
      p.set(14, 8, b.hair);
    }
    if (f.mouth) p.rect(11, 9, 2, 1, MOUTH);
  }
  const hat = l.hatColor;
  if (l.hat === 'cap') {
    p.rect(10, 3, 4, 1, hat);
    p.rect(9, 4, 6, back ? 3 : 2, hat);
    if (!back) p.rect(9, 6, 6, 1, tone(hat, 0.7));
    else p.rect(11, 6, 2, 1, tone(hat, 0.7));
  } else if (l.hat === 'hardhat') {
    p.rect(10, 2, 4, 1, hat);
    p.rect(9, 3, 6, 3, hat);
    p.rect(11, 2, 2, 3, tone(hat, 1.12));
    p.rect(8, 6, 8, 1, tone(hat, 0.78));
  } else if (l.hat === 'hood') {
    p.rect(10, 3, 4, 1, b.top);
    p.rect(9, 4, 6, 2, b.top);
    if (back) p.rect(8, 5, 8, 6, b.top);
    else {
      p.rect(8, 5, 1, 6, b.top);
      p.rect(15, 5, 1, 6, b.top);
      p.set(9, 6, b.topS);
      p.set(14, 6, b.topS);
    }
  }
}

/** 오른쪽을 보는 옆얼굴 */
function headSide(p: Pad, b: Body, f: Face): void {
  const { l } = b;
  p.rect(10, 4, 4, 1, b.skin);
  p.rect(9, 5, 6, 4, b.skin);
  p.rect(10, 9, 5, 1, b.skin);
  p.set(15, 7, b.skin); // 코
  if (l.hair !== 'bald') {
    p.rect(10, 4, 4, 1, b.hair);
    p.rect(9, 5, 5, 1, b.hair);
    p.rect(9, 6, 2, 3, b.hair);
    if (l.hair === 'long') p.rect(8, 6, 3, 6, b.hair);
    if (l.hair === 'tied') p.rect(7, 5, 2, 3, b.hair);
  } else if (l.old) p.rect(9, 7, 2, 2, b.hair);
  if (l.glasses) p.rect(11, 7, 4, 1, FRAME);
  p.set(13, 7, f.shut ? b.skinS : EYE);
  if (l.beard) {
    p.rect(12, 9, 3, 1, b.hair);
    p.set(14, 8, b.hair);
  }
  if (f.mouth) p.set(14, 9, MOUTH);
  const hat = l.hatColor;
  if (l.hat === 'cap') {
    p.rect(10, 3, 4, 1, hat);
    p.rect(9, 4, 6, 2, hat);
    p.rect(14, 6, 3, 1, tone(hat, 0.7));
  } else if (l.hat === 'hardhat') {
    p.rect(10, 2, 4, 1, hat);
    p.rect(9, 3, 6, 3, hat);
    p.rect(10, 3, 2, 2, tone(hat, 1.12));
    p.rect(8, 6, 9, 1, tone(hat, 0.78));
  } else if (l.hat === 'hood') {
    p.rect(9, 3, 4, 1, b.top);
    p.rect(8, 4, 6, 2, b.top);
    p.rect(8, 6, 4, 5, b.top);
    p.set(12, 6, b.topS);
  }
}

// ---------- 팔 ----------
/** 팔 자세: down 내림 · up 곧게 듦 · upOut 비스듬히 듦 · outLow 앞·옆으로 뻗음 · bent 굽혀 가슴 앞 · guard 움츠림
 *  · out 벌어짐(맞음) · clutch 다친 팔을 감싸 쥠 · back 뒤로 */
type Arm = 'down' | 'up' | 'upOut' | 'outLow' | 'bent' | 'guard' | 'out' | 'clutch' | 'back';

/** 어깨 기준 [팔꿈치 x, y, 손 x, y]. 앞모습의 x 는 몸 바깥쪽이 +, 옆모습의 x 는 보는 쪽이 + */
const ARMS_FRONT: Readonly<Record<Arm, readonly [number, number, number, number]>> = {
  down: [0, 3, 0, 5],
  up: [0, -3, 0, -6],
  upOut: [1, -2, 3, -5],
  outLow: [2, 1, 3, 3],
  bent: [0, 3, -1, 1],
  guard: [0, 2, -1, 0],
  out: [2, -1, 4, -2],
  clutch: [0, 3, -5, 2],
  back: [1, 2, 1, 4],
};
const ARMS_SIDE: Readonly<Record<Arm, readonly [number, number, number, number]>> = {
  down: [0, 3, 1, 5],
  up: [1, -3, 2, -7],
  upOut: [3, -1, 4, -5],
  outLow: [2, 1, 4, 0],
  bent: [1, 2, 3, 1],
  guard: [1, 3, 3, 2],
  out: [1, -2, 3, -4],
  clutch: [0, 3, 2, 2],
  back: [-2, 2, -3, 4],
};

function armFront(p: Pad, b: Body, arm: Arm, side: -1 | 1, band: boolean): void {
  const [ex, ey, hx0, hy] = ARMS_FRONT[arm];
  const hx = arm === 'clutch' ? -(b.tw + 1) : hx0;
  const sx = side < 0 ? b.tx0 - 1 : b.tx1 + 1;
  const w = b.aw;
  const X = (dx: number): number => (side < 0 ? sx - dx - (w - 1) : sx + dx);
  const sleeve = side > 0 ? tone(b.sleeve, 0.86) : b.sleeve;
  p.line(X(0), 10, X(ex), 10 + ey, w, sleeve);
  p.line(X(ex), 10 + ey, X(hx), 10 + hy, w, b.l.shortSleeves ? b.skin : sleeve);
  p.rect(X(hx), 10 + hy, w, w, b.skin);
  if (band) p.rect(X(0), 11, w, 2, BANDAGE);
}

function armSide(p: Pad, b: Body, arm: Arm, near: boolean): void {
  const [ex, ey, hx, hy] = ARMS_SIDE[arm];
  const sx = near ? 12 : 13;
  const w = b.aw;
  const sleeve = near ? b.sleeve : tone(b.sleeve, 0.72);
  const skin = near ? b.skin : b.skinS;
  p.line(sx, 10, sx + ex, 10 + ey, w, sleeve);
  p.line(sx + ex, 10 + ey, sx + hx, 10 + hy, w, b.l.shortSleeves ? skin : sleeve);
  p.rect(sx + hx, 10 + hy, w, w, skin);
  if (near && b.hurt) p.rect(sx, 11, w, 2, BANDAGE);
}

// ---------- 다리 ----------
type Legs = 'stand' | 'run0' | 'run1' | 'run2' | 'run3' | 'stagger' | 'buckle';

function legsFront(p: Pad, b: Body, legs: Legs, drop: number): void {
  const top = b.hip + drop;
  const bent = drop >= 2 ? 1 : 0; // 몸을 낮추면 무릎이 벌어진다
  const wide = legs === 'stagger' ? 1 : 0;
  const leg = (x: number, lift: number, shade: boolean): void => {
    const foot = 21 - lift;
    p.rect(x, top, b.lw, Math.max(0, foot - top), shade ? b.legS : b.leg);
    p.rect(x, foot, b.lw, 1, b.shoe);
  };
  const lift = drop >= 2 ? 1 : 2;
  if (legs === 'buckle') {
    // 무릎을 꿇었다
    p.rect(b.tx0 - 1, 19, b.lw + 1, 2, b.leg);
    p.rect(b.tx1 - b.lw + 1, 19, b.lw + 1, 2, b.legS);
    p.rect(b.tx0 - 1, 21, b.lw + 1, 1, b.shoe);
    p.rect(b.tx1 - b.lw + 1, 21, b.lw + 1, 1, b.shoe);
    return;
  }
  leg(b.tx0 - bent - wide, legs === 'run0' ? lift : 0, false);
  leg(b.tx1 - b.lw + 1 + bent + wide, legs === 'run2' ? lift : 0, true);
}

/** 옆모습 다리. low = 몸을 낮춘 걸음 */
function legsSide(p: Pad, b: Body, legs: Legs, drop: number): void {
  const hy = Math.min(b.hip + drop, 19);
  const w = b.lw;
  const swap = legs === 'run2' || legs === 'run3';
  const colA = swap ? b.leg : b.legS; // 뒤로 간 다리
  const colB = swap ? b.legS : b.leg; // 앞으로 나온 다리
  const shoe = (x: number, y: number, len: number): void => p.rect(x, y, len, 1, b.shoe);
  const low = drop >= 2;
  switch (legs) {
    case 'run0':
    case 'run2':
      if (low) {
        p.line(11, hy, 9, 20, w, colA, 1);
        shoe(8, 21, w + 1);
        p.line(12, hy, 14, hy, w, colB, 1);
        p.line(14, hy, 14, 20, w, colB, 1);
        shoe(14, 21, w + 1);
      } else {
        // 뒤로 찬 다리
        p.line(11, hy, 10, hy + 1, w, colA, 1);
        p.line(10, hy + 1, 8, 19, w, colA, 1);
        p.rect(6, 19, 2, 2, b.shoe);
        // 앞으로 뻗은 다리
        p.line(12, hy, 14, 19, w, colB, 1);
        p.line(14, 19, 14, 20, w, colB, 1);
        shoe(14, 21, w + 2);
      }
      break;
    case 'run1':
    case 'run3':
      if (low) {
        p.line(11, hy, 10, 20, w, colA, 1);
        shoe(9, 21, w + 1);
        p.line(12, hy, 13, 20, w, colB, 1);
        shoe(13, 21, w + 1);
      } else {
        // 접어 든 다리
        p.line(11, hy, 10, 18, w, colA, 1);
        shoe(8, 19, w + 1);
        // 디딘 다리
        p.line(12, hy, 12, 20, w, colB, 1);
        shoe(12, 21, w + 1);
      }
      break;
    case 'stagger':
      p.line(11, hy, 9, 20, w, b.legS, 1);
      shoe(8, 21, w + 1);
      p.line(12, hy, 14, 20, w, b.leg, 1);
      shoe(14, 21, w + 1);
      break;
    case 'buckle':
      // 무릎이 앞으로 꺾여 땅에 닿는다
      p.line(11, hy, 14, 20, w, b.leg, 1);
      p.rect(9, 21, 6, 1, b.legS);
      shoe(7, 21, 2);
      break;
    default:
      p.line(11, hy, 11, 20, w, b.legS, 1);
      p.line(12, hy, 12, 20, w, b.leg, 1);
      shoe(11, 21, w + 2);
  }
}

// ---------- 몸통과 옷 ----------
function torsoFront(p: Pad, b: Body, view: View, tail: number): void {
  const { l, tx0, tx1, tw } = b;
  const back = view === 'back';
  p.rect(tx0, 10, tw, 7, b.top);
  p.rect(tx1, 11, 1, 6, b.topS);
  switch (l.outfit) {
    case 'suit':
      if (!back) {
        p.rect(11, 10, 2, 2, WHITE);
        p.rect(11, 11, 2, 3, l.accent);
        p.rect(tx0 + 1, 15, 1, 1, b.topS);
      } else p.rect(11, 13, 1, 4, b.topS);
      break;
    case 'worker':
      p.rect(tx0, 13, tw, 1, l.accent);
      if (!back) {
        p.rect(11, 10, 2, 1, b.sleeve);
        p.rect(11, 11, 1, 6, b.topS);
      } else p.rect(tx0, 15, tw, 1, l.accent);
      break;
    case 'hoodie':
      if (back) {
        if (l.hat !== 'hood') p.rect(10, 10, 4, 3, b.topS);
      } else {
        p.rect(10, 10, 4, 1, b.topS);
        p.set(11, 11, WHITE);
        p.set(12, 11, WHITE);
        p.rect(10, 14, 4, 2, b.topS);
      }
      break;
    case 'shirt':
      if (!back) p.rect(11, 10, 2, 1, b.skin);
      if (l.accent !== WHITE) p.rect(tx0, 13, tw, 1, l.accent); // 줄무늬
      break;
    case 'dress':
      if (!back) p.rect(11, 10, 2, 1, b.skin);
      p.rect(tx0, 14, tw, 1, l.accent);
      break;
    case 'coat':
      p.rect(tx0, 10, tw, 1, l.accent); // 목도리
      if (!back) {
        p.rect(tx0 + 1, 11, 1, 2, l.accent);
        p.set(12, 12, b.topS);
        p.set(12, 14, b.topS);
      }
      break;
    case 'scrubs':
      if (!back) {
        p.rect(11, 10, 2, 1, b.skin);
        p.set(tx1 - 1, 12, WHITE);
        p.rect(tx0 + 1, 14, 2, 2, b.topS);
      }
      break;
    case 'apron':
      if (!back) {
        p.set(tx0 + 1, 10, l.accent);
        p.set(tx1 - 1, 10, l.accent);
        p.rect(tx0 + 1, 11, tw - 2, 6, l.accent);
      } else {
        p.set(11, 10, l.accent);
        p.set(12, 10, l.accent);
        p.rect(tx0, 13, tw, 1, l.accent);
      }
      break;
  }
  // 치마·코트·앞치마 자락 (tail = 무릎까지 남은 칸)
  const h = Math.max(0, Math.min(3, tail));
  if (h > 0) {
    if (l.outfit === 'dress') p.rect(tx0 - 1, 17, tw + 2, h, b.top);
    else if (l.outfit === 'coat') {
      p.rect(tx0, 17, tw, h, b.top);
      p.rect(tx1, 17, 1, h, b.topS);
      if (!back) p.rect(12, 17, 1, h, b.topS);
    } else if (l.outfit === 'apron' && !back) p.rect(tx0 + 1, 17, tw - 2, Math.min(2, h), l.accent);
  }
  // 가방
  if (l.bag === 'pack') {
    if (back) {
      p.rect(10, 10, 4, 6, b.pack);
      p.rect(10, 14, 4, 2, tone(b.pack, 0.76));
      p.rect(11, 11, 2, 1, tone(b.pack, 1.15));
    } else {
      p.rect(tx0, 10, 1, 4, tone(b.pack, 0.76));
      p.rect(tx1, 10, 1, 4, tone(b.pack, 0.76));
    }
  } else if (l.bag === 'sling') {
    const s = tone(b.pack, 0.7);
    for (let i = 0; i < tw; i++) p.set(back ? tx0 + i : tx1 - i, 10 + Math.min(5, i), s);
    p.rect(back ? tx1 - 1 : tx0 - 1, 15, 3, 3, b.pack);
  }
}

function torsoSide(p: Pad, b: Body, tail: number): void {
  const { l, sx0, sw } = b;
  const sx1 = sx0 + sw - 1;
  if (l.bag === 'pack') {
    p.rect(sx0 - 3, 10, 3, 6, b.pack);
    p.rect(sx0 - 3, 14, 3, 2, tone(b.pack, 0.76));
  }
  p.rect(sx0, 10, sw, 7, b.top);
  p.rect(sx0, 11, 1, 6, b.topS);
  switch (l.outfit) {
    case 'suit':
      p.rect(sx1, 10, 1, 2, WHITE);
      p.rect(sx1, 12, 1, 2, l.accent);
      break;
    case 'worker':
      p.rect(sx0, 13, sw, 1, l.accent);
      p.rect(sx1, 10, 1, 1, b.sleeve);
      break;
    case 'hoodie':
      if (l.hat !== 'hood') p.rect(sx0 - 1, 9, 3, 3, b.topS);
      p.rect(sx1 - 1, 14, 2, 2, b.topS);
      break;
    case 'shirt':
      if (l.accent !== WHITE) p.rect(sx0, 13, sw, 1, l.accent);
      break;
    case 'dress':
      p.rect(sx0, 14, sw, 1, l.accent);
      break;
    case 'coat':
      p.rect(sx0, 10, sw, 1, l.accent);
      p.rect(sx0 - 1, 11, 1, 3, l.accent); // 목도리 끝이 등 뒤로
      break;
    case 'scrubs':
      p.rect(sx1 - 1, 14, 2, 2, b.topS);
      break;
    case 'apron':
      p.rect(sx1, 11, 1, 6, l.accent);
      p.rect(sx0, 13, sw, 1, l.accent);
      break;
  }
  const h = Math.max(0, Math.min(3, tail));
  if (h > 0) {
    if (l.outfit === 'dress') p.rect(sx0 - 1, 17, sw + 2, h, b.top);
    else if (l.outfit === 'coat') p.rect(sx0, 17, sw, h, b.top);
    else if (l.outfit === 'apron') p.rect(sx1, 17, 1, Math.min(2, h), l.accent);
  }
  if (l.bag === 'pack') p.rect(sx0 + 1, 10, 1, 4, tone(b.pack, 0.76));
}

function slingSide(p: Pad, b: Body): void {
  if (b.l.bag !== 'sling') return;
  const s = tone(b.pack, 0.7);
  for (let i = 0; i < 5; i++) p.set(b.sx0 + b.sw - 1 - Math.min(i, b.sw - 1), 10 + i, s);
  p.rect(b.sx0, 15, 3, 3, b.pack);
}

// ---------- 서서 하는 자세 ----------
interface Rig {
  legs: Legs;
  /** 왼쪽(앞모습)·가까운 쪽(옆모습) 팔과 그 반대 팔 */
  a: Arm;
  b: Arm;
  /** 윗몸이 내려간 칸 수, 보는 쪽으로 기운 칸 수 */
  drop: number;
  fwd: number;
  headFwd: number;
  headDrop: number;
  mouth: boolean;
}
const R = (legs: Legs, a: Arm, b: Arm, drop = 0, fwd = 0, headFwd = 0, headDrop = 0, mouth = false): Rig => ({ legs, a, b, drop, fwd, headFwd, headDrop, mouth });

/** 열 번호 → 서서 하는 자세. 없는 열은 따로 그린다 (웅크림·넘어감·누움·일어남) */
const RIGS: readonly (Rig | null)[] = [
  R('stand', 'down', 'down'), // 0 서 있기
  R('stand', 'down', 'down', 1), // 1 숨 내쉼
  R('stand', 'up', 'upOut', 0, 0, 0, 0, true), // 2 손 흔들기
  R('stand', 'upOut', 'upOut', -1, 0, 0, 0, true),
  R('stand', 'upOut', 'up', 0, 0, 0, 0, true),
  R('run0', 'upOut', 'bent', 0, 1, 0, 0, true), // 5 달리기: 팔을 휘젓는다
  R('run1', 'outLow', 'outLow', -1, 1, 0, 0, true),
  R('run2', 'bent', 'upOut', 0, 1, 0, 0, true),
  R('run3', 'outLow', 'back', -1, 1, 0, 0, true),
  R('run0', 'guard', 'bent', 2, 1, 1, 1), // 9 몸 낮춰 걷기
  R('run1', 'bent', 'guard', 3, 1, 1, 1),
  R('run2', 'bent', 'guard', 2, 1, 1, 1),
  R('run3', 'guard', 'bent', 3, 1, 1, 1),
  null, // 13 웅크림
  null,
  R('stagger', 'out', 'out', 0, -2, -1, 0, true), // 15 맞음
  R('buckle', 'outLow', 'out', 3, -1, -1, 0, true), // 16 무릎이 꺾임
  null, // 17 뒤로 넘어감
  null, // 18 누움
  null, // 19 일어남
];

function paintRig(b: Body, view: View, rig: Rig, col: number): Pad {
  const p = new Pad(CIVILIAN_CELL);
  // 묶은 머리와 안전모가 셀 위로 나가지 않게 한 칸까지만 올린다
  const up = Math.max(-1, -b.l.tall + rig.drop);
  // 다친 사람: 서 있거나 걷거나 뛸 때 한 팔로 다친 팔을 감싸 쥔다
  const holds = b.hurt && col <= CIVILIAN_FRAMES.sneak[3] && !(col >= 2 && col <= 4);
  const armA = holds ? 'clutch' : rig.a;
  const armB = holds && view !== 'side' ? 'down' : rig.b;
  // 자락이 발을 덮지 않게 남은 칸을 잰다
  const tail = 20 - (17 + up);
  if (view === 'side') {
    p.at(rig.fwd, up);
    armSide(p, b, armB, false);
    p.at(0, 0);
    legsSide(p, b, rig.legs, rig.drop);
    p.at(rig.fwd, up);
    torsoSide(p, b, tail);
    p.at(rig.fwd + rig.headFwd, up + rig.headDrop);
    headSide(p, b, { mouth: rig.mouth });
    p.at(rig.fwd, up);
    slingSide(p, b);
    armSide(p, b, armA, true);
  } else {
    const dy = view === 'front' ? 1 : -1;
    const uy = up;
    p.at(0, 0);
    legsFront(p, b, rig.legs, rig.drop);
    p.at(0, uy);
    if (view === 'back') {
      armFront(p, b, armB, -1, b.hurt);
      armFront(p, b, armA, 1, false);
      torsoFront(p, b, view, tail);
    } else {
      torsoFront(p, b, view, tail);
      armFront(p, b, armB, 1, b.hurt);
      armFront(p, b, armA, -1, false);
    }
    // 젖혀지거나 숙인 머리: 앞모습에서는 아래로, 뒷모습에서는 위로 보인다
    p.at(0, Math.max(-1, uy + rig.headDrop + (rig.headFwd < 0 ? -dy : 0)));
    headFront(p, b, view, { mouth: rig.mouth });
  }
  p.at(0, 0);
  return p;
}

// ---------- 따로 그리는 자세 ----------
/** 웅크려 두 손으로 머리를 감싼다. f = 1 이면 더 움츠린다 */
function paintCower(b: Body, view: View, f: number): Pad {
  const p = new Pad(CIVILIAN_CELL);
  const { tx0, tx1, tw, aw } = b;
  const skirt = b.l.outfit === 'dress';
  const knee = skirt ? b.top : b.leg === b.skin ? b.top : b.leg;
  if (view === 'side') {
    // 등이 둥글게 말리고 무릎이 가슴 앞에 온다
    p.rect(9, 21, 3, 1, b.shoe);
    p.rect(14, 21, 3, 1, b.shoe);
    p.rect(9, 19, 3, 2, tone(knee, 0.76));
    p.rect(10, 13 + f, 4, 1, b.top);
    p.rect(9, 14 + f, 5, 5 - f, b.top);
    p.rect(9, 15 + f, 1, 4 - f, b.topS);
    if (b.l.bag === 'pack') p.rect(6, 14 + f, 3, 5 - f, b.pack);
    p.rect(11, 18, 5, 2, knee);
    p.rect(14, 20, 2, 1, skirt ? b.skin : knee);
    p.at(3, 6 + f);
    headSide(p, b, { shut: true });
    p.at(0, f);
    p.line(11, 14, 12, 11, aw, b.sleeve);
    p.rect(12, 10, 4, aw, b.l.shortSleeves ? b.skin : b.sleeve);
    p.rect(15, 9, 2, 2, b.skin);
    if (b.hurt) p.rect(11, 13, aw, 2, BANDAGE);
  } else {
    p.rect(tx0, 21, b.lw + 1, 1, b.shoe);
    p.rect(tx1 - b.lw, 21, b.lw + 1, 1, b.shoe);
    p.rect(tx0, 14 + f, tw, 4, b.top);
    p.rect(tx0, 18, tw, 3, knee);
    p.rect(11, 19, 2, 2, tone(knee, 0.76));
    if (view === 'back' && b.l.bag === 'pack') p.rect(10, 15 + f, 4, 4, b.pack);
    p.at(0, f);
    // 팔꿈치가 옆으로 벌어지고 손이 정수리에 닿는다
    p.rect(tx0 - aw, 11, aw, 5, b.sleeve);
    p.rect(tx1 + 1, 11, aw, 5, tone(b.sleeve, 0.86));
    p.set(tx0 - 1, 10, b.sleeve);
    p.set(tx1 + 1, 10, tone(b.sleeve, 0.86));
    if (b.hurt) p.rect(tx1 + 1, 13, aw, 2, BANDAGE);
    p.at(0, 6 + f);
    headFront(p, b, view, { shut: true });
    p.at(0, f);
    p.rect(9, 9, 2, 2, b.skin);
    p.rect(13, 9, 2, 2, b.skin);
  }
  p.at(0, 0);
  return p;
}

/** 누운 머리 (정수리가 왼쪽). 모자는 쓴 채로 둔다 */
function lyingHead(p: Pad, b: Body, x: number, y: number): void {
  const { l } = b;
  p.rect(x + 1, y, 5, 6, b.skin);
  p.rect(x, y + 1, 1, 4, b.skin);
  if (l.hair !== 'bald') {
    p.rect(x + 1, y, 5, 2, b.hair);
    p.rect(x, y + 1, 2, 4, b.hair);
    if (l.hair === 'long') p.rect(x - 1, y + 3, 4, 3, b.hair);
    if (l.hair === 'tied') p.rect(x - 1, y + 2, 1, 2, b.hair);
  } else if (l.old) p.rect(x + 2, y, 3, 2, b.hair);
  p.rect(x + 4, y + 3, 1, 2, b.skinS); // 감은 눈
  if (l.beard) p.rect(x + 5, y + 2, 1, 4, b.hair);
  if (l.hat === 'cap' || l.hat === 'hardhat') {
    p.rect(x - 1, y + 1, 3, 4, l.hatColor);
    p.rect(x, y, 2, 6, l.hatColor);
  } else if (l.hat === 'hood') {
    p.rect(x, y, 3, 6, b.top);
    p.rect(x + 3, y, 3, 2, b.top);
  }
}

/** 쓰러져 남은 몸: 머리가 왼쪽, 발이 오른쪽. 옆으로 누워 한 팔이 앞에 놓였다 */
function paintLying(b: Body): Pad {
  const p = new Pad(CIVILIAN_CELL);
  const { l } = b;
  const thick = b.sw; // 4~6
  const y0 = 19 - thick; // 몸통 윗줄
  const skirt = l.outfit === 'dress';
  // 다리: 위쪽 다리는 곧게, 아래쪽 다리는 굽었다
  p.rect(15, y0 + 1, 5, 2, b.legS);
  p.rect(20, y0, 2, 3, b.shoe);
  p.rect(15, y0 + 3, 3, 2, b.leg);
  p.rect(17, 18, 3, 2, b.leg);
  p.rect(20, 18, 2, 2, b.shoe);
  // 몸통
  if (l.bag === 'pack') p.rect(9, y0 - 2, 5, 3, b.pack);
  p.rect(8, y0, 7, thick, b.top);
  p.rect(8, y0, 7, 1, b.topS);
  if (skirt || l.outfit === 'coat') p.rect(15, y0, 3, thick, b.top);
  if (l.outfit === 'suit') p.rect(8, 17, 3, 2, WHITE);
  if (l.outfit === 'worker') p.rect(11, y0, 1, thick, l.accent);
  if (l.outfit === 'coat') p.rect(8, y0, 1, thick, l.accent);
  if (l.outfit === 'apron') p.rect(10, 17, 6, 2, l.accent);
  if (l.outfit === 'dress') p.rect(13, y0, 1, thick, l.accent);
  if (l.bag === 'sling') p.rect(12, 18, 3, 3, b.pack);
  if (b.hurt) p.rect(10, y0, 1, thick, BANDAGE);
  lyingHead(p, b, 2, 13);
  // 앞에 놓인 팔
  p.rect(8, 17, 2, 2, b.sleeve);
  p.rect(6, 19, 3, b.aw, l.shortSleeves ? b.skin : b.sleeve);
  p.rect(4, 19, 2, b.aw, b.skin);
  return p;
}

/** 뒤로 넘어가는 중: 발은 땅에, 몸은 비스듬히, 팔은 위로 */
function paintFalling(b: Body): Pad {
  const p = new Pad(CIVILIAN_CELL);
  const { l } = b;
  p.line(14, 17, 16, 20, b.lw, b.legS, 1);
  p.rect(16, 21, 3, 1, b.shoe);
  p.line(15, 17, 18, 19, b.lw, b.leg, 1);
  p.rect(19, 20, 2, 2, b.shoe);
  // 먼 쪽 팔
  p.line(9, 12, 10, 8, b.aw, tone(b.sleeve, 0.72));
  p.rect(10, 6, b.aw, 2, b.skinS);
  for (let y = 11; y <= 17; y++) p.rect(6 + (y - 11), y, 5, 1, y === 11 ? b.topS : b.top);
  if (l.outfit === 'worker') for (let i = 0; i < 4; i++) p.set(12 - i, 14 + i, l.accent);
  if (l.outfit === 'dress' || l.outfit === 'coat') p.rect(13, 17, 5, 2, b.top);
  if (l.bag === 'pack') p.rect(5, 13, 3, 4, b.pack);
  p.at(-6, 1);
  headSide(p, b, { mouth: true });
  p.at(0, 0);
  p.line(10, 13, 13, 10, b.aw, b.sleeve);
  p.line(13, 10, 15, 8, b.aw, l.shortSleeves ? b.skin : b.sleeve);
  p.rect(15, 7, b.aw, 2, b.skin);
  if (b.hurt) p.rect(11, 12, b.aw, 2, BANDAGE);
  return p;
}

/** 손과 무릎을 짚고 일어나는 중 (오른쪽을 본다) */
function paintRise(b: Body): Pad {
  const p = new Pad(CIVILIAN_CELL);
  const { l } = b;
  const skirt = l.outfit === 'dress';
  p.rect(3, 20, 2, 2, b.shoe);
  p.rect(5, 20, 5, 2, b.legS);
  p.rect(8, 17, 3, 4, b.leg);
  if (l.bag === 'pack') p.rect(9, 10, 5, 3, b.pack);
  p.rect(8, 13, 8, b.sw, b.top);
  p.rect(8, 13, 8, 1, b.topS);
  if (skirt || l.outfit === 'coat') p.rect(7, 13, 3, b.sw + 2, b.top);
  if (l.outfit === 'worker') p.rect(12, 13, 1, b.sw, l.accent);
  if (l.outfit === 'apron') p.rect(10, 12 + b.sw, 5, 1, l.accent);
  p.at(6, 5);
  headSide(p, b, {});
  p.at(0, 0);
  p.rect(14, 15, 2, 3, b.sleeve);
  p.rect(14, 18, 2, 3, l.shortSleeves ? b.skin : b.sleeve);
  p.rect(14, 21, 3, 1, b.skin);
  if (b.hurt) p.rect(14, 16, 2, 2, BANDAGE);
  return p;
}

function paintFrame(b: Body, view: View, col: number): Pad {
  const rig = RIGS[col];
  if (rig) return paintRig(b, view, rig, col);
  if (col === CIVILIAN_FRAMES.cower[0] || col === CIVILIAN_FRAMES.cower[1]) return paintCower(b, view, col - CIVILIAN_FRAMES.cower[0]);
  if (col === CIVILIAN_FRAMES.lying) return paintLying(b);
  if (col === CIVILIAN_FRAMES.rise) return paintRise(b);
  return paintFalling(b);
}

/** 누움·넘어감·일어남은 방향마다 따로 그리지 않고 좌우로만 뒤집는다 */
const flatColumn = (col: number): boolean => col >= CIVILIAN_FRAMES.fall[1];

function mirrored(src: (string | null)[]): (string | null)[] {
  const n = CIVILIAN_CELL;
  const out = new Array<string | null>(n * n).fill(null);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = src[y * n + (n - 1 - x)];
  return out;
}

function padOf(look: number, col: number, row: number, hurt: boolean): Pad {
  const b = bodyOf(civilianLook(look), look, hurt);
  if (flatColumn(col)) return paintFrame(b, 'side', col);
  return paintFrame(b, row === CIVILIAN_ROWS.down ? 'front' : row === CIVILIAN_ROWS.up ? 'back' : 'side', col);
}

/** 넘어가고 누운 그림은 오른쪽·아래 행이 그린 그대로(머리가 왼쪽), 왼쪽·위 행이 뒤집은 것이다 */
const flips = (col: number, row: number): boolean => (flatColumn(col) ? row === CIVILIAN_ROWS.left || row === CIVILIAN_ROWS.up : row === CIVILIAN_ROWS.left);

/** 한 칸의 색 배열 (외곽선·명암을 입히기 전, null = 빈칸). 시험과 견본용 */
export function civilianPixels(look: number, col: number, row: number, hurt = false): (string | null)[] {
  const px = padOf(look, col, row, hurt).px;
  return flips(col, row) ? mirrored(px) : px;
}

/** 검증용: 모든 방향·자세에서 셀 밖(외곽선 자리 포함)에 찍으려던 칸 수 */
export function civilianSpill(look: number): number {
  let n = 0;
  for (const hurt of [false, true]) for (let row = 0; row < 4; row++) for (let col = 0; col < CIVILIAN_COLS; col++) n += padOf(look, col, row, hurt).spill;
  return n;
}

// ---------- 명암과 외곽선 ----------
type Rgb = [number, number, number];
function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** 왼쪽 위 빛 + 1px 외곽선 → RGBA 셀 */
function shadeAndOutline(px: (string | null)[], flash: boolean): Uint8ClampedArray {
  const n = CIVILIAN_CELL;
  const out = new Uint8ClampedArray(n * n * 4);
  const filled = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < n && y < n && px[y * n + x] !== null;
  const white: Rgb = [255, 255, 255];
  const black: Rgb = [0, 0, 0];
  const ol = rgb(OUTLINE);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const col = px[y * n + x];
      const o = (y * n + x) * 4;
      if (col === null) {
        if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) out.set([ol[0], ol[1], ol[2], 255], o);
        continue;
      }
      let v = rgb(col);
      if (flash) v = white;
      else if (!filled(x, y - 1) || !filled(x - 1, y)) v = mix(v, white, 0.2);
      else if (!filled(x, y + 1) || !filled(x + 1, y)) v = mix(v, black, 0.18);
      out.set([Math.round(v[0]), Math.round(v[1]), Math.round(v[2]), 255], o);
    }
  }
  return out;
}

export interface CivilianSheetPixels {
  width: number;
  height: number;
  cell: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** 시트 한 장 (행 = 방향 4, 열 = CIVILIAN_FRAMES 20). hurt = 다친 모습, flash = 맞는 순간의 흰색 */
export function renderCivilian(look: number, hurt = false, flash = false): CivilianSheetPixels {
  const cell = CIVILIAN_CELL;
  const width = cell * CIVILIAN_COLS;
  const height = cell * 4;
  const data = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < CIVILIAN_COLS; col++) {
      const src = shadeAndOutline(civilianPixels(look, col, row, hurt), flash);
      for (let y = 0; y < cell; y++) data.set(src.subarray(y * cell * 4, (y + 1) * cell * 4), ((row * cell + y) * width + col * cell) * 4);
    }
  }
  return { width, height, cell, data };
}

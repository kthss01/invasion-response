// 구조한 사람의 초상 [잠정]: 기지의 "구조한 사람들" 창에서 군용 철모 대신 직업에 맞는 옷차림으로 보인다.
// 얼굴은 대원 초상(portrait/portraitArt.ts)이 그린 것을 그대로 쓴다. 같은 id 의 soldierLook 이라 영입한 뒤의
// 대원 초상과 같은 사람이다. 철모·군복·배경 자리만 이 파일이 머리카락·모자·옷·소품으로 다시 그린다.
// 크기(32px 원본을 2배)와 픽셀 결(왼쪽 위 빛, 1px 어두운 외곽선)은 대원 초상과 같다. 원작 그림을 옮기지 않은 자체 도안이다.
import { PORTRAIT_PX, renderPortrait, type PortraitSpec } from '../portrait/portraitArt';
import { HAIR_COLORS, SKIN_TONES, soldierLook, type SoldierLook } from '../portrait/soldierLook';

/** content/rescue.ts 의 BACKGROUNDS 와 같은 14종. 모르는 직업은 평상복으로 그린다 */
export const CIVILIAN_JOBS = ['nurse', 'firefighter', 'courier', 'ranger', 'teacher', 'carpenter', 'cyclist', 'surveyor', 'cook', 'driver', 'farmer', 'student', 'clerk', 'electrician'] as const;
export type CivilianJob = (typeof CIVILIAN_JOBS)[number];

const N = PORTRAIT_PX;
const OUTLINE = '#07090c';
const WHITE = '#f1efe6';
const WHITE_S = '#c9c7bc';
const DARK = '#2a2f36';
const RED = '#c8322e';
const GOLD = '#e8c84a';
/** 대원 초상의 턱끈 색 (portraitArt.ts 의 METAL). 얼굴에서 지운다 */
const STRAP = [0x2a, 0x2f, 0x36] as const;

function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (s: number): string => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))).toString(16).padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}
const hexOf = (r: number, g: number, b: number): string => `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;

class Pad {
  readonly px: (string | null)[] = new Array<string | null>(N * N).fill(null);
  set(x: number, y: number, c: string): void {
    if (x >= 0 && y >= 0 && x < N && y < N) this.px[y * N + x] = c;
  }
  get(x: number, y: number): string | null {
    return x >= 0 && y >= 0 && x < N && y < N ? this.px[y * N + x] : null;
  }
  row(y: number, x0: number, x1: number, c: string): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }
  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) this.row(y + j, x, x + w - 1, c);
  }
  /** 좌우 대칭 */
  sym(x: number, y: number, c: string, right = c): void {
    this.set(x, y, c);
    this.set(N - 1 - x, y, right);
  }
  /** 이미 칠한 칸만 덧칠 */
  over(x: number, y: number, c: string): void {
    if (this.get(x, y) !== null) this.set(x, y, c);
  }
}

interface Head {
  /** 얼굴의 왼쪽·오른쪽 끝 (12행 기준) */
  x0: number;
  x1: number;
  skin: readonly [string, string, string];
  hair: string;
  hairS: string;
  look: SoldierLook;
}

/** 대원 초상에서 얼굴만 떼어 온다: 병과가 달라도 같은 칸(12~20행)이 얼굴·귀·긴 머리다 */
function takeFace(p: Pad, look: SoldierLook): void {
  const spec = (classId: 'rookie' | 'assault'): PortraitSpec => ({ look, classId, tier: 'conventional', rank: 0, condition: 'fit' });
  const a = renderPortrait(spec('rookie'));
  const b = renderPortrait(spec('assault'));
  const skin = SKIN_TONES[look.skin];
  const kept = new Pad();
  for (let y = 12; y <= 20; y++) {
    for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4;
      if (a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2]) continue; // 배경은 병과마다 다르다
      const strap = a[o] === STRAP[0] && a[o + 1] === STRAP[1] && a[o + 2] === STRAP[2];
      kept.set(x, y, strap ? skin[x < N / 2 ? 0 : 1] : hexOf(a[o], a[o + 1], a[o + 2]));
    }
  }
  // 철모와 얼굴 둘레의 외곽선은 버리고 나중에 다시 두른다 (눈·입의 어두운 점은 남긴다)
  for (let y = 12; y <= 20; y++) {
    for (let x = 0; x < N; x++) {
      const c = kept.get(x, y);
      if (c === null) continue;
      const edge = kept.get(x - 1, y) === null || kept.get(x + 1, y) === null || (y < 20 && kept.get(x, y + 1) === null) || y === 20;
      if (c === OUTLINE && edge) continue;
      p.set(x, y, c);
    }
  }
}

function headOf(p: Pad, look: SoldierLook): Head {
  const skin = SKIN_TONES[look.skin];
  let x0 = 9;
  let x1 = 22;
  for (let x = 6; x < 16; x++) {
    const c = p.get(x, 14);
    if (c === skin[0] || c === skin[2]) {
      x0 = x;
      break;
    }
  }
  for (let x = 25; x > 16; x--) {
    const c = p.get(x, 14);
    if (c === skin[0] || c === skin[1]) {
      x1 = x;
      break;
    }
  }
  // 귀를 얼굴 폭으로 세지 않는다
  if (p.get(x0, 12) === null) x0 += 1;
  if (p.get(x1, 12) === null) x1 -= 1;
  const [hair, hairS] = HAIR_COLORS[look.hair];
  return { x0, x1, skin, hair, hairS, look };
}

/** 이마와 정수리, 머리카락 (철모가 가리던 자리) */
function drawScalp(p: Pad, h: Head, hat: boolean): void {
  const { x0, x1, skin, hair, hairS } = h;
  const style = h.look.hairStyle;
  p.row(6, x0 + 2, x1 - 2, skin[0]);
  p.row(7, x0 + 1, x1 - 1, skin[0]);
  for (let y = 8; y <= 11; y++) {
    p.row(y, x0, x1, skin[0]);
    p.set(x1, y, skin[1]);
  }
  if (style === 'bald') {
    p.row(5, x0 + 3, x1 - 3, skin[0]);
    p.row(6, x0 + 4, x0 + 6, skin[2]);
    return;
  }
  if (style === 'buzz') {
    p.row(5, x0 + 2, x1 - 2, hair);
    p.row(6, x0 + 1, x1 - 1, hair);
    p.row(7, x0, x1, hair);
    p.row(8, x0, x1, hair);
    p.set(x0, 9, hair);
    p.set(x0 + 1, 9, hair);
    p.set(x1, 9, hairS);
    p.set(x1 - 1, 9, hairS);
    p.set(x1, 8, hairS);
    return;
  }
  if (!hat) p.row(4, x0 + 3, x1 - 3, hair);
  p.row(5, x0 + 1, x1 - 1, hair);
  for (let y = 6; y <= 9; y++) {
    p.row(y, x0 - 1, x1 + 1, hair);
    p.set(x1 + 1, y, hairS);
    p.set(x1, y, hairS);
  }
  p.row(5, x0 + 3, x0 + 6, tone(hair, 1.35)); // 윤기
  // 앞머리 아래로 이마가 보인다
  p.row(9, x0 + 3, x1 - 2, skin[0]);
  for (let y = 10; y <= 11; y++) {
    p.set(x0 - 1, y, hair);
    p.set(x0, y, hair);
    p.set(x1, y, hairS);
    p.set(x1 + 1, y, hairS);
  }
  if (style === 'side') {
    p.row(9, x0, x0 + 7, hair);
    p.row(10, x0, x0 + 4, hair);
  } else if (style === 'long') {
    for (let y = 8; y <= 23; y++) {
      p.set(x0 - 1, y, hair);
      p.set(x0 - 2, y, y < 10 ? hair : hairS);
      p.set(x1 + 1, y, hairS);
      p.set(x1 + 2, y, hairS);
    }
  }
}

/** 어깨 폭 (행 → 왼쪽 끝). 장갑이 없어 대원보다 좁고 둥글다 */
const SHOULDERS: readonly (readonly [number, number])[] = [
  [24, 9],
  [25, 7],
  [26, 5],
  [27, 4],
  [28, 4],
  [29, 4],
  [30, 4],
  [31, 4],
];

function drawTorso(p: Pad, h: Head, main: string, collar: string | null = null): void {
  const shade = tone(main, 0.74);
  // 목
  p.rect(13, 21, 6, 3, h.skin[0]);
  p.rect(18, 21, 1, 3, h.skin[1]);
  for (const [y, x0] of SHOULDERS) {
    p.row(y, x0, N - 1 - x0, main);
    p.set(N - 1 - x0, y, shade);
    if (y >= 27) p.set(N - 2 - x0, y, shade);
  }
  p.row(24, 10, 21, tone(main, 1.18));
  if (collar) {
    p.row(23, 11, 20, collar);
    p.row(23, 14, 17, h.skin[0]);
    p.set(12, 24, collar);
    p.set(13, 24, collar);
    p.set(18, 24, collar);
    p.set(19, 24, collar);
  }
}

/** V 자로 파인 목 */
function vNeck(p: Pad, h: Head): void {
  p.row(24, 13, 18, h.skin[0]);
  p.row(25, 14, 17, h.skin[0]);
  p.row(26, 15, 16, h.skin[1]);
}

/** 둥근 모자의 몸: 위에서부터 좁아지는 줄 */
function dome(p: Pad, h: Head, top: number, c: string, grow = 1): void {
  const { x0, x1 } = h;
  p.row(top, x0 + 4, x1 - 4, c);
  p.row(top + 1, x0 + 2, x1 - 2, c);
  for (let y = top + 2; y <= 8; y++) {
    p.row(y, x0 - grow, x1 + grow, c);
    p.set(x1 + grow, y, tone(c, 0.74));
    p.set(x1 + grow - 1, y, tone(c, 0.74));
  }
  p.row(top + 1, x0 + 4, x0 + 7, tone(c, 1.22));
}

function hardHat(p: Pad, h: Head, c: string): void {
  dome(p, h, 3, c);
  p.rect(15, 2, 2, 6, tone(c, 1.15));
  p.row(9, h.x0 - 3, h.x1 + 3, tone(c, 0.8));
  p.row(10, h.x0 - 1, h.x1 + 1, tone(c, 0.6));
}

/** 넓은 챙 모자 (산림 감시원, 농부) */
function brimHat(p: Pad, crown: string, band: string): void {
  p.row(2, 13, 18, crown);
  for (let y = 3; y <= 7; y++) {
    p.row(y, 11, 20, crown);
    p.set(20, y, tone(crown, 0.76));
  }
  p.row(3, 13, 15, tone(crown, 1.2));
  p.row(8, 11, 20, band);
  p.row(9, 3, 28, crown);
  p.row(9, 3, 9, tone(crown, 1.2));
  p.row(10, 5, 26, tone(crown, 0.7));
}

type Painter = (p: Pad, h: Head) => void;

/** 직업별 차림: 옷 → (머리는 공통) → 모자와 소품. hat = 정수리를 덮는 모자가 있다 */
const JOBS: Readonly<Record<CivilianJob, { hat: boolean; tint: string; body: Painter; top: Painter }>> = {
  nurse: {
    hat: false,
    tint: '#3f8f8a',
    body: (p, h) => {
      drawTorso(p, h, '#7fc4c0');
      vNeck(p, h);
      // 청진기
      for (let y = 23; y <= 27; y++) p.sym(12, y, DARK);
      p.rect(19, 28, 2, 2, '#c9d2dc');
      p.rect(10, 27, 2, 2, WHITE);
      p.set(10, 27, RED);
    },
    top: (p, h) => {
      // 흰 머리쓰개와 붉은 십자
      p.row(4, h.x0 + 2, h.x1 - 2, WHITE);
      p.row(5, h.x0 + 1, h.x1 - 1, WHITE);
      p.row(6, h.x0, h.x1, WHITE);
      p.row(7, h.x0, h.x1, WHITE_S);
      p.rect(15, 4, 2, 3, RED);
      p.row(5, 14, 17, RED);
    },
  },
  firefighter: {
    hat: true,
    tint: '#8a3a2a',
    body: (p, h) => {
      drawTorso(p, h, '#3d3a36');
      p.row(22, 11, 20, '#2a2826');
      p.row(23, 10, 21, '#2a2826');
      p.row(27, 4, 27, '#e8d23a');
      p.row(28, 4, 27, '#c9d2dc');
      p.rect(15, 24, 2, 8, '#24221f');
    },
    top: (p, h) => {
      dome(p, h, 3, RED);
      p.rect(15, 1, 2, 3, tone(RED, 1.2));
      p.row(9, h.x0 - 3, h.x1 + 3, tone(RED, 0.7));
      p.row(10, h.x0 - 2, h.x1 + 2, tone(RED, 0.55));
      // 앞 방패 휘장
      p.rect(14, 5, 4, 4, GOLD);
      p.rect(15, 6, 2, 2, DARK);
    },
  },
  courier: {
    hat: true,
    tint: '#3a5f8a',
    body: (p, h) => {
      drawTorso(p, h, '#6fa8dc', WHITE);
      // 어깨에 멘 우편 가방 끈과 가방
      for (let i = 0; i < 9; i++) p.rect(9 + i * 2, 24 + i, 3, 1, '#7a5230');
      p.rect(20, 29, 8, 3, '#8f6238');
      p.rect(22, 28, 4, 2, WHITE);
    },
    top: (p, h) => {
      dome(p, h, 4, '#c8322e', 1);
      p.row(9, h.x0 - 1, h.x1 + 1, tone('#c8322e', 0.62));
      p.row(10, h.x0, h.x1, '#1c1d22');
      p.rect(15, 6, 2, 2, WHITE);
    },
  },
  ranger: {
    hat: true,
    tint: '#6f6a3a',
    body: (p, h) => {
      drawTorso(p, h, '#b8a070', '#cdb888');
      p.rect(15, 24, 2, 6, '#5a3b24');
      p.rect(20, 27, 2, 2, GOLD);
      p.rect(8, 26, 3, 3, '#5a3b24');
      p.set(9, 27, GOLD);
    },
    top: (p) => brimHat(p, '#b89a62', '#5a3b24'),
  },
  teacher: {
    hat: false,
    tint: '#6a3f4a',
    body: (p, h) => {
      drawTorso(p, h, '#8a3a44');
      // 셔츠와 열어 입은 카디건
      p.rect(13, 24, 6, 8, WHITE);
      p.row(23, 12, 19, WHITE);
      p.row(23, 14, 17, h.skin[0]);
      p.rect(15, 25, 2, 6, '#2f5f9f');
      for (const y of [26, 29]) p.set(20, y, GOLD);
    },
    top: (p, h) => {
      // 안경
      for (const x of [11, 17]) {
        p.row(13, x, x + 3, DARK);
        p.row(15, x, x + 3, DARK);
        p.set(x, 14, DARK);
        p.set(x + 3, 14, DARK);
      }
      p.row(14, 15, 16, DARK);
      p.set(h.x0, 14, DARK);
      p.set(h.x1, 14, DARK);
    },
  },
  carpenter: {
    hat: false,
    tint: '#7a5a34',
    body: (p, h) => {
      drawTorso(p, h, '#b8443a', '#b8443a');
      // 체크 셔츠
      for (const [y, x0] of SHOULDERS) for (let x = x0; x <= N - 1 - x0; x++) if ((x % 4 === 1 || y % 4 === 1) && p.get(x, y) === '#b8443a') p.set(x, y, '#7a2a26');
      // 가죽 앞치마와 멜빵, 주머니의 연필
      p.rect(11, 27, 10, 5, '#b08a52');
      p.rect(11, 27, 10, 1, '#d0a868');
      p.rect(11, 24, 2, 3, '#8f6c3c');
      p.rect(19, 24, 2, 3, '#8f6c3c');
      p.rect(17, 28, 3, 3, '#8f6c3c');
      p.rect(18, 26, 1, 3, GOLD);
    },
    top: (p, h) => {
      // 귀에 꽂은 연필
      p.set(h.x1 + 1, 11, GOLD);
      p.set(h.x1 + 2, 10, GOLD);
      p.set(h.x1 + 3, 9, GOLD);
      p.set(h.x1 + 4, 8, '#e8a8a0');
      p.set(h.x1, 12, DARK);
    },
  },
  cyclist: {
    hat: true,
    tint: '#2f7f9a',
    body: (p, h) => {
      drawTorso(p, h, '#e8452e');
      p.row(23, 12, 19, '#e8452e');
      p.row(23, 14, 17, h.skin[0]);
      for (let y = 24; y <= 31; y++) {
        p.over(4 + Math.max(0, 27 - y), y, WHITE);
        p.over(5 + Math.max(0, 27 - y), y, WHITE);
        p.over(27 - Math.max(0, 27 - y), y, WHITE_S);
        p.over(26 - Math.max(0, 27 - y), y, WHITE_S);
      }
      p.rect(15, 24, 2, 8, WHITE);
      p.row(27, 8, 13, '#1c1d22');
    },
    top: (p, h) => {
      const c = '#3fc4e0';
      dome(p, h, 3, c);
      // 바람 구멍
      for (const x of [h.x0 + 2, 15, h.x1 - 3]) p.rect(x, 4, 2, 4, '#12333c');
      p.row(9, h.x0, h.x1, tone(c, 0.6));
      for (let y = 15; y <= 18; y++) p.sym(h.x0, y, DARK);
    },
  },
  surveyor: {
    hat: true,
    tint: '#8a6a2a',
    body: (p, h) => {
      drawTorso(p, h, '#f08a24');
      // 조끼 안의 셔츠와 반사 띠
      p.rect(14, 24, 4, 8, '#8d969f');
      p.row(23, 12, 19, '#8d969f');
      p.row(23, 14, 17, h.skin[0]);
      for (let y = 24; y <= 31; y++) {
        p.set(10, y, '#f4f0c8');
        p.set(11, y, '#f4f0c8');
        p.set(20, y, '#f4f0c8');
        p.set(21, y, '#d8d4b0');
      }
      p.row(29, 4, 27, '#f4f0c8');
      p.rect(14, 29, 4, 1, '#8d969f');
    },
    top: (p, h) => hardHat(p, h, '#ecece4'),
  },
  cook: {
    hat: true,
    tint: '#5a5f6a',
    body: (p, h) => {
      drawTorso(p, h, WHITE);
      // 붉은 목수건과 두 줄 단추
      p.row(22, 12, 19, RED);
      p.row(23, 11, 20, RED);
      p.row(24, 14, 17, tone(RED, 0.75));
      for (const y of [26, 29]) p.sym(13, y, DARK);
      p.rect(16, 25, 1, 7, WHITE_S);
    },
    top: (p, h) => {
      // 높은 요리사 모자
      p.row(0, 11, 20, WHITE);
      for (let y = 1; y <= 5; y++) {
        p.row(y, 9, 22, WHITE);
        p.set(22, y, WHITE_S);
      }
      for (const x of [12, 16, 20]) p.rect(x, 1, 1, 5, WHITE_S);
      for (let y = 6; y <= 9; y++) p.row(y, h.x0, h.x1, y === 9 ? WHITE_S : WHITE);
      p.rect(h.x1, 6, 1, 4, WHITE_S);
    },
  },
  driver: {
    hat: true,
    tint: '#2f3f6a',
    body: (p, h) => {
      drawTorso(p, h, '#cfe0f0', WHITE);
      p.rect(15, 24, 2, 7, '#27335a');
      p.row(24, 14, 17, '#27335a');
      // 어깨 견장과 가슴 주머니
      p.row(25, 7, 10, '#27335a');
      p.row(25, 21, 24, '#27335a');
      p.rect(19, 27, 3, 3, '#a9c0d8');
      p.set(20, 27, GOLD);
    },
    top: (p, h) => {
      const c = '#27335a';
      // 챙 달린 제모
      p.row(3, h.x0 + 1, h.x1 - 1, c);
      for (let y = 4; y <= 6; y++) {
        p.row(y, h.x0 - 2, h.x1 + 2, c);
        p.set(h.x1 + 2, y, tone(c, 0.7));
      }
      p.row(4, h.x0, h.x0 + 4, tone(c, 1.35));
      p.row(7, h.x0 - 1, h.x1 + 1, '#c9d2dc');
      p.row(8, h.x0 - 1, h.x1 + 1, tone(c, 0.8));
      p.rect(15, 4, 2, 3, GOLD);
      p.row(9, h.x0 - 1, h.x1 + 1, '#101116');
      p.row(10, h.x0 + 1, h.x1 - 1, '#101116');
    },
  },
  farmer: {
    hat: true,
    tint: '#7a6a2a',
    body: (p, h) => {
      drawTorso(p, h, '#e6dcc0', '#e6dcc0');
      for (const [y, x0] of SHOULDERS) for (let x = x0; x <= N - 1 - x0; x++) if ((x + y) % 2 === 0 && p.get(x, y) === '#e6dcc0') p.set(x, y, '#c8563c');
      // 멜빵바지
      p.rect(11, 27, 10, 5, '#4a6a9a');
      p.rect(11, 27, 10, 1, '#6a8aba');
      p.rect(11, 24, 2, 3, '#4a6a9a');
      p.rect(19, 24, 2, 3, '#3a5580');
      p.set(12, 27, GOLD);
      p.set(19, 27, GOLD);
    },
    top: (p) => {
      brimHat(p, '#e0c060', '#a8452e');
      for (let x = 4; x <= 27; x += 3) p.over(x, 9, '#c8a848');
    },
  },
  student: {
    hat: false,
    tint: '#5a4a6a',
    body: (p, h) => {
      const c = '#8d969f';
      drawTorso(p, h, c);
      // 후드와 끈, 가방 끈
      p.row(22, 10, 21, tone(c, 0.8));
      p.row(23, 9, 22, tone(c, 0.8));
      p.row(23, 14, 17, h.skin[0]);
      p.rect(14, 24, 1, 4, WHITE);
      p.rect(17, 24, 1, 4, WHITE);
      p.rect(8, 25, 2, 7, '#3f6f9f');
      p.rect(22, 25, 2, 7, '#30557a');
      p.rect(12, 29, 8, 2, tone(c, 0.8));
    },
    top: (p, h) => {
      // 목에 건 헤드폰
      p.rect(h.x0 - 1, 20, 2, 4, '#e8452e');
      p.rect(h.x1, 20, 2, 4, '#b8301e');
      p.row(24, h.x0, h.x1, '#1c1d22');
      p.row(24, 13, 18, h.skin[1]);
    },
  },
  clerk: {
    hat: false,
    tint: '#8a3a3a',
    body: (p, h) => {
      drawTorso(p, h, WHITE, WHITE);
      // 붉은 앞치마와 이름표
      p.rect(11, 26, 10, 6, RED);
      p.rect(11, 26, 10, 1, tone(RED, 1.2));
      p.rect(12, 22, 1, 4, RED);
      p.rect(19, 22, 1, 4, tone(RED, 0.75));
      p.rect(16, 28, 4, 2, WHITE);
      p.row(29, 17, 18, DARK);
    },
    top: (p, h) => {
      // 햇빛 가리개 모자
      p.row(8, h.x0 - 1, h.x1 + 1, RED);
      p.row(9, h.x0 - 2, h.x1 + 2, tone(RED, 0.72));
      p.row(10, h.x0, h.x1, tone(RED, 0.5));
    },
  },
  electrician: {
    hat: true,
    tint: '#3a4a7a',
    body: (p, h) => {
      drawTorso(p, h, '#2f4468');
      p.row(23, 11, 20, '#263756');
      p.row(23, 14, 17, h.skin[0]);
      // 어깨의 주황 띠, 지퍼, 주머니의 드라이버, 번개 표지
      p.row(25, 7, 24, '#f08a24');
      p.row(26, 5, 26, '#f4f0c8');
      p.rect(15, 24, 2, 8, '#1c2a44');
      p.rect(19, 28, 4, 3, '#263756');
      p.rect(20, 26, 1, 3, RED);
      p.rect(22, 27, 1, 2, GOLD);
      p.set(11, 28, GOLD);
      p.set(10, 29, GOLD);
      p.set(11, 29, GOLD);
      p.set(10, 30, GOLD);
    },
    top: (p, h) => {
      hardHat(p, h, '#f2c81e');
      // 이마등
      p.rect(14, 6, 4, 3, DARK);
      p.rect(15, 7, 2, 1, '#fff7c0');
    },
  },
};

const isJob = (job: string): job is CivilianJob => (CIVILIAN_JOBS as readonly string[]).includes(job);

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** 초상 RGBA (32×32×4, 배경까지 채운 불투명 그림). id 는 얼굴의 시드, job 은 BACKGROUNDS 의 id */
export function renderCivilianPortrait(id: string, job: string): Uint8ClampedArray<ArrayBuffer> {
  const look = soldierLook(id);
  const face = new Pad();
  takeFace(face, look);
  const h = headOf(face, look);
  const def = isJob(job) ? JOBS[job] : null;
  const p = new Pad();
  if (def) def.body(p, h);
  else {
    drawTorso(p, h, '#7d868f');
    vNeck(p, h);
  }
  drawScalp(p, h, def?.hat ?? false);
  face.px.forEach((c, i) => {
    if (c !== null) p.px[i] = c;
  });
  def?.top(p, h);
  // 외곽선
  const marks: number[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (p.get(x, y) !== null) continue;
    if (p.get(x - 1, y) !== null || p.get(x + 1, y) !== null || p.get(x, y - 1) !== null || p.get(x, y + 1) !== null) marks.push(y * N + x);
  }
  for (const i of marks) p.px[i] = OUTLINE;
  // 배경: 병과 무늬 없는 어두운 벽, 아래로 갈수록 직업 색이 비친다
  const tint = rgb(def?.tint ?? '#4a4f5a');
  const out = new Uint8ClampedArray(new ArrayBuffer(N * N * 4));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = p.get(x, y);
    const k = 0.12 + Math.max(0, (y - 8) / 24) * 0.42;
    const v: Rgb = c ? rgb(c) : [Math.round(16 * (1 - k) + tint[0] * k), Math.round(20 * (1 - k) + tint[1] * k), Math.round(26 * (1 - k) + tint[2] * k)];
    out.set([v[0], v[1], v[2], 255], (y * N + x) * 4);
  }
  return out;
}

const CACHE_LIMIT = 64;
const cache = new Map<string, HTMLCanvasElement>();

/** 초상 캔버스 (대원 초상과 같은 크기·클래스). 원본 그림은 한 번만 굽는다 */
export function civilianPortraitCanvas(id: string, job: string): HTMLCanvasElement {
  const key = `civilian|${id}|${job}`;
  let baked = cache.get(key);
  if (!baked) {
    baked = document.createElement('canvas');
    baked.width = N;
    baked.height = N;
    baked.getContext('2d')?.putImageData(new ImageData(renderCivilianPortrait(id, job), N, N), 0, 0);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    cache.set(key, baked);
  }
  const canvas = document.createElement('canvas');
  canvas.width = N * 2;
  canvas.height = N * 2;
  canvas.className = 'portrait';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.portrait = key;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(baked, 0, 0, N * 2, N * 2);
  }
  return canvas;
}

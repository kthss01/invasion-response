// 지휘소에서 말하는 사람 네 명의 얼굴 (흉상, 32×32 픽셀) [잠정]. 순수 함수: DOM 없이 RGBA 배열을 만든다.
// 대원 초상(portraitArt.ts)과 같은 얼굴 자리·빛 방향(왼쪽 위)·검은 외곽선을 쓰되, 철모 대신 맨머리와 직책 차림을 그린다.
// 상황 관제 = 단발과 통신 헤드셋, 연구 책임 = 벗어진 머리·안경·흰 가운, 정비 책임 = 이마에 올린 보안경과 작업복, 협약 연락관 = 올림머리·정장·금빛 배지.
// 사람 이름은 없다(직책만). 원작 인물을 보고 그리지 않은 자체 도안이다.
import type { SpeakerId } from '../../content/commandLines';

export const SPEAKER_PX = 32;

const OUTLINE = '#07090c';
const SCLERA = '#f1efe6';
const METAL = '#2a2f36';
const STEEL = '#59626e';
const GOLD = '#f0cf62';

type Tone = readonly [base: string, shade: string, hi: string];
type Rgb = [number, number, number];

class Pad {
  readonly px: (string | null)[] = new Array(SPEAKER_PX * SPEAKER_PX).fill(null);

  set(x: number, y: number, c: string): void {
    if (x < 0 || y < 0 || x >= SPEAKER_PX || y >= SPEAKER_PX) return;
    this.px[y * SPEAKER_PX + x] = c;
  }

  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= SPEAKER_PX || y >= SPEAKER_PX) return null;
    return this.px[y * SPEAKER_PX + x];
  }

  row(y: number, x0: number, x1: number, c: string): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) this.row(y + j, x, x + w - 1, c);
  }

  /** 좌우 대칭 가로 줄: x0 부터 거울 자리까지 */
  span(y: number, x0: number, c: string): void {
    this.row(y, x0, SPEAKER_PX - 1 - x0, c);
  }
}

type FaceShape = 'round' | 'square' | 'narrow';

/** 얼굴 윤곽: [y, 왼쪽 x] (오른쪽은 거울 자리) */
const FACES: Record<FaceShape, readonly (readonly [number, number])[]> = {
  round: [[8, 11], [9, 10], [10, 9], [11, 9], [12, 9], [13, 9], [14, 9], [15, 9], [16, 9], [17, 9], [18, 10], [19, 11], [20, 13]],
  square: [[8, 10], [9, 9], [10, 9], [11, 9], [12, 9], [13, 9], [14, 9], [15, 9], [16, 9], [17, 9], [18, 9], [19, 10], [20, 12]],
  narrow: [[8, 11], [9, 10], [10, 10], [11, 10], [12, 10], [13, 10], [14, 10], [15, 10], [16, 10], [17, 10], [18, 11], [19, 12], [20, 13]],
};

const left = (shape: FaceShape, y: number): number => FACES[shape].find(([fy]) => fy === y)?.[1] ?? 9;

interface Face {
  shape: FaceShape;
  skin: Tone;
  iris: string;
  brow: string;
  /** 눈썹: 가는 한 줄 / 두꺼운 두 줄 / 둥글게 휜 줄 */
  brows: 'flat' | 'thick' | 'soft';
  lip: string;
  mouth: 'neutral' | 'smile' | 'firm';
  /** 눈길: 화면 오른쪽을 보는가 */
  lookRight: boolean;
}

function drawNeck(p: Pad, skin: Tone): void {
  p.rect(13, 19, 6, 5, skin[0]);
  p.row(21, 13, 18, skin[1]);
  p.set(18, 22, skin[1]);
  p.set(18, 23, skin[1]);
}

function drawFace(p: Pad, f: Face): void {
  const [base, shade, hi] = f.skin;
  for (const [y, x0] of FACES[f.shape]) {
    p.span(y, x0, base);
    p.set(SPEAKER_PX - 1 - x0, y, shade);
  }
  // 왼쪽 볼의 밝은 면, 귀, 턱 밑 그늘
  for (let y = 10; y <= 13; y++) p.set(left(f.shape, y) + 1, y, hi);
  for (let y = 13; y <= 15; y++) {
    const x0 = left(f.shape, y);
    p.set(x0 - 1, y, base);
    p.set(SPEAKER_PX - x0, y, shade);
  }
  const chin = FACES[f.shape][FACES[f.shape].length - 1];
  p.span(chin[0], chin[1], shade);
  // 눈
  for (const x of [12, 13, 18, 19]) p.set(x, 13, shade);
  p.set(12, 14, f.lookRight ? SCLERA : f.iris);
  p.set(13, 14, f.lookRight ? f.iris : SCLERA);
  p.set(18, 14, f.lookRight ? SCLERA : f.iris);
  p.set(19, 14, f.lookRight ? f.iris : SCLERA);
  p.set(f.lookRight ? 13 : 12, 15, OUTLINE);
  p.set(f.lookRight ? 19 : 18, 15, OUTLINE);
  // 코
  p.set(16, 15, shade);
  p.set(16, 16, shade);
  p.set(15, 17, shade);
  p.set(16, 17, shade);
  // 입
  p.row(18, 14, 17, f.lip);
  if (f.mouth === 'smile') {
    p.set(13, 17, shade);
    p.set(18, 17, shade);
  } else if (f.mouth === 'firm') {
    p.set(13, 19, shade);
    p.set(18, 19, shade);
  }
  // 눈썹
  if (f.brows === 'thick') {
    p.row(11, 11, 14, f.brow);
    p.row(12, 11, 14, f.brow);
    p.row(11, 17, 20, f.brow);
    p.row(12, 17, 20, f.brow);
  } else if (f.brows === 'soft') {
    p.row(11, 12, 14, f.brow);
    p.set(11, 12, f.brow);
    p.row(11, 17, 19, f.brow);
    p.set(20, 12, f.brow);
  } else {
    p.row(12, 11, 14, f.brow);
    p.row(12, 17, 20, f.brow);
  }
}

/** 민간 차림의 어깨: 대원 방어구보다 좁고 둥글다. wide = 덩치가 큰 사람 */
function drawShoulders(p: Pad, cloth: Tone, wide = false): void {
  const spans: readonly (readonly [number, number])[] = wide
    ? [[23, 7], [24, 4], [25, 2], [26, 1], [27, 1], [28, 1], [29, 1], [30, 1], [31, 1]]
    : [[23, 9], [24, 6], [25, 5], [26, 4], [27, 4], [28, 4], [29, 4], [30, 4], [31, 4]];
  for (const [y, x0] of spans) {
    p.span(y, x0, cloth[0]);
    p.set(SPEAKER_PX - 1 - x0, y, cloth[1]);
    if (y >= 26) p.set(SPEAKER_PX - 2 - x0, y, cloth[1]);
  }
  p.row(spans[0][0], spans[0][1] + 1, 14, cloth[2]);
  p.set(spans[1][1] + 1, spans[1][0], cloth[2]);
}

// ---------- 상황 관제: 검은 단발, 통신 헤드셋, 남색 근무복 ----------

function drawOps(p: Pad): void {
  const skin: Tone = ['#e8b98f', '#c48d66', '#f4cfab'];
  const hair = '#1e1b1a';
  const hairHi = '#3a3431';
  const jacket: Tone = ['#2b3d55', '#1b293c', '#3f5878'];
  // 뒤로 내려온 단발 (어깨 위까지)
  p.rect(7, 9, 3, 11, hair);
  p.rect(22, 9, 3, 11, hair);
  p.row(20, 8, 9, hair);
  p.row(20, 22, 23, hair);
  drawShoulders(p, jacket);
  // 세운 깃과 왼팔의 소속 띠
  p.row(22, 11, 20, jacket[1]);
  p.rect(11, 23, 3, 2, jacket[2]);
  p.rect(18, 23, 3, 2, jacket[2]);
  p.rect(14, 23, 4, 3, '#cfd6dc');
  p.set(15, 26, '#cfd6dc');
  p.set(16, 26, '#cfd6dc');
  p.rect(5, 27, 4, 3, '#16324e');
  p.row(28, 5, 8, '#5aa8ff');
  for (let y = 26; y < 32; y++) p.set(16, y, jacket[1]);
  drawNeck(p, skin);
  drawFace(p, { shape: 'round', skin, iris: '#3b2516', brow: hair, brows: 'soft', mouth: 'neutral', lip: '#9c4a41', lookRight: true });
  // 머리: 둥근 정수리와 비스듬한 앞머리
  p.row(4, 12, 19, hair);
  p.row(5, 10, 21, hair);
  p.row(6, 9, 22, hair);
  p.row(7, 8, 23, hair);
  p.row(8, 8, 23, hair);
  p.row(9, 8, 15, hair);
  p.row(10, 8, 11, hair);
  p.row(9, 21, 23, hair);
  p.row(10, 22, 23, hair);
  p.row(5, 12, 15, hairHi);
  p.set(11, 6, hairHi);
  // 헤드셋: 머리띠, 화면 왼쪽 귀 덮개, 입가로 뻗은 마이크
  p.row(3, 12, 19, STEEL);
  p.row(4, 10, 11, STEEL);
  p.row(4, 20, 21, STEEL);
  p.set(9, 5, STEEL);
  p.set(22, 5, STEEL);
  p.set(8, 6, STEEL);
  p.set(23, 6, STEEL);
  for (let y = 7; y <= 11; y++) {
    p.set(7, y, STEEL);
    p.set(24, y, METAL);
  }
  p.rect(5, 11, 4, 6, METAL);
  p.rect(6, 12, 2, 4, STEEL);
  p.set(6, 12, '#8d98a5');
  p.set(7, 15, '#6cf08a');
  p.rect(24, 12, 2, 4, METAL);
  p.set(7, 17, METAL);
  p.set(8, 18, METAL);
  p.set(9, 19, METAL);
  p.row(19, 10, 11, METAL);
  p.set(12, 19, '#8d98a5');
}

// ---------- 연구 책임: 벗어진 이마, 잿빛 옆머리와 수염, 둥근 안경, 흰 가운 ----------

function drawLab(p: Pad): void {
  const skin: Tone = ['#f2d0b1', '#d4a585', '#fbe3cc'];
  const hair = '#a9a9a3';
  const hairShade = '#73736e';
  const coat: Tone = ['#e2e6ea', '#aab2bb', '#f7f9fa'];
  const shirt = '#3d8b86';
  drawShoulders(p, coat);
  // 안쪽 셔츠와 넥타이, 접힌 가운 깃
  p.rect(12, 22, 8, 3, shirt);
  p.row(25, 13, 18, shirt);
  p.row(26, 14, 17, shirt);
  p.row(27, 15, 16, shirt);
  p.rect(15, 23, 2, 6, '#2a2440');
  p.set(15, 23, '#3b3360');
  for (let i = 0; i < 6; i++) {
    p.set(11 + i, 23 + i, coat[1]);
    p.set(20 - i, 23 + i, coat[1]);
    p.set(10 + i, 23 + i, coat[2]);
  }
  for (let y = 29; y < 32; y++) p.set(16, y, coat[1]);
  // 가슴 주머니의 펜
  p.row(27, 21, 24, coat[1]);
  p.set(22, 26, '#d8333d');
  p.set(23, 26, '#3f7fd6');
  p.set(22, 25, '#d8333d');
  drawNeck(p, skin);
  drawFace(p, { shape: 'narrow', skin, iris: '#3f6fa8', brow: hairShade, brows: 'thick', mouth: 'neutral', lip: '#8a4a40', lookRight: false });
  // 벗어진 머리: 정수리는 살, 왼쪽 위에 반사광
  p.row(5, 13, 18, skin[0]);
  p.row(6, 11, 20, skin[0]);
  p.row(7, 10, 21, skin[0]);
  p.row(6, 12, 14, skin[2]);
  p.set(11, 7, skin[2]);
  p.set(20, 6, skin[1]);
  p.set(21, 7, skin[1]);
  p.set(21, 8, skin[1]);
  // 이마 주름
  p.row(9, 14, 17, skin[1]);
  // 옆머리: 귀 위로 부푼 잿빛 머리
  p.rect(8, 8, 2, 6, hair);
  p.set(7, 9, hair);
  p.set(7, 10, hair);
  p.set(7, 11, hair);
  p.set(10, 8, hair);
  p.rect(22, 8, 2, 6, hairShade);
  p.set(24, 9, hairShade);
  p.set(24, 10, hairShade);
  p.set(24, 11, hairShade);
  p.set(21, 8, hair);
  // 콧수염과 턱수염
  p.row(17, 14, 17, hair);
  p.set(13, 18, hair);
  p.set(14, 18, hair);
  p.set(17, 18, hairShade);
  p.set(18, 18, hairShade);
  p.row(19, 13, 18, hair);
  p.row(20, 13, 18, hairShade);
  p.set(12, 18, hair);
  p.set(19, 19, hairShade);
  // 둥근 안경: 테가 눈을 감싸고 렌즈 위쪽에 반사
  for (const x0 of [11, 17]) {
    p.row(12, x0 + 1, x0 + 2, METAL);
    p.row(16, x0 + 1, x0 + 2, METAL);
    for (let y = 13; y <= 15; y++) {
      p.set(x0, y, METAL);
      p.set(x0 + 3, y, METAL);
    }
    p.set(x0 + 1, 13, '#cfeaff');
    p.set(x0 + 2, 13, '#9fc6e6');
    p.set(x0 + 1, 15, skin[2]);
    p.set(x0 + 2, 15, skin[0]);
  }
  p.row(13, 15, 16, METAL);
  p.set(10, 13, METAL);
  p.set(21, 13, METAL);
}

// ---------- 정비 책임: 넓은 어깨, 짧은 머리, 이마에 올린 보안경, 주황 작업복 ----------

function drawEngineering(p: Pad): void {
  const skin: Tone = ['#8a5a3a', '#653f26', '#a3714d'];
  const hair = '#17130f';
  const suit: Tone = ['#c9762b', '#8e4f1b', '#e89a48'];
  drawShoulders(p, suit, true);
  // 풀어 둔 깃 안의 어두운 속옷
  p.rect(12, 22, 8, 2, suit[1]);
  p.row(24, 13, 18, METAL);
  p.row(25, 14, 17, METAL);
  p.row(26, 15, 16, METAL);
  for (let i = 0; i < 4; i++) {
    p.set(12 + i, 24 + i, suit[2]);
    p.set(19 - i, 24 + i, suit[1]);
  }
  for (let y = 27; y < 32; y++) p.set(16, y, suit[1]);
  // 반사 띠와 이름표, 멜빵 고리
  p.row(29, 1, 30, '#e9e2a6');
  p.row(30, 1, 30, '#b9b178');
  p.rect(20, 25, 5, 2, '#e4e9e9');
  p.row(26, 21, 23, '#8a99a3');
  p.rect(6, 24, 2, 5, METAL);
  p.set(6, 26, STEEL);
  drawNeck(p, skin);
  p.rect(12, 19, 8, 4, skin[0]);
  p.row(21, 12, 19, skin[1]);
  drawFace(p, { shape: 'square', skin, iris: '#3b2516', brow: hair, brows: 'flat', mouth: 'firm', lip: '#47201a', lookRight: true });
  // 바짝 깎은 머리 (살이 비치는 점무늬)
  p.row(5, 12, 19, hair);
  p.row(6, 10, 21, hair);
  p.row(7, 9, 22, hair);
  for (let x = 11; x <= 20; x += 2) p.set(x, 6, '#2b241d');
  p.row(8, 9, 22, hair);
  p.set(9, 9, hair);
  p.set(22, 9, hair);
  p.set(9, 10, hair);
  p.set(22, 10, hair);
  // 보안경: 머리 위로 올린 띠와 호박색 알 두 개
  p.row(6, 8, 23, METAL);
  p.rect(10, 5, 5, 3, METAL);
  p.rect(17, 5, 5, 3, METAL);
  p.row(6, 11, 13, '#ffb84a');
  p.row(6, 18, 20, '#e0932a');
  p.set(11, 6, '#ffe7b0');
  p.row(6, 15, 16, STEEL);
  p.row(4, 11, 13, STEEL);
  p.row(4, 18, 20, STEEL);
  // 콧수염과 까칠한 턱, 뺨의 기름 얼룩
  p.row(17, 13, 18, hair);
  p.set(12, 18, hair);
  p.set(19, 18, hair);
  for (let y = 18; y <= 20; y++) {
    for (let x = left('square', y); x <= SPEAKER_PX - 1 - left('square', y); x++) {
      if ((x + y) % 2 === 0 && (y >= 19 || x <= 11 || x >= 20) && p.get(x, y) === skin[0]) p.set(x, y, skin[1]);
    }
  }
  p.set(20, 15, '#2a1d14');
  p.set(21, 16, '#2a1d14');
  p.set(20, 16, '#3d2a1c');
}

// ---------- 협약 연락관: 올림머리, 귀걸이, 짙은 정장과 금빛 배지 ----------

function drawLiaison(p: Pad): void {
  const skin: Tone = ['#d29a6c', '#a8714a', '#e3b38a'];
  const hair = '#4a3324';
  const hairShade = '#2d1e15';
  const hairHi = '#6b4a34';
  const suit: Tone = ['#2c3140', '#1a1d28', '#414859'];
  drawShoulders(p, suit);
  // 흰 블라우스의 깃과 정장 깃
  p.rect(12, 22, 8, 2, '#eef0f2');
  p.row(24, 13, 18, '#eef0f2');
  p.row(25, 14, 17, '#eef0f2');
  p.row(26, 15, 16, '#d3d8dd');
  p.set(15, 23, '#d3d8dd');
  p.set(16, 23, '#d3d8dd');
  for (let i = 0; i < 6; i++) {
    p.set(11 + i, 23 + i, suit[2]);
    p.set(10 + i, 24 + i, suit[2]);
    p.set(20 - i, 23 + i, suit[1]);
    p.set(21 - i, 24 + i, suit[1]);
  }
  for (let y = 29; y < 32; y++) p.set(16, y, suit[1]);
  p.set(16, 30, STEEL);
  // 금빛 배지 (화면 오른쪽 깃)와 파란 띠
  p.row(25, 22, 24, GOLD);
  p.row(26, 21, 25, GOLD);
  p.row(27, 22, 24, '#c9a640');
  p.set(23, 26, '#fff3b8');
  p.set(22, 26, '#fff3b8');
  p.rect(22, 28, 3, 2, '#3f7fd6');
  p.set(23, 30, '#3f7fd6');
  drawNeck(p, skin);
  drawFace(p, { shape: 'round', skin, iris: '#5a3a1e', brow: hairShade, brows: 'soft', mouth: 'smile', lip: '#b0453f', lookRight: false });
  // 올림머리: 정수리 위의 둥근 묶음과 옆으로 넘긴 앞머리
  p.row(1, 14, 18, hair);
  p.row(2, 13, 19, hair);
  p.row(3, 13, 19, hair);
  p.row(1, 14, 15, hairHi);
  p.set(19, 2, hairShade);
  p.set(19, 3, hairShade);
  p.row(4, 12, 19, hair);
  p.row(5, 10, 21, hair);
  p.row(6, 9, 22, hair);
  p.row(7, 8, 23, hair);
  p.row(8, 8, 23, hair);
  p.row(9, 16, 23, hair);
  p.row(10, 19, 23, hair);
  p.row(9, 8, 10, hair);
  p.rect(8, 10, 1, 4, hair);
  p.rect(23, 11, 1, 4, hairShade);
  p.row(5, 12, 15, hairHi);
  p.set(11, 6, hairHi);
  p.row(4, 13, 18, hairShade);
  for (let y = 6; y <= 9; y++) p.set(23, y, hairShade);
  // 귀걸이
  p.set(8, 16, GOLD);
  p.set(23, 16, '#c9a640');
}

const DRAW: Record<SpeakerId, (p: Pad) => void> = { ops: drawOps, lab: drawLab, engineering: drawEngineering, liaison: drawLiaison };

/** 직책마다 다른 바탕: 색과 무늬 (관제 = 탐지 호, 연구 = 점 격자, 정비 = 빗금 띠, 연락 = 세로 기둥) */
const BACK: Record<SpeakerId, { top: Rgb; bottom: Rgb; mark: (x: number, y: number) => number }> = {
  ops: {
    top: [12, 22, 36],
    bottom: [22, 52, 84],
    mark: (x, y) => {
      const d = Math.hypot(x + 2, y - 33);
      return Math.abs(d - 18) < 0.6 || Math.abs(d - 27) < 0.6 || Math.abs(d - 36) < 0.6 ? 14 : 0;
    },
  },
  lab: { top: [20, 16, 36], bottom: [50, 38, 86], mark: (x, y) => (x % 5 === 2 && y % 5 === 2 ? 22 : (x + y) % 10 === 4 && y % 5 === 2 ? 8 : 0) },
  engineering: { top: [26, 20, 14], bottom: [66, 44, 18], mark: (x, y) => (y >= 24 && Math.floor((x + y) / 3) % 2 === 0 ? 16 : y % 8 === 3 ? 6 : 0) },
  liaison: { top: [14, 24, 26], bottom: [26, 62, 60], mark: (x, y) => (x % 8 === 3 || x % 8 === 4 ? (y > 4 ? 9 : 0) : y === 4 ? 9 : 0) },
};

function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 4방향 이웃이 칠해진 빈칸을 검은 외곽선으로 */
function outline(p: Pad): void {
  const marks: number[] = [];
  for (let y = 0; y < SPEAKER_PX; y++) {
    for (let x = 0; x < SPEAKER_PX; x++) {
      if (p.get(x, y) !== null) continue;
      if ([p.get(x - 1, y), p.get(x + 1, y), p.get(x, y - 1), p.get(x, y + 1)].some((v) => v !== null)) marks.push(y * SPEAKER_PX + x);
    }
  }
  for (const i of marks) p.px[i] = OUTLINE;
}

/** 말하는 사람의 초상 RGBA (32×32×4). 배경까지 채워진 불투명 그림이고, 같은 직책은 늘 같은 얼굴이다 */
export function renderSpeaker(id: SpeakerId): Uint8ClampedArray<ArrayBuffer> {
  const p = new Pad();
  DRAW[id](p);
  outline(p);
  const back = BACK[id];
  const out = new Uint8ClampedArray(SPEAKER_PX * SPEAKER_PX * 4);
  for (let y = 0; y < SPEAKER_PX; y++) {
    const k = Math.max(0, (y - 8) / 23);
    for (let x = 0; x < SPEAKER_PX; x++) {
      const c = p.get(x, y);
      const m = back.mark(x, y);
      const v: Rgb = c ? rgb(c) : [back.top[0] + (back.bottom[0] - back.top[0]) * k + m, back.top[1] + (back.bottom[1] - back.top[1]) * k + m, back.top[2] + (back.bottom[2] - back.top[2]) * k + m];
      const o = (y * SPEAKER_PX + x) * 4;
      out[o] = v[0];
      out[o + 1] = v[1];
      out[o + 2] = v[2];
      out[o + 3] = 255;
    }
  }
  return out;
}

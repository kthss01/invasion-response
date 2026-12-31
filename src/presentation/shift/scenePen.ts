// 전술 그림의 공용 붓과 도안 (tacticScenes.ts, sweepScenes.ts). 단색 사각형만 쓴다.

/** 장면 크기 (아트 픽셀). 화면에는 2배로 보인다 */
export const SCENE_W = 104;
export const SCENE_H = 56;
/** 한 번 되풀이하는 시간 (초) */
export const SCENE_LOOP = 2;

/** fillStyle 과 fillRect 만 쓴다 (테스트는 가짜를 넘긴다) */
export type Pen = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>;

export const COLORS: Record<string, string> = {
  b: '#5aa8ff', // 대원 방어구
  d: '#2c5a92',
  s: '#e0b48c',
  g: '#8a99a3', // 총·기계
  k: '#0a0f15',
  w: '#ffffff',
  a: '#a7a3b8', // 외계인
  u: '#6f6a85',
  m: '#e070ff',
  r: '#ff6668',
  l: '#6cf08a',
};

export const SOLDIER = ['..bbbb...', '.bbbbbb..', '.bdwwwb..', '..dsss...', '.bbbb....', '.bbgggggg', '.dbbsg...', '..bbb....', '..b.b....', '.dd.dd...'];
export const FRONT = ['..bbbb..', '.bbbbbb.', '.bwwwwb.', '..ssss..', '.bbbbbb.', 'sbdbbdbs', '..bbbb..', '..b..b..', '.dd..dd.'];
export const LYING = ['.........bb.', 'dd.bbbbbbbbb', '..bbbbbbswbb', 'dd.bbbbbswb.'];
export const ALIEN = ['..aaaa..', '.aaaaaa.', '.amaama.', '.uaaaau.', '..uaau..', '.a.aa.a.', '.u....u.'];
export const DRONE = ['gg....gg', '.g.bb.g.', '..bwwb..', '..bwwb..', '.g.bb.g.', 'gg....gg'];
/** 튼튼한 적 (저격 지원의 표적) */
export const BRUTE = ['...aaaaaa...', '..aaaaaaaa..', '.aammaammaa.', '.aammaammaa.', 'uaaaaaaaaaau', 'uuaaaaaaaauu', '.uuaauuaauu.', '..aa.uu.aa..', '.aa......aa.', '.uu......uu.'];
/** 위에서 본 공격기 (오른쪽으로 난다) */
export const PLANE = ['....gg.......', '.....gg......', 'g....ggg.....', 'gg...gggg....', 'ggggggggggggw', 'gg...gggg....', 'g....ggg.....', '.....gg......', '....gg.......'];
/** 경험치 조각 */
export const SHARD = ['.w.', 'wbw', '.b.'];
/** 강화 장면의 "고르기 전" 쪽에 쓰는 흐린 색 */
export const GHOST = '#56636c';
export const SKULL = ['.wwwww.', 'wwwwwww', 'wkkwkkw', 'wwwkwww', '.wwwww.', '.w.w.w.'];

export function put(p: Pen, rows: readonly string[], x: number, y: number, tint?: string): void {
  const [ox, oy] = [Math.round(x), Math.round(y)];
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '.') continue;
      p.fillStyle = tint ?? COLORS[row[i]];
      p.fillRect(ox + i, oy + j, 1, 1);
    }
  });
}

export function box(p: Pen, color: string, x: number, y: number, w: number, h: number): void {
  p.fillStyle = color;
  p.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 점으로 찍은 타원 고리 */
export function ring(p: Pen, color: string, cx: number, cy: number, rx: number, ry: number, dot = 1, gap = 1): void {
  p.fillStyle = color;
  const n = Math.max(8, Math.round(rx * 5));
  for (let i = 0; i < n; i += gap) {
    const a = (i / n) * Math.PI * 2;
    p.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), dot, dot);
  }
}

/** 폭발: k 0→1 로 커지며 흰색 → 노랑 → 주황 → 연기 */
export function boom(p: Pen, x: number, y: number, r: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const color = k < 0.2 ? '#ffffff' : k < 0.45 ? '#ffe08a' : k < 0.75 ? '#ff9a3a' : '#6a5148';
  const now = r * Math.min(1, 0.45 + k);
  for (let j = -Math.ceil(now); j <= now; j++) {
    const w = Math.sqrt(Math.max(0, now * now - j * j));
    if (k < 0.6) box(p, color, x - w, y + j, w * 2, 1);
    // 사그라들 때는 점무늬로 비워 옅어지게 한다
    else for (let i = -Math.floor(w); i <= w; i++) if ((i + j) % (k < 0.8 ? 2 : 3) === 0) box(p, color, x + i, y + j, 1, 1);
  }
  ring(p, '#ffd0a0', x, y, r * Math.min(1, 0.6 + k), r * Math.min(1, 0.6 + k), 1, 2);
}

export function cross(p: Pen, x: number, y: number, s: number): void {
  box(p, COLORS.k, x - s - 1, y - 2, s * 2 + 3, 5);
  box(p, COLORS.k, x - 2, y - s - 1, 5, s * 2 + 3);
  box(p, COLORS.l, x - s, y - 1, s * 2 + 1, 3);
  box(p, COLORS.l, x - 1, y - s, 3, s * 2 + 1);
}

export function ground(p: Pen): void {
  box(p, '#0d1620', 0, 0, SCENE_W, SCENE_H);
  for (const [x, y, w] of [[6, 47, 14], [30, 51, 22], [66, 48, 9], [82, 52, 16], [14, 12, 8], [74, 9, 18], [48, 6, 6]]) box(p, '#172533', x, y, w, 1);
}

/** 곧은 줄 (점을 이어 찍는다) */
export function line(p: Pen, color: string, x0: number, y0: number, x1: number, y1: number, dot = 1): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) box(p, color, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, dot, dot);
}

/** 강화 장면의 전후 표시: 고르기 전 쪽에는 빈 네모, 고른 뒤 쪽에는 단계만큼의 겹화살 */
export function beforeMark(p: Pen, x: number, y: number): void {
  box(p, GHOST, x, y, 5, 5);
  box(p, '#0d1620', x + 1, y + 1, 3, 3);
}

export function afterMark(p: Pen, x: number, y: number, level: number): void {
  for (let i = 0; i < level; i++) for (let j = 0; j < 3; j++) {
    box(p, COLORS.b, x + i * 4 + j, y + j, 2, 1);
    box(p, COLORS.b, x + i * 4 + j, y + 4 - j, 2, 1);
  }
}

/** 가로로 나눈 두 칸 (위 = 고르기 전, 아래 = 고른 뒤) */
export function lanes(p: Pen, level: number): void {
  for (let x = 0; x < SCENE_W; x += 4) box(p, '#2c4a66', x, SCENE_H / 2, 2, 1);
  beforeMark(p, 2, 2);
  afterMark(p, 2, SCENE_H / 2 + 3, level);
}

/** 세로로 나눈 두 칸 (왼쪽 = 고르기 전, 오른쪽 = 고른 뒤) */
export function halves(p: Pen, level: number): void {
  for (let y = 0; y < SCENE_H; y += 4) box(p, '#2c4a66', SCENE_W / 2, y, 1, 2);
  beforeMark(p, 2, 2);
  afterMark(p, SCENE_W / 2 + 3, 2, level);
}

/** 점무늬로 채운 타원 (연기, 불탄 자리). step 이 클수록 성기다 */
export function blob(p: Pen, color: string, cx: number, cy: number, rx: number, ry: number, step = 2, shift = 0): void {
  p.fillStyle = color;
  for (let j = -Math.floor(ry); j <= ry; j++) {
    const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry))));
    for (let i = -w; i <= w; i++) if ((((i + j * 2 + shift) % step) + step) % step === 0) p.fillRect(Math.round(cx) + i, Math.round(cy) + j, 1, 1);
  }
}

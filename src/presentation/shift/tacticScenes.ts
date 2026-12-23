// 전술 고르기 카드의 그림 (뱀서 전환, docs/design/15-survivor-shift.md 2.1): 글을 읽기 전에 무엇이 바뀌는지 보이도록,
// 그 단계에서 벌어지는 일을 작은 픽셀 장면으로 되풀이해 보여 준다. 몇 기를 뚫는지, 드론이 몇 기인지가 그림의 개수와 같다.
// 자체 제작 도안이다. 단색 사각형만 쓰므로 처음 그릴 때 멈추지 않는다 (docs/architecture/04-performance.md "첫 사용 끊김").

/** 장면 크기 (아트 픽셀). 화면에는 2배로 보인다 */
export const SCENE_W = 104;
export const SCENE_H = 56;
/** 한 번 되풀이하는 시간 (초) */
export const SCENE_LOOP = 2;

/** 그림이 있는 전술. 시뮬레이션의 전술 ID 와 잇는 곳은 tacticArt.ts */
export type SceneId = 'pierce' | 'chain' | 'drone' | 'shockwave' | 'reload' | 'aid';
export const SCENE_IDS: readonly SceneId[] = ['pierce', 'chain', 'drone', 'shockwave', 'reload', 'aid'];

/** fillStyle 과 fillRect 만 쓴다 (테스트는 가짜를 넘긴다) */
export type Pen = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>;

const COLORS: Record<string, string> = {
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

const SOLDIER = ['..bbbb...', '.bbbbbb..', '.bdwwwb..', '..dsss...', '.bbbb....', '.bbgggggg', '.dbbsg...', '..bbb....', '..b.b....', '.dd.dd...'];
const FRONT = ['..bbbb..', '.bbbbbb.', '.bwwwwb.', '..ssss..', '.bbbbbb.', 'sbdbbdbs', '..bbbb..', '..b..b..', '.dd..dd.'];
const LYING = ['.........bb.', 'dd.bbbbbbbbb', '..bbbbbbswbb', 'dd.bbbbbswb.'];
const ALIEN = ['..aaaa..', '.aaaaaa.', '.amaama.', '.uaaaau.', '..uaau..', '.a.aa.a.', '.u....u.'];
const DRONE = ['gg....gg', '.g.bb.g.', '..bwwb..', '..bwwb..', '.g.bb.g.', 'gg....gg'];
const SKULL = ['.wwwww.', 'wwwwwww', 'wkkwkkw', 'wwwkwww', '.wwwww.', '.w.w.w.'];

function put(p: Pen, rows: readonly string[], x: number, y: number, tint?: string): void {
  const [ox, oy] = [Math.round(x), Math.round(y)];
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '.') continue;
      p.fillStyle = tint ?? COLORS[row[i]];
      p.fillRect(ox + i, oy + j, 1, 1);
    }
  });
}

function box(p: Pen, color: string, x: number, y: number, w: number, h: number): void {
  p.fillStyle = color;
  p.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 점으로 찍은 타원 고리 */
function ring(p: Pen, color: string, cx: number, cy: number, rx: number, ry: number, dot = 1, gap = 1): void {
  p.fillStyle = color;
  const n = Math.max(8, Math.round(rx * 5));
  for (let i = 0; i < n; i += gap) {
    const a = (i / n) * Math.PI * 2;
    p.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), dot, dot);
  }
}

/** 폭발: k 0→1 로 커지며 흰색 → 노랑 → 주황 → 연기 */
function boom(p: Pen, x: number, y: number, r: number, k: number): void {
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

function cross(p: Pen, x: number, y: number, s: number): void {
  box(p, COLORS.k, x - s - 1, y - 2, s * 2 + 3, 5);
  box(p, COLORS.k, x - 2, y - s - 1, 5, s * 2 + 3);
  box(p, COLORS.l, x - s, y - 1, s * 2 + 1, 3);
  box(p, COLORS.l, x - 1, y - s, 3, s * 2 + 1);
}

function ground(p: Pen): void {
  box(p, '#0d1620', 0, 0, SCENE_W, SCENE_H);
  for (const [x, y, w] of [[6, 47, 14], [30, 51, 22], [66, 48, 9], [82, 52, 16], [14, 12, 8], [74, 9, 18], [48, 6, 6]]) box(p, '#172533', x, y, w, 1);
}

/** 관통탄: 단계 + 1기를 한 발이 꿰뚫는다. 마지막 적에서 탄이 멈춘다 */
function pierce(p: Pen, level: number, t: number): void {
  const hits = level + 1;
  const at = (i: number): number => 34 + i * 17;
  const stop = hits >= 4 ? SCENE_W + 8 : at(hits - 1) + 4;
  const head = Math.min(stop, 18 + Math.max(0, t - 0.25) * 130);
  const flying = t > 0.25 && t < 1.25;
  for (let i = 0; i < 4; i++) {
    const hit = i < hits && flying && head >= at(i) + 3;
    const fresh = hit && head < at(i) + 26;
    put(p, ALIEN, at(i) + (hit ? 1 : 0), 24, fresh ? '#ffffff' : undefined);
    if (hit) {
      box(p, '#ff9a3a', at(i) + 3, 27, 3, 2);
      for (const [dx, dy] of [[9, -2], [11, 0], [9, 3]]) box(p, '#ffe08a', at(i) + dx, 27 + dy, 1, 1);
    }
  }
  put(p, SOLDIER, 6, 22);
  if (flying) {
    box(p, '#7a5a2a', 16, 27, head - 16, 1);
    box(p, '#ffd27a', Math.max(16, head - 30), 27, Math.min(30, head - 16), 2);
    box(p, '#ffffff', head - 7, 27, 8, 2);
  }
  if (t > 0.22 && t < 0.34) box(p, '#ffffff', 15, 26, 4, 4);
}

/** 연쇄 폭발: 쓰러진 적이 터져 옆의 적을 휘말리게 한다. 2단계는 넓게, 3단계는 두 곳에서 */
function chain(p: Pen, level: number, t: number): void {
  const r = level >= 2 ? 19 : 12;
  const blasts: [number, number, number][] = level >= 3 ? [[34, 28, 0.4], [72, 28, 0.75]] : [[52, 28, 0.4]];
  const aliens: [number, number][] = [[52, 28], [34, 28], [72, 28], [42, 18], [62, 38], [62, 17], [40, 40], [22, 20], [86, 38], [16, 40], [90, 16]];
  for (const [x, y] of aliens) {
    let gone = false;
    let flash = false;
    for (const [bx, by, at] of blasts) {
      if (Math.hypot(x - bx, y - by) > r + 3) continue;
      if (t > at + 0.12) gone = true;
      else if (t > at - 0.1) flash = true;
    }
    if (!gone) put(p, ALIEN, x - 4, y - 3, flash ? '#ffffff' : undefined);
  }
  for (const [x, y, at] of blasts) boom(p, x, y, r, (t - at) / 0.75);
}

/** 호위 드론: 단계만큼의 드론이 분대를 돌며 길목의 적을 들이받는다 */
function drone(p: Pen, level: number, t: number): void {
  const [cx, cy] = [SCENE_W / 2, SCENE_H / 2];
  const at = (a: number, k = 1): [number, number] => [cx + Math.cos(a) * 32 * k, cy + Math.sin(a) * 18 * k];
  ring(p, '#2c4a66', cx, cy, 32, 18, 1, 3);
  put(p, FRONT, cx - 9, cy - 5);
  put(p, FRONT, cx + 1, cy - 3);
  // 드론 간격만큼만 돌면 되풀이가 끊기지 않는다. 드론이 하나면 한 바퀴
  const turn = (t / SCENE_LOOP) * (Math.PI * 2);
  const drones = Array.from({ length: level }, (_, i) => (i / level) * Math.PI * 2 + turn);
  for (const a of [0.35, 1.9, 3.3, 5.1]) {
    const near = drones.some((d) => Math.cos(d - a) > 0.93);
    const [x, y] = at(a, near ? 1.32 : 1.12);
    put(p, ALIEN, x - 4, y - 3, near ? '#ffffff' : undefined);
    if (near) for (const [dx, dy] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) box(p, '#7fd4ff', x + dx, y + dy, 2, 1);
  }
  for (const a of drones) {
    for (let k = 1; k <= 5; k++) {
      const [x, y] = at(a - k * 0.09);
      box(p, k < 3 ? '#5aa8ff' : '#2c5a92', x, y, 2, 1);
    }
    const [x, y] = at(a);
    put(p, DRONE, x - 4, y - 3);
  }
}

/** 충격파: 고리가 퍼지며 적을 밀어낸다. 2단계는 넓게, 3단계는 잠깐 멈춘다 */
function shockwave(p: Pen, level: number, t: number): void {
  const [cx, cy] = [SCENE_W / 2, SCENE_H / 2];
  const reach = level >= 2 ? 44 : 30;
  const k = Math.max(0, Math.min(1, (t - 0.4) / 0.55));
  const back = t > 1.55 ? (t - 1.55) / 0.45 : 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const from = 17;
    const to = level >= 2 ? 38 : 27;
    const d = from + (to - from) * Math.max(0, k * 1.2 - 0.2) * (1 - back);
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d * 0.58;
    put(p, ALIEN, x - 4, y - 3);
    if (level >= 3 && k > 0.7 && back === 0) {
      const s = Math.floor(t * 8 + i) % 2;
      box(p, '#ffffff', x - 4 + s, y - 6, 2, 1);
      box(p, '#8fe3d0', x + 1 + s, y - 7, 2, 1);
    }
  }
  put(p, FRONT, cx - 4, cy - 5);
  if (k > 0 && k < 1) {
    ring(p, '#ffffff', cx, cy, 6 + (reach - 6) * k, (6 + (reach - 6) * k) * 0.58, 2);
    ring(p, '#5aa8ff', cx, cy, 2 + (reach - 6) * k, (2 + (reach - 6) * k) * 0.58, 1);
  }
}

/** 급속 장전: 탄창이 빠르게 찬다. 2단계는 처치한 적에서 탄이 오고, 3단계는 장전 뒤 몰아 쏜다 */
function reload(p: Pen, level: number, t: number): void {
  const [x, y] = [level >= 2 ? 48 : 44, 8];
  box(p, '#8a99a3', x, y, 16, 40);
  box(p, '#0d1620', x + 2, y + 2, 12, 36);
  const n = Math.min(8, Math.floor(Math.max(0, t - 0.2) * 11));
  for (let i = 0; i < n; i++) {
    const by = y + 34 - i * 4;
    box(p, i === n - 1 && n < 8 ? '#ffffff' : '#ffb84a', x + 3, by, 7, 3);
    box(p, '#d97f2e', x + 10, by, 3, 3);
  }
  // 위로 차오르는 두 겹 화살
  const lift = Math.floor(t * 8) % 3;
  for (const dy of [0, 7]) for (let i = 0; i < 4; i++) {
    box(p, '#e4e9e9', x + 21 + i, y + 24 + dy - i - lift, 2, 2);
    box(p, '#e4e9e9', x + 28 - i, y + 24 + dy - i - lift, 2, 2);
  }
  if (level >= 2) {
    put(p, SKULL, 12, 20);
    const k = (t * 1.6) % 1;
    for (const o of [0, 0.5]) box(p, '#ffb84a', 22 + ((k + o) % 1) * 22, 23, 4, 2);
  }
  if (level >= 3 && t > 1) for (let i = 0; i < 4; i++) {
    const fx = 82 + ((t * 90 + i * 9) % 24);
    box(p, '#ffffff', fx, 14 + i * 9, 7, 1);
    box(p, '#ffd27a', fx - 6, 14 + i * 9, 6, 1);
  }
}

/** 전장 응급: 레벨이 오르면 분대가 회복한다. 3단계는 쓰러진 대원의 출혈 고리가 느려진다 */
function aid(p: Pen, level: number, t: number): void {
  const xs = level >= 3 ? [16, 34] : [28, 48, 68];
  const heal = Math.max(0, Math.min(1, (t - 0.35) / 0.8));
  const full = level >= 2 ? 1 : 0.7;
  for (const x of xs) {
    put(p, FRONT, x, 26);
    box(p, COLORS.k, x - 2, 38, 12, 4);
    box(p, COLORS.r, x - 1, 39, 3, 2);
    box(p, COLORS.l, x - 1, 39, 3 + 7 * full * heal, 2);
    if (heal > 0 && heal < 1) {
      cross(p, x + 4, 20 - heal * 8, level >= 2 ? 4 : 3);
      if (level >= 2) cross(p, x + 10, 27 - heal * 12, 2);
    }
  }
  if (level < 3) return;
  put(p, LYING, 68, 30);
  ring(p, '#5a2430', 74, 32, 17, 14, 2, 3);
  // 출혈 고리가 멈칫거리며 천천히 준다
  p.fillStyle = COLORS.r;
  const left = 30 - Math.floor(t * 2);
  for (let i = 0; i < left; i++) {
    const a = -Math.PI / 2 + (i / 40) * Math.PI * 2;
    p.fillRect(Math.round(74 + Math.cos(a) * 17), Math.round(32 + Math.sin(a) * 14), 2, 2);
  }
  box(p, COLORS.l, 71, 9, 2, 6);
  box(p, COLORS.l, 76, 9, 2, 6);
}

const SCENES: Record<SceneId, (p: Pen, level: number, t: number) => void> = { pierce, chain, drone, shockwave, reload, aid };

/** 장면 한 장. level 1~3, time 은 흐르는 시간(초) */
export function drawTacticScene(p: Pen, id: SceneId, level: number, time: number): void {
  ground(p);
  SCENES[id](p, Math.max(1, Math.min(3, level)), ((time % SCENE_LOOP) + SCENE_LOOP) % SCENE_LOOP);
}

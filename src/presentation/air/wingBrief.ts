// 처음 편대로 나갈 때 한 번 보이는 편대 명령 안내 (19 문서 8절). 시간이 멈춘 채 뜨고, 확인하면 교전이 시작된다.
// 명령마다 작은 그림 한 장: 위가 앞이다. 모선은 위, 편대장은 아래 가운데, 동료와 작은 비행체가 그 사이에 선다.
// 그림은 두 장을 번갈아 보여 움직임을 내고, 움직임을 줄인 설정에서는 첫 장만 보인다 (첫 장만으로도 뜻이 통한다).
import './wingBrief.css';
import { WING_ORDERS, type WingOrder } from '../../content/aircraft';
import { SLOT_COLORS } from './airWingHud';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ─── 픽셀 그림 ───

const W = 84;
const H = 52;
const INK = '#05080a';
const SHOT = '#ffe08a';
const HOSTILE = '#ff5d6c';
const HULL = '#8f7bd8';
const HULL_DARK = '#55459a';
const SHIELD = '#7fd4ff';

type Ctx = CanvasRenderingContext2D;

/** 위를 보는 우리 기체 (7×8). o = 테두리, # = 몸, + = 조종석 */
const CRAFT = ['...#...', '..#+#..', '..#+#..', '.#####.', '#######', '##.#.##', '...#...', '..#.#..'];
/** 작은 비행체 (7×7) */
const SMALL = ['..###..', '.#####.', '##.#.##', '#######', '.#.#.#.', '.#...#.', '.......'];

function sprite(g: Ctx, rows: readonly string[], cx: number, cy: number, body: string, eye: string): void {
  const x0 = cx - Math.floor(rows[0].length / 2);
  const y0 = cy - Math.floor(rows.length / 2);
  // 어두운 테두리를 먼저 깔아 바탕과 떨어뜨린다
  g.fillStyle = INK;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] !== '.') g.fillRect(x0 + x - 1, y0 + y - 1, 3, 3);
  });
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue;
      g.fillStyle = row[x] === '+' ? eye : body;
      g.fillRect(x0 + x, y0 + y, 1, 1);
    }
  });
}

/** 모선: 납작한 원반과 가운데 불빛 */
function mothership(g: Ctx, cx: number, cy: number, frame: number): void {
  const half = [6, 10, 13, 14, 14, 13, 10, 6];
  g.fillStyle = INK;
  half.forEach((w, i) => g.fillRect(cx - w - 1, cy - 4 + i - 1, w * 2 + 3, 3));
  half.forEach((w, i) => {
    g.fillStyle = i < 3 ? HULL : HULL_DARK;
    g.fillRect(cx - w, cy - 4 + i, w * 2 + 1, 1);
  });
  g.fillStyle = '#d9d0ff';
  g.fillRect(cx - 3, cy - 4, 7, 2);
  // 둘레의 불빛이 번갈아 켜진다
  for (let k = -2; k <= 2; k++) {
    g.fillStyle = (k + frame) % 2 === 0 ? HOSTILE : '#7a2a3a';
    g.fillRect(cx + k * 5, cy + 1, 1, 1);
  }
}

/** 점선. 장마다 한 칸씩 밀어 날아가는 것처럼 보인다 */
function dots(g: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, frame: number, gap = 3): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  g.fillStyle = color;
  for (let i = 0; i <= n; i++) {
    if ((i + frame * 2) % gap === 0) continue;
    if ((i + frame * 2) % gap === gap - 1 && gap > 3) continue;
    g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
  }
}

/** 맞은 자리의 번쩍임 */
function burst(g: Ctx, x: number, y: number, big: boolean): void {
  g.fillStyle = '#ffffff';
  g.fillRect(x - 1, y - 1, 3, 3);
  g.fillStyle = SHOT;
  const r = big ? 4 : 3;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) g.fillRect(x + dx * r, y + dy * r, 1, 1);
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) g.fillRect(x + dx * (r - 1), y + dy * (r - 1), 1, 1);
}

/** 한 줄짜리 화살촉 (가는 쪽을 가리킨다) */
function head(g: Ctx, x: number, y: number, dx: number, dy: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x, y, 1, 1);
  g.fillRect(x - dx, y - dy - 1, 1, 1);
  g.fillRect(x - dx, y - dy + 1, 1, 1);
  g.fillRect(x - dx - 1, y - dy, 1, 1);
  g.fillRect(x - dx + 1, y - dy, 1, 1);
}

function sky(g: Ctx): void {
  g.fillStyle = '#0d151c';
  g.fillRect(0, 0, W, H);
  // 옅은 구름 줄무늬
  g.fillStyle = '#131e27';
  for (const [x, y, w] of [[4, 6, 18], [58, 14, 22], [10, 30, 14], [50, 40, 26], [0, 46, 12]] as const) g.fillRect(x, y, w, 2);
}

const LEAD: readonly [number, number] = [42, 45];
const BOSS: readonly [number, number] = [42, 7];
const SMALLS: readonly (readonly [number, number])[] = [[9, 21], [75, 21]];

function draw(order: WingOrder, frame: number): HTMLCanvasElement {
  const c = el('canvas', `wb-frame wb-frame-${frame}`);
  c.width = W;
  c.height = H;
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (!g) return c;
  sky(g);
  const nudge = frame; // 둘째 장에서 동료가 한 칸 나아간다
  let mates: [number, number][];
  if (order === 'focus') {
    mates = [[27, 30 - nudge], [57, 30 - nudge]];
    for (const [x, y] of mates) dots(g, x, y - 5, x < 42 ? 35 : 49, 13, SHOT, frame);
    // 작은 비행체는 아무도 막지 않아 편대장에게 쏜다
    for (const [x, y] of SMALLS) dots(g, x < 42 ? x + 5 : x - 5, y + 3, x < 42 ? 36 : 48, 42, HOSTILE, frame, 4);
  } else if (order === 'escort') {
    mates = [[20 - nudge, 33 - nudge], [64 + nudge, 33 - nudge]];
    // 편대장 곁을 떠나 멀리 나간 길
    dots(g, 36, 43, 25, 37, '#4a6072', 0, 2);
    dots(g, 48, 43, 59, 37, '#4a6072', 0, 2);
    mates.forEach(([x, y], i) => dots(g, x, y - 5, SMALLS[i][0] + (i === 0 ? 3 : -3), SMALLS[i][1] + 4, SHOT, frame));
  } else {
    mates = [[32, 36], [52, 36]];
    // 모선의 미사일이 동료 앞의 막에서 터진다
    dots(g, 38, 13, 34, 25 + nudge, HOSTILE, frame, 4);
    dots(g, 46, 13, 50, 25 + nudge, HOSTILE, frame, 4);
    g.fillStyle = SHIELD;
    for (let x = -18; x <= 18; x++) {
      const y = 28 + Math.round((x * x) / 60);
      if (frame === 1 && x % 4 === 0) continue;
      g.fillRect(42 + x, y, 1, 1);
      if (Math.abs(x) % 3 === 0) g.fillRect(42 + x, y + 1, 1, 1);
    }
  }
  mothership(g, BOSS[0], BOSS[1], frame);
  for (const [x, y] of SMALLS) sprite(g, SMALL, x, y, HOSTILE, '#ffd0d4');
  mates.forEach(([x, y], i) => sprite(g, CRAFT, x, y, SLOT_COLORS[i + 1], '#ffffff'));
  sprite(g, CRAFT, LEAD[0], LEAD[1], SLOT_COLORS[0], '#ffffff');
  // 편대장 표시: 아래의 밑줄 두 칸
  g.fillStyle = SLOT_COLORS[0];
  g.fillRect(LEAD[0] - 4, H - 2, 9, 1);
  if (frame === 0) {
    if (order === 'focus') {
      burst(g, 35, 11, true);
      burst(g, 49, 11, true);
    } else if (order === 'escort') {
      burst(g, SMALLS[0][0] + 2, SMALLS[0][1] + 2, false);
      burst(g, SMALLS[1][0] - 2, SMALLS[1][1] + 2, false);
    } else {
      burst(g, 34, 27, false);
      burst(g, 50, 27, false);
    }
  }
  if (order === 'escort') {
    head(g, 24, 36, -1, -1, '#8aa2b6');
    head(g, 60, 36, 1, -1, '#8aa2b6');
  }
  return c;
}

/** 범례에 쓰는 낱개 그림 */
function chip(kind: 'lead' | 'mate' | 'boss' | 'small'): HTMLCanvasElement {
  const c = el('canvas', 'wb-chip');
  const w = kind === 'boss' ? 33 : kind === 'mate' ? 19 : 11;
  c.width = w;
  c.height = 12;
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (!g) return c;
  if (kind === 'boss') mothership(g, 16, 6, 0);
  else if (kind === 'small') sprite(g, SMALL, 5, 6, HOSTILE, '#ffd0d4');
  else if (kind === 'lead') sprite(g, CRAFT, 5, 6, SLOT_COLORS[0], '#ffffff');
  else {
    sprite(g, CRAFT, 5, 6, SLOT_COLORS[1], '#ffffff');
    sprite(g, CRAFT, 14, 6, SLOT_COLORS[2], '#ffffff');
  }
  return c;
}

/** 명령마다 얻는 것과 내주는 것 (한 줄씩) */
const ORDER_TEXT: Record<WingOrder, { gain: string; cost: string; pic: string }> = {
  focus: { gain: '모선에 큰 피해를 준다', cost: '작은 비행체는 못 막는다', pic: '동료 둘이 모선을 쏘고, 작은 비행체는 편대장을 쏜다' },
  escort: { gain: '멀리 나가 작은 비행체를 잡는다', cost: '모선 피해는 작다', pic: '동료 둘이 양옆으로 나가 작은 비행체를 쏜다' },
  guard: { gain: '편대장 앞에서 피해와 미사일을 막는다', cost: '화력이 준다', pic: '동료 둘이 편대장 앞에 모여 모선의 미사일을 막는다' },
};

/** wing = 동료들의 호출 부호, order = 지금 걸려 있는 명령 */
export function wingBriefPanel(wing: readonly string[], order: WingOrder, start: () => void): HTMLElement {
  const panel = el('div', 'air-panel air-wing-brief');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', '편대 명령 안내');
  const keys = el('h2', 'wb-title');
  keys.append('숫자 키 ', el('kbd', undefined, '1'), el('kbd', undefined, '2'), el('kbd', undefined, '3'), ' 으로 동료에게 명령한다');
  panel.append(el('div', 'air-kicker', '첫 편대 출격'), keys, el('p', 'air-desc', `${wing.join(', ')}와 함께 난다. 동료는 스스로 쏘고 피한다. 명령은 싸우는 중에 언제든 바꾼다.`));

  const legend = el('ul', 'wb-legend');
  for (const [kind, name] of [['lead', '나 (편대장)'], ['mate', '동료'], ['boss', '모선'], ['small', '작은 비행체']] as const) {
    const li = el('li');
    li.append(chip(kind), name);
    legend.append(li);
  }
  panel.append(legend);

  const list = el('ol', 'wing-orders');
  for (const id of Object.keys(WING_ORDERS) as WingOrder[]) {
    const o = WING_ORDERS[id];
    const t = ORDER_TEXT[id];
    const li = el('li', `wb-order${id === order ? ' is-now' : ''}`);
    li.dataset.order = id;
    const pic = el('div', 'wb-pic');
    pic.setAttribute('role', 'img');
    pic.setAttribute('aria-label', t.pic);
    pic.append(draw(id, 0), draw(id, 1));
    const name = el('div', 'wb-name');
    name.append(el('kbd', undefined, String(o.key)), el('strong', undefined, o.name));
    if (id === order) name.append(el('em', undefined, '처음 명령'));
    const body = el('div', 'wb-body');
    const gain = el('span', 'wb-gain');
    gain.append(el('b', undefined, '+'), t.gain);
    const cost = el('span', 'wb-cost');
    cost.append(el('b', undefined, '−'), t.cost);
    body.append(name, gain, cost);
    li.append(pic, body);
    list.append(li);
  }
  const go = el('button', 'air-btn air-primary wb-go', '교전 시작 (Enter)');
  go.type = 'button';
  go.addEventListener('click', start);
  panel.append(list, go);
  return panel;
}

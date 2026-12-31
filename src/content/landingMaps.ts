// 불시착한 비행체의 맵 (19 문서 12절, 결정 120): 숲과 흙둑에 둘러싸인 마당과 그 가운데의 온전한 선체를 한 맵에 둔다.
// 짓는 순서: 등급별 방과 통로 → 바닥을 감싼 선체(등급 윤곽을 더한다) → 뒤쪽 출입구 → 선체를 두른 마당 → 숲 가장자리.
// 비행체의 코는 오른쪽(+u)이고 분대는 뒤쪽 출입구가 보이는 왼쪽 마당에서 시작한다. 시드에 따라 위아래가 뒤집히고 기계 자리가 달라진다.
// 좌표 (u, v)는 비행체 가운데를 원점으로 하는 칸 단위다. 배치와 크기는 모두 [잠정].
import { Rng } from '../core/rng';
import { FLOOR, HULL, InteriorBuilder, YARD, type InteriorLayout, type InteriorProp } from '../interior/layout';
import type { UfoClass } from '../squad/contract';

/** 왼쪽 위 칸과 너비·높이 */
type Box = readonly [u: number, v: number, w: number, h: number];
/** 방에 놓는 기계. 있으면 두 개를 마주 보는 모서리에 놓는다 */
type Fit = Extract<InteriorProp['kind'], 'tank' | 'cargo' | 'gun' | 'pod'>;

interface Plan {
  entry: Box;
  bridge: Box;
  /** 잠긴 조종실 격문 */
  bulkhead: Box;
  halls: readonly Box[];
  rooms: readonly { id: string; box: Box; fit?: Fit; reactor?: boolean }[];
  /** 제어반이 있는 방 (난이도와 시드에 관계없이 같은 방) */
  consoles: readonly string[];
  /** 방 밖으로 더 나가는 선체 윤곽: 날개, 뿔, 충각. 겉모습이면서 막는 벽이다 */
  outline: (u: number, v: number) => boolean;
}

const near = (u: number, v: number, cu: number, cv: number, r: number): boolean => Math.hypot(u - cu, v - cv) < r;

const SCOUT_LARGE: Omit<Plan, 'outline'> = {
  entry: [-20, -6, 12, 12],
  bridge: [10, -8, 16, 16],
  bulkhead: [8, -3, 2, 6],
  halls: [[-8, -3, 2, 6], [-15, -10, 6, 4], [-1, -10, 6, 2], [-15, 6, 6, 4], [-1, 8, 6, 2]],
  rooms: [
    { id: 'junction', box: [-6, -8, 14, 16] },
    { id: 'reactor', box: [-16, -24, 22, 14], reactor: true },
    { id: 'lab', box: [-16, 10, 22, 14], fit: 'tank' },
  ],
  consoles: ['reactor', 'lab'],
};

const WARSHIP: Omit<Plan, 'outline'> = {
  entry: [-30, -7, 12, 14],
  bridge: [6, -11, 22, 22],
  bulkhead: [4, -3, 2, 6],
  halls: [[-18, -3, 2, 6], [-14, -14, 6, 4], [-2, -14, 6, 4], [-14, 10, 6, 5], [-2, 10, 6, 5]],
  rooms: [
    { id: 'hangar', box: [-16, -10, 20, 20], fit: 'pod' },
    { id: 'gunnery', box: [-18, -34, 24, 20], fit: 'gun' },
    { id: 'reactor', box: [-18, 15, 24, 20], reactor: true },
  ],
  consoles: ['gunnery', 'reactor'],
};

const PLANS: Readonly<Record<UfoClass, Plan>> = {
  /** 소형 정찰선: 뒤를 감싼 둥근 낫과 뾰족한 코. 방 셋이 한 줄로 이어진다 */
  scoutSmall: {
    entry: [-19, -6, 12, 12],
    bridge: [15, -7, 13, 14],
    bulkhead: [13, -3, 2, 6],
    halls: [[-7, -3, 2, 6]],
    rooms: [{ id: 'reactor', box: [-5, -9, 18, 18], reactor: true }],
    consoles: ['reactor'],
    outline: (u, v) => (near(u, v, -1, 0, 20) && u < 6) || (near(u, v, 2, 0, 21) && !near(u, v, 8, 0, 16) && u < 15) || (u > 0 && Math.abs(v) < (38 - u) * 0.45),
  },
  /** 대형 정찰선: 앞뒤로 벌린 날개 두 쌍 */
  scoutLarge: {
    ...SCOUT_LARGE,
    outline: (u, v) => {
      const a = Math.abs(v);
      return (a < 32 && a > 6 && Math.abs(u + 10 + (a - 14) * 0.5) < 9 - a * 0.14) || (a < 30 && a > 6 && Math.abs(u - 2 - (a - 10) * 0.6) < 7 - a * 0.12) || (u > 0 && a < (36 - u) * 0.4);
    },
  },
  /** 위성 사냥선: 앞으로 길게 뻗은 두 갈래 바늘 */
  hunter: {
    ...SCOUT_LARGE,
    outline: (u, v) => {
      const a = Math.abs(v);
      return (u > 0 && u < 42 && Math.abs(a - 11) < (44 - u) * 0.12) || (a > 8 && a < 33 && Math.abs(u + 12 + (a - 20) * 0.7) < 4);
    },
  },
  /** 포획선: 고리 모양 복도 한가운데 조종실, 바깥으로 튀어나온 방 셋 */
  abductor: {
    entry: [-30, -6, 12, 12],
    bridge: [-7, -7, 14, 14],
    bulkhead: [7, -3, 3, 6],
    halls: [[-16, -16, 32, 6], [-16, 10, 32, 6], [-16, -16, 6, 32], [10, -16, 6, 32], [-18, -3, 2, 6], [-8, -18, 6, 2], [2, -18, 6, 2], [-8, 16, 6, 2], [2, 16, 6, 2], [16, -3, 2, 6]],
    rooms: [
      { id: 'lab-a', box: [-8, -32, 16, 14], fit: 'tank' },
      { id: 'lab-b', box: [-8, 18, 16, 14], fit: 'tank' },
      { id: 'reactor', box: [18, -7, 14, 14], reactor: true },
    ],
    consoles: ['lab-a', 'lab-b'],
    outline: (u, v) => near(u, v, 0, 0, 27),
  },
  /** 수송선: 긴 등뼈 통로 양옆의 화물칸, 맨 앞 조종실 */
  transport: {
    entry: [-40, -7, 12, 14],
    bridge: [22, -9, 16, 18],
    bulkhead: [20, -4, 2, 8],
    halls: [[-28, -4, 48, 8], [-20, -7, 6, 3], [4, -7, 6, 3], [-20, 4, 6, 3], [4, 4, 6, 3], [-8, -17, 6, 6], [-8, 11, 6, 6]],
    rooms: [
      { id: 'hold-a', box: [-26, -21, 18, 14], fit: 'cargo' },
      { id: 'hold-b', box: [-2, -21, 18, 14], fit: 'cargo' },
      { id: 'hold-c', box: [-26, 7, 18, 14], fit: 'cargo' },
      { id: 'hold-d', box: [-2, 7, 18, 14], fit: 'cargo' },
    ],
    consoles: ['hold-b', 'hold-c'],
    outline: (u, v) => [-34, -17, -5, 7, 19].some((k) => near(u, Math.abs(v), k, k === -34 || k === 19 ? 12 : 21, 7)) || (Math.abs(v) < 12 && u > -44 && u < 42 - Math.abs(v) * 0.6),
  },
  /** 전투함: 도끼날처럼 앞으로 휜 두 날개와 충각 */
  warship: {
    ...WARSHIP,
    outline: (u, v) => {
      const a = Math.abs(v);
      return (a > 12 && a < 41 && u > -24 + (a - 12) * 0.12 && u < 8 + (a > 30 ? (a - 30) * 1.4 : 0)) || (u > 0 && a < (44 - u) * 0.24) || (Math.abs(a - 14) < (40 - u) * 0.14 && u > 0 && u < 38);
    },
  },
  /** 지휘함: 톱니처럼 갈라진 둥근 갑판과 사방으로 뻗은 첨탑 */
  command: {
    ...WARSHIP,
    outline: (u, v) => {
      const r = Math.hypot(u + 4, v);
      const t = Math.atan2(v, u + 4);
      const spire = [0, 0.9, -0.9, 1.6, -1.6, 2.5, -2.5].some((k) => Math.abs(Math.atan2(Math.sin(t - k), Math.cos(t - k))) * r < (47 - r) * 0.3);
      return r < 36 + (Math.cos(t * 12) > 0 ? 3 : 0) || (spire && r < 47);
    },
  },
};

const MARGIN = 3;
/** 선체를 두른 마당의 폭 */
const YARD_W = 9;
/** 바닥에서 선체 바깥까지: 벽 한 칸과 선체 구조 한 칸 */
const SHELL = 2;
/** 바깥 적이 나오는 숲 가장자리의 수 */
const EDGES = 12;
const SALT = 0x2f6b1d9;

/** 앞에서 센 제어반의 구역과, 그 방 환기구의 이름 (작전 정의 content/landingMission.ts 가 쓴다) */
export const consoleZone = (i: number): string => `console-${i}`;
export const consoleVents = (i: number): string[] => ['a', 'b', 'c', 'd'].map((k) => `vent-${i}${k}`);
export const landingConsoles = (ufoClass: UfoClass): number => PLANS[ufoClass].consoles.length;

export function landingMap(ufoClass: UfoClass, seed: number): InteriorLayout {
  const rng = new Rng((seed ^ SALT) >>> 0);
  const plan = PLANS[ufoClass];
  const flip = rng.next() < 0.5;
  const box = ([u, v, w, h]: Box): Box => (flip ? [u, -v - h, w, h] : [u, v, w, h]);
  const entry = box(plan.entry);
  const hatchU = entry[0] - SHELL;
  const hatchV = entry[1] + (entry[3] - 6) / 2;
  const hatch: Box = [hatchU, hatchV, SHELL, 6];
  const midV = hatchV + 3;
  const floors = [entry, box(plan.bridge), box(plan.bulkhead), ...plan.halls.map(box), ...plan.rooms.map((r) => box(r.box))];

  // 좌표 범위를 넉넉히 잡고 칸마다 종류를 정한다: 0 밖, 1 바닥, 2 선체, 3 마당
  const U0 = hatchU - 34;
  const V0 = -58;
  const W = 116;
  const H = 116;
  const at = (u: number, v: number): number => (v - V0) * W + (u - U0);
  const cell = new Uint8Array(W * H);
  const paint = ([u, v, w, h]: Box, k: number, grow = 0): void => {
    for (let y = v - grow; y < v + h + grow; y++) for (let x = u - grow; x < u + w + grow; x++) cell[at(x, y)] = k;
  };
  for (const f of floors) paint(f, 2, SHELL);
  for (let v = V0; v < V0 + H; v++) for (let u = U0; u < U0 + W; u++) if (plan.outline(u + 0.5, (flip ? -1 : 1) * (v + 0.5))) cell[at(u, v)] = 2;
  for (const f of floors) paint(f, 1);
  // 출입구 앞은 선체 윤곽이 있어도 마당까지 뚫는다. 양옆 선체보다 조금 넓은 경사로가 된다
  for (let v = hatchV - 1; v < hatchV + 7; v++) for (let u = U0; u < hatchU; u++) if (cell[at(u, v)] === 2) cell[at(u, v)] = 3;

  // 마당: 선체에서 YARD_W 칸 안. 가장자리는 들쭉날쭉하다. 출입구 앞은 미끄러져 온 자국이라 길게 트여 있다
  const dist = distances(cell, W, H);
  const wob = Array.from({ length: 24 }, () => rng.range(-2, 2));
  const wobble = (t: number): number => {
    const k = ((t / (Math.PI * 2)) * wob.length + wob.length * 2) % wob.length;
    const i = Math.floor(k);
    return wob[i] + (wob[(i + 1) % wob.length] - wob[i]) * (k - i);
  };
  for (let v = V0 + 1; v < V0 + H - 1; v++) {
    for (let u = U0 + 1; u < U0 + W - 1; u++) {
      if (cell[at(u, v)] !== 0) continue;
      const w = wobble(Math.atan2(v, u));
      const lane = Math.hypot((u - (hatchU - 11)) / (15 + w * 0.5), (v - midV) / (11 + w * 0.5)) < 1;
      if (dist[at(u, v)] <= YARD_W + w || lane) cell[at(u, v)] = 3;
    }
  }
  // 분대가 닿지 못하는 마당(선체 틈에 갇힌 곳)은 선체로 메운다
  const start = { u: hatchU - 13, v: midV };
  const seen = flood(cell, W, H, at(start.u, start.v));
  for (let i = 0; i < cell.length; i++) if (cell[i] === 3 && !seen[i]) cell[i] = 2;

  // 쓴 범위만 잘라 맵으로 옮긴다
  let [u0, v0, u1, v1] = [1e9, 1e9, -1e9, -1e9];
  for (let v = V0; v < V0 + H; v++) for (let u = U0; u < U0 + W; u++) if (cell[at(u, v)] !== 0) [u0, v0, u1, v1] = [Math.min(u0, u), Math.min(v0, v), Math.max(u1, u), Math.max(v1, v)];
  const b = new InteriorBuilder(u1 - u0 + 1 + MARGIN * 2, v1 - v0 + 1 + MARGIN * 2);
  const cx = (u: number): number => u - u0 + MARGIN;
  const cy = (v: number): number => v - v0 + MARGIN;
  for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
    const k = cell[at(u, v)];
    if (k !== 0) b.fill({ cx: cx(u), cy: cy(v), w: 1, h: 1 }, k === 1 ? FLOOR : k === 2 ? HULL : YARD);
  }

  const zone = (id: string, r: Box) => b.room(id, cx(r[0]), cy(r[1]), r[2], r[3]);
  const mark = (id: string, u: number, v: number) => b.zones.push({ id, cx: cx(u), cy: cy(v), w: 1, h: 1 });
  zone('entry', entry);
  zone('bridge', box(plan.bridge));
  b.door({ id: 'hatch', cx: cx(hatch[0]), cy: cy(hatch[1]), w: hatch[2], h: hatch[3], open: false });
  const bulk = box(plan.bulkhead);
  b.door({ id: 'bulkhead', cx: cx(bulk[0]), cy: cy(bulk[1]), w: bulk[2], h: bulk[3], open: false });
  mark('hatch-panel', hatchU - 3, midV);

  // 방: 기계 둘을 마주 보는 모서리에, 제어반은 남은 모서리에 둔다
  const machine = (kind: InteriorProp['kind'], u: number, v: number, w: number, h: number): void => {
    b.block(cx(u), cy(v), w, h);
    b.prop(kind, cx(u), cy(v), w, h);
  };
  for (const r of plan.rooms) {
    const [u, v, w, h] = box(r.box);
    zone(r.id, [u, v, w, h]);
    const corner = (k: number): [number, number] => [u + Math.round(w * (k & 1 ? 0.7 : 0.3)), v + Math.round(h * (k & 2 ? 0.68 : 0.32))];
    const turn = rng.next() < 0.5 ? 0 : 1; // 어느 대각선을 쓰는가
    if (r.reactor) machine('reactor', u + w / 2 - 2, v + h / 2 - 2, 4, 4);
    else if (r.fit) for (const k of turn ? [1, 2] : [0, 3]) {
      const [x, y] = corner(k);
      const [mw, mh] = r.fit === 'cargo' ? (rng.next() < 0.5 ? [3, 2] : [2, 3]) : r.fit === 'gun' ? [4, 2] : [2, 2];
      machine(r.fit, x - (mw >> 1), y - (mh >> 1), mw, mh);
    }
    const i = plan.consoles.indexOf(r.id);
    if (i >= 0) {
      const [x, y] = corner(turn ? 3 : 1); // 앞쪽(코 쪽) 모서리
      mark(consoleZone(i), x, y);
    }
    const vents = i >= 0 ? consoleVents(i) : ['a', 'b', 'c', 'd'].map((k) => `${r.id}-${k}`);
    vents.forEach((id, k) => b.spawn(id, cx(k & 1 ? u + w - 2 : u + 1), cy(k & 2 ? v + h - 2 : v + 1)));
  }
  // 조종실: 지휘석은 코 쪽 안, 양옆에 조종간
  const [bu, bv, bw, bh] = box(plan.bridge);
  mark('command-seat', bu + bw - 5, bv + (bh >> 1));
  b.prop('seat', cx(bu + bw - 3), cy(bv + (bh >> 1) - 1), 2, 2);
  for (const v of [bv + 3, bv + bh - 5]) machine('helm', bu + Math.round(bw * 0.45), v, 3, 2);
  for (const [k, u, v] of [['a', bu + 1, bv + 1], ['b', bu + bw - 2, bv + 1], ['c', bu + 1, bv + bh - 2], ['d', bu + bw - 2, bv + bh - 2]] as const) b.spawn(`bridge-${k}`, cx(u), cy(v));
  b.spawn('entry-a', cx(entry[0] + entry[2] - 2), cy(entry[1] + 1), { weight: 0.6 });
  b.spawn('entry-b', cx(entry[0] + entry[2] - 2), cy(entry[1] + entry[3] - 2), { weight: 0.6 });

  // 적 탄만 막는 낮은 엄폐물: 마당의 통나무와 바위, 안의 낮은 벽
  const low = (u: number, v: number, w: number, h: number, kind: 'log' | 'rock' | 'barrier') => b.cover(cx(u), cy(v), w, h, kind);
  low(start.u + 4, midV - 5, 1, 3, 'log');
  low(start.u + 4, midV + 3, 1, 3, 'log');
  low(start.u + 7, midV - 1, 1, 2, 'rock');
  low(entry[0] + 6, midV - 4, 1, 2, 'barrier');
  low(entry[0] + 6, midV + 2, 1, 2, 'barrier');
  low(bu + 3, bv + (bh >> 1) - 3, 1, 2, 'barrier');
  low(bu + 3, bv + (bh >> 1) + 1, 1, 2, 'barrier');

  // 바깥 적은 숲 가장자리에서 나온다: 방향마다 가장 먼, 둘레가 트인 마당 칸
  const roomy = (u: number, v: number): boolean => {
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (cell[at(u + x, v + y)] !== 3) return false;
    return true;
  };
  const rims: [number, number][] = [];
  for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) if (cell[at(u, v)] === 3 && roomy(u, v)) rims.push([u, v]);
  const used = new Set<number>();
  for (let k = 0; k < EDGES; k++) {
    const t = ((k + 0.5) / EDGES) * Math.PI * 2;
    let best = -1e9;
    let spot: [number, number] | null = null;
    for (const [u, v] of rims) {
      // 이 방향으로 멀수록, 옆으로 덜 벗어날수록 좋다
      const score = u * Math.cos(t) + v * Math.sin(t) - Math.abs(v * Math.cos(t) - u * Math.sin(t)) * 1.5;
      if (score > best) {
        best = score;
        spot = [u, v];
      }
    }
    if (!spot || used.has(at(...spot))) continue;
    used.add(at(...spot));
    b.spawn(`edge-${k}`, cx(spot[0]), cy(spot[1]), { weight: 0.8 });
  }

  const layout = b.build('ship', cx(start.u), cy(start.v), { cx: cx(hatchU - 19), cy: cy(midV) });
  layout.ufoClass = ufoClass;
  layout.outdoor = true;
  return layout;
}

/** 선체·바닥(0이 아닌 칸)까지의 거리 (칸, 두 번 훑는 근사) */
function distances(cell: Uint8Array, W: number, H: number): Float32Array {
  const d = new Float32Array(cell.length);
  for (let i = 0; i < d.length; i++) d[i] = cell[i] ? 0 : 1e6;
  const pass = (from: number, to: number, step: number): void => {
    for (let y = from; y !== to; y += step) for (let k = 0; k < W; k++) {
      const x = step > 0 ? k : W - 1 - k;
      const i = y * W + x;
      for (const [u, v, c] of [[-step, 0, 1], [0, -step, 1], [-step, -step, Math.SQRT2], [step, -step, Math.SQRT2]] as const) {
        const nx = x + u;
        const ny = y + v;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) d[i] = Math.min(d[i], d[ny * W + nx] + c);
      }
    }
  };
  pass(0, H, 1);
  pass(H - 1, -1, -1);
  return d;
}

/** 마당 칸끼리 이어진 곳 */
function flood(cell: Uint8Array, W: number, H: number, from: number): Uint8Array {
  const seen = new Uint8Array(W * H);
  const queue = [from];
  seen[from] = 1;
  for (let k = 0; k < queue.length; k++) for (const s of [1, -1, W, -W]) {
    const i = queue[k] + s;
    if (i < 0 || i >= cell.length || seen[i] || cell[i] !== 3) continue;
    seen[i] = 1;
    queue.push(i);
  }
  return seen;
}

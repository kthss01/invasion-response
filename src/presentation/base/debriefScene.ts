// 귀환 결과 머리의 장면 띠: 작전 현장 그림을 어둡게 깔고 그 앞에 출격한 대원들이 돌아온 모습으로 선다.
// 살아 돌아온 대원은 서 있고, 부상자는 무릎을 꿇고, 전사자 자리에는 바닥에 꽂힌 총과 철모가 남는다.
// 성공이면 수송기와 새벽빛, 철수면 시동이 걸린 수송기와 먼지, 실패면 연기와 붉은 어둠이다. 모두 코드로 그린 자체 도안이다.
import type { MissionReport, SoldierRecord, SoldierRunOutcome } from '../../squad/contract';
import { memberFigure } from '../squads/scene';
import { visualSettings } from '../visualSettings';

/** 그림 크기 (도트 하나 = 화면 2px, 대원 전신과 같은 배율) */
const W = 640;
const H = 84;
/** 대원이 딛고 선 땅의 윗선 */
const GROUND = 62;
/** 수송기 자리: 대원 줄의 오른쪽, 결과 도장의 왼쪽 (debrief.css 의 .dbs-line 과 맞춘다) */
const SHIP_X = 416;
/** 움직일 때 1초에 그리는 장수 */
const FPS = 10;

type Outcome = MissionReport['outcome'];

export interface SceneMember {
  id: string;
  name: string;
  outcome: SoldierRunOutcome;
  /** 출격 당시 기록 (전신 그림). 없으면 그 자리를 비운다 */
  record?: SoldierRecord;
  /** 작전 뒤 피로 (땀방울) */
  fatigue?: number;
}

type Rect = (x: number, y: number, w: number, h: number, color: string, alpha?: number) => void;

/** 같은 자리에는 늘 같은 값이 나오는 흩뿌림 (0~1) */
const scatter = (i: number): number => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** 현장 그림이 없을 때의 먼 폐허 윤곽 */
function skyline(r: Rect): void {
  let x = -6;
  for (let i = 0; x < W; i++) {
    const w = 14 + Math.floor(scatter(i) * 26);
    const h = 8 + Math.floor(scatter(i + 40) * 30);
    r(x, GROUND - h, w, h, '#0c141d');
    r(x, GROUND - h, w, 1, '#16222e');
    // 무너진 모서리
    if (scatter(i + 80) > 0.5) r(x + w - 5, GROUND - h, 5, 4 + Math.floor(scatter(i + 90) * 6), '#070b10');
    x += w + Math.floor(scatter(i + 120) * 10);
  }
}

/** 수송기 옆모습: 기수가 왼쪽(분대 쪽)을 보고 뒤쪽 경사로가 열려 있다 */
function dropship(r: Rect, x: number, t: number, running: boolean): void {
  const y = GROUND - 2;
  // 꼬리
  r(x + 96, y - 40, 7, 14, '#27363f');
  r(x + 96, y - 40, 7, 1, '#40566a');
  r(x + 90, y - 30, 16, 6, '#27363f');
  // 동체
  r(x + 8, y - 28, 88, 17, '#2b3b47');
  r(x + 8, y - 28, 88, 1, '#52697c');
  r(x + 8, y - 12, 88, 1, '#141c23');
  r(x + 14, y - 20, 76, 1, '#22303a');
  // 기수와 조종석 유리
  r(x, y - 24, 9, 11, '#2b3b47');
  r(x, y - 24, 9, 1, '#52697c');
  r(x + 1, y - 22, 6, 4, '#0b1119');
  r(x + 2, y - 22, 4, 2, '#7fd4ff');
  // 엔진 덮개와 도는 날개
  for (const ex of [26, 64]) {
    r(x + ex, y - 34, 18, 6, '#344756');
    r(x + ex, y - 34, 18, 1, '#5d7689');
    r(x + ex + 7, y - 37, 4, 3, '#22303a');
    const spin = running ? Math.floor(t * FPS) % 2 : 0;
    r(x + ex - 12 + spin * 4, y - 38, 42 - spin * 8, 1, '#aebbc4', running ? 0.55 : 0.8);
  }
  // 바퀴
  for (const gx of [20, 78]) {
    r(x + gx, y - 11, 3, 9, '#1a242c');
    r(x + gx - 2, y - 2, 7, 3, '#0b1015');
  }
  // 열린 문의 불빛과 경사로
  r(x + 40, y - 24, 20, 13, '#0b1015');
  r(x + 42, y - 22, 16, 11, '#6b4d22');
  r(x + 45, y - 20, 10, 9, '#c9973f');
  r(x + 47, y - 18, 6, 7, '#ffe2ad');
  for (let i = 0; i < 6; i++) r(x + 36 - i * 3, y - 11 + i * 2, 22, 2, i % 2 ? '#22303a' : '#2b3b47');
  r(x + 20, y + 1, 26, 1, '#ffe2ad', 0.25);
  // 항법등: 기수 빨강, 꼬리 초록
  const blink = Math.floor(t * 1.5) % 2 === 0;
  r(x - 1, y - 18, 2, 2, '#ff6668', blink ? 1 : 0.3);
  r(x + 102, y - 41, 2, 2, '#6cf08a', blink ? 0.3 : 1);
}

/** 수송기 꼬리 뒤에 쌓아 둔 회수한 조각 */
export interface SceneCargo {
  /** 모아 온 조각 수 (한 개가 한 덩이) */
  count: number;
  /** 공중 폭파로 흩어진 잔해 (작고 날카로운 조각). 아니면 추락한 선체에서 떼어 낸 판 */
  scattered: boolean;
}

/** 한 줄에 놓는 수와 줄 수: 결과 도장 아래에 들어가게 낮게 쌓는다 (도트 높이 13 이하) */
const PILE_MAX = 9;

/** 이음매의 보랏빛 한 점 (외계 합금) */
function seam(r: Rect, x: number, y: number, w: number, pulse: number): void {
  r(x, y, w, 1, '#b79cff', pulse);
  r(x + Math.floor(w / 2), y, 1, 1, '#f1eaff', pulse);
}

/**
 * 추락지에서 떼어 온 선체 판: 길고 반듯한 판을 세 줄로 가지런히 쌓고 노란 띠로 묶었다.
 * 통째로 떨어진 선체에서 잘라 낸 것이라 모양이 고르다.
 */
function hullStack(r: Rect, x: number, y: number, n: number, t: number): void {
  const levels = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const col = i % 3;
    const px = x + col * 17;
    const py = y - 2 - (levels[col] + 1) * 4;
    levels[col]++;
    r(px, py, 16, 4, '#0c1117');
    r(px + 1, py + 1, 14, 2, '#4f6274');
    r(px + 1, py + 1, 14, 1, '#cfe0ec');
    r(px + 2, py + 2, 1, 1, '#e8f2f8');
    r(px + 13, py + 2, 1, 1, '#e8f2f8');
    seam(r, px + 6, py + 2, 4, 0.5 + 0.3 * Math.sin(t * 1.6 + i));
  }
  // 묶는 띠: 두 장 넘게 쌓인 줄만
  levels.forEach((lv, col) => {
    if (lv < 2) return;
    const px = x + col * 17 + 4;
    const top = y - 2 - lv * 4;
    r(px, top, 2, lv * 4, '#e0b040');
    for (let k = 0; k < lv * 4; k += 2) r(px, top + k, 2, 1, '#1b1204', 0.55);
  });
}

/**
 * 잔해 지대에서 주워 온 조각: 크기도 기운 쪽도 제각각인 뾰족한 파편을 무더기로 부렸다.
 * 깨진 면마다 보랏빛이 새고, 부스러기가 받침 둘레에 떨어져 있다.
 */
function shardHeap(r: Rect, x: number, y: number, n: number, t: number): void {
  // 아래 줄 다섯, 그 위 골에 넷
  const spots: readonly (readonly [number, number])[] = [[0, 0], [10, 0], [20, 0], [30, 0], [40, 0], [6, 1], [16, 1], [26, 1], [35, 1]];
  for (let i = 0; i < n; i++) {
    const [dx, row] = spots[i];
    const w = 7 + Math.round(scatter(i + 510) * 3);
    const h = (row ? 4 : 5) + Math.round(scatter(i + 520) * 3);
    const lean = (scatter(i + 530) - 0.5) * 0.9;
    const base = y - 2 - row * 5;
    const px = x + dx + Math.round((scatter(i + 540) - 0.5) * 3);
    for (let k = 0; k < h; k++) {
      const rw = Math.max(1, Math.round(w * (1 - k / h)));
      const rx = px + Math.round(lean * k) + Math.floor((w - rw) / 2);
      r(rx - 1, base - 1 - k, rw + 2, 1, '#0c1117');
      r(rx, base - 1 - k, rw, 1, k === h - 1 ? '#cfe0ec' : '#4f6274');
      r(rx, base - 1 - k, 1, 1, '#9db3c4');
    }
    // 깨진 면에서 새는 빛: 조각을 비스듬히 가른다
    const pulse = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.3);
    seam(r, px + 2, base - 2, Math.max(2, w - 5), pulse);
    r(px + 3 + Math.round(lean * 2), base - 3, 2, 1, '#b79cff', pulse);
  }
  // 부스러기
  for (let i = 0; i < Math.min(6, n); i++) r(x - 5 + scatter(i + 560) * 60, y + 1 + Math.round(scatter(i + 570)), 2, 1, i % 2 ? '#8da3b5' : '#b79cff', 0.8);
}

/** 회수한 조각 더미: 수송기 꼬리 아래 받침에 쌓았다. 추락지는 묶은 선체 판, 잔해 지대는 파편 무더기라 멀리서도 갈린다 */
function cargoPile(r: Rect, x: number, cargo: SceneCargo, t: number): void {
  const n = Math.min(PILE_MAX, cargo.count);
  if (n <= 0) return;
  const y = GROUND + 1;
  // 더미를 감싼 빛과 땅에 비친 빛 (파편 무더기가 더 세게 빛난다)
  r(x - 4, y - 15, 58, 13, '#a88bff', cargo.scattered ? 0.1 : 0.05);
  r(x - 6, y + 1, 62, 3, '#a88bff', cargo.scattered ? 0.2 : 0.1);
  // 받침
  r(x - 2, y - 2, 54, 2, '#5a4a3a');
  r(x - 2, y - 2, 54, 1, '#8a7359');
  for (const lx of [x, x + 23, x + 46]) r(lx, y, 4, 2, '#2e261e');
  if (cargo.scattered) shardHeap(r, x, y, n, t);
  else hullStack(r, x, y, n, t);
}

function paint(g: CanvasRenderingContext2D, outcome: Outcome, t: number, bare: boolean, cargo?: SceneCargo): void {
  g.clearRect(0, 0, W, H);
  const r: Rect = (x, y, w, h, color, alpha = 1) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  if (bare) skyline(r);
  if (outcome === 'success') {
    // 새벽빛: 지평선에서 위로 옅어지고, 해가 뜨는 왼쪽이 더 밝다
    const bands = ['#ffc977', '#ffb35a', '#f79a55', '#e0805a', '#b9697a', '#8d5c8c', '#6a5591', '#4c4a86'];
    bands.forEach((c, i) => {
      r(0, GROUND - 4 * (i + 1), W, 4, c, 0.34 - i * 0.04);
      r(0, GROUND - 4 * (i + 1), 300 - i * 26, 4, c, 0.3 - i * 0.03);
    });
    // 해
    for (let dy = 0; dy < 12; dy++) {
      const half = Math.round(Math.sqrt(144 - dy * dy));
      r(96 - half, GROUND - dy - 1, half * 2, 1, dy < 4 ? '#fff3d6' : '#ffe2ad');
    }
    // 빛줄기
    for (const [slope, wide] of [[1.5, 20], [2.6, 30], [4.4, 26]] as const) {
      for (let y = GROUND - 1; y >= 0; y -= 1) r(108 + (GROUND - y) * slope, y, wide + (GROUND - y) * 0.3, 1, '#ffd9a0', 0.05);
    }
  } else if (outcome === 'aborted') {
    // 아직 어두운 하늘: 차가운 띠만 남는다
    ['#51617c', '#44536e', '#37445c', '#2a3549'].forEach((c, i) => r(0, GROUND - 5 * (i + 1), W, 5, c, 0.3 - i * 0.06));
  } else {
    // 붉은 어둠
    ['#ff5a4a', '#e2403e', '#b02a36', '#7a1d2e', '#4a1526'].forEach((c, i) => r(0, GROUND - 5 * (i + 1), W, 5, c, 0.32 - i * 0.05));
    // 부서진 잔해
    for (const [x, w, h] of [[60, 34, 9], [118, 12, 16], [430, 46, 11], [498, 10, 20], [560, 30, 7]] as const) {
      r(x, GROUND - h, w, h, '#0a0d12');
      r(x + 2, GROUND - h - 3, 5, 3, '#0a0d12');
      r(x + w - 8, GROUND - h - 5, 3, 5, '#0a0d12');
    }
  }
  // 땅
  r(0, GROUND, W, H - GROUND, '#0d141b');
  r(0, GROUND + 5, W, H - GROUND - 5, '#111a22');
  r(0, GROUND + 13, W, H - GROUND - 13, '#151f29');
  r(0, GROUND, W, 1, outcome === 'success' ? '#6b5a48' : outcome === 'failed' ? '#4a2227' : '#26343f');
  for (let i = 0; i < 70; i++) r(scatter(i) * W, GROUND + 2 + scatter(i + 200) * (H - GROUND - 3), 2 + scatter(i + 300) * 3, 1, '#1d2a35');
  if (outcome === 'success') {
    r(0, GROUND, 330, H - GROUND, '#ffb35a', 0.07);
    r(60, GROUND + 1, 120, 2, '#ffe2ad', 0.16);
  }
  if (outcome === 'failed') {
    r(0, GROUND, W, H - GROUND, '#ff3b3b', 0.06);
    // 불과 연기 기둥
    for (const [bx, n] of [[76, 0], [452, 1], [574, 2]] as const) {
      const flick = Math.floor(t * 8 + n * 3) % 3;
      r(bx - 4, GROUND - 4 - flick, 9, 5 + flick, '#ff8a3a');
      r(bx - 2, GROUND - 6 - flick, 5, 4, '#ffd166');
      r(bx - 8, GROUND, 18, 2, '#ff8a3a', 0.3);
      for (let i = 0; i < 9; i++) {
        const up = (i * 8 + t * 5 + n * 5) % 72;
        const size = 5 + up / 7;
        r(bx - size / 2 + Math.sin(i * 1.7 + t * 0.6 + n) * 3 + up * 0.22, GROUND - 10 - up, size, size * 0.8, '#15101a', 0.62 - up / 130);
      }
      for (let i = 0; i < 4; i++) {
        const up = (i * 15 + t * 14 + n * 7) % 60;
        r(bx + Math.sin(i * 2.3 + t + n) * 7, GROUND - 8 - up, 1, 1, '#ffb84a', 1 - up / 60);
      }
    }
  } else {
    dropship(r, SHIP_X, t, outcome === 'aborted');
    if (cargo) cargoPile(r, SHIP_X + 98, cargo, t);
    if (outcome === 'aborted') {
      // 기수의 탐조등이 분대 쪽 땅을 비춘다
      for (let y = 0; y < 24; y++) r(SHIP_X - 2 - y * 3.4, GROUND - 20 + y, 6 + y * 2.4, 1, '#cfe6ff', 0.11);
      r(SHIP_X - 112, GROUND + 3, 78, 3, '#cfe6ff', 0.14);
      // 날개 바람에 이는 먼지
      for (let i = 0; i < 12; i++) {
        const out = (i * 9 + t * 22) % 70;
        r(SHIP_X - 14 - out * (i % 2 ? 1 : 0.6) + i * 9, GROUND - 2 - (out / 9) * (1 + (i % 3)), 4 + out / 12, 2, '#8a8f8f', 0.3 - out / 260);
      }
    }
  }
  g.globalAlpha = 1;
}

/** 전사자 자리: 바닥에 거꾸로 꽂힌 총과 그 위의 철모, 인식표. 전신 그림과 같은 크기(도트 2px)라 줄이 맞는다 */
export function fallenMarker(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 60;
  c.height = 48;
  c.className = 'sq-figure dbs-fallen';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (!g) return c;
  const r = (x: number, y: number, w: number, h: number, color: string): void => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  // 흙무더기
  r(18, 38, 24, 4, '#0b1015');
  r(20, 36, 20, 2, '#1a222a');
  r(22, 34, 16, 2, '#252f38');
  r(24, 34, 6, 2, '#323e48');
  // 총: 개머리판이 위, 총열이 땅에 박혔다
  r(28, 14, 4, 22, '#11161b');
  r(28, 16, 2, 18, '#4d5861');
  r(26, 12, 8, 8, '#11161b');
  r(26, 12, 6, 6, '#5a4a3a');
  r(26, 12, 6, 2, '#7a6650');
  r(32, 22, 4, 4, '#11161b');
  r(24, 26, 4, 2, '#11161b');
  // 철모 (빛은 왼쪽 위)
  r(20, 6, 20, 10, '#0b1015');
  r(22, 4, 16, 2, '#0b1015');
  r(22, 6, 16, 8, '#6f7b84');
  r(22, 6, 10, 2, '#a7b2ba');
  r(22, 8, 4, 2, '#8d99a2');
  r(30, 12, 8, 2, '#4d5861');
  r(20, 14, 20, 2, '#3a444c');
  // 인식표
  r(34, 20, 2, 6, '#8a99a3');
  r(34, 26, 4, 4, '#c5ced3');
  r(34, 26, 2, 2, '#ffffff');
  return c;
}

/** 대원 한 명의 자리: 돌아온 모습 그대로 (서 있음 · 무릎 꿇음 · 꽂힌 총) */
function memberSpot(m: SceneMember): HTMLElement {
  const spot = document.createElement('span');
  spot.className = `dbs-fig fate-${m.outcome}`;
  spot.dataset.figure = m.id;
  if (m.outcome === 'kia') spot.append(fallenMarker());
  else if (m.record) spot.append(memberFigure({ ...m.record, status: m.outcome === 'wounded' ? 'wounded' : 'ready', fatigue: m.fatigue ?? 0 }));
  // 부상: 머리 위의 노란 십자 (무릎 꿇은 자세만으로는 작아서 놓친다)
  if (m.outcome === 'wounded') spot.append(Object.assign(document.createElement('i'), { className: 'dbs-hurt' }));
  const name = document.createElement('span');
  name.className = 'dbs-name';
  name.textContent = m.name;
  spot.append(name);
  return spot;
}

/**
 * 장면 띠. backdrop 은 그 작전의 현장 그림 칸(없으면 폐허 윤곽을 그린다). cargo 는 회수 작전에서 모아 온 조각이다.
 * 움직임 줄이기가 아니면 연기·먼지·항법등이 천천히 움직이고, 화면에서 떨어지면 스스로 멈춘다.
 */
export function debriefScene(outcome: Outcome, members: readonly SceneMember[], backdrop?: HTMLElement | null, cargo?: SceneCargo): HTMLElement {
  const fig = document.createElement('figure');
  fig.className = `debrief-scene scene-${outcome}`;
  if (backdrop) {
    const back = document.createElement('div');
    back.className = 'dbs-back';
    back.setAttribute('aria-hidden', 'true');
    back.append(backdrop);
    fig.append(back);
  }
  const art = document.createElement('canvas');
  art.width = W;
  art.height = H;
  art.className = 'dbs-art';
  art.setAttribute('aria-hidden', 'true');
  fig.append(art);
  const line = document.createElement('div');
  line.className = 'dbs-line';
  line.setAttribute('aria-hidden', 'true');
  for (const m of members) line.append(memberSpot(m));
  fig.append(line);

  const g = art.getContext('2d');
  if (g) {
    const bare = !backdrop;
    // 멈춘 그림: 연기가 피어오른 한순간
    paint(g, outcome, 3.2, bare, cargo);
    if (!visualSettings().reduceMotion && typeof requestAnimationFrame === 'function') {
      let attached = false;
      let last = -1;
      let waited = 0;
      const tick = (now: number): void => {
        if (art.isConnected) attached = true;
        // 화면에서 떨어졌거나 끝내 붙지 않았으면 그만둔다
        else if (attached || ++waited > 120) return;
        if (visualSettings().reduceMotion) return;
        const frame = Math.floor((now / 1000) * FPS);
        if (frame !== last && art.offsetParent !== null) {
          last = frame;
          paint(g, outcome, frame / FPS, bare, cargo);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }
  return fig;
}

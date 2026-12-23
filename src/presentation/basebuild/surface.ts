// 지상과 고정 방 줄 (기지 건설 화면 전용. 지휘실 위젯은 지하 격자만 그린다).
// 밤하늘·위장 시설, 그리고 지휘실·격납고·병영·연구 본부·정비 본부 내부.
import { SHAFT_COL } from '../../content/facilities';
import { person } from './rooms';
import { CELL_W, GAP, LAMP, LEFT, OUTLINE, Pen, ROOMS_H, SKY_H, TOKEN, U, WU, cellX, hash, label, step, wave } from './pixel';

export function drawSky(p: Pen, t: number): void {
  const g = p.g;
  const grad = g.createLinearGradient(0, 0, 0, SKY_H * U);
  grad.addColorStop(0, '#070d18');
  grad.addColorStop(1, '#16263a');
  g.fillStyle = grad;
  g.fillRect(0, 0, WU * U, SKY_H * U);
  // 별 (가끔 반짝인다)
  for (let i = 0; i < 70; i++) {
    const x = hash(i, 1) % WU;
    const y = hash(i, 2) % (SKY_H - 12);
    const tw = step(t, 2, 9, i) === 0;
    p.px(x, y, 1, 1, tw ? '#ffffff' : i % 3 ? '#5a6e86' : '#8aa0b8');
  }
  // 달
  p.px(WU - 40, 4, 6, 6, '#e8e2c8');
  p.px(WU - 41, 5, 1, 4, '#e8e2c8');
  p.px(WU - 34, 5, 1, 4, '#e8e2c8');
  p.px(WU - 38, 5, 2, 2, '#c8c2a8');
  p.alpha(WU - 46, 0, 18, 16, '#e8e2c8', 0.05);
  // 먼 산 두 겹
  for (let x = 0; x < WU; x++) {
    const h1 = 6 + Math.round(3 * Math.sin(x / 23) + 2 * Math.sin(x / 9 + 1));
    p.px(x, SKY_H - 3 - h1, 1, h1, '#111c28');
    const h2 = 3 + Math.round(2 * Math.sin(x / 13 + 2) + (hash(Math.floor(x / 5), 9) % 2));
    p.px(x, SKY_H - 3 - h2, 1, h2, '#0d151e');
  }
  // 지면 (풀)
  p.px(0, SKY_H - 3, WU, 3, '#2a3524');
  p.px(0, SKY_H - 3, WU, 1, '#46583a');
  for (let x = 0; x < WU; x += 3) if (hash(x, 4) % 3 === 0) p.px(x, SKY_H - 4, 1, 1, '#46583a');

  // 위장 시설: 승강 통로 위 출입 건물
  const sx = cellX(SHAFT_COL);
  p.box(sx + 8, SKY_H - 14, 29, 11, '#3b4a52');
  p.px(sx + 8, SKY_H - 14, 29, 1, '#5a6a72');
  p.box(sx + 17, SKY_H - 9, 11, 6, '#141b20');
  p.px(sx + 18, SKY_H - 8, 9, 1, LAMP);
  p.px(sx + 11, SKY_H - 11, 3, 2, TOKEN.caution);
  p.px(sx + 31, SKY_H - 11, 3, 2, TOKEN.caution);
  p.alpha(sx + 14, SKY_H - 3, 17, 1, LAMP, 0.3);
  // 안테나 탑 (깜빡이는 표시등)
  const ax = cellX(1) + 14;
  p.px(ax, SKY_H - 25, 1, 22, '#6d7c84');
  for (let k = 0; k < 4; k++) p.px(ax - 3 + k, SKY_H - 22 + k * 5, 7 - k * 2, 1, '#55646c');
  p.px(ax, SKY_H - 26, 1, 1, step(t, 1.5, 2) ? TOKEN.risk : '#5a1f26');
  // 접시 안테나 (천천히 돈다)
  const dx = cellX(5) + 12;
  p.px(dx, SKY_H - 8, 2, 5, '#6d7c84');
  const tilt = step(t, 0.25, 2);
  p.box(dx - 6, SKY_H - 13 - tilt, 14, 3, '#a7b6bd');
  p.px(dx - 4, SKY_H - 14 - tilt, 10, 1, '#cfdbe0');
  p.px(dx + 1, SKY_H - 16 - tilt, 1, 2, '#6d7c84');
  // 격납고 지붕 문 (격납고 방 위)
  const hx = LEFT + 72 + 8;
  p.box(hx, SKY_H - 6, 52, 3, '#4b5547');
  for (let x = 0; x < 52; x += 6) p.px(hx + x, SKY_H - 6, 1, 3, '#3a4236');
  p.px(hx + 25, SKY_H - 6, 2, 3, OUTLINE);
  // 나무 몇 그루 (위장)
  for (const tx of [6, cellX(6) + 26, cellX(6) + 36]) {
    p.px(tx + 2, SKY_H - 7, 1, 4, '#3a2a1a');
    p.box(tx, SKY_H - 12, 5, 5, '#1e3324');
    p.px(tx, SKY_H - 12, 3, 2, '#2c4a32');
  }
}

/** 지상 고정 방 (04 1.2절): 승강 통로 왼쪽 2개, 오른쪽 3개 */
export type GroundRoomId = 'command' | 'hangar' | 'barracks' | 'lab' | 'engineering';

export interface GroundRoom {
  id: GroundRoomId;
  name: string;
  x: number;
  w: number;
}

export function groundRooms(): GroundRoom[] {
  const left = LEFT;
  const right = cellX(SHAFT_COL + 1);
  const sideSpan = SHAFT_COL * CELL_W + (SHAFT_COL - 1) * GAP;
  const lw = Math.floor((sideSpan - GAP) / 2);
  const rw = Math.floor((sideSpan - 2 * GAP) / 3);
  return [
    { id: 'command', name: '지휘실', x: left, w: lw },
    { id: 'hangar', name: '격납고', x: left + lw + GAP, w: lw },
    { id: 'barracks', name: '병영', x: right, w: rw },
    { id: 'lab', name: '연구 본부', x: right + rw + GAP, w: rw },
    { id: 'engineering', name: '정비 본부', x: right + 2 * (rw + GAP), w: rw },
  ];
}

const ROOM_H = ROOMS_H - 3;

/** 지상 방 틀: 굵은 외곽선, 천장등, 아랫벽, 바닥 */
function roomShellSized(p: Pen, w: number, h: number, wall: string, lower: string, floor: string): void {
  const fy = h - 4;
  p.px(0, 0, w, h, OUTLINE);
  p.px(1, 1, w - 2, h - 2, wall);
  p.px(1, fy - 6, w - 2, 6, lower);
  p.px(1, fy - 6, w - 2, 1, '#ffffff12');
  p.px(1, 1, w - 2, 2, '#0b0f13');
  p.px(1, fy, w - 2, h - 1 - fy, floor);
  p.px(1, fy, w - 2, 1, '#ffffff22');
  p.px(1, 3, 1, fy - 3, '#ffffff16');
  p.px(1, 1, 1, 1, OUTLINE);
  p.px(w - 2, 1, 1, 1, OUTLINE);
  for (let lx = 8; lx < w - 6; lx += 22) {
    p.px(lx, 3, 4, 1, LAMP);
    for (let y = 4; y < fy; y++) {
      const s = Math.floor((y - 4) / 3);
      p.alpha(lx - s, y, 4 + s * 2, 1, LAMP, 0.045);
    }
  }
}

/** 지상 방의 캔버스 픽셀 사각형 */
export function groundRoomRect(room: GroundRoom): { x: number; y: number; w: number; h: number } {
  return { x: room.x * U, y: (SKY_H + 1) * U, w: room.w * U, h: ROOM_H * U };
}

export function drawGroundRooms(root: Pen, t: number, labels = true): void {
  for (const room of groundRooms()) drawGroundRoomAt(root.at(room.x, SKY_H + 1), room, t, labels);
}

/** 지상 방 하나의 크기 (픽셀 단위 U = 2 CSS 픽셀). 지휘실·격납고는 넓고 나머지는 시설 칸과 같은 폭이다 */
export function groundRoomSize(id: GroundRoomId): { w: number; h: number } {
  const room = groundRooms().find((r) => r.id === id)!;
  return { w: room.w, h: ROOM_H };
}

/**
 * 지상 방 하나만 그린다 (시설 화면 머리 그림 재사용용). p 는 방 왼쪽 위 원점 펜이다.
 * 캔버스 변환이 정수배(예: setTransform(k, 0, 0, k, 0, 0))면 픽셀이 고르게 커진다. 크기는 groundRoomSize(id) × U.
 */
export function drawGroundRoom(p: Pen, id: GroundRoomId, t: number, labels = false): void {
  drawGroundRoomAt(p, groundRooms().find((r) => r.id === id)!, t, labels);
}

function drawGroundRoomAt(p: Pen, room: GroundRoom, t: number, labels: boolean): void {
  roomShellSized(p, room.w, ROOM_H, '#1f2c33', '#18232a', '#2a3439');
  const fy = ROOM_H - 4;
  const seed = hash(room.x, 77);
  switch (room.id) {
    case 'command':
      commandRoom(p, room.w, fy, t, seed);
      break;
    case 'hangar':
      hangarRoom(p, room.w, fy, t, seed);
      break;
    case 'barracks':
      barracksRoom(p, fy, t, seed);
      break;
    case 'lab':
      hqLabRoom(p, fy, t, seed);
      break;
    case 'engineering':
      hqEngRoom(p, fy, t, seed);
      break;
  }
  if (labels) label(p, room.name, TOKEN.ink1, 2, 2, 10);
}

function commandRoom(p: Pen, w: number, fy: number, t: number, seed: number): void {
  // 벽 화면 2개
  p.box(4, 4, 12, 7, '#0a1a2a');
  for (let i = 0; i < 5; i++) p.px(5 + i * 2, 9 - (hash(i, Math.floor(t)) % 4), 1, 1 + (hash(i, Math.floor(t)) % 4), TOKEN.ally);
  p.box(w - 16, 4, 12, 7, '#0a1a2a');
  p.px(w - 14, 6, 8, 1, TOKEN.caution);
  p.px(w - 14, 8, 5, 1, TOKEN.ink3);
  // 홀로그램 지구본 탁자
  const cx = Math.floor(w / 2);
  p.box(cx - 9, fy - 5, 18, 2, '#2a3a44');
  p.px(cx - 2, fy - 3, 4, 3, '#1a242a');
  p.alpha(cx - 7, 3, 14, fy - 8, TOKEN.ally, 0.08);
  const r = 5;
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2;
    p.alpha(cx + Math.round(Math.cos(ang) * r), 8 + Math.round(Math.sin(ang) * r), 1, 1, '#9fd0ff', 0.85);
  }
  for (let k = 0; k < 3; k++) {
    const ph = t * 1.2 + (k * Math.PI) / 3;
    const xr = Math.round(Math.cos(ph) * r);
    for (let y = -4; y <= 4; y++) p.alpha(cx + Math.round((xr * Math.sqrt(25 - y * y)) / 5), 8 + y, 1, 1, TOKEN.ally, 0.6);
  }
  p.px(cx + Math.round(Math.cos(t * 1.2) * 3), 6, 1, 1, TOKEN.risk);
  // 지휘관과 장교
  person(p, cx - 15, fy, 'point', 1, { suit: '#2e3e57', pants: '#202a3a', hat: 'cap', hatColor: '#1c2638' }, t, seed);
  person(p, cx + 11, fy, 'stand', -1, { suit: '#3d5a4a', pants: '#24302a', hat: 'headset' }, t, seed + 3);
}

function hangarRoom(p: Pen, w: number, fy: number, t: number, seed: number): void {
  // 바닥 유도선
  for (let x = 3; x < w - 3; x += 6) p.px(x, fy, 3, 1, TOKEN.caution);
  // 요격기 옆모습 (이 게임 고유 실루엣: 앞이 뾰족한 쐐기형)
  const x0 = 12;
  const y0 = fy - 9;
  p.px(x0 - 1, y0 + 1, 40, 6, OUTLINE);
  p.px(x0, y0 + 2, 38, 4, '#7d8a90');
  p.px(x0, y0 + 2, 38, 1, '#a7b6bd');
  for (let k = 0; k < 6; k++) p.px(x0 + 38 + k, y0 + 3 + Math.floor(k / 3), 1, 2 - Math.floor(k / 3), '#7d8a90'); // 코
  p.box(x0 + 26, y0, 8, 2, '#2a4a6a'); // 조종석 덮개
  p.px(x0 + 27, y0, 3, 1, '#9fd0ff');
  p.box(x0, y0 - 4, 5, 5, '#5d6a70'); // 꼬리 날개
  p.box(x0 + 12, y0 + 5, 14, 2, '#5d6a70'); // 주날개
  p.px(x0 + 3, y0 + 3, 10, 1, TOKEN.ally); // 도장 줄
  p.px(x0 - 2, y0 + 3, 2, 2, step(t, 8, 2, seed) ? '#ff9a3d' : '#6a3a1a'); // 엔진 예열
  p.px(x0 + 6, fy - 2, 1, 2, '#2a3238');
  p.px(x0 + 32, fy - 2, 1, 2, '#2a3238');
  // 정비공
  person(p, w - 12, fy, 'work', -1, { suit: '#c8742c', pants: '#5a3a1c', hat: 'helmet', hatColor: '#ffd166' }, t, seed);
  // 천장 문 틈 빛
  p.alpha(x0 + 6, 3, 28, 1, '#9fb8d0', 0.3);
}

function barracksRoom(p: Pen, fy: number, t: number, seed: number): void {
  // 2층 침상
  p.px(3, 6, 1, fy - 6, '#5a6066');
  p.px(17, 6, 1, fy - 6, '#5a6066');
  for (const y of [9, fy - 3]) {
    p.box(4, y, 13, 2, '#3a4a3a');
    p.px(4, y, 4, 1, '#d8d8c8'); // 베개
  }
  person(p, 9, fy, 'sit', 1, { suit: '#4d5c3a', pants: '#333d27' }, t, seed);
  // 사물함
  p.box(30, 5, 12, fy - 5, '#3a4650');
  for (let i = 0; i < 3; i++) {
    p.px(30 + i * 4, 5, 1, fy - 5, '#1e262c');
    p.px(32 + i * 4, 10, 1, 2, '#8a9aa2');
  }
  // 추모 벽: 작은 판과 깜빡이는 촛불
  p.box(20, 5, 8, 6, '#2a2a30');
  for (let i = 0; i < 3; i++) p.px(21 + i * 3, 9, 1, 1, step(t, 4, 3, i + seed) ? TOKEN.caution : '#a06a2a');
  p.px(21, 6, 6, 1, '#6a6a72');
}

function hqLabRoom(p: Pen, fy: number, t: number, seed: number): void {
  // 책장
  p.box(3, 5, 9, fy - 5, '#3a2a20');
  for (let y = 7; y < fy - 1; y += 4) for (let x = 4; x < 11; x += 2) p.px(x, y, 1, 3, ['#7a3a3a', '#3a5a7a', '#5a7a3a', '#8a7a4a'][(x + y) % 4]);
  // 외계 구조도 화면
  p.box(16, 4, 16, 9, '#0c1c26');
  const k = wave(t, 1.5);
  p.px(22, 6, 4, 4, '#7fd4ff');
  p.px(23, 7, 1, 1, '#0c1c26');
  p.px(24, 7, 1, 1, '#0c1c26');
  p.alpha(18, 5 + Math.round(k * 6), 12, 1, '#ffffff', 0.4);
  // 책임 연구원
  p.box(34, fy - 6, 8, 2, '#4a3a2a');
  person(p, 28, fy, 'work', 1, { suit: '#3a6a8a', coat: true, pants: '#33414f' }, t, seed);
}

function hqEngRoom(p: Pen, fy: number, t: number, seed: number): void {
  // 받침대 위 엔진
  p.box(5, fy - 4, 10, 4, '#3a3f44');
  p.box(4, fy - 12, 13, 7, '#6d7a80');
  for (let i = 0; i < 4; i++) p.px(6 + i * 3, fy - 11, 1, 5, '#4a555a');
  p.px(4, fy - 12, 13, 1, '#a7b6bd');
  p.px(17, fy - 10, 2, 3, step(t, 3, 2, seed) ? '#7fe0ff' : '#2a5060');
  // 공구 수레
  p.box(32, fy - 6, 9, 4, '#7a2a2a');
  p.px(33, fy - 2, 1, 2, '#22282b');
  p.px(39, fy - 2, 1, 2, '#22282b');
  p.px(33, fy - 8, 3, 2, '#9aa6ab');
  person(p, 22, fy, 'work', -1, { suit: '#c8742c', pants: '#5a3a1c', hat: 'helmet', hatColor: '#ffd166' }, t, seed);
}

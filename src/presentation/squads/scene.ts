// 분대 화면의 그림 (결정 90): 출격 대기 격납고 배경과 대원 전신. 모두 코드로 그린 자체 도안이다.
// 전신은 작전 화면과 같은 필드 시트(정면 대기 자세)를 써서 병과·방어구·피부색이 전장에서 보던 그대로다.
import type { SoldierRecord } from '../../squad/contract';
import { armorTierOf } from '../soldier/armorLook';
import { fieldSheet } from '../soldier/fieldSheets';
import { FIELD_FRAMES, FIELD_ROWS } from '../soldier/fieldSoldierArt';

const W = 320;
const H = 110;
const FLOOR = 74;

/** 대원 전신 (아트 24px, 크기는 CSS). 부상 중이면 무릎 꿇은 자세 */
export function memberFigure(s: SoldierRecord): HTMLCanvasElement | null {
  const sheet = fieldSheet({ id: s.id, classId: s.classId, tier: s.loadout.weaponTier, armor: armorTierOf(s.loadout.armor) });
  if (!sheet) return null;
  const c = document.createElement('canvas');
  c.width = sheet.cell;
  c.height = sheet.cell;
  c.className = 'sq-figure';
  c.setAttribute('aria-hidden', 'true');
  const col = s.status === 'wounded' ? FIELD_FRAMES.kneel : FIELD_FRAMES.idle[0];
  c.getContext('2d')?.drawImage(sheet.canvas, col * sheet.cell, FIELD_ROWS.down * sheet.cell, sheet.cell, sheet.cell, 0, 0, sheet.cell, sheet.cell);
  return c;
}

/** 출격 대기 격납고: 벽 패널, 천장 등, 뒤쪽 문, 수송기 뒷모습, 바닥 유도선. 움직이지 않는다 */
export function squadBackdrop(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.className = 'sq-backdrop';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (!g) return c;
  const r = (x: number, y: number, w: number, h: number, color: string): void => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  // 벽: 세로 패널과 리벳
  r(0, 0, W, FLOOR, '#16222b');
  for (let x = 0; x < W; x += 32) {
    r(x, 8, 31, FLOOR - 8, '#1b2933');
    r(x, 8, 31, 1, '#263845');
    r(x + 3, 12, 1, 1, '#35495a');
    r(x + 27, 12, 1, 1, '#35495a');
    r(x + 3, FLOOR - 8, 1, 1, '#0e161c');
  }
  r(0, 0, W, 6, '#0d151b');
  r(0, 40, W, 2, '#121c24');
  r(0, 42, W, 1, '#27394699');
  // 뒤쪽 격납고 문과 경고 띠
  r(118, 14, 84, FLOOR - 14, '#0a1117');
  for (let y = 16; y < FLOOR; y += 7) r(120, y, 80, 6, '#131e27');
  for (let x = 118; x < 202; x += 8) {
    r(x, 11, 4, 3, '#c98f33');
    r(x + 4, 11, 4, 3, '#1a1408');
  }
  // 수송기 뒷모습: 동체, 꼬리날개, 열린 경사로의 불빛
  r(130, 34, 60, 26, '#2b3b47');
  r(134, 30, 52, 4, '#344756');
  r(134, 30, 52, 1, '#4d6577');
  r(112, 42, 18, 6, '#22303a');
  r(190, 42, 18, 6, '#22303a');
  r(126, 20, 5, 16, '#2f404d');
  r(189, 20, 5, 16, '#2f404d');
  r(144, 40, 32, 24, '#0b1015');
  r(146, 42, 28, 22, '#3a2c17');
  r(149, 44, 22, 20, '#6b4d22');
  r(152, 46, 16, 18, '#9a7232');
  r(116, 44, 3, 2, '#ff6668');
  r(201, 44, 3, 2, '#6cf08a');
  // 천장 등과 빛줄기
  for (const x of [28, 92, 228, 292]) {
    r(x - 9, 5, 18, 3, '#0a1015');
    r(x - 8, 7, 16, 2, '#ffe2ad');
    g.globalAlpha = 0.05;
    for (let i = 0; i < 8; i++) r(x - 9 - i * 2, 9 + i * 8, 18 + i * 4, FLOOR - 9 - i * 8, '#ffe2ad');
    g.globalAlpha = 1;
  }
  // 왼쪽 무기 선반과 오른쪽 보급 상자
  r(10, 48, 44, 26, '#0f181f');
  r(10, 48, 44, 1, '#33485a');
  for (let i = 0; i < 7; i++) {
    r(14 + i * 6, 52, 2, 17, '#3d4b55');
    r(13 + i * 6, 62, 4, 4, '#54483a');
  }
  for (const [x, y, w] of [[258, 58, 22], [282, 52, 26], [266, 46, 18]] as const) {
    r(x, y, w, FLOOR - y, '#3c4a35');
    r(x, y, w, 1, '#5d6f50');
    r(x + w / 2 - 2, y + 4, 4, 3, '#c9b36a');
  }
  // 바닥: 앞으로 올수록 밝고, 줄 맞춤 표시가 있다
  for (let y = FLOOR; y < H; y++) r(0, y, W, 1, y < FLOOR + 8 ? '#141d24' : y < FLOOR + 20 ? '#19242c' : '#1e2a33');
  r(0, FLOOR, W, 1, '#0a1015');
  for (let x = -40; x < W + 40; x += 40) {
    for (let y = FLOOR + 1; y < H; y++) r(Math.round(W / 2 + (x - W / 2) * (1 + (y - FLOOR) / 60)), y, 1, 1, '#24323d');
  }
  for (let x = 6; x < W; x += 16) r(x, FLOOR + 24, 9, 2, '#8a6b2c');
  return c;
}

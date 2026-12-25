// 분대 화면의 그림 (결정 90): 출격 대기 격납고 배경과 대원 전신. 모두 코드로 그린 자체 도안이다.
// 전신은 장비 창과 같은 그리기 함수(drawSoldierFigure)를 써서 병과·방어구·총이 전장에서 보던 그대로다.
import { fatigueStage } from '../../content/fatigue';
import type { SoldierRecord } from '../../squad/contract';
import { soldierGun } from '../base/model';
import { recordMarks } from '../enhanced/marks';
import { gearOf } from '../enhanced/sources';
import { armorTierOf } from '../soldier/armorLook';
import { officerGrade } from '../soldier/officerLook';
import { activeSpriteBank } from '../sprites';
import { drawSoldierFigure } from '../squadView';

/** 전신 그림 영역 (월드 단위, 도트 하나 = 2). 총이 몸 밖으로 나오는 만큼 옆이 넓다 */
const FIG_W = 60;
const FIG_H = 48;
const W = 320;
const H = 110;
const FLOOR = 74;

/**
 * 대원 전신: 작전 화면과 같은 몸에 지금 든 총을 내려 들고 선다. 분대 메뉴와 출격 준비의 분대 단추가 함께 쓴다(크기는 CSS).
 * 부상 중이면 무릎을 꿇고 총을 내려놓으며, 지치면 머리 옆에 땀방울이 보인다(지침 1개, 탈진 2개).
 */
export function memberFigure(s: SoldierRecord): HTMLCanvasElement {
  // 기갑병은 몸이 두 배 가까이 커서 도트를 절반 크기로 그려 같은 자리에 담는다
  const marks = recordMarks(s.enhance);
  const mech = s.enhance?.mech;
  const suit = marks?.mech;
  const k = suit ? 2 : 1;
  const c = document.createElement('canvas');
  c.width = FIG_W * k;
  c.height = FIG_H * k;
  c.className = 'sq-figure';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (!g) return c;
  g.imageSmoothingEnabled = false;
  const stage = fatigueStage(s.fatigue).id;
  drawSoldierFigure(g, activeSpriteBank(), {
    id: s.id,
    name: s.name,
    classId: s.classId,
    tier: s.loadout.weaponTier,
    armor: armorTierOf(s.loadout.armor),
    gun: soldierGun(s),
    gene: marks?.gene,
    officer: officerGrade(s.rank),
    psi: marks?.psi,
    ...(mech && suit ? { mech: { look: { stage: suit, classId: s.classId, tier: mech.weaponTier, gear: gearOf(mech.picks), officer: officerGrade(s.rank) }, dash: null, flame: null, hatch: 0, repair: 0 } } : {}),
    x: (FIG_W * k) / 2,
    y: suit ? 60 : FIG_H / 2,
    radius: 14,
    hp: 1,
    maxHp: 1,
    life: 'active',
    faceX: 0,
    faceY: 1,
    aimX: 0.88,
    aimY: 0.48,
    moving: false,
    hitFlash: false,
    firing: false,
    carrying: false,
    carrierId: null,
    bleedLeft: 0,
    bleedMax: 0,
    stabilized: false,
    leader: false,
    ...(s.status === 'wounded' ? { act: { kind: 'heal' as const, k: 0.5 } } : {}),
  });
  const drops = stage === 'exhausted' ? [[44, 6], [48, 12]] : stage === 'tired' ? [[44, 8]] : [];
  g.scale(k, k);
  for (const [x, y] of drops) {
    g.fillStyle = '#0b1119';
    g.fillRect(x - 2, y, 6, 8);
    g.fillStyle = '#8fd3ff';
    g.fillRect(x, y, 2, 2);
    g.fillRect(x, y + 2, 2, 4);
  }
  return c;
}

/** 분대원이 한 줄로 선 작은 그림 (출격 준비의 분대 고르기 단추) */
export function squadLineup(members: readonly SoldierRecord[]): HTMLElement {
  const row = document.createElement('span');
  row.className = 'sq-lineup';
  row.setAttribute('aria-hidden', 'true');
  for (const s of members) row.append(memberFigure(s));
  return row;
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

// 건설·완공 순간 연출 (결정 57 4번). 이전 배치와 새 배치를 비교해 바뀐 칸에 짧은 연출을 띄운다.
// 연출용 난수는 게임 RNG 와 분리한다(해시만 쓴다). prefers-reduced-motion 이면 만들지 않는다.
import { GRID_COLS, GRID_FLOORS } from '../../content/facilities';
import type { BaseLayout } from '../../meta/facilities';
import { cellStatus, type CellPhase } from './model';
import { CELL_H, CELL_W, MONO, type Pen, TOKEN, U, hash } from './pixel';

export type BaseFxKind = 'order' | 'digStart' | 'buildStart' | 'dug' | 'built' | 'damaged' | 'repairStart' | 'repaired';

export interface BaseFx {
  kind: BaseFxKind;
  floor: number;
  col: number;
  /** 시작 시각 (그리기와 같은 초 단위 t) */
  start: number;
}

const DURATION: Record<BaseFxKind, number> = { order: 0.8, digStart: 1.3, buildStart: 1.3, dug: 1.4, built: 2.0, damaged: 1.6, repairStart: 1.3, repaired: 2.0 };

/** 칸 상태 변화 → 연출 종류 */
function fxFor(prev: CellPhase, next: CellPhase): BaseFxKind | null {
  if (prev === next) return null;
  if (next === 'built') return 'built';
  if ((prev === 'digging' || prev === 'digWait') && (next === 'empty' || next === 'building' || next === 'buildWait')) return 'dug';
  if (next === 'digging') return 'digStart';
  if (next === 'building') return 'buildStart';
  if ((prev === 'rock' && next === 'digWait') || (prev === 'empty' && next === 'buildWait')) return 'order';
  return null;
}

/** 두 배치를 비교해 새 연출 목록을 만든다. 다른 기지(날짜가 거꾸로 감)면 비운다 */
export function diffLayouts(prev: BaseLayout | null, next: BaseLayout, now: number): BaseFx[] {
  if (!prev || next.day < prev.day) return [];
  const out: BaseFx[] = [];
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const a = cellStatus(prev, floor, col);
      const b = cellStatus(next, floor, col);
      let kind = fxFor(a.phase, b.phase);
      // 같은 완공 시설의 손상·수리 변화 (기지 방어전 [잠정])
      if (!kind && a.phase === 'built' && b.phase === 'built' && a.facility === b.facility) {
        const repairing = (s: typeof a): boolean => s.job?.kind === 'repair' && s.job.active;
        if (!a.damaged && b.damaged) kind = 'damaged';
        else if (a.damaged && !b.damaged) kind = 'repaired';
        else if (b.damaged && !repairing(a) && repairing(b)) kind = 'repairStart';
      }
      if (kind) out.push({ kind, floor, col, start: now });
    }
  }
  return out;
}

/** 끝난 연출을 걸러 낸다 */
export function liveFx(list: BaseFx[], now: number): BaseFx[] {
  return list.filter((f) => now - f.start < DURATION[f.kind] && now >= f.start - 0.05);
}

/** 완공 직후 방 조명이 켜지는 중인가 (0 = 꺼짐 ~ 1 = 다 켜짐). 해당 없으면 1 */
export function lightUp(list: BaseFx[], floor: number, col: number, now: number): number {
  const f = list.find((x) => (x.kind === 'built' || x.kind === 'repaired') && x.floor === floor && x.col === col);
  if (!f) return 1;
  const k = (now - f.start) / 0.9;
  if (k >= 1) return 1;
  // 형광등이 깜빡이며 켜진다
  const flick = [0, 0.6, 0, 0.8, 0.3, 1][Math.min(5, Math.floor(k * 6))];
  return flick;
}

/** 칸 원점 펜에 연출 하나를 그린다 */
export function drawFx(p: Pen, f: BaseFx, now: number): void {
  const age = now - f.start;
  const k = Math.min(1, Math.max(0, age / DURATION[f.kind]));
  const seed = hash(f.floor, f.col, 31);
  switch (f.kind) {
    case 'order': {
      // 점선 틀이 바깥에서 안으로 조여 든다
      const inset = Math.round((1 - k) * 4);
      p.alpha(-inset, -inset, CELL_W + inset * 2, 1, TOKEN.caution, 1 - k);
      p.alpha(-inset, CELL_H + inset - 1, CELL_W + inset * 2, 1, TOKEN.caution, 1 - k);
      p.alpha(-inset, -inset, 1, CELL_H + inset * 2, TOKEN.caution, 1 - k);
      p.alpha(CELL_W + inset - 1, -inset, 1, CELL_H + inset * 2, TOKEN.caution, 1 - k);
      break;
    }
    case 'digStart':
    case 'repairStart':
    case 'buildStart': {
      // 흙먼지가 터져 퍼지고, 경고 줄이 번쩍인다
      for (let i = 0; i < 10; i++) {
        const ang = ((hash(seed, i) % 628) / 100) * 1;
        const r = 4 + k * (10 + (hash(seed, i, 2) % 8));
        const x = Math.round(CELL_W / 2 + Math.cos(ang) * r * 1.3);
        const y = Math.round(CELL_H - 8 + Math.sin(ang) * r * 0.6 - k * 6);
        const s = 2 + Math.round(k * 3);
        p.alpha(x, y, s, s, '#b8a084', 0.7 * (1 - k));
      }
      if (f.kind !== 'digStart' && k < 0.5 && Math.floor(age * 10) % 2 === 0) p.alpha(0, 0, CELL_W, CELL_H, TOKEN.caution, 0.18);
      popTag(p, f.kind === 'repairStart' ? '수리 시작' : '착공', TOKEN.caution, k);
      break;
    }
    case 'dug': {
      // 마지막 흙이 무너져 내리고 먼지가 가라앉는다
      for (let i = 0; i < 12; i++) {
        const x = 2 + (hash(seed, i, 3) % (CELL_W - 4));
        const y = Math.round(2 + k * (CELL_H - 8) * (0.5 + (hash(seed, i, 4) % 50) / 100));
        p.alpha(x, y, 2, 2, '#8a7458', 0.8 * (1 - k));
      }
      p.alpha(1, 1, CELL_W - 2, CELL_H - 2, '#c8b090', 0.25 * (1 - k));
      popTag(p, '굴착 완료', TOKEN.caution, k);
      break;
    }
    case 'damaged': {
      // 충격: 붉은 번쩍임 두 번, 바깥으로 튀는 파편, 흔들리는 틀
      if (k < 0.45 && Math.floor(age * 9) % 2 === 0) p.alpha(0, 0, CELL_W, CELL_H, TOKEN.risk, 0.3);
      const shake = k < 0.3 ? (Math.floor(age * 30) % 2 ? 1 : -1) : 0;
      p.alpha(-1 + shake, -1, CELL_W + 2, 1, TOKEN.risk, 1 - k);
      p.alpha(-1 + shake, CELL_H, CELL_W + 2, 1, TOKEN.risk, 1 - k);
      for (let i = 0; i < 12; i++) {
        const ang = (hash(seed, i, 7) % 628) / 100;
        const r = 3 + k * (12 + (hash(seed, i, 8) % 10));
        const x = Math.round(CELL_W / 2 + Math.cos(ang) * r * 1.4);
        const y = Math.round(CELL_H / 2 + Math.sin(ang) * r * 0.7 + k * k * 10);
        p.alpha(x, y, 2, 2, i % 3 ? '#6a625a' : '#ff9a3d', 1 - k);
      }
      popTag(p, '손상', TOKEN.risk, k);
      break;
    }
    case 'repaired':
    case 'built': {
      // 조명이 들어온 뒤 빛 고리가 퍼지고 반짝임이 흩어진다
      if (age > 0.9) {
        const kk = Math.min(1, (age - 0.9) / 1.1);
        const grow = Math.round(kk * 6);
        p.alpha(-grow, -grow, CELL_W + grow * 2, 1, TOKEN.safe, 1 - kk);
        p.alpha(-grow, CELL_H + grow - 1, CELL_W + grow * 2, 1, TOKEN.safe, 1 - kk);
        p.alpha(-grow, -grow, 1, CELL_H + grow * 2, TOKEN.safe, 1 - kk);
        p.alpha(CELL_W + grow - 1, -grow, 1, CELL_H + grow * 2, TOKEN.safe, 1 - kk);
        for (let i = 0; i < 8; i++) {
          const x = hash(seed, i, 5) % CELL_W;
          const y = Math.round((hash(seed, i, 6) % CELL_H) - kk * 6);
          p.alpha(x, y, 1, 1, '#ffffff', 1 - kk);
          p.alpha(x - 1, y, 3, 1, TOKEN.safe, 0.5 * (1 - kk));
        }
      }
      popTag(p, f.kind === 'repaired' ? '수리 완료' : '완공', TOKEN.safe, k);
      break;
    }
  }
}

/** 칸 위로 튀어 오르는 꼬리표 */
function popTag(p: Pen, text: string, color: string, k: number): void {
  const g = p.g;
  const rise = k < 0.2 ? k / 0.2 : 1;
  const alpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
  const scale = k < 0.12 ? 1.25 : 1;
  g.save();
  g.globalAlpha *= alpha;
  g.font = `bold ${Math.round(11 * scale)}px ${MONO}`;
  g.textBaseline = 'middle';
  const w = Math.ceil(g.measureText(text).width) + 10;
  const cx = (p.ox + CELL_W / 2) * U;
  const cy = (p.oy + CELL_H / 2 - rise * 6) * U;
  g.fillStyle = '#06080b';
  g.fillRect(Math.round(cx - w / 2) - 2, Math.round(cy - 9), w + 4, 18);
  g.fillStyle = '#0d1418';
  g.fillRect(Math.round(cx - w / 2), Math.round(cy - 7), w, 14);
  g.fillStyle = color;
  g.fillRect(Math.round(cx - w / 2), Math.round(cy - 7), 3, 14);
  g.fillText(text, Math.round(cx - w / 2) + 6, Math.round(cy) + 0.5);
  g.restore();
}

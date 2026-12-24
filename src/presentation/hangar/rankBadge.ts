// 파일럿 계급장 (결정 89): 날개와 가운데 표식. 계급이 오를수록 날개가 길어지고 줄이 늘며, 에이스는 금빛 별이다. 자체 도안이다.
import { Plate } from '../art/paint';
import { PILOT_RANKS } from '../../content/pilots';
import { plateCanvas } from './stage';

const W = 27;
const H = 13;
const SILVER = ['#5d6c78', '#9fb0bc', '#e6eef3'] as const;
const GOLD = ['#8a5a1c', '#e0a23a', '#ffe08a'] as const;

/** 계급장 그림 (순수 계산) */
export function renderRankBadge(rank: number): Plate {
  const p = new Plate(W, H);
  const r = Math.max(0, Math.min(PILOT_RANKS.length - 1, Math.floor(rank)));
  const [lo, mid, hi] = r >= 4 ? GOLD : SILVER;
  const cx = 13;
  // 날개: 신임은 없고, 계급마다 2px 씩 길어진다
  const span = r === 0 ? 0 : 3 + r * 2;
  for (let i = 0; i < span; i++) {
    const h = Math.max(1, 4 - Math.floor((i * 4) / Math.max(1, span)));
    for (const x of [cx - 3 - i, cx + 3 + i]) {
      p.rect(x, 3, 1, h, mid);
      p.rect(x, 3, 1, 1, hi);
      if (i % 2) p.rect(x, 3 + h - 1, 1, 1, lo);
    }
  }
  if (r === PILOT_RANKS.length - 1) {
    // 에이스: 별
    for (const [y, half] of [[0, 0], [1, 0], [2, 1], [3, 4], [4, 3], [5, 2], [6, 3], [7, 3]] as const) p.rect(cx - half, y, half * 2 + 1, 1, y < 4 ? hi : mid);
    p.rect(cx, 7, 1, 1, lo);
  } else {
    p.rect(cx - 2, 1, 5, 6, lo);
    p.rect(cx - 1, 2, 3, 4, mid);
    p.rect(cx - 1, 2, 3, 1, hi);
  }
  // 아래 줄: 부조종 1 · 조종 2 · 선임 3 · 편대장 1(금) · 에이스 2(금)
  const bars = [0, 1, 2, 3, 1, 2][r];
  for (let i = 0; i < bars; i++) p.rect(cx - 3, 8 + i * 2, 7, 1, hi);
  return p;
}

/** 계급장 캔버스 (그림 1px = 화면 2px) */
export function pilotRankBadge(rank: number): HTMLCanvasElement {
  const c = plateCanvas(renderRankBadge(rank), 2, 'pilot-rank');
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', `계급 ${PILOT_RANKS[Math.max(0, Math.min(PILOT_RANKS.length - 1, rank))]}`);
  return c;
}

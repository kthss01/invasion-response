// 공생 겔 통 (강화 병사 09): 작전에 놓이는 통. 남음 · 얻는 중 · 부서짐이 모양부터 다르다.
//   남음 = 틀에 선 코발트 통, 바닥에 남은 시간만큼 줄어드는 네모 테 / 얻는 중 = 겔 높이가 내려가고 막대가 찬다 /
//   부서짐 = 유리가 깨지고 웅덩이가 식는다(빛 없음). 단색 사각형만 쓴다 (04 성능 문서: 새 그라데이션 금지).
import { PIXEL } from '../../content/visuals';
import { visualSettings } from '../visualSettings';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
const INK = '#07070c';
const GEL = '#5a8cff';
const GEL_DARK = '#2b47a8';
const PEARL = '#e6f0ff';

/** 규칙 세션이 넘기는 통 하나. 상태 모양은 분담 노트에 적어 둔 제안이다 [잠정] */
export interface GelCanView {
  x: number;
  y: number;
  state: 'ready' | 'taking' | 'broken';
  /** 부서질 때까지 남은 시간의 비율 0~1 */
  left: number;
  /** 얻기 진행 0~1 */
  take: number;
}

export function drawGelCan(ctx: CanvasRenderingContext2D, c: GelCanView, time: number): void {
  const x = snap(c.x);
  const y = snap(c.y);
  const r = (dx: number, dy: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx * PX, y + dy * PX, w * PX, h * PX);
  };
  if (c.state === 'broken') {
    // 식은 웅덩이, 깨진 유리, 휜 틀
    r(-10, 3, 20, 5, '#1a2552');
    r(-7, 2, 15, 7, '#1a2552');
    r(-5, 4, 9, 2, '#2f3f7d');
    r(-6, 0, 12, 6, INK);
    r(-5, 1, 10, 4, '#39434d');
    r(-5, 1, 10, 1, '#6b7884');
    for (const [dx, h] of [[-5, 5], [-2, 3], [2, 6], [4, 2]] as const) {
      r(dx - 1, -h, 3, h + 1, INK);
      r(dx, -h + 1, 1, h, '#8fa6b8');
    }
    for (const [dx, dy] of [[-9, 0], [8, 1], [10, 6], [-11, 6], [6, 9]] as const) r(dx, dy, 2, 1, '#b9cbd8');
    return;
  }
  const still = visualSettings().reduceMotion;
  // 바닥 테: 남은 시간만큼만 남는다. 끝나갈수록 깜빡인다 (목표 고리는 둥글고 금색이라 모양과 색이 다르다)
  const hurry = c.left < 0.3 && !still && Math.floor(time * 6) % 2 === 0;
  const half = 15;
  const total = half * 8;
  let run = Math.round(total * Math.max(0, Math.min(1, c.left)));
  for (const [sx, sy, dx, dy] of [[-half, -9, 1, 0], [half, -9, 0, 1], [half, 11, -1, 0], [-half, 11, 0, -1]] as const) {
    const len = dx !== 0 ? half * 2 : 20;
    const n = Math.min(run, len);
    run -= n;
    if (n <= 0) break;
    const x0 = Math.min(sx, sx + dx * n);
    const y0 = Math.min(sy, sy + dy * n);
    r(x0 - 1, y0 - 1, Math.abs(dx * n) + 3, Math.abs(dy * n) + 3, 'rgba(7, 7, 12, 0.55)');
    r(x0, y0, Math.abs(dx * n) + 1, Math.abs(dy * n) + 1, hurry ? PEARL : GEL);
  }
  // 그림자와 틀
  r(-7, 7, 15, 3, 'rgba(0, 0, 0, 0.45)');
  r(-8, -13, 16, 21, INK);
  r(-7, -12, 14, 3, '#8d9aa6');
  r(-7, -12, 14, 1, '#c4ced7');
  r(-7, 4, 14, 3, '#59636f');
  r(-7, 4, 14, 1, '#8d9aa6');
  r(-3, -15, 6, 2, INK);
  r(-2, -14, 4, 1, '#59636f');
  // 유리와 겔 (얻는 동안 높이가 내려간다)
  r(-6, -9, 12, 13, '#101a3a');
  const level = Math.round(12 * (1 - Math.max(0, Math.min(1, c.take))));
  if (level > 0) {
    r(-6, 4 - level, 12, level, GEL_DARK);
    r(-5, 4 - level, 9, level, GEL);
    r(-6, 4 - level, 12, 1, PEARL);
    for (let i = 0; i < 3; i++) {
      const k = still ? i / 3 : (time * 0.35 + i / 3) % 1;
      const by = Math.round(2 - k * (level - 2));
      if (by > 4 - level) r(-4 + i * 3, by, 2, 2, PEARL);
    }
  }
  r(-5, -8, 1, 11, 'rgba(255, 255, 255, 0.45)');
  for (const e of [-7, 6]) r(e, -9, 1, 13, '#59636f');
  if (c.state === 'taking') {
    // 통에서 빠져나와 위로 오르는 겔 방울과 진행 막대
    for (let i = 0; i < 4 && !still; i++) {
      const k = (time * 1.3 + i / 4) % 1;
      r(-4 + ((i * 5) % 9), Math.round(-16 - k * 9), 1, 2, k < 0.6 ? PEARL : GEL);
    }
    r(-10, 13, 20, 4, INK);
    r(-9, 14, 18, 2, '#26323e');
    r(-9, 14, Math.round(18 * Math.min(1, c.take)), 2, PEARL);
  }
}

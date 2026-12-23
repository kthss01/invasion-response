// 공생 겔 통 (강화 병사 09): 작전에 놓이는 통. 남음 · 얻는 중 · 부서짐이 모양부터 다르다.
//   남음 = 틀에 선 코발트 통 / 얻는 중 = 겔 높이가 내려가고 방울이 오른다 (머무는 원과 남은 초는 gelView.ts) /
//   부서짐 = 유리가 깨지고 웅덩이가 식는다(빛 없음). 단색 사각형만 쓴다 (04 성능 문서: 새 그라데이션 금지).
import { PIXEL } from '../../content/visuals';
import { visualSettings } from '../visualSettings';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
const INK = '#07070c';
const GEL = '#5a8cff';
const GEL_DARK = '#2b47a8';
const PEARL = '#e6f0ff';

export interface GelCanView {
  x: number;
  y: number;
  state: 'ready' | 'taking' | 'broken';
  /** 곧 부서진다: 뚜껑 등이 붉게 깜빡인다 */
  hurry: boolean;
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
  // 그림자와 틀
  r(-7, 7, 15, 3, 'rgba(0, 0, 0, 0.45)');
  r(-8, -13, 16, 21, INK);
  r(-7, -12, 14, 3, '#8d9aa6');
  r(-7, -12, 14, 1, '#c4ced7');
  r(-7, 4, 14, 3, '#59636f');
  r(-7, 4, 14, 1, '#8d9aa6');
  r(-3, -15, 6, 2, INK);
  r(-2, -14, 4, 1, c.hurry && (still || Math.floor(time * 6) % 2 === 0) ? '#ff6b4a' : '#59636f');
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
    // 통에서 빠져나와 위로 오르는 겔 방울
    for (let i = 0; i < 4 && !still; i++) {
      const k = (time * 1.3 + i / 4) % 1;
      r(-4 + ((i * 5) % 9), Math.round(-16 - k * 9), 1, 2, k < 0.6 ? PEARL : GEL);
    }
  }
}

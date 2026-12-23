// 응답회가 쓰러질 때의 연막: 무릎을 꿇은 자리에서 회백색 뭉치가 피어올라 몸을 가리고, 걷히면 아무것도 남지 않는다.
import { PIXEL } from '../../content/visuals';

/** frame = 무릎 꿇는 장면 하나의 길이, 몸은 gone 까지 fade 초 동안 옅어지고, 연막은 end 에 걷힌다 (초) */
export const VANISH = { frame: 0.13, gone: 0.95, fade: 0.35, smokeFrom: 0.3, end: 1.35 };
const P = PIXEL.wuPerPx;
const SMOKE = ['#6d6a62', '#a39f93', '#cfcabb'];
/** 뭉치 자리: [가로, 세로, 크기, 늦게 피는 정도] (반지름 배수) */
const PUFFS = [
  [-0.7, 0.5, 0.75, 0],
  [0.7, 0.45, 0.8, 0.08],
  [0, 0.7, 0.95, 0.04],
  [-0.4, -0.3, 0.8, 0.2],
  [0.45, -0.45, 0.75, 0.26],
  [0, -1.0, 0.65, 0.34],
] as const;

/** 픽셀 원판 */
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const n = Math.max(1, Math.round(r / P));
  const cx = Math.round(x / P);
  const cy = Math.round(y / P);
  for (let j = -n; j <= n; j++) {
    const w = Math.round(Math.sqrt(n * n + n - j * j));
    ctx.fillRect((cx - w) * P, (cy + j) * P, (w * 2 + 1) * P, P);
  }
}

/** t = 쓰러진 뒤 지난 시간(초), radius = 판정 반지름 */
export function drawVanish(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, t: number): void {
  if (t < VANISH.smokeFrom) return;
  const span = VANISH.end - VANISH.smokeFrom;
  for (let layer = 0; layer < SMOKE.length; layer++) {
    ctx.fillStyle = SMOKE[layer];
    for (const [px, py, size, late] of PUFFS) {
      const k = (t - VANISH.smokeFrom - late) / (span - late);
      if (k <= 0 || k >= 1) continue;
      // 빠르게 부풀고 천천히 졸아들며 위로 떠오른다
      const grow = k < 0.35 ? k / 0.35 : 1 - ((k - 0.35) / 0.65) ** 2;
      const r = radius * size * grow * (1 - layer * 0.27);
      if (r < P * 0.75) continue;
      ctx.globalAlpha = 0.85 * Math.min(1, (1 - k) * 2.5);
      disc(ctx, x + px * radius - layer * P, y + py * radius - k * radius * 1.1 - layer * P, r);
    }
  }
  ctx.globalAlpha = 1;
}

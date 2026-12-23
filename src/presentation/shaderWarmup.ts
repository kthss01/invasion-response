// 처음 쓰면 화면이 끊기는 그리기 방식을 게임을 켤 때 미리 한 번씩 그려 둔다.
// 브라우저는 그라데이션을 새 조합(도형 종류 × 투명도 유무)으로 처음 그릴 때 GPU 셰이더를 컴파일하느라 0.1~0.3초를 멈춘다.
// 전투 중 첫 예광탄이 나올 때 끊기던 원인이다 (docs/architecture/04-performance.md "첫 사용 끊김"). 단색과 그림 붙이기는 비용이 없다.
// 결과는 브라우저가 저장하므로 멈춤은 처음 켤 때뿐이다. 지상 전투에 새 그라데이션 조합을 쓰면 STEPS 에 더하고 scripts/perf-hitch.mjs 로 확인한다.

/** 화면 색이 바뀌지 않는 거의 투명한 검정 (1/255) */
const FAINT = 'rgba(0, 0, 0, 0.004)';
const CLEAR = 'rgba(0, 0, 0, 0)';
/** 그리는 자리의 한 변 (캔버스 픽셀, 왼쪽 위 모서리) */
const SIZE = 48;
const MID = SIZE / 2;

/** 둥근 끝 그라데이션 획: 예광탄, 우회 무리의 꼬리 */
function gradientStroke(ctx: CanvasRenderingContext2D): void {
  const g = ctx.createLinearGradient(8, 8, 40, 30);
  g.addColorStop(0, CLEAR);
  g.addColorStop(1, FAINT);
  ctx.strokeStyle = g;
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(40, 30);
  ctx.stroke();
}

/** 안쪽 반지름이 0인 것과 아닌 것도 서로 다른 셰이더다. 전투에서 쓰는 것은 모두 0이 아니다 */
function radial(ctx: CanvasRenderingContext2D): CanvasGradient {
  const g = ctx.createRadialGradient(MID, MID, MID * 0.3, MID, MID, MID);
  g.addColorStop(0, FAINT);
  g.addColorStop(1, CLEAR);
  return g;
}

/** 방사 그라데이션 사각형: 비네트, 밤, 피격 테두리 */
function radialRect(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = radial(ctx);
  ctx.fillRect(0, 0, SIZE, SIZE);
}

/** 방사 그라데이션 부채꼴: 사주경계 시야 */
function radialFan(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = radial(ctx);
  ctx.beginPath();
  ctx.moveTo(MID, MID);
  ctx.arc(MID, MID, MID, 0.2, 1.4);
  ctx.closePath();
  ctx.fill();
}

/** [그리는 함수, globalAlpha]. 투명도가 1인 것과 아닌 것은 서로 다른 셰이더다 */
const STEPS: readonly (readonly [(ctx: CanvasRenderingContext2D) => void, number])[] = [
  [gradientStroke, 1],
  [gradientStroke, 0.9],
  [radialRect, 1],
  [radialRect, 0.9],
  [radialFan, 1],
];

export const WARMUP_STEPS = STEPS.length;

/** i 번째 방식을 그린다 (한 프레임에 하나씩 부른다). 다 끝났으면 아무것도 하지 않고 false */
export function warmUpShader(ctx: CanvasRenderingContext2D, i: number): boolean {
  const step = STEPS[i];
  if (!step) return false;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = step[1];
  step[0](ctx);
  ctx.restore();
  return true;
}

/** HUD 준비 조각을 두는 시간(ms). 브라우저가 한 번 그리면 충분하다 */
const DOM_WARM_MS = 500;

/**
 * HUD(DOM)도 같다: 대원 능력 아이콘의 쿨다운 테두리(squadBar.css .sb-ab)가 쓰는 원뿔 그라데이션이 출격 순간 0.2초를 멈추게 했다.
 * 같은 모양을 화면 왼쪽 위에 잠깐 두었다 지운다. opacity 로 숨기거나 둥근 모서리·그림자를 빼면 다른 셰이더가 되어 소용이 없으므로,
 * 색만 타이틀 배경과 비슷한 어두운 색으로 둔다.
 */
export function warmUpHudShader(root: HTMLElement): void {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:2px;top:2px;width:16px;height:16px;border-radius:2px;pointer-events:none;z-index:999;background:conic-gradient(#05080b 200deg,#06090c 200deg);box-shadow:0 0 0 1px #05080b';
  root.append(box);
  setTimeout(() => box.remove(), DOM_WARM_MS);
}

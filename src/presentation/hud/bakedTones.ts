// HUD 그림의 어두운 판·흑백 판을 미리 굽는다. CSS filter·opacity·rotate 는 전투 중 처음 나올 때 화면이 끊겨서 쓰지 않는다
// (docs/architecture/04-performance.md "첫 사용 끊김", 확인: scripts/hud-hitch.mjs)

/** 흑백 초상. tone = 밝기, sash = 전사 표시인 검은 사선 띠 */
export function greyPortrait(src: HTMLCanvasElement, tone: number, sash: boolean): HTMLCanvasElement {
  if (src.width === 0) return src;
  const out = document.createElement('canvas');
  out.className = src.className;
  Object.assign(out.dataset, src.dataset); // 초상 키 (검사와 다시 그리기 판단에 쓰인다)
  const w = (out.width = src.width);
  const h = (out.height = src.height);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return src;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  greyPixels(img.data, w, h, tone, sash);
  ctx.putImageData(img, 0, 0);
  return out;
}

/** greyPortrait 의 픽셀 계산 (순수 함수). 띠는 왼쪽 아래에서 오른쪽 위로 35도 */
export function greyPixels(px: Uint8ClampedArray, w: number, h: number, tone: number, sash: boolean): void {
  const nx = Math.sin((35 * Math.PI) / 180);
  const ny = Math.cos((35 * Math.PI) / 180);
  for (let i = 0; i < px.length; i += 4) {
    const at = i / 4;
    const x = (at % w) + 0.5 - w / 2;
    const y = Math.floor(at / w) + 0.5 - h * 0.44;
    const band = sash && Math.abs(x * nx + y * ny) < h * 0.0875;
    const v = band ? 0 : (px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722) * tone;
    px[i] = px[i + 1] = px[i + 2] = v;
    if (band) px[i + 3] = 255;
  }
}

/** 쿨다운 중(어둡게)이나 다 쓴 능력·못 쓰는 장비(잿빛)에 보일 아이콘. 클래스 off 를 붙여 두고 CSS 가 바꿔 보인다 */
export function dimIcon(icon: HTMLCanvasElement, spent: boolean): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.className = 'off';
  off.width = icon.width;
  off.height = icon.height;
  const ctx = off.getContext('2d');
  if (!ctx) return off;
  ctx.drawImage(icon, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = spent ? 'rgba(24, 28, 31, 0.72)' : 'rgba(5, 9, 11, 0.5)';
  ctx.fillRect(0, 0, off.width, off.height);
  return off;
}

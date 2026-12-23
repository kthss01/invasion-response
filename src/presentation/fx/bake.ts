// 이펙트용 구운 그림: 픽셀 원판, 얼룩, 숫자. 처음 쓸 때 한 번만 만들고 drawImage 로 재사용한다.
import { PIXEL } from '../../content/visuals';
import { hash2 } from '../shapes';

type Canvas = HTMLCanvasElement;

function make(w: number, h: number): { c: Canvas; x: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, x: c.getContext('2d')! };
}

const PX = PIXEL.wuPerPx;
const discs = new Map<string, Canvas>();

/** 픽셀 원판 (가장자리는 체크무늬로 성기게). r = 아트 픽셀 반지름 */
function disc(color: string, r: number): Canvas {
  const key = `${color}|${r}`;
  let c = discs.get(key);
  if (c) return c;
  const m = make(r * 2, r * 2);
  m.x.fillStyle = color;
  const inner = r - Math.max(1, Math.round(r * 0.2));
  for (let y = 0; y < r * 2; y++) {
    const dy = y + 0.5 - r;
    const solid = Math.floor(Math.sqrt(Math.max(0, inner * inner - dy * dy)));
    if (solid > 0) m.x.fillRect(r - solid, y, solid * 2, 1);
    const edge = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    for (let d = solid; d < edge; d++) {
      if ((r + d + y) % 2 === 0) m.x.fillRect(r + d, y, 1, 1);
      if ((r - d - 1 + y) % 2 === 0) m.x.fillRect(r - d - 1, y, 1, 1);
    }
  }
  c = m.c;
  discs.set(key, c);
  return c;
}

/** 월드 반지름 r 의 원판. 늘려 그리지 않고 크기별로 구워 픽셀 크기를 늘 같게 한다 (10-art-direction 3절) */
export function drawDisc(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number): void {
  let px = Math.round(r / PX);
  if (px <= 0) return;
  if (px > 8) px = Math.round(px / 2) * 2; // 큰 원판은 두 픽셀 단위로 묶어 종류 수를 줄인다
  const w = px * PX;
  ctx.drawImage(disc(color, px), Math.round(x / PX) * PX - w, Math.round(y / PX) * PX - w, w * 2, w * 2);
}

export const SPLAT_VARIANTS = 6;
/** 구워 두는 얼룩 반지름 (아트 픽셀) */
const SPLAT_SIZES = [6, 8, 11, 15, 20, 28, 40] as const;
const splats = new Map<string, Canvas>();

/** 바닥 얼룩: 가운데 덩어리 + 방울. 시드로 정한 모양 6종 */
function splat(color: string, variant: number, r: number): Canvas {
  const key = `${color}|${variant}|${r}`;
  let c = splats.get(key);
  if (c) return c;
  const m = make(r * 2, r * 2);
  m.x.fillStyle = color;
  for (let y = 0; y < r * 2; y++) {
    let run = -1;
    for (let x = 0; x <= r * 2; x++) {
      const a = Math.atan2(y + 0.5 - r, x + 0.5 - r);
      const edge = r * (0.46 + Math.sin(a * 3 + variant * 1.7) * 0.11 + Math.sin(a * 5 + variant) * 0.08);
      const inside = x < r * 2 && Math.hypot(x + 0.5 - r, y + 0.5 - r) < edge;
      if (inside && run < 0) run = x;
      if (!inside && run >= 0) {
        m.x.fillRect(run, y, x - run, 1);
        run = -1;
      }
    }
  }
  for (let k = 0; k < 7; k++) {
    const h = hash2(variant * 31 + 7, k);
    const a = (h % 628) / 100;
    const d = r * (0.62 + ((h >>> 10) % 30) / 100);
    const w = Math.max(1, Math.round(r * (0.07 + ((h >>> 16) % 8) / 100)));
    m.x.fillRect(Math.round(r + Math.cos(a) * d), Math.round(r + Math.sin(a) * d), w, w);
  }
  c = m.c;
  splats.set(key, c);
  return c;
}

export function drawSplat(ctx: CanvasRenderingContext2D, color: string, variant: number, x: number, y: number, r: number): void {
  const want = r / PX;
  const px = SPLAT_SIZES.find((v) => v >= want) ?? SPLAT_SIZES[SPLAT_SIZES.length - 1];
  const w = px * PX;
  ctx.drawImage(splat(color, variant, px), Math.round(x / PX) * PX - w, Math.round(y / PX) * PX - w, w * 2, w * 2);
}

// ─── 숫자: 작은 글꼴 3×5, 큰 글꼴 5×7. 둘 다 아트 픽셀 1배로 그린다 ───

export type NumberFont = 'small' | 'large';
interface FontDef {
  w: number;
  h: number;
  rows: readonly string[];
}
/** 숫자마다 위에서 아래로 한 줄씩 (16진수 비트열, 왼쪽이 높은 비트) */
const FONTS: Record<NumberFont, FontDef> = {
  small: { w: 3, h: 5, rows: ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71122', '75757', '75717'] },
  large: {
    w: 5,
    h: 7,
    rows: ['e|11|13|15|19|11|e', '4|c|4|4|4|4|e', 'e|11|1|6|8|10|1f', 'e|11|1|6|1|11|e', '2|6|a|12|1f|2|2', '1f|10|1e|1|1|11|e', 'e|10|10|1e|11|11|e', '1f|1|2|4|8|8|8', 'e|11|11|e|11|11|e', 'e|11|11|f|1|1|e'],
  },
};
const digitSheets = new Map<string, Canvas>();

function digitSheet(font: NumberFont, color: string): Canvas {
  const key = `${font}|${color}`;
  let c = digitSheets.get(key);
  if (c) return c;
  const f = FONTS[font];
  const m = make((f.w + 2) * 10, f.h + 2);
  for (const outline of [true, false]) {
    m.x.fillStyle = outline ? '#000' : color;
    f.rows.forEach((row, d) => {
      const lines = (font === 'small' ? [...row] : row.split('|')).map((v) => parseInt(v, 16));
      lines.forEach((bits, y) => {
        for (let x = 0; x < f.w; x++) {
          if (!(bits & (1 << (f.w - 1 - x)))) continue;
          if (outline) m.x.fillRect(d * (f.w + 2) + x, y, 3, 3);
          else m.x.fillRect(d * (f.w + 2) + x + 1, y + 1, 1, 1);
        }
      });
    });
  }
  c = m.c;
  digitSheets.set(key, c);
  return c;
}

/** 숫자를 (x, y) 중심에 그린다 */
export function drawNumber(ctx: CanvasRenderingContext2D, value: number, x: number, y: number, font: NumberFont, color: string): void {
  const text = String(Math.max(0, Math.round(value)));
  const sheet = digitSheet(font, color);
  const f = FONTS[font];
  const cw = f.w + 2;
  const ch = f.h + 2;
  let cx = Math.round((x - numberWidth(value, font) / 2) / PX) * PX;
  const top = Math.round((y - (ch * PX) / 2) / PX) * PX;
  for (let i = 0; i < text.length; i++) {
    ctx.drawImage(sheet, (text.charCodeAt(i) - 48) * cw, 0, cw, ch, cx, top, cw * PX, ch * PX);
    cx += (f.w + 1) * PX;
  }
}

/** 숫자 폭 (월드 단위, 배치용) */
export function numberWidth(value: number, font: NumberFont): number {
  return (String(Math.max(0, Math.round(value))).length * (FONTS[font].w + 1) + 1) * PX;
}

const labels = new Map<string, Canvas>();
const LABEL_RES = 3;

/** 짧은 문구를 구워 (x, y) 중심에 그린다 (매 프레임 strokeText 를 부르지 않도록) */
export function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  const key = `${text}|${size}|${color}`;
  let c = labels.get(key);
  if (!c) {
    const m = make(Math.ceil(size * (text.length + 1.5) * LABEL_RES), Math.ceil(size * 1.7 * LABEL_RES));
    m.x.scale(LABEL_RES, LABEL_RES);
    m.x.font = `900 ${size}px 'Cascadia Mono', 'D2Coding', Consolas, monospace`;
    m.x.textAlign = 'center';
    m.x.textBaseline = 'middle';
    m.x.lineJoin = 'round';
    m.x.lineWidth = Math.max(3, size * 0.2);
    m.x.strokeStyle = '#000';
    const cx = m.c.width / LABEL_RES / 2;
    const cy = m.c.height / LABEL_RES / 2;
    m.x.strokeText(text, cx, cy);
    m.x.fillStyle = color;
    m.x.fillText(text, cx, cy);
    c = m.c;
    labels.set(key, c);
  }
  const w = c.width / LABEL_RES;
  const h = c.height / LABEL_RES;
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, x - w / 2, y - h / 2, w, h);
  ctx.imageSmoothingEnabled = smooth;
}

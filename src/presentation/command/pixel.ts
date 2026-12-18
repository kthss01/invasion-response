// 픽셀 아이콘·표장 그리기: 문자 격자(rows) + 팔레트 → 굵은 외곽선이 붙은 픽셀 그림.
// 카툰 느낌을 살짝 더하기 위해 채워진 칸 둘레(8방향)에 진한 외곽선을 자동으로 두른다(분대 설계 11절).
// 그림 정의(icons.ts)는 DOM 없이 검사할 수 있고, 실제 그리기는 이 파일의 함수를 부를 때만 document 를 쓴다.

export interface PixelArt {
  /** 같은 길이의 문자열 줄. '.' 은 투명 */
  rows: readonly string[];
  palette: Readonly<Record<string, string>>;
}

export const OUTLINE = '#05080a';

/** 외곽선 칸 판정: 비어 있고 8방향 이웃 중 채워진 칸이 있으면 외곽선 */
export function outlineMask(rows: readonly string[]): boolean[][] {
  const h = rows.length;
  const w = rows[0]?.length ?? 0;
  const filled = (x: number, y: number): boolean => y >= 0 && y < h && x >= 0 && x < w && rows[y][x] !== '.';
  const out: boolean[][] = [];
  for (let y = -1; y <= h; y++) {
    const line: boolean[] = [];
    for (let x = -1; x <= w; x++) {
      let edge = false;
      if (!filled(x, y)) for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if (filled(x + dx, y + dy)) edge = true;
      line.push(edge);
    }
    out.push(line);
  }
  return out;
}

/** 픽셀 그림을 캔버스로 그린다 (외곽선 1칸 여백 포함). scale 은 한 칸의 화면 픽셀 수 */
export function pixelCanvas(art: PixelArt, scale = 3, outline = OUTLINE): HTMLCanvasElement {
  const h = art.rows.length;
  const w = art.rows[0]?.length ?? 0;
  const c = document.createElement('canvas');
  c.width = (w + 2) * scale;
  c.height = (h + 2) * scale;
  const g = c.getContext('2d');
  if (!g) return c;
  const mask = outlineMask(art.rows);
  g.fillStyle = outline;
  mask.forEach((line, y) => line.forEach((on, x) => on && g.fillRect(x * scale, y * scale, scale, scale)));
  art.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = art.palette[row[x]];
      if (!color) continue;
      g.fillStyle = color;
      g.fillRect((x + 1) * scale, (y + 1) * scale, scale, scale);
    }
  });
  return c;
}

const urlCache = new Map<string, string>();

/** 같은 그림·배율은 data URL 을 한 번만 만든다 */
export function pixelUrl(key: string, art: PixelArt, scale = 3): string {
  const k = `${key}@${scale}`;
  let url = urlCache.get(k);
  if (!url) {
    url = pixelCanvas(art, scale).toDataURL();
    urlCache.set(k, url);
  }
  return url;
}

/** 픽셀 그림 <img>. 장식용이면 alt 를 비운다 */
export function pixelImg(key: string, art: PixelArt, scale = 3, className = 'px-icon', alt = ''): HTMLImageElement {
  const img = document.createElement('img');
  img.className = className;
  img.src = pixelUrl(key, art, scale);
  img.alt = alt;
  img.draggable = false;
  img.width = (art.rows[0].length + 2) * scale;
  img.height = (art.rows.length + 2) * scale;
  return img;
}

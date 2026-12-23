// 그림 층 이름 → 그리는 함수, 층을 한 번 구워 두는 저장소.
import { STAGE_H, STAGE_MARGIN, STAGE_W, type LayerArt, type PrologueScene } from '../scenes';
import { BASE } from './base';
import { FRONT } from './front';
import { canvasOf, type Painter } from './kit';
import { POST } from './post';
import { RAID } from './raid';
import { SIGNAL } from './signal';
import { SORTIE } from './sortie';

export const PAINTERS: Readonly<Record<LayerArt, Painter>> = { ...SIGNAL, ...RAID, ...FRONT, ...BASE, ...POST, ...SORTIE };

/** 층 하나를 여백까지 포함한 캔버스로 굽는다. 장면의 pixel 이 2면 절반 크기로 굽고 두 배로 보인다 */
export function bakeLayer(art: LayerArt, pixel: PrologueScene['pixel']): HTMLCanvasElement {
  const w = STAGE_W / pixel;
  const h = STAGE_H / pixel;
  const m = STAGE_MARGIN / pixel;
  const { canvas, g } = canvasOf(w + m * 2, h + m * 2);
  g.translate(m, m);
  PAINTERS[art]({ g, w, h, m });
  return canvas;
}

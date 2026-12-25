// 비행체 탐지 카드와 비행체 브리핑의 그림 띠: 밤하늘의 비행체와 크기를 견줄 요격기.
// 그리는 코드(contactSceneArt.ts)는 프롤로그·공중전 그림 도구를 쓰므로 처음 띠를 만들 때만 내려받는다. 캔버스는 바로 돌려주고 준비되면 채운다.
// 같은 급·같은 상태의 그림은 한 번만 굽는다.
import './contactScene.css';
import type { UfoClass } from '../../squad/contract';
import type { ContactView } from './model';

/** 그림 크기 (그림 px): 카드의 넓은 띠, 브리핑의 좁은 띠 */
const WIDTHS = { wide: 316, narrow: 166 } as const;
const H = 96;
const baked = new Map<string, HTMLCanvasElement>();
let art: Promise<typeof import('./contactSceneArt')> | null = null;

function paint(target: HTMLCanvasElement, src: HTMLCanvasElement): void {
  target.getContext('2d')?.drawImage(src, 0, 0);
  target.dataset.ready = '1';
}

/** 탐지 그림 캔버스 (화면에서 두 배). identified 가 false 면 검은 윤곽만 그린다 */
export function contactCanvas(ufoClass: UfoClass, identified: boolean, size: keyof typeof WIDTHS = 'wide'): HTMLCanvasElement {
  const W = WIDTHS[size];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.className = `contact-pic is-${size}`;
  canvas.setAttribute('aria-hidden', 'true');
  const key = `${ufoClass}|${identified ? 1 : 0}|${size}`;
  const hit = baked.get(key);
  if (hit) {
    paint(canvas, hit);
    return canvas;
  }
  art ??= import('./contactSceneArt');
  void art.then((m) => {
    let src = baked.get(key);
    if (!src) {
      src = document.createElement('canvas');
      src.width = W;
      src.height = H;
      const g = src.getContext('2d');
      if (!g) return;
      g.imageSmoothingEnabled = false;
      m.paintContact(g, ufoClass, identified, W);
      baked.set(key, src);
    }
    paint(canvas, src);
  });
  return canvas;
}

/** 요격기 길이를 1로 본 비행체의 크기 [잠정]: 공중전의 모선 반지름 ÷ 요격기 길이의 절반 */
const SIZE: Record<UfoClass, number> = { scoutSmall: 1.2, scoutLarge: 1.4, abductor: 1.6, transport: 1.9, warship: 2, command: 2.1, hunter: 1.3 };

/** 그림 옆에 적는 한 줄: 아는 급이면 크기 비교, 모르면 모른다고 */
export function contactNote(c: Pick<ContactView, 'ufoClass' | 'identified'>): string {
  return c.identified === false ? '처음 보는 급 · 윤곽만 잡혔다' : `요격기의 약 ${SIZE[c.ufoClass]}배 크기`;
}

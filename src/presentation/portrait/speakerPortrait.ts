// 말하는 사람의 초상 캔버스 (사건 카드 64px, 소식 알림·월간 보고 32px). 그림은 speakerArt.ts 가 만들고 여기서는 한 번 구워 복사한다.
import type { SpeakerId } from '../../content/commandLines';
import { SPEAKER_PX, renderSpeaker } from './speakerArt';

const baked = new Map<SpeakerId, HTMLCanvasElement>();

function source(id: SpeakerId): HTMLCanvasElement {
  let c = baked.get(id);
  if (!c) {
    c = document.createElement('canvas');
    c.width = SPEAKER_PX;
    c.height = SPEAKER_PX;
    c.getContext('2d')?.putImageData(new ImageData(renderSpeaker(id), SPEAKER_PX, SPEAKER_PX), 0, 0);
    baked.set(id, c);
  }
  return c;
}

/** 새 초상 캔버스. size 는 화면 크기(px)이고 32의 정수배만 쓴다 (64 = 카드, 32 = 알림) */
export function speakerPortrait(id: SpeakerId, size: 32 | 64 = 64): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.className = `speaker-face speaker-${id}`;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.dataset.speaker = id;
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d');
  if (g) {
    g.imageSmoothingEnabled = false;
    g.drawImage(source(id), 0, 0, size, size);
  }
  return canvas;
}

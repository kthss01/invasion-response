// 사건 카드 머리의 장면 그림 [잠정]. 상황 사건과 이야기 브리핑은 전투 현장이 없어 여기서 따로 그린다.
// 그림이 없는 열쇠면 null 이고, 카드는 글만 보인다.
// 캔버스는 바로 돌려주고, 그리는 코드(eventArt/)는 처음 쓰일 때 내려받아 그 캔버스에 그린다.
import { STORY_BRIEFS } from '../../content/commandLines';
import { INCIDENTS } from '../../content/incidents';
import { visualSettings } from '../visualSettings';

/** 장면 열쇠: 상황 사건은 src/content/incidents.ts 의 id, 이야기 브리핑은 `story-<장 번호>` */
export type EventArtKey = string;

/** 도트 크기. 카드는 정수 배(1배·2배)로만 키운다 */
export const EVENT_ART_W = 320;
export const EVENT_ART_H = 112;
/** 움직이는 부분의 빠르기 (초당 프레임) */
const FPS = 6;

export function eventArtKeys(): string[] {
  return [...INCIDENTS.map((d) => d.id), ...Object.keys(STORY_BRIEFS).map((n) => `story-${n}`)];
}

type Art = typeof import('./eventArt/index');
let loading: Promise<Art> | undefined;
/** 구워 둔 바탕 (같은 카드를 다시 열 때 다시 그리지 않는다) */
const baked = new Map<string, HTMLCanvasElement>();

export function eventArt(key: EventArtKey): HTMLCanvasElement | null {
  if (!eventArtKeys().includes(key)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = EVENT_ART_W;
  canvas.height = EVENT_ART_H;
  canvas.style.imageRendering = 'pixelated';
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#05080d';
  g.fillRect(0, 0, EVENT_ART_W, EVENT_ART_H);
  loading ??= import('./eventArt/index');
  void loading.then((art) => play(art, key, canvas, g));
  return canvas;
}

function play(art: Art, key: string, canvas: HTMLCanvasElement, g: CanvasRenderingContext2D): void {
  const scene = art.SCENES[key];
  if (!scene) return;
  let base = baked.get(key);
  if (!base) {
    base = art.bakeScene(scene);
    baked.set(key, base);
  }
  const still = base;
  art.drawFrame(g, still, scene, 0);
  const frames = scene.frames ?? 1;
  if (!scene.live || frames < 2 || visualSettings().reduceMotion) return;
  let f = 0;
  let shown = false;
  let waited = 0;
  // 카드가 닫혀 캔버스가 문서에서 빠지면 멈춘다. 문서에 붙기를 기다리는 것은 5초까지다
  const timer = window.setInterval(() => {
    if (canvas.isConnected) shown = true;
    else if (shown || ++waited > FPS * 5) return window.clearInterval(timer);
    else return;
    const next = visualSettings().reduceMotion ? 0 : (f + 1) % frames;
    if (next === f) return;
    f = next;
    art.drawFrame(g, still, scene, f);
  }, 1000 / FPS);
}

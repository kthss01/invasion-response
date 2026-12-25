// 장면 재생기: 장면 그림 여러 장은 멈춰 있고, 가리키거나 초점이 간 한 장만 움직인다.
// - 화면에 보이기 시작한 그림만 멈춘 그림(still)을 굽고, 한 프레임에 6ms 까지만 쓴다.
// - 움직이는 것은 늘 하나다: 가리킨 그림이 먼저고, 없으면 autoplay 로 만든 그림이 움직인다.
// - 화면 밖이거나 문서에서 떨어지면 그리지 않는다. 움직임 줄이기(visualSettings)면 늘 멈춘 그림이다.
// - 무기·탄 그림은 스프라이트 묶음이 있어야 나오므로, 준비될 때까지 기다렸다가 그린다.
import './stage.css';
import { activeSpriteBank } from '../sprites';
import { onVisualSettings, visualSettings } from '../visualSettings';
import { CanvasStage } from './canvasStage';
import { findScene } from './scenes';
import { STAGE_H, STAGE_W, box, paintScene, type SceneArt } from './stage';

/** 움직일 때 1초에 그리는 장수 */
const FPS = 12;
/** 한 프레임에 멈춘 그림을 굽는 데 쓰는 시간 상한 (ms) */
const BUDGET_MS = 6;
/** 스프라이트를 끈 설정이면 묶음이 끝내 오지 않는다. 이만큼 기다린 뒤에는 있는 대로 그린다 (ms) */
const BANK_WAIT_MS = 2000;
/** 되풀이의 이음매에서 화면이 어두워지는 정도(0~1)와 그 길이(초, 이음매의 앞뒤로) [잠정] */
const SEAM_DIP = 0.8;
const SEAM_SEC = 2 / FPS;

export interface SceneCanvasOpt {
  /** 160×90 (1배)로 보인다. 없으면 칸이 넉넉할 때 320×180 (2배) */
  small?: boolean;
  /** 가리키지 않아도 움직인다. 한 화면에 큰 그림 하나에만 쓴다 (다른 그림을 가리키는 동안은 그쪽이 움직인다) */
  autoplay?: boolean;
}

interface Card {
  el: HTMLCanvasElement;
  art: SceneArt;
  stage: CanvasStage;
  /** 멈춘 그림을 구웠다 */
  ready: boolean;
  /** 화면에 보이는가 (아직 모르면 null) */
  seen: boolean | null;
  auto: boolean;
  /** 문서에 붙은 적이 있다 */
  attached: boolean;
}

/** 아직 그리지 않은 장면의 자리: 빈 바닥에 물음표 */
const MISSING: Omit<SceneArt, 'id'> = {
  loop: 2,
  still: 0,
  draw(s) {
    for (const [x, y, w, h] of [[76, 36, 8, 2], [82, 38, 2, 5], [79, 43, 3, 2], [79, 45, 2, 3], [79, 51, 2, 2]] as const) box(s, '#3a3b48', x, y, w, h);
  },
};

/** 확인용 집계 (E2E 가 읽는다) */
export const scenePlayerStats = { stills: 0, frames: 0 };

const cards = new WeakMap<HTMLCanvasElement, Card>();
const queue: Card[] = [];
let autos: Card[] = [];
let draining = false;
let pointed: Card | null = null;
let playing: Card | null = null;
let raf = 0;
let startedAt = 0;
let lastFrame = -1;
let askedAt = -1;

/** 스프라이트 묶음이 준비됐는가 (오래 기다렸으면 없는 채로 그린다) */
function bankReady(): boolean {
  if (activeSpriteBank()?.set) return true;
  if (askedAt < 0) askedAt = performance.now();
  return performance.now() - askedAt > BANK_WAIT_MS;
}

function paint(c: Card, t: number): void {
  paintScene(c.stage, c.art, t);
}

function still(c: Card): void {
  paint(c, c.art.still);
  c.ready = true;
  scenePlayerStats.stills++;
}

function drain(): void {
  draining = false;
  if (!bankReady()) {
    setTimeout(schedule, 100);
    return;
  }
  const t0 = performance.now();
  while (queue.length > 0 && performance.now() - t0 < BUDGET_MS) {
    const c = queue.shift()!;
    if (c.el.isConnected && c !== playing) still(c);
  }
  schedule();
}

function schedule(): void {
  if (draining || queue.length === 0) return;
  draining = true;
  if (document.hidden) setTimeout(drain, 16);
  else requestAnimationFrame(drain);
}

const usable = (c: Card): boolean => c.el.isConnected && c.seen !== false;

/** 지금 움직여야 할 그림: 가리킨 것이 먼저, 없으면 보이는 autoplay 그림 */
function wanted(): Card | null {
  if (visualSettings().reduceMotion) return null;
  if (pointed && usable(pointed)) return pointed;
  autos = autos.filter((c) => c.el.isConnected || !c.attached);
  return autos.find(usable) ?? null;
}

function sync(): void {
  const next = wanted();
  if (next === playing) return;
  const prev = playing;
  playing = next;
  if (prev) {
    prev.el.classList.remove('playing');
    if (prev.el.isConnected && bankReady()) still(prev);
  }
  if (!next) return;
  next.el.classList.add('playing');
  startedAt = performance.now();
  lastFrame = -1;
  if (!raf) raf = requestAnimationFrame(tick);
}

function tick(now: number): void {
  raf = 0;
  const c = playing;
  if (!c) return;
  if (c.el.isConnected) c.attached = true;
  else if (c.attached) {
    // 다시 그려져 문서에서 떨어졌다
    if (pointed === c) pointed = null;
    playing = null;
    sync();
    return;
  }
  const frame = Math.floor(((now - startedAt) / 1000) * FPS);
  if (frame !== lastFrame && bankReady()) {
    lastFrame = frame;
    const t = (frame / FPS) % c.art.loop;
    paint(c, t);
    // 되풀이의 이음매: 끝과 처음의 두세 장을 바닥색으로 덮어, 쓰러진 적이 다시 나타나는 곳이 튀지 않고 장면이 바뀌듯 넘어간다
    const dip = SEAM_DIP * (1 - Math.min(t, c.art.loop - t) / SEAM_SEC);
    if (dip > 0) {
      c.stage.globalAlpha = dip;
      box(c.stage, '#1b1c25', 0, 0, STAGE_W, STAGE_H);
      c.stage.globalAlpha = 1;
    }
    c.ready = true;
    scenePlayerStats.frames++;
  }
  raf = requestAnimationFrame(tick);
}

const watcher =
  typeof IntersectionObserver === 'undefined'
    ? null
    : new IntersectionObserver((list) => {
        for (const e of list) {
          const c = cards.get(e.target as HTMLCanvasElement);
          if (!c) continue;
          c.seen = e.isIntersecting;
          if (c.seen) c.attached = true;
          if (c.seen && !c.ready && !queue.includes(c)) queue.push(c);
        }
        schedule();
        sync();
      });

onVisualSettings(sync);

/**
 * 장면 그림 한 장 (class "scene-pic", data-scene = id). 뜻은 옆의 글이 전하므로 보조 기술에는 숨긴다.
 * host(카드·단추)를 가리키거나 초점을 주면 이 장면이 움직이고, 떠나면 멈춘 그림으로 돌아간다. host 가 없으면 그림 자신이 host 다.
 * 아직 그리지 않은 id 면 물음표가 찍힌 빈 바닥이 나온다 (data-missing).
 */
export function sceneCanvas(id: string, host?: HTMLElement, opt: SceneCanvasOpt = {}): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = STAGE_W;
  el.height = STAGE_H;
  el.className = opt.small ? 'scene-pic small' : 'scene-pic';
  el.dataset.scene = id;
  el.setAttribute('aria-hidden', 'true');
  const found = findScene(id);
  if (!found) el.dataset.missing = '';
  const c: Card = { el, art: found ?? { id, ...MISSING }, stage: new CanvasStage(el.getContext('2d')!), ready: false, seen: null, auto: opt.autoplay === true, attached: false };
  cards.set(el, c);
  if (c.auto) autos.push(c);
  if (watcher) watcher.observe(el);
  else {
    queue.push(c);
    schedule();
  }
  const h = host ?? el;
  h.addEventListener('pointerenter', () => playScene(el));
  h.addEventListener('focusin', () => playScene(el));
  h.addEventListener('pointerleave', () => pointed === c && stopScene());
  h.addEventListener('focusout', () => pointed === c && stopScene());
  return el;
}

/** 이 그림을 움직인다 (고른 카드처럼 가리키지 않아도 움직여야 할 때). 움직임 줄이기면 아무 일도 없다 */
export function playScene(el: HTMLCanvasElement): void {
  pointed = cards.get(el) ?? null;
  sync();
}

/** 가리킨 그림을 멈춘 그림으로 되돌린다. autoplay 그림이 보이면 그쪽이 다시 움직인다 */
export function stopScene(): void {
  pointed = null;
  sync();
}

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slScenes: unknown }).__slScenes = { stats: scenePlayerStats, playing: () => playing?.el.dataset.scene ?? null };
}

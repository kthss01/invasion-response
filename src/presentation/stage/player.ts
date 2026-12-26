// 장면 재생기: 장면 그림 여러 장은 멈춰 있고, 가리키거나 초점이 간 한 장만 움직인다.
// - 화면에 보이기 시작한 그림만 멈춘 그림(still)을 굽고, 한 프레임에 6ms 까지만 쓴다.
// - 움직이는 것은 보통 하나다: 가리킨 그림이 먼저고, 없으면 autoplay 로 만든 그림이 움직인다.
// - 견주어 보는 그림 묶음(group)은 같은 시계로 함께 움직인다. 다른 그림을 가리켜도 묶음은 멈추지 않는다.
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
/**
 * 이음매의 앞뒤 그림이 다른 정도(seamGap)가 SEAM_FREE 아래면 덮지 않고, SEAM_FULL 부터 다 덮는다. 그 사이는 고르게 [잠정].
 * 끝이 처음과 거의 같게 끝나는 장면까지 어두워지면 깜박임만 남기 때문이다
 */
const SEAM_FREE = 0.02;
const SEAM_FULL = 0.07;

const gaps = new Map<string, number>();

/**
 * 되풀이의 끝(마지막 장)과 처음(첫 장)이 얼마나 다른가: 색이 눈에 띄게 다른 점의 몫 (0~1).
 * 장면마다 한 번만 잰다 (두 장을 그려 견준다). 스프라이트 묶음이 준비된 뒤에 불러야 한다
 */
export function seamGap(art: SceneArt): number {
  const known = gaps.get(art.id);
  if (known !== undefined) return known;
  const one = document.createElement('canvas');
  one.width = STAGE_W;
  one.height = STAGE_H;
  const g = one.getContext('2d', { willReadFrequently: true })!;
  const stage = new CanvasStage(g);
  paintScene(stage, art, art.loop - 1 / FPS);
  const a = g.getImageData(0, 0, STAGE_W, STAGE_H).data;
  paintScene(stage, art, 0);
  const b = g.getImageData(0, 0, STAGE_W, STAGE_H).data;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++;
  const gap = n / (STAGE_W * STAGE_H);
  gaps.set(art.id, gap);
  return gap;
}

/**
 * 움직이기 시작한 지 sec 초 된 장에 덮을 어둠 (0~1).
 * 처음 가리켰을 때는 어두워지지 않는다 (첫 바퀴의 앞머리에는 넘어온 이음매가 없다). 앞뒤가 거의 같은 장면도 덮지 않는다
 */
export function seamDip(art: SceneArt, sec: number): number {
  const t = sec % art.loop;
  const near = Math.min(art.loop - t, sec < art.loop ? Infinity : t);
  if (near >= SEAM_SEC) return 0;
  const need = Math.min(1, Math.max(0, (seamGap(art) - SEAM_FREE) / (SEAM_FULL - SEAM_FREE)));
  return SEAM_DIP * need * (1 - near / SEAM_SEC);
}

export interface SceneCanvasOpt {
  /** 160×90 (1배)로 보인다. 없으면 칸이 넉넉할 때 320×180 (2배) */
  small?: boolean;
  /** 가리키지 않아도 움직인다. 한 화면에 큰 그림 하나에만 쓴다 (다른 그림을 가리키는 동안은 그쪽이 움직인다) */
  autoplay?: boolean;
  /**
   * 나란히 견주는 그림의 묶음 이름 (진급 화면의 두 능력). 같은 이름의 그림은 가리키지 않아도 같은 시계로 함께 움직인다.
   * 묶음의 그림은 가리켜도 혼자 움직이지 않는다 (host 를 주어도 듣지 않는다)
   */
  group?: string;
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
  /** 함께 움직이는 묶음 (없으면 혼자) */
  group: string | null;
  /** 문서에 붙은 적이 있다 */
  attached: boolean;
  /** 움직이기 시작한 때 (performance.now). 묶음은 같은 값을 쓴다 */
  startedAt: number;
  lastFrame: number;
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
let playing: Card[] = [];
let raf = 0;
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
    if (c.el.isConnected && !playing.includes(c)) still(c);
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

/** 지금 움직여야 할 그림: 가리킨 것이 먼저, 없으면 보이는 autoplay 그림. 그 그림이 묶음이면 묶음이 다 함께 움직이고, 가리킨 그림이 있어도 멈추지 않는다 */
function wanted(): Card[] {
  if (visualSettings().reduceMotion) return [];
  autos = autos.filter((c) => c.el.isConnected || !c.attached);
  const lead = autos.find(usable);
  const group = lead?.group ? autos.filter((c) => c.group === lead.group && usable(c)) : [];
  if (pointed && usable(pointed)) return group.includes(pointed) ? group : [pointed, ...group];
  if (group.length > 0) return group;
  return lead ? [lead] : [];
}

function sync(): void {
  const next = wanted();
  if (next.length === playing.length && next.every((c, i) => c === playing[i])) return;
  const prev = playing;
  playing = next;
  for (const c of prev) {
    if (next.includes(c)) continue;
    c.el.classList.remove('playing');
    if (c.el.isConnected && bankReady()) still(c);
  }
  const now = performance.now();
  for (const c of next) {
    if (prev.includes(c)) continue;
    c.el.classList.add('playing');
    // 묶음에 나중에 든 그림은 먼저 움직이던 짝의 시계를 따른다
    const mate = c.group ? prev.find((x) => x.group === c.group && next.includes(x)) : undefined;
    c.startedAt = mate ? mate.startedAt : now;
    c.lastFrame = -1;
  }
  if (next.length > 0 && !raf) raf = requestAnimationFrame(tick);
}

function tick(now: number): void {
  raf = 0;
  if (playing.length === 0) return;
  let gone = false;
  for (const c of playing) {
    if (c.el.isConnected) c.attached = true;
    else if (c.attached) gone = true;
  }
  if (gone) {
    // 다시 그려져 문서에서 떨어졌다
    if (pointed && !pointed.el.isConnected) pointed = null;
    playing = playing.filter((c) => c.el.isConnected || !c.attached);
    sync();
    if (playing.length > 0 && !raf) raf = requestAnimationFrame(tick);
    return;
  }
  const ready = bankReady();
  for (const c of playing) {
    const frame = Math.floor(((now - c.startedAt) / 1000) * FPS);
    if (frame === c.lastFrame || !ready) continue;
    c.lastFrame = frame;
    const t = (frame / FPS) % c.art.loop;
    paint(c, t);
    // 되풀이의 이음매: 끝과 처음의 두세 장을 바닥색으로 덮어, 쓰러진 적이 다시 나타나는 곳이 튀지 않고 장면이 바뀌듯 넘어간다
    const dip = seamDip(c.art, frame / FPS);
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
  const c: Card = { el, art: found ?? { id, ...MISSING }, stage: new CanvasStage(el.getContext('2d')!), ready: false, seen: null, auto: opt.autoplay === true || opt.group !== undefined, group: opt.group ?? null, attached: false, startedAt: 0, lastFrame: -1 };
  cards.set(el, c);
  if (c.auto) autos.push(c);
  if (watcher) watcher.observe(el);
  else {
    queue.push(c);
    schedule();
  }
  if (c.group) return el; // 묶음은 저절로 함께 움직인다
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
  (globalThis as unknown as { __slScenes: unknown }).__slScenes = { stats: scenePlayerStats, playing: () => playing[0]?.el.dataset.scene ?? null, playingAll: () => playing.map((c) => c.el.dataset.scene ?? '') };
}

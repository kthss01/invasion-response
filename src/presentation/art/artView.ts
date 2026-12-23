// 물건·연구 그림을 화면에 붙이는 캔버스 (결정 68). 그림은 itemArt·researchArt 의 순수 함수가 만들고 여기서는 굽고 기억만 한다.
// 그림 1px = 화면 2px (기지 단면도와 같은 픽셀 크기). 크기는 아래 ART_SIZE 를 쓰면 화면마다 픽셀 크기가 섞이지 않는다.
// 한 화면에 수십 장이 들어가므로 처음 보는 그림은 프레임마다 조금씩 굽는다(BUDGET_MS). 그동안은 빈 칸이 자리를 지켜 배치가 흔들리지 않는다.
import './art.css';
import { itemName } from '../../content/content';
import { findFacility, type FacilityId } from '../../content/facilities';
import { findItem } from '../../content/items';
import { CELL_H, CELL_W, Pen, U } from '../basebuild/pixel';
import { PALETTE, drawFacilityInterior, liftShaft, roomShell } from '../basebuild/rooms';
import { hasItemArt, renderItem } from './itemArt';
import { Plate, bake } from './paint';
import { alienLook, alienModel } from './alienModel';
import { renderResearch, researchArt, researchArtAlt } from './researchArt';

/** 그림 1px 이 차지하는 화면 픽셀 */
export const ART_SCALE = 2;

/** 표준 크기 [너비, 높이] (그림 px). 화면에서는 두 배 */
export const ART_SIZE = {
  /** 40×40: 비용 칩·좁은 줄 */
  icon: [20, 20],
  /** 56×56: 목록 한 줄 */
  thumb: [28, 28],
  /** 96×56: 총처럼 옆으로 긴 것의 목록 한 줄 */
  wide: [48, 28],
  /** 72×56: 연구 목록 한 줄 */
  scene: [36, 28],
  /** 176×112: 고른 품목 */
  large: [88, 56],
  /** 288×168: 고른 연구·연구 완료 */
  hero: [144, 84],
} as const satisfies Record<string, readonly [number, number]>;
export type ArtSize = keyof typeof ART_SIZE;

const CACHE_LIMIT = 400;
const cache = new Map<string, HTMLCanvasElement>();

const BUDGET_MS = 6;
interface Job {
  key: string;
  target: HTMLCanvasElement;
  make: () => Plate | null;
}
const queue: Job[] = [];
let scheduled = false;

function toCanvas(p: Plate): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = p.w;
  c.height = p.h;
  c.getContext('2d')?.putImageData(new ImageData(p.data, p.w, p.h), 0, 0);
  return c;
}

function paint(target: HTMLCanvasElement, src: HTMLCanvasElement): void {
  target.getContext('2d')?.drawImage(src, 0, 0);
  target.dataset.ready = '1';
}

function run(job: Job): void {
  let src = cache.get(job.key);
  if (!src) {
    const plate = job.make();
    if (!plate) return;
    src = toCanvas(plate);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    cache.set(job.key, src);
  }
  paint(job.target, src);
}

function drain(): void {
  scheduled = false;
  const t0 = performance.now();
  while (queue.length > 0 && performance.now() - t0 < BUDGET_MS) {
    const job = queue.shift()!;
    // 화면이 다시 그려져 버려진 칸은 건너뛴다
    if (job.target.isConnected || cache.has(job.key)) run(job);
  }
  schedule();
}

function schedule(): void {
  if (scheduled || queue.length === 0) return;
  scheduled = true;
  // 창이 가려져 있으면 rAF 가 멈추므로 타이머를 쓴다
  if (document.hidden) setTimeout(drain, 16);
  else requestAnimationFrame(drain);
}

function picture(key: string, w: number, h: number, className: string, alt: string, make: () => Plate | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.className = `art-pic ${className}`;
  c.style.width = `${w * ART_SCALE}px`;
  c.dataset.art = key;
  if (alt) {
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', alt);
  } else c.setAttribute('aria-hidden', 'true');
  const hit = cache.get(key);
  if (hit) paint(c, hit);
  else {
    queue.push({ key, target: c, make });
    schedule();
  }
  return c;
}

export interface PictureOptions {
  size?: ArtSize;
  className?: string;
  /** 옆에 이름이 이미 있으면 비워 둔다(기본). 그림만 있을 때 이름을 읽어 준다 */
  label?: boolean;
  /** 아직 만나지 못한 적: 실루엣만 */
  masked?: boolean;
}

/**
 * 품목 그림. id 는 재고·재료 키 그대로: 'gun_dmr_laser', 'armor_alloy', 'medkit', 'alloy', 'craft:ufo-nav',
 * 'artifact:comm-device', 'specimen:brute', 'captive:warden', 'weapon:trooper', 'satellite', 'foundry:mag-feed', 'part:air-laser'.
 * 배경은 투명하다. 그림이 없는 품목이면 null.
 */
export function itemPicture(id: string, o: PictureOptions = {}): HTMLCanvasElement | null {
  if (!hasItemArt(id)) return null;
  const size = o.size ?? (id.startsWith('gun_') ? 'wide' : 'thumb');
  const [w, h] = ART_SIZE[size];
  return picture(`item|${id}|${w}x${h}`, w, h, `art-item art-${size} ${o.className ?? ''}`.trim(), o.label ? (findItem(id)?.name ?? itemName(id)) : '', () => renderItem(id, w, h));
}

/** 연구 그림 (배경 장면 포함). 그림이 없는 연구면 null */
export function researchPicture(id: string, o: PictureOptions = {}): HTMLCanvasElement | null {
  if (!researchArt(id)) return null;
  const size = o.size ?? 'scene';
  const [w, h] = ART_SIZE[size];
  const masked = o.masked ?? false;
  return picture(`research|${id}|${w}x${h}${masked ? '|masked' : ''}`, w, h, `art-research art-${size} ${o.className ?? ''}`.trim(), o.label ? researchArtAlt(id, masked) : '', () => renderResearch(id, w, h, { masked }));
}

/**
 * 외계체 그림 (작전실 예상 적): 작전에서 만나는 것과 같은 몸을 선 자세로. look 은 외형 ID ('chaser', 'chaser@infested', 'warden', 'brood_mother' 등).
 * 모르는 외형이면 null. 아직 만나지 못한 적에는 부르지 않는다(모습을 드러내지 않는다)
 */
export function alienPicture(look: string, o: Pick<PictureOptions, 'size' | 'className'> = {}): HTMLCanvasElement | null {
  if (!alienLook(look)) return null;
  const size = o.size ?? 'thumb';
  const [w, h] = ART_SIZE[size];
  return picture(`alien|${look}|${w}x${h}`, w, h, `art-alien art-${size} ${o.className ?? ''}`.trim(), '', () => {
    const out = new Plate(w, h);
    out.blit(bake(alienModel(look, 'stand'), w, h, { pad: 2, body: true }), 0, 0);
    return out;
  });
}

export function hasFacilityArt(id: string): id is FacilityId {
  return Object.hasOwn(PALETTE, id);
}

/**
 * 시설 그림: 기지 단면도의 방을 이름표 없이 그대로 그린다 (90×66, 멈춘 그림). 모르는 시설이면 null.
 * 단면도도 픽셀 하나를 2px 로 그리므로 옆의 물건 그림과 픽셀 크기가 같다.
 */
export function facilityPicture(id: string, o: Pick<PictureOptions, 'className' | 'label'> = {}): HTMLCanvasElement | null {
  if (!hasFacilityArt(id)) return null;
  const key = `facility|${id}`;
  let src = cache.get(key);
  if (!src) {
    src = document.createElement('canvas');
    src.width = CELL_W * U;
    src.height = CELL_H * U;
    const g = src.getContext('2d');
    if (g) {
      const p = new Pen(g);
      if (id === 'lift') liftShaft(p, 1, true, 1);
      else {
        roomShell(p, PALETTE[id], 1);
        // 가동 중인 모습으로 그려야 무슨 방인지 알아보기 쉽다
        drawFacilityInterior(p, id, { t: 1, seed: 7, thermal: false, activity: { research: true, engineering: true, foundry: true, captives: 1 } });
      }
    }
    cache.set(key, src);
  }
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.className = `art-pic art-facility ${o.className ?? ''}`.trim();
  c.dataset.art = key;
  if (o.label) {
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', findFacility(id)?.name ?? id);
  } else c.setAttribute('aria-hidden', 'true');
  paint(c, src);
  return c;
}

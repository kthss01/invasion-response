// 진행 상황의 그림 한 칸: 진행 상황 화면과 지구본의 진행 띠가 함께 쓴다.
// 그림은 있는 절차 생성 그림(art/artView, 지휘소 픽셀 아이콘)을 쓰고, 굴착만 여기서 그린다.
import './pic.css';
import { facilityPicture, itemPicture, researchPicture } from '../art/artView';
import { ICONS, PAL, type IconId } from '../command/icons';
import { pixelImg, type PixelArt } from '../command/pixel';
import type { ProgressKind, ProgressPic } from './model';

/** 굴착: 흙을 파 내려가는 굴착기 머리와 파인 구멍 */
const DIG: PixelArt = {
  palette: PAL,
  rows: [
    '....sSs....',
    '....sws....',
    '...ysSsy...',
    'GGGGsSsGGGG',
    'AAAkSsSkAAA',
    'AAAkkSkkAAA',
    'AAAAkykAAAA',
    'AyAAAAAAAyA',
    'AAAAAyAAAAA',
  ],
};

/** 그림이 없을 때 대신 쓰는 지휘소 아이콘 */
const FALLBACK: Record<ProgressKind, IconId> = {
  research: 'lab',
  build: 'build',
  dig: 'build',
  repair: 'build',
  foundry: 'engineering',
  satellite: 'satellite',
  orbit: 'satellite',
  interceptor: 'hangar',
  craft: 'hangar',
  enhance: 'barracks',
  recruit: 'barracks',
  pilot: 'hangar',
  wound: 'medic',
};

export type PersonPicture = (pic: ProgressPic) => HTMLElement | null;

function inner(pic: ProgressPic, person: PersonPicture | undefined, kind: ProgressKind | undefined, scale: number): HTMLElement {
  if (pic.type === 'dig') return pixelImg('progress-dig', DIG, scale, 'px-icon');
  if (pic.type === 'icon') return pixelImg(pic.id, ICONS[pic.id], scale, 'px-icon');
  const art =
    pic.type === 'research' ? researchPicture(pic.id, { size: 'icon' }) : pic.type === 'facility' ? facilityPicture(pic.id) : pic.type === 'item' ? itemPicture(pic.id, { size: 'icon' }) : (person?.(pic) ?? null);
  if (art) return art;
  const id = kind ? FALLBACK[kind] : pic.type === 'research' ? 'lab' : pic.type === 'facility' ? 'build' : pic.type === 'item' ? 'engineering' : pic.type === 'soldier' ? 'barracks' : 'hangar';
  return pixelImg(id, ICONS[id], scale, 'px-icon');
}

/**
 * 그림 한 칸 (정사각형, 크기는 CSS 의 --pg-pic). 안의 그림은 칸에 맞춰 줄어든다.
 * 옆에 늘 이름이 있으므로 읽어 주지 않는다(aria-hidden).
 */
export function progressPic(pic: ProgressPic, o: { person?: PersonPicture; kind?: ProgressKind; scale?: number; className?: string } = {}): HTMLElement {
  const box = document.createElement('span');
  box.className = `pg-pic pg-pic-${pic.type}${o.className ? ` ${o.className}` : ''}`;
  box.setAttribute('aria-hidden', 'true');
  box.append(inner(pic, o.person, o.kind, o.scale ?? 2));
  return box;
}

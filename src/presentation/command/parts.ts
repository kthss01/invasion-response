// 지휘소 화면의 공용 조각: 요소·버튼·아이콘·공포 막대·작전 핀 표식. 지도 화면(view.ts)과 사건 카드(eventCard.ts)가 함께 쓴다.
import { ICONS, type IconId } from './icons';
import { CATEGORY_META, PANIC_MAX, panicLabel, type MissionCategory, type MissionOrigin, type MissionPinView, type PanicLevel } from './model';
import { pixelImg } from './pixel';

type Attrs = Record<string, string>;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string, attrs?: Attrs): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function button(label: string, onClick: () => void, className = '', disabled = false): HTMLButtonElement {
  const b = el('button', className || undefined, label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

export function icon(id: IconId, scale = 2, className = 'px-icon'): HTMLImageElement {
  return pixelImg(id, ICONS[id], scale, className);
}

/** 공포 6칸 막대 (0~5). 4는 주황, 5는 빨강 점멸(04 문서 3.3) */
export function panicBar(panic: PanicLevel, className = 'panic-bar'): HTMLElement {
  const bar = el('span', `${className} p${panic}`, undefined, { 'aria-label': `공포 ${panic} / ${PANIC_MAX}`, title: `공포 ${panic} · ${panicLabel(panic)}` });
  for (let i = 0; i <= PANIC_MAX; i++) bar.append(el('i', i <= panic && panic > 0 ? 'on' : i === 0 && panic === 0 ? 'calm' : undefined));
  return bar;
}

/** 핀 머리 글자 (한 글자 표식). 스토리는 장 번호를 쓴다 */
export const PIN_GLYPH: Record<MissionOrigin, string> = {
  story: '★',
  abduction: '납',
  terror: '테',
  crash: '추',
  debris: '잔',
  grounded: '불',
  landed: '착',
  council: '협',
  alienBase: '거',
  general: '!',
  rescue: '',
  supply: '자',
};

export function pinGlyph(p: MissionPinView): string {
  return p.origin === 'story' && p.chapter !== undefined ? String(p.chapter) : PIN_GLYPH[p.origin];
}

/** 모양 표식 (지도 핀·목록·범례가 같은 모양을 쓴다). cat = 분류(모양·기본 색), origin = 세부 색 */
export function pinMark(cat: MissionCategory, glyph: string | HTMLElement, origin?: MissionOrigin, className = 'pin-mark'): HTMLElement {
  const m = el('span', `${className} shape-${CATEGORY_META[cat].shape} cat-${cat}${origin ? ` pin-${origin}` : ''}`, undefined, { 'aria-hidden': 'true' });
  if (typeof glyph === 'string') {
    if (glyph) m.append(el('b', undefined, glyph));
  } else m.append(glyph);
  return m;
}

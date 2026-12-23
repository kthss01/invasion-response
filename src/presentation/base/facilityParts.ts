// 시설 네 화면(정비소·연구실·훈련소·병영)이 함께 쓰는 조각 (결정 57): 방 그림이 있는 머리, 비용과 부족, 조건 목록, 접힘 칸.
import { facilityPicture, itemPicture, type ArtSize } from '../art/artView';
import type { BaseActivity } from '../basebuild/model';
import { MATERIAL_NAMES, itemName } from '../../content/content';
import { facilityScene, type SceneRoom } from './facilityScene';
import { MATERIAL_ORDER, costEntries, costShort, sourceTexts, type BaseUiState, type BaseViewModel, type Cost, type RequirementView, type UnlockItemView } from './model';
import { button, el, type BaseCallbacks } from './viewParts';
import { abilityIconCanvas } from '../hud/abilityIcons';

export interface HeadStat {
  label: string;
  value: string;
  tone?: 'action' | 'safe' | 'risk' | 'caution' | 'tech' | 'ally';
}

/** 화면 머리: 방 그림 + 이름과 한 줄 설명 + 지금 상태 수치 */
export function facilityHead(room: 'engineering' | 'lab' | 'training' | 'barracks', title: string, sub: string, scenes: readonly SceneRoom[], stats: readonly HeadStat[], activity?: BaseActivity): HTMLElement {
  const head = el('div', 'base-head fac-head', undefined, { 'data-room': room });
  const text = el('div', 'fac-title');
  text.append(el('h2', undefined, title), el('p', 'subtitle', sub));
  const list = el('dl', 'fac-stats');
  for (const s of stats) {
    const cell = el('div');
    cell.append(el('dt', undefined, s.label), el('dd', s.tone ? `tone-${s.tone}` : undefined, s.value));
    list.append(cell);
  }
  head.append(facilityScene(scenes, activity), text, list);
  return head;
}

export type PictureSize = 'row' | 'large' | 'cell' | 'mini';
/** 화면 크기마다 원본: 그림 1px 이 화면 2·3·1·1px 이 되게 맞춘다 (facilities.css 의 .fac-pic 과 짝) */
const PICTURE_ART: Record<PictureSize, ArtSize> = { row: 'wide', large: 'large', cell: 'thumb', mini: 'icon' };

/** 품목 그림 칸 (결정 68). 이름은 늘 옆에 글자로 두므로 그림은 읽어 주지 않는다. 그림이 없으면 빈 칸이 배치를 지킨다 */
export function picture(key: string, size: PictureSize): HTMLElement {
  const box = el('span', `fac-pic ${size}`, undefined, { 'aria-hidden': 'true' });
  box.dataset.pic = key;
  const art = itemPicture(key, { size: PICTURE_ART[size] });
  if (art) box.append(art);
  return box;
}

/** 묶음 제목. count 는 오른쪽에 작은 수치로 */
export function groupHead(title: string, count?: string): HTMLElement {
  const h = el('div', 'fac-group');
  h.append(el('h3', undefined, title));
  if (count) h.append(el('span', 'fac-count', count));
  return h;
}

/** 재료 그림이 붙은 칩 */
export function costChip(key: string, className: string, text: string): HTMLElement {
  const chip = el('span', `${className} with-pic`);
  chip.append(picture(key, 'mini'), text);
  return chip;
}

/** 비용 칩. 모자라면 "보유 / 필요"로 적는다 */
export function costChips(cost: Cost, have: BaseViewModel['materials'], items: readonly [string, number][] = [], shortages?: BaseViewModel['shortages']): HTMLElement {
  const wrap = el('span', 'cost');
  const short = new Map(costShort(have, cost));
  for (const [m, n] of costEntries(cost)) {
    const lack = short.get(m);
    wrap.append(costChip(m, `chip mat-${m}${lack ? ' short' : ''}`, `${MATERIAL_NAMES[m]} ${lack ? `${n - lack} / ${n}` : n}`));
  }
  for (const [k, n] of items) {
    const s = shortages?.find((x) => x.key === k);
    const lack = s ? Math.max(0, n - s.have) : 0;
    wrap.append(costChip(k, `chip${lack ? ' short' : ''}`, `${itemName(k)} ${lack ? `${n - lack} / ${n}` : n}`));
  }
  if (!wrap.childElementCount) wrap.append(el('span', 'chip', '무료'));
  return wrap;
}

/** 모자란 재료마다 얻는 곳. 알려 줄 것이 없으면 null */
export function sourceList(vm: BaseViewModel, keys: readonly string[], max = 2): HTMLElement | null {
  const list = el('ul', 'fac-sources');
  for (const k of keys) {
    const src = sourceTexts(vm, k, max);
    if (src.length === 0) continue;
    const li = el('li');
    li.append(el('b', undefined, `${itemName(k)} 얻는 곳`), el('span', undefined, src.join(' / ')));
    list.append(li);
  }
  return list.childElementCount ? list : null;
}

/** 비용 가운데 지금 모자란 재료 키 */
export function shortKeys(vm: BaseViewModel, cost: Cost, items: readonly [string, number][] = []): string[] {
  const mats: string[] = costShort(vm.materials, cost).map(([m]) => m);
  const rest = items.filter(([k, n]) => (vm.shortages?.find((s) => s.key === k)?.have ?? n) < n).map(([k]) => k);
  return [...mats, ...rest];
}

/** 재료 표: 필요·보유·부족 */
export function costTable(cost: Cost, have: BaseViewModel['materials']): HTMLElement {
  const t = el('table', 'fac-cost');
  const head = el('tr');
  for (const h of ['재료', '필요', '보유', '부족']) head.append(el('th', undefined, h, { scope: 'col' }));
  t.append(head);
  for (const m of MATERIAL_ORDER) {
    const n = cost[m] ?? 0;
    if (n <= 0) continue;
    const lack = Math.max(0, n - have[m]);
    const tr = el('tr', lack ? 'short' : undefined);
    const mat = el('td');
    mat.append(picture(m, 'cell'), MATERIAL_NAMES[m]);
    tr.append(mat, el('td', undefined, String(n)), el('td', undefined, String(have[m])), el('td', undefined, lack ? String(lack) : '없음'));
    t.append(tr);
  }
  return t;
}

/** 조건 목록: 채운 것은 ✓, 못 채운 것은 ✗ 와 지금 상태 */
export function needList(needs: readonly RequirementView[]): HTMLElement {
  const ul = el('ul', 'fac-needs');
  for (const n of needs) {
    const li = el('li', n.met ? 'met' : 'unmet');
    li.append(el('i', undefined, n.met ? '✓' : '✗', { 'aria-label': n.met ? '충족' : '미충족' }), el('span', undefined, n.text));
    if (n.detail) li.append(el('small', undefined, n.detail));
    ul.append(li);
  }
  return ul;
}

/** 접힘 칸. 내용은 접혀 있어도 DOM 에 있다. 펼친 상태는 화면 상태(openFolds)에 남는다 */
export function fold(key: string, title: string, ui: Pick<BaseUiState, 'openFolds'>, cb: Pick<BaseCallbacks, 'onFold'>, body: readonly HTMLElement[]): HTMLElement {
  const d = el('details', 'fac-fold');
  d.dataset.fold = key;
  d.open = ui.openFolds?.includes(key) ?? false;
  const s = el('summary', 'fac-fold-head', title);
  s.addEventListener('click', (e) => {
    if (!cb.onFold) return;
    e.preventDefault(); // 열림 상태는 화면 상태가 정한다
    cb.onFold(key);
  });
  d.append(s, ...body);
  return d;
}

/** 진행 막대 */
export function meter(frac: number, className = ''): HTMLElement {
  const bar = el('div', `mini-bar wide ${className}`.trim());
  const fill = el('div', 'mini-fill');
  fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
  bar.append(fill);
  return bar;
}

/** 안내 카드: 무엇이 막혔고 어디로 가면 되는가 */
export function guideCard(tone: 'key' | 'alert', title: string, text: string, action?: { label: string; run: () => void; className?: string }): HTMLElement {
  const c = el('div', `ui-card is-${tone} fac-guide`);
  const t = el('div');
  t.append(el('strong', undefined, title), el('span', undefined, text));
  c.append(t);
  if (action) c.append(button(action.label, action.run, `ui-btn primary ${action.className ?? ''}`.trim()));
  return c;
}

/** 그림 한 칸 + 글. 그림이 없으면 점으로 자리를 지킨다 */
export function picLine(pic: HTMLElement | null, text: HTMLElement, className = ''): HTMLElement {
  const li = el('li', className || undefined);
  li.append(pic ?? el('span', 'research-dot'), text);
  return li;
}

/** 능력 아이콘을 품목 그림 자리에 */
function iconPic(id: string): HTMLElement | null {
  const c = abilityIconCanvas(id);
  c?.classList.add('fac-ability-icon');
  return c;
}

/** 연구가 여는 것 목록 (연구실 상세와 연구 완료 카드가 함께 쓴다). 없으면 null */
export function opensList(title: string, items: readonly UnlockItemView[]): HTMLElement | null {
  if (items.length === 0) return null;
  const box = el('div', 'research-sec research-opens');
  const ul = el('ul');
  for (const u of items) {
    const pic = u.item ? itemPicture(u.item, { size: 'icon' }) : u.facility ? facilityPicture(u.facility, { className: 'is-crop' }) : u.icon ? iconPic(u.icon) : null;
    const text = el('span', undefined, u.text);
    if (u.use) text.append(el('small', undefined, u.use));
    ul.append(picLine(pic, text));
  }
  box.append(el('b', undefined, title), ul);
  return box;
}

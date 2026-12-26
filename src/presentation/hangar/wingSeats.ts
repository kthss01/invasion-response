// 편대 자리 그림 (19 문서 8절): 격납고·연구 카드·요격 창·알림 카드가 함께 쓴다.
// 열린 자리는 앉은 기체를, 잠긴 자리는 여는 조건을 보인다. 규칙은 meta/airWing.ts 가 정하고 여기서는 그리기만 한다.
// 대형: 편대장이 가운데 앞, 동료 둘이 양옆 뒤. 좁은 곳에서는 세로로 쌓고 동료를 한 칸 들여 쓴다.
// 상태는 색과 함께 테두리 모양·표식 그림·글로 가른다: 출격 가능(실선·체크), 기다림(빗금·시계나 사람), 빈자리(점선·더하기), 잠김(윤곽·자물쇠).
import './wingSeats.css';
import { STARTING_INTERCEPTORS } from '../../content/ufos';
import type { WingGap } from '../../meta';
import { button, el } from '../base/viewParts';
import { renderCraftPicture, type CraftCamera, type CraftPicture, type CraftPictureLook } from './craftView';
import { seatRole, type WingSeatView } from './model';
import { plateCanvas } from './stage';

/** 자리 하나를 읽어 주는 글 */
export function seatLabel(s: WingSeatView): string {
  if (!s.open) return `${s.no}번 자리 잠김. ${s.needText}`;
  return s.craft ? `${seatRole(s.no)}, ${s.craft.name}, ${s.craft.callsign ?? '조종사 없음'}, ${s.craft.status}` : `${seatRole(s.no)}, 빈자리`;
}

// ─── 작은 표식 그림 (한 칸 = 1픽셀, 색은 글자색을 따른다) ───

const ICONS = {
  lock: ['..#####..', '.##...##.', '.#.....#.', '.#.....#.', '#########', '#########', '####.####', '####.####', '#########', '#########'],
  unlock: ['.....####', '....##..#', '....#...#', '....#....', '#########', '#########', '####.####', '####.####', '#########', '#########'],
  plus: ['...###...', '...###...', '...###...', '#########', '#########', '#########', '...###...', '...###...', '...###...'],
  check: ['.......##', '......###', '.....###.', '##..###..', '######...', '.####....', '..##.....'],
  // 기다림: 모래시계
  wait: ['#########', '#.......#', '.#.###.#.', '..#.#.#..', '...#.#...', '..#...#..', '.#..#..#.', '#.#####.#', '#########'],
  // 조종사 없음: 빈 사람 윤곽
  nobody: ['...###...', '..#...#..', '..#...#..', '...###...', '.#######.', '#.......#', '#.......#', '#.......#'],
  // 편대장: 앞을 가리키는 겹 꺾쇠
  lead: ['....#....', '...###...', '..##.##..', '.##...##.', '##..#..##', '...###...', '..##.##..', '.##...##.', '##.....##'],
  arrow: ['#....', '##...', '###..', '####.', '#####', '####.', '###..', '##...', '#....'],
} as const;

type IconId = keyof typeof ICONS;

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 픽셀 표식. 꾸밈 그림이라 읽어 주지 않는다 (뜻은 자리의 aria-label 과 글에 있다) */
export function wingIcon(id: IconId, px = 2): SVGSVGElement {
  const rows = ICONS[id];
  const w = rows[0].length;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `wing-icon wing-icon-${id}`);
  svg.setAttribute('viewBox', `0 0 ${w} ${rows.length}`);
  svg.setAttribute('width', String(w * px));
  svg.setAttribute('height', String(rows.length * px));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      if (row[x] !== '#') continue;
      let x1 = x;
      while (row[x1 + 1] === '#') x1++;
      d += `M${x} ${y}h${x1 - x + 1}v1h-${x1 - x + 1}z`;
      x = x1;
    }
  });
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

// ─── 위에서 본 기체 (기수가 위) ───

/** 그림 1픽셀을 화면 2픽셀로 찍는다 (격납고 장면과 같은 굵기). 작은 그림은 덜 확대해 굽는다 */
const TOP_ZOOM = { normal: 0.6, small: 0.48 } as const;
const top = (size: keyof typeof TOP_ZOOM): CraftCamera => ({ heading: 270, elevation: 84, zoom: TOP_ZOOM[size] });
const GHOST_LOOK: CraftPictureLook = { hullType: STARTING_INTERCEPTORS.hullType, weapon: STARTING_INTERCEPTORS.weaponPart, missile: null };
const tops = new Map<string, CraftPicture>();
const TOPS_KEPT = 40;

function topPicture(look: CraftPictureLook, size: keyof typeof TOP_ZOOM): CraftPicture {
  const key = JSON.stringify([size, look.hullType, look.weapon, look.missile ?? null, look.missileReady ?? true, look.modules ?? [], look.damage ?? 0]);
  let hit = tops.get(key);
  if (!hit) {
    hit = renderCraftPicture(look, top(size), { gear: false });
    if (tops.size >= TOPS_KEPT) tops.clear();
    tops.set(key, hit);
  }
  return hit;
}

const ghosts = new Map<string, CraftPicture>();

/** 빈자리·잠긴 자리의 기체 윤곽: 기본 요격기의 가장자리만 남긴다 */
function ghostPicture(size: keyof typeof TOP_ZOOM): CraftPicture {
  const kept = ghosts.get(size);
  if (kept) return kept;
  const p = topPicture(GHOST_LOOK, size);
  const w = p.w + 2;
  const h = p.h + 2;
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < p.w && y < p.h && p.data[(y * p.w + x) * 4 + 3] > 0;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x - 1;
      const sy = y - 1;
      if (solid(sx, sy)) continue;
      if (!solid(sx - 1, sy) && !solid(sx + 1, sy) && !solid(sx, sy - 1) && !solid(sx, sy + 1)) continue;
      // 두 칸 걸러 한 칸을 비워 점선으로 만든다
      if ((x + y) % 3 === 0) continue;
      data.set([255, 255, 255, 255], (y * w + x) * 4);
    }
  }
  const out = { w, h, data, ox: p.ox + 1, oy: p.oy + 1 };
  ghosts.set(size, out);
  return out;
}

function seatState(s: WingSeatView): 'locked' | 'empty' | 'ready' | 'waiting' {
  return !s.open ? 'locked' : !s.craft ? 'empty' : s.craft.ready ? 'ready' : 'waiting';
}

export interface WingSeatOptions {
  /** 열린 자리를 누르면 (seat 는 0부터). 없으면 보기만 하는 그림이다 */
  onSeat?(seat: number): void;
  /** 고르는 중인 자리 */
  picked?: number | null;
  /** 새로 열린 자리 번호 (알림 카드) */
  fresh?: number | null;
  size?: 'normal' | 'small';
}

export function wingSeats(seats: readonly WingSeatView[], o: WingSeatOptions = {}): HTMLElement {
  const small = o.size === 'small';
  const box = el('div', `wing-seats${small ? ' is-small' : ''}${o.onSeat ? ' is-live' : ''}`, undefined, { role: 'group', 'aria-label': '편대 자리' });
  const size = small ? 'small' : 'normal';
  seats.forEach((s, i) => {
    const state = seatState(s);
    const fresh = o.fresh === s.no;
    const picked = o.picked === i;
    const cls = `wing-seat is-${state}${s.no === 1 ? ' is-lead' : ''}${fresh ? ' is-fresh' : ''}${picked ? ' is-picked' : ''}`;
    const node = o.onSeat && s.open ? button('', () => o.onSeat?.(i), cls) : el('div', cls);
    node.dataset.seat = String(s.no);
    node.setAttribute('aria-label', fresh ? `새로 열린 자리. ${seatLabel(s)}` : seatLabel(s));
    if (node.tagName === 'DIV') node.setAttribute('role', 'img');
    else node.setAttribute('aria-pressed', String(picked));

    const pic = el('span', 'wing-seat-pic');
    pic.append(plateCanvas(s.craft ? topPicture(s.craft.look, size) : ghostPicture(size), 2, 'wing-craft'));
    pic.firstElementChild?.setAttribute('aria-hidden', 'true');
    const mark = el('span', 'wing-seat-mark');
    mark.append(wingIcon(state === 'locked' ? 'lock' : state === 'empty' ? (fresh ? 'unlock' : 'plus') : state === 'ready' ? 'check' : s.craft?.callsign ? 'wait' : 'nobody'));
    pic.append(mark);

    const text = el('span', 'wing-seat-text');
    const role = el('span', 'wing-seat-role');
    if (s.no === 1) role.append(wingIcon('lead', 1));
    role.append(s.open ? seatRole(s.no) : `${s.no}번 자리 · 잠김`);
    text.append(role);
    if (!s.open) text.append(el('span', 'wing-seat-need', s.needText));
    else if (s.craft) text.append(el('strong', 'wing-seat-name', s.craft.name), el('span', 'wing-seat-state', `${s.craft.callsign ?? '조종사 없음'} · ${s.craft.status}`));
    else text.append(el('strong', 'wing-seat-name', '빈자리'), el('span', 'wing-seat-state', o.onSeat ? '눌러서 기체를 앉힌다' : '앉은 기체가 없다'));

    node.append(pic, text);
    if (fresh) node.append(el('span', 'wing-seat-flag', '새로 열림'));
    else if (picked) node.append(el('span', 'wing-seat-flag', '고르는 중'));
    box.append(node);
  });
  return box;
}

/** 모자란 것과 푸는 곳. act 를 주면 그 자리에서 풀러 가는 단추가 붙는다 */
export function wingGapList(gaps: readonly WingGap[], act?: { label(g: WingGap): string | null; go(g: WingGap): void }): HTMLElement | null {
  if (gaps.length === 0) return null;
  const ul = el('ul', 'wing-gaps', undefined, { 'aria-label': '편대에 모자란 것' });
  for (const g of gaps) {
    const li = el('li', `wing-gap gap-${g.kind}`);
    const mark = el('span', 'wing-gap-mark');
    mark.append(wingIcon(g.kind === 'craft' ? 'plus' : g.kind === 'pilot' ? 'nobody' : 'wait'));
    const t = el('div', 'wing-gap-text');
    t.append(el('strong', undefined, g.text), el('span', undefined, g.fix));
    li.append(mark, t);
    const label = act?.label(g);
    if (label) li.append(button(label, () => act?.go(g), 'ui-btn wing-gap-go'));
    ul.append(li);
  }
  return ul;
}

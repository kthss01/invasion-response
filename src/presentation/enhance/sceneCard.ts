// 강화 병사 화면(기갑·감응)이 함께 쓰는 조각: 움직이는 장면 카드, 바뀌는 수치 표, 단계 칸.
// 장면은 presentation/stage 의 그림을 그대로 쓰고, 카드를 가리키거나 초점을 주면 그 한 장만 움직인다.
import './sceneCard.css';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { sceneCanvas } from '../stage';

export interface SceneCardInfo {
  /** 장면 ID (능력 ID 그대로, 막아서기 mech_guard, 기관포 mech_gun) */
  id: string;
  name: string;
  /** 언제 나가는가 */
  when: string;
  desc: string;
  /** 아이콘 ID. 없으면 그리지 않는다 */
  icon?: string;
}

export interface SceneCardOpt {
  /** 고르는 카드면 단추로 만든다 */
  onPick?: () => void;
  picked?: boolean;
  /** 그림 왼쪽, 글 오른쪽. 그림은 160×90 */
  row?: boolean;
  /** 그림을 160×90 으로 묶는다 */
  small?: boolean;
  /** 설명을 첫 문장만 보인다 (나머지는 풍선말) */
  brief?: boolean;
  className?: string;
}

/** 첫 문장. 소수점(2.5초)은 뒤에 빈칸이 없어 끊기지 않는다 */
const firstSentence = (t: string): string => t.split('. ')[0].replace(/\.$/, '');

/** 장면 카드: 그림, 이름, 언제, 한 줄 */
export function sceneCard(a: SceneCardInfo, o: SceneCardOpt = {}): HTMLElement {
  const card = document.createElement(o.onPick ? 'button' : 'div');
  card.className = `sc-card${o.row ? ' is-row' : ''}${o.picked ? ' picked' : ''}${o.className ? ` ${o.className}` : ''}`;
  if (card instanceof HTMLButtonElement) {
    card.type = 'button';
    card.addEventListener('click', () => o.onPick?.());
    card.setAttribute('aria-pressed', String(o.picked === true));
  } else card.tabIndex = 0; // 초점으로도 장면을 움직인다
  const pic = sceneCanvas(a.id, card, { small: o.row || o.small });
  const text = document.createElement('span');
  text.className = 'sc-text';
  const name = document.createElement('strong');
  name.className = 'sc-name';
  const icon = a.icon ? abilityIconCanvas(a.icon) : null;
  if (icon) name.append(icon);
  name.append(a.name);
  const when = document.createElement('span');
  when.className = 'sc-when';
  when.textContent = a.when;
  const desc = document.createElement('span');
  desc.className = 'sc-desc';
  desc.textContent = o.brief ? firstSentence(a.desc) : a.desc;
  if (o.brief && desc.textContent !== a.desc) card.title = a.desc;
  text.append(name, when, desc);
  card.append(pic, text);
  return card;
}

/** 바뀌는 수치: 이름, 지금 → 다음 */
export function statLines(lines: readonly { label: string; from: string; to: string }[], className = ''): HTMLElement {
  const dl = document.createElement('dl');
  dl.className = `sc-stats ${className}`.trim();
  for (const l of lines) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = l.label;
    const dd = document.createElement('dd');
    const from = document.createElement('span');
    from.textContent = l.from;
    const arrow = document.createElement('i');
    arrow.textContent = '→';
    arrow.setAttribute('aria-label', '에서');
    const to = document.createElement('b');
    to.textContent = l.to;
    dd.append(from, arrow, to);
    row.append(dt, dd);
    dl.append(row);
  }
  return dl;
}

/** 단계 칸: 채워진 n 칸과 빈 칸. shape = 네모(기갑) 또는 마름모(감응) */
export function stagePips(n: number, max: number, shape: 'square' | 'diamond', label: string): HTMLElement {
  const box = document.createElement('span');
  box.className = `sc-pips is-${shape}`;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', label);
  box.title = label;
  for (let i = 0; i < max; i++) {
    const p = document.createElement('i');
    if (i < n) p.className = 'on';
    box.append(p);
  }
  return box;
}

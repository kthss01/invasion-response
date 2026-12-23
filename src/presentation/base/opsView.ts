// 작전실 (그림 중심): 왼쪽 작전 목록(현장 그림 작게) + 오른쪽 브리핑(큰 현장 그림, 예상되는 적, 보상 재료, 고르지 않으면 생기는 일).
// 목록에 마우스를 올리거나 키보드 초점을 옮기면 브리핑이 그 작전을 미리 보여 준다. 누르면(Enter) 고르고, 다시 누르면 고르기를 푼다.
// 위/아래 방향키로 작전 사이를 옮긴다. 상태는 바꾸지 않고 콜백으로만 알린다.
import { DIFFICULTY_NAMES, MISSION_KIND_GOALS, MISSION_KIND_NAMES } from '../../content/content';
import type { MissionOffer } from '../../squad/contract';
import { alienPicture, itemPicture } from '../art/artView';
import type { MissionIntelView, SceneTime } from './missionIntel';
import type { BaseUiState, BaseViewModel } from './model';
import { button, costView, el, sectionHead, type BaseCallbacks, type BaseRenderOptions } from './viewParts';

const TIME_NAMES: Record<SceneTime, string> = { day: '낮', dawn: '새벽', dusk: '해 질 녘', night: '밤', interior: '실내' };
/** 예상되는 적은 이만큼까지 그림으로, 나머지는 수로 */
const THREATS_SHOWN = 8;

function difficultyPips(d: 1 | 2 | 3): HTMLElement {
  const w = el('span', 'pips', undefined, { title: DIFFICULTY_NAMES[d] });
  for (let i = 1; i <= 3; i++) w.append(el('i', i <= d ? 'on' : undefined));
  return w;
}

function clockText(hour: number): string {
  const min = Math.floor(hour * 60) % (24 * 60);
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function localTime(intel: MissionIntelView | undefined): string {
  return intel ? `현지 ${clockText(intel.localHour)} · ${TIME_NAMES[intel.time]}` : '';
}

/** 작전 목록 한 칸 */
function missionCard(m: MissionOffer, vm: BaseViewModel, selected: boolean, cb: BaseCallbacks, opts: BaseRenderOptions, preview: (m: MissionOffer) => void): HTMLElement {
  const intel = vm.missionIntel?.[m.id];
  const card = button('', () => cb.onSelectMission(m.id), `mission-card${selected ? ' selected' : ''}${m.story ? ' story' : ''}`);
  card.dataset.mission = m.id;
  card.setAttribute('aria-pressed', String(selected));
  if (opts.missionScene) card.append(opts.missionScene(m, 'mission-thumb'));
  const text = el('div', 'mission-text');
  const head = el('div', 'mission-head');
  head.append(el('span', `chip ${m.story ? 'goal' : ''}`.trim(), m.story ? '스토리' : '일반'), el('span', 'chip', MISSION_KIND_NAMES[m.kind]), difficultyPips(m.difficulty));
  text.append(head, el('span', 'mission-title', m.title), el('span', 'mission-region', m.region));
  if (intel) text.append(el('span', 'mission-clock', localTime(intel)));
  else text.append(el('span', 'mission-goal', MISSION_KIND_GOALS[m.kind]));
  if (!m.story && m.kind === 'rescue') text.append(el('span', 'mission-note tone-ally', '태운 사람 가운데 새 대원을 뽑는다'));
  if (!m.story && m.threatOnIgnore > 0) text.append(el('span', 'mission-warn tone-danger', `고르지 않으면 위협도 +${m.threatOnIgnore}`));
  card.append(text);
  card.addEventListener('mouseenter', () => preview(m));
  card.addEventListener('focus', () => preview(m));
  return card;
}

/** 예상되는 적: 아는 적은 그림과 이름, 모르는 적은 "?" 와 미확인 신호 */
function threatList(intel: MissionIntelView): HTMLElement {
  const box = el('div', 'ops-threats');
  box.append(el('span', 'term-label', '예상되는 적'));
  const row = el('div', 'ops-threat-row');
  for (const t of intel.threats.slice(0, THREATS_SHOWN)) {
    const tile = el('div', `ops-threat${t.look ? '' : ' unknown'}${t.boss ? ' boss' : ''}`);
    const pic = t.look ? alienPicture(t.look, { size: 'icon' }) : null;
    if (pic) tile.append(pic);
    else tile.append(el('span', 'ops-threat-q', '?', { 'aria-hidden': 'true' }));
    tile.append(el('span', 'ops-threat-name', t.name ?? (t.boss ? '미확인 대형 신호' : '미확인 신호')));
    tile.dataset.threat = t.look ?? 'unknown';
    row.append(tile);
  }
  const more = intel.threats.length - THREATS_SHOWN;
  if (more > 0) row.append(el('span', 'ops-threat-more', `외 ${more}종`));
  if (intel.threats.length === 0) row.append(el('span', 'subtitle', '알려진 정보 없음'));
  box.append(row);
  return box;
}

/** 보상 재료: 품목 그림과 양 (모르는 적의 표본은 가린다) */
function rewardList(m: MissionOffer, intel: MissionIntelView | undefined): HTMLElement {
  const box = el('div', 'ops-rewards');
  box.append(el('span', 'term-label', '보상'));
  if (!intel) {
    box.append(costView(m.rewards));
    return box;
  }
  const row = el('div', 'ops-reward-row');
  for (const r of intel.rewards) {
    const tile = el('div', `ops-reward${r.masked ? ' unknown' : ''}`);
    tile.dataset.reward = r.masked ? 'unknown' : r.key;
    const pic = r.masked ? null : itemPicture(r.key, { size: 'icon' });
    if (pic) tile.append(pic);
    else tile.append(el('span', 'ops-threat-q', r.masked ? '?' : '■', { 'aria-hidden': 'true' }));
    const label = el('span', 'ops-reward-name');
    label.append(el('span', undefined, r.name), el('b', 'ui-num', r.field ? `최대 ${r.amount}` : `×${r.amount}`));
    if (r.field) tile.title = '작전 중에 통이 나타난다. 시간 안에 곁에 머물러야 얻는다';
    tile.append(label);
    row.append(tile);
  }
  if (intel.rewards.length === 0) row.append(el('span', 'subtitle', '재료 보상 없음'));
  box.append(row);
  return box;
}

/** 오른쪽 브리핑: 큰 현장 그림 + 정보 세 칸 + 고르기/출격 준비 */
function briefPanel(m: MissionOffer | undefined, vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const panel = el('div', 'ops-brief');
  if (!m) {
    panel.append(el('p', 'subtitle', '현재 투입 가능한 작전이 없습니다.'));
    return panel;
  }
  panel.dataset.brief = m.id;
  const intel = vm.missionIntel?.[m.id];
  const selected = ui.missionId === m.id;
  const hero = el('div', 'ops-hero');
  if (opts.missionScene) hero.append(opts.missionScene(m, 'ops-scene'));
  const cap = el('div', 'ops-caption');
  const chips = el('div', 'mission-head');
  chips.append(el('span', `chip ${m.story ? 'goal' : ''}`.trim(), m.story ? '스토리' : '일반'), el('span', 'chip', MISSION_KIND_NAMES[m.kind]), difficultyPips(m.difficulty));
  cap.append(chips, el('strong', 'ops-title', m.title), el('span', 'ops-where', [m.region, localTime(intel)].filter(Boolean).join(' · ')));
  hero.append(cap);
  if (selected) hero.append(el('span', 'ops-picked chip goal', '고른 작전'));
  panel.append(hero);
  // 목표 줄 오른쪽에 고르기·출격 준비 (그림 바로 아래라 스크롤 없이 보인다)
  const goal = el('div', 'ops-goal');
  const goalText = el('p');
  goalText.append(el('span', 'term-label', '목표'), el('span', undefined, MISSION_KIND_GOALS[m.kind]));
  const go = el('div', 'buttons');
  go.append(
    button(selected ? '고르기 풀기' : '이 작전 고르기', () => cb.onSelectMission(m.id), 'ops-pick'),
    button('출격 준비로', () => cb.onTab('launch'), 'primary', ui.missionId === null),
  );
  goal.append(goalText, go);
  panel.append(goal);
  const facts = el('div', 'ops-facts');
  if (intel) facts.append(threatList(intel));
  facts.append(rewardList(m, intel));
  const ignore = el('div', 'ops-ignore');
  ignore.append(el('span', 'term-label', '고르지 않으면'));
  const lines = intel?.ignore ?? (m.threatOnIgnore > 0 ? [`위협도 +${m.threatOnIgnore}`] : []);
  for (const t of lines) ignore.append(el('span', m.story ? 'subtitle' : 'tone-danger', t));
  if (!m.story && m.kind === 'rescue') ignore.append(el('span', 'tone-ally', '태운 사람 가운데 새 대원을 뽑는다'));
  facts.append(ignore);
  panel.append(facts);
  return panel;
}

export function renderOps(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const sec = el('section', 'base-section ops');
  sec.append(sectionHead('작전실', '일반 작전은 하나만 고를 수 있다. 나머지 지역은 위협도가 오른다.'));
  const board = el('div', 'ops-board');
  const list = el('div', 'mission-list', undefined, { role: 'group', 'aria-label': '작전 목록 (위·아래 방향키로 옮기기)' });
  let shown: string | null = null;
  let brief = briefPanel(vm.missions.find((m) => m.id === ui.missionId) ?? vm.missions[0], vm, ui, cb, opts);
  shown = brief.dataset.brief ?? null;
  // 미리 보기: 브리핑 칸만 바꾼다 (화면 전체를 다시 그리지 않는다)
  const preview = (m: MissionOffer): void => {
    if (shown === m.id) return;
    const next = briefPanel(m, vm, ui, cb, opts);
    brief.replaceWith(next);
    brief = next;
    shown = m.id;
  };
  for (const m of vm.missions) list.append(missionCard(m, vm, m.id === ui.missionId, cb, opts, preview));
  if (vm.missions.length === 0) list.append(el('p', 'subtitle', '현재 투입 가능한 작전이 없습니다.'));
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const cards = [...list.querySelectorAll<HTMLButtonElement>('.mission-card')];
    const at = cards.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    cards[(at + (e.key === 'ArrowDown' ? 1 : cards.length - 1)) % cards.length].focus();
  });
  board.append(list, brief);
  sec.append(board);
  return sec;
}

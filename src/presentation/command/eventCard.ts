// 지휘소 사건 카드 (결정 74): 시간을 끊고 들어오는 보고. 뷰 모델의 맨 앞 AlertView → DOM. 상태를 바꾸지 않는다.
// 카드의 약속: 첫 버튼(.ev-opt.primary)이 Enter, 마지막 .ev-opt 가 "넘기기"다. 카드 안에서 바로 고르는 버튼은 .ev-pick 을 쓴다.
import { wingSeats } from '../hangar/wingSeats';
import './eventCard.css';
import { findResearch } from '../../content/research';
import { researchPicture } from '../art/artView';
import { unlockItem } from '../base/facilityInfo';
import { opensList } from '../base/facilityParts';
import type { UnlockItemView } from '../base/model';
import { speakerPortrait } from '../portrait/speakerPortrait';
import { heroBand, heroPics, missionThumb, voiceBox, type HeroSources } from './eventHero';
import type { IconId } from './icons';
import {
  PURPOSE_NAMES,
  areaById,
  dateText,
  formatRemaining,
  missionCategory,
  panicPreviewText,
  regionById,
  reportFunding,
  timeOfDay,
  type AlertNewsView,
  type AlertView,
  type CommandActionId,
  type CommandAlertType,
  type CommandViewModel,
  type MonthlyReportView,
  type PanicShiftView,
} from './model';
import { button, el, icon, panicBar, pinGlyph, pinMark } from './parts';
import { reportOverview } from './reportMap';

/** 카드의 행동 알림. targetId 가 있으면 카드 안에서 고른 대상(작전·연구 등) */
export type ActFn = (alertId: string, actionId: CommandActionId, targetId?: string) => void;

/** 사건 카드 머리표·아이콘 */
const ALERT_META: Record<CommandAlertType, { term: string; icon: IconId; danger?: boolean }> = {
  ufoDetected: { term: '■ 경보 · 대공 감시망', icon: 'ufo', danger: true },
  ufoLanded: { term: '■ 경보 · 대공 감시망', icon: 'ufo', danger: true },
  crashSite: { term: '■ 지상 상황 · 추락 확인', icon: 'ufo' },
  debrisSite: { term: '■ 지상 상황 · 잔해 낙하', icon: 'ufo' },
  landingSite: { term: '■ 지상 상황 · 불시착 확인', icon: 'ufo', danger: true },
  abduction: { term: '■ 경보 · 지상 상황', icon: 'ops', danger: true },
  terror: { term: '■ 긴급 · 테러 발생', icon: 'ops', danger: true },
  councilMission: { term: '■ 방위 협약 · 특수 임무', icon: 'ops' },
  storyMission: { term: '■ 작전 지시', icon: 'ops' },
  resourceMission: { term: '■ 지상 상황 · 자원 수급', icon: 'ops' },
  rescueMission: { term: '■ 지상 상황 · 구조 요청', icon: 'barracks' },
  missionAftermath: { term: '■ 작전 결과 · 현지 소식', icon: 'report' },
  storyBrief: { term: '■ 상황 보고', icon: 'report' },
  panicWarning: { term: '■ 방위 협약 · 이탈 경고', icon: 'report', danger: true },
  incident: { term: '■ 상황 보고 · 결정 필요', icon: 'report' },
  incidentResult: { term: '■ 상황 보고 · 결과', icon: 'report' },
  missionLost: { term: '■ 지상 상황 · 대응 실패', icon: 'report' },
  councilRequest: { term: '■ 방위 협약 · 요청', icon: 'report' },
  baseReport: { term: '■ 기지 보고', icon: 'engineering' },
  researchDone: { term: '■ 연구동 보고', icon: 'lab' },
  manufactureDone: { term: '■ 공작동 보고', icon: 'engineering' },
  enhanceDone: { term: '■ 강화 시술 보고', icon: 'medic' },
  recruitArrived: { term: '■ 병영 보고', icon: 'medic' },
  facilityDone: { term: '■ 기지 시설 보고', icon: 'engineering' },
  excavationDone: { term: '■ 기지 시설 보고', icon: 'engineering' },
  satelliteOnline: { term: '■ 위성 관제', icon: 'satellite' },
  satelliteLost: { term: '■ 위성 관제 · 신호 끊김', icon: 'satellite', danger: true },
  wingSlotOpen: { term: '■ 격납고 보고', icon: 'hangar' },
  interceptorReady: { term: '■ 격납고 보고', icon: 'hangar' },
  interceptorArrived: { term: '■ 격납고 보고', icon: 'hangar' },
  recruitsArrived: { term: '■ 인사 보고', icon: 'barracks' },
  woundHealed: { term: '■ 의무실 보고', icon: 'medic' },
  monthlyReport: { term: '■ 방위 협약 월간 평가', icon: 'report' },
  regionLeft: { term: '■ 경보 · 협약 이탈', icon: 'report', danger: true },
  campaignLost: { term: '■ 작전 종료', icon: 'report', danger: true },
};

/** 위험한 경보 카드가 맨 앞에 떠 있는가: 이때만 지도가 붉은 배색으로 바뀐다 (결정 57) */
export function alarmActive(vm: CommandViewModel): boolean {
  const a = vm.alerts[0];
  return a !== undefined && ALERT_META[a.type].danger === true;
}

// ---------- 소식·공포 변화 ----------

/** 공포 변화 한 줄: 지역 이름, 막대 전 → 후, 숫자 */
function shiftRow(s: PanicShiftView): HTMLElement {
  const way = s.left ? 'gone' : s.after > s.before ? 'up' : s.after < s.before ? 'down' : 'same';
  const row = el('div', `ev-shift ${way}`);
  row.append(el('b', undefined, s.name), panicBar(s.after, 'mini-panic'));
  row.append(el('span', 'ev-shift-num', s.left ? '협약 이탈' : way === 'same' ? `공포 ${s.after}` : `공포 ${s.before} → ${s.after}`));
  return row;
}

function newsList(news: readonly AlertNewsView[]): HTMLElement {
  const list = el('div', 'ev-news');
  for (const n of news) {
    const item = el('div', `ev-news-item tone-${n.tone}`);
    item.append(el('p', undefined, n.text));
    if (n.shifts.length > 0) {
      const rows = el('div', 'ev-shifts');
      for (const s of n.shifts) rows.append(shiftRow(s));
      item.append(rows);
    }
    list.append(item);
  }
  return list;
}

// ---------- 종류별 덧붙임 ----------

function contactFacts(alert: AlertView, vm: CommandViewModel): HTMLElement | null {
  const c = vm.contacts.find((x) => x.id === alert.targetId);
  if (!c) return null;
  const dl = el('dl', 'ev-facts');
  const add = (k: string, v: string): void => {
    dl.append(el('dt', undefined, k), el('dd', undefined, v));
  };
  add('위치', `${regionById(vm, c.regionId)?.name ?? c.regionId} 상공`);
  add('비행체', c.ufoName);
  add('비행 목적', PURPOSE_NAMES[c.purpose]);
  add('접촉 가능', formatRemaining(c.hoursLeft));
  if (c.bossHpFrac < 1) add('남은 내구', `${Math.round(c.bossHpFrac * 100)}%`);
  if (!c.interceptable) add('요격', '그 권역에 출격 가능한 요격기 없음');
  return dl;
}

/** 작전 하나가 걸린 카드: 고르기 전에 알아야 할 것 (남은 시간·보상·지금 공포·넘기면 생기는 일) */
function missionFacts(alert: AlertView, vm: CommandViewModel): HTMLElement | null {
  const p = vm.missions.find((m) => m.id === alert.targetId);
  if (!p) return null;
  const r = regionById(vm, p.regionId);
  const dl = el('dl', 'ev-facts');
  const add = (k: string, v: string | HTMLElement, cls?: string): void => {
    const dd = el('dd', cls);
    dd.append(v);
    dl.append(el('dt', undefined, k), dd);
  };
  if (r) {
    const now = el('span', 'ev-panic-now');
    now.append(panicBar(r.panic, 'mini-panic'), el('span', undefined, `${r.name} ${r.panic}`));
    add('지금 공포', now);
  }
  if (p.rewardsText.length > 0) add('보상', p.rewardsText.join(' · '));
  add('대응 시한', p.hoursLeft === null ? '없음' : formatRemaining(p.hoursLeft), p.hoursLeft === null ? undefined : 'deadline');
  const pen = panicPreviewText(vm, p.panicIfIgnored);
  if (p.origin === 'terror') add('놓치면', `${r?.name ?? ''} 즉시 이탈${pen ? ` · ${pen}` : ''}`, 'penalty');
  else if (pen) add('놓치면', `공포 ${pen}`, 'penalty');
  return dl;
}

function missionCards(alert: AlertView, vm: CommandViewModel, act: ActFn, src: HeroSources): HTMLElement | null {
  const pins = vm.missions.filter((m) => m.groupId !== undefined && m.groupId === alert.targetId);
  if (pins.length === 0) return null;
  const cards = el('div', 'ev-missions');
  for (const p of pins) {
    const r = regionById(vm, p.regionId);
    const a = r ? areaById(vm, r.area) : null;
    const card = el('div', `ev-mission pin-${p.origin}`, undefined, { 'data-pin': p.id });
    const scene = missionThumb(p.id, src);
    if (scene) card.append(scene);
    const head = el('div', 'ev-mission-head');
    head.append(pinMark(missionCategory(p), pinGlyph(p), p.origin, 'pin-mark list-mark'), el('b', undefined, r?.name ?? p.regionId));
    card.append(head, el('small', 'muted', a ? `${a.name} 권역` : ''), el('p', undefined, p.title));
    const rw = el('div', 'rewards');
    for (const t of p.rewardsText) rw.append(el('span', 'chip reward', t));
    card.append(rw);
    if (r) {
      const pr = el('div', 'ev-panic');
      pr.append(el('small', undefined, '현재 공포'), panicBar(r.panic, 'mini-panic'));
      card.append(pr);
    }
    if (p.hoursLeft !== null) card.append(el('small', 'deadline', `대응 시한 ${formatRemaining(p.hoursLeft)}`));
    const pen = panicPreviewText(vm, p.panicIfIgnored);
    if (pen) card.append(el('small', 'penalty', `미대응 공포: ${pen}`));
    const go = button('이곳으로 출격 준비', () => act(alert.id, 'launchMission', p.id), 'ev-pick');
    go.dataset.pick = p.id;
    card.append(go);
    cards.append(card);
  }
  return cards;
}

const DEED_TITLES = { good: '막아 낸 일', bad: '평가를 깎은 일', note: '그 밖의 일' } as const;

/** 그달의 일: 잘한 일과 평가를 깎은 일을 나란히 (등급의 이유) */
function deedColumns(deeds: NonNullable<MonthlyReportView['deeds']>): HTMLElement {
  const box = el('div', 'report-deeds');
  for (const tone of ['good', 'bad', 'note'] as const) {
    const rows = deeds.filter((d) => d.tone === tone);
    if (rows.length === 0 && tone === 'note') continue;
    const col = el('div', `deeds tone-${tone}`);
    col.append(el('b', undefined, DEED_TITLES[tone]));
    if (rows.length === 0) col.append(el('span', 'none', '없음'));
    for (const d of rows) col.append(el('span', undefined, `${d.label} ${d.count}`));
    box.append(col);
  }
  return box;
}

function reportPaper(r: MonthlyReportView, vm: CommandViewModel, aside?: string): HTMLElement {
  const paper = el('div', 'report-paper');
  const head = el('div', 'report-head');
  head.append(el('div', 'report-title', `방위 협약 월간 평가 · ${r.month}개월 차`), el('div', `grade-stamp grade-${r.grade}`, r.grade, { 'aria-label': `평가 등급 ${r.grade}` }));
  paper.append(head);
  if (r.comment) {
    // 평은 협약 연락관의 말이다. 이탈 소식에 덧붙인 한마디가 있으면 그 아래에 작게 잇는다
    const quote = el('div', 'report-quote');
    const words = el('div');
    words.append(el('p', 'report-comment', `“${r.comment}”`));
    if (aside) words.append(el('p', 'report-aside', `“${aside}”`));
    quote.append(speakerPortrait('liaison', 32), words);
    paper.append(quote);
  }
  // 한 줄에 등급의 이유(그달의 일)와 정산, 그 아래에 지도와 변화가 큰 지역, 맨 아래에 다음 달 경고. 지역 전체 표는 접어 둔다
  const brief = el('div', 'report-brief');
  const side = el('div', 'report-side');
  if (r.deeds && r.deeds.length > 0) brief.append(deedColumns(r.deeds));
  brief.append(side);
  const warn = el('div', 'report-side report-next');
  paper.append(brief, reportOverview(r, vm), warn);
  const table = el('table', 'report-table');
  const thead = el('thead');
  const hr = el('tr');
  for (const h of ['지역', '공포', '위성', '지원금']) hr.append(el('th', undefined, h));
  thead.append(hr);
  table.append(thead);
  const tbody = el('tbody');
  for (const a of vm.areas) {
    const rows = r.rows.filter((row) => regionById(vm, row.regionId)?.area === a.id);
    if (rows.length === 0) continue;
    const zr = el('tr', 'zone-line');
    zr.append(el('td', undefined, `${a.name} 권역`, { colspan: '4' }));
    tbody.append(zr);
    for (const row of rows) {
      const tr = el('tr', row.left ? 'left' : undefined);
      const delta = row.panicAfter - row.panicBefore;
      tr.append(
        el('td', undefined, regionById(vm, row.regionId)?.name ?? row.regionId),
        el('td', delta < 0 ? 'good' : delta > 0 ? 'bad' : undefined, `${row.panicBefore} → ${row.panicAfter}`),
        el('td', undefined, row.satellite ? '●' : '—'),
        el('td', undefined, row.left ? '이탈' : row.funding > 0 ? `+${row.funding}` : '0'),
      );
      tbody.append(tr);
    }
  }
  table.append(tbody);
  const all = el('details', 'report-all');
  all.append(el('summary', undefined, `지역 모두 보기 · ${r.rows.length}곳`), table);
  paper.append(all);
  const total = reportFunding(r);
  const net = total - r.upkeep;
  const sum = el('dl', 'report-sum');
  sum.append(
    el('dt', undefined, '기본 지원금'),
    el('dd', undefined, `+${r.baseFunding}`),
    el('dt', undefined, '지역 지원금'),
    el('dd', undefined, `+${total - r.baseFunding}`),
    el('dt', undefined, '시설·기체 유지비'),
    el('dd', 'bad', `−${r.upkeep}`),
    el('dt', 'total', '순수입'),
    el('dd', 'total', `${net >= 0 ? '+' : ''}${net}`),
    el('dt', undefined, '인력 보충'),
    el('dd', undefined, `과학자 +${r.scientistsGained} · 기술자 +${r.engineersGained}`),
  );
  side.append(el('b', 'report-sub', '정산'), sum);
  warn.append(el('b', 'report-sub', `다음 달 경고 · 이탈 ${vm.regionsLeft} / ${vm.regionsLeftLimit}`));
  if (r.warnings.length > 0) {
    const w = el('ul', 'report-warn');
    for (const t of r.warnings) w.append(el('li', undefined, t));
    warn.append(w);
  } else {
    warn.append(el('p', 'report-ok', '이탈 위험 지역 없음'));
  }
  return paper;
}

/** 연구 완료: 큰 그림 옆에 보고서와 열린 것 (결정 68) */
function researchResult(id: string): HTMLElement | null {
  const def = findResearch(id);
  const pic = researchPicture(id, { size: 'hero', label: true });
  if (!def || !pic) return null;
  const box = el('div', 'ev-research');
  const text = el('div', 'ev-research-text');
  for (const t of def.report) text.append(el('p', undefined, t));
  const opens = opensList('이 연구로 열린 것', def.unlocks.map(unlockItem).filter((u): u is UnlockItemView => u !== null));
  if (opens) text.append(opens);
  box.append(pic, text);
  return box;
}

/** 사건 종류별 덧붙임 (7.7은 납치 선택·월간 보고를 별도 화면으로 두지만, 카드 안에서 바로 보여 준다) */
function alertExtra(alert: AlertView, vm: CommandViewModel, act: ActFn, src: HeroSources, aside?: string): HTMLElement | null {
  if (alert.type === 'ufoDetected' && alert.targetId) return contactFacts(alert, vm);
  if (alert.type === 'abduction' && alert.targetId) return missionCards(alert, vm, act, src);
  if (alert.type === 'monthlyReport' && vm.report) return reportPaper(vm.report, vm, aside);
  if (alert.type === 'wingSlotOpen' && vm.wingSeats) return wingSeats(vm.wingSeats, { size: 'small', fresh: vm.wingSeats.filter((s) => s.open).length });
  return alert.targetId ? missionFacts(alert, vm) : null;
}

function picksBox(alert: AlertView, act: ActFn): HTMLElement | null {
  if (!alert.picks || alert.picks.length === 0) return null;
  const box = el('div', 'ev-picks');
  box.append(el('b', undefined, '바로 이어서 연구하기'));
  for (const p of alert.picks) {
    const b = button('', () => act(alert.id, p.actionId, p.targetId), 'ev-pick wide');
    b.dataset.pick = p.targetId;
    b.append(el('b', undefined, p.label), el('small', undefined, p.note));
    box.append(b);
  }
  return box;
}

/** 소식·알림에 쓰는 아이콘 (카드와 같은 그림) */
export const ICONS_BY_NEWS = (type: CommandAlertType): IconId => ALERT_META[type].icon;

/** src = 그림을 얻는 곳 (작전 현장·대원 초상). 없으면 그 그림 없이 그린다 */
export function alertModal(alert: AlertView, vm: CommandViewModel, act: ActFn, src: HeroSources = {}): HTMLElement {
  const meta = ALERT_META[alert.type];
  const queued = vm.alerts.length - 1;
  const back = el('div', 'cmd-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': alert.title });
  const card = el('div', `panel event-card ev-${alert.type}${meta.danger ? ' danger' : ''}`);
  card.dataset.term = meta.term;
  card.dataset.alert = alert.id;
  const head = el('div', 'ev-head');
  head.append(icon(meta.icon, 4, 'px-icon ev-icon'));
  const titles = el('div');
  titles.append(el('h2', undefined, alert.title), el('span', 'ev-time', `${dateText(vm.clock)} ${timeOfDay(vm.clock.hour)}${queued > 0 ? ` · 대기 보고 ${queued}건` : ''}`));
  head.append(titles);
  const body = el('div', 'ev-body');
  // 연구 완료는 그림 옆에 보고서를 두므로 이름만 위에 쓴다
  const research = alert.type === 'researchDone' && alert.targetId ? researchResult(alert.targetId) : null;
  // 여러 줄이면 첫 줄을 크게(핵심), 나머지는 설명으로. 이야기로 읽는 카드는 모두 같은 크기로
  const story = alert.type === 'incident' || alert.type === 'storyBrief';
  // 월말 평가는 서류가 등급·정산·이탈을 모두 보여 주므로 같은 말을 위에 되풀이하지 않는다
  const paper = alert.type === 'monthlyReport' && vm.report !== null && vm.report !== undefined;
  if (research) body.append(el('p', 'ev-big', alert.body[0]), research);
  else if (!paper) alert.body.forEach((line, i) => body.append(el('p', story ? 'ev-lead ev-story' : i === 0 && alert.body.length > 1 ? 'ev-big' : 'ev-lead', line)));
  if (alert.lines && alert.lines.length > 0) {
    const ul = el('ul', 'ev-lines');
    for (const l of alert.lines) {
      const li = el('li');
      li.append(el('b', undefined, l.title));
      if (l.text) li.append(el('span', undefined, l.text));
      ul.append(li);
    }
    body.append(ul);
  }
  if (alert.news && alert.news.length > 0) body.append(newsList(alert.news));
  // 월말 평가에 붙은 연락관의 한마디는 서류의 평 아래에 잇는다
  const aside = paper && alert.voice?.id === 'liaison' ? alert.voice.line : undefined;
  if (alert.voice && aside === undefined) body.append(voiceBox(alert.voice));
  const extra = alertExtra(alert, vm, act, src, aside);
  if (extra) body.append(extra);
  if (alert.tags && alert.tags.items.length > 0) {
    const t = el('div', 'ev-tags');
    t.append(el('b', undefined, alert.tags.title));
    for (const x of alert.tags.items) t.append(el('span', 'chip', x));
    body.append(t);
  }
  const picks = picksBox(alert, act);
  if (picks) body.append(picks);
  if (alert.status) body.append(el('p', 'ev-status', alert.status));
  // 상황 사건은 무엇을 고르든 대가가 있으므로 기본(Enter) 선택을 두지 않고, 선택지를 세로로 늘어놓는다
  const choosing = alert.type === 'incident';
  const opts = el('div', `buttons ev-options${choosing ? ' choices' : ''}`);
  const target = vm.contacts.find((c) => c.id === alert.targetId);
  alert.actions.forEach((a, i) => {
    const blocked = a.disabled === true || (a.id === 'openIntercept' && target !== undefined && !target.interceptable);
    const b = button(a.label, () => act(alert.id, a.id, a.targetId), `ev-opt${i === 0 && !choosing ? ' primary' : ''}`, blocked);
    b.dataset.action = a.id;
    if (!a.hint) {
      opts.append(b);
      return;
    }
    const wrap = el('div', 'ev-opt-wrap');
    wrap.append(b, el('small', `ev-opt-note${a.tone ? ` tone-${a.tone}` : ''}`, a.hint));
    opts.append(wrap);
  });
  // 그림: 장면 띠가 있으면 제목을 그 위에 얹고, 없으면 머리 옆에 물건·시설·대원 그림을 둔다
  const hero = heroBand(alert, vm, src);
  const pics = hero ? null : heroPics(alert, src);
  if (hero) {
    card.classList.add('has-hero');
    hero.append(head);
    card.append(hero, body, opts);
  } else if (pics) {
    card.classList.add('has-pics');
    card.append(pics, head, body, opts);
  } else card.append(head, body, opts);
  back.append(card);
  return back;
}

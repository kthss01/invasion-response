// 작전(챕터) 화면: 작전 선택 → 브리핑 → (런) → 디브리핑, 그리고 런 중 목표 HUD 한 줄과 무전 배너.
// 기본 화면(ui.ts)과 같은 #ui 루트에 별도 노드로 붙이며, 공용 스타일(.screen/.panel/.buttons)을 재사용한다.
// e2e 가 .banner·.screen 개수를 세므로 런 중 표시물은 그 클래스를 쓰지 않는다.
import './campaign.css';
import { OBJECTIVE_NAMES } from '../content/campaignText';
import { CHAPTERS, type ChapterDef } from '../content/chapters';
import type { GameEvent, RunState } from '../simulation/state';
import { CivilianPips } from './civilians/civilianPips';
import { eventNotice, formatClock, objectiveLine, outcomeReason } from './objectiveText';

export type CampaignScreen = 'select' | 'briefing' | 'debrief' | null;

export interface CampaignCallbacks {
  onPick(chapter: ChapterDef): void; // 작전 선택 → 브리핑
  onLaunch(): void; // 브리핑 → 런 시작
  onBack(): void; // 브리핑 → 작전 선택, 작전 선택 → 타이틀
  onRetry(): void; // 디브리핑 → 같은 작전 재도전
  onNext(): void; // 디브리핑 → 다음 작전 브리핑
  onChapters(): void; // 디브리핑 → 작전 선택
  onTitle(): void;
}

const RADIO_SECONDS = 5; // 무전 한 건 표시 시간(실제 시간)
const RADIO_QUEUE_MAX = 4;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function button(label: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = el('button', primary ? 'primary' : undefined, label);
  b.addEventListener('click', onClick);
  return b;
}

export class CampaignUi {
  private screens: Record<Exclude<CampaignScreen, null>, HTMLDivElement>;
  private current: CampaignScreen = null;
  private briefTitle: HTMLHeadingElement;
  private briefNo: HTMLParagraphElement;
  private briefBody: HTMLDivElement;
  private briefGoal: HTMLParagraphElement;
  private debriefTitle: HTMLHeadingElement;
  private debriefChapter: HTMLParagraphElement;
  private debriefReason: HTMLParagraphElement;
  private debriefBody: HTMLDivElement;
  private debriefStats: HTMLDListElement;
  private nextBtn: HTMLButtonElement;
  private hud: HTMLDivElement;
  private goalText: HTMLDivElement;
  private goalFill: HTMLDivElement;
  private goalBar: HTMLDivElement;
  /** 구조 작전의 남은 시민 아이콘 줄 */
  private civilians = new CivilianPips();
  private radio: HTMLDivElement;
  private radioText: HTMLDivElement;
  private radioQueue: string[] = [];
  private radioTimer = 0;

  constructor(root: HTMLElement, private cb: CampaignCallbacks) {
    // ---------- 작전 선택 ----------
    const select = el('div', 'screen hidden campaign');
    const sp = el('div', 'panel op-select');
    const list = el('div', 'op-list');
    CHAPTERS.forEach((c, i) => {
      const card = el('button', 'op-card');
      card.append(
        el('span', 'op-key', `[${i + 1}]`),
        el('span', 'op-no', `작전 ${c.number} · ${OBJECTIVE_NAMES[c.objective.kind]}`),
        el('span', 'op-name', c.title),
        el('span', 'op-desc', c.summary ?? ''),
      );
      card.addEventListener('click', () => this.cb.onPick(c));
      list.append(card);
    });
    const sb = el('div', 'buttons');
    sb.append(button('뒤로 (Esc)', () => this.cb.onBack()));
    sp.append(el('h2', undefined, '작전 선택'), el('p', 'subtitle', '침공 7일 중 현재 투입 가능한 작전'), list, sb);
    select.append(sp);

    // ---------- 브리핑 ----------
    const briefing = el('div', 'screen hidden campaign');
    const bp = el('div', 'panel');
    this.briefNo = el('p', 'subtitle tagline');
    this.briefTitle = el('h2');
    this.briefBody = el('div', 'op-text');
    this.briefGoal = el('p', 'op-goal');
    const bb = el('div', 'buttons');
    bb.append(button('작전 개시 (Enter)', () => this.cb.onLaunch(), true), button('뒤로 (Esc)', () => this.cb.onBack()));
    bp.append(this.briefNo, this.briefTitle, this.briefBody, this.briefGoal, bb);
    briefing.append(bp);

    // ---------- 디브리핑 ----------
    const debrief = el('div', 'screen hidden campaign');
    const dp = el('div', 'panel');
    this.debriefChapter = el('p', 'subtitle tagline');
    this.debriefTitle = el('h2', 'result-title');
    this.debriefReason = el('p', 'subtitle');
    this.debriefBody = el('div', 'op-text');
    this.debriefStats = el('dl', 'stats');
    this.nextBtn = button('다음 작전 (N)', () => this.cb.onNext());
    const db = el('div', 'buttons');
    db.append(button('재도전 (Enter)', () => this.cb.onRetry(), true), this.nextBtn, button('작전 선택', () => this.cb.onChapters()), button('타이틀로', () => this.cb.onTitle()));
    dp.append(this.debriefChapter, this.debriefTitle, this.debriefReason, this.debriefBody, this.debriefStats, db);
    debrief.append(dp);

    // ---------- 런 중 표시: 목표 한 줄, 무전 ----------
    this.hud = el('div', 'op-hud hidden');
    const goal = el('div', 'op-objective');
    this.goalText = el('div', 'op-objective-text');
    this.goalBar = el('div', 'op-objective-bar');
    this.goalFill = el('div', 'op-objective-fill');
    this.goalBar.append(this.goalFill);
    goal.append(this.goalText, this.goalBar, this.civilians.node);
    this.radio = el('div', 'op-radio hidden');
    this.radioText = el('div', 'op-radio-text');
    this.radio.append(el('div', 'op-radio-head', '무전'), this.radioText);
    this.hud.append(goal, this.radio);

    this.screens = { select, briefing, debrief };
    root.append(this.hud, select, briefing, debrief);
  }

  get screen(): CampaignScreen {
    return this.current;
  }

  show(id: CampaignScreen): void {
    this.current = id;
    for (const [key, node] of Object.entries(this.screens)) node.classList.toggle('hidden', key !== id);
    if (id) this.screens[id].querySelector('button')?.focus({ preventScroll: true });
  }

  renderBriefing(c: ChapterDef): void {
    setText(this.briefNo, `작전 ${c.number} / ${OBJECTIVE_NAMES[c.objective.kind]}`);
    setText(this.briefTitle, c.title);
    this.briefBody.innerHTML = '';
    for (const line of c.briefing) this.briefBody.append(el('p', undefined, line));
    setText(this.briefGoal, `목표: ${c.summary ?? OBJECTIVE_NAMES[c.objective.kind]}`);
  }

  renderDebrief(state: RunState, hasNext: boolean): void {
    const o = state.outcome;
    const victory = o?.result === 'victory';
    const c = state.chapter;
    setText(this.debriefChapter, `작전 ${c.number} · ${c.title}`);
    this.debriefTitle.className = `result-title ${victory ? 'victory' : 'defeat'}`;
    setText(this.debriefTitle, victory ? '작전 성공' : '작전 실패');
    setText(this.debriefReason, o ? outcomeReason(state, o) : '');
    this.debriefBody.innerHTML = '';
    const lines = c.debrief ? (victory ? c.debrief.victory : c.debrief.defeat) : [];
    for (const line of lines) this.debriefBody.append(el('p', undefined, line));
    const rows: [string, string][] = [
      ['작전 시간', formatClock(state.time)],
      ['제거한 외계체', String(state.kills)],
      ['최종 레벨', String(state.level)],
      state.launch.hpCells ? ['잃은 체력 칸', `${state.stats.damageTaken}칸`] : ['받은 피해', String(state.stats.damageTaken)],
    ];
    this.debriefStats.innerHTML = '';
    for (const [k, v] of rows) this.debriefStats.append(el('dt', undefined, k), el('dd', undefined, v));
    this.nextBtn.classList.toggle('hidden', !(victory && hasNext));
  }

  setHudVisible(visible: boolean): void {
    this.hud.classList.toggle('hidden', !visible);
    if (!visible) this.hideRadio();
  }

  updateHud(state: RunState): void {
    const line = objectiveLine(state);
    setText(this.goalText, line.text);
    this.goalBar.classList.toggle('hidden', line.progress === null);
    if (line.progress !== null) this.goalFill.style.width = `${Math.round(line.progress * 1000) / 10}%`;
    this.civilians.update(state);
    // 남은 제한 시간은 기본 HUD 타이머가 보여주므로 여기서는 생략한다.
  }

  /** 무전·목표 이벤트를 배너 대기열에 넣는다. */
  handleEvents(events: readonly GameEvent[]): void {
    for (const ev of events) {
      const text = eventNotice(ev);
      if (!text) continue;
      if (this.radioQueue.length >= RADIO_QUEUE_MAX) this.radioQueue.shift();
      this.radioQueue.push(text);
    }
  }

  /** 무전 배너 진행 (실제 시간). 앞 무전이 끝나면 다음 것을 띄운다. */
  updateRadio(dt: number): void {
    if (this.radioTimer > 0) {
      this.radioTimer -= dt;
      if (this.radioTimer > 0) return;
      this.radio.classList.add('hidden');
    }
    const next = this.radioQueue.shift();
    if (next === undefined) return;
    setText(this.radioText, next);
    this.radio.classList.remove('hidden');
    // 대기열이 쌓여 있으면 조금 빨리 넘긴다.
    this.radioTimer = this.radioQueue.length > 0 ? RADIO_SECONDS * 0.6 : RADIO_SECONDS;
  }

  hideRadio(): void {
    this.radioQueue.length = 0;
    this.radioTimer = 0;
    this.radio.classList.add('hidden');
  }
}

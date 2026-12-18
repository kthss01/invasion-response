// DOM 기반 화면(타이틀·레벨업·일시정지·결과)과 HUD.
// HUD 는 값이 바뀔 때만 DOM 을 갱신해 매 프레임 비용을 줄인다.
import { BALANCE, xpToNext, type UpgradeId } from '../content/balance';
import {
  ENEMY_NAMES,
  GAME_BRIEFING,
  GAME_SUBTITLE,
  GAME_TITLE,
  PLAYER_NAME,
  UPGRADE_NAMES,
  describeUpgrade,
  isWeapon,
} from '../content/content';
import type { RunState } from '../simulation/state';

export interface UiCallbacks {
  onStart(): void;
  onResume(): void;
  onRetry(): void;
  onTitle(): void;
  onChoose(index: number): void;
  onPause(): void;
  onCampaign?(): void; // 작전 선택 화면 (campaignUi.ts)
}

export type ScreenId = 'title' | 'levelup' | 'pause' | 'result' | null;

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** textContent 를 값이 바뀔 때만 설정 */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export class Ui {
  private screens: Record<Exclude<ScreenId, null>, HTMLDivElement>;
  private hud: HTMLDivElement;
  private hpFill: HTMLDivElement;
  private hpLabel: HTMLDivElement;
  private xpFill: HTMLDivElement;
  private xpLabel: HTMLDivElement;
  private timerMain: HTMLSpanElement;
  private timerSub: HTMLSpanElement;
  private killsText: HTMLDivElement;
  private loadoutText: HTMLDivElement;
  private banner: HTMLDivElement;
  private bossBar: HTMLDivElement;
  private bossFill: HTMLDivElement;
  private cards: HTMLDivElement;
  private levelTitle: HTMLHeadingElement;
  private resultTitle: HTMLHeadingElement;
  private resultReason: HTMLParagraphElement;
  private resultStats: HTMLDListElement;
  private bannerTimer = 0;
  private current: ScreenId = null;

  constructor(root: HTMLElement, private cb: UiCallbacks) {
    root.innerHTML = '';

    // ---------- HUD ----------
    this.hud = el('div', 'hud hidden');
    const top = el('div', 'hud-top');
    const bars = el('div', 'bars');
    const hpBar = el('div', 'bar hp');
    this.hpFill = el('div', 'fill');
    this.hpLabel = el('div', 'label');
    hpBar.append(this.hpFill, this.hpLabel);
    const xpBar = el('div', 'bar xp');
    this.xpFill = el('div', 'fill');
    this.xpLabel = el('div', 'label');
    xpBar.append(this.xpFill, this.xpLabel);
    bars.append(hpBar, xpBar);
    const timer = el('div', 'timer');
    this.timerMain = el('span');
    this.timerSub = el('span', 'sub');
    timer.append(this.timerMain, this.timerSub);
    const side = el('div', 'side');
    this.killsText = el('div');
    this.loadoutText = el('div', 'loadout');
    side.append(this.killsText, this.loadoutText);
    top.append(bars, timer, side);
    this.banner = el('div', 'banner hidden');
    this.bossBar = el('div', 'boss-bar hidden');
    const bossBarInner = el('div', 'bar');
    this.bossFill = el('div', 'fill');
    bossBarInner.append(this.bossFill);
    this.bossBar.append(el('div', 'name', ENEMY_NAMES.boss), bossBarInner);
    const hint = el('div', 'pause-hint');
    const pauseBtn = el('button', 'pause-btn', '일시정지 (Esc)');
    pauseBtn.addEventListener('click', () => this.cb.onPause());
    pauseBtn.tabIndex = -1; // 키보드 포커스로 Enter 가 눌리지 않도록
    hint.append(pauseBtn);
    this.hud.append(top, this.banner, this.bossBar, hint);

    // ---------- 타이틀 ----------
    const title = this.makeScreen();
    const tp = el('div', 'panel');
    tp.dataset.term = '■ 현장 단말기 · 지휘 회선 연결됨';
    const controls = el('ul', 'controls');
    controls.innerHTML = `
      <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 또는 방향키: 이동</li>
      <li>무기는 가장 가까운 외계체를 향해 자동으로 발사됩니다</li>
      <li>외계체가 떨어뜨린 <span class="xp-word">에너지 시료</span>를 모아 레벨업</li>
      <li>레벨업 시 <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 또는 클릭으로 장비 강화 선택</li>
      <li><kbd>Esc</kbd> / <kbd>P</kbd>: 일시정지</li>
      <li>${formatTime(BALANCE.run.bossTime)}에 나타나는 ${ENEMY_NAMES.boss}를 ${formatTime(BALANCE.run.timeLimit)} 전에 제거하면 임무 성공</li>`;
    const startBtn = el('button', 'primary', '시작하기 (Enter)');
    startBtn.addEventListener('click', () => this.cb.onStart());
    const tb = el('div', 'buttons');
    tb.append(startBtn);
    if (cb.onCampaign) tb.append(Object.assign(el('button', undefined, '작전 선택 (C)'), { onclick: () => cb.onCampaign?.() }));
    tp.append(
      el('h1', undefined, GAME_TITLE),
      el('p', 'subtitle tagline', GAME_SUBTITLE),
      el('p', 'briefing', GAME_BRIEFING),
      controls,
      tb,
    );
    title.append(tp);

    // ---------- 레벨업 ----------
    const levelup = this.makeScreen();
    const lp = el('div', 'panel');
    lp.dataset.term = '■ 장비 보급 · 강화 항목 선택';
    this.levelTitle = el('h2', undefined, '레벨 업!');
    this.cards = el('div', 'cards');
    lp.append(this.levelTitle, el('p', 'subtitle', '강화할 장비를 하나 선택하세요'), this.cards);
    levelup.append(lp);

    // ---------- 일시정지 ----------
    const pause = this.makeScreen();
    const pp = el('div', 'panel');
    pp.dataset.term = '■ 작전 보류 · 시간 정지';
    const resumeBtn = el('button', 'primary', '계속하기 (Esc)');
    resumeBtn.addEventListener('click', () => this.cb.onResume());
    const pTitleBtn = el('button', undefined, '타이틀로');
    pTitleBtn.addEventListener('click', () => this.cb.onTitle());
    const pb = el('div', 'buttons');
    pb.append(resumeBtn, pTitleBtn);
    pp.append(el('h2', undefined, '일시정지'), el('p', 'subtitle', '타이틀로 나가면 이번 임무 기록은 사라집니다.'), pb);
    pause.append(pp);

    // ---------- 결과 ----------
    const result = this.makeScreen();
    const rp = el('div', 'panel');
    rp.dataset.term = '■ 작전 보고 · 기록 송신';
    this.resultTitle = el('h2', 'result-title');
    this.resultReason = el('p', 'subtitle');
    this.resultStats = el('dl', 'stats');
    const retryBtn = el('button', 'primary', '재도전 (Enter)');
    retryBtn.addEventListener('click', () => this.cb.onRetry());
    const rTitleBtn = el('button', undefined, '타이틀로');
    rTitleBtn.addEventListener('click', () => this.cb.onTitle());
    const rb = el('div', 'buttons');
    rb.append(retryBtn, rTitleBtn);
    rp.append(this.resultTitle, this.resultReason, this.resultStats, rb);
    result.append(rp);

    this.screens = { title, levelup, pause, result };
    root.append(this.hud, title, levelup, pause, result);
  }

  private makeScreen(): HTMLDivElement {
    return el('div', 'screen hidden');
  }

  get screen(): ScreenId {
    return this.current;
  }

  show(id: ScreenId): void {
    this.current = id;
    for (const [key, node] of Object.entries(this.screens)) {
      node.classList.toggle('hidden', key !== id);
    }
    if (id) {
      const btn = this.screens[id].querySelector('button');
      btn?.focus({ preventScroll: true });
    }
  }

  setHudVisible(visible: boolean): void {
    this.hud.classList.toggle('hidden', !visible);
  }

  showBanner(text: string, seconds = 2.5): void {
    setText(this.banner, text);
    this.banner.classList.remove('hidden');
    this.bannerTimer = seconds;
  }

  updateBanner(dt: number): void {
    if (this.bannerTimer <= 0) return;
    this.bannerTimer -= dt;
    if (this.bannerTimer <= 0) this.banner.classList.add('hidden');
  }

  hideBanner(): void {
    this.bannerTimer = 0;
    this.banner.classList.add('hidden');
  }

  updateHud(state: RunState): void {
    const p = state.player;
    this.hpFill.style.width = `${(p.hp / p.maxHp) * 100}%`;
    setText(this.hpLabel, `HP ${Math.ceil(p.hp)} / ${p.maxHp}`);
    const need = xpToNext(state.level, state.balance);
    this.xpFill.style.width = `${Math.min(1, state.xp / need) * 100}%`;
    setText(this.xpLabel, `Lv ${state.level}  ·  XP ${state.xp} / ${need}`);

    const run = state.balance.run;
    setText(this.timerMain, formatTime(state.time));
    if (state.chapter.boss.enabled && state.time < run.bossTime) {
      setText(this.timerSub, `${ENEMY_NAMES.boss} 출현까지 ${formatTime(run.bossTime - state.time)}`);
    } else {
      setText(this.timerSub, `제한 시간 ${formatTime(run.timeLimit - state.time)}`);
    }
    setText(this.killsText, `처치 ${state.kills}`);

    const parts: string[] = [];
    for (const id of ['projectile', 'orbit', 'pulse'] as const) {
      const lv = state.weaponLevels[id];
      if (lv > 0) parts.push(`${UPGRADE_NAMES[id]} ${lv >= state.balance.weapons[id].maxLevel ? 'MAX' : `Lv${lv}`}`);
    }
    for (const id of ['speed', 'maxHp', 'might'] as const) {
      const lv = state.passiveLevels[id];
      if (lv > 0) parts.push(`${UPGRADE_NAMES[id]} ${lv >= state.balance.passives[id].maxLevel ? 'MAX' : `Lv${lv}`}`);
    }
    setText(this.loadoutText, parts.join('\n'));
    this.loadoutText.style.whiteSpace = 'pre-line';

    const boss = state.boss;
    if (boss && boss.alive) {
      this.bossBar.classList.remove('hidden');
      this.bossFill.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    } else {
      this.bossBar.classList.add('hidden');
    }
  }

  /** 현재 레벨업 선택지로 카드를 만든다. */
  renderChoices(state: RunState): void {
    this.cards.innerHTML = '';
    const pending = state.pendingLevelUps;
    setText(this.levelTitle, pending > 1 ? `레벨 업! (남은 선택 ${pending})` : '레벨 업!');
    state.levelUpChoices.forEach((id: UpgradeId, index) => {
      const current = isWeapon(id) ? state.weaponLevels[id] : state.passiveLevels[id];
      const next = current + 1;
      const card = el('button', 'card');
      card.append(
        el('span', 'key', `[${index + 1}]`),
        el('span', 'name', UPGRADE_NAMES[id]),
        el('span', current === 0 ? 'tag new' : 'tag', current === 0 ? '신규 획득' : `Lv ${current} → ${next}`),
        el('span', 'desc', describeUpgrade(id, next)),
      );
      card.addEventListener('click', () => this.cb.onChoose(index));
      this.cards.append(card);
    });
    const first = this.cards.querySelector('button');
    first?.focus({ preventScroll: true });
  }

  renderResult(state: RunState): void {
    const o = state.outcome;
    const victory = o?.result === 'victory';
    this.resultTitle.className = `result-title ${victory ? 'victory' : 'defeat'}`;
    setText(this.resultTitle, victory ? '임무 성공' : '임무 실패');
    let reason = '';
    if (o?.result === 'victory') reason = `${ENEMY_NAMES.boss}를 제거했습니다. 구조 신호 송신 성공!`;
    else if (o?.reason === 'death') reason = `${PLAYER_NAME}의 HP가 모두 소진되었습니다.`;
    else if (o?.reason === 'timeout') reason = `제한 시간 ${formatTime(state.balance.run.timeLimit)} 안에 ${ENEMY_NAMES.boss}를 제거하지 못해 구조 신호가 끊겼습니다.`;
    setText(this.resultReason, reason);
    const rows: [string, string][] = [
      ['생존 시간', formatTime(state.time)],
      ['제거한 외계체', String(state.kills)],
      ['최종 레벨', String(state.level)],
      ['받은 피해', String(state.stats.damageTaken)],
    ];
    this.resultStats.innerHTML = '';
    for (const [k, v] of rows) this.resultStats.append(el('dt', undefined, k), el('dd', undefined, v));
  }
}

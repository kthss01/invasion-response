// DOM 기반 화면(타이틀·레벨업·일시정지·결과)과 HUD.
// HUD 는 값이 바뀔 때만 DOM 을 갱신해 매 프레임 비용을 줄인다.
import { visualSettingsPanel } from './visualSettingsView';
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
import { objectiveAchieved } from '../simulation/objectives';
import { bossName, dropshipLine, extractLabel } from './objectiveText';
import { SquadBar } from './hud/squadBar';
import { SquadPlate } from './hud/squadPlate';
import { LOOT_KINDS, type LootKind } from '../content/visuals';
import { LOOT_NAMES } from '../content/content';
import { lootIcon, type LootHudView } from './lootView';
import { activeSpriteBank } from './sprites';
import { ShiftHud } from './shift/shiftHud';
import { TacticPicker } from './shift/tacticPicker';

export interface UiCallbacks {
  onStart(): void;
  onResume(): void;
  onRetry(): void;
  onTitle(): void;
  onChoose(index: number): void;
  /** 전술 후보 다시 뽑기 (분대 누적 레벨 5부터, 18 문서 3절) */
  onRerollTactics?(): void;
  onPause(): void;
  onCampaign?(): void; // 작전 선택 화면 (campaignUi.ts)
  /** 철수 요청 (일시정지 메뉴 "철수" 버튼, X 키와 같음). 없으면 버튼을 숨긴다 */
  onAbort?(): void;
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
  /** 미니맵이 들어갈 자리 */
  readonly mapSlot: HTMLDivElement;
  /** 상단 분대 초상화 HUD (결정 29, hud/squadBar.ts). HUD 와 함께 보이고 숨는다 */
  private squadBar: SquadBar;
  /** 뱀서 전환 런에서만 보인다: 분대 레벨 표시와 전술 고르기 (shift/) */
  private shiftHud = new ShiftHud();
  /** 분대 이름판: 한 분대로 나간 작전에서만 체력 상자 안에 보인다 (hud/squadPlate.ts) */
  private squadPlate = new SquadPlate();
  private tactics = new TacticPicker((i) => this.cb.onChoose(i), () => this.cb.onRerollTactics?.());
  private hpFill: HTMLDivElement;
  private hpLabel: HTMLDivElement;
  private xpFill: HTMLDivElement;
  private xpLabel: HTMLDivElement;
  private xpBar: HTMLDivElement;
  /** 지상 작전 "확보한 전리품" 줄 (결정 26·27: 레벨·경험치 막대 대신) */
  private lootStrip: HTMLDivElement;
  private lootItems = new Map<LootKind, { root: HTMLElement; count: HTMLElement; iconReady: boolean }>();
  private lootField: HTMLElement;
  private lootEmpty: HTMLElement;
  private lootKey = '';
  private abortBtn!: HTMLButtonElement;
  private abortNote!: HTMLParagraphElement;
  private pauseTitleNote!: HTMLParagraphElement;
  private timerMain: HTMLSpanElement;
  private timerSub: HTMLSpanElement;
  private killsText: HTMLDivElement;
  private loadoutText: HTMLDivElement;
  private banner: HTMLDivElement;
  private bossBar: HTMLDivElement;
  private bossBarName: HTMLDivElement;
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
    this.xpBar = xpBar;
    this.xpFill = el('div', 'fill');
    this.xpLabel = el('div', 'label');
    xpBar.append(this.xpFill, this.xpLabel);
    this.lootStrip = el('div', 'loot-strip hidden');
    this.lootStrip.append(el('span', 'term-label', '확보 전리품'));
    this.lootEmpty = el('span', 'loot-empty', '없음');
    this.lootField = el('span', 'loot-field');
    this.lootStrip.append(this.lootEmpty);
    for (const kind of LOOT_KINDS) {
      const root = el('span', `loot-item hidden loot-${kind}`);
      root.title = LOOT_NAMES[kind];
      const count = el('b');
      root.append(lootIcon(null, kind), count);
      this.lootItems.set(kind, { root, count, iconReady: false });
      this.lootStrip.append(root);
    }
    this.lootStrip.append(this.lootField);
    bars.append(this.squadPlate.root, hpBar, xpBar, this.lootStrip);
    const timer = el('div', 'timer');
    this.timerMain = el('span');
    this.timerSub = el('span', 'sub');
    timer.append(this.timerMain, this.timerSub);
    const side = el('div', 'side');
    this.killsText = el('div');
    this.loadoutText = el('div', 'loadout');
    side.append(this.killsText, this.loadoutText);
    // 미니맵은 처치 수 상자 아래에 매달린다 (minimap/, 결정 66)
    this.mapSlot = el('div', 'hud-map-slot');
    this.mapSlot.append(side);
    const left = el('div', 'hud-left');
    left.append(bars, this.shiftHud.root);
    top.append(left, timer, this.mapSlot);
    this.banner = el('div', 'banner hidden');
    this.bossBar = el('div', 'boss-bar hidden');
    const bossBarInner = el('div', 'bar');
    this.bossFill = el('div', 'fill');
    bossBarInner.append(this.bossFill);
    this.bossBarName = el('div', 'name', ENEMY_NAMES.boss);
    this.bossBar.append(this.bossBarName, bossBarInner);
    const hint = el('div', 'pause-hint');
    const pauseBtn = el('button', 'pause-btn', '일시정지 (Esc)');
    pauseBtn.addEventListener('click', () => this.cb.onPause());
    pauseBtn.tabIndex = -1; // 키보드 포커스로 Enter 가 눌리지 않도록
    hint.append(pauseBtn);
    this.hud.append(top, this.banner, this.bossBar, hint);
    this.squadBar = new SquadBar(this.hud);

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
    const tp2 = el('div', 'panel hidden');
    tp2.dataset.term = '■ 전술 지원 · 이번 전투 한정';
    tp2.append(this.tactics.root);
    levelup.append(lp, tp2);

    // ---------- 일시정지 ----------
    const pause = this.makeScreen();
    const pp = el('div', 'panel');
    pp.dataset.term = '■ 작전 보류 · 시간 정지';
    const resumeBtn = el('button', 'primary', '계속하기 (Esc)');
    resumeBtn.addEventListener('click', () => this.cb.onResume());
    const pTitleBtn = el('button', undefined, '타이틀로');
    pTitleBtn.addEventListener('click', () => this.cb.onTitle());
    const pb = el('div', 'buttons');
    pb.append(resumeBtn);
    // 철수: 후송 지점을 열고 작전을 이어 간다. 탈출한 대원과 확보 전리품만 귀환, 작전은 실패(철수)로 기록
    this.abortBtn = el('button', 'abort-btn danger', '탈출 요청 (X)');
    this.abortBtn.addEventListener('click', () => this.cb.onAbort?.());
    this.abortBtn.classList.toggle('hidden', !cb.onAbort);
    pb.append(this.abortBtn, pTitleBtn);
    this.abortNote = el('p', 'subtitle abort-note', '탈출 요청: 수송기가 30초 뒤 착륙 지점에 온다. 탄 대원과 확보한 전리품만 귀환하고, 목표 전이면 철수로 기록된다. 취소할 수 없다.');
    this.abortNote.classList.toggle('hidden', !cb.onAbort);
    this.pauseTitleNote = el('p', 'subtitle pause-title-note', '타이틀로 나가면 이번 임무 기록은 사라집니다.');
    pp.append(el('h2', undefined, '일시정지'), this.pauseTitleNote, this.abortNote, pb, visualSettingsPanel());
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
    if (id !== 'levelup') this.tactics.close();
    for (const [key, node] of Object.entries(this.screens)) {
      node.classList.toggle('hidden', key !== id);
    }
    if (id) {
      const btn = this.screens[id].querySelector('button');
      btn?.focus({ preventScroll: true });
    }
  }

  /** 일시정지 창의 "타이틀로" 안내. 캠페인 런이면 작전을 철수로 처리하고 저장한다 */
  setPauseCampaign(campaign: boolean): void {
    this.pauseTitleNote.textContent = campaign
      ? '타이틀로 나가면 이번 작전은 철수로 처리됩니다. 대원은 귀환하고 보상은 없습니다.'
      : '타이틀로 나가면 이번 임무 기록은 사라집니다.';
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

  /**
   * 지상 작전 전리품 표시. view 가 있으면 레벨·경험치 막대를 숨기고 "확보 전리품" 줄을 보인다.
   * null 이면 예전 경험치 막대로 돌아간다(공중전 등 카드 성장을 쓰는 런).
   */
  updateLoot(view: LootHudView | null): void {
    if (!view) {
      if (this.lootKey !== '') {
        this.lootKey = '';
        this.lootStrip.classList.add('hidden');
        this.xpBar.classList.remove('hidden');
      }
      return;
    }
    let field = 0;
    for (const k of LOOT_KINDS) field += view.onField?.[k] ?? 0;
    const key = LOOT_KINDS.map((k) => view.secured[k] ?? 0).join(',') + `|${field}`;
    if (key === this.lootKey) return;
    this.lootKey = key;
    this.xpBar.classList.add('hidden');
    this.lootStrip.classList.remove('hidden');
    const bank = activeSpriteBank();
    let any = false;
    for (const kind of LOOT_KINDS) {
      const item = this.lootItems.get(kind)!;
      const n = view.secured[kind] ?? 0;
      item.root.classList.toggle('hidden', n <= 0);
      if (n <= 0) continue;
      any = true;
      setText(item.count, String(n));
      // 스프라이트가 준비된 뒤 아이콘을 한 번 바꿔 끼운다
      if (!item.iconReady && bank?.set) {
        item.root.firstChild?.replaceWith(lootIcon(bank, kind));
        item.iconReady = true;
      }
    }
    this.lootEmpty.classList.toggle('hidden', any);
    setText(this.lootField, field > 0 ? `현장 ${field}` : '');
    this.lootField.title = '성공하면 회수반이 현장에 남은 전리품을 모두 수거한다. 철수하면 확보분만.';
  }

  updateHud(state: RunState): void {
    this.squadBar.update(state);
    this.shiftHud.update(state);
    this.squadPlate.update(state);
    const p = state.player;
    this.hpFill.style.width = `${(p.hp / p.maxHp) * 100}%`;
    setText(this.hpLabel, state.launch.hpCells ? `체력 ${p.hp} / ${p.maxHp}칸` : `HP ${Math.ceil(p.hp)} / ${p.maxHp}`);
    const need = xpToNext(state.level, state.balance);
    this.xpFill.style.width = `${Math.min(1, state.xp / need) * 100}%`;
    setText(this.xpLabel, `Lv ${state.level}  ·  XP ${state.xp} / ${need}`);

    const run = state.balance.run;
    setText(this.timerMain, formatTime(state.time));
    // 목표 달성 뒤에는 제한 시간이 없다: 후송 지점까지 가기만 하면 된다
    const achieved = objectiveAchieved(state);
    this.timerSub.classList.toggle('extract', achieved || state.abortRequested);
    const ship = dropshipLine(state); // 수송기 탈출 (12.1)
    this.timerSub.classList.toggle('extract', achieved || state.abortRequested || ship !== null);
    if (ship) {
      setText(this.timerSub, state.dropship?.cause === 'abort' ? `철수 중 · ${ship}` : ship);
    } else if (achieved) {
      setText(this.timerSub, '목표 달성 · 후송 지점으로 이동');
    } else if (state.abortRequested) {
      setText(this.timerSub, `철수 중 · 후송 지점으로 (제한 ${formatTime(run.timeLimit - state.time)})`);
    } else if (state.objective.kind === 'defend') {
      setText(this.timerSub, `${state.objective.act + 1}막 / ${state.objective.def.acts.length}막`);
    } else if (state.objective.kind === 'defuse') {
      // 확산 저지는 제한 시간보다 확산이 먼저 온다: 시계 둘이 서로 다른 시간을 보이지 않게 한다
      setText(this.timerSub, `확산까지 ${formatTime(state.objective.leftTicks * run.fixedDt)}`);
    } else if (state.chapter.boss.enabled && state.time < run.bossTime) {
      setText(this.timerSub, `${bossName(state)} 출현까지 ${formatTime(run.bossTime - state.time)}`);
    } else {
      setText(this.timerSub, `제한 시간 ${formatTime(run.timeLimit - state.time)}`);
    }
    // 이미 철수 중이거나 목표를 달성해 후송 지점이 열렸으면 철수 버튼은 의미가 없다
    const noExit = state.objective.kind === 'defend'; // 기지 방어전에는 철수가 없다
    this.abortBtn.classList.toggle('hidden', noExit || !this.cb.onAbort);
    this.abortNote.classList.toggle('hidden', noExit || !this.cb.onAbort);
    const abortDone = noExit || state.abortRequested || achieved || state.dropship !== null || state.outcome !== null;
    setText(this.abortBtn, `${extractLabel(state).label} (X)`);
    if (this.abortBtn.disabled !== abortDone) {
      this.abortBtn.disabled = abortDone;
      this.abortBtn.title = abortDone ? '이미 수송기가 오고 있습니다' : '';
    }
    setText(this.killsText, `처치 ${state.kills}`);

    const parts: string[] = [];
    for (const id of ['projectile', 'orbit', 'pulse'] as const) {
      if (state.shift && id !== 'projectile') continue; // 드론·충격파는 분대 레벨 칸의 전술로 보인다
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
      if (this.bossBar.classList.contains('hidden')) this.bossBar.classList.remove('hidden');
      setText(this.bossBarName, bossName(state)); // 챕터 보스 이름 (2부 작전은 지금 보스)
      this.bossFill.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    } else if (!this.bossBar.classList.contains('hidden')) {
      this.bossBar.classList.add('hidden');
    }
  }

  /** 현재 레벨업 선택지로 카드를 만든다. */
  renderChoices(state: RunState): void {
    const [cards, tactics] = this.screens.levelup.children;
    cards.classList.toggle('hidden', !!state.shift);
    tactics.classList.toggle('hidden', !state.shift);
    this.screens.levelup.classList.toggle('shift-picking', !!state.shift);
    if (state.shift) return; // 전술 고르기는 화면이 보인 뒤에 연다 (openTactics)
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

  /** 뱀서 전환: 전술 고르기 창을 채운다. show('levelup') 다음에 부른다 (초점을 창에 둔다) */
  openTactics(state: RunState): void {
    this.tactics.open(state);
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
      state.launch.hpCells ? ['잃은 체력 칸', `${state.stats.damageTaken}칸`] : ['받은 피해', String(state.stats.damageTaken)],
    ];
    this.resultStats.innerHTML = '';
    for (const [k, v] of rows) this.resultStats.append(el('dt', undefined, k), el('dd', undefined, v));
  }
}

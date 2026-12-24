// 테스트 모드 화면 (결정 40): 지상 작전 실험실·공중전 실험실·빠른 프리셋·결과 요약.
// XCOM 식 시험장 단말기 분위기. 설정 편집은 이 화면이 하고, 저장·출격은 소유자(src/app/sandboxFlow.ts)가 TestActions 로 받는다.
// 결과는 캠페인에 반영되지 않는다. 원작 UI·문구는 쓰지 않는다.
import './sandbox.css';
import { findScenario } from '../../sandbox/scenarios';
import { findAugment, SANDBOX_AUGMENTS, normalizeAugments } from '../../sandbox/augments';
import { cellAbilityText } from '../../content/healthCells';
import { abilityOptions } from '../../content/classes';
import { HULLS, AIR_FOUNDRY_EFFECT, AIR_MISSILES, AIR_WEAPONS, AIR_MODULES, AIR_WING, PILOT_SKILL_EFFECT, WING_ORDERS, type WingOrder } from '../../content/aircraft';
import { PILOT_SKILL_NAMES, PILOT_SKILL_ORDER } from '../../content/pilots';
import { CHAPTERS } from '../../content/chapters';
import { CLASS_NAMES, itemName, RANK_NAMES, WEAPON_TIER_NAMES } from '../../content/content';
import { findFoundryProject } from '../../content/foundry';
import { gunsForClass, TARGET_PRIORITIES, TARGET_PRIORITY_IDS, TIER_ORDER } from '../../content/guns';
import { findItem } from '../../content/items';
import { COVERT_OPERATIONS, type CovertMode } from '../../content/covertMissions';
import { rivalName, type RivalTeam } from '../../content/rival';
import { findEnemyResearch } from '../../content/research';
import { UFO_NAMES, ALIEN_STAGE_MAX } from '../../content/ufos';
import type { PilotSkills, RankIndex } from '../../squad/contract';
import {
  armorIds,
  airMissileIds,
  defendIdOf,
  airWeaponIdsFor,
  defaultSoldier,
  airFoundryIds,
  groundFoundryIds,
  itemIdsFor,
  missionIds,
  moduleSlotsFor,
  normalizeConfig,
  normalizeSoldier,
  PILOT_SKILL_MAX,
  PILOT_SKILL_PRESETS,
  rankRange,
  SANDBOX_CLASSES,
  INTERIOR_NAMES,
  SANDBOX_INTERIORS,
  SANDBOX_PLACE_NAMES,
  SANDBOX_PLACES,
  SANDBOX_ITEM_SLOTS,
  SANDBOX_BEACON_COUNTS,
  SANDBOX_RIVAL_TEAMS,
  SANDBOX_RIVALS,
  SANDBOX_SKINS,
  SANDBOX_SPEEDS,
  SANDBOX_SQUAD_MAX,
  SANDBOX_THREAT_MAX,
  UFO_CLASSES,
  withClass,
  type SandboxConfig,
  type SandboxMissionId,
  type SandboxRival,
  type SandboxSkin,
  type SandboxSoldierConfig,
} from '../../sandbox/config';
import { SANDBOX_DEFEND_NAMES } from '../../sandbox/bases';
import { sandboxPilot, soldierAbilities, soldierStats } from '../../sandbox/launch';
import { SANDBOX_PRESETS } from '../../sandbox/presets';
import type { AirSummary, GroundSummary } from '../../sandbox/stats';
import { button, el, numberInput, range, section, select, toggle } from './dom';
import { ruleToggles, savedSituations, scenarioCards, scenarioDetail, type ScenarioViewHost } from './scenarioView';
import { loadSituations, saveSituations, withSituation, type SavedSituation } from '../../sandbox/storage';
import { compareRows } from '../../sandbox/stats';
import { soundLabOpen, soundLabPanel, soundLabTab } from '../../audio/lab/soundLab';

export interface SandboxActions {
  /** 설정이 바뀌었다 (저장은 소유자) */
  change(config: SandboxConfig): void;
  launchGround(): void;
  launchAir(): void;
  /** 타이틀로 */
  back(): void;
  /** 결과 화면의 "같은 설정으로 다시" */
  retry(): void;
  /** 상황 장면 그림 (data URL). 그릴 수 없으면 null */
  thumbnail(config: SandboxConfig): Promise<string | null>;
}

/** 장면 그림 대기열 키: 실험실 + 그 실험실 설정 (같은 설정이면 같은 그림) */
function thumbKey(c: SandboxConfig): string {
  const text = c.lab + JSON.stringify(c.lab === 'ground' ? c.ground : c.air);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `${c.lab}-${h.toString(16)}`;
}

const THUMB_CACHE_MAX = 80;

export type SandboxSummary = GroundSummary | AirSummary;

const RIVAL_OPTION_NAMES: Record<SandboxRival, string> = {
  off: '끔',
  '0': '응답회만 (외계 무리 없음)',
  '40': '외계 무리 40%와 함께',
  '70': '외계 무리 70%와 함께',
};

const RIVAL_TEAM_NAMES: Record<RivalTeam, string> = {
  agents: '침투원만',
  mixed: '섞인 조 (조장 포함)',
  shield: '방패수 중심',
  gunner: '제압수 중심',
  marksman: '관측 사수 중심',
  medic: '응급수 중심',
};

const SKIN_NAMES: Record<SandboxSkin, string> = {
  auto: '자동 (챕터 진행도)',
  vanguard: '선발대',
  infested: '감염',
  machine: '기계',
  mixed: '혼성',
};

function missionName(id: SandboxMissionId): string {
  if (id.startsWith('story:')) {
    const ch = CHAPTERS.find((c) => `story:${c.id}` === id);
    return ch ? `스토리 ${ch.number} · ${ch.title}` : id;
  }
  if (id === 'crash') return '추락지 회수';
  if (id.startsWith('covert:')) return COVERT_OPERATIONS[id.slice('covert:'.length) as CovertMode].title;
  const defend = defendIdOf(id);
  if (defend) return SANDBOX_DEFEND_NAMES[defend];
  const general: Record<string, string> = { 'general:recover': '일반 · 회수', 'general:capture': '일반 · 포획', 'general:eliminate': '일반 · 섬멸', 'general:destroy': '일반 · 거점 파괴', 'general:defuse': '일반 · 확산 저지', 'general:escort': '일반 · 호송', 'general:rescue': '일반 · 구조', 'general:raid': '일반 · 비행체 돌입' };
  return general[id] ?? id;
}

/** 결과 표 한 칸 (이름 + 값을 묶어 줄바꿈해도 어긋나지 않게) */
function statPair(k: string, v: string): HTMLElement {
  const d = el('div', 'sbx-stat');
  d.append(el('dt', undefined, k), el('dd', undefined, v));
  return d;
}

function fmtTime(sec: number): string {
  return `${Math.floor(sec / 60)}분 ${Math.floor(sec % 60)}초`;
}

export class SandboxScreen {
  private readonly root: HTMLDivElement;
  private config: SandboxConfig | null = null;
  private result: SandboxSummary | null = null;
  /** 이전 판 결과와 이름 (같은 종류) */
  private prev: { summary: SandboxSummary; label: string } | null = null;
  private resultLabel = '';
  /** 장면 그림 (키 → data URL) */
  private readonly thumbs = new Map<string, string>();
  private readonly thumbFailed = new Set<string>();
  private thumbQueue: { key: string; config: SandboxConfig }[] = [];
  private pumping = false;
  private saves: SavedSituation[] = loadSituations();
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: SandboxActions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen sandbox-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 지금 결과 화면인가 */
  get showingResult(): boolean {
    return this.visible && this.result !== null;
  }

  /** 설정 화면 */
  show(config: SandboxConfig): void {
    this.config = config;
    this.result = null;
    this.open();
  }

  /** 결과 요약 화면 (prev: 같은 종류의 이전 판) */
  showResult(config: SandboxConfig, summary: SandboxSummary, prev: { summary: SandboxSummary; label: string } | null = null, label = ''): void {
    this.config = config;
    this.result = summary;
    this.prev = prev;
    this.resultLabel = label;
    this.open();
  }

  // ─── 장면 그림 대기열 (결정 75) ───

  /** 그림 칸. 준비된 그림이 있으면 바로, 없으면 대기열에 넣고 준비되는 대로 채운다 */
  private thumb(config: SandboxConfig, big: boolean): HTMLElement {
    const key = thumbKey(config);
    const box = el('div', `sbx-thumb${big ? ' big' : ''}`, undefined, { 'data-thumb': key });
    if (!this.fillThumb(box, key)) {
      box.classList.add('loading');
      box.append(el('span', 'sbx-thumb-wait', this.thumbFailed.has(key) ? '그림 없음' : '장면 그리는 중…'));
      if (!this.thumbFailed.has(key) && !this.thumbQueue.some((q) => q.key === key)) {
        const item = { key, config: normalizeConfig(config) };
        if (big) this.thumbQueue.unshift(item);
        else this.thumbQueue.push(item);
      }
      queueMicrotask(() => void this.pumpThumbs());
    }
    return box;
  }

  private fillThumb(box: HTMLElement, key: string): boolean {
    const url = this.thumbs.get(key);
    if (!url) return false;
    const img = el('img', undefined, undefined, { src: url, alt: '', 'data-thumb-ready': '1' });
    box.classList.remove('loading');
    box.replaceChildren(img);
    return true;
  }

  private async pumpThumbs(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.visible && !this.result && this.thumbQueue.length > 0) {
        const { key, config } = this.thumbQueue.shift()!;
        if (this.thumbs.has(key)) continue;
        // 지금 화면에 없는 그림은 건너뛴다 (값을 여러 번 바꿔 쌓인 옛 그림)
        if (!this.root.querySelector(`[data-thumb="${key}"]`)) continue;
        const url = await this.actions.thumbnail(config).catch(() => null);
        if (url) {
          this.thumbs.set(key, url);
          if (this.thumbs.size > THUMB_CACHE_MAX) this.thumbs.delete(this.thumbs.keys().next().value!);
          this.root.querySelectorAll<HTMLElement>(`[data-thumb="${key}"]`).forEach((b) => this.fillThumb(b, key));
        } else {
          this.thumbFailed.add(key);
          this.root.querySelectorAll<HTMLElement>(`[data-thumb="${key}"] .sbx-thumb-wait`).forEach((b) => (b.textContent = '그림 없음'));
        }
        // 한 장씩 숨을 돌려 화면이 굳지 않게
        await new Promise((r) => setTimeout(r, 16));
      }
    } finally {
      this.pumping = false;
    }
  }

  hide(): void {
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
  }

  private open(): void {
    this.root.classList.remove('hidden');
    document.removeEventListener('keydown', this.onKey);
    document.addEventListener('keydown', this.onKey);
    this.render(false);
  }

  private set(next: SandboxConfig): void {
    this.config = normalizeConfig(next);
    this.actions.change(this.config);
    this.render(true);
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible) return;
    // 아래 화면(app.ts 의 window 키 입력)으로 키가 새지 않게 한다
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.result) {
        this.result = null;
        this.render(false);
      } else this.actions.back();
    } else if (e.key === 'Enter' && this.result && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      this.actions.retry();
    }
  }

  // ─── 그리기 ─────────────────────────────────────

  private render(keepScroll: boolean): void {
    const c = this.config;
    if (!c) return;
    const prev = this.root.querySelector('.sbx-body');
    const scroll = keepScroll && prev ? prev.scrollTop : 0;
    const frame = el('div', 'sbx');
    frame.append(this.header(c));
    const body = el('div', 'sbx-body');
    if (this.result) body.append(this.resultView(c, this.result));
    else {
      body.append(this.tabs(c));
      if (soundLabOpen()) body.append(soundLabPanel());
      else if (c.view === 'cards') body.append(...this.cardsView(c));
      else body.append(this.presets(c), c.lab === 'ground' ? this.groundLab(c) : this.airLab(c));
    }
    frame.append(body);
    this.root.replaceChildren(frame);
    body.scrollTop = scroll;
  }

  private header(c: SandboxConfig): HTMLElement {
    const h = el('header', 'sbx-head');
    const title = el('div', 'sbx-title');
    title.append(el('span', 'sbx-kicker', '■ 시험장 단말기 · 모의 전투 회선'), el('h1', undefined, '테스트 모드'));
    const badge = el('div', 'sbx-badge', '결과는 캠페인에 반영되지 않음');
    badge.setAttribute('role', 'note');
    const back = button('타이틀로 (Esc)', () => this.actions.back(), 'sbx-btn sbx-back', { 'data-action': 'back' });
    h.append(title, badge, back);
    const quick = this.headStart(c);
    if (quick) h.insertBefore(quick, back);
    return h;
  }

  /**
   * 머리의 바로 시작 (사용자 요청): 카드를 내려 보는 동안에도 늘 보이는 자리에서, 아래 "이 상황 시작"·"지상 작전 시작"과 같은 동작.
   * 상황 카드 탭은 카드를 고르기 전엔 막고, 고른 카드 이름을 함께 보인다. 결과 화면·음향 실험실에서는 그리지 않는다.
   */
  private headStart(c: SandboxConfig): HTMLElement | null {
    if (this.result || soundLabOpen()) return null;
    const ground = c.lab === 'ground';
    const launch = (): void => (ground ? this.actions.launchGround() : this.actions.launchAir());
    const wrap = el('div', 'sbx-head-start');
    let label: string;
    let note: string;
    let ready = true;
    if (c.view === 'cards') {
      const sc = findScenario(c.scenario);
      ready = !!sc && !sc.pending;
      label = ready ? (ground ? '▶ 이 상황 시작' : '▶ 이 상황으로 출격') : '▶ 상황 시작';
      note = ready && sc ? sc.name : '카드를 고르면 시작할 수 있다';
    } else {
      label = ground ? '▶ 지상 작전 시작' : '▶ 공중전 시작';
      note = ground ? '지상 작전 실험실 설정' : '공중전 실험실 설정';
    }
    const b = button(label, launch, 'sbx-btn sbx-head-go', { 'data-action': 'head-start' });
    b.disabled = !ready;
    b.title = ready ? `지금 조정한 값으로 시작 — ${note}` : note;
    wrap.append(el('span', `sbx-head-pick${ready ? '' : ' off'}`, note), b);
    return wrap;
  }

  private tabs(c: SandboxConfig): HTMLElement {
    const t = el('nav', 'sbx-tabs', undefined, { 'aria-label': '실험실' });
    const cards = c.view === 'cards';
    t.append(button('상황 카드', () => this.set({ ...c, view: 'cards' }), `sbx-tab${cards ? ' active' : ''}`, { 'data-view': 'cards', 'aria-pressed': String(cards) }));
    for (const [lab, label] of [
      ['ground', '지상 작전 실험실'],
      ['air', '공중전 실험실'],
    ] as const) {
      const on = !cards && c.lab === lab;
      const b = button(label, () => this.set({ ...c, lab, view: 'lab' }), `sbx-tab${on ? ' active' : ''}`, { 'data-lab': lab, 'aria-pressed': String(on) });
      t.append(b);
    }
    t.append(soundLabTab(t, () => this.render(true))); // 음향 실험실 (결정 52, 소리 세션)
    return t;
  }

  /** 상황 카드 화면 (결정 75): 고른 상황 → 카드 묶음 → 저장한 상황 */
  private cardsView(c: SandboxConfig): HTMLElement[] {
    const host: ScenarioViewHost = {
      config: c,
      set: (next) => this.set(next),
      launch: () => (c.lab === 'ground' ? this.actions.launchGround() : this.actions.launchAir()),
      thumb: (cfg, big) => this.thumb(cfg, big),
      missionName,
      seedRow: (seed, put, field) => this.seedRow(seed, put, field),
      fullLab: () => (c.lab === 'ground' ? this.groundLab(c) : this.airLab(c)),
      saves: this.saves,
      save: (name) => {
        this.saves = withSituation(this.saves, name, c);
        saveSituations(this.saves);
        this.render(true);
      },
      load: (s) => this.set({ ...s.config, view: s.config.scenario ? 'cards' : 'lab' }),
      remove: (s) => {
        this.saves = this.saves.filter((x) => x.id !== s.id);
        saveSituations(this.saves);
        this.render(true);
      },
    };
    const out: HTMLElement[] = [];
    const detail = scenarioDetail(host);
    if (detail) out.push(detail);
    else out.push(el('p', 'sbx-intro', '해 볼 상황을 고르면 장면 그림과 볼 것, 자주 쓰는 조정이 위에 열린다. 직접 처음부터 짜려면 위의 지상·공중 실험실 탭을 쓴다.'));
    out.push(scenarioCards(host), savedSituations(host));
    return out;
  }

  private presets(c: SandboxConfig): HTMLElement {
    const { root, body } = section('■ 빠른 프리셋', 'sbx-presets');
    for (const p of SANDBOX_PRESETS) {
      const b = button('', () => this.set(p.apply(c)), `sbx-preset lab-${p.lab}`, { 'data-preset': p.id });
      b.append(el('b', undefined, p.name), el('small', undefined, p.desc), el('i', undefined, p.lab === 'ground' ? '지상' : '공중'));
      body.append(b);
    }
    return root;
  }

  // ─── 지상 작전 실험실 ───

  private groundLab(c: SandboxConfig): HTMLElement {
    const lab = el('div', 'sbx-lab sbx-ground');
    const left = el('div', 'sbx-col sbx-squad-col');
    const right = el('div', 'sbx-col');
    left.append(this.squadPanel(c));
    right.append(this.missionPanel(c), this.foundryPanel(c), this.assistPanel(c, 'ground'));
    const go = button('지상 작전 시작', () => this.actions.launchGround(), 'sbx-btn sbx-go', { 'data-action': 'launch-ground' });
    right.append(go);
    lab.append(left, right);
    return lab;
  }

  private squadPanel(c: SandboxConfig): HTMLElement {
    const { root, body } = section(`■ 시험 분대 · ${c.ground.squad.length} / ${SANDBOX_SQUAD_MAX}명`, 'sbx-squad');
    const setSquad = (squad: SandboxSoldierConfig[]): void => this.set({ ...c, ground: { ...c.ground, squad } });
    c.ground.squad.forEach((s, i) => {
      const put = (next: SandboxSoldierConfig): void => setSquad(c.ground.squad.map((x, j) => (j === i ? next : x)));
      body.append(this.soldierCard(s, i, put, c.ground.squad.length > 1 ? () => setSquad(c.ground.squad.filter((_, j) => j !== i)) : null, c.ground.hpCells));
    });
    if (c.ground.squad.length < SANDBOX_SQUAD_MAX) {
      const last = c.ground.squad[c.ground.squad.length - 1];
      body.append(button('+ 대원 추가', () => setSquad([...c.ground.squad, last ? structuredClone(last) : defaultSoldier()]), 'sbx-btn sbx-add', { 'data-action': 'add-soldier' }));
    }
    return root;
  }

  /** cells: 체력 칸 규칙(설계 17)을 켰으면 능력 이름·설명을 칸 규칙 글(cellAbilityText)로 보인다 */
  private soldierCard(s: SandboxSoldierConfig, i: number, put: (s: SandboxSoldierConfig) => void, remove: (() => void) | null, cells = false): HTMLElement {
    const card = el('article', `sbx-soldier cls-${s.classId}`, undefined, { 'data-soldier': String(i) });
    const head = el('div', 'sbx-soldier-head');
    head.append(el('b', undefined, `대원 ${i + 1}`), el('span', undefined, `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}`));
    if (remove) head.append(button('제외', remove, 'sbx-mini', { 'data-action': 'remove-soldier' }));
    card.append(head);
    const grid = el('div', 'sbx-grid');
    const r = rankRange(s.classId);
    const ranks: [RankIndex, string][] = [];
    for (let k = r.min; k <= r.max; k++) ranks.push([k as RankIndex, `${k} · ${RANK_NAMES[k as RankIndex]}`]);
    grid.append(
      select('병과', s.classId, SANDBOX_CLASSES.map((id) => [id, CLASS_NAMES[id]] as const), (v) => put(withClass(s, v)), 'classId'),
      select('계급', s.rank, ranks, (v) => put(normalizeSoldier({ ...s, rank: v })), 'rank', s.classId === 'rookie'),
      select('총기', s.gun, gunsForClass(s.classId).map((g) => [g.id, g.name] as const), (v) => put(normalizeSoldier({ ...s, gun: v })), 'gun'),
      select('표적', s.targetPriority, TARGET_PRIORITY_IDS.map((t) => [t, TARGET_PRIORITIES[t].name] as const), (v) => put({ ...s, targetPriority: v }), 'targetPriority'),
      select('무기 단계', s.tier, TIER_ORDER.map((t) => [t, WEAPON_TIER_NAMES[t]] as const), (v) => put({ ...s, tier: v }), 'tier'),
      select('방어구', s.armor, armorIds().map((id) => [id, findItem(id)?.name ?? id] as const), (v) => put({ ...s, armor: v }), 'armor'),
    );
    const itemOpts: (readonly [string, string])[] = [['', '없음'], ...itemIdsFor(s.classId).map((id) => [id, findItem(id)?.name ?? id] as const)];
    for (let k = 0; k < SANDBOX_ITEM_SLOTS; k++) {
      grid.append(
        select(`소형 장비 ${k + 1}`, s.items[k] ?? '', itemOpts, (v) => {
          const items = s.items.slice();
          if (v) items[k] = v;
          else items.splice(k, 1);
          put(normalizeSoldier({ ...s, items: items.filter(Boolean) }));
        }, `item${k}`),
      );
    }
    card.append(grid);
    // 능력: 계급마다 (고정 1개 또는 2택 1)
    if (s.rank > 0) {
      const abil = el('div', 'sbx-abilities');
      const have = soldierAbilities(s);
      for (let k = 1; k <= s.rank; k++) {
        const opts = abilityOptions(s.classId, k as RankIndex);
        if (opts.length === 0) continue;
        const row = el('div', 'sbx-ab-row');
        row.append(el('span', 'sbx-ab-rank', RANK_NAMES[k as RankIndex]));
        for (const a of opts) {
          const on = have.includes(a.id);
          const fixed = opts.length === 1;
          const text = cells ? cellAbilityText(a.id) : null; // 칸 규칙에서 달라지는 능력만 글이 있다
          const b = button(text?.name ?? a.name, () => {
            if (fixed || on) return;
            put(normalizeSoldier({ ...s, picks: [...s.picks.filter((p) => !opts.some((o) => o.id === p)), a.id] }));
          }, `sbx-ab${on ? ' on' : ''}${fixed ? ' fixed' : ''}`, { 'data-ability': a.id, 'aria-pressed': String(on), title: text?.description ?? a.description });
          row.append(b);
        }
        abil.append(row);
      }
      card.append(abil);
    }
    const aug = augmentRows(s, put);
    if (aug) card.append(aug);
    const st = soldierStats(s.classId, s.rank);
    card.append(el('div', 'sbx-stats', `조준 ${st.aim} · HP ${st.maxHp} · 기동 ${st.mobility} · 의지 ${st.will} · 방어 ${st.defense}`));
    return card;
  }

  private missionPanel(c: SandboxConfig): HTMLElement {
    const g = c.ground;
    const put = (patch: Partial<SandboxConfig['ground']>): void => this.set({ ...c, ground: { ...g, ...patch } });
    const { root, body } = section('■ 작전 설정', 'sbx-mission');
    const crash = g.mission === 'crash';
    const defend = defendIdOf(g.mission);
    body.append(
      select('작전', g.mission, missionIds().map((id) => [id, missionName(id)] as const), (v) => put({ mission: v }), 'mission'),
      select('챕터 진행도', g.chapter, [1, 2, 3, 4, 5, 6, 7].map((n) => [n, `챕터 ${n}`] as const), (v) => put({ chapter: v }), 'chapter'),
      select('난이도', g.difficulty, [1, 2, 3].map((n) => [n as 1 | 2 | 3, crash ? `${n} (추락지는 등급표)` : String(n)] as const), (v) => put({ difficulty: v }), 'difficulty', crash),
      range('위협도', g.threat, 0, SANDBOX_THREAT_MAX, (v) => put({ threat: v }), 'threat'),
      select('적 계통', g.skin, SANDBOX_SKINS.map((k) => [k, SKIN_NAMES[k]] as const), (v) => put({ skin: v }), 'skin'),
      select('추락 비행체', g.ufoClass, UFO_CLASSES.map((u) => [u, UFO_NAMES[u]] as const), (v) => put({ ufoClass: v }), 'ufoClass', !crash),
      select('인간 적 (시험)', g.rival, SANDBOX_RIVALS.map((k) => [k, RIVAL_OPTION_NAMES[k]] as const), (v) => put({ rival: v }), 'rival', defend !== null),
      select('응답회 조 편성', g.rivalTeam, SANDBOX_RIVAL_TEAMS.map((k) => [k, RIVAL_TEAM_NAMES[k]] as const), (v) => put({ rivalTeam: v }), 'rivalTeam', g.rival === 'off' || defend !== null),
      select('유인 신호기', g.rivalBeacons, SANDBOX_BEACON_COUNTS.map((n) => [n, n === 0 ? '없음' : `${n}개`] as const), (v) => put({ rivalBeacons: v }), 'rivalBeacons', g.rival === 'off' || defend !== null),
      select('전장 장소 (야외)', g.place, SANDBOX_PLACES.map((k) => [k, SANDBOX_PLACE_NAMES[k]] as const), (v) => put({ place: v }), 'place', g.interior !== 'none' || defend !== null),
      select('맵 (실내전 시험)', g.interior, SANDBOX_INTERIORS.map((k) => [k, INTERIOR_NAMES[k]] as const), (v) => put({ interior: v }), 'interior', defend !== null),
      this.seedRow(g.seed, (v) => put({ seed: v }), 'seed'),
    );
    body.append(...ruleToggles(g, put, ''));
    body.append(el('p', 'sbx-note', '챕터 진행도는 일반·추락지 작전의 적 계통(자동)에 쓰인다. 비밀 작전은 인간 적을 끔으로 두어도 응답회가 나온다(외계 무리 40%). 시드가 같으면 같은 전개가 나온다.'));
    if (defend) {
      body.append(
        toggle('아군 방어조', g.garrison, (v) => put({ garrison: v }), 'garrison'),
        toggle('대군 (약한 적 5배)', g.horde, (v) => put({ horde: v }), 'horde'),
        el('p', 'sbx-note', '아군 방어조는 스스로 장치를 지킨다(옅은 몸, 조 색 고리). 쓰러진 아군은 곁에 5초 머물면 일어난다. 여기서 죽어도 표시만 한다 [잠정].'),
      );
      const text =
        defend === 'room'
          ? '세 곳에서 몰려오는 적에게서 지휘실 장치를 90초 동안 지킨다. 벽 때문에 도망칠 곳이 없다.'
          : '지은 기지를 그대로 눕힌 전장이다. 격납고 → 노려진 시설 2곳 → 지휘실 순서로 지키고 침공 대장을 쓰러뜨리면 이긴다. 시드를 바꾸면 노려지는 시설이 바뀐다. 테스트 모드는 캠페인 저장을 읽지 않아 표본 기지를 쓴다.';
      body.append(el('p', 'sbx-note', text));
    }
    return root;
  }

  private seedRow(seed: number, put: (v: number) => void, field: string): HTMLElement {
    const wrap = el('div', 'sbx-seed');
    wrap.append(numberInput('시드', seed, 0, 2 ** 32 - 1, put, field), button('무작위', () => put((Math.random() * 2 ** 32) >>> 0), 'sbx-mini', { 'data-action': `${field}-random` }));
    return wrap;
  }

  private foundryPanel(c: SandboxConfig): HTMLElement {
    const { root, body } = section('■ 개량 공방 효과 (campaignMods)', 'sbx-foundry');
    const on = new Set(c.ground.foundry);
    for (const id of groundFoundryIds()) {
      const def = findFoundryProject(id);
      const b = toggle(def?.name ?? id, on.has(id), (v) => {
        const next = v ? [...c.ground.foundry, id] : c.ground.foundry.filter((x) => x !== id);
        this.set({ ...c, ground: { ...c.ground, foundry: next } });
      }, `foundry-${id}`);
      if (def) b.title = def.description;
      body.append(b);
    }
    return root;
  }

  private assistPanel(c: SandboxConfig, lab: 'ground' | 'air'): HTMLElement {
    const a = c.assist;
    const put = (patch: Partial<SandboxConfig['assist']>): void => this.set({ ...c, assist: { ...a, ...patch } });
    const { root, body } = section('■ 보조 기능 (런 중에도 오른쪽 도구 막대로 바꿀 수 있음)', 'sbx-assist');
    body.append(
      toggle('무적', a.invincible, (v) => put({ invincible: v }), 'invincible'),
      select('게임 속도', a.speed, SANDBOX_SPEEDS.map((n) => [n, `${n}배`] as const), (v) => put({ speed: v }), 'speed'),
    );
    if (lab === 'ground') body.append(toggle('적 생성 정지', a.spawnPaused, (v) => put({ spawnPaused: v }), 'spawnPaused'));
    return root;
  }

  // ─── 공중전 실험실 ───

  private airLab(c: SandboxConfig): HTMLElement {
    const a = c.air;
    const put = (patch: Partial<SandboxConfig['air']>): void => this.set({ ...c, air: { ...a, ...patch } });
    const lab = el('div', 'sbx-lab sbx-air');
    const left = el('div', 'sbx-col');
    const right = el('div', 'sbx-col');
    const craft = section('■ 요격기', 'sbx-craft');
    const guns = airWeaponIdsFor(a.hullType).map((id) => [id, AIR_WEAPONS[id].name] as const);
    const missiles = airMissileIds().map((id) => [id, AIR_MISSILES[id]?.name ?? '없음'] as const);
    craft.body.append(
      select('기체 등급', a.hullType, Object.values(HULLS).map((h) => [h.id, `${h.name} (내구 ${h.hullMax} · 모듈 ${h.moduleSlots}칸)`] as const), (v) => put({ hullType: v }), 'hullType'),
      select('주무장', a.weaponPart, guns, (v) => put({ weaponPart: v }), 'weaponPart'),
      select('미사일', a.missilePart, missiles, (v) => put({ missilePart: v }), 'missilePart'),
    );
    craft.body.append(el('p', 'sbx-note', [AIR_WEAPONS[a.weaponPart]?.desc, AIR_MISSILES[a.missilePart]?.desc].filter(Boolean).join(' ')));
    if (AIR_MISSILES[a.missilePart]?.manual) craft.body.append(toggle('대형 미사일도 자동 발사 (비교용)', a.autoHeavy, (v) => put({ autoHeavy: v }), 'autoHeavy'));
    // 편대 (결정 56): 기체 수와 동료별 무장, 시작 명령
    const wing = section(`■ 편대 · ${a.wing.length + 1}기`, 'sbx-wing');
    wing.body.append(
      select('기체 수', a.wing.length + 1, Array.from({ length: AIR_WING.maxCraft }, (_, i) => [i + 1, `${i + 1}기`] as const), (v) => {
        const n = Number(v) - 1;
        put({ wing: Array.from({ length: n }, (_, i) => a.wing[i] ?? { weaponPart: a.weaponPart, missilePart: a.missilePart, skills: { ...a.skills } }) });
      }, 'wingCount'),
    );
    a.wing.forEach((w, i) => {
      const edit = (patch: Partial<typeof w>): void => put({ wing: a.wing.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
      wing.body.append(
        select(`동료 ${i + 1} 주무장`, w.weaponPart, guns, (v) => edit({ weaponPart: v }), `wing-${i}-weapon`),
        select(`동료 ${i + 1} 미사일`, w.missilePart, missiles, (v) => edit({ missilePart: v }), `wing-${i}-missile`),
      );
    });
    if (a.wing.length > 0) {
      const orders = Object.entries(WING_ORDERS) as [WingOrder, (typeof WING_ORDERS)[WingOrder]][];
      wing.body.append(select('시작 명령', a.order, orders.map(([id, o]) => [id, `${o.key}. ${o.name}`] as const), (v) => put({ order: v }), 'wingOrder'));
      wing.body.append(el('p', 'sbx-note', `${WING_ORDERS[a.order].name}: ${WING_ORDERS[a.order].desc}.`));
      wing.body.append(el('p', 'sbx-note', `동료의 기체 등급과 모듈은 편대장과 같다. 화력은 편대장의 ${Math.round(AIR_WING.fireMul * 100)}%다.`));
    }
    const slots = moduleSlotsFor(a.hullType);
    const mods = section(`■ 보조 모듈 · ${a.moduleParts.length} / ${slots}칸`, 'sbx-modules');
    for (const m of Object.values(AIR_MODULES)) {
      const on = a.moduleParts.includes(m.id);
      const full = !on && a.moduleParts.length >= slots;
      const b = toggle(`${m.name} (${m.kind === 'active' ? '능동 · Q/E' : '수동'})`, on, (v) => put({ moduleParts: v ? [...a.moduleParts, m.id] : a.moduleParts.filter((x) => x !== m.id) }), `module-${m.id}`);
      b.title = m.desc;
      b.disabled = full;
      mods.body.append(b);
    }
    mods.body.append(el('p', 'sbx-note', '능동 모듈은 Q/E 로 쓰고, 수동 모듈은 늘 켜져 있다 (결정 42).'));
    left.append(craft.root, wing.root, this.pilotPanel(c), mods.root, this.airFoundryPanel(c));
    const target = section('■ 표적 비행체', 'sbx-target');
    target.body.append(
      select('비행체 등급', a.ufoClass, UFO_CLASSES.map((u) => [u, UFO_NAMES[u]] as const), (v) => put({ ufoClass: v }), 'airUfoClass'),
      range('외계 진척 단계', a.alienStage, 0, ALIEN_STAGE_MAX, (v) => put({ alienStage: v }), 'alienStage'),
      this.seedRow(a.seed, (v) => put({ seed: v }), 'airSeed'),
    );
    target.body.append(el('p', 'sbx-note', '출격 직후부터 모선이 전장에 있다. 모선 HP 66%·33%에서 교전 → 격화 → 최후 단계로 바뀐다 (결정 41).'));
    right.append(target.root, this.airControlsNote(), this.assistPanel(c, 'air'), button('공중전 시작', () => this.actions.launchAir(), 'sbx-btn sbx-go', { 'data-action': 'launch-air' }));
    lab.append(left, right);
    return lab;
  }

  /** 개량 공방 (05 5.2): 공중전 안에서 효과가 나는 과제만 켜고 끈다. 부품 해금 과제는 위 목록에서 이미 다 고를 수 있다 */
  private airFoundryPanel(c: SandboxConfig): HTMLElement {
    const { root, body } = section('■ 개량 공방 효과', 'sbx-air-foundry');
    const on = new Set(c.air.foundry);
    for (const id of airFoundryIds()) {
      const def = findFoundryProject(id);
      const mul = AIR_FOUNDRY_EFFECT[id].damageMul;
      const b = toggle(`${def?.name ?? id} (무장 피해 +${Math.round((mul - 1) * 100)}%)`, on.has(id), (v) => {
        const next = v ? [...c.air.foundry, id] : c.air.foundry.filter((x) => x !== id);
        this.set({ ...c, air: { ...c.air, foundry: next } });
      }, `air-foundry-${id}`);
      if (def) b.title = def.description;
      body.append(b);
    }
    body.append(el('p', 'sbx-note', '편대 모든 기체의 주무장·미사일에 곱한다. 사격 통제·연속 기관포는 부품 해금이라 위에서 바로 고를 수 있고, 격납고 정비 교범은 귀환 뒤 수리 기간이라 여기서는 효과가 없다.'));
    return root;
  }

  /** 파일럿 숙련 (결정 47): 편대장과 동료마다 조준·기동·침착 0~10, 빠른 선택, 효과 요약 */
  private pilotPanel(c: SandboxConfig): HTMLElement {
    const a = c.air;
    const put = (patch: Partial<SandboxConfig['air']>): void => this.set({ ...c, air: { ...a, ...patch } });
    const { root, body } = section('■ 파일럿 숙련', 'sbx-pilots');
    const crafts: { name: string; skills: PilotSkills; set: (s: PilotSkills) => void; prefix: string }[] = [
      { name: '편대장', skills: a.skills, set: (skills) => put({ skills }), prefix: 'skill' },
      ...a.wing.map((w, i) => ({
        name: `동료 ${i + 1}`,
        skills: w.skills,
        set: (skills: PilotSkills) => put({ wing: a.wing.map((x, j) => (j === i ? { ...x, skills } : x)) }),
        prefix: `wing-${i}-skill`,
      })),
    ];
    crafts.forEach((cr, i) => {
      const box = el('div', 'sbx-pilot', undefined, { 'data-pilot': String(i) });
      const p = sandboxPilot(cr.skills, i, '');
      const head = el('div', 'sbx-pilot-head');
      head.append(el('b', undefined, `${cr.name} · ${p.callsign}`));
      for (const pr of PILOT_SKILL_PRESETS) {
        head.append(button(pr.name, () => cr.set({ aim: pr.value, maneuver: pr.value, composure: pr.value }), 'sbx-mini', { 'data-skill-preset': `${i}:${pr.id}` }));
      }
      box.append(head);
      for (const k of PILOT_SKILL_ORDER) {
        box.append(range(PILOT_SKILL_NAMES[k], cr.skills[k], 0, PILOT_SKILL_MAX, (v) => cr.set({ ...cr.skills, [k]: v }), `${cr.prefix}-${k}`));
      }
      box.append(el('p', 'sbx-note', pilotEffectText(cr.skills)));
      body.append(box);
    });
    return root;
  }

  /** 공중전 조작 안내 (결정 42, airMode.ts 화면 안내와 같은 내용) */
  private airControlsNote(): HTMLElement {
    const sec = section('■ 조작', 'sbx-air-controls');
    sec.body.append(el('p', 'sbx-note', '이동 WASD·방향키 · 조준 마우스 · 회피 기동 Space·우클릭 · 부스트 Shift(누르고 있기) · 능동 모듈 Q / E'));
    sec.body.append(el('p', 'sbx-note', '대형 미사일 R(고정된 뒤) · 편대 명령 1 모선 집중 / 2 호위기 처리 / 3 모여서 방어 · 소형·중형 미사일은 스스로 쏜다'));
    return sec.root;
  }

  // ─── 결과 ───

  private resultView(c: SandboxConfig, r: SandboxSummary): HTMLElement {
    const wrap = el('div', `sbx-result tone-${r.tone}`, undefined, { 'data-result': r.kind });
    wrap.append(el('span', 'sbx-kicker', r.kind === 'ground' ? '■ 모의 지상 작전 보고' : '■ 모의 요격 보고'), el('h2', 'sbx-outcome', r.outcome));
    wrap.append(el('p', 'sbx-badge inline', '결과는 캠페인에 반영되지 않음 · 경험치·진급·보상 없음'));
    if (this.resultLabel) wrap.append(el('p', 'sbx-result-label', `상황: ${this.resultLabel}`));
    const cmp = this.compareView(r);
    if (cmp) wrap.append(cmp);
    if (r.kind === 'ground') wrap.append(...this.groundResult(r));
    else wrap.append(this.airResult(r));
    const row = el('div', 'sbx-actions');
    row.append(
      button('같은 설정으로 다시 (Enter)', () => this.actions.retry(), 'sbx-btn sbx-go', { 'data-action': 'retry' }),
      button('상황 카드로', () => {
        this.result = null;
        this.set({ ...c, view: 'cards' });
      }, 'sbx-btn', { 'data-action': 'to-cards' }),
      button('설정 바꾸기 (Esc)', () => {
        this.result = null;
        this.config = c;
        this.render(false);
      }, 'sbx-btn', { 'data-action': 'edit' }),
      button('타이틀로', () => this.actions.back(), 'sbx-btn'),
    );
    wrap.append(row);
    return wrap;
  }

  /** 이전 판과 나란히 (결정 75). 같은 종류의 이전 판이 없으면 그리지 않는다 */
  private compareView(r: SandboxSummary): HTMLElement | null {
    const p = this.prev;
    if (!p || p.summary.kind !== r.kind) return null;
    const { root, body } = section('■ 이전 판과 비교', 'sbx-compare');
    const table = el('table', 'sbx-table sbx-compare-table');
    const head = el('tr');
    head.append(el('th', undefined, '항목'), el('th', undefined, `이번 판 · ${this.resultLabel || '—'}`), el('th', undefined, `이전 판 · ${p.label}`), el('th', undefined, '차이'));
    table.append(head);
    for (const row of compareRows(r, p.summary)) {
      const tr = el('tr');
      let cls = '';
      if (row.delta !== null && row.delta !== 0 && row.good) cls = (row.delta > 0) === (row.good === 'up') ? 'better' : 'worse';
      const d = row.delta === null ? '' : row.delta === 0 ? '같음' : `${row.delta > 0 ? '+' : ''}${row.delta}`;
      tr.append(el('td', undefined, row.label), el('td', undefined, row.now), el('td', undefined, row.prev), el('td', `sbx-delta ${cls}`.trim(), d));
      table.append(tr);
    }
    body.append(table);
    return root;
  }

  private groundResult(r: GroundSummary): HTMLElement[] {
    const stats = el('dl', 'sbx-dl');
    const rows: [string, string][] = [
      ['작전 시간', fmtTime(r.timeSec)],
      ['처치', String(r.kills)],
      ['받은 피해', String(r.damageTaken)],
      ['분대 명중률', r.accuracy === null ? '—' : `${r.accuracy}%`],
      ['최다 동시 적', String(r.peakEnemies)],
      ['쓰러짐 / 재기', `${r.downs} / ${r.revives}`],
    ];
    if (r.covert) {
      rows.push(['비밀 작전 진행', r.covert.part]);
      if (r.covert.agent) rows.push(['요원', r.covert.agent]);
    }
    if (r.rival) {
      const v = r.rival;
      rows.push(['응답회 처치 / 이탈', `${v.killed} / ${v.escaped}`], ['응답회 조 · 집중 사격', `${v.cells}개 조 · ${v.volleys}회`], ['한 조와 싸운 시간', v.avgFightSec === null ? '—' : `평균 ${v.avgFightSec}초`]);
      if (v.beacons) rows.push(['끈 신호기', v.beacons]);
    }
    for (const d of r.devices ?? []) rows.push([d.name, d.left > 0 ? `남은 내구 ${d.left}%` : '파괴됨']);
    if (r.shift) rows.push(['분대 레벨 (뱀서 전환)', String(r.shift.level)], ['고른 전술', r.shift.tactics.length ? r.shift.tactics.map((t) => `${t.name} ${t.rank}단계`).join(', ') : '없음']);
    if (r.bystanders) rows.push(['일반인', `대피 ${r.bystanders.escaped}명, 희생 ${r.bystanders.lost}명`]);
    if (r.garrison) rows.push(...r.garrison.groups.map((g): [string, string] => [`아군 ${g.name}`, g.text]), ['아군이 처치한 비율', `${r.garrison.killShare}%`]);
    stats.append(...rows.map(([k, v]) => statPair(k, v)));
    const table = el('table', 'sbx-table');
    const head = el('tr');
    for (const h of ['대원', '상태', '처치', '받은 피해', '명중률', '능력 발동', '장비 사용']) head.append(el('th', undefined, h));
    table.append(head);
    for (const s of r.soldiers) {
      const tr = el('tr');
      const who = el('td');
      who.append(el('b', undefined, s.name.split(' · ')[0]), el('small', undefined, s.role));
      tr.append(
        who,
        el('td', undefined, s.downed > 0 ? `${s.state} (쓰러짐 ${s.downed})` : s.state),
        el('td', undefined, String(s.kills)),
        el('td', undefined, String(s.damageTaken)),
        el('td', undefined, s.accuracy === null ? '—' : `${s.accuracy}% (${s.shotsHit}/${s.shotsFired})`),
        el('td', 'sbx-ab-cell', s.abilities.length ? s.abilities.map((a) => `${a.name} ×${a.count}`).join(', ') : '—'),
        el('td', undefined, s.items.length ? s.items.map((a) => `${a.name} ×${a.count}`).join(', ') : '—'),
      );
      table.append(tr);
    }
    const lists = el('div', 'sbx-lists');
    const kills = section('■ 처치한 적');
    kills.body.append(...(r.killsByEnemy.length ? r.killsByEnemy.map((k) => el('span', 'sbx-chip', `${rivalName(k.id) ?? findEnemyResearch(k.id)?.name ?? k.id} ×${k.count}`)) : [el('span', 'sbx-note', '없음')]));
    const loot = section('■ 전리품 (확보 + 성공 시 현장분)');
    loot.body.append(...(r.loot.length ? r.loot.map((k) => el('span', 'sbx-chip', `${itemName(k.key)} ${k.count}`)) : [el('span', 'sbx-note', '없음')]));
    lists.append(kills.root, loot.root);
    return [stats, table, lists];
  }

  private airResult(r: AirSummary): HTMLElement {
    const wrap = el('div', 'sbx-air-result');
    const stats = el('dl', 'sbx-dl');
    const rows: [string, string][] = [
      ['기체 · 무장', `${r.craft} · ${r.weapon}`],
      ['표적', r.ufo],
      ['교전 시간', fmtTime(r.timeSec)],
      ['요격정 처치', String(r.escortKills)],
      ['받은 피해', String(r.damageTaken)],
      ['남은 내구', `${r.hullAfter} / ${r.hullMax}`],
      ['메인 우주선 HP', r.bossHpLeft === 0 ? '격추' : `${r.bossHpLeft}% 남음`],
      ['발사 수', String(r.shotsFired)],
      ['파일럿', r.pilot],
      ['개량 공방', r.foundry],
      ['교란포 마무리', r.disruptorKill ? '예' : '아니오'],
      ['부순 모선 부위', String(r.partsDestroyed)],
    ];
    stats.append(...rows.map(([k, v]) => statPair(k, v)));
    const sheet = (heads: string[], lines: string[][]): HTMLElement => {
      const t = el('table', 'sbx-table');
      const head = el('tr');
      for (const h of heads) head.append(el('th', undefined, h));
      t.append(head);
      for (const line of lines) {
        const tr = el('tr');
        for (const v of line) tr.append(el('td', undefined, v));
        t.append(tr);
      }
      return t;
    };
    wrap.append(
      stats,
      sheet(['기체', '무장', '내구', '처치', '모선 피해', '받은 피해'], r.crew.map((c) => [c.name, c.arms, c.hull, String(c.escortKills), `${c.bossDamage} (${c.bossShare}%)`, String(c.damageTaken)])),
      sheet(['무장', '작은 비행체 피해', '초과 피해', '모선 피해'], r.weapons.map((w) => [w.name, String(w.escort), `${w.overkill}%`, String(w.boss)])),
    );
    return wrap;
  }
}

/** 숙련 효과 요약 (공중전 PILOT_SKILL_EFFECT 와 같은 식): "피해 +8% · 조준 보조 +2° · …" */
export function pilotEffectText(s: PilotSkills): string {
  const e = PILOT_SKILL_EFFECT;
  const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;
  return [
    `피해 +${pct(e.aimDamage * s.aim)}`,
    `조준 보조 +${e.aimAssistDeg * s.aim}°`,
    `기동 +${e.maneuverAgility * s.maneuver}`,
    `회피 재사용 −${pct(Math.min(0.6, e.maneuverRoll * s.maneuver))}`,
    `받는 피해 −${pct(e.composureReduction * s.composure)}`,
    `회피 무적 +${Math.round(e.composureInvuln * s.composure * 100) / 100}초`,
  ].join(' · ');
}

/**
 * 대원 칸의 강화 줄 (감응·기갑 등, src/sandbox/augments.ts 에 등록된 것). 줄마다 단계 버튼(없음·1단계…)과,
 * 켠 단계까지 단계마다 능력(고정이면 표시만, 2택이면 하나 고르기). 등록된 것이 없거나 이 병과가 못 쓰면 그리지 않는다.
 */
function augmentRows(s: SandboxSoldierConfig, put: (s: SandboxSoldierConfig) => void): HTMLElement | null {
  const defs = SANDBOX_AUGMENTS.filter((d) => !d.allowed || d.allowed(s.classId, s.rank));
  if (defs.length === 0) return null;
  const box = el('div', 'sbx-augments');
  // fold 가 같은 줄은 접는 칸 하나에 모은다 (유전자 다섯 부위 등). 켠 것이 있으면 펼친다
  const folds = new Map<string, { root: HTMLDetailsElement; body: HTMLElement; on: number; blocked: string | null }>();
  for (const def of defs) {
    const cur = s.augments?.[def.key] ?? { tier: 0, picks: [] };
    const blocker = def.conflicts?.map((k) => (s.augments?.[k] ? findAugment(k) : undefined)).find((d) => d !== undefined);
    let host: HTMLElement = box;
    if (def.fold) {
      let f = folds.get(def.fold);
      if (!f) {
        const root = el('details', 'sbx-aug-fold', undefined, { 'data-augment-fold': def.fold });
        const body = el('div', 'sbx-aug-fold-body');
        root.append(el('summary', undefined, def.fold), body);
        box.append(root);
        f = { root, body, on: 0, blocked: null };
        folds.set(def.fold, f);
      }
      if (cur.tier > 0) f.on++;
      if (blocker) f.blocked = blocker.label;
      host = f.body;
    }
    const set = (tier: number, picks: string[]): void => {
      const next = { ...(s.augments ?? {}), [def.key]: { tier, picks } };
      const augments = normalizeAugments(next, s.classId, s.rank, def.key);
      const rest = { ...s };
      delete rest.augments;
      put(augments ? { ...rest, augments } : rest);
    };
    const row = el('div', 'sbx-aug-row', undefined, { 'data-augment': def.key });
    row.append(el('span', 'sbx-ab-rank sbx-aug-label', def.fold && def.label.includes(' · ') ? def.label.split(' · ').slice(1).join(' · ') : def.label));
    const tiers = el('div', 'sbx-aug-tiers');
    ['없음', ...def.tierNames].forEach((name, t) => {
      const on = cur.tier === t;
      const b = button(name, () => !on && set(t, cur.picks), `sbx-ab${on ? ' on' : ''}`, { 'data-augment-tier': String(t), 'aria-pressed': String(on) });
      b.disabled = blocker !== undefined && t > 0;
      tiers.append(b);
    });
    row.append(tiers);
    host.append(row);
    for (let k = 1; k <= cur.tier; k++) {
      const opts = def.options(k);
      if (opts.length === 0) continue;
      const sub = el('div', 'sbx-ab-row sbx-aug-picks', undefined, { 'data-augment-level': String(k) });
      sub.append(el('span', 'sbx-ab-rank', def.tierNames[k - 1] ?? `${k}단계`));
      for (const a of opts) {
        const fixed = opts.length === 1;
        const on = fixed || cur.picks.includes(a.id);
        sub.append(button(a.name, () => {
          if (fixed || on) return;
          set(cur.tier, [...cur.picks.filter((p) => !opts.some((o) => o.id === p)), a.id]);
        }, `sbx-ab${on ? ' on' : ''}${fixed ? ' fixed' : ''}`, { 'data-augment-pick': a.id, 'aria-pressed': String(on), ...(a.description ? { title: a.description } : {}) }));
      }
      host.append(sub);
    }
  }
  for (const [name, f] of folds) {
    const summary = f.root.querySelector('summary')!;
    summary.textContent = f.blocked ? `${name} · ${f.blocked}이면 쓸 수 없다` : f.on > 0 ? `${name} · ${f.on}개 켬` : `${name} · 없음`;
    f.root.open = f.on > 0;
  }
  return box;
}

// 지상 작전 전술 조작 (분대 설계 12.1·12.2·12.4): 화면 아래 아이템 바, 투척 조준, 탈출 요청 버튼,
// 수송기 연출, 장전 외침을 한데 묶는다. 앱은 명령 큐 함수만 넘기고, 키·클릭은 여기서 명령(RunCommand)으로 바꾼다.
// 시뮬레이션은 명령을 다음 틱에 적용하므로(commands.ts) 조작이 결정성을 깨지 않는다.
import './tactical.css';
import type { RunCommand } from '../../simulation/commands';
import { itemBlockReason, itemSlots, throwRadius, throwRange } from '../../simulation/items';
import type { GameEvent, RunState, Soldier } from '../../simulation/state';
import { dropshipEta } from '../../simulation/dropship';
import type { Renderer } from '../renderer';
import { dimIcon, greyPortrait } from '../hud/bakedTones';
import { activeSpriteBank, soldierPortrait } from '../sprites';
import { extractLabel } from '../objectiveText';
import { DropshipView } from './dropshipView';
import { itemIcon } from './itemIcons';
import { hotkeySlot, itemBarModel, quickThrow, reasonText, type ItemBarMember, type QuickKey } from './itemBarModel';
import { itemAdvice } from './itemAdvice';
import { ItemResults } from './itemResults';
import { ReloadShouts } from './reloadShout';
import { reloadButtonModel } from './reloadOrder';
import { SUPPORT_KEY, SupportCall, supportCallModel, supportDenied } from './supportCall';
import { audio } from '../../audio';

export interface TacticalCallbacks {
  /** 명령을 시뮬레이션 큐에 넣는다 */
  queue(cmd: RunCommand): void;
}

/** 탈출 요청 확인 대기 시간(초, 실제 시간) */
const CONFIRM_SECONDS = 3;
/** 실패 알림 표시 시간(초) */
const TOAST_SECONDS = 1.6;
/** 단축키를 이보다 짧게 누르면 자동 투척, 길게 누르면 마우스로 겨누다 뗄 때 던진다 (ms) [잠정] */
const TAP_MS = 220;
/** 단추 위 글: 지금 쓰면 좋은지 살피는 간격, 한 번 빛나면 이어지는 시간, 결과가 떠 있는 시간 (초, 실제 시간) [잠정] */
const TIP = { check: 0.2, hold: 0.9, result: 2.4 } as const;

interface SlotView {
  root: HTMLButtonElement;
  cd: HTMLElement;
  veil: HTMLElement;
  quick: HTMLElement;
  /** 단추 위의 짧은 글: 지금 쓰면 좋은 까닭이나 방금 쓴 결과 */
  tip: HTMLElement;
  /** 빛나는 남은 시간과 까닭, 결과 글의 남은 시간 */
  adviceLeft: number;
  advice: string;
  resultLeft: number;
  /** 방패를 든 뒤로 막은 수 */
  blocks: number;
  /** 방패의 남은 내구 막대 (방패가 아니면 없다) */
  wear: HTMLElement | null;
  sig: string;
  /** 마지막으로 그린 가림막 각도(도) */
  deg: number;
  waiting: boolean;
}

interface MemberView {
  root: HTMLDivElement;
  portrait: HTMLElement;
  portraitReady: boolean;
  slots: SlotView[];
  sig: string;
}

interface Aim {
  soldierId: string;
  index: number;
  slot: number;
  itemId: string;
  /** 단축키를 누른 채 겨누는 중이면 그 키와 누른 시각 */
  held: { code: string; at: number } | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export class TacticalControls {
  readonly dropship = new DropshipView();
  private readonly results = new ItemResults();
  private adviceIn = 0;
  readonly shouts = new ReloadShouts((index, text) => audio.shout(index, text));
  private root: HTMLDivElement;
  private members: HTMLDivElement;
  private extractBtn: HTMLButtonElement;
  private noExtract = false;
  private extractLabel: HTMLElement;
  private reloadBtn: HTMLButtonElement;
  private reloadLabel: HTMLElement;
  private reloadSig = '';
  /** 본부 지원 단추 (결정 108) */
  private readonly support = new SupportCall(() => this.pressSupport());
  private hint: HTMLDivElement;
  private toast: HTMLDivElement;
  private chatter: HTMLDivElement;
  private views: MemberView[] = [];
  private squadSig = '';
  private aim: Aim | null = null;
  /** 마지막 마우스 위치 (클라이언트 좌표) */
  private mouse: { x: number; y: number } | null = null;
  private confirmLeft = 0;
  private toastLeft = 0;
  private chatterSig = '';
  private state: RunState | null = null;
  private visible = false;

  constructor(
    uiRoot: HTMLElement,
    canvas: HTMLCanvasElement,
    private renderer: Renderer,
    private cb: TacticalCallbacks,
  ) {
    this.root = el('div', 'tac-bar hidden');
    this.members = el('div', 'tac-members');
    this.extractBtn = el('button', 'tac-extract');
    this.extractBtn.type = 'button';
    this.extractBtn.tabIndex = -1;
    this.extractLabel = el('span', 'tac-extract-label', '탈출 요청');
    this.extractBtn.append(this.extractLabel, el('kbd', undefined, 'X'));
    this.extractBtn.addEventListener('click', () => this.pressExtract());
    // 분대 장전 (결정 73): 탄이 줄어든 대원이 차례차례 장전한다
    this.reloadBtn = el('button', 'tac-reload');
    this.reloadBtn.type = 'button';
    this.reloadBtn.tabIndex = -1;
    this.reloadLabel = el('span', 'tac-reload-label', '장전');
    this.reloadBtn.append(this.reloadLabel, el('kbd', undefined, 'R'));
    this.reloadBtn.addEventListener('click', () => this.pressReload());
    // 두 버튼은 위아래로 쌓는다: 바 폭이 늘면 6명 분대에서 일시정지 버튼을 가린다
    const orders = el('div', 'tac-orders');
    orders.append(this.reloadBtn, this.extractBtn);
    this.root.append(this.support.root, this.members, orders);
    this.hint = el('div', 'tac-hint hidden');
    this.toast = el('div', 'tac-toast hidden');
    this.chatter = el('div', 'tac-chatter');
    uiRoot.append(this.root, this.hint, this.toast, this.chatter);

    // 투척 조준: 캔버스 클릭으로 지점 지정, 우클릭 취소
    canvas.addEventListener('pointermove', (e) => (this.mouse = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.aim || !this.state) return;
      e.preventDefault();
      if (e.button === 2) this.cancelAim();
      else if (e.button === 0) this.throwAt(this.renderer.screenToWorld(e.clientX, e.clientY, this.state));
    });
    canvas.addEventListener('contextmenu', (e) => {
      if (this.aim) e.preventDefault();
    });

    renderer.addWorldLayer('under', (ctx, state, at) => this.dropship.drawUnder(ctx, state, at));
    renderer.addWorldLayer('over', (ctx, state, at) => {
      this.dropship.drawOver(ctx, state, at);
      this.drawMedkitLinks(ctx, state, at);
      this.drawAim(ctx, state);
      this.results.draw(ctx, state);
      this.shouts.draw(ctx, state, at);
    });
  }

  /** 새 런 시작 */
  reset(state: RunState): void {
    this.state = state;
    this.dropship.reset();
    this.shouts.reset(state.seed);
    this.results.reset();
    this.support.reset();
    this.aim = null;
    this.confirmLeft = 0;
    this.toastLeft = 0;
    this.squadSig = '';
    this.chatterSig = '';
    this.hint.classList.add('hidden');
    this.toast.classList.add('hidden');
    this.chatter.replaceChildren();
  }

  setVisible(on: boolean): void {
    if (this.visible === on) return;
    this.visible = on;
    this.root.classList.toggle('hidden', !on);
    this.chatter.classList.toggle('hidden', !on);
    if (!on) {
      this.cancelAim();
      this.confirmLeft = 0;
      this.toast.classList.add('hidden');
    }
  }

  /** 일시정지 등으로 조작이 멈출 때: 조준과 확인 대기를 푼다 (일시정지 중 조준 유지는 후속 판단, 12.4) */
  suspend(): void {
    this.cancelAim();
    this.confirmLeft = 0;
  }

  get aiming(): boolean {
    return this.aim !== null;
  }

  // ---------- 입력 ----------

  /** 작전 중 키 입력. 처리했으면 true */
  handleKey(code: string, shift: boolean): boolean {
    const state = this.state;
    if (!state || state.outcome || !this.visible) return false;
    if (code === 'Escape' && this.aim) {
      this.cancelAim();
      return true;
    }
    if (code === 'KeyR') {
      this.pressReload();
      return true;
    }
    if (code === SUPPORT_KEY && state.squadSkill) {
      this.pressSupport();
      return true;
    }
    if (code === 'KeyX') {
      this.pressExtract();
      return true;
    }
    if ((code === 'Enter' || code === 'NumpadEnter') && this.confirmLeft > 0) {
      this.pressExtract();
      return true;
    }
    const hk = hotkeySlot(code, shift);
    if (hk) {
      this.pressSlot(hk.index, hk.slot, code);
      return true;
    }
    if (code === 'KeyQ' || code === 'KeyE') {
      this.pressQuick(code === 'KeyQ' ? 'Q' : 'E');
      return true;
    }
    return false;
  }

  /** 단축키를 뗐다: 짧게 눌렀으면 자동 투척, 길게 눌러 겨누던 중이면 마우스 자리에 던진다 */
  handleKeyUp(code: string): void {
    const a = this.aim;
    if (!a?.held || a.held.code !== code || !this.state) return;
    if (performance.now() - a.held.at >= TAP_MS && this.mouse) this.throwAt(this.renderer.screenToWorld(this.mouse.x, this.mouse.y, this.state));
    else this.autoThrow(a.index, a.slot);
  }

  /** Q(폭발물)·E(섬광탄·연막탄·억제제·장갑판): 준비된 것 하나를 바로 던진다 */
  private pressQuick(key: QuickKey): void {
    const state = this.state;
    if (!state) return;
    const pick = quickThrow(state, key, true);
    if (!pick) {
      this.showToast(key === 'Q' ? '던질 폭발물이 없다' : 'E로 던질 장비가 없다');
      return;
    }
    this.autoThrow(pick.index, pick.slot);
  }

  /** 지점을 고르지 않고 던진다 (자리는 시뮬레이션이 고른다: items.ts autoThrowPoint) */
  private autoThrow(index: number, slot: number): void {
    this.cancelAim();
    const state = this.state;
    const s = state?.squad[index];
    if (!state || !s) return;
    const it = itemSlots(s)[slot];
    const reason = itemBlockReason(state, s, slot, true);
    if (reason) this.showToast(`${s.name}: ${reasonText(reason, it?.kind ?? 'throw', s.itemCooldowns[it?.itemId ?? '']?.left, it?.itemId)}`, index, slot);
    else this.cb.queue({ type: 'useItem', soldier: s.id, slot, target: null });
  }

  /**
   * 칸 누름 (클릭·단축키 공통): 투척형은 조준 시작, 그 밖은 바로 사용. 단축키(key)로 시작한 조준은 떼는 순간 던진다.
   * 클릭으로 조준하던 칸을 다시 누르면 — 단축키면 자동 투척, 클릭이면 취소 (12.4)
   */
  pressSlot(index: number, slot: number, key: string | null = null): void {
    const state = this.state;
    if (!state || state.outcome) return;
    const s = state.squad[index];
    if (!s) return;
    const it = itemSlots(s)[slot];
    if (!it) {
      this.showToast(`${s.name}: 소형 장비 없음`, index, slot);
      return;
    }
    if (this.aim && this.aim.index === index && this.aim.slot === slot) {
      if (key) this.autoThrow(index, slot);
      else this.cancelAim();
      return;
    }
    const reason = itemBlockReason(state, s, slot, false);
    if (reason) {
      this.showToast(`${s.name}: ${reasonText(reason, it.kind, s.itemCooldowns[it.itemId]?.left, it.itemId)}`, index, slot);
      return;
    }
    if (it.kind === 'throw') {
      this.aim = { soldierId: s.id, index, slot, itemId: it.itemId, held: key ? { code: key, at: performance.now() } : null };
      const what = it.itemId === 'stealth_smoke' ? '연막' : it.itemId === 'deploy_plate' ? '장갑판을 놓을' : it.itemId === 'brood_inhibitor' ? '억제제' : '투척';
      this.hint.textContent = key ? `${s.name} · ${what} 지점을 겨누고 키를 떼면 던진다 · 우클릭/Esc 취소` : `${s.name} · ${what} 지점을 클릭 · 단축키를 누르면 자동 투척 · 우클릭/Esc/칸 다시 클릭 취소`;
      // 짧게 눌러 바로 던질 때는 안내가 번쩍이지 않게 조금 늦게 띄운다 (update)
      this.hint.classList.toggle('hidden', key !== null);
      return;
    }
    this.cancelAim();
    this.cb.queue({ type: 'useItem', soldier: s.id, slot, target: null });
  }

  private throwAt(at: { x: number; y: number }): void {
    const a = this.aim;
    if (!a) return;
    this.cb.queue({ type: 'useItem', soldier: a.soldierId, slot: a.slot, target: at });
    this.cancelAim();
  }

  private cancelAim(): void {
    this.aim = null;
    this.hint.classList.add('hidden');
  }

  /** 분대 장전 명령. 받을 대원이 없으면 까닭을 알린다 */
  private pressReload(): void {
    const state = this.state;
    if (!state || state.outcome) return;
    const m = reloadButtonModel(state);
    if (m.orderable > 0) this.cb.queue({ type: 'reload' });
    else this.showToast(m.busy > 0 ? '이미 장전하는 중이다' : '장전할 대원이 없다: 탄창이 넉넉하다');
  }

  /** 본부 지원 부르기. 부를 수 없으면 까닭을 알린다 */
  private pressSupport(): void {
    const state = this.state;
    if (!state || state.outcome) return;
    const m = supportCallModel(state);
    if (!m) return;
    if (m.block) this.showToast(supportDenied(m, m.block));
    else this.cb.queue({ type: 'callSupport' });
  }

  /** 탈출 요청: 한 번 누르면 확인 대기, 다시 누르면(또는 Enter) 요청. 취소할 수 없다 */
  private pressExtract(): void {
    if (this.noExtract) return;
    const state = this.state;
    if (!state || state.outcome || state.dropship || state.abortRequested) return;
    if (this.confirmLeft > 0) {
      this.confirmLeft = 0;
      this.cb.queue({ type: 'requestExtraction' });
      return;
    }
    this.confirmLeft = CONFIRM_SECONDS;
  }

  private showToast(text: string, index = -1, slot = -1): void {
    this.toast.textContent = text;
    this.toast.classList.remove('hidden');
    this.toastLeft = TOAST_SECONDS;
    const v = this.views[index]?.slots[slot];
    if (v) {
      v.root.classList.remove('deny');
      void v.root.offsetWidth; // 애니메이션 다시 시작
      v.root.classList.add('deny');
    }
  }

  // ---------- 이벤트·갱신 ----------

  /** 시뮬레이션 이벤트 (afterSteps 에서 매 프레임) */
  handleEvents(events: readonly GameEvent[], state: RunState): void {
    const at = state.time;
    this.dropship.handleEvents(events, state, at);
    this.shouts.handleEvents(events, state, at);
    for (const r of this.results.handleEvents(events, state)) this.showResult(r.index, r.itemId, r.text);
    for (const ev of events) {
      if (ev.type === 'shieldBlocked' || ev.type === 'shieldDown' || ev.type === 'shieldUp') {
        const guard = state.squad[ev.index]?.gear?.guard;
        const v = guard && this.slotOf(ev.index, guard.itemId);
        if (!guard || !v) continue;
        if (ev.type === 'shieldBlocked') v.blocks++;
        else if (ev.type === 'shieldDown') this.showResult(ev.index, guard.itemId, `${v.blocks}번 막고 깨짐`);
        else v.blocks = 0;
        continue;
      }
      if (ev.type !== 'itemFailed') continue;
      const s = state.squad[ev.index];
      const it = s ? itemSlots(s)[ev.slot] : undefined;
      if (s && it) this.showToast(`${s.name}: ${reasonText(ev.reason, it.kind, s.itemCooldowns[it.itemId]?.left)}`, ev.index, ev.slot);
    }
  }

  private slotOf(index: number, itemId: string): SlotView | undefined {
    return this.views[index]?.slots.find((v) => v.root.dataset.item === itemId);
  }

  /** 방금 쓴 장비의 결과를 단추 위에 띄운다 */
  private showResult(index: number, itemId: string, text: string): void {
    const v = this.slotOf(index, itemId);
    if (!v) return;
    v.resultLeft = TIP.result;
    v.tip.textContent = text;
    v.root.classList.add('told');
    v.root.classList.remove('now');
  }

  /** 지금 쓰면 좋은 단추를 빛내고, 결과 글을 때가 되면 거둔다. 살피는 일은 0.2초마다만 한다 */
  private updateTips(state: RunState, real: number): void {
    this.adviceIn -= real;
    const check = this.adviceIn <= 0;
    if (check) this.adviceIn = TIP.check;
    this.views.forEach((m, i) => {
      const s = state.squad[i];
      m.slots.forEach((v, j) => {
        if (v.resultLeft > 0) {
          v.resultLeft -= real;
          if (v.resultLeft > 0) return;
          v.root.classList.remove('told');
          v.advice = '';
        }
        v.adviceLeft = Math.max(0, v.adviceLeft - real);
        if (!check) return;
        const why = s && !state.outcome ? itemAdvice(state, s, j) : null;
        if (why) v.adviceLeft = TIP.hold;
        // 쓰거나 막힌 순간에는 바로 끈다. 무리가 잠깐 흩어진 것뿐이면 조금 더 켜 둔다
        else if (v.adviceLeft > 0 && s && itemBlockReason(state, s, j, false)) v.adviceLeft = 0;
        const text = why ?? (v.adviceLeft > 0 ? v.advice : '');
        if (text === v.advice) return;
        v.advice = text;
        v.root.classList.toggle('now', text !== '');
        if (text) v.tip.textContent = text;
      });
    });
  }

  /** 방패 칸의 내구 막대: 깨져 있으면 다시 들 때까지 차오른다 */
  private updateWear(state: RunState): void {
    this.views.forEach((m, i) => {
      const g = state.squad[i]?.gear?.guard;
      for (const v of m.slots) {
        if (!v.wear || !g) continue;
        const c = state.balance.gear.shield.kinds[g.itemId];
        const k = Math.round((g.downLeft > 0 ? 1 - g.downLeft / c.liftSec : g.hp / c.hp) * 20) * 5;
        const mode = g.downLeft > 0 ? 'down' : k <= 35 ? 'low' : '';
        if (v.wear.dataset.sig === `${k}${mode}`) continue;
        v.wear.dataset.sig = `${k}${mode}`;
        v.wear.dataset.mode = mode;
        v.wear.style.setProperty('--wear', `${k}%`);
      }
    });
  }

  /** 매 프레임 DOM 갱신 (real = 실제 경과 초) */
  update(state: RunState, real: number): void {
    this.state = state;
    if (this.confirmLeft > 0) this.confirmLeft = Math.max(0, this.confirmLeft - real);
    if (this.toastLeft > 0) {
      this.toastLeft -= real;
      if (this.toastLeft <= 0) this.toast.classList.add('hidden');
    }
    if (this.aim) {
      const s = state.squad[this.aim.index];
      if (!s || itemBlockReason(state, s, this.aim.slot, false)) this.cancelAim();
      else if (this.aim.held && performance.now() - this.aim.held.at >= TAP_MS) this.hint.classList.remove('hidden');
    }
    this.renderBar(itemBarModel(state));
    this.updateTips(state, real);
    this.updateWear(state);
    this.support.update(state);
    this.renderReload(state);
    this.renderExtract(state);
    this.renderChatter(state);
  }

  private renderBar(model: ItemBarMember[]): void {
    const squadSig = model.map((m) => `${m.id}:${m.slots.map((x) => x.itemId).join(',')}`).join('|');
    if (squadSig !== this.squadSig) {
      this.squadSig = squadSig;
      this.views = model.map((m) => this.buildMember(m));
      this.members.replaceChildren(...this.views.map((v) => v.root));
    }
    model.forEach((m, i) => {
      const v = this.views[i];
      const sig = `${m.life}`;
      if (sig !== v.sig) {
        v.sig = sig;
        v.root.dataset.life = m.life;
        v.portrait.querySelector('canvas')?.replaceWith(portraitOf(m));
      }
      if (!v.portraitReady && activeSpriteBank()?.soldiers) {
        v.portraitReady = true;
        v.portrait.querySelector('canvas')?.replaceWith(portraitOf(m));
      }
      m.slots.forEach((x, j) => {
        const sv = v.slots[j];
        const aiming = this.aim !== null && this.aim.index === m.index && this.aim.slot === x.slot;
        // 남은 쿨타임만큼 시계 방향으로 걷히는 가림막 (6도 단위로만 바꿔 쓰기를 줄인다)
        const deg = Math.ceil((x.frac * 360) / 6) * 6;
        if (deg !== sv.deg) {
          sv.deg = deg;
          sv.veil.style.setProperty('--left', `${deg}deg`);
        }
        const ssig = `${x.left}|${x.usable}|${x.reason}|${x.inUse}|${aiming}|${x.quick}`;
        if (ssig === sv.sig) return;
        sv.sig = ssig;
        // 준비된 순간: 칸이 번쩍이고 짧은 소리가 난다
        if (sv.waiting && x.left <= 0 && m.life === 'active') {
          sv.root.classList.remove('ready');
          void sv.root.offsetWidth;
          sv.root.classList.add('ready');
          audio.cue('item_ready');
        }
        sv.waiting = x.left > 0;
        sv.cd.textContent = x.left > 0 ? String(x.left) : '';
        sv.quick.textContent = x.quick;
        sv.root.classList.toggle('blocked', !x.usable);
        sv.root.classList.toggle('cooling', x.left > 0);
        sv.root.classList.toggle('in-use', x.inUse);
        sv.root.classList.toggle('aiming', aiming);
        const lines = [x.left > 0 ? `${x.name} (재사용까지 ${x.left}초)` : `${x.name} (준비됨)`, x.description];
        if (x.reason) lines.push(`사용 불가: ${x.reason}`);
        else if (x.kind === 'throw') lines.push('클릭: 지점 고르기 · 단축키 짧게: 자동 투척 · 단축키 길게: 겨누다 떼면 투척');
        if (x.quick) lines.push(`${x.quick}: 바로 던지기`);
        if (x.key) lines.push(`단축키 ${x.key.replace('⇧', 'Shift+')}`);
        sv.root.title = lines.join('\n');
        sv.root.setAttribute('aria-label', lines.join(' · '));
      });
    });
  }

  private buildMember(m: ItemBarMember): MemberView {
    const root = el('div', 'tac-member');
    root.dataset.life = m.life;
    const portrait = el('div', 'tac-por');
    portrait.append(portraitOf(m));
    if (m.hotkey) portrait.append(el('span', 'tac-hot', String(m.hotkey)));
    const name = el('div', 'tac-name', m.name);
    const slotsBox = el('div', 'tac-slots');
    const slots: SlotView[] = [];
    if (m.slots.length === 0) slotsBox.append(el('div', 'tac-slot none', '—'));
    for (const x of m.slots) {
      const b = el('button', 'tac-slot');
      b.type = 'button';
      b.tabIndex = -1;
      b.dataset.item = x.itemId;
      const cd = el('b', 'tac-cd');
      const veil = el('i', 'tac-veil');
      const quick = el('span', 'tac-quick', x.quick);
      const key = el('span', 'tac-key', x.key);
      const icon = itemIcon(x.itemId, 2);
      const tip = el('span', 'tac-tip');
      const wear = x.itemId === 'riot_shield' || x.itemId === 'carapace_shield' ? el('i', 'tac-wear') : null;
      b.append(icon, dimIcon(icon, true), veil, cd, key, quick, tip);
      if (wear) b.append(wear);
      b.addEventListener('click', () => this.pressSlot(m.index, x.slot));
      b.addEventListener('animationend', () => b.classList.remove('deny', 'ready'));
      slotsBox.append(b);
      slots.push({ root: b, cd, veil, quick, tip, adviceLeft: 0, advice: '', resultLeft: 0, blocks: 0, wear, sig: '', deg: -1, waiting: false });
    }
    root.append(portrait, el('div', 'tac-side'));
    (root.lastChild as HTMLElement).append(name, slotsBox);
    return { root, portrait, portraitReady: !!activeSpriteBank()?.soldiers, slots, sig: '' };
  }

  private renderReload(state: RunState): void {
    const m = reloadButtonModel(state);
    const sig = `${m.mode}|${m.label}`;
    if (sig === this.reloadSig) return;
    this.reloadSig = sig;
    this.reloadBtn.dataset.mode = m.mode;
    this.reloadLabel.textContent = m.label;
    this.reloadBtn.title = m.title;
  }

  private renderExtract(state: RunState): void {
    this.noExtract = state.objective.kind === 'defend'; // 기지 방어전에는 철수가 없다
    this.extractBtn.classList.toggle('hidden', this.noExtract);
    const ship = state.dropship;
    const text = extractLabel(state);
    let label = text.label;
    let mode = 'ready';
    if (ship) {
      mode = 'called';
      label = ship.phase === 'inbound' ? `수송기 ${Math.ceil(dropshipEta(state))}초` : ship.phase === 'landed' ? '탑승 중' : '이륙';
    } else if (this.confirmLeft > 0) {
      mode = 'confirm';
      label = text.confirm;
    }
    if (this.extractLabel.textContent !== label) this.extractLabel.textContent = label;
    if (this.extractBtn.dataset.mode !== mode) {
      this.extractBtn.dataset.mode = mode;
      this.extractBtn.disabled = mode === 'called';
    }
    const title = mode === 'called' ? '수송기가 오고 있다. 요청은 취소할 수 없다.' : text.title;
    if (this.extractBtn.title !== title) this.extractBtn.title = title;
  }

  private renderChatter(state: RunState): void {
    const lines = this.shouts.chatterLines(state.time);
    const sig = lines.map((l) => `${l.born}`).join('|');
    if (sig === this.chatterSig) return;
    this.chatterSig = sig;
    this.chatter.replaceChildren(
      ...lines.map((l) => {
        const row = el('div', 'tac-chat');
        row.append(el('span', 'tac-chat-name', l.name), el('span', 'tac-chat-text', l.text));
        return row;
      }),
    );
  }

  // ---------- 월드 표시 ----------

  /** 투척 조준: 사거리 원, 조준점(사거리로 당김), 폭발 반경 */
  private drawAim(ctx: CanvasRenderingContext2D, state: RunState): void {
    const a = this.aim;
    if (!a || !this.mouse) return;
    const s: Soldier | undefined = state.squad[a.index];
    if (!s || s.state !== 'active') return;
    const range = throwRange(state, a.itemId);
    const w = this.renderer.screenToWorld(this.mouse.x, this.mouse.y, state);
    let tx = w.x;
    let ty = w.y;
    const d = Math.hypot(tx - s.x, ty - s.y);
    if (d > range) {
      tx = s.x + ((tx - s.x) / d) * range;
      ty = s.y + ((ty - s.y) / d) * range;
    }
    if (a.held && performance.now() - a.held.at < TAP_MS) return; // 짧게 누르면 자동 투척이라 아직 겨누지 않는다
    const smoke = a.itemId === 'stealth_smoke';
    const flash = a.itemId === 'flashbang';
    const mist = a.itemId === 'brood_inhibitor';
    const plate = a.itemId === 'deploy_plate';
    const blast = throwRadius(state, a.itemId); // 분대 레벨을 따라 커진다 (19 문서 6절)
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.7)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, range, 0, Math.PI * 2);
    ctx.stroke();
    // 궤적
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.quadraticCurveTo((s.x + tx) / 2, (s.y + ty) / 2 - 40, tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = mist ? 'rgba(185, 224, 138, 0.16)' : smoke ? 'rgba(180, 200, 210, 0.16)' : flash ? 'rgba(200, 240, 255, 0.16)' : 'rgba(255, 120, 60, 0.16)';
    ctx.strokeStyle = mist ? '#b9e08a' : plate ? '#d5deea' : smoke ? '#c8d6de' : flash ? '#d8f6ff' : '#ff8a4c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (plate) {
      // 판이 설 자리: 던지는 방향을 가로막는다
      const len = Math.hypot(tx - s.x, ty - s.y) || 1;
      const half = state.balance.gear.plate.length / 2;
      ctx.lineWidth = state.balance.gear.plate.width;
      ctx.globalAlpha = 0.6;
      ctx.moveTo(tx + ((ty - s.y) / len) * half, ty - ((tx - s.x) / len) * half);
      ctx.lineTo(tx - ((ty - s.y) / len) * half, ty + ((tx - s.x) / len) * half);
    } else {
      ctx.arc(tx, ty, blast, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (!smoke && !flash && !mist && !plate) {
      // 밀어내는 범위 (피해 반경보다 넓다)
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.arc(tx, ty, blast * state.balance.items.pushRadiusMul, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 십자 조준점
    ctx.strokeStyle = '#11161a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tx - 10, ty);
    ctx.lineTo(tx + 10, ty);
    ctx.moveTo(tx, ty - 10);
    ctx.lineTo(tx, ty + 10);
    ctx.stroke();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  /** 구급 키트: 달려가는 대원 → 대상 점선, 처치 중 진행 고리 */
  private drawMedkitLinks(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    for (const s of state.squad) {
      const a = s.itemAction;
      if (!a || s.state !== 'active') continue;
      const t = state.squad[a.target];
      if (!t) continue;
      ctx.save();
      if (a.phase === 'move') {
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -at * 30;
        ctx.strokeStyle = 'rgba(120, 255, 160, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      } else {
        const total = state.balance.items.medkitBusy;
        const k = 1 - a.left / total;
        ctx.strokeStyle = '#11161a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.radius + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.stroke();
        ctx.strokeStyle = '#7dffa0';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

/** 아이템 바의 초상. 전사했거나 떠난 대원은 어두운 흑백 */
function portraitOf(m: ItemBarMember): HTMLCanvasElement {
  const src = soldierPortrait(m.classId, m.tier, { id: m.id, rank: m.rank, armor: m.armor, marks: m.marks });
  return m.life === 'dead' || m.life === 'extracted' ? greyPortrait(src, 0.5, false) : src;
}

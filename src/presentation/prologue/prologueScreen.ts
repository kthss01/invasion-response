// 프롤로그 화면 (결정 69): 장면 데이터(scenes.ts)를 차례로 보여 준다. 그림은 위, 글은 아래.
// 새 캠페인을 시작할 때와 타이틀의 "프롤로그 보기"에서만 불러온다(동적 import). 첫 화면 번들에는 들어가지 않는다.
// 조작: Enter·Space·→·클릭 = 다음, ← = 이전, Esc 를 길게 누르거나 버튼 = 전체 건너뛰기.
import './prologue.css';
import { audio } from '../../audio';
import { visualSettings } from '../visualSettings';
import { bakeLayer } from './art';
import { PROLOGUE_SCENES, STAGE_H, STAGE_MARGIN, STAGE_W, type LayerArt, type PrologueScene } from './scenes';
import { SKIP_HOLD_SEC, cameraAt, layerAt, nextIndex } from './timeline';

export interface PrologueOptions {
  /** 마지막 장 버튼 글자 (새 캠페인: 본부로, 다시 보기: 타이틀로) */
  doneLabel: string;
  /** 끝까지 봤거나 건너뛰었을 때. 화면은 스스로 숨긴 뒤 부른다 */
  onDone(how: 'finished' | 'skipped'): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

const NEXT_KEYS = new Set(['Enter', ' ', 'ArrowRight', 'PageDown']);
const PREV_KEYS = new Set(['ArrowLeft', 'PageUp']);

export class PrologueScreen {
  private readonly root = el('div', 'screen prologue-screen hidden');
  private readonly view = el('canvas', 'pro-view');
  /** 겹쳐 넘기기용 앞 장면 그림 */
  private readonly prev = el('canvas', 'pro-prev');
  private readonly veil = el('div', 'pro-veil');
  private readonly text = el('div', 'pro-text');
  private readonly pips = el('div', 'pro-pips');
  private readonly nextBtn = el('button', 'ui-btn primary pro-next');
  private readonly skipBtn = el('button', 'ui-btn ghost pro-skip');
  private options: PrologueOptions | null = null;
  private index = 0;
  private baked = new Map<LayerArt, HTMLCanvasElement>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private startedAt = 0;
  /** 층마다 그림을 굽는 데 걸린 시간 ms (검증용) */
  readonly bakeMs: Partial<Record<LayerArt, number>> = {};

  constructor(host: HTMLElement) {
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', '프롤로그');
    this.view.setAttribute('role', 'img');
    this.prev.setAttribute('aria-hidden', 'true');
    this.text.setAttribute('aria-live', 'polite');
    this.root.style.setProperty('--pro-hold', `${SKIP_HOLD_SEC}s`);
    const stage = el('div', 'pro-stage');
    stage.append(this.view, this.prev, this.veil);
    this.nextBtn.type = this.skipBtn.type = 'button';
    this.nextBtn.dataset.sfx = 'ui_tab';
    this.skipBtn.dataset.sfx = 'ui_back';
    this.skipBtn.append(el('span', 'pro-skip-fill'), el('span', '', '건너뛰기'), el('kbd', '', 'Esc 길게'));
    const bar = el('div', 'pro-bar');
    bar.append(this.pips, el('span', 'pro-keys', '클릭 · Enter 다음 · ← 이전'), this.skipBtn, this.nextBtn);
    const caption = el('div', 'pro-caption');
    caption.append(this.text, bar);
    this.root.append(stage, caption);
    host.append(this.root);

    this.root.addEventListener('click', (e) => {
      const btn = (e.target as Element).closest('button');
      if (btn === this.skipBtn) return this.finish('skipped');
      if (!btn) audio.ui('tab'); // 버튼 소리는 사운드 모듈이 낸다
      this.next();
    });
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  get sceneIndex(): number {
    return this.index;
  }

  play(options: PrologueOptions): void {
    this.options = options;
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.cancelHold);
    this.go(0);
    this.nextBtn.focus({ preventScroll: true });
  }

  hide(): void {
    this.options = null;
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.cancelHold);
    this.cancelHold();
    this.clearTimers();
    cancelAnimationFrame(this.raf);
    this.baked.clear();
  }

  private finish(how: 'finished' | 'skipped'): void {
    const done = this.options?.onDone;
    this.hide();
    done?.(how);
  }

  next(): void {
    const i = nextIndex(this.index, PROLOGUE_SCENES.length);
    if (i === null) this.finish('finished');
    else this.go(i);
  }

  /** index 번째 장면으로. 앞 장면 그림은 전환이 끝날 때까지 prev 에 남긴다 */
  go(index: number): void {
    const scene = PROLOGUE_SCENES[index];
    const still = visualSettings().reduceMotion;
    const first = !this.baked.size;
    this.clearTimers();
    if (!first && scene.enter.kind === 'dissolve' && !still) {
      this.prev.width = this.view.width;
      this.prev.height = this.view.height;
      this.prev.getContext('2d')?.drawImage(this.view, 0, 0);
      this.prev.style.transform = this.view.style.transform;
    }
    this.index = index;
    this.bakeScene(scene);
    this.startedAt = performance.now();
    this.renderText(scene);
    this.draw(0);
    this.transition(scene, still, first);
    cancelAnimationFrame(this.raf);
    if (!still) this.raf = requestAnimationFrame(this.frame);
    for (const s of scene.sounds ?? []) this.timers.push(setTimeout(() => audio.cue(s.id), s.at * 1000));
    // 다음 장면을 층 하나씩 나눠 미리 굽는다 (넘길 때 멈칫하지 않게)
    const ahead = PROLOGUE_SCENES[index + 1]?.layers ?? [];
    const step = (i: number): void => {
      if (i >= ahead.length) return;
      this.layer(ahead[i].art, PROLOGUE_SCENES[index + 1].pixel);
      this.timers.push(setTimeout(() => step(i + 1), 60));
    };
    this.timers.push(setTimeout(() => step(0), Math.max(500, scene.enter.sec * 1000)));
  }

  private clearTimers(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  private layer(art: LayerArt, pixel: PrologueScene['pixel']): HTMLCanvasElement {
    let c = this.baked.get(art);
    if (!c) {
      const t0 = performance.now();
      c = bakeLayer(art, pixel);
      this.baked.set(art, c);
      this.bakeMs[art] = Math.round(performance.now() - t0);
    }
    return c;
  }

  private bakeScene(scene: PrologueScene): void {
    const keep = new Set<LayerArt>(scene.layers.map((l) => l.art));
    for (const art of this.baked.keys()) if (!keep.has(art)) this.baked.delete(art);
    for (const l of scene.layers) this.layer(l.art, scene.pixel);
  }

  private renderText(scene: PrologueScene): void {
    this.text.replaceChildren(
      ...scene.text.map((line, i) => {
        const p = el('p', '', line);
        p.style.setProperty('--i', String(i));
        return p;
      }),
    );
    this.view.setAttribute('aria-label', scene.alt);
    this.pips.replaceChildren(...PROLOGUE_SCENES.map((_, i) => el('i', i === this.index ? 'on' : i < this.index ? 'seen' : '')));
    this.pips.setAttribute('role', 'img');
    this.pips.setAttribute('aria-label', `${PROLOGUE_SCENES.length}장 가운데 ${this.index + 1}장`);
    const last = nextIndex(this.index, PROLOGUE_SCENES.length) === null;
    this.nextBtn.textContent = `${last ? (this.options?.doneLabel ?? '끝') : '다음'} ▶`;
    this.root.dataset.scene = scene.id;
  }

  private transition(scene: PrologueScene, still: boolean, first: boolean): void {
    for (const a of [...this.prev.getAnimations(), ...this.veil.getAnimations()]) a.cancel();
    this.root.classList.toggle('still', still);
    if (still) return;
    const ms = scene.enter.sec * 1000;
    if (scene.enter.kind === 'dissolve' && !first) this.prev.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in-out' });
    else {
      // 번쩍임은 한 번뿐이고 완전한 흰색으로 덮지 않는다
      const flash = scene.enter.kind === 'flash' && !first;
      this.veil.style.background = flash ? '#d9ffc4' : '#000';
      this.veil.animate([{ opacity: flash ? 0.7 : 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
    }
  }

  private readonly frame = (now: number): void => {
    if (!this.visible) return;
    this.draw(Math.max(0, (now - this.startedAt) / 1000));
    this.raf = requestAnimationFrame(this.frame);
  };

  /** 층을 화면 배율로 키워 겹친다. 어긋남은 화면 픽셀 단위로 맞춰 느린 이동이 끊겨 보이지 않는다 */
  private draw(t: number): void {
    const scene = PROLOGUE_SCENES[this.index];
    const still = visualSettings().reduceMotion;
    const want = Math.max(2, Math.min(3, Math.ceil((this.view.clientWidth * (window.devicePixelRatio || 1)) / STAGE_W)));
    if (this.view.width !== STAGE_W * want) {
      this.view.width = STAGE_W * want;
      this.view.height = STAGE_H * want;
    }
    const g = this.view.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, this.view.width, this.view.height);
    const w = (STAGE_W + STAGE_MARGIN * 2) * want;
    const h = (STAGE_H + STAGE_MARGIN * 2) * want;
    for (const l of scene.layers) {
      const p = layerAt(l, scene, t, still);
      g.globalAlpha = p.alpha;
      g.globalCompositeOperation = l.blend === 'add' ? 'lighter' : 'source-over';
      g.drawImage(this.layer(l.art, scene.pixel), Math.round((p.x - STAGE_MARGIN) * want), Math.round((p.y - STAGE_MARGIN) * want), w, h);
    }
    this.view.style.transform = `scale(${cameraAt(scene, t, still).zoom.toFixed(4)})`;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    // 아래 화면(app.ts 의 window 키 입력)으로 키가 새지 않게 한다
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.repeat || this.holdTimer !== null) return;
      this.root.classList.add('holding');
      this.holdTimer = setTimeout(() => {
        audio.ui('back');
        this.finish('skipped');
      }, SKIP_HOLD_SEC * 1000);
      return;
    }
    // 건너뛰기 버튼에 초점이 있으면 Enter·Space 는 그 버튼을 누른다
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === this.skipBtn) return;
    const forward = NEXT_KEYS.has(e.key);
    if (!forward && !PREV_KEYS.has(e.key)) return;
    e.preventDefault();
    if (e.repeat) return; // 누르고 있어도 한 장만 넘어간다
    if (!forward && this.index === 0) return;
    audio.ui('tab');
    if (forward) this.next();
    else this.go(this.index - 1);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    e.stopPropagation();
    if (e.key === 'Escape') this.cancelHold();
    // 일부 브라우저는 Space 를 뗄 때 버튼을 한 번 더 누른다
    if (e.key === ' ' && document.activeElement !== this.skipBtn) e.preventDefault();
  };

  private readonly cancelHold = (): void => {
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.root.classList.remove('holding');
  };
}

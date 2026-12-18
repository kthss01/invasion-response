// 앱 계층: 화면 상태 전환, 고정 스텝 루프, 입력 연결, 포커스 이탈 처리.
import { BALANCE } from '../content/balance';
import { Renderer } from '../presentation/renderer';
import { Ui } from '../presentation/ui';
import { setMoveInput, step } from '../simulation/simulation';
import { createRunState, type RunState } from '../simulation/state';
import { Input } from './input';

/** 앱 화면 상태. 시뮬레이션 단계(playing/levelup/ended)와 구분한다. */
export type AppMode = 'title' | 'run' | 'paused' | 'result';

const MAX_FRAME = 0.25; // 한 프레임에서 처리할 최대 실제 시간 (탭 복귀 시 폭발적 catch-up 방지)
const MAX_STEPS = 8; // 한 프레임 최대 고정 스텝 수

export class App {
  mode: AppMode = 'title';
  state: RunState | null = null;
  private renderer: Renderer;
  private ui: Ui;
  private input: Input;
  private accumulator = 0;
  private lastTime = 0;
  private clock = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new Renderer(canvas);
    this.input = new Input(window);
    this.ui = new Ui(uiRoot, {
      onStart: () => this.startRun(),
      onResume: () => this.resume(),
      onRetry: () => this.startRun(),
      onTitle: () => this.toTitle(),
      onChoose: () => {},
    });
    this.input.onAction((code) => this.handleKey(code));

    const onResize = () => this.renderer.resize(BALANCE.world.viewWidth, BALANCE.world.viewHeight);
    window.addEventListener('resize', onResize);
    onResize();

    // 포커스 이탈 시 자동 일시정지
    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });

    this.toTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  startRun(seed = (Math.random() * 2 ** 32) >>> 0): void {
    this.state = createRunState(seed);
    this.renderer.reset();
    this.input.clear();
    this.accumulator = 0;
    this.mode = 'run';
    this.ui.show(null);
    this.ui.hideBanner();
    this.ui.setHudVisible(true);
    this.ui.updateHud(this.state);
  }

  toTitle(): void {
    this.state = null;
    this.mode = 'title';
    this.ui.setHudVisible(false);
    this.ui.hideBanner();
    this.ui.show('title');
  }

  pause(): void {
    if (this.mode !== 'run' || !this.state) return;
    // 레벨업 선택 중에는 이미 시뮬레이션이 멈춰 있으므로 일시정지 창을 겹치지 않는다.
    if (this.state.phase !== 'playing') return;
    this.mode = 'paused';
    this.input.clear();
    this.ui.show('pause');
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'run';
    this.accumulator = 0;
    this.ui.show(null);
  }

  private autoPause(): void {
    this.input.clear();
    this.pause();
  }

  private handleKey(code: string): void {
    switch (this.mode) {
      case 'title':
        if (code === 'Enter' || code === 'Space') this.startRun();
        break;
      case 'paused':
        if (code === 'Escape' || code === 'KeyP') this.resume();
        break;
      case 'run':
        if (code === 'Escape' || code === 'KeyP') this.pause();
        break;
      case 'result':
        if (code === 'Enter' || code === 'KeyR') this.startRun();
        break;
    }
  }

  private frame(now: number): void {
    const real = this.lastTime ? Math.min((now - this.lastTime) / 1000, MAX_FRAME) : 0;
    this.lastTime = now;
    this.clock += real;

    const state = this.state;
    if (this.mode === 'run' && state) {
      const mv = this.input.moveVector();
      setMoveInput(state, mv.x, mv.y);
      const dt = state.balance.run.fixedDt;
      this.accumulator += real;
      let steps = 0;
      while (this.accumulator >= dt && steps < MAX_STEPS) {
        step(state, dt);
        this.accumulator -= dt;
        steps++;
      }
      if (steps >= MAX_STEPS) this.accumulator = 0; // 남은 시간은 버린다
      this.afterSteps(state, real);
    }

    this.renderer.render(this.state, this.clock);
    requestAnimationFrame((t) => this.frame(t));
  }

  private afterSteps(state: RunState, real: number): void {
    this.renderer.handleEvents(state.events);
    state.events.length = 0;
    this.renderer.updateEffects(real);
    this.ui.updateBanner(real);
    this.ui.updateHud(state);
  }
}

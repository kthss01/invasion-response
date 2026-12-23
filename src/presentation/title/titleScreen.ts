// 타이틀 화면 컨트롤러: 화면 선택 상태(열린 하위 패널)만 들고, 그리기는 view.ts 순수 함수에 맡긴다.
// 새 캠페인·이어하기·설정 저장은 소유자(app.ts 통합)가 TitleActions 로 받아 처리한다.
import '../command/command.css';
import './title.css';
import { audio } from '../../audio';
import { setVisualSettings, visualSettings } from '../visualSettings';
import { patchSettings, type TitleMenuId, type TitleSettings, type TitleUiState, type TitleViewModel } from './model';
import { TitleBackdrop } from './backdrop';
import { setupChoice, type CampaignSetupChoice } from './setup';
import { BOOT_LINES, bootLineDelay, renderTitle, type TitleCallbacks } from './view';

export interface TitleActions {
  /** 새 캠페인. 시작 설정 화면(vm.setup)이 있으면 고른 권역·난이도가 온다 (결정 49) */
  newCampaign(choice?: CampaignSetupChoice): void;
  /** 저장이 있을 때만 불린다 */
  continueCampaign(): void;
  /** 바뀐 설정 전체 (저장·적용은 소유자) */
  changeSettings(settings: TitleSettings): void;
  /** 테스트 모드 (결정 40). 없으면 메뉴 항목을 눌러도 아무 일도 없다 */
  openSandbox?(): void;
  /** 프롤로그 다시 보기 (결정 69) */
  openPrologue?(): void;
}

export class TitleScreen {
  private vm: TitleViewModel | null = null;
  private ui: TitleUiState = { panel: 'menu' };
  private readonly root: HTMLDivElement;
  private readonly backdrop = new TitleBackdrop();
  private raf = 0;
  private t0 = 0;
  private bootTimers: ReturnType<typeof setTimeout>[] = [];
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: TitleActions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen title-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  get uiState(): TitleUiState {
    return { ...this.ui };
  }

  show(vm: TitleViewModel): void {
    this.vm = vm;
    this.ui = { panel: 'menu' };
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey);
    this.render();
    this.focusMenu(0);
    this.playBoot(vm.settings.reducedMotion);
    cancelAnimationFrame(this.raf);
    this.t0 = 0;
    this.raf = requestAnimationFrame((ts) => this.frame(ts));
  }

  hide(): void {
    this.clearBoot();
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
    cancelAnimationFrame(this.raf);
  }

  update(vm: TitleViewModel): void {
    this.vm = vm;
    if (this.visible) this.render();
  }

  /** 부팅 문구가 한 줄씩 뜰 때 단말기 타자음 (사운드 모듈 결정 25). 움직임 줄이기면 한 번만 */
  private playBoot(still: boolean): void {
    this.clearBoot();
    const lines = still ? [0] : BOOT_LINES.map((_, i) => i).concat(BOOT_LINES.length);
    this.bootTimers = lines.map((i) => setTimeout(() => audio.ui('type'), (still ? 0 : bootLineDelay(i)) * 1000));
  }

  private clearBoot(): void {
    for (const t of this.bootTimers) clearTimeout(t);
    this.bootTimers = [];
  }

  private frame(ts: number): void {
    if (!this.visible || !this.vm) return;
    if (this.t0 === 0) this.t0 = ts;
    this.backdrop.draw((ts - this.t0) / 1000, this.vm.settings.reducedMotion);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private setPanel(panel: TitleUiState['panel']): void {
    const from = this.ui.panel;
    this.ui = { panel, setupArea: this.ui.setupArea, setupDifficulty: this.ui.setupDifficulty };
    this.render();
    if (panel === 'menu') {
      // 하위 패널에서 돌아오면 그 패널을 연 메뉴 항목에 초점을 돌려준다
      const id: TitleMenuId = from === 'settings' ? 'settings' : from === 'credits' ? 'credits' : 'new';
      (this.root.querySelector(`[data-menu="${id}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
    } else {
      const first = panel === 'setup' ? '.setup-start' : '.title-sub button, .title-sub input';
      (this.root.querySelector(first) as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }

  private callbacks(): TitleCallbacks {
    return {
      onMenu: (id) => {
        if (!this.vm) return;
        if (id === 'continue' && this.vm.save) this.actions.continueCampaign();
        else if (id === 'new') {
          // 시작 설정 화면이 있으면 그 안에서 덮어쓰기 경고도 함께 보인다
          if (this.vm.setup) this.setPanel('setup');
          else if (this.vm.save) this.setPanel('confirmNew');
          else this.actions.newCampaign();
        } else if (id === 'sandbox') this.actions.openSandbox?.();
        else if (id === 'prologue') this.actions.openPrologue?.();
        else if (id === 'settings') this.setPanel('settings');
        else if (id === 'credits') this.setPanel('credits');
      },
      onConfirmNew: () => {
        this.setPanel('menu');
        this.actions.newCampaign();
      },
      onBack: () => this.setPanel('menu'),
      onSetupArea: (areaId) => this.setSetup({ setupArea: areaId }, `[data-area="${areaId}"]`),
      onSetupDifficulty: (difficulty) => this.setSetup({ setupDifficulty: difficulty }, `[data-difficulty="${difficulty}"]`),
      onStartCampaign: () => {
        const setup = this.vm?.setup;
        if (!setup) return;
        const area = (this.ui.setupArea ?? setup.defaultArea) as CampaignSetupChoice['areaId'];
        const choice = setupChoice(setup, area, this.ui.setupDifficulty ?? setup.defaultDifficulty);
        this.setPanel('menu');
        this.actions.newCampaign(choice);
      },
      onSettings: (patch) => {
        if (!this.vm) return;
        const settings = patchSettings(this.vm.settings, patch);
        this.vm = { ...this.vm, settings };
        // 화면 흔들림·움직임 줄이기는 공용 화면 연출 설정(결정 52, visualSettings) 한 곳에 저장한다 — 작전 일시정지 창과 같은 값
        if (patch.screenShake !== undefined) setVisualSettings({ shake: patch.screenShake ? (visualSettings().shake === 'off' ? 'normal' : visualSettings().shake) : 'off' });
        if (patch.reducedMotion !== undefined) setVisualSettings({ reduceMotion: patch.reducedMotion });
        this.actions.changeSettings(settings);
        const key = Object.keys(patch)[0];
        this.render();
        (this.root.querySelector(`[data-setting="${key}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
      },
    };
  }

  /** 시작 설정 선택을 바꾸고, 누른 버튼에 초점을 돌려준다 (방향키·Tab 으로 계속 고를 수 있게) */
  private setSetup(patch: Pick<TitleUiState, 'setupArea' | 'setupDifficulty'>, focusSel: string): void {
    this.ui = { ...this.ui, ...patch };
    audio.ui('tab');
    this.render();
    (this.root.querySelector(focusSel) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private render(): void {
    if (!this.vm) return;
    this.root.replaceChildren(renderTitle(this.vm, this.ui, this.callbacks(), this.backdrop.canvas));
    this.backdrop.draw(0, this.vm.settings.reducedMotion);
  }

  private focusMenu(index: number): void {
    const items = Array.from(this.root.querySelectorAll<HTMLElement>('.menu-btn'));
    if (items.length === 0) return;
    items[((index % items.length) + items.length) % items.length].focus({ preventScroll: true });
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible) return;
    // 이 화면이 떠 있는 동안 아래 화면(app.ts 의 window 키 입력)으로 키가 새지 않게 한다
    e.stopPropagation();
    if (this.ui.panel !== 'menu') {
      if (e.key === 'Escape') {
        e.preventDefault();
        audio.ui('back');
        this.setPanel('menu');
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = Array.from(this.root.querySelectorAll<HTMLElement>('.menu-btn'));
      const cur = items.indexOf(document.activeElement as HTMLElement);
      audio.ui('tab');
      this.focusMenu(cur < 0 ? 0 : cur + (e.key === 'ArrowDown' ? 1 : -1));
    }
  }
}

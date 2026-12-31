// 기지 단면도(건설) 화면 컨트롤러: 선택 칸·미리보기·철거 확인 같은 화면 상태만 들고 있다.
// 기지 상태를 바꾸는 행동은 BaseBuildActions 로 넘기고, 소유자가 규칙(src/meta/facilities)을 적용한 뒤 update(vm) 한다.
import './basebuild.css';
import { GRID_COLS, GRID_FLOORS, type FacilityId } from '../../content/facilities';
import { CANVAS_H, CANVAS_W, drawBaseCrossSection, hitCell } from './draw';
import type { BaseLayout } from '../../meta/facilities';
import { diffLayouts, liveFx, type BaseFx } from './fx';
import { initialBuildUi, type BaseBuildUiState, type BaseBuildViewModel } from './model';
import { renderBaseBuild, type BaseBuildCallbacks } from './view';

export interface BaseBuildActions {
  excavate(floor: number, col: number): void;
  build(floor: number, col: number, id: FacilityId): void;
  cancel(jobId: number): void;
  dismantle(floor: number, col: number): void;
  /** 공사를 서둘러 끝낸다 (결정 118). 없으면 단추를 그리지 않는다 */
  rush?: (jobId: number) => void;
  /** 개발·미리보기 전용 시간 진행 (없으면 버튼을 숨긴다) */
  advance?: (days: number) => void;
  /** 닫기 (없으면 버튼을 숨긴다). 기지 화면에 끼워 쓸 때는 왼쪽 메뉴와 Esc 가 나가는 길이라 두지 않는다 */
  close?: () => void;
}

export class BaseBuildScreen {
  private vm: BaseBuildViewModel | null = null;
  private ui: BaseBuildUiState = initialBuildUi();
  readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private raf = 0;
  private readonly started = performance.now();
  private readonly reducedMotion: boolean;
  /** 그린 프레임 수 (검증용) */
  frames = 0;
  /** 진행 중인 건설·완공 순간 연출 */
  private fx: BaseFx[] = [];
  /** 마지막으로 그린 배치 (소유자가 같은 뷰 모델 객체를 고쳐 넘겨도 비교할 수 있게 따로 둔다) */
  private lastLayout: BaseLayout | null = null;
  private readonly onKey = (e: KeyboardEvent): void => void this.handleKey(e);

  constructor(
    host: HTMLElement,
    private readonly actions: BaseBuildActions,
    /** 기지 화면의 "기지 건설" 메뉴에 끼운다 (결정 93): 자리와 키 입력은 기지 화면이 맡는다 */
    private readonly embedded = false,
  ) {
    this.root = document.createElement('div');
    this.root.className = `screen basebuild-screen hidden${embedded ? ' is-embedded' : ''}`;
    if (!embedded) host.append(this.root);
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'bb-canvas';
    // 화면에서 1.5배 안팎으로 늘려 보이므로 내부 해상도를 2배(고해상도 화면은 더)로 잡아 글자를 또렷하게 한다
    const scale = Math.min(4, Math.max(2, Math.ceil((window.devicePixelRatio || 1) * 1.5)));
    this.canvas.width = CANVAS_W * scale;
    this.canvas.height = CANVAS_H * scale;
    this.canvas.dataset.dpr = String(scale);
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', '기지 단면도');
    this.canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
    this.reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 화면 상태 복사본 (검증용) */
  get uiState(): BaseBuildUiState {
    return { ...this.ui, selected: this.ui.selected ? { ...this.ui.selected } : null };
  }

  show(vm: BaseBuildViewModel): void {
    this.vm = vm;
    this.lastLayout = vm.layout;
    this.root.classList.remove('hidden');
    if (!this.embedded) document.addEventListener('keydown', this.onKey);
    this.render();
    this.loop();
  }

  hide(): void {
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** 기지 상태가 바뀐 뒤 새 뷰 모델로 다시 그린다 (선택 칸은 유지, 철거 확인은 닫는다) */
  update(vm: BaseBuildViewModel): void {
    // 착공·굴착 완료·완공 순간을 찾아 짧게 보여 준다 (움직임 줄이기 설정이면 생략)
    if (!this.reducedMotion) {
      const now = this.now();
      this.fx = [...liveFx(this.fx, now), ...diffLayouts(this.lastLayout, vm.layout, now)];
    }
    this.lastLayout = vm.layout;
    this.vm = vm;
    this.ui = { ...this.ui, confirmDismantle: false, preview: null };
    if (this.visible) this.render();
  }

  /** 칸 선택 (검증·키보드용) */
  select(cell: { floor: number; col: number } | null): void {
    this.setUi({ selected: cell, preview: null, confirmDismantle: false });
  }

  private setUi(patch: Partial<BaseBuildUiState>, dom = true): void {
    this.ui = { ...this.ui, ...patch };
    if (dom) this.render();
    else this.draw();
  }

  private callbacks(): BaseBuildCallbacks {
    const a = this.actions;
    return {
      onSelect: (cell) => this.select(cell),
      // 미리보기는 캔버스만 다시 그린다 (DOM 을 다시 만들면 마우스 진입 이벤트가 반복된다)
      onPreview: (id) => this.setUi({ preview: id }, false),
      onExcavate: (f, c) => a.excavate(f, c),
      onBuild: (f, c, id) => a.build(f, c, id),
      onCancel: (id) => a.cancel(id),
      onRush: a.rush ? (id) => a.rush?.(id) : undefined,
      onDismantleAsk: (on) => this.setUi({ confirmDismantle: on }),
      onDismantle: (f, c) => a.dismantle(f, c),
      onAdvance: a.advance ? (d) => a.advance?.(d) : undefined,
      onClose: a.close ? () => a.close?.() : undefined,
    };
  }

  private render(): void {
    if (!this.vm) return;
    this.root.replaceChildren(renderBaseBuild(this.vm, this.ui, this.callbacks(), this.canvas));
    this.draw();
  }

  /** 지금 시각으로 단면도를 한 번 그린다 */
  draw(): void {
    if (!this.vm) return;
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const dpr = Number(this.canvas.dataset.dpr) || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const t = this.now();
    if (this.fx.length > 0) this.fx = liveFx(this.fx, t);
    drawBaseCrossSection(g, this.vm, this.ui, t, this.fx);
    this.frames++;
  }

  /** 그리기 시각 (초). 움직임 줄이기 설정이면 0 에 멈춘다 */
  private now(): number {
    return this.reducedMotion ? 0 : (performance.now() - this.started) / 1000;
  }

  /** 진행 중인 순간 연출 종류 (검증용) */
  get fxKinds(): string[] {
    return this.fx.map((f) => `${f.kind}@${f.floor}-${f.col}`);
  }

  private loop(): void {
    cancelAnimationFrame(this.raf);
    if (this.reducedMotion) return;
    const tick = (): void => {
      if (!this.visible) return;
      this.draw();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private handleCanvasClick(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    const cell = hitCell(x, y);
    const same = cell && this.ui.selected && cell.floor === this.ui.selected.floor && cell.col === this.ui.selected.col;
    this.select(same ? null : cell);
  }

  /** 키 입력을 썼으면 true (끼워 쓸 때 기지 화면이 먼저 묻는다). Esc 는 고른 칸이 있을 때만 쓴다 */
  handleKey(e: KeyboardEvent): boolean {
    if (!this.visible || e.repeat) return false;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'SELECT' || t.tagName === 'INPUT')) return false;
    if (e.key === 'Escape') {
      if (!this.ui.selected && !this.actions.close) return false;
      e.preventDefault();
      if (this.ui.selected) this.select(null);
      else this.actions.close?.();
      return true;
    }
    const move: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const d = move[e.key];
    if (!d) return false;
    e.preventDefault();
    const cur = this.ui.selected ?? { floor: 1, col: 0 };
    const floor = Math.min(GRID_FLOORS, Math.max(1, cur.floor + (this.ui.selected ? d[0] : 0)));
    const col = Math.min(GRID_COLS - 1, Math.max(0, cur.col + (this.ui.selected ? d[1] : 0)));
    this.select({ floor, col });
    return true;
  }
}

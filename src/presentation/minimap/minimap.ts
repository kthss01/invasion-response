// 전투 화면 구석의 미니맵 (결정 66). V 키로 작게 → 크게 → 숨김을 돈다. 표시 전용이며 시뮬레이션을 바꾸지 않는다.
// 자기 캔버스를 따로 두고 초당 10번만 다시 그려, 적이 많을 때도 프레임 비용을 거의 늘리지 않는다.
import './minimap.css';
import type { RunState } from '../../simulation/state';
import { MARKER_COLORS, MARKER_NAMES, fieldMarkers, objectiveMarkers, type MapMarker, type MarkerKind } from '../guide/markers';
import { drawMarkerIcon } from '../guide/markerIcons';
import { visualSettings } from '../visualSettings';
import { drawMinimap } from './minimapDraw';
import { enemyDensity, mapView, minimapSize, minimapTerrain, nextMode, normalizeMode, type MinimapMode } from './minimapModel';

const STORE_KEY = 'sl-minimap';
/** 다시 그리는 간격(초, 실제 시간) */
const INTERVAL = 0.1;
const KEY_HINT: Record<MinimapMode, string> = { small: '크게', large: '숨기기', hidden: '지도 보기' };

function loadMode(): MinimapMode {
  try {
    return normalizeMode(localStorage.getItem(STORE_KEY));
  } catch {
    return 'small';
  }
}

export class Minimap {
  private root = document.createElement('div');
  private canvas = document.createElement('canvas');
  private hint = document.createElement('span');
  private legend = document.createElement('div');
  private ctx: CanvasRenderingContext2D;
  private mode_: MinimapMode = loadMode();
  private wait = 0;
  private density: Uint16Array | undefined;
  private legendKey = '';
  /** 마지막에 그린 표식 (검증 훅이 읽는다) */
  private drawn: MapMarker[] = [];

  /** @param slot 미니맵을 넣을 HUD 자리 (ui.ts mapSlot) */
  constructor(slot: HTMLElement) {
    this.root.className = 'minimap';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', '미니맵');
    this.ctx = this.canvas.getContext('2d')!;
    const foot = document.createElement('div');
    foot.className = 'minimap-foot';
    const key = document.createElement('kbd');
    key.textContent = 'V';
    foot.append(key, this.hint);
    this.legend.className = 'minimap-legend';
    this.root.append(this.canvas, this.legend, foot);
    slot.append(this.root);
    this.applyMode();
    window.addEventListener('resize', () => (this.wait = 0));
  }

  get mode(): MinimapMode {
    return this.mode_;
  }

  setMode(mode: MinimapMode): void {
    this.mode_ = mode;
    try {
      localStorage.setItem(STORE_KEY, mode);
    } catch {
      // 저장하지 못하면 이번 실행에만 적용한다
    }
    this.applyMode();
  }

  /** 처리했으면 true */
  handleKey(code: string): boolean {
    if (code !== 'KeyV') return false;
    this.setMode(nextMode(this.mode_));
    return true;
  }

  reset(): void {
    this.wait = 0;
    this.drawn = [];
  }

  /** @param real 지난 실제 시간(초) */
  update(state: RunState, real: number): void {
    this.wait -= real;
    if (this.mode_ === 'hidden' || this.wait > 0) return;
    this.wait = INTERVAL;
    this.draw(state, this.mode_);
  }

  /** 검증 훅용 요약 */
  info(): { mode: MinimapMode; markers: { kind: MarkerKind; x: number; y: number }[] } {
    return { mode: this.mode_, markers: this.drawn.map((m) => ({ kind: m.kind, x: m.x, y: m.y })) };
  }

  private applyMode(): void {
    this.root.dataset.mode = this.mode_;
    this.hint.textContent = KEY_HINT[this.mode_];
    this.wait = 0;
    if (this.mode_ === 'hidden') this.drawn = [];
  }

  private draw(state: RunState, mode: 'small' | 'large'): void {
    // 테스트 모드의 뱀서 전환 작전: 왼쪽에서 분대 레벨 칸 아래로 내려가므로 그만큼 낮춘다 (minimap.css)
    const size = minimapSize(mode, window.innerWidth, window.innerHeight, state.shift && state.sandbox ? 84 : 0);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(size.w * dpr);
    const h = Math.round(size.h * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${size.w}px`;
      this.canvas.style.height = `${size.h}px`;
    }
    const p = state.player;
    const view = mapView(mode, size, p.x, p.y);
    const density = enemyDensity(state, view, this.density);
    if (density) this.density = density.counts;
    const markers = objectiveMarkers(state);
    const field = fieldMarkers(state);
    const world = state.balance.world;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMinimap(this.ctx, view, {
      terrain: minimapTerrain(state),
      density,
      field,
      markers,
      viewHalfW: world.viewWidth / 2,
      viewHalfH: world.viewHeight / 2,
      visibility: state.chapter.visibility,
      faceX: p.faceX,
      faceY: p.faceY,
      time: state.time,
      calm: visualSettings().reduceMotion,
      icon: mode === 'large' ? 8 : size.w > 220 ? 7 : 6,
    });
    this.drawn = [...markers, ...field];
    if (mode === 'large') this.updateLegend(this.drawn, density !== null);
  }

  /** 큰 지도의 범례: 지금 지도에 있는 종류만, 종류가 바뀔 때만 다시 만든다 */
  private updateLegend(markers: readonly MapMarker[], crowd: boolean): void {
    const kinds = [...new Set(markers.map((m) => m.kind))];
    const key = kinds.join(',') + crowd;
    if (key === this.legendKey) return;
    this.legendKey = key;
    this.legend.replaceChildren(
      ...kinds.map((kind) => {
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        const ctx = c.getContext('2d')!;
        ctx.scale(2, 2);
        drawMarkerIcon(ctx, kind, 8, 8, kind === 'loot' ? 4 : 6, MARKER_COLORS[kind]);
        return legendItem(c, MARKER_NAMES[kind]);
      }),
      ...(crowd ? [legendItem(Object.assign(document.createElement('i'), { className: 'crowd' }), '적 무리')] : []),
    );
  }
}

function legendItem(icon: HTMLElement, name: string): HTMLElement {
  const item = document.createElement('span');
  item.append(icon, name);
  return item;
}

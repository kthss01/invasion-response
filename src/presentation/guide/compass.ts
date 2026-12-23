// 목표 방향 화살표 (결정 66): 화면 층으로 등록해 전장과 야간 어둠 위, HUD 아래에 그린다.
// 자리는 placeGuides.ts 가 정하고, 여기서는 HUD 가 차지한 자리를 재고 그림만 그린다.
import { drawDefensePanel } from '../arenaView';
import { defensePanelPlace } from '../defensePanelPlace';
import type { ScreenLayer } from '../renderer';
import type { RunState } from '../../simulation/state';
import { routeAhead } from '../interiorView';
import { visualSettings } from '../visualSettings';
import { drawMarkerIcon } from './markerIcons';
import { MARKER_COLORS, metersText, objectiveMarkers } from './markers';
import { placeGuides, type PlacedGuide, type Rect } from './placeGuides';

/** 화살표가 피해야 하는 HUD 조각. 자리가 바뀌거나 새로 생겨도 여기 선택자만 맞으면 따라간다 */
const HUD_PARTS = ['.sb-card', '.bars', '.shift-hud', '.timer', '.side', '.op-objective', '.op-radio', '.boss-bar', '.tac-bar', '.tac-chatter', '.pause-hint', '.audio-ctl', '.minimap', '.sbx-toolbar'].join(',');
/** HUD 자리를 다시 재는 간격(ms). 매 프레임 재면 레이아웃 계산이 는다 */
const MEASURE_MS = 250;
const FONT = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";
/** 원판 반지름, 그림 반지름, 화살촉 길이 */
const DISC = { main: { r: 17, icon: 10, tip: 13 }, mid: { r: 13, icon: 7.5, tip: 10 }, small: { r: 9, icon: 5.5, tip: 7 } } as const;

export class Compass {
  private hud: Rect[] = [];
  private measuredAt = -Infinity;
  /** 마지막에 그린 화살표 (검증 훅이 읽는다) */
  placed: PlacedGuide[] = [];
  /** 마지막에 그린 구역 지도의 자리 (검증 훅이 읽는다) */
  panel: Rect | null = null;

  reset(): void {
    this.measuredAt = -Infinity;
    this.placed = [];
  }

  readonly layer: ScreenLayer = (ctx, state, view) => {
    if (state.phase === 'ended') {
      this.placed = [];
      this.panel = null;
      return;
    }
    this.measure();
    // 기지 방어전의 구역 지도: 캔버스에 그려 DOM 으로 잴 수 없으므로 자리를 받아 직접 비킨다
    const panel = defensePanelPlace(state, view.scale);
    this.panel = panel;
    if (panel && state.objective.kind === 'defend') drawDefensePanel(ctx, state, state.objective, panel.left, panel.top, panel.scale);
    const p = state.player;
    this.placed = placeGuides(objectiveMarkers(state), p.x, p.y, { ...view, visibility: state.chapter.visibility }, [...this.hud, ...(panel ? [{ left: 0, top: panel.top - 4, right: panel.right + 4, bottom: panel.bottom + 4 }] : [])], state.walls ? (m) => routeAhead(state, m.x, m.y) : undefined);
    // 덜 중요한 것부터 그려 큰 화살표가 위에 오게 한다
    for (let i = this.placed.length - 1; i >= 0; i--) drawGuide(ctx, this.placed[i], state);
  };

  private measure(): void {
    const now = performance.now();
    if (now - this.measuredAt < MEASURE_MS) return;
    this.measuredAt = now;
    this.hud = [];
    for (const node of document.querySelectorAll(HUD_PARTS)) {
      const r = node.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      // HUD 와 화면 끝 사이의 틈은 비어 있어도 쓰지 않는다: 분대 카드와 시간 사이에 화살표가 끼면 눈에 띄지 않는다
      const upper = r.top + r.bottom < window.innerHeight;
      this.hud.push({ left: r.left - 4, top: upper ? 0 : r.top - 4, right: r.right + 4, bottom: upper ? r.bottom + 4 : window.innerHeight });
    }
  }
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string): void {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(4, 8, 12, 0.9)';
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function drawGuide(ctx: CanvasRenderingContext2D, g: PlacedGuide, state: RunState): void {
  const d = DISC[g.size];
  const color = g.marker.color ?? MARKER_COLORS[g.marker.kind];
  // 글자는 화살촉 반대쪽(위를 가리키면 아래, 아래를 가리키면 위)에 두고, 원판은 그만큼 비켜 놓는다
  const side = Math.sin(g.angle) < 0.35 ? 1 : -1;
  const oy = g.size === 'small' ? 0 : -7 * side;
  const calm = visualSettings().reduceMotion;
  const beat = calm ? 0 : Math.sin(state.time * 5);
  ctx.save();
  ctx.translate(g.x, g.y + oy);
  if (g.size === 'small') ctx.globalAlpha = 0.85;
  // 화살촉: 원판 바깥에서 목표 쪽을 가리킨다. 급한 것과 큰 것은 앞뒤로 살짝 움직인다
  const push = g.size === 'small' ? 0 : beat * 1.5;
  ctx.save();
  ctx.rotate(g.angle);
  ctx.beginPath();
  ctx.moveTo(d.r + 3 + d.tip + push, 0);
  ctx.lineTo(d.r + 2 + push, -d.tip * 0.85);
  ctx.lineTo(d.r + 2 + push, d.tip * 0.85);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(4, 8, 12, 0.9)';
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  // 원판과 종류 그림
  ctx.beginPath();
  ctx.arc(0, 0, d.r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 13, 19, 0.88)';
  ctx.fill();
  ctx.lineWidth = g.marker.urgent && !calm && beat > 0 ? 3.5 : 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  drawMarkerIcon(ctx, g.marker.kind, 0, 0, d.icon, color);
  if (g.count > 1) text(ctx, `×${g.count}`, d.r * 0.95, -d.r * 0.85, g.size === 'small' ? 11 : 13, '#ffffff');
  if (g.size !== 'small') {
    const size = g.size === 'main' ? 15 : 13;
    text(ctx, `${g.marker.label} ${metersText(g.distance)}`, 0, side * (d.r + size / 2 + 5), size, color);
  }
  ctx.restore();
}

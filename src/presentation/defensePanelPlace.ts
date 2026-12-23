// 기지 방어전 구역 지도(캔버스에 그리는 정보판)의 자리. HUD 는 DOM 이라 캔버스가 모르므로 여기서 재서 비켜 놓는다.
// 오른쪽 아래에는 일시정지·소리 버튼과 장전 외침, 테스트 모드 도구가 있어 정보판이 들어갈 자리가 없다. 왼쪽 세로줄(체력·미니맵 아래, 무전 위)을 쓴다.
import type { RunState } from '../simulation/state';
import { defensePanelLayout } from './arenaView';
import type { Rect } from './guide/placeGuides';

/** HUD 조각과의 틈, 왼쪽 여백 (CSS 픽셀) */
const GAP = 6;
const LEFT = 12;
/** 화면 아래에서 비워 두는 높이: 아이템 바(96) + 두 줄 무전(79) */
const RADIO_ROOM = 175;
/** 이보다 작게 줄여야 들어가면 줄이지 않고 큰 미니맵 옆에 놓는다 */
const MIN_FIT = 0.85;
/** HUD 자리를 다시 재는 간격(ms) */
const MEASURE_MS = 250;

export interface PanelPlace extends Rect {
  /** 정보판 그림의 배율 (배율 1 = defensePanelLayout 의 크기) */
  scale: number;
}

/**
 * 정보판 자리 (CSS 픽셀). above = 왼쪽 위에 있는 HUD 조각(체력 줄, 테스트 모드의 미니맵)들.
 * 그 아래에 놓고, 조금 모자라면 줄이고, 많이 모자라면(미니맵을 크게 펼침) 가장 아래 조각의 오른쪽에 바닥을 맞춘다.
 */
export function placeDefensePanel(size: { w: number; h: number }, scale: number, viewH: number, above: readonly Rect[]): PanelPlace {
  const low = above.reduce<Rect | null>((m, r) => (!m || r.bottom > m.bottom ? r : m), null);
  const top = (low?.bottom ?? 0) + GAP;
  const k = Math.min(scale, (viewH - RADIO_ROOM - GAP - top) / size.h);
  if (!low || k >= scale * MIN_FIT) return { left: LEFT, top, right: LEFT + size.w * k, bottom: top + size.h * k, scale: k };
  const left = low.right + GAP;
  return { left, top: low.bottom - size.h * scale, right: left + size.w * scale, bottom: low.bottom, scale };
}

let above: Rect[] = [];
let measuredAt = -Infinity;

/** 지금 정보판이 놓일 자리. 정보판이 없는 작전이면 null */
export function defensePanelPlace(state: RunState, scale: number): PanelPlace | null {
  const size = state.objective.kind === 'defend' ? defensePanelLayout(state, state.objective) : null;
  if (!size) return null;
  const now = performance.now();
  if (now - measuredAt >= MEASURE_MS) {
    measuredAt = now;
    above = [];
    for (const node of document.querySelectorAll('.bars, .minimap')) {
      const r = node.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.left < window.innerWidth / 4) above.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }
  return placeDefensePanel(size, scale, window.innerHeight, above);
}

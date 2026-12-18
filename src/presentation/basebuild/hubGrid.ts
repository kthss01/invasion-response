// 지휘실(기지 화면 hub)에 끼우는 지하 격자 위젯. 지상 고정 방 줄과 "다음 행동" 상자는 기지 화면이 그린다.
// 캔버스(그림) 위에 칸마다 투명 버튼(data-cell="층-열")을 겹쳐 키보드 초점·클릭·보조 기술을 지원한다.
// 위젯은 문서에 붙어 있는 동안 스스로 애니메이션하고, 다시 그려져 떨어지면 멈춘다.
import './basebuild.css';
import { SHAFT_COL } from '../../content/facilities';
import type { BaseLayout } from '../../meta/facilities';
import { CANVAS_W, HUB_H, HUB_TOP, cellRect, drawBaseGrid } from './draw';
import { cellStatus, facilityName, type CellStatus } from './model';

export interface HubGridOptions {
  /** 칸을 눌렀을 때. 완공 시설이면 해당 화면으로, 아니면 기지 건설 화면을 그 칸 선택으로 여는 식으로 쓴다 */
  onCell(floor: number, col: number, status: CellStatus): void;
}

const PHASE_NAMES: Record<CellStatus['phase'], string> = {
  rock: '암반 (미굴착)',
  digWait: '굴착 대기',
  digging: '굴착 중',
  empty: '빈 칸',
  buildWait: '건설 대기',
  building: '건설 중',
  built: '완공',
};

/** 칸 설명 (버튼 title·aria-label) */
export function hubCellLabel(st: CellStatus): string {
  const where = `B${st.floor} ${st.col === SHAFT_COL ? '승강 통로 열' : `${st.col + 1}열`}`;
  const what = st.facility ? `${facilityName(st.facility)} ${st.phase === 'built' ? '' : PHASE_NAMES[st.phase]}`.trim() : PHASE_NAMES[st.phase];
  const days = st.job?.active ? ` · ${st.job.daysLeft}일 남음` : '';
  const steam = st.thermal ? ' · 지열 분출' : '';
  return `${where} · ${what}${days}${steam}`;
}

/** 지하 격자 위젯을 만든다. 상태가 바뀌면 새로 만들어 바꿔 끼우면 된다 */
export function createHubGrid(layout: BaseLayout, options: HubGridOptions): HTMLElement {
  const root = document.createElement('div');
  root.className = 'bb-hubgrid';
  const canvas = document.createElement('canvas');
  canvas.className = 'bb-hubgrid-canvas';
  const scale = Math.min(4, Math.max(2, Math.ceil((window.devicePixelRatio || 1) * 1.5)));
  canvas.width = CANVAS_W * scale;
  canvas.height = HUB_H * scale;
  canvas.setAttribute('aria-hidden', 'true');
  root.append(canvas);

  for (const c of layout.cells) {
    const st = cellStatus(layout, c.floor, c.col);
    const r = cellRect(c.floor, c.col);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `bb-hubcell ph-${st.phase}${st.shaft ? ' shaft' : ''}${st.thermal ? ' steam' : ''}`;
    b.dataset.cell = `${c.floor}-${c.col}`;
    b.title = hubCellLabel(st);
    b.setAttribute('aria-label', b.title);
    b.style.left = `${(r.x / CANVAS_W) * 100}%`;
    b.style.top = `${((r.y - HUB_TOP) / HUB_H) * 100}%`;
    b.style.width = `${(r.w / CANVAS_W) * 100}%`;
    b.style.height = `${(r.h / HUB_H) * 100}%`;
    b.addEventListener('click', () => options.onCell(c.floor, c.col, st));
    root.append(b);
  }

  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const started = performance.now();
  let attached = false;
  let waits = 0;
  const draw = (): void => {
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    drawBaseGrid(g, layout, reduced ? 0 : (performance.now() - started) / 1000);
    root.dataset.frames = String(Number(root.dataset.frames ?? 0) + 1);
  };
  draw();
  const tick = (): void => {
    if (!root.isConnected) {
      // 붙기 전이면 잠시 기다리고(약 5초), 붙었다가 떨어졌으면(다시 그려짐) 멈춘다
      if (attached || ++waits > 300) return;
      requestAnimationFrame(tick);
      return;
    }
    attached = true;
    if (reduced) return;
    draw();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return root;
}

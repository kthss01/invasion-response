// 지휘실(기지 화면 hub)에 끼우는 지하 격자 위젯. "다음 행동" 상자는 기지 화면이 그린다.
// surface 를 켜면 지상 위장 시설과 고정 방 줄(지휘실·격납고·병영·연구 본부·정비 본부)도 그리고, 방마다 버튼(data-room)을 겹친다.
// 캔버스(그림) 위에 칸마다 투명 버튼(data-cell="층-열")을 겹쳐 키보드 초점·클릭·보조 기술을 지원한다.
// 위젯은 문서에 붙어 있는 동안 스스로 애니메이션하고, 다시 그려져 떨어지면 멈춘다.
import './basebuild.css';
import { SHAFT_COL } from '../../content/facilities';
import type { BaseLayout } from '../../meta/facilities';
import { CANVAS_W, HUB_H, HUB_TOP, SURFACE_H, SURFACE_TOP, cellRect, drawBaseGrid } from './draw';
import { groundRoomRect, groundRooms, type GroundRoomId } from './surface';

export { SURFACE_H } from './draw';
export type { GroundRoomId } from './surface';

/** 지상 방 글자 (기지 화면이 캠페인 상태로 채운다) */
export interface HubRoom {
  id: GroundRoomId;
  /** 방 이름 (예: "작전실 · 지구 상황판") */
  title: string;
  /** 요약 줄 (예: ["작전 3건 대기", "스토리 작전 포함"]) */
  lines?: string[];
}
import { diffLayouts, liveFx, type BaseFx } from './fx';
import { cellStatus, facilityName, type BaseActivity, type CellStatus } from './model';

export interface HubGridOptions {
  /** 칸을 눌렀을 때. 완공 시설이면 해당 화면으로, 아니면 기지 건설 화면을 그 칸 선택으로 여는 식으로 쓴다 */
  onCell(floor: number, col: number, status: CellStatus): void;
  /** 연구·제작·포로 상태 (선택). 없으면 연구동·공작동은 조명을 낮춘 대기 상태로 그린다 (결정 57) */
  activity?: BaseActivity;
  /** 지상 위장 시설과 고정 방 줄도 그린다 (선택). 위젯 높이가 SURFACE_H 만큼 늘어난다 */
  surface?: boolean;
  /** surface 일 때 방 위에 겹칠 글자. 주면 캔버스 방 이름 대신 이 글자를 쓴다 */
  rooms?: HubRoom[];
  /** surface 일 때 지상 방을 눌렀을 때 */
  onRoom?(id: GroundRoomId): void;
}

/** 위젯은 상태가 바뀔 때마다 새로 만들어지므로, 순간 연출을 잇기 위해 이전 배치와 연출을 모듈에 둔다 */
const EPOCH = typeof performance !== 'undefined' ? performance.now() : 0;
let lastLayout: BaseLayout | null = null;
let hubFx: BaseFx[] = [];
const hubNow = (): number => (performance.now() - EPOCH) / 1000;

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
  const damage = st.damaged ? (st.job?.kind === 'repair' ? ' · 손상 (수리 중)' : ' · 손상') : '';
  const days = st.job?.active ? ` · ${st.job.daysLeft}일 남음` : '';
  const steam = st.thermal ? ' · 지열 분출' : '';
  return `${where} · ${what}${damage}${days}${steam}`;
}

/** 지하 격자 위젯을 만든다. 상태가 바뀌면 새로 만들어 바꿔 끼우면 된다 */
export function createHubGrid(layout: BaseLayout, options: HubGridOptions): HTMLElement {
  const root = document.createElement('div');
  const surface = options.surface === true;
  root.className = `bb-hubgrid${surface ? ' surface' : ''}`;
  const top = surface ? SURFACE_TOP : HUB_TOP;
  const height = HUB_H + (surface ? SURFACE_H : 0);
  const canvas = document.createElement('canvas');
  canvas.className = 'bb-hubgrid-canvas';
  const scale = Math.min(4, Math.max(2, Math.ceil((window.devicePixelRatio || 1) * 1.5)));
  canvas.width = CANVAS_W * scale;
  canvas.height = height * scale;
  canvas.setAttribute('aria-hidden', 'true');
  root.append(canvas);
  const place = (el: HTMLElement, r: { x: number; y: number; w: number; h: number }): void => {
    el.style.left = `${(r.x / CANVAS_W) * 100}%`;
    el.style.top = `${((r.y - top) / height) * 100}%`;
    el.style.width = `${(r.w / CANVAS_W) * 100}%`;
    el.style.height = `${(r.h / height) * 100}%`;
  };

  if (surface) {
    for (const room of groundRooms()) {
      const info = options.rooms?.find((r) => r.id === room.id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bb-hubroom';
      b.dataset.room = room.id;
      const title = info?.title ?? room.name;
      b.title = [title, ...(info?.lines ?? [])].join(' · ');
      b.setAttribute('aria-label', b.title);
      if (options.rooms) {
        const text = document.createElement('span');
        text.className = 'bb-hubroom-text';
        const h = document.createElement('b');
        h.textContent = title;
        text.append(h);
        for (const line of info?.lines ?? []) {
          const s = document.createElement('span');
          s.textContent = line;
          text.append(s);
        }
        b.append(text);
      }
      place(b, groundRoomRect(room));
      b.addEventListener('click', () => options.onRoom?.(room.id));
      root.append(b);
    }
  }

  for (const c of layout.cells) {
    const st = cellStatus(layout, c.floor, c.col);
    const r = cellRect(c.floor, c.col);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `bb-hubcell ph-${st.phase}${st.shaft ? ' shaft' : ''}${st.thermal ? ' steam' : ''}${st.damaged ? ' damaged' : ''}`;
    b.dataset.cell = `${c.floor}-${c.col}`;
    b.title = hubCellLabel(st);
    b.setAttribute('aria-label', b.title);
    place(b, r);
    b.addEventListener('click', () => options.onCell(c.floor, c.col, st));
    root.append(b);
  }

  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced) hubFx = [...liveFx(hubFx, hubNow()), ...diffLayouts(lastLayout, layout, hubNow())];
  lastLayout = layout;
  root.dataset.fx = hubFx.map((f) => `${f.kind}@${f.floor}-${f.col}`).join(' ');
  let attached = false;
  let waits = 0;
  const draw = (): void => {
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const t = reduced ? 0 : hubNow();
    if (hubFx.length > 0) hubFx = liveFx(hubFx, t);
    drawBaseGrid(g, layout, t, { activity: options.activity, fx: hubFx, surface, roomLabels: !options.rooms });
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

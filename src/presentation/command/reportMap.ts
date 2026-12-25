// 월간 보고의 한눈 보기: 왼쪽 작은 세계 지도(공포 단계 = 색과 무늬, 떠난 지역 = 빗금)와 오른쪽 변화가 큰 지역 다섯 곳.
// 전체 표는 eventCard.ts 가 접어서 그대로 둔다. 지도는 지휘소 격자(geo.ts)를 절반으로 줄여 한 칸을 3px 로 그린다.
import './reportMap.css';
import { GRID_COLS, GRID_ROWS, regionGrid } from './geo';
import type { CommandViewModel, MonthlyReportRow, MonthlyReportView, PanicLevel } from './model';
import { PANIC_MAX, regionById } from './model';
import { el } from './parts';

/** 지도 한 칸 = 격자 2×2 칸, 화면 3px */
const STEP = 2;
const MAP_W = GRID_COLS / STEP;
const MAP_H = Math.floor(GRID_ROWS / STEP);
const MAP_SCALE = 3;

/** 공포 단계의 색 (command.css --p0…--p5 를 종이 위에서 보이게 조금 눌렀다) */
const PANIC_INK: readonly string[] = ['#3f8f6b', '#5aa56f', '#a3ae48', '#cf9a3a', '#d96f33', '#d9434f'];
const LEFT_INK = '#9b9483';
const HATCH = '#2a2418';

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const dark = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/** 단계 무늬: 0~1 민무늬, 2~3 성긴 점, 4 빗줄, 5 촘촘한 바둑판. 색을 빼도 단계가 읽힌다 */
export function panicMark(panic: number, x: number, y: number): boolean {
  if (panic >= 5) return (x + y) % 2 === 0;
  if (panic >= 4) return (x + y) % 3 === 0;
  if (panic >= 2) return x % 3 === 0 && y % 3 === 0;
  return false;
}

/** 변화가 큰 지역부터: 떠난 곳, 변화 폭, 지금 공포 순 */
export function topShifts(rows: readonly MonthlyReportRow[], n = 5): MonthlyReportRow[] {
  const delta = (r: MonthlyReportRow): number => Math.abs(r.panicAfter - r.panicBefore);
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => Number(b.r.left) - Number(a.r.left) || delta(b.r) - delta(a.r) || b.r.panicAfter - a.r.panicAfter || a.i - b.i)
    .slice(0, n)
    .map((x) => x.r);
}

function drawMap(canvas: HTMLCanvasElement, r: MonthlyReportView, vm: CommandViewModel): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const grid = regionGrid(vm.regions);
  const rows = new Map(r.rows.map((x) => [x.regionId, x]));
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? -1 : grid[y * STEP * GRID_COLS + x * STEP]);
  const img = g.createImageData(MAP_W, MAP_H);
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const i = at(x, y);
      const o = (y * MAP_W + x) * 4;
      if (i < 0) {
        // 바다: 땅 바로 아래·오른쪽에 옅은 그늘만 둔다
        if (at(x - 1, y) >= 0 || at(x, y - 1) >= 0) img.data.set([42, 36, 24, 46], o);
        continue;
      }
      const region = vm.regions[i];
      const row = region ? rows.get(region.id) : undefined;
      // 이번 보고에서 떠났거나 그전에 떠난 지역은 빗금
      const gone = region?.left === true || row?.left === true;
      const panic = row?.panicAfter ?? region?.panic ?? 0;
      let c: Rgb = gone ? rgb(LEFT_INK) : rgb(PANIC_INK[panic]);
      if (gone ? (x - y + 300) % 3 === 0 : panicMark(panic, x, y)) c = gone ? rgb(HATCH) : dark(c, 0.62);
      // 지역 경계: 오른쪽·아래 이웃이 다른 지역이면 어둡게
      const e = at(x + 1, y);
      const s = at(x, y + 1);
      if ((e >= 0 && e !== i) || (s >= 0 && s !== i)) c = dark(c, 0.5);
      img.data.set([c[0], c[1], c[2], 255], o);
    }
  }
  g.putImageData(img, 0, 0);
}

/** 공포 막대 6칸: 전과 후를 한 줄에. 오른 칸은 굵은 빗금, 내린 칸은 빈 테두리 */
function shiftBar(before: PanicLevel, after: PanicLevel): HTMLElement {
  const bar = el('span', 'rt-bar', undefined, { 'aria-hidden': 'true' });
  for (let i = 1; i <= PANIC_MAX; i++) {
    const cls = i <= Math.min(before, after) ? `on p${after}` : i <= after ? `on new p${after}` : i <= before ? 'gone' : '';
    bar.append(el('i', cls || undefined));
  }
  return bar;
}

function legend(): HTMLElement {
  const box = el('div', 'rm-legend');
  box.append(el('span', undefined, '공포'));
  for (const p of [0, 2, 4, 5]) {
    const sw = el('i', `rm-sw m${p}`);
    sw.style.setProperty('--ink', PANIC_INK[p]);
    box.append(sw, el('span', undefined, p === 0 ? '0~1' : p === 2 ? '2~3' : String(p)));
  }
  box.append(el('i', 'rm-sw gone'), el('span', undefined, '협약 이탈'));
  return box;
}

/** 지도 + 변화가 큰 지역 */
export function reportOverview(r: MonthlyReportView, vm: CommandViewModel): HTMLElement {
  const top = topShifts(r.rows);
  const box = el('div', 'report-overview');

  const mapBox = el('div', 'rm-map');
  const frame = el('div', 'rm-frame');
  const canvas = el('canvas', 'rm-canvas', undefined, { role: 'img', 'aria-label': '지역별 공포 지도' });
  canvas.width = MAP_W;
  canvas.height = MAP_H;
  canvas.style.width = `${MAP_W * MAP_SCALE}px`;
  drawMap(canvas, r, vm);
  frame.append(canvas);
  top.forEach((row, i) => {
    const region = regionById(vm, row.regionId);
    if (!region) return;
    const pin = el('b', `rm-pin${row.left ? ' gone' : ''}`, String(i + 1));
    pin.style.left = `${region.mapX * 100}%`;
    pin.style.top = `${Math.min(0.96, (region.mapY * GRID_ROWS) / (MAP_H * STEP)) * 100}%`;
    frame.append(pin);
  });
  mapBox.append(frame);

  const side = el('div', 'rm-top');
  const moved = top.some((x) => x.left || x.panicAfter !== x.panicBefore);
  side.append(el('b', 'report-sub', moved ? '변화가 큰 지역' : '공포가 높은 지역'));
  const list = el('ol', 'report-top');
  top.forEach((row, i) => {
    const d = row.panicAfter - row.panicBefore;
    const way = row.left ? 'gone' : d > 0 ? 'up' : d < 0 ? 'down' : 'same';
    const li = el('li', way);
    const fund = row.left ? '이탈' : row.satellite ? `+${row.funding}` : '위성 없음';
    li.append(
      el('span', 'rt-no', String(i + 1)),
      el('b', 'rt-name', regionById(vm, row.regionId)?.name ?? row.regionId),
      shiftBar(row.panicBefore, row.panicAfter),
      el('span', 'rt-num', d === 0 ? `${row.panicAfter} ━` : `${row.panicBefore}→${row.panicAfter} ${d > 0 ? '▲' : '▼'}`),
      el('span', `rt-fund${row.left ? ' gone' : row.satellite ? ' paid' : ''}`, fund),
    );
    li.setAttribute('aria-label', `${regionById(vm, row.regionId)?.name ?? row.regionId} 공포 ${row.panicBefore}에서 ${row.panicAfter}, 지원금 ${fund}`);
    list.append(li);
  });
  side.append(list, legend());
  box.append(mapBox, side);
  return box;
}

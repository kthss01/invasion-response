// 기지 격자 기본 연산: 새 기지, 칸 조회, 인접, 복사. 무작위는 캠페인 시드로만 굴린다.
import { Rng } from '../../core/rng';
import { GRID_COLS, GRID_FLOORS, SHAFT_COL, THERMAL, facilityDef, findFacility, type AdjacencyGroup, type FacilityId } from '../../content/facilities';
import { mixSeed } from '../random';
import type { BaseCell, BaseJob, BaseLayout } from './types';

/** 지열 분출 칸 배치용 시드 소금 (캠페인 RNG 카운터를 쓰지 않아 다른 규칙과 독립) */
const THERMAL_SALT = 0x7e3a1;

export function cellIndex(floor: number, col: number): number {
  return (floor - 1) * GRID_COLS + col;
}

export function inGrid(floor: number, col: number): boolean {
  return Number.isInteger(floor) && Number.isInteger(col) && floor >= 1 && floor <= GRID_FLOORS && col >= 0 && col < GRID_COLS;
}

export function cellAt(layout: BaseLayout, floor: number, col: number): BaseCell | undefined {
  return inGrid(floor, col) ? layout.cells[cellIndex(floor, col)] : undefined;
}

export function jobsAt(layout: BaseLayout, floor: number, col: number): BaseJob[] {
  return layout.jobs.filter((j) => j.floor === floor && j.col === col);
}

/** 깊은 복사 (규칙 함수는 입력을 바꾸지 않는다) */
export function cloneLayout(layout: BaseLayout): BaseLayout {
  return {
    version: layout.version,
    cells: layout.cells.map((c) => ({ ...c })),
    jobs: layout.jobs.map((j) => ({ ...j, paid: { funds: j.paid.funds, items: { ...j.paid.items } } })),
    nextJobId: layout.nextJobId,
    day: layout.day,
  };
}

/** 상하좌우 이웃 칸 (격자 밖 제외). 승강 통로 열을 사이에 둔 칸은 이웃이 아니다(가운데 열 자체가 칸이므로 자연히 그렇다) */
export function neighbors(floor: number, col: number): { floor: number; col: number }[] {
  const out: { floor: number; col: number }[] = [];
  for (const [df, dc] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const) {
    if (inGrid(floor + df, col + dc)) out.push({ floor: floor + df, col: col + dc });
  }
  return out;
}

export function groupOf(id: FacilityId | undefined): AdjacencyGroup | undefined {
  return id ? facilityDef(id).adjacency : undefined;
}

/** 완공 시설 기준으로 (floor, col) 에 group 시설이 들어섰을 때 맞닿는 같은 묶음 시설 수 */
export function sameGroupNeighbors(layout: BaseLayout, floor: number, col: number, group: AdjacencyGroup): number {
  let n = 0;
  for (const nb of neighbors(floor, col)) if (groupOf(cellAt(layout, nb.floor, nb.col)?.facility) === group) n++;
  return n;
}

/** 그 칸에 완공된 시설과 같은 묶음으로 맞닿은 완공 시설 수 (묶음이 없으면 0) */
export function sameGroupNeighborsOf(layout: BaseLayout, floor: number, col: number): number {
  const group = groupOf(cellAt(layout, floor, col)?.facility);
  return group ? sameGroupNeighbors(layout, floor, col, group) : 0;
}

/** 완공 시설 중 같은 묶음끼리 맞닿은 쌍 수 (같은 쌍은 한 번만 센다: 오른쪽·아래 이웃만 본다) */
export function adjacencyPairs(layout: BaseLayout, group: AdjacencyGroup): number {
  let pairs = 0;
  for (const c of layout.cells) {
    if (groupOf(c.facility) !== group) continue;
    if (groupOf(cellAt(layout, c.floor, c.col + 1)?.facility) === group) pairs++;
    if (groupOf(cellAt(layout, c.floor + 1, c.col)?.facility) === group) pairs++;
  }
  return pairs;
}

/** 완공 시설 중 같은 묶음끼리 맞닿은 쌍 목록 (단면도 연결선용). a 가 왼쪽·위다 */
export function adjacencyPairList(
  layout: BaseLayout,
): { group: AdjacencyGroup; a: { floor: number; col: number }; b: { floor: number; col: number } }[] {
  const out: { group: AdjacencyGroup; a: { floor: number; col: number }; b: { floor: number; col: number } }[] = [];
  for (const c of layout.cells) {
    const group = groupOf(c.facility);
    if (!group) continue;
    for (const [df, dc] of [
      [0, 1],
      [1, 0],
    ] as const) {
      if (groupOf(cellAt(layout, c.floor + df, c.col + dc)?.facility) === group) {
        out.push({ group, a: { floor: c.floor, col: c.col }, b: { floor: c.floor + df, col: c.col + dc } });
      }
    }
  }
  return out;
}

/** 승강 통로가 완공된 층인가 */
export function liftBuilt(layout: BaseLayout, floor: number): boolean {
  return cellAt(layout, floor, SHAFT_COL)?.facility === 'lift';
}

/**
 * 지열 분출 칸 위치: 2~4층, 승강 통로 열 제외, 2~3개. 시드가 같으면 같다.
 * 같은 층에 몰리지 않도록 층마다 최대 1개를 먼저 배정하고, 남으면 아무 층에나 둔다.
 */
export function thermalCells(seed: number): { floor: number; col: number }[] {
  const rng = new Rng(mixSeed(seed, THERMAL_SALT));
  const [lo, hi] = THERMAL.count;
  const count = lo + Math.floor(rng.next() * (hi - lo + 1));
  const sideCols = [...Array(GRID_COLS).keys()].filter((c) => c !== SHAFT_COL);
  const floors = rng.shuffle([...Array(GRID_FLOORS - THERMAL.minFloor + 1).keys()].map((i) => i + THERMAL.minFloor));
  const out: { floor: number; col: number }[] = [];
  for (let i = 0; i < count; i++) {
    const floor = floors[i % floors.length];
    let col = sideCols[Math.floor(rng.next() * sideCols.length)];
    // 같은 칸이 두 번 뽑히면 옆 열로 민다
    while (out.some((p) => p.floor === floor && p.col === col)) col = sideCols[(sideCols.indexOf(col) + 1) % sideCols.length];
    out.push({ floor, col });
  }
  return out.sort((a, b) => cellIndex(a.floor, a.col) - cellIndex(b.floor, b.col));
}

/**
 * 새 기지 (04 1.2절 시작 상태): 1층 승강 통로, 굴착된 3칸(위성 관제소 1, 발전실 2, 서로 인접), 지열 분출 칸 공개.
 */
export function newBaseLayout(seed: number): BaseLayout {
  const thermal = thermalCells(seed);
  const cells: BaseCell[] = [];
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      cells.push({ floor, col, thermal: thermal.some((t) => t.floor === floor && t.col === col), excavated: false });
    }
  }
  const layout: BaseLayout = { version: 1, cells, jobs: [], nextJobId: 1, day: 0 };
  const place = (col: number, facility: FacilityId): void => {
    const c = layout.cells[cellIndex(1, col)];
    c.excavated = true;
    c.facility = facility;
  };
  place(SHAFT_COL, 'lift');
  place(SHAFT_COL - 1, 'uplink');
  place(SHAFT_COL - 2, 'power');
  place(SHAFT_COL - 3, 'power');
  return layout;
}

/**
 * 저장된 값을 기지 상태로 읽는다 (squad-meta 의 저장 마이그레이션이 부를 함수).
 * 모양이 틀리면 null. 알 수 없는 시설 ID 는 칸·작업에서 지우고 quarantine 에 "facility:<id>" 로 알린다(ADR-003 격리 방식).
 * 지운 작업에 낸 비용은 돌려주지 않는다(콘텐츠가 바뀐 드문 경우라 단순하게 둔다).
 */
export function parseBaseLayout(raw: unknown, quarantine: string[] = []): BaseLayout | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<BaseLayout>;
  if (r.version !== 1 || !Array.isArray(r.cells) || r.cells.length !== GRID_COLS * GRID_FLOORS || !Array.isArray(r.jobs)) return null;
  const known = (id: unknown): id is FacilityId => typeof id === 'string' && findFacility(id) !== undefined;
  const cells: BaseCell[] = [];
  for (let i = 0; i < r.cells.length; i++) {
    const c = r.cells[i] as Partial<BaseCell>;
    const floor = Math.floor(i / GRID_COLS) + 1;
    const col = i % GRID_COLS;
    if (!c || c.floor !== floor || c.col !== col) return null;
    const cell: BaseCell = { floor, col, thermal: c.thermal === true, excavated: c.excavated === true };
    if (c.facility !== undefined) {
      if (known(c.facility)) {
        cell.facility = c.facility;
        if (c.damaged === true) cell.damaged = true;
      } else quarantine.push(`facility:${String(c.facility)}`);
    }
    cells.push(cell);
  }
  const jobs: BaseJob[] = [];
  for (const j of r.jobs as Partial<BaseJob>[]) {
    if (!j || typeof j.id !== 'number' || (j.kind !== 'excavate' && j.kind !== 'build' && j.kind !== 'repair') || !inGrid(j.floor ?? -1, j.col ?? -1)) return null;
    if (j.kind === 'build' && !known(j.facility)) {
      quarantine.push(`facility:${String(j.facility)}`);
      continue;
    }
    jobs.push({
      id: j.id,
      kind: j.kind,
      floor: j.floor!,
      col: j.col!,
      ...(j.kind === 'build' || (j.kind === 'repair' && known(j.facility)) ? { facility: j.facility } : {}),
      days: Number(j.days) || 0,
      daysLeft: Number(j.daysLeft) || 0,
      active: j.active === true,
      paid: { funds: Number(j.paid?.funds) || 0, items: { ...(j.paid?.items ?? {}) } },
    });
  }
  jobs.sort((a, b) => a.id - b.id);
  const nextJobId = Math.max(Number(r.nextJobId) || 1, ...jobs.map((j) => j.id + 1));
  return { version: 1, cells, jobs, nextJobId, day: Number(r.day) || 0 };
}

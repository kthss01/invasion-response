// 기지 건설 규칙 (04 1.2~1.4절): 굴착, 건설, 대기열과 일 단위 진행, 취소, 철거.
// 모든 함수는 입력을 바꾸지 않고 새 상태를 돌려준다. 자금·재료는 BuildContext 로 읽기만 하고,
// 지불·환불할 양을 결과로 돌려주면 호출자(캠페인)가 뺀다. 무작위를 쓰지 않는다.
import {
  ADJACENCY_BONUS,
  EXCAVATION,
  FACILITIES,
  SHAFT_COL,
  facilityDef,
  type FacilityDef,
  type FacilityId,
  type StaffRequirement,
} from '../../content/facilities';
import type { ResourceBag } from '../../squad/contract';
import { powerSupply, powerUsed, workshopRefund } from './effects';
import { cellAt, cellIndex, cloneLayout, jobsAt, liftBuilt, sameGroupNeighbors } from './layout';
import type { BaseEvent, BaseJob, BaseLayout, BaseQuote, BaseResult, BaseShortage, BuildContext } from './types';

// ─── 조건 보조 ───

/** 인력 조건: 같은 종류의 순번(0부터)에 필요한 인원 */
export function staffNeed(req: StaffRequirement, ordinal: number): number {
  const last = req.table.length - 1;
  if (ordinal <= last) return req.table[ordinal];
  return req.table[last] + req.step * (ordinal - last);
}

/** 완공 + 진행 중 작업까지 센 시설 수 (관제소는 대형 관제소와 함께 센다) */
function plannedCount(layout: BaseLayout, id: FacilityId): number {
  const same = (f: FacilityId | undefined): boolean =>
    f !== undefined && (f === id || (id === 'uplink' && f === 'uplink-large') || (id === 'uplink-large' && f === 'uplink'));
  return layout.cells.filter((c) => same(c.facility)).length + layout.jobs.filter((j) => j.kind === 'build' && same(j.facility)).length;
}

function materialShortages(items: ResourceBag | undefined, have: ResourceBag): BaseShortage[] {
  const out: BaseShortage[] = [];
  for (const [key, need] of Object.entries(items ?? {})) {
    const h = have[key as keyof ResourceBag] ?? 0;
    if (need && h < need) out.push({ kind: 'material', key, need, have: h });
  }
  return out;
}

/** 그 칸까지 같은 층에서 굴착된 칸(또는 대기 중인 굴착)이 가로로 이어져 있는가 */
function connected(layout: BaseLayout, floor: number, col: number, allowPending: boolean): boolean {
  for (const dc of [-1, 1]) {
    const c = cellAt(layout, floor, col + dc);
    if (!c) continue;
    if (c.excavated) return true;
    if (allowPending && jobsAt(layout, floor, col + dc).some((j) => j.kind === 'excavate')) return true;
  }
  return false;
}

/** 굴착 작업을 시작할 수 있는가 (가로 이웃이 실제로 굴착됐고 동시 진행 한도 안) */
function excavationCanStart(layout: BaseLayout, job: BaseJob): boolean {
  const active = layout.jobs.filter((j) => j.kind === 'excavate' && j.active).length;
  if (active >= EXCAVATION.maxConcurrent) return false;
  return job.col === SHAFT_COL ? liftBuilt(layout, job.floor - 1) : connected(layout, job.floor, job.col, false);
}

// ─── 굴착 ───

export function excavationCost(floor: number): number {
  return EXCAVATION.cost[floor - 1] ?? EXCAVATION.cost[EXCAVATION.cost.length - 1];
}

export function quoteExcavate(layout: BaseLayout, ctx: BuildContext, floor: number, col: number): BaseQuote {
  const funds = excavationCost(floor);
  const q: BaseQuote = { funds, items: {}, days: EXCAVATION.days, powerDelta: 0, upkeepDelta: 0, newPairs: 0, shortages: [] };
  const cell = cellAt(layout, floor, col);
  if (!cell) return { ...q, shortages: [{ kind: 'notConnected' }] };
  if (cell.excavated) q.shortages.push({ kind: 'excavated' });
  else if (jobsAt(layout, floor, col).some((j) => j.kind === 'excavate')) q.shortages.push({ kind: 'busy' });
  else if (floor > 1 && !liftBuilt(layout, floor - 1)) q.shortages.push({ kind: 'liftAbove', floor: floor - 1 });
  else if (col !== SHAFT_COL && !connected(layout, floor, col, true)) q.shortages.push({ kind: 'notConnected' });
  if (ctx.funds < funds) q.shortages.push({ kind: 'funds', need: funds, have: ctx.funds });
  return q;
}

/** 굴착 주문. 바로 시작하지 못하면(동시 3칸 한도, 이웃 굴착 대기) 대기열에 들어간다 */
export function excavate(layout: BaseLayout, ctx: BuildContext, floor: number, col: number): BaseResult {
  const q = quoteExcavate(layout, ctx, floor, col);
  if (q.shortages.length > 0) return { ok: false, shortages: q.shortages };
  const next = cloneLayout(layout);
  const job: BaseJob = { id: next.nextJobId++, kind: 'excavate', floor, col, days: q.days, daysLeft: q.days, active: false, paid: { funds: q.funds, items: {} } };
  job.active = excavationCanStart(next, job);
  next.jobs.push(job);
  return { ok: true, layout: next, funds: q.funds, items: {} };
}

// ─── 건설 ───

/** 지으면 늘어나는 전력 (발전 시설: 자기 출력 + 이웃 발전 시설이 받는 +2) / 소비 시설: 음수 */
function powerDeltaOf(layout: BaseLayout, def: FacilityDef, floor: number, col: number): number {
  if (def.power <= 0) return def.power;
  const n = sameGroupNeighbors(layout, floor, col, 'power');
  return def.power + 2 * ADJACENCY_BONUS.powerNeighbor * n;
}

export function quoteBuild(layout: BaseLayout, ctx: BuildContext, floor: number, col: number, id: FacilityId): BaseQuote {
  const def = facilityDef(id);
  const cell = cellAt(layout, floor, col);
  // 권역 보너스 할인 (04 3.2: 공동 연구망·장교 교류 협정)
  const funds = Math.ceil(def.funds * (ctx.fundsMul?.[id] ?? 1));
  const q: BaseQuote = {
    funds,
    items: { ...(def.items ?? {}) },
    days: def.days,
    powerDelta: cell ? powerDeltaOf(layout, def, floor, col) : def.power,
    upkeepDelta: def.upkeep,
    newPairs: cell && def.adjacency ? sameGroupNeighbors(layout, floor, col, def.adjacency) : 0,
    shortages: [],
  };
  const s = q.shortages;
  if (def.later) s.push({ kind: 'later' });
  if (!cell) return { ...q, shortages: [...s, { kind: 'notExcavated' }] };
  // 칸 조건
  if (col === SHAFT_COL && !def.shaftOnly) s.push({ kind: 'shaft' });
  else if (col !== SHAFT_COL && def.shaftOnly) s.push({ kind: 'shaft' });
  const jobs = jobsAt(layout, floor, col);
  if (cell.facility || jobs.some((j) => j.kind === 'build')) s.push({ kind: 'occupied' });
  else if (!cell.excavated && !jobs.some((j) => j.kind === 'excavate')) s.push({ kind: 'notExcavated' });
  if (def.thermalOnly && !cell.thermal) s.push({ kind: 'thermal' });
  // 종류 조건
  if (def.unique && plannedCount(layout, id) > 0) s.push({ kind: 'unique' });
  if (def.unlock && !ctx.unlocks.includes(def.unlock)) s.push({ kind: 'research', unlock: def.unlock });
  if (def.needsSergeant && !ctx.hasSergeant) s.push({ kind: 'sergeant' });
  if (def.staff) {
    const need = staffNeed(def.staff, plannedCount(layout, id));
    const have = def.staff.kind === 'scientists' ? ctx.scientists : ctx.engineers;
    if (have < need) s.push({ kind: def.staff.kind, need, have });
  }
  // 전력: 소비 시설은 착공 때 예약한다. 발전 시설은 완공 후에 공급한다
  if (def.power < 0) {
    const free = powerSupply(layout) - powerUsed(layout);
    if (free + def.power < 0) s.push({ kind: 'power', need: -def.power, have: free });
  }
  // 비용
  if (ctx.funds < funds) s.push({ kind: 'funds', need: funds, have: ctx.funds });
  s.push(...materialShortages(def.items, ctx.items));
  return q;
}

/** 건설 주문. 굴착 중인 칸이면 굴착이 끝난 뒤 시작한다(대기열) */
export function build(layout: BaseLayout, ctx: BuildContext, floor: number, col: number, id: FacilityId): BaseResult {
  const q = quoteBuild(layout, ctx, floor, col, id);
  if (q.shortages.length > 0) return { ok: false, shortages: q.shortages };
  const next = cloneLayout(layout);
  const job: BaseJob = {
    id: next.nextJobId++,
    kind: 'build',
    floor,
    col,
    facility: id,
    days: q.days,
    daysLeft: q.days,
    active: next.cells[cellIndex(floor, col)].excavated,
    paid: { funds: q.funds, items: { ...q.items } },
  };
  next.jobs.push(job);
  return { ok: true, layout: next, funds: q.funds, items: { ...q.items } };
}

/** 칸 하나에서 고를 수 있는 시설 목록과 견적 (건설 메뉴용). 승강 통로 열에는 승강 통로만 */
export function buildOptions(layout: BaseLayout, ctx: BuildContext, floor: number, col: number): { def: FacilityDef; quote: BaseQuote }[] {
  return FACILITIES.filter((d) => (col === SHAFT_COL ? d.shaftOnly : !d.shaftOnly)).map((def) => ({
    def,
    quote: quoteBuild(layout, ctx, floor, col, def.id),
  }));
}

// ─── 취소·철거 ───

/**
 * 진행 중·대기 중 작업 취소. 지불한 자금·재료를 모두 돌려준다 [잠정].
 * 굴착을 취소하면 그 칸에 걸린 건설과, 그 굴착에 기대던 대기 굴착도 함께 취소한다.
 */
export function cancelJob(layout: BaseLayout, jobId: number): BaseResult {
  const target = layout.jobs.find((j) => j.id === jobId);
  if (!target) return { ok: false, shortages: [{ kind: 'noFacility' }] };
  const next = cloneLayout(layout);
  const removed = new Set<number>([jobId]);
  if (target.kind === 'excavate') {
    for (const j of next.jobs) if (j.kind === 'build' && j.floor === target.floor && j.col === target.col) removed.add(j.id);
    // 남은 대기 굴착 중 이어진 굴착 칸이 없어진 것을 연쇄로 지운다
    let changed = true;
    while (changed) {
      changed = false;
      const rest = next.jobs.filter((j) => !removed.has(j.id));
      const view: BaseLayout = { ...next, jobs: rest };
      for (const j of rest) {
        if (j.kind !== 'excavate' || j.active || j.col === SHAFT_COL) continue;
        if (!connected(view, j.floor, j.col, true)) {
          removed.add(j.id);
          for (const b of rest) if (b.kind === 'build' && b.floor === j.floor && b.col === j.col) removed.add(b.id);
          changed = true;
        }
      }
    }
  }
  let funds = 0;
  const items: ResourceBag = {};
  for (const j of next.jobs) {
    if (!removed.has(j.id)) continue;
    funds -= j.paid.funds;
    for (const [k, v] of Object.entries(j.paid.items)) items[k as keyof ResourceBag] = (items[k as keyof ResourceBag] ?? 0) - (v ?? 0);
  }
  next.jobs = next.jobs.filter((j) => !removed.has(j.id));
  activateWaiting(next, []);
  return { ok: true, layout: next, funds, items };
}

/** 철거 가능 여부 (04 1.2절: 자금·재료는 돌려주지 않고 전력만 회수, 여유 전력이 음수가 되면 불가) */
export function checkDismantle(layout: BaseLayout, floor: number, col: number): BaseShortage[] {
  const cell = cellAt(layout, floor, col);
  if (!cell?.facility) return [{ kind: 'noFacility' }];
  const def = facilityDef(cell.facility);
  if (def.permanent) return [{ kind: 'permanent' }];
  if (def.power > 0) {
    const after = cloneLayout(layout);
    delete after.cells[cellIndex(floor, col)].facility;
    const free = powerSupply(after) - powerUsed(after);
    if (free < 0) return [{ kind: 'powerDrop', need: powerUsed(after), have: powerSupply(after) }];
  }
  return [];
}

export function dismantle(layout: BaseLayout, floor: number, col: number): BaseResult {
  const shortages = checkDismantle(layout, floor, col);
  if (shortages.length > 0) return { ok: false, shortages };
  const next = cloneLayout(layout);
  delete next.cells[cellIndex(floor, col)].facility;
  return { ok: true, layout: next, funds: 0, items: {} };
}

// ─── 일 단위 진행 ───

/** 대기 작업을 id 순서로 시작시킨다 */
function activateWaiting(layout: BaseLayout, events: BaseEvent[]): void {
  for (const j of layout.jobs) {
    if (j.active) continue;
    const cell = layout.cells[cellIndex(j.floor, j.col)];
    const ready = j.kind === 'excavate' ? excavationCanStart(layout, j) : j.kind === 'repair' ? cell.damaged === true && !!cell.facility : cell.excavated;
    if (ready) {
      j.active = true;
      events.push({ kind: 'started', jobId: j.id, floor: j.floor, col: j.col, day: layout.day });
    }
  }
}

/**
 * days 일 진행. 하루마다 진행 중 작업의 남은 일수를 1 줄이고, 끝난 작업을 id 순서로 반영한 뒤 대기 작업을 시작한다.
 * 건설이 끝나면 그 순간의 공작동 인접 환급률로 자금 일부를 돌려준다(06 3.3절, 이벤트의 refund).
 */
export function advanceDays(layout: BaseLayout, days: number): { layout: BaseLayout; events: BaseEvent[]; refund: number } {
  const next = cloneLayout(layout);
  const events: BaseEvent[] = [];
  let refund = 0;
  for (let d = 0; d < Math.max(0, Math.floor(days)); d++) {
    next.day += 1;
    for (const j of next.jobs) if (j.active) j.daysLeft -= 1;
    refund += settleDone(next, events);
  }
  return { layout: next, events, refund };
}

/** 서둘러 끝내기 (결정 118): 진행 중인 작업 하나를 지금 끝낸다. 결과는 하루 진행으로 끝난 것과 같다 */
export function finishJobNow(layout: BaseLayout, jobId: number): { layout: BaseLayout; events: BaseEvent[]; refund: number } {
  const next = cloneLayout(layout);
  const events: BaseEvent[] = [];
  const job = next.jobs.find((j) => j.id === jobId && j.active);
  if (job) job.daysLeft = 0;
  return { layout: next, events, refund: settleDone(next, events) };
}

/** 남은 날이 없는 작업을 id 순서로 반영하고 대기 작업을 시작한다 (복사본에만). 공작동 인접 환급 합계를 돌려준다 */
function settleDone(next: BaseLayout, events: BaseEvent[]): number {
  let refund = 0;
  const done = next.jobs.filter((j) => j.active && j.daysLeft <= 0).sort((a, b) => a.id - b.id);
  for (const j of done) {
    const cell = next.cells[cellIndex(j.floor, j.col)];
    if (j.kind === 'excavate') {
      cell.excavated = true;
      events.push({ kind: 'excavated', floor: j.floor, col: j.col, day: next.day });
    } else if (j.kind === 'repair') {
      // 수리 완료: 손상을 지운다. 공작동 인접 환급은 수리에 적용하지 않는다 (13-base-defense 4.2절)
      delete cell.damaged;
      if (cell.facility) events.push({ kind: 'repaired', floor: j.floor, col: j.col, facility: cell.facility, day: next.day });
    } else if (j.facility) {
      cell.facility = j.facility;
      const r = workshopRefund(next, j.paid.funds);
      refund += r;
      events.push({ kind: 'built', floor: j.floor, col: j.col, facility: j.facility, day: next.day, refund: r });
    }
  }
  const doneIds = new Set(done.map((j) => j.id));
  next.jobs = next.jobs.filter((j) => !doneIds.has(j.id));
  activateWaiting(next, events);
  return refund;
}

/** 가장 빨리 끝나는 작업까지 남은 일수 (없으면 null). 감시 진행이 멈출 시각을 잡을 때 쓴다 */
export function nextCompletionIn(layout: BaseLayout): number | null {
  const active = layout.jobs.filter((j) => j.active);
  return active.length ? Math.min(...active.map((j) => j.daysLeft)) : null;
}

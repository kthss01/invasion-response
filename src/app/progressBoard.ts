// 진행 상황판 (결정 118, 19 문서 9절): 캠페인 → 진행 중인 일·놀고 있는 자리·막 끝난 일.
// 지구본의 '예정' 목록과 진행 띠, 진행 상황 화면이 모두 여기서 만든 목록을 쓴다. 캠페인만 읽는 순수 함수다.
import { HULLS } from '../content/aircraft';
import { SHAFT_COL, facilityDef } from '../content/facilities';
import { findGene } from '../content/genes';
import { STRATEGY_REGIONS } from '../content/strategy';
import { campaignFunds, listFoundry, listResearch, nowHour, rushQuote, type CampaignState, type EnhanceJob } from '../meta';
import { buildContext } from '../meta/base';
import { ENHANCE_FACILITY } from '../meta/enhance';
import { buildOptions, quoteExcavate } from '../meta/facilities';
import { rushRepairCost } from '../meta/hangar';
import { hasFacility } from '../meta/research';
import { satelliteLaunchBlock } from '../meta/strategy/satellites';
import { canDigCell } from '../presentation/basebuild/model';
import { byFinish, type FinishedItem, type IdleItem, type ProgressItem, type ProgressRush, type ProgressRushTarget, type ProgressView } from '../presentation/progress/model';

const HOURS_PER_DAY = 24;
/** 막 끝난 일을 남겨 두는 수 [잠정] */
const FINISHED_MAX = 12;

const cellName = (floor: number, col: number): string => `지하 ${floor}층 ${col === SHAFT_COL ? '승강 통로' : `${col + 1}열`}`;
const regionName = (id: string): string => STRATEGY_REGIONS.find((r) => r.id === id)?.name ?? id;

function rushOf(c: CampaignState, target: ProgressRushTarget): { rush: ProgressRush } | object {
  if (target.kind === 'repair') {
    const craft = c.interceptors.find((i) => i.id === target.id);
    const cost = craft ? rushRepairCost(craft) : null;
    if (cost === null) return {};
    const after = (c.materials.alloy ?? 0) - cost;
    return { rush: { target, currency: 'alloy', cost, after, ok: after >= 0 } };
  }
  const q = rushQuote(c, target);
  return q ? { rush: { target, currency: 'sample', cost: q.cost, after: q.after, ok: q.ok } } : {};
}

function enhanceLabel(j: EnhanceJob): string {
  if (j.kind === 'gene') return `유전자 강화${j.gene ? ` · ${findGene(j.gene.id)?.name ?? ''}` : ''}`;
  return j.kind === 'mech' ? '기갑 개조' : '감응 시험';
}

/** 진행 중인 일을 끝나는 순서로 */
export function progressItems(c: CampaignState): ProgressItem[] {
  const out: ProgressItem[] = [];
  const frac = (days: number, left: number): number => (days > 0 ? Math.min(1, Math.max(0, 1 - left / days)) : 0);
  /** 하루는 자정에 넘어가므로 남은 날에서 오늘 흐른 시각을 뺀다 */
  const timed = (days: number): Pick<ProgressItem, 'state' | 'hoursLeft' | 'endDay'> => ({ state: 'run', hoursLeft: Math.max(0, days * HOURS_PER_DAY - c.hour), endDay: c.day + days });
  const held = (state: 'wait' | 'stop', note: string): Pick<ProgressItem, 'state' | 'hoursLeft' | 'endDay' | 'note'> => ({ state, hoursLeft: null, endDay: null, note });

  const research = listResearch(c);
  const queued = research.filter((r) => r.status === 'queued').length;
  for (const r of research) {
    if (r.status !== 'active') continue;
    out.push({
      id: `research-${r.def.id}`,
      kind: 'research',
      label: r.def.name,
      pic: { type: 'research', id: r.def.id },
      ...(r.daysLeft === null ? held('stop', '연구 인력 없음') : { ...timed(r.daysLeft), ...(queued > 0 ? { note: `대기열 ${queued}` } : {}) }),
      frac: r.required > 0 ? Math.min(1, r.progress / r.required) : 0,
      go: { tab: 'lab', researchId: r.def.id },
      ...rushOf(c, { kind: 'research', id: r.def.id }),
    });
  }
  for (const f of listFoundry(c)) {
    if (f.status !== 'active') continue;
    const left = f.daysLeft ?? f.days;
    out.push({
      id: `foundry-${f.def.id}`,
      kind: 'foundry',
      label: f.def.name,
      pic: { type: 'item', id: f.def.id },
      ...(f.paused ? held('stop', '공방 없음') : timed(left)),
      frac: frac(f.days, left),
      go: { tab: 'engineering', engTab: 'foundry' },
      ...rushOf(c, { kind: 'foundry', id: f.def.id }),
    });
  }
  for (const j of c.base.jobs) {
    const dig = j.kind === 'excavate';
    out.push({
      id: `job-${j.id}`,
      kind: dig ? 'dig' : j.kind === 'repair' ? 'repair' : 'build',
      label: dig || !j.facility ? cellName(j.floor, j.col) : facilityDef(j.facility).name,
      pic: dig || !j.facility ? { type: 'dig' } : { type: 'facility', id: j.facility },
      ...(j.active ? timed(j.daysLeft) : held('wait', '대기')),
      frac: j.active ? frac(j.days, j.daysLeft) : 0,
      go: { tab: 'hub', cell: { floor: j.floor, col: j.col } },
      ...rushOf(c, { kind: 'base', id: j.id }),
    });
  }
  for (const o of c.strategy.satelliteOrders) {
    out.push({
      id: `sat-order-${o.id}`,
      kind: 'satellite',
      label: `정찰 위성 ×${o.quantity}`,
      pic: { type: 'item', id: 'satellite' },
      ...timed(o.daysLeft),
      frac: frac(o.days, o.daysLeft),
      go: { tab: 'engineering', engTab: 'supply' },
      ...rushOf(c, { kind: 'satellite', id: o.id }),
    });
  }
  for (const r of c.strategy.regions) {
    if (r.satellite !== 'launching' || r.left || r.onlineDay === undefined) continue;
    out.push({ id: `sat-${r.id}`, kind: 'orbit', label: regionName(r.id), pic: { type: 'icon', id: 'satellite' }, ...timed(r.onlineDay - c.day), frac: null, go: { tab: 'hub', region: r.id } });
  }
  for (const o of c.interceptorOrders ?? []) {
    out.push({
      id: `icpt-order-${o.id}`,
      kind: 'interceptor',
      label: HULLS[o.hullType]?.name ?? o.hullType,
      pic: { type: 'craft', id: `hull:${o.hullType}` },
      ...timed(o.daysLeft),
      frac: frac(o.days, o.daysLeft),
      go: { tab: 'hangar' },
      ...rushOf(c, { kind: 'interceptor', id: o.id }),
    });
  }
  for (const i of c.interceptors) {
    if (i.status === 'ready') continue;
    out.push({
      id: `craft-${i.id}`,
      kind: 'craft',
      label: i.name,
      pic: { type: 'craft', id: i.id },
      ...timed(i.repairDays),
      note: i.status === 'rearming' ? '재무장' : `내구 ${Math.round(i.hull)} / ${Math.round(i.hullMax)}`,
      frac: null,
      go: { tab: 'hangar' },
      ...rushOf(c, { kind: 'repair', id: i.id }),
    });
  }
  for (const p of c.pilots) {
    if (p.status === 'ready' || p.restDays <= 0) continue;
    out.push({ id: `pilot-${p.id}`, kind: 'pilot', label: p.callsign, pic: { type: 'pilot', id: p.id }, ...timed(p.restDays), ...(p.status === 'wounded' ? { note: '부상' } : {}), frac: null, go: { tab: 'hangar' } });
  }
  for (const j of c.enhanceJobs) {
    const s = c.roster.find((x) => x.id === j.soldierId);
    if (!s) continue;
    const open = hasFacility(c, ENHANCE_FACILITY[j.kind]);
    out.push({
      id: `enhance-${j.soldierId}`,
      kind: 'enhance',
      label: s.name,
      pic: { type: 'soldier', id: s.id },
      ...(open ? { ...timed(j.daysLeft), note: enhanceLabel(j) } : held('stop', '시설 없음')),
      frac: frac(j.days, j.daysLeft),
      go: { tab: 'barracks', soldierId: s.id },
    });
  }
  if (c.recruitOrder) {
    const { days, daysLeft } = c.recruitOrder;
    out.push({
      id: 'recruit',
      kind: 'recruit',
      label: '신병 1명',
      pic: { type: 'icon', id: 'barracks' },
      ...(daysLeft > 0 ? timed(daysLeft) : held('wait', '명단에 자리가 나면 온다')),
      frac: frac(days, daysLeft),
      go: { tab: 'barracks' },
    });
  }
  for (const s of c.roster) {
    if (s.status !== 'wounded' || s.woundMissions <= 0) continue;
    out.push({ id: `wound-${s.id}`, kind: 'wound', label: s.name, pic: { type: 'soldier', id: s.id }, state: 'run', hoursLeft: null, endDay: null, missionsLeft: s.woundMissions, frac: null, go: { tab: 'barracks', soldierId: s.id } });
  }
  return out.sort(byFinish);
}

/** 놀고 있는 자리: 연구, 굴착, 빈 칸, 개량 공방, 발사하지 않은 위성 */
export function idleItems(c: CampaignState): IdleItem[] {
  const out: IdleItem[] = [];
  const { base } = c;
  const ctx = buildContext(c);
  const busy = (floor: number, col: number): boolean => base.jobs.some((j) => j.floor === floor && j.col === col);

  if (c.research.active === null) {
    const list = listResearch(c);
    const open = list.filter((r) => r.status === 'available').length;
    if (open > 0) out.push({ id: 'research', label: '연구 없음', detail: `지금 시작할 수 있는 연구 ${open}건`, action: '연구 고르기', pic: { type: 'icon', id: 'lab' }, ready: true, go: { tab: 'lab' } });
    else if (list.some((r) => r.status === 'blocked')) {
      out.push({ id: 'research', label: '연구 없음', detail: '재료가 모자라다. 작전에서 가져온다', action: '재료 보기', pic: { type: 'icon', id: 'lab' }, ready: false, go: { tab: 'lab' } });
    }
  }

  const empty = base.cells.filter((x) => x.excavated && !x.facility && !busy(x.floor, x.col));
  if (empty.length > 0) {
    const place = empty.find((x) => buildOptions(base, ctx, x.floor, x.col).some((o) => o.quote.shortages.length === 0));
    const at = place ?? empty[0];
    out.push({
      id: 'cells',
      label: '빈 건설 칸',
      detail: place ? '시설을 바로 지을 수 있다' : '지금 지을 수 있는 시설이 없다',
      action: '시설 짓기',
      pic: { type: 'icon', id: 'build' },
      ready: place !== undefined,
      ...(empty.length > 1 ? { count: empty.length } : {}),
      go: { tab: 'hub', cell: { floor: at.floor, col: at.col } },
    });
  }

  if (!base.jobs.some((j) => j.kind === 'excavate')) {
    const spots = base.cells
      .filter((x) => !x.excavated && canDigCell(base, x.floor, x.col))
      .map((x) => ({ floor: x.floor, col: x.col, funds: quoteExcavate(base, ctx, x.floor, x.col).funds }))
      .sort((a, b) => a.funds - b.funds);
    if (spots.length > 0) {
      const { floor, col, funds } = spots[0];
      const ready = ctx.funds >= funds;
      out.push({ id: 'dig', label: '굴착 없음', detail: ready ? `자금 ${funds}부터 팔 수 있다` : `자금이 모자라다 (${ctx.funds} / ${funds})`, action: '굴착하기', pic: { type: 'dig' }, ready, go: { tab: 'hub', cell: { floor, col } } });
    }
  }

  if (hasFacility(c, 'foundry') && c.foundry.active.length === 0) {
    const list = listFoundry(c);
    const open = list.filter((f) => f.status === 'available').length;
    if (open > 0 || list.some((f) => f.status === 'blocked')) {
      out.push({ id: 'foundry', label: '개량 공방', detail: open > 0 ? `시작할 수 있는 개량 ${open}건` : '자금이나 재료가 모자라다', action: '개량 고르기', pic: { type: 'facility', id: 'foundry' }, ready: open > 0, go: { tab: 'engineering', engTab: 'foundry' } });
    }
  }

  const stock = c.strategy.satelliteStock;
  if (stock > 0) {
    const region = c.strategy.regions.filter((r) => satelliteLaunchBlock(c, r.id) === null).sort((a, b) => b.panic - a.panic)[0];
    out.push({
      id: 'satellite',
      label: '창고의 위성',
      detail: region ? `${regionName(region.id)}에 올릴 수 있다` : '위성 관제소 용량이 찼다',
      action: region ? '지역 보기' : '관제소 짓기',
      pic: { type: 'item', id: 'satellite' },
      ready: region !== undefined,
      ...(stock > 1 ? { count: stock } : {}),
      go: { tab: 'hub', ...(region ? { region: region.id } : {}) },
    });
  }
  // 바로 시킬 수 있는 것부터
  return out.sort((a, b) => Number(b.ready) - Number(a.ready));
}

export function progressView(c: CampaignState, finished: readonly FinishedItem[] = []): ProgressView {
  return { day: c.day, funds: campaignFunds(c), items: progressItems(c), idle: idleItems(c), finished: finished.slice() };
}

/**
 * before 에서 after 로 가는 사이 끝난 일. 시간이 흘러 끝난 것만 센다(취소·철거는 그 사이에 할 수 없다).
 * rushed 를 주면 시간이 흐르지 않은 "서둘러 끝내기"로 보고 그 일만 센다.
 */
export function finishedBetween(before: CampaignState, after: CampaignState, rushed?: string): FinishedItem[] {
  const now = new Set(progressItems(after).map((i) => i.id));
  const hours = nowHour(after) - nowHour(before);
  return progressItems(before)
    .filter((i) => {
      if (now.has(i.id)) return false;
      if (rushed !== undefined) return i.id === rushed;
      if (i.kind === 'research') return after.research.done.includes(i.id.slice('research-'.length));
      if (i.kind === 'wound') return after.roster.some((s) => `wound-${s.id}` === i.id && s.status === 'ready');
      return i.hoursLeft !== null && i.hoursLeft <= hours;
    })
    .map((i) => ({ id: i.id, kind: i.kind, label: i.label, pic: i.pic, go: i.go, day: after.day, fresh: true }));
}

/** 서두른 일이 진행 상황에서 쓰던 ID */
export function rushItemId(t: ProgressRushTarget): string {
  const head = { base: 'job', research: 'research', foundry: 'foundry', satellite: 'sat-order', interceptor: 'icpt-order', repair: 'craft' }[t.kind];
  return `${head}-${t.id}`;
}

/** 막 끝난 일 목록에 더한다 (새것부터, 같은 일은 새것만) */
export function addFinished(list: readonly FinishedItem[], fresh: readonly FinishedItem[]): FinishedItem[] {
  if (fresh.length === 0) return list.slice();
  const ids = new Set(fresh.map((f) => f.id));
  return [...fresh, ...list.filter((f) => !ids.has(f.id))].slice(0, FINISHED_MAX);
}

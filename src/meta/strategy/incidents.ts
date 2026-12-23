// 상황 사건 규칙 (결정 74, 데이터는 src/content/incidents.ts).
// - 무작위는 캠페인 시드와 사건 번호로만 만든다. rngCounter 를 쓰지 않아 작전·접촉·대원 생성의 결과가 바뀌지 않는다.
// - 사건·후속 소식·만료는 자정이 아니라 그 시각에 일어난다. 시간을 어떻게 나눠 흘려도 결과가 같다(advanceIncidents 는 시각마다 끊어 부른다).
import { INCIDENT, INCIDENTS, findIncident, type IncidentDef, type IncidentEffect, type IncidentOption, type IncidentOutcome } from '../../content/incidents';
import { findStrategyRegion } from '../../content/strategy';
import { Rng } from '../../core/rng';
import { addKey, bagCount } from '../campaign';
import { nowHour } from '../clock';
import { mixSeed } from '../random';
import type { CampaignState, MetaResult } from '../types';
import { applyPanic } from './panic';
import { grantStaff } from './requests';
import type { IncidentLater, IncidentState, StrategyEvent } from './types';

const SALT_WHEN = 0x1ac1d;
const SALT_WHAT = 0x2ac1d;
const SALT_RESULT = 0x3ac1d;
const SALT_LATER = 0x4ac1d;

const rngFor = (c: CampaignState, salt: number, serial: number): Rng => new Rng(mixSeed(mixSeed(c.seed, salt), serial));

export function newIncidentState(): IncidentState {
  return { nextHour: 0, serial: 1, pending: null, later: [], seen: [] };
}

function gap(c: CampaignState, serial: number): number {
  const r = rngFor(c, SALT_WHEN, serial).next();
  return serial <= 1 ? INCIDENT.firstHours + Math.floor(r * INCIDENT.firstJitterHours) : INCIDENT.gapHours + Math.floor(r * INCIDENT.gapJitterHours);
}

/** 사건이 일어날 수 있는 지역 (base 면 빈 배열) */
function placesFor(c: CampaignState, def: IncidentDef): string[] {
  const min = def.place === 'afraid' ? 3 : def.place === 'uneasy' ? 2 : 0;
  return def.place === 'base' ? [] : c.strategy.regions.filter((r) => !r.left && r.panic >= min).map((r) => r.id);
}

/** 이번에 낼 사건을 고른다: 아직 나오지 않은 것 먼저, 다 나왔으면 가장 오래된 절반에서. 조건에 맞는 것이 없으면 null */
function choose(c: CampaignState, serial: number): { def: IncidentDef; regionId?: string } | null {
  const s = c.strategy.incidents;
  const open = INCIDENTS.filter((d) => c.day >= (d.minDay ?? 0) && (d.place === 'base' || placesFor(c, d).length > 0));
  const fresh = open.filter((d) => !s.seen.includes(d.id));
  const old = open.slice().sort((a, b) => s.seen.lastIndexOf(a.id) - s.seen.lastIndexOf(b.id));
  const pool = fresh.length > 0 ? fresh : old.slice(0, Math.ceil(old.length / 2));
  if (pool.length === 0) return null;
  const rng = rngFor(c, SALT_WHAT, serial);
  const def = pool[Math.floor(rng.next() * pool.length)];
  const places = placesFor(c, def);
  return places.length > 0 ? { def, regionId: places[Math.floor(rng.next() * places.length)] } : { def };
}

function roll(rng: Rng, outcomes: readonly IncidentOutcome[]): IncidentOutcome {
  let at = rng.next() * outcomes.reduce((n, o) => n + o.weight, 0);
  for (const o of outcomes) {
    at -= o.weight;
    if (at < 0) return o;
  }
  return outcomes[outcomes.length - 1];
}

/** 효과 적용 (복사본에만). 실제로 바뀐 공포를 돌려준다 */
function applyEffect(c: CampaignState, e: IncidentEffect | undefined, regionId: string | undefined, events: StrategyEvent[]): Record<string, number> {
  if (!e) return {};
  for (const k of ['sample', 'alloy', 'fragment'] as const) if (e[k]) addKey(c, k, Math.max(-bagCount(c, k), e[k]!));
  if (e.scientists) grantStaff(c, { kind: 'scientists', count: e.scientists }, 'incident', events);
  if (e.engineers) grantStaff(c, { kind: 'engineers', count: e.engineers }, 'incident', events);
  return e.panic && regionId ? applyPanic(c, { kind: 'incident', regionId, delta: e.panic }, events) : {};
}

/** 다음에 상황 사건 쪽 일이 생기는 시각 (감시 진행이 그 시각에서 끊는다). 없으면 null */
export function nextIncidentHour(c: CampaignState): number | null {
  const s = c.strategy.incidents;
  if (c.strategy.lost) return null;
  const at = [...s.later.map((l) => l.hour), s.pending ? s.pending.hour + INCIDENT.expireHours : s.nextHour > 0 ? s.nextHour : nowHour(c) + gap(c, s.serial)];
  return Math.min(...at);
}

/** 지금 시각까지 밀린 사건 일을 처리한다 (복사본에만). 시간을 흘리기 전후에 부른다 */
export function advanceIncidents(c: CampaignState): StrategyEvent[] {
  const events: StrategyEvent[] = [];
  const s = c.strategy.incidents;
  if (c.strategy.lost) return events;
  const now = nowHour(c);
  // 첫 사건 시각은 처음 시간이 흐를 때 정한다 (이 기능 이전 저장도 같은 길로 시작한다)
  if (s.nextHour <= 0) s.nextHour = now + gap(c, s.serial);
  // 1) 후속 소식
  const due = s.later.filter((l) => l.hour <= now);
  s.later = s.later.filter((l) => l.hour > now);
  for (const l of due) {
    const later = findIncident(l.incidentId)?.options.find((o) => o.id === l.optionId)?.later;
    if (!later) continue;
    const o = roll(rngFor(c, SALT_LATER, l.serial), later.outcomes);
    const panic = applyEffect(c, o.effect, l.regionId, events);
    events.push({ kind: 'incidentLater', incidentId: l.incidentId, optionId: l.optionId, ...(l.regionId ? { regionId: l.regionId } : {}), text: o.text, effect: { ...o.effect }, panic });
  }
  // 2) 답하지 않은 사건은 넘긴 것으로 본다
  if (s.pending && now >= s.pending.hour + INCIDENT.expireHours) close(c);
  // 3) 새 사건
  if (!s.pending && now >= s.nextHour) {
    const pick = choose(c, s.serial);
    if (pick) {
      s.pending = { incidentId: pick.def.id, serial: s.serial, hour: now, ...(pick.regionId ? { regionId: pick.regionId } : {}) };
      s.seen = [...s.seen, pick.def.id].slice(-INCIDENTS.length);
      events.push({ kind: 'incident', incidentId: pick.def.id, serial: s.serial, ...(pick.regionId ? { regionId: pick.regionId } : {}) });
    } else {
      s.serial += 1;
      s.nextHour = now + gap(c, s.serial);
    }
  }
  return events;
}

function close(c: CampaignState): void {
  const s = c.strategy.incidents;
  s.pending = null;
  s.serial += 1;
  s.nextHour = nowHour(c) + gap(c, s.serial);
}

/** 이 선택지를 낼 재료가 있는가 */
export function canPayIncident(c: CampaignState, o: IncidentOption): boolean {
  return Object.entries(o.cost ?? {}).every(([k, n]) => bagCount(c, k) >= (n ?? 0));
}

export interface IncidentResult {
  incidentId: string;
  optionId: string;
  regionId?: string;
  text: string;
  cost: NonNullable<IncidentOption['cost']>;
  effect: IncidentEffect;
  /** 실제로 바뀐 공포 (지역 → 변화) */
  panic: Record<string, number>;
  /** 며칠 뒤 소식이 더 온다 */
  laterDays?: number;
}

/** 기다리는 상황 사건에 답한다. 같은 캠페인·같은 사건·같은 선택이면 결과가 늘 같다 */
export function resolveIncident(campaign: CampaignState, optionId: string): MetaResult<{ result: IncidentResult }> {
  const p = campaign.strategy.incidents.pending;
  const option = p ? findIncident(p.incidentId)?.options.find((o) => o.id === optionId) : undefined;
  if (!p || !option) return { ok: false, error: 'unknown_item' };
  if (!canPayIncident(campaign, option)) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  for (const [k, n] of Object.entries(option.cost ?? {})) addKey(c, k, -(n ?? 0));
  const o = roll(rngFor(c, SALT_RESULT, p.serial), option.outcomes);
  const panic = applyEffect(c, o.effect, p.regionId, []);
  if (option.later) {
    const l: IncidentLater = { hour: nowHour(c) + option.later.days * 24, incidentId: p.incidentId, optionId, serial: p.serial, ...(p.regionId ? { regionId: p.regionId } : {}) };
    c.strategy.incidents.later.push(l);
  }
  close(c);
  const result: IncidentResult = { incidentId: p.incidentId, optionId, text: o.text, cost: { ...option.cost }, effect: { ...o.effect }, panic };
  if (p.regionId) result.regionId = p.regionId;
  if (option.later) result.laterDays = option.later.days;
  return { ok: true, campaign: c, result };
}

const num = (v: unknown, min = 0): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** 저장된 값 읽기: 없거나 틀린 부분은 빈 상태로 (이 기능 이전 저장도 읽는다). 데이터에서 사라진 사건은 버린다 */
export function parseIncidents(v: unknown): IncidentState {
  const out = newIncidentState();
  const o = obj(v);
  if (!o) return out;
  out.nextHour = num(o.nextHour) ?? 0;
  out.serial = num(o.serial, 1) ?? 1;
  if (Array.isArray(o.seen)) out.seen = o.seen.filter((x): x is string => typeof x === 'string' && findIncident(x) !== undefined);
  const region = (x: unknown): { regionId?: string } | null => (x === undefined ? {} : typeof x === 'string' && findStrategyRegion(x) ? { regionId: x } : null);
  const p = obj(o.pending);
  if (p && typeof p.incidentId === 'string' && findIncident(p.incidentId)) {
    const serial = num(p.serial, 1);
    const hour = num(p.hour);
    const r = region(p.regionId);
    if (serial !== null && hour !== null && r) out.pending = { incidentId: p.incidentId, serial, hour, ...r };
  }
  if (Array.isArray(o.later)) {
    for (const x of o.later) {
      const l = obj(x);
      if (!l || typeof l.incidentId !== 'string' || typeof l.optionId !== 'string' || !findIncident(l.incidentId)?.options.some((k) => k.id === l.optionId && k.later)) continue;
      const serial = num(l.serial, 1);
      const hour = num(l.hour);
      const r = region(l.regionId);
      if (serial !== null && hour !== null && r) out.later.push({ incidentId: l.incidentId, optionId: l.optionId, serial, hour, ...r });
    }
  }
  return out;
}

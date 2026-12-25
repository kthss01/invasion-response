// 사건 카드의 내용 만들기 (결정 74): 공포 변화의 전후 계산, 다녀온 곳과 고르지 않은 곳의 소식, 연구 완료 보고의 다음 과제, 월말 평가의 근거.
// 캠페인을 읽기만 한다. 글은 src/content/commandLines.ts, 카드 틀은 src/presentation/command/eventCard.ts.
import {
  AFTERMATH_LINES,
  CONTACT_LOST_LINES,
  EVENT_VOICES,
  GRADE_LINES,
  LEFT_BEHIND_LINES,
  MONTH_EVENT_LABELS,
  SPEAKERS,
  pickLine,
} from '../content/commandLines';
import { findIncident, type IncidentEffect, type IncidentOption } from '../content/incidents';
import { findResearch } from '../content/research';
import { findStrategyRegion } from '../content/strategy';
import { fillWord } from '../core/josa';
import { canAffordBag, canPayIncident, listResearch, previewPanic, type CampaignState, type IncidentResult, type LeftBehind, type MonthlyReport, type StrategyEvent } from '../meta';
import { unlockText } from '../presentation/base/facilityInfo';
import { clampPanic, type AlertNewsView, type AlertPickView, type AlertView, type MonthlyReportView, type PanicShiftView } from '../presentation/command/model';

const nameOf = (id: string): string => findStrategyRegion(id)?.name ?? id;
const fill = (line: string, regionId: string): string => fillWord(line, 'region', nameOf(regionId));

/** 기지 사람의 한마디. 말이 없는 종류면 undefined */
export function voiceFor(kind: string, key: string): AlertView['voice'] {
  const v = EVENT_VOICES[kind];
  return v ? { who: SPEAKERS[v.who], line: pickLine(v.lines, key), id: v.who } : undefined;
}

export function withVoice(a: AlertView, kind: string = a.type): AlertView {
  const voice = a.voice ?? voiceFor(kind, `${kind}:${a.targetId ?? a.body[0] ?? a.title}`);
  return voice ? { ...a, voice } : a;
}

interface PanicChange {
  regionId: string;
  /** 실제로 바뀐 공포 (지역 → 변화) */
  panic: Record<string, number>;
  /** 이 일이 끝난 시점 이전의 공포를 아는 경우 (월간 보고의 보고 전 값) */
  reset?: Record<string, number>;
}

/**
 * 차례로 일어난 공포 변화의 전 → 후. 지금 값에서 거꾸로 되짚는다. 걸린 지역은 변화가 없어도 맨 앞에 넣는다.
 * 목록에 없는 변화가 사이에 있으면 그만큼 어긋날 수 있어, 값은 0~5로 자른다.
 */
export function panicShifts(c: CampaignState, changes: readonly PanicChange[]): PanicShiftView[][] {
  const level = new Map(c.strategy.regions.map((r) => [r.id, r.panic]));
  const left = new Set(c.strategy.regions.filter((r) => r.left).map((r) => r.id));
  const out: PanicShiftView[][] = [];
  for (let i = changes.length - 1; i >= 0; i--) {
    const ch = changes[i];
    if (ch.reset) for (const [id, n] of Object.entries(ch.reset)) level.set(id, n);
    const ids = [...new Set([ch.regionId, ...Object.keys(ch.panic)])].filter((id) => level.has(id));
    out[i] = ids.map((id) => {
      const after = level.get(id)!;
      const before = Math.max(0, after - (ch.panic[id] ?? 0));
      level.set(id, before);
      return { regionId: id, name: nameOf(id), before: clampPanic(before), after: clampPanic(after), ...(left.has(id) ? { left: true } : {}) };
    });
  }
  return out;
}

/** 비행체를 놓쳤을 때의 공포 미리보기. 예: "놓치면 서유럽 공포 2 → 4" */
export function contactMissText(c: CampaignState, regionId: string): string {
  const now = c.strategy.regions.find((r) => r.id === regionId)?.panic ?? 0;
  const d = previewPanic(c.strategy, { kind: 'ufoMissed', regionId })[regionId] ?? 0;
  return `놓치면 ${nameOf(regionId)} 공포 ${clampPanic(now)} → ${clampPanic(now + d)}`;
}

export interface EventNews {
  /** 다녀온 곳 */
  visited: AlertNewsView[];
  /** 이 작전을 고르느라 가지 못한 곳 */
  left: AlertNewsView[];
  /** 시한을 넘겼거나 요격하지 않은 곳 */
  lost: AlertNewsView[];
}

/** 사건 목록(과 출격할 때 포기한 곳)에서 지역 소식을 만든다 */
export function eventNews(c: CampaignState, events: readonly StrategyEvent[], leftBehind: readonly LeftBehind[] = []): EventNews {
  type Item = PanicChange & { to: keyof EventNews | null; tone: AlertNewsView['tone']; text: string };
  const items: Item[] = leftBehind.map((l) => ({ regionId: l.regionId, panic: l.panic, to: 'left', tone: 'bad', text: pickLine(LEFT_BEHIND_LINES[l.origin], l.missionId) }));
  for (const e of events) {
    if (e.kind === 'missionAftermath') {
      const ok = e.outcome === 'success';
      items.push({ regionId: e.regionId, panic: e.panic, to: 'visited', tone: ok ? 'good' : 'bad', text: pickLine(AFTERMATH_LINES[e.origin][ok ? 'success' : 'failed'], e.missionId) });
    } else if (e.kind === 'missionIgnored') {
      items.push({ regionId: e.regionId, panic: e.panic ?? {}, to: 'lost', tone: 'bad', text: pickLine(LEFT_BEHIND_LINES[e.origin], e.missionId) });
    } else if (e.kind === 'contactLost') {
      items.push({ regionId: e.regionId, panic: e.panic, to: 'lost', tone: 'bad', text: pickLine(CONTACT_LOST_LINES, e.contactId) });
    } else if (e.kind === 'monthlyReport' && e.report.rows.length > 0) {
      items.push({ regionId: e.report.rows[0].regionId, panic: {}, reset: Object.fromEntries(e.report.rows.map((r) => [r.regionId, r.panicBefore])), to: null, tone: 'note', text: '' });
    }
  }
  const shifts = panicShifts(c, items);
  const out: EventNews = { visited: [], left: [], lost: [] };
  items.forEach((it, i) => {
    if (it.to) out[it.to].push({ tone: it.tone, text: fill(it.text, it.regionId), shifts: shifts[i] });
  });
  return out;
}

/** 월간 보고 사건의 순서: 평가를 먼저, 그 평가에서 떠난 지역과 패배는 그 뒤에 (메타는 이탈을 먼저 적는다) */
export function reportFirst(events: readonly StrategyEvent[]): StrategyEvent[] {
  const report = events.find((e) => e.kind === 'monthlyReport');
  if (!report || report.kind !== 'monthlyReport') return events.slice();
  const after = (e: StrategyEvent): boolean => (e.kind === 'regionLeft' && e.cause === 'panic') || e.kind === 'campaignLost';
  const out: StrategyEvent[] = [];
  const held = events.filter((e) => events.indexOf(e) < events.indexOf(report) && after(e));
  for (const e of events) {
    if (held.includes(e)) continue;
    out.push(e);
    if (e === report) out.push(...held);
  }
  return out;
}

/** 월말 평가의 근거와 연락관의 말 */
export function reportStory(r: MonthlyReport): Pick<MonthlyReportView, 'deeds' | 'comment'> {
  const deeds = Object.entries(r.events ?? {}).flatMap(([kind, count]) => {
    const m = MONTH_EVENT_LABELS[kind];
    return m ? [{ tone: m.tone, label: m.label, count }] : [];
  });
  if (r.deficit) deeds.push({ tone: 'bad', label: '유지비를 다 내지 못한 달', count: 1 });
  if (r.leftRegions.length > 0) deeds.push({ tone: 'bad', label: '협약을 떠난 지역', count: r.leftRegions.length });
  return { deeds, comment: pickLine(GRADE_LINES[r.grade], `${r.month}:${r.grade}`) };
}

// ─── 상황 사건 ───────────────────────────────────────────

const MATERIAL_NAMES = { sample: '시료', alloy: '합금', fragment: '무기 파편' } as const;
const STAFF_NAMES = { scientists: '과학자', engineers: '기술자' } as const;
const signed = (n: number): string => (n > 0 ? `+${n}` : `−${-n}`);

/** 효과를 짧은 글로. 예: "합금 +12 · 공포 −1" */
export function effectText(e: IncidentEffect | undefined, region = ''): string {
  if (!e) return '';
  const out: string[] = [];
  for (const k of ['sample', 'alloy', 'fragment'] as const) if (e[k]) out.push(`${MATERIAL_NAMES[k]} ${signed(e[k]!)}`);
  for (const k of ['scientists', 'engineers'] as const) if (e[k]) out.push(`${STAFF_NAMES[k]} ${signed(e[k]!)}`);
  if (e.panic) out.push(`${region ? `${region} ` : ''}공포 ${signed(e.panic)}`);
  return out.join(' · ');
}

/** 무게 → 합이 100인 확률(%). 1% 단위로 내리고, 남은 몫은 버린 값이 큰 것부터 나눈다 */
export function percents(weights: readonly number[]): number[] {
  const total = weights.reduce((n, w) => n + w, 0);
  const exact = weights.map((w) => (w / total) * 100);
  const out = exact.map(Math.floor);
  const rest = 100 - out.reduce((n, p) => n + p, 0);
  const order = exact.map((_, i) => i).sort((a, b) => exact[b] - out[b] - (exact[a] - out[a]) || a - b);
  for (const i of order.slice(0, rest)) out[i] += 1;
  return out;
}

/** 고르기 전에 보여 주는 대가와 기대: 비용, 있을 수 있는 결과, 후속 소식 */
export function incidentHint(o: IncidentOption, region = ''): string {
  const parts: string[] = [];
  const cost = effectText(Object.fromEntries(Object.entries(o.cost ?? {}).map(([k, n]) => [k, -(n ?? 0)])));
  if (cost) parts.push(cost);
  if (o.outcomes.length === 1) {
    const t = effectText(o.outcomes[0].effect, region);
    if (t) parts.push(t);
  } else {
    const chance = percents(o.outcomes.map((x) => x.weight));
    parts.push(o.outcomes.map((x, i) => `${chance[i]}% ${effectText(x.effect, region) || '얻는 것 없음'}`).join(' / '));
  }
  if (o.later) parts.push(`${o.later.days}일 뒤 소식`);
  return parts.length > 0 ? parts.join(' → ') : '아무 일도 일어나지 않는다';
}

/** 답을 기다리는 상황 사건의 카드 내용 */
export function incidentAlertParts(c: CampaignState): Omit<AlertView, 'id' | 'type'> | null {
  const p = c.strategy.incidents.pending;
  const def = p && findIncident(p.incidentId);
  if (!p || !def) return null;
  const region = p.regionId ? nameOf(p.regionId) : '';
  return {
    title: def.title,
    body: def.body.map((t) => fill(t, p.regionId ?? '')),
    voice: { who: SPEAKERS[def.who], line: def.line, id: def.who },
    art: def.id,
    targetId: String(p.serial),
    ...(p.regionId ? { regionId: p.regionId } : {}),
    actions: def.options.map((o) => {
      const pay = canPayIncident(c, o);
      return { id: 'chooseIncident' as const, label: o.label, targetId: o.id, hint: pay ? incidentHint(o, region) : `${incidentHint(o, region)} (재료 부족)`, ...(pay ? {} : { disabled: true, tone: 'bad' as const }) };
    }),
  };
}

function incidentNews(c: CampaignState, text: string, regionId: string | undefined, effect: IncidentEffect, panic: Record<string, number>): AlertNewsView[] {
  const good = (effect.panic ?? 0) < 0 || (effect.sample ?? 0) + (effect.alloy ?? 0) + (effect.fragment ?? 0) + (effect.scientists ?? 0) + (effect.engineers ?? 0) > 0;
  const tone = (effect.panic ?? 0) > 0 ? 'bad' : good ? 'good' : 'note';
  return [{ tone, text: fill(text, regionId ?? ''), shifts: regionId && Object.keys(panic).length > 0 ? panicShifts(c, [{ regionId, panic }])[0] : [] }];
}

/** 답한 결과 */
export function incidentResultParts(c: CampaignState, r: IncidentResult): Omit<AlertView, 'id' | 'type' | 'actions'> {
  const def = findIncident(r.incidentId);
  const gained = effectText(r.effect, r.regionId ? nameOf(r.regionId) : '');
  return {
    title: def?.title ?? '상황 보고',
    body: [`「${def?.options.find((o) => o.id === r.optionId)?.label ?? ''}」`, r.laterDays ? `${r.laterDays}일 뒤에 소식이 더 들어온다.` : ''].filter((t) => t !== ''),
    news: incidentNews(c, r.text, r.regionId, r.effect, r.panic),
    art: r.incidentId,
    ...(gained ? { tags: { title: '결과', items: gained.split(' · ') } } : {}),
    ...(r.regionId ? { regionId: r.regionId } : {}),
  };
}

/** 며칠 전 선택의 후속 소식 */
export function incidentLaterParts(c: CampaignState, e: Extract<StrategyEvent, { kind: 'incidentLater' }>): Omit<AlertView, 'id' | 'type' | 'actions'> {
  const def = findIncident(e.incidentId);
  const gained = effectText(e.effect, e.regionId ? nameOf(e.regionId) : '');
  return {
    title: `그 뒤의 소식 — ${def?.title ?? ''}`,
    body: [`며칠 전 우리는 「${def?.options.find((o) => o.id === e.optionId)?.label ?? ''}」를 골랐다.`],
    news: incidentNews(c, e.text, e.regionId, e.effect, e.panic),
    art: e.incidentId,
    ...(gained ? { tags: { title: '결과', items: gained.split(' · ') } } : {}),
    ...(e.regionId ? { regionId: e.regionId } : {}),
  };
}

/** 연구가 열어 준 것 (화면에 보일 이름) */
export function researchUnlocks(id: string): string[] {
  return [...new Set((findResearch(id)?.unlocks ?? []).map(unlockText).filter((t): t is string => t !== null))];
}

/** 연구 완료 카드에서 바로 고를 다음 과제 (진행 중인 연구가 없을 때만, 스토리 먼저 최대 3개) */
export function researchPicks(c: CampaignState): AlertPickView[] {
  if (c.research.active) return [];
  return listResearch(c)
    .filter((v) => v.status === 'available' && (v.paid || canAffordBag(c, v.def.cost)))
    .sort((a, b) => Number(b.def.kind === 'story') - Number(a.def.kind === 'story') || (a.daysLeft ?? 999) - (b.daysLeft ?? 999))
    .slice(0, 3)
    .map((v) => {
      const opens = researchUnlocks(v.def.id);
      const days = v.daysLeft === null ? '연구 인력 없음' : `${v.daysLeft}일`;
      return { actionId: 'startResearch' as const, targetId: v.def.id, label: v.def.name, note: `${v.def.kind === 'story' ? '스토리 · ' : ''}${days}${opens.length > 0 ? ` · ${opens[0]}${opens.length > 1 ? ` 외 ${opens.length - 1}` : ''}` : ''}` };
    });
}

/** 지금 진행 중인 연구 한 줄 */
export function researchStatusText(c: CampaignState): string | undefined {
  const v = c.research.active ? listResearch(c).find((x) => x.def.id === c.research.active) : undefined;
  return v ? `지금 연구: ${v.def.name}${v.daysLeft !== null ? ` · ${v.daysLeft}일 남음` : ''}` : undefined;
}

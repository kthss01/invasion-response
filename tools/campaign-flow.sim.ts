// 캠페인 흐름 측정 도구 (결정 74): 새 캠페인을 지휘소의 실제 경로(advanceCommand)로 두 달 진행하며
// 날마다 어떤 사건 카드가 뜨고, 무엇을 고르고, 화면에 나오지 않고 지나간 사건이 무엇인지 적는다.
// 실행: npm run sim:flow  (환경 변수: SEEDS=6 SEED0=1 DAYS=60 LOG=1 이면 첫 시드의 날짜별 기록, OUT=결과 파일. 시드 6개 몇 초)
// - 전투는 돌리지 않는다: 지상 작전은 모두 성공, 공중전은 시드·ID 해시로 70% 격추라고 가정한다.
// - 정책: 사건 카드는 첫 행동을 따른다. 작전은 스토리 → 추락·착륙 → 테러 → 협약 → 납치(공포가 높은 곳) → 자원·구조 순.
// 결과는 상대 비교(변경 전/후)용이고 사람의 플레이를 대신하지 않는다.
import { COMBAT_CLASSES } from '../src/content/classes';
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { advanceCommand, createCommandClock, pruneAlerts, airResultAlert, newStoryAlerts, regionName, returnAlerts } from '../src/app/commandAdapter';
import { deliver } from '../src/app/alertDesk';
import {
  activeContacts, airLaunchFor, applyAirReport, applyMissionReport, chooseMission, listResearch, newCampaign, nowHour, startResearch, buildFacility, excavateCell, quoteExcavateCell, resolveIncident,
  type CampaignState, type StrategyEvent,
} from '../src/meta';
import { chooseClass, pendingClassChoices } from '../src/meta/promotion';
import { nextStoryMission } from '../src/meta/missions';
import { findIncident } from '../src/content/incidents';
import type { AlertView } from '../src/presentation/command/model';
import type { MissionOffer, MissionReport } from '../src/squad/contract';

const SEEDS = Number(process.env.SEEDS ?? 6);
const SEED0 = Number(process.env.SEED0 ?? 1);
const DAYS = Number(process.env.DAYS ?? 60);

/** 기지로 가는 버튼이 있어도 고를 것은 없는 완료 보고 */
const DONE_CARDS: ReadonlySet<string> = new Set(['facilityDone', 'excavationDone', 'manufactureDone', 'baseReport']);

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

interface Tally {
  cards: Record<string, number>;
  /** 고를 것이 없는 카드(확인만) */
  ackOnly: number;
  /** 결정할 것이 없는 카드: 확인만 있는 카드 + 기지로 가는 버튼만 더 있는 완료 보고 */
  infoOnly: number;
  total: number;
  /** 화면에 나오지 않은 사건 */
  hidden: Record<string, number>;
  /** 시간을 멈추지 않은 소식 */
  news: Record<string, number>;
  /** 사건 카드 사이의 감시 시간(시간) */
  gaps: number[];
  missions: Record<string, number>;
  /** 사건이 하나도 없던 날 */
  quietDays: number;
  log: string[];
}

const ORDER: Record<string, number> = { crash: 1, debris: 1, landed: 1, terror: 2, council: 3, abduction: 4, supply: 5, salvage: 5, rescue: 5 };
function pickMission(c: CampaignState): MissionOffer | null {
  const panic = (m: MissionOffer): number => c.strategy.regions.find((r) => r.id === m.regionId)?.panic ?? 0;
  return c.missions.slice().sort((a, b) => (a.story ? 0 : (ORDER[a.origin ?? ''] ?? 9)) - (b.story ? 0 : (ORDER[b.origin ?? ''] ?? 9)) || panic(b) - panic(a))[0] ?? null;
}

function report(c: CampaignState, offer: MissionOffer, ids: string[]): MissionReport {
  const kinds = ['chaser', 'runner', 'brute', 'spitter'];
  return {
    missionId: offer.id, outcome: 'success',
    soldiers: ids.map((id) => ({ id, outcome: 'ok', kills: 45, damageTaken: 60, downedCount: 0, shotsFired: 400, shotsHit: 220 })),
    materialsGained: { sample: 8, alloy: 1 }, timeSec: 300,
    loot: { killsByEnemy: {}, explosiveKillsByEnemy: {}, captives: [], items: { fragment: 1, [`specimen:${kinds[hash(offer.id) % 4]}`]: 1 } },
    ...(offer.kind === 'rescue' ? { rescue: { total: 4, boarded: [0, 1, 2], lost: 0 } } : {}),
  };
}

/** 기지 일: 병과 선택, 연구 하나 진행(스토리 우선), 관문 시설 착공 */
function basePhase(c: CampaignState, say: (s: string) => void): CampaignState {
  for (const id of pendingClassChoices(c)) {
    const r = chooseClass(c, id, COMBAT_CLASSES[hash(id) % COMBAT_CLASSES.length]);
    if (r.ok) c = r.campaign;
  }
  // 상황 사건: 낼 수 있으면 첫 선택지, 아니면 넘긴다
  const p = c.strategy.incidents.pending;
  if (p) {
    for (const o of findIncident(p.incidentId)?.options ?? []) {
      const r = resolveIncident(c, o.id);
      if (!r.ok) continue;
      c = r.campaign;
      say(`상황 사건 → 「${o.label}」 ${r.result.text}`);
      break;
    }
  }
  if (!c.research.active) {
    const v = listResearch(c).filter((x) => x.status === 'available').sort((a, b) => (a.def.kind === 'story' ? 0 : 1) - (b.def.kind === 'story' ? 0 : 1))[0];
    const r = v && startResearch(c, v.def.id);
    if (r?.ok) {
      c = r.campaign;
      say(`연구 시작: ${v.def.name}`);
    }
  }
  for (const f of nextStoryMission(c)?.gate.missingFacilities ?? []) {
    if (c.base.jobs.length > 0) break;
    for (const cell of c.base.cells) {
      const r = !cell.excavated ? (quoteExcavateCell(c, cell.floor, cell.col).shortages.length === 0 ? excavateCell(c, cell.floor, cell.col) : null) : cell.facility ? null : buildFacility(c, cell.floor, cell.col, f as never);
      if (r?.ok) {
        c = r.campaign;
        say(`${cell.excavated ? f : '굴착'} 착공`);
        break;
      }
    }
  }
  return c;
}

function run(seed: number): { t: Tally; c: CampaignState } {
  let c = newCampaign(seed);
  const clock = createCommandClock();
  const t: Tally = { cards: {}, ackOnly: 0, infoOnly: 0, total: 0, hidden: {}, news: {}, gaps: [], missions: {}, quietDays: 0, log: [] };
  const busy = new Set<number>();
  const say = (s: string): void => {
    t.log.push(`${String(c.day + 1).padStart(3)}일 ${String(c.hour).padStart(2, '0')}시  ${s}`);
    busy.add(c.day);
  };
  const hide = (events: readonly StrategyEvent[], when: string): void => {
    for (const e of events) {
      t.hidden[e.kind] = (t.hidden[e.kind] ?? 0) + 1;
      say(`   (화면에 없음, ${when}) ${e.kind}${'regionId' in e ? ` ${regionName(e.regionId)}` : ''}`);
    }
  };
  const show = (alerts: readonly AlertView[]): void => {
    for (const a of alerts) {
      t.total += 1;
      t.cards[a.type] = (t.cards[a.type] ?? 0) + 1;
      if (a.actions.length <= 1) t.ackOnly += 1;
      if (a.actions.length <= 1 || DONE_CARDS.has(a.type)) t.infoOnly += 1;
      say(`[카드] ${a.title} — ${a.body.join(' / ')}${(a.news ?? []).map((n) => `\n        · ${n.text} ${n.shifts.map((x) => `${x.name} ${x.before}→${x.after}`).join(', ')}`).join('')}`);
    }
  };
  /** 새로 들어온 소식을 적고 비운다 */
  const showNews = (): void => {
    for (const n of clock.news.splice(0).reverse()) {
      t.news[n.type] = (t.news[n.type] ?? 0) + 1;
      t.log.push(`${String(Math.floor(n.hour / 24) + 1).padStart(3)}일 ${String(n.hour % 24).padStart(2, '0')}시  [소식] ${n.title} — ${n.text}`);
      busy.add(Math.floor(n.hour / 24));
    }
  };
  let last = nowHour(c);
  let guard = 0;
  while (c.day < DAYS && guard++ < 3000 && !c.strategy.lost) {
    c = basePhase(c, say);
    pruneAlerts(c, clock);
    clock.alerts = [];
    // 요격
    for (const k of activeContacts(c)) {
      const icpt = c.interceptors.find((i) => i.status === 'ready');
      const l = icpt && airLaunchFor(c, k.id, icpt.id);
      if (!icpt || !l?.ok) continue;
      const down = hash(`${seed}:${k.id}`) % 100 < 70;
      const r = applyAirReport(l.campaign, {
        contactId: k.id, interceptorId: icpt.id, outcome: down ? 'shotDown' : 'escaped', hullAfter: Math.round(icpt.hullMax * 0.6), bossHpFracAfter: down ? 0 : 0.4,
        escortKills: 6, damageTaken: Math.round(icpt.hullMax * 0.4), disruptorKill: false,
        crashSite: down ? { ufoClass: k.ufoClass, missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 } : null, timeSec: 120,
      });
      if (!r.ok) continue;
      say(`요격 → ${down ? '격추' : '이탈'}`);
      const prev = c;
      c = r.campaign;
      show([airResultAlert(clock, r.debrief), ...newStoryAlerts(clock, prev, c)]);
    }
    const offer = pickMission(c);
    const ids = c.roster.filter((s) => s.status === 'ready').slice(0, c.squadSize).map((s) => s.id);
    const ch = offer && ids.length > 0 ? chooseMission(c, offer.id, ids) : null;
    if (offer && ch?.ok) {
      say(`출격: ${offer.title} (${offer.story ? 'story' : offer.origin}) 보상 ${JSON.stringify(offer.rewards)}`);
      t.missions[offer.story ? 'story' : (offer.origin ?? '?')] = (t.missions[offer.story ? 'story' : (offer.origin ?? '?')] ?? 0) + 1;
      const r = applyMissionReport(ch.campaign, report(ch.campaign, offer, ids));
      if (!r.ok) break;
      c = r.campaign;
      // 귀환 보고 (결정 74 이전에는 이 사건들이 화면에 나오지 않았다)
      const back = returnAlerts(clock, ch.campaign, c, r.debrief, offer);
      deliver(clock, nowHour(c), back, 'front');
      showNews();
      show(clock.alerts);
      hide(ch.strategyEvents.filter((e) => e.kind === 'missionIgnored' && !back.some((a) => a.regionIds?.includes(e.regionId))), '출격 때');
      last = nowHour(c);
      continue;
    }
    // 감시 진행 (사건이 있을 때까지)
    clock.running = true;
    const adv = advanceCommand(c, clock, (DAYS - c.day) * 24);
    c = adv.campaign;
    if (clock.alerts.length > 0) t.gaps.push(nowHour(c) - last);
    last = nowHour(c);
    showNews();
    show(clock.alerts);
  }
  for (let d = 0; d < DAYS; d++) if (!busy.has(d)) t.quietDays += 1;
  return { t, c };
}

it('캠페인 흐름 측정', () => {
  const runs = Array.from({ length: SEEDS }, (_, i) => run(SEED0 + i));
  const avg = (f: (t: Tally) => number): string => (runs.reduce((a, r) => a + f(r.t), 0) / runs.length).toFixed(1);
  const table = (pick: (t: Tally) => Record<string, number>): string =>
    [...new Set(runs.flatMap((r) => Object.keys(pick(r.t))))].sort().map((k) => `| ${k} | ${avg((t) => pick(t)[k] ?? 0)} |`).join('\n');
  const gaps = runs.flatMap((r) => r.t.gaps).sort((a, b) => a - b);
  const out = [
    `# 캠페인 흐름 — 시드 ${SEED0}~${SEED0 + SEEDS - 1}, ${DAYS}일 (캠페인 평균)`,
    `- 사건 카드 ${avg((t) => t.total)}장, 그중 "확인"만 있는 카드 ${avg((t) => t.ackOnly)}장, 기지 완료 보고까지 더해 결정할 것이 없는 카드 ${avg((t) => t.infoOnly)}장`,
    `- 멈추지 않는 소식 ${avg((t) => Object.values(t.news).reduce((a, b) => a + b, 0))}건`,
    `- 아무 일도 없던 날 ${avg((t) => t.quietDays)}일 / ${DAYS}일`,
    `- 화면에 나오지 않은 사건 ${avg((t) => Object.values(t.hidden).reduce((a, b) => a + b, 0))}건`,
    `- 감시로 기다린 시간: 가운데 ${gaps[Math.floor(gaps.length / 2)]}시간, 가장 긴 것 ${gaps.at(-1)}시간`,
    `- 스토리 진행 ${runs.map((r) => r.c.storyProgress).join(' ')}, 이탈 ${runs.map((r) => r.c.strategy.regions.filter((x) => x.left).length).join(' ')}, 시료 ${runs.map((r) => r.c.materials.sample).join(' ')}`,
    '', '| 카드 종류 | 장 |', '|---|---|', table((t) => t.cards), '', '| 멈추지 않는 소식 | 건 |', '|---|---|', table((t) => t.news), '', '| 화면에 없던 사건 | 건 |', '|---|---|', table((t) => t.hidden), '', '| 출격 | 회 |', '|---|---|', table((t) => t.missions),
    ...(process.env.LOG ? ['', '```', ...runs[0].t.log, '```'] : []),
  ].join('\n');
  console.log(out);
  if (process.env.OUT) writeFileSync(process.env.OUT, out);
}, 60000);

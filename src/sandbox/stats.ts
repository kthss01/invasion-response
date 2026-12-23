// 테스트 모드 결과 요약 (결정 40). 런 상태·이벤트에서 통계만 뽑는다. 메타 반영(경험치·진급·보상)은 하지 않는다.
import { findAbility } from '../content/classes';
import { CLASS_NAMES, RANK_NAMES } from '../content/content';
import { findItem } from '../content/items';
import { findPsiAbility } from '../content/psi';
import { TACTIC_IDS, TACTICS } from '../content/survivorShift';
import { fieldLoot } from '../simulation/loot';
import { garrisonCounts } from '../simulation/garrison';
import type { GameEvent, RunState } from '../simulation/state';
import { COVERT_AGENT_RESULT } from '../content/covertMissions';
import { covertAgentStatus, type CovertObjectiveState } from '../simulation/covert';
import { isRivalPerson } from '../content/rival';
import type { RivalRun } from '../simulation/rival/cell';
import type { AirState } from '../air/state';
import { AIR_MISSILES, AIR_WEAPONS } from '../content/aircraft';
import type { AirReport } from '../squad/contract';
import { findFoundryProject } from '../content/foundry';

/** 런 동안 이벤트로만 알 수 있는 통계를 모은다 (앱이 매 프레임 이벤트를 넘긴다) */
export class SandboxEventTally {
  /** 대원 index → 능력 ID → 발동 횟수 */
  readonly abilities: Map<number, Map<string, number>> = new Map();
  /** 대원 index → 소형 장비 ID → 사용 횟수 */
  readonly items: Map<number, Map<string, number>> = new Map();
  downs = 0;
  revives = 0;
  explosions = 0;

  private bump(map: Map<number, Map<string, number>>, index: number, key: string): void {
    let m = map.get(index);
    if (!m) map.set(index, (m = new Map()));
    m.set(key, (m.get(key) ?? 0) + 1);
  }

  add(events: readonly GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'abilityTriggered':
          this.bump(this.abilities, ev.index, ev.abilityId);
          break;
        case 'itemUsed':
          this.bump(this.items, ev.index, ev.itemId);
          break;
        case 'soldierDowned':
          this.downs++;
          break;
        case 'soldierRevived':
          this.revives++;
          break;
        case 'explosion':
          this.explosions++;
          break;
      }
    }
  }
}

export interface SoldierSummary {
  name: string;
  /** 예: "돌격병 대위" */
  role: string;
  state: string;
  kills: number;
  damageTaken: number;
  downed: number;
  shotsFired: number;
  shotsHit: number;
  /** 명중률 % (쏘지 않았으면 null) */
  accuracy: number | null;
  /** 능력 이름 → 발동 횟수 (발동한 것만) */
  abilities: { name: string; count: number }[];
  items: { name: string; count: number }[];
}

export interface GroundSummary {
  kind: 'ground';
  /** 결과 한 줄 */
  outcome: string;
  tone: 'good' | 'warn' | 'bad';
  timeSec: number;
  kills: number;
  damageTaken: number;
  peakEnemies: number;
  accuracy: number | null;
  soldiers: SoldierSummary[];
  /** 적 이름(안정 ID) → 처치 수 */
  killsByEnemy: { id: string; count: number }[];
  /** 확보한 전리품 + (성공 시) 현장에 남은 전리품 */
  loot: { key: string; count: number }[];
  downs: number;
  revives: number;
  /** 뱀서 전환 (켜지 않은 런은 없음): 도달한 분대 레벨과 고른 전술 이름·단계 */
  shift?: { level: number; tactics: { name: string; rank: number }[] };
  /** 전장의 일반인 (결정 85): 빠져나간 사람과 쓰러진 사람. 켜지 않은 런은 없음 */
  bystanders?: { escaped: number; lost: number };
  /** 응답회 시험 결과 (켜지 않은 런은 없음) */
  /** 기지 방어전: 장치별 남은 내구 % */
  devices?: { name: string; left: number }[];
  /** 기지 방어전의 아군 방어조: 조별 인원과 아군이 쓰러뜨린 적의 비율 % */
  garrison?: { groups: { name: string; text: string }[]; killShare: number };
  /** 비밀 작전: 어디까지 했는가, 요원의 결과 (요원이 없는 작전이면 null) */
  covert?: { part: string; agent: string | null };
  rival?: { cells: number; arrived: number; killed: number; escaped: number; volleys: number; beacons: string | null; avgFightSec: number | null };
}

const SOLDIER_STATE: Record<string, string> = {
  active: '활동',
  downed: '쓰러짐',
  carried: '업힘',
  dead: '전사',
  extracted: '탈출',
};

function acc(fired: number, hit: number): number | null {
  return fired > 0 ? Math.round((hit / fired) * 1000) / 10 : null;
}

function outcomeLine(state: RunState): { text: string; tone: GroundSummary['tone'] } {
  const o = state.outcome;
  if (!o) return { text: '중단 — 작전 도중 실험 종료', tone: 'warn' };
  if (o.reason === 'held') return { text: '방어 성공', tone: 'good' };
  if (o.reason === 'overrun') return { text: '지휘실 함락', tone: 'bad' };
  if (o.result === 'victory') return { text: '작전 성공', tone: 'good' };
  if (o.reason === 'death') return { text: '분대 전멸', tone: 'bad' };
  if (o.reason === 'timeout') return { text: '시간 초과 — 강제 후송', tone: 'warn' };
  return { text: '철수 — 목표 전 탈출', tone: 'warn' };
}

function sortedEntries(rec: Record<string, number>): { key: string; count: number }[] {
  return Object.entries(rec)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => ({ key, count }));
}

/** 지상 런 요약. 끝나지 않은 런(중단)도 요약할 수 있다 */
export function groundSummary(state: RunState, tally: SandboxEventTally): GroundSummary {
  const line = outcomeLine(state);
  let fired = 0;
  let hit = 0;
  const soldiers: SoldierSummary[] = state.squad.map((s) => {
    fired += s.shotsFired;
    hit += s.shotsHit;
    const ab = tally.abilities.get(s.index);
    const it = tally.items.get(s.index);
    return {
      name: s.name,
      role: `${CLASS_NAMES[s.classId]} ${RANK_NAMES[s.rank]}`,
      state: SOLDIER_STATE[s.state] ?? s.state,
      kills: s.kills,
      damageTaken: s.damageTaken,
      downed: s.downedCount,
      shotsFired: s.shotsFired,
      shotsHit: s.shotsHit,
      accuracy: acc(s.shotsFired, s.shotsHit),
      abilities: ab ? [...ab].map(([id, count]) => ({ name: findAbility(id)?.name ?? findPsiAbility(id)?.name ?? id, count })) : [],
      items: it ? [...it].map(([id, count]) => ({ name: findItem(id)?.name ?? id, count })) : [],
    };
  });
  const loot: Record<string, number> = { ...state.loot.secured };
  if (state.outcome?.result === 'victory') for (const [k, n] of Object.entries(fieldLoot(state))) loot[k] = (loot[k] ?? 0) + n;
  return {
    kind: 'ground',
    outcome: line.text,
    tone: line.tone,
    timeSec: Math.round(state.time * 10) / 10,
    kills: state.kills,
    damageTaken: state.stats.damageTaken,
    peakEnemies: state.stats.peakEnemies,
    accuracy: acc(fired, hit),
    soldiers,
    killsByEnemy: sortedEntries(state.killLog.killsByEnemy).map(({ key, count }) => ({ id: key, count })),
    loot: sortedEntries(loot),
    ...(state.shift ? { shift: { level: state.shift.level, tactics: TACTIC_IDS.filter((id) => state.shift!.tactics[id] > 0).map((id) => ({ name: TACTICS[id].name, rank: state.shift!.tactics[id] })) } } : {}),
    downs: tally.downs,
    revives: tally.revives,
    ...(state.objective.kind === 'defend' ? { devices: state.objective.devices.map((d) => ({ name: d.name, left: Math.ceil((d.hp / d.maxHp) * 100) })) } : {}),
    ...(state.garrison ? { garrison: garrisonSummary(state, state.garrison.kills) } : {}),
    ...(state.objective.kind === 'covert' ? { covert: covertSummary(state, state.objective) } : {}),
    ...(state.bystanders ? { bystanders: { escaped: state.bystanders.escaped, lost: state.bystanders.lost } } : {}),
    ...(state.rival ? { rival: rivalSummary(state.rival, sumRivalKills(state.killLog.killsByEnemy)) } : {}),
  };
}

function garrisonSummary(state: RunState, kills: number): NonNullable<GroundSummary['garrison']> {
  return {
    groups: garrisonCounts(state).map((g) => ({ name: g.name, text: g.arrived ? `${g.total}명 중 활동 ${g.active} · 쓰러짐 ${g.downed} · 전사 ${g.dead}` : '도착 전' })),
    killShare: state.kills > 0 ? Math.round((kills / state.kills) * 100) : 0,
  };
}

function covertSummary(state: RunState, o: CovertObjectiveState): NonNullable<GroundSummary['covert']> {
  const part = o.mode === 'extract' ? `자료 ${o.points.filter((p) => p.done).length} / ${o.points.length}` : o.mode === 'defend' ? `장치 ${o.relays.filter((r) => !r.lost).length} / ${o.relays.length} 유지` : `${Math.min(o.stage, 5)} / 5 단계`;
  const agent = covertAgentStatus(state);
  return { part, agent: agent && COVERT_AGENT_RESULT[agent] };
}

/** 응답회 사람을 처치한 수 (신호기는 빼고) */
export function sumRivalKills(k: Readonly<Record<string, number>>): number {
  return Object.entries(k).reduce((n, [id, v]) => n + (isRivalPerson(id) ? v : 0), 0);
}

function rivalSummary(r: RivalRun, killed: number): NonNullable<GroundSummary['rival']> {
  const f = r.stats.fightSec;
  const breakable = r.beacons.filter((b) => b.enemyId >= 0); // 자료를 빼는 신호기는 끌 수 없다
  return {
    cells: r.stats.cells,
    arrived: r.stats.arrived,
    killed,
    escaped: r.stats.escaped,
    volleys: r.stats.volleys,
    beacons: breakable.length > 0 ? `${breakable.filter((b) => !b.on).length}/${breakable.length}` : null,
    avgFightSec: f.length ? Math.round((f.reduce((a, b) => a + b, 0) / f.length) * 10) / 10 : null,
  };
}

export interface AirSummary {
  kind: 'air';
  outcome: string;
  tone: 'good' | 'warn' | 'bad';
  timeSec: number;
  craft: string;
  weapon: string;
  ufo: string;
  escortKills: number;
  damageTaken: number;
  hullAfter: number;
  hullMax: number;
  bossHpLeft: number;
  shotsFired: number;
  /** 조종 파일럿 (결정 47: 런 안 레벨업이 없어져 도달 레벨 대신 표시) */
  pilot: string;
  /** 켠 개량 공방 과제 이름 (없으면 '없음') */
  foundry: string;
  disruptorKill: boolean;
  /** 부순 모선 부위 수 */
  partsDestroyed: number;
  /** 기체별 기여 (결정 56): 출격 자리 순서 */
  crew: { name: string; arms: string; survived: boolean; hull: string; escortKills: number; bossDamage: number; bossShare: number; damageTaken: number }[];
  /** 무장별 피해와 초과 피해 비율(%) */
  weapons: { name: string; escort: number; boss: number; overkill: number }[];
}

const AIR_OUTCOME: Record<AirReport['outcome'], { text: string; tone: AirSummary['tone'] }> = {
  shotDown: { text: '메인 우주선 격추', tone: 'good' },
  escaped: { text: '접촉 상실 — 비행체 이탈', tone: 'warn' },
  aborted: { text: '요격 중단 — 철수', tone: 'warn' },
  lost: { text: '요격기 격추됨', tone: 'bad' },
};

/** 공중전 요약 */
export function airSummary(state: AirState, report: AirReport): AirSummary {
  const o = AIR_OUTCOME[report.outcome];
  const crew = state.craft.slice().sort((a, b) => a.slot - b.slot);
  const bossTotal = crew.reduce((n, c) => n + c.stats.bossDamage, 0);
  return {
    kind: 'air',
    outcome: o.text,
    tone: o.tone,
    timeSec: Math.round(report.timeSec * 10) / 10,
    craft: state.launch.interceptor.name,
    weapon: `${crew[0].weapon.name}${crew[0].missile ? ` + ${crew[0].missile.name}` : ''}`,
    ufo: state.ufo.name,
    escortKills: report.escortKills,
    damageTaken: report.damageTaken,
    hullAfter: report.hullAfter,
    hullMax: state.launch.interceptor.hullMax,
    bossHpLeft: Math.round(report.bossHpFracAfter * 100),
    shotsFired: state.stats.shotsFired,
    pilot: state.pilot ? `${state.pilot.callsign} · ${state.pilot.name} (조준 ${crew[0].skills.aim} · 기동 ${crew[0].skills.maneuver} · 침착 ${crew[0].skills.composure})` : '없음',
    foundry: (state.launch.foundry ?? []).map((id) => findFoundryProject(id)?.name ?? id).join(' · ') || '없음',
    disruptorKill: report.disruptorKill,
    partsDestroyed: state.stats.partsDestroyed,
    crew: crew.map((c) => ({
      name: c.name,
      arms: `${c.weapon.name}${c.missile ? ` + ${c.missile.name}` : ''}`,
      survived: c.alive,
      hull: c.alive ? `${Math.round(c.hull)} / ${c.hullMax}` : '격추됨',
      escortKills: c.stats.escortKills,
      bossDamage: c.stats.bossDamage,
      bossShare: bossTotal > 0 ? Math.round((c.stats.bossDamage / bossTotal) * 100) : 0,
      damageTaken: c.stats.damageTaken,
    })),
    weapons: Object.entries(state.stats.byWeapon)
      .filter(([id]) => id in AIR_WEAPONS || id in AIR_MISSILES)
      .map(([id, t]) => ({
        name: (AIR_WEAPONS[id] ?? AIR_MISSILES[id]).name,
        escort: t.escort,
        boss: t.boss,
        overkill: t.escort + t.overkill > 0 ? Math.round((t.overkill / (t.escort + t.overkill)) * 100) : 0,
      })),
  };
}

// ─── 이전 판과 비교 (결정 75) ───

export interface CompareRow {
  label: string;
  now: string;
  prev: string;
  /** 이번 판 − 이전 판 (숫자 항목만) */
  delta: number | null;
  /** 늘어나면 좋은 항목(up)·줄어들면 좋은 항목(down)·판단 없음(null) */
  good: 'up' | 'down' | null;
}

function num(label: string, now: number, prev: number, good: CompareRow['good'], unit = ''): CompareRow {
  return { label, now: `${now}${unit}`, prev: `${prev}${unit}`, delta: Math.round((now - prev) * 10) / 10, good };
}

/** 같은 종류 두 결과의 주요 수치를 나란히 (종류가 다르면 결과 한 줄만) */
export function compareRows(now: GroundSummary | AirSummary, prev: GroundSummary | AirSummary): CompareRow[] {
  const rows: CompareRow[] = [{ label: '결과', now: now.outcome, prev: prev.outcome, delta: null, good: null }];
  if (now.kind === 'ground' && prev.kind === 'ground') {
    rows.push(
      num('작전 시간', now.timeSec, prev.timeSec, null, '초'),
      num('처치', now.kills, prev.kills, 'up'),
      num('받은 피해', now.damageTaken, prev.damageTaken, 'down'),
      num('쓰러짐', now.downs, prev.downs, 'down'),
      num('재기', now.revives, prev.revives, 'up'),
      num('최다 동시 적', now.peakEnemies, prev.peakEnemies, null),
    );
    if (now.accuracy !== null && prev.accuracy !== null) rows.push(num('분대 명중률', now.accuracy, prev.accuracy, 'up', '%'));
    // 뱀서 전환·일반인: 켠 판에만 있다. 한쪽만 켰으면 다른 쪽은 "—"
    if (now.shift || prev.shift) rows.push(now.shift && prev.shift ? num('분대 레벨', now.shift.level, prev.shift.level, 'up') : { label: '분대 레벨', now: now.shift ? String(now.shift.level) : '—', prev: prev.shift ? String(prev.shift.level) : '—', delta: null, good: null });
    if (now.bystanders && prev.bystanders) rows.push(num('일반인 대피', now.bystanders.escaped, prev.bystanders.escaped, 'up'), num('일반인 희생', now.bystanders.lost, prev.bystanders.lost, 'down'));
  } else if (now.kind === 'air' && prev.kind === 'air') {
    rows.push(
      num('교전 시간', now.timeSec, prev.timeSec, null, '초'),
      num('요격정 처치', now.escortKills, prev.escortKills, 'up'),
      num('받은 피해', now.damageTaken, prev.damageTaken, 'down'),
      num('모선 남은 HP', now.bossHpLeft, prev.bossHpLeft, 'down', '%'),
      num('부순 모선 부위', now.partsDestroyed, prev.partsDestroyed, 'up'),
      num('발사 수', now.shotsFired, prev.shotsFired, null),
    );
  }
  return rows;
}

// 테스트 모드 결과 요약 (결정 40). 런 상태·이벤트에서 통계만 뽑는다. 메타 반영(경험치·진급·보상)은 하지 않는다.
import { findAbility } from '../content/classes';
import { CLASS_NAMES, RANK_NAMES } from '../content/content';
import { findItem } from '../content/items';
import { fieldLoot } from '../simulation/loot';
import type { GameEvent, RunState } from '../simulation/state';
import type { AirState } from '../air/state';
import type { AirReport } from '../squad/contract';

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
      abilities: ab ? [...ab].map(([id, count]) => ({ name: findAbility(id)?.name ?? id, count })) : [],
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
    downs: tally.downs,
    revives: tally.revives,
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
  disruptorKill: boolean;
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
  return {
    kind: 'air',
    outcome: o.text,
    tone: o.tone,
    timeSec: Math.round(report.timeSec * 10) / 10,
    craft: state.launch.interceptor.name,
    weapon: state.weapon.name,
    ufo: state.ufo.name,
    escortKills: report.escortKills,
    damageTaken: report.damageTaken,
    hullAfter: report.hullAfter,
    hullMax: state.launch.interceptor.hullMax,
    bossHpLeft: Math.round(report.bossHpFracAfter * 100),
    shotsFired: state.stats.shotsFired,
    pilot: state.pilot ? `${state.pilot.callsign} · ${state.pilot.name}` : '없음',
    disruptorKill: report.disruptorKill,
  };
}

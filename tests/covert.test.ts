// 비밀 작전 (계획 12 의 4절): 자료 빼내기·지키기·본부 습격의 진행과 4.4 표의 결과, 막히지 않음, 결정성
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { validateChapter } from '../src/content/chapters';
import { COVERT, COVERT_OPERATIONS, type CovertMode } from '../src/content/covertMissions';
import { RIVAL } from '../src/content/rival';
import { defaultConfig, missionIds, rivalRunOptions } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { findPreset } from '../src/sandbox/presets';
import { findScenario } from '../src/sandbox/scenarios';
import { groundSummary, SandboxEventTally } from '../src/sandbox/stats';
import { attachSandbox } from '../src/sandbox/tools';
import { damageEnemy } from '../src/simulation/combat';
import { covertAchieved, covertAgent, covertAgentStatus, type CovertObjectiveState } from '../src/simulation/covert';
import { activeRelay } from '../src/simulation/covert/defend';
import { requestAbort } from '../src/simulation/objectives';
import { buildMissionReport } from '../src/simulation/report';
import { rivalCrowdMul } from '../src/simulation/rival/beacon';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type Enemy, type RunState, type Soldier } from '../src/simulation/state';
import { nearestTarget, objectiveMarkers } from '../src/presentation/guide/markers';
import { objectiveLine, outcomeReason } from '../src/presentation/objectiveText';

const SEC = Math.round(1 / BALANCE.run.fixedDt);

function start(mode: CovertMode, seed = 5, opts: { invincible?: boolean; quiet?: boolean } = {}): { s: RunState; o: CovertObjectiveState } {
  const c = defaultConfig();
  c.ground.mission = `covert:${mode}`;
  c.ground.seed = seed;
  const s = createRunState(seed, BALANCE, buildRunLaunch(c.ground));
  attachSandbox(s, { invincible: opts.invincible ?? true, spawnPaused: opts.quiet ?? true });
  const o = s.objective;
  if (o.kind !== 'covert') throw new Error('비밀 작전이 아니다');
  return { s, o };
}
function run(s: RunState, sec: number, done: () => boolean = () => false, each?: () => void): boolean {
  for (let i = 0; i < sec * SEC && s.phase !== 'ended'; i++) {
    s.events.length = 0;
    step(s);
    each?.();
    if (done()) return true;
  }
  return done();
}
/** 분대를 통째로 옮긴다 (숨은 요원·신호기로 바로 간다) */
function moveTo(s: RunState, x: number, y: number): void {
  const dx = x - s.player.x;
  const dy = y - s.player.y;
  s.player.x = x;
  s.player.y = y;
  for (const m of s.squad) {
    if (m.state === 'dead' || m.state === 'extracted') continue;
    m.x += dx;
    m.y += dy;
  }
}
const people = (s: RunState): Enemy[] => s.enemies.filter((e) => e.alive && e.rival);
function clear(s: RunState): void {
  for (const e of people(s)) e.alive = false;
  s.enemyShots.length = 0;
}
function join(s: RunState, o: CovertObjectiveState): Soldier {
  moveTo(s, o.hideout!.x, o.hideout!.y);
  step(s);
  return covertAgent(s, o)!;
}
/** 자료를 모두 뺀다 */
function takeAll(s: RunState, o: CovertObjectiveState): void {
  for (const p of o.points) {
    moveTo(s, p.x, p.y);
    expect(run(s, COVERT.extract.sec * 2 + 2, () => p.done, () => clear(s))).toBe(true);
  }
}
/** 수송기에 태워 끝낸다 */
function leave(s: RunState, each: () => void = () => clear(s)): void {
  expect(run(s, 40, () => s.phase === 'ended', () => {
    each();
    if (s.dropship && s.dropship.phase === 'inbound') moveTo(s, s.dropship.x, s.dropship.y);
  })).toBe(true);
}
/** 요원만 쓰러뜨린다 */
function down(s: RunState, a: Soldier): void {
  s.sandbox!.invincible = false;
  a.invuln = 0;
  damageSoldier(s, a, 99999);
  s.sandbox!.invincible = true;
  expect(a.state).toBe('downed');
}

describe('비밀 작전: 공통', () => {
  it('작전 정의가 검증을 통과하고, 테스트 모드 작전 목록에 있다', () => {
    for (const [mode, op] of Object.entries(COVERT_OPERATIONS)) {
      expect(validateChapter(op, BALANCE)).toEqual([]);
      expect(missionIds()).toContain(`covert:${mode}`);
    }
  });
  it('프리셋이 그대로 실행되고, 목표 줄이 나온다', () => {
    for (const mode of ['extract', 'defend', 'base'] as const) {
      const g = findPreset(`covert-${mode}`)!.apply(defaultConfig()).ground;
      const s = createRunState(g.seed, BALANCE, buildRunLaunch(g));
      attachSandbox(s, { invincible: true, spawnPaused: false, ...rivalRunOptions(g) });
      run(s, 5);
      expect(s.objective.kind === 'covert' && s.objective.mode).toBe(mode);
      expect(objectiveLine(s).text).toContain('목표');
      expect(rivalCrowdMul(s)).toBeCloseTo(COVERT.crowd[mode]);
    }
  });
  it('상황 카드로도 같은 작전과 응답회 설정이 시작된다', () => {
    for (const mode of ['extract', 'defend', 'base'] as const) {
      const g = findScenario(`covert-${mode}`)!.apply(defaultConfig()).ground;
      const o = createRunState(g.seed, BALANCE, buildRunLaunch(g)).objective;
      expect(o.kind === 'covert' && o.mode).toBe(mode);
    }
    const team = (id: string): unknown => {
      const g = findScenario(id)!.apply(defaultConfig()).ground;
      return [g.rival, g.rivalTeam, g.rivalBeacons];
    };
    expect(team('rival-cell')).toEqual(['0', 'agents', 0]);
    expect(team('rival-mixed')).toEqual(['40', 'mixed', 0]);
    expect(team('rival-beacons')).toEqual(['40', 'mixed', 3]);
  });
  it('같은 시드면 같은 결과가 나온다', () => {
    for (const mode of ['extract', 'defend', 'base'] as const) {
      const once = (): string => {
        const { s } = start(mode, 33, { invincible: false, quiet: false });
        run(s, 40);
        return JSON.stringify([s.kills, s.rng, s.rival, s.objective, s.squad.map((m) => [m.x, m.y, m.hp])]);
      };
      expect(once()).toBe(once());
    }
  });
});

describe('미니맵과 화살표', () => {
  const target = (s: RunState): string | undefined => nearestTarget(objectiveMarkers(s), s.player.x, s.player.y)?.kind;
  it('빼내기는 요원 → 신호기 → 후송, 지키기는 장치, 본부는 신호기부터 가리킨다', () => {
    const { s, o } = start('extract');
    expect(target(s)).toBe('agent');
    join(s, o);
    expect(target(s)).toBe('beacon');
    takeAll(s, o);
    run(s, 1, () => s.extraction !== null);
    expect(target(s)).toBe('evac');
    expect(target(start('defend').s)).toBe('node');
    const b = start('base').s;
    run(b, 0.1);
    expect(target(b)).toBe('beacon');
  });
});

describe('자료 빼내기', () => {
  it('요원은 합류하면 대형에 들어오고, 신호기에 다가가면 한 조가 온다', () => {
    const { s, o } = start('extract');
    expect(s.squad).toHaveLength(4);
    run(s, 3);
    expect(people(s)).toHaveLength(0); // 합류하기 전에는 응답회가 오지 않는다
    const a = join(s, o);
    expect(s.squad).toHaveLength(5);
    expect(a.state).toBe('active');
    moveTo(s, o.points[0].x, o.points[0].y);
    run(s, 0.1);
    expect(s.rival!.cells).toHaveLength(1);
    expect(o.alerted).toEqual([true, false]);
  });
  it('요원이 반경 안에 있어야 진행되고, 나가도 쌓인 시간은 남는다. 끝나면 8초 해킹이 걸린다', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    const p = o.points[0];
    moveTo(s, p.x, p.y);
    run(s, COVERT.extract.sec / 2, undefined, () => clear(s));
    const half = p.ticks;
    expect(half / p.need).toBeCloseTo(0.5, 1);
    a.x += 5000; // 요원만 멀리
    run(s, 0.2);
    expect(p.ticks).toBe(half);
    a.x = p.x;
    a.y = p.y;
    expect(run(s, COVERT.extract.sec, () => p.done, () => clear(s))).toBe(true);
    expect(s.rival!.hackLeft).toBeCloseTo(RIVAL.hackSec, 1);
    expect(rivalCrowdMul(s)).toBe(0);
  });
  it('업힌 요원도 절반 속도로 자료를 뺀다', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    const p = o.points[0];
    moveTo(s, p.x, p.y);
    down(s, a);
    s.squad[0].x = a.x; // 닿으면 업는다 (기존 규칙)
    s.squad[0].y = a.y;
    expect(run(s, 2, () => a.state === 'carried', () => clear(s))).toBe(true);
    const t0 = p.ticks;
    run(s, COVERT.extract.sec / 2, undefined, () => clear(s));
    expect((p.ticks - t0) / p.need).toBeCloseTo(0.25, 1);
  });
  it('90초가 지나면 들켜서 분대로 뛰어오고 한 조가 요원을 쫓는다', () => {
    const { s, o } = start('extract');
    run(s, COVERT.agent.hideSec - 1);
    expect(o.hideout).not.toBeNull();
    run(s, 1.1);
    const a = covertAgent(s, o)!;
    expect(s.rival!.cells[0].hunt).toBe(a.index);
    expect(run(s, 15, () => Math.hypot(a.x - s.player.x, a.y - s.player.y) < 60)).toBe(true);
  });

  // 계획 12 의 4.4 표
  it('걸어서 탑승 → 성공, 요원 무사. 마지막 조가 요원을 노린다', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    takeAll(s, o);
    expect(run(s, 1, () => s.dropship !== null)).toBe(true);
    let hunted = false;
    leave(s, () => {
      hunted ||= s.rival!.cells.some((c) => c.hunt === a.index);
      clear(s);
    });
    expect(hunted).toBe(true);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'covert' });
    expect(covertAgentStatus(s)).toBe('home');
    expect(outcomeReason(s, s.outcome!)).toContain('무사 귀환');
    expect(groundSummary(s, new SandboxEventTally()).covert).toEqual({ part: '자료 2 / 2', agent: '무사 귀환' });
    expect(buildMissionReport(s).soldiers).toHaveLength(5);
  });
  it('업혀서 탑승 → 성공, 요원 부상', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    takeAll(s, o);
    down(s, a);
    leave(s);
    expect(s.outcome?.result).toBe('victory');
    expect(covertAgentStatus(s)).toBe('wounded');
  });
  it('요원을 두고 이륙 → 실패, 요원 전사', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    takeAll(s, o);
    leave(s, () => {
      clear(s);
      a.x = s.player.x + 3000;
    });
    expect(s.outcome?.result).toBe('defeat');
    expect(covertAgentStatus(s)).toBe('dead');
  });
  it('목표 전에 철수, 요원 탑승 → 실패, 요원 무사', () => {
    const { s, o } = start('extract');
    join(s, o);
    requestAbort(s);
    leave(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'aborted' });
    expect(covertAgentStatus(s)).toBe('home');
  });
  it('요원이 전사하면 목표를 이룰 수 없고 철수 수송기가 온다', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    a.state = 'dead';
    run(s, 0.1);
    expect(o.failed).toBe(true);
    expect(s.dropship?.cause).toBe('abort');
    leave(s);
    expect(s.outcome?.result).toBe('defeat');
  });
  it('자료를 다 뺀 뒤 요원을 잃어도 수송기는 와서 분대는 돌아온다', () => {
    const { s, o } = start('extract');
    const a = join(s, o);
    takeAll(s, o);
    run(s, 1, () => s.dropship !== null);
    a.state = 'dead';
    leave(s);
    expect(covertAchieved(s, o)).toBe(false);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'aborted' });
    expect(s.squad.filter((m) => m.state === 'extracted')).toHaveLength(4);
  });
  it('합류하지 않고 떠나면 요원을 잃는다', () => {
    const { s } = start('extract');
    requestAbort(s);
    leave(s);
    expect(covertAgentStatus(s)).toBe('missed');
  });
});

describe('자료 지키기', () => {
  it('요원이 처음부터 함께 있고, 곁에 우리 대원이 있으면 장치를 빼앗기지 않는다', () => {
    const { s, o } = start('defend');
    for (const m of s.squad) m.itemBusy = 1e9;
    run(s, 0.1);
    expect(o.agentIndex).toBe(4);
    moveTo(s, o.relays[0].x, o.relays[0].y);
    for (const m of s.squad) m.itemBusy = 1e9;
    let near = false;
    run(s, 40, undefined, () => {
      near ||= people(s).some((e) => Math.hypot(e.x - o.relays[0].x, e.y - o.relays[0].y) <= COVERT.defend.radius);
    });
    expect(near).toBe(true); // 침투원이 실제로 다가온다
    expect(o.relays[0].ticks).toBe(0);
  });
  it('비워 두면 8초 뒤 첫 장치를 잃고 예비 장치로 옮기며, 그것까지 잃으면 실패하고 철수한다', () => {
    const { s, o } = start('defend');
    run(s, 0.1);
    for (const m of s.squad) m.itemBusy = 1e9;
    const [a, b] = o.relays;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(COVERT.defend.spareDist, 0);
    moveTo(s, a.x - 1400, a.y);
    expect(run(s, 60, () => a.lost)).toBe(true);
    expect(activeRelay(o)).toBe(b);
    expect(s.rival!.cells.every((c) => c.goal === b)).toBe(true);
    moveTo(s, b.x - 1400, b.y);
    expect(run(s, 60, () => o.failed)).toBe(true);
    expect(s.dropship?.cause).toBe('abort');
    leave(s);
    expect(s.outcome?.result).toBe('defeat');
  });
  it('세 조를 물리치면 성공한다. 요원이 전사해도 성공이다', () => {
    const { s, o } = start('defend');
    run(s, 0.1);
    moveTo(s, o.relays[0].x, o.relays[0].y);
    covertAgent(s, o)!.state = 'dead';
    let waves = 0;
    expect(run(s, 120, () => o.done, () => {
      waves = Math.max(waves, o.waves);
      if (s.rival!.cells.some((c) => c.phase === 'engage')) clear(s);
    })).toBe(true);
    expect(waves).toBe(COVERT.defend.cells);
    leave(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'covert' });
    expect(covertAgentStatus(s)).toBe('dead');
  });
  it('조가 남아 있어도 4분을 버티면 끝난다', () => {
    const { s, o } = start('defend');
    run(s, 0.1);
    for (const m of s.squad) m.itemBusy = 1e9;
    moveTo(s, o.relays[0].x, o.relays[0].y);
    expect(run(s, COVERT.defend.holdSec + 1, () => o.done)).toBe(true);
    expect(s.time).toBeGreaterThan(COVERT.defend.holdSec - 1);
    expect(s.rival!.cells.length).toBeGreaterThan(0);
  });
});

describe('본부 습격', () => {
  /** 수석 응답자까지 간다 */
  function toChief(s: RunState, o: CovertObjectiveState): Enemy {
    run(s, 0.1);
    for (const b of s.rival!.beacons) damageEnemy(s, s.enemies.find((e) => e.id === b.enemyId)!, 99999);
    run(s, 0.1);
    expect(o.stage).toBe(1);
    moveTo(s, o.room.x, o.room.y);
    run(s, 0.1);
    expect(o.stage).toBe(2);
    clear(s);
    run(s, 0.1);
    expect(o.stage).toBe(3);
    moveTo(s, o.hall.x, o.hall.y);
    run(s, 0.1);
    expect(o.stage).toBe(4);
    return s.enemies.find((e) => e.id === o.chiefId)!;
  }
  it('신호기 → 기록실 → 수신실 순서로 열리고, 정예 조와 수석 응답자가 나온다', () => {
    const { s, o } = start('base');
    const chief = toChief(s, o);
    expect(chief.role).toBe('rival_chief');
    expect(people(s).filter((e) => e.variant === 'elite')).toHaveLength(COVERT.base.guard.length);
    expect(rivalCrowdMul(s)).toBe(0); // 신호기를 모두 껐다
  });
  it('수석 응답자는 신호기를 켜면 무리를 부르고 피해를 덜 받으며, 끄면 싸운다', () => {
    const { s, o } = start('base');
    const chief = toChief(s, o);
    for (const m of s.squad) m.itemBusy = 1e9;
    chief.hp = chief.maxHp = 1e6;
    let shots = 0;
    expect(run(s, 40, () => chief.rival!.channel, () => {
      if (chief.rival!.mode === 'burst') shots++;
    })).toBe(true);
    expect(shots).toBeGreaterThan(0);
    run(s, 0.1);
    expect(rivalCrowdMul(s)).toBeCloseTo(COVERT.crowd.base * RIVAL.chief.crowdMul);
    const hp = chief.hp;
    damageEnemy(s, chief, 100);
    expect(hp - chief.hp).toBe(Math.round(100 * RIVAL.chief.channelDamageMul));
    expect(run(s, RIVAL.chief.channelSec + 1, () => !chief.rival!.channel)).toBe(true);
    run(s, 0.1);
    expect(rivalCrowdMul(s)).toBe(0);
  });
  it('수석 응답자를 쓰러뜨리면 남은 조가 물러나고 성공한다', () => {
    const { s, o } = start('base');
    const chief = toChief(s, o);
    for (let i = 0; i < 20 && chief.alive; i++) damageEnemy(s, chief, 99999);
    run(s, 0.1);
    expect(o.done).toBe(true);
    expect(people(s).every((e) => e.rival!.fleeing)).toBe(true);
    leave(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'covert' });
    expect(covertAgentStatus(s)).toBeNull();
  });
});

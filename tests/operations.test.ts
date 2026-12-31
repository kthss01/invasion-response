// 일반 작전 전용 정의 (11 문서 3.1): 데이터 검증, 출격 연결, 미션 생성
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CRASH_GOAL } from '../src/content/crashMission';
import { LANDING_GOAL } from '../src/content/landingMission';
import { validateChapter } from '../src/content/chapters';
import { MISSION_KIND_GOALS, missionGoal } from '../src/content/content';
import { DEBRIS_OPERATION } from '../src/content/debrisMission';
import { GENERAL_OPERATIONS } from '../src/content/operations';
import { newCampaign } from '../src/meta/campaign';
import { createCouncilMission } from '../src/meta/strategy/offers';
import { damageEnemy } from '../src/simulation/combat';
import { createEnemy, enemyTarget } from '../src/simulation/enemies';
import { escortGoal, pickRoute, type EscortObjectiveState } from '../src/simulation/escort';
import { Rng } from '../src/core/rng';
import { defaultSquad, missionChapter, MISSION_KIND_OF } from '../src/simulation/launch';
import { coreExposed, type DefuseObjectiveState } from '../src/simulation/defuse';
import { callDropship } from '../src/simulation/dropship';
import { objectiveAchieved } from '../src/simulation/objectives';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { placeSquad, wipe } from './helpers';
import { SUPPORTED_MISSION_KINDS, type MissionKind, type MissionOffer } from '../src/squad/contract';

function offer(kind: MissionKind): MissionOffer {
  return { id: 't', kind, title: '시험', region: '시험장', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 3 };
}
const launch = (kind: MissionKind) => createRunState(3, BALANCE, { mission: offer(kind), squad: defaultSquad(4), threat: 1 });

describe('일반 작전 정의', () => {
  it('데이터가 유효하고, 종류와 목표가 맞는다', () => {
    for (const [kind, op] of Object.entries(GENERAL_OPERATIONS)) {
      expect(validateChapter(op, BALANCE), kind).toEqual([]);
      expect(MISSION_KIND_OF[op.objective.kind]).toBe(kind);
    }
  });

  it('지원하는 종류는 모두 같은 종류의 목표로 출격한다', () => {
    expect(SUPPORTED_MISSION_KINDS).toContain('escort');
    for (const kind of SUPPORTED_MISSION_KINDS) expect(MISSION_KIND_OF[missionChapter(offer(kind)).objective.kind], kind).toBe(kind);
  });

  it('목표 한 줄: 잔해 지대는 조각을 다 모으지 않아도 된다고 말한다', () => {
    const o = DEBRIS_OPERATION.objective;
    if (o.kind !== 'recover') throw new Error('회수 목표여야 한다');
    expect(missionGoal({ kind: 'recover', origin: 'debris' })).toContain(`${o.debrisCount}개 가운데 ${o.required}개`);
    expect(DEBRIS_OPERATION.summary).toContain(`조각 ${o.debrisCount}개 중 ${o.required}개`);
    for (const kind of SUPPORTED_MISSION_KINDS) expect(missionGoal(offer(kind)), kind).toBe(MISSION_KIND_GOALS[kind]);
    expect(missionGoal({ kind: 'recover', origin: 'crash' })).toBe(CRASH_GOAL); // 19 문서 12절: 추락 현장도 자기 목표 문구를 쓴다
    expect(missionGoal({ kind: 'raid', origin: 'grounded' })).toBe(LANDING_GOAL);
  });

  it('잔해 지대와 추락 현장은 자기 회수 작전을 쓰고, 다른 회수는 그대로 챕터 2 정의를 빌린다', () => {
    expect(validateChapter(DEBRIS_OPERATION, BALANCE)).toEqual([]);
    expect(missionChapter({ ...offer('recover'), origin: 'debris', ufoClass: 'transport' })).toBe(DEBRIS_OPERATION);
    expect(missionChapter({ ...offer('recover'), origin: 'crash', ufoClass: 'transport' }).id).toBe('op-crash');
    for (const origin of ['supply', 'salvage', 'council', undefined] as const) expect(missionChapter({ ...offer('recover'), origin }).id, String(origin)).toBe('ch2-crash-site');
  });

  it('잔해 지대: 필요한 다섯 조각은 가깝고 더 줍는 네 조각은 멀다', () => {
    const o = DEBRIS_OPERATION.objective;
    if (o.kind !== 'recover' || !o.extraDist) throw new Error('먼 조각이 없다');
    for (let seed = 1; seed <= 40; seed++) {
      const s = createRunState(seed, BALANCE, { mission: { ...offer('recover'), origin: 'debris', ufoClass: 'transport', seed }, squad: defaultSquad(4), threat: 1 });
      if (s.objective.kind !== 'recover') throw new Error('회수 목표가 아니다');
      const dist = s.objective.debris.map((d) => Math.hypot(d.x, d.y));
      for (const d of dist.slice(0, s.objective.need)) expect(d).toBeLessThanOrEqual(o.debrisDistMax);
      for (const d of dist.slice(s.objective.need)) {
        expect(d).toBeGreaterThanOrEqual(o.extraDist[0]);
        expect(d).toBeLessThanOrEqual(o.extraDist[1]);
      }
    }
    const errors = (extraDist: [number, number], required = o.required) => validateChapter({ ...DEBRIS_OPERATION, objective: { ...o, extraDist, required } }, BALANCE);
    expect(errors([3000, 2000]).some((e) => e.includes('extraDist'))).toBe(true);
    expect(errors([3000, 4200], o.debrisCount).some((e) => e.includes('extraDist'))).toBe(true);
  });

  it('잔해 지대 무전: 늦게 채우면 수송기가 몇 초 뒤에 내리는지 규칙대로 말한다', () => {
    const s = createRunState(3, BALANCE, { mission: { ...offer('recover'), origin: 'debris', ufoClass: 'transport' }, squad: defaultSquad(4), threat: 1 });
    const o = s.objective;
    if (o.kind !== 'recover') throw new Error('회수 목표가 아니다');
    s.tick = o.extractionOpenTick + 60;
    o.collected = o.need;
    const wait = (callDropship(s, 'objective')!.arriveTick - s.tick) * s.balance.run.fixedDt;
    expect(DEBRIS_OPERATION.radio.map((r) => r.text).join()).toContain(`${Math.round(wait)}초가 걸린다`);
  });

  it('잔해 지대에는 승무원이 없다: 추락지의 등급 보정(지휘 개체·정예)이 걸리지 않는다', () => {
    const run = (origin: 'crash' | 'debris') => createRunState(3, BALANCE, { mission: { ...offer('recover'), origin, ufoClass: 'command' }, squad: defaultSquad(4), threat: 1 });
    expect(run('crash').balance.spawn.commanderTimes.length).toBeGreaterThan(0);
    const s = run('debris');
    expect(s.balance.spawn.commanderTimes).toEqual([]);
    expect(s.balance.spawn.eliteChance).toBe(BALANCE.spawn.eliteChance);
    expect(s.objective).toMatchObject({ kind: 'recover', need: 5, collected: 0 });
  });

  it('스토리 파괴 작전은 그대로 챕터 5 를 쓴다', () => {
    expect(missionChapter({ ...offer('destroy'), story: true, chapterId: 'ch5-backtrace' }).number).toBe(5);
  });

  it('협약 특수 임무에 파괴와 회수가 모두 나온다', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) kinds.add(createCouncilMission(newCampaign(seed))!.kind);
    expect(kinds).toContain('destroy');
    expect(kinds).toContain('recover');
  });
});

describe('거점 파괴 (일반 작전)', () => {
  it('보스와 연결체 없이 구조물 셋을 부수면 수송기가 온다', () => {
    const s = launch('destroy');
    step(s);
    if (s.objective.kind !== 'destroy') throw new Error('파괴 목표가 아님');
    expect(s.objective.structures).toHaveLength(3);
    expect(s.chapter.boss.enabled).toBe(false);
    expect(s.chapter.linkers).toBeUndefined();
    for (const e of s.objective.structures) damageEnemy(s, e, 1e9, 0);
    expect(objectiveAchieved(s)).toBe(true);
    for (let i = 0; i < 5; i++) step(s);
    expect(s.dropship).not.toBeNull();
    expect(s.boss).toBeNull();
  });
});

describe('확산 저지', () => {
  const defuse = (): { s: RunState; o: DefuseObjectiveState } => {
    const s = launch('defuse');
    s.sandbox = { ...(s.sandbox ?? {}), spawnPaused: true } as RunState['sandbox'];
    if (s.objective.kind !== 'defuse') throw new Error('확산 저지 목표가 아님');
    return { s, o: s.objective };
  };
  const ticks = (s: RunState, n: number) => {
    for (let i = 0; i < n; i++) step(s);
  };

  it('구역 안에 머문 시간만 쌓이고, 벗어나도 남는다', () => {
    const { s, o } = defuse();
    const n = o.nodes[0];
    placeSquad(s, n.x, n.y);
    ticks(s, 60);
    expect(n.ticks).toBe(60);
    placeSquad(s, n.x + 600, n.y);
    ticks(s, 30);
    expect(n.ticks).toBe(60);
    expect(n.done).toBe(false);
  });

  it('장치를 끌 때마다 시간이 늘고, 셋을 꺼야 본체를 멈출 수 있다', () => {
    const { s, o } = defuse();
    placeSquad(s, o.core.x, o.core.y);
    ticks(s, 30);
    expect(o.core.ticks).toBe(0); // 전원이 남아 있으면 본체는 그대로
    for (let i = 0; i < o.def.required; i++) {
      const before = o.leftTicks;
      o.nodes[i].ticks = o.nodes[i].need - 1;
      placeSquad(s, o.nodes[i].x, o.nodes[i].y);
      step(s);
      expect(o.nodes[i].done).toBe(true);
      expect(o.leftTicks).toBe(before + o.def.addTime * 60 - 1);
    }
    expect(coreExposed(o)).toBe(true);
    placeSquad(s, o.core.x, o.core.y);
    ticks(s, o.def.coreHoldTime * 60);
    expect(objectiveAchieved(s)).toBe(true);
    expect(s.dropship?.cause).toBe('objective');
    const left = o.leftTicks;
    ticks(s, 60);
    expect(o.leftTicks).toBe(left); // 멈춘 뒤에는 줄지 않는다
  });

  it('시간이 0 이 되면 실패하고 철수 수송기가 온다', () => {
    const { s, o } = defuse();
    o.leftTicks = 2;
    placeSquad(s, 0, 0);
    ticks(s, 2);
    expect(o.failed).toBe(true);
    expect(s.dropship?.cause).toBe('abort');
    // 실패한 뒤에는 장치를 꺼도 되돌릴 수 없다
    o.nodes[0].ticks = o.nodes[0].need - 1;
    placeSquad(s, o.nodes[0].x, o.nodes[0].y);
    step(s);
    expect(o.cut).toBe(0);
    expect(objectiveAchieved(s)).toBe(false);
  });

  it('전멸한 분대는 진행시키지 못한다', () => {
    const { s, o } = defuse();
    placeSquad(s, o.nodes[0].x, o.nodes[0].y);
    wipe(s);
    ticks(s, 5);
    expect(o.nodes[0].ticks).toBe(0);
  });

  it('같은 시드와 입력이면 같은 결과', () => {
    const run = () => {
      const s = launch('defuse');
      for (let i = 0; i < 900; i++) {
        setMoveInput(s, Math.cos(i / 90), Math.sin(i / 90));
        step(s);
      }
      return JSON.stringify([s.objective, s.enemies.map((e) => [e.x, e.y, e.hp])]);
    };
    expect(run()).toBe(run());
  });
});

describe('호송', () => {
  const escort = (): { s: RunState; o: EscortObjectiveState } => {
    const s = launch('escort');
    s.sandbox = { ...(s.sandbox ?? {}), spawnPaused: true } as RunState['sandbox'];
    if (s.objective.kind !== 'escort') throw new Error('호송 목표가 아님');
    placeSquad(s, s.objective.vehicle.x, s.objective.vehicle.y);
    return { s, o: s.objective };
  };
  const ticks = (s: RunState, n: number) => {
    for (let i = 0; i < n; i++) step(s);
  };

  it('분대가 곁에 있을 때만 나아간다', () => {
    const { s, o } = escort();
    ticks(s, 60);
    expect(o.vehicle.traveled).toBeCloseTo(o.def.speed, 5);
    placeSquad(s, o.vehicle.x - o.dirX * 600, o.vehicle.y - o.dirY * 600);
    ticks(s, 60);
    expect(o.vehicle.traveled).toBeCloseTo(o.def.speed, 5);
    expect(o.vehicle.halt).toBe('squad');
  });

  it('막힌 곳 앞에서 멈추고, 대원이 머물면 치워져 다시 간다', () => {
    const { s, o } = escort();
    const b = o.blocks[0];
    o.vehicle.traveled = b.at - 80;
    placeSquad(s, o.startX + o.dirX * (b.at - 200), o.startY + o.dirY * (b.at - 200)); // 호위 범위 안, 치우는 범위 밖
    ticks(s, 120);
    expect(o.vehicle.halt).toBe('block');
    const stopped = o.vehicle.traveled;
    expect(stopped).toBeLessThan(b.at);
    placeSquad(s, b.x, b.y);
    ticks(s, o.def.clearTime * 60 + 1);
    expect(b.done).toBe(true);
    ticks(s, 30);
    expect(o.vehicle.traveled).toBeGreaterThan(stopped);
  });

  it('도착하면 목표 달성이고, 수송기는 도착 지점으로 온다', () => {
    const { s, o } = escort();
    for (const b of o.blocks) b.done = true;
    o.vehicle.traveled = o.def.distance - 0.1;
    const goal = escortGoal(o);
    placeSquad(s, goal.x, goal.y);
    ticks(s, 2);
    expect(objectiveAchieved(s)).toBe(true);
    expect(s.dropship).toMatchObject({ cause: 'objective', x: goal.x, y: goal.y });
  });

  it('적은 더 가까운 쪽을 노리고, 차량에 닿으면 부순다. 부서지면 실패다', () => {
    const { s, o } = escort();
    const v = o.vehicle;
    placeSquad(s, v.x + o.dirX * 250, v.y + o.dirY * 250);
    const e = createEnemy(s, 'brute', v.x - o.dirX * 100, v.y - o.dirY * 100);
    const t = enemyTarget(s, e);
    expect(Math.hypot(t.x - v.x, t.y - v.y)).toBeCloseTo(o.def.radius, 5);
    const far = createEnemy(s, 'brute', v.x + o.dirX * 400, v.y + o.dirY * 400);
    expect(s.squad.some((m) => m.x === enemyTarget(s, far).x)).toBe(true);
    far.alive = false;
    e.x = v.x - o.dirX * 35;
    e.y = v.y - o.dirY * 35;
    e.hp = e.maxHp = 1e9;
    v.hp = 20;
    ticks(s, 120);
    expect(o.failed).toBe(true);
    expect(s.dropship?.cause).toBe('abort');
    expect(objectiveAchieved(s)).toBe(false);
  });

  it('적 탄은 차량에 막히고 차량이 다친다', () => {
    const { s, o } = escort();
    const v = o.vehicle;
    placeSquad(s, v.x + o.dirX * 200, v.y + o.dirY * 200);
    s.enemyShots.push({ x: v.x - o.dirX * 90, y: v.y - o.dirY * 90, vx: o.dirX * 300, vy: o.dirY * 300, radius: 5, damage: 12, travelLeft: 800, alive: true });
    s.cover = null;
    ticks(s, 40);
    expect(s.enemyShots).toHaveLength(0);
    expect(v.hp).toBe(v.maxHp - 12);
  });

  it('건물을 비켜 가는 길을 고르고, 같은 시드면 같은 길이다', () => {
    // 가운데 길은 어느 방향이든 큰 건물이 막고 있다
    const wall = [0, 1, 2, 3].map((k) => ({ kind: 'building' as const, x: Math.round(Math.cos((k * Math.PI) / 2)) * 1000, y: Math.round(Math.sin((k * Math.PI) / 2)) * 1000, w: 300, h: 300, angle: 0 }));
    const r = pickRoute(3000, new Rng(7), () => wall);
    expect(Math.hypot(r.x, r.y)).toBeGreaterThan(150);
    expect(pickRoute(3000, new Rng(7), () => wall)).toEqual(r);
  });

  it('납치 현장에는 나오지 않고 협약 특수 임무에 나온다', () => {
    const council = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const c = newCampaign(seed);
      expect(c.missions.filter((m) => m.origin === 'abduction').map((m) => m.kind)).not.toContain('escort');
      council.add(createCouncilMission(c)!.kind);
    }
    expect(council).toContain('escort');
  });
});

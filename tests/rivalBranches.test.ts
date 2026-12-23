// 응답회 2단계 (계획 12 의 3.2·3.3): 병과마다의 규칙, 큰 예고 상한, 유인 신호기
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { RIVAL, RIVAL_STATS, type RivalBranch, type RivalTeam } from '../src/content/rival';
import { defaultConfig, normalizeConfig, rivalRunOptions } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { findPreset } from '../src/sandbox/presets';
import { groundSummary, SandboxEventTally } from '../src/sandbox/stats';
import { attachSandbox } from '../src/sandbox/tools';
import { damageEnemy } from '../src/simulation/combat';
import { rivalCrowdMul, rivalSpawnPoint } from '../src/simulation/rival/beacon';
import { bigTelegraphs, rivalSlowMul, rivalSmokeSpread, shieldBlocks, snipeTarget } from '../src/simulation/rival/branches';
import { callCell } from '../src/simulation/rival/cell';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type Projectile, type RunState } from '../src/simulation/state';

const SEC = Math.round(1 / BALANCE.run.fixedDt);

interface Opts {
  team?: RivalTeam;
  beacons?: number;
  crowd?: number;
  seed?: number;
  invincible?: boolean;
}
function start(o: Opts = {}): RunState {
  const c = defaultConfig();
  c.ground.mission = 'general:recover';
  c.ground.seed = o.seed ?? 7;
  const s = createRunState(c.ground.seed, BALANCE, buildRunLaunch(c.ground));
  attachSandbox(s, { invincible: o.invincible ?? true, spawnPaused: false, rivalCrowd: o.crowd ?? 0, rivalTeam: o.team ?? 'agents', rivalBeacons: o.beacons ?? 0 });
  return s;
}
const people = (s: RunState): Enemy[] => s.enemies.filter((e) => e.alive && e.rival);
const of = (s: RunState, b: RivalBranch): Enemy => people(s).find((e) => e.rival!.branch === b)!;
function disarm(s: RunState): void {
  for (const m of s.squad) m.itemBusy = 1e9;
}
function until(s: RunState, sec: number, done: () => boolean, each?: () => void): boolean {
  for (let i = 0; i < sec * SEC; i++) {
    s.events.length = 0;
    step(s);
    each?.();
    if (done()) return true;
  }
  return false;
}
/** 정한 병과로 한 조를 부르고 교전이 시작될 때까지 돌린다 */
function engage(branches: RivalBranch[], o: Opts = {}): RunState {
  const s = start(o);
  disarm(s);
  callCell(s, { branches });
  expect(until(s, 20, () => s.rival!.cells[0]?.phase === 'engage')).toBe(true);
  return s;
}
const bullet = (dirX: number, dirY: number, damage = 20, kind: Projectile['kind'] = 'rifle'): Projectile =>
  ({ x: 0, y: 0, vx: dirX * 500, vy: dirY * 500, radius: 3, damage, kind, tier: 'conventional', owner: 0, alive: true, travelLeft: 100, pierceLeft: 0, hitIds: [], explode: null, eliteMul: 1, counted: false }) as Projectile;

describe('방패수', () => {
  it('앞쪽 120도의 총알만 막고, 저격탄과 옆·뒤의 총알은 지나간다', () => {
    const s = engage(['shield', 'agent']);
    const e = of(s, 'shield');
    e.rival!.guard = 0; // 오른쪽을 본다
    expect(shieldBlocks(s, e, bullet(-1, 0))).toBe(true);
    const at = (deg: number): boolean => shieldBlocks(s, e, bullet(-Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180), 1));
    expect([at(55), at(-55), at(65), at(-65), at(180)]).toEqual([true, true, false, false, false]);
    expect(shieldBlocks(s, e, bullet(-1, 0, 20, 'sniperRifle'))).toBe(false);
  });
  it('방패는 내구도만큼 막고 깨지며, 폭발은 방패를 넘어 들어간다', () => {
    const s = engage(['shield', 'agent']);
    const e = of(s, 'shield');
    e.rival!.guard = 0;
    const hp = e.hp;
    damageEnemy(s, e, 10, 0, true);
    expect(e.hp).toBe(hp - 10);
    s.events.length = 0;
    let n = 0;
    while (shieldBlocks(s, e, bullet(-1, 0, 50)) && n < 20) n++;
    expect(n).toBeGreaterThan(1);
    expect(e.hp).toBe(hp - 10);
    expect(s.events.some((ev) => ev.type === 'armorBroken')).toBe(true);
  });
  it('방패는 천천히 돈다: 옆으로 돌아가면 한동안 등이 보인다', () => {
    const s = engage(['shield', 'agent']);
    const e = of(s, 'shield');
    const t = s.squad[0];
    e.rival!.guard = Math.atan2(t.y - e.y, t.x - e.x) + Math.PI;
    until(s, 1, () => false);
    const face = Math.cos(e.rival!.guard - Math.atan2(s.player.y - e.y, s.player.x - e.x));
    expect(face).toBeLessThan(Math.cos(RIVAL.shield.arc / 2));
  });
});

describe('제압수', () => {
  it('방향을 고정하고 이어 쏘며, 부채꼴 안에서는 분대가 느려진다', () => {
    const s = engage(['gunner', 'agent']);
    const e = of(s, 'gunner');
    expect(until(s, 20, () => e.rival!.mode === 'burst')).toBe(true);
    const dir = [e.rival!.dirX, e.rival!.dirY, e.x, e.y];
    let shots = 0;
    let slowed = false;
    until(s, 5, () => e.rival!.mode === 'move', () => {
      shots += s.events.filter((ev) => ev.type === 'enemyShot').length;
      if (e.rival!.mode === 'burst') {
        expect([e.rival!.dirX, e.rival!.dirY, e.x, e.y]).toEqual(dir);
        slowed ||= rivalSlowMul(s) === RIVAL.suppress.slow;
      }
    });
    expect(shots).toBeGreaterThanOrEqual(RIVAL.suppress.shots);
    expect(slowed).toBe(true);
    expect(rivalSlowMul(s)).toBe(1);
  });
  it('로켓은 1.2초 동안 원으로 예고하고, 원 밖에 있으면 맞지 않는다', () => {
    const s = engage(['gunner', 'agent'], { invincible: false });
    expect(until(s, 20, () => s.hazards.length > 0)).toBe(true);
    const h = s.hazards[0];
    expect([h.radius, h.delayMax]).toEqual([RIVAL.rocket.radius, RIVAL.rocket.telegraph]);
    s.enemyShots.length = 0;
    people(s).forEach((e) => (e.alive = false));
    s.squad.forEach((m) => {
      m.x = h.x + 400;
      m.y = h.y;
    });
    s.player.x = h.x + 400;
    s.player.y = h.y;
    const hp = s.squad.map((m) => m.hp);
    expect(until(s, 2, () => s.hazards.length === 0)).toBe(true);
    expect(s.squad.map((m) => m.hp)).toEqual(hp);
  });
});

describe('관측 사수', () => {
  it('3초 넘게 멈춘 대원을 먼저 고르고, 연막 안의 대원은 고르지 않는다', () => {
    const s = engage(['marksman', 'agent']);
    const e = of(s, 'marksman');
    e.x = s.player.x + 400;
    e.y = s.player.y;
    s.squad.forEach((m, i) => (m.stillTime = i === 2 ? 5 : 0));
    expect(snipeTarget(s, e)!.index).toBe(2);
    s.squadFx.smokes.push({ x: s.squad[2].x, y: s.squad[2].y, radius: 1, left: 5 } as RunState['squadFx']['smokes'][number]);
    expect(snipeTarget(s, e)!.index).not.toBe(2);
  });
  it('1.2초 조준선 뒤 한 발을 쏘고, 곧바로 다시 쏘지 않고 자리를 옮긴다', () => {
    const s = engage(['marksman', 'medic']);
    const e = of(s, 'marksman');
    expect(until(s, 20, () => e.rival!.attack === 'snipe')).toBe(true);
    const t0 = s.tick;
    const at = [e.x, e.y];
    expect(until(s, 5, () => s.events.some((ev) => ev.type === 'enemyShot'))).toBe(true);
    expect((s.tick - t0) / SEC).toBeCloseTo(RIVAL.snipe.telegraph, 1);
    expect([e.x, e.y]).toEqual(at);
    until(s, RIVAL.snipe.relocate, () => false, () => expect(e.rival!.mode).toBe('move'));
    expect(Math.hypot(e.x - at[0], e.y - at[1])).toBeGreaterThan(100);
  });
});

describe('응급수', () => {
  it('다친 동료를 초당 8 회복하고, 맞으면 1초 동안 끊긴다', () => {
    const s = engage(['medic', 'agent', 'agent']);
    const m = of(s, 'medic');
    const a = of(s, 'agent');
    a.x = m.x + 60;
    a.y = m.y;
    a.hp = 10;
    until(s, 1, () => false);
    expect(a.hp).toBeCloseTo(10 + RIVAL.heal.rate, 0);
    expect(m.rival!.healId).toBe(a.id);
    damageEnemy(s, m, 1);
    const hp = a.hp;
    until(s, RIVAL.heal.block - 0.1, () => false);
    expect(a.hp).toBe(hp);
    until(s, 1, () => false);
    expect(a.hp).toBeGreaterThan(hp);
  });
  it('첫 동료가 쓰러지면 연막을 한 번 치고, 안의 응답회를 겨누면 총알이 더 퍼진다', () => {
    const s = engage(['medic', 'agent', 'agent', 'agent']);
    damageEnemy(s, of(s, 'agent'), 9999);
    step(s);
    expect(s.rival!.smokes).toHaveLength(1);
    const z = s.rival!.smokes[0];
    const m = of(s, 'medic');
    m.x = z.x;
    m.y = z.y;
    expect(rivalSmokeSpread(s, m)).toBe(RIVAL.smoke.spreadMul);
    m.x += z.radius + 5;
    expect(rivalSmokeSpread(s, m)).toBe(1);
    until(s, RIVAL.smoke.sec + 0.2, () => false);
    expect(s.rival!.smokes).toHaveLength(0);
  });
});

describe('조장과 조 전체', () => {
  it('조장이 쓰러지면 남은 사람이 많아도 물러난다', () => {
    const s = engage(['leader', 'agent', 'agent', 'agent', 'agent']);
    damageEnemy(s, of(s, 'leader'), 99999);
    step(s);
    expect(s.rival!.cells[0].phase).toBe('withdraw');
    expect(s.radio.log.some((m) => m.text === RIVAL.radio.leaderDown)).toBe(true);
  });
  it('두 조까지만 있고, 큰 예고는 동시에 셋을 넘지 않는다', () => {
    const s = start({ team: 'mixed' });
    disarm(s);
    callCell(s, { branches: ['leader', 'gunner', 'gunner', 'marksman', 'agent'] });
    callCell(s, { branches: ['leader', 'gunner', 'marksman', 'agent', 'agent'] });
    expect(callCell(s)).toBeNull();
    expect(people(s)).toHaveLength(10);
    let worst = 0;
    until(s, 60, () => false, () => (worst = Math.max(worst, bigTelegraphs(s))));
    expect(worst).toBeGreaterThan(1);
    expect(worst).toBeLessThanOrEqual(RIVAL.maxBigTelegraphs + 1); // 집중 사격은 상한을 보지 않고 하나로 센다
  });
  it('섞인 조도 같은 시드면 같은 결과가 나온다', () => {
    const run = (): string => {
      const s = start({ team: 'mixed', beacons: 3, crowd: 0.4, seed: 21, invincible: false });
      for (let i = 0; i < 60 * SEC; i++) {
        if (i % 90 === 0) setMoveInput(s, Math.cos(i), Math.sin(i));
        step(s);
        s.events.length = 0;
      }
      return JSON.stringify([s.kills, s.rng, s.rival, s.squad.map((m) => [m.x, m.y, m.hp]), s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);
    };
    expect(run()).toBe(run());
  });
  it('돌아온 사람이 있어도 다섯 명을 넘지 않고, 편성이 바뀌어 가며 나온다', () => {
    const s = start({ team: 'mixed' });
    disarm(s);
    const seen: string[] = [];
    until(s, 120, () => seen.length >= 3, () => {
      const c = s.rival?.cells[0];
      if (!c) return;
      if (seen.length < c.id) {
        const list = people(s);
        expect(list.length).toBeLessThanOrEqual(RIVAL.cell.maxSize);
        seen.push(list.map((e) => e.rival!.branch).join());
        s.rival!.returning = 9;
      }
      for (const e of people(s)) e.alive = false;
    });
    expect(new Set(seen).size).toBe(3);
  });
});

describe('유인 신호기', () => {
  it('켜진 만큼 무리가 오고, 부수면 그쪽이 끊기고, 다 꺼지면 무리가 없다', () => {
    const s = start({ beacons: 2, crowd: 0.4 });
    disarm(s);
    step(s);
    const [a, b] = s.rival!.beacons;
    expect(rivalCrowdMul(s)).toBeCloseTo(0.4);
    damageEnemy(s, s.enemies.find((e) => e.id === a.enemyId)!, 99999);
    step(s);
    expect([a.on, b.on]).toEqual([false, true]);
    expect(rivalCrowdMul(s)).toBeCloseTo(0.2);
    for (let i = 0; i < 20; i++) {
      const p = rivalSpawnPoint(s)!;
      const d = Math.atan2(p.y - s.player.y, p.x - s.player.x) - Math.atan2(b.y - s.player.y, b.x - s.player.x);
      expect(Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))).toBeLessThanOrEqual(RIVAL.beacon.spread + 1e-9);
    }
    damageEnemy(s, s.enemies.find((e) => e.id === b.enemyId)!, 99999);
    step(s);
    expect(rivalCrowdMul(s)).toBe(0);
    const before = s.enemies.filter((e) => !e.rival).length;
    until(s, 10, () => false);
    expect(s.enemies.filter((e) => !e.rival).length).toBeLessThanOrEqual(before);
    expect(groundSummary(s, new SandboxEventTally()).rival!.beacons).toBe('2/2');
  });
  it('해킹 동안에는 무리도 오지 않고 응답회도 쏘지 않는다', () => {
    const s = engage(['agent', 'agent', 'gunner', 'marksman'], { crowd: 0.4 });
    s.rival!.hackLeft = 8;
    s.enemyShots.length = 0;
    expect(rivalCrowdMul(s)).toBe(0);
    let shots = 0;
    until(s, 7.5, () => false, () => (shots += s.events.filter((ev) => ev.type === 'enemyShot').length));
    expect(shots).toBe(0);
    expect(until(s, 15, () => s.events.some((ev) => ev.type === 'enemyShot'))).toBe(true);
  });
});

describe('테스트 모드 설정', () => {
  it('끄면 아무것도 넘기지 않고, 모르는 값은 기본값으로 되돌린다', () => {
    expect(rivalRunOptions(defaultConfig().ground)).toEqual({});
    const g = normalizeConfig({ ground: { rival: '40', rivalTeam: '없음', rivalBeacons: 7 } }).ground;
    expect(rivalRunOptions(g)).toEqual({ rivalCrowd: 0.4, rivalTeam: 'mixed', rivalBeacons: 0 });
  });
  it('응답회 프리셋이 그대로 실행된다', () => {
    for (const id of ['rival-cell', 'rival-mixed', 'rival-beacons']) {
      const g = findPreset(id)!.apply(defaultConfig()).ground;
      const s = createRunState(g.seed, BALANCE, buildRunLaunch(g));
      attachSandbox(s, { invincible: true, spawnPaused: false, ...rivalRunOptions(g) });
      until(s, 12, () => false);
      expect(s.rival!.stats.arrived).toBeGreaterThanOrEqual(RIVAL.cell.size);
      expect(s.rival!.beacons).toHaveLength(g.rivalBeacons);
    }
  });
  it('병과 속도는 가장 빠른 응답회도 분대 기본 속도보다 느리다', () => {
    for (const b of Object.values(RIVAL_STATS)) expect(b.speed).toBeLessThan(BALANCE.squad.speed);
  });
});

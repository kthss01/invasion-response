// 응답회 1단계 (계획 12, 결정 58): 켜지 않으면 기존 런과 같음, 결정성, 교대·집중 사격, 후퇴와 복귀, 무리 비율
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { RIVAL, RIVAL_STATS } from '../src/content/rival';
import { defaultConfig, normalizeConfig, rivalCrowdFor, SANDBOX_RIVALS } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { groundSummary, SandboxEventTally } from '../src/sandbox/stats';
import { attachSandbox } from '../src/sandbox/tools';
import { damageEnemy } from '../src/simulation/combat';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';

const SEC = Math.round(1 / BALANCE.run.fixedDt);

function start(crowd: number | undefined, seed = 7, invincible = true): RunState {
  const c = defaultConfig();
  c.ground.mission = 'general:recover';
  c.ground.seed = seed;
  const launch = buildRunLaunch(c.ground);
  const s = createRunState(seed, BALANCE, launch);
  attachSandbox(s, { invincible, spawnPaused: false, ...(crowd === undefined ? {} : { rivalCrowd: crowd }) });
  return s;
}
const agents = (s: RunState): Enemy[] => s.enemies.filter((e) => e.alive && e.rival);
/** 대원이 쏘지 못하게 한다 (응답회 행동만 본다) */
function disarm(s: RunState): void {
  for (const m of s.squad) m.itemBusy = 1e9;
}
function until(s: RunState, sec: number, done: () => boolean, each?: () => void): boolean {
  for (let i = 0; i < sec * SEC; i++) {
    step(s);
    each?.();
    if (done()) return true;
    s.events.length = 0;
  }
  return false;
}
/** 비교용 요약: 위치·체력·난수까지 */
const digest = (s: RunState): string =>
  JSON.stringify([s.tick, s.kills, s.rng, s.aimRng, s.stats, s.squad.map((m) => [m.x, m.y, m.hp, m.kills]), s.enemies.map((e) => [e.id, e.kind, e.x, e.y, e.hp]), s.enemyShots.length, s.rival ?? null]);

describe('응답회: 켜지 않은 런', () => {
  it('응답회 상태가 생기지 않고 응답회도 나오지 않는다', () => {
    const s = start(undefined);
    for (let i = 0; i < 30 * SEC; i++) step(s);
    expect(s.rival).toBeUndefined();
    expect(agents(s)).toHaveLength(0);
  });
  it('설정: 기본은 끔이고, 모르는 값은 끔으로 되돌린다', () => {
    expect(defaultConfig().ground.rival).toBe('off');
    expect(normalizeConfig({ ground: { rival: '999' } }).ground.rival).toBe('off');
    expect(SANDBOX_RIVALS.map(rivalCrowdFor)).toEqual([undefined, 0, 0.4, 0.7]);
  });
});

describe('응답회: 한 조의 행동', () => {
  it('같은 시드면 같은 결과가 나온다', () => {
    const a = start(0.4, 11, false);
    const b = start(0.4, 11, false);
    for (let i = 0; i < 60 * SEC; i++) {
      if (i % 90 === 0) for (const s of [a, b]) setMoveInput(s, Math.cos(i), Math.sin(i));
      step(a);
      step(b);
    }
    expect(a.rival!.stats.cells).toBeGreaterThan(0);
    expect(digest(a)).toBe(digest(b));
  });

  it('무리 비율 0이면 응답회만 나오고, 비율이 높을수록 외계 무리가 많다', () => {
    const spawned = [0, 0.4, 0.7].map((r) => {
      const s = start(r);
      disarm(s);
      for (let i = 0; i < 30 * SEC; i++) step(s);
      expect(s.enemies.some((e) => e.ranged)).toBe(false); // 외계 무리는 기본 군중만
      return s.enemies.filter((e) => !e.rival).length;
    });
    expect(spawned[0]).toBe(0);
    expect(spawned[1]).toBeGreaterThan(0);
    expect(spawned[2]).toBeGreaterThan(spawned[1]);
  });

  it('유지 거리에서 싸우고, 일반 사격은 동시에 두 명까지, 예고 동안 멈추고 방향이 고정된다', () => {
    const s = start(0);
    disarm(s);
    expect(until(s, 20, () => s.rival?.cells[0]?.phase === 'engage')).toBe(true);
    const aiming = new Map<number, string>();
    let shots = 0;
    let far = 0;
    let n = 0;
    until(s, 25, () => false, () => {
      const list = agents(s);
      expect(list.filter((e) => e.rival!.mode === 'aim' && e.rival!.attack !== 'volley').length).toBeLessThanOrEqual(RIVAL.fire.maxShooters);
      for (const e of list) {
        const a = e.rival!;
        const key = `${e.x},${e.y},${a.dirX},${a.dirY}`;
        if (a.mode === 'aim') {
          if (aiming.has(e.id) && a.timer > 0.02) expect(key).toBe(aiming.get(e.id));
          aiming.set(e.id, key);
        } else aiming.delete(e.id);
        const d = Math.min(...s.squad.map((m) => Math.hypot(m.x - e.x, m.y - e.y)));
        n++;
        if (d < RIVAL_STATS.agent.hold - RIVAL.agent.holdBand - 30 || d > RIVAL_STATS.agent.fireRange + 30) far++;
      }
      shots += s.events.filter((ev) => ev.type === 'enemyShot').length;
    });
    expect(shots).toBeGreaterThan(10);
    expect(far / n).toBeLessThan(0.2);
  });

  it('집중 사격: 여럿이 한 대원에게 예고하고, 같은 대원을 연속으로 고르지 않는다', () => {
    const s = start(0);
    disarm(s);
    const targets: number[] = [];
    let seen = 0;
    until(s, 60, () => targets.length >= 4, () => {
      const v = agents(s).filter((e) => e.rival!.attack === 'volley');
      const n = s.rival?.stats.volleys ?? 0;
      if (n > seen) {
        seen = n;
        expect(v.length).toBeGreaterThanOrEqual(RIVAL.volley.minShooters);
        expect(v.length).toBeLessThanOrEqual(RIVAL.volley.maxShooters);
        targets.push(s.rival!.cells[0]!.lastVolleyTarget);
      }
    });
    expect(targets.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < targets.length; i++) expect(targets[i]).not.toBe(targets[i - 1]);
  });

  it('집중 사격 한 번이 신병 체력의 25%를 넘겨 깎지 않는다', () => {
    const s = start(0, 3, false);
    disarm(s);
    let worst = 0;
    let hp = s.squad.map((m) => m.hp);
    let window: number[] = [];
    until(s, 60, () => false, () => {
      if (agents(s).some((e) => e.rival!.attack === 'volley' && e.rival!.timer < 0.02)) window = s.squad.map((m) => m.hp);
      s.squad.forEach((m, i) => {
        if (window.length) worst = Math.max(worst, hp[i] - m.hp);
      });
      hp = s.squad.map((m) => m.hp);
    });
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(25);
  });

  it('절반이 쓰러지면 쏘지 않고 물러나고, 달아난 사람은 다음 조에 섞여 돌아온다', () => {
    const s = start(0);
    disarm(s);
    until(s, 20, () => s.rival?.cells[0]?.phase === 'engage');
    const kills = s.kills;
    for (const e of agents(s).slice(0, 2)) damageEnemy(s, e, 9999);
    expect(s.kills).toBe(kills + 2);
    step(s);
    expect(s.rival!.cells[0]!.phase).toBe('withdraw');
    let fired = 0;
    expect(until(s, 20, () => s.rival!.cells.length === 0, () => (fired += s.events.filter((e) => e.type === 'enemyShot').length))).toBe(true);
    expect(fired).toBe(0);
    expect(s.kills).toBe(kills + 2); // 이탈은 처치가 아니다
    expect(s.rival!.stats.escaped).toBe(2);
    expect(until(s, 20, () => s.rival!.cells.length > 0)).toBe(true);
    expect(agents(s)).toHaveLength(RIVAL.cell.maxSize);
  });

  it('분대가 멀리 달아나면 화면 밖에서 다시 따라붙는다', () => {
    const s = start(0);
    disarm(s);
    until(s, 20, () => s.rival?.cells[0]?.phase === 'engage');
    setMoveInput(s, 1, 0);
    let jumped = false;
    let last = agents(s)[0].x;
    until(s, 25, () => jumped, () => {
      const e = agents(s)[0];
      if (Math.abs(e.x - last) > 200) {
        jumped = true;
        for (const m of agents(s)) expect(Math.hypot(m.x - s.player.x, m.y - s.player.y)).toBeGreaterThan(735); // 화면 대각선 절반 밖
      }
      last = e.x;
    });
    expect(jumped).toBe(true);
  });

  it('결과 요약에 조·처치·이탈이 들어간다', () => {
    const s = start(0);
    disarm(s);
    until(s, 20, () => s.rival?.cells[0]?.phase === 'engage');
    for (const e of agents(s)) damageEnemy(s, e, 9999);
    step(s);
    step(s);
    const r = groundSummary(s, new SandboxEventTally());
    expect(r.rival).toMatchObject({ cells: 1, arrived: 4, killed: 4, escaped: 0 });
    expect(groundSummary(start(undefined), new SandboxEventTally()).rival).toBeUndefined();
  });
});

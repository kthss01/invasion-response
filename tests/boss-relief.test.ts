// 적 떼 속의 보스전 (결정 98, simulation/bossRelief.ts, docs/design/15-survivor-shift.md 8.6절)
import { describe, expect, it } from 'vitest';
import { eventNotice, objectiveLine } from '../src/presentation/objectiveText';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { SHIFT } from '../src/content/survivorShift';
import { reliefBoss, reliefTarget, reliefThins, updateBossRelief } from '../src/simulation/bossRelief';
import { createSpawn } from '../src/simulation/enemies';
import { storyLaunch } from '../src/simulation/launch';
import type { CaptureObjectiveState } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import { quietBalance, soldier } from './helpers';

const cfg = SHIFT.horde.boss;

/** 조용한 전장에 보스(첫 작전)나 지휘 개체(챕터 3)를 세운다. on 이면 무리를 늘린 뱀서 전환 런 */
function arena(chapter: number, on = true, men = 4): { s: RunState; boss: Enemy } {
  const b = quietBalance((x) => {
    x.spawn.horde.open = 0;
  });
  const squad = Array.from({ length: men }, (_, i) => soldier({ id: `t${i}` }));
  const s = createRunState(3, b, { ...storyLaunch(CHAPTERS[chapter], 3, squad, 1), survivorShift: {} });
  s.enemies.length = 0;
  s.shift!.hordeRate = on ? 3 : 1;
  for (const m of s.squad) m.hp = m.maxHp = 1e9;
  const cap = s.objective as CaptureObjectiveState;
  s.tick = chapter === 2 ? cap.spawnTick - 1 : Math.round(b.run.bossTime * 60) - 1;
  s.time = s.tick / 60;
  for (let i = 0; i < 5 && !(chapter === 2 ? cap.target : s.boss); i++) step(s);
  const boss = (chapter === 2 ? cap.target : s.boss)!;
  s.enemies = s.enemies.filter((e) => e === boss);
  boss.x = s.player.x + 200;
  boss.y = s.player.y;
  s.events.length = 0;
  return { s, boss };
}

function horde(s: RunState, x: number, y: number): Enemy {
  const e = createSpawn(s, 'chaser', x, y);
  e.horde = true;
  s.enemies.push(e);
  return e;
}
const shocks = (s: RunState) => s.events.filter((e): e is Extract<GameEvent, { type: 'hordeShock' }> => e.type === 'hordeShock').map((e) => e.cause);

describe('조준', () => {
  it('무리가 붙어 있어도 대원 절반이 보스를 겨누고, 나머지는 둘레를 지킨다', () => {
    const { s, boss } = arena(0);
    for (let i = 0; i < 6; i++) horde(s, s.player.x + Math.cos(i) * 60, s.player.y + Math.sin(i) * 60).hp = 1e9;
    for (const m of s.squad) m.targetId = -1;
    step(s);
    const aimed = s.squad.filter((m) => m.targetId === boss.id).length;
    expect(aimed).toBe(Math.ceil(s.squad.length * cfg.focusShare));
    expect(aimed).toBeLessThan(s.squad.length);
  });

  it('많은 적을 켜지 않은 런에는 걸리지 않는다', () => {
    const { s } = arena(0, false);
    expect(reliefBoss(s)).toBeNull();
    expect(s.squad.every((m) => reliefTarget(s, m) === null)).toBe(true);
    updateBossRelief(s);
    expect(s.bossRelief).toBeUndefined();
  });

  it('무력화한 지휘 개체는 더 겨누지 않는다', () => {
    const { s, boss } = arena(2);
    expect(s.squad.some((m) => reliefTarget(s, m) === boss)).toBe(true);
    boss.suppressed = true;
    expect(s.squad.every((m) => reliefTarget(s, m) === null)).toBe(true);
  });

  it('보스를 겨눈 탄은 무리를 다치게 하며 지나가 보스에 닿는다', () => {
    const hurt = (on: boolean) => {
      const { s, boss } = arena(0, on, 1);
      boss.hp = boss.maxHp = 1e6;
      const wall = [90, 120, 150].map((d) => Object.assign(horde(s, s.player.x + d, s.player.y), { hp: 1e5, maxHp: 1e5 }));
      for (let i = 0; i < 90; i++) {
        wall.forEach((e, k) => Object.assign(e, { x: s.player.x + 90 + k * 30, y: s.player.y }));
        Object.assign(boss, { x: s.player.x + 200, y: s.player.y });
        step(s);
      }
      return { boss: 1e6 - boss.hp, wall: wall.reduce((n, e) => n + 1e5 - e.hp, 0) };
    };
    const on = hurt(true);
    expect(on.boss).toBeGreaterThan(0);
    expect(on.wall).toBeGreaterThan(0);
    expect(hurt(false).boss).toBe(0);
  });
});

describe('충격파', () => {
  it('체력 단계마다 한 번씩 둘레의 무리를 밀어내고 멈춘다. 단단한 적은 그대로다', () => {
    const { s, boss } = arena(0);
    const near = horde(s, boss.x + 100, boss.y);
    const far = horde(s, boss.x + cfg.shock.radius + 200, boss.y);
    const brute = createSpawn(s, 'brute', boss.x - 100, boss.y);
    s.enemies.push(brute);
    updateBossRelief(s);
    expect(shocks(s)).toEqual([]);
    boss.hp = boss.maxHp * cfg.marks[0];
    updateBossRelief(s);
    updateBossRelief(s);
    expect(shocks(s)).toEqual(['wound']);
    expect(near.fx!.stunLeft).toBe(cfg.shock.stopSec);
    expect(far.fx?.stunLeft ?? 0).toBe(0);
    expect(brute.fx?.stunLeft ?? 0).toBe(0);
    boss.hp = boss.maxHp * cfg.marks[1];
    updateBossRelief(s);
    expect(shocks(s)).toEqual(['wound', 'wound']);
  });

  it('지휘 개체: 보호막 붕괴, 무력화, 확보 중 되풀이', () => {
    const { s, boss } = arena(2);
    updateBossRelief(s);
    boss.elite!.shield = 0;
    updateBossRelief(s);
    updateBossRelief(s);
    expect(shocks(s)).toEqual(['shield']);
    boss.suppressed = true;
    for (let i = 0; i <= cfg.hold.every * 60 * 2; i++) updateBossRelief(s);
    expect(shocks(s)).toEqual(['shield', 'suppressed', 'hold', 'hold']);
  });
});

describe('새로 오는 무리', () => {
  it('보스가 살아 있는 동안과 확보하는 동안 정한 비율만큼 걸러지고, 단단한 적은 줄지 않는다', () => {
    const { s, boss } = arena(2);
    const passed = (kind: 'chaser' | 'brute') => Array.from({ length: 200 }, () => reliefThins(s, kind)).filter((x) => !x).length;
    updateBossRelief(s);
    expect(passed('chaser')).toBeCloseTo(200 * cfg.spawnMul, -1);
    expect(passed('brute')).toBe(200);
    boss.suppressed = true;
    updateBossRelief(s);
    expect(passed('chaser')).toBeCloseTo(200 * cfg.holdSpawnMul, -1);
    (s.objective as CaptureObjectiveState).captured = true;
    updateBossRelief(s);
    expect(passed('chaser')).toBe(200);
  });
});

describe('안내 글', () => {
  it('무력화하다 처치할 걱정이 없다는 것과, 원을 벗어나도 쌓인 시간이 남는다는 것을 알린다', () => {
    const { s, boss } = arena(2);
    const o = s.objective as CaptureObjectiveState;
    expect(objectiveLine(s).text).toContain('마음껏 쏴라');
    boss.suppressed = o.suppressed = true;
    boss.x = s.player.x + 2000;
    expect(objectiveLine(s).text).toContain('쌓인 시간은 남는다');
    boss.x = s.squad[0].x;
    boss.y = s.squad[0].y;
    expect(objectiveLine(s).text).not.toContain('멈춤');
    expect(eventNotice({ type: 'hordeShock', x: 0, y: 0, radius: 1, cause: 'wound' })).toContain('밀려났다');
    expect(eventNotice({ type: 'hordeShock', x: 0, y: 0, radius: 1, cause: 'hold' })).toBeNull();
  });
});

it('같은 시드면 같은 결과다', () => {
  const run = () => {
    const s = createRunState(5, BALANCE, { ...storyLaunch(CHAPTERS[2], 5, [0, 1, 2].map((i) => soldier({ id: `t${i}`, aim: 65 })), 1), survivorShift: {} });
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    s.shift!.pendingPicks = 0;
    for (let i = 0; i < 80 * 60; i++) {
      if (s.phase === 'levelup') s.phase = 'playing';
      step(s);
      s.events.length = 0;
    }
    expect(s.bossRelief).toBeDefined();
    return JSON.stringify([s.tick, s.kills, s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);
  };
  expect(run()).toBe(run());
}, 30_000);

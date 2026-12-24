// 낮은 엄폐물 (결정 62): 적 탄만 막고, 아군 탄과 이동은 막지 않는다. 자리는 장소와 시드로 정해진다.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { CoverField, createCover } from '../src/simulation/cover';
import { createEnemy } from '../src/simulation/enemies';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import type { Solid } from '../src/terrain/scene';
import { noFire, quietRun } from './helpers';

const HZ = 60;
const field = (...list: Solid[]) => new CoverField({ obstacles: () => list });
const block = (x: number, y: number, w: number, h: number, kind: Solid['kind'] = 'barrier', angle = 0): Solid => ({ kind, x, y, w, h, angle });

function shotRun(cover: CoverField | null, x = 200, y = 0): RunState {
  const s = quietRun(noFire);
  s.squad[0].hp = s.squad[0].maxHp = 100;
  s.cover = cover;
  s.enemyShots.push({ x, y, vx: -260, vy: 0, radius: 6, damage: 7, travelLeft: 600, alive: true });
  return s;
}
function run(s: RunState): { hits: number; hp: number } {
  let hits = 0;
  for (let i = 0; i < 2 * HZ; i++) {
    step(s);
    hits += s.events.filter((e) => e.type === 'coverHit').length;
    s.events.length = 0;
  }
  return { hits, hp: s.squad[0].hp };
}

describe('낮은 엄폐물', () => {
  it('적 탄을 막고 알린다. 엄폐물이 없으면 맞는다', () => {
    const s = shotRun(field(block(100, 0, 12, 48)));
    expect(run(s)).toEqual({ hits: 1, hp: 100 });
    expect(s.stats.coverBlocked).toBe(1);
    expect(run(shotRun(null))).toEqual({ hits: 0, hp: 93 });
  });

  it('비켜 지나가는 탄은 막지 않고, 기울기를 따른다', () => {
    expect(run(shotRun(field(block(100, 40, 60, 12)))).hp).toBe(93);
    expect(run(shotRun(field(block(100, 25, 60, 12, 'log', Math.PI / 2)))).hp).toBe(100);
  });

  it('담과 건물 외곽은 막지 않는다 (결정 61: 벽은 실내 임무에만)', () => {
    expect(run(shotRun(field(block(100, 0, 12, 200, 'wall'), block(100, 0, 200, 200, 'building')))).hp).toBe(93);
  });

  it('엄폐물 안에서 쏜 탄은 빠져나올 때까지 막히지 않고, 다음 엄폐물에는 막힌다', () => {
    expect(run(shotRun(field(block(200, 0, 60, 60))))).toEqual({ hits: 0, hp: 93 });
    expect(run(shotRun(field(block(200, 0, 60, 60), block(80, 0, 12, 48))))).toEqual({ hits: 1, hp: 100 });
  });

  it('분대와 적의 이동은 엄폐물이 있어도 같다', () => {
    const at = (cover: CoverField | null) => {
      const s = quietRun(noFire);
      s.squad[0].hp = s.squad[0].maxHp = 1e9;
      s.cover = cover;
      const e = createEnemy(s, 'chaser', 500, 0);
      setMoveInput(s, 1, 0);
      for (let i = 0; i < HZ; i++) step(s);
      return [s.player.x, s.player.y, e.x, e.y];
    };
    expect(at(field(block(100, 0, 400, 400, 'vehicle')))).toEqual(at(null));
  });

  it('같은 임무·시드면 보는 순서와 상관없이 같은 자리다', () => {
    const mission = createRunState(7, BALANCE, CHAPTERS[0]).launch.mission;
    const pts: [number, number][] = [];
    for (let x = -1500; x <= 1500; x += 9) for (let y = -900; y <= 900; y += 37) pts.push([x, y]);
    const a = createCover(mission, 7);
    const b = createCover(mission, 7);
    const fwd = pts.map(([x, y]) => a.at(x, y));
    const back = pts.slice().reverse().map(([x, y]) => b.at(x, y)).reverse();
    expect(back).toEqual(fwd);
    expect(fwd.filter(Boolean).length).toBeGreaterThan(20);
    const c = createCover(mission, 8);
    expect(pts.map(([x, y]) => c.at(x, y))).not.toEqual(fwd);
  });

  it('같은 시드의 작전은 엄폐물이 있어도 같은 결과다', () => {
    const end = () => {
      const s = createRunState(5, BALANCE, CHAPTERS[1]);
      for (let i = 0; i < 100 * HZ && s.phase === 'playing'; i++) {
        setMoveInput(s, Math.cos(i / 200), Math.sin(i / 200));
        step(s);
        s.events.length = 0;
      }
      return [s.tick, s.kills, s.stats.coverBlocked, s.stats.damageTaken, s.enemies.map((e) => [e.x, e.y, e.hp])];
    };
    expect(end()).toEqual(end());
  }, 30_000); // 100초 작전을 두 번 돌린다. 컴퓨터가 바쁘면 기본 5초를 넘는다
});

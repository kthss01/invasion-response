// 실내 맵 기반 (결정 61): 맵 데이터, 벽 판정, 문, 길 찾기, 시뮬레이션 연결
import { describe, expect, it } from 'vitest';
import { INTERIORS } from '../src/content/interiors';
import { PathField } from '../src/interior/field';
import { WallGrid } from '../src/interior/grid';
import { cellCenter, InteriorBuilder, validateLayout, zoneCenter, type InteriorLayout } from '../src/interior/layout';
import { createEnemy, moveEnemies, spawnPoint } from '../src/simulation/enemies';
import { separateEnemies } from '../src/simulation/separation';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { pickLandingZone, requestAbort } from '../src/simulation/objectives';
import { updateEnemyShots, updateRangedEnemies } from '../src/simulation/ranged';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { sees, setDoor, setPathGoal, shove, updatePaths } from '../src/simulation/walls';
import { findNearestEnemyFrom } from '../src/simulation/weapons';
import { rebuildHash } from '../src/simulation/enemies';
import { CHAPTERS } from '../src/content/chapters';

/** 방 둘(각 10×9)이 문 하나로 이어진 맵. 분대는 왼쪽 방 가운데에서 시작한다 */
function twoRooms(door: { open: boolean; hp?: number } = { open: true }): InteriorLayout {
  const b = new InteriorBuilder(25, 13);
  b.room('left', 2, 2, 10, 9);
  b.room('right', 13, 2, 10, 9);
  b.door({ id: 'mid', cx: 12, cy: 4, w: 1, h: 5, ...door });
  b.spawn('far', 21, 9);
  return b.build('base', 6, 6, { cx: 3, cy: 3 });
}

function runIn(layout: InteriorLayout | undefined, size = 4, seed = 5): RunState {
  const launch = storyLaunch(CHAPTERS[0], seed, defaultSquad(size));
  const s = createRunState(seed, undefined, layout ? { ...launch, interior: layout } : launch);
  s.sandbox = { invincible: true, spawnPaused: true };
  return s;
}

describe('맵 데이터', () => {
  it('비행체 맵은 어떤 시드에서도 쓸 수 있고, 같은 시드면 같다', () => {
    const shapes = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const l = INTERIORS.ship(seed);
      expect(validateLayout(l)).toEqual([]);
      expect(INTERIORS.ship(seed)).toEqual(l);
      shapes.add(l.cells.join('\n'));
    }
    expect(shapes.size).toBeGreaterThan(5);
  });

  it('맵은 JSON 으로 옮겨도 그대로다', () => {
    const l = INTERIORS.ship(3);
    expect(JSON.parse(JSON.stringify(l))).toEqual(l);
  });

  it('잘못된 맵을 찾아낸다: 닿지 않는 방, 좁은 문, 막힌 생성 지점, 겹친 이름', () => {
    const lonely = new InteriorBuilder(20, 10);
    lonely.room('a', 1, 1, 5, 5);
    lonely.room('b', 10, 1, 5, 5);
    expect(validateLayout(lonely.build('base', 2, 2)).join()).toContain('닿을 수 없는');
    const b = new InteriorBuilder(20, 10);
    b.room('a', 1, 1, 15, 7);
    b.door({ id: 'a', cx: 16, cy: 2, w: 1, h: 3, open: true });
    b.spawn('s', 18, 8);
    const bad = validateLayout(b.build('base', 2, 2)).join();
    expect(bad).toContain('이름이 겹친다');
    expect(bad).toContain('문이 좁다');
    expect(bad).toContain('생성 지점이 막혀');
  });

  it('맵을 벗어나 파면 바로 알린다', () => {
    expect(() => new InteriorBuilder(5, 5).room('x', 3, 3, 4, 4)).toThrow('벗어난');
  });
});

describe('벽 판정', () => {
  const g = new WallGrid(twoRooms());

  it('벽은 시야를 막고 열린 문은 막지 않는다', () => {
    const l = g.layout;
    const a = cellCenter(l, 6, 6);
    expect(g.clear(a.x, a.y, cellCenter(l, 18, 6).x, a.y)).toBe(true); // 문으로 곧장
    const up = cellCenter(l, 10, 2);
    const over = cellCenter(l, 15, 2);
    expect(g.clear(up.x, up.y, over.x, over.y)).toBe(false);
  });

  it('겹친 몸을 벽 밖으로 밀어내고, 벽 속 깊이 박혀도 빼낸다', () => {
    const c = cellCenter(g.layout, 2, 6);
    const o = { x: c.x - 15, y: c.y };
    g.pushOut(o, 14);
    expect(o.x).toBeCloseTo(c.x - 6);
    const deep = cellCenter(g.layout, 0, 0);
    g.pushOut(deep, 14);
    expect(g.roomFor(deep.x, deep.y, 13.9)).toBe(true);
  });

  it('맵 밖은 막혀 있다', () => {
    expect(g.blockedAt(99999, 0)).toBe(true);
    expect(g.blocked(-1, 3)).toBe(true);
  });
});

describe('길 찾기와 문', () => {
  it('방향을 따라가면 벽을 지나지 않고 목적지에 닿는다', () => {
    for (const seed of [1, 2, 3]) {
      const g = new WallGrid(INTERIORS.ship(seed));
      const f = new PathField(g);
      f.update(0, 0);
      const o = zoneCenter(g.layout, 'lab');
      const dir = { x: 0, y: 0 };
      let n = 0;
      while (Math.hypot(o.x, o.y) > 60 && n++ < 2000) {
        expect(f.direction(o.x, o.y, dir)).toBe(true);
        o.x += dir.x * 5;
        o.y += dir.y * 5;
        expect(g.blockedAt(o.x, o.y)).toBe(false);
      }
      expect(n).toBeLessThan(1000);
    }
  });

  it('잠긴 문 너머는 닿을 수 없고, 열면 닿는다. 목적지와 문이 그대로면 다시 계산하지 않는다', () => {
    const g = new WallGrid(INTERIORS.ship(1));
    const f = new PathField(g);
    const bridge = zoneCenter(g.layout, 'bridge');
    f.update(0, 0);
    f.update(5, 5);
    expect(f.builds).toBe(1);
    expect(f.lengthFrom(bridge.x, bridge.y)).toBe(Infinity);
    expect(g.setDoor('bulkhead', true)).toBe(true);
    expect(g.setDoor('bulkhead', true)).toBe(false);
    f.update(0, 0);
    expect(f.builds).toBe(2);
    expect(f.lengthFrom(bridge.x, bridge.y)).toBeLessThan(5000);
  });

  it('부술 수 있는 닫힌 문은 두드리면 부서지고, 부서진 문은 다시 닫히지 않는다', () => {
    const g = new WallGrid(twoRooms({ open: false, hp: 30 }));
    expect(g.damageDoor(0, 20)).toBe(false);
    expect(g.damageDoor(0, 20)).toBe(true);
    expect(g.doors[0].state).toBe('broken');
    expect(g.setDoor('mid', false)).toBe(false);
    expect(g.damageDoor(0, 20)).toBe(false);
  });
});

describe('시뮬레이션 연결', () => {
  it('벽이 없는 작전에는 벽 상태가 없다', () => {
    const s = runIn(undefined);
    expect(s.walls).toBeNull();
    expect(sees(s, { x: 0, y: 0 }, { x: 9999, y: 0 })).toBe(true);
  });

  it('분대는 벽을 지나지 못하고, 6명 대형이 문을 지나 옆방으로 모두 들어간다', () => {
    const s = runIn(twoRooms(), 6);
    setMoveInput(s, -1, 0);
    for (let i = 0; i < 180; i++) step(s);
    expect(s.walls!.grid.roomFor(s.player.x, s.player.y, 5)).toBe(true);
    setMoveInput(s, 1, 0);
    for (let i = 0; i < 400; i++) step(s);
    const doorX = cellCenter(s.walls!.layout, 12, 6).x;
    for (const p of s.squad) {
      expect(p.x).toBeGreaterThan(doorX);
      expect(s.walls!.grid.blockedAt(p.x, p.y)).toBe(false);
    }
  });

  it('벽 너머 적은 겨누지 않고, 적은 문을 돌아 분대에게 온다', () => {
    const s = runIn(twoRooms());
    const at = cellCenter(s.walls!.layout, 14, 2);
    const p = cellCenter(s.walls!.layout, 10, 2);
    s.player.x = p.x;
    s.player.y = p.y;
    s.squad.forEach((q) => Object.assign(q, p));
    const e = createEnemy(s, 'chaser', at.x, at.y);
    rebuildHash(s);
    expect(findNearestEnemyFrom(s, p.x, p.y, 400)).toBeNull();
    updatePaths(s);
    for (let i = 0; i < 600 && !sees(s, p, e); i++) {
      s.tick += 1;
      moveEnemies(s, 1 / 60);
      expect(s.walls!.grid.blockedAt(e.x, e.y)).toBe(false);
    }
    expect(findNearestEnemyFrom(s, p.x, p.y, 400)).toBe(e);
  });

  it('원거리 적은 벽 너머로 조준하지 않고, 적 탄과 아군 탄은 벽에서 사라진다', () => {
    const s = runIn(twoRooms());
    const at = cellCenter(s.walls!.layout, 14, 2);
    const p = cellCenter(s.walls!.layout, 10, 2);
    s.squad.forEach((q) => Object.assign(q, p));
    const e = createEnemy(s, 'chaser', at.x, at.y);
    e.ranged = { kind: 'spitter', mode: 'move', timer: 99, dirX: 1, dirY: 0 };
    updateRangedEnemies(s, 1 / 60);
    expect(e.ranged.mode).toBe('move');
    s.enemyShots.push({ x: at.x, y: at.y, vx: -300, vy: 0, radius: 5, damage: 5, travelLeft: 900, alive: true });
    for (let i = 0; i < 60; i++) updateEnemyShots(s, 1 / 60);
    expect(s.enemyShots[0].alive).toBe(false);
    expect(s.events.some((q) => q.type === 'wallHit' && !q.friendly)).toBe(true);
  });

  it('밀려나도, 여럿이 겹쳐도 벽을 뚫지 않는다', () => {
    const s = runIn(twoRooms());
    const at = cellCenter(s.walls!.layout, 10, 2);
    const e = createEnemy(s, 'brute', at.x, at.y);
    shove(s, e, 200, 0);
    expect(e.x).toBeLessThan(cellCenter(s.walls!.layout, 12, 2).x);
    for (let i = 0; i < 40; i++) createEnemy(s, 'chaser', at.x + i * 0.1, at.y);
    for (let i = 0; i < 60; i++) {
      rebuildHash(s);
      separateEnemies(s);
    }
    for (const q of s.enemies) expect(s.walls!.grid.blockedAt(q.x, q.y)).toBe(false);
  });

  it('닫힌 문 앞에 모인 적은 문을 부수고 들어온다', () => {
    const s = runIn(twoRooms({ open: false, hp: 20 }));
    const at = cellCenter(s.walls!.layout, 15, 6);
    for (let i = 0; i < 6; i++) createEnemy(s, 'chaser', at.x, at.y + i * 5);
    const seen: string[] = [];
    for (let i = 0; i < 900 && !seen.includes('doorBroken'); i++) {
      step(s);
      seen.push(...s.events.map((q) => q.type));
      s.events.length = 0;
    }
    expect(seen).toContain('doorBroken');
  });

  it('다른 목적지를 받은 적은 분대가 아니라 그곳으로 가고, 멀어져도 옮겨지지 않는다', () => {
    const s = runIn(INTERIORS.ship(2));
    const w = s.walls!;
    const lab = zoneCenter(w.layout, 'lab');
    const from = zoneCenter(w.layout, 'junction');
    setPathGoal(w, 'device', lab.x, lab.y);
    const e = createEnemy(s, 'chaser', from.x, from.y);
    e.goal = 'device';
    updatePaths(s);
    for (let i = 0; i < 3600 && Math.hypot(e.x - lab.x, e.y - lab.y) > 40; i++) {
      s.tick += 1;
      moveEnemies(s, 1 / 60);
    }
    expect(Math.hypot(e.x - lab.x, e.y - lab.y)).toBeLessThan(60);
  });

  it('적은 정해진 생성 지점에서, 분대가 보지 않는 곳에 나온다. 잠긴 문 너머에서는 나오지 않는다', () => {
    const s = runIn(INTERIORS.ship(4));
    const w = s.walls!;
    const c = zoneCenter(w.layout, 'entry');
    s.player.x = c.x;
    s.player.y = c.y;
    const bridge = w.layout.zones.find((z) => z.id === 'bridge')!;
    for (let i = 0; i < 200; i++) {
      const p = spawnPoint(s);
      expect(w.grid.blockedAt(p.x, p.y)).toBe(false);
      expect(w.grid.cellX(p.x)).toBeLessThan(bridge.cx);
      const spawn = w.layout.spawns.find((q) => Math.hypot(cellCenter(w.layout, q.cx, q.cy).x - p.x, cellCenter(w.layout, q.cx, q.cy).y - p.y) < 90);
      expect(spawn).toBeDefined();
    }
  });

  it('수송기는 정해진 착륙장에 온다', () => {
    const s = runIn(twoRooms());
    expect(pickLandingZone(s)).toMatchObject(s.walls!.layout.landing!);
    requestAbort(s);
    expect(s.extraction).toMatchObject(s.walls!.layout.landing!);
  });

  it('문을 여닫으면 알림이 나가고, 닫히는 문에 걸친 대원은 벽에 박히지 않는다', () => {
    const s = runIn(twoRooms());
    const c = cellCenter(s.walls!.layout, 12, 6);
    s.player.x = c.x;
    s.player.y = c.y;
    s.squad.forEach((q) => Object.assign(q, c));
    expect(setDoor(s, 'mid', false)).toBe(true);
    expect(s.events.some((e) => e.type === 'doorMoved' && !e.open)).toBe(true);
    for (let i = 0; i < 5; i++) step(s);
    for (const q of s.squad) expect(s.walls!.grid.blockedAt(q.x, q.y)).toBe(false);
  });

  it('같은 시드와 입력이면 결과가 같다', () => {
    const play = (): string => {
      const s = createRunState(11, undefined, { ...storyLaunch(CHAPTERS[1], 11, defaultSquad(6), 4), interior: INTERIORS.ship(11) });
      for (let i = 0; i < 1800; i++) {
        setMoveInput(s, i % 600 < 400 ? 1 : 0, Math.sin(i / 90));
        step(s);
        s.events.length = 0;
      }
      return JSON.stringify([s.kills, s.squad.map((q) => [q.x, q.y, q.hp]), s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);
    };
    expect(play()).toBe(play());
  }, 30000);
});

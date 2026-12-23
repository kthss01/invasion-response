// 기지 → 실내 맵과 방어 배치 (docs/design/13-base-defense.md 2.2). 벽과 길 자체의 규칙은 interior.test.ts 가 본다.
import { describe, expect, it } from 'vitest';
import { baseArena, singleRoomArena } from '../src/arena/baseArena';
import { roomAt, type DefenseMap } from '../src/arena/plan';
import type { FacilityId } from '../src/content/facilities';
import { Rng } from '../src/core/rng';
import { PathField } from '../src/interior/field';
import { WallGrid } from '../src/interior/grid';
import { validateLayout } from '../src/interior/layout';
import { cellAt, newBaseLayout, type BaseLayout } from '../src/meta/facilities';
import { sandboxBase, SANDBOX_DEFENDS } from '../src/sandbox/bases';

/** 무작위로 지은 기지: 승강 통로를 내리며 양옆으로 이어 파고 시설을 섞는다 */
function randomBase(seed: number): BaseLayout {
  const rng = new Rng(seed);
  const base = newBaseLayout(seed);
  const kinds: (FacilityId | null)[] = ['lab', 'workshop', 'power', 'containment', 'foundry', null];
  const depth = 1 + Math.floor(rng.next() * 4);
  for (let floor = 1; floor <= depth; floor++) {
    const lift = cellAt(base, floor, 3)!;
    lift.excavated = true;
    lift.facility = 'lift';
    for (const side of [-1, 1]) {
      const reach = Math.floor(rng.next() * 4);
      for (let i = 1; i <= reach; i++) {
        const c = cellAt(base, floor, 3 + side * i)!;
        c.excavated = true;
        if (!c.facility) {
          const k = kinds[Math.floor(rng.next() * kinds.length)];
          if (k) c.facility = k;
        }
      }
    }
  }
  return base;
}

function checkMap(m: DefenseMap): void {
  // 칸 크기, 문 너비, 시작 지점에서 모든 바닥에 닿는지까지 본다
  expect(validateLayout(m.interior)).toEqual([]);
  const grid = new WallGrid(m.interior);
  const p = m.defense;
  for (const q of [...p.devices, ...p.breaches]) expect(roomAt(p, q.x, q.y)).toBe(q.room);
  // 침입 지점 폭(±70)이 모두 바닥이다
  for (const b of p.breaches) for (const s of [-70, 0, 70]) expect(grid.blockedAt(b.x - b.dirY * s, b.y + b.dirX * s)).toBe(false);
  // 이름을 붙인 방은 바닥이고, 막아 둔 방은 들어갈 수 없다
  for (const r of p.rooms) expect(grid.blockedAt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)).toBe(false);
  for (const r of p.sealed) expect(grid.blockedAt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)).toBe(true);
  expect(p.devices.filter((d) => d.key)).toHaveLength(1);
}

describe('기지 → 전장', () => {
  it('무작위 기지 1,000개: 모든 바닥이 이어지고 장치와 침입 지점이 제 방 안에 있다', { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= 1000; seed++) checkMap(baseArena(randomBase(seed), seed));
  });

  it('표본 기지와 방 하나 전장도 같은 조건을 지킨다', () => {
    checkMap(singleRoomArena());
    for (const id of SANDBOX_DEFENDS) if (id !== 'room') for (let seed = 1; seed <= 20; seed++) checkMap(baseArena(sandboxBase(id), seed));
  });

  it('모든 침입 지점에서 모든 장치까지 길이 있다', () => {
    const { interior, defense } = baseArena(sandboxBase('deep'), 3);
    const field = new PathField(new WallGrid(interior));
    for (const d of defense.devices) {
      field.update(d.x, d.y);
      for (const b of defense.breaches) expect(field.lengthFrom(b.x, b.y)).toBeLessThan(10_000);
    }
  });

  it('지은 자리를 그대로 옮긴다: 깊은 층일수록 아래, 통로 왼쪽 열은 왼쪽', () => {
    const base = sandboxBase('deep');
    for (let seed = 1; seed <= 20; seed++) {
      const p = baseArena(base, seed).defense;
      const hall = p.rooms[0];
      for (const d of p.devices.filter((x) => x.act === 1)) {
        const room = p.rooms[d.room];
        const floor = Math.round((room.y0 - hall.y0) / 640);
        const match = base.cells.filter((c) => c.facility === room.facility && c.col !== 3);
        expect(match.some((c) => c.floor === floor && Math.sign(c.col - 3) === Math.sign(room.x0 - hall.x0))).toBe(true);
      }
    }
  });

  it('같은 기지와 시드는 같은 전장이고, 시드가 다르면 노려지는 시설이 바뀐다', () => {
    const b = sandboxBase('normal');
    expect(baseArena(b, 7)).toEqual(baseArena(b, 7));
    const targets = new Set(Array.from({ length: 12 }, (_, s) => JSON.stringify(baseArena(b, s + 1).defense.devices.filter((d) => d.act === 1).map((d) => [d.name, d.x, d.y]))));
    expect(targets.size).toBeGreaterThan(3);
  });
});

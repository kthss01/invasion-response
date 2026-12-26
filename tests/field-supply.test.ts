// 맵에서 줍는 물건 (docs/design/19-modern-squad-combat.md 5.2절, 결정 114)
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { SUPPLY, SUPPLY_KINDS } from '../src/content/fieldSupply';
import { SHIFT, TACTIC_IDS } from '../src/content/survivorShift';
import { CELL, InteriorBuilder, type InteriorLayout } from '../src/interior/layout';
import { fieldMarkers, objectiveMarkers } from '../src/presentation/guide/markers';
import { damageEnemy } from '../src/simulation/combat';
import { callAirdrop, placeSupply, recoveryMul, supplySpot } from '../src/simulation/fieldSupply';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic, gainTactic } from '../src/simulation/shift';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type GameEvent, type RunState } from '../src/simulation/state';
import { addEnemy, noFire, quietBalance, soldier } from './helpers';

type ShiftState = RunState & { shift: NonNullable<RunState['shift']> };

function quiet(seed = 1, interior?: InteriorLayout): ShiftState {
  const s = createRunState(seed, quietBalance(noFire), { ...storyLaunch(CHAPTERS[0], seed, [soldier({ id: 'a' }), soldier({ id: 'b' })], 4), survivorShift: {}, ...(interior ? { interior } : {}) }) as ShiftState;
  s.shift.supply.propIn = s.shift.supply.dropIn = 1e6; // 시험이 놓은 것만 있게
  s.shift.xpNext = 1e6; // 고르는 창이 떠서 멈추지 않게
  return s;
}
function play(s: RunState, sec: number, move: [number, number] = [0, 0]): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < sec * 60; i++) {
    setMoveInput(s, move[0], move[1]);
    s.events.length = 0;
    step(s);
    out.push(...s.events);
  }
  return out;
}
const pick = (s: ShiftState, kind: (typeof SUPPLY_KINDS)[number]) => {
  placeSupply(s, kind, s.player.x, s.player.y);
  return play(s, 0.1);
};

describe('줍는 물건', () => {
  it('회수 신호기: 맵의 조각이 모두 빨려 온다', () => {
    const s = quiet();
    const far = (i: number) => ({ id: i, x: s.player.x + 900 + i * 40, y: s.player.y, value: 0.01, alive: true, tick: -1, pulled: false });
    s.shift.shards.push(far(1), far(2), far(3));
    play(s, 0.5);
    expect(s.shift.shards.filter((g) => g.alive)).toHaveLength(3);
    expect(pick(s, 'beacon').some((e) => e.type === 'supplyPicked' && e.kind === 'beacon')).toBe(true);
    play(s, 2);
    expect(s.shift.shards.filter((g) => g.alive)).toHaveLength(0);
  });

  it('응급 키트: 다친 대원이 회복한다', () => {
    const s = quiet();
    for (const m of s.squad) m.hp = 10;
    pick(s, 'medkit');
    for (const m of s.squad) expect(m.hp).toBeGreaterThan(10);
  });

  it('탄약 상자: 정한 시간 동안 탄창이 가득하고 장전하지 않는다', () => {
    const s = quiet();
    s.squad[0].ammo = 0;
    pick(s, 'ammo');
    expect([s.squad[0].ammo, s.squad[0].reloading]).toEqual([s.squad[0].magazine, false]);
    play(s, SUPPLY.ammo.sec);
    expect(s.shift.supply.freeAmmo).toBeLessThanOrEqual(0);
  });

  it('폭격 요청: 약한 무리는 쓰러지고 정예는 정한 몫만 다친다. 화면 밖은 그대로다', () => {
    const s = quiet();
    const weak = [-500, -100, 300, 600].map((dx) => addEnemy(s, 'chaser', s.player.x + dx, s.player.y + 200));
    const elite = addEnemy(s, 'brute', s.player.x + 250, s.player.y - 200);
    elite.elite = { shield: 0, shieldMax: 0, regenDelay: 1, regenRate: 0, sinceHit: 0 };
    elite.hp = elite.maxHp = 1000;
    const out = addEnemy(s, 'chaser', s.player.x + 1500, s.player.y);
    pick(s, 'radio');
    const ev = play(s, SUPPLY.radio.delay + SUPPLY.radio.sec + 0.1);
    expect(weak.some((e) => e.alive)).toBe(false);
    expect([elite.hp, out.alive]).toEqual([1000 * (1 - SUPPLY.radio.bossFrac), true]);
    expect(ev.filter((e) => e.type === 'tacticBlast' && e.src === 'bomb').length).toBeGreaterThan(10);
    expect(s.shift.supply.strike).toBeNull();
  });

  it('회수 장비는 물건을 끌어오는 거리도 늘린다', () => {
    const s = quiet();
    placeSupply(s, 'ammo', s.player.x + SUPPLY.item.magnet * 1.5, s.player.y);
    play(s, 1);
    expect(s.shift.supply.items).toHaveLength(1);
    gainTactic(s, s.shift, 'recovery');
    gainTactic(s, s.shift, 'recovery');
    expect(recoveryMul(s.shift)).toBe(1 + SHIFT.tactics.recovery.magnet[1]);
    play(s, 1);
    expect(s.shift.supply.items).toHaveLength(0);
  });
});

describe('나오는 자리', () => {
  it('군용 물건은 폭발에 부서지고 물건 하나를 남긴다', () => {
    const s = quiet();
    s.shift.supply.props.push({ id: 1, x: s.player.x + 400, y: s.player.y, look: 0, tick: 0 });
    play(s, 0.5);
    expect(s.shift.supply.props).toHaveLength(1);
    s.shift.field.shells.push({ x: s.player.x + 400, y: s.player.y, left: 0.01, total: 1, radius: 60, damage: 1, src: 'shell' });
    expect(play(s, 0.1).filter((e) => e.type === 'propBroken')).toHaveLength(1);
    expect([s.shift.supply.props.length, s.shift.supply.items.length]).toEqual([0, 1]);
  });

  it('정예가 쓰러지면 보급 상자가 온다. 잇달아 쓰러져도 물건이 쏟아지지 않는다', () => {
    const s = quiet();
    for (let i = 0; i < 12; i++) {
      const e = addEnemy(s, 'brute', s.player.x + 700, s.player.y);
      e.variant = 'elite';
      damageEnemy(s, e, 1e6);
    }
    const { supply } = s.shift;
    expect([supply.drops.length, supply.items.length]).toEqual([1, 1]);
  });

  it('보급 상자: 떨어진 뒤 닿으면 열리고, 전술이 오른다. 모두 최고 단계면 회복한다', () => {
    const s = quiet();
    callAirdrop(s, 0, 10);
    const ranks = () => TACTIC_IDS.reduce((n, id) => n + s.shift.tactics[id], 0);
    const ev = play(s, SUPPLY.airdrop.fallSec + SUPPLY.airdrop.openSec + 0.3);
    const opened = ev.find((e) => e.type === 'supplyOpened');
    expect(ev.filter((e) => e.type === 'airdropLanded')).toHaveLength(1);
    expect(opened?.type === 'supplyOpened' && opened.gains.length).toBe(ranks());
    expect(ranks()).toBeGreaterThan(0);
    for (const id of TACTIC_IDS) s.shift.tactics[id] = 3;
    s.squad[0].hp = 10;
    callAirdrop(s, 0, 10);
    play(s, SUPPLY.airdrop.fallSec + SUPPLY.airdrop.openSec + 0.3);
    expect(s.squad[0].hp).toBeGreaterThan(10);
  });

  it('같은 시드는 같은 물건을 같은 자리에 놓는다', () => {
    const run = () => {
      const s = createRunState(5, quietBalance(), { ...storyLaunch(CHAPTERS[0], 5, [soldier()], 4), survivorShift: {} }) as ShiftState;
      const seen: string[] = [];
      for (let i = 0; i < 60 * 60; i++) {
        if (s.phase === 'levelup') chooseTactic(s, 0);
        setMoveInput(s, Math.cos(s.time / 3), Math.sin(s.time / 3));
        s.events.length = 0;
        step(s);
        for (const e of s.events) if (e.type === 'propBroken' || e.type === 'supplyPicked' || e.type === 'airdropCalled') seen.push(`${s.tick} ${e.type} ${e.x} ${e.y}`);
      }
      return seen;
    };
    const a = run();
    expect(a.length).toBeGreaterThan(1);
    expect(run()).toEqual(a);
  });

  it('실내에서는 닫힌 문 너머에 놓지 않고, 상자는 운반 드론이 놓는다', () => {
    const b = new InteriorBuilder(22, 13);
    b.room('a', 2, 2, 10, 9);
    b.room('b', 13, 2, 7, 9);
    b.door({ id: 'mid', cx: 12, cy: 2, w: 1, h: 5, open: false });
    b.spawn('far', 3, 3);
    const s = quiet(1, b.build('base', 9, 6));
    const g = s.walls!.grid;
    const wall = g.originX + 12 * CELL;
    for (let i = 0; i < 40; i++) {
      const at = supplySpot(s, 60, 900)!;
      expect(g.roomFor(at.x, at.y, 16)).toBe(true);
      expect(at.x).toBeLessThan(wall);
    }
    expect(callAirdrop(s)).toBe(true);
    expect(s.shift.supply.drops[0]).toMatchObject({ indoor: true, total: SUPPLY.airdrop.indoorSec });
    expect(s.shift.supply.drops[0].x).toBeLessThan(wall);
  });

  it('야외에서는 정한 거리 안의 빈자리에 놓인다', () => {
    const s = quiet();
    for (let i = 0; i < 40; i++) {
      const at = supplySpot(s, 200, 300)!;
      const d = Math.hypot(at.x - s.player.x, at.y - s.player.y);
      expect(d).toBeGreaterThanOrEqual(199);
      expect(d).toBeLessThanOrEqual(301);
    }
  });
});

it('보급 상자와 무전기는 화면 가장자리에도, 나머지 물건은 미니맵에만 나온다', () => {
  const s = quiet();
  SUPPLY_KINDS.forEach((k, i) => placeSupply(s, k, s.player.x + 200 + i * 30, s.player.y));
  s.shift.supply.props.push({ id: 9, x: s.player.x + 300, y: s.player.y, look: 1, tick: 0 });
  callAirdrop(s);
  expect(objectiveMarkers(s).filter((m) => ['crate', 'radio', 'supply', 'prop'].includes(m.kind)).map((m) => [m.kind, m.guide]).sort()).toEqual([['crate', 'side'], ['radio', 'side']]);
  expect(fieldMarkers(s).filter((m) => m.kind === 'supply' || m.kind === 'prop')).toHaveLength(4);
});

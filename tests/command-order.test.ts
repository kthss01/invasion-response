// 장교의 지휘 명령과 지휘 승계 (18 문서 4절, simulation/commandOrder.ts)
import { afterEach, describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { commandBonus } from '../src/content/classes';
import { COMMAND, findCommandOrder } from '../src/content/commandOrders';
import { cellCenter, InteriorBuilder } from '../src/interior/layout';
import { squadBarModel } from '../src/presentation/hud/squadBarModel';
import { enemyDamageTakenMul, reviveSoldier, squadFxSpeedMul } from '../src/simulation/abilities';
import { damageEnemy } from '../src/simulation/combat';
import { commandingIndex, onOrderHit, orderGuardsMind, orderOn, orderPierce, orderTarget } from '../src/simulation/commandOrder';
import { storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { activeCommand, damageSoldier } from '../src/simulation/squad';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import { setDoor } from '../src/simulation/walls';
import { aimSpread } from '../src/simulation/weapons';
import type { ClassId, DeployedSoldier, RankIndex, RunLaunch } from '../src/squad/contract';
import { digestState } from './health-cells-digest';
import { addEnemy, DT, noFire, quietBalance, run, soldier } from './helpers';

const man = (id: string, classId: ClassId, rank: RankIndex, opts: Partial<DeployedSoldier> = {}): DeployedSoldier => soldier({ id, classId, rank, ...opts });
const MECH: Partial<DeployedSoldier> = { mech: { suit: 1, picks: [] } };
const PSI: Partial<DeployedSoldier> = { psi: { level: 1, picks: [] } };

/** 적이 저절로 나오지 않고 대원의 탄이 피해를 주지 않는 런. 지휘 명령을 켠다 */
function field(squad: DeployedSoldier[], opts: Partial<RunLaunch> = {}): RunState {
  return createRunState(1, quietBalance(noFire), { ...storyLaunch(CHAPTERS[0], 1, squad), commandOrders: true, ...opts }, CHAPTERS[0]);
}

/** 대원 i 둘레에 움직이지도 해치지도 않는 튼튼한 적 n 마리를 세운다 */
function ring(s: RunState, n: number, dist: number, i = 0): Enemy[] {
  const m = s.squad[i];
  return Array.from({ length: n }, (_, k) => {
    const a = (k * Math.PI * 2) / n;
    return Object.assign(addEnemy(s, 'chaser', m.x + Math.cos(a) * dist, m.y + Math.sin(a) * dist), { speed: 0, contactDamage: 0, hp: 5000, maxHp: 5000 });
  });
}

const elite = (e: Enemy, hp: number): Enemy => Object.assign(e, { variant: 'elite', hp, maxHp: hp });
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

/** seconds 동안 진행하며 이벤트를 모은다 */
function record(s: RunState, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    s.events.length = 0;
    step(s);
    out.push(...s.events);
  }
  return out;
}

/** 기다리는 시간을 비우고 조건을 바로 보게 한다. 이 틱에 나간 명령, 없으면 undefined */
function order(s: RunState) {
  Object.assign(s.command!, { cooldownLeft: 0, checkLeft: 0 });
  return of(record(s, DT), 'commandOrder')[0];
}

function hit(s: RunState, i: number, amount = 5): void {
  s.squad[i].invuln = 0;
  damageSoldier(s, s.squad[i], amount);
}

/** 쓰러질 때까지 맞힌다 (칸 규칙은 한 번에 한두 칸이다). 버텨라가 걸려 있으면 쓰러지지 않는다 */
function down(s: RunState, i: number): void {
  for (let n = 0; n < 40 && s.squad[i].state === 'active'; n++) hit(s, i, 1e6);
}

describe('계급 보너스', () => {
  it('지휘하던 분대장 자신이 쓰러지면 출혈 시간에 보너스가 붙지 않는다', () => {
    const s = field([man('l', 'assault', 7), man('b', 'heavy', 1)]);
    const bonus = commandBonus(7)!;
    down(s, 1);
    const q = s.balance.squad;
    expect(s.squad[1].bleed - s.squad[1].bleedMax).toBeCloseTo(bonus.bleedOutSec + q.bleedTime * q.bleedPerWill * bonus.will, 6);
    down(s, 0);
    expect(s.squad[0].bleed).toBe(s.squad[0].bleedMax);
  });

  it('HUD 의 지휘 글은 실제로 걸리는 값과 같다 (개량 공방 보정, 지휘 대행의 몫)', () => {
    const text = (s: RunState) => squadBarModel(s).map((m) => m.command);
    const squad = [man('l', 'assault', 7), man('b', 'heavy', 4), man('c', 'sniper', 3)];
    const plain = field(squad);
    expect(text(plain)).toEqual(['분대장 지휘: 분대 조준 +6, 의지 +10, 출혈 시간 +10초 (분대장이 활동 중일 때)', null, null]);
    const linked = field(squad, { campaignMods: { commandBonusMul: 1.5 } });
    expect(text(linked)[0]).toContain('조준 +9, 의지 +15, 출혈 시간 +15초');
    expect(activeCommand(linked)).toEqual({ aim: 9, will: 15, bleedOutSec: 15 });
    // 소위가 이어받으면 소위 값의 60% × 1.5
    Object.assign(linked.command!, { index: 1, acting: true });
    expect(text(linked)).toEqual([null, '지휘 대행: 분대 조준 +2.7, 의지 +2.7, 출혈 시간 +3.6초 (대행이 활동 중일 때)', null]);
    expect(activeCommand(linked)!.aim).toBeCloseTo(2.7, 9);
    Object.assign(linked.command!, { index: 2, acting: true });
    expect(text(linked)[2]).toBe('지휘 대행: 장교가 아니어서 계급 보너스는 없고 명령만 내린다');
    expect(activeCommand(linked)).toBeNull();
  });
});

describe('명령이 나가는 때', () => {
  it('첫 명령은 12초 뒤에 나가고, 조건이 계속 맞아도 계급의 간격마다 한 번씩만 나간다', () => {
    const s = field([man('l', 'assault', 4)]);
    ring(s, 20, 200);
    const at: number[] = [];
    for (let i = 0; i < 60 / DT; i++) if (of(record(s, DT), 'commandOrder').length > 0) at.push(s.time);
    expect(at).toHaveLength(2);
    expect(at[0]).toBeCloseTo(COMMAND.firstSec, 1);
    expect(at[1] - at[0]).toBeCloseTo(COMMAND.interval[4], 1);
  });

  it('시간이 되어도 조건이 맞지 않으면 기다렸다가, 맞으면 곧 나간다', () => {
    const s = field([man('l', 'assault', 4)]);
    expect(of(record(s, COMMAND.firstSec + 5), 'commandOrder')).toEqual([]);
    ring(s, 20, 200);
    expect(of(record(s, COMMAND.checkSec + DT), 'commandOrder')).toHaveLength(1);
  });

  it('간격은 계급이 높을수록, 개량 공방의 지휘 체계 분석을 마치면 더 짧고, 버텨라는 더 길다', () => {
    const wait = (rank: RankIndex, classId: ClassId = 'assault', opts: Partial<RunLaunch> = {}) => {
      const s = field([man('l', classId, rank), man('b', 'heavy', 1)], opts);
      ring(s, 20, 200);
      if (classId === 'support') down(s, 1);
      expect(order(s)).toBeDefined();
      return s.command!.cooldownMax;
    };
    expect(([4, 5, 6, 7] as const).map((r) => wait(r))).toEqual([40, 38, 36, 34]);
    expect(wait(4, 'support')).toBe(60);
    expect(wait(4, 'assault', { campaignMods: { commandBonusMul: 1.5 } })).toBe(36);
  });

  it.each<[string, Partial<DeployedSoldier> & { classId: ClassId }, { range: number; count: number }]>([
    ['돌격 앞으로', { classId: 'assault' }, COMMAND.charge],
    ['전탄 발사', { classId: 'heavy' }, COMMAND.fire],
    ['내 뒤로', { classId: 'heavy', ...MECH }, COMMAND.cover],
    ['정신 연결', { classId: 'sniper', ...PSI }, COMMAND.link],
  ])('%s: 정해진 거리 안에 적이 정해진 수만큼 있을 때 나간다', (name, who, need) => {
    const s = field([soldier({ rank: 4, ...who })]);
    ring(s, need.count - 1, need.range - 40);
    ring(s, 5, need.range + 60);
    expect(order(s)).toBeUndefined();
    ring(s, 1, need.range - 80);
    const o = order(s)!;
    expect(findCommandOrder(o.id)!.name).toBe(name);
    expect(o).toMatchObject({ index: 0, senior: false, x: s.squad[0].x, y: s.squad[0].y });
    expect(orderOn(s, o.id)).toBe(true);
  });

  it('벽 너머에 있는 적은 세지 않는다', () => {
    const b = new InteriorBuilder(25, 13);
    b.room('left', 2, 2, 10, 9);
    b.room('right', 13, 2, 10, 9);
    b.door({ id: 'mid', cx: 12, cy: 4, w: 1, h: 5, open: false });
    b.spawn('far', 21, 9);
    const s = field([man('l', 'assault', 4)], { interior: b.build('base', 10, 6, { cx: 3, cy: 3 }) });
    const at = cellCenter(s.walls!.layout, 15, 6);
    for (let i = 0; i < 12; i++) Object.assign(addEnemy(s, 'chaser', at.x + (i % 3) * 30, at.y + (Math.floor(i / 3) - 1.5) * 30), { speed: 0, contactDamage: 0, hp: 5000 });
    expect(order(s)).toBeUndefined();
    setDoor(s, 'mid', true);
    expect(order(s)?.id).toBe('order_charge');
  });

  it('슈트를 잃은 기갑병 장교는 원래 병과의 명령을 내린다', () => {
    const s = field([man('l', 'heavy', 4, MECH)]);
    s.squad[0].mech!.lost = true;
    ring(s, 20, 200);
    expect(order(s)?.id).toBe('order_fire');
  });
});

describe('명령의 효과', () => {
  it('돌격 앞으로: 분대가 빨라지고 탄에 맞은 적이 밀려난다. 한 적은 잠깐에 한 번만 밀리고, 대위부터 더 오래 더 세다', () => {
    for (const [rank, sec, push] of [[4, 4, 18], [6, 5, 26]] as const) {
      const s = field([man('l', 'assault', rank)]);
      ring(s, 8, 250);
      expect(order(s)?.id).toBe('order_charge');
      const m = s.squad[0];
      const pushed = (e: Enemy) => {
        const x = e.x;
        onOrderHit(s, m, e);
        return e.x - x;
      };
      const near = () => addEnemy(s, 'chaser', m.x + 100, m.y);
      expect(squadFxSpeedMul(s)).toBe(COMMAND.charge.moveMul);
      const e = near();
      expect(pushed(e)).toBeCloseTo(push, 6);
      expect(pushed(e)).toBe(0);
      s.tick += Math.ceil(COMMAND.charge.pushGapSec / DT);
      expect(pushed(e)).toBeCloseTo(push, 6);
      expect(pushed(Object.assign(near(), { x: m.x }))).toBeCloseTo(push, 6); // 딱 겹친 적
      expect(pushed(Object.assign(near(), { kind: 'brute' }))).toBeCloseTo(push * s.balance.items.pushWeight.brute, 6);
      expect(pushed(Object.assign(near(), { kind: 'boss' }))).toBe(0);
      expect(pushed(Object.assign(near(), { fixed: true }))).toBe(0);
      s.enemies.length = 0;
      run(s, sec - DT * 2);
      expect(orderOn(s, 'order_charge')).toBe(true);
      run(s, DT * 3);
      expect(s.command!.order).toBeNull();
      expect(squadFxSpeedMul(s)).toBe(1);
      expect(pushed(near())).toBe(0);
    }
  });

  it('돌격 앞으로: 대원들 사이로 파고든 적은 쏜 대원이 어디 있든 가장 가까운 대원에게서 멀어진다', () => {
    const s = field([man('l', 'assault', 4), man('b', 'heavy', 1), man('c', 'support', 1)]);
    ring(s, 8, 250);
    order(s);
    const [l, b, c] = s.squad;
    down(s, 2); // 쓰러진 대원은 가까워도 보지 않는다
    Object.assign(b, { x: l.x + 100, y: l.y });
    Object.assign(c, { x: l.x + 70, y: l.y });
    for (const shooter of [l, b]) {
      const e = addEnemy(s, 'chaser', l.x + 80, l.y);
      onOrderHit(s, shooter, e);
      expect(e.x).toBeCloseTo(l.x + 80 - 18, 6);
    }
  });

  it('돌격 앞으로: 실제로 쏜 탄이 적을 뒤로 민다', () => {
    const away = (on: boolean) => {
      const s = field([man('l', 'assault', 4), man('b', 'support', 1)], on ? {} : { commandOrders: undefined });
      const es = ring(s, 8, 150);
      if (on) order(s);
      else run(s, DT);
      run(s, 3);
      return Math.max(...es.map((e) => Math.hypot(e.x - s.squad[0].x, e.y - s.squad[0].y)));
    };
    expect(away(true)).toBeGreaterThan(away(false) + 15);
  });

  it('전탄 발사: 활동 중인 모두의 탄창이 차고 장전이 끝나며, 도는 동안 탄을 쓰지 않고 더 빨리 쏜다', () => {
    const shots = (on: boolean) => {
      const s = field([man('l', 'heavy', 4), man('b', 'support', 1), man('c', 'assault', 1), man('d', 'sniper', 1)], on ? {} : { commandOrders: undefined });
      ring(s, 15, 160);
      const [l, b, c, d] = s.squad;
      down(s, 3);
      d.ammo = 1;
      if (on) {
        l.ammo = c.ammo = 1;
        Object.assign(b, { ammo: 0, reloading: true, reloadLeft: 9, reloadTime: 9 });
        expect(order(s)?.id).toBe('order_fire');
        expect([l, b, c].map((m) => [m.ammo, m.reloading])).toEqual([l, b, c].map((m) => [m.magazine, false]));
        expect(d.ammo).toBe(1); // 쓰러진 대원은 그대로
      } else run(s, DT);
      const from = b.shotsFired;
      run(s, 2.8);
      const fired = b.shotsFired - from;
      if (on) {
        expect([l, b, c].map((m) => m.ammo)).toEqual([l, b, c].map((m) => m.magazine));
        run(s, 1.5);
        expect(s.command!.order).toBeNull();
        expect(b.ammo).toBeLessThan(b.magazine);
      }
      return fired;
    };
    expect(shots(true)).toBeGreaterThan(shots(false) * 1.2);
  });

  it('표적 지시: 정예와 보스 가운데 체력이 가장 많은 적을 모두가 겨누고, 그 적은 대원에게 피해를 더 받는다', () => {
    const s = field([man('l', 'sniper', 4), man('b', 'support', 1), man('c', 'assault', 1)]);
    ring(s, 6, 90);
    expect(order(s)).toBeUndefined(); // 보통 적에게는 내리지 않는다
    const [weak, strong] = ring(s, 2, 170);
    elite(weak, 6000);
    elite(strong, 9000);
    expect(order(s)).toMatchObject({ id: 'order_focus', index: 0, tx: strong.x, ty: strong.y });
    expect(orderTarget(s)).toBe(strong);
    run(s, 0.5);
    expect(s.squad.map((m) => m.targetId)).toEqual([strong.id, strong.id, strong.id]);
    expect(enemyDamageTakenMul(s, strong, 0)).toBe(COMMAND.focus.damageMul);
    expect(enemyDamageTakenMul(s, strong, -1)).toBe(1);
    expect(enemyDamageTakenMul(s, weak, 0)).toBe(1);
    strong.kind = 'boss' as Enemy['kind'];
    expect(enemyDamageTakenMul(s, strong, 0)).toBe(COMMAND.focus.bossMul);
    strong.kind = 'chaser';
    run(s, 5);
    expect(orderTarget(s)).toBeNull();
    expect(enemyDamageTakenMul(s, strong, 0)).toBe(1);
  });

  it('표적 지시: 흰빛 막을 두른 보스와 무력화한 지휘 개체, 먼 적은 고르지 않는다', () => {
    const s = field([man('l', 'sniper', 4)]);
    const [warded, held] = ring(s, 2, 200);
    elite(warded, 9000).ai = { timerA: 0, timerB: 0, timerC: 0, wardLeft: 3, phase: 0, charge: null, chargeLeft: 0 };
    elite(held, 9000).suppressed = true;
    elite(ring(s, 1, COMMAND.focus.range + 60)[0], 9000);
    expect(order(s)).toBeUndefined();
    warded.ai!.wardLeft = 0;
    expect(order(s)?.id).toBe('order_focus');
    warded.ai!.wardLeft = 3;
    expect(orderTarget(s)).toBeNull();
  });

  it('표적 지시: 표적이 쓰러지면 소위의 명령은 끝나고, 대위부터는 남은 시간 동안 다음 표적으로 한 번 옮긴다', () => {
    const fight = (rank: RankIndex) => {
      const s = field([man('l', 'sniper', rank)]);
      const es = ring(s, 3, 300).map((e, i) => elite(e, 9000 - i * 1000));
      order(s);
      run(s, 1);
      return { s, es, kill: (i: number) => (damageEnemy(s, es[i], 1e9, 0), of(record(s, DT), 'orderMoved')) };
    };
    const low = fight(4);
    expect(low.kill(0)).toEqual([]);
    expect(low.s.command!.order).toBeNull();
    const high = fight(6);
    expect(high.kill(0)).toEqual([{ type: 'orderMoved', index: 0, x: high.s.squad[0].x, y: high.s.squad[0].y, tx: high.es[1].x, ty: high.es[1].y }]);
    expect(orderTarget(high.s)).toBe(high.es[1]);
    expect(high.s.command!.left).toBeLessThan(4);
    expect(high.kill(1)).toEqual([]);
    expect(high.s.command!.order).toBeNull();
  });

  it('버텨라: 한 칸 남은 대원이 둘이거나, 방금 누가 쓰러졌거나, 분대가 몰아 맞았을 때 나간다', () => {
    const squad = [man('l', 'support', 4), man('b', 'heavy', 1), man('c', 'assault', 1)];
    const s = field(squad, { hpCells: true });
    s.squad[1].hp = 1;
    expect(order(s)).toBeUndefined();
    s.squad[2].hp = 1;
    expect(order(s)?.id).toBe('order_hold');
    const t = field(squad, { hpCells: true });
    down(t, 2);
    expect(order(t)?.id).toBe('order_hold');
    const late = field(squad, { hpCells: true });
    down(late, 2);
    late.command!.taken = late.stats.damageTaken; // 쓰러질 때 잃은 칸은 아래 시험에서 따로 본다
    run(late, COMMAND.hold.downedSec + 0.1);
    expect(order(late)).toBeUndefined();
    // 칸 규칙이 꺼진 런은 최대 체력의 비율로 본다
    const old = field(squad);
    old.squad[1].hp = old.squad[1].maxHp * COMMAND.hold.lowFrac;
    old.squad[2].hp = old.squad[2].maxHp * COMMAND.hold.lowFrac + 1;
    expect(order(old)).toBeUndefined();
    old.squad[2].hp -= 1;
    expect(order(old)?.id).toBe('order_hold');
  });

  it.each([true, false])('버텨라: 분대가 5초 안에 두 칸을 잃으면 나가고, 5초가 지난 손실은 세지 않는다 (칸 규칙 %s)', (cells) => {
    const { lossCells, lossSec } = COMMAND.hold;
    expect([lossCells, lossSec]).toEqual([2, 5]);
    const start = () => {
      const s = field([man('l', 'support', 4), man('b', 'heavy', 1), man('c', 'assault', 1)], cells ? { hpCells: true } : {});
      for (const m of s.squad) if (!cells) m.hp = m.maxHp = 1000;
      return s;
    };
    // 칸 규칙이 꺼진 런은 한 칸을 체력 hpPerCell 로 본다. 방어로 줄어도 넘게 넉넉히 맞힌다
    const lose = (s: RunState, i: number): void => hit(s, i, cells ? 5 : s.balance.hpCells.hpPerCell * 1.2);
    const one = start();
    lose(one, 1);
    expect(order(one)).toBeUndefined();
    lose(one, 2);
    expect(order(one)?.id).toBe('order_hold');
    const slow = start();
    lose(slow, 1);
    run(slow, lossSec + 0.1);
    lose(slow, 2);
    expect(order(slow)).toBeUndefined();
  });

  it.each([true, false])('버텨라: 도는 동안 아무도 쓰러지지 않고, 대위부터는 끝날 때 가장 위험한 한 명이 회복한다 (칸 규칙 %s)', (cells) => {
    for (const rank of [4, 6] as const) {
      const s = field([man('l', 'support', rank), man('b', 'heavy', 1), man('c', 'assault', 1)], cells ? { hpCells: true } : {});
      const low = cells ? 1 : 10;
      const [l, b, c] = s.squad;
      l.kitTimer = 1e9; // 의무병의 평소 치료는 따로 본다
      b.hp = c.hp = low;
      order(s);
      s.events.length = 0;
      down(s, 2);
      expect(c).toMatchObject({ state: 'active', hp: 1 });
      expect(of(s.events, 'orderHeld')[0]).toEqual({ type: 'orderHeld', index: 2, x: c.x, y: c.y });
      run(s, 4.1);
      expect(s.command!.order).toBeNull();
      // 칸이 같으면 앞자리, 체력이 다르면 가장 적은 대원
      const healed = cells ? [2, 1] : [low, 1 + Math.round(c.maxHp * COMMAND.hold.healFrac)];
      expect([b.hp, c.hp]).toEqual(rank < 6 ? [low, 1] : healed);
      down(s, 2);
      expect(c.state).toBe('downed');
    }
  });

  it.each([true, false])('내 뒤로: 곁의 대원에게 오는 공격을 정해진 횟수만큼 기갑병 장교가 대신 받아 내고, 다 쓰면 끝난다 (칸 규칙 %s)', (cells) => {
    for (const [rank, blocks] of [[4, 2], [6, 3]] as const) {
      const s = field([man('l', 'heavy', rank, MECH), man('b', 'support', 1), man('c', 'assault', 1)], cells ? { hpCells: true } : {});
      ring(s, 10, 180);
      expect(order(s)?.id).toBe('order_cover');
      expect(s.command!.blocks).toBe(blocks);
      const [m, b, c] = s.squad;
      c.x = m.x + COMMAND.cover.reach + 30;
      const hp = s.squad.map((q) => q.hp);
      const strike = (i: number) => {
        s.events.length = 0;
        const k = s.squad[i].cells;
        if (k) k.guard = -1; // 쌓인 막기가 먼저 받지 않게 한다
        hit(s, i);
        return of(s.events, 'orderBlocked');
      };
      expect(strike(0)).toEqual([]); // 자기가 맞는 공격은 받아 내기가 아니다
      expect(strike(2)).toEqual([]); // 멀리 있는 대원
      expect(m.hp).toBeLessThan(hp[0]);
      expect(c.hp).toBeLessThan(hp[2]);
      const { charge, chargeMax } = m.mech!;
      for (let k = 1; k <= blocks; k++) {
        expect(strike(1)).toEqual([{ type: 'orderBlocked', index: 0, ally: 1, x: m.x, y: m.y, fromX: b.x, fromY: b.y, left: blocks - k }]);
        expect(of(s.events, 'mechBlock')).toHaveLength(1);
        expect(m.mech!.charge).toBe(Math.min(chargeMax, charge + k)); // 대신 맞은 것도 막아서기의 힘이 된다
      }
      expect(b.hp).toBe(hp[1]);
      expect(s.command!.order).toBeNull();
      expect(strike(1)).toEqual([]);
      expect(b.hp).toBeLessThan(hp[1]);
    }
  });

  it('정신 연결: 흩어짐이 줄고 탄이 한 명을 더 뚫으며 정신 교란에 걸리지 않는다. 대위부터 더 오래 이어진다', () => {
    for (const [rank, sec] of [[4, 5], [6, 7]] as const) {
      const s = field([man('l', 'sniper', rank, PSI), man('b', 'infantry', 1, { aim: 40 })]);
      ring(s, 12, 200);
      s.squad[1].stillTime = 1;
      const spread = aimSpread(s, s.squad[1]);
      expect([orderPierce(s), orderGuardsMind(s)]).toEqual([0, false]);
      expect(order(s)?.id).toBe('order_link');
      s.squad[1].stillTime = 1;
      expect(aimSpread(s, s.squad[1])).toBeCloseTo(spread * COMMAND.link.spreadMul, 9);
      expect([orderPierce(s), orderGuardsMind(s)]).toEqual([1, true]);
      run(s, sec - DT * 2);
      expect(s.command!.order).toBe('order_link');
      run(s, DT * 2);
      expect([orderPierce(s), orderGuardsMind(s)]).toEqual([0, false]);
    }
  });
});

describe('지휘 승계', () => {
  /** 소령 분대장, 병장, 소위, 중위 둘 */
  const squad = [man('l', 'assault', 7), man('s', 'heavy', 3), man('4', 'support', 4), man('5', 'sniper', 5), man('5b', 'assault', 5)];
  const { delaySec, firstSec, share } = COMMAND.succession;

  it('지휘관이 쓰러지면 걸려 있던 명령이 바로 끊긴다. 돌격 앞으로의 가속도 멈추지만 소형 장비의 더 긴 가속은 남는다', () => {
    for (const item of [0, 9]) {
      const s = field(squad);
      ring(s, 20, 200);
      expect(order(s)?.id).toBe('order_charge');
      if (item) s.squadFx.hasteLeft = item;
      down(s, 0);
      run(s, DT);
      expect(s.command).toMatchObject({ order: null, index: -1, left: 0 });
      expect(squadFxSpeedMul(s)).toBe(item ? COMMAND.charge.moveMul : 1);
      expect(of(record(s, delaySec - 0.1), 'commandOrder')).toEqual([]);
    }
  });

  it('잠시 뒤 활동 중인 가장 높은 장교가 이어받는다: 계급 보너스는 일부만, 첫 명령은 10초 뒤, 간격은 더 길다', () => {
    const s = field(squad);
    ring(s, 20, 200, 3);
    down(s, 0);
    expect(of(record(s, delaySec - DT), 'commandHandover')).toEqual([]);
    expect([commandingIndex(s), activeCommand(s)]).toEqual([-1, null]);
    expect(squadBarModel(s).some((m) => m.leader)).toBe(false);
    expect(of(record(s, DT * 3), 'commandHandover')).toEqual([{ type: 'commandHandover', from: 0, to: 3, back: false, x: s.squad[3].x, y: s.squad[3].y }]);
    expect(s.command).toMatchObject({ index: 3, acting: true, handover: 0 });
    expect(activeCommand(s)!.aim).toBeCloseTo(commandBonus(5)!.aim * share, 9);
    expect(squadBarModel(s).map((m) => m.leader)).toEqual([false, false, false, true, false]);
    elite(ring(s, 1, 200, 3)[0], 9000);
    expect(of(record(s, firstSec - 0.2), 'commandOrder')).toEqual([]);
    expect(of(record(s, 0.4), 'commandOrder').map((e) => [e.id, e.index])).toEqual([['order_focus', 3]]);
    expect(s.command!.cooldownMax).toBe(COMMAND.interval[5] * COMMAND.succession.intervalMul);
  });

  it('원래 분대장이 일어나면 바로 돌아오고, 대행보다 높은 다른 장교가 일어나도 대행은 바뀌지 않는다', () => {
    const s = field(squad);
    for (const i of [3, 4, 0]) down(s, i);
    run(s, delaySec + 0.1);
    expect(s.command).toMatchObject({ index: 2, acting: true });
    reviveSoldier(s, s.squad[3], 50);
    run(s, 1);
    expect(s.command!.index).toBe(2);
    reviveSoldier(s, s.squad[0], 50);
    expect(of(record(s, DT), 'commandHandover')).toEqual([{ type: 'commandHandover', from: 2, to: 0, back: true, x: s.squad[0].x, y: s.squad[0].y }]);
    expect(s.command).toMatchObject({ index: 0, acting: false });
    expect(s.command!.cooldownLeft).toBeCloseTo(firstSec, 1);
    expect(activeCommand(s)).toEqual(commandBonus(7));
  });

  it('이어받는 동안 분대장이 일어나면 다른 대원이 맡지 않는다', () => {
    const s = field(squad);
    down(s, 0);
    run(s, 1);
    reviveSoldier(s, s.squad[0], 50);
    expect(of(record(s, delaySec + 1), 'commandHandover')).toMatchObject([{ from: 0, to: 0, back: true }]);
  });

  it('대행도 쓰러지면 다음 장교, 장교가 없으면 병장이 맡는다. 병장에게는 계급 보너스가 없다', () => {
    const s = field(squad);
    down(s, 0);
    run(s, delaySec + 0.1);
    down(s, 3);
    expect(of(record(s, delaySec + 0.1), 'commandHandover')).toMatchObject([{ from: 3, to: 4, back: false }]);
    down(s, 2);
    down(s, 4);
    expect(of(record(s, delaySec + 0.1), 'commandHandover')).toMatchObject([{ from: 4, to: 1, back: false }]);
    expect(activeCommand(s)).toBeNull();
    ring(s, 20, 200, 1);
    expect(order(s)).toMatchObject({ id: 'order_fire', index: 1, senior: false });
    expect(s.command!.cooldownMax).toBe(COMMAND.interval[4] * COMMAND.succession.intervalMul);
  });

  it('이어받을 대원이 없으면 한 번만 알리고 비워 두었다가, 누가 일어나면 맡는다', () => {
    const s = field([man('l', 'assault', 4), man('s', 'heavy', 3), man('c', 'support', 2)]);
    ring(s, 20, 200);
    down(s, 0);
    down(s, 1);
    const seen = record(s, 8);
    expect(of(seen, 'commandHandover')).toMatchObject([{ from: 0, to: -1, back: false }]);
    expect(of(seen, 'commandOrder')).toEqual([]);
    expect(s.command).toMatchObject({ index: -1, order: null });
    reviveSoldier(s, s.squad[1], 50);
    expect(of(record(s, 1), 'commandHandover')).toMatchObject([{ from: 0, to: 1, back: false }]);
  });

  it('임명한 분대장이 계급이 낮아도 지휘하고, 쓰러지면 가장 높은 장교가 이어받는다', () => {
    const s = field(squad, { leaderId: '4' });
    expect([commandingIndex(s), s.command!.acting]).toEqual([2, false]);
    down(s, 2);
    expect(of(record(s, delaySec + 0.1), 'commandHandover')).toMatchObject([{ from: 2, to: 0 }]);
    expect(activeCommand(s)!.aim).toBeCloseTo(commandBonus(7)!.aim * share, 9);
  });

  it('지휘하던 대원이 수송기에 타면 새로 맡지 않는다', () => {
    const s = field(squad);
    s.squad[0].state = 'extracted';
    expect(of(record(s, delaySec + 1), 'commandHandover')).toEqual([]);
    expect(commandingIndex(s)).toBe(-1);
  });
});

describe('장교가 없는 분대', () => {
  it('병장이 처음부터 지휘 대행을 맡는다: 첫 명령은 12초 뒤, 간격은 1.5배, 계급 보너스는 없다', () => {
    const s = field([man('a', 'support', 2), man('b', 'heavy', 3), man('c', 'assault', 3)]);
    expect(s.commandLeader).toBe(-1);
    expect(s.command).toMatchObject({ index: 1, acting: true });
    expect(activeCommand(s)).toBeNull();
    ring(s, 20, 200, 1);
    const seen = record(s, COMMAND.firstSec + 0.5);
    expect(of(seen, 'commandHandover')).toEqual([]);
    expect(of(seen, 'commandOrder').map((e) => [e.id, e.index, e.senior])).toEqual([['order_fire', 1, false]]);
    expect(s.command!.cooldownMax).toBe(60);
    down(s, 1);
    expect(of(record(s, COMMAND.succession.delaySec + 0.1), 'commandHandover')).toMatchObject([{ from: 1, to: 2, back: false }]);
  });
});

describe('명령이 없는 런', () => {
  const saved = structuredClone(COMMAND);
  afterEach(() => void Object.assign(COMMAND, structuredClone(saved)));

  it('켜지 않은 런, 섞인 분대, 지휘할 대원이 없는 분대에는 지휘 상태가 없고 명령도 나가지 않는다', () => {
    const officers = [man('l', 'assault', 6), man('b', 'heavy', 1)];
    const runs = [field(officers, { commandOrders: undefined }), field(officers, { squadBonus: false }), field([man('a', 'assault', 2), man('b', 'heavy', 1)])];
    for (const s of runs) {
      ring(s, 20, 150);
      down(s, 0);
      const seen = record(s, COMMAND.firstSec + 1);
      expect(s.command).toBeUndefined();
      expect([...of(seen, 'commandOrder'), ...of(seen, 'commandHandover')]).toEqual([]);
      expect(commandingIndex(s)).toBe(s.commandLeader);
    }
  });

  it('끄면 명령의 수치를 엉뚱하게 바꿔도 결과가 같고, 켜면 같은 시드 두 번이 같다', () => {
    /** 돌격병이 이끄는 분대가 40초 싸운 뒤의 처치와 대원 */
    const fight = (extra: Partial<RunLaunch> = {}) => {
      const s = digestState(11, { leaderId: 'a', ...extra }, 40);
      return JSON.stringify([s.kills, s.enemies.length, s.squad.map((m) => [m.state, m.hp, m.damageDealt, m.x, m.y])]);
    };
    const off = fight();
    const on = fight({ commandOrders: true });
    expect(fight({ commandOrders: true })).toBe(on);
    expect(on).not.toBe(off);
    Object.assign(COMMAND, { firstSec: 0.1, seniorRank: 0, interval: { 4: 1, 5: 1, 6: 1, 7: 1 } });
    Object.assign(COMMAND.charge, { count: 1, push: [99, 99] });
    expect(fight()).toBe(off);
    expect(fight({ commandOrders: true })).not.toBe(on); // 바꾼 수치가 켠 런에는 실제로 걸린다
  }, 60_000);
});

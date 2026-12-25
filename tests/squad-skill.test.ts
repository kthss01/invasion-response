// 분대 고유 스킬 (18 문서 2절, src/simulation/squadSkill.ts): 언제 나가는가, 단계마다 무엇이 달라지는가, 보스와 벽과 끝난 런.
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { INTERIORS } from '../src/content/interiors';
import { SQUAD_SKILL, SQUAD_SPECIALTIES, type SquadSpecialtyId } from '../src/content/squadSpecialties';
import { TACTIC_IDS } from '../src/content/survivorShift';
import { giveShield } from '../src/simulation/healthCells';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic } from '../src/simulation/shift';
import { setMoveInput, step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { onSkillHurt, onSkillLevelUp, skillDamageMul, updateSquadSkill } from '../src/simulation/squadSkill';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import { hitsWall } from '../src/simulation/walls';
import type { ClassId, RunLaunch, SquadPlan } from '../src/squad/contract';
import { addEnemy, DT, noFire, placeSquad, quietBalance, soldier } from './helpers';

type SkillRun = RunState & { shift: NonNullable<RunState['shift']>; squadSkill: NonNullable<RunState['squadSkill']> };
type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;

/** 누적 레벨 → 스킬 단계 1·2·3 */
const LEVEL_OF_RANK = [1, 4, 7];
const plan = (specialty: SquadSpecialtyId, level: number): SquadPlan => ({ squadId: 'q1', name: '1분대', emblem: 'spark', specialty, level });

/** 적이 저절로 나오지 않고 총과 전술의 피해도 없는 런. 피해는 고유 스킬에서만 나온다. 쿨다운은 끝나 있다 */
function ready(specialty: SquadSpecialtyId, rank = 1, more: Partial<RunLaunch> = {}, classes: ClassId[] = ['rookie', 'rookie', 'rookie'], tune = noFire): SkillRun {
  const launch: RunLaunch = {
    ...storyLaunch(CHAPTERS[0], 1, classes.map((classId, i) => soldier({ id: `t${i}`, classId })), 4),
    survivorShift: {},
    squadPlan: plan(specialty, LEVEL_OF_RANK[rank - 1]),
    ...more,
  };
  const s = createRunState(1, quietBalance(tune), launch) as SkillRun;
  for (const id of TACTIC_IDS) s.shift.tactics[id] = 0;
  s.weaponLevels.orbit = s.weaponLevels.pulse = 0;
  s.squadSkill.cooldownLeft = 0;
  return s;
}

/** 비행체 안에서 오른쪽 벽에 붙어 선 분대 */
function byWall(specialty: SquadSpecialtyId, rank: number): SkillRun {
  const s = ready(specialty, rank, { interior: INTERIORS.ship(1) });
  let { x } = s.player;
  while (!hitsWall(s, x + 60, s.player.y)) x += 10;
  placeSquad(s, x, s.player.y);
  return s;
}

/** 분대에서 (dx, dy) 떨어진 자리에 선 적. 움직이지 않고, 해치지 않고, 쉽게 죽지 않는다. 죽어도 분대 레벨은 오르지 않는다 */
function foe(s: RunState, dx: number, dy: number, more: Partial<Enemy> = {}): Enemy {
  return Object.assign(addEnemy(s, 'chaser', s.player.x + dx, s.player.y + dy), { speed: 0, contactDamage: 0, hp: 1e6, maxHp: 1e6, xp: 0, ...more });
}
/** n 마리를 (dx, dy) 둘레에 촘촘히 세운다 */
const crowd = (s: RunState, n: number, dx: number, dy: number, more: Partial<Enemy> = {}): Enemy[] => Array.from({ length: n }, (_, i) => foe(s, dx + (i % 4) * 9, dy + Math.floor(i / 4) * 9, more));

/** sec 초 동안 진행하며 나온 이벤트를 모은다 */
function play(s: RunState, sec: number, move: [number, number] = [0, 0]): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(sec * 60); i++) {
    setMoveInput(s, move[0], move[1]);
    s.events.length = 0;
    step(s);
    out.push(...s.events);
  }
  return out;
}
const only = <T extends GameEvent['type']>(evs: GameEvent[], type: T): Ev<T>[] => evs.filter((e): e is Ev<T> => e.type === type);
const blasts = (evs: GameEvent[], src: string) => only(evs, 'tacticBlast').filter((e) => e.src === src);

describe('이동 탄막 (포병 연락)', () => {
  it('첫 발동은 정해진 시간 뒤이고, 적이 모자라면 기다린다', () => {
    const s = ready('battery');
    s.squadSkill.cooldownLeft = SQUAD_SKILL.battery.firstSec;
    crowd(s, SQUAD_SKILL.battery.count - 1, 250, 0);
    expect(only(play(s, SQUAD_SKILL.battery.firstSec + 1), 'squadSkill')).toEqual([]);
    foe(s, 260, 30);
    const [ev] = only(play(s, 0.5), 'squadSkill');
    expect(ev).toMatchObject({ id: 'battery', rank: 1, radius: SQUAD_SKILL.battery.radius });
    expect(ev.tx).toBeGreaterThan(s.player.x + 400); // 적이 몰린 쪽의 끝
    expect(s.squadSkill.uses).toBe(1);
    expect(s.squadSkill.cooldownLeft).toBeGreaterThan(29);
  });

  it('포탄은 가까운 곳부터 차례로 떨어지고, 단계가 오르면 수가 늘어 양옆을 번갈아 밟고 불길이 남는다', () => {
    [6, 9, 9].forEach((n, i) => {
      const s = ready('battery', i + 1);
      const hit = crowd(s, 12, -250, 0);
      const evs = play(s, 1.9);
      const [{ tx, ty, x, y }] = only(evs, 'squadSkill');
      const len = Math.hypot(tx - x, ty - y);
      const fell = blasts(evs, 'squadShell').map((b) => ({ along: ((b.x - x) * (tx - x) + (b.y - y) * (ty - y)) / len, side: ((b.y - y) * (tx - x) - (b.x - x) * (ty - y)) / len }));
      expect(tx).toBeLessThan(x - 400); // 적이 몰린 쪽
      expect(fell).toHaveLength(n);
      fell.forEach((b, k) => {
        expect(b.along).toBeCloseTo(SQUAD_SKILL.battery.from + ((SQUAD_SKILL.battery.to - SQUAD_SKILL.battery.from) * k) / (n - 1));
        expect(b.side).toBeCloseTo(k === 0 ? 0 : SQUAD_SKILL.battery.stride[i] * (k % 2 === 0 ? 1 : -1));
      });
      expect(hit.some((e) => e.hp < e.maxHp)).toBe(true);
      expect(s.squadFx.fires).toHaveLength(i === 2 ? 9 : 0);
      if (i === 2) {
        play(s, SQUAD_SKILL.battery.fireSec[2]);
        expect(s.squadFx.fires).toHaveLength(0);
      }
    });
  });

  it('불길에 쓰러진 적은 폭발 처치로 세지 않는다 (무기 파편을 지킨다)', () => {
    const s = ready('battery', 3);
    crowd(s, 12, 250, 0);
    play(s, 1.9);
    const weak = foe(s, 250, 0, { hp: 1 });
    play(s, 0.6);
    expect(weak.alive).toBe(false);
    expect(s.killLog.explosiveKillsByEnemy).toEqual({});
  });

  it('보스만 남아도 보스 쪽으로 나간다. 보스는 밀리지 않는다', () => {
    const s = ready('battery');
    const boss = foe(s, 0, 300, { kind: 'boss' });
    const [ev] = only(play(s, 1.9), 'squadSkill');
    expect(ev.ty).toBeGreaterThan(s.player.y + 400);
    expect(boss.hp).toBeLessThan(boss.maxHp);
    expect([boss.x, boss.y]).toEqual([s.player.x, s.player.y + 300]);
  });

  it('벽 너머로는 떨어지지 않는다', () => {
    const s = byWall('battery', 2);
    crowd(s, 12, 20, 0);
    const fell = blasts(play(s, 1.9), 'squadShell');
    expect(fell.length).toBeGreaterThan(0);
    expect(fell.length).toBeLessThan(9);
    for (const b of fell) expect(hitsWall(s, b.x, b.y)).toBe(false);
  });
});

describe('돌파구 (충격 돌파)', () => {
  const c = SQUAD_SKILL.breach;
  /** 둘러싼 적. 앞쪽 길 위의 둘을 돌려준다 */
  function surround(s: RunState, more: Partial<Enemy> = {}): [Enemy, Enemy] {
    for (let i = 0; i < c.count; i++) foe(s, -40 + i, 80);
    return [foe(s, 200, 12, more), foe(s, 200, -12, more)];
  }

  it('둘러싸이면 가는 쪽의 무리를 양옆으로 가르고 분대가 빨라진다', () => {
    const none = ready('breach');
    for (let i = 0; i < c.count - 1; i++) foe(none, -40 + i, 80);
    expect(only(play(none, 1), 'squadSkill')).toEqual([]);

    const s = ready('breach');
    const [down, up] = surround(s);
    const side = foe(s, 300, 90);
    const { x, y } = s.player;
    const evs = play(s, 1 / 60, [1, 0]);
    expect(only(evs, 'squadWave')).toMatchObject([{ dirX: 1, dirY: 0, length: c.length, width: c.width[0] }]);
    const [ev] = only(evs, 'squadSkill');
    expect([ev.tx - ev.x, ev.ty - ev.y, ev.radius]).toEqual([c.length, 0, 0]);
    expect([s.squadFx.hasteLeft, s.squadFx.hasteMul]).toEqual([c.hasteSec, c.hasteMul]);
    play(s, 0.5, [1, 0]);
    expect(down.y).toBeCloseTo(y + 12 + c.push);
    expect(up.y).toBeCloseTo(y - 12 - c.push);
    expect([down.x, up.x]).toEqual([x + 200, x + 200]); // 앞뒤로는 밀지 않는다
    expect([down.hp < down.maxHp, side.hp < side.maxHp]).toEqual([true, false]);
  });

  it('멈춰 있으면 적이 가장 많은 쪽을 가른다', () => {
    const s = ready('breach');
    crowd(s, 12, 0, 90);
    const [wave] = only(play(s, 0.1), 'squadWave');
    expect(wave.dirY).toBeGreaterThan(0.9);
  });

  it('2단계부터 넓어지고 멈추며, 3단계는 등 뒤도 가른다', () => {
    [1, 2, 3].forEach((rank) => {
      const s = ready('breach', rank);
      const [e] = surround(s);
      const wide = foe(s, 200, 80);
      const back = foe(s, -200, 0);
      const waves = only(play(s, 1 / 60, [1, 0]), 'squadWave');
      expect(waves.map((w) => [Math.round(w.dirX), w.width])).toEqual([[1, c.width[rank - 1]], ...(rank === 3 ? [[-1, c.width[2]]] : [])]);
      expect(e.fx?.stunLeft ?? 0).toBe(c.stunSec[rank - 1]);
      expect(wide.hp < wide.maxHp).toBe(rank > 1);
      expect(back.hp < back.maxHp).toBe(rank === 3);
    });
  });

  it('보스와 고정된 개체는 피해만 받고 밀리거나 멈추지 않는다. 무거운 적은 덜 밀린다', () => {
    for (const more of [{ kind: 'boss' }, { fixed: true }] as Partial<Enemy>[]) {
      const s = ready('breach', 3);
      const [e] = surround(s, more);
      const at = [e.x, e.y];
      play(s, 0.5, [1, 0]);
      expect(e.hp).toBeLessThan(e.maxHp);
      expect([e.x, e.y, e.fx?.stunLeft ?? 0]).toEqual([...at, 0]);
    }
    const s = ready('breach');
    const [e] = surround(s, { variant: 'elite' });
    const { y } = e;
    play(s, 0.5, [1, 0]);
    expect(e.y - y).toBeCloseTo(c.push * s.balance.items.pushWeight.elite);
  });

  it('벽 앞에서 멈추고, 앞이 바로 벽이면 적이 많은 쪽을 가른다', () => {
    const s = byWall('breach', 1);
    for (let i = 0; i < c.count; i++) foe(s, -60 - i, 0);
    const [wave] = only(play(s, 0.1, [1, 0]), 'squadWave');
    expect(wave.dirX).toBeLessThan(-0.9);
    for (let d = 0; d < wave.length; d += 10) expect(hitsWall(s, wave.x + wave.dirX * d, wave.y + wave.dirY * d)).toBe(false);
  });
});

describe('방전 폭풍 (전격)', () => {
  const c = SQUAD_SKILL.storm;
  /** 앞쪽으로 늘어선 적 n 마리 */
  const line = (s: RunState, n: number): Enemy[] => Array.from({ length: n }, (_, i) => foe(s, 60 + i * 12, (i % 3) * 40 - 40));
  /** 분대 레벨이 level 이 되었다 (전술은 두 레벨마다 고른다) */
  const reach = (s: SkillRun, level: number): void => {
    s.shift.level = level;
    onSkillLevelUp(s);
  };

  it('전술을 고르는 레벨에 오르면 고른 직후 나간다', () => {
    const s = ready('storm');
    line(s, 12);
    s.shift.shards.push({ id: 999, x: s.player.x, y: s.player.y, value: s.shift.xpNext, alive: true, tick: -1, pulled: false });
    expect(only(play(s, 0.5), 'squadSkill')).toEqual([]);
    expect([s.shift.level, s.phase]).toEqual([2, 'levelup']); // 고르는 동안에는 멈춰 있다
    chooseTactic(s, 0);
    expect(only(play(s, 1 / 60), 'squadSkill')).toHaveLength(1);
    reach(s, 3); // 고르지 않는 레벨
    expect(only(play(s, s.squadSkill.cooldownMax + 1), 'squadSkill')).toEqual([]);
  });

  it('번개는 대원들에게서 나뉘어 뻗어 한 적을 한 번씩만 치고, 단계가 오르면 더 옮겨 붙는다', () => {
    [1, 2, 3].forEach((rank) => {
      const s = ready('storm', rank);
      const foes = line(s, 60);
      expect(only(play(s, 1), 'squadSkill')).toEqual([]);
      reach(s, 2);
      const evs = play(s, 1 / 60);
      expect(only(evs, 'squadSkill')).toMatchObject([{ id: 'storm', rank, radius: c.first }]);
      const arcs = only(evs, 'squadArc');
      expect(arcs).toHaveLength(3); // 대원 셋
      expect(arcs.map((a) => a.points.slice(0, 2))).toEqual(s.squad.map((m) => [m.x, m.y]));
      const hits = only(evs, 'enemyHit').map((h) => h.id);
      expect(hits).toHaveLength(c.targets[rank - 1]);
      expect(new Set(hits).size).toBe(hits.length);
      expect(arcs.reduce((n, a) => n + a.points.length / 2 - 1, 0)).toBe(hits.length);
      expect(foes.filter((e) => (e.fx?.stunLeft ?? 0) > 0)).toHaveLength(rank === 3 ? c.targets[2] : 0);
    });
  });

  it('정예 분대(누적 레벨 10)는 대기 시간이 주는 대신 번개가 3분의 1 더 번진다', () => {
    const s = ready('storm', 3, { squadPlan: plan('storm', 10) });
    line(s, 80);
    reach(s, 2);
    expect(only(play(s, 1 / 60), 'enemyHit')).toHaveLength((c.targets[2] * 4) / 3);
  });

  it('쿨다운 중에 오른 레벨은 하나만 기억했다가 쓴다', () => {
    const s = ready('storm');
    line(s, 12);
    reach(s, 2);
    expect(only(play(s, 1), 'squadSkill')).toHaveLength(1);
    reach(s, 4);
    reach(s, 6);
    expect(only(play(s, s.squadSkill.cooldownMax - 1.1), 'squadSkill')).toEqual([]);
    expect(only(play(s, 0.5), 'squadSkill')).toHaveLength(1);
    expect(only(play(s, s.squadSkill.cooldownMax + 1), 'squadSkill')).toEqual([]);
  });

  it('닿을 적이 없으면 기다렸다가, 적이 나타나면 나간다', () => {
    const s = ready('storm');
    reach(s, 2);
    foe(s, c.first + 200, 0); // 닿지 않는다
    expect(only(play(s, 1), 'squadSkill')).toEqual([]);
    line(s, 3);
    const evs = play(s, 0.5);
    expect(only(evs, 'squadSkill')).toHaveLength(1);
    expect(only(evs, 'enemyHit')).toHaveLength(3);
  });

  it('쓰러진 대원에게서는 뻗지 않고, 보스는 멈추지 않는다', () => {
    const s = ready('storm', 3);
    const boss = foe(s, 100, 0, { kind: 'boss' });
    line(s, 12);
    s.squad[1].state = 'downed';
    reach(s, 2);
    const evs = play(s, 1 / 60);
    expect(only(evs, 'squadArc')).toHaveLength(2);
    expect(boss.hp).toBeLessThan(boss.maxHp);
    expect(boss.fx?.stunLeft ?? 0).toBe(0);
  });

  it('벽 너머의 적에게는 옮겨 붙지 않는다', () => {
    const s = byWall('storm', 3);
    const far = foe(s, 160, 0);
    const near = foe(s, -80, 0);
    reach(s, 2);
    play(s, 1 / 60);
    expect([near.hp < near.maxHp, far.hp < far.maxHp]).toEqual([true, false]);
  });
});

describe('긴급 냉각 (빙결 봉쇄)', () => {
  const c = SQUAD_SKILL.frost;

  it('대원이 다친 순간 둘레가 얼고, 단계가 오르면 더 넓게 더 오래 언다', () => {
    [1, 2, 3].forEach((rank) => {
      const s = ready('frost', rank);
      const near = foe(s, c.radius[rank - 1] - 5, 0);
      const far = foe(s, 0, c.radius[rank - 1] + 40);
      expect(only(play(s, 1), 'squadSkill')).toEqual([]);
      damageSoldier(s, s.squad[0], 5);
      const evs = play(s, 1 / 60);
      expect(only(evs, 'squadSkill')).toMatchObject([{ id: 'frost', rank, radius: c.radius[rank - 1] }]);
      expect([near.fx!.frostLeft, near.fx!.stunLeft, near.fx!.blindLeft]).toEqual([c.sec[rank - 1], c.sec[rank - 1], c.sec[rank - 1]]);
      expect(far.fx?.frostLeft ?? 0).toBe(0);
      expect(skillDamageMul(near)).toBe(c.damageTaken);
      play(s, c.sec[rank - 1] + 0.05);
      expect([near.fx!.frostLeft, near.fx!.stunLeft, skillDamageMul(near)]).toEqual([0, 0, 1]);
    });
  });

  it('쿨다운 중에 다친 일은 잊고, 얼릴 적이 없으면 아낀다', () => {
    const s = ready('frost');
    damageSoldier(s, s.squad[0], 5);
    play(s, 0.5);
    expect([s.squadSkill.uses, s.squadSkill.pending]).toEqual([0, false]); // 멀리서 맞았다
    foe(s, 100, 0);
    onSkillHurt(s);
    play(s, 0.5);
    expect(s.squadSkill.uses).toBe(1);
    onSkillHurt(s);
    play(s, s.squadSkill.cooldownMax + 1);
    expect(s.squadSkill.uses).toBe(1);
    onSkillHurt(s);
    play(s, 0.1);
    expect(s.squadSkill.uses).toBe(2);
  });

  it('언 적은 닿아도 해치지 않는다. 보스와 고정된 개체는 얼지 않지만 피해를 더 받는다', () => {
    const s = ready('frost');
    const m = s.squad[0];
    const e = foe(s, m.x - s.player.x, m.y - s.player.y, { contactDamage: 20 });
    const boss = foe(s, 200, 0, { kind: 'boss' });
    const spire = foe(s, 0, 200, { fixed: true });
    onSkillHurt(s);
    play(s, 1);
    expect(e.fx!.stunLeft).toBeGreaterThan(0);
    expect(m.hp).toBe(m.maxHp);
    for (const o of [boss, spire]) expect([o.fx!.stunLeft ?? 0, skillDamageMul(o)]).toEqual([0, c.damageTaken]);
    play(s, 1.5);
    expect(m.hp).toBeLessThan(m.maxHp); // 풀리면 다시 해친다
  });

  it('체력 칸 규칙에서는 칸이 닳거나 보호막이 깨질 때 나간다', () => {
    for (const hit of ['shield', 'cell'] as const) {
      const s = ready('frost', 1, { hpCells: true });
      foe(s, 100, 0);
      const m = s.squad[0];
      if (hit === 'shield') giveShield(s, m);
      damageSoldier(s, m, 5);
      play(s, 0.1);
      expect(s.squadSkill.uses, hit).toBe(1);
    }
  });
});

describe('지뢰 고리 (공병)', () => {
  const c = SQUAD_SKILL.sapper;

  it('적이 다가오면 둘레에 고르게 묻고, 단계가 오르면 수가 는다', () => {
    const none = ready('sapper');
    crowd(none, c.count - 1, 200, 0);
    expect(only(play(none, 1), 'squadSkill')).toEqual([]);
    [8, 12, 12].forEach((n, i) => {
      const s = ready('sapper', i + 1);
      crowd(s, c.count, 220, 0);
      const { x, y } = s.player;
      expect(only(play(s, 0.3), 'squadSkill')).toMatchObject([{ id: 'sapper', x, y, tx: x, ty: y, radius: c.ring }]);
      const { mines } = s.squadSkill;
      expect(mines.map((m) => m.slot)).toEqual(Array.from({ length: n }, (_, k) => k));
      expect(mines[0].y).toBeCloseTo(y - c.ring); // 0 = 위쪽
      expect(mines[n / 4].x).toBeCloseTo(x + c.ring); // 시계 방향
      for (const m of mines) expect(Math.hypot(m.x - x, m.y - y)).toBeCloseTo(c.ring);
    });
  });

  it('켜진 뒤에 밟으면 그 지뢰만 터지고, 밟지 않은 지뢰는 시간이 지나면 사라진다', () => {
    const s = ready('sapper');
    crowd(s, c.count, 220, 0);
    play(s, 0.1);
    const m = s.squadSkill.mines[4]; // 아래쪽
    const e = foe(s, m.x - s.player.x, m.y - s.player.y);
    expect(blasts(play(s, c.arm - 0.1), 'squadMine')).toEqual([]);
    expect(blasts(play(s, 1), 'squadMine')).toMatchObject([{ x: m.x, y: m.y, radius: c.radius[0] }]);
    expect(e.hp).toBeLessThan(e.maxHp);
    expect(s.squadSkill.mines.map((o) => o.slot)).toEqual([0, 1, 2, 3, 5, 6, 7]);
    expect(blasts(play(s, c.lifeSec), 'squadMine')).toEqual([]);
    expect(s.squadSkill.mines).toEqual([]);
  });

  it('3단계: 하나가 터지면 양옆으로 번지며 고리가 모두 더 크게 터진다', () => {
    const s = ready('sapper', 3);
    crowd(s, c.count, 220, 0);
    play(s, 0.1);
    const { mines } = s.squadSkill;
    foe(s, mines[5].x - s.player.x, mines[5].y - s.player.y);
    const fell = blasts(play(s, c.arm + 7 * c.chainSec), 'squadMine');
    expect(fell[0].radius).toBe(c.radius[2]);
    expect(c.radius[2]).toBeGreaterThan(c.radius[1]);
    const slots = fell.map((b) => mines.find((m) => m.x === b.x && m.y === b.y)!.slot);
    expect(slots).toHaveLength(12);
    expect(slots[0]).toBe(5);
    expect(new Set(slots.slice(1, 3))).toEqual(new Set([4, 6]));
    expect(slots[11]).toBe(11); // 맞은편이 마지막
    expect(s.squadSkill.mines).toEqual([]);
  });

  it('다시 나갈 때 남은 지뢰를 치운다', () => {
    const s = ready('sapper');
    crowd(s, c.count, 220, 0);
    play(s, 0.3);
    s.squadSkill.cooldownLeft = 0;
    play(s, 0.3);
    expect(s.squadSkill.uses).toBe(2);
    expect(s.squadSkill.mines).toHaveLength(8);
  });

  it('벽 속이나 벽 너머에는 묻지 않는다', () => {
    const s = byWall('sapper', 3);
    for (let i = 0; i < c.count; i++) foe(s, -20, i * 3);
    play(s, 0.3);
    const { mines, uses } = s.squadSkill;
    expect(uses).toBe(1);
    expect(mines.length).toBeLessThan(12);
    for (const m of mines) expect(hitsWall(s, m.x, m.y)).toBe(false);
  });
});

describe('일제 사격 (사격 통제)', () => {
  const c = SQUAD_SKILL.drill;
  /** 평소 사격은 멈추고 일제 사격만 쏘는 분대 */
  function drill(rank = 1, classes: ClassId[] = ['rookie', 'rookie', 'rookie']): SkillRun {
    const s = ready('drill', rank, {}, classes, () => {});
    for (const m of s.squad) m.fireTimer = Infinity;
    return s;
  }

  it('강한 적이 보이면 모두가 0.35초마다 한 발씩 맞춰 쏘고, 단계가 오르면 횟수가 는다', () => {
    [1, 2, 3].forEach((rank) => {
      const s = drill(rank);
      crowd(s, 5, 120, 0);
      expect(only(play(s, 1), 'squadSkill')).toEqual([]);
      const elite = foe(s, 0, 300, { variant: 'elite' });
      const evs = play(s, c.gap * (c.volleys[rank - 1] + 2));
      expect(only(evs, 'squadSkill')).toMatchObject([{ id: 'drill', rank, tx: elite.x, ty: elite.y, radius: 0 }]);
      const n = c.volleys[rank - 1];
      expect(only(evs, 'squadVolley')).toMatchObject(Array.from({ length: n }, (_, i) => ({ tx: elite.x, ty: elite.y, shot: i + 1, of: n })));
      expect(only(evs, 'soldierFired')).toHaveLength(n * 3);
      expect(s.squadSkill.volley).toBeNull();
      expect(elite.hp).toBeLessThan(elite.maxHp);
    });
  });

  it('첫 발동은 기다린다. 그 뒤로 보스급이 처음 보이면 쿨다운을 기다리지 않고, 정예와 특수 개체에는 쿨다운마다 한 번씩 나간다', () => {
    const s = drill();
    s.squadSkill.cooldownLeft = 5;
    const breaker = foe(s, 200, 0, { role: 'breaker' });
    expect(only(play(s, 4.9), 'squadSkill')).toEqual([]);
    expect(only(play(s, 0.5), 'squadSkill')).toMatchObject([{ tx: breaker.x }]);
    const elite = foe(s, 0, 200, { variant: 'elite' });
    expect(only(play(s, 3), 'squadSkill')).toEqual([]);
    const boss = foe(s, 0, -200, { kind: 'boss' });
    expect(only(play(s, 0.5), 'squadSkill')).toMatchObject([{ ty: boss.y }]);
    expect(only(play(s, s.squadSkill.cooldownMax - 1), 'squadSkill')).toEqual([]);
    expect(only(play(s, 1), 'squadSkill')).toMatchObject([{ ty: boss.y }]); // 보스급은 늘 먼저
    boss.alive = false;
    expect(only(play(s, s.squadSkill.cooldownMax), 'squadSkill')).toMatchObject([{ ty: elite.y }]);
    expect(only(play(s, s.squadSkill.cooldownMax + 1), 'squadSkill')).toEqual([]); // 남은 둘은 한 번씩 겨눴다
  });

  it('강한 적이 없으면 적이 많을 때만 가장 단단한 적을 겨눈다', () => {
    const s = drill();
    crowd(s, c.count - 2, 120, 0);
    const hard = foe(s, -200, 0, { maxHp: 2e6, hp: 2e6 });
    expect(only(play(s, 1), 'squadSkill')).toEqual([]);
    foe(s, 100, 100);
    expect(only(play(s, 0.5), 'squadSkill')).toMatchObject([{ tx: hard.x, ty: hard.y }]);
  });

  it('쏠 대원이 없으면 나가지 않고, 쏘던 것도 그친다', () => {
    const s = drill();
    foe(s, 200, 0, { kind: 'boss' });
    for (const m of s.squad) m.carrying = 0;
    expect(only(play(s, 1), 'squadSkill')).toEqual([]);
    for (const m of s.squad) m.carrying = -1;
    play(s, 0.3);
    expect(s.squadSkill.volley).not.toBeNull();
    for (const m of s.squad) m.carrying = 0;
    expect(only(play(s, 1), 'squadVolley')).toEqual([]);
    expect(s.squadSkill.volley).toBeNull();
  });

  it('표적이 쓰러지면 가까운 다음 적으로 옮기고, 적이 없으면 끝난다. 처치는 쏜 대원의 것이다', () => {
    const s = drill(3);
    foe(s, 0, 200, { variant: 'elite', hp: 1 });
    const next = foe(s, 40, 230, { hp: 1 });
    foe(s, -200, 0, { hp: 1 });
    const evs = play(s, c.gap * 3 + 0.1);
    expect(only(evs, 'squadVolley').map((v) => [v.tx, v.ty])).toContainEqual([next.x, next.y]);
    play(s, 2);
    expect(s.enemies).toEqual([]);
    expect(s.squadSkill.volley).toBeNull();
    expect(s.squad.reduce((n, m) => n + m.kills, 0)).toBe(3);
  });

  it('쓰러진 대원은 쏘지 않는다. 사거리가 짧은 총도 무리 너머의 표적에 닿는다', () => {
    const s = drill(1, ['assault', 'sniper', 'rookie']);
    s.squad[2].state = 'downed';
    const wall = crowd(s, 40, 60, -40, { horde: true });
    const elite = foe(s, 500, 0, { variant: 'elite' });
    const evs = play(s, 2.5);
    expect(new Set(only(evs, 'soldierFired').map((v) => v.index))).toEqual(new Set([0, 1]));
    expect(s.squad[0].damageDealt).toBeGreaterThan(0);
    expect(only(evs, 'enemyHit').filter((h) => h.id === elite.id).length).toBeGreaterThanOrEqual(3 * 2);
    expect(wall.some((e) => e.hp < e.maxHp)).toBe(true); // 지나가며 맞힌다
  });
});

describe('공통', () => {
  it('활동 중인 대원이 없거나 진행 중이 아니면 나가지 않는다', () => {
    const s = ready('battery');
    crowd(s, 20, 200, 0);
    step(s); // 적의 자리를 해시에 넣는다
    s.squadSkill.cooldownLeft = s.squadSkill.uses = 0;
    for (const m of s.squad) m.state = 'downed';
    for (let i = 0; i < 60; i++) updateSquadSkill(s, DT);
    expect(s.squadSkill.uses).toBe(0);
    for (const m of s.squad) m.state = 'active';
    s.phase = 'ended';
    for (let i = 0; i < 60; i++) updateSquadSkill(s, DT);
    expect(s.squadSkill.uses).toBe(0);
    s.phase = 'playing';
    for (let i = 0; i < 60; i++) updateSquadSkill(s, DT);
    expect(s.squadSkill.uses).toBe(1);
  });

  it('누적 레벨 10이면 모든 스킬의 쿨다운이 짧다', () => {
    for (const d of SQUAD_SPECIALTIES) expect(ready(d.id, 3, { squadPlan: plan(d.id, 10) }).squadSkill.cooldownMax, d.id).toBeCloseTo(d.skill.cooldownSec * 0.75);
  });

  it('여섯 특기 모두 같은 시드면 같은 결과다', () => {
    for (const { id } of SQUAD_SPECIALTIES) {
      const once = () => {
        const s = ready(id, 3, { hpCells: true }, ['assault', 'heavy', 'sniper'], () => {});
        for (let i = 0; i < 90; i++) addEnemy(s, i % 9 === 0 ? 'brute' : 'chaser', s.player.x + Math.cos(i) * (90 + i * 3), s.player.y + Math.sin(i) * (90 + i * 3));
        for (let i = 0; i < 8 * 60; i++) {
          if (s.phase === 'levelup') chooseTactic(s, 0);
          setMoveInput(s, Math.cos(s.time), Math.sin(s.time));
          step(s);
        }
        return { uses: s.squadSkill.uses, print: JSON.stringify([s.tick, s.kills, s.squadSkill.cooldownLeft, s.enemies.map((e) => [e.id, e.x, e.y, e.hp]), s.squad.map((m) => [m.x, m.hp, m.kills])]) };
      };
      const a = once();
      expect(a.uses, id).toBeGreaterThan(0);
      expect(once().print, id).toBe(a.print);
    }
  }, 20_000); // 짧은 전투를 열두 번 돈다

  it('특기가 없거나 뱀서 전환이 꺼진 런에서는 레벨이 오르거나 다쳐도 아무 일이 없다', () => {
    for (const more of [{ squadPlan: undefined }, { survivorShift: undefined }]) {
      const s = createRunState(1, quietBalance(noFire), { ...storyLaunch(CHAPTERS[0], 1, [soldier()], 4), survivorShift: {}, squadPlan: plan('frost', 7), ...more });
      expect(s.squadSkill ?? null).toBeNull();
      crowd(s, 20, 80, 0);
      onSkillLevelUp(s);
      damageSoldier(s, s.squad[0], 5);
      const evs = play(s, 1);
      expect(evs.filter((e) => e.type.startsWith('squad') && e.type !== 'squadLevelUp')).toEqual([]);
      expect(s.enemies.every((e) => e.hp === e.maxHp && (e.fx?.stunLeft ?? 0) === 0)).toBe(true);
    }
  });
});

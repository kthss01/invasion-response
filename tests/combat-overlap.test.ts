// 병과·분대·지휘·기갑·감응이 서로 만날 때 (docs/reviews/2026-12-25-identity-overhaul-review.md 17번부터). 한 규칙만 볼 때는 맞지만 겹치면 어긋나던 것들이다.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { SQUAD_SKILL, type SquadSpecialtyId } from '../src/content/squadSpecialties';
import { TACTIC_IDS } from '../src/content/survivorShift';
import { hasteSquad, squadFxSpeedMul } from '../src/simulation/abilities';
import { createBreaker } from '../src/simulation/breakers';
import { spawnChapterBoss } from '../src/simulation/chapterThreats';
import { createController } from '../src/simulation/controllers';
import { stunEnemy } from '../src/simulation/crowdControl';
import { callDropship } from '../src/simulation/dropship';
import { storyLaunch } from '../src/simulation/launch';
import { softenTouch } from '../src/simulation/shiftHorde';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import type { DeployedSoldier, RunLaunch } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, soldier } from './helpers';

const man = (id: string, opts: Partial<DeployedSoldier> = {}): DeployedSoldier => soldier({ id, ...opts });
const three = (): DeployedSoldier[] => ['a', 'b', 'c'].map((id) => man(id));
const suit = (id: string, opts: Partial<DeployedSoldier> = {}): DeployedSoldier => man(id, { classId: 'assault', rank: 1, mech: { suit: 1, picks: [] }, ...opts });

/** 캠페인처럼 뱀서 전환을 켠 런. 적은 저절로 나오지 않고 총과 전술은 해치지 않는다. 고유 스킬은 castNow 로 부를 때만 나간다 */
function field(squad: DeployedSoldier[], more: Partial<RunLaunch> = {}, specialty?: SquadSpecialtyId): RunState {
  const launch: RunLaunch = { ...storyLaunch(CHAPTERS[0], 1, squad, 4), survivorShift: {}, ...(specialty ? { squadPlan: { squadId: 'q1', name: '1분대', emblem: 'spark', specialty, level: 7 } } : {}), ...more };
  const s = createRunState(1, quietBalance(noFire), launch, CHAPTERS[0]);
  for (const id of TACTIC_IDS) s.shift!.tactics[id] = 0;
  s.weaponLevels.orbit = s.weaponLevels.pulse = 0;
  if (s.squadSkill) s.squadSkill.cooldownLeft = 999;
  return s;
}

function castNow(s: RunState): void {
  Object.assign(s.squadSkill!, { cooldownLeft: 0, checkLeft: 0 });
}

function foe(s: RunState, dx: number, dy: number, more: Partial<Enemy> = {}): Enemy {
  return Object.assign(addEnemy(s, 'chaser', s.player.x + dx, s.player.y + dy), { speed: 0, contactDamage: 0, hp: 1e6, maxHp: 1e6, xp: 0, ...more });
}

/** sec 초 동안 진행하며 나온 이벤트를 모은다 */
function play(s: RunState, sec: number, each?: () => void): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(sec * 60); i++) {
    s.events.length = 0;
    step(s);
    each?.();
    out.push(...s.events);
  }
  return out;
}

const count = (evs: GameEvent[], type: GameEvent['type']): number => evs.filter((e) => e.type === type).length;

/** 막기와 보호막을 비우고 쓰러질 때까지 맞힌다 */
function down(s: RunState, i: number): void {
  const m = s.squad[i];
  for (let n = 0; n < 40 && m.state === 'active'; n++) {
    m.invuln = 0;
    if (m.cells) Object.assign(m.cells, { guard: -9, shield: 0 });
    damageSoldier(s, m, 1e6);
  }
  expect(m.state).toBe('downed');
}

describe('막기의 겹침 (17번)', () => {
  /** 많은 적을 켠 실제 수치의 런. 맨 앞 대원이 cells 칸으로 무리에게 400번 닿았을 때 칸이 닳은 횟수와 남은 막기의 최댓값 */
  const touched = (d: DeployedSoldier, threat: number, cells: number): { hurt: number; most: number } => {
    const s = createRunState(1, BALANCE, { ...storyLaunch(CHAPTERS[1], 1, [d, man('z')], threat), survivorShift: {}, hpCells: true }, CHAPTERS[1]);
    expect(s.shift!.hordeRate).toBeGreaterThan(1);
    const e = Object.assign(addEnemy(s, 'chaser', 10, 0), { horde: true });
    const m = s.squad[0];
    let hurt = 0;
    let most = 0;
    for (let n = 0; n < 400; n++) {
      Object.assign(m, { hp: cells, state: 'active', invuln: 0 });
      m.cells!.shield = 0;
      softenTouch(s, m, e);
      damageSoldier(s, m, 10, false, false, 'melee');
      if (m.hp < cells) hurt++;
      most = Math.max(most, m.cells!.guard);
    }
    return { hurt, most };
  };
  const heavy = man('h', { classId: 'heavy', defense: 5 });

  it('피해 감소가 겹쳐도 늘 막는 대원은 없고, 남는 막기는 1을 넘지 않는다', () => {
    for (const threat of [1, 3, 6]) {
      for (const d of [heavy, suit('m'), suit('m3', { mech: { suit: 3, picks: [] } })]) {
        const by = [1, 2, 3].map((cells) => touched(d, threat, cells));
        for (const { hurt, most } of by) {
          expect(hurt).toBeGreaterThan(0);
          expect(most).toBeLessThan(1);
        }
        expect(by[0].hurt).toBeLessThan(by[2].hurt);
      }
    }
  });

  it('피해 감소가 없는 대원은 전과 같고, 피해 감소가 큰 대원일수록 덜 닳는다', () => {
    expect(touched(man('r'), 3, 1).hurt).toBe(20);
    const [r, h, m] = [man('r'), heavy, suit('m')].map((d) => touched(d, 3, 2).hurt);
    expect(r).toBe(100);
    expect(h).toBeLessThan(r);
    expect(m).toBeLessThan(h);
  });
});

describe('이동 가속이 겹칠 때 (18번)', () => {
  /** 0.1초마다 잰 분대 이동 배율이 바뀌는 자리 [초, 배율] */
  const track = (s: RunState, sec: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < sec * 10; i++) {
      const mul = squadFxSpeedMul(s);
      if (out.at(-1)?.[1] !== mul) out.push([i / 10, mul]);
      play(s, 0.1);
    }
    return out;
  };

  it('센 가속이 끝나면 더 긴 약한 가속이 이어진다. 건 차례와 상관없다', () => {
    for (const flip of [false, true]) {
      const s = field(three());
      const calls = [() => hasteSquad(s, 10, 1.2), () => hasteSquad(s, 2.5, 1.25)];
      for (const call of flip ? calls.reverse() : calls) call();
      const seen = track(s, 11);
      expect(seen.map(([, mul]) => mul)).toEqual([1.25, 1.2, 1]);
      expect(seen[1][0]).toBeCloseTo(2.5, 0);
      expect(seen[2][0]).toBeCloseTo(10, 0);
    }
  });

  it('돌격 장교가 쓰러지면 명령의 가속만 거두고 장비와 스킬의 가속은 남는다', () => {
    const s = field([man('o', { classId: 'assault', rank: 6 }), ...three()], { commandOrders: true });
    for (let i = 0; i < 10; i++) foe(s, 90 * Math.cos(i), 90 * Math.sin(i));
    play(s, 0.1);
    Object.assign(s.command!, { cooldownLeft: 0, checkLeft: 0 });
    play(s, 0.1);
    expect(s.command!.order).toBe('order_charge');
    hasteSquad(s, 1, 1.25);
    down(s, 0);
    play(s, 0.1);
    expect(squadFxSpeedMul(s)).toBe(1.25);
    play(s, 1);
    expect(squadFxSpeedMul(s)).toBe(1);
    hasteSquad(s, 2, 1.2);
    expect(squadFxSpeedMul(s)).toBe(1.2);
  });
});

describe('멈춘 특수 개체 (19번)', () => {
  it('언 돌파체는 돌진을 예고하지 않고, 풀린 뒤에 예고한다', () => {
    const s = field(three(), {}, 'frost');
    const e = Object.assign(createBreaker(s, s.player.x + 150, s.player.y), { hp: 1e6, maxHp: 1e6 });
    e.breach!.timer = 0.3;
    play(s, 0.05);
    stunEnemy(s, e, 2.6, true);
    const stop = e.fx!.stunLeft!;
    expect(stop).toBeGreaterThan(1);
    const x = e.x;
    expect(count(play(s, stop - 0.05), 'breakerAim')).toBe(0);
    expect(e.x).toBe(x);
    expect(count(play(s, 0.4), 'breakerAim')).toBe(1);
  });

  it('언 통제체는 정신 교란을 시작하지 않고, 풀린 뒤에 시작한다', () => {
    const s = field(three(), {}, 'frost');
    const e = Object.assign(createController(s, s.player.x + 150, s.player.y), { hp: 1e6, maxHp: 1e6 });
    e.mind!.timer = 0.3;
    play(s, 0.05);
    stunEnemy(s, e, 2.6, true);
    const stop = e.fx!.stunLeft!;
    expect(count(play(s, stop - 0.05), 'mindAim')).toBe(0);
    expect(count(play(s, 0.4), 'mindAim')).toBe(1);
  });
});

describe('흰빛 막을 두른 보스 (20번)', () => {
  const warded = (s: RunState): Enemy => {
    const b = spawnChapterBoss(s, 'overseer', s.player.x + 150, s.player.y);
    Object.assign(b, { speed: 0, contactDamage: 0 });
    b.ai!.wardLeft = 3;
    return b;
  };

  it('일제 사격은 막이 걷히기를 기다렸다가 처음 보는 보스로 겨눈다', () => {
    const s = field(three(), {}, 'drill');
    const b = warded(s);
    play(s, 0.05);
    castNow(s);
    expect(count(play(s, 2.5), 'squadSkill')).toBe(0);
    play(s, 1);
    expect(s.squadSkill!.uses).toBe(1);
    expect(s.squadSkill!.volley!.target).toBe(b);
  });

  it('정신 파열은 막이 있는 보스에게 쓰지 않는다', () => {
    const s = field([man('p', { will: 200, psi: { level: 1, picks: [] } }), ...three()]);
    const b = warded(s);
    expect(count(play(s, 2.5), 'psiCast')).toBe(0);
    const { hp } = b;
    expect(count(play(s, 1), 'psiCast')).toBe(1);
    expect(b.hp).toBeLessThan(hp);
  });
});

describe('일제 사격 도중에 나타난 보스급 (21번)', () => {
  it('쏘던 사격을 마친 뒤에 새 보스급을 겨눈다. 셋이 함께 나와도 저마다 끝까지 맞는다', () => {
    const s = field(three(), {}, 'drill');
    foe(s, 150, 0, { elite: 'commander' as never });
    play(s, 0.05);
    castNow(s);
    const evs = play(s, 1);
    expect(count(evs, 'squadSkill')).toBe(1);
    for (const [x, y] of [[0, 150], [-150, 0]]) foe(s, x, y, { elite: 'commander' as never });
    evs.push(...play(s, 8));
    const { volleys } = SQUAD_SKILL.drill;
    const shots = evs.flatMap((e) => (e.type === 'squadVolley' ? [`${Math.round(e.tx - s.player.x)},${Math.round(e.ty - s.player.y)}`] : []));
    expect(count(evs, 'squadSkill')).toBe(3);
    expect(shots).toHaveLength(volleys[2] * 3);
    expect(new Set(shots).size).toBe(3);
  });
});

describe('수송기와 쓰러진 기갑병 (22번)', () => {
  /** 착륙한 수송기 곁에서 기갑병이 쓰러졌고 다른 대원이 손이 닿는 자리에 있다. 이륙할 때까지 진행한다 */
  const evacuate = (mates: DeployedSoldier[], wait?: number): { s: RunState; evs: GameEvent[] } => {
    const s = field([suit('m'), ...mates]);
    const ship = callDropship(s, 'objective')!;
    for (let n = 0; n < 4000 && ship.phase === 'inbound'; n++) step(s);
    expect(ship.phase).toBe('landed');
    const at = { x: ship.x, y: ship.y };
    s.squad.forEach((m, i) => Object.assign(m, i === 0 ? at : { x: at.x + 28 * Math.cos(i), y: at.y + 28 * Math.sin(i) }));
    Object.assign(s.player, at);
    down(s, 0);
    if (wait !== undefined) ship.waitUntilTick = s.tick + Math.round(wait * 60);
    return { s, evs: play(s, 8) };
  };

  it('기갑병을 빼내는 대원은 마친 뒤에 업고 탄다', () => {
    for (const mates of [[man('b')], three()]) {
      const { s, evs } = evacuate(mates);
      expect(count(evs, 'mechEjected')).toBe(1);
      expect(count(evs, 'soldierLeftBehind')).toBe(0);
      expect(s.squad.map((m) => m.state)).toEqual(s.squad.map(() => 'extracted'));
    }
  });

  it('의무병이 곁에 있으면 기갑병을 일으켜 함께 탄다', () => {
    const { s, evs } = evacuate([man('h', { classId: 'support', rank: 1 })]);
    expect(count(evs, 'mechRepaired')).toBe(1);
    expect(s.squad.map((m) => m.state)).toEqual(['extracted', 'extracted']);
    expect(s.squad[0].mech!.lost).toBe(false);
  });

  it('빼낼 시간이 남지 않았으면 기다리지 않고 태운다', () => {
    const { s, evs } = evacuate([man('b')], 2);
    expect(count(evs, 'soldierLeftBehind')).toBe(1);
    expect(s.squad.map((m) => m.state)).toEqual(['dead', 'extracted']);
  });
});

describe('쓰러진 기갑병의 출혈 (23번)', () => {
  it('전장 응급의 느린 출혈은 기갑병에게도 똑같이 걸린다', () => {
    const lost = (d: DeployedSoldier, aid: number): number => {
      const s = field([d, man('b')]);
      s.shift!.tactics.fieldAid = aid;
      down(s, 0);
      Object.assign(s.squad[1], { x: 900, y: 900 });
      const from = s.squad[0].bleed;
      play(s, 1, () => Object.assign(s.squad[1], { x: 900, y: 900 }));
      return from - s.squad[0].bleed;
    };
    for (const aid of [0, 3]) expect(lost(suit('m'), aid)).toBeCloseTo(lost(man('r'), aid), 2);
    expect(lost(suit('m'), 3)).toBeLessThan(lost(suit('m'), 0) * 0.9);
  });
});

describe('화염 방사의 불탄 자리 (24번)', () => {
  it('불탄 자리에서 쓰러진 적은 폭발 처치로 세지 않는다', () => {
    const s = field([suit('m', { mech: { suit: 1, picks: ['mech_flamer'] } }), man('b')]);
    for (let i = 0; i < 24; i++) foe(s, 60 + (i % 6) * 22, (Math.floor(i / 6) - 1.5) * 24);
    let burnt = 0;
    play(s, 12, () => {
      if (s.squadFx.fires.length === 0) return;
      s.enemies.forEach((e) => (e.hp = Math.min(e.hp, 40))); // 불길이 지나간 뒤 남은 불에 쓰러질 만큼만 남긴다
      burnt = Math.max(burnt, s.squadFx.fires.length);
    });
    expect(burnt).toBeGreaterThan(0);
    expect(s.kills).toBeGreaterThan(0);
    expect(Object.values(s.killLog.explosiveKillsByEnemy).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

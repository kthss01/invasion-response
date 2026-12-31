// 본부 지원 (19 문서 4절, src/simulation/squadSkill.ts): 언제 나가는가, 먼저 부르기, 단계마다 무엇이 느는가, 벽과 끝난 런.
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { INTERIORS } from '../src/content/interiors';
import { SQUAD_SKILL, SQUAD_SPECIALTIES, type SquadSpecialtyId } from '../src/content/squadSpecialties';
import { TACTIC_IDS } from '../src/content/survivorShift';
import { queueCommand } from '../src/simulation/commands';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic } from '../src/simulation/shift';
import { setMoveInput, step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { supportBlock } from '../src/simulation/squadSkill';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import { hitsWall } from '../src/simulation/walls';
import type { ClassId, RunLaunch, SquadPlan } from '../src/squad/contract';
import { addEnemy, noFire, placeSquad, quietBalance, soldier } from './helpers';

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
const blasts = (evs: GameEvent[], src: string) => only(evs, 'squadBlast').filter((e) => e.src === src);

/** 플레이어가 부른 뒤 sec 초 */
function call(s: RunState, sec: number, move: [number, number] = [0, 0]): GameEvent[] {
  queueCommand(s, { type: 'callSupport' });
  return play(s, sec, move);
}

describe('저절로 나가기와 먼저 부르기', () => {
  it('준비되고 조건이 맞아도 잠깐 기다린 뒤 저절로 나간다. 그사이에 부르면 바로 나간다', () => {
    const wait = ready('battery');
    crowd(wait, SQUAD_SKILL.battery.count, 200, 0);
    expect(only(play(wait, SQUAD_SKILL.holdSec - 0.2), 'squadSkill')).toEqual([]);
    expect(only(play(wait, 0.6), 'squadSkill')).toMatchObject([{ id: 'battery', called: false }]);
    const early = ready('battery');
    crowd(early, 1, 200, 0); // 한 명뿐이어도 부를 수 있다
    play(early, 0.05);
    expect(only(call(early, 0.05), 'squadSkill')).toMatchObject([{ id: 'battery', called: true }]);
    expect(early.squadSkill.cooldownLeft).toBeGreaterThan(early.squadSkill.cooldownMax - 0.1);
  });

  it('쿨다운 중이거나 적이 없으면 불러도 나가지 않고 쿨다운도 쓰지 않는다. 보급과 진지는 적이 없어도 된다', () => {
    const s = ready('storm');
    expect(supportBlock(s)).toBe('noEnemy');
    expect(only(call(s, 0.1), 'squadSkillDenied')).toMatchObject([{ reason: 'noEnemy' }]);
    expect(s.squadSkill).toMatchObject({ uses: 0, cooldownLeft: 0 });
    s.squadSkill.cooldownLeft = 5;
    expect(only(call(s, 0.1), 'squadSkillDenied')).toMatchObject([{ reason: 'cooldown' }]);
    for (const id of ['frost', 'sapper'] as const) expect(only(call(ready(id), 0.1), 'squadSkill'), id).toHaveLength(1);
  });

  it('적이 모자라면 저절로 나가지 않지만, 보스급이 있으면 나간다. 흰빛 막을 두른 동안은 기다린다', () => {
    const s = ready('storm');
    crowd(s, 3, 200, 0);
    expect(only(play(s, 4), 'squadSkill')).toEqual([]);
    const boss = foe(s, 220, 0, { captureHp: 1, ai: { wardLeft: 1 } as never });
    expect(only(play(s, 0.5), 'squadSkill')).toEqual([]);
    boss.ai!.wardLeft = 0;
    expect(only(play(s, 1), 'squadSkill')).toHaveLength(1);
  });
});

describe('공중 폭격', () => {
  it('예고한 뒤 분대 앞을 가로지르는 띠로 차례차례 떨어진다. 단계마다 한 줄씩 는다', () => {
    const c = SQUAD_SKILL.storm;
    for (const rank of [1, 2, 3]) {
      const s = ready('storm', rank);
      crowd(s, 20, 260, 0);
      play(s, 0.05);
      const { x, y } = s.player;
      expect(blasts(call(s, c.warn - 0.05), 'bomb')).toEqual([]);
      expect(s.squadSkill.passes).toHaveLength(rank);
      const fell = blasts(play(s, c.pass + 0.6), 'bomb');
      expect(fell).toHaveLength(c.bombs * rank);
      expect(Math.max(...fell.map((b) => b.y)) - Math.min(...fell.map((b) => b.y))).toBeGreaterThan(c.length * 0.8); // 바라보는 쪽과 직각
      expect(Math.min(...fell.map((b) => Math.hypot(b.x - x, b.y - y)))).toBeGreaterThan(c.near - 20); // 분대를 덮지 않는다
      expect(s.squad.every((m) => m.hp === m.maxHp)).toBe(true);
    }
  });

  it('띠가 불타는 동안 들어선 적도 덴다', () => {
    const c = SQUAD_SKILL.storm;
    const s = ready('storm');
    crowd(s, 1, 260, 0);
    play(s, 0.05);
    call(s, c.warn + c.pass + 0.3);
    const late = foe(s, 260, 60);
    play(s, 0.6);
    expect(late.hp).toBeLessThan(late.maxHp);
    play(s, c.burnSec[0]);
    expect(s.squadSkill.burns).toEqual([]);
  });

  it('실내에서는 벽 속에 떨어지지 않는다', () => {
    const s = byWall('storm', 3);
    crowd(s, 6, -60, 0);
    play(s, 0.05);
    const fell = blasts(call(s, 3), 'bomb');
    expect(fell.length).toBeGreaterThan(0);
    expect(fell.every((b) => !hitsWall(s, b.x, b.y))).toBe(true);
    expect(fell.every((b) => Math.hypot(b.x - s.player.x, b.y - s.player.y) > SQUAD_SKILL.storm.radius)).toBe(true); // 분대 발밑은 비운다
  });
});

describe('포병 사격', () => {
  it('몰린 곳에 잇달아 떨어지고, 도중에 무리가 바뀌면 새로 몰린 곳을 두들긴다', () => {
    const c = SQUAD_SKILL.battery;
    const s = ready('battery');
    const first = crowd(s, 16, 220, 0);
    play(s, 0.05);
    const early = blasts(call(s, c.warn + c.stagger * 3), 'shell');
    expect(early.length).toBeGreaterThan(1);
    expect(early.every((b) => b.x > s.player.x)).toBe(true);
    for (const e of first) e.alive = false;
    crowd(s, 16, -220, 0);
    const later = blasts(play(s, c.warn + c.stagger * c.shells[0]), 'shell');
    expect(later.some((b) => b.x < s.player.x)).toBe(true);
  });
});

describe('겨누는 자리', () => {
  it('폭격과 포격은 화면 밖에 더 많이 몰려 있어도 화면 안의 무리를 먼저 겨눈다. 화면 안에 적이 없으면 먼 곳을 겨눈다', () => {
    const { view } = SQUAD_SKILL;
    for (const id of ['storm', 'battery'] as const) {
      const aim = (near: boolean): number => {
        const s = ready(id);
        crowd(s, 30, 0, 360); // 화면 아래 끝, 전술 바 밑
        if (near) crowd(s, 8, 0, 180);
        play(s, 0.05);
        const [cast] = only(call(s, 0.1), 'squadSkill');
        return cast.ty - s.player.y;
      };
      expect(aim(true)).toBeLessThanOrEqual(view.y);
      expect(aim(false)).toBeGreaterThan(view.y);
    }
  });
});

describe('드론 떼', () => {
  it('단계마다 느는 드론이 저마다 다른 적에게 파고들고, 보스급에는 여럿이 몰린다', () => {
    const c = SQUAD_SKILL.drill;
    for (const rank of [1, 2, 3]) {
      const s = ready('drill', rank);
      const boss = foe(s, 250, 0, { captureHp: 1 });
      const pack = Array.from({ length: 30 }, (_, i) => foe(s, Math.cos(i) * 260, Math.sin(i) * 260));
      play(s, 0.05);
      expect(blasts(call(s, c.rally - 0.1), 'drone')).toEqual([]);
      expect(s.squadSkill.drones).toHaveLength(c.drones[rank - 1]);
      const evs = play(s, 7);
      expect(blasts(evs, 'drone')).toHaveLength(c.drones[rank - 1]);
      expect(blasts(evs, 'drone').filter((b) => Math.hypot(b.x - boss.x, b.y - boss.y) < 60).length).toBeGreaterThanOrEqual(3);
      expect(pack.filter((e) => e.hp < e.maxHp).length).toBeGreaterThan(5);
    }
  });
});

describe('무장 헬기 엄호', () => {
  it('와서 분대 둘레를 돌며 쏘다가 떠난다. 높은 단계는 오래 머물고 로켓을 쏜다', () => {
    const c = SQUAD_SKILL.breach;
    for (const rank of [1, 3]) {
      const s = ready('breach', rank);
      crowd(s, 12, 120, 0);
      play(s, 0.05);
      expect(only(call(s, c.arrive - 0.1), 'squadGun')).toEqual([]);
      const evs = play(s, c.sec[rank - 1]);
      expect(only(evs, 'squadGun').length).toBeGreaterThan((c.sec[rank - 1] / c.gap) * c.streams[rank - 1] * 0.8);
      expect(blasts(evs, 'rocket').length > 0).toBe(rank === 3);
      expect(Math.hypot(s.squadSkill.heli!.x - s.player.x, s.squadSkill.heli!.y - s.player.y)).toBeGreaterThan(c.orbit * 0.7);
      play(s, c.leave + 0.3);
      expect(s.squadSkill.heli).toBeNull();
    }
  });

  it('실내에서는 벽 안쪽에서 돈다', () => {
    const s = byWall('breach', 1);
    crowd(s, 6, -50, 0);
    play(s, 0.05);
    call(s, 1.5);
    for (let i = 0; i < 40; i++) {
      play(s, 0.1);
      expect(hitsWall(s, s.squadSkill.heli!.x, s.squadSkill.heli!.y)).toBe(false);
    }
  });
});

describe('보급 투하', () => {
  it('상자가 닿으면 전원 탄창이 차고 한동안 탄이 줄지 않으며, 다친 대원부터 낫는다', () => {
    const c = SQUAD_SKILL.frost;
    const s = ready('frost', 1);
    crowd(s, 8, 160, 0);
    for (const m of s.squad) m.ammo = 1;
    s.squad[1].hp = s.squad[1].maxHp * 0.3;
    play(s, 0.02);
    call(s, c.fall + 0.05);
    expect(s.squad.map((m) => m.ammo)).toEqual(s.squad.map((m) => m.magazine));
    expect(s.squad[1].hp).toBeGreaterThan(s.squad[1].maxHp * 0.3);
    const evs = play(s, c.sec[0] - 0.3);
    expect(only(evs, 'soldierFired').length).toBeGreaterThan(20);
    expect(s.squad.map((m) => m.ammo)).toEqual(s.squad.map((m) => m.magazine));
    play(s, 1.5);
    expect(s.squad.some((m) => m.ammo < m.magazine || m.reloading)).toBe(true);
  });

  it('준비된 뒤 대원이 다치면 저절로 온다. 쿨다운 중에 다친 일은 잊는다. 단계마다 상자가 는다', () => {
    const s = ready('frost', 3);
    s.squadSkill.cooldownLeft = 0.5;
    play(s, 0.1);
    damageSoldier(s, s.squad[0], 5);
    expect(only(play(s, 4), 'squadSkill')).toEqual([]);
    s.squad[0].invuln = 0;
    damageSoldier(s, s.squad[0], 5);
    expect(only(play(s, 0.5), 'squadSkill')).toHaveLength(1);
    expect(s.squadSkill.crates).toHaveLength(3);
  });
});

describe('방어 진지', () => {
  it('지뢰와 모래주머니와 거치대가 놓였다가 사라진다. 단계마다 수가 는다', () => {
    const c = SQUAD_SKILL.sapper;
    for (const rank of [1, 2, 3]) {
      const s = ready('sapper', rank);
      call(s, 0.05);
      const post = s.squadSkill.post!;
      expect([post.mines.length, post.bags.length, post.guns.length]).toEqual([c.mines[rank - 1], c.bags[rank - 1], c.guns[rank - 1]]);
      play(s, c.build + c.lifeSec + 0.1);
      expect(s.squadSkill.post).toBeNull();
    }
  });

  it('거치대는 저마다 쏘고, 밟힌 지뢰는 한 번 터지고, 모래주머니는 적탄을 막는다', () => {
    const c = SQUAD_SKILL.sapper;
    const s = ready('sapper', 1);
    call(s, c.build + 0.1);
    const post = s.squadSkill.post!;
    const far = foe(s, 240, 0);
    const [bag] = post.bags;
    s.enemyShots.push({ x: bag.x, y: bag.y, vx: 0, vy: 0, radius: 4, damage: 5, travelLeft: 100, alive: true });
    const n = post.mines.length;
    foe(s, post.mines[0].x - s.player.x, post.mines[0].y - s.player.y);
    const evs = play(s, 0.5);
    expect(only(evs, 'squadGun').length).toBeGreaterThan(1);
    expect(far.hp < far.maxHp || s.enemies.some((e) => e.hp < e.maxHp)).toBe(true);
    expect(blasts(evs, 'mine')).toHaveLength(1);
    expect(post.mines).toHaveLength(n - 1);
    expect(s.enemyShots).toHaveLength(0);
  });
});

describe('공통', () => {
  it('지원이 쓰러뜨린 수는 따로 세고 대원의 기록에 넣지 않는다', () => {
    const s = ready('storm');
    crowd(s, 12, 260, 0, { hp: 1, maxHp: 1 });
    play(s, 0.05);
    call(s, 3);
    expect(s.squadSkill.kills).toBeGreaterThan(5);
    expect(s.squadSkill.kills).toBe(s.kills);
    expect(s.squad.every((m) => m.kills === 0)).toBe(true);
  });

  it('활동 중인 대원이 없으면 나가지 않는다', () => {
    const s = ready('battery');
    crowd(s, 20, 200, 0);
    play(s, 0.02);
    for (const m of s.squad) m.state = 'downed';
    expect(supportBlock(s)).toBe('noSquad');
  });

  it('누적 레벨 10이면 모든 지원의 쿨다운이 짧다', () => {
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

  it('특기가 없거나 뱀서 전환이 꺼진 런에서는 불러도, 다쳐도 아무 일이 없다', () => {
    for (const more of [{ squadPlan: undefined }, { survivorShift: undefined }]) {
      const s = createRunState(1, quietBalance(noFire), { ...storyLaunch(CHAPTERS[0], 1, [soldier()], 4), survivorShift: {}, squadPlan: plan('frost', 7), ...more });
      expect(s.squadSkill ?? null).toBeNull();
      crowd(s, 20, 80, 0);
      damageSoldier(s, s.squad[0], 5);
      const evs = call(s, 1);
      expect(evs.filter((e) => e.type.startsWith('squad') && e.type !== 'squadLevelUp')).toEqual([]);
    }
  });
});

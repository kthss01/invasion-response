// 분대 고유 스킬 (18 문서 2절, src/simulation/squadSkill.ts): 언제 나가는가, 단계마다 무엇이 달라지는가, 보스와 벽과 끝난 런.
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { INTERIORS } from '../src/content/interiors';
import { SQUAD_SKILL, type SquadSpecialtyId } from '../src/content/squadSpecialties';
import { TACTIC_IDS } from '../src/content/survivorShift';
import { storyLaunch } from '../src/simulation/launch';
import { setMoveInput, step } from '../src/simulation/simulation';
import { updateSquadSkill } from '../src/simulation/squadSkill';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import { hitsWall } from '../src/simulation/walls';
import type { ClassId, RunLaunch } from '../src/squad/contract';
import { addEnemy, DT, noFire, placeSquad, quietBalance, soldier } from './helpers';

type SkillRun = RunState & { shift: NonNullable<RunState['shift']>; squadSkill: NonNullable<RunState['squadSkill']> };
type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;

/** 누적 레벨 → 스킬 단계 1·2·3 */
const LEVEL_OF_RANK = [1, 4, 7];

/** 적이 저절로 나오지 않고 총과 전술의 피해도 없는 런. 피해는 고유 스킬에서만 나온다. 쿨다운은 끝나 있다 */
function ready(specialty: SquadSpecialtyId, rank = 1, more: Partial<RunLaunch> = {}, classes: ClassId[] = ['rookie', 'rookie', 'rookie']): SkillRun {
  const launch: RunLaunch = {
    ...storyLaunch(CHAPTERS[0], 1, classes.map((classId, i) => soldier({ id: `t${i}`, classId })), 4),
    survivorShift: {},
    squadPlan: { squadId: 'q1', name: '1분대', emblem: 'spark', specialty, level: LEVEL_OF_RANK[rank - 1] },
    ...more,
  };
  const s = createRunState(1, quietBalance(noFire), launch) as SkillRun;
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

/** 분대에서 (dx, dy) 떨어진 자리에 선 적. 움직이지 않고, 해치지 않고, 쉽게 죽지 않는다 */
function foe(s: RunState, dx: number, dy: number, more: Partial<Enemy> = {}): Enemy {
  return Object.assign(addEnemy(s, 'chaser', s.player.x + dx, s.player.y + dy), { speed: 0, contactDamage: 0, hp: 1e6, maxHp: 1e6, ...more });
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

  it('포탄은 가까운 곳부터 차례로 떨어지고, 단계가 오르면 수가 늘고 불길이 남는다', () => {
    [6, 9, 9].forEach((n, i) => {
      const s = ready('battery', i + 1);
      const hit = crowd(s, 12, -250, 0);
      const evs = play(s, 1.9);
      const fell = blasts(evs, 'squadShell');
      expect(fell).toHaveLength(n);
      const far = fell.map((b) => Math.hypot(b.x - s.player.x, b.y - s.player.y));
      expect([...far].sort((a, b) => a - b)).toEqual(far);
      expect(far[0]).toBeCloseTo(SQUAD_SKILL.battery.from);
      expect(far[n - 1]).toBeCloseTo(SQUAD_SKILL.battery.to);
      expect(fell.every((b) => b.x < s.player.x)).toBe(true); // 적이 몰린 쪽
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
    expect(blasts(play(s, 1), 'squadMine')).toMatchObject([{ x: m.x, y: m.y, radius: c.radius }]);
    expect(e.hp).toBeLessThan(e.maxHp);
    expect(s.squadSkill.mines.map((o) => o.slot)).toEqual([0, 1, 2, 3, 5, 6, 7]);
    expect(blasts(play(s, c.lifeSec), 'squadMine')).toEqual([]);
    expect(s.squadSkill.mines).toEqual([]);
  });

  it('3단계: 하나가 터지면 양옆으로 번지며 고리가 모두 터진다', () => {
    const s = ready('sapper', 3);
    crowd(s, c.count, 220, 0);
    play(s, 0.1);
    const { mines } = s.squadSkill;
    foe(s, mines[5].x - s.player.x, mines[5].y - s.player.y);
    const slots = blasts(play(s, c.arm + 7 * c.chainSec), 'squadMine').map((b) => mines.find((m) => m.x === b.x && m.y === b.y)!.slot);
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
});

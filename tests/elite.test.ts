// 엘리트(포획 대상): 보호막 흡수·파괴·재생, 호위 소환, 제압과의 연결.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, validateChapter, type CaptureObjectiveDef, type ChapterDef } from '../src/content/chapters';
import { damageEnemy } from '../src/simulation/combat';
import { createEnemy } from '../src/simulation/enemies';
import type { CaptureObjectiveState } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';
import { capturePriorityTarget } from '../src/simulation/weapons';
import { noFire, placeSquad, quietBalance, soldier, squadRun } from './helpers';

const HZ = 60;

const DEF: CaptureObjectiveDef = {
  kind: 'capture',
  spawnTime: 1,
  baseKind: 'brute',
  hp: 900,
  speed: 0, // 위치 고정 (판정 검증용)
  contactDamage: 18,
  radius: 24,
  suppressHp: 180,
  holdRadius: 80,
  holdTime: 5,
  shield: { max: 200, regenDelay: 2, regenRate: 50 },
  summon: { interval: 4, count: 3, kind: 'runner' },
};

function chapter(def: CaptureObjectiveDef): ChapterDef {
  return { id: 'elite-test', number: 99, title: '시험', briefing: ['시험'], objective: def, timeLimit: 120, boss: { enabled: false }, radio: [] };
}

function setup(def: CaptureObjectiveDef = DEF): { s: RunState; obj: CaptureObjectiveState; t: Enemy } {
  const s = createRunState(1, quietBalance(noFire), chapter(def));
  for (const m of s.squad) m.hp = m.maxHp = 1e9;
  const obj = s.objective as CaptureObjectiveState;
  while (!obj.target) step(s);
  return { s, obj, t: obj.target };
}

describe('엘리트 보호막', () => {
  it('등장 시 보호막이 가득 차 있다', () => {
    const { t } = setup();
    expect(t.elite).toMatchObject({ shield: 200, shieldMax: 200 });
  });

  it('보호막이 먼저 흡수하고 남은 피해만 HP 로 넘어간다', () => {
    const { s, t } = setup();
    damageEnemy(s, t, 150);
    expect(t.elite!.shield).toBe(50);
    expect(t.hp).toBe(900);
    damageEnemy(s, t, 80); // 50 흡수 + 30 관통
    expect(t.elite!.shield).toBe(0);
    expect(t.hp).toBe(870);
    expect(s.events.filter((e) => e.type === 'shieldBroken').length).toBe(1);
  });

  it('보호막이 남아 있으면 제압 임계값을 넘는 피해도 HP 에 닿지 않는다', () => {
    const { s, t } = setup();
    t.hp = 181;
    damageEnemy(s, t, 150);
    expect(t.suppressed).toBe(false);
    damageEnemy(s, t, 51); // 50 흡수 + 1 → HP 180 → 제압
    expect(t.suppressed).toBe(true);
  });

  it('맞지 않은 지 regenDelay 초가 지나야 재생을 시작한다', () => {
    const { s, t } = setup();
    damageEnemy(s, t, 200);
    expect(t.elite!.shield).toBe(0);
    for (let i = 0; i < 2 * HZ - 1; i++) step(s);
    expect(t.elite!.shield).toBe(0);
    for (let i = 0; i < HZ + 1; i++) step(s);
    expect(t.elite!.shield).toBeGreaterThan(40);
    expect(t.elite!.shield).toBeLessThanOrEqual(55);
    for (let i = 0; i < 10 * HZ; i++) step(s);
    expect(t.elite!.shield).toBe(200);
  });

  it('제압되면 보호막은 재생하지 않는다', () => {
    const { s, t } = setup();
    damageEnemy(s, t, 1e9);
    expect(t.suppressed).toBe(true);
    const shield = t.elite!.shield;
    for (let i = 0; i < 5 * HZ; i++) step(s);
    expect(t.elite!.shield).toBe(shield);
  });
});

describe('엘리트 호위 소환', () => {
  it('interval 초마다 count 마리를 주변에 부른다', () => {
    const { s, t } = setup();
    const count = () => s.enemies.filter((e) => e !== t && e.kind === 'runner').length;
    for (let i = 0; i < 4 * HZ - 1; i++) step(s);
    expect(count()).toBe(0);
    step(s);
    expect(count()).toBe(3);
    for (const e of s.enemies) {
      if (e === t) continue;
      expect(Math.hypot(e.x - t.x, e.y - t.y)).toBeLessThan(80);
    }
    expect(s.events.find((e) => e.type === 'eliteSummon')).toMatchObject({ count: 3 });
  });

  it('일반 적 상한을 넘겨 부르지 않는다', () => {
    const s = createRunState(1, quietBalance((b) => {
      b.spawn.maxActive = 2;
      noFire(b);
    }), chapter(DEF));
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    for (let i = 0; i < 6 * HZ; i++) step(s);
    // 엘리트 자신(1) + 소환 1 = 상한 2
    expect(s.enemies.length).toBe(2);
  });

  it('제압되면 소환을 멈춘다', () => {
    const { s, t } = setup();
    damageEnemy(s, t, 1e9);
    for (let i = 0; i < 10 * HZ; i++) step(s);
    expect(s.enemies.length).toBe(1);
  });

  it('보호막·소환이 없는 정의도 동작한다', () => {
    const { s, t } = setup({ ...DEF, shield: undefined, summon: undefined });
    expect(t.elite!.shieldMax).toBe(0);
    damageEnemy(s, t, 100);
    expect(t.hp).toBe(800);
    for (let i = 0; i < 10 * HZ; i++) step(s);
    expect(s.enemies.length).toBe(1);
  });
});

describe('챕터 3 데이터', () => {
  it('보호막·소환이 설정되어 있고 검증을 통과한다', () => {
    const o = CHAPTERS[2].objective as CaptureObjectiveDef;
    expect(o.shield?.max).toBeGreaterThan(0);
    expect(o.summon?.count).toBeGreaterThan(0);
    expect(validateChapter(CHAPTERS[2], BALANCE)).toEqual([]);
    const bad = chapter({ ...DEF, summon: { interval: 0, count: 1.5, kind: 'brute' } });
    const errors = validateChapter(bad, BALANCE);
    expect(errors.some((e) => e.includes('summon.interval'))).toBe(true);
    expect(errors.some((e) => e.includes('summon.count'))).toBe(true);
  });
});

describe('저격병의 지휘 개체 우선 조준 (사용자 결정 2026-12-18을 분대 전환 후 저격병 규칙으로 이어 감)', () => {
  const RANGE = BALANCE.squadWeapons.sniperRifle.range;
  // 소환·보호막 없이 위치가 고정된 지휘 개체로 조준 대상만 본다.
  const AIM_DEF: CaptureObjectiveDef = { ...DEF, shield: undefined, summon: undefined };

  /** 대원 1명(병과 지정)을 두고, 지휘 개체를 왼쪽 dist 에, 호위 1기를 오른쪽 60 에 둔다. 호위가 항상 더 가깝다. */
  function aimSetup(dist: number, classId: 'sniper' | 'rookie' = 'sniper'): { s: RunState; t: Enemy; escort: Enemy; obj: CaptureObjectiveState } {
    const s = squadRun(quietBalance(), [soldier({ classId })], 1, chapter(AIM_DEF));
    s.squad[0].hp = s.squad[0].maxHp = 1e9;
    const obj = s.objective as CaptureObjectiveState;
    while (!obj.target) step(s);
    const t = obj.target;
    for (const e of s.enemies) if (e !== t) e.alive = false;
    placeSquad(s, t.x + dist, t.y);
    // 호위는 근접 위협 반경(90) 밖: 안이면 안전 규칙(12.6)으로 호위를 먼저 쏜다
    const escort = createEnemy(s, 'brute', s.player.x + 120, s.player.y);
    escort.speed = 0;
    escort.hp = escort.maxHp = 1e9;
    s.squad[0].fireTimer = 0;
    s.projectiles.length = 0;
    return { s, t, escort, obj };
  }

  /** 다음 발사 한 번의 진행 방향 x 부호 (-1: 지휘 개체 쪽, +1: 호위 쪽) */
  function nextShotDirX(s: RunState): number {
    for (let i = 0; i < HZ * 3; i++) {
      const before = s.projectiles.length;
      step(s);
      if (s.projectiles.length > before) return Math.sign(s.projectiles[s.projectiles.length - 1].vx);
    }
    throw new Error('발사하지 않음');
  }

  it('사거리 안이면 더 가까운 호위 대신 지휘 개체를 노린다', () => {
    const { s, t } = aimSetup(RANGE - 50);
    expect(capturePriorityTarget(s)).toBe(t);
    expect(nextShotDirX(s)).toBe(-1);
  });

  it('사거리 밖이면 원래대로 가장 가까운 적을 노린다', () => {
    const { s } = aimSetup(RANGE + 50);
    expect(capturePriorityTarget(s)).toBeNull();
    expect(nextShotDirX(s)).toBe(1);
  });

  it('제압된 뒤에는 가장 가까운 적으로 돌아간다', () => {
    const { s, t } = aimSetup(RANGE - 50);
    expect(nextShotDirX(s)).toBe(-1);
    damageEnemy(s, t, t.hp - t.captureHp);
    expect(t.suppressed).toBe(true);
    expect(capturePriorityTarget(s)).toBeNull();
    expect(nextShotDirX(s)).toBe(1);
  });

  it('저격병이 아니면 우선 조준하지 않는다', () => {
    const { s } = aimSetup(150, 'rookie');
    expect(capturePriorityTarget(s)).toBeNull();
    expect(nextShotDirX(s)).toBe(1);
  });
});

// 작전 목표(생존·회수·포획), 챕터 데이터, 무전, 챕터 1 동치성 검증.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import {
  CHAPTERS,
  DEFAULT_CHAPTER,
  findChapter,
  resolveChapterBalance,
  validateChapter,
  type CaptureObjectiveDef,
  type ChapterDef,
  type RecoverObjectiveDef,
} from '../src/content/chapters';
import { damageEnemy } from '../src/simulation/combat';
import type { CaptureObjectiveState, RecoverObjectiveState } from '../src/simulation/objectives';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';
import { capturePriorityTarget, findNearestEnemy } from '../src/simulation/weapons';
import { quietBalance } from './helpers';

const HZ = 60;

/** 게임플레이 상태 다이제스트 (FNV-1a). 마지막에 전투 RNG 를 1회 소비해 난수열 위치까지 비교한다. */
function digest(s: RunState): string {
  const parts: (string | number)[] = [
    s.tick, s.phase, s.player.x, s.player.y, s.player.hp, s.player.maxHp, s.level, s.xp, s.kills, s.spawnBudget,
    s.orbitAngle, s.bossSpawned ? 1 : 0, s.bossDefeated ? 1 : 0, JSON.stringify(s.outcome),
    JSON.stringify(s.weaponLevels), JSON.stringify(s.passiveLevels),
    // v0.1 에 있던 통계 필드만 같은 순서로 직렬화한다(이후 추가된 필드는 아래 동치성 테스트에서 따로 확인).
    JSON.stringify({ damageTaken: s.stats.damageTaken, peakEnemies: s.stats.peakEnemies, spawnSkipped: s.stats.spawnSkipped }),
  ];
  for (const e of s.enemies) parts.push(e.id, e.kind, e.x, e.y, e.hp);
  for (const g of s.gems) parts.push(g.x, g.y, g.value);
  for (const p of s.projectiles) parts.push(p.x, p.y);
  parts.push(s.rng.next());
  let h = 2166136261;
  const str = parts.join('|');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16) + ':' + parts.length;
}

/** 정해진 입력 패턴(1.5초마다 우·하·좌·상)과 레벨업 자동 선택으로 진행 */
function play(s: RunState, seconds: number, opts: { tank?: boolean; strong?: boolean } = {}): RunState {
  if (opts.tank) {
    s.player.hp = 1e9;
    s.player.maxHp = 1e9;
  }
  if (opts.strong) {
    s.weaponLevels = { projectile: 3, orbit: 3, pulse: 3 };
    s.passiveLevels = { speed: 3, maxHp: 3, might: 3 };
  }
  for (let i = 0; i < seconds * HZ && s.phase !== 'ended'; i++) {
    if (s.phase === 'levelup') chooseUpgrade(s, i % 3);
    const t = Math.floor(i / 90) % 4;
    setMoveInput(s, t === 0 ? 1 : t === 2 ? -1 : 0, t === 1 ? 1 : t === 3 ? -1 : 0);
    step(s);
  }
  return s;
}

/** 시험용 챕터: 자동 생성 없는 밸런스와 함께 쓰며, 보스는 기본적으로 끈다 */
function testChapter(objective: ChapterDef['objective'], extra: Partial<ChapterDef> = {}): ChapterDef {
  return {
    id: 'test',
    number: 99,
    title: '시험',
    briefing: ['시험용'],
    objective,
    timeLimit: 60,
    boss: { enabled: false },
    radio: [],
    ...extra,
  };
}

const RECOVER: RecoverObjectiveDef = {
  kind: 'recover',
  debrisCount: 3,
  debrisDistMin: 300,
  debrisDistMax: 600,
  pickupRadius: 40,
  extractionDistMin: 500,
  extractionDistMax: 700,
  extractionRadius: 90,
};

const CAPTURE: CaptureObjectiveDef = {
  kind: 'capture',
  spawnTime: 2,
  baseKind: 'brute',
  hp: 900,
  speed: 85,
  contactDamage: 18,
  radius: 24,
  suppressHp: 180,
  holdRadius: 80,
  holdTime: 5,
};

function recoverRun(seed = 1, extra: Partial<ChapterDef> = {}) {
  const s = createRunState(seed, quietBalance(), testChapter(RECOVER, extra));
  s.weaponLevels.projectile = 0;
  return { s, obj: s.objective as RecoverObjectiveState };
}

function captureRun(seed = 1, extra: Partial<ChapterDef> = {}) {
  const s = createRunState(seed, quietBalance(), testChapter(CAPTURE, extra));
  s.weaponLevels.projectile = 0; // 자동 공격이 대상을 멋대로 제압하지 않도록 끈다
  s.player.hp = s.player.maxHp = 1e9;
  return { s, obj: s.objective as CaptureObjectiveState };
}

/** 포획 대상이 등장할 때까지 진행 */
function spawnTarget(s: RunState, obj: CaptureObjectiveState): Enemy {
  while (!obj.target) step(s);
  return obj.target;
}

describe('챕터 데이터', () => {
  it('챕터 1~3이 검증을 통과하고 id·번호가 고유하다', () => {
    expect(CHAPTERS.map((c) => c.number)).toEqual([1, 2, 3]);
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
    for (const c of CHAPTERS) expect(validateChapter(c, BALANCE)).toEqual([]);
    expect(CHAPTERS.map((c) => c.objective.kind)).toEqual(['survive', 'recover', 'capture']);
    expect(DEFAULT_CHAPTER).toBe(CHAPTERS[0]);
    expect(findChapter('ch3-hunt')).toBe(CHAPTERS[2]);
  });

  it('잘못된 챕터 데이터를 잡아낸다', () => {
    const bad = testChapter({ ...CAPTURE, suppressHp: 2000, spawnTime: 90 }, { radio: [{ time: 10, text: 'a' }, { time: 5, text: '' }] });
    const errors = validateChapter(bad, BALANCE);
    expect(errors.some((e) => e.includes('suppressHp'))).toBe(true);
    expect(errors.some((e) => e.includes('엘리트 등장 시각'))).toBe(true);
    expect(errors.some((e) => e.includes('오름차순'))).toBe(true);
    expect(validateChapter(testChapter({ kind: 'survive' }), BALANCE).some((e) => e.includes('보스가 필요'))).toBe(true);
  });

  it('챕터 덮어쓰기는 원본 밸런스를 바꾸지 않는다', () => {
    const before = JSON.stringify(BALANCE);
    const ch2 = resolveChapterBalance(BALANCE, CHAPTERS[1]);
    const ch3 = resolveChapterBalance(BALANCE, CHAPTERS[2]);
    const scaled = resolveChapterBalance(BALANCE, testChapter({ kind: 'survive' }, { spawn: { weightScale: { runner: 1.5 } } }));
    expect(JSON.stringify(BALANCE)).toBe(before);
    expect(ch2.run.timeLimit).toBe(300);
    expect(ch2.spawn.schedule.some((seg) => (seg.weights.spitter ?? 0) > 0)).toBe(true);
    // 가중치 배율: runner 만 1.5배, 키 순서 유지
    expect(scaled.spawn.schedule[1].weights).toEqual({ chaser: 3, runner: 1.5 });
    expect(Object.keys(scaled.spawn.schedule[2].weights)).toEqual(['chaser', 'runner', 'brute']);
    expect(ch3.spawn.schedule.length).toBe(3);
  });
});

describe('챕터 1 동치성 (현행 v0.1)', () => {
  // 기준값은 챕터 기능을 넣기 전 코드(552e344)에서 같은 시나리오로 계산했다.
  const GOLDEN: [number, number, { tank?: boolean; strong?: boolean }, string, number, string][] = [
    [1, 90, {}, 'ab718c4a:155', 2439, 'death'],
    [42, 200, {}, 'c1078d8c:168', 3194, 'death'],
    [3, 400, { tank: true }, '837bc3de:486', 21600, 'timeout'],
    [5, 400, { tank: true, strong: true }, '316268f4:878', 21600, 'timeout'],
  ];

  it('챕터를 생략하면 덮어쓰기 없이 원본 밸런스 객체를 그대로 쓴다', () => {
    expect(resolveChapterBalance(BALANCE, CHAPTERS[0])).toBe(BALANCE);
    const s = createRunState(1);
    expect(s.balance).toBe(BALANCE);
    expect(s.chapter).toBe(CHAPTERS[0]);
    expect(s.objective).toEqual({ kind: 'survive' });
  });

  it.each(GOLDEN)('시드 %i, %i초: 변경 전과 같은 상태 해시', (seed, sec, opts, hash, tick, reason) => {
    const a = play(createRunState(seed), sec, opts);
    const b = play(createRunState(seed, BALANCE, CHAPTERS[0]), sec, opts);
    expect(a.tick).toBe(tick);
    expect(a.outcome?.reason).toBe(reason);
    expect(digest(a)).toBe(hash);
    expect(digest(b)).toBe(hash);
    // 챕터 1에는 원거리 개체가 없다.
    expect(a.enemyShots.length + a.stats.enemyShotsSkipped).toBe(0);
    expect(a.enemies.some((e) => e.ranged)).toBe(false);
  }, 30000);

  it('목표 RNG 는 전투 RNG 와 분리되어 회수 배치가 적 생성 난수열을 흔들지 않는다', () => {
    const a = createRunState(7);
    const b = createRunState(7, BALANCE, CHAPTERS[1]);
    expect(b.rng.next()).toBe(a.rng.next());
  });
});

describe('지휘 개체 우선 조준 — 챕터 1·2 불변', () => {
  // 챕터 2 기준값은 우선 조준을 넣기 전 코드(d69fa29)에서 같은 시나리오로 계산했다.
  // 챕터 1은 위 동치성 기준값(552e344)이 그대로 통과하는 것으로 확인한다.
  const GOLDEN_CH2: [number, number, string, number][] = [
    [7, 120, '97446814:556', 7200],
    [11, 200, '2e4d6057:735', 12000],
  ];

  it.each(GOLDEN_CH2)('챕터 2 시드 %i, %i초: 변경 전과 같은 상태 해시', (seed, sec, hash, tick) => {
    const s = play(createRunState(seed, BALANCE, CHAPTERS[1]), sec, { tank: true });
    expect(s.tick).toBe(tick);
    expect(digest(s)).toBe(hash);
  }, 30000);

  it('포획 목표가 없는 챕터에서는 매 틱 우선 대상이 없다', () => {
    for (const ch of [CHAPTERS[0], CHAPTERS[1]]) {
      const s = createRunState(3, BALANCE, ch);
      s.player.hp = s.player.maxHp = 1e9;
      for (let i = 0; i < 60 * HZ; i++) {
        if (s.phase === 'levelup') chooseUpgrade(s, 0);
        step(s);
        expect(capturePriorityTarget(s)).toBeNull();
      }
    }
  });

  it('챕터 3도 지휘 개체 등장 전에는 우선 대상이 없다', () => {
    const s = createRunState(3, BALANCE, CHAPTERS[2]);
    s.player.hp = s.player.maxHp = 1e9;
    const obj = s.objective as CaptureObjectiveState;
    while (!obj.target) {
      expect(capturePriorityTarget(s)).toBeNull();
      if (s.phase === 'levelup') chooseUpgrade(s, 0);
      step(s);
    }
  });
});

describe('무전', () => {
  it('정해진 시각의 틱에 한 번씩 송신된다', () => {
    const s = createRunState(1, quietBalance());
    s.player.hp = s.player.maxHp = 1e9;
    step(s);
    expect(s.radio.log).toEqual([{ tick: 1, text: CHAPTERS[0].radio[0].text }]);
    expect(s.events.filter((e) => e.type === 'radio').length).toBe(1);
    while (s.tick < 120 * HZ - 1) step(s);
    expect(s.radio.log.length).toBe(1);
    step(s);
    expect(s.radio.log.length).toBe(2);
    expect(s.radio.log[1].tick).toBe(120 * HZ);
    while (s.tick < 300 * HZ) step(s);
    expect(s.radio.log.map((m) => m.text)).toEqual(CHAPTERS[0].radio.map((m) => m.text));
  });

  it('같은 틱의 무전은 정의 순서대로 모두 보낸다', () => {
    const s = createRunState(1, quietBalance(), testChapter({ kind: 'survive' }, { boss: { enabled: true, time: 30 }, radio: [{ time: 1, text: 'A' }, { time: 1, text: 'B' }] }));
    for (let i = 0; i < HZ; i++) step(s);
    expect(s.radio.log.map((m) => m.text)).toEqual(['A', 'B']);
  });
});

describe('보스 사용 여부·시각', () => {
  it('보스를 끈 챕터는 기본 보스 시각이 지나도 보스가 없다', () => {
    const s = createRunState(1, quietBalance(), testChapter({ kind: 'survive' }, { timeLimit: 400 }));
    s.player.hp = s.player.maxHp = 1e9;
    s.tick = 300 * HZ - 1;
    step(s);
    step(s);
    expect(s.bossSpawned).toBe(false);
  });

  it('보스 시각을 덮어쓰면 그 틱에 등장한다', () => {
    const s = createRunState(1, quietBalance(), testChapter({ kind: 'survive' }, { boss: { enabled: true, time: 30 } }));
    s.player.hp = s.player.maxHp = 1e9;
    while (s.tick < 30 * HZ - 1) step(s);
    expect(s.bossSpawned).toBe(false);
    step(s);
    expect(s.bossSpawned).toBe(true);
  });
});

describe('회수 목표', () => {
  it('잔해·후송 지점은 시드로 결정되고 배치 범위 안에 있다', () => {
    const a = recoverRun(11).obj;
    const b = recoverRun(11).obj;
    const c = recoverRun(12).obj;
    expect(a.debris).toEqual(b.debris);
    expect(a.extraction).toEqual(b.extraction);
    expect(a.debris).not.toEqual(c.debris);
    expect(a.debris.length).toBe(3);
    for (const d of a.debris) {
      const r = Math.hypot(d.x, d.y);
      expect(r).toBeGreaterThanOrEqual(RECOVER.debrisDistMin);
      expect(r).toBeLessThanOrEqual(RECOVER.debrisDistMax);
    }
    const er = Math.hypot(a.extraction.x, a.extraction.y);
    expect(er).toBeGreaterThanOrEqual(RECOVER.extractionDistMin);
    expect(er).toBeLessThanOrEqual(RECOVER.extractionDistMax);
  });

  it('잔해를 모두 줍고 후송 지점에 들어가면 승리한다', () => {
    const { s, obj } = recoverRun(3);
    // 잔해를 모두 줍기 전에는 후송 지점에 있어도 승리하지 않는다.
    s.player.x = obj.extraction.x;
    s.player.y = obj.extraction.y;
    step(s);
    expect(obj.extractionOpen).toBe(false);
    expect(s.outcome).toBeNull();
    for (const [i, d] of obj.debris.entries()) {
      s.player.x = d.x;
      s.player.y = d.y;
      step(s);
      expect(obj.collected).toBe(i + 1);
    }
    expect(obj.extractionOpen).toBe(true);
    expect(s.events.some((e) => e.type === 'extractionOpen')).toBe(true);
    expect(s.outcome).toBeNull();
    s.player.x = obj.extraction.x + obj.extraction.radius; // 경계 포함
    s.player.y = obj.extraction.y;
    step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
    expect(s.phase).toBe('ended');
  });

  it('후송기 도착 시각 전에는 잔해를 다 모아도 열리지 않는다', () => {
    const s = createRunState(1, quietBalance(), testChapter({ ...RECOVER, extractionOpenTime: 10 }));
    const obj = s.objective as RecoverObjectiveState;
    s.player.hp = s.player.maxHp = 1e9;
    s.weaponLevels.projectile = 0;
    for (const d of obj.debris) d.collected = true;
    obj.collected = obj.debris.length;
    s.player.x = obj.extraction.x;
    s.player.y = obj.extraction.y;
    while (s.tick < 10 * HZ - 1) step(s);
    expect(obj.extractionOpen).toBe(false);
    expect(s.outcome).toBeNull();
    step(s);
    expect(obj.extractionOpen).toBe(true);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
  });

  it('획득 반경은 경계를 포함한다', () => {
    const { s, obj } = recoverRun();
    obj.debris = [
      { x: 100, y: 0, collected: false },
      { x: -100, y: 0, collected: false },
    ];
    s.player.x = 60 - 1e-6; // 40 + ε → 못 주움
    step(s);
    expect(obj.collected).toBe(0);
    s.player.x = 60; // 정확히 40
    step(s);
    expect(obj.collected).toBe(1);
    expect(obj.debris[0].collected).toBe(true);
    expect(s.events.find((e) => e.type === 'debrisCollected')).toMatchObject({ remaining: 1 });
  });

  it('마지막 잔해를 줍는 틱에 후송 반경 안이면 그 틱에 승리한다', () => {
    const { s, obj } = recoverRun();
    obj.debris = [{ x: 0, y: 0, collected: false }];
    obj.extraction = { x: 50, y: 0, radius: 90 };
    step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
  });

  it('제한 시간이 지나면 패배, 마지막 틱 도착은 승리', () => {
    const limit = 60 * HZ;
    const a = recoverRun().s;
    a.tick = limit - 1;
    step(a);
    expect(a.outcome).toEqual({ result: 'defeat', reason: 'timeout' });

    const { s, obj } = recoverRun();
    for (const d of obj.debris) d.collected = true;
    obj.collected = obj.debris.length;
    s.player.x = obj.extraction.x;
    s.player.y = obj.extraction.y;
    s.tick = limit - 1;
    step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
  });

  it('같은 틱에 사망과 도착이 겹치면 패배가 우선한다', () => {
    const { s, obj } = recoverRun();
    obj.debris = [{ x: 0, y: 0, collected: false }];
    obj.extraction = { x: 0, y: 0, radius: 90 };
    s.player.hp = 0;
    step(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
  });
});

describe('포획 목표', () => {
  it('지정 시각의 틱에 엘리트가 한 번 등장한다', () => {
    const { s, obj } = captureRun();
    while (s.tick < 2 * HZ - 1) step(s);
    expect(obj.target).toBeNull();
    step(s);
    const t = obj.target!;
    expect(t).not.toBeNull();
    expect(t.maxHp).toBe(900);
    expect(t.captureHp).toBe(180);
    expect(t.radius).toBe(24);
    expect(t.xp).toBe(0);
    const d = Math.hypot(t.x - s.player.x, t.y - s.player.y);
    expect(d).toBeGreaterThanOrEqual(BALANCE.world.spawnDistanceMin - 1);
    expect(d).toBeLessThanOrEqual(BALANCE.world.spawnDistanceMax + 1);
    for (let i = 0; i < HZ; i++) step(s);
    expect(s.events.filter((e) => e.type === 'eliteSpawned').length).toBe(1);
    expect(s.enemies.filter((e) => e.captureHp > 0).length).toBe(1);
  });

  it('HP 가 임계값 바로 위면 제압되지 않고, 임계값이 되면 제압된다(처치 아님)', () => {
    const { s, obj } = captureRun();
    const t = spawnTarget(s, obj);
    damageEnemy(s, t, 900 - 181);
    expect(t.hp).toBe(181);
    expect(t.suppressed).toBe(false);
    expect(damageEnemy(s, t, 1)).toBe(false);
    expect(t.hp).toBe(180);
    expect(t.suppressed).toBe(true);
    expect(t.alive).toBe(true);
    expect(s.kills).toBe(0);
    step(s);
    expect(obj.suppressed).toBe(true);
    expect(s.events.filter((e) => e.type === 'eliteSuppressed').length).toBe(1);
  });

  it('치명적인 일격도 처치 대신 제압하고, 제압 후에는 피해·이동·접촉 피해·조준이 없다', () => {
    const { s, obj } = captureRun();
    const t = spawnTarget(s, obj);
    expect(damageEnemy(s, t, 1e9)).toBe(false);
    expect(t.alive).toBe(true);
    expect(t.hp).toBe(1);
    expect(s.gems.length).toBe(0);
    expect(damageEnemy(s, t, 50)).toBe(false);
    expect(t.hp).toBe(1);
    // 플레이어와 겹쳐도 피해가 없고 제자리에 남는다.
    s.player.x = t.x;
    s.player.y = t.y;
    const { x, y } = t;
    const hp = s.player.hp;
    for (let i = 0; i < 30; i++) step(s);
    expect(s.player.hp).toBe(hp);
    expect([t.x, t.y]).toEqual([x, y]);
    expect(findNearestEnemy(s, 1000)).toBeNull();
  });

  it('제압 전에는 곁에 있어도 확보가 진행되지 않는다', () => {
    const { s, obj } = captureRun();
    const t = spawnTarget(s, obj);
    t.speed = 0;
    s.player.x = t.x;
    s.player.y = t.y;
    for (let i = 0; i < 10 * HZ; i++) step(s);
    expect(obj.holdTicks).toBe(0);
    expect(s.outcome).toBeNull();
  });

  it('반경 안 누적 5초가 되는 틱에 승리하고, 벗어나도 누적은 유지된다', () => {
    const { s, obj } = captureRun();
    const t = spawnTarget(s, obj);
    damageEnemy(s, t, 1e9);
    t.x = 0;
    t.y = 0;
    s.player.x = 80; // 경계 포함
    s.player.y = 0;
    for (let i = 0; i < 150; i++) step(s);
    expect(obj.holdTicks).toBe(150);
    s.player.x = 80 + 1e-6; // 반경 밖
    for (let i = 0; i < 100; i++) step(s);
    expect(obj.holdTicks).toBe(150);
    s.player.x = 0;
    for (let i = 0; i < 149; i++) step(s);
    expect(s.outcome).toBeNull();
    step(s);
    expect(obj.holdTicks).toBe(5 * HZ);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'captured' });
  });

  it('확보하지 못하고 제한 시간이 지나면 패배', () => {
    const { s, obj } = captureRun();
    spawnTarget(s, obj);
    while (s.phase !== 'ended') {
      if (s.phase === 'levelup') chooseUpgrade(s, 0);
      step(s);
    }
    expect(s.tick).toBe(60 * HZ);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'timeout' });
  });
});

describe('결정성', () => {
  it.each([2, 3])('챕터 %i: 같은 시드·입력이면 같은 결과', (num) => {
    const ch = CHAPTERS[num - 1];
    const a = play(createRunState(21, BALANCE, ch), 120, { tank: true });
    const b = play(createRunState(21, BALANCE, ch), 120, { tank: true });
    expect(digest(a)).toBe(digest(b));
    expect(JSON.stringify(a.objective, (k, v) => (k === 'target' ? v?.id : v))).toBe(
      JSON.stringify(b.objective, (k, v) => (k === 'target' ? v?.id : v)),
    );
    expect(a.radio.log).toEqual(b.radio.log);
  }, 30000);
});

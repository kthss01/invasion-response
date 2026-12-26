// 작전 목표(생존·회수·포획), 챕터 데이터, 무전, 분대 기준 상태 해시(결정성 회귀 검사).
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
import { recoveredLoot } from '../src/simulation/loot';
import type { CaptureObjectiveState, RecoverObjectiveState } from '../src/simulation/objectives';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';
import { capturePriorityTarget, findNearestEnemy } from '../src/simulation/weapons';
import { flyOut, noFire, placeSquad, quietBalance, soldier, squadRun, untilLanded, wipe } from './helpers';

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
  for (const m of s.squad) parts.push(m.state, m.x, m.y, m.hp, m.kills, m.bleed);
  for (const e of s.enemies) parts.push(e.id, e.kind, e.x, e.y, e.hp);
  for (const d of s.loot.drops) parts.push(d.x, d.y, d.key, d.amount);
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
  if (opts.tank) tank(s);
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

/** 모든 대원을 사실상 무적으로 */
function tank(s: RunState): void {
  for (const m of s.squad) m.hp = m.maxHp = 1e9;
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
  const s = squadRun(quietBalance(noFire), [soldier()], seed, testChapter(RECOVER, extra)); // 대원 1명: 경계 판정을 분대 중심과 같게
  return { s, obj: s.objective as RecoverObjectiveState };
}

function captureRun(seed = 1, extra: Partial<ChapterDef> = {}) {
  const s = squadRun(quietBalance(noFire), [soldier()], seed, testChapter(CAPTURE, extra)); // 대원 1명. 자동 공격이 대상을 멋대로 제압하지 않도록 끈다
  tank(s);
  return { s, obj: s.objective as CaptureObjectiveState };
}

/** 포획 대상이 등장할 때까지 진행 */
function spawnTarget(s: RunState, obj: CaptureObjectiveState): Enemy {
  while (!obj.target) step(s);
  return obj.target;
}

describe('챕터 데이터', () => {
  it('챕터 1~7이 검증을 통과하고 id·번호가 고유하다', () => {
    expect(CHAPTERS.map((c) => c.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
    for (const c of CHAPTERS) expect(validateChapter(c, BALANCE)).toEqual([]);
    expect(CHAPTERS.map((c) => c.objective.kind)).toEqual(['survive', 'recover', 'capture', 'rescue', 'destroy', 'survive', 'survive']);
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
    expect(scaled.spawn.schedule[3].weights).toEqual({ chaser: 3, runner: 2.25 });
    expect(Object.keys(scaled.spawn.schedule[6].weights)).toEqual(['chaser', 'runner', 'brute']);
    expect(ch3.spawn.schedule).toEqual(CHAPTERS[2].spawn!.schedule);
  });
});

describe('분대 기준 상태 해시 (v0.1 동치성 폐기 후 새 기준)', () => {
  // v0.1 단일 요원 상태 해시 동치성은 분대 전환 결정(docs/decisions/2026-12-18-squad-system.md)으로 폐기했다.
  // 아래 값은 분대 시뮬레이션의 결정성 회귀 검사용 새 기준값이다(근거: docs/worklogs 분대 작업 일지).
  // 규칙·수치를 의도적으로 바꾸면 값이 바뀌므로, 그때는 근거를 일지에 남기고 갱신한다.
  const GOLDEN: [string, number, number, { tank?: boolean; strong?: boolean }, string, number][] = [
    // 2026-12-19 표적 재선택 0.25초(결정 39, 12.6)로 갱신: 재선택 간격을 0 으로 두면 이전 값과 같다 (작업 일지 6.14)
    // 2026-12-23 레벨 디자인(결정 53)으로 네 값 갱신: 생성 일정·물결·보스와 포획 대상 HP·병과 수치 (작업 일지 2026-12-23-level-design)
    // 2026-12-23 측면 우회(03 3.6.4, 추진 척후체 ±50°)로 네 값 모두 갱신 (작업 일지 2026-12-23-crowd-roles)
    // 2026-12-24 우회 각도 50 → 30°, 갑주 돌격체 HP 77 → 72 로 네 값 모두 다시 갱신: 두 값을 되돌리면 이전 값과 같다 (작업 일지 2026-12-23-level-design 3.11)
    // 2026-12-24 사격 방식 선택 제거(결정 81, 돌격소총 3점사 → 연발 고정)로 네 값 모두 갱신 (작업 일지 2026-12-24-fire-mode-removal)
    // 2026-12-24 돌격소총 탄창 30 → 60발(결정 97)로 네 값 모두 갱신: 탄창을 되돌리면 이전 값과 같다 (작업 일지 2026-12-24-magazine-boss-relief)
    // 2026-12-26 돌격소총의 연사·피해·퍼짐과 걸을 때 퍼짐(19 문서 3절)으로 네 값 모두 갱신: 돌격소총 수치를 되돌리면 이전 값과 같다 (작업 일지 2026-12-26-guns)
    ['ch1', 1, 90, {}, '9224d054:136', 5400],
    // 수송기 탈출(12.1): 목표 달성 뒤 수송기가 오지만 기준 플레이는 착륙 지점으로 가지 않아, 대기 15초 뒤 두고 떠난다(전멸 처리)
    // 2026-12-23 무리장과 굳음(03 3.6.4, 175초부터)으로 두 값 갱신: 175초를 넘는 판만 바뀐다 (작업 일지 2026-12-23-crowd-roles)
    // 2026-12-23 갑주 파괴(03 3.6.4, 갑주 돌격체 HP 90 → 77)로 세 값 갱신: 갑주 돌격체가 나오기 전(108초)에 끝나는 ch1 시드 1 만 그대로 (작업 일지 2026-12-23-crowd-roles)
    // 2026-12-24 수송기 엄호 사격(결정 99)으로 ch1 시드 5와 ch3 값 갱신: 엄호의 노리는 범위를 0 으로 두면 이전 값과 같다 (작업 일지 2026-12-24-cover-fire)
    ['ch1', 5, 400, { tank: true, strong: true }, '106db34c:111', 20555],
    // 2026-12-26 추락지의 부서진 선체가 몸과 적 탄을 막고 조각이 선체 밖으로 밀려나며(결정 120) 갱신 (작업 일지 2026-12-26-crash-maps).
    // 같은 날 아홉 갈래를 합친 뒤 총의 수치(결정 111)와 함께 다시 구함
    ['ch2', 7, 120, { tank: true }, 'c47d6b0e:163', 7200],
    // 2026-12-23 챕터 3 무리장 시작 175 → 90초(작업 일지 2026-12-23-level-design 3.9)와 측면 우회를 함께 반영
    // 2026-12-26 지휘 개체의 체력과 단단한 적을 올려(결정 121) 갱신
    ['ch3', 11, 200, { tank: true }, '4faefc8d:933', 12000],
  ];
  const BY_ID: Record<string, ChapterDef> = { ch1: CHAPTERS[0], ch2: CHAPTERS[1], ch3: CHAPTERS[2] };

  it('챕터를 생략하면 덮어쓰기 없이 원본 밸런스 객체를 그대로 쓴다', () => {
    expect(resolveChapterBalance(BALANCE, CHAPTERS[0])).toBe(BALANCE);
    // 1인 분대·위협도 0·난이도 1이면 지상 기본 생성률(missionScale.baseRate)만 곱해진다
    const s = squadRun(BALANCE, [soldier()], 1, CHAPTERS[0]);
    expect(s.balance.spawn.schedule[0].rate).toBeCloseTo(BALANCE.spawn.schedule[0].rate * BALANCE.missionScale.baseRate, 9);
    expect(s.balance.enemies).toEqual(BALANCE.enemies);
    expect(s.chapter).toBe(CHAPTERS[0]);
    expect(s.objective).toEqual({ kind: 'survive' });
  });

  it.each(GOLDEN)('%s 시드 %i, %i초: 기준 해시', (id, seed, sec, opts, hash, tick) => {
    const a = play(createRunState(seed, BALANCE, BY_ID[id]), sec, opts);
    const b = play(createRunState(seed, BALANCE, BY_ID[id]), sec, opts);
    expect(digest(a)).toBe(digest(b));
    expect([digest(a), a.tick]).toEqual([hash, tick]);
    if (id === 'ch1') expect(a.enemies.some((e) => e.ranged)).toBe(false); // 챕터 1에는 원거리 개체가 없다
  }, 30000);

  it('목표 RNG 는 전투 RNG 와 분리되어 회수 배치가 적 생성 난수열을 흔들지 않는다', () => {
    const a = createRunState(7);
    const b = createRunState(7, BALANCE, CHAPTERS[1]);
    expect(b.rng.next()).toBe(a.rng.next());
  });

  it('포획 목표가 없는 챕터에서는 매 틱 우선 대상이 없다', () => {
    for (const ch of [CHAPTERS[0], CHAPTERS[1]]) {
      const s = createRunState(3, BALANCE, ch);
      tank(s);
      for (let i = 0; i < 60 * HZ; i++) {
        if (s.phase === 'levelup') chooseUpgrade(s, 0);
        step(s);
        expect(capturePriorityTarget(s)).toBeNull();
      }
    }
  });

  it('챕터 3도 지휘 개체 등장 전에는 우선 대상이 없다', () => {
    const s = createRunState(3, BALANCE, CHAPTERS[2]);
    tank(s);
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
    tank(s);
    step(s);
    expect(s.radio.log).toEqual([{ tick: 1, text: CHAPTERS[0].radio[0].text }]);
    expect(s.events.filter((e) => e.type === 'radio').length).toBe(1);
    const second = CHAPTERS[0].radio[1].time;
    while (s.tick < second * HZ - 1) step(s);
    expect(s.radio.log.length).toBe(1);
    step(s);
    expect(s.radio.log.length).toBe(2);
    expect(s.radio.log[1].tick).toBe(second * HZ);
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
    tank(s);
    s.tick = 300 * HZ - 1;
    step(s);
    step(s);
    expect(s.bossSpawned).toBe(false);
  });

  it('보스 시각을 덮어쓰면 그 틱에 등장한다', () => {
    const s = createRunState(1, quietBalance(), testChapter({ kind: 'survive' }, { boss: { enabled: true, time: 30 } }));
    tank(s);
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
    placeSquad(s, obj.extraction.x, obj.extraction.y);
    step(s);
    expect(obj.extractionOpen).toBe(false);
    expect(s.outcome).toBeNull();
    for (const [i, d] of obj.debris.entries()) {
      placeSquad(s, d.x, d.y);
      step(s);
      expect(obj.collected).toBe(i + 1);
    }
    expect(obj.extractionOpen).toBe(true);
    expect(s.events.some((e) => e.type === 'extractionOpen')).toBe(true);
    expect(s.outcome).toBeNull();
    // 수송기는 회수 목표의 후송 지점에 내린다
    expect(s.dropship).toMatchObject({ cause: 'objective', x: obj.extraction.x, y: obj.extraction.y, radius: obj.extraction.radius });
    const lz = untilLanded(s);
    placeSquad(s, lz.x + lz.radius, lz.y); // 경계 포함
    while (!s.outcome) step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
    expect(obj.extracted).toBe(true);
    expect(s.phase).toBe('ended');
  });

  it('수송기 도착 시각 전에는 잔해를 다 모아도 열리지 않고, 수송기도 그 시각보다 일찍 오지 않는다', () => {
    const s = createRunState(1, quietBalance(), testChapter({ ...RECOVER, extractionOpenTime: 30 }));
    const obj = s.objective as RecoverObjectiveState;
    tank(s);
    for (const d of obj.debris) d.collected = true;
    obj.collected = obj.debris.length;
    placeSquad(s, obj.extraction.x, obj.extraction.y);
    step(s);
    expect(s.dropship!.arriveTick).toBe(30 * HZ);
    while (s.tick < 30 * HZ - 1) step(s);
    expect(obj.extractionOpen).toBe(false);
    expect(s.outcome).toBeNull();
    step(s);
    expect(obj.extractionOpen).toBe(true);
    expect(s.dropship!.phase).toBe('landed');
    while (!s.outcome) step(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
  });

  // 아래 시험은 잔해 목록을 바꿔 끼우므로 필요한 수(need)도 함께 맞춘다
  const swapDebris = (obj: RecoverObjectiveState, at: [number, number][]): void => {
    obj.debris = at.map(([x, y]) => ({ x, y, collected: false }));
    obj.need = at.length;
  };

  it('획득 반경은 경계를 포함한다', () => {
    const { s, obj } = recoverRun();
    swapDebris(obj, [[100, 0], [-100, 0]]);
    placeSquad(s, 60 - 1e-6, s.player.y); // 40 + ε → 못 주움
    step(s);
    expect(obj.collected).toBe(0);
    placeSquad(s, 60, s.player.y); // 정확히 40
    step(s);
    expect(obj.collected).toBe(1);
    expect(obj.debris[0].collected).toBe(true);
    expect(s.events.find((e) => e.type === 'debrisCollected')).toMatchObject({ remaining: 1 });
  });

  it('마지막 잔해를 줍는 틱에 수송기를 부른다 (목표 달성 → objectiveArrive 뒤 착륙)', () => {
    const { s, obj } = recoverRun();
    swapDebris(obj, [[0, 0]]);
    obj.extraction = { x: 50, y: 0, radius: 90 };
    step(s);
    expect(s.outcome).toBeNull();
    expect(s.dropship).toMatchObject({ cause: 'objective', x: 50, y: 0, arriveTick: s.tick + BALANCE.dropship.objectiveArrive * HZ });
  });

  it('목표 미달성이면 제한 시각에 수송기가 와서 시간 초과로 떠나고, 대기 중에 목표를 마치면 승리', () => {
    const limit = 60 * HZ;
    const a = recoverRun().s;
    a.tick = limit - BALANCE.dropship.objectiveArrive * HZ - 1;
    step(a);
    expect(a.dropship).toMatchObject({ cause: 'timeout', arriveTick: limit });
    flyOut(a);
    expect(a.outcome).toEqual({ result: 'defeat', reason: 'timeout' });

    const { s, obj } = recoverRun();
    s.tick = limit - BALANCE.dropship.objectiveArrive * HZ - 1;
    step(s);
    untilLanded(s);
    for (const d of obj.debris) d.collected = true;
    obj.collected = obj.debris.length;
    flyOut(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
  });

  it('같은 틱에 사망과 도착이 겹치면 패배가 우선한다', () => {
    const { s, obj } = recoverRun();
    swapDebris(obj, [[0, 0]]);
    obj.extraction = { x: 0, y: 0, radius: 90 };
    wipe(s);
    step(s);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
  });
});

describe('회수 목표: 필요한 수만 모으고 떠나기 (required·extra·allBonus)', () => {
  const PARTIAL: RecoverObjectiveDef = { ...RECOVER, debrisCount: 5, required: 3, extra: { key: 'alloy', amount: 4 }, allBonus: { key: 'rare', amount: 1 } };
  function partialRun() {
    const s = squadRun(quietBalance(noFire), [soldier()], 3, testChapter(PARTIAL));
    return { s, obj: s.objective as RecoverObjectiveState };
  }
  /** n 번째 잔해 위에 서서 한 틱. 그 틱의 회수·전리품 이벤트를 돌려준다 */
  const pick = (s: RunState, obj: RecoverObjectiveState, n: number) => {
    placeSquad(s, obj.debris[n].x, obj.debris[n].y);
    s.events.length = 0; // 이벤트는 앱이 비울 때까지 쌓인다
    step(s);
    return s.events.filter((e) => e.type === 'debrisCollected' || e.type === 'lootPicked');
  };

  it('필요한 수를 채우는 틱에 수송기를 부르고, 그 전에는 부르지 않는다', () => {
    const { s, obj } = partialRun();
    expect([obj.debris.length, obj.need]).toEqual([5, 3]);
    for (let i = 0; i < 2; i++) expect(pick(s, obj, i)).toEqual([expect.objectContaining({ type: 'debrisCollected', remaining: 2 - i })]);
    expect(s.dropship).toBeNull();
    expect(pick(s, obj, 2)).toEqual([{ type: 'debrisCollected', x: obj.debris[2].x, y: obj.debris[2].y, remaining: 0 }]); // 필요한 조각에는 덤이 없다
    expect(obj.extractionOpen).toBe(true);
    expect(s.dropship).toMatchObject({ cause: 'objective', arriveTick: s.tick + BALANCE.dropship.objectiveArrive * HZ });
    expect(s.loot.secured).toEqual({});
  });

  it('넘겨 주운 조각마다 바로 확보되고, 전부 모으면 덤을 한 번 더 받는다', () => {
    const { s, obj } = partialRun();
    for (let i = 0; i < 3; i++) pick(s, obj, i);
    const at = obj.debris[3];
    expect(pick(s, obj, 3)).toEqual([
      { type: 'debrisCollected', x: at.x, y: at.y, remaining: 0, extra: PARTIAL.extra },
      { type: 'lootPicked', item: 'alloy', amount: 4, x: at.x, y: at.y, index: 0 },
    ]);
    expect(s.loot.secured).toEqual({ alloy: 4 });
    expect(pick(s, obj, 4).map((e) => (e.type === 'lootPicked' ? `${e.item}+${e.amount}` : e.type))).toEqual(['debrisCollected', 'alloy+4', 'rare+1']);
    step(s);
    expect(s.loot.secured).toEqual({ alloy: 8, rare: 1 });
    flyOut(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
    expect(recoveredLoot(s, 'success')).toEqual({ materials: { alloy: 8 }, items: { rare: 1 } });
  });

  it('조각을 남기고 떠나도 성공이고, 채우지 못하면 시간 초과로 실패한다', () => {
    const { s, obj } = partialRun();
    for (let i = 0; i < 3; i++) pick(s, obj, i);
    flyOut(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'extracted' });
    expect(obj.collected).toBe(3);

    const late = partialRun();
    for (let i = 0; i < 2; i++) pick(late.s, late.obj, i);
    late.s.tick = 60 * HZ - BALANCE.dropship.objectiveArrive * HZ - 1;
    step(late.s);
    flyOut(late.s);
    expect(late.s.outcome).toEqual({ result: 'defeat', reason: 'timeout' });
  });

  it('잘못된 required·extra 를 잡아낸다', () => {
    const errors = (o: Partial<RecoverObjectiveDef>) => validateChapter(testChapter({ ...PARTIAL, ...o }), BALANCE).join();
    expect(errors({})).toBe('');
    expect(errors({ required: 6 })).toContain('required');
    expect(errors({ required: 5 })).toContain('extra');
    expect(errors({ extra: { key: 'alloy', amount: 0 } })).toContain('extra.amount');
    expect(errors({ allBonus: { key: 'rare', amount: 0.5 } })).toContain('allBonus.amount');
  });

  it('required 가 없는 회수 작전은 전부 주워야 하고, 이벤트에 덤 필드가 없다', () => {
    const { s, obj } = recoverRun(3);
    expect(obj.need).toBe(obj.debris.length);
    expect(pick(s, obj, 0)).toEqual([{ type: 'debrisCollected', x: obj.debris[0].x, y: obj.debris[0].y, remaining: 2 }]);
    pick(s, obj, 1);
    expect(s.dropship).toBeNull();
    expect(pick(s, obj, 2)).toEqual([{ type: 'debrisCollected', x: obj.debris[2].x, y: obj.debris[2].y, remaining: 0 }]);
    expect(s.dropship?.cause).toBe('objective');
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
    placeSquad(s, t.x, t.y);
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
    placeSquad(s, t.x, t.y);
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
    placeSquad(s, 80, 0); // 경계 포함
    for (let i = 0; i < 150; i++) step(s);
    expect(obj.holdTicks).toBe(150);
    placeSquad(s, 80 + 1e-6, s.player.y); // 반경 밖
    for (let i = 0; i < 100; i++) step(s);
    expect(obj.holdTicks).toBe(150);
    placeSquad(s, 0, s.player.y);
    for (let i = 0; i < 149; i++) step(s);
    expect(s.outcome).toBeNull();
    step(s);
    expect(obj.holdTicks).toBe(5 * HZ);
    expect(obj.captured).toBe(true);
    // 확보하면 수송기가 오고, 타고 떠나야 승리
    expect(s.outcome).toBeNull();
    expect(s.dropship!.cause).toBe('objective');
    flyOut(s);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'captured' });
  });

  it('확보하지 못하고 제한 시간이 지나면 패배', () => {
    const { s, obj } = captureRun();
    spawnTarget(s, obj);
    while (!s.dropship) step(s);
    expect(s.dropship.cause).toBe('timeout');
    expect(s.dropship.arriveTick).toBe(60 * HZ);
    flyOut(s);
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

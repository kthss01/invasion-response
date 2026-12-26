// 전장의 일반인 (결정 85): 끄면 결과가 같은지, 나오는 장소, 달아남·웅크림·쓰러짐·대피, 쫓는 적의 상한.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { BYSTANDER_PLACES, BYSTANDERS } from '../src/content/bystanders';
import { CHAPTERS } from '../src/content/chapters';
import { bystanderColumn } from '../src/presentation/bystanderView';
import { CIVILIAN_CELL, CIVILIAN_ROWS, civilianPixels } from '../src/presentation/civilians/civilianArt';
import { defaultConfig } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { findScenario } from '../src/sandbox/scenarios';
import { applyScene } from '../src/sandbox/scenes';
import { groundSummary, SandboxEventTally } from '../src/sandbox/stats';
import { attachSandbox } from '../src/sandbox/tools';
import { bystanderTarget, type Bystander } from '../src/simulation/bystanders';
import { createEnemy } from '../src/simulation/enemies';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { chooseTactic } from '../src/simulation/shift';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import type { RunLaunch } from '../src/squad/contract';
import { CHAPTER_PLACES } from '../src/terrain/places';
import { noFire, quietBalance } from './helpers';

const byNumber = (n: number) => CHAPTERS.find((c) => c.number === n)!;
/** 챕터 1(도시 외곽) 스토리 출격 */
function launch(extra: Partial<RunLaunch> = {}, chapter = 1, seed = 7): RunLaunch {
  return { ...storyLaunch(byNumber(chapter), seed, defaultSquad(), 1), ...extra };
}

/** 분대를 원을 그리며 움직이고, 틱마다 상태를 요약한다 */
function trace(s: RunState, ticks: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < ticks && s.phase === 'playing'; i++) {
    setMoveInput(s, Math.cos(i / 90), Math.sin(i / 90));
    step(s);
    s.events.length = 0;
    if (i % 30 !== 0) continue;
    let h = 0;
    for (const e of s.enemies) h = (h * 31 + e.id * 7 + Math.round(e.x * 1000) + Math.round(e.y * 1000) * 3 + e.hp) % 2147483647;
    out.push(`${s.tick}|${s.enemies.length}|${s.kills}|${s.stats.damageTaken}|${s.nextId}|${h}|${s.squad.map((m) => m.hp).join(',')}`);
  }
  return out;
}

/** 적 생성도 사격도 없는 런. 사람은 비우고 필요한 만큼 직접 둔다 */
function empty(): RunState {
  const s = createRunState(7, quietBalance((b) => noFire(b)), launch({ bystanders: true }));
  s.bystanders!.people = [];
  s.bystanders!.wavesLeft = 0;
  for (const m of s.squad) m.hp = m.maxHp = 1e6;
  return s;
}

function person(s: RunState, x: number, y: number, extra: Partial<Bystander> = {}): Bystander {
  const p: Bystander = { id: s.bystanders!.nextId++, x, y, look: 0, mode: 'run', modeTime: 0, dirX: 1, dirY: 0, brave: false, hider: false, linger: 0, delay: 0, hurt: false, grace: 0, seen: true, age: 0, ...extra };
  s.bystanders!.people.push(p);
  return p;
}

const run = (s: RunState, sec: number): void => {
  for (let i = 0; i < Math.round(sec / BALANCE.run.fixedDt); i++) step(s);
};

describe('일반인 스위치', () => {
  it('끄면 상태도 없고, 스위치가 없던 출격과 같은 시드에서 전개가 똑같다', () => {
    const plain = createRunState(7, BALANCE, launch());
    const off = createRunState(7, BALANCE, launch({ bystanders: false }));
    expect(plain.bystanders).toBeUndefined();
    expect(off.bystanders).toBeUndefined();
    const a = trace(plain, 60 * 60);
    expect(a.length).toBeGreaterThan(100);
    expect(trace(off, 60 * 60)).toEqual(a);
  });

  it('켜도 전투 난수와 적 번호를 쓰지 않는다: 쫓는 적이 없으면 전개가 끈 런과 같다', () => {
    const off = createRunState(7, BALANCE, launch());
    const on = createRunState(7, BALANCE, launch({ bystanders: true }));
    expect(on.bystanders!.people.length).toBeGreaterThan(0);
    // 쫓는 적을 막고 비교하면 남는 차이가 없어야 한다
    for (let i = 0; i < 4000; i++) on.bystanders!.spent.add(i);
    expect(trace(on, 60 * 40)).toEqual(trace(off, 60 * 40));
    expect(on.bystanders!.nextId).toBeGreaterThan(on.bystanders!.people.length);
  });

  it('켠 런도 같은 시드면 똑같이 되풀이된다', () => {
    const one = createRunState(3, BALANCE, launch({ bystanders: true }));
    const two = createRunState(3, BALANCE, launch({ bystanders: true }));
    expect(trace(one, 60 * 45)).toEqual(trace(two, 60 * 45));
    expect(one.bystanders!.people.map((p) => [p.x, p.y, p.mode])).toEqual(two.bystanders!.people.map((p) => [p.x, p.y, p.mode]));
    expect([one.bystanders!.escaped, one.bystanders!.lost]).toEqual([two.bystanders!.escaped, two.bystanders!.lost]);
  });

  it('사람이 있을 만한 장소에만: 챕터 1·2·4 에 나오고 3·5·6·7 에는 나오지 않는다', () => {
    const has = CHAPTERS.map((c) => [c.number, createRunState(7, BALANCE, launch({ bystanders: true }, c.number)).bystanders !== undefined]);
    expect(has).toEqual([[1, true], [2, true], [3, false], [4, true], [5, false], [6, false], [7, false]]);
    for (const c of CHAPTERS) expect(BYSTANDER_PLACES[CHAPTER_PLACES[c.id]] !== 'none').toBe(has[c.number - 1][1]);
  });

  it('실내 맵과 비밀 작전에는 나오지 않는다', () => {
    const g = { ...findScenario('bystander-street')!.apply(defaultConfig()).ground };
    expect(createRunState(1, BALANCE, buildRunLaunch(g)).bystanders).toBeDefined();
    expect(createRunState(1, BALANCE, buildRunLaunch({ ...g, interior: 'ship' })).bystanders).toBeUndefined();
    expect(createRunState(1, BALANCE, buildRunLaunch({ ...g, mission: 'covert:extract' })).bystanders).toBeUndefined();
  });
});

describe('일반인 행동', () => {
  it('적을 보면 멀어지고, 잡히면 넘어졌다가 다시 닿으면 쓰러져 잠시 뒤 사라진다', () => {
    const s = empty();
    const p = person(s, 420, 0);
    const e = createEnemy(s, 'chaser', 520, 0);
    e.speed = 0;
    run(s, 0.5);
    expect(p.x).toBeLessThan(420);
    e.x = p.x;
    e.y = p.y;
    step(s);
    expect(p.mode).toBe('trip');
    expect(p.hurt).toBe(true);
    run(s, BYSTANDERS.graceTime + 0.1);
    expect(p.mode).toBe('lost');
    expect(s.bystanders!.lost).toBe(1);
    run(s, BYSTANDERS.lostTime + 0.1);
    expect(s.bystanders!.people).toHaveLength(0);
    expect(s.bystanders!.escaped).toBe(0);
  });

  it('첫 접촉 뒤 적이 처치되면 일어나 달아난다', () => {
    const s = empty();
    const p = person(s, 420, 0);
    const e = createEnemy(s, 'chaser', 420, 0);
    step(s);
    expect(p.mode).toBe('trip');
    e.alive = false;
    run(s, BYSTANDERS.tripTime + 0.2);
    expect(p.mode).toBe('run');
    expect(s.bystanders!.lost).toBe(0);
  });

  it('대원 곁에 오면 용기를 얻고, 화면 밖으로 나가면 대피로 센다', () => {
    const s = empty();
    const p = person(s, 300, 0);
    run(s, 4);
    expect(p.brave).toBe(true);
    run(s, 8);
    expect(s.bystanders!.escaped).toBe(1);
    expect(s.bystanders!.people).toHaveLength(0);
  });

  it('숨는 사람은 엄폐물 자리에서 웅크리고, 적이 코앞에 오면 뛰쳐나간다', () => {
    const s = empty();
    const p = person(s, 420, 0, { hider: true, hide: { x: 440, y: 0 } });
    run(s, 1);
    expect(p.mode).toBe('cower');
    const e = createEnemy(s, 'chaser', p.x + BYSTANDERS.boltRadius - 5, 0);
    e.speed = 0;
    run(s, 0.3);
    expect(p.hider).toBe(false);
    expect(p.mode).not.toBe('cower');
  });

  it('무리의 일부만, 한 번씩 짧게 쫓는다. 사수와 큰 적은 쫓지 않는다', () => {
    const s = empty();
    for (let i = 0; i < 6; i++) person(s, 500, i * 30, { mode: 'cower', delay: 99 });
    for (let i = 0; i < 40; i++) createEnemy(s, i % 8 === 0 ? 'brute' : 'chaser', 640 + (i % 5) * 10, i * 8);
    let most = 0;
    const chased = new Map<number, number>();
    for (let i = 0; i < 60 * 8; i++) {
      step(s);
      most = Math.max(most, s.bystanders!.hunts.size);
      for (const e of s.enemies) if (bystanderTarget(s, e)) {
        chased.set(e.id, (chased.get(e.id) ?? 0) + 1);
        expect(e.kind).toBe('chaser');
      }
    }
    expect(chased.size).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(Math.min(BYSTANDERS.maxHunters, Math.floor(40 * BYSTANDERS.hunterShare)));
    for (const ticks of chased.values()) expect(ticks).toBeLessThanOrEqual(Math.ceil(BYSTANDERS.huntTime * 60) + 1);
  });

  it('작전 중에 몇 번 더 나타나고 동시 수를 넘지 않는다', () => {
    const s = createRunState(7, quietBalance((b) => noFire(b)), launch({ bystanders: true }));
    for (const m of s.squad) m.hp = m.maxHp = 1e6;
    let most = 0;
    for (let i = 0; i < 60 * 120; i++) {
      step(s);
      most = Math.max(most, s.bystanders!.people.length);
    }
    expect(s.bystanders!.wavesLeft).toBeLessThan(BYSTANDERS.waves);
    expect(s.bystanders!.nextId - 1).toBeGreaterThan(BYSTANDERS.count.some.start);
    expect(most).toBeLessThanOrEqual(BYSTANDERS.maxAlive);
    expect(s.bystanders!.escaped).toBeGreaterThan(0);
  });
});

describe('일반인 테스트 모드', () => {
  it('상황 카드: 켜진 채 시작하고 결과에 대피와 희생 수가 나온다. 다른 카드에는 없다', () => {
    const c = findScenario('bystander-street')!.apply(defaultConfig());
    const s = createRunState(c.ground.seed, BALANCE, buildRunLaunch(c.ground));
    attachSandbox(s, { invincible: true, spawnPaused: false });
    applyScene(s, c.ground.scene);
    expect(s.bystanders!.people.length).toBe(BYSTANDERS.count.crowd.start);
    run(s, 60);
    const r = groundSummary(s, new SandboxEventTally()).bystanders!;
    expect(r).toEqual({ escaped: s.bystanders!.escaped, lost: s.bystanders!.lost });
    expect(r.escaped + r.lost).toBeGreaterThan(0);
    const other = findScenario('surrounded')!.apply(c);
    expect(other.ground.bystanders).toBe(false);
    expect(buildRunLaunch(other.ground)).not.toHaveProperty('bystanders');
  });

  it('뱀서 전환과 함께 켜도 전술을 고르며 진행되고, 쫓는 적은 상한을 넘지 않는다', () => {
    const s = createRunState(7, BALANCE, launch({ bystanders: true, survivorShift: {} }));
    for (const m of s.squad) m.hp = m.maxHp = 1e6;
    let picks = 0;
    let peak = 0;
    let hunters = 0;
    while (s.tick < 90 * 60 && (s.phase === 'playing' || s.phase === 'levelup')) {
      if (s.phase === 'levelup') {
        expect(chooseTactic(s, 0)).toBe(true);
        picks++;
        continue;
      }
      step(s);
      s.events.length = 0;
      peak = Math.max(peak, s.enemies.length);
      hunters = Math.max(hunters, s.bystanders!.hunts.size);
    }
    expect(s.tick).toBe(90 * 60);
    expect(picks).toBeGreaterThan(0);
    expect(peak).toBeGreaterThan(20);
    expect(hunters).toBeLessThanOrEqual(BYSTANDERS.maxHunters);
    expect(s.bystanders!.escaped + s.bystanders!.lost).toBeGreaterThan(0);
  });
});

describe('일반인 그림', () => {
  it('달림·웅크림·넘어짐의 실루엣이 다르다', () => {
    const box = (mode: 'run' | 'cower' | 'trip') => {
      const ys: number[] = [];
      const xs: number[] = [];
      civilianPixels(0, bystanderColumn({ mode, modeTime: 0, id: 0 }), CIVILIAN_ROWS.left).forEach((c, i) => {
        if (!c) return;
        xs.push(i % CIVILIAN_CELL);
        ys.push(Math.floor(i / CIVILIAN_CELL));
      });
      return { w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
    };
    const stand = box('run');
    const crouch = box('cower');
    const flat = box('trip');
    expect(stand.h).toBeGreaterThan(crouch.h + 3);
    expect(crouch.h).toBeGreaterThan(flat.h);
    expect(flat.w).toBeGreaterThan(crouch.w + 3);
  });
});

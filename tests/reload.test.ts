// 장전 개편 (결정 73, 분대 설계 12.12): 직접 장전 명령의 순번·속도·결정성, 탄약 칸, 소리와 그림이 함께 쓰는 시간표.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { BELT_FEED, RELOAD_CUES, SHELL_PUSH, reloadCueOf, reloadStepsOf, type ReloadCueId } from '../src/content/reloadCues';
import { ReloadSteps, type ReloadStepEvent } from '../src/presentation/soldier/reloadSteps';
import { clearBubble, type BubbleBox } from '../src/presentation/tactical/reloadShout';
import { RunAudioDirector } from '../src/audio/eventMap';
import { SOUNDS } from '../src/audio/sounds';
import { PIP_MAX, filledPips, pipWidth, pipsOf } from '../src/presentation/ammoPips';
import { readAmmo } from '../src/presentation/squadPoseInput';
import { reloadMotion } from '../src/presentation/soldier/reloadMotion';
import { reloadButtonModel } from '../src/presentation/tactical/reloadOrder';
import { queueCommand } from '../src/simulation/commands';
import { squadGunStats } from '../src/simulation/gunStats';
import { manualReloadSlots } from '../src/simulation/reload';
import { step } from '../src/simulation/simulation';
import { GUNS } from '../src/content/guns';
import type { RunState } from '../src/simulation/state';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

const M = BALANCE.squad.manualReload;
const rifles = (n: number): RunState => squadRun(quietBalance(noFire), Array.from({ length: n }, (_, i) => soldier({ id: `r${i}` })));
const order = (s: RunState): void => queueCommand(s, { type: 'reload' });
/** 모두가 겨누지만 다가오지도 죽지도 않는 적을 둔다 */
const engage = (s: RunState): void => {
  const e = addEnemy(s, 'chaser', s.player.x + 220, s.player.y);
  e.hp = e.maxHp = 1e9;
  e.speed = 0;
  step(s);
  expect(s.squad.every((m) => m.targetId >= 0)).toBe(true);
};
const loading = (s: RunState): number[] => s.squad.filter((m) => m.reloading).map((m) => m.index);

describe('직접 장전 (결정 73)', () => {
  it('교전 중: 탄이 적은 대원부터, 정해진 수만 동시에 장전하고 나머지는 쏘면서 차례를 기다린다', () => {
    const s = rifles(4);
    engage(s);
    [17, 14, 16, 12].forEach((a, i) => Object.assign(s.squad[i], { ammo: a, burstLeft: 0, fireTimer: 0.5 })); // 60% 아래, 스스로 장전하는 30% 위
    expect(manualReloadSlots(s)).toBe(2);
    order(s);
    step(s);
    expect(loading(s)).toEqual([1, 3]);
    expect(s.squad.map((m) => m.reloadQueued)).toEqual([true, false, true, false]);
    const shots = s.squad[0].shotsFired;
    let most = 0;
    for (let i = 0; i < 60 * 4; i++) {
      step(s);
      most = Math.max(most, loading(s).length);
    }
    expect(most).toBe(2);
    expect(s.squad[0].shotsFired).toBeGreaterThan(shots);
    expect(s.squad.every((m) => m.ammo > 15 && !m.reloadQueued)).toBe(true);
  });

  it('쏠 적이 없으면 순번 없이 모두 바로 장전한다', () => {
    const s = rifles(4);
    s.squad.forEach((m) => (m.ammo = 20));
    order(s);
    step(s);
    expect(loading(s)).toEqual([0, 1, 2, 3]);
  });

  it('교전 중에는 거의 찬 탄창을 버리지 않는다', () => {
    const s = rifles(1);
    engage(s);
    Object.assign(s.squad[0], { ammo: s.squad[0].magazine * 0.7, burstLeft: 0, fireTimer: 0.5 });
    order(s);
    step(s);
    expect(s.squad[0].reloading || s.squad[0].reloadQueued).toBe(false);
  });

  it('탄창이 넉넉한 대원·쓰러진 대원·업은 대원은 받지 않는다', () => {
    const s = rifles(4);
    s.squad[0].ammo = Math.ceil(s.squad[0].magazine * M.below);
    s.squad[1].ammo = 20;
    s.squad[1].state = 'downed';
    s.squad[2].ammo = 20;
    s.squad[2].carrying = 1;
    s.squad[3].ammo = 20;
    order(s);
    step(s);
    expect(s.squad.map((m) => m.reloading || m.reloadQueued)).toEqual([false, false, false, true]);
  });

  it('기다리던 대원이 쓰러지면 명령이 거둬진다', () => {
    const s = rifles(2);
    engage(s);
    s.squad.forEach((m) => Object.assign(m, { ammo: 14, burstLeft: 0, fireTimer: 0.5 }));
    order(s);
    step(s);
    expect(s.squad[1].reloadQueued).toBe(true);
    s.squad[1].state = 'downed';
    step(s);
    expect(s.squad[1].reloadQueued).toBe(false);
  });

  it('탄이 남은 채 갈면 빠르고, 빈 탄창은 자동 장전과 같다', () => {
    const base = BALANCE.squadWeapons.rifle.reloadTime;
    const time = (ammo: number, manual: boolean): number => {
      const s = rifles(1);
      s.squad[0].ammo = ammo;
      if (manual) order(s);
      step(s);
      expect(s.squad[0].reloading).toBe(true);
      return s.squad[0].reloadTime;
    };
    expect(time(10, true)).toBeCloseTo(base * M.timeMul);
    expect(time(10, false)).toBeCloseTo(base); // 적이 없을 때 스스로 하는 미리 장전
    expect(time(0, true)).toBeCloseTo(base);
  });

  it('펌프 산탄총: 직접 장전은 멀리 있는 적에 끊기지 않고, 가까이 붙으면 바로 쏜다', () => {
    const at = (distance: number): RunState => {
      const s = squadRun(quietBalance((b) => ((b.enemies.chaser.speed = 0), noFire(b))), [soldier({ classId: 'assault' })]);
      const m = s.squad[0];
      m.ammo = 2;
      addEnemy(s, 'chaser', m.x + distance, m.y);
      order(s);
      run(s, 1.2);
      return s;
    };
    expect(at(BALANCE.squadWeapons.shotgun.range - 40).squad[0].ammo).toBeGreaterThan(2);
    const near = at(M.breakRadius - 30).squad[0];
    expect(near.shotsFired).toBeGreaterThan(0);
  });

  it('펌프 산탄총은 혼자 있어도 적 앞에서 멈추지 않는다: 들어간 만큼 쏘고 다시 넣는다 (결정 97)', () => {
    for (const start of [0, 1, 2]) {
      const s = squadRun(quietBalance((b) => ((b.enemies.chaser.speed = 0), noFire(b))), [soldier({ classId: 'assault' })]);
      const m = s.squad[0];
      m.ammo = start;
      const e = addEnemy(s, 'chaser', m.x + 100, m.y);
      e.hp = e.maxHp = 1e9;
      run(s, 10);
      expect(m.shotsFired / BALANCE.squadWeapons.shotgun.pellets, `시작 ${start}발`).toBeGreaterThanOrEqual(8);
    }
  });

  it('같은 시드와 명령 기록이면 같은 결과이고, 명령이 없으면 새 필드가 쓰이지 않는다', () => {
    const play = (press: boolean): string => {
      const s = squadRun(structuredClone(BALANCE), [soldier({ id: 'a' }), soldier({ id: 'b', classId: 'heavy' }), soldier({ id: 'c', classId: 'assault' })], 5);
      for (let i = 0; i < 60 * 30 && !s.outcome; i++) {
        if (press && i % 300 === 299) order(s);
        step(s);
        if (!press) expect(s.squad.some((m) => m.reloadQueued || m.reloadManual)).toBe(false);
      }
      return JSON.stringify([s.tick, s.kills, s.squad.map((m) => [m.ammo, m.hp, m.damageDealt])]);
    };
    expect(play(true)).toBe(play(true));
    play(false);
  });

  it('장전 버튼: 넉넉함 → 부족 → 장전 중', () => {
    const s = rifles(4);
    expect(reloadButtonModel(s)).toMatchObject({ mode: 'full', orderable: 0 });
    s.squad[0].ammo = 20;
    expect(reloadButtonModel(s).mode).toBe('ready');
    s.squad[1].ammo = 4;
    expect(reloadButtonModel(s)).toMatchObject({ mode: 'low', orderable: 2 });
    order(s);
    step(s);
    expect(reloadButtonModel(s)).toMatchObject({ mode: 'busy', label: '장전 중 2', orderable: 0 });
  });
});

describe('탄약 칸', () => {
  it('모든 총이 전장 폭 안에 들어가고, 점사 총은 점사 단위로 묶인다', () => {
    for (const g of GUNS) {
      {
        const w = squadGunStats(BALANCE, g.id);
        for (const mul of [1, 1.2, 1.5]) {
          const p = pipsOf(Math.round(w.magazine * mul), w.burst);
          expect(p.count).toBeGreaterThan(1);
          expect(p.count).toBeLessThanOrEqual(PIP_MAX);
          expect(p.perPip % w.burst).toBe(0);
          expect(p.count * pipWidth(p.count) + p.count - 1).toBeLessThanOrEqual(15);
        }
      }
    }
    expect(pipsOf(6)).toEqual({ count: 6, perPip: 1 });
    expect(pipsOf(30, 3)).toEqual({ count: 5, perPip: 6 });
  });

  it('한 발이라도 남으면 한 칸은 켜져 있고, 0발이면 모두 꺼진다', () => {
    const p = pipsOf(150);
    expect(filledPips(p, 1)).toBe(1);
    expect(filledPips(p, 0)).toBe(0);
    expect(filledPips(p, 150)).toBe(p.count);
  });

  it('상태: 넉넉함 · 부족 · 비었음 · 대기 · 장전 중', () => {
    const s = rifles(1);
    const m = s.squad[0];
    const at = (o: Partial<typeof m>) => readAmmo(Object.assign(m, { ammo: 30, reloading: false, reloadQueued: false, reloadLeft: 0 }, o), s.balance)!;
    expect(at({}).state).toBe('ok');
    expect(at({ ammo: 8 }).state).toBe('low');
    expect(at({ ammo: 0 })).toMatchObject({ state: 'empty', filled: 0 });
    expect(at({ ammo: 15, reloadQueued: true }).state).toBe('queued');
    // 60발 연발(결정 97): 9발씩 7칸 → 장전 절반이면 다 찬 3칸
    expect(at({ ammo: 0, reloading: true, reloadLeft: 0.8, reloadTime: 1.6 })).toMatchObject({ state: 'reloading', step: 0.5, pips: 7, filled: 3 });
  });
});

describe('장전 시간표: 소리와 그림', () => {
  it('시점이 순서대로이고 소리 길이가 시간표와 같다', () => {
    const sound: Record<ReloadCueId, 'reload_mag' | 'reload_sniper' | 'reload_belt' | 'reload_cell'> = { mag: 'reload_mag', sniper: 'reload_sniper', belt: 'reload_belt', cell: 'reload_cell' };
    for (const [id, c] of Object.entries(RELOAD_CUES)) {
      const order = [0, c.release, c.out, c.in, c.rack, c.ready, c.dur];
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(SOUNDS[sound[id as ReloadCueId]].dur).toBe(c.dur);
    }
  });

  it('탄창은 빠지는 소리에 비고 끼우는 소리에 다시 꽂힌다', () => {
    for (const [kind, tier] of [['rifle', 'conventional'], ['sniper', 'conventional'], ['rifle', 'pulse']] as const) {
      const c = RELOAD_CUES[reloadCueOf(kind, tier)];
      const at = (t: number) => reloadMotion(kind, tier, false, t / c.dur);
      expect(at(c.out - 0.01).loaded).toBe(true);
      expect(at(c.out + 0.01)).toMatchObject({ loaded: false });
      expect(at(c.out + 0.01).drop).not.toBeNull();
      expect(at(c.in - 0.01)).toMatchObject({ loaded: false });
      expect(at(c.in + 0.01)).toMatchObject({ loaded: true, carry: null, kick: 1 });
    }
  });

  it('기관총은 덮개를 열고 탄띠를 건 뒤 덮개를 닫고, 노리쇠를 당긴다', () => {
    const c = RELOAD_CUES.belt;
    const at = (t: number) => reloadMotion('mg', 'conventional', false, t / c.dur);
    expect(at(c.release + 0.01).lid).toBe(true);
    expect(at(BELT_FEED.to + 0.01)).toMatchObject({ lid: true, belt: 1 });
    expect(at(c.in + 0.01).lid).toBe(false);
    expect(at((c.rack + c.ready) / 2).bolt).toBeGreaterThan(0);
  });

  it('산탄은 한 발마다 허리에서 꺼내 밀어 넣는다', () => {
    expect(reloadMotion('shotgun', 'conventional', true, 0.1)).toMatchObject({ frame: 0, loaded: true });
    expect(reloadMotion('shotgun', 'conventional', true, 0.1).carry).toBeGreaterThan(0);
    expect(reloadMotion('shotgun', 'conventional', true, SHELL_PUSH + 0.05).carry).toBeNull();
  });

  it('자동 산탄총은 탄창 교체음 한 번, 펌프 산탄총은 한 발씩', () => {
    const ids = (perShell: boolean): string[] =>
      new RunAudioDirector()
        .update({
          phase: 'playing', time: 0, tick: 0,
          squad: [{ id: 'a', state: 'active', ammo: 0, magazine: 8, reloading: true, reloadTime: 2.6, tier: 'conventional', weapon: 'shotgun', x: 0, y: 0 }],
          events: [{ type: 'soldierReload', index: 0, kind: 'shotgun', duration: 2.6, perShell }],
        } as unknown as Parameters<RunAudioDirector['update']>[0])
        .sounds.map((x) => x.id);
    expect(ids(false)).toContain('reload_mag');
    expect(ids(true)).not.toContain('reload_mag');
  });
});


describe('장전 단계 이벤트 (12.12)', () => {
  const GUN_CASES: [ReloadCueId, string[]][] = [
    ['mag', ['release', 'out', 'in', 'rack', 'ready']],
    ['sniper', ['release', 'out', 'in', 'rack', 'ready']],
    ['belt', ['release', 'out', 'feed', 'in', 'rack', 'ready']],
  ];
  /** 소총수 하나를 장전시키고 단계를 시각과 함께 모은다. every = 몇 틱마다 한 프레임인가 */
  const collect = (s: RunState, sec: number, every = 1, each?: (tick: number) => void): (ReloadStepEvent & { t: number })[] => {
    const tracker = new ReloadSteps();
    const out: (ReloadStepEvent & { t: number })[] = [];
    tracker.update(s);
    for (let i = 1; i <= sec * 60; i++) {
      each?.(i);
      step(s);
      if (i % every === 0) for (const e of tracker.update(s)) out.push({ ...e, t: s.time });
    }
    return out;
  };
  const arm = (s: RunState, kind: 'mg' | 'sniperRifle'): void => {
    const g = Object.values(GUNS).find((d) => d.family === (kind === 'mg' ? 'mg' : 'sniper') && !squadGunStats(s.balance, d.id).reloadPerRound)!;
    Object.assign(s.squad[0], { weapon: kind, gun: g.id });
  };

  it('탄창 총: 단계가 순서대로 한 번씩, 그림이 바뀌는 시점에 나온다', () => {
    for (const [cue, steps] of GUN_CASES) {
      const s = rifles(1);
      if (cue !== 'mag') arm(s, cue === 'belt' ? 'mg' : 'sniperRifle');
      s.squad[0].ammo = 0;
      const ev = collect(s, 6);
      expect(ev.map((e) => e.step)).toEqual(steps);
      expect(ev.every((e) => e.cue === cue)).toBe(true);
      const from = ev[0].t - RELOAD_CUES[cue].release / ev[0].speed;
      for (const [i, c] of reloadStepsOf(cue).entries()) expect(Math.abs(ev[i].t - from - c.at / ev[i].speed)).toBeLessThan(0.035);
    }
  });

  it('프레임이 느려도 빠지거나 겹치지 않는다', () => {
    const at = (every: number): string[] => {
      const s = rifles(1);
      s.squad[0].ammo = 0;
      return collect(s, 3, every).map((e) => e.step);
    };
    expect(at(12)).toEqual(at(1));
    expect(at(45)).toEqual(at(1));
  });

  const pump = (s: RunState): void => {
    const g = Object.values(GUNS).find((d) => squadGunStats(s.balance, d.id).reloadPerRound)!;
    Object.assign(s.squad[0], { weapon: g.family, gun: g.id, magazine: 6 });
  };

  it('산탄총: 발마다 밀어 넣기 → 들어감, 다 채우면 펌프', () => {
    for (const every of [1, 2, 10]) {
      const s = rifles(1);
      pump(s);
      s.squad[0].ammo = 2;
      expect(collect(s, 4, every).map((e) => e.step)).toEqual([...Array.from({ length: 4 }, () => ['push', 'shell']).flat(), 'pump']);
    }
  });

  it('다 채우자마자 쏘아 탄이 줄어도 펌프를 알린다', () => {
    const s = rifles(1);
    pump(s);
    Object.assign(s.squad[0], { ammo: 5, reloading: true, reloadTime: 0.4, reloadLeft: 0.02 });
    const tracker = new ReloadSteps();
    tracker.update(s);
    s.time += 1 / 30;
    Object.assign(s.squad[0], { ammo: 5, reloading: false, reloadLeft: 0 });
    expect(tracker.update(s).map((e) => e.step)).toEqual(['shell', 'pump']);
  });

  it('쓰러지면 멈춤을 한 번 알리고, 소형 장비를 쓰는 동안은 멈췄다가 남은 단계를 잇는다', () => {
    const down = rifles(2);
    down.squad[0].ammo = 0;
    const a = collect(down, 3, 1, (i) => {
      if (i === 30) down.squad[0].state = 'downed';
    }).filter((e) => e.index === 0);
    expect(a.map((e) => e.step)).toEqual(['release', 'out', 'stop']);

    const busy = rifles(1);
    busy.squad[0].ammo = 0;
    const b = collect(busy, 4, 1, (i) => {
      if (i >= 30 && i <= 60) busy.squad[0].itemBusy = i < 60 ? 1 : 0;
    });
    expect(b.map((e) => e.step)).toEqual(['release', 'out', 'stop', 'in', 'rack', 'ready']);
  });

  it('직접 장전은 빠른 만큼 speed 가 크다', () => {
    const s = rifles(1);
    s.squad[0].ammo = 20;
    order(s);
    const ev = collect(s, 3);
    expect(ev.every((e) => e.manual)).toBe(true);
    const auto = rifles(1);
    auto.squad[0].ammo = 0;
    expect(ev[0].speed / collect(auto, 3)[0].speed).toBeCloseTo(1 / M.timeMul, 3);
  });
});

describe('글자로 읽는 외침', () => {
  it('붙어 선 대원의 말풍선은 서로 겹치지 않는다', () => {
    const box = { w: 120, h: 20 };
    const placed: BubbleBox[] = [];
    for (const [x, y] of [[0, 0], [40, -5], [20, 8]]) placed.push({ ...box, x, y: clearBubble({ ...box, x, y }, placed) });
    for (const [i, a] of placed.entries()) for (const b of placed.slice(i + 1)) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(20);
    expect(clearBubble({ ...box, x: 300, y: 0 }, placed)).toBe(0); // 멀면 그대로
  });
});

// 지상 전투 이펙트 (작업 04 combat-fx): 강도별 상한, 입자 풀 상한, 피해 숫자 합치기·상한, 상태 판별, 시뮬레이션 불변
import { describe, expect, it } from 'vitest';
import { chargeProgress } from '../src/presentation/fx/chapterFx';
import { dashColor, spunUp } from '../src/presentation/fx/abilityPulse';
import { bossStyleFor, KILL_STYLES, killStyleFor } from '../src/presentation/fx/blastFx';
import { damageStage } from '../src/presentation/fx/bossFx';
import { CombatFx } from '../src/presentation/fx/combatFx';
import { BIG_DAMAGE, DamageNumbers, MERGE_WINDOW, numberStyle } from '../src/presentation/fx/damageNumbers';
import { ParticlePool } from '../src/presentation/fx/particles';
import { FX_LIMITS, limitsFor, MAX_PARTICLES } from '../src/presentation/fx/settings';
import { extraStatuses } from '../src/presentation/fx/statusFx';
import { fxWeaponOf, TRAIL_LEN } from '../src/presentation/fx/weaponFx';
import { withMotionDefault } from '../src/presentation/visualSettings';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';

describe('이펙트 상한', () => {
  it('강도가 낮을수록 적게 그리고, 움직임 줄이기는 낮음과 같은 양에 섬광을 어둡게 한다', () => {
    const at = (fx: 'low' | 'normal' | 'high', reduceMotion = false) => limitsFor({ fx, shake: 'normal', reduceMotion });
    expect(at('low').particles).toBeLessThan(at('normal').particles);
    expect(at('normal').particles).toBeLessThan(at('high').particles);
    expect(at('high').particles).toBe(MAX_PARTICLES);
    expect(at('high', true).particles).toBe(at('low').particles);
    expect(at('high', true).flash).toBeLessThan(1);
  });

  it('저장된 선택이 없으면 운영체제의 동작 줄이기를 따르고, 저장된 값이 우선한다', () => {
    expect(withMotionDefault(null, true)).toEqual({ reduceMotion: true });
    expect(withMotionDefault({ fx: 'high' }, true)).toEqual({ fx: 'high', reduceMotion: true });
    expect(withMotionDefault({ reduceMotion: false }, true)).toEqual({ reduceMotion: false });
    expect(withMotionDefault(null, false)).toEqual({ reduceMotion: false });
  });
});

describe('입자 풀', () => {
  it('상한을 넘지 않고, 중요한 입자는 자리를 덮어쓴다', () => {
    const pool = new ParticlePool(10);
    for (let i = 0; i < 30; i++) pool.spawn({ x: 0, y: 0, life: 1, color: '#fff' }, 6);
    expect(pool.count).toBe(6);
    expect(pool.spawn({ x: 0, y: 0, life: 1, color: '#fff' }, 6)).toBe(false);
    expect(pool.spawn({ x: 0, y: 0, life: 1, color: '#f00' }, 6, true)).toBe(true);
    expect(pool.count).toBe(6);
  });

  it('수명이 끝난 입자만 빠진다', () => {
    const pool = new ParticlePool(10);
    for (let i = 1; i <= 5; i++) pool.spawn({ x: 0, y: 0, life: i * 0.1, color: '#fff' });
    pool.update(0.25);
    expect(pool.count).toBe(3);
    pool.update(1);
    expect(pool.count).toBe(0);
  });
});

describe('피해 숫자', () => {
  it('같은 적의 피해를 짧은 시간 안에서 합친다', () => {
    const d = new DamageNumbers();
    d.add(1, 100, 0, 10, false, 0, 0, 16);
    d.update(0.1);
    d.add(1, 101, 0, 12, false, 0, 0, 16);
    d.add(2, 130, 0, 7, false, 0, 0, 16);
    expect(d.items.map((n) => n.amount)).toEqual([22, 7]);
  });

  it('합치는 시간이 지나면 새 숫자를 띄우고 지난 숫자는 곧 사라진다', () => {
    const d = new DamageNumbers();
    d.add(1, 100, 0, 10, false, 0, 0, 16);
    d.update(MERGE_WINDOW + 0.01);
    d.add(1, 100, 0, 10, false, 0, 0, 16);
    d.update(0.09);
    expect(d.items).toHaveLength(1);
  });

  it('상한에 닿으면 작은 피해가 큰 피해·치명타에 자리를 내준다', () => {
    const d = new DamageNumbers();
    for (let i = 0; i < 8; i++) d.add(i, i * 60, 0, 20 + i, false, 0, 300, 8);
    d.add(50, 0, 100, 5, false, 0, 300, 8);
    expect(d.items.some((n) => n.id === 50)).toBe(false);
    d.add(51, 0, 100, 90, false, 0, 300, 8);
    d.add(52, 0, 160, 1, true, 0, 300, 8);
    expect(d.items).toHaveLength(8);
    expect(d.items.map((n) => n.id)).toEqual(expect.arrayContaining([51, 52]));
  });

  it('분대 바깥쪽에 놓고 서로 겹치지 않게 흩는다', () => {
    const d = new DamageNumbers();
    for (let i = 0; i < 4; i++) d.add(i, 100, 0, 12, false, 0, 0, 16);
    for (const n of d.items) expect(Math.hypot(n.x, n.y)).toBeGreaterThan(95);
    const [a, b] = d.items;
    expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeGreaterThan(8);
  });

  it('큰 피해와 치명타만 강조한다', () => {
    expect(numberStyle({ amount: BIG_DAMAGE - 1, crit: false })).toBe('small');
    expect(numberStyle({ amount: BIG_DAMAGE, crit: false })).toBe('big');
    expect(numberStyle({ amount: 3, crit: true })).toBe('crit');
  });
});

describe('무기·처치·보스·상태 구분', () => {
  it('총기 계열과 궤적 길이', () => {
    expect(fxWeaponOf('sniperRifle')).toBe('sniper');
    expect(fxWeaponOf('rocket')).toBeNull();
    for (const t of ['conventional', 'laser', 'pulse'] as const) expect(TRAIL_LEN.shotgun[t]).toBeLessThan(TRAIL_LEN.rifle[t]);
  });

  it('계통마다 체액·얼룩 색이 다르다', () => {
    expect(new Set(Object.values(KILL_STYLES).map((s) => s.stain)).size).toBe(3);
    expect(KILL_STYLES.machine.machine).toBe(true);
  });

  it('역할이 있는 적은 계통 대신 역할의 색으로 부서진다', () => {
    expect(killStyleFor('vanguard')).toBe(KILL_STYLES.vanguard);
    expect(killStyleFor('vanguard', 'infector')).toBe(KILL_STYLES.infested);
    expect(killStyleFor('infested', 'outpost_spire').machine).toBe(true);
    expect(bossStyleFor('origin').fluid).not.toEqual(bossStyleFor().fluid);
  });

  it('챕터 4~7 신호마다 연출이 나오고, 모르는 연결 대상은 조용히 넘긴다', () => {
    const fx = new CombatFx();
    fx.kit.view.hw = fx.kit.view.hh = 500;
    for (const action of ['brood', 'volley', 'link', 'pulse', 'ward', 'summon', 'ring', 'phase'] as const) {
      fx.kit.clear();
      fx.handle([{ type: 'bossAction', role: 'origin', action, x: 0, y: 0 }]);
      expect(fx.counts().rings + fx.counts().particles, action).toBeGreaterThan(0);
    }
    fx.kit.clear();
    fx.handle([{ type: 'civilianFound', x: 0, y: 0 }, { type: 'civilianLost', x: 0, y: 0, alive: 1 }]);
    expect(fx.counts().rings).toBe(2);
    fx.handle([{ type: 'linkBroken', sourceId: 1, targetId: 2, cause: 'source' }, { type: 'stageCleared', stage: 1 }]);
    expect(fx.counts().rings).toBe(2);
  });

  it('예고 구역: 포격은 폭발과 그을음, 정신 파동은 고리만 남긴다', () => {
    const fx = new CombatFx();
    fx.kit.view.hw = fx.kit.view.hh = 500;
    fx.handle([{ type: 'hazardBlast', x: 0, y: 0, radius: 120, kind: 'pulse' }]);
    expect(fx.counts().rings).toBeGreaterThan(0);
    expect(fx.counts().decals).toBe(0);
    fx.handle([{ type: 'hazardBlast', x: 0, y: 0, radius: 80, kind: 'artillery' }]);
    expect(fx.counts().decals).toBeGreaterThan(0);
  });

  it('보호막에 막힌 명중은 0 대신 튕기는 불꽃만, 일부만 막히면 숫자도 띄운다', () => {
    const fx = new CombatFx();
    fx.kit.view.hw = fx.kit.view.hh = 500;
    fx.handle([{ type: 'enemyHit', id: 1, x: 0, y: 0, amount: 0, shielded: true }]);
    expect(fx.counts().texts).toBe(0);
    expect(fx.counts().particles).toBeGreaterThan(0);
    fx.handle([{ type: 'enemyHit', id: 1, x: 0, y: 0, amount: 12, shielded: true }]);
    expect(fx.counts().texts).toBe(1);
  });

  it('폭발 처치는 파편이 더 멀리 날아간다', () => {
    const topSpeed = (explosive: boolean) => {
      const fx = new CombatFx();
      let top = 0;
      fx.kit.burst = (_x, _y, o) => void (top = Math.max(top, o.speed[1]));
      fx.handle([{ type: 'enemyKilled', kind: 'brute', x: 0, y: 0, explosive }]);
      return top;
    };
    expect(topSpeed(true)).toBeGreaterThan(topSpeed(false) * 1.5);
  });

  it('보스 준비 동작의 진행 정도', () => {
    const total = { ward: 0.5, ring: 0.6 };
    const ai = { timerA: 0, timerB: 0, timerC: 0, wardLeft: 0, phase: 0 };
    expect(chargeProgress(ai, total)).toBeNull();
    expect(chargeProgress({ ...ai, charge: 'ward', chargeLeft: 0.25 }, total)).toBeCloseTo(0.5);
    expect(chargeProgress({ ...ai, charge: 'ring', chargeLeft: 0 }, total)).toBeNull();
  });

  it('보스 손상 단계', () => {
    expect([1, 0.6, 0.2].map(damageStage)).toEqual([0, 1, 2]);
  });

  it('기관총 제압·표적 공유를 표시 대상으로 고른다', () => {
    const fx = { slowLeft: 0, corrodeLeft: 0, markLeft: 0 };
    expect(extraStatuses({})).toEqual([]);
    expect(extraStatuses({ fx: { ...fx, mgSlowLeft: 0.4, shareLeft: 1 } })).toEqual(['suppressed', 'shared']);
    expect(extraStatuses({ fx: { ...fx, stunLeft: 0.5, jamLeft: 1 } })).toEqual(['stunned', 'jammed']);
  });

  it('질주 잔상과 가속 사격 김은 능력이 켜진 활동 대원에게만 붙는다', () => {
    const st = (id: string, activeLeft: number, stacks?: number) => ({ id, cooldownLeft: 0, cooldownMax: 0, activeLeft, stacks });
    expect(dashColor({ state: 'active', abilityStates: [st('assault_quick_recover', 1)] })).not.toBeNull();
    expect(dashColor({ state: 'active', abilityStates: [st('assault_quick_recover', 0)] })).toBeNull();
    expect(dashColor({ state: 'downed', abilityStates: [st('assault_hit_and_run', 1)] })).toBeNull();
    expect(spunUp({ state: 'active', abilityStates: [st('heavy_spin_up', 0, 3)] })).toBe(true);
    expect(spunUp({ state: 'active', abilityStates: [st('heavy_spin_up', 0, 2)] })).toBe(false);
  });

  it('능력 발동마다 연출이 나오고, 잦은 투지 회복은 간격을 둔다', () => {
    const fx = new CombatFx();
    fx.kit.view.hw = fx.kit.view.hh = 500;
    const ev = (abilityId: string) => ({ type: 'abilityTriggered' as const, index: 0, abilityId, x: 0, y: 0 });
    for (const id of ['assault_counter', 'assault_quick_recover', 'assault_hit_and_run', 'assault_frenzy', 'heavy_spin_up', 'sniper_execute']) {
      const before = fx.counts().particles;
      fx.handle([ev(id)]);
      expect(fx.counts().particles, id).toBeGreaterThan(before);
    }
    for (let i = 0; i < 5; i++) fx.handle([ev('assault_grit')]);
    expect(fx.ability.stats.assault_grit).toBe(1);
    fx.update(0.4);
    fx.handle([ev('assault_grit')]);
    expect(fx.ability.stats.assault_grit).toBe(2);
  });
});

describe('시뮬레이션과 분리', () => {
  /** 화면 그리기 대역: 모든 메서드·속성을 받아 넘긴다 */
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true }) as CanvasRenderingContext2D;

  function digest(s: RunState): string {
    return JSON.stringify([s.tick, s.kills, s.rng, s.aimRng, s.lootRng, s.enemies.map((e) => [e.id, e.x, e.y, e.hp]), s.squad.map((m) => [m.hp, m.ammo, m.shotsHit])]);
  }

  function run(withFx: boolean): { state: RunState; fx: CombatFx } {
    const state = createRunState(11);
    const fx = new CombatFx();
    for (let i = 0; i < 60 * 20; i++) {
      step(state);
      if (withFx) {
        // drawMid 는 캔버스 요소가 필요하므로 추적과 이벤트 처리만 돌린다
        fx.handle(state.events);
        fx.weapon.track(state);
        fx.boss.track(state);
        fx.update(1 / 60);
        fx.weapon.drawTrails(ctx, state);
      }
      state.events.length = 0;
    }
    return { state, fx };
  }

  it('이펙트를 돌려도 결과와 난수열이 같고, 상한을 지킨다', () => {
    const a = run(false);
    const b = run(true);
    expect(digest(b.state)).toBe(digest(a.state));
    expect(b.state.kills).toBeGreaterThan(0);
    expect(b.fx.weapon.stats.impacts).toBeGreaterThan(0);
    const c = b.fx.counts();
    expect(c.particles).toBeLessThanOrEqual(FX_LIMITS.normal.particles);
    expect(c.texts).toBeLessThanOrEqual(FX_LIMITS.normal.texts);
    b.fx.reset();
    expect(b.fx.kit.counts()).toEqual({ particles: 0, flashes: 0, rings: 0, smokes: 0, decals: 0, arcs: 0 });
  });
});

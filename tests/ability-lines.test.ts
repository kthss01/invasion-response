// 병과 능력 두 갈래 재설계 (결정 54, 07 개정 4): 데이터 구조와 새 행동형 능력의 시뮬레이션 효과.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { ABILITIES, CLASS_LINES, COMBAT_CLASSES, abilitiesForLines, abilityOptions } from '../src/content/classes';
import { abilityCooldownMul, abilityMobilityMul, abilityState, enemySpeedMul, quickRecoverDamageMul } from '../src/simulation/abilities';
import { damageEnemy } from '../src/simulation/combat';
import { createRangedEnemy } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import type { GameEvent, RunState } from '../src/simulation/state';
import type { ClassId, RankIndex } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

const FX = BALANCE.abilityFx;

const still = (mutate?: (b: Balance) => void) =>
  quietBalance((b) => {
    for (const e of Object.values(b.enemies)) e.speed = 0;
    mutate?.(b);
  });

const triggered = (s: RunState, id: string) =>
  s.events.filter((e): e is Extract<GameEvent, { type: 'abilityTriggered' }> => e.type === 'abilityTriggered' && e.abilityId === id);

const one = (classId: ClassId, abilities: string[], b = still(noFire), extra: Partial<Parameters<typeof soldier>[0]> = {}) =>
  squadRun(b, [soldier({ classId, rank: 7, abilities, ...extra })]);

describe('능력 데이터 (결정 54)', () => {
  it('2~6계급은 갈래 0 하나, 갈래 1 하나씩이고 고정 계급은 갈래가 없다', () => {
    for (const cls of COMBAT_CLASSES) {
      expect(CLASS_LINES[cls]).toHaveLength(2);
      for (let r = 2; r <= 6; r++) {
        expect(abilityOptions(cls, r as RankIndex).map((a) => a.line), `${cls} ${r}`).toEqual([0, 1]);
      }
      for (const r of [1, 7] as RankIndex[]) for (const a of abilityOptions(cls, r)) expect(a.line).toBeUndefined();
    }
  });

  it('단순 수치 능력은 행동형 능력으로 바뀌었다', () => {
    const ids = new Set(ABILITIES.map((a) => a.id));
    for (const gone of ['assault_tough', 'assault_quick_hands', 'assault_plating', 'heavy_long_burst', 'heavy_bulwark', 'sniper_swift_reload', 'sniper_quick_hands']) {
      expect(ids.has(gone), gone).toBe(false);
      expect(BALANCE.abilities[gone], gone).toBeUndefined();
    }
    for (const id of ['assault_grit', 'assault_hit_and_run', 'assault_counter', 'heavy_spin_up', 'heavy_suppress', 'sniper_stagger', 'sniper_execute']) expect(ids.has(id), id).toBe(true);
  });

  it('총기 궁합은 아는 계열만 쓰고 설명이 있다', () => {
    for (const a of ABILITIES) {
      if (!a.gunFit) continue;
      expect(a.gunFit.note.length).toBeGreaterThan(3);
      for (const f of a.gunFit.families) expect(['rifle', 'shotgun', 'sniper', 'mg']).toContain(f);
    }
  });
});

describe('돌격병 갈래', () => {
  it('돌파 사격: 반경 150 안에서 맞은 적을 밀어낸다', () => {
    const pushed = (abilities: string[]) => {
      const s = one('assault', abilities, still());
      const m = s.squad[0];
      const e = addEnemy(s, 'brute', m.x + 100, m.y);
      e.hp = e.maxHp = 1e6;
      run(s, 0.3);
      return e.x - (m.x + 100);
    };
    expect(pushed(['assault_breach_fire'])).toBeGreaterThan(pushed([]) + FX.breachPush.push - 1);
  });

  it('재빠른 몸놀림: 맞으면 1.5초 동안 이동 +25%, 이벤트는 켜질 때 한 번', () => {
    const s = one('assault', ['assault_quick_recover']);
    const m = s.squad[0];
    expect(abilityMobilityMul(s, m)).toBe(1);
    damageSoldier(s, m, 5);
    expect(abilityMobilityMul(s, m)).toBeCloseTo(1 + FX.quickRecover.speedBonus, 6);
    m.invuln = 0;
    damageSoldier(s, m, 5);
    expect(triggered(s, 'assault_quick_recover')).toHaveLength(1);
    run(s, FX.quickRecover.sec + 0.1);
    expect(abilityMobilityMul(s, m)).toBe(1);
  });

  it('재빠른 몸놀림: 빠져나오는 동안 받는 피해 −30% (2026-12-23)', () => {
    const s = one('assault', ['assault_quick_recover']);
    const m = s.squad[0];
    m.hp = m.maxHp = 1000;
    damageSoldier(s, m, 100); // 첫 피격은 감소 없음, 이 피격으로 켜진다
    expect(m.hp).toBe(900);
    m.invuln = 0;
    damageSoldier(s, m, 100);
    expect(m.hp).toBe(900 - Math.round(100 * (1 - FX.quickRecover.damageCut)));
  });

  it('재빠른 몸놀림: 반경 150 안에 적이 있는 동안 받는 피해 −15% (2026-12-24)', () => {
    const s = one('assault', ['assault_quick_recover']);
    const m = s.squad[0];
    m.hp = m.maxHp = 1000;
    const e = addEnemy(s, 'brute', m.x + 100, m.y);
    e.hp = e.maxHp = 1e6;
    step(s); // 공간 해시에 적을 넣는다
    m.hp = 1000;
    m.invuln = 0;
    damageSoldier(s, m, 100);
    expect(m.hp).toBe(1000 - Math.round(100 * (1 - FX.quickRecover.closeCut)));
    // 다른 능력이면 감소 없음
    const t = one('assault', ['assault_breach_fire']);
    const n = t.squad[0];
    n.hp = n.maxHp = 1000;
    addEnemy(t, 'brute', n.x + 100, n.y).hp = 1e6;
    step(t);
    n.hp = 1000;
    n.invuln = 0;
    damageSoldier(t, n, 100);
    expect(n.hp).toBe(900);
  });

  it('재빠른 몸놀림: 반경 150 안 동료도 받는 피해 −15%, 멀리 있는 동료는 그대로, 겹쳐도 한 번 (2026-12-24)', () => {
    const s = squadRun(still(noFire), [
      soldier({ id: 'a', classId: 'assault', rank: 7, abilities: ['assault_quick_recover'] }),
      soldier({ id: 'b', classId: 'assault', rank: 7, abilities: ['assault_quick_recover'] }),
      soldier({ id: 'h', classId: 'heavy', rank: 7, abilities: [] }),
      soldier({ id: 'f', classId: 'sniper', rank: 7, abilities: [] }),
    ]);
    const [a, b, h, f] = s.squad;
    a.x = 0; a.y = 0; b.x = 50; b.y = 0; h.x = 100; h.y = 0; f.x = 600; f.y = 0;
    const e = addEnemy(s, 'brute', -80, 0);
    e.hp = e.maxHp = 1e6;
    step(s);
    for (const m of [a, b, h, f]) {
      m.x = m === a ? 0 : m === b ? 50 : m === h ? 100 : 600;
      m.y = 0;
    }
    const cut = 1 - FX.quickRecover.closeCut;
    expect(quickRecoverDamageMul(s, h)).toBeCloseTo(cut, 9); // 두 돌격병 곁이지만 한 번만
    expect(quickRecoverDamageMul(s, f)).toBe(1);
    expect(quickRecoverDamageMul(s, a)).toBeCloseTo(cut, 9);
    // allyRadius 0: 자신만 (측정 비교용 끄기)
    s.balance = structuredClone(s.balance);
    s.balance.abilityFx.quickRecover.allyRadius = 0;
    expect(quickRecoverDamageMul(s, h)).toBe(1);
    expect(quickRecoverDamageMul(s, a)).toBeCloseTo(cut, 9);
  });

  it('제압 사격: 기관총 기본 제압(×0.8)보다 강하게 묶는다', () => {
    expect(FX.pinning.slowMul).toBeLessThan(BALANCE.squadWeapons.mg.hitSlow!.mul);
    expect(FX.pinning.sec).toBeGreaterThan(BALANCE.squadWeapons.mg.hitSlow!.sec);
  });

  it('투지: 반경 150 안 적을 처치하면 HP 2 회복 (멀면 없음)', () => {
    const s = one('assault', ['assault_grit']);
    const m = s.squad[0];
    m.hp = 50;
    damageEnemy(s, addEnemy(s, 'chaser', m.x + 100, m.y), 1e6, 0);
    expect(m.hp).toBe(50 + FX.grit.heal);
    damageEnemy(s, addEnemy(s, 'chaser', m.x + 400, m.y), 1e6, 0);
    expect(m.hp).toBe(50 + FX.grit.heal);
  });

  it('치고 빠지기: 처치하면 1초 동안 이동·연사 +25%', () => {
    const s = one('assault', ['assault_hit_and_run']);
    const m = s.squad[0];
    damageEnemy(s, addEnemy(s, 'chaser', m.x + 400, m.y), 1e6, 0);
    expect(abilityMobilityMul(s, m)).toBeCloseTo(1 + FX.hitAndRun.speedBonus, 6);
    expect(abilityCooldownMul(s, m)).toBeCloseTo(1 / (1 + FX.hitAndRun.fireRateBonus), 6);
    expect(triggered(s, 'assault_hit_and_run')).toHaveLength(1);
  });

  // 18 문서 1.1: 반경 110 → 150, 밀기 70 → 110. 밀기 무게를 따르므로 무거운 적이 아닌 추적체로 견준다 (전에는 거대체도 그대로 밀렸다)
  it('반격 충격: 맞으면 반경 150 안 적을 110 밀어내고 피해 20, 5초 쿨다운', () => {
    const s = one('assault', ['assault_counter']);
    const m = s.squad[0];
    const near = addEnemy(s, 'chaser', m.x + 60, m.y);
    near.hp = near.maxHp = 1000;
    const far = addEnemy(s, 'brute', m.x + 300, m.y);
    far.hp = far.maxHp = 1000;
    damageSoldier(s, m, 5);
    expect(near.hp).toBe(1000 - FX.counter.damage);
    expect(near.x).toBeCloseTo(m.x + 60 + FX.counter.push, 3);
    expect(far.hp).toBe(1000);
    expect(abilityState(m, 'assault_counter')!.cooldownLeft).toBe(5);
    m.invuln = 0;
    damageSoldier(s, m, 5);
    expect(near.hp).toBe(1000 - FX.counter.damage); // 쿨다운 중
  });

  it('광란 돌격: 돌입 중 처치마다 돌입 +0.5초, 한 번에 최대 +3초', () => {
    const s = one('assault', ['assault_close_quarters', 'assault_frenzy']);
    const m = s.squad[0];
    const cq = abilityState(m, 'assault_close_quarters')!;
    damageEnemy(s, addEnemy(s, 'chaser', m.x + 400, m.y), 1e6, 0);
    expect(cq.activeLeft).toBe(0); // 돌입 중이 아니면 없음
    cq.activeLeft = 4;
    for (let i = 0; i < 10; i++) damageEnemy(s, addEnemy(s, 'chaser', m.x + 400, m.y + i * 30), 1e6, 0);
    expect(cq.activeLeft).toBeCloseTo(4 + FX.frenzy.maxExtraSec, 6);
    expect(triggered(s, 'assault_frenzy')).toHaveLength(1);
  });
});

describe('중화기병 기관총 갈래', () => {
  const heavyRun = (abilities: string[], b = still()) =>
    squadRun(b, [soldier({ classId: 'heavy', rank: 7, abilities, loadout: { weaponTier: 'conventional', gun: 'lmg', armor: 'armor_basic', items: [] } })]);

  it('가속 사격: 쉬지 않고 쏘면 2초에 걸쳐 연사 +30%까지 오르고, 다 오르면 이벤트', () => {
    const s = heavyRun(['heavy_spin_up']);
    const m = s.squad[0];
    m.kitTimer = 1e9;
    m.magazine = m.ammo = 10000;
    const e = addEnemy(s, 'brute', m.x + 200, m.y);
    e.hp = e.maxHp = 1e7;
    run(s, 0.5);
    const mid = m.fx.sustain ?? 0;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    run(s, 2.5);
    expect(m.fx.sustain).toBe(1);
    expect(abilityCooldownMul(s, m)).toBeCloseTo(1 / (1 + FX.spinUp.maxBonus), 6);
    expect(abilityState(m, 'heavy_spin_up')!.stacks).toBe(3);
    expect(triggered(s, 'heavy_spin_up')).toHaveLength(1);
    e.alive = false; // 표적이 없어 쉬면 처음부터
    run(s, FX.spinUp.graceSec + 0.2);
    expect(m.fx.sustain).toBe(0);
  });

  it('탄막: 기관총에 맞은 원거리 적은 조준이 끊기고 1.5초 동안 조준하지 못한다', () => {
    const s = heavyRun(['heavy_suppress']);
    const m = s.squad[0];
    m.kitTimer = 1e9;
    const e = createRangedEnemy(s, 'spitter', m.x + 250, m.y);
    e.hp = e.maxHp = 1e7;
    e.ranged!.mode = 'aim';
    e.ranged!.timer = 0;
    let hit = false;
    for (let i = 0; i < 120 && !hit; i++) {
      step(s);
      hit = (e.fx?.jamLeft ?? 0) > 0;
    }
    expect(hit).toBe(true);
    expect(e.ranged!.mode).toBe('move');
    // 탄막이 없는 기관총 사수는 조준을 막지 않는다
    const p = heavyRun([]);
    p.squad[0].kitTimer = 1e9;
    const q = createRangedEnemy(p, 'spitter', p.squad[0].x + 250, p.squad[0].y);
    q.hp = q.maxHp = 1e7;
    run(p, 1);
    expect(q.fx?.jamLeft ?? 0).toBe(0);
  });
});

describe('저격병 갈래', () => {
  const sniperRun = (abilities: string[]) => one('sniper', abilities, still(), { aim: 100 });

  it('경직탄: 저격에 맞고 살아남은 적이 1초 동안 멈춘다 (보스 제외)', () => {
    const s = sniperRun(['sniper_stagger']);
    const m = s.squad[0];
    const e = addEnemy(s, 'chaser', m.x + 300, m.y);
    e.hp = e.maxHp = 1e6;
    let stunned = false;
    for (let i = 0; i < 180 && !stunned; i++) {
      step(s);
      stunned = (e.fx?.stunLeft ?? 0) > 0;
    }
    expect(stunned).toBe(true);
    expect(enemySpeedMul(s, e)).toBe(0);
  });

  it('급소 사격: 정밀 사수 강화탄은 일반 적을 한 발에 처치하고, 지휘 개체는 아니다', () => {
    const shotOn = (capture: boolean) => {
      const s = sniperRun(['sniper_marksman', 'sniper_execute']);
      const m = s.squad[0];
      const e = addEnemy(s, 'chaser', m.x + 300, m.y);
      e.hp = e.maxHp = 1e6;
      if (capture) e.captureHp = 10;
      run(s, 1.5);
      return { s, e };
    };
    const plain = shotOn(false);
    expect(plain.e.alive).toBe(false);
    expect(triggered(plain.s, 'sniper_execute')).toHaveLength(1);
    const boss = shotOn(true);
    expect(boss.e.alive).toBe(true);
    expect(triggered(boss.s, 'sniper_execute')).toHaveLength(0);
  });

  it('엄호 경계: 다른 대원 곁 120 안으로 붙은 적에게 응사한다', () => {
    const s = squadRun(still(), [
      soldier({ id: 'sn', classId: 'sniper', rank: 7, abilities: ['sniper_close_guard'] }),
      soldier({ id: 'al', classId: 'assault', rank: 1 }),
    ]);
    const [sn, al] = s.squad;
    sn.reloading = true;
    sn.reloadLeft = sn.reloadTime = 100;
    sn.ammo = 0;
    al.x = sn.x + 300;
    al.y = sn.y;
    const e = addEnemy(s, 'chaser', al.x + 60, al.y + 40);
    e.hp = e.maxHp = 1e6;
    run(s, 0.1);
    expect(triggered(s, 'sniper_close_guard')).toHaveLength(1);
  });
});

describe('abilitiesForLines (측정용 갈래 지정)', () => {
  it('고정 계급은 모두, 2~6계급은 지정한 갈래', () => {
    const all0 = abilitiesForLines('assault', 7, () => 0);
    expect(all0).toHaveLength(7);
    expect(all0[0]).toBe('assault_close_quarters');
    expect(all0.at(-1)).toBe('assault_spearhead');
    for (const id of all0.slice(1, 6)) expect(ABILITIES.find((a) => a.id === id)!.line).toBe(0);
    const mixed = abilitiesForLines('assault', 6, (r) => (r === 3 ? 1 : 0));
    expect(mixed).toContain('assault_grit');
    expect(mixed).toHaveLength(6);
    // 의무병 일병은 고정 능력이 둘이다
    expect(abilitiesForLines('support', 1, () => 0)).toHaveLength(2);
  });
});


describe('2026-12-23 수치 조정 (level-design 능력별 측정)', () => {
  it('쌍발: 두 발이고 한 발 피해 ×0.6 (발사당 ×1.2)', () => {
    const s = one('sniper', ['sniper_marksman', 'sniper_twin_shot'], still(noFire), {
      loadout: { weaponTier: 'conventional', gun: 'sniperRifle', armor: 'armor_basic', items: [] },
    });
    const m = s.squad[0].mods;
    expect(m.shots).toBe(1);
    expect(m.damageMul).toBeCloseTo(0.6, 9);
    expect((1 + m.shots) * m.damageMul).toBeCloseTo(1.2, 9);
  });

  // 18 문서 1.1: 전에는 두 갈래의 알 밀도를 같게 맞췄는데 싸우는 모습까지 같아져서, 이제 서로 반대로 간다
  it('산탄 두 갈래: 굵은 알은 촘촘하고 세게, 많은 알은 듬성듬성 넓게 나간다', () => {
    const mods = (ability: string) =>
      one('assault', ['assault_close_quarters', ability], still(noFire), {
        loadout: { weaponTier: 'conventional', gun: 'pumpShotgun', armor: 'armor_basic', items: [] },
      }).squad[0].mods;
    const base = BALANCE.squadWeapons.shotgun.pellets;
    const density = (m: ReturnType<typeof mods>) => (base + m.pellets) / m.coneMul;
    const thick = mods('assault_buckshot');
    const many = mods('assault_wide_spread');
    expect(density(thick)).toBeGreaterThan(base);
    expect(density(many)).toBeLessThan(base);
    expect(thick.damageMul * (base + thick.pellets)).toBeLessThan(many.damageMul * (base + many.pellets)); // 모두 맞으면 많은 알이 세다
  });
});

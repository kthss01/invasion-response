// 발동형 능력 (대원 육성 설계 07 4·9·10절, 결정 31)
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { findAbility } from '../src/content/classes';
import { abilityCooldownMul, abilityState, applyCorrode, enemyDamageTakenMul, ownerDamageMul } from '../src/simulation/abilities';
import { damageEnemy } from '../src/simulation/combat';
import { step } from '../src/simulation/simulation';
import { damageSoldier, squadSpeed } from '../src/simulation/squad';
import type { GameEvent, RunState } from '../src/simulation/state';
import type { ClassId } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

const FX = BALANCE.abilityFx;
const CHECK = FX.checkEveryTicks;

/** 적이 움직이지 않고 대원 주무기 피해가 0 인 런 */
const still = (mutate?: (b: Balance) => void) =>
  quietBalance((b) => {
    noFire(b);
    for (const e of Object.values(b.enemies)) e.speed = 0;
    mutate?.(b);
  });

const triggered = (s: RunState, id: string) =>
  s.events.filter((e): e is Extract<GameEvent, { type: 'abilityTriggered' }> => e.type === 'abilityTriggered' && e.abilityId === id);

const ticks = (s: RunState, n: number) => {
  for (let i = 0; i < n; i++) step(s);
};

const one = (classId: ClassId, abilities: string[], b = still(), extra: Partial<Parameters<typeof soldier>[0]> = {}) =>
  squadRun(b, [soldier({ classId, rank: 7, abilities, ...extra })]);

describe('능력 상태 (AbilityHudState, 07 9.2)', () => {
  it('가진 능력마다 hudAbilities 순서로 만들고, 쿨다운·횟수·중첩 칸을 채운다', () => {
    const s = one('assault', ['assault_spearhead', 'assault_grit', 'assault_close_quarters', 'assault_hold_on']);
    const st = s.squad[0].abilityStates;
    expect(st.map((a) => a.id)).toEqual(['assault_hold_on', 'assault_close_quarters', 'assault_spearhead', 'assault_grit']);
    expect(st[0]).toMatchObject({ usesLeft: 1, cooldownMax: 0 });
    expect(st[1]).toMatchObject({ cooldownLeft: 0, cooldownMax: 12 });
    expect(st[2].stacks).toBe(0);
  });

  it('병과 보조 행동 주기는 계급 1 능력 쿨다운과 같고, HUD 쿨다운은 kitTimer 를 따른다', () => {
    for (const [id, interval] of [
      ['heavy_rocket_launcher', BALANCE.classKits.rocket.interval],
      ['support_medic_kit', BALANCE.classKits.heal.interval],
    ] as const) {
      const t = findAbility(id)!.trigger;
      expect(t.kind === 'cooldown' && t.cooldownSec).toBe(interval);
    }
    const s = one('heavy', ['heavy_rocket_launcher']);
    s.squad[0].kitTimer = 3;
    step(s);
    const a = abilityState(s.squad[0], 'heavy_rocket_launcher')!;
    expect(a.cooldownMax).toBe(BALANCE.classKits.rocket.interval);
    expect(a.cooldownLeft).toBeGreaterThan(2.9);
  });
});

describe('돌격병', () => {
  it('돌입: 반경 150 안에 적 3 이상이면 4초 동안 연사·이동이 빨라지고 12초 쿨다운', () => {
    const s = one('assault', ['assault_close_quarters']);
    const m = s.squad[0];
    const base = squadSpeed(s);
    addEnemy(s, 'chaser', m.x + 100, m.y);
    addEnemy(s, 'chaser', m.x + 100, m.y + 30);
    ticks(s, CHECK);
    expect(triggered(s, 'assault_close_quarters')).toHaveLength(0); // 2마리로는 안 된다
    addEnemy(s, 'chaser', m.x + 100, m.y - 30);
    ticks(s, CHECK);
    expect(triggered(s, 'assault_close_quarters')).toHaveLength(1);
    const a = abilityState(m, 'assault_close_quarters')!;
    expect(a.activeLeft).toBeGreaterThan(3.8);
    expect(a.cooldownLeft).toBeGreaterThan(11.8);
    expect(abilityCooldownMul(s, m)).toBeCloseTo(1 / (1 + FX.closeQuarters.fireRateBonus));
    expect(squadSpeed(s)).toBeCloseTo(base * (1 + FX.closeQuarters.speedBonus));
    run(s, 4.1);
    expect(abilityCooldownMul(s, m)).toBe(1);
  });

  it('버티기: 작전당 1회 쓰러질 피해를 HP 1로 버티고 2초 무적', () => {
    const s = one('assault', ['assault_hold_on']);
    const m = s.squad[0];
    damageSoldier(s, m, 1e9);
    expect(m.state).toBe('active');
    expect(m.hp).toBe(1);
    expect(m.invuln).toBeGreaterThanOrEqual(2);
    expect(abilityState(m, 'assault_hold_on')!.usesLeft).toBe(0);
    expect(triggered(s, 'assault_hold_on')).toHaveLength(1);
    m.invuln = 0;
    damageSoldier(s, m, 1e9);
    expect(m.state).toBe('downed');
  });

  it('선봉: 처치마다 피해 +4% 중첩(최대 10), 가득이면 이동 +10%, 3초 지나면 사라진다', () => {
    const s = one('assault', ['assault_spearhead']);
    const m = s.squad[0];
    const base = squadSpeed(s);
    for (let i = 0; i < 12; i++) damageEnemy(s, addEnemy(s, 'chaser', 900, i * 40), 1e6, 0);
    const a = abilityState(m, 'assault_spearhead')!;
    expect(a.stacks).toBe(FX.spearhead.maxStacks);
    expect(triggered(s, 'assault_spearhead')).toHaveLength(1); // 가득 찰 때 한 번
    const e = addEnemy(s, 'chaser', 900, -100);
    expect(ownerDamageMul(s, 0, e)).toBeCloseTo(1 + FX.spearhead.perStack * FX.spearhead.maxStacks);
    expect(squadSpeed(s)).toBeCloseTo(base * (1 + FX.spearhead.fullSpeedBonus));
    run(s, FX.spearhead.stackSec + 0.1);
    expect(a.stacks).toBe(0);
    expect(ownerDamageMul(s, 0, e)).toBe(1);
  });
});

describe('중화기병', () => {
  it('로켓 발사기: 한 마리에는 쏘지 않고, 반경 85에 5마리 이상 모이면 쏜다', () => {
    const s = one('heavy', ['heavy_rocket_launcher']);
    const m = s.squad[0];
    m.kitTimer = 0;
    addEnemy(s, 'chaser', m.x + 250, m.y);
    run(s, 0.5);
    expect(triggered(s, 'heavy_rocket_launcher')).toHaveLength(0);
    for (let i = 0; i < 4; i++) addEnemy(s, 'chaser', m.x + 250 + (i % 2) * 20, m.y + 20 + i * 10);
    run(s, 0.5);
    expect(triggered(s, 'heavy_rocket_launcher')).toHaveLength(1);
    expect(s.projectiles.some((p) => p.kind === 'rocket') || s.events.some((e) => e.type === 'explosion')).toBe(true);
  });

  // 18 문서 1.1: 적 25 → 80 (25이던 때는 첫 무리에 써 버렸다). 분대 체력이 절반 이하면 그대로 25
  it('일제 포격: 사거리 안 적 80 이상이면 1.5초 동안 로켓 6발, 작전당 1회. 분대가 위태로우면 25부터', () => {
    const crowd = (s: RunState, n: number) => {
      for (let i = 0; i < n; i++) addEnemy(s, 'chaser', s.squad[0].x + 260 + (i % 10) * 12, s.squad[0].y - 50 + Math.floor(i / 10) * 12);
    };
    const hurt = one('heavy', ['heavy_barrage']);
    hurt.squad[0].kitTimer = 1e9;
    crowd(hurt, 26);
    run(hurt, 0.5);
    expect(triggered(hurt, 'heavy_barrage')).toHaveLength(0);
    hurt.squad[0].hp = hurt.squad[0].maxHp * 0.4;
    run(hurt, 0.5);
    expect(triggered(hurt, 'heavy_barrage')).toHaveLength(1);

    const s = one('heavy', ['heavy_rocket_launcher', 'heavy_barrage']);
    const m = s.squad[0];
    m.kitTimer = 1e9; // 보통 로켓은 쏘지 않는다
    crowd(s, FX.massEnemiesCount);
    run(s, 3);
    expect(triggered(s, 'heavy_barrage')).toHaveLength(1);
    expect(s.events.filter((e) => e.type === 'explosion')).toHaveLength(FX.barrage.rockets);
    expect(abilityState(m, 'heavy_barrage')!.usesLeft).toBe(0);
    run(s, 3);
    expect(triggered(s, 'heavy_barrage')).toHaveLength(1);
  });

  it('제압 사격: 기관총에 맞은 적은 1초 동안 느려진다', () => {
    const s = one('heavy', ['heavy_pinning_fire']);
    const m = s.squad[0];
    m.kitTimer = 1e9;
    const e = addEnemy(s, 'chaser', m.x + 200, m.y);
    run(s, 0.6);
    expect(e.fx?.slowLeft ?? 0).toBeGreaterThan(0);
  });

  it('부식 탄두·표적 지정: 받는 피해 배율 (표적 지정은 분대 피해만)', () => {
    const s = one('heavy', []);
    const e = addEnemy(s, 'chaser', 500, 0);
    e.hp = e.maxHp = 1000;
    applyCorrode(s, e);
    damageEnemy(s, e, 100, -1);
    expect(1000 - e.hp).toBe(Math.round(100 * FX.corrode.damageMul));
    e.fx!.markLeft = 1;
    expect(enemyDamageTakenMul(s, e, 0)).toBeCloseTo(FX.corrode.damageMul * FX.mark.damageMul);
    expect(enemyDamageTakenMul(s, e, -1)).toBeCloseTo(FX.corrode.damageMul);
  });

  it('충격·부식 탄두: 로켓 폭발이 적을 밀어내고 부식을 건다', () => {
    const s = one('heavy', ['heavy_rocket_launcher', 'heavy_shockwave', 'heavy_corrode'], still((b) => (b.classKits.rocket.minCluster = 1)));
    const m = s.squad[0];
    m.kitTimer = 0;
    const e = addEnemy(s, 'chaser', m.x + 200, m.y);
    e.hp = e.maxHp = 1e6;
    run(s, 1);
    expect(e.x).toBeGreaterThan(m.x + 200 + FX.shockwave.push * 0.8);
    expect(e.fx?.corrodeLeft ?? 0).toBeGreaterThan(0);
  });

  it('화력 폭풍: 로켓 쿨다운 −25%, 폭발 자리에 3초 불길', () => {
    const s = one('heavy', ['heavy_rocket_launcher', 'heavy_firestorm'], still((b) => (b.classKits.rocket.minCluster = 1)));
    const m = s.squad[0];
    m.kitTimer = 0;
    const e = addEnemy(s, 'chaser', m.x + 200, m.y);
    e.hp = e.maxHp = 1e6;
    run(s, 0.8);
    expect(s.squadFx.fires).toHaveLength(1);
    expect(abilityState(m, 'heavy_rocket_launcher')!.cooldownMax).toBeCloseTo(BALANCE.classKits.rocket.interval * FX.firestorm.cooldownMul);
    run(s, 3);
    const perTick = Math.round(FX.firestorm.dps * FX.firestorm.tickSec);
    expect(1e6 - e.hp).toBe(perTick * Math.round(FX.firestorm.sec / FX.firestorm.tickSec));
    expect(s.squadFx.fires).toHaveLength(0);
  });
});

describe('저격병', () => {
  const sniperRun = (abilities: string[]) => {
    const s = one('sniper', abilities, quietBalance((b) => (b.enemies.chaser.speed = 0)), { aim: 60 });
    return s;
  };

  it('정밀 사수: 8초마다 다음 한 발이 퍼짐 0, 피해 ×2.5', () => {
    const s = sniperRun(['sniper_marksman']);
    const m = s.squad[0];
    const e = addEnemy(s, 'chaser', m.x + 300, m.y);
    e.hp = e.maxHp = 1e6;
    run(s, 3);
    const hits = s.events.filter((x): x is Extract<GameEvent, { type: 'enemyHit' }> => x.type === 'enemyHit').map((x) => x.amount);
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits[0] / hits[1]).toBeCloseTo(FX.marksman.damageMul, 1);
    expect(triggered(s, 'sniper_marksman')).toHaveLength(1);
    expect(abilityState(m, 'sniper_marksman')!.cooldownLeft).toBeGreaterThan(4);
  });

  it('표적 지정: 사거리 안 엘리트·보스에 6초 동안 분대 피해 +25%', () => {
    const s = sniperRun(['sniper_mark']);
    const m = s.squad[0];
    m.fireTimer = 1e9;
    const plain = addEnemy(s, 'chaser', m.x + 200, m.y);
    ticks(s, CHECK);
    expect(triggered(s, 'sniper_mark')).toHaveLength(0);
    plain.captureHp = 10; // 지휘 개체(포획 대상)로 본다
    ticks(s, CHECK);
    expect(triggered(s, 'sniper_mark')).toHaveLength(1);
    expect(plain.fx!.markLeft).toBeGreaterThan(5.8);
  });

  // 18 문서 1.1: 30% → 40%
  it('마무리 사격: HP 40% 이하 적에게 피해 +60%', () => {
    const s = sniperRun(['sniper_finisher']);
    const e = addEnemy(s, 'chaser', 500, 0);
    e.hp = e.maxHp = 100;
    expect(ownerDamageMul(s, 0, e)).toBe(1);
    e.hp = 41;
    expect(ownerDamageMul(s, 0, e)).toBe(1);
    e.hp = 40;
    expect(ownerDamageMul(s, 0, e)).toBe(FX.finisher.damageMul);
  });

  it('근접 경계: 반경 120 안 적에게 장전 중이어도 즉시 한 발, 4초 쿨다운', () => {
    const s = sniperRun(['sniper_close_guard']);
    const m = s.squad[0];
    m.reloading = true;
    m.reloadLeft = m.reloadTime = 100;
    m.ammo = 0;
    addEnemy(s, 'chaser', m.x + 80, m.y).hp = 1e6;
    ticks(s, 2);
    expect(triggered(s, 'sniper_close_guard')).toHaveLength(1);
    expect(s.events.filter((e) => e.type === 'soldierFired')).toHaveLength(1);
    run(s, 2);
    expect(triggered(s, 'sniper_close_guard')).toHaveLength(1);
  });

  it('연쇄 저격: 처치하면 바로 다음 표적에 한 발 더 (연쇄 최대 FX.chain.max)', () => {
    const killsWith = (abilities: string[]) => {
      const s = sniperRun(abilities);
      const m = s.squad[0];
      for (const [dx, dy] of [
        [200, 0],
        [0, 220],
        [-240, 0],
        [0, -260],
        [180, 180],
      ]) {
        const e = addEnemy(s, 'chaser', m.x + dx, m.y + dy);
        e.hp = e.maxHp = 1;
      }
      run(s, 1.3); // 첫 발은 조준 사격 0.3초 뒤 (12.5). 다음 일반 사격(0.3 + 1.2초) 전까지
      return s.kills;
    };
    expect(killsWith([])).toBe(1);
    expect(killsWith(['sniper_chain_shot'])).toBe(1 + FX.chain.max);
  });
});

describe('의무병', () => {
  const supportRun = (abilities: string[], others: ClassId[] = ['rookie']) =>
    squadRun(still(), [soldier({ id: 's', classId: 'support', rank: 7, abilities }), ...others.map((c, i) => soldier({ id: `o${i}`, classId: c }))]);

  it('의무 장비: 다친 대원이 없으면 기다리고, 생기면 회복하고 8초 쿨다운', () => {
    const s = supportRun(['support_medic_kit']);
    const sup = s.squad[0];
    sup.kitTimer = 0;
    run(s, 1);
    expect(s.events.some((e) => e.type === 'squadHeal')).toBe(false);
    s.squad[1].hp = 50;
    ticks(s, CHECK);
    expect(s.squad[1].hp).toBe(50 + BALANCE.classKits.heal.amount);
    expect(triggered(s, 'support_medic_kit')).toHaveLength(1);
    expect(abilityState(sup, 'support_medic_kit')!.cooldownLeft).toBeGreaterThan(7.5);
  });

  it('전투 처치: 회복한 뒤 3초 동안 분대 이동 +15%, 연사 +10%', () => {
    const s = supportRun(['support_medic_kit', 'support_combat_care']);
    const base = squadSpeed(s);
    s.squad[0].kitTimer = 0;
    s.squad[1].hp = 50;
    ticks(s, CHECK);
    expect(s.squadFx.careLeft).toBeGreaterThan(2.8);
    expect(squadSpeed(s)).toBeCloseTo(base * (1 + FX.combatCare.speedBonus));
    expect(abilityCooldownMul(s, s.squad[1])).toBeCloseTo(1 / (1 + FX.combatCare.fireRateBonus));
  });

  it('연막: 분대 HP 50% 이하면 분대 자리에 연막, 연막 안 원거리 피해 −40%, 작전당 2회', () => {
    const s = supportRun(['support_long_smoke']);
    for (const m of s.squad) m.hp = 40;
    ticks(s, CHECK);
    expect(s.squadFx.smokes).toHaveLength(1);
    expect(s.events.some((e) => e.type === 'smokeDeployed')).toBe(true);
    expect(abilityState(s.squad[0], 'support_long_smoke')!.usesLeft).toBe(1);
    const o = s.squad[1];
    damageSoldier(s, o, 10, true);
    expect(o.hp).toBe(40 - 6);
    o.invuln = 0;
    damageSoldier(s, o, 10);
    expect(o.hp).toBe(34 - 10); // 근접 피해는 그대로
    run(s, 6.2);
    expect(abilityState(s.squad[0], 'support_long_smoke')!.usesLeft).toBe(0);
    run(s, 6.2);
    expect(triggered(s, 'support_long_smoke')).toHaveLength(2);
  });

  it('재기: 반경 안 안정화된 쓰러진 대원을 HP 30%로 일으킨다 (작전당 1회)', () => {
    const s = supportRun(['support_rally']);
    const o = s.squad[1];
    damageSoldier(s, o, 1e9);
    expect(o.state).toBe('downed');
    run(s, 0.3);
    expect(o.state).toBe('active');
    expect(o.hp).toBe(Math.round(o.maxHp * FX.rally.hpFrac));
    expect(triggered(s, 'support_rally')).toHaveLength(1);
    expect(s.events.some((e) => e.type === 'soldierRevived')).toBe(true);
    expect(s.squad[0].carrying).toBe(-1);
  });

  it('보호 장막: 분대 HP 35% 이하면 4초 동안 분대가 피해를 받지 않는다', () => {
    const s = supportRun(['support_shelter']);
    s.squad[0].kitTimer = 1e9; // 병과 회복은 끈다
    for (const m of s.squad) m.hp = 30;
    ticks(s, CHECK);
    expect(triggered(s, 'support_shelter')).toHaveLength(1);
    damageSoldier(s, s.squad[1], 20);
    expect(s.squad[1].hp).toBe(30);
    run(s, 4.1);
    damageSoldier(s, s.squad[1], 20);
    expect(s.squad[1].hp).toBe(10);
  });

  it('생명선: 분대 출혈 시간 +50%, 회복이 쓰러진 대원 HP 를 채워 일으킨다', () => {
    const plain = supportRun([]);
    damageSoldier(plain, plain.squad[1], 1e9);
    const s = supportRun(['support_medic_kit', 'support_lifeline']);
    const o = s.squad[1];
    damageSoldier(s, o, 1e9);
    expect(o.bleed).toBeCloseTo(plain.squad[1].bleed * FX.lifeline.bleedMul);
    const heals = Math.ceil((o.maxHp * FX.lifeline.reviveFrac) / FX.lifeline.downedHeal);
    for (let i = 0; i < heals; i++) {
      s.squad[0].kitTimer = 0;
      ticks(s, CHECK);
    }
    expect(o.state).toBe('active');
    expect(o.hp).toBe(heals * FX.lifeline.downedHeal);
  });
});

describe('결정성', () => {
  it('능력을 가진 고계급 분대도 같은 시드면 같은 결과', () => {
    const squad = () => [
      soldier({ id: 'a', classId: 'assault', rank: 7, abilities: ['assault_close_quarters', 'assault_breach_fire', 'assault_dash', 'assault_buckshot', 'assault_quick_hands', 'assault_hold_on', 'assault_spearhead'] }),
      soldier({ id: 'h', classId: 'heavy', rank: 7, abilities: ['heavy_rocket_launcher', 'heavy_wide_blast', 'heavy_pinning_fire', 'heavy_corrode', 'heavy_shockwave', 'heavy_barrage', 'heavy_firestorm'] }),
      soldier({ id: 's', classId: 'sniper', rank: 7, aim: 80, abilities: ['sniper_marksman', 'sniper_pierce', 'sniper_steady_hand', 'sniper_twin_shot', 'sniper_mark', 'sniper_close_guard', 'sniper_chain_shot'] }),
      soldier({ id: 'u', classId: 'support', rank: 7, abilities: ['support_medic_kit', 'support_field_command', 'support_long_smoke', 'support_quick_care', 'support_rally', 'support_shelter', 'support_lifeline'] }),
    ];
    const digest = () => {
      const s = squadRun(BALANCE, squad(), 9);
      for (let i = 0; i < 60 * 90; i++) step(s);
      const fired = s.events.filter((e) => e.type === 'abilityTriggered').length;
      return { fired, key: JSON.stringify([s.kills, s.squad.map((m) => [m.state, Math.round(m.hp), m.kills, m.abilityStates]), s.events.length]) };
    };
    const a = digest();
    expect(digest().key).toBe(a.key);
    expect(a.fired).toBeGreaterThan(5);
  }, 30_000); // 전투를 여러 번 돌린다. 여러 프로그램이 CPU 를 함께 쓸 때 기본 5초를 넘긴 적이 있다
});

describe('의무병 강화 계열 (결정 45, 12.10)', () => {
  const medicRun = (abilities: string[]) =>
    squadRun(still(), [soldier({ id: 's', classId: 'support', rank: 7, abilities: ['support_field_command', ...abilities] }), soldier({ id: 'o0', classId: 'rookie' }), soldier({ id: 'o1', classId: 'rookie' })]);

  it('전투 자극제: 반경 150 안 적 3 이상이면 발동, 반경 200 안 대원 4초 연사 +25%·장전 −30%, 10초 쿨다운', () => {
    const s = medicRun(['support_combat_stim']);
    const [m, o] = s.squad;
    const base = abilityCooldownMul(s, o);
    ticks(s, CHECK);
    expect(triggered(s, 'support_combat_stim')).toHaveLength(0);
    for (let i = 0; i < 3; i++) addEnemy(s, 'brute', m.x + 100, m.y + i * 10).hp = 1e9;
    ticks(s, CHECK);
    expect(triggered(s, 'support_combat_stim')).toHaveLength(1);
    const a = abilityState(m, 'support_combat_stim')!;
    expect(a.activeLeft).toBeGreaterThan(3.8);
    expect(a.cooldownLeft).toBeGreaterThan(9.8);
    // 야전 지휘(+10%)에 자극제(+25%)가 더해진다
    expect(abilityCooldownMul(s, o)).toBeCloseTo(1 / (1 / base + FX.combatStim.fireRateBonus), 9);
    // 반경 밖이면 받지 않는다
    o.x = m.x + FX.combatStim.radius + 50;
    expect(abilityCooldownMul(s, o)).toBe(1);
    run(s, 4.2);
    o.x = m.x;
    expect(abilityCooldownMul(s, o)).toBeCloseTo(base, 9);
  });

  it('전투 자극제: 장전 시간 −30%', () => {
    const s = medicRun(['support_combat_stim']);
    const o = s.squad[1];
    o.ammo = 0;
    step(s);
    const plain = o.reloadTime;
    const s2 = medicRun(['support_combat_stim']);
    abilityState(s2.squad[0], 'support_combat_stim')!.activeLeft = 4;
    s2.squad[1].ammo = 0;
    step(s2);
    expect(s2.squad[1].reloadTime).toBeCloseTo(plain * FX.combatStim.reloadMul, 6);
  });

  it('표적 공유: 의무병이 맞힌 적은 3초 동안 분대에게 받는 피해 +15%', () => {
    const b = still();
    const s = squadRun(b, [soldier({ id: 's', classId: 'support', rank: 7, abilities: ['support_target_share'] })]);
    const e = addEnemy(s, 'brute', s.squad[0].x + 150, s.squad[0].y);
    e.hp = e.maxHp = 1e9;
    for (let i = 0; i < 120 && !(e.fx?.shareLeft ?? 0); i++) step(s);
    expect(e.fx?.shareLeft ?? 0).toBeGreaterThan(0);
    expect(enemyDamageTakenMul(s, e, 0)).toBeCloseTo(FX.targetShare.damageMul, 9);
    expect(enemyDamageTakenMul(s, e, -1)).toBe(1); // 분대 피해에만
  });

  it('표적 공유가 없으면 표시하지 않는다', () => {
    const s = squadRun(still(), [soldier({ id: 's', classId: 'support', rank: 7, abilities: [] })]);
    const e = addEnemy(s, 'brute', s.squad[0].x + 150, s.squad[0].y);
    e.hp = e.maxHp = 1e9;
    run(s, 2);
    expect(e.fx?.shareLeft ?? 0).toBe(0);
  });

  it('사기 진작: 대원이 쓰러지면 나머지 6초 피해 +20%·받는 피해 −15%, 의무병이 쓰러지면 걸리지 않는다', () => {
    const s = medicRun(['support_morale']);
    const [m, o, p] = s.squad;
    const e = addEnemy(s, 'brute', m.x + 300, m.y);
    expect(ownerDamageMul(s, 1, e)).toBe(1);
    damageSoldier(s, p, 1e6);
    expect(p.state).toBe('downed');
    expect(s.squadFx.moraleLeft).toBeCloseTo(FX.morale.sec, 9);
    expect(triggered(s, 'support_morale')).toHaveLength(1);
    expect(ownerDamageMul(s, 1, e)).toBeCloseTo(FX.morale.damageMul, 9);
    const hp = o.hp;
    o.invuln = 0;
    damageSoldier(s, o, 20);
    expect(o.hp).toBe(hp - Math.round(20 * FX.morale.damageTakenMul));
    run(s, FX.morale.sec + 0.1);
    expect(s.squadFx.moraleLeft).toBe(0);
    // 의무병 자신이 쓰러지면 걸지 않는다
    const s2 = medicRun(['support_morale']);
    damageSoldier(s2, s2.squad[0], 1e6);
    expect(s2.squadFx.moraleLeft).toBe(0);
  });
});

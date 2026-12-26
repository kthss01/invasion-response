// 총기 종류(결정 35)·총마다 하나인 사격 방식(결정 81)·표적 우선순위(결정 39) 시뮬레이션 검증. 분대 설계 12.3·12.5·12.6
import { describe, expect, it } from 'vitest';
import { BALANCE, type SquadWeaponStats } from '../src/content/balance';
import { GUNS, gunTraits } from '../src/content/guns';
import { gunKind, squadGunStats } from '../src/simulation/gunStats';
import { createEnemy } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import { squadSpeed } from '../src/simulation/squad';
import { aimSpread, soldierWeapon } from '../src/simulation/weapons';
import type { RunState } from '../src/simulation/state';
import type { ClassId, DeployedSoldier, GunId, TargetPriority } from '../src/squad/contract';
import { benchGun, type Situation } from '../tools/gunBench';
import { addEnemy, quietBalance, run, soldier, squadRun } from './helpers';

/** 총기·표적 우선순위를 지정한 시험 대원 */
function armed(opts: { classId?: ClassId; gun?: GunId; priority?: TargetPriority; abilities?: string[]; aim?: number; id?: string }): DeployedSoldier {
  const base = soldier({ classId: opts.classId, abilities: opts.abilities, aim: opts.aim, id: opts.id });
  return {
    ...base,
    loadout: { ...base.loadout, ...(opts.gun ? { gun: opts.gun } : {}) },
    ...(opts.priority ? { targetPriority: opts.priority } : {}),
  };
}

/** 장전 포함 시간당 화력 (전탄 명중, 서서 예열 끝난 상태) */
function sustainedDps(w: SquadWeaponStats): number {
  const perShot = w.damage * w.pellets;
  const cycles = w.magazine / w.burst;
  const fireTime = (cycles * w.cooldown) / (w.spinUp ? w.spinUp.to : 1);
  const reload = w.reloadPerRound ? w.reloadTime * w.magazine : w.reloadTime;
  return (w.magazine * perShot) / (fireTime + reload);
}

describe('총기 종류 (결정 35, 12.3)', () => {
  it('계열 기본 총은 계열 키 수치를 그대로 쓰고, 나머지 총은 자기 수치를 쓴다', () => {
    expect(squadGunStats(BALANCE, 'assaultRifle')).toBe(BALANCE.squadWeapons.rifle);
    expect(squadGunStats(BALANCE, 'pumpShotgun')).toBe(BALANCE.squadWeapons.shotgun);
    expect(squadGunStats(BALANCE, 'lmg')).toBe(BALANCE.squadWeapons.mg);
    expect(squadGunStats(BALANCE, 'sniperRifle')).toBe(BALANCE.squadWeapons.sniperRifle);
    for (const g of ['battleRifle', 'carbine', 'autoShotgun', 'dmr', 'hmg'] as const) expect(squadGunStats(BALANCE, g)).toBe(BALANCE.squadWeapons[g]);
    expect(gunKind('dmr')).toBe('sniperRifle');
    expect(gunKind('hmg')).toBe('mg');
    expect(gunKind('carbine')).toBe('rifle');
  });

  it('12.3 표의 성격: 탄창·장전·관통', () => {
    const w = BALANCE.squadWeapons;
    expect(w.battleRifle!.magazine).toBe(24);
    expect(w.battleRifle!.pierce).toBe(1);
    expect(w.autoShotgun!.magazine).toBe(28);
    expect(w.autoShotgun!.reloadTime).toBeGreaterThan(w.shotgun.reloadTime * w.shotgun.magazine * 0.5);
    expect(w.dmr!.pierce).toBe(2);
    expect(w.dmr!.pierceFalloff).toBeUndefined();
    expect(w.dmr!.range).toBeGreaterThan(w.sniperRifle.range);
    expect(w.mg.magazine).toBe(120);
    expect(w.mg.reloadTime).toBe(2.5);
    expect(w.hmg!.magazine).toBe(220);
    expect(w.hmg!.reloadTime).toBe(4.5);
    expect(w.hmg!.brace).toEqual({ delay: 0.5, spreadMul: 0.5, damageMul: 1.35 });
    expect(w.carbine!.range).toBeLessThan(w.rifle.range);
    expect(w.carbine!.reloadTime).toBeLessThan(w.rifle.reloadTime);
    expect(w.carbine!.moveSpreadMul).toBe(1); // 걸어도 퍼지지 않는다
    expect(w.rifle.moveSpreadMul!).toBeGreaterThan(1.4);
  });

  it('탄창을 늘려도 총마다 성격이 남는다 (결정 97): 카빈은 적게 들고 빨리 갈고, 기관총이 가장 많고, 저격총이 가장 적다', () => {
    const w = BALANCE.squadWeapons;
    expect(w.rifle.magazine).toBe(60);
    expect(w.rifle.reloadTime).toBe(1.6);
    expect(w.rifle.damage).toBeCloseTo(6, 9);
    expect(w.carbine!.magazine).toBeLessThan(w.rifle.magazine);
    expect(w.battleRifle!.magazine).toBeLessThan(w.carbine!.magazine);
    expect(w.mg.magazine).toBeGreaterThanOrEqual(w.rifle.magazine * 2);
    expect(w.hmg!.magazine).toBeGreaterThan(w.mg.magazine);
    expect(w.sniperRifle.magazine).toBeLessThan(w.dmr!.magazine);
    for (const g of GUNS) expect(squadGunStats(BALANCE, g.id).magazine, g.id).toBeGreaterThanOrEqual(w.sniperRifle.magazine);
  });

  it('설명 글의 탄창 수는 수치와 같다', () => {
    for (const g of GUNS) {
      const n = /탄창? (\d+)/.exec(g.description);
      if (n) expect(Number(n[1]), g.id).toBe(squadGunStats(BALANCE, g.id).magazine);
    }
  });

  it('같은 계열 총의 장전 포함 시간당 화력(한 명에게)은 기본 총의 0.6~1.4배 안이다. 나머지는 관통과 걷기로 갈린다 (중기관총이 가장 강하다, 12.8)', () => {
    const family: Record<string, GunId> = { rifle: 'assaultRifle', shotgun: 'pumpShotgun', sniper: 'sniperRifle', mg: 'lmg' };
    for (const g of GUNS) {
      const ref = sustainedDps(squadGunStats(BALANCE, family[g.family]));
      const own = sustainedDps(squadGunStats(BALANCE, g.id));
      expect(own / ref, g.id).toBeGreaterThan(0.6);
      expect(own / ref, g.id).toBeLessThan(1.4);
    }
  });

  it('출격 데이터의 총기를 대원이 든다 (없으면 병과 기본 총)', () => {
    const s = squadRun(quietBalance(), [armed({ classId: 'heavy', gun: 'hmg', id: 'a' }), armed({ classId: 'heavy', id: 'b' })]);
    expect(s.squad[0].gun).toBe('hmg');
    expect(s.squad[0].weapon).toBe('mg');
    expect(s.squad[0].magazine).toBe(220);
    expect(s.squad[1].gun).toBe('hmg'); // 결정 43: 중화기병 기본 총은 중기관총
    expect(s.squad[1].targetPriority).toBe('tough');
  });
});

describe('사격 방식은 총마다 하나 (결정 81, 12.5)', () => {
  it('돌격소총은 연발로 고정: 한 발씩 초당 다섯 발 (19 문서 3절 수치)', () => {
    const w = squadGunStats(BALANCE, 'assaultRifle');
    expect(w.burst).toBe(1);
    expect(w.cooldown).toBeCloseTo(0.2, 9);
    expect(w.damage).toBeCloseTo(6, 9);
    expect(w.spread).toBeCloseTo(0.18, 9);
    expect(w.magazine).toBe(60);
  });

  it('모든 총이 방아쇠 한 번에 한 발 (점사 묶음 없음)', () => {
    for (const g of GUNS) expect(squadGunStats(BALANCE, g.id).burst, g.id).toBe(1);
  });

  it('옛 출격 데이터에 남은 fireMode 는 무시한다 (같은 총이면 같은 수치·같은 런)', () => {
    const plain = armed({ gun: 'assaultRifle', id: 'a' });
    const old = { ...plain, loadout: { ...plain.loadout, fireMode: 'single' } } as DeployedSoldier;
    const a = squadRun(quietBalance(), [plain]);
    const b = squadRun(quietBalance(), [old]);
    expect(soldierWeapon(b, b.squad[0])).toEqual(soldierWeapon(a, a.squad[0]));
    expect('fireMode' in b.squad[0].loadout).toBe(false);
  });

  it('조준 사격: 저격총은 새 표적이면 0.3초 조준한 뒤 쏜다 (지정사수 소총은 바로)', () => {
    const firstShot = (gun: GunId): number => {
      const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ classId: 'sniper', gun })]);
      const e = addEnemy(s, 'chaser', s.squad[0].x + 300, s.squad[0].y);
      e.hp = e.maxHp = 1e9;
      for (let i = 0; i < 120; i++) {
        step(s);
        if (s.projectiles.length > 0) return i;
      }
      return -1;
    };
    const aimed = firstShot('sniperRifle');
    const quick = firstShot('dmr');
    expect(aimed - quick).toBeGreaterThanOrEqual(Math.round(0.3 * 60) - 1);
  });
});

describe('이동 중 퍼짐·거치 사격 (12.3)', () => {
  function moving(s: RunState, on: boolean): void {
    // 움직였다고 보게 마지막 위치를 어긋나게 둔 뒤 한 틱 (사격 갱신이 stillTime 을 정한다)
    for (const m of s.squad) {
      m.stillTime = on ? 0 : 10;
      m.lastX = m.x;
      m.lastY = m.y;
    }
  }

  it('저격총은 이동 중 퍼짐 ×1.4, 흔들림 없는 손이면 늘지 않는다', () => {
    const s = squadRun(quietBalance(), [armed({ classId: 'sniper', aim: 50, id: 'a' }), armed({ classId: 'sniper', aim: 50, abilities: ['sniper_steady_hand'], id: 'b' })]);
    moving(s, false);
    const still = [aimSpread(s, s.squad[0]), aimSpread(s, s.squad[1])];
    moving(s, true);
    expect(aimSpread(s, s.squad[0])).toBeCloseTo(still[0] * 1.4, 9);
    expect(aimSpread(s, s.squad[1])).toBeCloseTo(still[1], 9);
  });

  // 18 문서 1.1: 거치 사격은 "대기 없음"에서 "걸으면서도 거치"로 바뀌었다
  it('중기관총은 멈춘 지 0.5초 뒤 거치(퍼짐 절반), 거치 사격 능력이면 걸으면서도 거치', () => {
    const s = squadRun(quietBalance(), [armed({ classId: 'heavy', gun: 'hmg', aim: 50, id: 'a' }), armed({ classId: 'heavy', gun: 'hmg', aim: 50, abilities: ['heavy_braced'], id: 'b' })]);
    const at = (still: number) => {
      for (const m of s.squad) m.stillTime = still;
      return [aimSpread(s, s.squad[0]), aimSpread(s, s.squad[1])];
    };
    const moved = at(0);
    const short = at(0.2);
    const long = at(0.6);
    expect(short[0]).toBeCloseTo(moved[0] / 1.6, 9); // 멈춤: 이동 퍼짐만 빠진다
    expect(long[0]).toBeCloseTo(short[0] * 0.5, 9); // 거치
    expect(short[1]).toBeCloseTo(long[1], 9); // 능력: 대기 없이 거치
    expect(moved[1]).toBeCloseTo(long[1], 9); // 걸어도 같다
  });
});

describe('표적 우선순위 (결정 39, 12.6)', () => {
  /** 대원 하나와 적 둘(가까운 a, 먼 b)을 두고 첫 발 방향(+1 = a 쪽 오른쪽, −1 = b 쪽 왼쪽) */
  function firstTarget(priority: TargetPriority, setup: (s: RunState) => void, classId: ClassId = 'rookie'): number {
    const s = squadRun(
      quietBalance((b) => {
        for (const k of ['chaser', 'runner', 'brute'] as const) b.enemies[k].speed = 0;
        b.classKits.rocket.damage = 0;
      }),
      [armed({ classId, priority, gun: classId === 'sniper' ? 'dmr' : undefined })],
    );
    s.squad[0].kitTimer = 1e9;
    setup(s);
    for (let i = 0; i < 180; i++) {
      const before = s.projectiles.length;
      step(s);
      if (s.projectiles.length > before) return Math.sign(s.projectiles[before].vx);
    }
    throw new Error('발사하지 않음');
  }
  const near = (s: RunState, kind: 'chaser' | 'brute' | 'runner' = 'chaser') => {
    const e = createEnemy(s, kind, s.squad[0].x + 150, s.squad[0].y);
    e.hp = e.maxHp = 1e6;
    return e;
  };
  const far = (s: RunState, kind: 'chaser' | 'brute' | 'runner' = 'chaser') => {
    const e = createEnemy(s, kind, s.squad[0].x - 250, s.squad[0].y);
    e.hp = e.maxHp = 1e6;
    return e;
  };

  it('가장 가까운 적', () => {
    expect(firstTarget('nearest', (s) => (near(s), far(s)))).toBe(1);
  });

  it('위험한 적 우선: 정예가 더 멀어도 먼저', () => {
    expect(
      firstTarget('dangerous', (s) => {
        near(s);
        far(s).variant = 'elite';
      }),
    ).toBe(-1);
  });

  it('단단한 적 우선: 최대 체력이 큰 적', () => {
    expect(
      firstTarget('tough', (s) => {
        near(s);
        far(s).maxHp = 2e6;
      }),
    ).toBe(-1);
  });

  it('마무리: 남은 체력이 가장 낮은 적', () => {
    expect(
      firstTarget('finisher', (s) => {
        near(s);
        far(s).hp = 10;
      }),
    ).toBe(-1);
  });

  it('밀집 지역: 주변 적이 가장 많은 적', () => {
    expect(
      firstTarget('cluster', (s) => {
        near(s);
        far(s);
        for (let i = 0; i < 3; i++) createEnemy(s, 'chaser', s.squad[0].x - 250 - 20 * (i + 1), s.squad[0].y + 10).hp = 1e6;
      }),
    ).toBe(-1);
  });

  it('원거리 적 우선은 원거리 적이 없으면 가장 가까운 적', () => {
    expect(firstTarget('ranged', (s) => (near(s), far(s)))).toBe(1);
  });

  it('안전 규칙: 근접 위협 반경 안 적이 있으면 우선순위와 무관하게 먼저 쏜다', () => {
    expect(
      firstTarget('tough', (s) => {
        const e = createEnemy(s, 'chaser', s.squad[0].x + 60, s.squad[0].y);
        e.hp = e.maxHp = 1e6;
        far(s).maxHp = 2e6;
      }),
    ).toBe(1);
  });

  it('표적은 0.25초마다 다시 고른다 (그 사이 더 우선인 적이 나타나도 바꾸지 않는다)', () => {
    const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ priority: 'tough' })]);
    const a = near(s);
    step(s);
    expect(s.squad[0].targetId).toBe(a.id);
    const b = far(s);
    b.maxHp = 2e6;
    step(s);
    expect(s.squad[0].targetId).toBe(a.id);
    run(s, BALANCE.squad.retargetInterval);
    expect(s.squad[0].targetId).toBe(b.id);
  });
});

describe('07 개정 2 능력', () => {
  // 18 문서 1.1: 둘 다 +2알이던 것을 굵은 알(피해·관통)과 많은 알(알 수·퍼짐)로 갈랐다
  it('대구경 산탄·넓은 살포: 굵은 알은 피해 ×1.2·관통 +1·원뿔 ×0.75, 많은 알은 +4알·원뿔 ×1.6. 산탄총이 아니면 붙지 않는다', () => {
    const [thick, many] = [['assault_buckshot'], ['assault_wide_spread']];
    const s = squadRun(quietBalance(), [
      armed({ classId: 'assault', abilities: thick, id: 'a' }),
      armed({ classId: 'assault', gun: 'autoShotgun', abilities: many, id: 'b' }),
      armed({ classId: 'rookie', gun: 'assaultRifle', abilities: [...thick, ...many], id: 'c' }),
    ]);
    const [pump, auto, rifle] = s.squad;
    expect(pump.mods).toMatchObject({ damageMul: 1.2, pierce: 1, pellets: 0, coneMul: 0.75 });
    expect(auto.mods).toMatchObject({ damageMul: 1, pierce: 0, pellets: 4, coneMul: 1.6 });
    expect(rifle.mods).toMatchObject({ damageMul: 1, pierce: 0, pellets: 0, coneMul: 1 });
  });

  it('전력 질주: 돌입 중 이동 +15% 추가 (합 +30%)', () => {
    const s = squadRun(quietBalance(), [armed({ classId: 'assault', abilities: ['assault_close_quarters', 'assault_dash'] })]);
    const cq = s.squad[0].abilityStates.find((a) => a.id === 'assault_close_quarters')!;
    cq.activeLeft = 1;
    const fx = BALANCE.abilityFx;
    return import('../src/simulation/abilities').then(({ abilityMobilityMul }) => {
      expect(abilityMobilityMul(s, s.squad[0])).toBeCloseTo(1 + fx.closeQuarters.speedBonus + fx.dash.speedBonus, 9);
    });
  });
});

describe('기관총 제압 화기 (결정 44, 12.8)', () => {
  /** 서 있는 중화기병(중기관총 기본 아님 → gun 지정)과 멈춘 단단한 적 하나 */
  function gunner(gun: GunId = 'hmg') {
    const s = squadRun(
      quietBalance((b) => {
        b.enemies.brute.speed = 0;
        b.classKits.rocket.damage = 0;
      }),
      [armed({ classId: 'heavy', gun })],
    );
    s.squad[0].kitTimer = 1e9;
    const e = addEnemy(s, 'brute', s.squad[0].x + 250, s.squad[0].y);
    e.hp = e.maxHp = 1e9;
    return { s, e };
  }
  const shotsIn = (s: RunState, sec: number) => {
    s.events.length = 0; // 앞서 쌓인 이벤트는 세지 않는다
    let n = 0;
    for (let i = 0; i < Math.round(sec * 60); i++) {
      step(s);
      n += s.events.filter((ev) => ev.type === 'soldierFired').length;
      s.events.length = 0; // 이벤트는 표시층이 비운다
    }
    return n;
  };

  it('예열: 처음 0.5초보다 예열 뒤 0.5초에 훨씬 많이 쏜다 (×0.5 → ×1.6)', () => {
    const { s } = gunner();
    const cold = shotsIn(s, 0.5);
    run(s, 1);
    const hot = shotsIn(s, 0.5);
    expect(s.squad[0].spin).toBe(1);
    expect(hot).toBeGreaterThanOrEqual(cold * 2);
  });

  it('장전하면 예열이 처음부터', () => {
    const { s } = gunner();
    run(s, 1.5);
    expect(s.squad[0].spin).toBe(1);
    s.squad[0].ammo = 0;
    step(s);
    expect(s.squad[0].reloading).toBe(true);
    expect(s.squad[0].spin).toBe(0);
  });

  it('기본 관통 1, 중기관총에 맞은 적은 0.9초 30% 감속 (중첩 없음)', async () => {
    const { enemySpeedMul } = await import('../src/simulation/abilities');
    const w = BALANCE.squadWeapons.hmg!;
    expect(w.pierce).toBe(1);
    expect(BALANCE.squadWeapons.mg.pierce).toBe(1);
    const { s, e } = gunner();
    run(s, 0.6);
    expect(enemySpeedMul(s, e)).toBeCloseTo(0.7, 9);
    e.x += 2000; // 사거리 밖으로 (사격이 멈추면 마지막 명중 0.9초 뒤 풀린다)
    run(s, 1.5);
    expect(enemySpeedMul(s, e)).toBe(1);
  });

  it('예광탄: 3발마다 soldierFired.tracer', () => {
    const { s } = gunner();
    let shots = 0;
    let tracers = 0;
    for (let i = 0; i < 120; i++) {
      step(s);
      for (const ev of s.events) {
        if (ev.type !== 'soldierFired') continue;
        shots++;
        if (ev.tracer) tracers++;
      }
      s.events.length = 0;
    }
    expect(shots).toBeGreaterThan(6);
    expect(tracers).toBe(Math.floor(shots / 3));
  });

  it('사격 중 이동 −15%', async () => {
    const { squadSpeed } = await import('../src/simulation/squad');
    const { s } = gunner();
    const idle = squadSpeed(s);
    run(s, 0.5);
    expect(squadSpeed(s)).toBeCloseTo(idle * 0.85, 6);
  });

  it('걸으며 쏘면 연사가 줄어든다 (moveRateMul)', () => {
    const still = gunner();
    run(still.s, 1.2);
    const a = shotsIn(still.s, 1);
    const walk = gunner();
    run(walk.s, 1.2);
    let b = 0;
    walk.s.events.length = 0;
    for (let i = 0; i < 60; i++) {
      walk.s.squad[0].lastX = walk.s.squad[0].x + 5; // 매 틱 움직인 것으로 본다
      step(walk.s);
      b += walk.s.events.filter((ev) => ev.type === 'soldierFired').length;
      walk.s.events.length = 0;
    }
    expect(b).toBeLessThan(a * 0.85);
  });

  it('사거리는 소총의 ×1.2, 경기관총도 거치(대기 0.8초)', () => {
    expect(BALANCE.squadWeapons.mg.range).toBeCloseTo(BALANCE.squadWeapons.rifle.range * 1.2, 9);
    expect(BALANCE.squadWeapons.hmg!.range).toBeCloseTo(BALANCE.squadWeapons.rifle.range * 1.2, 9);
    expect(BALANCE.squadWeapons.mg.brace!.delay).toBe(0.8);
  });
});

describe('저격총 강점 (결정 44, 12.9)', () => {
  const sw = BALANCE.squadWeapons.sniperRifle;

  it('조준 사격 한 발이 같은 단계 군중 적 최대 체력 이상 (재래식 위협도 3, 레이저 5, 펄스 8)', () => {
    const t = BALANCE.weaponTiers;
    const crowd = (threat: number) => BALANCE.enemies.chaser.hp * (1 + BALANCE.missionScale.crowdHpPerThreat * threat);
    expect(sw.damage * t.conventional.damageMul).toBeGreaterThanOrEqual(crowd(3));
    expect(sw.damage * t.laser.damageMul).toBeGreaterThanOrEqual(crowd(5));
    expect(sw.damage * t.pulse.damageMul).toBeGreaterThanOrEqual(crowd(8));
  });

  it('사거리는 소총의 ×1.6', () => {
    expect(sw.range).toBeCloseTo(BALANCE.squadWeapons.rifle.range * 1.6, 9);
  });

  /** 저격병 하나(조준 사격, 지정 조준)와 줄 선 적들. 첫 발 뒤 적별 받은 피해 */
  function volley(aim: number, xs: number[], setup?: (es: ReturnType<typeof addEnemy>[]) => void) {
    const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ classId: 'sniper', aim })]);
    const m = s.squad[0];
    const es = xs.map((x) => addEnemy(s, 'chaser', m.x + x, m.y));
    for (const e of es) e.hp = e.maxHp = 1e6;
    setup?.(es);
    const crits: number[] = [];
    for (let i = 0; i < 90; i++) {
      step(s);
      for (const ev of s.events) if (ev.type === 'critHit') crits.push(ev.damage);
      s.events.length = 0;
    }
    return { dmg: es.map((e) => 1e6 - e.hp), crits };
  }

  it('관통 1 (19 문서 3절: 줄지은 무리는 지정사수 소총), 관통한 뒤 피해 −30%', () => {
    const { dmg, crits } = volley(100, [200, 240, 280, 320, 360]);
    if (crits.length > 0) return; // 치명이면 배율이 달라 다른 시험이 본다
    const d = sw.damage;
    expect(dmg).toEqual([d, d * 0.7, 0, 0, 0].map((v) => Math.round(v)));
  });

  it('반경 120 안 피해 −30%, 정예 ×2', () => {
    const close = volley(0, [100]);
    const elite = volley(0, [300], (es) => (es[0].variant = 'elite'));
    expect(close.crits).toHaveLength(0); // 조준 0 이면 치명 없음
    expect(close.dmg[0]).toBe(Math.round(sw.damage * 0.7));
    expect(elite.dmg[0]).toBe(Math.round(sw.damage * 2));
  });

  it('치명 확률은 조준에 비례 (조준 70 → 25%), 치명 피해 ×2 와 critHit 이벤트', () => {
    expect(70 * sw.critPerAim!).toBeCloseTo(0.25, 9);
    let crits = 0;
    let n = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ classId: 'sniper', aim: 70 })], seed);
      const e = addEnemy(s, 'chaser', s.squad[0].x + 300, s.squad[0].y);
      e.hp = e.maxHp = 1e6;
      for (let i = 0; i < 60 && e.hp === 1e6; i++) step(s);
      const got = 1e6 - e.hp;
      if (got === 0) continue;
      n++;
      if (got > sw.damage * 1.5) {
        crits++;
        expect(got).toBe(Math.round(sw.damage * 2));
      }
    }
    expect(n).toBe(80);
    expect(crits / n).toBeGreaterThan(0.1);
    expect(crits / n).toBeLessThan(0.4);
  });
});

describe('의무병 야전 지휘 (결정 45, 12.10)', () => {
  it('활동 중인 의무병 반경 200 안 대원은 연사 +10%·조준 +5, 의무병이 쓰러지면 꺼진다', async () => {
    const { inFieldCommand, abilityCooldownMul } = await import('../src/simulation/abilities');
    const { effectiveAim } = await import('../src/simulation/weapons');
    const fc = BALANCE.squad.fieldCommand;
    const s = squadRun(quietBalance(), [armed({ classId: 'heavy', aim: 50 }), armed({ classId: 'support', aim: 50, abilities: ['support_field_command'] })]);
    const [h, m] = s.squad;
    m.x = h.x + fc.radius - 1;
    m.y = h.y;
    expect(inFieldCommand(s, h)).toBe(true);
    expect(effectiveAim(s, h)).toBe(50 + fc.aim);
    expect(abilityCooldownMul(s, h)).toBeCloseTo(1 / (1 + fc.fireRateBonus), 9);
    m.x = h.x + fc.radius + 1;
    expect(inFieldCommand(s, h)).toBe(false);
    expect(effectiveAim(s, h)).toBe(50);
    m.x = h.x;
    m.state = 'downed';
    expect(inFieldCommand(s, h)).toBe(false);
    expect(abilityCooldownMul(s, h)).toBe(1);
  });

  it('야전 지휘 능력이 없는 의무병(이전 데이터)은 오라를 내지 않는다', async () => {
    const { inFieldCommand } = await import('../src/simulation/abilities');
    const s = squadRun(quietBalance(), [armed({ classId: 'heavy' }), armed({ classId: 'support', abilities: [] })]);
    expect(inFieldCommand(s, s.squad[0])).toBe(false);
  });

  it('의무병이 없으면 꺼져 있다', async () => {
    const { inFieldCommand } = await import('../src/simulation/abilities');
    const s = squadRun(quietBalance(), [armed({ classId: 'heavy' }), armed({ classId: 'sniper' })]);
    expect(inFieldCommand(s, s.squad[0])).toBe(false);
  });
});

describe('총마다 쓸 이유가 하나씩 (19 문서 3절, 결정 111)', () => {
  // 재는 상황은 tools/gunBench.ts, 전체 표는 node scripts/gun-bench.mjs
  const wins = (a: GunId, b: GunId, sit: Situation, by = 1) => {
    const [x, y] = [benchGun(a, sit, 15).score, benchGun(b, sit, 15).score];
    expect(x / y, `${sit}: ${a} ${x.toFixed(2)} / ${b} ${y.toFixed(2)}`).toBeGreaterThan(by);
  };

  it('소총: 서서 무리는 돌격소총, 큰 적은 전투소총, 걸으며는 카빈', () => {
    for (const other of ['battleRifle', 'carbine'] as const) wins('assaultRifle', other, 'swarm');
    for (const other of ['assaultRifle', 'carbine'] as const) wins('battleRifle', other, 'big');
    for (const other of ['assaultRifle', 'battleRifle'] as const) wins('carbine', other, 'walk', 1.05);
  });

  it('산탄총·저격·기관총: 큰 적과 무리, 멈춤과 걸음으로 갈린다', () => {
    wins('pumpShotgun', 'autoShotgun', 'big');
    wins('autoShotgun', 'pumpShotgun', 'swarm');
    wins('sniperRifle', 'dmr', 'big', 2);
    wins('dmr', 'sniperRifle', 'line', 1.2);
    wins('hmg', 'lmg', 'swarm', 1.1);
    wins('lmg', 'hmg', 'walk', 1.2);
  });

  it.each(['conventional', 'laser', 'pulse'] as const)('고르는 화면의 막대도 같은 순서다 (%s)', (tier) => {
    const t = (g: GunId) => gunTraits(g, tier);
    expect(t('assaultRifle').crowd).toBeGreaterThan(Math.max(t('battleRifle').crowd, t('carbine').crowd));
    expect(t('battleRifle').big).toBeGreaterThan(Math.max(t('assaultRifle').big, t('carbine').big));
    expect(t('carbine').move).toBeGreaterThan(Math.max(t('assaultRifle').move, t('battleRifle').move));
    expect(t('pumpShotgun').big).toBeGreaterThan(t('autoShotgun').big);
    expect(t('autoShotgun').crowd).toBeGreaterThan(t('pumpShotgun').crowd);
    expect(t('sniperRifle').big).toBeGreaterThan(t('dmr').big);
    expect(t('dmr').crowd).toBeGreaterThan(t('sniperRifle').crowd);
    expect(t('hmg').crowd).toBeGreaterThan(t('lmg').crowd);
    expect(t('lmg').move).toBeGreaterThan(t('hmg').move);
    // 걸으며 막대는 재어 본 순서를 따른다 (전투소총이 돌격소총보다 길게 나오던 것)
    expect(t('assaultRifle').move).toBeGreaterThan(t('battleRifle').move);
    expect(t('pumpShotgun').move).toBeGreaterThan(t('autoShotgun').move);
    expect(t('dmr').move).toBeGreaterThan(t('sniperRifle').move);
    // 화면이 ▲▼를 붙이는 폭(0.01)보다 뚜렷하게 갈린다
    expect(t('autoShotgun').crowd - t('pumpShotgun').crowd).toBeGreaterThan(0.02);
    for (const g of GUNS) for (const v of Object.values(t(g.id))) expect(v).toBeGreaterThan(0);
  });

  it('카빈을 든 대원 한 명마다 분대 전체가 4%씩 빨라진다 (세 명까지). 든 대원 자신은 8% 더 빠르다', () => {
    const speed = (...guns: GunId[]) => squadSpeed(squadRun(quietBalance(), guns.map((gun, i) => armed({ gun, id: `s${i}` }))));
    const base = speed('assaultRifle', 'assaultRifle', 'assaultRifle', 'assaultRifle');
    expect(speed('carbine', 'assaultRifle', 'assaultRifle', 'assaultRifle') / base).toBeCloseTo(1.04, 6);
    expect(speed('carbine', 'carbine', 'carbine', 'assaultRifle') / base).toBeCloseTo(1.12, 6);
    expect(speed('carbine', 'carbine', 'carbine', 'carbine') / base).toBeCloseTo(1.12 * 1.08, 6);
  });

  it('펌프 산탄총에 맞고 버틴 적은 밀려난다. 자동 산탄총은 밀지 못하고 보스는 밀리지 않는다', () => {
    const pushed = (gun: GunId, boss = false) => {
      const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ classId: 'assault', gun })]);
      const e = addEnemy(s, 'chaser', s.squad[0].x + 100, s.squad[0].y);
      e.hp = e.maxHp = 1e6;
      if (boss) e.kind = 'boss';
      const x = e.x;
      run(s, 0.8);
      return e.x - x;
    };
    expect(pushed('pumpShotgun')).toBeGreaterThan(30);
    expect(pushed('autoShotgun')).toBeCloseTo(0, 6);
    expect(pushed('pumpShotgun', true)).toBeCloseTo(0, 6);
  });
});

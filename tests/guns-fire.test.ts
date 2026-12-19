// 총기 종류(결정 35)·사격 방식(결정 38)·표적 우선순위(결정 39) 시뮬레이션 검증. 분대 설계 12.3·12.5·12.6
import { describe, expect, it } from 'vitest';
import { BALANCE, type SquadWeaponStats } from '../src/content/balance';
import { GUNS, fireModeAllowed } from '../src/content/guns';
import { gunKind, gunModeStats } from '../src/simulation/gunStats';
import { createEnemy } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import { aimSpread, soldierWeapon } from '../src/simulation/weapons';
import type { RunState } from '../src/simulation/state';
import type { ClassId, DeployedSoldier, FireMode, GunId, TargetPriority } from '../src/squad/contract';
import { addEnemy, quietBalance, run, soldier, squadRun } from './helpers';

/** 총기·사격 방식·표적 우선순위를 지정한 시험 대원 */
function armed(opts: { classId?: ClassId; gun?: GunId; mode?: FireMode; priority?: TargetPriority; abilities?: string[]; aim?: number; id?: string }): DeployedSoldier {
  const base = soldier({ classId: opts.classId, abilities: opts.abilities, aim: opts.aim, id: opts.id });
  return {
    ...base,
    loadout: { ...base.loadout, ...(opts.gun ? { gun: opts.gun } : {}), ...(opts.mode ? { fireMode: opts.mode } : {}) },
    ...(opts.priority ? { targetPriority: opts.priority } : {}),
  };
}

/** 장전 포함 시간당 화력 (전탄 명중) */
function sustainedDps(w: SquadWeaponStats): number {
  const perShot = w.damage * w.pellets;
  const cycles = w.magazine / w.burst;
  const fireTime = cycles * w.cooldown;
  const reload = w.reloadPerRound ? w.reloadTime * w.magazine : w.reloadTime;
  return (w.magazine * perShot) / (fireTime + reload);
}

describe('총기 종류 (결정 35, 12.3)', () => {
  it('계열 기본 총은 계열 키 수치를 그대로 쓰고, 나머지 총은 자기 수치를 쓴다', () => {
    expect(gunModeStats(BALANCE, 'assaultRifle', 'burst')).toBe(BALANCE.squadWeapons.rifle);
    expect(gunModeStats(BALANCE, 'pumpShotgun', 'buckshot')).toBe(BALANCE.squadWeapons.shotgun);
    expect(gunModeStats(BALANCE, 'lmg', 'sustained')).toBe(BALANCE.squadWeapons.mg);
    expect(gunModeStats(BALANCE, 'sniperRifle', 'aimed')).toBe(BALANCE.squadWeapons.sniperRifle);
    for (const g of ['battleRifle', 'carbine', 'autoShotgun', 'dmr', 'hmg'] as const) expect(gunModeStats(BALANCE, g, GUNS.find((d) => d.id === g)!.defaultFireMode)).toBe(BALANCE.squadWeapons[g]);
    expect(gunKind('dmr')).toBe('sniperRifle');
    expect(gunKind('hmg')).toBe('mg');
    expect(gunKind('carbine')).toBe('rifle');
  });

  it('12.3 표의 성격: 탄창·장전·관통', () => {
    const w = BALANCE.squadWeapons;
    expect(w.battleRifle!.magazine).toBe(20);
    expect(w.autoShotgun!.magazine).toBe(8);
    expect(w.autoShotgun!.reloadTime).toBeGreaterThan(w.shotgun.reloadTime * w.shotgun.magazine * 0.5);
    expect(w.dmr!.pierce).toBe(0);
    expect(w.dmr!.range).toBeGreaterThan(w.sniperRifle.range);
    expect(w.mg.magazine).toBe(70);
    expect(w.mg.reloadTime).toBe(2.5);
    expect(w.hmg!.magazine).toBe(150);
    expect(w.hmg!.reloadTime).toBe(4.5);
    expect(w.hmg!.brace).toEqual({ delay: 0.5, spreadMul: 0.5, damageMul: 1.2 });
    expect(w.carbine!.range).toBeLessThan(w.rifle.range);
    expect(w.carbine!.reloadTime).toBeLessThan(w.rifle.reloadTime);
    expect(w.carbine!.moveSpreadMul!).toBeLessThan(1);
  });

  it('같은 계열 총의 장전 포함 시간당 화력은 기본 총의 ±25% 안이다', () => {
    const family: Record<string, GunId> = { rifle: 'assaultRifle', shotgun: 'pumpShotgun', sniper: 'sniperRifle', mg: 'lmg' };
    for (const g of GUNS) {
      const ref = sustainedDps(gunModeStats(BALANCE, family[g.family], GUNS.find((d) => d.id === family[g.family])!.defaultFireMode));
      const own = sustainedDps(gunModeStats(BALANCE, g.id, g.defaultFireMode));
      expect(own / ref, g.id).toBeGreaterThan(0.75);
      expect(own / ref, g.id).toBeLessThan(1.25);
    }
  });

  it('출격 데이터의 총기를 대원이 든다 (없으면 병과 기본 총)', () => {
    const s = squadRun(quietBalance(), [armed({ classId: 'heavy', gun: 'hmg', id: 'a' }), armed({ classId: 'heavy', id: 'b' })]);
    expect(s.squad[0].gun).toBe('hmg');
    expect(s.squad[0].weapon).toBe('mg');
    expect(s.squad[0].magazine).toBe(150);
    expect(s.squad[1].gun).toBe('lmg');
    expect(s.squad[1].fireMode).toBe('sustained');
    expect(s.squad[1].targetPriority).toBe('tough');
  });
});

describe('사격 방식 (결정 38, 12.5)', () => {
  it('모든 방식 보정은 그 총이 고를 수 있는 기본 아닌 방식이다', () => {
    for (const [gun, modes] of Object.entries(BALANCE.gunModes)) {
      const def = GUNS.find((g) => g.id === gun)!;
      for (const mode of Object.keys(modes!) as FireMode[]) {
        expect(fireModeAllowed(def.id, mode), `${gun}.${mode}`).toBe(true);
        expect(mode, gun).not.toBe(def.defaultFireMode);
      }
    }
  });

  it('방식마다 장전 포함 시간당 화력은 그 총 기본 방식의 ±20% 안이다', () => {
    for (const g of GUNS) {
      const ref = sustainedDps(gunModeStats(BALANCE, g.id, g.defaultFireMode));
      for (const mode of g.fireModes) {
        const r = sustainedDps(gunModeStats(BALANCE, g.id, mode)) / ref;
        expect(r, `${g.id}.${mode}`).toBeGreaterThan(0.8);
        expect(r, `${g.id}.${mode}`).toBeLessThan(1.2);
      }
    }
  });

  it('장단점: 돌격소총 단발은 정확, 연발은 빠르고 퍼진다', () => {
    const burst = gunModeStats(BALANCE, 'assaultRifle', 'burst');
    const single = gunModeStats(BALANCE, 'assaultRifle', 'single');
    const auto = gunModeStats(BALANCE, 'assaultRifle', 'auto');
    expect(single.spread).toBeCloseTo(burst.spread * 0.5, 9);
    expect(single.damage).toBeCloseTo(burst.damage * 1.3, 9);
    expect(auto.spread).toBeCloseTo(burst.spread * 1.6, 9);
    // 초당 발사 수: 연발 = 3점사 × 1.5 (장전 잦음)
    expect(1 / auto.cooldown).toBeCloseTo((burst.burst / burst.cooldown) * 1.5, 1);
    expect(single.burst).toBe(1);
  });

  it('슬러그: 한 발·좁은 퍼짐·사거리 +40%·관통 1', () => {
    const buck = BALANCE.squadWeapons.shotgun;
    const slug = gunModeStats(BALANCE, 'pumpShotgun', 'slug');
    expect(slug.pellets).toBe(1);
    expect(slug.range).toBeCloseTo(buck.range * 1.4, 9);
    expect(slug.pierce).toBe(1);
    expect(slug.spread).toBeLessThan(buck.spread);
  });

  it('저격총 속사: 연사 ×1.6, 관통 −1, 조준 없음', () => {
    const aimed = BALANCE.squadWeapons.sniperRifle;
    const rapid = gunModeStats(BALANCE, 'sniperRifle', 'rapid');
    expect(aimed.cooldown / rapid.cooldown).toBeCloseTo(1.6, 6);
    expect(rapid.pierce).toBe(aimed.pierce - 1);
    expect(rapid.aimTime).toBe(0);
    expect(rapid.spread).toBeGreaterThan(aimed.spread);
  });

  it('출격 데이터의 사격 방식을 쓰고, 그 총에 없는 방식이면 기본 방식으로 맞춘다', () => {
    const s = squadRun(quietBalance(), [armed({ gun: 'assaultRifle', mode: 'auto', id: 'a' }), armed({ gun: 'assaultRifle', mode: 'slug', id: 'b' })]);
    expect(s.squad[0].fireMode).toBe('auto');
    expect(soldierWeapon(s, s.squad[0]).burst).toBe(1);
    expect(s.squad[1].fireMode).toBe('burst');
  });

  it('조준 사격: 새 표적이면 0.3초 조준한 뒤 쏜다 (속사는 바로)', () => {
    const firstShot = (mode: FireMode): number => {
      const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ classId: 'sniper', mode })]);
      const e = addEnemy(s, 'chaser', s.squad[0].x + 300, s.squad[0].y);
      e.hp = e.maxHp = 1e9;
      for (let i = 0; i < 120; i++) {
        step(s);
        if (s.projectiles.length > 0) return i;
      }
      return -1;
    };
    const aimed = firstShot('aimed');
    const rapid = firstShot('rapid');
    expect(aimed - rapid).toBeGreaterThanOrEqual(Math.round(0.3 * 60) - 1);
  });

  it('전투소총 3점사: 묶음 뒤쪽 탄일수록 퍼진다 (반동)', () => {
    const m = gunModeStats(BALANCE, 'battleRifle', 'burst');
    expect(m.burst).toBe(3);
    expect(m.burstSpreadStep).toBeGreaterThan(0);
  });

  it('짧은 점사는 가열이 거의 없다', () => {
    const heatAfter = (mode: FireMode): number => {
      const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [armed({ classId: 'heavy', mode })]);
      s.squad[0].kitTimer = 1e9;
      const e = addEnemy(s, 'chaser', s.squad[0].x + 200, s.squad[0].y);
      e.hp = e.maxHp = 1e9;
      run(s, 2);
      return s.squad[0].heat;
    };
    expect(heatAfter('shortBurst')).toBeLessThan(heatAfter('sustained') * 0.3);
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

  it('중기관총은 멈춘 지 0.5초 뒤 거치(퍼짐 절반), 거치 사격 능력이면 대기 없음', () => {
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
      [armed({ classId, priority, mode: classId === 'sniper' ? 'rapid' : undefined })],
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
  it('대구경 산탄·넓은 살포: 산탄총은 산탄 +2·원뿔 ×1.4, 소총 계열은 한 발 피해 +15%·관통 +1', () => {
    const abilities = ['assault_buckshot', 'assault_wide_spread'];
    const s = squadRun(quietBalance(), [armed({ classId: 'assault', abilities, id: 'a' }), armed({ classId: 'assault', gun: 'assaultRifle', abilities, id: 'b' })]);
    const [shot, rifle] = s.squad;
    expect(shot.mods.pellets).toBe(2);
    expect(shot.mods.coneMul).toBeCloseTo(1.4, 9);
    expect(rifle.mods.pellets).toBe(0);
    expect(rifle.mods.coneMul).toBe(1);
    expect(rifle.mods.damageMul).toBeCloseTo(BALANCE.abilityFx.rifleFamily.buckshotDamageMul, 9);
    expect(rifle.mods.pierce).toBe(BALANCE.abilityFx.rifleFamily.wideSpreadPierce);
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

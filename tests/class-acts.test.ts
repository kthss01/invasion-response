// 병과 능력의 새 행동 (19 문서 2.3절): 돌격병, 보병, 로켓병, 기관총병, 저격병, 의무병의 드론, 기술병의 설치물
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { COMMAND } from '../src/content/commandOrders';
import { abilityCooldownMul, abilityState, enemySpeedMul, sweepAngle, type ClassFxKind } from '../src/simulation/abilities';
import { damageEnemy } from '../src/simulation/combat';
import { fortified } from '../src/simulation/classActs';
import { storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type GameEvent, type RunState } from '../src/simulation/state';
import type { ClassId, DeployedSoldier } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, run, soldier } from './helpers';

const ACT = BALANCE.acts;

/** 적이 서 있고 대원의 총이 피해를 주지 않는 런 */
function start(squad: DeployedSoldier[], opts: { cells?: boolean; mutate?: (b: Balance) => void } = {}): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    for (const e of Object.values(x.enemies)) e.speed = 0;
    opts.mutate?.(x);
  });
  const launch = storyLaunch(CHAPTERS[0], 1, squad);
  const s = createRunState(1, b, opts.cells ? { ...launch, hpCells: true } : launch, CHAPTERS[0]);
  s.cover = null;
  return s;
}
const one = (classId: ClassId, abilities: string[], more: Partial<DeployedSoldier> = {}, opts = {}): RunState => start([soldier({ classId, rank: 7, abilities, ...more })], opts);
const shown = (s: RunState, kind: ClassFxKind) => s.events.filter((e): e is Extract<GameEvent, { type: 'classFx' }> => e.type === 'classFx' && e.kind === kind);
const of = <T extends GameEvent['type']>(s: RunState, type: T) => s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const triggered = (s: RunState, id: string): number => of(s, 'abilityTriggered').filter((e) => e.abilityId === id).length;
/** 대원에게서 (dx, dy) 에 튼튼한 적 */
function foe(s: RunState, dx: number, dy: number, kind: 'chaser' | 'brute' = 'chaser') {
  const e = addEnemy(s, kind, s.squad[0].x + dx, s.squad[0].y + dy);
  e.hp = e.maxHp = 1e6;
  return e;
}
const crowd = (s: RunState, dx: number, n = 3) => Array.from({ length: n }, (_, i) => foe(s, dx + (i >> 2) * 24, ((i % 4) - 1.5) * 24));
/** 때린 효과만 본다: 일반 사격을 멈춘다 */
const holdFire = (s: RunState): void => s.squad.forEach((m) => (m.fireTimer = 1e9));

describe('돌격병', () => {
  it('근접 제압: 자리를 지키며 앞의 무리에 네 발을 쏟고 밀어낸다', () => {
    const s = one('assault', ['assault_close_quarters']);
    const m = s.squad[0];
    const at = { x: m.x, y: m.y };
    const front = crowd(s, 90);
    const back = foe(s, -90, 0);
    holdFire(s); // 펌프 산탄총의 보통 사격도 적을 민다 (19 문서 3절)
    run(s, 1);
    expect(triggered(s, 'assault_close_quarters')).toBe(1);
    expect(shown(s, 'blast')).toHaveLength(ACT.closeBlast.shots);
    expect({ x: m.x, y: m.y }).toEqual(at);
    for (const e of front) expect(e.x - at.x).toBeGreaterThan(90 + ACT.closeBlast.push * 0.6);
    expect(back.x - at.x).toBe(-90);
  });

  it('연속 제압은 일곱 발, 사방 제압은 뒤의 적까지 민다', () => {
    const s = one('assault', ['assault_close_quarters', 'assault_rapid_blast', 'assault_sweep_blast']);
    crowd(s, 90);
    const back = foe(s, -90, 0);
    const x = back.x;
    run(s, 1.5);
    expect(shown(s, 'blast')).toHaveLength(ACT.closeBlast.rapid);
    expect(x - back.x).toBeGreaterThan(20);
  });

  it('선봉: 근접 제압 한 발마다 다른 대원도 함께 쏜다', () => {
    const shots = (abilities: string[]): number => {
      const s = start([soldier({ id: 'a', classId: 'assault', rank: 7, abilities: ['assault_close_quarters', ...abilities] }), soldier({ id: 'b' })]);
      holdFire(s);
      crowd(s, 90);
      run(s, 1);
      return of(s, 'soldierFired').filter((e) => e.index === 1).length;
    };
    expect(shots([])).toBe(0);
    expect(shots(['assault_spearhead'])).toBe(ACT.closeBlast.shots);
  });

  it('관통 산탄: 줄지은 적을 모두 꿰뚫고 줄 밖은 건드리지 않는다', () => {
    const s = one('assault', ['assault_slug']);
    const line = [160, 220, 280, 340].map((d) => foe(s, d, 0));
    const off = foe(s, 200, 120);
    run(s, 0.3);
    expect(triggered(s, 'assault_slug')).toBe(1);
    for (const e of line) expect(1e6 - e.hp).toBe(ACT.slug.damage);
    expect(off.hp).toBe(1e6);
  });

  it('소이 산탄은 앞에 불길을 남긴다', () => {
    const s = one('assault', ['assault_dragon_breath']);
    crowd(s, 90);
    run(s, 0.3);
    expect(s.squadFx.fires).toHaveLength(ACT.dragonBreath.zones);
    run(s, ACT.dragonBreath.sec + 0.2);
    expect(s.squadFx.fires).toHaveLength(0);
  });

  it('광란 사격: 3초 안에 넷을 쓰러뜨리면 장전이 끝나고 탄을 쓰지 않는다', () => {
    const s = one('assault', ['assault_frenzy']);
    const m = s.squad[0];
    m.ammo = 0;
    m.reloading = true;
    m.reloadLeft = 9;
    for (let i = 0; i < 4; i++) {
      expect(triggered(s, 'assault_frenzy')).toBe(0);
      damageEnemy(s, addEnemy(s, 'chaser', m.x + 100, m.y), 1e6, 0);
    }
    expect(triggered(s, 'assault_frenzy')).toBe(1);
    expect(abilityCooldownMul(s, m)).toBeCloseTo(1 / (1 + ACT.frenzy.fireRateBonus));
    foe(s, 150, 0);
    run(s, 2);
    expect(of(s, 'soldierFired').length).toBeGreaterThan(1);
    expect(m.ammo).toBe(m.magazine);
  });

  it('수호: 동료가 맞으면 그 둘레를 떨쳐 낸다. 자기가 맞았을 때는 아니다', () => {
    const s = start([soldier({ id: 'a', classId: 'assault', rank: 7, abilities: ['assault_guardian'] }), soldier({ id: 'b' })]);
    const o = s.squad[1];
    damageSoldier(s, s.squad[0], 5);
    expect(shown(s, 'guardian')).toHaveLength(0);
    const e = addEnemy(s, 'chaser', o.x, o.y + 40);
    e.hp = e.maxHp = 1000;
    damageSoldier(s, o, 5);
    expect(shown(s, 'guardian')).toMatchObject([{ index: 0, tx: o.x, ty: o.y }]);
    expect(e.y - o.y).toBeCloseTo(40 + ACT.guardian.push, 3);
    expect(e.hp).toBe(1000 - ACT.guardian.damage);
  });

  it('버티기는 둘레를 크게 밀어낸다', () => {
    const s = one('assault', ['assault_hold_on']);
    const e = foe(s, 60, 0);
    const from = e.x;
    damageSoldier(s, s.squad[0], 1e9);
    expect(s.squad[0].state).toBe('active');
    expect(e.x - from).toBeCloseTo(ACT.holdOn.push, 3);
  });
});

describe('보병', () => {
  it('집중 사격: 탄을 쓰지 않고 좌우로 쓸어 쏜다. 긴 연사는 5초', () => {
    for (const [more, sec] of [[[], 3], [['infantry_long_burst'], 5]] as const) {
      const s = one('infantry', ['infantry_focus_fire', ...more], { aim: 100 });
      const m = s.squad[0];
      foe(s, 200, 0);
      const angles: number[] = [];
      let left = 0;
      for (let i = 0; i < 60 * 6; i++) {
        step(s);
        const a = sweepAngle(s, m);
        if (a !== null) {
          angles.push(a);
          left++;
          expect(m.ammo).toBe(m.magazine);
        } else if (angles.length > 0) break;
      }
      expect(left / 60).toBeCloseTo(sec, 0);
      expect(Math.max(...angles)).toBeGreaterThan(ACT.focus.arc * 0.9);
      expect(Math.min(...angles)).toBeLessThan(-ACT.focus.arc * 0.9);
    }
  });

  it('끊이지 않는 사격: 집중 사격 중 처치마다 길어지고 한도가 있다', () => {
    const s = one('infantry', ['infantry_focus_fire', 'infantry_unbroken']);
    foe(s, 200, 0);
    run(s, 0.2);
    const a = abilityState(s.squad[0], 'infantry_focus_fire')!;
    const left = a.activeLeft;
    expect(left).toBeGreaterThan(2);
    for (let i = 0; i < 30; i++) damageEnemy(s, addEnemy(s, 'chaser', 900, i * 30), 1e6, 0);
    expect(a.activeLeft).toBeCloseTo(left + ACT.focus.killMax, 6);
  });

  it('엄호 사격: 동료가 장전하는 동안 빠르게 쏜다', () => {
    const s = start([soldier({ id: 'a', classId: 'infantry', rank: 7, abilities: ['infantry_cover_fire'] }), soldier({ id: 'b' })]);
    expect(abilityCooldownMul(s, s.squad[0])).toBe(1);
    s.squad[1].reloading = true;
    expect(abilityCooldownMul(s, s.squad[0])).toBeCloseTo(1 / (1 + ACT.coverFire.fireRateBonus));
  });

  it('총열 유탄은 몰린 곳에 떨어지고, 확산탄은 네 번 더, 열압력탄은 불을 남긴다', () => {
    const blasts = (more: string[]): RunState => {
      const s = one('infantry', ['infantry_grenade', ...more]);
      holdFire(s);
      crowd(s, 220, 5);
      run(s, 1.4);
      return s;
    };
    const plain = blasts([]);
    expect(triggered(plain, 'infantry_grenade')).toBe(1);
    expect(of(plain, 'explosion')).toHaveLength(1);
    expect(of(plain, 'explosion')[0].x - plain.squad[0].x).toBeGreaterThan(150);
    expect(of(blasts(['infantry_cluster_shell']), 'explosion')).toHaveLength(1 + ACT.cluster.count);
    const hot = blasts(['infantry_thermobaric']);
    expect(hot.squadFx.fires).toHaveLength(1);
    expect(of(hot, 'explosion')[0].radius).toBeCloseTo(ACT.grenade.radius * ACT.thermobaric.radiusMul);
  });

  it('유탄이 없으면 확산탄이 마무리 유탄을 함께 준다. 유탄이 있으면 주지 않는다', () => {
    const own = one('infantry', ['infantry_focus_fire', 'infantry_cluster_shell']).squad[0];
    expect(own.abilities).toContain('infantry_finishing_grenade');
    expect(own.fx.granted).toEqual(['infantry_finishing_grenade']);
    expect(one('infantry', ['infantry_grenade', 'infantry_cluster_shell']).squad[0].abilities).not.toContain('infantry_finishing_grenade');
    const s = one('infantry', ['infantry_focus_fire', 'infantry_finishing_grenade']);
    foe(s, 200, 0);
    run(s, 4.5);
    expect(triggered(s, 'infantry_finishing_grenade')).toBe(1);
  });

  it('저지선: 넘어온 적마다 한 번 쏴 멈춘다', () => {
    const s = one('infantry', ['infantry_hold_line']);
    holdFire(s);
    crowd(s, 100);
    run(s, 0.6);
    expect(triggered(s, 'infantry_hold_line')).toBe(1);
    expect(shown(s, 'lineShot')).toHaveLength(3);
    expect(s.enemies.every((e) => (e.fx?.stunLeft ?? 0) > 0 && e.hp === 1e6 - ACT.holdLine.damage)).toBe(true);
    run(s, 1);
    expect(shown(s, 'lineShot')).toHaveLength(3);
  });

  it('두 표적은 다른 적에게도, 섬광 유탄은 무리를 멈추고, 일제 유탄은 네 발', () => {
    const twin = one('infantry', ['infantry_twin_target'], { aim: 100 });
    foe(twin, 150, 0);
    foe(twin, 0, 180);
    run(twin, 0.5);
    const dirs = of(twin, 'soldierFired').map((e) => Math.round(Math.atan2(e.dirY, e.dirX) * 10));
    expect(Math.max(...dirs) - Math.min(...dirs)).toBeGreaterThan(10);

    const flash = one('infantry', ['infantry_flash_shell']);
    crowd(flash, 110);
    run(flash, 0.8);
    expect(flash.enemies.some((e) => (e.fx?.stunLeft ?? 0) > 0)).toBe(true);

    const volley = one('infantry', ['infantry_grenade_volley']);
    holdFire(volley);
    crowd(volley, 180, 8);
    run(volley, 1.2);
    expect(of(volley, 'explosion')).toHaveLength(ACT.volley.count);
  });
});

describe('로켓병', () => {
  it('유도탄은 앞의 무리를 지나쳐 가장 큰 적에게 꽂힌다. 삼중 유도는 셋을 고른다', () => {
    const s = one('rocketeer', ['rocketeer_guided']);
    holdFire(s);
    const front = foe(s, 120, 0);
    const big = foe(s, 420, 0, 'brute');
    big.maxHp = big.hp = 5e6;
    run(s, 2);
    expect(big.hp).toBe(5e6 - ACT.guided.damage);
    expect(front.hp).toBe(1e6);

    const t = one('rocketeer', ['rocketeer_guided', 'rocketeer_triple_guided']);
    holdFire(t);
    const three = [[300, 0], [0, 300], [-300, 0]].map(([x, y]) => foe(t, x, y, 'brute'));
    run(t, 2);
    for (const e of three) expect(e.hp).toBe(1e6 - ACT.guided.damage);
    // 유도탄 없이 고르면 한 발이고 드물다
    const g = one('rocketeer', ['rocketeer_triple_guided']);
    holdFire(g);
    crowd(g, 250);
    step(g);
    run(g, 0.2);
    expect(g.projectiles.filter((p) => p.homing)).toHaveLength(1);
    expect(abilityState(g.squad[0], 'rocketeer_guided')!.cooldownMax).toBeCloseTo(9 * ACT.grantedCooldownMul);
  });

  it('벌집 로켓 여덟 발은 저마다 다른 적을 찾는다', () => {
    const s = one('rocketeer', ['rocketeer_swarm']);
    holdFire(s);
    const all = Array.from({ length: 8 }, (_, i) => foe(s, Math.cos((i / 8) * 6.283) * 260, Math.sin((i / 8) * 6.283) * 260));
    run(s, 2.5);
    expect(of(s, 'explosion')).toHaveLength(ACT.swarm.shots);
    expect(all.every((e) => e.hp < 1e6)).toBe(true);
  });

  it('후폭풍은 등 뒤를 날리고, 이중 탄두는 한 번 더 터진다', () => {
    const s = one('rocketeer', ['heavy_rocket_launcher', 'rocketeer_backblast', 'rocketeer_tandem']);
    holdFire(s);
    s.squad[0].kitTimer = 0;
    crowd(s, 260, 6);
    const back = foe(s, -60, 0);
    const from = back.x;
    run(s, 1.6);
    expect(shown(s, 'backblast')).toHaveLength(1);
    expect(from - back.x).toBeGreaterThan(80);
    expect(of(s, 'explosion')).toHaveLength(2);
  });

  it('상공 강습탄은 예고한 뒤 큰 적의 자리에 떨어진다', () => {
    const s = one('rocketeer', ['rocketeer_top_attack']);
    holdFire(s);
    foe(s, 200, 0); // 큰 적이 아니면 아껴 둔다
    run(s, 0.3);
    expect(triggered(s, 'rocketeer_top_attack')).toBe(0);
    const e = foe(s, 400, 0, 'brute');
    e.variant = 'elite';
    run(s, 0.3);
    expect(shown(s, 'topAttack')).toMatchObject([{ enemy: e.id, sec: ACT.topAttack.sec }]);
    expect(e.hp).toBe(1e6);
    run(s, ACT.topAttack.sec);
    expect(e.hp).toBeLessThan(1e6 - ACT.topAttack.damage * 0.5);
  });
});

describe('기관총병', () => {
  const mg = (abilities: string[]): RunState => one('heavy', abilities, { aim: 100 });

  it('발 묶기: 여섯 번 맞은 적이 멈춘다', () => {
    const s = mg(['heavy_lockdown']);
    const e = foe(s, 150, 0);
    run(s, 2);
    expect(shown(s, 'lock').length).toBeGreaterThan(0);
    expect(shown(s, 'lock')[0]).toMatchObject({ enemy: e.id, sec: ACT.lockdown.sec });
  });

  it('탄띠 급탄: 두 번에 한 번은 장전하지 않는다', () => {
    const s = mg(['heavy_ammo_belt']);
    const m = s.squad[0];
    foe(s, 150, 0);
    m.ammo = 1;
    run(s, 1);
    expect(shown(s, 'belt')).toHaveLength(1);
    expect(m.reloading).toBe(false);
    m.ammo = 1;
    run(s, 0.6);
    expect(shown(s, 'belt')).toHaveLength(1);
    expect(m.reloading).toBe(true);
  });

  it('고폭탄 띠: 열두 발마다 작게 터진다', () => {
    const s = mg(['heavy_he_rounds']);
    foe(s, 150, 0);
    const from = of(s, 'soldierFired').length;
    run(s, 3);
    const shots = of(s, 'soldierFired').length - from;
    expect(of(s, 'explosion').length).toBeGreaterThan(0);
    expect(of(s, 'explosion').length).toBeLessThanOrEqual(Math.ceil(shots / ACT.heRounds.every));
  });

  it('총 방패는 대원을 따라다니고, 요새는 분대를 세 장으로 두르고 화력을 올린다', () => {
    const s = mg(['heavy_gun_shield']);
    crowd(s, 100);
    run(s, 0.2);
    expect(s.squadFx.plates).toHaveLength(1);
    const m = s.squad[0];
    const [p] = s.squadFx.plates!;
    expect(Math.hypot(p.x - m.x, p.y - m.y)).toBeCloseTo(ACT.gunShield.ahead, 3);
    expect(p.x).toBeGreaterThan(m.x);
    s.player.x += 50;
    run(s, 0.4);
    expect(Math.hypot(p.x - m.x, p.y - m.y)).toBeLessThan(ACT.gunShield.ahead + 8);
    run(s, 4);
    expect(s.squadFx.plates).toHaveLength(0);

    const f = mg(['heavy_gun_shield', 'heavy_fortress']);
    crowd(f, 100);
    run(f, 0.2);
    expect(f.squadFx.plates).toHaveLength(3);
    expect(fortified(f)).toBe(true);
  });

  it('겹탄막은 등 뒤로도 쏘고, 전방위 사격은 둘러싸였을 때만 온 둘레로 쏜다', () => {
    const s = mg(['heavy_suppress', 'heavy_twin_sweep']);
    foe(s, 200, 0);
    run(s, 1);
    expect(s.projectiles.some((p) => p.vx < 0) || of(s, 'soldierFired').some((e) => e.dirX < -0.5)).toBe(true);

    const r = mg(['heavy_ring_fire']);
    crowd(r, 100, 10);
    run(r, 0.5);
    expect(triggered(r, 'heavy_ring_fire')).toBe(0);
    for (let i = 0; i < 10; i++) foe(r, Math.cos(i * 0.628) * 120, Math.sin(i * 0.628) * 120);
    run(r, 2);
    expect(triggered(r, 'heavy_ring_fire')).toBe(1);
    const sides = new Set(of(r, 'soldierFired').map((e) => Math.floor(((Math.atan2(e.dirY, e.dirX) + Math.PI) / 6.2832) * 8)));
    expect(sides.size).toBeGreaterThanOrEqual(8);
  });

  it('사선 엄호: 맞은 동료 곁의 적부터 쏜다', () => {
    const s = start([soldier({ id: 'h', classId: 'heavy', rank: 7, abilities: ['heavy_ally_cover'] }), soldier({ id: 'b' })]);
    const o = s.squad[1];
    damageSoldier(s, o, 5);
    expect(shown(s, 'cover')).toMatchObject([{ index: 0, ally: 1 }]);
    expect(s.squad[0].fx.coverAlly).toBe(1);
    expect(abilityCooldownMul(s, s.squad[0])).toBeCloseTo(1 / (1 + ACT.allyCover.fireRateBonus));
  });
});

describe('저격병', () => {
  it('마무리 사격: 약해진 큰 적에게만 3초마다 한 발을 더 꽂는다', () => {
    const s = one('sniper', ['sniper_finisher'], { aim: 100 });
    const e = foe(s, 300, 0, 'brute');
    e.variant = 'elite';
    run(s, 0.3);
    expect(triggered(s, 'sniper_finisher')).toBe(0);
    e.hp = e.maxHp * 0.39;
    run(s, 0.3);
    expect(triggered(s, 'sniper_finisher')).toBe(1);
  });

  it('조명탄 안의 적은 느려지고 빛이 꺼지면 돌아온다', () => {
    const s = one('sniper', ['sniper_flare']);
    const [e] = crowd(s, 250, 6);
    run(s, 0.3);
    expect(s.acts!.flares).toHaveLength(1);
    expect(enemySpeedMul(s, e)).toBeCloseTo(ACT.flare.slowMul);
    run(s, 5.3);
    expect(s.acts!.flares).toHaveLength(0);
    expect(enemySpeedMul(s, e)).toBe(1);
  });

  it('숨 멎기는 다섯 발, 감시 구역은 분대에 다가온 적을, 전방위 경계는 셋을 쏜다', () => {
    const s = one('sniper', ['sniper_breath']);
    holdFire(s);
    foe(s, 300, 0, 'brute').variant = 'elite';
    run(s, 2);
    expect(of(s, 'soldierFired')).toHaveLength(ACT.breath.shots);

    const w = one('sniper', ['sniper_watch_zone']);
    holdFire(w);
    crowd(w, 130);
    run(w, 2);
    expect(of(w, 'soldierFired').length).toBeGreaterThanOrEqual(4);

    const g = one('sniper', ['sniper_close_guard', 'sniper_all_guard']);
    holdFire(g);
    for (const [x, y] of [[70, 0], [0, 70], [-70, 0], [0, -70]]) foe(g, x, y);
    run(g, 0.3);
    expect(of(g, 'soldierFired')).toHaveLength(ACT.allGuard.targets);
  });
});

describe('의무병의 드론', () => {
  const squad = (abilities: string[]): DeployedSoldier[] => [soldier({ id: 'm', classId: 'support', rank: 7, abilities }), soldier({ id: 'b' }), soldier({ id: 'c' })];

  it('다친 대원에게 날아가 닿았을 때 1칸을 고친다', () => {
    const s = start(squad(['support_medic_kit']), { cells: true });
    const o = s.squad[2];
    o.hp = 1;
    s.squad[0].kitTimer = 0;
    step(s);
    run(s, 0.1);
    expect(o.hp).toBe(1); // 아직 날아가는 중
    run(s, 1);
    expect(o.hp).toBe(2);
    expect(of(s, 'droneCare')).toMatchObject([{ index: 0, ally: 2 }]);
  });

  it('공격 드론은 스스로 적을 쏘고, 쌍둥이와 편대로 는다', () => {
    const s = start(squad(['support_attack_drone', 'support_twin_drone', 'support_drone_wing']));
    holdFire(s);
    const e = foe(s, 200, 0);
    run(s, 2);
    expect(s.acts!.drones).toHaveLength(3);
    expect(new Set(of(s, 'droneFired').map((x) => x.slot)).size).toBe(3);
    expect(e.hp).toBeLessThan(1e6);
    const plain = start(squad(['support_medic_kit']));
    holdFire(plain);
    foe(plain, 200, 0);
    run(plain, 2);
    expect(of(plain, 'droneFired')).toHaveLength(0);
  });

  it('급강하는 무리에 들이받고, 교란 전파는 멈추고, 과부하는 쏟아붓는다', () => {
    const d = start(squad(['support_drone_dive']));
    holdFire(d);
    crowd(d, 200, 5);
    run(d, 1);
    expect(of(d, 'droneDive')).toHaveLength(1);
    expect(d.enemies.some((e) => e.hp < 1e6)).toBe(true);

    const p = start(squad(['support_drone_emp']));
    crowd(p, 100, 5);
    run(p, 0.3);
    expect(of(p, 'droneEmp')).toHaveLength(1);
    expect(p.enemies.every((e) => (e.fx?.stunLeft ?? 0) > 0)).toBe(true);

    const o = start(squad(['support_attack_drone', 'support_drone_overdrive']));
    holdFire(o);
    crowd(o, 100, 5);
    run(o, 3);
    expect(of(o, 'droneFired').length).toBeGreaterThan(25);
  });
});

describe('기술병의 설치물', () => {
  it('포탑이 적 쪽에 서서 쏘고, 시간이 다하면 사라진다. 쌍포탑은 둘', () => {
    const s = one('engineer', ['engineer_turret']);
    holdFire(s);
    const e = foe(s, 200, 0);
    run(s, 2);
    expect(of(s, 'turretPlaced')).toHaveLength(1);
    expect(s.acts!.turrets[0].x).toBeGreaterThan(s.squad[0].x + 30);
    expect(e.hp).toBeLessThan(1e6 - ACT.turret.damage * 3);
    run(s, 8.4);
    expect(of(s, 'turretGone')).toHaveLength(1);
    const t = one('engineer', ['engineer_turret', 'engineer_twin_turret']);
    foe(t, 200, 0);
    run(t, 0.3);
    expect(t.acts!.turrets).toHaveLength(2);
  });

  it('걷는 포탑은 분대를 따라오고, 자폭 장치는 다할 때 터진다', () => {
    const s = one('engineer', ['engineer_turret', 'engineer_walking_turret', 'engineer_self_destruct']);
    holdFire(s);
    foe(s, 200, 0);
    run(s, 0.3);
    s.player.x -= 400;
    run(s, 3);
    const [t] = s.acts!.turrets;
    expect(Math.hypot(t.x - s.player.x, t.y - s.player.y)).toBeLessThan(ACT.turret.follow + 30);
    run(s, 7.2);
    expect(of(s, 'explosion')).toHaveLength(1);
  });

  it('폭약은 밟으면 앞쪽으로 터지고, 파편이 튄다', () => {
    const s = one('engineer', ['engineer_claymore', 'engineer_shrapnel']);
    holdFire(s);
    const e = foe(s, 250, 0);
    run(s, 1);
    expect(s.acts!.charges).toHaveLength(1);
    e.x = s.acts!.charges[0].x + 20;
    run(s, 0.1);
    expect(of(s, 'claymoreBlast')).toHaveLength(1);
    expect(s.acts!.charges).toHaveLength(0);
    expect(e.hp).toBeLessThanOrEqual(1e6 - ACT.claymore.damage);
    expect(s.projectiles.filter((p) => p.act === 'shard').length).toBeGreaterThan(4);
  });

  it('탄약 상자 곁의 대원은 장전을 바로 끝낸다', () => {
    const s = one('engineer', ['engineer_turret', 'engineer_ammo_crate']);
    const m = s.squad[0];
    foe(s, 200, 0);
    run(s, 0.3);
    m.ammo = 0;
    run(s, 0.1);
    expect(of(s, 'crateUsed')).toHaveLength(1);
    expect(m.reloading).toBe(false);
    expect(m.ammo).toBeGreaterThan(0);
  });

  it('방벽, 중포탑, 줄폭약, 어깨 포탑, 포탑 로켓, 지뢰밭', () => {
    const wall = one('engineer', ['engineer_barricade']);
    crowd(wall, 110);
    run(wall, 0.2);
    expect(wall.squadFx.plates).toMatchObject([{ look: 'wall', length: ACT.barricade.length }]);

    const big = one('engineer', ['engineer_heavy_turret']);
    holdFire(big);
    crowd(big, 250, 8);
    run(big, 2);
    expect(big.acts!.turrets).toMatchObject([{ kind: 'heavy' }]);
    expect(of(big, 'explosion').length).toBeGreaterThan(0);

    const line = one('engineer', ['engineer_line_charge']);
    holdFire(line);
    crowd(line, 200, 8);
    run(line, 1.5);
    expect(of(line, 'explosion')).toHaveLength(ACT.lineCharge.count);

    const back = one('engineer', ['engineer_shoulder_gun']);
    holdFire(back);
    foe(back, 150, 0);
    run(back, 2);
    expect(of(back, 'turretFired').filter((e) => e.source === 'shoulder').length).toBeGreaterThanOrEqual(4);

    const rocket = one('engineer', ['engineer_turret', 'engineer_turret_rocket']);
    holdFire(rocket);
    crowd(rocket, 220, 6);
    run(rocket, 4);
    expect(of(rocket, 'turretFired').some((e) => e.source === 'rocket')).toBe(true);

    const mines = one('engineer', ['engineer_minefield']);
    for (let i = 0; i < 20; i++) {
      mines.player.x += 80;
      run(mines, 0.5);
    }
    expect(mines.acts!.charges).toHaveLength(ACT.minefield.max);
    foe(mines, 0, 0).x = mines.acts!.charges[0].x;
    mines.enemies[0].y = mines.acts!.charges[0].y;
    run(mines, 0.1);
    expect(of(mines, 'explosion')).toHaveLength(1);
  });
});

describe('새 지휘 명령의 수치', () => {
  it('엄호 전진, 화력 요청, 진지 구축이 표에 있다', () => {
    expect([COMMAND.advance.reloadMul, COMMAND.barrage.spots, COMMAND.fortify.distance]).toEqual([0.5, [3, 5], 74]);
  });
});

// 외계인 그림(결정 57·58): 뼈대 → 픽셀 굽기, 종류별 실루엣 구별, 동작·단계 차이, 외형·자세 고르기
import { describe, expect, it } from 'vitest';
import { Renderer } from '../src/presentation/renderer';
import { BALANCE } from '../src/content/balance';
import { bakeCell, variant, type AlienVariant, type LookId } from '../src/presentation/aliens/bake';
import type { Pose } from '../src/presentation/aliens/body';
import { EXTRA_POSES, LOOKS } from '../src/presentation/aliens/catalog';
import { lobHeight, roarRings } from '../src/presentation/aliens/trooperView';
import { chapterBossColumn, chooseColumn, chooseRow, chooseVariant, drawScale, glideLift } from '../src/presentation/aliens/choose';
import { poseAt } from '../src/presentation/aliens/sheets';
import type { Enemy } from '../src/simulation/state';

const ids = Object.keys(LOOKS) as LookId[];
const STAND: Pose = { name: 'move', k: 0 };

/** 불투명 픽셀(외곽선 포함, 그림자 제외)을 셀 가운데 기준 좌표 집합으로 */
function shape(v: AlienVariant, pose: Pose, dir: number): Set<number> {
  const px = bakeCell(v, pose, dir);
  const n = LOOKS[v.look].cell;
  const s = new Set<number>();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (px[(y * n + x) * 4 + 3] === 255) s.add((y - n / 2 + 64) * 256 + (x - n / 2 + 64));
  return s;
}
/** 겹치는 정도 (1 = 같은 모양) */
function overlap(a: Set<number>, b: Set<number>): number {
  let both = 0;
  for (const p of a) if (b.has(p)) both += 1;
  return both / (a.size + b.size - both);
}
const differs = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n += 1;
  return n;
};

function enemy(o: Partial<Enemy> & { role?: string } = {}): Enemy {
  return {
    id: 1, kind: 'chaser', x: 0, y: 0, radius: 12, hp: 10, maxHp: 10, speed: 75, contactDamage: 1, xp: 1, alive: true, hitFlash: 0, orbitReady: 0,
    brain: null, ranged: null, elite: null, captureHp: 0, suppressed: false, ...o,
  } as Enemy;
}

describe('외계인 그림 굽기', () => {
  it('같은 입력은 같은 픽셀이고, 모든 외형의 모든 동작이 셀 가장자리에 닿지 않는다', () => {
    expect(differs(bakeCell(variant('chaser'), STAND, 1), bakeCell(variant('chaser'), STAND, 1))).toBe(0);
    const cut: string[] = [];
    for (const id of ids) {
      const l = LOOKS[id];
      const stages = Array.from({ length: l.stages ?? 1 }, (_, i) => variant(id, i ? { stage: i } : {}));
      for (const v of [...stages, variant(id, { elite: true, nest: true, leader: true })]) {
        for (let col = 0; col < l.frames + EXTRA_POSES.length; col++) {
          const dir = (col * 3) % 8;
          const px = bakeCell(v, poseAt(id, col), dir);
          let edge = 0;
          for (let i = 0; i < l.cell; i++) for (const o of [i, (l.cell - 1) * l.cell + i, i * l.cell, i * l.cell + l.cell - 1]) if (px[o * 4 + 3] === 255) edge += 1;
          if (edge > 0) cut.push(`${v.key}:${col}/${dir}(${edge})`);
        }
      }
    }
    expect(cut).toEqual([]);
  }, 30_000); // 칸을 900개쯤 굽는다. 다른 프로그램이 CPU 를 다 쓸 때 기본 5초를 넘긴 적이 있다

  it('보이는 몸이 판정 원과 크게 어긋나지 않는다', () => {
    const bad: string[] = [];
    for (const id of ids) {
      const s = [...shape(variant(id), STAND, 2)].map((p) => [(p % 256) - 64, Math.floor(p / 256) - 64]);
      const xs = s.map((p) => p[0]);
      const w = Math.max(...xs) - Math.min(...xs) + 1;
      const d = LOOKS[id].radius; // 판정 지름(px) = 반지름(wu)
      if (w < d * 0.65 || w > d * 2.6) bad.push(`${id} 폭 ${w} / 지름 ${d}`);
    }
    expect(bad).toEqual([]);
  });

  it('같은 크기대의 종류는 색을 빼도 실루엣이 다르다', () => {
    const close: string[] = [];
    for (const dir of [0, 1, 2]) {
      const shapes = ids.map((id) => shape(variant(id), STAND, dir));
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (overlap(shapes[i], shapes[j]) > 0.78) close.push(`${ids[i]}~${ids[j]}@${dir}`);
    }
    // 숙주와 굳은 숙주처럼 같은 종의 크기 변형은 크기로 갈리므로 여기 걸리지 않는다. 중강하체는 강하체의 상위판이다
    expect(close.filter((c) => !c.startsWith('glider~heavy_glider'))).toEqual([]);
  });

  it('이동·준비·공격·맞음·쓰러짐이 서로 다른 그림이고, 단계마다 겉모습이 변한다', () => {
    for (const id of ids) {
      const l = LOOKS[id];
      const v = variant(id);
      const min = l.radius * 0.8;
      const move = bakeCell(v, STAND, 1);
      expect(differs(move, bakeCell(v, poseAt(id, 1), 1)), `${id} 이동`).toBeGreaterThan(min * 0.5);
      for (const col of [1, 2, 3, 6]) expect(differs(move, bakeCell(v, EXTRA_POSES[col], 1)), `${id} 동작 ${col}`).toBeGreaterThan(min);
      for (let s = 1; s < (l.stages ?? 1); s++) {
        expect(differs(bakeCell(variant(id, s > 1 ? { stage: s - 1 } : {}), STAND, 1), bakeCell(variant(id, { stage: s }), STAND, 1)), `${id} 단계 ${s}`).toBeGreaterThan(min);
      }
      // 정예는 금색 테두리를 빼도 장비 때문에 달라야 한다 (정예 장비가 있는 작은 적)
      if (l.radius <= 13 && id !== 'repair_drone') {
        const e = bakeCell(variant(id, { elite: true }), STAND, 1);
        let gear = 0;
        for (let i = 0; i < e.length; i += 4) if (e[i + 3] === 255 && !(e[i] === 255 && e[i + 1] === 209) && (e[i] !== move[i] || e[i + 1] !== move[i + 1])) gear += 1;
        expect(gear, `${id} 정예 장비`).toBeGreaterThan(3);
      }
    }
  });

  it('기준 반지름이 판정 반지름과 같다', () => {
    for (const k of ['chaser', 'runner', 'brute'] as const) for (const s of ['', '@infested', '@machine']) expect(LOOKS[`${k}${s}` as LookId].radius).toBe(BALANCE.enemies[k].radius);
    expect(LOOKS.boss.radius).toBe(BALANCE.boss.radius);
    expect(LOOKS.spitter.radius).toBe(BALANCE.ranged.spitter.radius);
    expect(LOOKS.warden.radius).toBe(BALANCE.commander.radius);
    expect(LOOKS.infector.radius).toBe(BALANCE.enemies.runner.radius); // 번식 모체가 runner 로 낳는다
    expect(LOOKS.host.radius).toBe(BALANCE.infestation.host.radius);
    expect(LOOKS.repair_drone.radius).toBe(BALANCE.repairDrone.radius);
    expect(LOOKS.glider.radius).toBe(BALANCE.glider.radius);
    expect(LOOKS.controller.radius).toBe(BALANCE.controller.radius);
    expect(LOOKS.linker.radius).toBe(BALANCE.linker.radius);
    expect(LOOKS.outpost_spire.radius).toBe(BALANCE.structure.radius);
    for (const k of ['brood_mother', 'walker', 'nest_controller', 'overseer', 'origin'] as const) expect(LOOKS[k].radius).toBe(BALANCE.chapterBosses[k].radius);
  });
});

/** 아직 시뮬레이션 유니온에 없는 역할 이름 */
const role = (r: string): Partial<Enemy> => ({ role: r }) as unknown as Partial<Enemy>;

describe('외형·자세 고르기', () => {
  it('종류·계통·역할·정예·피해 단계로 외형을 고른다', () => {
    expect(chooseVariant(enemy(), 'vanguard').key).toBe('chaser');
    expect(chooseVariant(enemy({ kind: 'runner' }), 'machine').key).toBe('runner@machine');
    expect(chooseVariant(enemy({ variant: 'elite' }), 'infested').key).toBe('chaser@infested+elite');
    expect(chooseVariant(enemy(), 'mixed').key).toMatch(/\+nest$/);
    const armor = (armorBroken: boolean | undefined, hp: number) => chooseVariant(enemy({ kind: 'brute', hp, armorBroken }), 'vanguard').key;
    expect([armor(undefined, 4), armor(false, 4), armor(true, 9)]).toEqual(['brute', 'brute', 'brute#1']); // HP 가 아니라 규칙의 상태를 따른다
    const host = (hatchLeft: number, blink = true) => chooseVariant(enemy({ role: 'host', hatchLeft }), 'infested', 2, blink).key;
    expect(host(5)).toBe('host');
    expect(new Set([1.9, 1.7, 1.5, 1.3].map((t) => host(t)))).toEqual(new Set(['host', 'host#1'])); // 부화 예고 깜빡임
    expect([1.9, 1.7, 1.5, 0.01].map((t) => host(t, false))).toEqual(Array(4).fill('host#1')); // 움직임 줄이기: 깜빡이지 않는다
    expect(host(0.01)).toBe('host#1');
    const drone = (mode: 'repair' | 'hunt' | 'arming', armLeft = 0) => enemy({ kind: 'runner', role: 'repair_drone', contactDamage: 0, drone: { homeId: 2, mode, armLeft, repairingId: -1 } });
    expect(chooseVariant(drone('hunt'), 'machine').key).toBe('repair_drone');
    expect([0.8, 0.6, 0.01].map((t) => chooseVariant(drone('arming', t), 'machine').key)).toEqual(['repair_drone#1', 'repair_drone', 'repair_drone#1']);
    expect(chooseVariant(drone('arming', 0.6), 'machine', 2, false).key).toBe('repair_drone#1');
    expect(chooseColumn(drone('arming', 0.6), 'repair_drone', 0, 0, false, 1)).toBe(LOOKS.repair_drone.frames + 1);
    expect(chooseColumn(drone('hunt'), 'repair_drone', 0, 0, true, 1)).toBeLessThan(LOOKS.repair_drone.frames); // 붙어도 때리지 않는다
    expect(chooseVariant(enemy({ role: 'linker' }), 'infested').key).toBe('linker');
    expect(chooseVariant(enemy(role('elite_trooper')), 'mixed').key).toBe('trooper+elite');
    expect(chooseVariant(enemy(role('모르는 역할')), 'vanguard').key).toBe('chaser');
    const boss = (hp: number): string => chooseVariant(enemy({ kind: 'boss', hp }), 'vanguard').key;
    expect([boss(10), boss(5), boss(1)]).toEqual(['boss', 'boss#1', 'boss#2']);
    expect(chooseVariant(enemy({ kind: 'boss', role: 'walker', hp: 5 }), 'machine').key).toBe('walker#1');
  });

  it('무리장과 굳은 무리원은 전용 그림이고, 계통마다 띠 두 줄과 꺼진 색이 보인다', () => {
    const pack = (leaderId: number, frozen: number) => enemy({ pack: { leaderId, frozen, boosted: false } });
    expect(chooseVariant(pack(1, 0), 'vanguard').key).toBe('chaser+leader');
    expect(chooseVariant(pack(9, 0), 'vanguard').key).toBe('chaser');
    expect(chooseVariant(pack(-1, 0.5), 'infested').key).toBe('chaser@infested+frozen');
    expect(chooseColumn(pack(-1, 0.5), 'chaser', 0, 0, false, 1)).toBe(LOOKS.chaser.frames + 3); // 붙어 있어도 때리지 않는다
    const magenta = (px: Uint8ClampedArray): number => {
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255 && px[i] > px[i + 1] + 60 && px[i + 2] > px[i + 1] + 60) n += 1;
      return n;
    };
    for (const id of ['chaser', 'chaser@infested', 'chaser@machine'] as const) {
      expect(shape(variant(id, { leader: true }), STAND, 1).size, id).toBeGreaterThan(shape(variant(id), STAND, 1).size * 1.2);
      for (const dir of [0, 1, 2]) expect(magenta(bakeCell(variant(id, { leader: true }), STAND, dir)), `${id} 띠 ${dir}`).toBeGreaterThan(magenta(bakeCell(variant(id), STAND, dir)) + 3);
      expect(magenta(bakeCell(variant(id, { frozen: true }), STAND, 2)), `${id} 굳음`).toBe(0);
    }
  });

  it('통제체는 정신 교란 예고 때 보통 사격과 다른 모습이 된다', () => {
    const c = (mind: Enemy['mind'], mode: 'move' | 'aim' = 'move') => enemy({ role: 'controller', mind, ranged: { kind: 'spitter', mode, timer: 0.5, dirX: 1, dirY: 0 } });
    expect(chooseVariant(c(undefined, 'aim'), 'mixed').key).toBe('controller');
    expect(chooseVariant(c({ phase: 'idle', timer: 3, target: -1, hpAtAim: 10 }), 'mixed').key).toBe('controller');
    const aim = c({ phase: 'aim', timer: 1, target: 2, hpAtAim: 10 });
    expect(chooseVariant(aim, 'mixed').key).toBe('controller#1');
    expect(chooseColumn(aim, 'controller', 0, 300, true, 1)).toBe(LOOKS.controller.frames + 1);
  });

  it('정신 교란에 버틴 이벤트만 "저항!" 외침으로 이어진다 (renderer 연결)', () => {
    const shouted: number[] = [];
    const host = { fx: { handle: () => {} }, shift: { handle: () => {} }, enhanced: { note: () => {} }, aliens: { mind: { noteResist: (i: number) => shouted.push(i) } } };
    const struck = (target: number, resisted: boolean) => ({ type: 'mindStruck', id: 1, target, duration: 2, resisted }) as const;
    Renderer.prototype.handleEvents.call(host as unknown as Renderer, [struck(2, true), struck(1, false)]);
    expect(shouted).toEqual([2]);
  });

  it('강습체는 사격·투척·포효가 서로 다른 모습이고, 투척탄은 손에서 떠나 땅에 닿는다', () => {
    const c = (poseLeft: number, roarLeft: number, mode: 'move' | 'aim' = 'move') =>
      enemy({ role: 'trooper', assault: { throwCd: 5, poseLeft, roarLeft, roarCd: 0 }, ranged: { kind: 'spitter', mode, timer: 0.5, dirX: 1, dirY: 0 } });
    expect([c(0, 0, 'aim'), c(0.3, 0), c(0.3, 2), c(0, 2)].map((e) => chooseVariant(e, 'mixed').key)).toEqual(['trooper', 'trooper#1', 'trooper#1', 'trooper#2']);
    const f = LOOKS.trooper.frames;
    expect([c(0.29, 0), c(0.1, 0)].map((e) => chooseColumn(e, 'trooper', 0, 300, true, 1))).toEqual([f + 1, f + 2]);
    expect(lobHeight(0)).toBeGreaterThan(20);
    expect(lobHeight(1)).toBe(0);
    expect([0, 0.3, 0.55, 0.6, 2].map((t) => roarRings(t).length)).toEqual([1, 2, 1, 0, 0]); // 포효 원 둘이 0.6초 안에 걷힌다
    const thrown: number[][] = [];
    const host = { fx: { handle: () => {} }, shift: { handle: () => {} }, enhanced: { note: () => {} }, aliens: { troopers: { noteThrow: (...a: number[]) => thrown.push(a) } } };
    Renderer.prototype.handleEvents.call(host as unknown as Renderer, [{ type: 'grenadeThrown', id: 1, x: 1, y: 2, tx: 3, ty: 4 }]);
    expect(thrown).toEqual([[1, 2, 3, 4]]);
  });

  it('돌파체는 광분·돌진 예고·돌진이 서로 다르게 보인다', () => {
    const c = (phase: 'walk' | 'aim' | 'dash', timer: number, target: number) => enemy({ kind: 'brute', role: 'breaker', breach: { phase, timer, dirX: 1, dirY: 0, left: 100, target, hit: 0 } });
    expect(LOOKS.breaker.radius).toBe(BALANCE.breaker.radius);
    expect([c('walk', 2, -1), c('walk', 2.1, 0), c('walk', 2.3, 0), c('aim', 0.5, 0), c('dash', 0, 0)].map((e) => chooseVariant(e, 'mixed').key)).toEqual(['breaker', 'breaker#1', 'breaker#2', 'breaker#2', 'breaker#2']);
    expect(chooseVariant(c('walk', 2.1, 0), 'mixed', 2, false).key).toBe('breaker#2'); // 깜빡임을 끄면 켜 둔다
    const f = LOOKS.breaker.frames;
    expect([c('aim', 0.6, 0), c('aim', 0.2, 0), c('dash', 0, 0)].map((e) => chooseColumn(e, 'breaker', 0, 300, false, 1))).toEqual([f, f + 1, f + 2]);
  });

  it('시민을 붙잡은 번식체는 대원과 멀어도 갈고리를 벌렸다 죈다', () => {
    const cols = [1.4, 1.2, 0.9, 0.7].map((grabLeft) => chooseColumn(enemy({ role: 'infector', grabLeft }), 'infector', 0, 300, false, 1) - LOOKS.infector.frames);
    expect(new Set(cols)).toEqual(new Set([1, 2]));
    expect(chooseColumn(enemy({ role: 'infector', grabLeft: 0 }), 'infector', 0, 300, false, 1)).toBe(0);
  });

  it('강하체는 땅·상승·비행·멈춤이 서로 다르게 보인다', () => {
    const g = (phase: 'ground' | 'rise' | 'air' | 'stall', timer: number) =>
      enemy({ role: 'glider', glide: { phase, timer, tx: 100, ty: 0 }, ranged: { kind: 'spitter', mode: 'move', timer: 0, dirX: 1, dirY: 0 } });
    const key = (e: Enemy) => chooseVariant(e, 'infested').key;
    expect([key(g('ground', 3)), key(g('rise', 0.5)), key(g('air', 0.5)), key(g('stall', 0.5))]).toEqual(['glider', 'glider#1', 'glider#1', 'glider#2']);
    const lift = (e: Enemy) => glideLift(e, 1);
    expect([lift(g('ground', 3)), lift(g('rise', 1)), lift(g('rise', 0)), lift(g('air', 1)), lift(g('air', 0)), lift(g('stall', 1))]).toEqual([0, 0, 1, 1, 0, 0]);
    // 사격 타이머가 0 에 멈춰 있어도 쏘는 자세로 굳지 않는다
    const strike = LOOKS.glider.frames + 2;
    for (const e of [g('rise', 0.5), g('air', 0.5), g('stall', 0.5)]) expect(chooseColumn(e, 'glider', 0.3, 0, false, 1)).toBeLessThan(strike);
    // 공중 그림에는 그림자가 구워져 있지 않다 (화면에서 땅에 따로 그린다)
    const px = bakeCell(variant('glider', { stage: 1 }), STAND, 2);
    expect(px.some((a, i) => i % 4 === 3 && a > 0 && a < 255)).toBe(false);
  });

  it('사수·보스는 시뮬레이션 예고를, 근접은 거리로 준비·공격 자세를 보인다', () => {
    const f = LOOKS.spitter.frames;
    const r = (mode: 'move' | 'aim', timer: number) => enemy({ ranged: { kind: 'spitter', mode, timer, dirX: 1, dirY: 0 }, hitFlash: 0.1 });
    expect(chooseColumn(r('aim', 0.1), 'spitter', 0, 200, false, 0.6)).toBe(f);
    expect(chooseColumn(r('aim', 0.5), 'spitter', 0, 200, false, 0.6)).toBe(f + 1); // 맞아도 예고 자세를 지킨다
    expect(chooseColumn(r('move', 0.05), 'spitter', 0, 200, true, 0.6)).toBe(f + 2);
    const b = (mode: 'telegraph' | 'dash') => enemy({ kind: 'boss', brain: { mode, timer: 0.7, dirX: 1, dirY: 0, dashLeft: 0 } });
    expect(chooseColumn(b('telegraph'), 'boss', 0, 200, false, 0.8)).toBe(LOOKS.boss.frames + 1);
    expect(chooseColumn(b('dash'), 'boss', 0, 200, true, 0.8)).toBe(LOOKS.boss.frames + 2);
    expect(chooseColumn(enemy(), 'chaser', 0, 200, true, 0.6)).toBeLessThan(4);
    expect(chooseColumn(enemy(), 'chaser', 0, 25, true, 0.6)).toBe(4);
    const near = new Set([0, 0.1, 0.2, 0.3, 0.4].map((t) => chooseColumn(enemy(), 'chaser', t, 0, true, 0.6)));
    expect([...near].sort()).toEqual([5, 6]);
    expect(chooseColumn(enemy({ hitFlash: 0.1 }), 'chaser', 0, 200, true, 0.6)).toBe(7);
  });

  it('방향은 경계에서 떨리지 않고, 크기가 비슷하면 1배로 그린다', () => {
    const step = Math.PI / 4;
    expect(chooseRow(0, -1)).toBe(0);
    expect(chooseRow(step * 0.55, 0)).toBe(0);
    expect(chooseRow(step * 0.7, 0)).toBe(1);
    expect(chooseRow(-step, -1)).toBe(7);
    expect(chooseRow(-step * 0.3, 7)).toBe(0);
    expect(chooseRow(-step * 0.55, 7)).toBe(7);
    expect(drawScale(12 * 1.12, 'chaser')).toBe(1);
    expect(drawScale(24, 'chaser')).toBe(2);
  });

  it('연결체·챕터 보스는 실제 상태에 맞춰 자세와 단계가 바뀐다', () => {
    const link = (targetId: number, delayLeft: number) => ({ partnerId: 2, targetId, delayLeft, source: true, prefer: -1 });
    expect(chooseVariant(enemy({ role: 'linker', link: link(-1, 2) }), 'machine').key).toBe('linker');
    expect(chooseVariant(enemy({ role: 'linker', link: link(5, 3) }), 'machine').key).toBe('linker#1');
    expect(chooseVariant(enemy({ role: 'linker', linkCount: 1 }), 'machine').key).toBe('linker#1');
    expect(chooseColumn(enemy({ role: 'linker', link: link(-1, 0.3) }), 'linker', 0, 200, true, 1)).toBe(LOOKS.linker.frames + 1);

    const ai = (x: object) => ({ timerA: 2, timerB: 2, timerC: 0, wardLeft: 0, phase: 0, ...x });
    const col = (r: 'walker' | 'brood_mother' | 'overseer' | 'nest_controller', x: object) => chapterBossColumn(enemy({ kind: 'boss', role: r, ai: ai(x) }), r, BALANCE) - LOOKS[r].frames;
    const w = BALANCE.chapterBosses.walker;
    expect(col('walker', { timerA: w.telegraph * 0.8 })).toBe(1); // 포격 예고 중
    expect(col('walker', { timerA: w.telegraph + 0.1 })).toBe(2); // 폭발 순간
    expect(col('walker', { timerA: w.volleyInterval - 0.1 })).toBeLessThan(0);
    expect(col('brood_mother', { timerA: BALANCE.chapterBosses.brood_mother.spawnInterval - 0.1 })).toBe(1);
    expect(col('overseer', { wardLeft: 1 })).toBe(1);
    expect(col('overseer', { timerA: BALANCE.chapterBosses.overseer.wardInterval - 0.2 })).toBe(1); // 막이 켜지기 전 예고
    expect(col('overseer', {})).toBeLessThan(0);
    expect(col('overseer', { charge: 'ward', chargeLeft: 0.3 })).toBe(1);
    expect(chapterBossColumn(enemy(), 'chaser', BALANCE)).toBe(-1);
    // 근원체 겉모습은 HP 가 아니라 행동 단계를 따른다
    expect(chooseVariant(enemy({ kind: 'boss', role: 'origin', hp: 10, ai: ai({ phase: 2 }) }), 'mixed').key).toBe('origin#2');
    // 구조물은 대원이 붙어도 때리는 자세를 하지 않는다
    expect(chooseColumn(enemy({ kind: 'brute', role: 'outpost_spire', fixed: true, contactDamage: 0 }), 'outpost_spire', 0, 0, true, 1)).toBeLessThan(LOOKS.outpost_spire.frames);
  });
});

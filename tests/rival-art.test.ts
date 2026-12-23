// 응답회와 비밀 작전 장치의 그림(계획 12): 병과별 외형 등록, 단계·자세·방향 고르기, 장치 그림이 잘리지 않고 상태마다 다른지
import { describe, expect, it } from 'vitest';
import { RIVAL, RIVAL_STATS } from '../src/content/rival';
import type { LookId } from '../src/presentation/aliens/bake';
import { EXTRA_POSES, LOOKS } from '../src/presentation/aliens/catalog';
import { hackersOf, healTarget, rivalAngle, rivalColumn, rivalStage } from '../src/presentation/rivals/choose';
import { bakeStill, STILLS, type StillId } from '../src/presentation/rivals/stills';
import { TELEGRAPH } from '../src/simulation/rival/fire';
import type { Enemy, RunState } from '../src/simulation/state';

type Rival = NonNullable<Enemy['rival']>;
const man = (branch: Rival['branch'], more: Partial<Rival> = {}, e: Partial<Enemy> = {}): Enemy =>
  ({ id: 7, x: 0, y: 0, hitFlash: 0, alive: true, role: `rival_${branch}`, ...e, rival: { branch, mode: 'move', attack: 'rifle', timer: 1, dirX: 1, dirY: 0, fleeing: false, shieldHp: 0, guard: 0, healId: -1, channel: false, ...more } }) as unknown as Enemy;
const branches = Object.keys(RIVAL_STATS) as Rival['branch'][];

describe('응답회 외형', () => {
  it('병과마다 외형이 있고 그림 기준 반지름이 규칙의 판정 반지름과 같다', () => {
    expect(branches).toHaveLength(7);
    for (const b of branches) expect(LOOKS[`rival_${b}` as LookId]?.radius, b).toBe(RIVAL_STATS[b].radius);
    expect(LOOKS.rival_beacon.radius).toBe(RIVAL.beacon.radius);
  });

  it('고른 단계와 열은 언제나 등록된 범위 안이다', () => {
    for (const b of branches) {
      const l = LOOKS[`rival_${b}` as LookId];
      for (const more of [{}, { fleeing: true }, { healId: 3 }, { channel: true }, { mode: 'aim' }, { mode: 'burst' }] as Partial<Rival>[]) {
        for (const hack of [false, true]) {
          const e = man(b, more);
          expect(rivalStage(e, hack), b).toBeLessThan(l.stages ?? 1);
          for (let t = 0; t < 2; t += 0.13) {
            const c = rivalColumn(e, l.frames, l.rate, t, true, hack);
            expect(c >= 0 && c < l.frames + EXTRA_POSES.length).toBe(true);
          }
        }
      }
    }
  });

  it('방패는 온전함 → 금 감 → 없음으로 바뀌고, 응급수와 침투원은 하는 일이 보인다', () => {
    const hp = RIVAL.shield.hp;
    expect([hp, hp * 0.4, 0].map((shieldHp) => rivalStage(man('shield', { shieldHp })))).toEqual([0, 1, 2]);
    expect(rivalStage(man('medic', { healId: 3 }))).toBe(1);
    expect(rivalStage(man('medic', { healId: 3, fleeing: true }))).toBe(2);
    expect(rivalStage(man('agent'), true)).toBe(2);
    expect(rivalStage(man('chief', { channel: true }))).toBe(1);
  });

  it('침투를 맡은 응급수의 남은 치료 값은 치지 않는다', () => {
    const medic = man('medic', { healId: 3 });
    const cells = (hackerId: number): RunState => ({ rival: { cells: [{ hackerId }] } }) as unknown as RunState;
    expect(healTarget(cells(-1), medic)).toBe(3);
    expect(healTarget(cells(medic.id), medic)).toBe(-1);
    expect(rivalStage(medic, false, false)).toBe(0);
  });

  it('조준 예고 → 발사 → 피격 자세가 차례로 다르다', () => {
    const col = (e: Enemy): number => rivalColumn(e, 6, 1, 0, false);
    const early = col(man('marksman', { mode: 'aim', attack: 'snipe', timer: 0 }));
    const late = col(man('marksman', { mode: 'aim', attack: 'snipe', timer: TELEGRAPH.snipe * 0.9 }));
    const shot = col(man('marksman', { timer: 0.05 }));
    const hurt = col(man('marksman', {}, { hitFlash: 0.05 }));
    expect([early, late, shot, hurt]).toEqual([6, 7, 8, 9]);
    expect(col(man('agent', { timer: -0.4 }))).toBe(0); // 엇갈려 쏘려고 기다리는 중은 발사가 아니다
    expect(col(man('medic', { timer: 0.05 }))).toBe(0); // 응급수는 쏘지 않는다
  });

  it('방패수는 막는 쪽을, 물러나는 사람은 달리는 쪽을, 응급수는 환자를 본다', () => {
    expect(rivalAngle(man('shield', { shieldHp: 10, guard: 1.2 }), 0, 100, 0, 0, undefined, undefined)).toBe(1.2);
    expect(rivalAngle(man('agent', { fleeing: true }), 100, 0, -2, 0, undefined, undefined)).toBeCloseTo(Math.PI);
    expect(rivalAngle(man('agent', { fleeing: true }), 100, 0, 0, 0, undefined, undefined)).toBeNull();
    expect(rivalAngle(man('medic', { healId: 3 }), 100, 0, 0, 0, { x: 0, y: 50 }, undefined)).toBeCloseTo(Math.PI / 2);
  });

  it('장치에 닿은 침투원만 푸는 자세가 된다', () => {
    const goal = { x: 0, y: 0 };
    const run = (x: number, fleeing = false): RunState => ({ enemies: [man('agent', { fleeing }, { x })], rival: { cells: [{ goal, hackerId: 7 }] } }) as unknown as RunState;
    expect(hackersOf(run(RIVAL.cell.hackerReach)).get(7)).toBe(goal);
    expect(hackersOf(run(RIVAL.cell.hackerReach + 30)).size).toBe(0);
    expect(hackersOf(run(0, true)).size).toBe(0);
    expect(hackersOf({ enemies: [] } as unknown as RunState).size).toBe(0);
  });
});

describe('비밀 작전 장치', () => {
  const stages: Record<StillId, number> = { beacon: 3, relay: 3, hideout: 1, archive: 2, receiver: 2, pillar: 2 };
  it('칸 가장자리에 닿아 잘리지 않고 상태마다 그림이 다르다', () => {
    for (const id of Object.keys(STILLS) as StillId[]) {
      const n = STILLS[id].cell;
      const seen = new Set<string>();
      for (let s = 0; s < stages[id]; s++) {
        const px = bakeStill(id, s, 0);
        for (let i = 0; i < n; i++) for (const o of [i, (n - 1) * n + i, i * n, i * n + n - 1]) expect(px[o * 4 + 3], `${id}#${s}`).not.toBe(255);
        seen.add(px.join());
      }
      expect(seen.size, id).toBe(stages[id]);
    }
  });
});

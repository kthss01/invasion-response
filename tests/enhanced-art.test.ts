// 강화 병사 그림 (09·10 문서): 기갑병 몸, 자세 고르기, 장비 읽기, 초상·유전자 표시, 강화 없는 대원은 그대로
import { describe, expect, it } from 'vitest';
import { bakeCell, variant } from '../src/presentation/aliens/bake';
import { LOOKS } from '../src/presentation/aliens/catalog';
import { MECH_CELL, MECH_DIRS, MECH_POSES, bakeMech, type MechGear, type MechLook, type MechStage } from '../src/presentation/enhanced/mechBody';
import { mechPoseOf, type MechDraw } from '../src/presentation/enhanced/mechView';
import { marksKey } from '../src/presentation/enhanced/marks';
import { gearOf, marksOf, mechDrawOf } from '../src/presentation/enhanced/sources';
import { portraitKey } from '../src/presentation/portrait/portrait';
import { renderPortrait, type PortraitSpec } from '../src/presentation/portrait/portraitArt';
import { soldierLook } from '../src/presentation/portrait/soldierLook';
import { actOfEvent } from '../src/presentation/soldier/soldierActs';
import { fieldSpecKey, renderFieldSoldier } from '../src/presentation/soldier/fieldSoldierArt';
import type { GameEvent, Soldier } from '../src/simulation/state';
import type { ClassId } from '../src/squad/contract';

const CLASSES: ClassId[] = ['rookie', 'assault', 'heavy', 'sniper', 'support'];
const STAGES: MechStage[] = [1, 2, 3];
const NONE: MechGear = { arm: null, shoulder: null, back: null };
const FULL: MechGear = { arm: 'flamer', shoulder: 'grenade', back: 'shock' };
const look = (stage: MechStage, o: Partial<MechLook> = {}): MechLook => ({ stage, classId: 'assault', tier: 'conventional', gear: NONE, ...o });

/** 불투명 칸을 셀 가운데 기준 좌표로 */
function solid(px: Uint8ClampedArray, n: number): Set<number> {
  const s = new Set<number>();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (px[(y * n + x) * 4 + 3] === 255) s.add((y - n / 2 + 64) * 256 + (x - n / 2 + 64));
  return s;
}
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => a.every((v, i) => v === b[i]);
const changed = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n += 1;
  return n;
};

describe('기갑병 몸', () => {
  it('모든 단계의 모든 자세와 방향이 셀 가장자리에 닿지 않는다', () => {
    const cut: string[] = [];
    for (const stage of STAGES) MECH_POSES.forEach((pose, col) => {
      for (let dir = 0; dir < MECH_DIRS; dir++) {
        const px = bakeMech(look(stage, { gear: FULL }), pose, dir);
        const n = MECH_CELL;
        for (let i = 0; i < n; i++) if ([i, (n - 1) * n + i, i * n, i * n + n - 1].some((o) => px[o * 4 + 3] === 255)) { cut.push(`${stage}:${col}/${dir}`); break; }
      }
    });
    expect(cut).toEqual([]);
  });

  it('대원보다 훨씬 크고 단계가 오를수록 커지며, 적 갑주 돌격체와 실루엣이 다르다', () => {
    const s = renderFieldSoldier({ classId: 'heavy', armor: 3, tier: 'pulse', skin: 0 });
    let man = 0;
    for (let y = 0; y < s.cell; y++) for (let x = 0; x < s.cell; x++) if (s.data[(y * s.width + x) * 4 + 3] === 255) man += 1;
    const bodies = STAGES.map((st) => solid(bakeMech(look(st), MECH_POSES[0], 2), MECH_CELL));
    expect(bodies[0].size).toBeGreaterThan(man * 2);
    expect(bodies[1].size).toBeGreaterThan(bodies[0].size);
    expect(bodies[2].size).toBeGreaterThan(bodies[1].size);
    for (const dir of [0, 2, 6]) {
      const brute = solid(bakeCell(variant('brute'), { name: 'move', k: 0 }, dir), LOOKS.brute.cell);
      const mech = solid(bakeMech(look(2), MECH_POSES[0], dir), MECH_CELL);
      let both = 0;
      for (const p of mech) if (brute.has(p)) both += 1;
      expect(both / (mech.size + brute.size - both)).toBeLessThan(0.75);
    }
  });

  it('원래 병과와 고른 장비가 겉으로 보인다', () => {
    const base = CLASSES.map((classId) => bakeMech(look(2, { classId }), MECH_POSES[0], 2));
    for (let i = 0; i < base.length; i++) for (let j = 0; j < i; j++) expect(changed(base[i], base[j])).toBeGreaterThan(8);
    const plain = bakeMech(look(3), MECH_POSES[0], 0);
    for (const gear of [{ arm: 'fist' }, { arm: 'flamer' }, { shoulder: 'grenade' }, { shoulder: 'mist' }, { back: 'mine' }, { back: 'shock' }] as Partial<MechGear>[]) {
      expect(changed(plain, bakeMech(look(3, { gear: { ...NONE, ...gear } }), MECH_POSES[0], 0)), JSON.stringify(gear)).toBeGreaterThan(8);
    }
  });
});

describe('기갑병 상태 읽기', () => {
  const soldier = (o: object): Soldier => ({ id: 'a', classId: 'heavy', tier: 'laser', abilities: ['mech_flamer', 'mech_repair_mist', 'mech_mines'], ...o }) as unknown as Soldier;
  const mech = { suit: 3, lost: false, repairsLeft: 1, hatch: 0, repair: 0, dash: null, flameLeft: 0, flameX: 0, flameY: 0 };

  it('능력 ID 가 장비로, 슈트를 잃으면 보통 대원으로', () => {
    expect(gearOf(['mech_charge_punch', 'mech_grenade', 'mech_shock'])).toEqual({ arm: 'fist', shoulder: 'grenade', back: 'shock' });
    expect(mechDrawOf(soldier({ mech }))?.look).toEqual({ stage: 3, classId: 'heavy', tier: 'laser', gear: { arm: 'flamer', shoulder: 'mist', back: 'mine' } });
    expect(mechDrawOf(soldier({ mech: { ...mech, lost: true } }))).toBeUndefined();
    expect(mechDrawOf(soldier({}))).toBeUndefined();
    expect(marksOf(soldier({}))).toBeUndefined();
    expect(marksOf(soldier({ mech }))).toEqual({ mech: 3 });
    expect(marksOf(soldier({ psi: { level: 1 } }))).toEqual({ psi: true });
  });

  it('상황마다 다른 자세를 고른다', () => {
    const draw: MechDraw = { look: look(1), dash: null, flame: null, hatch: 0, repair: 0 };
    const pose = (o: object, act: Parameters<typeof mechPoseOf>[1] = null): string => mechPoseOf({ moving: false, firing: false, mech: draw, ...o }, act, 0)[0];
    expect(pose({})).toBe('idle');
    expect(pose({ moving: true, firing: true })).toBe('walk');
    expect(pose({ firing: true })).toBe('fire');
    expect(pose({ act: { kind: 'hit', k: 0.2 } })).toBe('hurt');
    expect(pose({ mech: { ...draw, flame: { x: 1, y: 0 } } })).toBe('flame');
    expect(pose({ mech: { ...draw, dash: { x: 1, y: 0 } } })).toBe('punch');
    expect((['punch', 'launch', 'slam', 'raise'] as const).map((kind) => pose({}, { kind, k: 0.6 }))).toEqual(['punch', 'launch', 'slam', 'raise']);
  });

  it('감응 발동 이벤트가 대원의 발동 자세로 이어진다', () => {
    expect(actOfEvent({ type: 'psiCast', index: 2, abilityId: 'psi_ward' } as unknown as GameEvent)).toEqual({ index: 2, kind: 'psi' });
  });
});

describe('초상과 유전자 표시', () => {
  const spec = (o: Partial<PortraitSpec> = {}): PortraitSpec => ({ look: soldierLook('시험'), classId: 'assault', tier: 'conventional', rank: 0, condition: 'fit', ...o });

  it('강화가 없으면 키와 그림이 지금과 같다', () => {
    expect(marksKey({})).toBe('');
    expect(portraitKey('assault', 'laser', { id: 'x' })).toBe(portraitKey('assault', 'laser', { id: 'x', marks: {} }));
    expect(fieldSpecKey({ classId: 'assault', armor: 0, tier: 'laser', skin: 1 })).toBe('infantry|assault|0|laser|1');
    expect(same(renderPortrait(spec()), renderPortrait(spec({ marks: {} })))).toBe(true);
  });

  it('강화마다 초상과 키가 다르고, 유전자·감응은 몇 칸만 바뀐다', () => {
    const all = [{}, { mech: 1 }, { mech: 2 }, { mech: 3 }, { psi: true }, { gene: { eyes: true, veins: true } }, { psi: true, gene: { eyes: true, veins: true } }] as const;
    const px = all.map((marks) => renderPortrait(spec({ marks })));
    for (let i = 0; i < px.length; i++) for (let j = 0; j < i; j++) expect(changed(px[i], px[j])).toBeGreaterThan(5);
    expect(new Set(all.map(marksKey)).size).toBe(all.length);
    expect(changed(px[0], px[1])).toBeGreaterThan(300);
    expect(changed(px[0], px[5])).toBeLessThan(20);
    expect(changed(px[0], px[4])).toBeLessThan(45);
  });

  it('필드 유전자 표시는 병과 실루엣을 바꾸지 않고 얼굴 몇 칸만 바꾼다', () => {
    for (const classId of CLASSES) {
      const base = { classId, armor: 1, tier: 'conventional', skin: 0 } as const;
      const a = renderFieldSoldier(base).data;
      const b = renderFieldSoldier({ ...base, gene: { eyes: true, veins: true } }).data;
      for (let i = 3; i < a.length; i += 4) if (a[i] !== b[i]) throw new Error(`${classId} 실루엣이 바뀜`);
      expect(changed(a, b)).toBeGreaterThan(10);
      expect(changed(a, b)).toBeLessThan(20 * 4 * 6);
    }
  });
});

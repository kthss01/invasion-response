// 강화 병사 그림 (09·10 문서): 기갑병 몸, 자세 고르기, 장비 읽기, 초상·유전자 표시, 강화 없는 대원은 그대로
import { describe, expect, it } from 'vitest';
import { bakeCell, variant } from '../src/presentation/aliens/bake';
import { LOOKS } from '../src/presentation/aliens/catalog';
import { chooseColumn } from '../src/presentation/aliens/choose';
import { MECH_CELL, MECH_DIRS, MECH_POSES, bakeMech, type MechGear, type MechLook, type MechStage } from '../src/presentation/enhanced/mechBody';
import { mechPoseOf, type MechDraw } from '../src/presentation/enhanced/mechView';
import { drawGelCan, type GelCanView } from '../src/presentation/enhanced/gelCan';
import { ENHANCED_MODELS } from '../src/presentation/enhanced/itemModels';
import { geneLookOf, marksKey, recordMarks } from '../src/presentation/enhanced/marks';
import { renderItem } from '../src/presentation/art/itemArt';
import type { BaseActivity } from '../src/presentation/basebuild/model';
import { Pen } from '../src/presentation/basebuild/pixel';
import { drawFacilityInterior, roomBusy } from '../src/presentation/basebuild/rooms';
import type { FacilityId } from '../src/content/facilities';
import { gearOf, marksOf, mechDrawOf } from '../src/presentation/enhanced/sources';
import { portraitKey } from '../src/presentation/portrait/portrait';
import { renderPortrait, type PortraitSpec } from '../src/presentation/portrait/portraitArt';
import { soldierLook } from '../src/presentation/portrait/soldierLook';
import { actOfEvent } from '../src/presentation/soldier/soldierActs';
import { fieldSpecKey, renderFieldSoldier } from '../src/presentation/soldier/fieldSoldierArt';
import { BALANCE } from '../src/content/balance';
import { EnhancedView } from '../src/presentation/enhanced/enhancedView';
import type { FxKit } from '../src/presentation/fx/kit';
import type { Enemy, GameEvent, RunState, Soldier } from '../src/simulation/state';
import type { ClassId, SoldierRecord } from '../src/squad/contract';
import { figureKey, figureMech } from '../src/presentation/loadout/figure';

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

describe('지배된 적의 자세', () => {
  it('제압된 적은 다친 자세지만, 지배되어 아군이 된 적은 평소처럼 걷는다', () => {
    const look = Object.keys(LOOKS)[0] as keyof typeof LOOKS;
    const col = (o: object) => chooseColumn({ kind: 'chaser', id: 1, alive: true, suppressed: true, ...o } as unknown as Enemy, look, 0, 999, true, 0.6);
    const hurt = LOOKS[look].frames + 3;
    expect(col({})).toBe(hurt);
    expect(col({ psi: { fearLeft: 0, dominateLeft: 0 } })).toBe(hurt);
    expect(col({ psi: { fearLeft: 0, dominateLeft: 5 } })).toBeLessThan(LOOKS[look].frames);
  });
});

describe('균열이 터지는 때', () => {
  it('첫 프레임의 발동을 잃지 않고, 실시간이 아니라 판정과 같은 시뮬레이션 시각에 터진다', () => {
    const rings: number[] = [];
    const kit = { shake: 0, flash() {}, burst() {}, later() {}, ring: (_x: number, _y: number, r: number) => rings.push(r) } as unknown as FxKit;
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 40 }) : () => {}), set: () => true }) as CanvasRenderingContext2D;
    const state = { balance: BALANCE, squad: [], enemies: [], player: { x: 0, y: 0 }, launch: { squad: [] } } as unknown as RunState;
    const view = new EnhancedView(kit);
    const draw = (t: number): void => { view.drawGround(ctx, state, t, () => true); view.drawOver(ctx, state, t, () => true); };
    view.reset();
    view.note([{ type: 'psiCast', index: 2, abilityId: 'psi_rift', reason: 'dense', x: 0, y: 0, tx: 50, ty: 0, radius: 230, targets: 12, resisted: 0 }]);
    draw(8);
    draw(8 + BALANCE.psi.rift.delay - 0.02);
    expect(rings).toEqual([]);
    draw(8 + BALANCE.psi.rift.delay + 0.01);
    draw(8 + BALANCE.psi.rift.delay + 0.1);
    expect(rings).toEqual([230]);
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

describe('유전자·공생 겔·시설', () => {
  it('유전자 부위가 눈빛과 혈관으로, 저장 기록이 초상 표시로 이어진다', () => {
    expect(geneLookOf(undefined)).toBeUndefined();
    expect(geneLookOf({})).toBeUndefined();
    expect(geneLookOf({ brain: 'mind_wall' })).toEqual({ eyes: true, veins: false });
    expect(geneLookOf({ eyes: 'far_eye', legs: 'spring_legs' })).toEqual({ eyes: true, veins: true });
    expect(recordMarks(undefined)).toBeUndefined();
    expect(recordMarks({ mech: { suit: 0, picks: [], weaponTier: 'laser' } })).toBeUndefined();
    expect(recordMarks({ mech: { suit: 2, picks: [], weaponTier: 'laser' } })).toEqual({ mech: 2 });
    expect(recordMarks({ psi: { gifted: false, tests: 1, level: 0, xp: 0, picks: [] } })).toBeUndefined();
    expect(recordMarks({ genes: { heart: 'second_heart' }, psi: { gifted: true, tests: 1, level: 1, xp: 0, picks: [] } })).toEqual({ psi: true, gene: { eyes: false, veins: true } });
  });

  it('겔 통 세 상태는 서로 다른 그림이고 강화 연구실 두 곳은 연구동·공작동과 다르다', () => {
    const rec = (draw: (ctx: CanvasRenderingContext2D) => void): string => {
      const calls: string[] = [];
      const ctx = { fillStyle: '', globalAlpha: 1, fillRect(...a: number[]) { calls.push(`${this.fillStyle}|${a.join()}`); }, fillText() {} };
      draw(ctx as unknown as CanvasRenderingContext2D);
      return calls.join('\n');
    };
    const can = (state: GelCanView['state'], take = 0): string => rec((c) => drawGelCan(c, { x: 0, y: 0, state, hurry: false, take }, 1));
    expect(new Set([can('ready'), can('taking', 0.2), can('taking', 0.8), can('broken')]).size).toBe(4);
    const activity = { research: true, engineering: true, enhancing: ['gene', 'mech'] as const };
    const room = (id: FacilityId, a: BaseActivity = activity): string => rec((c) => drawFacilityInterior(new Pen(c, 0, 0), id, { t: 1, seed: 2, activity: a, thermal: false }));
    expect(new Set([room('lab'), room('workshop'), room('gene-lab'), room('mech-lab')]).size).toBe(4);
    expect(room('gene-lab')).not.toBe(room('gene-lab', {}));
    expect(roomBusy('gene-lab', { research: true })).toBe(false);
    expect(roomBusy('mech-lab', activity)).toBe(true);
  });

  it('슈트와 기관포 품목 그림이 모두 있고 서로 다르다', () => {
    const ids = Object.keys(ENHANCED_MODELS);
    const px = ids.map((id) => renderItem(id, 40, 40)!.data);
    for (let i = 0; i < px.length; i++) for (let j = 0; j < i; j++) expect(changed(px[i], px[j]), `${ids[i]} ${ids[j]}`).toBeGreaterThan(30);
  });
});

describe('장비 창·강화 창의 큰 대원 그림', () => {
  const base = { id: 'r1', classId: 'heavy', loadout: { weaponTier: 'conventional', gun: 'hmg', armor: 'armor_basic', items: [] } } as unknown as SoldierRecord;
  const mech = (suit: 0 | 1 | 2 | 3, picks: string[] = []): SoldierRecord => ({ ...base, enhance: { mech: { suit, picks, weaponTier: 'laser' } } });

  it('기갑병은 슈트 단계, 기관포 단계, 고른 장비로 그린다', () => {
    const look = figureMech(mech(2, ['mech_flamer', 'mech_repair_mist']));
    expect(look).toMatchObject({ stage: 2, classId: 'heavy', tier: 'laser', gear: { arm: 'flamer', shoulder: 'mist', back: null } });
    expect(new Set([base, mech(1), mech(2), mech(3)].map(figureKey)).size).toBe(4);
  });

  it('슈트를 잃은 기갑병과 보통 대원은 대원 모습 그대로다', () => {
    expect(figureMech(base)).toBeNull();
    expect(figureMech(mech(0))).toBeNull();
    expect(figureKey(mech(0))).toBe(figureKey(base));
  });

  it('유전자와 감응 표시가 생기면 그림을 다시 그린다', () => {
    const gene = { ...base, enhance: { genes: { heart: 'x' } } } as unknown as SoldierRecord;
    const psi = { ...base, enhance: { psi: { gifted: true, tests: 1, level: 1, xp: 0, picks: [] } } } as unknown as SoldierRecord;
    expect(new Set([base, gene, psi].map(figureKey)).size).toBe(3);
  });
});

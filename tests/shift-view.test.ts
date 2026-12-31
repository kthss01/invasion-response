// 뱀서 전환 화면 (결정 79): 전술 그림이 단계마다 다른지, 조각 크기, 무리 가독성 상한, 그리기가 런을 바꾸지 않는지
import { afterEach, describe, expect, it } from 'vitest';
import { TACTIC_IDS, TACTIC_MAX_RANK } from '../src/content/survivorShift';
import { CombatFx } from '../src/presentation/fx/combatFx';
import { fxLimits } from '../src/presentation/fx/settings';
import { CROWD_FROM, CROWD_FULL, crowdLevel, fullKills, hideSmallNumbers, maxStunMarks, setCrowd } from '../src/presentation/shift/crowd';
import { shardPixels, shardSize } from '../src/presentation/shift/shardView';
import { ShiftFx } from '../src/presentation/shift/shiftFx';
import { TACTIC_ART } from '../src/presentation/shift/tacticArt';
import { drawTacticScene, SCENE_H, SCENE_LOOP, SCENE_W } from '../src/presentation/shift/tacticScenes';
import type { GameEvent } from '../src/simulation/state';

/** 그린 사각형을 문자열로 모은다. 화면 밖으로 나간 칸은 따로 센다 */
function record(id: keyof typeof TACTIC_ART, level: number, time: number): string {
  let out = '';
  const pen = {
    fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      for (const v of [x, y, w, h]) expect(Number.isFinite(v)).toBe(true);
      out += `${this.fillStyle}:${x},${y},${w},${h};`;
    },
  };
  drawTacticScene(pen, TACTIC_ART[id].scene, level, time);
  return out;
}

afterEach(() => setCrowd(0));

describe('전술 그림', () => {
  it('모든 전술이 단계마다 그림이 다르고, 한 바퀴 돌면 처음으로 돌아온다', () => {
    expect(SCENE_W * 2).toBeLessThan(234); // 카드 폭(shift.css) 안에 2배로 들어간다
    expect(SCENE_H).toBeGreaterThan(0);
    for (const id of TACTIC_IDS) {
      const seen = new Set<string>();
      for (let rank = 1; rank <= TACTIC_MAX_RANK; rank++) {
        let all = '';
        for (let t = 0; t < SCENE_LOOP; t += 0.25) all += record(id, rank, t);
        seen.add(all);
        expect(record(id, rank, 0.5 + SCENE_LOOP)).toBe(record(id, rank, 0.5));
      }
      expect(seen.size, id).toBe(TACTIC_MAX_RANK);
    }
  });
});

describe('경험치 조각', () => {
  it('담긴 경험치가 많을수록 크다', () => {
    expect([1, 2, 3, 7, 8, 40].map(shardSize)).toEqual([0, 0, 1, 1, 2, 2]);
    const area = (s: 0 | 1 | 2) => shardPixels(s, 0).flat().filter(Boolean).length;
    expect(area(0)).toBeLessThan(area(1));
    expect(area(1)).toBeLessThan(area(2));
  });

  it('어느 크기·동작도 그림 칸 밖으로 잘리지 않는다', () => {
    for (const s of [0, 1, 2] as const) {
      for (let f = 0; f < 4; f++) {
        const g = shardPixels(s, f);
        const edge = [...g[0], ...g[g.length - 1], ...g.map((r) => r[0]), ...g.map((r) => r[r.length - 1])];
        expect(edge.every((c) => c === null)).toBe(true);
      }
    }
  });
});

describe('무리 가독성', () => {
  it('평소(0)에는 상한과 처치 효과를 하나도 줄이지 않는다', () => {
    setCrowd(0);
    const base = { ...fxLimits() };
    expect([fullKills(), maxStunMarks(), hideSmallNumbers()]).toEqual([Infinity, Infinity, false]);
    setCrowd(1);
    const full = { ...fxLimits() };
    for (const k of ['particles', 'texts', 'decals', 'smoke', 'density', 'flash'] as const) {
      expect(full[k], k).toBeLessThan(base[k]);
      expect(full[k], k).toBeGreaterThan(0);
    }
    expect(fullKills()).toBeGreaterThan(0);
    expect(hideSmallNumbers()).toBe(true);
    setCrowd(0);
    expect(fxLimits()).toEqual(base);
  });

  it('적 수에 따라 끊기지 않고 오른다', () => {
    expect([0, CROWD_FROM, CROWD_FULL, 600].map(crowdLevel)).toEqual([0, 0, 1, 1]);
    expect(crowdLevel((CROWD_FROM + CROWD_FULL) / 2)).toBeCloseTo(0.5);
  });

  it('런을 정리하면 줄이기가 남지 않는다', () => {
    setCrowd(1);
    new CombatFx().reset();
    expect(fullKills()).toBe(Infinity);
  });
});

describe('전장 효과', () => {
  it('한꺼번에 많이 터지고 주워도 동시 연출 수가 상한을 넘지 않고, 시간이 지나면 비워진다', () => {
    const combat = new CombatFx();
    const fx = new ShiftFx(combat.kit, combat.callouts);
    const ev: GameEvent[] = [{ type: 'squadLevelUp', level: 3, x: 0, y: 0 }, { type: 'tacticCombo', id: 'saturation', x: 0, y: 0 }];
    for (let i = 0; i < 200; i++) {
      ev.push(
        { type: 'tacticBlast', x: i, y: 0, radius: 90, src: i % 2 ? 'shell' : 'bomb' },
        { type: 'tacticBlast', x: i, y: 0, radius: 40, src: i % 2 ? 'droneShell' : 'chain' },
        { type: 'tacticBeam', x: 0, y: 0, x2: i, y2: 90, width: i % 2 ? 5 : 14, tx: i, ty: 40 },
        { type: 'tacticFan', x: 0, y: 0, angle: i, half: i % 2 ? 0.42 : Math.PI, length: 290 },
        { type: 'tacticStrafe', x: 0, y: 0, dirX: 1, dirY: 0, length: 980, width: 38, delay: 0.35, sec: 0.65 },
        { type: 'droneShot', x: 0, y: 0, x2: i, y2: 40, drone: i % 3 },
        { type: 'pulse', x: 0, y: 0, radius: 130 },
        { type: 'shardPicked', x: i, y: 0, value: 1, index: 0 },
      );
    }
    fx.handle(ev);
    const c = fx.counts();
    expect(c).toMatchObject({ level: 1, combo: 1, blasts: 36 });
    for (const [key, max] of [['pops', 24], ['waves', 8], ['beams', 12], ['fans', 6], ['strafes', 8], ['tracers', 12], ['motes', 60]] as const) {
      expect(c[key], key).toBeGreaterThan(0);
      expect(c[key], key).toBeLessThanOrEqual(max);
    }
    expect(combat.kit.counts().decals).toBeLessThanOrEqual(fxLimits().decals);
    for (let i = 0; i < 120; i++) fx.update(1 / 60);
    // 분대 스킬과 지휘 명령의 연출 수가 더해졌다 (18 문서): 전술 쪽 값은 그대로다
    expect(fx.counts()).toMatchObject({ level: 0, combo: 0, blasts: 0, pops: 0, waves: 0, motes: 0, beams: 0, fans: 0, strafes: 0, tracers: 0 });
    expect(Object.values(fx.counts()).every((n) => n === 0)).toBe(true);
  });

  it('맵의 물건: 줍고 여는 연출이 상한 안에서 뜨고, 시간이 지나면 비워진다', () => {
    const combat = new CombatFx();
    const fx = new ShiftFx(combat.kit, combat.callouts);
    const ev: GameEvent[] = [];
    for (let i = 0; i < 30; i++) {
      ev.push(
        { type: 'propBroken', x: i, y: 0, look: i % 2 ? 0 : 1 },
        { type: 'supplyPicked', kind: (['beacon', 'medkit', 'ammo', 'radio'] as const)[i % 4], x: i, y: 0, index: 0 },
        { type: 'airdropCalled', x: i, y: 0, indoor: i % 2 === 0 },
        { type: 'airdropLanded', x: i, y: 0 },
        { type: 'supplyOpened', x: i, y: 0, gains: [{ id: 'barrage', rank: 1 }, { id: 'pierce', rank: 2 }, { id: 'barrage', rank: 2 }] },
      );
    }
    fx.handle(ev);
    const c = fx.counts();
    for (const [key, max] of [['supplyNotes', 10], ['supplyPings', 10], ['supplyBursts', 3], ['supplyLeaves', 3]] as const) {
      expect(c[key], key).toBeGreaterThan(0);
      expect(c[key], key).toBeLessThanOrEqual(max);
    }
    for (let i = 0; i < 240; i++) fx.update(1 / 60);
    expect(Object.values(fx.counts()).every((n) => n === 0)).toBe(true);
  });

  it('분대 스킬의 폭발은 전술 폭발과 겹쳐 그리지 않고, 이름표가 하나 뜬다', () => {
    const combat = new CombatFx();
    const fx = new ShiftFx(combat.kit, combat.callouts);
    const ev: GameEvent[] = [{ type: 'squadSkill', id: 'battery', rank: 2, x: 0, y: 0, tx: 300, ty: 0, radius: 0, called: true }];
    for (let i = 0; i < 80; i++) ev.push({ type: 'squadBlast', x: i, y: 0, radius: 70, src: i % 2 ? 'shell' : 'mine' }, { type: 'squadGun', from: i % 2 ? 'heli' : 'post', x: 0, y: 0, tx: i, ty: 40 });
    fx.handle(ev);
    const c = fx.counts();
    expect(c.blasts).toBe(0);
    expect(c.squadCast).toBe(1);
    expect(c.squadBlasts).toBe(24);
    expect(c.squadTracers).toBe(36);
    expect(c.squadScars).toBe(44);
    // 이름표는 분대 표식·무전 대사와 함께 squadSkillFx 가 그린다. 이름표 줄에 자리를 맡으면 글 없는 네모가 그 위에 겹쳐 뜨므로 넣지 않는다
    expect(c.squadBanner).toBe(1);
    expect(combat.callouts.items).toEqual([]);
    for (let i = 0; i < 120; i++) fx.update(1 / 60);
    // 폭발과 이름표는 2초 안에 걷히고, 구덩이는 더 남았다가 사라진다
    expect(fx.counts()).toMatchObject({ squadCast: 0, squadBanner: 0, squadBlasts: 0, squadTracers: 0 });
    for (let i = 0; i < 600; i++) fx.update(1 / 60);
    expect(Object.values(fx.counts()).every((n) => n === 0)).toBe(true);
  });

  it('지휘 명령이 나가면 장교의 이름표가 뜨고, 연출은 시간이 지나면 비워진다', () => {
    const combat = new CombatFx();
    const fx = new ShiftFx(combat.kit, combat.callouts);
    fx.handle([{ type: 'commandOrder', id: 'order_charge', index: 1, senior: true, x: 0, y: 0, tx: 0, ty: 0 }, { type: 'orderHeld', index: 0, x: 0, y: 0 }, { type: 'commandHandover', from: 1, to: -1, back: false, x: 0, y: 0 }]);
    expect(fx.counts()).toMatchObject({ orderCall: 1, orderPops: 2 });
    expect(combat.callouts.items[0]).toMatchObject({ text: '돌격 앞으로', index: 1, rank: 3 });
    for (let i = 0; i < 120; i++) fx.update(1 / 60);
    expect(Object.values(fx.counts()).every((n) => n === 0)).toBe(true);
  });
});

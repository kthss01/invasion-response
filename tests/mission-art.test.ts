// 임무 물체 그림: 셀 안에 들어가는지, 상태마다 모양이 다른지, 부술 것과 지킬 것이 색 없이도 갈리는지
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { GENERAL_OPERATIONS } from '../src/content/operations';
import { bakeBeam, bakeIcon, bakeShield, type IconId } from '../src/presentation/missionArt/marks';
import { bakeModel, MODELS, type ModelId } from '../src/presentation/missionArt/models';
import { quarterOf } from '../src/presentation/missionArt/view';
import { bakeBreach, bakeDoor, DOOR_STEPS, type BreachLook, type DoorSpec } from '../src/presentation/missionArt/wallParts';
import { DEVICE_RADIUS } from '../src/simulation/defend';

const ids = Object.keys(MODELS) as ModelId[];

/** 불투명 픽셀을 셀 가운데 기준 좌표 집합으로 (그림자 제외) */
function shape(id: ModelId, quarter = 0): Set<number> {
  const n = MODELS[id].cell;
  const px = bakeModel(id, 0, quarter);
  const s = new Set<number>();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (px[(y * n + x) * 4 + 3] === 255) s.add((y - n / 2 + 64) * 256 + (x - n / 2 + 64));
  return s;
}
function overlap(a: Set<number>, b: Set<number>): number {
  let both = 0;
  for (const p of a) if (b.has(p)) both += 1;
  return both / (a.size + b.size - both);
}
const width = (s: Set<number>): number => {
  const xs = [...s].map((p) => p % 256);
  return Math.max(...xs) - Math.min(...xs) + 1;
};

describe('임무 물체 그림', () => {
  it('같은 입력은 같은 픽셀이고, 어느 방향·동작도 셀 가장자리에서 잘리지 않는다', () => {
    expect(bakeModel('truck0', 1, 2)).toEqual(bakeModel('truck0', 1, 2));
    const cut: string[] = [];
    for (const id of ids) {
      const n = MODELS[id].cell;
      for (let q = 0; q < 4; q++) {
        for (let f = 0; f < MODELS[id].frames; f++) {
          const px = bakeModel(id, f, q);
          for (let i = 0; i < n; i++) if ([i, (n - 1) * n + i, i * n, i * n + n - 1].some((o) => px[o * 4 + 3] > 0)) cut.push(`${id}:${f}/${q}`);
        }
      }
    }
    expect([...new Set(cut)]).toEqual([]);
  }, 30_000);

  it('켜짐·꺼짐·파괴와 닫힘·열림은 색을 빼도 모양이 다르다', () => {
    const groups: ModelId[][] = [['nodeOn', 'nodeOff', 'nodeDestroyed'], ['coreShielded', 'coreOpen0', 'coreOff', 'coreDestroyed'], ['block', 'blockHalf', 'blockCleared']];
    for (const g of groups) {
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) expect(overlap(shape(g[i], 1), shape(g[j], 1)), `${g[i]}~${g[j]}`).toBeLessThan(0.8);
    }
  });

  it('부술 것·지킬 것·치울 것은 색을 빼도 모양이 다르고, 표지 모양도 서로 다르다', () => {
    for (const q of [0, 1]) {
      const three = [shape('nodeOn', 1), shape('truck0', q), shape('block', q), shape('coreOpen0')];
      for (let i = 0; i < three.length; i++) for (let j = i + 1; j < three.length; j++) expect(overlap(three[i], three[j]), `${i}~${j}@${q}`).toBeLessThan(0.6);
    }
    const icons = (['target', 'guard', 'clear', 'halt'] as IconId[]).map((id) => bakeIcon(id).px.filter((_, i) => i % 4 === 3).join());
    expect(new Set(icons).size).toBe(4);
  });

  it('차량 그림은 판정 지름과 비슷한 크기이고, 손상 단계마다 겉모습이 변한다', () => {
    const def = GENERAL_OPERATIONS.escort!.objective;
    if (def.kind !== 'escort') throw new Error('호송 정의가 없다');
    // 1px = 2 월드 단위 → 판정 지름(px) = 반지름(월드 단위)
    for (const id of ['truck0', 'truck1', 'truck2', 'truckHalt0', 'truckWreck'] as const) {
      expect(width(shape(id)), id).toBeGreaterThan(def.radius * 0.9);
      expect(width(shape(id)), id).toBeLessThan(def.radius * 1.35);
    }
    expect(width(shape('spireWreck'))).toBeLessThan(BALANCE.structure.radius * 2);
    expect(bakeModel('truck0', 0, 0)).not.toEqual(bakeModel('truck1', 0, 0));
    expect(bakeModel('truck1', 0, 0)).not.toEqual(bakeModel('truck2', 0, 0));
    expect(bakeModel('truck0', 0, 0)).not.toEqual(bakeModel('truckHalt0', 0, 0));
  });

  it('보호막과 전조등 빛은 안의 물체를 가리지 않을 만큼 옅다', () => {
    const shield = bakeShield(29, 27, 0);
    const mid = (shield.size / 2) * shield.size + shield.size / 2;
    expect(shield.px[mid * 4 + 3]).toBeLessThan(80);
    for (let q = 0; q < 4; q++) expect(Math.max(...bakeBeam(q).px.filter((_, i) => i % 4 === 3))).toBeLessThan(60);
  });

  it('돌입 제어반: 켜짐·끄는 중·꺼짐이 다르고, 확산 저지의 전원 장치와도 다르다', () => {
    const looks = (['raidConsole0', 'raidConsole1', 'raidConsole2', 'raidConsoleOff'] as const).map((id) => shape(id, 1));
    for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) expect(overlap(looks[i], looks[j]), `${i}~${j}`).toBeLessThan(0.85);
    expect(overlap(looks[0], shape('nodeOn', 1))).toBeLessThan(0.6);
    expect(overlap(looks[3], shape('nodeOff', 1))).toBeLessThan(0.7);
  });

  it('기지 장치: 멀쩡함·손상·파괴의 모양이 다르고, 판정 지름과 비슷한 크기다', () => {
    for (const id of ['deviceHangar', 'deviceCommand', 'deviceLab', 'deviceShop', 'devicePower', 'deviceComms'] as const) {
      const whole = shape(id, 1);
      const lost = shape(id === 'deviceCommand' ? 'deviceCommandLost' : 'deviceLost', 1);
      expect(overlap(whole, shape(`${id}Hurt`, 1)), id).toBeLessThan(0.97);
      expect(overlap(whole, lost), id).toBeLessThan(0.7);
      expect(width(whole), id).toBeGreaterThan(DEVICE_RADIUS * 0.9);
      expect(width(whole), id).toBeLessThan(DEVICE_RADIUS * 1.35);
      expect(overlap(whole, shape('raidConsole0', 1)), id).toBeLessThan(0.75);
    }
  });

  it('문: 닫히면 자리를 빈틈없이 막아 보이고, 열릴수록 비며, 다 열리면 가운데가 트인다', () => {
    const solid = (d: { px: Uint8ClampedArray }): number => d.px.filter((v, i) => i % 4 === 3 && v === 255).length;
    for (const skin of ['ship', 'base'] as const) {
      for (const [w, h] of [[40, 120], [20, 100], [120, 40]]) {
        const door = (step: DoorSpec['step'], locked = true) => bakeDoor({ skin, w, h, locked, step, blink: 1 });
        const area = w * h;
        const filled = Array.from({ length: DOOR_STEPS + 1 }, (_, i) => solid(door(i)) / area);
        expect(filled[0], `${skin} ${w}×${h}`).toBeGreaterThan(0.99);
        for (let i = 1; i <= DOOR_STEPS; i++) expect(filled[i]).toBeLessThanOrEqual(filled[i - 1]);
        expect(filled[DOOR_STEPS]).toBeLessThan(0.12);
        expect(solid(door('broken')) / area).toBeLessThan(0.45);
        expect(door(0).px).not.toEqual(door(0, false).px); // 잠긴 격문은 죔쇠로 구분된다
      }
    }
  });

  it('침입 지점: 예고 단계·뚫림·메워짐이 다르고, 네 방향 모두 셀 안에 들어간다', () => {
    const looks: BreachLook[] = ['warn0', 'warn1', 'warn2', 'open', 'done'];
    for (let q = 0; q < 4; q++) {
      const plates = looks.map((l) => bakeBreach(l, q, 0));
      expect(new Set(plates.map((p) => p.px.join())).size).toBe(looks.length);
      for (const { px, w } of plates) for (let i = 0; i < w; i++) expect(px[i * 4 + 3] + px[(i * w + w - 1) * 4 + 3] + px[((w - 1) * w + i) * 4 + 3] + px[i * w * 4 + 3]).toBe(0);
    }
  });

  it('방향 벡터를 네 방향으로 바꾼다', () => {
    expect([quarterOf(1, 0), quarterOf(0, 1), quarterOf(-1, 0), quarterOf(0, -1)]).toEqual([0, 1, 2, 3]);
  });
});

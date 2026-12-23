// 최상위 정신 계통과 둥지 통제체(보스). 인간형이 아니라 떠 있는 결정·고리·빛 실로 그린다(03 적 설계 2.11).
import { CRIMSON, PLATE, PSI, SKIN, SUIT, TAU, VINE, band, gait, isMove, type Draw, type Pose } from './body';
import { mat, type Material, type Rig } from './raster';
import { rings } from './vanguard';

const PEARL = mat('#7a6f5c', '#b8ab90', '#f0e6d0', '#fffaf0');
const VOID = mat('#0c0a11', '#15121c', '#2a2433', '#4a4258');

const cast = (p: Pose): number => (p.name === 'wind' ? 0.5 + p.k * 0.5 : p.name === 'strike' ? 1 : 0);
const sink = (p: Pose, hover: number): number => (p.name === 'die' ? hover * (1 - p.k) : hover + (isMove(p) ? Math.sin(gait(p)) * 0.9 : 0));

/** 둥지 통제체(챕터 6 보스): 거대한 넓은 머리, 바닥으로 늘어진 덩굴, 도는 고리. 단계마다 고리가 부서지고 덩굴이 몸을 삼킨다 */
export const nestController: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const a = gait(p);
  const c = cast(p);
  g.at([p.name === 'hurt' ? -1.5 : 0, 0, sink(p, 6)], { pitch: p.name === 'hurt' ? -0.12 : 0, roll: p.name === 'die' ? p.k * 0.6 : 0 }, () => {
    // 덩굴 다리
    for (let i = 0; i < 6; i++) {
      const b = (i / 6) * TAU + 0.3;
      const w = Math.sin(a + i * 1.7) * 1.4;
      g.part().joint([Math.cos(b) * 3, Math.sin(b) * 3, 10], [Math.cos(b) * (7 + stage), Math.sin(b) * (7 + stage), 4 + w], [Math.cos(b) * (8.5 + stage) + w, Math.sin(b) * (8.5 + stage), -4], [1.9, 1.5 + stage * 0.3, 0.9], VINE);
    }
    g.part().ball([0, 0, 13], [5.0, 6.0, 7.6], stage > 1 ? VINE : PLATE);
    g.ball([4.4, 0, 14.5], 2.0 + stage * 0.5 + c * 0.8, stage > 1 ? CRIMSON : PSI);
    for (const s of [-1, 1]) {
      const h = c ? 25 : 14;
      g.part().joint([0.4, s * 6, 18.5], [2.4, s * 11, c ? 20 : 14], [7, s * (c ? 13 : 8), h], [2.0, 1.6, 1.4], SKIN);
      if (c) g.ball([7.6, s * 13, h + 2.4], 1.6 + c, PSI);
      if (stage > 0) g.part().limb([-1, s * 5, 18], 1.6, [-4, s * 11, 25], 0.8, VINE);
    }
    // 머리: 몸보다 훨씬 넓은 투구, 감각 띠 세 줄
    g.part().ball([1.4, 0, 24], [6.6, 11, 5.6], SKIN);
    g.ball([-4.6, 0, 26], [6.2, 7, 4.6], SKIN);
    g.ball([0.6, 0, 20.6], [4.2, 5, 3], SUIT);
    band(g, 7.9, 8.2, 24.2, 1.35, stage > 1 ? CRIMSON : PSI, 2.6);
    band(g, 6.6, 6.0, 27.4, 0.9, PSI, 2.0);
    // 머리를 뚫고 자란 덩굴: 단계만큼 늘어난다
    for (let i = 0; i < 2 + stage * 2; i++) {
      const s = i % 2 ? 1 : -1;
      g.part().limb([-3 - (i >> 1) * 1.6, s * (3 + (i >> 1) * 1.8), 28], 1.5, [-7 - (i >> 1) * 2, s * (6 + (i >> 1) * 3), 35 - (i >> 1) * 2], 0.7, VINE);
    }
    rings(g, 14, [17, 14.5, 12].slice(stage), a, c ? 0.6 : 0.22, stage > 1 ? CRIMSON : PSI, 0.85);
  });
};

/** 길쭉한 육각 결정 (위아래가 뾰족하다) */
function crystal(g: Rig, z: number, w: number, h: number, m: Material, core: Material | null): void {
  g.part();
  for (let i = 0; i <= 8; i++) {
    const k = i / 4 - 1;
    const r = w * (1 - Math.abs(k) ** 1.6 * 0.82);
    g.at([0, 0, z + k * h], { yaw: 0.3 }, () => {
      for (const y of [0, TAU / 6, TAU / 3]) g.at([0, 0, 0], { yaw: y }, () => g.box([0, 0, 0], [r, r * 0.56, h / 7], m));
    });
  }
  if (core) g.part().ball([w * 0.86, 0, z], [w * 0.4, w * 0.42, h * 0.44], core);
}

/** 주재체: 떠 있는 결정 기둥, 둘레를 도는 작은 결정 셋, 뒤로 흐르는 빛 실. 단계마다 기둥이 갈라져 속이 드러난다 */
export const overseer: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const a = gait(p);
  const c = cast(p);
  g.at([p.name === 'hurt' ? -1.4 : 0, 0, sink(p, 5)], { roll: p.name === 'die' ? p.k * 1.1 : 0, pitch: p.name === 'hurt' ? -0.2 : c * -0.1, scale: 1.3 }, () => {
    for (let i = 0; i < 6; i++) {
      const s = i - 2.5;
      const w = Math.sin(a + i) * 1.4;
      g.part().joint([-2, s * 1.4, 14 + (i % 2) * 4], [-8, s * 2.6 + w, 12 + (i % 2) * 5], [-14, s * 3.4 - w, 8 + (i % 2) * 6], [0.6, 0.55, 0.5], PSI);
    }
    if (stage < 1) crystal(g, 15, 6.4, 13, PEARL, PSI);
    else {
      // 갈라진 두 쪽 사이로 핵이 타오른다
      const gap = 3.0 + stage * 1.7;
      for (const s of [-1, 1]) g.at([0, s * gap, s * 1.2], { roll: s * -0.12 * stage }, () => crystal(g, 15, 3.6, 12 - stage, PEARL, null));
      g.part().ball([0.6, 0, 15], [2.6, 1.8 + stage, 8 + stage], stage > 1 ? CRIMSON : PSI);
    }
    for (let i = 0; i < 3; i++) {
      const b = (i / 3) * TAU + a * (c ? 0 : 1 / 3);
      const rad = c ? 9 : 11.5;
      g.at([Math.cos(b) * rad, Math.sin(b) * rad, 15 + (c ? 7 : 0)], {}, () => crystal(g, 0, 1.9, 4, PEARL, c ? PSI : null));
    }
  });
};

/** 근원체(최종 보스): 검은 핵과 백금 고리. 단계마다 고리가 3 → 2 → 1 로 줄고 균열이 온몸으로 번진다 */
export const origin: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const a = gait(p);
  const c = cast(p);
  const z = 24;
  g.at([p.name === 'hurt' ? -1.6 : 0, 0, sink(p, 2)], { roll: p.name === 'die' ? p.k * 0.4 : 0 }, () => {
    const R = p.name === 'die' ? 13 * (1 - p.k * 0.45) : 13 + c;
    g.part().ball([0, 0, z], [R, R, R * 1.06], VOID);
    // 균열: 핵 겉을 따라 갈라지는 빛 줄
    const cracks = 4 + stage * 4;
    for (let i = 0; i < cracks; i++) {
      const b = (i / cracks) * TAU;
      const at = (h: number, y: number): [number, number, number] => [Math.cos(b + y) * Math.cos(h) * R, Math.sin(b + y) * Math.cos(h) * R, z + Math.sin(h) * R * 1.06];
      const m = stage > 1 && i % 3 === 0 ? CRIMSON : PSI;
      g.part().joint(at(1.1, 0), at(0.45, 0.22), at(i % 2 ? -0.5 : 0, -0.08), [0.7, 0.85, 0.6], m);
    }
    // 앞면의 눈: 준비할 때 크게 뜬다
    g.part().ball([R * 0.86, 0, z], [3, 4.4, 2.0 + c * 3 + stage], stage > 1 ? CRIMSON : PSI);
    // 기울기가 다른 고리
    const tilt = [0.25, -0.7, 1.05];
    for (let i = 0; i < 3 - stage; i++) {
      const rad = 21 - i * 2.4;
      g.part().at([0, 0, z], { yaw: (i % 2 ? -1 : 1) * a * 0.25, roll: tilt[i] + c * 0.2 }, () => {
        const n = Math.round(rad * 3.4);
        for (let j = 0; j < n; j++) {
          const b = (j / n) * TAU;
          if (Math.abs(Math.sin(b * 2)) < 0.1) continue;
          g.ball([Math.cos(b) * rad, Math.sin(b) * rad, 0], [1.1, 1.1, 1.5], PEARL);
        }
      });
    }
    // 부서진 고리 조각이 떠돈다
    for (let i = 0; i < stage * 4; i++) {
      const b = (i / (stage * 4)) * TAU + a * 0.25;
      g.part().limb([Math.cos(b) * 19, Math.sin(b) * 19, z - 8 + (i % 3) * 7], 1.4, [Math.cos(b + 0.2) * 20, Math.sin(b + 0.2) * 20, z - 6 + (i % 3) * 7], 0.8, PEARL);
    }
  });
};

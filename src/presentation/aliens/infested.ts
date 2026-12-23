// 감염 계통: 상아색 마디 몸과 붉은 관절. 유충·새끼 번식체·굳은 숙주(군중), 번식체·숙주, 번식 모체(보스).
// 표현 수위는 카툰이다(상처·피 없음). 직립한 집게발 곤충은 그리지 않는다(03 적 설계 2.11 금지 목록).
import { FLESH, IVORY, PSI, SPORE, TAU, VETERAN, gait, isMove, stance, topple, vines, type Draw, type Pose } from './body';
import { mat, type Rig, type Vec } from './raster';

const HOSTSKIN = mat('#3d4a35', '#5e6b52', '#8a9a78', '#b4c2a0');
const CLOTH = mat('#2a2521', '#4a423b', '#6b5f55', '#8d7f72');
const SAC = mat('#6a3a40', '#9a6a6c', '#c9a0a0', '#ecccc4');

/** 마디 다리 한 쌍: 몸 옆에서 위로 꺾였다가 바닥을 짚는다. high = 무릎 높이 */
function legPair(g: Rig, x: number, z: number, w: number, out: number, high: number, swing: number, r: number): void {
  for (const s of [-1, 1]) {
    const k = swing * s;
    g.part().joint([x, s * w, z], [x + k * 0.5, s * (w + out * 0.55), high], [x + k, s * (w + out), 0.4], [r, r * 0.9, r * 0.7], IVORY);
  }
}

/** 앞을 물려는 갈고리 두 개. open = 벌어진 정도 */
function hooks(g: Rig, at: Vec, len: number, r: number, open: number): void {
  for (const s of [-1, 1]) {
    const mid: Vec = [at[0] + len * 0.55, at[1] + s * len * (0.45 + open * 0.4), at[2] + len * 0.15];
    g.part().joint([at[0], at[1] + s * r, at[2]], mid, [at[0] + len, at[1] + s * len * (0.1 + open * 0.5), at[2] - len * 0.35], [r, r * 0.9, r * 0.6], FLESH, IVORY);
  }
}

const bite = (p: Pose): number => (p.name === 'wind' ? 0.6 + p.k * 0.4 : p.name === 'strike' ? 0 : 0.25);

/** 번식 유충: 통통한 마디 몸으로 꿈틀거리며 앞머리를 치켜든다 */
export const larva: Draw = (g, p, t) => {
  const a = gait(p);
  const rear = p.name === 'wind' ? 2.6 + p.k * 1.4 : p.name === 'strike' ? 0.4 : 1.2;
  topple(g, p, 6, () => {
    const n = 5;
    for (let i = n - 1; i >= 0; i--) {
      const wave = isMove(p) ? Math.sin(a - i * 1.25) : 0;
      const x = 4.6 - i * 2.7 + (isMove(p) ? Math.cos(a - i * 1.25) * 0.5 : 0);
      const r = [2.7, 3.2, 3.1, 2.5, 1.7][i];
      const z = r * 0.85 + Math.max(0, wave) * 1.1 + (i === 0 ? rear * 1.6 : i === 1 ? rear * 0.6 : 0);
      g.part().ball([x, wave * 0.5, z], [r * 0.82, r, r * 0.9], i % 2 ? SAC : IVORY);
      if (i > 0 && i < 4) legPair(g, x, z * 0.6, r * 0.7, 1.6, z * 0.8, wave, 0.65);
      if (t.elite && i > 0) g.part().limb([x, 0, z + r * 0.7], 0.8, [x - 1, 0, z + r * 1.7], 0.5, VETERAN);
      if (t.leader && (i === 1 || i === 2)) g.part().limb([x, -r * 0.8, z + r * 0.62], 0.75, [x, r * 0.8, z + r * 0.62], 0.75, PSI); // 무리장: 등을 가로지르는 띠 두 줄
    }
    const hx = 5.2;
    const hz = 2.7 * 0.85 + rear * 1.6;
    for (const s of [-1, 1]) g.part().ball([hx + 1.5, s * 1.2, hz + 0.7], 0.75, SPORE);
    hooks(g, [hx + 1.4, 0, hz - 0.6], 2.4, 0.65, bite(p));
    if (t.nest) vines(g, 4.5, 2.6, 1.8);
  });
};

/** 새끼 번식체: 무릎이 등보다 높은 긴 다리 세 쌍으로 내달리는 거미 같은 몸 */
export const broodling: Draw = (g, p, t) => {
  const a = gait(p);
  const up = p.name === 'wind' ? 0.45 : 0;
  topple(g, p, 5, () => {
    for (let i = 0; i < 3; i++) {
      const sw = isMove(p) ? Math.cos(a + i * 2.1) * 2.0 : 0;
      legPair(g, 1.8 - i * 2.2 + (i === 0 ? 1.2 : i === 2 ? -1 : 0), 3.6, 1.0, 5.0, 6.2 + (isMove(p) ? Math.max(0, Math.sin(a + i * 2.1)) * 1.2 : 0), sw, 0.7);
    }
    g.at([0, 0, 3.8], { pitch: -up }, () => {
      g.part().ball([-3.4, 0, 0.8], [2.8, 2.2, 2.0], IVORY);
      g.ball([-3.8, 0, 2.2], [1.4, 1.1, 0.9], FLESH);
      g.part().ball([0.2, 0, 0], [1.9, 1.6, 1.5], FLESH);
      g.part().ball([2.8, 0, 0.4], [2.0, 1.9, 1.6], IVORY);
      for (const s of [-1, 1]) g.ball([4.2, s * 0.9, 1.0], 0.7, SPORE);
      hooks(g, [4.0, 0, -0.2], 3.4, 0.7, bite(p));
      if (t.elite) for (const s of [-1, 1]) g.part().limb([-2.4, s * 1.4, 2.2], 0.8, [-5.0, s * 3.4, 5.6], 0.5, VETERAN);
      if (t.nest) vines(g, 1.6, 2, 1.6);
    });
  });
};

/** 비틀거리는 사람 몸. lumps 가 1 이면 등 전체가 혹으로 굳은 큰 몸, 0 이면 혹 세 개. hot = 혹이 붉게 달아오름 */
function shambler(g: Rig, p: Pose, big: boolean, hot: boolean, nest: boolean, elite: boolean): void {
  const a = gait(p);
  const s0 = big ? 1.28 : 1;
  const sway = isMove(p) ? Math.cos(a) * 0.14 : 0;
  stance(g, p, 0, () =>
    g.at([0, 0, 0], { scale: s0 }, () => {
      // 한 발을 끈다
      for (const s of [-1, 1]) {
        const f = a + (s > 0 ? Math.PI : 0);
        const x = isMove(p) ? Math.cos(f) * (s > 0 ? 2.2 : 1.2) : s;
        const z = isMove(p) ? Math.max(0, Math.sin(f)) * (s > 0 ? 1.6 : 0.2) : 0;
        g.part().joint([0, s * 1.6, 6.4], [0.8 + x * 0.4, s * 1.9, 3.6], [x, s * 2.0, z + 0.9], [1.4, 1.2, 1.0], CLOTH);
      }
      g.at([0, 0, 6], { roll: sway, pitch: 0.42 }, () => {
        g.part().ball([0, 0, 3.2], [2.3, 3.2, 3.6], CLOTH);
        // 오른팔은 굳어 부풀고 왼팔은 늘어진다
        const lift = p.name === 'wind' ? 5 + p.k * 2 : p.name === 'strike' ? 1 : 0;
        const reach = p.name === 'strike' ? 5 : 2;
        g.part().joint([0.6, 3.2, 5], [2.2, 4.8, 2.6 + lift * 0.6], [1.4 + reach, 4.2, -0.6 + lift * 1.5], [1.3, 1.5, 2.1], IVORY);
        g.part().joint([0.6, -3.2, 5], [2.0, -4.0, 2.2], [2.6 + reach * 0.5, -3.4, -0.8 + lift], [1.1, 0.9, 0.9], CLOTH, HOSTSKIN);
        g.part().ball([2.2, -0.4, 7.4], [2.1, 2.1, 2.2], HOSTSKIN);
        for (const s of [-1, 1]) g.ball([4.0, s * 0.9 - 0.4, 7.4], 0.6, SPORE);
        const m = hot ? SPORE : IVORY;
        const lumps: Vec[] = big ? [[-2.2, 0, 5.6], [-1.6, -2.4, 4.2], [-1.6, 2.6, 4.4], [-2.4, -1.2, 2.4], [-2.4, 1.6, 2.2], [-0.4, 2.2, 7.0], [-0.8, -1.8, 7.0]] : [[-1.8, 0, 5.8], [-1.6, -1.8, 3.6], [-1.6, 1.8, 4.0]];
        lumps.forEach((v, i) => {
          const r = (big ? 2.2 : 1.7) - (i % 3) * 0.3 + (hot ? 0.6 : 0);
          g.part().ball(v, r, elite && i === 0 ? VETERAN : m);
          if (!hot && i % 2 === 0) g.ball([v[0] - r * 0.7, v[1], v[2] + r * 0.4], r * 0.45, FLESH);
        });
        if (nest) vines(g, 6, 3, 2.4);
      });
    }),
  );
}

/** 굳은 숙주(군중 대형): 혹이 등을 산처럼 덮고 한쪽 팔이 덩어리로 굳었다 */
export const hardened: Draw = (g, p, t) => shambler(g, p, true, false, !!t.nest, !!t.elite);
/** 숙주: 혹 세 개. stage 1 = 부화 직전 붉게 달아오름 */
export const host: Draw = (g, p, t) => shambler(g, p, false, (t.stage ?? 0) > 0, !!t.nest, !!t.elite);

/** 번식체: 뒤로 마디 꼬리를 끌며 앞몸을 세운 지네형. 큰 갈고리 두 개가 머리 앞으로 굽는다 */
export const infector: Draw = (g, p, t) => {
  const a = gait(p);
  topple(g, p, 7, () => {
    for (let i = 4; i >= 0; i--) {
      const wave = isMove(p) ? Math.sin(a - i * 1.3) : 0;
      const x = -0.6 - i * 2.4;
      const r = 2.5 - i * 0.32;
      g.part().ball([x, wave * 1.5, r * 0.9 + 0.8], [r * 0.85, r, r * 0.85], i % 2 ? FLESH : IVORY);
      legPair(g, x, 2.2, r * 0.7, 3.0, 3.6, isMove(p) ? Math.cos(a - i * 1.3) * 1.3 : 0, 0.6);
    }
    const rear = p.name === 'strike' ? 0.8 : p.name === 'wind' ? -0.15 : 0.25;
    g.at([0.6, 0, 2.4], { pitch: rear }, () => {
      g.part().limb([0, 0, 0], 2.5, [0.6, 0, 5.4], 2.0, IVORY);
      g.ball([1.8, 0, 3.2], [1.2, 1.5, 2.2], FLESH);
      g.part().ball([1.4, 0, 8], [2.6, 2.2, 2.0], IVORY);
      for (const s of [-1, 1]) g.ball([3.4, s * 1.1, 8.4], 0.75, SPORE);
      hooks(g, [2.6, 0, 6.4], 6, 1.0, bite(p));
      if (t.elite) for (const s of [-1, 1]) g.part().limb([-1.4, s * 1.2, 7], 0.9, [-4, s * 3.2, 11], 0.5, VETERAN);
    });
  });
};

/** 번식 모체(챕터 4 보스): 바닥에 박힌 다리 여덟과 거대한 알주머니. 단계가 오르면 주머니가 갈라지고 붉은 알이 드러난다 */
export const broodMother: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const a = gait(p);
  const squeeze = p.name === 'wind' ? 0.12 + p.k * 0.1 : p.name === 'strike' ? -0.14 : isMove(p) ? Math.sin(a) * 0.04 : 0;
  g.at([0, 0, p.name === 'die' ? -p.k * 5 : 0], { roll: p.name === 'die' ? p.k * 0.3 : 0 }, () => {
    for (let i = 0; i < 4; i++) {
      const x = 9 - i * 6.4;
      legPair(g, x * 0.7, 9, 8, 11, 17 - Math.abs(i - 1.5) * 2, x * 0.35 + (isMove(p) ? Math.sin(a + i) * 0.7 : 0), 1.7);
    }
    const w = 1 + squeeze;
    g.part().ball([-4, 0, 14], [14 * w, 13 * w, 13 * (1 - squeeze)], SAC);
    // 겉껍질 마디판: 단계마다 벗겨진다
    const plates = [4, 2, 0][stage];
    for (let i = 0; i < plates; i++) g.part().ball([-13 + i * 5.4, 0, 21 + Math.sin(i + 0.6) * 4], [4.4, 10 - Math.abs(i - 1.5) * 1.6, 3.4], IVORY);
    // 껍질이 벗겨진 자리: 갈라진 틈으로 붉은 빛이 샌다
    if (stage > 0) {
      for (const s of [-1, 0, 1]) g.part().joint([-2, s * 3, 27.4], [4, s * (6 + stage), 24], [7.6, s * (7 + stage), 17], [0.9 + stage * 0.35, 1.0 + stage * 0.45, 0.7], SPORE);
      if (stage > 1) for (const s of [-1, 1]) g.part().ball([-6, s * 5, 26], [3.4, 3, 2.6], SPORE);
    }
    // 알: 평소 비치는 점, 단계가 오르면 커진다
    for (let i = 0; i < 7; i++) {
      const b = (i / 7) * TAU + a * 0.15;
      const r = 1.4 + stage * 1.0;
      g.part().ball([-4 + Math.cos(b) * 12.6 * w, Math.sin(b) * 11.6 * w, 14 + Math.sin(b * 2 + 1) * 5], r, i % 3 <= stage ? SPORE : FLESH);
    }
    g.part().limb([7, 0, 12], 4.6, [14, 0, 10 + squeeze * 14], 3.8, IVORY);
    g.ball([11, 0, 8], [3.4, 3.4, 2.4], FLESH);
    g.part().ball([16.5, 0, 11 + squeeze * 14], [4.6, 5.0, 3.8], IVORY);
    for (const s of [-1, 1]) for (const k of [0, 1]) g.ball([19.8 - k, s * (1.6 + k * 1.7), 12.4 + k + squeeze * 14], 1.0, SPORE);
    hooks(g, [18, 0, 9 + squeeze * 14], 9, 1.8, bite(p));
  });
};

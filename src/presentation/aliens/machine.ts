// 기계 계통: 겹친 판재와 주황 단안. 정찰 드론·돌격 드론·소형 보행기(군중), 보수 드론·전개 포대, 중보행 포대(보스).
// 비행접시 원반과 키 큰 이족 로봇은 그리지 않는다(03 적 설계 2.11 금지 목록).
import { PSI, CRIMSON, IRON, LENS, PLASMA, STEEL, TAU, VETERAN, gait, isMove, stance, vines, type Draw } from './body';
import { glow, mat, type Rig } from './raster';

const BRONZE = mat('#3a3022', '#5e4d36', '#8a7350', '#c0a676');
const WHITE = glow('#dfe8f0', '#ffffff');

/** 정찰 드론: 떠 있는 쐐기 몸, 앞에 큰 단안, 양옆 꺾인 날개판과 아래로 늘어진 감지 다리 */
export const drone: Draw = (g, p, t) => {
  const a = gait(p);
  const hot = p.name === 'wind' || p.name === 'strike';
  stance(g, p, 6 + (isMove(p) ? Math.sin(a) * 0.9 : 0), () => {
    for (const s of [-1, 1]) {
      g.part().at([-0.6, s * 3.6, 2.4], { roll: s * (hot ? -0.9 : -0.45), yaw: s * 0.35 }, () => g.box([-0.4, s * 1.2, 0], [2.4, 2.6, 0.6], IRON));
      g.part().limb([0.4, s * 1.4, 0.4], 0.6, [hot ? 3.4 : 1.4, s * 2.0, -3.0], 0.55, STEEL);
      if (t.elite) g.part().box([-0.6, s * 5.6, 3.6], [1.8, 0.7, 1.6], VETERAN);
    }
    g.part().ball([0, 0, 2.2], [3.6, 3.0, 2.3], STEEL);
    g.part().ball([-1.8, 0, 3.6], [2.2, 2.0, 1.5], IRON);
    g.part().ball([2.6, 0, 2.2], [1.7, 1.9, 1.7], IRON);
    g.ball([3.7, 0, 2.3], p.name === 'move' && p.k > 0.7 ? 0.8 : hot ? 1.6 : 1.25, hot ? CRIMSON : LENS);
    if (t.leader) for (const x of [-0.2, -2.6]) g.part().limb([x, -2.4, 4.7], 0.75, [x, 2.4, 4.7], 0.75, PSI); // 무리장: 등판의 띠 두 줄
    if (t.nest) vines(g, 3.6, 2.4, 1.8);
  });
};

/** 돌격 드론: 앞으로 기운 창끝 몸과 뒤로 젖힌 칼날 날개, 꼬리 분사 */
export const dart: Draw = (g, p, t) => {
  const a = gait(p);
  const f = isMove(p) ? Math.round(p.k * 4) % 2 : 1;
  const wide = p.name === 'wind' ? 0.9 : 0;
  stance(g, p, 5 + (isMove(p) ? Math.sin(a) * 0.7 : 0), () => {
    g.at([0, 0, 1.6], { pitch: 0.18, roll: isMove(p) ? Math.sin(a) * 0.16 : 0 }, () => {
      g.part().limb([-2.8, 0, 0], 1.8, [5.8, 0, -0.4], 0.6, STEEL);
      g.part().ball([-1.6, 0, 1.2], [2.6, 1.3, 1.3], IRON);
      for (const s of [-1, 1]) {
        g.part().limb([0.4, s * 1.2, 0.2], 1.0, [-3.6 + wide * 3, s * (5.4 + wide), 2.2], 0.6, STEEL);
        g.limb([-3.6 + wide * 3, s * (5.4 + wide), 2.2], 0.65, [-5.4 + wide * 4, s * (5.8 + wide), 3.2], 0.5, t.elite ? VETERAN : IRON);
      }
      g.part().ball([2.2, 0, 0.9], [1.3, 1.0, 1.0], LENS);
      g.part().limb([-4.4, 0, 0], 1.2, [-5.4 - (f ? 3.4 : 1.4), 0, 0], 0.5, LENS);
      if (t.nest) vines(g, 1.4, 1.8, 1.4);
    });
  });
};

interface CrabSpec {
  /** 엉덩이 높이·몸 반폭·발이 벌어진 폭·무릎 높이·다리 굵기 */
  hip: number;
  half: number;
  out: number;
  knee: number;
  r: number;
  long: number;
}

/** 게걸음 다리 넷: 대각끼리 번갈아 든다 */
function crabLegs(g: Rig, a: number, moving: boolean, s: CrabSpec, limp = 0): void {
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const f = a + (sx * sy > 0 ? 0 : Math.PI);
      const lift = moving ? Math.max(0, Math.sin(f)) * s.r * 1.6 : 0;
      const sw = moving ? Math.cos(f) * s.r * 1.4 : 0;
      if (limp > 0 && sx < 0 && sy > 0) {
        // 부서진 다리: 무릎에서 끊겨 짧다
        g.part().limb([sx * s.long * 0.5, sy * s.half, s.hip], s.r, [sx * s.long, sy * (s.half + s.out * 0.5), s.knee * 0.7], s.r * 0.7, IRON);
        g.ball([sx * s.long, sy * (s.half + s.out * 0.5), s.knee * 0.7], s.r * 0.7, LENS);
        continue;
      }
      const knee: [number, number, number] = [sx * s.long + sw * 0.5, sy * (s.half + s.out * 0.5), s.knee + lift];
      g.part().joint([sx * s.long * 0.5, sy * s.half, s.hip], knee, [sx * s.long * 1.45 + sw, sy * (s.half + s.out), lift + s.r * 0.6], [s.r, s.r * 0.95, s.r * 0.75], IRON, STEEL);
      g.ball(knee, s.r * 1.25, STEEL);
    }
  }
}

/** 소형 보행기: 낮고 넓은 네 다리 몸, 앞 집게 두 개 */
export const miniWalker: Draw = (g, p, t) => {
  const a = gait(p);
  stance(g, p, 0, () => {
    crabLegs(g, a, isMove(p), { hip: 7, half: 3.4, out: 6.4, knee: 11, r: 1.5, long: 4.2 });
    const open = p.name === 'wind' ? 1 : 0;
    const push = p.name === 'strike' ? 4 : 0;
    g.part().ball([0, 0, 8], [5.6, 5.0, 3.6], STEEL);
    g.part().ball([-1.6, 0, 10.4], [4.0, 3.8, 2.4], IRON);
    if (t.elite) {
      // 정예: 등에 얹은 쌍열 포
      for (const s of [-1, 1]) g.part().limb([-2, s * 1.6, 13.4], 1.3, [4.6, s * 1.6, 14], 0.9, VETERAN);
    }
    g.part().ball([4.6, 0, 8.6], [1.9, 2.4, 2.0], IRON);
    g.ball([6.0, 0, 8.8], 1.6, open || push ? CRIMSON : LENS);
    for (const s of [-1, 1]) {
      const x = 8.4 + push;
      const y = s * (3.6 + open * 2);
      g.part().joint([3.6, s * 3.6, 7], [6 + push * 0.5, s * (5.6 + open), 6 + open * 3], [x, y, 5 + open * 4], [1.2, 1.1, 1.3], STEEL);
      g.limb([x, y, 5 + open * 4], 0.9, [x + 2.8, y - s * (0.4 - open * 2), 5 + open * 4], 0.6, IRON);
      g.limb([x, y, 5 + open * 4], 0.9, [x + 2.4, y + s * (1.6 + open), 4 + open * 4], 0.6, IRON);
    }
    if (t.nest) vines(g, 10, 4, 2.6);
  });
};

/** 보수 드론: 작은 상자 틀 네 귀퉁이의 회전 날개, 아래로 내민 수리 팔. stage 1 = 자폭 직전 진홍 */
export const repairDrone: Draw = (g, p, t) => {
  const a = gait(p);
  const hot = (t.stage ?? 0) > 0;
  stance(g, p, 7 + (isMove(p) ? Math.sin(a) * 0.8 : 0), () => {
    g.part().box([0, 0, 1.6], [1.9, 1.9, 1.4], STEEL);
    g.part().ball([2.0, 0, 1.6], 1.1, hot ? CRIMSON : WHITE);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        g.part().limb([sx * 1.4, sy * 1.4, 2.4], 0.6, [sx * 3.2, sy * 3.2, 3.2], 0.6, IRON);
        const spin = isMove(p) ? a : 0;
        g.part().at([sx * 3.4, sy * 3.4, 4], { yaw: spin + sx }, () => g.box([0, 0, 0], [2.0, 0.55, 0.45], hot ? CRIMSON : STEEL));
      }
    }
    g.part().joint([0.6, 0, 0.4], [1.6, 0, -1.6], [3.4, 0, -2.4], [0.6, 0.6, 0.55], IRON);
    g.ball([3.9, 0, -2.6], 0.75, hot ? CRIMSON : WHITE);
  });
};

/** 전개 포대: stage 0 닫힌 마름모 결정, 1 반쯤 열림, 2 꽃잎처럼 펼쳐 포신 셋이 드러남 */
export const unfolder: Draw = (g, p, t) => {
  const open = [0, 0.5, 1][t.stage ?? 0];
  const a = gait(p);
  const fire = p.name === 'wind' || p.name === 'strike';
  stance(g, p, 3 + (isMove(p) ? Math.sin(a) * 0.5 : 0) - open * 2, () => {
    g.part().ball([0, 0, 10], 3.6 + open * 1.4, open > 0 ? LENS : IRON);
    for (let i = 0; i < 6; i++) {
      const b = (i / 6) * TAU + TAU / 12;
      // 판 여섯 장: 닫히면 몸에 붙고, 열리면 바깥으로 넘어간다
      g.part().at([Math.cos(b) * (4.6 + open * 3.4), Math.sin(b) * (4.6 + open * 3.4), 10 - open * 2.4], { yaw: b, pitch: open * 0.95 }, () => {
        g.at([0, 0, 0], { pitch: open ? 0 : -0.42 }, () => g.ball([1.2, 0, 3.6], [2.4, 4.6, 6.0], i % 2 ? BRONZE : IRON));
        g.at([0, 0, 0], { pitch: open ? 0 : 0.42 }, () => g.ball([1.2, 0, -3.4], [2.3, 4.2, 5.4], BRONZE));
      });
    }
    if (open < 0.4) {
      // 닫힌 결정: 위아래 뿔과 허리의 짧은 못 셋이 알 모양과 구별해 준다
      g.part().limb([0, 0, 17], 2.6, [0, 0, 26], 0.6, BRONZE);
      g.part().limb([0, 0, 3], 2.4, [0, 0, -3], 0.6, IRON);
      for (let i = 0; i < 3; i++) {
        const b = (i / 3) * TAU + TAU / 4;
        g.part().limb([Math.cos(b) * 6, Math.sin(b) * 6, 9], 1.6, [Math.cos(b) * 13, Math.sin(b) * 13, 12], 0.6, STEEL);
      }
      g.part();
    }
    if (open < 0.4) g.limb([8.2, 0, 7.4], 0.8, [8.2, 0, 13], 0.8, LENS);
    if (open > 0.4) {
      for (const s of [-1, 0, 1]) {
        g.part().limb([2, s * 1.6, 11], 1.4, [7 + open * 3, s * 4.2, 11.6], 1.1, IRON);
        g.ball([8 + open * 3, s * 4.6, 11.6], fire ? 1.6 + p.k * 0.8 : 0.8, PLASMA);
      }
    }
  });
};

/** 중보행 포대(챕터 5 보스): 낮고 넓은 네 다리 전차, 등에 쌍열 포탑. 단계마다 장갑판이 떨어지고 다리가 부러진다 */
export const heavyWalker: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const a = gait(p);
  const bob = isMove(p) ? Math.abs(Math.sin(a)) * 1.0 : 0;
  const drop = p.name === 'die' ? p.k * 8 : stage === 2 ? 1.5 : 0;
  g.at([0, 0, bob - drop], { roll: p.name === 'die' ? p.k * 0.3 : stage === 2 ? 0.07 : 0, pitch: p.name === 'hurt' ? -0.08 : 0 }, () => {
    crabLegs(g, a, isMove(p), { hip: 14, half: 9, out: 14, knee: 21, r: 3.0, long: 10 }, stage === 2 ? 1 : 0);
    g.part().ball([0, 0, 14], [14, 11, 6.6], IRON);
    // 옆 장갑판
    for (const s of [-1, 1]) {
      if (stage >= 1 && s > 0) g.part().ball([2, s * 9, 14], [5, 2, 2.4], LENS);
      else g.part().box([0, s * 10, 15], [8.6, 1.6, 4], STEEL);
    }
    g.part().ball([11.6, 0, 14], [4.2, 6, 4.2], STEEL);
    const charge = p.name === 'wind' ? 1 + p.k : p.name === 'strike' ? 2 : 0;
    g.part().ball([15.0, 0, 14.6], 2.6 + charge * 0.6, charge ? CRIMSON : LENS);
    // 포탑
    g.part().ball([-3, 0, 21], [7, 6.4, 4.4], stage >= 2 ? IRON : STEEL);
    const kick = p.name === 'strike' ? -3 : 0;
    for (const s of [-1, 1]) {
      if (stage >= 2 && s < 0) {
        g.part().limb([1, s * 3.4, 22.6], 1.9, [6, s * 4.4, 23.6], 1.4, IRON);
        g.ball([6.6, s * 4.4, 23.8], 1.2, LENS);
        continue;
      }
      g.part().limb([1 + kick, s * 3.4, 22.6], 1.9, [14 + kick, s * 3.4, 24], 1.5, IRON);
      g.ball([14.6 + kick, s * 3.4, 24], charge ? 1.6 + charge * 0.5 : 1.0, charge ? PLASMA : LENS);
    }
    if (stage < 1) g.part().box([-9, 0, 23], [2.4, 5, 3.2], STEEL);
    else for (const s of [-1, 1]) g.part().ball([-9, s * 2.4, 22], 1.5, LENS);
  });
};

/**
 * 거점 구조물(챕터 5 파괴 목표): 땅에 박힌 세 갈래 기둥 발과 갈비뼈처럼 휜 판 사이로 매달린 핵, 앞쪽 출격구.
 * 단계 1 = 판이 떨어지고 핵이 드러남, 2 = 기둥이 꺾여 기울고 핵이 붉게 샌다. 걷지 않으므로 이동 동작 자리에 핵의 맥동을 둔다
 */
export const spire: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const hurt = p.name === 'hurt';
  const beat = isMove(p) ? Math.sin(gait(p)) : hurt ? -1.5 : 0;
  const fall = p.name === 'die' ? p.k : 0;
  const open = p.name === 'wind' || p.name === 'strike';
  const core = hurt ? WHITE : stage > 1 || open ? CRIMSON : LENS;
  g.part().ball([0, 0, 1.6], [13.5, 13.5, 2.6], IRON);
  g.part().ball([0, 0, 4.2], [9.6, 9.6, 3.0], STEEL);
  // 출격구
  g.part().box([10.2, 0, 4.4], [2.6, 5.2, 3.6], IRON);
  g.ball([12.6, 0, 4.2], [0.9, 3.4, 2.2], open ? CRIMSON : LENS);
  g.at([0, 0, -fall * 5], { roll: stage > 1 ? 0.13 + fall * 0.5 : fall * 0.35, pitch: hurt ? -0.05 : 0 }, () => {
    for (let i = 0; i < 3; i++) {
      const b = (i / 3) * TAU + TAU / 6;
      const c = Math.cos(b);
      const n = Math.sin(b);
      g.part().joint([c * 13, n * 13, 1.5], [c * 10.5, n * 10.5, 17], [c * 5.0, n * 5.0, 27], [2.4, 2.1, 1.6], i % 2 ? BRONZE : STEEL);
      if (stage > 1 && i === 0) g.part().ball([c * 5, n * 5, 27], 1.8, LENS);
      else g.part().limb([c * 5.0, n * 5.0, 27], 1.7, [c * 1.6, n * 1.6, 41 - i * 4.5], 0.8, i % 2 ? BRONZE : STEEL);
      // 갈비 판: 단계만큼 떨어져 나간다
      if (i >= stage) for (const z of [11, 16.5, 22]) g.part().at([c * (11.6 - z * 0.2), n * (11.6 - z * 0.2), z], { yaw: b, pitch: -0.3 }, () => g.box([0, 0, 0], [0.9, 5.2, 1.8], IRON));
    }
    g.part().limb([0, 0, 6], 2.2, [0, 0, 12], 1.5, IRON);
    g.part().ball([0, 0, 17], [4.6 + beat * 1.1, 4.6 + beat * 1.1, 6.0 + beat * 1.3 + (open ? 1.2 : 0)], core);
    if (stage > 0) for (const y of [-1, 1]) g.part().limb([3, y * 3, 20], 0.6, [6.5 + beat, y * 6.5, 23], 0.4, WHITE);
  });
};

// 선발대(잿빛) 계통: 척후체·추진 척후체·갑주 돌격체·사수·연결체·통제체·지휘 개체.
// 공통 얼굴은 눈 없는 넓은 투구 머리와 자홍 감각 띠 한 줄이다(03 적 설계 2.11). 종류는 체형과 자세로 나눈다.
import { FLAME, PLASMA, PLATE, PSI, PSI_DIM, SKIN, SUIT, TAU, TUBE, VETERAN, arms, band, gait, isMove, legs, stance, vines, type Draw, type Pose } from './body';
import { glow, mat, type Rig } from './raster';

const NAVY = mat('#17122b', '#2a2044', '#4b3b74', '#7a66b4');
const GILT = mat('#6e4f16', '#a8812e', '#e0b04a', '#ffe08a');
const SHIELD = glow('#7fd4ff', '#e8f8ff');

/** 넓고 납작한 투구 머리 + 얼굴을 가로지르는 감각 띠. 몸통보다 넓고 뒤로 갈수록 좁아진다. s = 크기 배율 */
function helm(g: Rig, x: number, z: number, s: number, lines = 1): void {
  g.part();
  g.ball([x - 0.4 * s, 0, z - 1.6 * s], [2.0 * s, 2.4 * s, 1.6 * s], SUIT); // 턱 그늘: 머리가 몸에서 떨어져 보인다
  g.ball([x, 0, z], [3.1 * s, 5.3 * s, 2.5 * s], SKIN);
  g.ball([x - 2.6 * s, 0, z + 0.7 * s], [2.9 * s, 3.1 * s, 2.0 * s], SKIN);
  band(g, x + 3.1 * s, 3.9 * s, z + 0.1 * s, 0.85 * s, PSI, 1.3 * s);
  if (lines > 1) band(g, x + 2.3 * s, 2.8 * s, z + 1.9 * s, 0.6 * s, PSI, 1.0 * s);
}

/** 정찰형: 작은 몸에 큰 머리, 구부정한 자세와 긴 팔 */
export const scout: Draw = (g, p, t) => {
  const bob = isMove(p) ? Math.abs(Math.sin(gait(p))) * 0.8 : 0;
  stance(g, p, 0, () => {
    legs(g, p, { hip: 4.8, width: 1.5, stride: 2.6, lift: 1.8, r: 0.8, knee: 1.5, foot: 0.95 }, SKIN);
    g.at([0, 0, bob], {}, () => {
      g.part().ball([0.1, 0, 6.4], [1.5, 1.9, 2.5], SUIT);
      g.ball([-1.7, 0, 7.4], 1.0, PSI);
      arms(g, p, { shoulder: [0.4, 2.4, 8.0], reach: 6.6, r: 0.75, claw: SKIN }, SKIN);
      if (t.elite) {
        // 정예: 어깨 덧판과 등 결정 묶음, 팔뚝 칼날
        for (const s of [-1, 1]) g.part().ball([0, s * 3.0, 8.0], [1.7, 1.5, 1.3], VETERAN);
        g.part().limb([-1.8, 0, 8], 0.9, [-3.6, 0, 12], 0.5, PSI);
      }
      helm(g, 1.4, 11.8, t.leader ? 1.08 : 1, t.leader ? 2 : 1);
      if (t.leader) for (const s of [-1, 0, 1]) g.part().limb([-0.9, s * 1.7, 13.4], 0.8, [-3.0, s * 2.9, 16.8], 0.5, SKIN); // 볏은 살색: 띠 두 줄이 묻히지 않게
      if (t.nest) vines(g, 8, 3, 1.8);
    });
  });
};

/** 추진 척후체: 등 추진기로 뛰어오르며 달리는 날렵한 몸. 0 움츠림 → 1 박차기 → 2 공중 → 3 착지 */
export const jumper: Draw = (g, p, t) => {
  const f = isMove(p) ? Math.round(p.k * 4) % 4 : 0;
  const air = isMove(p) ? [0, 2.2, 4.4, 1.6][f] : 0.6;
  const lean = isMove(p) ? [0.55, 0.85, 1.0, 0.7][f] : 0.5;
  const burn = p.name === 'strike' ? 5 : isMove(p) ? [1.4, 5, 3.6, 1.6][f] : 1.2;
  stance(g, p, air, () => g.at([0, 0, 0], { scale: 1.12 }, () => {
    // 다리: 공중에서는 뒤로 뻗고 착지할 때 앞으로 모은다
    const kick = isMove(p) ? [0.6, -2.6, -3.4, 1.6][f] : 0.4;
    for (const s of [-1, 1]) {
      const k = kick + (s > 0 ? 0.9 : -0.5);
      g.part().joint([-0.6, s * 1.2, 4.2], [0.6 + k * 0.4, s * 1.5, 2.6], [k - 0.6, s * 1.4, 0.8], [0.9, 0.75, 0.6], SUIT, SKIN);
    }
    g.at([0, 0, 4.2], { pitch: lean }, () => {
      g.part().ball([0, 0, 1.8], [1.6, 1.8, 2.7], SUIT);
      // 등 추진기 두 개와 불꽃 (몸 아래쪽 = 뒤로 뿜는다)
      for (const s of [-1, 1]) {
        g.part().limb([-2.0, s * 1.6, 4.2], 1.15, [-2.4, s * 2.0, 0.6], 1.25, TUBE);
        g.limb([-2.5, s * 2.1, -0.4], 1.0, [-2.9, s * 2.4, -0.6 - burn], 0.45, FLAME);
        if (t.elite) g.limb([-2.2, s * 2.6, 3.6], 0.6, [-3.4, s * 5.2, 1.4], 0.5, VETERAN);
      }
      const tuck = p.name === 'wind' ? 1 : 0;
      for (const s of [-1, 1]) {
        if (p.name === 'strike') g.part().joint([0.4, s * 1.8, 3.6], [1.2, s * 2.2, 5.6], [1.4, s * 1.2, 8.8], [0.75, 0.65, 0.6], SKIN);
        else g.part().joint([0.4, s * 1.8, 3.6], [0.8, s * 4.0, 3.0 + tuck], [2.4, s * (5.4 - tuck), 4.6 + tuck * 3], [0.75, 0.65, 0.6], SKIN);
      }
    });
    const hx = 0.8 + Math.sin(lean) * 5.2;
    const hz = 4.2 + Math.cos(lean) * 5.2 + 0.9;
    helm(g, hx, hz, 0.78);
    if (t.nest) vines(g, 6.5, 2.6, 1.4);
  }));
};

/** 갑주 돌격체: 낮은 머리, 산처럼 솟은 어깨와 등판, 땅에 닿을 듯한 주먹. stage 1 = 갑주가 깨져 맨살이 드러남 */
export const bruiser: Draw = (g, p, t) => {
  const a = gait(p);
  const broken = (t.stage ?? 0) > 0;
  const sway = isMove(p) ? Math.cos(a) * 0.08 : 0;
  const bob = isMove(p) ? Math.abs(Math.sin(a)) * 0.9 : 0;
  stance(g, p, 0, () => {
    legs(g, p, { hip: 6.6, width: 3.2, stride: 2.6, lift: 1.8, r: 2.0, knee: 0.8, foot: 2.1 }, SUIT, PLATE);
    g.at([0, 0, bob], { roll: sway }, () => {
      g.part().ball([0.2, 0, 9.6], [4.0, 5.0, 4.4], broken ? SKIN : SUIT);
      arms(g, p, { shoulder: [1.2, 6.2, 13], reach: 10, r: 2.0, hand: PLATE, handR: 2.9 }, SKIN);
      // 등껍질: 뒤에서 앞으로 겹친 판 세 장
      const shell = broken ? 1 : 3;
      for (let i = 0; i < shell; i++) {
        g.part().ball([-3.6 + i * 1.9, broken ? 1.8 : 0, 13.0 + i * 1.3], [4.2 - i * 0.4, 6.8 - i * 0.7, 4.4 - i * 0.6], PLATE);
        if (!broken && i < 2) g.limb([-1.2 + i * 1.9, -3.4, 16.4 + i], 0.5, [-1.2 + i * 1.9, 3.4, 16.4 + i], 0.5, PSI_DIM);
      }
      // 어깨판
      for (const s of [-1, 1]) {
        if (broken && s < 0) {
          // 깨진 쪽: 맨살과 부러진 판 조각
          g.part().ball([0.8, s * 6.0, 13.4], [2.6, 2.4, 2.6], SKIN);
          g.limb([-1.6, s * 4.4, 15.6], 1.0, [-2.8, s * 6.6, 17.4], 0.5, PLATE);
          continue;
        }
        g.part().ball([0.6, s * 6.4, 14.4], [3.6, 3.1, 3.0], t.elite ? VETERAN : PLATE);
        if (t.elite) g.limb([0.4, s * 7.6, 16.4], 1.0, [-0.4, s * 9.6, 20.4], 0.5, SKIN);
      }
      if (broken) g.part().ball([3.4, 0.6, 10.4], [1.2, 1.7, 1.7], PSI);
      // 어깨 사이에 파묻힌 머리
      helm(g, 4.8, 14.0, 0.78);
      if (t.nest) vines(g, 16, 5, 3.2);
    });
  });
};

/** 잿빛 사수: 키 크고 마른 몸, 뒤로 뻗은 볏, 오른팔이 굵은 생체 관. 조준할 때 무릎을 낮추고 관을 앞으로 편다 */
export const gunner: Draw = (g, p, t) => {
  const aim = p.name === 'wind';
  const fire = p.name === 'strike';
  const low = aim || fire ? 1.4 : 0;
  const bob = isMove(p) ? Math.abs(Math.sin(gait(p))) * 0.6 : 0;
  const recoil = fire ? -1.4 : 0;
  const up: Pose = aim || fire ? { name: 'move', k: 0 } : p;
  const body = (): void => {
    legs(g, p, { hip: 6.4 - low, width: 1.5, stride: 2.2, lift: 1.6, r: 0.85, knee: 1.5, foot: 1.0 }, SUIT, SKIN);
    g.at([recoil * 0.4, 0, bob - low], {}, () => {
      g.part().ball([0, 0, 8.6], [1.7, 2.1, 3.0], SUIT);
      // 등의 플라스마 주머니 → 관으로 이어진 호스
      g.part().ball([-2.6, 0.6, 9.4], [1.7, 1.9, 2.3], TUBE);
      g.ball([-3.4, 0.6, 9.8], 1.15, PLASMA);
      arms(g, up, { shoulder: [0.3, 2.2, 10.2], reach: 5, r: 0.75, claw: SKIN, only: -1 }, SKIN);
      const z = aim || fire ? 9.6 : 7.4;
      const x = (aim || fire ? 8.2 : 5.6) + recoil;
      g.part().joint([0.2, 2.4, 10.4], [2.6 + recoil, 4.0, z - 0.4], [x, 3.0, z], [1.5, 2.1, 1.5], TUBE);
      g.ball([x + 1.3, 3.0, z], aim ? 1.3 + p.k * 1.1 : fire ? 2.6 : 1.05, PLASMA);
      if (t.elite) g.part().limb([1.0, -2.6, 9.8], 1.2, [2.8, -3.6, 5.6], 1.5, VETERAN);
      g.part();
      g.ball([1.2, 0, 13.2], [2.8, 3.4, 2.2], SKIN);
      for (const s of [-1, 1]) g.limb([-0.4, s * 1.6, 13.2], 1.6, [-7.0, s * 4.2, 11.6], 0.7, SKIN); // 뒤로 갈라진 볏
      band(g, 3.9, 2.6, 13.3, 0.8, PSI, 1.2);
      if (t.nest) vines(g, 10, 2.8, 1.8);
    });
  };
  if (aim || fire) body();
  else stance(g, p, 0, body);
};

/** 연결체: 떠 있는 듯 곧게 선 몸, 부채꼴 결정 왕관, 앞으로 모은 두 손 사이의 빛. stage 1 = 연결 중 */
export const linker: Draw = (g, p, t) => {
  const on = (t.stage ?? 0) > 0 || p.name === 'wind' || p.name === 'strike';
  const lit = isMove(p) ? Math.floor(p.k * 4) % 4 : 3;
  stance(g, p, 0, () => {
    legs(g, p, { hip: 4.6, width: 1.3, stride: 1.8, lift: 1.2, r: 0.8, knee: 0.8, foot: 0.9 }, SUIT, SKIN);
    g.part().ball([0, 0, 6.6], [1.8, 2.0, 2.8], SUIT);
    for (const s of [-1, 1]) {
      const h = on ? 9.6 : 7.0;
      g.part().joint([0.3, s * 2.0, 8.2], [1.6, s * 3.2, h - 1.4], [3.6, s * 1.3, h], [0.75, 0.7, 0.65], SKIN);
    }
    g.part().ball([4.4, 0, on ? 9.8 : 7.0], on ? 1.7 : 0.9, PSI);
    helm(g, 0.9, 11.8, 0.8);
    for (let i = -1; i <= 1; i++) {
      const m = on || lit === i + 1 || lit === 3 ? PSI : PSI_DIM;
      g.part().limb([-0.8, i * 1.4, 13.6], 1.0, [-1.6, i * 4.0, 19 - Math.abs(i) * 1.6], 0.55, m);
    }
    if (t.elite) for (const s of [-1, 1]) g.part().ball([0.2, s * 2.9, 8.8], [1.7, 1.6, 1.3], VETERAN).limb([0, s * 3.4, 9], 0.8, [-1.2, s * 5.6, 12], 0.5, VETERAN);
    if (t.nest) vines(g, 8, 2.6, 1.6);
  });
};

/** 통제체: 발이 땅에 닿지 않는 마른 몸과 둘레를 도는 두 고리. 정신 교란을 걸 때 팔을 벌리고 고리가 기운다 */
export const controller: Draw = (g, p, t) => {
  const a = gait(p);
  const mind = (t.stage ?? 0) > 0; // 정신 교란 예고: 고리가 커지며 앞으로 기울고 머리가 달아오른다
  const cast = mind || p.name === 'wind' || p.name === 'strike';
  stance(g, p, 3 + (isMove(p) ? Math.sin(a) * 0.6 : 0), () => {
    // 늘어진 다리와 옷자락 대신 덮개판
    for (const s of [-1, 1]) g.part().joint([-0.4, s * 1.2, 5], [0.2, s * 1.4, 3], [-1.2, s * 1.2, 0.6], [1.0, 0.8, 0.5], SUIT);
    g.part().ball([0, 0, 8], [2.2, 2.6, 3.8], PLATE);
    g.ball([1.9, 0, 9], 1.1, PSI);
    for (const s of [-1, 1]) {
      if (cast) g.part().joint([0.2, s * 2.6, 10.8], [1.2, s * 5.0, 11.4], [3.4, s * 6.4, 14.2], [0.95, 0.8, 0.7], SKIN);
      else g.part().joint([0.2, s * 2.6, 10.8], [0.8, s * 4.2, 8.4], [3.0, s * 3.2, 7.4], [0.95, 0.8, 0.7], SKIN);
    }
    helm(g, 1.0, 15.2, 1.0, 2);
    rings(g, mind ? 12 : 9.5, mind ? [10, 8, 5.4] : [8.4, 6.6], a, mind ? 0.85 : 0.25, PSI, mind ? 0.75 : 0.6);
    if (mind) g.part().ball([3.6, 0, 16.6], [1.4, 2.6, 1.7], PSI);
    if (t.elite) for (const s of [-1, 1]) g.part().ball([0, s * 3.4, 11.8], [1.8, 1.7, 1.3], VETERAN);
  });
};

/** 몸 둘레를 도는 고리 (점선처럼 끊긴 호) */
export function rings(g: Rig, z: number, radii: readonly number[], spin: number, tilt: number, m: typeof PSI, r = 0.6): void {
  radii.forEach((rad, i) => {
    g.part().at([0, 0, z], { yaw: (i % 2 ? -1 : 1) * spin * 0.25, roll: i % 2 ? -tilt : tilt, pitch: tilt * 0.4 }, () => {
      const n = Math.round(rad * 3.2);
      for (let j = 0; j < n; j++) {
        if (j % Math.round(n / 4) === 0) continue; // 네 군데가 끊겨 도는 것이 보인다
        const b = (j / n) * TAU;
        g.ball([Math.cos(b) * rad, Math.sin(b) * rad, 0], r, m);
      }
    });
  });
}

/** 지휘 개체(포획 대상): 큰 키, 어깨에서 떨어져 떠 있는 육각 판과 금색 갈비 무늬, 긴 지휘 창 */
export const warden: Draw = (g, p, t) => {
  const a = gait(p);
  const bob = isMove(p) ? Math.abs(Math.sin(a)) * 0.8 : 0;
  const cast = p.name === 'wind' || p.name === 'strike';
  const grown = (body: () => void): void => stance(g, p, 0, () => g.at([0, 0, 0], { scale: 1.25 }, body));
  grown(() => {
    legs(g, p, { hip: 9.6, width: 2.8, stride: 3.2, lift: 2, r: 1.6, knee: 1.2, foot: 1.9 }, NAVY, GILT);
    g.at([0, 0, bob], {}, () => {
      g.part().ball([0, 0, 12.8], [3.2, 4.0, 4.6], NAVY);
      for (let i = 0; i < 3; i++) g.limb([2.6 - i * 0.25, -2.4, 10.6 + i * 2.2], 0.5, [2.6 - i * 0.25, 2.4, 10.6 + i * 2.2], 0.5, GILT);
      // 등 뒤 망토판
      g.part().box([-3.4, 0, 11], [0.7, 4.4, 6.4], NAVY);
      g.box([-4.2, 0, 13], [0.4, 0.7, 4], GILT);
      arms(g, cast ? { name: 'wind', k: 1 } : p, { shoulder: [0.4, 4.8, 16], reach: 8, r: 1.35, hand: GILT, handR: 1.6, only: -1 }, NAVY);
      // 오른손의 창
      const hx = cast ? 6 : 4;
      const hz = cast ? 14 : 11;
      g.part().joint([0.4, 4.8, 16], [2.2, 6.6, 12.6], [hx, 6.2, hz], [1.5, 1.2, 1.1], NAVY);
      g.part().limb([hx, 6.4, hz - 9.5], 0.65, [hx, 6.4, hz + 9.5], 0.65, GILT);
      g.ball([hx, 6.4, hz + 11], cast ? 2.0 : 1.4, SHIELD);
      for (const s of [-1, 1]) {
        g.part().box([-0.4, s * 6.2, 18.2], [2.6, 1.7, 0.9], NAVY);
        g.box([-0.4, s * 7.7, 18.4], [2.2, 0.5, 1.1], GILT);
      }
      helm(g, 1.4, 20.6, 0.96);
      for (const s of [-1, 1]) g.part().limb([-1.6, s * 2.2, 22], 0.9, [-5.0, s * 4.4, 25.4], 0.5, GILT);
      if (t.nest) vines(g, 15, 4, 3);
    });
  });
};

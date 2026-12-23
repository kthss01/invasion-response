// 응답회 사람 일곱 (계획 12 의 2.2): 상아색 긴 외투 + 먹색 장비 + 구리색 테, 무늬 없는 둥근 차광면.
// 병과는 색이 아니라 윤곽으로 나눈다: 접이식 방패, 등짐과 세운 발사관, 어깨 위로 솟은 긴 총, 등의 통 두 개, 안테나와 어깨 망토, 등에 진 접시.
// 쓰러질 때는 넘어지지 않고 무릎을 꿇는다. 좌표는 허리를 원점으로 한 몸 좌표(+x 앞, +y 오른쪽, +z 위, 단위 아트 픽셀).
import { CRIMSON, TAU, gait, isMove, type Draw, type Pose, type Trim } from '../aliens/body';
import { glow, mat, type Material, type Rig, type Vec } from '../aliens/raster';

const COAT = mat('#6f6858', '#aaa18b', '#e0d7bf', '#fbf6e6');
const INK = mat('#10131b', '#1c2130', '#333b50', '#5c6885');
const COPPER = mat('#5e351b', '#94592e', '#c98550', '#f0b888');
const VISOR = mat('#0b0e15', '#141926', '#232c42', '#9fb0cf');
const SIGNAL = glow('#efe6cf', '#ffffff');

/** 허리 높이 */
const WAIST = 9;

interface Stance {
  /** 허리가 내려간 정도 (무릎 꿇기) */
  drop: number;
  pitch: number;
  x: number;
}

function stanceOf(p: Pose, kneelAim: boolean, flee: boolean): Stance {
  switch (p.name) {
    case 'wind':
      return { drop: kneelAim ? 3.6 : 0.7, pitch: 0.06, x: 0 };
    case 'strike':
      return { drop: kneelAim ? 3.6 : 0.5, pitch: -0.14, x: -1 };
    case 'hurt':
      return { drop: 0.8, pitch: -0.38, x: -1.4 };
    case 'die':
      return { drop: 1.5 + p.k * 4.2, pitch: p.k * p.k * 0.85, x: p.k * 0.6 };
    default:
      return { drop: Math.abs(Math.sin(gait(p))) * -0.7, pitch: flee ? 0.42 : 0.08, x: 0 };
  }
}

interface Build {
  /** 어깨·외투 폭 배율 */
  w: number;
  /** 조준할 때 한쪽 무릎을 꿇는다 */
  kneelAim?: boolean;
  /** 물러나는 모습: 몸을 숙이고 달린다 */
  flee?: boolean;
  /** 외투 자락이 더 길고 넓다 */
  hem?: number;
}

/** 다리·외투 자락·몸통·머리. upper 는 허리를 원점으로 한 좌표에서 팔과 장비를 그린다 */
function person(g: Rig, p: Pose, t: Trim, b: Build, upper: () => void): void {
  const s = stanceOf(p, b.kneelAim === true, b.flee === true);
  const a = gait(p);
  const kneel = s.drop > 2.5;
  const stride = isMove(p) ? (b.flee ? 4 : 3) : 0;
  const waist = WAIST - s.drop;
  // 먹색 장화: 자락 아래로 번갈아 나온다
  for (const side of [-1, 1]) {
    const f = a + (side > 0 ? Math.PI : 0);
    const fx = kneel ? (side > 0 ? 3 : -3.4) : stride ? Math.cos(f) * stride : side * 1.1;
    const fz = stride ? Math.max(0, Math.sin(f)) * 1.8 : 0;
    g.part().limb([0, side * 1.4, waist - 1.5], 1.5, [fx, side * 1.7, fz + 1.3], 1.15, INK);
    g.ball([fx + 0.8, side * 1.7, fz + 0.8], [1.8, 1.15, 0.85], INK);
  }
  // 외투 자락: 납작한 층을 쌓아 밑단이 평평하게 끊기는 긴 사다리꼴
  const hem = kneel ? 0.7 : 2.5;
  const n = Math.max(4, Math.ceil((waist - hem) / 0.7));
  const sway = stride ? Math.cos(a) * 0.5 : 0;
  g.part();
  for (let i = 0; i <= n; i++) {
    const k = i / n; // 0 허리 → 1 밑단
    const r = 2.3 + k * ((b.hem ?? 1.7) + (kneel ? 0.8 : 0));
    g.ball([s.x * (1 - k) + (sway - (b.flee ? 2.2 : 0.3)) * k, 0, waist - (waist - hem) * k], [r * 0.95, r * 1.08 * b.w, 0.85], COAT);
  }
  // 앞자락 트임
  g.part().limb([s.x + 2.4, 0, waist - 0.8], 0.5, [sway + 3.4 + (kneel ? 0.6 : 0) - (b.flee ? 2 : 0), 0, hem + 0.4], 0.6, INK);
  g.at([s.x, 0, waist], { pitch: s.pitch }, () => {
    g.part().ball([0, 0, 3], [2.4, 3.1 * b.w, 3.3], COAT);
    g.ball([0, 0, 4.9], [2.0, 3.5 * b.w, 1.3], COAT);
    g.part().ball([0, 0, 0.1], [2.75, 3.05 * b.w, 0.75], COPPER); // 허리띠
    // 높은 깃과 둥근 차광면: 앞에서 보면 구리색 테를 두른 먹색 원, 뒤에서 보면 상아색 머리덮개
    g.part().ball([0.1, 0, 6.2], [1.9, 2.1, 1.0], INK);
    const nod = p.name === 'die' ? p.k * 0.5 : 0;
    g.at([0.5, 0, 6.6], { pitch: nod }, () => {
      g.part().ball([-0.5, 0, 2.4], [2.5, 2.6, 2.7], COAT);
      for (let i = 0; i < 16; i++) g.ball([1.15, Math.cos((i / 16) * TAU) * 2.35, 2.2 + Math.sin((i / 16) * TAU) * 2.35], 0.5, COPPER); // 구리 테 한 줄
      g.ball([0.9, 0, 2.2], [2.1, 2.3, 2.3], VISOR);
    });
    if (t.elite) {
      // 정예: 각진 먹색 어깨판과 구리 모서리
      for (const q of [-1, 1]) {
        g.part().box([0, q * 4.3 * b.w, 5.4], [1.9, 1.3, 0.8], INK);
        g.box([0, q * 5.5 * b.w, 5.6], [1.9, 0.5, 1.0], COPPER);
      }
    }
    upper();
  });
}

/** 상아색 소매: 어깨 → 바깥으로 꺾인 팔꿈치 → 먹색 장갑 */
function arm(g: Rig, side: -1 | 1, hand: Vec, w = 1, bend = 1): void {
  const sh: Vec = [0.2, side * 3.2 * w, 4.7];
  const el: Vec = [(sh[0] + hand[0]) / 2 - 0.4, (sh[1] + hand[1]) / 2 + side * 1.4 * bend, (sh[2] + hand[2]) / 2 - 1.1];
  g.part().joint(sh, el, hand, [1.25, 1.15, 1.0], COAT);
  g.ball(hand, 1.0, INK);
}

/** 자세에 맞춰 총을 든다. barrel 은 총 좌표(+x 총구, 원점 방아쇠)에서 그린다 */
function weapon(g: Rig, p: Pose, w: number, o: { reach: number; aimZ?: number; carry?: { pitch: number; yaw: number; at: Vec } }, barrel: () => void): void {
  if (p.name === 'die' && p.k > 0.5) {
    // 총을 놓고 두 손을 땅에 짚는다
    arm(g, -1, [4.4, -2.2, -0.6], w);
    arm(g, 1, [4.4, 2.2, -0.6], w);
    return;
  }
  const aim = p.name === 'wind' || p.name === 'strike';
  const c = o.carry ?? { pitch: 0.42, yaw: -0.5, at: [2.4, 2.0, 1.9] as Vec };
  const up = p.name === 'wind' && p.k < 0.5 ? 0.25 : 0; // 겨누기 시작할 때는 총구가 아직 낮다
  const at: Vec = aim ? [2.6, 1.3, (o.aimZ ?? 5.0) - up * 4] : p.name === 'hurt' ? [2.6, 2.4, 2.6] : c.at;
  const pitch = aim ? up : p.name === 'hurt' ? -0.4 : c.pitch;
  const yaw = aim ? 0 : p.name === 'hurt' ? -0.2 : c.yaw;
  const fore: Vec = [at[0] + Math.cos(yaw) * Math.cos(pitch) * o.reach, at[1] + Math.sin(yaw) * Math.cos(pitch) * o.reach, at[2] - Math.sin(pitch) * o.reach - 0.3];
  arm(g, 1, [at[0], at[1] + 0.2, at[2] - 0.3], w);
  arm(g, -1, fore, w);
  g.part().at(at, { pitch, yaw }, barrel);
}

function carbine(g: Rig, len: number): void {
  g.box([1.4, 0, 0.1], [2.8, 0.75, 0.95], INK);
  g.limb([-1.4, 0, -0.1], 0.75, [-3.4, 0, -0.7], 0.9, INK);
  g.limb([4, 0, 0.3], 0.65, [len, 0, 0.3], 0.6, INK);
  g.ball([len, 0, 0.3], 0.85, COPPER);
  g.box([1.8, 0, -1.5], [0.7, 0.55, 1.0], COPPER);
}

/** 침투원: 기준이 되는 몸. 카빈과 옆구리 가방. 단계 1 = 물러남(빈손), 2 = 장치에 붙어 푸는 중 */
export const agent: Draw = (g, p, t) => {
  const flee = t.stage === 1;
  const hack = t.stage === 2 && isMove(p);
  const pose: Pose = hack ? { name: 'die', k: 0.55 } : p;
  person(g, pose, t, { w: 1, flee }, () => {
    g.part().box([-1.2, -3.7, 0.2], [1.7, 0.9, 1.5], INK);
    g.limb([1.8, 2.4, 5.2], 0.5, [1.9, -2.6, 1.2], 0.5, INK); // 멜빵
    if (hack) {
      // 단말을 두 손으로 들고 두드린다
      const tap = Math.sin(gait(p)) * 0.5;
      arm(g, -1, [4.2, -1.6, 2.4 + tap]);
      arm(g, 1, [4.2, 1.6, 2.4 - tap]);
      g.part().box([5.2, 0, 2.6], [0.5, 2.3, 1.6], INK);
      g.box([4.6, 0, 2.7], [0.3, 1.6, 1.0], SIGNAL);
      g.limb([5.4, 1.8, 3.8], 0.45, [5.8, 2.4, 8.4], 0.4, COPPER);
      return;
    }
    if (flee) return run(g, p);
    weapon(g, p, 1, { reach: 3.8 }, () => carbine(g, 8));
  });
};

/** 달아나는 팔: 총을 버리고 크게 흔든다 */
function run(g: Rig, p: Pose, w = 1): void {
  const c = isMove(p) ? Math.cos(gait(p)) : 0.3;
  arm(g, 1, [1.4 + c * 3.2, 3.6 * w, 1.4], w, 1.3);
  arm(g, -1, [1.4 - c * 3.2, -3.6 * w, 1.4], w, 1.3);
}

/** 방패수: 세 쪽으로 접히는 큰 방패. 단계 1 = 금 간 방패, 2 = 방패를 잃음 */
export const shield: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const w = 1.14;
  person(g, p, t, { w }, () => {
    for (const q of [-1, 1]) g.part().ball([0, q * 3.9, 4.9], [1.8, 1.4, 1.5], INK); // 두툼한 어깨받이
    const down = p.name === 'die' ? p.k : 0;
    if (stage < 2) {
      arm(g, -1, [3.6, -1.4, 2.6], w);
      const x = p.name === 'strike' ? 4.6 : p.name === 'hurt' ? 3.4 : 5.4;
      g.at([x + down * 1.4, 0, -1.2 - down * 1.2], { pitch: down * 0.5 - 0.08 }, () => {
        g.part().box([0, 0, 2.2], [0.55, 3.1, 7.2], COAT);
        g.box([0, 0, 9.4], [0.8, 3.1, 0.6], COPPER);
        g.box([0, 0, -5], [0.8, 3.1, 0.6], INK);
        for (const q of [-1, 1]) {
          // 구리 괄호 문양 )( 한 쪽씩
          for (let i = -2; i <= 2; i++) g.ball([0.55, q * (0.9 + Math.abs(i) * 0.5), 3 + i * 1.3], 0.65, COPPER);
          if (stage === 1 && q > 0) {
            // 한쪽 날개가 부러져 짧아졌다
            g.part().at([0, q * 3.1, 0], { yaw: -q * 0.95 }, () => g.box([0, q * 1.2, -1], [0.5, 1.2, 3.6], INK));
            continue;
          }
          g.part().at([0, q * 3.1, 0], { yaw: -q * 0.8 }, () => {
            g.box([0, q * 2.1, 1.8], [0.5, 2.1, 6.4], COAT);
            g.box([0, q * 4.2, 1.8], [0.7, 0.5, 6.4], INK);
          });
        }
        if (stage === 1) for (const [y, z] of [[-1.6, 7.4], [-0.6, 6.2], [0.6, 6.6], [1.6, 4.4], [2.4, 3.2]] as const) g.ball([0.6, y, z], 0.75, INK);
      });
      if (down <= 0.5) {
        // 방패 오른쪽 위로 내민 짧고 굵은 산탄총
        const aim = p.name === 'wind' || p.name === 'strike';
        arm(g, 1, [3.0, 4.6, aim ? 5.6 : 3.4], w);
        g.part().at([3.2, 4.7, aim ? 6.2 : 3.8], { pitch: aim ? 0 : -0.35 }, () => scatter(g));
      }
      return;
    }
    weapon(g, p, w, { reach: 3.2 }, () => scatter(g));
  });
};

function scatter(g: Rig): void {
  g.box([0.6, 0, 0], [2.2, 0.9, 1.0], INK);
  g.limb([2.6, 0, 0.2], 1.15, [6.2, 0, 0.2], 1.2, INK);
  g.ball([6.4, 0, 0.2], [0.6, 1.35, 1.35], COPPER);
}

/** 제압수: 네모난 등짐과 탄띠, 굵은 기관총, 등에 세운 발사관. 단계 1 = 물러남 */
export const gunner: Draw = (g, p, t) => {
  const flee = t.stage === 1;
  const w = 1.24;
  person(g, p, t, { w, flee, hem: 1.9 }, () => {
    g.part().box([-3.9, -0.8, 3.2], [1.9, 3.3, 3.4], INK);
    g.box([-3.9, -0.8, 6.8], [2.0, 3.4, 0.5], COPPER);
    // 오른쪽 등에 세운 발사관: 어깨 위로 솟는다
    g.part().limb([-3.6, 3.7, -0.6], 1.5, [-4.2, 3.9, 11.6], 1.6, INK);
    g.ball([-4.2, 3.9, 12.2], [1.9, 1.9, 0.9], COPPER);
    if (flee) return run(g, p, w);
    const low = { pitch: 0.12, yaw: -0.18, at: [2.6, 2.6, 0.8] as Vec };
    weapon(g, p, w, { reach: 4.4, aimZ: 1.9, carry: low }, () => {
      g.box([1.2, 0, 0], [3.2, 1.3, 1.45], INK);
      g.limb([4.2, 0, 0.3], 1.35, [9.2, 0, 0.3], 1.3, INK);
      for (const x of [5.6, 7.4]) g.ball([x, 0, 0.3], [0.5, 1.6, 1.6], COPPER);
      g.limb([9.2, 0, 0.3], 0.8, [11.6, 0, 0.3], 0.95, INK);
      g.limb([0.4, 0, 1.4], 0.5, [3.2, 0, 2.6], 0.5, INK);
    });
    if (p.name !== 'die') for (let i = 0; i <= 6; i++) g.part().ball([-2.4 + i * 0.9, -3.8 + i * 0.2, 1.4 - Math.sin((i / 6) * Math.PI) * 1.8], 0.8, COPPER); // 탄띠
  });
};

/** 관측 사수: 마른 몸. 걸을 때 긴 총이 머리 위로 솟고, 겨눌 때는 무릎을 꿇는다. 단계 1 = 물러남 */
export const marksman: Draw = (g, p, t) => {
  const flee = t.stage === 1;
  const w = 0.82;
  const aim = p.name === 'wind' || p.name === 'strike';
  person(g, p, t, { w, kneelAim: true, flee, hem: 1.3 }, () => {
    // 허리 뒤에 가로로 묶은 엎드림 깔개: 옆에서도 침투원과 윤곽이 갈린다
    g.part().limb([-4.3, -3.8, 0.6], 1.75, [-4.3, 3.8, 0.6], 1.75, INK);
    for (const q of [-1, 1]) g.ball([-4.3, q * 2.2, 0.6], [2.0, 0.6, 2.0], COPPER);
    // 등에 멘 접은 삼각대
    g.part().limb([-2.6, -1.8, -1.6], 0.55, [-2.8, 1.2, 5.4], 0.55, INK);
    g.limb([-3.0, -0.8, -1.8], 0.55, [-3.0, 2.0, 5.0], 0.55, COPPER);
    g.part().limb([1.6, 0.9, 9.1], 0.7, [3.9, 0.9, 9.1], 0.85, COPPER); // 차광면 옆 관측경
    if (flee) return run(g, p, w);
    weapon(g, p, w, { reach: aim ? 5.4 : -1.6, aimZ: 5.4, carry: { pitch: -2.45, yaw: 0.12, at: [2.6, 2.5, 3.4] } }, () => {
      g.box([1.0, 0, 0], [2.8, 0.65, 0.85], INK);
      g.limb([-1.6, 0, -0.2], 0.7, [-4.2, 0, -0.8], 0.95, INK);
      g.limb([3.6, 0, 0.2], 0.65, [16, 0, 0.2], 0.75, INK);
      g.box([16.4, 0, 0.2], [0.9, 0.9, 0.9], COPPER);
      g.limb([0, 0, 1.7], 0.75, [4, 0, 1.7], 0.75, COPPER); // 조준경
      if (p.name === 'wind' || p.name === 'strike') for (const q of [-1, 1]) g.limb([9.4, 0, 0], 0.45, [10.2, q * 1.8, -5.2], 0.45, INK);
    });
  });
};

/** 응급수: 총이 없다. 등에 진 굵은 통 두 개와 손에 든 회복 장치. 단계 1 = 치료 중, 2 = 물러남 */
export const medic: Draw = (g, p, t) => {
  const heal = t.stage === 1;
  const flee = t.stage === 2;
  person(g, p, t, { w: 1.02, flee }, () => {
    for (const q of [-1, 1]) {
      g.part().limb([-4.2, q * 2.5, -0.2], 2.15, [-4.2, q * 2.5, 9.4], 2.15, COAT);
      g.ball([-4.2, q * 2.5, 4.2], [2.35, 2.35, 0.8], COPPER);
      g.ball([-4.2, q * 2.5, 11.6], [1.3, 1.3, 1.0], INK);
    }
    g.limb([-4.2, -2.5, 12], 0.5, [-4.2, 2.5, 12], 0.5, INK);
    // 가슴의 네모 구급함
    g.part().box([2.6, 0, 2.8], [0.9, 2.0, 1.5], INK);
    g.box([3.5, 0, 2.8], [0.3, 1.0, 0.45], SIGNAL);
    if (flee || (p.name === 'die' && p.k > 0.5)) return run(g, { name: 'hurt', k: 1 });
    const out = heal || p.name === 'wind' || p.name === 'strike';
    const z = out ? 5.2 : p.name === 'hurt' ? 3.6 : 1.6 + (isMove(p) ? Math.cos(gait(p)) * 0.5 : 0);
    const x = out ? 5.6 : 3.4;
    arm(g, 1, [x, 1.9, z]);
    arm(g, -1, out ? [x, -1.9, z] : [2.0, -3.6, 0.8]);
    // 회복 장치: 손잡이 끝의 작은 접시. 치료 중에는 빛난다
    g.part().limb([x, 1.4, z], 0.7, [x + 2.6, out ? 0 : 1.4, z + 0.3], 0.7, INK);
    g.ball([x + 3.0, out ? 0 : 1.4, z + 0.3], [0.8, 2.0, 2.0], COPPER);
    g.ball([x + 3.6, out ? 0 : 1.4, z + 0.3], [0.6, 1.2, 1.2], heal || p.name === 'strike' ? SIGNAL : INK);
    g.part().joint([-3.2, 2.6, 0.6], [0, 5.0, z - 2.4], [x, 1.9, z - 0.6], [0.55, 0.55, 0.55], INK); // 호스
  });
};

/** 조장: 높은 안테나와 한쪽 어깨 망토. 집중 사격을 지시할 때 왼팔을 뻗는다. 단계 1 = 물러남 */
export const leader: Draw = (g, p, t) => {
  const flee = t.stage === 1;
  const w = 1.08;
  person(g, p, t, { w, flee, hem: 2.1 }, () => {
    // 왼 어깨를 덮고 등으로 흐르는 먹색 망토, 구리 단
    const sway = isMove(p) ? Math.cos(gait(p)) * 0.6 : 0;
    g.part();
    for (let i = 0; i <= 7; i++) {
      const k = i / 7;
      g.ball([-1.4 - k * (flee ? 4 : 2) + sway * k, -2.2 - k * 1.0, 5.6 - k * 8.6], [1.9 + k * 0.5, 2.7 + k * 0.7, 0.95], i === 7 ? COPPER : INK);
    }
    // 등짐과 안테나
    g.part().box([-3.4, 1.8, 3.4], [1.3, 1.7, 2.4], INK);
    g.limb([-3.6, 2.4, 5], 0.5, [-4.6, 3.0, 19], 0.45, COPPER);
    g.ball([-4.6, 3.0, 19.6], 1.15, CRIMSON);
    if (flee) return run(g, p, w);
    if (p.name === 'wind' || p.name === 'strike') {
      arm(g, 1, [2.8, 2.6, 2.6], w);
      g.part().at([3.0, 2.6, 3.0], { pitch: -0.1 }, () => carbine(g, 6.4));
      const reach = p.name === 'strike' ? 7.2 : 5.2 + p.k * 1.6;
      g.part().limb([0.2, -3.4, 4.9], 1.3, [reach, -1.6, 6.6], 1.0, COAT);
      g.limb([reach, -1.6, 6.6], 0.95, [reach + 1.8, -1.4, 6.8], 0.6, INK); // 가리키는 손
      return;
    }
    weapon(g, p, w, { reach: 3.2 }, () => carbine(g, 6.4));
  });
};

/** 수석 응답자: 등에 진 큰 접시 신호기. 단계 0 = 접시를 눕히고 직접 싸움, 1 = 접시를 세워 무리를 부름 */
export const chief: Draw = (g, p, t) => {
  const on = t.stage === 1;
  const w = 1.16;
  g.at([0, 0, 0], { scale: 1.42 }, () =>
    person(g, p, t, { w, hem: 2.4 }, () => {
      for (const q of [-1, 1]) {
        // 각진 어깨판, 목에서 무릎까지 내려온 먹색 띠
        g.part().box([-0.1, q * 4.2, 5.4], [1.8, 1.4, 0.7], INK);
        g.box([-0.1, q * 5.5, 5.5], [1.8, 0.4, 0.9], COPPER);
        g.part().limb([2.3, q * 1.3, 5.2], 0.65, [3.1, q * 1.5, -4.4], 0.65, INK);
      }
      g.part().box([-3.2, 0, 3.4], [1.4, 2.6, 3.0], INK);
      g.limb([-3.8, 0, 5.4], 0.8, [-4.6, 0, on ? 10.6 : 8], 0.8, COPPER);
      const spin = isMove(p) ? gait(p) : 0;
      // 접시: 켜면 머리 뒤에 둥글게 서고, 끄면 등 뒤로 눕는다
      g.at([-4.8, 0, on ? 10.8 : 6.6], { pitch: on ? -0.18 : -1.15 }, () => {
        const r = on ? 7 : 5.4;
        g.part().ball([0, 0, 0], [0.8, r, r], on ? COAT : INK);
        for (let i = 0; i < 26; i++) {
          const b = (i / 26) * TAU;
          g.ball([0.4, Math.cos(b) * r, Math.sin(b) * r], 0.75, COPPER);
        }
        if (on) {
          for (let i = 0; i < 6; i++) {
            const b = (i / 6) * TAU + spin / 6;
            g.ball([0.9, Math.cos(b) * 4.9, Math.sin(b) * 4.9], 0.85, CRIMSON);
          }
        }
      });
      if (on && p.name !== 'die') {
        // 두 팔을 벌려 신호를 맞는다
        const lift = isMove(p) ? Math.sin(gait(p)) * 0.5 : 0;
        for (const q of [-1, 1] as const) arm(g, q, [2.6, q * 7.2, 6.4 + lift], w, 0.2);
        return;
      }
      weapon(g, p, w, { reach: 4, aimZ: 2.6 }, () => {
        g.box([1.2, 0, 0], [3.0, 1.15, 1.3], INK);
        g.limb([4.0, 0, 0.3], 1.2, [8.4, 0, 0.3], 1.2, INK);
        for (const x of [5.2, 7]) g.ball([x, 0, 0.3], [0.5, 1.45, 1.45], COPPER);
        g.ball([8.8, 0, 0.3], [0.7, 1.5, 1.5], COPPER);
      });
    }),
  );
};

export const RIVAL_MATERIALS: Record<'coat' | 'ink' | 'copper' | 'visor' | 'signal', Material> = { coat: COAT, ink: INK, copper: COPPER, visor: VISOR, signal: SIGNAL };

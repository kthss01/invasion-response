// 강습·공중·침투 계통: 강습체·돌파체·선봉 돌파체(챕터 1 보스), 강하체·중강하체, 의태체·포박체.
import { CRIMSON, FLAME, PLASMA, RED, TAU, VETERAN, gait, isMove, legs, stance, topple, vines, type Draw, type Pose } from './body';
import { glow, mat, type Material, type Rig, type Vec } from './raster';

const HIDE = mat('#2e241c', '#4a3a2e', '#7a6250', '#a88c74');
const RUST = mat('#2e0a10', '#4e121b', '#7a1f2b', '#b03c48');
const SHELL = mat('#3a0a1c', '#5c1230', '#a3214f', '#e04a78');
const LIMB = mat('#2a0814', '#450f24', '#7a1a3c', '#a83458');
const GUNMETAL = mat('#17191e', '#272a31', '#40454f', '#646b78');
const BLAZE = glow('#ff6a3a', '#fff0c2');
const VISOR = glow('#fff0c2', '#ffffff');
const WINGBONE = mat('#50586a', '#6b7484', '#8f99a8', '#c0c8d4');
const WING = mat('#3a3f50', '#535a6e', '#7a8298', '#a6aec0');
const VENOM = glow('#b8c94a', '#e8f0a0');
const BEAST = mat('#3c342b', '#5e5244', '#8a7a66', '#b8a78e');
const MANTA = mat('#3a243e', '#5a3a5e', '#8a6a8e', '#b898bc');
const EYE = glow('#ffb3ff', '#ffffff');

/** 강습체: 앞으로 숙인 두꺼운 몸, 등의 관 모양 탄창 둘, 오른팔의 굵은 3구 화기. 단계 1 = 투척(왼팔로 투척탄을 치켜들었다 던짐), 2 = 포효(두 팔을 벌리고 얼굴판과 관이 붉게 달아오름) */
export const trooper: Draw = (g, p, t) => {
  const a = gait(p);
  const lob = t.stage === 1 && p.name === 'wind';
  const thrown = t.stage === 1 && p.name === 'strike';
  const roar = t.stage === 2 && isMove(p);
  const aim = !lob && !thrown && (p.name === 'wind' || p.name === 'strike');
  const bob = isMove(p) ? Math.abs(Math.sin(a)) * 0.9 : 0;
  stance(g, p, 0, () => {
    legs(g, p, { hip: 7, width: 2.6, stride: 2.9, lift: 1.9, r: 1.7, knee: 1.2, foot: 1.8 }, HIDE, GUNMETAL);
    g.at([0, 0, bob], {}, () => {
      g.part().ball([0.4, 0, 10.6], [3.6, 4.4, 4.2], HIDE);
      g.part().ball([1.8, 0, 11.6], [2.9, 4.0, 3.0], t.elite ? VETERAN : GUNMETAL);
      for (const s of [-1, 1]) {
        g.part().limb([-2.6, s * 2.2, 11], 1.5, [-4.6, s * 3.0, 18], 1.2, GUNMETAL);
        g.ball([-4.7, s * 3.05, 18.6], t.stage === 2 ? 1.6 : 1.1, t.stage === 2 ? RED : PLASMA);
        g.part().ball([0.2, s * 5.0, 13.4], [2.5, 2.2, 2.2], t.elite ? VETERAN : HIDE);
      }
      // 왼팔
      const hand: Vec = t.stage === 1 && isMove(p) ? [2.4, -6.6, 14] : lob ? [-1.6 + p.k, -6.4, 19 + p.k] : thrown ? [7.6, -4.4, 12] : roar ? [2.6, -9.6, 15 + Math.sin(a)] : aim ? [7.4, 2.4, 10.6] : [4.4, -4.0, 8 + (isMove(p) ? Math.sin(a) : 0)];
      g.part().joint([0.4, -5, 13], [lob ? -0.4 : 2.4, roar ? -8 : -6.6, lob ? 15.4 : roar ? 11.4 : 10], hand, [1.5, 1.3, 1.2], HIDE);
      if (lob || (t.stage === 1 && isMove(p))) g.ball([hand[0], hand[1], hand[2] + 2.2], 1.9, PLASMA);
      // 오른팔 화기
      const kick = p.name === 'hurt' ? 2 : aim ? 1.4 : 0;
      g.part().joint([0.4, 5, 13], [2.4, 6.4, 10], [4.6, 5.2, 9.6 + kick], [1.5, 1.4, 1.5], HIDE);
      g.part().limb([4.4, 5.0, 9.8 + kick], 2.1, [9.0, 4.6, 9.8 + kick], 1.6, GUNMETAL);
      const n = t.elite ? 5 : 3;
      for (let i = 0; i < n; i++) g.ball([10.4, 4.6 + Math.cos((i / n) * TAU) * 1.3, 9.8 + kick + Math.sin((i / n) * TAU) * 1.3], 0.65, PLASMA);
      // 목 없이 파묻힌 얼굴판
      g.part().ball([3.0, 0, 15.4], [2.4, 2.7, 2.0], HIDE);
      g.limb([5.0, -1.7, 15.6], roar ? 1.1 : 0.7, [5.0, 1.7, 15.6], roar ? 1.1 : 0.7, RED);
      if (t.nest) vines(g, 13, 3.6, 3);
    });
  });
};

interface BreakerSpec {
  shell: Material;
  limb: Material;
  /** 껍질 판 수 (단계마다 줄어든다) */
  plates: number;
  crack: Material | null;
  tail: boolean;
  horns: boolean;
}

/**
 * 갑충형 돌진체: 뒷몸은 낮고 어깨가 높다. 망치 앞다리로 땅을 짚으며 네발로 걷고,
 * 돌진 준비 때 뒷다리를 굽히고 몸을 뒤로 당기며 망치를 모은다. 단위 = 반지름 10px 기준
 */
function hammerBeast(g: Rig, p: Pose, s: BreakerSpec): void {
  const a = gait(p);
  const wind = p.name === 'wind';
  const dash = p.name === 'strike';
  const heave = isMove(p) ? Math.sin(a * 2) * 0.35 : 0;
  // 뒷다리 두 쌍
  for (const sy of [-1, 1]) {
    for (const k of [0, 1]) {
      const f = a + (sy > 0 ? Math.PI : 0) + k * 1.8;
      const sw = isMove(p) ? Math.cos(f) * 1.6 : dash ? -2.5 : 0;
      const up = isMove(p) ? Math.max(0, Math.sin(f)) * 1.1 : 0;
      g.part().joint([-2 - k * 3.4, sy * 3.4, 5], [-2 - k * 4 + sw * 0.4, sy * 6.8, 5.6 + up], [-2.4 - k * 4.4 + sw, sy * 7.6, 0.8 + up], [1.3, 1.1, 0.8], s.limb);
    }
  }
  const crouch = wind ? -0.9 - p.k * 0.5 : 0;
  g.at([wind ? -1.4 - p.k : dash ? 1.6 : 0, 0, crouch + heave], { pitch: wind ? -0.16 : dash ? 0.16 : 0 }, () => {
    if (s.tail) {
      g.part().limb([-7, 0, 6.6], 2.4, [-11.4, 0, 8.6], 1.4, s.shell);
      g.limb([-11.4, 0, 8.6], 1.3, [-13.4, 0, 11.6], 0.7, s.limb);
    }
    g.part().ball([-3.4, 0, 6.6], [5.4, 5.2, 4.2], s.limb);
    g.part().ball([2.6, 0, 8.4], [4.6, 5.8, 4.8], s.limb);
    // 등껍질: 앞이 높고 뒤로 겹친다
    for (let i = 0; i < 3; i++) {
      if (i >= s.plates) {
        if (s.crack) g.part().ball([-5.2 + i * 3.6, 0, 9.6 + i * 1.4], [2.2, 3.4, 1.9], s.crack);
        continue;
      }
      g.part().ball([-5.0 + i * 3.6, 0, 8.6 + i * 1.6], [3.9, 5.8 + i * 0.5, 4.2 + i * 0.35], s.shell);
      if (s.crack && (wind || dash || s.plates < 3)) for (const y of [-2.6, 0, 2.6]) g.part().limb([-6.0 + i * 3.6, y * 0.8, 12.4 + i * 1.8], 0.5, [-3.6 + i * 3.6, y, 13.0 + i * 1.8], 0.5, s.crack);
    }
    if (s.horns) for (const y of [-1, 1]) g.part().limb([3.6, y * 3.8, 13.4], 1.2, [5.4, y * 6.4, 18], 0.6, s.limb);
    // 묻힌 머리와 눈띠
    g.part().ball([6.8, 0, 8.0], [2.8, 3.1, 2.5], s.limb);
    g.limb([9.2, -2.0, 8.6], 0.75, [9.2, 2.0, 8.6], 0.75, VISOR);
    for (const y of [-1, 1]) g.part().limb([8.4, y * 1.4, 6.2], 0.8, [10.8, y * 0.7, 5.0], 0.5, s.shell);
  });
  // 망치 앞다리: 땅을 짚고 번갈아 내디딘다. 준비 때 모아 치켜들고, 돌진 때 앞으로 내민다
  for (const sy of [-1, 1]) {
    const f = a + (sy > 0 ? 0 : Math.PI);
    const sw = isMove(p) ? Math.cos(f) * 2.2 : 0;
    const up = isMove(p) ? Math.max(0, Math.sin(f)) * 2.4 : wind ? 5.5 + p.k * 2.5 : dash ? 1.6 : p.name === 'die' ? 1 : 0;
    const x = wind ? 5.6 : dash ? 11.6 : 7.4 + sw;
    const y = sy * (wind ? 4.2 : dash ? 4.4 : 7.8);
    g.part().joint([2.8, sy * 5.6, 10], [4.6 + sw * 0.4, sy * 9.0, 9.4 + up * 0.6], [x, y, 3.4 + up], [2.0, 1.7, 1.6], s.limb);
    g.part().at([x + 0.4, y, 2.7 + up], { yaw: wind ? 0 : sy * 0.12, pitch: wind ? -0.35 : 0 }, () => {
      g.ball([0, 0, 0], [2.6, 3.0, 2.9], s.shell);
      g.ball([1.5, 0, -0.2], [1.8, 2.7, 2.5], s.limb);
    });
  }
}

/** 돌파체: 망치 앞다리 갑충. stage 1 = 표적을 고정해 등 균열이 진홍으로 탄다. 2 = 같은 몸에 진홍 테 (catalog 의 rim, 1과 번갈아 맥동) */
export const breaker: Draw = (g, p, t) => {
  topple(g, p, 10, () => hammerBeast(g, p, { shell: RUST, limb: LIMB, plates: (t.stage ?? 0) > 0 ? 2 : 3, crack: (t.stage ?? 0) > 0 || p.name === 'wind' ? CRIMSON : null, tail: false, horns: !!t.elite }));
};

/** 선봉 돌파체(챕터 1 보스). 단계 0 온전한 껍질 → 1 앞판이 깨져 불씨가 샘 → 2 껍질을 거의 잃고 속이 타오름 */
export const vanguardBreaker: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  topple(g, p, 20, () =>
    g.at([0, 0, 0], { scale: 2 }, () => {
      hammerBeast(g, p, { shell: SHELL, limb: LIMB, plates: 3 - stage, crack: stage > 0 || p.name === 'wind' ? BLAZE : null, tail: stage < 2, horns: true });
      if (stage > 0) g.part().ball([5.2, stage > 1 ? 0 : 2.6, 12.6], [1.8, 1.4 + stage * 0.8, 1.5], BLAZE);
      if (stage > 1) for (const y of [-1, 1]) g.part().limb([1.4, y * 3, 13], 0.8, [-0.8, y * 4.6, 17.4], 0.5, BLAZE);
    }),
  );
};

/** 막 날개 한 쌍. span = 펼친 폭, up = 끝이 올라간 정도, sweep = 뒤로 젖힘 */
function wings(g: Rig, z: number, span: number, up: number, sweep: number, r: number): void {
  for (const s of [-1, 1]) {
    const tip: Vec = [-sweep, s * span, z + up];
    const mid: Vec = [1.0 - sweep * 0.2, s * span * 0.5, z + up * 0.7 + 1];
    g.part();
    // 뼈대 사이를 납작한 막으로 채운다
    for (let i = 0; i <= 5; i++) {
      const k = i / 5;
      const y = s * (1.4 + (span - 1.6) * k);
      const drop = (k > 0.5 ? (1 - k) * 2 : k * 2) * 1.0;
      g.limb([0.8 - sweep * k, y, z + up * k + drop], r * 0.7, [-3.6 - sweep * k * 0.6 + (i % 2) * 1.4, y, z + up * k * 0.7 - 0.8], r * 0.55, WING);
    }
    g.part().joint([0.6, s * 1.2, z], mid, tip, [r, r * 0.9, r * 0.6], WINGBONE);
  }
}

/** 강하체: 박쥐형 막 날개. stage 0 날갯짓 → 1 높이 떠오름 → 2 착지 뒤 날개를 접고 웅크림 */
export const glider: Draw = (g, p, t) => {
  const st = t.stage ?? 0;
  const flap = isMove(p) ? Math.cos(gait(p)) : p.name === 'wind' ? 1 : -0.4;
  stance(g, p, st === 2 ? 0 : st === 1 ? 11 : 6 + flap * -0.8, () => {
    if (st === 2) wings(g, 5.6, 4.0, 3.4, 3.4, 1.0);
    else wings(g, 5, 10.5, st === 1 ? 3 + flap : flap * 4.2, 2.0, 0.95);
    g.part().ball([0, 0, 4.4], [2.6, 1.9, 2.5], WINGBONE);
    for (const s of [-1, 1]) {
      g.part().joint([-0.6, s * 1.2, 2.8], [st === 2 ? 1.6 : -1.4, s * 1.6, 1.4], [st === 2 ? 0.6 : -3.4, s * 1.4, st === 2 ? 0.6 : -0.6], [0.8, 0.7, 0.6], WINGBONE);
      if (st !== 2) g.part().limb([-2.6, s * 0.9, 4.2], 0.9, [-5.0 - (flap > 0 ? 1.4 : 0), s * 1.1, 3.4], 0.5, FLAME);
    }
    g.part().ball([2.6, 0, 7.0], [2.3, 2.1, 1.7], WINGBONE);
    for (const s of [-1, 1]) {
      g.ball([4.4, s * 0.9, 7.2], 0.65, VENOM);
      g.part().limb([1.6, s * 1.4, 8.2], 0.7, [0.2, s * 2.4, 10.8], 0.5, WINGBONE);
    }
    if (t.elite) {
      g.part().ball([0.8, 0, 6.0], [2.9, 2.7, 1.9], VETERAN);
      for (const s of [-1, 1]) g.part().limb([2.2, s * 1.6, 8.6], 0.9, [0.4, s * 3.4, 12.4], 0.6, VETERAN);
    }
  });
};

/** 중강하체: 날개에 장갑판을 덧대고 배 아래 투척탄 주머니 둘을 매단 큰 몸 */
export const heavyGlider: Draw = (g, p, t) => {
  glider(g, p, { ...t, elite: false });
  const st = t.stage ?? 0;
  if (p.name === 'die') return;
  const h = st === 2 ? 0 : st === 1 ? 11 : 6;
  g.at([0, 0, h], {}, () => {
    g.part().ball([0.4, 0, 5.4], [3.4, 2.9, 2.4], GUNMETAL);
    for (const s of [-1, 1]) {
      if (st !== 2) for (const k of [0, 1]) g.part().ball([0.2 - k, s * (4.6 + k * 3.2), 6 + k * 0.6], [2.0, 1.6, 1.0], GUNMETAL);
      g.part().ball([0.6, s * 1.9, 1.8], 1.7, PLASMA);
    }
  });
};

/** 의태체(드러난 모습): 길고 낮은 네발 짐승. 등뼈 돌기와 목 아래 독 주머니. 준비 때 목을 젖히고 주머니가 부푼다 */
export const mimic: Draw = (g, p, t) => {
  const a = gait(p);
  const swell = p.name === 'wind' ? 0.6 + p.k * 0.9 : 0;
  topple(g, p, 6, () => {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const f = a + (sx * sy > 0 ? 0 : Math.PI);
        const sw = isMove(p) ? Math.cos(f) * 2.4 : 0;
        const up = isMove(p) ? Math.max(0, Math.sin(f)) * 1.4 : 0;
        const x = sx > 0 ? 3.8 : -4.2;
        const hip = sx > 0 ? 6.8 : 5.0;
        g.part().joint([x, sy * 1.7, hip], [x + (sx > 0 ? 1.2 : -1.6) + sw * 0.4, sy * 2.8, hip * 0.62 + up], [x + sw + (sx > 0 ? 1.4 : 0.2), sy * 2.6, 0.7 + up], [1.1, 0.85, 0.7], BEAST);
      }
    }
    g.part().limb([-4.4, 0, 5.4], 1.9, [3.6, 0, 7.4], 2.3, BEAST);
    for (let i = 0; i < 4; i++) g.part().limb([-4 + i * 2.4, 0, 7 + i * 0.5], 0.8, [-5 + i * 2.4, 0, 9.8 + i * 0.7], 0.5, t.elite ? VETERAN : BEAST);
    g.part().limb([-5.6, 0, 5.4], 0.9, [-9.4, 0, 7.4], 0.5, BEAST);
    const neck = p.name === 'wind' ? [4.0, 12.4] : p.name === 'strike' ? [9.4, 7.6] : [7.0, 10];
    g.part().limb([4, 0, 8], 1.5, [neck[0], 0, neck[1]], 1.2, BEAST);
    g.part().ball([5.4, 0, 6.6], 1.5 + swell, VENOM);
    g.part().ball([neck[0] + 1.2, 0, neck[1] + 0.3], [2.3, 1.7, 1.4], BEAST);
    for (const s of [-1, 1]) g.ball([neck[0] + 2.6, s * 0.9, neck[1] + 0.9], 0.6, VENOM);
  });
};

/** 포박체: 바닥 위를 미끄러지는 가오리 막과 두 갈래 꼬리. stage 1 = 꼬리로 감아 조이는 중 */
export const grappler: Draw = (g, p, t) => {
  const a = gait(p);
  const grab = (t.stage ?? 0) > 0 || p.name === 'strike';
  stance(g, p, 4 + (isMove(p) ? Math.sin(a) * 0.5 : 0), () => {
    g.part().ball([0, 0, 3], [4.0, 3.2, 1.7], MANTA);
    for (const s of [-1, 1]) {
      for (let i = 1; i <= 5; i++) {
        const w = Math.sin(a - i * 0.8) * (isMove(p) ? 1.3 : 0.3) + (grab ? -i * 0.7 : 0);
        g.ball([0.6 - i * 0.55, s * (1.6 + i * 1.35), 3 + w], [3.4 - i * 0.48, 1.4, 0.95], MANTA);
      }
      const tipX = grab ? 6.4 : -11;
      g.part().joint([-3, s * 1.0, 3], [grab ? -4 : -7, s * (grab ? 6 : 1.8), grab ? 8 : 3.6], [tipX, s * (grab ? 2.4 : 3.6 + Math.sin(a) * 1.2), grab ? 7 : 2.6], [0.95, 0.8, 0.6], MANTA);
      g.ball([tipX, s * (grab ? 2.4 : 3.6 + Math.sin(a) * 1.2), grab ? 7 : 2.6], 0.75, EYE);
      g.part().ball([3.4, s * 1.2, 3.7], 0.75, EYE);
    }
    if (t.elite) g.part().ball([-0.4, 0, 4.4], [2.6, 1.7, 0.9], VETERAN);
  });
};

// 기갑병의 장면 (mech.ts 의 모듈과 흔적, 타고난 막아서기 mech_guard, 기관포 mech_gun). 주황 불꽃과 강철색.
// 슈트는 크고 묵직하다: 멈칫(준비 자세) → 내리침의 두 박자로 움직이고, 대원보다 앞(오른쪽)에 선다.
// 흔적 일곱은 늘 듣는 능력이라 "막아 낸 공격(육각 방패)"과 "그대로 받는 피해(큰 빨간 고리)"를 한 장면에서 견준다.
// 횟수와 각도(막아서기의 등, 유탄 수, 불길 자리, 불길과 기뢰 파편의 폭)는 MECH_BALANCE 에서 읽는다.
import {
  INK,
  blastAt,
  bolt,
  box,
  cellsBar,
  crack,
  ease,
  easeOut,
  firingAt,
  foe,
  gunTip,
  guardRing,
  hash,
  healCross,
  hexFlash,
  inOrder,
  lerp,
  line,
  lob,
  mechLook,
  mechSpot,
  mechWalk,
  pellets,
  polyRing,
  puff,
  pushArrow,
  ringAt,
  scorch,
  shockRing,
  smooth,
  sparks,
  speedLines,
  stream,
  stunStars,
  within,
  type MechOpt,
  type SceneArt,
  type Stage,
} from '../stage';
import { MECH_BALANCE } from '../../../content/mech';

const TAU = Math.PI * 2;

const FIST = mechLook({ stage: 1, classId: 'assault', modules: ['mech_charge_punch'] });
const FLAMER = mechLook({ stage: 1, classId: 'heavy', modules: ['mech_flamer'] });
const GUARD = mechLook({ stage: 2, classId: 'heavy', modules: ['mech_charge_punch'] });
const GUN = mechLook({ stage: 1, classId: 'heavy' });
const GRENADE = mechLook({ stage: 2, classId: 'heavy', modules: ['mech_flamer', 'mech_grenade'] });
const MIST = mechLook({ stage: 2, classId: 'support', modules: ['mech_charge_punch', 'mech_repair_mist'] });
const MINES = mechLook({ stage: 3, classId: 'heavy', modules: ['mech_flamer', 'mech_grenade', 'mech_mines'] });
const SHOCK = mechLook({ stage: 3, classId: 'assault', modules: ['mech_charge_punch', 'mech_repair_mist', 'mech_shock'] });
const TRACE_ASSAULT = mechLook({ stage: 2, classId: 'assault', modules: ['mech_charge_punch'] });
const TRACE_INFANTRY = mechLook({ stage: 2, classId: 'infantry' });
const TRACE_ROCKETEER = mechLook({ stage: 2, classId: 'rocketeer', modules: ['mech_flamer'] });
const TRACE_ENGINEER = mechLook({ stage: 2, classId: 'engineer', modules: ['mech_charge_punch'] });
const TRACE_HEAVY = mechLook({ stage: 2, classId: 'heavy', modules: ['mech_flamer'] });
const TRACE_SNIPER = mechLook({ stage: 2, classId: 'sniper' });
const TRACE_SUPPORT = mechLook({ stage: 2, classId: 'support', modules: ['mech_charge_punch'] });

/** 고리의 이음매를 감춘다: 처음 0.25초에 나타나고 마지막 0.3초에 사라진다 (적에게 건다) */
const seam = (t: number, loop: number): number => Math.min(ease(t, 0, 0.25), 1 - ease(t, loop - 0.3, loop));

/** 굵은 점으로 찍는 호. 타원(squash)으로 눕혀 바닥에 붙인다 */
function arc(s: Stage, color: string, x: number, y: number, r: number, a0: number, a1: number, dot = 2, squash = 0.7): void {
  const n = Math.max(6, Math.ceil((r * (a1 - a0)) / 1.5));
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    box(s, color, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * squash), dot, dot);
  }
}

/** 받은 피해: 빨간 고리. big 은 그대로 받은 것, 아니면 줄어든 것(작고 가늘다) */
function hurt(s: Stage, x: number, y: number, k: number, big: boolean): void {
  if (k <= 0 || k >= 1) return;
  const r = (big ? 17 : 6) * (0.35 + 0.65 * easeOut(k));
  s.globalAlpha = 1 - k * k;
  arc(s, INK.risk, x, y, r, 0, TAU, big ? 2 : 1, 1);
  if (big) arc(s, INK.white, x, y, r * 0.7, 0, TAU, 1, 1);
  s.globalAlpha = 1;
  if (big) sparks(s, x, y, k, INK.risk, 9, 15);
}

/** 막아 낸 공격: 색을 입힌 작은 육각 방패가 받아 낸다 (칸 규칙에서 흔적은 "몇 번에 한 번 막는다"). k 0→1 */
function softHit(s: Stage, x: number, y: number, k: number, color: string): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = k > 0.55 ? (1 - k) / 0.45 : 1;
  polyRing(s, INK.dark, x, y, 9, 6, 0, 4);
  polyRing(s, k < 0.15 ? INK.white : color, x, y, 9, 6, 0, 2);
  s.globalAlpha = 1;
}

/** 다가와서 때리는 적: (cx, cy) 가 맞붙는 자리. hits 의 시각마다 준비 → 타격 → 움찔 */
function striker(s: Stage, cx: number, cy: number, t: number, o: { i: number; hits: readonly number[]; side?: 1 | -1; dieAt?: number }): void {
  const side = o.side ?? 1;
  const dir = side > 0 ? 4 : 0;
  if (o.dieAt !== undefined && t >= o.dieAt) {
    const u = (t - o.dieAt) / 0.45;
    if (u < 1) s.alien('chaser', cx + side * 7 * easeOut(u), cy, { act: 'die', k: u, flash: u < 0.18, dir });
    return;
  }
  const arrive = o.hits[0] - 0.25;
  if (t < arrive) {
    s.alien('chaser', cx + side * lerp(24, 0, smooth(ease(t, arrive - 0.55, arrive))), cy, { act: 'move', k: t * 2 + o.i * 0.3, dir });
    return;
  }
  const h = o.hits.find((at) => within(t, at - 0.25, at + 0.42));
  if (h === undefined) s.alien('chaser', cx, cy, { act: 'move', k: 0, dir });
  else if (t < h) s.alien('chaser', cx + side * 2, cy, { act: 'wind', k: (t - h + 0.25) / 0.25, dir });
  else if (t < h + 0.16) s.alien('chaser', cx - side * 3, cy, { act: 'strike', k: 0, dir });
  else s.alien('chaser', cx + side * 5 * (1 - ease(t, h + 0.16, h + 0.42)), cy, { act: 'hurt', k: 0, dir });
}

/** 막아서기의 어깨 등 n 칸 (켜진 수 lit). (x, y) 는 줄의 가운데 위. flash 면 방금 켜진 칸이, 다 찼으면 모두가 하얗다 */
function lamps(s: Stage, x: number, y: number, n: number, lit: number, flash: boolean): void {
  const x0 = Math.round(x - (n * 6 - 1) / 2);
  box(s, INK.dark, x0 - 1, y - 1, n * 6 + 1, 6);
  for (let i = 0; i < n; i++) {
    const white = flash && (i === lit - 1 || lit >= n);
    box(s, i >= lit ? '#3b3540' : white ? INK.white : INK.fire, x0 + i * 6, y, 5, 4);
    if (i < lit && !white) box(s, INK.fireCore, x0 + i * 6 + 1, y + 1, 2, 1);
  }
}

/** 기뢰가 바깥쪽으로 길게 뿜는 파편. k 0→1 */
function spray(s: Stage, x: number, y: number, angle: number, len: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  if (k < 0.2) s.disc(INK.white, x, y, 7);
  s.globalAlpha = 1 - k * k;
  s.disc(INK.fire, x, y, 7 * (1 - k));
  const [cx, cy] = [Math.cos(angle), Math.sin(angle) * 0.8];
  // 뿜는 쪽으로 뻗는 불줄기 (둥근 폭발과 달리 한쪽으로 길다)
  if (k < 0.5) {
    const reach = len * 0.7 * easeOut(k * 2.4);
    line(s, INK.fireDeep, x, y, x + cx * reach, y + cy * reach, 5);
    line(s, INK.fire, x, y, x + cx * reach * 0.85, y + cy * reach * 0.85, 3);
    line(s, INK.fireCore, x, y, x + cx * reach * 0.6, y + cy * reach * 0.6, 1);
  }
  for (let j = 0; j < 13; j++) {
    const a = angle + (j / 12 - 0.5) * MECH_BALANCE.mines.halfAngle * 2;
    const d = len * easeOut(k * 1.4) * (0.55 + hash(j + 21) * 0.5);
    const [ux, uy] = [Math.cos(a), Math.sin(a) * 0.8];
    line(s, j % 3 ? INK.fire : INK.fireCore, x + ux * Math.max(3, d - 11), y + uy * Math.max(3, d - 11), x + ux * d, y + uy * d, j % 2 ? 2 : 1);
    box(s, INK.white, x + ux * d, y + uy * d, 1, 1);
  }
  s.globalAlpha = 1;
  puff(s, x, y - 2, 6, k);
}

/** 내리치기: lift 에 치켜들고 slam 에 내리친다 (멈칫 → 내리침) */
const slamPose = (t: number, lift: number, slam: number): MechOpt => (within(t, lift, slam) ? { pose: 'slam', i: 0 } : within(t, slam, slam + 0.5) ? { pose: 'slam', i: 1 } : { pose: 'idle' });

/** 기관포 사격 자세 */
const cannon = (t: number, on: boolean): { pose: 'fire' | 'idle'; i: number; firing: boolean } => (on ? { pose: 'fire', i: Math.floor(t * 16) % 2, firing: true } : { pose: 'idle', i: 0, firing: false });

/** 튀어나오는 탄피 */
function casings(s: Stage, x: number, y: number, t: number, from: number, to: number): void {
  for (let j = 0; from + j * 0.09 < to; j++) {
    const u = (t - from - j * 0.09) / 0.4;
    if (u <= 0 || u >= 1) continue;
    const [px, py] = lob(x - 8, y - 2, x - 15 - hash(j) * 7, y + 9, u, 9);
    box(s, INK.dark, px - 1, py - 1, 4, 3);
    box(s, '#e8c25a', px, py, 2, 1);
  }
}

export const MECH_SCENES: readonly SceneArt[] = [
  {
    // 막아서기: 막을 때마다 어깨 등이 하나씩 켜지고, 넷(MECH_BALANCE.guard.charge)이 다 차면 앞쪽 반원을 내리쳐 밀어내고 멈춘다
    id: 'mech_guard',
    loop: 3.6,
    still: 2.24,
    draw(s, t) {
      const [x, g] = [50, 68];
      const need = MECH_BALANCE.guard.charge;
      /** 막는 시각: 0.55초부터 1.6초까지 고르게 */
      const blocks = Array.from({ length: need }, (_, i) => 0.55 + (i * 1.05) / Math.max(1, need - 1));
      const [lift, slam] = [1.8, 2.1];
      const lit = t >= slam + 0.25 ? 0 : blocks.filter((b) => t >= b).length;
      if (t >= slam) crack(s, x + 30, g - 2, 24, ease(t, slam, slam + 0.15), 5);
      // 앞의 둘이 번갈아 친다 (셋째 값: 0 짝수 번째, 1 홀수 번째, -1 치지 않는다)
      const pack = [[80, 62, 0], [83, 76, 1], [96, 52, -1], [100, 67, -1], [98, 83, -1], [113, 60, -1]] as const;
      s.soldier('sniper', 14, 56, t, { gun: 'sniperRifle' });
      const fade = seam(t, 3.6);
      const stars: [number, number][] = [];
      for (const [i, [cx, cy, turn]] of pack.entries()) {
        s.globalAlpha = fade;
        if (t < slam + 0.03) {
          const arrive = 0.4 + i * 0.04;
          const px = lerp(cx + 26, cx, smooth(ease(t, 0, arrive)));
          const b = turn < 0 ? undefined : blocks.find((at, n) => n % 2 === turn && within(t, at - 0.22, at + 0.16));
          if (b !== undefined && t < b) s.alien('chaser', px + 2, cy, { act: 'wind', k: (t - b + 0.22) / 0.22 });
          else if (b !== undefined) s.alien('chaser', px - 3, cy, { act: 'strike', k: 0 });
          else s.alien('chaser', px, cy, { act: 'move', k: t < arrive ? t * 2 + i * 0.3 : 0 });
        } else {
          const u = t - slam;
          const out = easeOut(u / 0.35);
          const [px, py] = [cx + (32 + hash(i) * 8) * out, cy + (cy - 66) * 0.45 * out];
          s.alien('chaser', px, py, { act: u < 0.3 ? 'hurt' : 'move', k: 0, flash: u < 0.1 });
          if (within(u, 0.3, 1.1)) stars.push([px, py - 21]);
        }
      }
      s.globalAlpha = 1;
      const hit = blocks.some((b) => within(t, b, b + 0.07));
      s.mech(GUARD, x, g, t, { ...slamPose(t, lift, slam), flash: hit });
      s.soldier('support', 16, 82, t);
      for (const [px, py] of stars) stunStars(s, px, py, t);
      // 막는 순간: 몸 앞의 육각 방패 (위아래로 번갈아)
      for (const [i, b] of blocks.entries()) {
        hexFlash(s, x + 26, g - 14 + (i % 2) * 7, 12, ease(t, b, b + 0.34));
        sparks(s, x + 27, g - 12 + (i % 2) * 7, ease(t, b, b + 0.3), INK.white, 6, 8);
      }
      lamps(s, x + 2, g - 42, need, lit, blocks.some((b) => within(t, b, b + 0.12)) || within(t, slam, slam + 0.1));
      // 내리침: 앞으로 열린 반원
      const k = ease(t, slam, slam + 0.55);
      if (k > 0 && k < 1) {
        s.globalAlpha = 1 - k * k;
        arc(s, INK.fire, x + 22, g - 4, 56 * easeOut(k), -1.35, 1.35, k < 0.5 ? 3 : 2);
        arc(s, INK.white, x + 22, g - 4, 46 * easeOut(k), -1.2, 1.2, 1);
        s.globalAlpha = 1;
      }
      sparks(s, x + 30, g - 6, ease(t, slam, slam + 0.45), INK.fireCore, 14, 30);
    },
  },
  {
    // 기관포: 굵은 총구 불꽃과 예광탄이 줄지은 무리를 차례로 쓰러뜨린다
    id: 'mech_gun',
    loop: 2.8,
    still: 1.05,
    draw(s, t) {
      const [x, g] = [32, 66];
      const [mx, my] = mechSpot(x, g, 'muzzle');
      const [from, per] = [0.3, 0.24];
      const pack = [[92, 60], [102, 74], [108, 50], [118, 64], [126, 78], [132, 54], [142, 68], [150, 58]] as const;
      const fade = seam(t, 2.8);
      const hits: [number, number, number][] = [];
      for (const [i, [px, py]] of pack.entries()) {
        const hitAt = from + i * per + 0.22;
        s.globalAlpha = fade;
        foe(s, px + 5 * hitAt, py, t, { i, speed: 5, hitAt, push: [9, 0] });
        hits.push([px, py - 8, hitAt]);
      }
      s.globalAlpha = 1;
      const on = within(t, from, from + per * pack.length);
      s.mech(GUN, x, g, t, cannon(t, on));
      casings(s, mx, my, t, from, from + per * pack.length);
      if (on && firingAt(t, from, from + per * pack.length, 0.1)) {
        // 굵은 총구 불꽃
        s.disc(INK.fire, mx + 5, my, 5);
        s.disc(INK.fireCore, mx + 4, my, 3);
        box(s, INK.white, mx + 2, my - 1, 9, 2);
      }
      for (const [i, [tx, ty, hitAt]] of hits.entries()) {
        stream(s, mx + 2, my, tx, ty, t, { from: from + i * per, to: from + (i + 1) * per, every: 0.045, speed: 420, thick: true, spread: 5, seed: i });
        sparks(s, tx, ty, ease(t, hitAt, hitAt + 0.25), INK.fireCore, 7, 8);
      }
    },
  },
  {
    // 돌진 주먹: 달려들며 지나는 길의 적을 치고, 끝에서 땅을 내리쳐 둘레를 밀어낸다
    id: 'mech_charge_punch',
    loop: 2.8,
    still: 0.92,
    draw(s, t) {
      const [go, hit] = [0.45, 0.8];
      const x = lerp(28, 88, smooth(ease(t, go, hit)));
      const g = 68;
      const [ix, iy] = [116, 66];
      if (t >= hit) crack(s, ix, iy, 26, ease(t, hit, hit + 0.15), 3);
      // 지나는 길의 적은 옆으로 튕겨 나가고, 끝의 무리는 밀려나 쓰러진다
      for (const [i, [px, py]] of ([[60, 60], [74, 74]] as const).entries()) foe(s, px + 4, py, t, { i, hitAt: go + 0.1 + i * 0.12, push: [10, py < g ? -14 : 12] });
      for (const [i, [px, py]] of ([[116, 54], [128, 64], [120, 76], [138, 54], [142, 74]] as const).entries()) {
        foe(s, px + 5, py, t, { i: i + 2, hitAt: hit + 0.04, kill: i < 3, stun: 0.8, push: [16 + hash(i) * 8, (py - 66) * 0.7] });
      }
      const pose = t < go ? mechWalk(t) : t < hit ? { pose: 'punch' as const, i: 0 } : t < hit + 0.5 ? { pose: 'punch' as const, i: 1 } : { pose: 'idle' as const };
      s.mech(FIST, x, g, t, pose);
      if (within(t, go, hit)) speedLines(s, x - 10, g - 6, t, 1, INK.allyLight, 4);
      shockRing(s, INK.allyLight, ix, iy, 34, ease(t, hit, hit + 0.5));
      sparks(s, ix, iy - 4, ease(t, hit, hit + 0.45), INK.allyLight, 14, 26);
    },
  },
  {
    // 화염 방사: 앞쪽 부채꼴에 길게 불을 뿜고, 불탄 자리가 잠깐 남는다
    id: 'mech_flamer',
    loop: 3.4,
    still: 1.3,
    draw(s, t) {
      const [from, to] = [0.4, 2.2];
      const [x, g] = [30, 68];
      /** 불길이 남는 자리: 기갑병에서 떨어진 거리(flamer.scorch.at)를 화면에 맞춰 줄였다 */
      const patches = MECH_BALANCE.flamer.scorch.at.map((d, i) => [36 + d * 0.52, [66, 62, 68][i % 3]] as const);
      for (const [i, [px, py]] of patches.entries()) if (t > from + 0.4 + i * 0.25) s.fire(px, py, 11, t, 3.4 - t);
      for (const [i, [px, py]] of ([[84, 60], [98, 70], [112, 56], [122, 68], [136, 60], [146, 72]] as const).entries()) foe(s, px + 6, py, t, { i, speed: 5, hitAt: from + 0.35 + i * 0.22 });
      s.mech(FLAMER, x, g, t, { pose: within(t, from, to) ? 'flame' : 'idle' });
      const [hx, hy] = mechSpot(x, g, 'hand');
      if (within(t, from, to)) s.flame(hx + 2, hy, 0.03, 104, MECH_BALANCE.flamer.halfAngle * 0.5, t);
    },
  },
  {
    // 유탄: 어깨 발사관에서 세 발이 잇달아 날아가 모인 무리 위에 나란히 터진다
    id: 'mech_grenade',
    loop: 3.2,
    still: 1.36,
    draw(s, t) {
      const [x, g] = [28, 68];
      const [sx, sy] = mechSpot(x, g, 'shoulder');
      const drops = ([[100, 58], [119, 70], [136, 56]] as const).slice(0, MECH_BALANCE.grenade.shots);
      const fire = (i: number): number => 0.35 + i * 0.26;
      const land = (i: number): number => fire(i) + 0.52;
      for (const [i, [dx, dy]] of drops.entries()) if (t > land(i)) scorch(s, dx, dy, 9, 0.5 * (1 - ease(t, 2.7, 3.2)));
      const pack = [[94, 52], [104, 64], [98, 76], [114, 62], [122, 76], [126, 60], [132, 50], [142, 62], [140, 74]] as const;
      const fade = seam(t, 3.2);
      for (const [i, [px, py]] of pack.entries()) {
        const near = drops.reduce((best, p, j) => (Math.hypot(p[0] - px, p[1] - py) < Math.hypot(drops[best][0] - px, drops[best][1] - py) ? j : best), 0);
        s.globalAlpha = fade;
        foe(s, px + 4 * land(near), py, t, { i, speed: 4, hitAt: land(near) + 0.03, push: [(px - drops[near][0]) * 0.7, (py - drops[near][1]) * 0.6] });
      }
      s.globalAlpha = 1;
      s.mech(GRENADE, x, g, t, { pose: within(t, 0.3, fire(2) + 0.25) ? 'launch' : 'idle' });
      for (const [i, [dx, dy]] of drops.entries()) {
        const k = ease(t, fire(i), land(i));
        puff(s, sx - 4, sy, 5, ease(t, fire(i), fire(i) + 0.4), '#8a8880');
        if (within(t, fire(i), fire(i) + 0.07)) box(s, INK.fireCore, sx - 1, sy - 2, 4, 4);
        if (k > 0 && k < 1) {
          const [gx, gy] = lob(sx, sy, dx, dy - 3, k, 24);
          s.globalAlpha = 0.35;
          s.disc(INK.dark, lerp(sx, dx, k), lerp(g, dy, k), 2);
          s.globalAlpha = 1;
          box(s, INK.fire, gx - 5, gy + (k < 0.5 ? 2 : -3), 3, 1);
          s.shot('grenade', gx, gy, k < 0.5 ? -0.5 : 0.6, t);
        }
        blastAt(s, dx, dy, 22, ease(t, land(i), land(i) + 0.6));
      }
    },
  },
  {
    // 수리 안개: 대원의 칸이 닳으면 안개를 뿜어 그 자리에서 칸을 되돌린다 (대원 1칸, 기갑병 2칸)
    id: 'mech_repair_mist',
    loop: 3.6,
    still: 2.05,
    draw(s, t) {
      const [x, g] = [58, 70];
      const [ax, ag] = [116, 62];
      const [bite, spray0, heal] = [0.6, 1.1, 1.85];
      const r = 52 * easeOut(ease(t, spray0, spray0 + 0.45));
      const misty = within(t, spray0, 3.3);
      if (misty) s.mist('ground', 80, 60, r, t);
      s.globalAlpha = seam(t, 3.6);
      striker(s, ax + 15, ag, t, { i: 0, hits: [bite], dieAt: 1.0 });
      s.globalAlpha = 1;
      s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', hitFlash: within(t, bite, bite + 0.1), firing: within(t, 0.92, 1.0) });
      s.mech(MIST, x, g, t, { pose: within(t, spray0 - 0.05, spray0 + 0.5) ? 'launch' : 'idle' });
      if (misty) s.mist('over', 80, 60, r, t);
      const [tx, ty] = gunTip(ax, ag, 'shotgun');
      pellets(s, tx, ty, 0, ease(t, 0.92, 1.12), { range: 22 });
      guardRing(s, ax, ag, ease(t, bite, bite + 0.4), 'lost');
      cellsBar(s, ax, ag, within(t, bite, heal) ? 2 : 3, 3, { lost: ease(t, bite, bite + 0.45) });
      cellsBar(s, x + 2, g, t < heal ? 3 : 5, 5);
      const [sx, sy] = mechSpot(x, g, 'shoulder');
      puff(s, sx, sy - 2, 7, ease(t, spray0, spray0 + 0.5), '#7fd9e8');
      // 되돌아온 칸: 대원 하나, 기갑병 둘
      healCross(s, ax, ag - 27, ease(t, heal, heal + 0.8), 4);
      healCross(s, x - 4, g - 48, ease(t, heal, heal + 0.8), 4);
      healCross(s, x + 10, g - 46, ease(t, heal + 0.12, heal + 0.92), 4);
    },
  },
  {
    // 기뢰 살포: 앞쪽에 다섯 개를 부채꼴 벽으로 꽂고, 밟히면 바깥쪽으로 파편을 길게 뿜는다
    id: 'mech_mines',
    loop: 3.6,
    still: 1.76,
    draw(s, t) {
      const [x, g] = [26, 68];
      const order = [1.5, 2.7, 2.15, 1.62, 2.4] as const;
      /** 적이 달려드는 빠르기. 빨라야 밟기 전의 기뢰가 가려지지 않는다 */
      const V = 34;
      const fade = seam(t, 3.6);
      const spots = order.map((at, i) => {
        const a = (i - 2) * 0.22;
        return { a, at, x: 30 + Math.cos(a) * 58, y: 62 + Math.sin(a) * 58 * 0.8, land: 0.7 + i * 0.06 };
      });
      // 기뢰가 이루는 벽: 꽂힌 기뢰 사이를 잇는 옅은 점선
      s.globalAlpha = 0.4;
      for (const [i, m] of spots.entries()) {
        const n = spots[i + 1];
        if (!n || t < n.land || t >= Math.min(m.at, n.at)) continue;
        for (let k = 0.25; k < 1; k += 0.25) box(s, INK.spark, lerp(m.x, n.x, k), lerp(m.y, n.y, k), 1, 1);
      }
      s.globalAlpha = 1;
      for (const [i, m] of spots.entries()) {
        if (t >= m.at) scorch(s, m.x, m.y, 5, 0.5 * (1 - ease(t, 3, 3.5)));
        else if (t >= m.land) s.mine(m.x, m.y, t, t > m.land + 0.3, i);
      }
      inOrder(
        spots.flatMap((m, i) => [
          // 밟는 적과, 그 뒤에서 파편에 맞는 적
          [m.y, () => {
            s.globalAlpha = fade;
            foe(s, m.x + 3 + V * m.at, m.y + 1, t, { i, speed: V, hitAt: m.at, push: [12 * Math.cos(m.a), 10 * Math.sin(m.a)] });
            if (i % 2 === 0) foe(s, m.x + 30 + hash(i) * 8 + V * m.at, m.y + 1 + Math.sin(m.a) * 24, t, { i: i + 5, speed: V, hitAt: m.at + 0.07, push: [14 * Math.cos(m.a), 12 * Math.sin(m.a)] });
            s.globalAlpha = 1;
          }] as const,
        ]),
      );
      // 켜진 기뢰는 적에게 가려져도 보이게 파란 테를 위에 두른다
      for (const m of spots) if (t > m.land + 0.3 && t < m.at) ringAt(s, INK.spark, m.x, m.y, 5, 1, Math.floor(t * 4) % 2 ? 2 : 1);
      s.mech(MINES, x, g, t, { pose: within(t, 0.25, 0.9) ? 'launch' : 'idle' });
      for (const m of spots) {
        const k = ease(t, m.land - 0.42, m.land);
        if (k > 0 && k < 1) {
          const [px, py] = lob(x - 2, g - 36, m.x, m.y, k, 18);
          box(s, INK.dark, px - 3, py - 2, 6, 4);
          box(s, INK.steel, px - 2, py - 1, 4, 2);
          box(s, INK.spark, px - 1, py - 1, 1, 1);
        }
        puff(s, m.x, m.y, 4, ease(t, m.land, m.land + 0.3), '#8c877e');
        spray(s, m.x, m.y, m.a, 62, ease(t, m.at, m.at + 0.6));
      }
    },
  },
  {
    // 전기 충격파: 둘러싸이면 땅을 내리쳐 둘레를 오래 멈추고, 적과 적 사이로 전기가 튄다
    id: 'mech_shock',
    loop: 3.4,
    still: 1.08,
    draw(s, t) {
      const [x, g] = [78, 68];
      const [cx, cy] = [82, 62];
      const [lift, slam, free] = [0.6, 0.85, 2.65];
      const fade = seam(t, 3.4);
      const ring = Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * TAU + 0.35;
        const far = t < slam ? lerp(54, 38, smooth(ease(t, 0, 0.7))) : t < free ? 38 + 5 * easeOut((t - slam) / 0.2) : 43 - (t - free) * 7;
        return { i, a, x: cx + Math.cos(a) * far, y: cy + Math.sin(a) * far * 0.58 };
      });
      const k = ease(t, slam, slam + 0.5);
      if (k > 0 && k < 1) {
        s.globalAlpha = 1 - k * k;
        arc(s, INK.spark, cx, cy + 2, 58 * easeOut(k), 0, TAU, k < 0.5 ? 3 : 2, 0.58);
        arc(s, INK.white, cx, cy + 2, 47 * easeOut(k), 0, TAU, 1, 0.58);
        s.globalAlpha = 1;
      }
      if (t >= slam) crack(s, cx + 6, cy + 4, 16, ease(t, slam, slam + 0.12), 9);
      const stunned = within(t, slam, free);
      inOrder([
        [g, () => s.mech(SHOCK, x, g, t, slamPose(t, lift, slam))] as const,
        ...ring.map((f) => [f.y, () => {
          s.globalAlpha = fade;
          const dir = Math.cos(f.a) > 0 ? 4 : 0;
          if (stunned) s.alien('chaser', f.x, f.y, { act: t < slam + 0.3 ? 'hurt' : 'move', k: 0, dir, flash: t < slam + 0.1 || (t < slam + 0.7 && Math.floor(t * 14 + f.i) % 3 === 0) });
          else s.alien('chaser', f.x, f.y, { act: 'move', k: t * 1.8 + f.i * 0.3, dir });
          s.globalAlpha = 1;
        }] as const),
      ]);
      if (stunned) {
        // 적과 적 사이로 튀는 전기: 처음에는 모두 이어지고, 그 뒤로는 군데군데 남아 지직거린다
        const seed = Math.floor(t * 14);
        const strong = t < slam + 0.7;
        for (const f of ring) {
          const n = ring[(f.i + 1) % ring.length];
          if (strong ? hash(seed + f.i * 3) > 0.25 : hash(Math.floor(t * 7) + f.i * 5) > 0.72) bolt(s, f.x, f.y - 8, n.x, n.y - 8, seed + f.i);
          if (t > slam + 0.3) stunStars(s, f.x, f.y - 21, t + f.i);
        }
        if (t < slam + 0.25) for (const f of ring) if (f.i % 2 === 0) bolt(s, cx + 4, cy - 2, f.x, f.y - 8, seed + f.i + 40);
      }
      sparks(s, cx + 4, cy, k, INK.spark, 14, 30);
    },
  },
  {
    // 몸싸움 (돌격병의 흔적): 달라붙은 무리를 어깨로 밀고 나가 떨쳐 낸다. 맞붙어 치는 공격은 장갑이 막아 내고(강철빛 육각, 칸이 그대로), 멀리서 날아온 탄은 그대로 칸을 깎는다
    id: 'mech_trace_assault',
    loop: 3.4,
    still: 1.3,
    draw(s, t) {
      const g = 68;
      const [x0, x1] = [36, 68];
      const [go, stop, shove] = [0.5, 1.8, 2.0];
      const x = lerp(x0, x1, ease(t, go, stop));
      const [shoot, land] = [2.4, 2.8];
      const fade = seam(t, 3.4);
      /** 달라붙은 무리: [슈트에서 떨어진 거리, 발밑 y, 치는 시각(치지 않으면 -1)] */
      const pack = [[25, 60, 0.75], [27, 77, 1.15], [35, 68, 1.5], [39, 53, -1], [41, 84, -1]] as const;
      const pushing = within(t, go, stop);
      // 밀려난 자국: 발이 끌린 줄
      if (t > go) {
        s.globalAlpha = 0.5 * fade;
        for (const [d, y] of pack) for (let px = x0 + d; px < Math.min(x, x1) + d - 4; px += 3) box(s, (px >> 1) % 2 ? '#34353f' : '#0f0f14', px, y + 1, 2, 1);
        s.globalAlpha = 1;
      }
      s.globalAlpha = fade;
      // 멀리서 쏘는 적
      s.alien('spitter', 148, 44, within(t, shoot - 0.35, shoot) ? { act: 'wind', k: ease(t, shoot - 0.35, shoot) } : within(t, shoot, shoot + 0.2) ? { act: 'strike', k: 0 } : { act: 'move', k: 0 });
      s.globalAlpha = 1;
      const stars: [number, number][] = [];
      const foes = pack.map(([d, y, at], i) => [y, (): void => {
        s.globalAlpha = fade;
        if (t < shove) {
          // 다가와 붙고, 밀리면서도 발버둥 치며 친다
          const px = x + d + (t < go ? lerp(28, 0, smooth(ease(t, 0, 0.42 + i * 0.02))) : 0);
          const u = at < 0 ? -9 : t - at;
          if (within(u, -0.2, 0)) s.alien('chaser', px + 2, y, { act: 'wind', k: (u + 0.2) / 0.2 });
          else if (within(u, 0, 0.14)) s.alien('chaser', px - 3, y, { act: 'strike', k: 0 });
          else if (within(u, 0.14, 0.4)) s.alien('chaser', px + 4 * (1 - ease(u, 0.14, 0.4)), y, { act: 'hurt', k: 0 });
          else s.alien('chaser', px, y, { act: 'move', k: pushing || t < 0.45 ? t * 3.4 + i * 0.3 : 0 });
        } else {
          // 어깨로 떨쳐 낸다: 하나 건너 하나는 쓰러진다
          const u = t - shove;
          const out = easeOut(u / 0.35);
          const [px, py] = [x1 + d + (24 + hash(i) * 10) * out, y + (y - 68) * 0.5 * out];
          if (i % 2) {
            if (u < 0.45) s.alien('chaser', px, py, { act: 'die', k: u / 0.45, flash: u < 0.08 });
          } else {
            s.alien('chaser', px, py, { act: u < 0.3 ? 'hurt' : 'move', k: 0, flash: u < 0.1 });
            if (within(u, 0.3, 1.1)) stars.push([px, py - 21]);
          }
        }
        s.globalAlpha = 1;
      }] as const);
      const pose: MechOpt = pushing ? mechWalk(t * 0.8) : within(t, stop, shove) ? { pose: 'punch', i: 0 } : within(t, shove, shove + 0.45) ? { pose: 'punch', i: 1 } : { pose: 'idle' };
      inOrder([...foes, [g, (): void => s.mech(TRACE_ASSAULT, x, g, t, { ...pose, flash: within(t, land, land + 0.1) })] as const]);
      for (const [px, py] of stars) stunStars(s, px, py, t);
      // 밀고 나가는 힘: 어깨 앞의 강철빛 테와 앞으로 밀리는 화살
      if (pushing) {
        s.globalAlpha = 0.7;
        polyRing(s, INK.steel, x + 17, g - 17, 10, 6, 0, 1);
        s.globalAlpha = 1;
        for (const [n, dy] of [-30, -6].entries()) pushArrow(s, x + 30, g + dy, 1, 0, ((t * 2.2 + n * 0.5) % 1 + 1) % 1, INK.white);
        for (let n = 0; n < 3; n++) puff(s, x - 8 - n * 7, g, 3, ((t * 2 + n * 0.33) % 1 + 1) % 1, '#6f7079');
      }
      for (const [d, y, at] of pack) {
        if (at < 0) continue;
        // 장갑이 막아 낸다: 강철빛 육각과 불티
        softHit(s, x + d - 12, y - 11, ease(t, at, at + 0.45), INK.steel);
        sparks(s, x + d - 10, y - 11, ease(t, at, at + 0.3), INK.white, 7, 9);
      }
      // 떨쳐 내는 순간: 앞으로 열린 강철빛 호
      const k = ease(t, shove, shove + 0.5);
      if (k > 0 && k < 1) {
        s.globalAlpha = 1 - k * k;
        arc(s, INK.white, x + 18, g - 6, 40 * easeOut(k), -1.2, 1.2, k < 0.5 ? 3 : 2);
        arc(s, INK.steel, x + 18, g - 6, 32 * easeOut(k), -1.1, 1.1, 1);
        s.globalAlpha = 1;
      }
      sparks(s, x + 26, g - 10, k, INK.white, 12, 24);
      // 멀리서 날아온 탄은 그대로 맞는다
      const fly = ease(t, shoot, land);
      if (fly > 0 && fly < 1) s.shot('plasma', lerp(140, x + 12, fly), lerp(36, g - 24, fly), Math.PI, t);
      hurt(s, x + 10, g - 24, ease(t, land, land + 0.5), true);
      cellsBar(s, x + 2, g, t < land ? 5 : 4, 5, { lost: ease(t, land, land + 0.5) });
    },
  },
  {
    // 등 뒤 지키기 (기관총병의 흔적): 기갑병 뒤쪽 그늘에 선 대원은 덜 다치고, 그늘 밖의 대원은 그대로 다친다
    id: 'mech_trace_heavy',
    loop: 3.4,
    still: 0.93,
    draw(s, t) {
      const [x, g] = [90, 62];
      const [ax, ag] = [34, 64];
      const [bx, bg] = [56, 88];
      const fade = seam(t, 3.4);
      // 뒤쪽 그늘: 왼쪽으로 벌어지는 쐐기
      const [wx, wy, len, tan] = [x - 8, g - 8, 78, 0.36];
      s.globalAlpha = 0.3;
      for (let d = 6; d <= len; d += 3) for (let j = -Math.floor((d * tan) / 3) * 3; j <= d * tan; j += 3) if ((d / 3 + j / 3) % 2 === 0) box(s, INK.ally, wx - d, wy + j, 1, 1);
      s.globalAlpha = 0.9;
      for (let d = 6; d <= len; d++) {
        if ((((d - Math.floor(t * 10)) % 5) + 5) % 5 > 2) continue;
        box(s, INK.allyLight, wx - d, Math.round(wy - d * tan), 1, 1);
        box(s, INK.allyLight, wx - d, Math.round(wy + d * tan), 1, 1);
      }
      s.globalAlpha = fade;
      // 그늘 안의 대원에게 두 발, 그늘 밖의 대원에게 한 발
      const inside = [0.4, 0.85];
      const [outside, hitB] = [1.9, 2.45];
      const flight = 0.6;
      const winding = (at: number): boolean => within(t, at - 0.3, at);
      s.alien('spitter', 150, 60, inside.some(winding) ? { act: 'wind', k: 0.5 } : inside.some((at) => within(t, at, at + 0.2)) ? { act: 'strike', k: 0 } : { act: 'move', k: 0 });
      s.alien('spitter', 152, 86, winding(outside) ? { act: 'wind', k: 0.5 } : within(t, outside, outside + 0.2) ? { act: 'strike', k: 0 } : { act: 'move', k: 0.5 });
      s.globalAlpha = 1;
      s.soldier('sniper', ax, ag, t, { gun: 'sniperRifle' });
      // 그늘 안으로 가는 탄: 기갑병을 지나며 작아진다
      const flying = inside.map((at) => {
        const k = ease(t, at, at + flight);
        return { k, on: k > 0 && k < 1, x: lerp(142, ax + 6, k), y: lerp(52, ag - 11, k) };
      });
      for (const p of flying) if (p.on && p.x >= x) s.shot('plasma', p.x, p.y, Math.PI, t);
      s.mech(TRACE_HEAVY, x, g, t, { flash: flying.some((p) => p.on && within(p.x, x - 4, x + 8)) });
      for (const p of flying) {
        if (!p.on || p.x >= x - 14) continue;
        box(s, INK.dark, p.x - 2, p.y - 2, 5, 5);
        box(s, '#9be84a', p.x - 1, p.y - 1, 3, 3);
        box(s, INK.white, p.x - 1, p.y - 1, 1, 1);
        box(s, '#5f9a2c', p.x + 3, p.y, 2, 1);
      }
      for (const at of inside) {
        // 기갑병의 등을 지나는 순간과 대원에게 닿는 순간
        const cross = at + ((142 - x + 12) / (142 - ax - 6)) * flight;
        hexFlash(s, x - 12, g - 12, 10, ease(t, cross, cross + 0.4), INK.allyLight);
        sparks(s, x - 12, g - 12, ease(t, cross, cross + 0.35), '#9be84a', 8, 10);
        softHit(s, ax + 6, ag - 11, ease(t, at + flight, at + flight + 0.5), INK.allyLight);
      }
      // 그늘 밖의 대원에게 가는 탄: 그대로 맞는다
      s.soldier('support', bx, bg, t, { hitFlash: within(t, hitB, hitB + 0.12) });
      const k1 = ease(t, outside, hitB);
      if (k1 > 0 && k1 < 1) s.shot('plasma', lerp(144, bx + 4, k1), lerp(78, bg - 11, k1), Math.PI, t);
      hurt(s, bx + 2, bg - 11, ease(t, hitB, hitB + 0.5), true);
    },
  },
  {
    // 고정 조준 (저격병의 흔적): 걸으며 쏘면 탄이 퍼지고, 멈춰 서면 한 줄로 모인다
    id: 'mech_trace_sniper',
    loop: 3.8,
    still: 2.52,
    draw(s, t) {
      const g = 66;
      const [stop, tight, end] = [1.4, 1.75, 3.25];
      const x = lerp(20, 40, ease(t, 0, stop));
      const [mx, my] = mechSpot(x, g, 'muzzle');
      const fade = seam(t, 3.8);
      const pack = [[112, 50], [122, 66], [116, 80], [134, 56], [142, 74], [150, 62]] as const;
      const per = (end - tight) / 5;
      // 걸을 때는 하나만 맞고, 멈춘 뒤에는 차례로 쓰러진다
      const hitAt = (i: number): number => (i === 1 ? 0.95 : tight + (i > 1 ? i - 1 : 0) * per + 0.22);
      const at = pack.map(([px, py], i) => [px, py - 8, hitAt(i)] as const);
      for (const [i, [px, py]] of pack.entries()) {
        s.globalAlpha = fade;
        foe(s, px + 3 * hitAt(i), py, t, { i, speed: 3, hitAt: hitAt(i), push: [8, 0] });
      }
      s.globalAlpha = 1;
      // 발을 박은 자리
      const plant = ease(t, stop, stop + 0.2);
      if (plant > 0 && t < end + 0.2) {
        const w = Math.round(lerp(22, 15, easeOut(plant)));
        for (const side of [-1, 1]) {
          box(s, INK.dark, x + 2 + side * w - 1, g - 3, 4, 6);
          box(s, INK.white, x + 2 + side * w, g - 2, 2, 4);
          box(s, INK.dark, x + 2 + (side < 0 ? -w : w - 5) - 1, g + 1, 8, 3);
          box(s, INK.white, x + 2 + (side < 0 ? -w : w - 5), g + 2, 6, 1);
        }
      }
      puff(s, x + 2, g, 6, ease(t, stop, stop + 0.4), '#8c877e');
      const firing = within(t, 0.2, stop - 0.1) || within(t, tight, end);
      s.mech(TRACE_SNIPER, x, g, t, t < stop ? { ...mechWalk(t), firing: firing && firingAt(t, 0.2, stop, 0.08) } : cannon(t, firing));
      // 탄이 퍼지는 폭을 알리는 두 줄
      const now = Math.min(4, Math.max(0, Math.floor((t - tight) / per)));
      const order = [0, 2, 3, 4, 5];
      const [aimX, aimY] = t < tight ? [128, 58] : [at[order[now]][0], at[order[now]][1]];
      const half = lerp(24, 3, smooth(ease(t, stop, tight)));
      if (t > 0.15 && t < end + 0.1) {
        s.globalAlpha = 0.85;
        for (const side of [-1, 1]) {
          const n = Math.round(aimX - mx);
          for (let d = 4; d < n; d++) if (d % 4 < 2) box(s, t < stop ? INK.steel : INK.white, mx + d, Math.round(lerp(my, aimY + side * half, d / n)), 1, 1);
        }
        s.globalAlpha = 1;
      }
      stream(s, mx + 2, my, 128, 58, t, { from: 0.2, to: stop - 0.1, every: 0.08, thick: true, spread: 46, seed: 4 });
      sparks(s, at[1][0], at[1][1], ease(t, 0.95, 1.2), INK.fireCore, 6, 7);
      for (const [j, i] of order.entries()) {
        stream(s, mx + 2, my, at[i][0], at[i][1], t, { from: tight + j * per, to: tight + (j + 1) * per, every: 0.06, thick: true, spread: 2, seed: j });
        sparks(s, at[i][0], at[i][1], ease(t, at[i][2], at[i][2] + 0.25), INK.fireCore, 7, 8);
      }
    },
  },
  {
    // 보호 구역 (의무병의 흔적): 기갑병 둘레 안의 대원은 덜 다치고, 밖에 선 대원은 그대로 다친다
    id: 'mech_trace_support',
    loop: 3.2,
    still: 0.92,
    draw(s, t) {
      const [x, g] = [76, 68];
      const [cx, cy, rx, ry] = [80, 60, 46, 27];
      const fade = seam(t, 3.2);
      // 둘레: 초록 점선 타원과 네 개의 십자
      s.globalAlpha = 0.22;
      for (let j = -ry; j <= ry; j += 3) {
        const w = Math.floor((rx * Math.sqrt(1 - (j * j) / (ry * ry))) / 3) * 3;
        for (let i = -w; i <= w; i += 3) if ((i / 3 + j / 3) % 2 === 0) box(s, INK.safe, cx + i, cy + j, 1, 1);
      }
      s.globalAlpha = 1;
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * TAU + t * 0.25;
        box(s, INK.safe, Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 2, 1);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.6;
        const [px, py] = [Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)];
        box(s, INK.dark, px - 3, py - 1, 7, 3);
        box(s, INK.dark, px - 1, py - 3, 3, 7);
        box(s, INK.safe, px - 2, py, 5, 1);
        box(s, INK.safe, px, py - 2, 1, 5);
      }
      const [a, b, c] = [[44, 60, 0.8], [140, 48, 1.95], [112, 82, 1.35]] as const;
      inOrder([
        [b[1], () => {
          s.globalAlpha = fade;
          striker(s, b[0] + 14, b[1], t, { i: 1, hits: [b[2]], dieAt: b[2] + 0.5 });
          s.globalAlpha = 1;
          s.soldier('heavy', b[0], b[1], t, { gun: 'hmg', hitFlash: within(t, b[2], b[2] + 0.12), firing: within(t, b[2] + 0.4, b[2] + 0.5) });
        }] as const,
        [a[1], () => {
          s.globalAlpha = fade;
          striker(s, a[0] - 14, a[1], t, { i: 0, hits: [a[2]], side: -1, dieAt: a[2] + 0.5 });
          s.globalAlpha = 1;
          s.soldier('assault', a[0], a[1], t, { gun: 'pumpShotgun', face: -1, firing: within(t, a[2] + 0.4, a[2] + 0.5) });
        }] as const,
        [g, () => s.mech(TRACE_SUPPORT, x, g, t)] as const,
        [c[1], () => {
          s.globalAlpha = fade;
          striker(s, c[0] + 14, c[1], t, { i: 2, hits: [c[2]], dieAt: c[2] + 0.5 });
          s.globalAlpha = 1;
          s.soldier('sniper', c[0], c[1], t, { gun: 'sniperRifle', firing: within(t, c[2] + 0.4, c[2] + 0.5) });
        }] as const,
      ]);
      // 둘레 안: 작은 고리와 초록 육각. 둘레 밖: 큰 고리
      for (const [px, pg, at, side] of [[a[0], a[1], a[2], -1], [c[0], c[1], c[2], 1]] as const) softHit(s, px + side * 7, pg - 10, ease(t, at, at + 0.5), INK.safe);
      hurt(s, b[0] + 4, b[1] - 11, ease(t, b[2], b[2] + 0.5), true);
    },
  },
  {
    // 이동 사격 (보병의 흔적): 서서 쏘면 탄이 퍼지고, 걸음을 떼면 한 줄로 모여 걸으면서 차례로 쓰러뜨린다
    id: 'mech_trace_infantry',
    loop: 3.8,
    still: 2.5,
    draw(s, t) {
      const g = 66;
      const [go, tight, end] = [1.3, 1.65, 3.3];
      const x = lerp(22, 52, ease(t, go, end + 0.2));
      const walking = within(t, go, end + 0.2);
      const [mx, my] = mechSpot(x, g, 'muzzle');
      const fade = seam(t, 3.8);
      const pack = [[114, 50], [124, 66], [118, 80], [136, 56], [144, 74], [152, 62]] as const;
      const per = (end - tight) / 5;
      // 서 있을 때는 하나만 맞고, 걷기 시작하면 차례로 쓰러진다
      const hitAt = (i: number): number => (i === 1 ? 0.9 : tight + (i > 1 ? i - 1 : 0) * per + 0.22);
      const at = pack.map(([px, py], i) => [px, py - 8, hitAt(i)] as const);
      for (const [i, [px, py]] of pack.entries()) {
        s.globalAlpha = fade;
        foe(s, px + 3 * hitAt(i), py, t, { i, speed: 3, hitAt: hitAt(i), push: [8, 0] });
      }
      s.globalAlpha = 1;
      // 걸어온 발자국과 발밑 먼지
      if (walking) {
        s.globalAlpha = 0.55;
        for (let px = 20; px < x - 10; px += 7) box(s, INK.white, px, g + (Math.round(px / 7) % 2 ? 2 : -1), 3, 1);
        s.globalAlpha = 1;
        for (let n = 0; n < 2; n++) puff(s, x - 10 - n * 6, g, 3, ((t * 2 + n * 0.5) % 1 + 1) % 1, '#6f7079');
        speedLines(s, x - 8, g - 4, t, 1, INK.white, 2);
      }
      const firing = within(t, 0.2, go - 0.1) || within(t, tight, end);
      s.mech(TRACE_INFANTRY, x, g, t, walking ? { ...mechWalk(t), firing: firing && firingAt(t, tight, end, 0.08) } : cannon(t, firing));
      // 탄이 퍼지는 폭을 알리는 두 줄
      const now = Math.min(4, Math.max(0, Math.floor((t - tight) / per)));
      const order = [0, 2, 3, 4, 5];
      const [aimX, aimY] = t < tight ? [130, 58] : [at[order[now]][0], at[order[now]][1]];
      const half = lerp(24, 3, smooth(ease(t, go, tight)));
      if (t > 0.15 && t < end + 0.1) {
        s.globalAlpha = 0.85;
        for (const side of [-1, 1]) {
          const n = Math.round(aimX - mx);
          for (let d = 4; d < n; d++) if (d % 4 < 2) box(s, t < go ? INK.steel : INK.white, mx + d, Math.round(lerp(my, aimY + side * half, d / n)), 1, 1);
        }
        s.globalAlpha = 1;
      }
      stream(s, mx + 2, my, 130, 58, t, { from: 0.2, to: go - 0.1, every: 0.08, thick: true, spread: 46, seed: 4 });
      sparks(s, at[1][0], at[1][1], ease(t, 0.9, 1.15), INK.fireCore, 6, 7);
      for (const [j, i] of order.entries()) {
        stream(s, mx + 2, my, at[i][0], at[i][1], t, { from: tight + j * per, to: tight + (j + 1) * per, every: 0.06, thick: true, spread: 2, seed: j });
        sparks(s, at[i][0], at[i][1], ease(t, at[i][2], at[i][2] + 0.25), INK.fireCore, 7, 8);
      }
    },
  },
  {
    // 폭발 내성 (로켓병의 흔적): 멀리서 날아온 탄은 장갑이 받아 내고(주황 육각, 칸이 그대로), 맞붙어 치는 공격은 그대로 칸을 깎는다
    id: 'mech_trace_rocketeer',
    loop: 3.4,
    still: 1.06,
    draw(s, t) {
      const [x, g] = [56, 68];
      const fade = seam(t, 3.4);
      /** 원거리 탄이 닿는 시각 (쏘는 것은 0.45초 전) */
      const lands = [0.95, 1.5, 2.05];
      const punch = 2.7;
      const flight = 0.45;
      const spit = [[146, 44], [150, 66], [144, 88]] as const;
      s.globalAlpha = fade;
      for (const [i, [px, py]] of spit.entries()) {
        const fire = lands[i] - flight;
        s.alien('spitter', px, py, within(t, fire - 0.3, fire) ? { act: 'wind', k: ease(t, fire - 0.3, fire) } : within(t, fire, fire + 0.2) ? { act: 'strike', k: 0 } : { act: 'move', k: 0 });
      }
      s.globalAlpha = 1;
      const hitNow = lands.some((at) => within(t, at, at + 0.08));
      inOrder([
        [g, (): void => s.mech(TRACE_ROCKETEER, x, g, t, { flash: within(t, punch, punch + 0.1) })] as const,
        [g + 6, (): void => {
          s.globalAlpha = fade;
          striker(s, x + 26, g + 6, t, { i: 0, hits: [punch] });
          s.globalAlpha = 1;
        }] as const,
      ]);
      // 날아오는 탄 셋: 닿는 순간 주황 육각이 받아 낸다
      for (const [i, [px, py]] of spit.entries()) {
        const k = ease(t, lands[i] - flight, lands[i]);
        const [hx, hy] = [x + 14, g - 26 + i * 8];
        if (k > 0 && k < 1) s.shot('plasma', lerp(px - 8, hx, k), lerp(py - 8, hy, k), Math.PI, t);
        softHit(s, hx, hy, ease(t, lands[i], lands[i] + 0.5), INK.fire);
        sparks(s, hx, hy, ease(t, lands[i], lands[i] + 0.35), INK.fireCore, 8, 10);
      }
      if (hitNow) polyRing(s, INK.fire, x + 2, g - 16, 21, 6, 0, 1);
      // 맞붙은 주먹은 그대로 받는다
      hurt(s, x + 14, g - 14, ease(t, punch, punch + 0.5), true);
      cellsBar(s, x + 2, g, t < punch ? 5 : 4, 5, { lost: ease(t, punch, punch + 0.5) });
    },
  },
  {
    // 자가 정비 (기술병의 흔적): 쓰러진 슈트가 스스로를 고친다. 정비 눈금이 전의 빠르기(회색 눈금)보다 먼저 차서 일찍 일어선다
    id: 'mech_trace_engineer',
    loop: 3.8,
    still: 1.5,
    draw(s, t) {
      const [x, g] = [58, 70];
      const [down, up] = [0.3, 2.3];
      const fade = seam(t, 3.8);
      const fixing = within(t, down, up);
      const k = ease(t, down, up);
      // 곁을 지키는 대원과 다가오는 적
      const pack = [[128, 50], [138, 70], [146, 58], [152, 82]] as const;
      const hits = [1.0, 1.7, 2.75, 3.1];
      for (const [i, [px, py]] of pack.entries()) {
        s.globalAlpha = fade;
        foe(s, px, py, t, { i, speed: 6, hitAt: hits[i], push: [7, 0] });
      }
      s.globalAlpha = 1;
      s.soldier('infantry', 24, 52, t, { gun: 'assaultRifle', firing: firingAt(t, 0.7, 1.9, 0.25) });
      const [ix, iy] = gunTip(24, 52);
      stream(s, ix, iy, 126, 54, t, { from: 0.7, to: 1.9, every: 0.25, spread: 18 });
      s.mech(TRACE_ENGINEER, x, g, t, t < down ? { pose: 'hurt', flash: t < 0.1 } : fixing ? { pose: 'down' } : t < up + 0.4 ? { pose: 'raise', i: t < up + 0.2 ? 0 : 1 } : cannon(t, within(t, 2.7, 3.3)));
      if (within(t, 2.7, 3.3)) {
        const [mx, my] = mechSpot(x, g, 'muzzle');
        stream(s, mx + 2, my, 134, 66, t, { from: 2.7, to: 3.3, every: 0.08, thick: true, spread: 20, seed: 3 });
      }
      if (fixing) {
        // 고치는 불티: 슈트 여기저기에서 호박색 용접 불빛이 튄다
        for (let n = 0; n < 3; n++) {
          const q = ((t * 3 + n * 0.37) % 1 + 1) % 1;
          const [px, py] = [x - 10 + hash(Math.floor(t * 3 + n * 0.37) + n * 9) * 22, g - 6 - hash(Math.floor(t * 3 + n * 0.37) + n * 5) * 10];
          if (q < 0.3) box(s, INK.white, px - 1, py - 1, 3, 3);
          sparks(s, px, py, q, '#ffb547', 6, 7);
        }
        // 정비 눈금: 호박색이 지금의 빠르기, 그 아래 회색 눈금이 전의 빠르기
        const [bx, by, w] = [x - 14, g - 34, 30];
        box(s, INK.dark, bx - 1, by - 1, w + 2, 9);
        box(s, '#3a2a14', bx, by, w, 4);
        box(s, '#ffb547', bx, by, Math.round(w * k), 4);
        box(s, '#2b2c36', bx, by + 5, w, 2);
        box(s, '#7d8090', bx, by + 5, Math.round(w * k * 0.6), 2);
        box(s, INK.white, bx + Math.round(w * k) - 1, by - 1, 2, 6);
      }
      // 일어서는 순간
      shockRing(s, '#ffb547', x, g - 4, 26, ease(t, up, up + 0.5));
      for (const dx of [-8, 0, 8]) pushArrow(s, x + dx, g - 30, 0, -1, ease(t, up, up + 0.6), INK.white);
      if (t >= up) cellsBar(s, x + 2, g, 2, 5);
    },
  },
];


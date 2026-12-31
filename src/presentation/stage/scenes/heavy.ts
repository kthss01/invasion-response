// 기관총병 능력의 장면 (classes.ts 의 classId 'heavy'). 기관총은 굵은 탄 줄기로 읽힌다. 로켓 갈래는 scenes/rocketeer.ts 로 옮겼다.
// 탄막 갈래는 탄 줄기의 모양(묶임, 좌우 훑기, 빨라짐, 섞여 터지는 주황 탄, 자물쇠, 한 바퀴, 앞뒤 두 부채)으로,
// 거치 갈래는 서 있는 자리(좁은 부채, 탄통, 앞의 방탄판, 사거리 호를 넘는 탄, 동료 둘레의 고리, 분대를 두른 판 셋)로 서로 가른다.
import {
  INK,
  beat,
  blastAt,
  box,
  cellsBar,
  ease,
  easeOut,
  firingAt,
  foe,
  guardRing,
  gunTip,
  hash,
  hexFlash,
  lerp,
  line,
  pushArrow,
  ringAt,
  scorch,
  shockRing,
  smooth,
  sparks,
  stunStars,
  targetMark,
  tracer,
  within,
  type SceneArt,
  type Stage,
} from '../stage';
import { BRASS, arrive, closer, cone, gunline, pips, plate, slowMark, sweepAngle, sweepFire, sweepHit, type Kill, type Spot, type Sweep } from '../weaponArt';

// 갈래 전문화 장면(mastery.ts)이 여기서 가져다 쓴다
export { arrive, launching, rocket } from '../weaponArt';

// ─── 가속 사격 ───
const SPIN = { from: 0.3, to: 3, hot: 2.3, speed: 10 };
/** 쏘는 시각들: 간격이 0.3초에서 0.05초로 줄어든다 (눈에 띄게 부풀린 값) */
const SPIN_SHOTS: readonly number[] = (() => {
  const out: number[] = [];
  for (let at = SPIN.from; at < SPIN.to; at += lerp(0.3, 0.05, ease(at, SPIN.from, SPIN.hot))) out.push(at);
  return out;
})();
/** [쓰러지는 시각, 그때의 x, 발밑 y] */
const SPIN_FOES = [[1, 118, 62], [1.7, 112, 66], [2.1, 122, 60], [2.4, 108, 64], [2.6, 126, 68], [2.8, 114, 62], [2.95, 120, 66]] as const;

// ─── 제압 사격 ───
const PIN = { run: 30, crawl: 8, from: 0.45, to: 3 };
/** [발밑 y, 맞는 시각, 그때의 x, 쓰러지는 시각] */
const PIN_FOES = [[54, 0.55, 128, 1.95], [58, 1.75, 138, 3], [60, 0.75, 120, 2.25], [66, 0.95, 132, 2.5], [72, 1.5, 124, 2.75]] as const;
const pinX = (f: (typeof PIN_FOES)[number], t: number): number => (t < f[1] ? f[2] + PIN.run * (f[1] - t) : f[2] - PIN.crawl * (t - f[1]));
/** 기관총이 차례로 노리는 [시각, 적 번호] */
const PIN_EVENTS: readonly (readonly [number, number])[] = PIN_FOES.flatMap((f, i) => [[f[1], i] as const, [f[3], i] as const]).sort((a, b) => a[0] - b[0]);

// ─── 탄띠 급탄 ───
const BELT = { loop: 3, dry: 0.1, speed: 36 };
/** 위 = 능력 없음(탄이 떨어지면 길게 장전한다), 아래 = 탄띠 급탄(장전 없이 새 탄띠를 이어 걸고 곧바로 다시 쏜다). 둘 다 0.1초에 탄이 떨어진다 */
const BELT_ROWS: readonly { ground: number; mag: number; resume: number; kills: readonly number[]; xs: readonly number[] }[] = [
  { ground: 42, mag: 5, resume: 1.9, kills: [2.1, 2.4, 2.7, 2.95], xs: [84, 96, 108, 122] },
  { ground: 84, mag: 5, resume: 0.36, kills: [0.55, 0.85, 1.15, 1.45, 1.75, 2.05, 2.35, 2.65, 2.95], xs: [118, 124, 120, 126, 122, 128, 119, 125, 121] },
];

/** 머리 위의 탄창 눈금: n 칸 가운데 frac 만큼 찼다. loading 이면 차오르는 파란 칸, fresh 면 방금 새 탄띠를 걸어 온 눈금에 흰 테 */
function ammoBar(s: Stage, x: number, y: number, n: number, frac: number, loading: boolean, fresh: boolean): void {
  const w = n * 4 + 1;
  const x0 = Math.round(x - w / 2);
  box(s, INK.dark, x0, y, w, 5);
  for (let i = 0; i < n; i++) box(s, frac * n > i + 0.02 ? (loading ? INK.spark : BRASS) : '#3a3320', x0 + 1 + i * 4, y + 1, 3, 3);
  if (fresh) {
    box(s, INK.white, x0 - 1, y - 1, w + 2, 1);
    box(s, INK.white, x0 - 1, y + 5, w + 2, 1);
    box(s, INK.white, x0 - 1, y - 1, 1, 7);
    box(s, INK.white, x0 + w, y - 1, 1, 7);
  }
}

// ─── 거치 사격 ───
const BRACE = { loop: 3, from: 0.15, lock: 1.2, to: 2.9, wide: 0.25, tight: 0.085, speed: 22, every: 0.07 };
/** [쓰러지는 시각, 그때의 x, 발밑 y] */
const BRACE_FOES = [[1.6, 92, 62], [1.85, 100, 66], [2.1, 108, 60], [2.35, 104, 64], [2.6, 112, 62], [2.8, 118, 66]] as const;

// ─── 고폭탄 띠 ───
/** 실제로는 열두 발마다지만, 장면에서는 여섯 발마다 한 발로 줄여 보인다 */
const HE = { from: 0.3, to: 3.1, every: 0.08, each: 6, speed: 8, flight: 0.2 };
/** 고폭탄이 터지는 무리의 가운데 (터지는 순간의 자리) */
const HE_CLUMPS: readonly Spot[] = [[106, 62], [120, 50], [112, 74], [126, 60], [114, 52]];
const HE_MATES: readonly Spot[] = [[0, 0], [-8, 6], [7, -5]];
const heAt = (j: number): number => HE.from + ((j + 1) * HE.each - 1) * HE.every + HE.flight;

// ─── 총 방패 ───
const SHIELD = { loop: 3.8, on: 0.3, off: 3.35, x: 36, g: 62, px: 62, top: 42, bottom: 82 };
/** 방탄판에 부딪혀 밀려나는 적: [발밑 y, 처음 닿는 시각, 쓰러지는 시각] */
const SHIELD_FOES = [[50, 0.6, 1.7], [58, 0.95, 2.6], [68, 0.75, 2.15], [78, 1.2, 3.05]] as const;
/** 닿으면 밀려났다가(0.3초) 다시 걸어온다(0.7초) */
function bumpX(f: (typeof SHIELD_FOES)[number], t: number): { x: number; phase: number } {
  const edge = SHIELD.px + 10;
  if (t < f[1]) return { x: edge + 16 * (f[1] - t), phase: -1 };
  const phase = (t - f[1]) % 1;
  return { x: edge + (phase < 0.3 ? 15 * easeOut(phase / 0.3) : 15 * (1 - (phase - 0.3) / 0.7)), phase };
}
/** 원거리 적이 쏘는 시각 [발밑 y, 쏘는 시각들] */
const SHIELD_SPITS = [[48, [0.7, 1.6, 2.5]], [76, [1.15, 2.05, 2.95]]] as const;

// ─── 발 묶기 ───
const LOCK = { from: 0.35, every: 0.16, hits: 6, speed: 12, x: 150, g: 64, die: 2.5, flight: 0.2 };
const lockAt = LOCK.from + LOCK.flight + (LOCK.hits - 1) * LOCK.every;
const lockX = (t: number): number => LOCK.x - LOCK.speed * Math.min(t, lockAt);

/** 자물쇠 표시 (검은 테, 전기 색) */
function padlock(s: Stage, x: number, y: number, lit: boolean): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  const c = lit ? INK.white : INK.spark;
  box(s, INK.dark, cx - 3, cy - 6, 7, 5);
  box(s, c, cx - 2, cy - 5, 5, 1);
  box(s, c, cx - 2, cy - 5, 1, 4);
  box(s, c, cx + 2, cy - 5, 1, 4);
  box(s, INK.dark, cx - 4, cy - 2, 9, 7);
  box(s, c, cx - 3, cy - 1, 7, 5);
  box(s, INK.dark, cx, cy, 1, 3);
}

// ─── 전방위 사격 ───
const RING = { x: 80, g: 62, from: 0.4, to: 2.8, turn: 1.2, every: 0.04 };
const ringAngle = (at: number): number => ((at - RING.from) / RING.turn) * Math.PI * 2;
/** [각, t = 0 의 거리, 빠르기, 쓰러지는 시각]. 안쪽 일곱은 첫 바퀴에, 바깥 여섯은 둘째 바퀴에 맞는다 */
const RING_FOES: readonly (readonly [number, number, number, number])[] = [
  ...Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2 + 0.35;
    return [a, 42 + (i % 2) * 6, 3, RING.from + (RING.turn * a) / (Math.PI * 2) + 0.1] as const;
  }),
  ...Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + 0.8;
    return [a, 78 + (i % 2) * 6, 14, RING.from + RING.turn * (1 + a / (Math.PI * 2)) + 0.1] as const;
  }),
];

// ─── 사선 엄호 ───
const COVER = { loop: 3.4, hx: 26, hg: 74, ax: 104, ag: 54, hit: 0.5, from: 0.8, to: 2.6, every: 0.06 };
/** 동료를 둘러싼 적: [각, 쓰러지는 시각] */
const COVER_FOES = [[-0.5, 1.05], [2.5, 1.4], [0.7, 1.75], [-2.3, 2.1], [1.7, 2.45]] as const;
const coverAt = (f: (typeof COVER_FOES)[number], t: number): [number, number] => {
  const d = 30 - 6 * Math.min(t, f[1]);
  return [COVER.ax + Math.cos(f[0]) * d, COVER.ag + Math.sin(f[0]) * d * 0.7];
};

// ─── 겹탄막 ───
const TWIN: Sweep = { x: 80, y: 55, from: 0.4, to: 2.4, every: 0.05, half: 0.34, rate: 5.4, reach: 84, thick: true };
/** 앞과 뒤에 부채로 선 무리: [거리, 각] */
const TWIN_FAN = [[52, -0.27], [64, -0.1], [50, 0.06], [62, 0.22], [54, 0.33]] as const;

// ─── 요새 ───
const FORT = { loop: 3.4, cx: 70, cy: 60, on: 0.2, off: 3.05, r: 34 };
/** 방탄판 세 장의 양 끝: 오른쪽 위, 오른쪽 아래, 왼쪽 */
const FORT_PLATES: readonly (readonly [number, number, number, number])[] = [-Math.PI / 3, Math.PI / 3, Math.PI].map((a) => {
  const [px, py] = [FORT.cx + Math.cos(a) * FORT.r, FORT.cy + Math.sin(a) * FORT.r * 0.7];
  // 왼쪽 판은 옆으로 서면 가는 줄로만 보여, 조금 비스듬히 세운다
  const [tx, ty] = [-Math.sin(a) * 15 + (a === Math.PI ? 5 : 0), Math.cos(a) * 15 * 0.7];
  return [px - tx, py - ty, px + tx, py + ty] as const;
});
/** 오른쪽 틈으로 몰려드는 적 */
const FORT_KILLS: readonly Kill[] = [[0.8, 116, 58], [1.2, 122, 66], [1.6, 114, 62], [2.0, 124, 56], [2.4, 118, 68], [2.8, 120, 60]];

export const HEAVY_SCENES: readonly SceneArt[] = [
  {
    // 가속 사격: 쉬지 않고 쏘면 발밑 눈금이 달아오르며 탄 줄기가 촘촘해진다
    id: 'heavy_spin_up',
    loop: 3.6,
    still: 2.52,
    draw(s, t) {
      const [x, g] = [26, 64];
      const heat = t < SPIN.to ? ease(t, SPIN.from, SPIN.hot) : 1 - ease(t, SPIN.to, SPIN.to + 0.5);
      const start = (f: (typeof SPIN_FOES)[number]): number => f[1] + SPIN.speed * f[0];
      for (const [i, f] of [...SPIN_FOES.entries()].sort((a, b) => a[1][2] - b[1][2])) foe(s, start(f), f[2], t, { i, speed: SPIN.speed, hitAt: f[0], push: [4, 0] });
      arrive(s, SPIN_FOES.map((f) => [start(f), f[2]] as const).filter(([fx]) => fx < 168), t, 3.6, SPIN.speed);
      const firing = SPIN_SHOTS.some((at) => within(t, at, at + 0.04));
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing, spin: heat });
      const [mx, my] = gunTip(x, g, 'mg');
      // 달아오른 총열
      if (heat > 0.3) {
        s.globalAlpha = heat;
        box(s, heat > 0.9 ? INK.fireCore : INK.fire, mx - 6, my, 5, 1);
        s.globalAlpha = 1;
      }
      for (const [n, at] of SPIN_SHOTS.entries()) {
        const f = SPIN_FOES.find((o) => o[0] > at + 0.05) ?? SPIN_FOES[SPIN_FOES.length - 1];
        tracer(s, mx, my, start(f) - SPIN.speed * (at + 0.2), f[2] - 7 + (hash(n) - 0.5) * 4, (t - at) / 0.3, 'conventional', lerp(7, 13, ease(at, SPIN.from, SPIN.hot)), true);
      }
      // 발밑의 예열 눈금 여섯 칸: 식음 → 주황 → 백열
      box(s, INK.dark, x - 13, g + 3, 26, 6);
      for (let i = 0; i < 6; i++) box(s, heat * 6 > i + 0.3 ? (i < 2 ? '#ffb060' : i < 4 ? '#ff6a3a' : '#fff3b0') : '#34363f', x - 12 + i * 4, g + 4, 3, 4);
      if (heat >= 1) {
        // 다 달아오르면 눈금이 흰 테로 번쩍인다
        s.globalAlpha = beat(t, 0.24) < 0.5 ? 1 : 0.35;
        box(s, INK.white, x - 14, g + 2, 28, 1);
        box(s, INK.white, x - 14, g + 9, 28, 1);
        box(s, INK.white, x - 14, g + 2, 1, 8);
        box(s, INK.white, x + 13, g + 2, 1, 8);
        s.globalAlpha = 1;
      }
    },
  },
  {
    // 제압 사격: 달려오던 적이 기관총에 맞으면 걸음이 묶인다. 아직 안 맞은 적은 그 옆을 빠르게 지나온다
    id: 'heavy_pinning_fire',
    loop: 3.4,
    still: 1.62,
    draw(s, t) {
      for (const [i, f] of PIN_FOES.entries()) {
        const [y, hitAt, , dieAt] = f;
        const x = pinX(f, t);
        if (t < hitAt) s.alien('chaser', x, y, { act: 'move', k: t * 3.6 + hash(i) });
        else if (t < dieAt) {
          // 묶인 발 뒤로 끌리는 자국
          s.globalAlpha = 0.7;
          for (let j = 0; j < 3; j++) box(s, INK.spark, x + 5 + j * 4, y + (j % 2), 3 - (j >> 1), 1);
          s.globalAlpha = 1;
          s.alien('chaser', x, y, { act: t < hitAt + 0.2 ? 'hurt' : 'move', k: t < hitAt + 0.2 ? 0 : t * 0.9 + hash(i), flash: t < hitAt + 0.08 });
          slowMark(s, x, y - 27, t + i * 0.13);
        } else if (t < dieAt + 0.45) s.alien('chaser', x + 4 * easeOut((t - dieAt) / 0.3), y, { act: 'die', k: (t - dieAt) / 0.45, flash: t < dieAt + 0.08 });
      }
      arrive(s, PIN_FOES.map((f) => [pinX(f, 0), f[0]] as const).filter(([fx]) => fx < 166), t, 3.4, PIN.run);
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', firing: firingAt(t, PIN.from, PIN.to, 0.08), spin: 0.5 });
      const [mx, my] = gunTip(26, 64, 'mg');
      for (let n = 0; PIN.from + n * 0.08 < PIN.to; n++) {
        const at = PIN.from + n * 0.08;
        const [when, who] = PIN_EVENTS.find((e) => e[0] > at + 0.08) ?? PIN_EVENTS[PIN_EVENTS.length - 1];
        tracer(s, mx, my, pinX(PIN_FOES[who], Math.min(when, at + 0.2)), PIN_FOES[who][0] - 7 + (hash(n) - 0.5) * 4, (t - at) / 0.2, 'conventional', 8, true);
      }
    },
  },
  {
    // 탄띠 급탄: 같이 탄이 떨어져도 아래쪽은 장전 없이 새 탄띠를 이어 걸고 곧바로 다시 쏜다. 위쪽(능력 없음)은 그동안 장전한다
    id: 'heavy_ammo_belt',
    loop: BELT.loop,
    still: 1.62,
    draw(s, t) {
      const end = BELT.loop + BELT.dry;
      /** 쏘는 구간은 되풀이 끝을 넘어 0.1초까지 이어진다 */
      const u = t < BELT.dry ? t + BELT.loop : t;
      const flying = t < 0.4 ? t + BELT.loop : t;
      for (const [r, row] of BELT_ROWS.entries()) {
        const { ground, kills, xs } = row;
        const loading = within(t, BELT.dry, row.resume);
        const start = (j: number): number => xs[j] + BELT.speed * kills[j];
        for (let j = 0; j < kills.length; j++) {
          foe(s, start(j), ground, t, { i: j + r * 7, speed: BELT.speed, hitAt: kills[j], push: [4, 0] });
          if (t < 0.5) foe(s, start(j), ground, t + BELT.loop, { i: j + r * 7, speed: BELT.speed, hitAt: kills[j], push: [4, 0] });
        }
        const firing = !loading && beat(u, 0.09, row.resume) < 0.5;
        s.soldier('heavy', 26, ground, t, { gun: 'hmg', n: r, firing, reload: loading && r === 0 ? ease(t, BELT.dry, row.resume) : null });
        if (r === 1) {
          // 발치의 탄통과 총으로 이어진 탄띠
          box(s, INK.dark, 7, ground - 6, 10, 7);
          box(s, '#4f5a3a', 8, ground - 5, 8, 5);
          box(s, '#8a9666', 8, ground - 5, 8, 1);
          box(s, BRASS, 10, ground - 3, 4, 1);
          for (let i = 0; i < 6; i++) box(s, (i + (firing ? Math.floor(t * 20) : 0)) % 2 ? BRASS : '#8a6b2c', 15 + i * 2, ground - 6 - Math.round(Math.sin((i / 5) * Math.PI) * 2), 2, 1);
        }
        const [mx, my] = gunTip(26, ground, 'mg');
        for (let at = row.resume; at < end; at += 0.09) {
          const j = kills.findIndex((k) => k > at);
          const tx = j >= 0 ? start(j) - BELT.speed * at : start(0) - BELT.speed * (at - BELT.loop);
          tracer(s, mx, my, Math.min(158, tx), ground - 7, (flying - at) / 0.2, 'conventional', 8, true);
        }
        if (r === 0) {
          // 위쪽(능력 없음)은 한 걸음 물러나 보이게 덮는다
          s.globalAlpha = 0.38;
          box(s, '#1b1c25', 0, 0, 160, 47);
          s.globalAlpha = 1;
          for (let x = 2; x < 160; x += 6) box(s, '#3a3c4a', x, 47, 3, 1);
        }
        const frac = loading ? ease(t, BELT.dry, row.resume) : 1 - (u - row.resume) / (end - row.resume);
        ammoBar(s, 26, ground - 30, row.mag, frac, loading, r === 1 && within(t, BELT.dry, row.resume + 0.3));
      }
    },
  },
  {
    // 탄막: 2초 동안 기관총이 부채꼴로 크게 훑으며 두 배로 쏜다. 훑는 범위가 양끝 화살의 호로 보이고, 맞은 원거리 적은 조준이 끊긴다
    id: 'heavy_suppress',
    loop: 3,
    still: 1.2,
    draw(s, t) {
      const [from, to, every] = [0.4, 2.4, 0.04];
      const [x, g] = [24, 60];
      const HALF = 0.3;
      /** 훑는 각 (라디안, 0 = 오른쪽) */
      const sweep = (at: number): number => Math.sin((at - from) * 5.4) * HALF;
      const [px, py] = [x, g - 7];
      // 무리는 총에서 부채로 벌려 선다: [거리, 각]
      const fan = [[96, -0.26], [112, -0.15], [90, -0.06], [106, 0.12], [92, 0.2], [108, 0.27]] as const;
      const row: readonly Spot[] = fan.map(([d, a]) => [px + Math.cos(a) * d, py + Math.sin(a) * d + 7] as const);
      const on = within(t, from, to);
      if (on) {
        // 훑는 범위: 옅은 부채의 두 변과, 양끝에 화살이 달린 호
        s.globalAlpha = 0.3;
        cone(s, INK.white, px, py, HALF + 0.05, 132, true);
        s.globalAlpha = 0.75;
        for (let a = -HALF; a <= HALF; a += 0.05) box(s, INK.white, px + Math.cos(a) * 40, py + Math.sin(a) * 40, 2, 2);
        for (const side of [-1, 1]) {
          const [ax, ay] = [px + Math.cos(HALF * side) * 40, py + Math.sin(HALF * side) * 40];
          line(s, INK.white, ax, ay + side, ax - 5, ay - side * 2, 2);
          line(s, INK.white, ax, ay + side, ax + 4, ay - side * 4, 2);
        }
        s.globalAlpha = 1;
      }
      for (const [i, [fx, fy]] of row.entries()) {
        // 훑는 줄이 그 각을 처음 지나는 때에 맞는다
        let hitAt = to;
        for (let at = from; at < to; at += every) {
          if (Math.abs(sweep(at) - fan[i][1]) < 0.035) {
            hitAt = at + 0.28;
            break;
          }
        }
        foe(s, fx, fy, t, { i, hitAt, push: [6 * Math.cos(fan[i][1]), 6 * Math.sin(fan[i][1])] });
      }
      arrive(s, row, t, 3);
      // 원거리 적: 조준(wind)하다가 맞고 멈춘다
      const aimBroken = t >= 0.72 && t < 2.6;
      s.alien('spitter', 148, 58, { act: aimBroken ? (t < 1 ? 'hurt' : 'move') : 'wind', k: aimBroken ? 0 : beat(t, 0.6), flash: within(t, 0.72, 0.8) });
      if (aimBroken) stunStars(s, 148, 38, t);
      const now = on ? sweep(t) : 0;
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: firingAt(t, from, to, every), spin: ease(t, from, from + 0.5), aimX: Math.cos(now), aimY: Math.sin(now) });
      for (let i = 0; from + i * every < to; i++) {
        const at = from + i * every;
        const a = sweep(at);
        tracer(s, px + Math.cos(a) * 17, py + Math.sin(a) * 17, px + Math.cos(a) * 136, py + Math.sin(a) * 136, (t - at) / 0.3, 'conventional', i % 3 ? 8 : 13, true);
      }
    },
  },
  {
    // 거치 사격: 걸으면서 쏘면 넓게 흩어지던 탄(회색 점선 부채)이, 거치한 것처럼 좁은 줄기로 모인다
    id: 'heavy_braced',
    loop: BRACE.loop,
    still: 2.14,
    draw(s, t) {
      const [x, g] = [30, 64];
      // 뒤로 흐르는 바닥 자국 (걷는 중)
      for (let r = 0; r < 8; r++) for (let n = 0; n < 5; n++) box(s, r % 3 ? '#30323f' : '#11121a', hash(r + 200) * 48 + n * 48 - 16 * t - 8, 42 + r * 6 + (n % 2), 3 + (r % 2), 1);
      const [mx, my] = gunTip(x, g, 'mg');
      const braced = t >= BRACE.lock;
      s.globalAlpha = 0.55;
      cone(s, INK.steel, mx, my, BRACE.wide, 108, true);
      s.globalAlpha = 1;
      if (t >= BRACE.lock - 0.1 && t < BRACE.to) {
        s.globalAlpha = 0.5;
        cone(s, INK.white, mx, my, lerp(BRACE.wide, BRACE.tight, smooth(ease(t, BRACE.lock - 0.1, BRACE.lock + 0.15))), 108, false);
        s.globalAlpha = 1;
      }
      const start = (f: (typeof BRACE_FOES)[number]): number => f[1] + BRACE.speed * f[0];
      for (const [i, f] of [...BRACE_FOES.entries()].sort((a, b) => a[1][2] - b[1][2])) foe(s, start(f), f[2], t, { i, speed: BRACE.speed, hitAt: f[0], push: [5, 0] });
      arrive(s, BRACE_FOES.map((f) => [start(f), f[2]] as const).filter(([fx]) => fx < 168), t, BRACE.loop, BRACE.speed);
      s.soldier('heavy', x, g, t, { gun: 'hmg', moving: true, firing: firingAt(t, BRACE.from, BRACE.to, BRACE.every), spin: 0.5, aimX: 1, aimY: braced ? 0 : Math.sin(t * 23) * 0.14 });
      if (within(t, BRACE.lock - 0.1, BRACE.lock + 0.4)) targetMark(s, mx - 6, my + 1, 6, t, INK.white);
      for (let n = 0; BRACE.from + n * BRACE.every < BRACE.to; n++) {
        const at = BRACE.from + n * BRACE.every;
        const k = (t - at) / 0.26;
        if (at < BRACE.lock) {
          // 흩어진 탄은 적의 위아래로 빗나간다
          const a = (hash(n + 31) < 0.5 ? -1 : 1) * BRACE.wide * (0.45 + hash(n) * 0.5);
          tracer(s, mx, my, mx + Math.cos(a) * 112, my + Math.sin(a) * 112, k, 'conventional', 8, true);
        } else {
          const f = BRACE_FOES.find((o) => o[0] > at + 0.04) ?? BRACE_FOES[BRACE_FOES.length - 1];
          tracer(s, mx, my, start(f) - BRACE.speed * (at + 0.2), f[2] - 7 + (hash(n) - 0.5) * 5, k, 'conventional', 10, true);
        }
      }
    },
  },  {
    // 고폭탄 띠: 탄띠에 섞인 주황 탄이 맞은 자리에서 작게 터져 곁의 적까지 쓰러뜨린다
    id: 'heavy_he_rounds',
    loop: 3.5,
    still: 1.48,
    draw(s, t) {
      const [x, g] = [26, 64];
      const [mx, my] = gunTip(x, g, 'mg');
      for (const [j, [cx, cy]] of HE_CLUMPS.entries()) if (t > heAt(j)) scorch(s, cx, cy - 4, 9, 0.45 * (1 - ease(t, 3, 3.45)));
      const draws: [number, () => void][] = [];
      for (const [j, [cx, cy]] of HE_CLUMPS.entries()) {
        for (const [n, [ox, oy]] of HE_MATES.entries()) {
          draws.push([cy + oy, () => void foe(s, cx + ox + HE.speed * heAt(j), cy + oy, t, { i: j * 3 + n, speed: HE.speed, hitAt: heAt(j) + 0.02 + n * 0.02, push: [ox * 0.9 + 4, oy * 0.9] })]);
        }
      }
      for (const [, draw] of draws.sort((a, b) => a[0] - b[0])) draw();
      arrive(s, HE_CLUMPS.flatMap(([cx, cy], j) => HE_MATES.map(([ox, oy]) => [cx + ox + HE.speed * heAt(j), cy + oy] as const)).filter(([fx]) => fx < 166), t, 3.5, HE.speed);
      const now = HE_CLUMPS[Math.min(4, Math.max(0, Math.floor((t - HE.from) / (HE.each * HE.every))))];
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: firingAt(t, HE.from, HE.to, HE.every), spin: 0.5, aimX: 1, aimY: (now[1] - 7 - my) / 90 });
      // 발밑의 탄띠: 여섯 발마다 주황 탄이 끼어 있다
      const fired = Math.max(0, Math.floor((Math.min(t, HE.to) - HE.from) / HE.every));
      box(s, INK.dark, x - 14, g + 3, 28, 5);
      for (let i = 0; i < 13; i++) {
        const he = (fired + i) % HE.each === HE.each - 1;
        box(s, he ? INK.fire : '#8a6b2c', x - 13 + i * 2, g + (he ? 4 : 5), 1, he ? 3 : 2);
      }
      for (let n = 0; HE.from + n * HE.every < HE.to; n++) {
        const at = HE.from + n * HE.every;
        const j = Math.min(4, Math.floor(n / HE.each));
        const he = n % HE.each === HE.each - 1;
        const [tx, ty] = [HE_CLUMPS[j][0] + HE.speed * (heAt(j) - at - HE.flight), HE_CLUMPS[j][1] - 7 + (he ? 0 : (hash(n) - 0.5) * 7)];
        const k = (t - at) / HE.flight;
        tracer(s, mx, my, tx, ty, k, 'conventional', he ? 13 : 8, true);
        if (he && k > 0 && k < 1) {
          // 굵은 주황 탄두
          const [hx, hy] = [lerp(mx, tx, k), lerp(my, ty, k)];
          box(s, INK.dark, hx - 2, hy - 2, 6, 5);
          box(s, INK.fire, hx - 1, hy - 1, 4, 3);
          box(s, INK.white, hx + 1, hy, 2, 1);
        }
      }
      for (const [j, [cx, cy]] of HE_CLUMPS.entries()) {
        blastAt(s, cx, cy - 7, 15, ease(t, heAt(j), heAt(j) + 0.5));
        shockRing(s, INK.fireCore, cx, cy - 7, 17, ease(t, heAt(j), heAt(j) + 0.35));
      }
    },
  },
  {
    // 총 방패: 앞에 편 방탄판과 함께 걷는다. 적의 탄은 판에 막혀 튀고, 달려든 무리는 부딪혀 밀려난다
    id: 'heavy_gun_shield',
    loop: SHIELD.loop,
    still: 1.68,
    draw(s, t) {
      const { x, g, px, top, bottom, on, off } = SHIELD;
      // 뒤로 흐르는 바닥 자국 (걷는 중)
      for (let r = 0; r < 8; r++) for (let n = 0; n < 5; n++) box(s, r % 3 ? '#30323f' : '#11121a', hash(r + 200) * 48 + n * 48 - 16 * t - 8, 42 + r * 6 + (n % 2), 3 + (r % 2), 1);
      const open = ease(t, on, on + 0.25) - ease(t, off, off + 0.25);
      const up = within(t, on + 0.1, off + 0.1);
      const [mx, my] = gunTip(x, g, 'mg');
      const arrows: (() => void)[] = [];
      const kills: Kill[] = [];
      for (const [i, f] of SHIELD_FOES.entries()) {
        const [y, , dieAt] = f;
        const { x: fx, phase } = bumpX(f, Math.min(t, dieAt));
        kills.push([dieAt, bumpX(f, dieAt).x, y]);
        if (t >= dieAt) {
          if (t < dieAt + 0.45) s.alien('chaser', fx + 5 * easeOut((t - dieAt) / 0.3), y, { act: 'die', k: (t - dieAt) / 0.45, flash: t < dieAt + 0.08 });
          continue;
        }
        s.alien('chaser', fx, y, phase >= 0 && phase < 0.25 ? { act: 'hurt', k: 0, flash: phase < 0.08 } : { act: 'move', k: t * 2.4 + hash(i) });
        if (phase >= 0 && phase < 0.45) arrows.push(() => pushArrow(s, px + 12, y - 9, 1, 0, phase / 0.45, INK.white));
      }
      kills.sort((a, b) => a[0] - b[0]);
      // 원거리 적과 그 탄
      let flash = false;
      const hits: (() => void)[] = [];
      for (const [y, shots] of SHIELD_SPITS) {
        const aiming = shots.find((at) => within(t, at - 0.35, at + 0.1));
        s.alien('spitter', 148, y, aiming === undefined ? { act: 'move', k: 0 } : t < aiming ? { act: 'wind', k: ease(t, aiming - 0.35, aiming) } : { act: 'strike', k: ease(t, aiming, aiming + 0.1) });
        for (const at of shots) {
          const k = (t - at) / 0.32;
          const hy = lerp(y - 9, (top + bottom) / 2 - 8, 0.45);
          if (k > 0 && k < 1) s.shot('plasma', lerp(138, px + 5, k), lerp(y - 9, hy, k), Math.PI, t);
          const since = ease(t, at + 0.32, at + 0.62);
          if (since > 0 && since < 1) {
            flash ||= since < 0.25;
            hits.push(() => {
              sparks(s, px + 5, hy, since, '#b8f27a', 7, 9);
              hexFlash(s, px + 4, hy, 7, since, INK.shield);
            });
          }
        }
      }
      s.soldier('heavy', x, g, t, { gun: 'hmg', moving: true, firing: firingAt(t, 1.3, 3.1, 0.09), spin: 0.5 });
      plate(s, px + 5, top, px - 5, bottom, open, flash && up);
      if (up) gunline(s, t, mx, my, kills, { from: 1.3, to: 3.1, every: 0.09, speed: 0, thick: true });
      for (const draw of hits) draw();
      for (const draw of arrows) draw();
    },
  },
  {
    // 발 묶기: 여섯 번 맞은 적(머리 위 눈금)이 자물쇠가 걸려 그 자리에 아예 멈춰 선다
    id: 'heavy_lockdown',
    loop: 3.6,
    still: 1.86,
    draw(s, t) {
      const [x, g] = [26, 64];
      const [mx, my] = gunTip(x, g, 'mg');
      const locked = within(t, lockAt, LOCK.die);
      const bx = lockX(t);
      const hits = Math.max(0, Math.min(LOCK.hits, Math.floor((t - LOCK.from - LOCK.flight) / LOCK.every) + 1));
      // 뒤따르는 둘
      const tail: readonly Kill[] = [[2.95, 122, 52], [3.25, 118, 76]];
      foe(s, tail[0][1] + LOCK.speed * tail[0][0], tail[0][2], t, { i: 1, speed: LOCK.speed, hitAt: tail[0][0], push: [5, 0] });
      if (locked) {
        // 발밑의 죔쇠
        ringAt(s, INK.dark, bx, LOCK.g, 11, 2, 2);
        ringAt(s, INK.spark, bx, LOCK.g - 1, 11, 2, 2);
      }
      if (t < lockAt) {
        const since = (t - LOCK.from - LOCK.flight) % LOCK.every;
        s.alien('brute', bx, LOCK.g, { act: 'move', k: t * 1.8, flash: hits > 0 && since >= 0 && since < 0.05 });
      } else if (t < LOCK.die) s.alien('brute', bx, LOCK.g, { act: t < lockAt + 0.25 ? 'hurt' : 'move', k: 0, flash: t < lockAt + 0.08 });
      else if (t < LOCK.die + 0.45) s.alien('brute', bx + 6 * easeOut((t - LOCK.die) / 0.3), LOCK.g, { act: 'die', k: (t - LOCK.die) / 0.45, flash: t < LOCK.die + 0.08 });
      foe(s, tail[1][1] + LOCK.speed * tail[1][0], tail[1][2], t, { i: 2, speed: LOCK.speed, hitAt: tail[1][0], push: [5, 0] });
      arrive(s, [[LOCK.x, LOCK.g]], t, 3.6, LOCK.speed, 'brute');
      const aim = t < LOCK.die ? LOCK.g : t < tail[0][0] ? tail[0][2] : tail[1][2];
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: firingAt(t, LOCK.from, 3.25, 0.08), spin: 0.5, aimX: 1, aimY: (aim - g) / 90 });
      for (let n = 0; LOCK.from + n * 0.08 < LOCK.die; n++) {
        const at = LOCK.from + n * 0.08;
        tracer(s, mx, my, lockX(at + LOCK.flight) - 4, LOCK.g - 12 + (hash(n) - 0.5) * 8, (t - at) / LOCK.flight, 'conventional', 8, true);
      }
      gunline(s, t, mx, my, tail, { from: LOCK.die, to: 3.25, every: 0.08, speed: LOCK.speed, thick: true });
      if (t < LOCK.die) {
        // 맞은 횟수: 여섯 칸이 차면 자물쇠가 걸린다
        if (!locked) pips(s, bx, LOCK.g - 36, hits, LOCK.hits, INK.spark, 2);
        else {
          padlock(s, bx, LOCK.g - 34 - (t < lockAt + 0.15 ? 2 : 0), t < lockAt + 0.15);
          // 풀릴 때까지 줄어드는 금
          box(s, INK.dark, bx - 7, LOCK.g - 28, 15, 3);
          box(s, INK.spark, bx - 6, LOCK.g - 27, Math.round(13 * (1 - ease(t, lockAt, LOCK.die))), 1);
        }
      }
      shockRing(s, INK.spark, bx, LOCK.g - 8, 22, ease(t, lockAt, lockAt + 0.4));
    },
  },
  {
    // 긴 총열: 탄이 전의 사거리(회색 점선 호)를 넘어 멀리 가고, 줄지어 선 셋을 한 줄로 꿰뚫는다
    id: 'heavy_long_barrel',
    loop: 3.2,
    still: 0.84,
    draw(s, t) {
      const [x, g] = [22, 62];
      const [bx, my] = gunTip(x, g, 'mg');
      const mx = bx + 5;
      const [was, now] = [66, 116];
      /** [각, 쏘기 시작하는 시각] */
      const rows = [[-0.14, 0.5], [0.16, 1.4], [0.01, 2.3]] as const;
      // 전의 사거리와 늘어난 사거리
      for (let a = -0.62; a <= 0.62; a += 0.07) box(s, INK.steel, bx + Math.cos(a) * was, my + Math.sin(a) * was, 2, 1);
      const reach = lerp(was, now, easeOut(ease(t, 0.05, 0.45)));
      s.globalAlpha = 0.8;
      for (let a = -0.4; a <= 0.4; a += 0.06) box(s, INK.white, bx + Math.cos(a) * reach, my + Math.sin(a) * reach, 2, 1);
      s.globalAlpha = 1;
      for (const side of [-1, 1]) pushArrow(s, bx + Math.cos(side * 0.3) * was, my + Math.sin(side * 0.3) * was, Math.cos(side * 0.3), Math.sin(side * 0.3), ease(t, 0.05, 0.6), INK.white);
      const draws: [number, () => void][] = [];
      const pierced: (() => void)[] = [];
      for (const [r, [a, at]] of rows.entries()) {
        for (let n = 0; n < 3; n++) {
          const d = 76 + n * 14;
          const hitAt = at + 0.12 + n * 0.1;
          const [fx, fy] = [bx + Math.cos(a) * d, my + Math.sin(a) * d + 7 + (n % 2 ? 1 : -1)];
          draws.push([fy, () => {
            const f = foe(s, fx + 4 * hitAt, fy, t, { i: r * 3 + n, speed: 4, hitAt, push: [6, a * 12] });
            pierced.push(() => sparks(s, f.x + 3, fy - 8, ease(t, hitAt, hitAt + 0.3), INK.fireCore, 6, 7));
          }]);
        }
      }
      for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
      const cur = rows.find(([, at]) => within(t, at - 0.25, at + 0.55));
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: rows.some(([, at]) => firingAt(t, at, at + 0.4, 0.08)), spin: 0.5, aimX: 1, aimY: cur ? Math.sin(cur[0]) : 0 });
      // 길어진 총열
      const tilt = cur ? Math.sin(cur[0]) * 5 : 0;
      line(s, INK.dark, bx - 1, my - 1, mx, my - 1 + tilt, 3);
      line(s, '#c9ced6', bx, my, mx, my + tilt, 1);
      for (const [a, at] of rows) {
        for (let n = 0; n < 5; n++) {
          const k = (t - at - n * 0.08) / 0.3;
          if (k <= 0 || k >= 1) continue;
          const [ux, uy] = [Math.cos(a), Math.sin(a)];
          // 지나온 길이 한 줄로 남는다
          s.globalAlpha = 0.3;
          line(s, INK.fireCore, mx + ux * 4, my + uy * 4, mx + ux * k * now, my + uy * k * now, 1);
          s.globalAlpha = 1;
          tracer(s, mx, my, mx + ux * now, my + uy * now, k, 'conventional', 16, true);
        }
      }
      for (const draw of pierced) draw();
    },
  },
  {
    // 전방위 사격: 둘러싸이면 제자리에서 한 바퀴를 돌며 쏟아붓는다. 도는 쪽을 따라 둘레의 적이 차례로 쓰러진다
    id: 'heavy_ring_fire',
    loop: 3.4,
    still: 1.3,
    draw(s, t) {
      const { x, g, from, to, every } = RING;
      const on = within(t, from, to);
      const now = on ? ringAngle(t) : 0;
      const [py, squash] = [g - 7, 0.7];
      if (on) {
        // 도는 쪽을 알리는 발밑의 꼬리
        for (let d = 0; d < 2.6; d += 0.16) {
          s.globalAlpha = 0.85 * (1 - d / 2.6);
          box(s, INK.white, x + Math.cos(now - d) * 19 - 1, g - 2 + Math.sin(now - d) * 12, 2, 2);
        }
        s.globalAlpha = 1;
      }
      const draw = (front: boolean): void => {
        for (const [i, [a, r, speed, hitAt]] of RING_FOES.entries()) {
          if (Math.sin(a) >= 0 !== front) continue;
          closer(s, x, g, a, r, t, { i, speed, hitAt, push: 9 });
          const k = ease(t, 2.95, 3.4);
          if (k > 0 && i < 7) {
            s.globalAlpha = k;
            closer(s, x, g, a, r, t - 3.4, { i, speed });
            s.globalAlpha = 1;
          }
        }
      };
      draw(false);
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: firingAt(t, from, to, every), spin: ease(t, from, from + 0.4), faceX: Math.cos(now), faceY: Math.sin(now), aimX: Math.cos(now), aimY: Math.sin(now) });
      draw(true);
      for (let i = 0; from + i * every < to; i++) {
        const at = from + i * every;
        const a = ringAngle(at);
        const [ux, uy] = [Math.cos(a), Math.sin(a) * squash];
        tracer(s, x + ux * 15, py + uy * 15, x + ux * 66, py + uy * 66, (t - at) / 0.2, 'conventional', i % 3 ? 8 : 12, true);
      }
    },
  },
  {
    // 사선 엄호: 동료가 맞으면 그 동료 둘레(파란 고리)의 적만 골라 빠르게 쏜다. 제 앞의 적은 잠시 미룬다
    id: 'heavy_ally_cover',
    loop: COVER.loop,
    still: 1.52,
    draw(s, t) {
      const { hx, hg, ax, ag, hit, from, to, every } = COVER;
      const [mx, my] = gunTip(hx, hg, 'mg');
      const on = within(t, hit + 0.1, to + 0.2);
      if (on) {
        // 지켜 주는 범위
        const r = 31 + (beat(t, 0.5) < 0.5 ? 0 : 1);
        ringAt(s, INK.dark, ax, ag - 7, r, 2, 2);
        ringAt(s, INK.ally, ax, ag - 8, r, 2, 2);
      }
      const draw = (front: boolean): void => {
        for (const [i, f] of COVER_FOES.entries()) {
          if (Math.sin(f[0]) >= 0 !== front) continue;
          closer(s, ax, ag, f[0], 30, t, { i, speed: 6, hitAt: f[1], push: 8 });
        }
      };
      draw(false);
      s.soldier('infantry', ax, ag, t, { gun: 'assaultRifle', n: 1, hitFlash: within(t, hit, hit + 0.08), firing: within(t, 1.5, 1.56) || within(t, 2.3, 2.36), ...(within(t, hit, hit + 0.2) ? { act: { kind: 'hit', k: ease(t, hit, hit + 0.2) } } : {}) });
      cellsBar(s, ax, ag, t < hit ? 3 : 2, 3, { lost: ease(t, hit, hit + 0.5) });
      draw(true);
      // 기관총병 앞의 적: 엄호하는 동안은 그대로 다가오고, 끝나면 쓰러진다
      const own: readonly Kill[] = [[2.9, 96, 78], [3.15, 104, 84]];
      for (const [i, k] of own.entries()) foe(s, k[1] + 8 * k[0], k[2], t, { i: i + 6, speed: 8, hitAt: k[0], push: [5, 0] });
      const d = Math.hypot(ax - mx, ag - 8 - my);
      const covering = within(t, from - 0.15, to);
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', firing: firingAt(t, from, to, every) || firingAt(t, to + 0.12, 3.15, 0.09), spin: covering ? 1 : 0.4, aimX: covering ? (ax - mx) / d : 1, aimY: covering ? (ag - 8 - my) / d : 0.1 });
      guardRing(s, ax, ag, ease(t, hit, hit + 0.3), 'lost');
      for (let n = 0; from + n * every < to; n++) {
        const at = from + n * every;
        const f = COVER_FOES.find((o) => o[1] > at + 0.04) ?? COVER_FOES[COVER_FOES.length - 1];
        const [fx, fy] = coverAt(f, at + 0.18);
        tracer(s, mx, my - 2, fx, fy - 7 + (hash(n) - 0.5) * 4, (t - at) / 0.18, 'conventional', 9, true);
      }
      gunline(s, t, mx, my, own, { from: to + 0.12, to: 3.15, every: 0.09, speed: 8, thick: true });
      if (within(t, hit + 0.05, hit + 0.6)) targetMark(s, ax, ag - 10, 13, t, INK.ally);
    },
  },
  {
    // 겹탄막: 탄막이 앞과 등 뒤 두 부채로 함께 훑는다. 앞뒤에서 몰려든 무리가 한꺼번에 쓸린다
    id: 'heavy_twin_sweep',
    loop: 3,
    still: 1.2,
    draw(s, t) {
      const [x, g] = [TWIN.x, TWIN.y + 7];
      const back: Sweep = { ...TWIN, x: TWIN.x - 4, dir: -1 };
      const on = within(t, TWIN.from, TWIN.to);
      if (on) {
        s.globalAlpha = 0.32;
        cone(s, INK.white, TWIN.x, TWIN.y, TWIN.half + 0.06, 84, true);
        cone(s, INK.white, back.x, back.y, TWIN.half + 0.06, 84, true, -1);
        s.globalAlpha = 1;
      }
      const spots: Spot[] = [];
      for (const dir of [1, -1] as const) {
        const c = dir > 0 ? TWIN : back;
        for (const [i, [d, a]] of TWIN_FAN.entries()) {
          const hitAt = sweepHit(c, a, d);
          const [fx, fy] = [c.x + dir * Math.cos(a) * d + dir * 4 * hitAt, c.y + Math.sin(a) * d + 7];
          foe(s, fx, fy, t, { i: i + (dir > 0 ? 0 : 5), dir: dir > 0 ? 4 : 0, speed: dir * 4, hitAt, push: [dir * 7 * Math.cos(a), 7 * Math.sin(a)] });
          if (dir > 0) spots.push([fx, fy]);
          else if (t > 2.55) {
            s.globalAlpha = ease(t, 2.55, 3);
            s.alien('chaser', fx - 4 * (3 - t), fy, { act: 'move', k: t * 2 + i, dir: 0 });
            s.globalAlpha = 1;
          }
        }
      }
      arrive(s, spots, t, 3, 4);
      const now = on ? sweepAngle(TWIN, t) : 0;
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: firingAt(t, TWIN.from, TWIN.to, TWIN.every), spin: ease(t, TWIN.from, TWIN.from + 0.5), aimX: Math.cos(now), aimY: Math.sin(now) });
      if (firingAt(t, TWIN.from, TWIN.to, TWIN.every)) {
        // 등 뒤로 나가는 총구 불꽃
        const [fx, fy] = [back.x - Math.cos(now) * 9, back.y + Math.sin(now) * 9];
        box(s, INK.fire, fx - 3, fy - 2, 5, 4);
        box(s, INK.white, fx - 1, fy - 1, 3, 2);
      }
      sweepFire(s, t, TWIN);
      sweepFire(s, t, back);
    },
  },
  {
    // 요새: 방탄판 세 장이 분대를 둘러 펴지고, 그 틈으로 모두가 거치한 듯 굵고 곧은 탄을 쏜다. 판에 붙은 적은 들어오지 못한다
    id: 'heavy_fortress',
    loop: FORT.loop,
    still: 1.52,
    draw(s, t) {
      const { cx, cy, on, off, loop } = FORT;
      const open = ease(t, on, on + 0.3) - ease(t, off, off + 0.25);
      const up = within(t, on + 0.2, off);
      const [from, to] = [0.55, 2.95];
      // 둘레의 발밑 고리
      if (up) {
        s.globalAlpha = 0.3;
        for (let a = 0; a < Math.PI * 2; a += 0.12) box(s, INK.white, cx + Math.cos(a) * FORT.r, cy + Math.sin(a) * FORT.r * 0.7, 2, 1);
        s.globalAlpha = 1;
      }
      /** 판에 막힌 적: [각, 거리] */
      const stuck = [[-1.2, 46], [-0.75, 47], [0.9, 47], [1.3, 46], [3.0, 46], [-2.95, 47]] as const;
      /** 왼쪽 틈으로 오는 적: [각, 쓰러지는 시각] */
      const gaps = [[-2.1, 1.1], [-2.2, 2.2], [2.15, 1.5], [2.05, 2.6]] as const;
      const far = (i: number): void => {
        const [a, r] = stuck[i];
        // 판이 펴지면 밀려나 그 앞에서 발만 구른다
        const d = r - 6 * (1 - ease(t, on, on + 0.3)) + (t > off ? -6 * ease(t, off, loop) : 0);
        s.alien('chaser', cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7, { act: 'move', k: t * 1.4 + i * 0.3, dir: Math.cos(a) >= 0 ? 4 : 0 });
      };
      const gap = (i: number): void => void closer(s, cx, cy, gaps[i][0], 44 + 12 * gaps[i][1], t, { i: i + 8, speed: 12, hitAt: gaps[i][1], push: 7 });
      far(0);
      far(1);
      gap(0);
      gap(1);
      plate(s, ...FORT_PLATES[0], open);
      far(5);
      far(4);
      plate(s, ...FORT_PLATES[2], open);
      for (const [i, k] of [...FORT_KILLS.entries()].sort((a, b) => a[1][2] - b[1][2])) foe(s, k[1] + 14 * k[0], k[2], t, { i, speed: 14, hitAt: k[0], push: [6, 0] });
      const firing = firingAt(t, from, to, 0.08);
      s.soldier('infantry', 56, 54, t, { gun: 'assaultRifle', face: -1, aimX: -0.75, aimY: -0.66, firing: firingAt(t, from, to, 0.16) });
      s.soldier('heavy', 76, 64, t, { gun: 'hmg', firing, spin: 0.7 });
      s.soldier('assault', 58, 74, t, { gun: 'pumpShotgun', face: -1, aimX: -0.75, aimY: 0.66, firing: firingAt(t, from + 0.2, to, 0.45) });
      gap(2);
      gap(3);
      far(2);
      far(3);
      plate(s, ...FORT_PLATES[1], open);
      // 세 사람의 굵은 탄 줄기
      const [mx, my] = gunTip(76, 64, 'mg');
      gunline(s, t, mx, my, FORT_KILLS, { from, to, every: 0.08, speed: 14, thick: true, len: 12 });
      for (let n = 0; from + n * 0.16 < to; n++) tracer(s, 46, 43, 12, 14, (t - from - n * 0.16) / 0.16, 'conventional', 10, true);
      for (let n = 0; from + 0.2 + n * 0.45 < to; n++) tracer(s, 48, 72, 14, 96, (t - from - 0.2 - n * 0.45) / 0.16, 'conventional', 10, true);
      // 거치 표시: 펴지는 순간 총구에 흰 꺾쇠
      if (within(t, on + 0.2, on + 0.75)) {
        targetMark(s, mx - 6, my + 1, 6, t, INK.white);
        targetMark(s, 48, 45, 5, t, INK.white);
        targetMark(s, 50, 70, 5, t, INK.white);
      }
    },
  },
];

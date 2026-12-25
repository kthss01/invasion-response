// 중화기병 능력의 장면 (classes.ts 의 heavy_*). 로켓은 폭발, 기관총은 탄 줄기로 읽힌다.
// 로켓 갈래는 터진 자리에 남는 것(넓은 고리, 두 자리, 초록 산, 밀려남, 여섯 발, 불길)으로,
// 기관총 갈래는 탄 줄기의 모양(빨라짐, 묶임, 긴 탄띠, 좁은 부채, 훑기)으로 서로 가른다.
import {
  INK,
  beat,
  blastAt,
  box,
  ease,
  easeOut,
  firingAt,
  foe,
  gunTip,
  hash,
  lerp,
  line,
  lob,
  puff,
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

/** 적이 선 자리 [x, 발밑 y] */
type Spot = readonly [number, number];

const LAUNCH_SMOKE = '#8a8880';
/** 부식 탄두의 산 (회복의 초록과 다른 누런 초록) */
const ACID = '#c3e04a';
const ACID_DEEP = '#6f9a2c';
const BRASS = '#ffd27a';

/** 로켓이 떨어지는 무리 (오른쪽 가운데) */
const CLUSTER: readonly Spot[] = [[132, 47], [116, 50], [124, 58], [141, 56], [113, 66], [131, 68], [146, 66]];

/** 걷는 적의 걸음 진행 (foe 와 같은 식이라 이어 붙는다) */
const stepOf = (i: number, t: number): number => t * (1.6 + hash(i + 11) * 0.6) + hash(i) * 3;

/** 되풀이의 끝 0.45초: 다음 무리가 옅게 걸어 들어와 t = 0 의 자리에 닿는다 (이음매가 튀지 않게) */
export function arrive(s: Stage, spots: readonly Spot[], t: number, loop: number, speed = 6, look: 'chaser' | 'brute' = 'chaser'): void {
  const k = ease(t, loop - 0.45, loop);
  if (k <= 0) return;
  s.globalAlpha = k;
  for (const [i, [x, y]] of spots.entries()) s.alien(look, x + speed * (loop - t), y, { act: 'move', k: stepOf(i, t - loop) });
  s.globalAlpha = 1;
}

/** 로켓 한 발: at 에 (x0, y0) 어깨에서 떠나 hit 에 (x1, y1) 에 닿는다. arc 만큼 휘고 꼬리 연기를 끈다 */
export function rocket(s: Stage, t: number, at: number, hit: number, x1: number, y1: number, arc = 0, x0 = 40, y0 = 51): void {
  const k = (t - at) / (hit - at);
  if (k <= 0 || k >= 1) return;
  for (let i = 4; i >= 1; i--) {
    const q = k - i * 0.07;
    if (q <= 0) continue;
    const [px, py] = lob(x0, y0, x1, y1, q, arc);
    puff(s, px, py + 1, 3, i / 5, LAUNCH_SMOKE);
  }
  const [x, y] = lob(x0, y0, x1, y1, k, arc);
  const [nx, ny] = lob(x0, y0, x1, y1, k + 0.03, arc);
  s.shot('rocket', x, y, Math.atan2(ny - y, nx - x), t);
}

/** 로켓을 쏘는 동작 (0.35초 동안 뒤로 밀린다) */
export const launching = (t: number, at: number): { kind: 'rocket'; k: number } | null => (within(t, at, at + 0.35) ? { kind: 'rocket', k: ease(t, at, at + 0.35) } : null);

// ─── 일제 포격 ───
const BARRAGE_HITS: readonly Spot[] = [[98, 52], [120, 72], [136, 44], [104, 76], [146, 64], [122, 56]];
const BARRAGE_ARC = [12, -7, 16, -11, 5, 9] as const;
const barrageAt = (j: number): number => 0.3 + j * 0.24;
/** [x, 발밑 y, 맞는 로켓 번호] */
const BARRAGE_FOES: readonly (readonly [number, number, number])[] = BARRAGE_HITS.flatMap(([x, y], j) => (j % 3 === 2 ? [[x, y + 3, j] as const] : [[x - 5, y + 4, j] as const, [x + 7, y - 1, j] as const])).sort((a, b) => a[1] - b[1]);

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

/** 느려짐 표시: 머리 위에서 내려앉는 푸른 겹꺾쇠 */
function slowMark(s: Stage, x: number, y: number, t: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y) + (beat(t, 0.5) < 0.5 ? 0 : 1)];
  for (const [pad, c] of [[1, INK.dark], [0, INK.spark]] as const) {
    for (let j = 0; j < 2; j++) for (let i = -2; i <= 2; i++) box(s, c, cx + i - pad, cy + j * 3 + 2 - Math.abs(i) - pad, 1 + pad * 2, 1 + pad * 2);
  }
}

// ─── 부식 탄두 ───
const CORRODE = { hit: 0.7, x: 120, y: 58 };
/** [외형, x, 발밑 y, 쓰러지는 시각]. 뒤에 선 것부터 */
const CORRODE_FOES = [['chaser', 138, 50, 2.75], ['chaser', 110, 52, 1.7], ['brute', 125, 64, 2.45], ['chaser', 112, 74, 2], ['chaser', 140, 76, 3]] as const;
/** 산을 뒤집어쓴 적의 자리: 걸어오다 폭발에 조금 밀리고, 그 뒤로는 느릿하게 다가온다 */
function corrodedAt(f: (typeof CORRODE_FOES)[number], t: number): [number, number] {
  if (t < CORRODE.hit) return [f[1] - 5 * t, f[2]];
  const since = t - CORRODE.hit;
  const shove = easeOut(since / 0.3) * 0.3;
  return [f[1] - 5 * CORRODE.hit + (f[1] - CORRODE.x) * shove - Math.max(0, since - 0.6) * 3, f[2] + (f[2] - 6 - CORRODE.y) * shove];
}

/** 산 방울 표시 (검은 테) */
function acidDrop(s: Stage, x: number, y: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 1, cy - 3, 3, 2);
  box(s, INK.dark, cx - 2, cy - 1, 5, 5);
  box(s, ACID, cx, cy - 2, 1, 1);
  box(s, ACID, cx - 1, cy, 3, 3);
  box(s, ACID_DEEP, cx + 1, cy + 2, 1, 1);
  box(s, INK.white, cx - 1, cy, 1, 1);
}

// ─── 충격 탄두 ───
const SHOCK = { hit: 0.7, x: 98, y: 56, loop: 3 };
/** 폭발 앞쪽의 둘은 쓰러지고 나머지는 밀려난다 */
const SHOCK_FOES: readonly Spot[] = [[118, 46], [132, 52], [106, 54], [120, 60], [110, 66], [134, 68], [124, 76]];
const shockDead = (i: number): boolean => i === 2 || i === 4;

// ─── 탄띠 급탄 ───
const BELT = { loop: 3, dry: 0.1, speed: 36 };
/** 위 = 능력 없음(탄창 5칸, 긴 장전), 아래 = 탄띠 급탄(6칸, 짧은 장전). 둘 다 0.1초에 탄이 떨어진다 */
const BELT_ROWS: readonly { ground: number; mag: number; resume: number; kills: readonly number[]; xs: readonly number[] }[] = [
  { ground: 42, mag: 5, resume: 1.9, kills: [2.1, 2.4, 2.7, 2.95], xs: [84, 96, 108, 122] },
  { ground: 84, mag: 6, resume: 1.27, kills: [1.45, 1.75, 2.05, 2.35, 2.65, 2.95], xs: [118, 124, 120, 126, 122, 128] },
];

/** 머리 위의 탄창 눈금: n 칸 가운데 frac 만큼 찼다. loading 이면 차오르는 파란 칸, extra 면 마지막 칸(늘어난 탄창)에 흰 테 */
function ammoBar(s: Stage, x: number, y: number, n: number, frac: number, loading: boolean, extra: boolean): void {
  const w = n * 4 + 1;
  const x0 = Math.round(x - w / 2);
  box(s, INK.dark, x0, y, w, 5);
  for (let i = 0; i < n; i++) box(s, frac * n > i + 0.02 ? (loading ? INK.spark : BRASS) : '#3a3320', x0 + 1 + i * 4, y + 1, 3, 3);
  if (extra) {
    const ex = x0 + (n - 1) * 4;
    box(s, INK.white, ex, y, 5, 1);
    box(s, INK.white, ex, y + 4, 5, 1);
    box(s, INK.white, ex, y, 1, 5);
    box(s, INK.white, ex + 4, y, 1, 5);
  }
}

// ─── 거치 사격 ───
const BRACE = { loop: 3, from: 0.15, lock: 1.2, to: 2.9, wide: 0.25, tight: 0.085, speed: 22, every: 0.07 };
/** [쓰러지는 시각, 그때의 x, 발밑 y] */
const BRACE_FOES = [[1.6, 92, 62], [1.85, 100, 66], [2.1, 108, 60], [2.35, 104, 64], [2.6, 112, 62], [2.8, 118, 66]] as const;

/** 부채의 두 변 (총구에서 half 라디안씩 벌어진다). dotted 면 점선 */
function cone(s: Stage, color: string, x: number, y: number, half: number, len: number, dotted: boolean): void {
  for (const side of [-1, 1]) {
    const [dx, dy] = [Math.cos(half * side), Math.sin(half * side)];
    if (!dotted) line(s, color, x + dx * 8, y + dy * 8, x + dx * len, y + dy * len, 1);
    else for (let d = 8; d < len; d += 4) box(s, color, x + dx * d, y + dy * d, 2, 1);
  }
}

export const HEAVY_SCENES: readonly SceneArt[] = [
  {
    // 로켓 발사기: 밀집한 무리에 로켓 한 발. 0.3초에 쏘고 0.75초에 터진다
    id: 'heavy_rocket_launcher',
    loop: 2.6,
    still: 0.95,
    draw(s, t) {
      const hit = 0.75;
      if (t > hit) scorch(s, 124, 58, 20, 0.5 * (1 - ease(t, 2.1, 2.6)));
      for (const [i, [x, y]] of CLUSTER.entries()) foe(s, x, y, t, { i, hitAt: hit + hash(i) * 0.06, push: [(x - 128) * 0.5, (y - 58) * 0.4] });
      arrive(s, CLUSTER, t, 2.6);
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', act: launching(t, 0.3) });
      rocket(s, t, 0.3, hit, 122, 57);
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), LAUNCH_SMOKE); // 뒤로 빠지는 발사 연기
      blastAt(s, 124, 58, 32, ease(t, hit, hit + 0.85));
    },
  },
  {
    // 광역 탄두: 원래 반경(회색 점선)보다 넓게 터져, 고리 밖에 있던 적까지 쓰러진다
    id: 'heavy_wide_blast',
    loop: 3,
    still: 1.2,
    draw(s, t) {
      const [fire, hit] = [0.6, 1];
      const [cx, cy, was, now] = [122, 56, 19, 31];
      const spots: readonly Spot[] = [[108, 40], [138, 42], [116, 58], [128, 60], [149, 62], [96, 64], [122, 68], [124, 86]];
      if (t > hit) scorch(s, cx, cy, 30, 0.5 * (1 - ease(t, 2.4, 2.9)));
      if (t < hit + 0.1) {
        // 원래 반경과, 거기서 넓어지는 새 반경
        ringAt(s, INK.steel, cx, cy, was, 1, 3);
        const r = lerp(was, now, easeOut(ease(t, 0.1, 0.5)));
        ringAt(s, INK.fire, cx, cy, r, t < 0.5 ? 2 : 1, 2);
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          pushArrow(s, cx + Math.cos(a) * was, cy + Math.sin(a) * was, Math.cos(a), Math.sin(a), ease(t, 0.1, 0.6), INK.fire);
        }
      }
      for (const [i, [x, y]] of spots.entries()) foe(s, x + 6, y, t, { i, hitAt: hit + 0.03 + Math.hypot(x - cx, y - 6 - cy) * 0.003, push: [(x - cx) * 0.4, (y - 6 - cy) * 0.4] });
      arrive(s, spots.map(([x, y]) => [x + 6, y] as const), t, 3);
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', act: launching(t, fire) });
      rocket(s, t, fire, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, fire, fire + 0.6), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 44, ease(t, hit, hit + 0.95));
      // 불덩이 위에 원래 반경을 다시 찍어, 얼마나 넘쳤는지 보인다
      if (within(t, hit, hit + 0.75)) {
        ringAt(s, INK.dark, cx, cy, was, 2, 3);
        ringAt(s, INK.white, cx, cy, was, 1, 3);
      }
    },
  },
  {
    // 예비 로켓: 첫 발은 가장 몰린 자리에, 둘째 발은 그 폭발 밖의 다음 무리에 떨어진다
    id: 'heavy_extra_rocket',
    loop: 2.8,
    still: 1.08,
    draw(s, t) {
      const first: readonly Spot[] = [[116, 64], [104, 68], [124, 72], [110, 76], [98, 80]];
      const second: readonly Spot[] = [[140, 38], [128, 40], [146, 46], [134, 48]];
      const [hitA, hitB] = [0.72, 0.98];
      if (t > hitA) scorch(s, 110, 68, 17, 0.5 * (1 - ease(t, 2.3, 2.8)));
      if (t > hitB) scorch(s, 137, 38, 15, 0.5 * (1 - ease(t, 2.3, 2.8)));
      for (const [i, [x, y]] of second.entries()) foe(s, x + 5, y, t, { i: i + 5, hitAt: hitB + i * 0.02, push: [(x - 137) * 0.6, (y - 44) * 0.5] });
      for (const [i, [x, y]] of first.entries()) foe(s, x + 4, y, t, { i, hitAt: hitA + i * 0.02, push: [(x - 110) * 0.5, (y - 72) * 0.5] });
      arrive(s, [...first, ...second].map(([x, y]) => [x + 4, y] as const), t, 2.8);
      s.soldier('heavy', 26, 60, t, { gun: 'hmg', act: launching(t, 0.3) ?? launching(t, 0.5) });
      rocket(s, t, 0.3, hitA, 108, 66, -4, 40, 47);
      rocket(s, t, 0.5, hitB, 136, 38, 5, 40, 47);
      puff(s, 20, 50, 5, ease(t, 0.3, 0.8), LAUNCH_SMOKE);
      puff(s, 17, 53, 5, ease(t, 0.5, 1.1), LAUNCH_SMOKE);
      blastAt(s, 110, 66, 27, ease(t, hitA, hitA + 0.8));
      blastAt(s, 137, 38, 25, ease(t, hitB, hitB + 0.8));
    },
  },
  {
    // 부식 탄두: 로켓에서 살아남은 적이 산을 뒤집어쓰고, 뒤이은 기관총에 금세 녹아내린다
    id: 'heavy_corrode',
    loop: 3.5,
    still: 1.62,
    draw(s, t) {
      const { hit, x: cx, y: cy } = CORRODE;
      const soaked = t >= hit + 0.25;
      if (t > hit) {
        // 산 웅덩이와 끓는 방울
        const left = 1 - ease(t, 3, 3.4);
        s.globalAlpha = 0.34 * left;
        s.disc(ACID_DEEP, cx + 4, cy + 6, 27 * easeOut(ease(t, hit, hit + 0.4)));
        s.globalAlpha = left;
        if (soaked) {
          ringAt(s, ACID_DEEP, cx + 4, cy + 6, 27, 1, 4);
          for (let i = 0; i < 9; i++) {
            const k = beat(t, 0.7, hash(i + 5) * 0.7);
            if (k < 0.6) box(s, k < 0.3 ? ACID : INK.white, cx + 4 + (hash(i) - 0.5) * 44, cy + 6 + (hash(i + 20) - 0.5) * 36 - k * 4, k < 0.3 ? 2 : 1, 1);
          }
        }
        s.globalAlpha = 1;
      }
      const [mx, my] = gunTip(26, 64, 'mg');
      for (const [i, f] of CORRODE_FOES.entries()) {
        const [look, , , dieAt] = f;
        const [x, y] = corrodedAt(f, t);
        const since = t - hit;
        if (t < hit) s.alien(look, x, y, { act: 'move', k: stepOf(i, t) });
        else if (t < dieAt) s.alien(look, x, y, { act: since < 0.25 ? 'hurt' : 'move', k: since < 0.25 ? 0 : stepOf(i, t * 0.5), flash: since < 0.08 || (t > dieAt - 0.3 && beat(t, 0.16) < 0.3) });
        else if (t < dieAt + 0.45) s.alien(look, x, y, { act: 'die', k: (t - dieAt) / 0.45, flash: t < dieAt + 0.08 });
        if (soaked && t < dieAt) {
          // 몸에서 흘러내리는 산과 머리 위의 방울
          const tall = look === 'brute' ? 26 : 18;
          for (let j = 0; j < 4; j++) {
            const k = beat(t, 0.55, j * 0.14 + i * 0.1);
            box(s, k < 0.7 ? ACID : ACID_DEEP, x - 5 + j * 3, y - tall + 4 + k * (tall - 5), 1, 2);
          }
          acidDrop(s, x, y - tall - 5);
        }
        sparks(s, x, y - 7, ease(t, dieAt, dieAt + 0.4), ACID, 8, 10);
      }
      arrive(s, CORRODE_FOES.filter((f) => f[0] === 'chaser').map((f) => [f[1], f[2]] as const), t, 3.5, 5);
      arrive(s, CORRODE_FOES.filter((f) => f[0] === 'brute').map((f) => [f[1], f[2]] as const), t, 3.5, 5, 'brute');
      const firing = firingAt(t, 1.4, 3, 0.07);
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', firing, spin: 0.6, act: launching(t, 0.3) });
      rocket(s, t, 0.3, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 25, ease(t, hit, hit + 0.7));
      for (let i = 0; i < 4; i++) puff(s, cx + (hash(i + 3) - 0.5) * 34, cy + (hash(i + 8) - 0.5) * 20, 7, ease(t, hit + 0.1 + i * 0.05, hit + 0.9 + i * 0.05), ACID_DEEP);
      // 기관총: 가까운 적부터 차례로
      const order = [...CORRODE_FOES].sort((a, b) => a[3] - b[3]);
      for (let n = 0; 1.4 + n * 0.07 < 3; n++) {
        const at = 1.4 + n * 0.07;
        const f = order.find((o) => o[3] > at + 0.04) ?? order[order.length - 1];
        const [x, y] = corrodedAt(f, at + 0.15);
        tracer(s, mx, my, x, y - 7 + (hash(n) - 0.5) * 5, (t - at) / 0.2, 'conventional', 8, true);
      }
    },
  },
  {
    // 충격 탄두: 폭발이 둘레의 적을 바깥으로 밀어낸다. 밀려난 적은 한참 뒤에야 다시 몰려온다
    id: 'heavy_shockwave',
    loop: SHOCK.loop,
    still: 0.98,
    draw(s, t) {
      const { hit, x: cx, y: cy, loop } = SHOCK;
      if (t > hit) scorch(s, cx, cy + 2, 16, 0.5 * (1 - ease(t, 2.4, 2.9)));
      for (const [i, [x, y]] of SHOCK_FOES.entries()) {
        const [sx, sy] = [x - 4 * hit, y];
        if (shockDead(i)) {
          foe(s, x, y, t, { i, speed: 4, hitAt: hit + 0.02, push: [(sx - cx) * 0.6, (sy - 6 - cy) * 0.6] });
          continue;
        }
        if (t < hit) {
          s.alien('chaser', x - 4 * t, y, { act: 'move', k: stepOf(i, t) });
          continue;
        }
        // 폭발 가운데에서 멀어지는 쪽으로 밀린다. 가까울수록 멀리
        const d = Math.hypot(sx - cx, sy - 6 - cy) || 1;
        const far = 34 - d * 0.35;
        const [px, py] = [((sx - cx) / d) * far, ((sy - 6 - cy) / d) * far * 0.7];
        const since = t - hit;
        const back = smooth(ease(t, hit + 0.9, loop));
        const shove = easeOut(since / 0.35);
        s.alien('chaser', lerp(sx + px * shove, x, back), lerp(sy + py * shove, y, back), { act: since < 0.5 ? 'hurt' : 'move', k: since < 0.5 ? 0 : stepOf(i, t - loop), flash: since < 0.1 });
        pushArrow(s, sx + px * 0.35, sy - 8 + py * 0.35, px, py, ease(t, hit + 0.02, hit + 0.6), INK.white);
      }
      // 쓰러진 둘의 자리만 다음 무리가 채운다 (번호를 맞추려고 나머지는 화면 밖에 둔다)
      arrive(s, SHOCK_FOES.map((p, i) => (shockDead(i) ? p : ([-90, 60] as const))), t, loop, 4);
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', act: launching(t, 0.3) });
      rocket(s, t, 0.3, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 24, ease(t, hit, hit + 0.75));
      shockRing(s, INK.fireCore, cx, cy, 50, ease(t, hit, hit + 0.6));
      shockRing(s, INK.white, cx, cy, 38, ease(t, hit + 0.08, hit + 0.6));
    },
  },
  {
    // 일제 포격: 1.5초 동안 로켓 여섯 발이 잇달아 나가 몰려든 무리 전체를 덮는다
    id: 'heavy_barrage',
    loop: 3.6,
    still: 1.6,
    draw(s, t) {
      const flight = 0.42;
      for (const [j, [x, y]] of BARRAGE_HITS.entries()) if (t > barrageAt(j) + flight) scorch(s, x, y, 13, 0.5 * (1 - ease(t, 3, 3.5)));
      for (const [i, [x, y, j]] of BARRAGE_FOES.entries()) {
        const hitAt = barrageAt(j) + flight + 0.02;
        foe(s, x + 6 * hitAt, y, t, { i, hitAt, push: [(x - BARRAGE_HITS[j][0]) * 1.2, (y - 6 - BARRAGE_HITS[j][1]) * 1.2] });
      }
      arrive(s, BARRAGE_FOES.map(([x, y, j]) => [x + 6 * (barrageAt(j) + flight + 0.02), y] as const), t, 3.6);
      let act: ReturnType<typeof launching> = null;
      for (let j = 0; j < 6; j++) act = within(t, barrageAt(j), barrageAt(j) + 0.2) ? { kind: 'rocket', k: ease(t, barrageAt(j), barrageAt(j) + 0.2) } : act;
      s.soldier('heavy', 24, 62, t, { gun: 'hmg', act });
      for (const [j, [x, y]] of BARRAGE_HITS.entries()) {
        const at = barrageAt(j);
        puff(s, 18 - (j % 2) * 3, 52 + (j % 3) * 2, 5, ease(t, at, at + 0.6), LAUNCH_SMOKE);
        rocket(s, t, at, at + flight, x, y, BARRAGE_ARC[j], 38, 49);
        blastAt(s, x, y, 23, ease(t, at + flight, at + flight + 0.95));
      }
    },
  },
  {
    // 화력 폭풍: 폭발 자리에 불길이 남아, 뒤따라 들어오는 적이 타 쓰러진다
    id: 'heavy_firestorm',
    loop: 3.8,
    still: 1.82,
    draw(s, t) {
      const [hit, out] = [0.65, 3.3];
      const [cx, cy] = [112, 60];
      const first: readonly Spot[] = [[118, 54], [104, 58], [124, 64], [110, 68]];
      /** 뒤따라 뛰어드는 무리: [t = 0 의 x, 발밑 y] */
      const late: readonly Spot[] = [[172, 56], [158, 62], [200, 66], [186, 60]];
      if (t > hit) scorch(s, cx, cy, 22, 0.55 * (1 - ease(t, 3.3, 3.8)));
      if (within(t, hit + 0.15, out)) s.fire(cx, cy, 23, t, out - t);
      for (const [i, [x, y]] of first.entries()) foe(s, x + 4, y, t, { i, hitAt: hit + i * 0.02, push: [(x - cx) * 0.6, (y - 6 - cy) * 0.6] });
      const burnt: [number, number, number][] = [];
      for (const [i, [x, y]] of [...late].sort((a, b) => a[1] - b[1]).entries()) {
        const hitAt = (x - (cx + 14)) / 26;
        const at = foe(s, x, y, t, { i: i + 4, speed: 26, hitAt, push: [-5, 0] });
        burnt.push([at.x, at.ground, hitAt]);
      }
      arrive(s, first.map(([x, y]) => [x + 4, y] as const), t, 3.8);
      s.soldier('heavy', 26, 64, t, { gun: 'hmg', act: launching(t, 0.25) });
      rocket(s, t, 0.25, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, 0.25, 0.85), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 30, ease(t, hit, hit + 0.85));
      // 불에 들어선 적에게 옮겨 붙는 불꽃
      for (const [x, y, hitAt] of burnt) {
        const k = ease(t, hitAt - 0.1, hitAt + 0.5);
        if (k <= 0 || k >= 1) continue;
        for (let j = 0; j < 3; j++) {
          const h = 4 + ((Math.floor(t * 14) + j) % 3) * 2;
          box(s, INK.fire, x - 4 + j * 3, y - 8 - h, 2, h);
          box(s, INK.fireCore, x - 4 + j * 3, y - 8 - (h >> 1), 1, h >> 1);
        }
        sparks(s, x, y - 10, k, INK.fire, 6, 8);
      }
    },
  },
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
    // 탄띠 급탄: 같이 탄이 떨어져도 탄띠를 건 아래쪽은 먼저 다시 쏘고(짧은 장전) 더 오래 쏜다(탄창 한 칸 더)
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
        s.soldier('heavy', 26, ground, t, { gun: 'hmg', n: r, firing, reload: loading ? ease(t, BELT.dry, row.resume) : null });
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
        ammoBar(s, 26, ground - 30, row.mag, frac, loading, r === 1);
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
  },
];

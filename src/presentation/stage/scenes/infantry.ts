// 보병 능력의 장면 (classes.ts 의 classId 'infantry'). 보병은 돌격소총으로 쉬지 않고 쏘고, 총열 밑의 유탄을 쏜다.
// 속사 갈래는 가는 탄 줄기의 모양(좌우로 훑기, 두 줄을 번갈아, 머리 위 눈금이 늘어남, 총구에서 두 줄로 갈라짐,
// 한 줄로 꿰뚫음, 노란 선 앞에 멈춘 적, 처치마다 다시 차는 시간 막대)으로,
// 유탄 갈래는 포물선으로 떨어진 뒤의 일(한 번 터짐, 연사 끝의 한 발, 흰 섬광과 별, 넷으로 갈라져 다시 터짐, 네 자리 동시, 큰 폭발과 불길)로 가른다.
import { INK, beam, beat, blastAt, box, ease, easeOut, firingAt, foe, gunTip, hash, killMark, lerp, line, lob, puff, ringAt, scorch, shockRing, sparks, stunStars, targetMark, tracer, within, type SceneArt, type SoldierOpt, type Stage } from '../stage';
import { BRASS, LAUNCH_SMOKE, arrive, burning, cone, grenadeShot, gunline, pips, slowMark, sweepAngle, sweepFire, sweepHit, timeBar, type Kill, type Spot, type Sweep } from '../weaponArt';

/** 보병이 서는 자리와 총구 */
const [IX, IG] = [24, 62];
const [MX, MY] = gunTip(IX, IG, 'rifle');

const rifleman = (s: Stage, x: number, g: number, t: number, o: SoldierOpt = {}): void => s.soldier('infantry', x, g, t, { gun: 'assaultRifle', ...o });

// ─── 집중 사격 ───
/** 집중 사격의 훑기: from~to 동안 앞을 좌우로 쓴다 */
const focusOf = (from: number, to: number): Sweep => ({ x: IX, y: MY, from, to, every: 0.045, half: 0.3, rate: 5.2, reach: 124 });
/** 부채로 선 적: [거리, 각, 몇 번째 물결] */
type FanFoe = readonly [number, number, number];
const FAN: readonly FanFoe[] = [
  [72, -0.24, 0], [84, -0.07, 0], [74, 0.11, 0], [82, 0.26, 0],
  [90, -0.17, 1], [98, 0.03, 1], [88, 0.2, 1], [96, -0.28, 1],
  [94, -0.1, 2], [102, 0.15, 2], [92, 0.28, 2], [100, -0.22, 2],
  [96, 0.06, 3], [104, -0.16, 3], [94, 0.23, 3],
  [98, -0.05, 4], [106, 0.18, 4], [96, -0.26, 4],
];
/** 훑는 줄에 차례로 쓰러지는 무리. 물결마다 gap 초 뒤의 훑기에 맞는다. 쓰러지는 시각들을 돌려준다 */
function focusPack(s: Stage, t: number, c: Sweep, pack: readonly FanFoe[], gap = 0.7, speed = 9): number[] {
  const hits: number[] = [];
  const draws: [number, () => void][] = [];
  for (const [i, [d, a, wave]] of pack.entries()) {
    const hitAt = sweepHit(c, a, d, c.from + wave * gap);
    const [fx, fy] = [c.x + Math.cos(a) * d, c.y + Math.sin(a) * d + 7];
    if (hitAt < c.to) hits.push(hitAt);
    draws.push([fy, () => void foe(s, fx + speed * hitAt, fy, t, { i, speed, hitAt: hitAt < c.to ? hitAt : undefined, push: [6 * Math.cos(a), 6 * Math.sin(a)] })]);
  }
  for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
  return hits.sort((p, q) => p - q);
}
/** 첫 물결이 되풀이 끝에 다시 걸어 들어온다 */
function focusArrive(s: Stage, t: number, c: Sweep, pack: readonly FanFoe[], loop: number, speed = 9): void {
  arrive(s, pack.filter((f) => f[2] === 0).map(([d, a]) => [c.x + Math.cos(a) * d + speed * sweepHit(c, a, d), c.y + Math.sin(a) * d + 7] as const), t, loop, speed);
}
/** 훑으며 쏘는 보병과 탄 줄기, 훑는 범위의 옅은 부채 */
function focusShooter(s: Stage, t: number, c: Sweep, o: SoldierOpt = {}): void {
  const on = within(t, c.from, c.to);
  const a = on ? sweepAngle(c, t) : 0;
  if (on) {
    s.globalAlpha = 0.28;
    cone(s, INK.white, c.x, c.y, c.half + 0.05, 122, true);
    s.globalAlpha = 1;
  }
  rifleman(s, IX, IG, t, { firing: firingAt(t, c.from, c.to, c.every), aimX: Math.cos(a), aimY: Math.sin(a), ...o });
  sweepFire(s, t, c);
}
/** 머리 위의 집중 사격 눈금: 한 칸이 1초. n 칸 가운데 지금까지 쏜 만큼 찬다 */
function focusPips(s: Stage, t: number, c: Sweep, n: number, base = n): void {
  if (!within(t, c.from, c.to + 0.25)) return;
  pips(s, IX, IG - 32, Math.min(n, 1 + Math.floor((n * (t - c.from)) / (c.to - c.from))), n, BRASS, 3, base);
}

// ─── 한 줄로 꿰뚫는 연사 ───
/** [각, 쏘기 시작하는 시각] */
const AP_ROWS = [[-0.2, 0.45], [0.2, 1.3], [0, 2.15]] as const;

export const INFANTRY_SCENES: readonly SceneArt[] = [
  {
    // 집중 사격: 3초(머리 위 세 칸) 동안 앞을 좌우로 빠르게 쓸어 쏜다. 훑는 줄을 따라 무리가 쓰러진다
    id: 'infantry_focus_fire',
    loop: 3.2,
    still: 1.36,
    draw(s, t) {
      const c = focusOf(0.4, 2.5);
      const pack = FAN.slice(0, 12);
      focusPack(s, t, c, pack);
      focusArrive(s, t, c, pack, 3.2);
      focusShooter(s, t, c);
      focusPips(s, t, c, 3);
    },
  },
  {
    // 엄호 사격: 동료가 장전하는 동안(위) 그 몫까지, 두 줄을 번갈아 빠르게 쏜다
    id: 'infantry_cover_fire',
    loop: 3.4,
    still: 1.7,
    draw(s, t) {
      const [reA, reB, speed] = [0.9, 2.5, 14];
      const [ax, ag, ix, ig] = [22, 44, 46, 78];
      /** 위 줄(동료 몫)과 아래 줄(제 몫) */
      const top: readonly Kill[] = [[0.55, 96, 44], [1.3, 92, 48], [1.75, 98, 42], [2.2, 94, 46], [2.95, 100, 44]];
      const low: readonly Kill[] = [[0.75, 98, 78], [1.5, 94, 74], [2.0, 100, 80], [2.45, 96, 76], [3.15, 102, 78]];
      const re = within(t, reA, reB);
      const [amx, amy] = gunTip(ax, ag, 'mg');
      const [imx, imy] = gunTip(ix, ig, 'rifle');
      for (const [i, k] of top.entries()) foe(s, k[1] + speed * k[0], k[2], t, { i, speed, hitAt: k[0], push: [5, 0] });
      s.soldier('heavy', ax, ag, t, { gun: 'hmg', n: 1, firing: !re && firingAt(t, 0.15, 3.3, 0.1), reload: re ? ease(t, reA, reB) : null });
      for (const [i, k] of low.entries()) foe(s, k[1] + speed * k[0], k[2], t, { i: i + 5, speed, hitAt: k[0], push: [5, 0] });
      const up = re && Math.floor((t - reA) / 0.07) % 2 === 1;
      rifleman(s, ix, ig, t, { firing: re ? firingAt(t, reA, reB, 0.07) : firingAt(t, 0.2, 3.3, 0.22), aimX: 1, aimY: up ? -0.42 : 0 });
      gunline(s, t, amx, amy, top, { from: 0.15, to: reA, every: 0.1, speed, thick: true });
      gunline(s, t, amx, amy, top, { from: reB, to: 3.3, every: 0.1, speed, thick: true, seed: 2 });
      gunline(s, t, imx, imy, low, { from: 0.2, to: reA, every: 0.22, speed, len: 9 });
      gunline(s, t, imx, imy, low, { from: reB + 0.1, to: 3.3, every: 0.22, speed, len: 9, seed: 3 });
      if (re) {
        gunline(s, t, imx, imy, low, { from: reA, to: reB, every: 0.14, speed, len: 9, seed: 4 });
        gunline(s, t, imx, imy - 2, top, { from: reA + 0.07, to: reB, every: 0.14, speed, len: 9, seed: 5 });
        // 동료 머리 위: 차오르는 장전 눈금
        pips(s, ax, ag - 32, Math.floor(5 * ease(t, reA, reB)), 5, INK.spark);
        // 보병 머리 위: 빨라졌다는 겹화살
        const blink = beat(t, 0.3) < 0.5 ? 0 : 1;
        for (let j = 0; j < 2; j++) {
          for (const [pad, color] of [[1, INK.dark], [0, j ? INK.white : INK.allyLight]] as const) {
            for (let i = -2; i <= 2; i++) box(s, color, ix - 4 + j * 5 + blink + 2 - Math.abs(i) - pad, ig - 31 + i - pad, 2 + pad * 2, 1 + pad * 2);
          }
        }
      }
    },
  },
  {
    // 총열 유탄: 적이 몰린 곳(노란 고리)에 유탄이 포물선으로 날아가 터진다
    id: 'infantry_grenade',
    loop: 2.8,
    still: 1.12,
    draw(s, t) {
      const [fire, hit] = [0.4, 0.9];
      const [cx, cy] = [118, 56];
      const pack: readonly Spot[] = [[110, 46], [128, 50], [104, 58], [120, 62], [134, 64], [112, 72], [126, 76]];
      if (t > hit) scorch(s, cx, cy, 20, 0.5 * (1 - ease(t, 2.3, 2.8)));
      if (within(t, 0.12, hit)) ringAt(s, INK.target, cx, cy, 17 + (beat(t, 0.4) < 0.5 ? 0 : 1), 1, 3);
      for (const [i, [x, y]] of pack.entries()) foe(s, x + 5, y, t, { i, hitAt: hit + 0.02 + hash(i) * 0.05, push: [(x - cx) * 0.6, (y - 6 - cy) * 0.5] });
      arrive(s, pack.map(([x, y]) => [x + 5, y] as const), t, 2.8);
      rifleman(s, IX, IG, t, { firing: within(t, fire, fire + 0.08), aimX: 0.95, aimY: within(t, 0.15, 0.75) ? -0.3 : 0 });
      puff(s, MX + 2, MY - 3, 4, ease(t, fire, fire + 0.5), LAUNCH_SMOKE);
      grenadeShot(s, t, fire, hit, MX, MY - 3, cx, cy, 18);
      blastAt(s, cx, cy, 29, ease(t, hit, hit + 0.8));
    },
  },
  {
    // 긴 연사: 집중 사격이 3초에서 5초로 길어진다. 머리 위 눈금에 흰 테의 두 칸이 더 붙고, 그동안 계속 쓴다
    id: 'infantry_long_burst',
    loop: 4,
    still: 2.9,
    draw(s, t) {
      const c = focusOf(0.3, 3.5);
      focusPack(s, t, c, FAN, 0.62);
      focusArrive(s, t, c, FAN, 4);
      focusShooter(s, t, c);
      focusPips(s, t, c, 5, 3);
    },
  },
  {
    // 마무리 유탄: 집중 사격이 끝나는 순간 유탄 한 발이 나가, 뒤에 몰려온 무리 위에서 터진다
    id: 'infantry_finishing_grenade',
    loop: 3.6,
    still: 2.56,
    draw(s, t) {
      const c = focusOf(0.3, 1.9);
      const pack = FAN.slice(0, 8);
      const [fire, hit, run] = [2, 2.42, 30];
      const [cx, cy] = [118, 56];
      const late: readonly Spot[] = [[110, 46], [126, 50], [106, 60], [122, 64], [114, 74], [132, 70]];
      if (t > hit) scorch(s, cx, cy, 19, 0.5 * (1 - ease(t, 3.1, 3.55)));
      focusPack(s, t, c, pack);
      for (const [i, [x, y]] of late.entries()) foe(s, x + run * (hit + 0.02), y, t, { i: i + 9, speed: run, hitAt: hit + 0.02 + i * 0.01, push: [(x - cx) * 0.6, (y - 6 - cy) * 0.5] });
      focusArrive(s, t, c, pack, 3.6);
      focusShooter(s, t, c, within(t, fire - 0.1, fire + 0.3) ? { firing: within(t, fire, fire + 0.08), aimX: 0.95, aimY: -0.3 } : {});
      focusPips(s, t, c, 3);
      puff(s, MX + 2, MY - 3, 4, ease(t, fire, fire + 0.5), LAUNCH_SMOKE);
      grenadeShot(s, t, fire, hit, MX, MY - 3, cx, cy, 18);
      blastAt(s, cx, cy, 28, ease(t, hit, hit + 0.8));
    },
  },
  {
    // 두 표적: 한 번 쏠 때마다 다른 적(흰 표적)에게도 한 발이 함께 간다. 총구에서 두 줄이 갈라진다
    id: 'infantry_twin_target',
    loop: 3.2,
    still: 1.1,
    draw(s, t) {
      const speed = 8;
      const shots = Array.from({ length: 9 }, (_, i) => 0.4 + i * 0.3);
      /** 주 표적(아래)은 두 발에, 덤 표적(위)은 세 발에 쓰러진다 */
      const main: readonly Kill[] = [[0.78, 96, 76], [1.38, 102, 70], [1.98, 94, 78], [2.58, 100, 72], [3.3, 104, 76]];
      const extra: readonly Kill[] = [[1.08, 108, 42], [1.98, 114, 48], [2.88, 110, 40], [3.8, 116, 46]];
      const at = (list: readonly Kill[], when: number): [number, number] => {
        const k = list.find((o) => o[0] > when) ?? list[list.length - 1];
        return [k[1] + speed * (k[0] - when), k[2]];
      };
      for (const [i, k] of extra.entries()) foe(s, k[1] + speed * k[0], k[2], t, { i, speed, hitAt: k[0], push: [6, -2] });
      for (const [i, k] of main.entries()) foe(s, k[1] + speed * k[0], k[2], t, { i: i + 4, speed, hitAt: k[0], push: [6, 2] });
      const [ax, ay] = at(main, t);
      const [bx, by] = at(extra, t);
      const d = Math.hypot(ax - MX, ay - 8 - MY);
      rifleman(s, IX, IG, t, { firing: shots.some((o) => within(t, o, o + 0.08)), aimX: (ax - MX) / d, aimY: (ay - 8 - MY) / d });
      targetMark(s, ax, ay - 9, 10, t);
      targetMark(s, bx, by - 9, 9, t + 0.25, INK.white);
      for (const o of shots) {
        const k = (t - o) / 0.2;
        const [px, py] = at(main, o + 0.16);
        const [qx, qy] = at(extra, o + 0.16);
        tracer(s, MX, MY + 1, px, py - 8, k, 'conventional', 15);
        tracer(s, MX, MY - 1, qx, qy - 8, k, 'conventional', 15);
        sparks(s, px, py - 8, ease(t, o + 0.16, o + 0.4), INK.fireCore, 4, 5);
        sparks(s, qx, qy - 8, ease(t, o + 0.16, o + 0.4), INK.white, 4, 5);
        // 총구에서 갈라지는 순간의 흰 갈래
        if (k > 0 && k < 0.6) {
          line(s, INK.white, MX, MY, MX + 7, MY + 2, 1);
          line(s, INK.white, MX, MY, MX + 7, MY - 3, 1);
        }
      }
    },
  },
  {
    // 섬광 유탄: 다가온 무리 한가운데서 희게 번쩍 터져, 눈이 먼 적이 잠깐 멈추고(별) 한동안 느리게 온다(푸른 꺾쇠)
    id: 'infantry_flash_shell',
    loop: 3.6,
    still: 0.84,
    draw(s, t) {
      const [fire, hit, wake, run, crawl] = [0.35, 0.65, 1.8, 26, 5];
      const [cx, cy] = [88, 52];
      /** [터지는 순간의 x, 발밑 y, 쓰러지는 시각] */
      const pack = [[78, 46, 2.5], [98, 49, 3.2], [72, 58, 2.15], [92, 63, 2.85], [104, 68, 3.4], [82, 75, 2.3]] as const;
      const xAt = (f: (typeof pack)[number], when: number): number => (when < hit ? f[0] + run * (hit - when) : f[0] - crawl * Math.max(0, when - wake));
      const marks: (() => void)[] = [];
      for (const [i, f] of pack.entries()) {
        const [, y, dieAt] = f;
        const x = xAt(f, Math.min(t, dieAt));
        if (t < hit) s.alien('chaser', x, y, { act: 'move', k: t * 3.4 + hash(i) });
        else if (t < dieAt) {
          const dazed = t < wake;
          s.alien('chaser', x, y, { act: t < hit + 0.25 ? 'hurt' : 'move', k: dazed ? 0 : t * 0.8 + hash(i), flash: t < hit + 0.2 });
          marks.push(() => (dazed ? stunStars(s, x, y - 24, t + i * 0.2) : slowMark(s, x, y - 27, t + i * 0.13)));
        } else if (t < dieAt + 0.45) s.alien('chaser', x + 4 * easeOut((t - dieAt) / 0.3), y, { act: 'die', k: (t - dieAt) / 0.45, flash: t < dieAt + 0.08 });
      }
      arrive(s, pack.map((f) => [xAt(f, 0), f[1]] as const).filter(([x]) => x < 166), t, 3.6, run);
      const kills: readonly Kill[] = [...pack].sort((a, b) => a[2] - b[2]).map((f) => [f[2], xAt(f, f[2]), f[1]] as const);
      rifleman(s, IX, IG, t, { firing: within(t, fire, fire + 0.08) || firingAt(t, 1.95, 3.4, 0.12) });
      for (const draw of marks) draw();
      puff(s, MX + 2, MY - 2, 4, ease(t, fire, fire + 0.5), LAUNCH_SMOKE);
      grenadeShot(s, t, fire, hit, MX, MY - 2, cx, cy, 8);
      gunline(s, t, MX, MY, kills, { from: 1.95, to: 3.4, every: 0.12, speed: crawl, len: 9 });
      // 섬광: 흰 원판과 사방으로 뻗는 빛살
      const k = ease(t, hit, hit + 0.55);
      if (k > 0 && k < 1) {
        s.globalAlpha = (1 - k) * (1 - k);
        s.disc(INK.white, cx, cy, 16 + 22 * easeOut(k * 2.5));
        s.globalAlpha = 1 - k;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + 0.2;
          const [r0, r1] = [12 + k * 22, 26 + k * 34 + (i % 2) * 8];
          line(s, i % 2 ? INK.frost : INK.white, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.8, k < 0.3 ? 2 : 1);
        }
        s.globalAlpha = 1;
      }
      shockRing(s, INK.white, cx, cy, 46, ease(t, hit, hit + 0.5));
    },
  },
  {
    // 철갑탄: 굵어진 총알이 줄지어 선 셋을 한 줄로 꿰뚫는다. 꿰인 자리마다 불티가 튄다
    id: 'infantry_ap_rounds',
    loop: 3,
    still: 0.78,
    draw(s, t) {
      const reach = 118;
      const draws: [number, () => void][] = [];
      const pierced: (() => void)[] = [];
      for (const [r, [a, at]] of AP_ROWS.entries()) {
        for (let n = 0; n < 3; n++) {
          const d = 58 + n * 17;
          const hitAt = at + 0.1 + n * 0.11;
          const [fx, fy] = [MX + Math.cos(a) * d, MY + Math.sin(a) * d + 7 + (n % 2 ? 1 : -1)];
          draws.push([fy, () => {
            const f = foe(s, fx + 4 * hitAt, fy, t, { i: r * 3 + n, speed: 4, hitAt, push: [6, a * 12] });
            pierced.push(() => {
              sparks(s, f.x + 3, fy - 8, ease(t, hitAt, hitAt + 0.3), INK.fireCore, 6, 7);
              killMark(s, f.x + 2, fy - 20, ease(t, hitAt, hitAt + 0.5));
            });
          }]);
        }
      }
      for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
      const cur = AP_ROWS.find(([, at]) => within(t, at - 0.25, at + 0.5));
      rifleman(s, IX, IG, t, { firing: AP_ROWS.some(([, at]) => firingAt(t, at, at + 0.36, 0.12)), aimX: 1, aimY: cur ? Math.sin(cur[0]) : 0 });
      for (const [a, at] of AP_ROWS) {
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        const [ox, oy] = [MX, MY + uy * 5];
        for (let n = 0; n < 3; n++) {
          const k = (t - at - n * 0.12) / 0.3;
          if (k <= 0 || k >= 1) continue;
          // 지나온 길이 한 줄로 남는다
          s.globalAlpha = 0.35;
          line(s, INK.fireCore, ox + ux * 4, oy + uy * 4, ox + ux * k * reach, oy + uy * k * reach, 1);
          s.globalAlpha = 1;
          tracer(s, ox, oy, ox + ux * reach, oy + uy * reach, k, 'conventional', 14, true);
          const [hx, hy] = [ox + ux * k * reach, oy + uy * k * reach];
          box(s, INK.dark, hx - 2, hy - 1, 5, 4);
          box(s, INK.white, hx - 1, hy, 3, 2);
        }
      }
      for (const draw of pierced) draw();
    },
  },
  {
    // 확산탄: 유탄이 터지며 작은 탄 넷으로 갈라져, 둘레 네 곳에서 다시 터진다
    id: 'infantry_cluster_shell',
    loop: 3,
    still: 1.36,
    draw(s, t) {
      const [fire, hit, split] = [0.35, 0.8, 1.22];
      const [cx, cy] = [114, 54];
      const subs: readonly Spot[] = [[92, 40], [138, 42], [94, 70], [140, 68]];
      const inner: readonly Spot[] = [[108, 54], [120, 60], [116, 50]];
      if (t > hit) scorch(s, cx, cy, 13, 0.5 * (1 - ease(t, 2.5, 2.95)));
      for (const [x, y] of subs) if (t > split) scorch(s, x, y, 10, 0.45 * (1 - ease(t, 2.5, 2.95)));
      const draws: [number, () => void][] = inner.map(([x, y], i) => [y + 6, () => void foe(s, x + 5, y + 6, t, { i, hitAt: hit + 0.02, push: [(x - cx) * 0.8, (y - cy) * 0.8] })]);
      const spots: Spot[] = inner.map(([x, y]) => [x + 5, y + 6] as const);
      for (const [j, [x, y]] of subs.entries()) {
        for (const [n, [ox, oy]] of ([[-5, 3], [6, 9]] as const).entries()) {
          spots.push([x + ox + 5, y + oy]);
          draws.push([y + oy, () => void foe(s, x + ox + 5, y + oy, t, { i: 3 + j * 2 + n, hitAt: split + 0.02 + n * 0.03, push: [ox * 0.9, (oy - 6) * 0.9] })]);
        }
      }
      for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
      arrive(s, spots, t, 3);
      rifleman(s, IX, IG, t, { firing: within(t, fire, fire + 0.08), aimX: 0.95, aimY: within(t, 0.15, 0.7) ? -0.3 : 0 });
      puff(s, MX + 2, MY - 3, 4, ease(t, fire, fire + 0.5), LAUNCH_SMOKE);
      grenadeShot(s, t, fire, hit, MX, MY - 3, cx, cy, 18);
      blastAt(s, cx, cy, 19, ease(t, hit, hit + 0.6));
      for (const [j, [x, y]] of subs.entries()) {
        const k = (t - hit) / (split - hit);
        if (k > 0 && k < 1) {
          // 갈라져 튀는 작은 탄과 그 꼬리
          for (let i = 3; i >= 0; i--) {
            const [px, py] = lob(cx, cy, x, y, Math.max(0, k - i * 0.07), 12);
            s.globalAlpha = 1 - i * 0.25;
            box(s, i ? INK.fire : INK.dark, px - 1 - (i ? 0 : 1), py - 1 - (i ? 0 : 1), i ? 2 : 4, i ? 2 : 4);
            if (!i) box(s, INK.fireCore, px - 1, py - 1, 2, 2);
          }
          s.globalAlpha = 1;
        }
        blastAt(s, x, y, 15, ease(t, split + j * 0.02, split + j * 0.02 + 0.6));
      }
    },
  },
  {
    // 저지선: 앞에 그은 노란 선을 넘는 적마다 한 발씩 쏴 그 자리에 세운다. 선 앞에 멈춘 적이 쌓인다
    id: 'infantry_hold_line',
    loop: 3.8,
    still: 2.34,
    draw(s, t) {
      const [on, off, lx, run] = [0.25, 3.3, 90, 36];
      /** [발밑 y, 선에 닿는 시각] */
      const foes = [[46, 0.7], [72, 0.95], [58, 1.3], [82, 1.55], [64, 1.9], [52, 2.2], [76, 2.55], [44, 2.9]] as const;
      const open = ease(t, on, on + 0.2) - ease(t, off, off + 0.3);
      if (open > 0) {
        // 선과 그 뒤의 옅은 띠
        const [top, bottom] = [lerp(60, 34, open), lerp(60, 88, open)];
        s.globalAlpha = 0.1;
        box(s, INK.target, lx, top, 11, bottom - top);
        s.globalAlpha = 1;
        box(s, INK.dark, lx - 1, top, 4, bottom - top);
        for (let y = Math.ceil(top); y < bottom; y++) if ((y + Math.floor(t * 10)) % 5 < 3) box(s, INK.target, lx, y, 2, 1);
      }
      const fade = 1 - ease(t, off + 0.05, off + 0.45);
      const marks: (() => void)[] = [];
      for (const [i, [y, at]] of [...foes.entries()].sort((a, b) => a[1][0] - b[1][0])) {
        const stop = lx + 9 + (i % 2) * 7;
        if (t < at) {
          s.alien('chaser', stop + run * (at - t), y, { act: 'move', k: t * 3.6 + hash(i) });
          continue;
        }
        if (fade <= 0) continue;
        const x = stop + 4 * easeOut((t - at) / 0.3);
        s.globalAlpha = fade;
        s.alien('chaser', x, y, { act: t < at + 0.25 ? 'hurt' : 'move', k: 0, flash: t < at + 0.08 });
        s.globalAlpha = 1;
        if (fade >= 1) marks.push(() => stunStars(s, x, y - 24, t + i * 0.2));
        marks.push(() => sparks(s, x - 3, y - 8, ease(t, at, at + 0.3), INK.target, 6, 7));
      }
      const cur = foes.find(([, at]) => within(t, at - 0.2, at + 0.2));
      const d = cur ? Math.hypot(lx + 10 - MX, cur[0] - 8 - MY) : 1;
      rifleman(s, IX, IG, t, { firing: foes.some(([, at]) => within(t, at - 0.05, at + 0.03)), aimX: cur ? (lx + 10 - MX) / d : 1, aimY: cur ? (cur[0] - 8 - MY) / d : 0 });
      for (const [i, [y, at]] of foes.entries()) beam(s, MX, MY, lx + 9 + (i % 2) * 7, y - 8, ease(t, at - 0.05, at + 0.2));
      for (const draw of marks) draw();
    },
  },
  {
    // 일제 유탄: 유탄 네 발이 부채꼴로 한꺼번에 날아가 네 자리에서 함께 터진다
    id: 'infantry_grenade_volley',
    loop: 3,
    still: 1.16,
    draw(s, t) {
      const [fire, hit] = [0.45, 0.98];
      const lands: readonly Spot[] = [-0.7, -0.23, 0.23, 0.7].map((a) => [MX + Math.cos(a) * 80, MY - 3 + Math.sin(a) * 45] as const);
      const draws: [number, () => void][] = [];
      const spots: Spot[] = [];
      for (const [j, [x, y]] of lands.entries()) {
        if (t > hit) scorch(s, x, y, 10, 0.5 * (1 - ease(t, 2.5, 2.95)));
        if (within(t, 0.1, hit + 0.5)) {
          // 네 발이 떨어질 자리와 거기까지의 부채
          if (t < hit) ringAt(s, INK.target, x, y, 10, 1, 3);
          s.globalAlpha = 0.45 * (1 - ease(t, hit, hit + 0.5));
          for (let d = 0.16; d < 0.9; d += 0.07) box(s, INK.target, lerp(MX, x, d), lerp(MY, y, d), 1, 1);
          s.globalAlpha = 1;
        }
        for (const [n, [ox, oy]] of ([[-6, 1], [4, 5], [9, -2]] as const).entries()) {
          spots.push([x + ox + 5, y + oy + 4]);
          draws.push([y + oy, () => void foe(s, x + ox + 5, y + oy + 4, t, { i: j * 3 + n, hitAt: hit + 0.02 + n * 0.02, push: [ox * 0.9 + 3, oy * 0.6] })]);
        }
      }
      for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
      arrive(s, spots, t, 3);
      rifleman(s, IX, IG, t, { firing: within(t, fire, fire + 0.1), aimX: 0.95, aimY: within(t, 0.2, 0.8) ? -0.3 : 0 });
      puff(s, MX + 2, MY - 3, 5, ease(t, fire, fire + 0.6), LAUNCH_SMOKE);
      for (const [j, [x, y]] of lands.entries()) {
        grenadeShot(s, t, fire, hit + j * 0.015, MX, MY - 3, x, y, 15);
        blastAt(s, x, y, 15, ease(t, hit + j * 0.015, hit + j * 0.015 + 0.75));
      }
    },
  },
  {
    // 끊이지 않는 사격: 집중 사격 중에 적을 쓰러뜨릴 때마다 머리 위의 시간 막대가 다시 차, 사격이 끝나지 않는다
    id: 'infantry_unbroken',
    loop: 4,
    still: 2.2,
    draw(s, t) {
      const c = focusOf(0.3, 3.45);
      const [start, drain, gain] = [0.42, 0.52, 0.13];
      const kills = focusPack(s, t, c, FAN, 0.6);
      focusArrive(s, t, c, FAN, 4);
      focusShooter(s, t, c);
      // 남은 시간: 흐르는 만큼 줄고, 처치마다 는다
      let [left, from, flash] = [start, c.from, 1];
      const marks: (() => void)[] = [];
      for (const [i, at] of kills.entries()) {
        if (t < at) break;
        left = Math.min(1, Math.max(0, left - (at - from) * drain) + gain);
        from = at;
        flash = ease(t, at, at + 0.25);
        marks.push(() => killMark(s, 92 + (i % 5) * 8, 30 + (i % 3) * 4, ease(t, at, at + 0.45)));
      }
      left = Math.max(0, left - Math.max(0, t - from) * drain);
      if (within(t, c.from, c.to)) {
        timeBar(s, IX + 2, IG - 34, left, INK.target, flash);
        // 원래 끝나는 길이
        box(s, INK.dark, IX + 2 - 13 + Math.round(start * 26), IG - 35, 1, 6);
      }
      for (const draw of marks) draw();
    },
  },
  {
    // 열압력탄: 유탄이 훨씬 크게 터지고(회색 점선 = 전의 크기), 그 자리가 한동안 불타 뒤따르는 적을 태운다
    id: 'infantry_thermobaric',
    loop: 3.8,
    still: 1.0,
    draw(s, t) {
      const [fire, hit, out] = [0.35, 0.8, 3.3];
      const [cx, cy, was] = [114, 58, 21];
      const pack: readonly Spot[] = [[112, 38], [134, 44], [98, 50], [118, 56], [140, 62], [104, 68], [126, 74], [112, 84]];
      /** 뒤따라 뛰어드는 무리: [t = 0 의 x, 발밑 y] */
      const late: readonly Spot[] = [[196, 54], [182, 66], [226, 60], [212, 72]];
      if (t > hit) scorch(s, cx, cy, 30, 0.55 * (1 - ease(t, 3.3, 3.8)));
      if (within(t, hit + 0.2, out)) s.fire(cx, cy, 30, t, out - t);
      if (t < hit + 0.1) ringAt(s, INK.steel, cx, cy, was, 1, 3);
      for (const [i, [x, y]] of pack.entries()) foe(s, x + 5, y, t, { i, hitAt: hit + 0.02 + Math.hypot(x - cx, y - 6 - cy) * 0.003, push: [(x - cx) * 0.4, (y - 6 - cy) * 0.4] });
      const burnt: [number, number, number][] = [];
      for (const [i, [x, y]] of [...late].sort((a, b) => a[1] - b[1]).entries()) {
        const hitAt = (x - (cx + 20)) / 30;
        const f = foe(s, x, y, t, { i: i + 8, speed: 30, hitAt, push: [-5, 0] });
        burnt.push([f.x, f.ground, hitAt]);
      }
      arrive(s, pack.map(([x, y]) => [x + 5, y] as const), t, 3.8);
      rifleman(s, IX, IG, t, { firing: within(t, fire, fire + 0.08), aimX: 0.95, aimY: within(t, 0.15, 0.7) ? -0.3 : 0 });
      puff(s, MX + 2, MY - 3, 4, ease(t, fire, fire + 0.5), LAUNCH_SMOKE);
      grenadeShot(s, t, fire, hit, MX, MY - 3, cx, cy, 18);
      blastAt(s, cx, cy, 44, ease(t, hit, hit + 1));
      shockRing(s, INK.fireCore, cx, cy, 54, ease(t, hit, hit + 0.6));
      shockRing(s, INK.white, cx, cy, 42, ease(t, hit + 0.08, hit + 0.6));
      // 불덩이 위에 전의 크기를 다시 찍어, 얼마나 넘쳤는지 보인다
      if (within(t, hit, hit + 0.8)) {
        ringAt(s, INK.dark, cx, cy, was, 2, 3);
        ringAt(s, INK.white, cx, cy, was, 1, 3);
      }
      for (const [x, y, hitAt] of burnt) {
        burning(s, x, y, t, ease(t, hitAt - 0.1, hitAt + 0.5));
        sparks(s, x, y - 10, ease(t, hitAt - 0.1, hitAt + 0.5), INK.fire, 6, 8);
      }
    },
  },
];

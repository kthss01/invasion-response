// 돌격병 능력의 장면 (classes.ts 의 assault_*). 돌격병은 산탄총을 들고 무리 코앞에서 싸운다.
// 비슷한 능력을 가르는 것: 돌입 = 뛰쳐나갔다 돌아옴, 전력 질주 = 바닥 눈금을 넘는 먼 돌입을 금세 또,
// 광란 돌격 = 머리 위 시간 막대가 처치마다 늘어남, 치고 빠지기 = 처치하고 자리를 옮김, 선봉 = 눈금 열 칸이 차면 밀고 나감,
// 대구경 산탄 = 굵은 알이 한 줄을 뚫음, 넓은 살포 = 잔 알이 부채로 퍼짐,
// 반격 충격 = 맞는 순간 둘레를 밀어냄, 재빠른 몸놀림 = 맞고 빠져나옴, 버티기 = 마지막 칸이 닳지 않음, 투지 = 처치 셋에 칸이 참.
import { INK, box, cellsBar, ease, easeOut, foe, guardRing, gunTip, hash, healCross, hexFlash, killMark, lerp, line, pellets, puff, pushArrow, ringAt, shockRing, smooth, sparks, speedLines, within, type SceneArt, type SoldierOpt, type Stage } from '../stage';
import type { LookId } from '../../aliens/bake';

/** 산탄총을 든 돌격병. shots 의 시각마다 쏘고 펌프를 당긴다 */
export function gunner(s: Stage, x: number, g: number, t: number, shots: readonly number[], o: SoldierOpt = {}): void {
  const firing = shots.some((at) => within(t, at, at + 0.09));
  const pumped = shots.find((at) => within(t, at + 0.1, at + 0.28));
  s.soldier('assault', x, g, t, { gun: 'pumpShotgun', firing, act: pumped === undefined ? null : { kind: 'pump', k: ease(t, pumped + 0.1, pumped + 0.28) }, ...o });
}

/** shots 의 시각마다 총구에서 나가는 산탄 */
export function volley(s: Stage, x: number, g: number, t: number, shots: readonly number[], o: Parameters<typeof pellets>[5] = {}, angle = 0): void {
  const [mx, my] = gunTip(x, g, 'shotgun');
  for (const at of shots) pellets(s, mx, my + Math.sin(angle) * 6, angle, ease(t, at, at + 0.25), o);
}

/** 떠난 자리의 발자국 (돌아올 곳) */
export function homeMark(s: Stage, x: number, g: number): void {
  s.globalAlpha = 0.55;
  for (const dx of [-6, -3, 1, 4]) box(s, INK.white, x + dx, g + 1, 2, 1);
  s.globalAlpha = 1;
}

/** 달려간 길에 이는 먼지: from 에서 to 까지, 달리기 시작한 뒤로 지난 시간 since */
export function dust(s: Stage, from: number, to: number, g: number, since: number, n = 5): void {
  for (let i = 0; i < n; i++) puff(s, lerp(from, to, (i + 0.3) / n), g + 1 - hash(i + 5) * 2, 3, (since - i * 0.05) / 0.55, '#6f7079');
}

/** 쓰러지는 적. since 는 맞은 뒤 지난 시간. 다 쓰러졌으면 false */
export function fall(s: Stage, look: LookId, x: number, g: number, since: number, push: readonly [number, number] = [8, 0], dir = 4): boolean {
  if (since >= 0.45) return false;
  const k = easeOut(since / 0.3);
  s.alien(look, x + push[0] * k, g + push[1] * k, { act: 'die', k: since / 0.45, flash: since < 0.08, dir });
  return true;
}

/** 팔을 치켜들었다 at 에 내리치는 적. 그 동작 중이 아니면 false (부른 쪽이 걷는 모습을 그린다) */
export function swing(s: Stage, look: LookId, x: number, g: number, t: number, at: number, dir = 4): boolean {
  if (!within(t, at - 0.3, at + 0.22)) return false;
  s.alien(look, x - (t >= at ? 3 : 0), g, t < at ? { act: 'wind', k: ease(t, at - 0.3, at), dir } : { act: 'strike', k: ease(t, at, at + 0.22), dir });
  return true;
}

/**
 * 걸어오다가 hits 의 시각마다 뒤로 밀리고 마지막에 쓰러지는 적 (돌파 사격). 지금 자리를 돌려준다
 */
function shoved(s: Stage, x: number, g: number, t: number, i: number, speed: number, hits: readonly number[], push: number): { x: number; alive: boolean } {
  let px = x;
  let free = 0;
  for (const [j, at] of hits.entries()) {
    if (t < at) break;
    px -= speed * (at - free);
    const since = t - at;
    if (j === hits.length - 1) return { x: px + push * easeOut(since / 0.3), alive: fall(s, 'chaser', px, g, since, [push, 0]) };
    px += push * easeOut(since / 0.3);
    free = at + 0.35;
    if (t < free) {
      s.alien('chaser', px, g, { act: 'hurt', k: 0, flash: since < 0.08 });
      return { x: px, alive: true };
    }
  }
  px -= speed * Math.max(0, t - free);
  s.alien('chaser', px, g, { act: 'move', k: t * (1.6 + hash(i + 11) * 0.6) + hash(i) * 3 });
  return { x: px, alive: true };
}

/** 머리 위 눈금: n / max 칸. w 는 한 칸의 너비 */
function pips(s: Stage, x: number, y: number, n: number, max: number, color: string, w = 3): void {
  const total = max * (w + 1) - 1;
  const x0 = Math.round(x - total / 2);
  box(s, INK.dark, x0 - 1, y - 1, total + 2, 5);
  for (let i = 0; i < max; i++) box(s, i < n ? color : '#3a3b48', x0 + i * (w + 1), y, w, 3);
}

/** 빨라졌다는 표시: 발 뒤의 겹화살 (dir 은 나아가는 쪽) */
function boost(s: Stage, x: number, g: number, dx: number, dy: number, big: boolean): void {
  const d = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / d, dy / d];
  for (let j = 0; j < 2; j++) {
    const [cx, cy] = [x - ux * (9 + j * 4), g - 2 - uy * (9 + j * 4)];
    for (const side of [-1, 1]) {
      line(s, INK.dark, cx + 1, cy + 1, cx - ux * 3 - uy * 3 * side + 1, cy - uy * 3 + ux * 3 * side + 1, big ? 2 : 1);
      line(s, j === 0 ? INK.white : INK.allyLight, cx, cy, cx - ux * 3 - uy * 3 * side, cy - uy * 3 + ux * 3 * side, big ? 2 : 1);
    }
  }
}

/** 밀려나는 쪽을 알리는 굵은 흰 화살표 (오른쪽). k 0→1 로 그쪽으로 가며 옅어진다 */
function shoveArrow(s: Stage, x: number, y: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const [px, py] = [Math.round(x + k * 8), Math.round(y)];
  s.globalAlpha = 1 - k * k;
  for (const [pad, c] of [[1, INK.dark], [0, INK.white]] as const) {
    box(s, c, px - pad, py - 1 - pad, 6 + pad * 2, 2 + pad * 2);
    for (let i = 0; i < 4; i++) box(s, c, px + 6 + i - pad, py - 4 + i - pad, 1 + pad * 2, 8 - i * 2 + pad * 2);
  }
  s.globalAlpha = 1;
}

export const ASSAULT_SCENES: readonly SceneArt[] = [
  {
    // 돌입: 가까운 적 쪽으로 뛰쳐나가 코앞에서 빠르게 쏘고, 끝나면 제자리로 돌아온다
    id: 'assault_close_quarters',
    loop: 3,
    still: 0.84,
    draw(s, t) {
      const [home, front, g] = [30, 66, 62];
      const out = smooth(ease(t, 0.3, 0.6));
      const back = smooth(ease(t, 2.1, 2.5));
      const x = lerp(home, front, out - back);
      const shots = [0.75, 1.15, 1.55];
      const pack = [[100, 56], [108, 66], [114, 50], [120, 62], [128, 56], [136, 68]] as const;
      for (const [i, [px, py]] of pack.entries()) foe(s, px, py, t, { i, speed: 5, hitAt: shots[i >> 1] + 0.06 + (i & 1) * 0.05, push: [9, (py - 60) * 0.3] });
      if (out > 0 && back < 1) homeMark(s, home, g);
      dust(s, home, front, g, t - 0.3, 4);
      const running = within(t, 0.3, 0.6);
      gunner(s, x, g, t, shots, { moving: running || within(t, 2.1, 2.5) });
      if (running) speedLines(s, x, g, t, 1, INK.white);
      volley(s, x, g, t, shots, { n: 7, spread: 0.7, range: 44 });
    },
  },
  {
    // 돌파 사격: 가까운 거리(점선 테) 안에서 맞은 적은 뒤로 튕겨 나간다. 두 번 밀리고 쓰러진다
    id: 'assault_breach_fire',
    loop: 3,
    still: 0.84,
    draw(s, t) {
      const [x, g] = [34, 62];
      const shots = [0.7, 1.5, 2.3];
      s.globalAlpha = 0.32;
      ringAt(s, INK.white, x, g - 4, 56, 1, 3);
      s.globalAlpha = 1;
      const rows = [
        [88, 54, 0], [91, 63, 0], [86, 72, 0],
        [108, 50, 1], [112, 60, 1], [106, 69, 1],
      ] as const;
      const arrows: (() => void)[] = [];
      for (const [i, [px, py, wave]] of rows.entries()) {
        const hits = [shots[wave] + 0.06, shots[wave + 1] + 0.06];
        const at = shoved(s, px, py, t, i, 18, hits, wave === 0 ? 20 : 18);
        for (const h of hits) {
          const k = ease(t, h, h + 0.4);
          if (k > 0 && k < 1) {
            arrows.push(() => {
              // 튕겨 나간 자국
              s.globalAlpha = 0.7 * (1 - k);
              box(s, INK.white, at.x - 20, py - 9, 12, 1);
              box(s, INK.white, at.x - 17, py - 5, 9, 1);
              s.globalAlpha = 1;
              shoveArrow(s, at.x + 7, py - 8, k);
            });
          }
        }
      }
      gunner(s, x, g, t, shots);
      volley(s, x, g, t, shots, { n: 7, spread: 0.75, range: 52 });
      for (const draw of arrows) draw();
    },
  },
  {
    // 재빠른 몸놀림: 코앞의 공격 하나를 막고, 맞으면 깜박이는 동안 재빨리 빠져나와 되쏜다
    id: 'assault_quick_recover',
    loop: 3.6,
    still: 1.62,
    draw(s, t) {
      const [blockAt, hitAt] = [0.55, 1.2];
      const slip = smooth(ease(t, 1.28, 1.6)) - smooth(ease(t, 2.95, 3.4));
      const [x, g] = [lerp(60, 28, slip), lerp(62, 54, slip)];
      const shots = [2.0, 2.45];
      // 위쪽 적: 먼저 쳤다가 막히고, 다시 치지만 빈자리를 친다
      const ax = t < 0.3 ? lerp(95, 80, t / 0.3) : t < 1.75 ? 80 : 80 - (t - 1.75) * 16;
      if (t < shots[0] + 0.06) {
        if (!swing(s, 'chaser', ax, 60, t, blockAt) && !swing(s, 'chaser', ax, 60, t, 1.55)) s.alien('chaser', ax, 60, { act: 'move', k: t < 0.3 || t > 1.75 ? t * 2 : 0 });
      } else fall(s, 'chaser', ax, 60, t - shots[0] - 0.06, [10, 2]);
      // 떠난 자리에 남은 잔상
      const ghost = ease(t, 1.3, 1.95);
      if (ghost > 0 && ghost < 1) {
        // 빠져나온 길을 따라 셋: 떠난 자리가 가장 짙다
        for (const [j, along] of [0, 0.36, 0.7].entries()) {
          if (slip < along + 0.15) continue;
          const [gx, gy] = [Math.round(lerp(60, 28, along)), Math.round(lerp(62, 54, along))];
          s.globalAlpha = (0.55 - j * 0.13) * (1 - ghost);
          box(s, INK.allyLight, gx - 3, gy - 21, 6, 5);
          box(s, INK.allyLight, gx - 4, gy - 15, 8, 9);
          box(s, INK.allyLight, gx - 3, gy - 6, 2, 6);
          box(s, INK.allyLight, gx + 1, gy - 6, 2, 6);
        }
        s.globalAlpha = 1;
      }
      // 아래쪽 적: 다가와 쳐서 한 칸을 깎는다
      const bx = t < 0.8 ? lerp(92, 73, t / 0.8) : t < 1.8 ? 73 : 73 - (t - 1.8) * 16;
      const by = t < 0.8 ? lerp(78, 71, t / 0.8) : 71;
      if (t < shots[1] + 0.06) {
        if (!swing(s, 'chaser', bx, by, t, hitAt)) s.alien('chaser', bx, by, { act: 'move', k: t < 0.8 || t > 1.8 ? t * 2 + 0.5 : 0 });
      } else fall(s, 'chaser', bx, by, t - shots[1] - 0.06, [10, 3]);
      const blink = within(t, hitAt + 0.06, 2.7);
      gunner(s, x, g, t, shots, {
        moving: within(t, 1.28, 1.6) || within(t, 2.95, 3.4),
        hitFlash: within(t, hitAt, hitAt + 0.07),
        invulnerable: blink,
        aimX: 1,
        aimY: within(t, 2.3, 2.9) ? 0.3 : 0,
        ...(within(t, hitAt, hitAt + 0.12) ? { act: { kind: 'hit', k: ease(t, hitAt, hitAt + 0.2) } } : {}),
      });
      cellsBar(s, x, g, t < hitAt ? 3 : 2, 3, { lost: ease(t, hitAt, hitAt + 0.5) });
      // 막아 냄
      hexFlash(s, 66, 52, 9, ease(t, blockAt, blockAt + 0.35));
      guardRing(s, 60, 62, ease(t, blockAt, blockAt + 0.35), 'block');
      sparks(s, 68, 52, ease(t, blockAt, blockAt + 0.3), INK.white, 6, 7);
      // 맞음 → 빠져나옴
      guardRing(s, 60, 62, ease(t, hitAt, hitAt + 0.3), 'lost');
      if (within(t, 1.28, 1.6)) speedLines(s, x, g, t, -1, INK.white, 4);
      if (within(t, 1.28, 2.0)) boost(s, x, g, -1, -0.25, t < 1.6);
      dust(s, 58, 32, 62, t - 1.28, 4);
      // 빈자리를 친 헛손질
      sparks(s, 66, 54, ease(t, 1.55, 1.85), INK.allyLight, 5, 6);
      const [mx, my] = gunTip(x, g, 'shotgun');
      pellets(s, mx, my, 0.12, ease(t, shots[0], shots[0] + 0.25), { n: 7, spread: 0.7, range: 44 });
      pellets(s, mx, my + 2, 0.42, ease(t, shots[1], shots[1] + 0.25), { n: 7, spread: 0.7, range: 40 });
    },
  },
  {
    // 전력 질주: 돌입이 더 멀리 나가고(바닥 눈금의 흐린 금 = 전의 거리) 금세 다시 나간다. 한 되풀이에 두 번 뛴다
    id: 'assault_dash',
    loop: 3.6,
    still: 0.66,
    draw(s, t) {
      const [home, old, far, g] = [20, 55, 72, 62];
      const runs = [[0.2, 0.5, 1.2, 1.5], [1.95, 2.25, 2.95, 3.25]] as const;
      const shots = [0.62, 0.9, 2.37, 2.65];
      let k = 0;
      for (const [a, b, c, d] of runs) k += smooth(ease(t, a, b)) - smooth(ease(t, c, d));
      const x = lerp(home, far, k);
      // 바닥 눈금: 떠난 자리에서 닿는 데까지. 흐린 금은 전력 질주가 없을 때의 끝
      for (let px = home + 4; px < far; px += 3) box(s, px < old ? '#565866' : INK.white, px, g + 3, 1, 1);
      box(s, INK.dark, old - 1, g - 1, 3, 7);
      box(s, '#7d8090', old, g, 1, 5);
      box(s, INK.dark, far - 1, g - 2, 4, 9);
      box(s, INK.white, far, g - 1, 2, 7);
      // 첫 무리는 천천히, 둘째 무리는 뒤에서 달려온다
      const first = [[100, 54], [107, 64], [114, 57], [121, 67]] as const;
      for (const [i, [px, py]] of first.entries()) foe(s, px, py, t, { i, speed: 4, hitAt: shots[i >> 1] + 0.06, push: [9, (py - 60) * 0.3] });
      const second = [[140, 52], [148, 64], [156, 56], [162, 68]] as const;
      for (const [i, [px, py]] of second.entries()) foe(s, px, py, t, { i: i + 4, speed: 15, hitAt: shots[2 + (i >> 1)] + 0.06, push: [9, (py - 60) * 0.3] });
      for (const [a, b] of runs) {
        dust(s, home, far, g, t - a, 6);
        if (within(t, a, b)) speedLines(s, x, g, t, 1, INK.white, 4);
        if (within(t, a, b + 0.12)) boost(s, x, g, 1, 0, true);
      }
      gunner(s, x, g, t, shots, { moving: runs.some(([a, b, c, d]) => within(t, a, b) || within(t, c, d)) });
      volley(s, x, g, t, shots, { n: 7, spread: 0.7, range: 44 });
    },
  },
  {
    // 투지: 가까운 적을 셋 처치하면 눈금이 차고 체력 한 칸이 돌아온다
    id: 'assault_grit',
    loop: 3.2,
    still: 2.24,
    draw(s, t) {
      const [x, g] = [40, 62];
      const shots = [0.5, 1.1, 1.7];
      const spots = [[78, 58], [84, 68], [80, 52]] as const;
      const healAt = shots[2] + 0.36;
      for (const [i, [px, py]] of spots.entries()) foe(s, px + 6 * shots[i], py, t, { i, speed: 6, hitAt: shots[i] + 0.06, push: [8, 0] });
      // 뒤따르는 무리 (다음 눈금의 몫)
      foe(s, 142, 60, t, { i: 5, speed: 7 });
      foe(s, 150, 72, t, { i: 6, speed: 7 });
      shockRing(s, INK.safe, x, g - 6, 22, ease(t, healAt, healAt + 0.5));
      gunner(s, x, g, t, shots, { aimX: 1, aimY: within(t, 1.0, 1.5) ? 0.22 : within(t, 1.6, 2.1) ? -0.15 : 0 });
      const healed = t >= healAt;
      cellsBar(s, x, g, healed ? 3 : 2, 3);
      if (within(t, healAt, healAt + 0.25)) box(s, INK.white, x + 3, g + 2, 3, 3);
      const [mx, my] = gunTip(x, g, 'shotgun');
      const angles = [0.05, 0.3, -0.18];
      for (const [i, at] of shots.entries()) pellets(s, mx, my, angles[i], ease(t, at, at + 0.25), { n: 7, spread: 0.6, range: 40 });
      // 처치한 적에게서 날아오는 초록 알갱이
      let got = 0;
      for (const [i, [px, py]] of spots.entries()) {
        const k = ease(t, shots[i] + 0.1, shots[i] + 0.38);
        if (k >= 1) got++;
        else if (k > 0) {
          const [qx, qy] = [lerp(px + 4, x - 4 + i * 4, smooth(k)), lerp(py - 8, g - 28, smooth(k)) - Math.sin(k * Math.PI) * 8];
          box(s, INK.dark, qx - 2, qy - 2, 5, 5);
          box(s, INK.safe, qx - 1, qy - 1, 3, 3);
          box(s, INK.white, qx, qy, 1, 1);
        }
        killMark(s, px + 6, py - 16, ease(t, shots[i] + 0.06, shots[i] + 0.6));
      }
      if (t < healAt + 0.7) pips(s, x, g - 30, healed ? 3 : got, 3, healed && t < healAt + 0.2 ? INK.white : INK.safe);
      healCross(s, x, g - 26, ease(t, healAt, healAt + 0.9), 4);
    },
  },
  {
    // 대구경 산탄: 굵은 알 몇 개가 좁게 나가 줄지어 선 적을 차례로 뚫는다
    id: 'assault_buckshot',
    loop: 2.8,
    still: 0.68,
    draw(s, t) {
      const [x, g] = [30, 62];
      const shots = [0.5, 1.6];
      const angles = [-0.16, 0.22];
      const [mx, my] = gunTip(x, g, 'shotgun');
      const far = [34, 54, 74, 94];
      const reach = 112;
      const flight = 0.4;
      for (const [j, at] of shots.entries()) {
        for (const [i, d] of far.entries()) {
          const hitAt = at + (flight * (d - 6)) / reach;
          const [px, py] = [mx + Math.cos(angles[j]) * d + 4 * hitAt, my + Math.sin(angles[j]) * d + 7 + (i % 2 ? 2 : -1)];
          const f = foe(s, px, py, t, { i: i + j * 4, speed: 4, hitAt, push: [7, angles[j] * 14] });
          // 뚫고 지나간 자리
          sparks(s, f.x + 3, py - 8, ease(t, hitAt, hitAt + 0.3), INK.fireCore, 6, 7);
        }
      }
      gunner(s, x, g, t, shots, { aimX: 1, aimY: within(t, 1.3, 2.3) ? 0.22 : within(t, 0.2, 1.1) ? -0.16 : 0 });
      for (const [j, at] of shots.entries()) {
        const k = ease(t, at, at + flight);
        pellets(s, mx, my, angles[j], k * 1.2, { n: 0, spread: 0.34, range: 44 });
        if (k <= 0 || k >= 1) continue;
        for (const lane of [-1, 0, 1]) {
          const a = angles[j] + lane * 0.085;
          const d = 8 + k * reach - Math.abs(lane) * 6;
          const [hx, hy] = [mx + Math.cos(a) * d, my + Math.sin(a) * d];
          // 지나온 길이 한 줄로 남는다
          s.globalAlpha = 0.35;
          line(s, INK.fireCore, mx + Math.cos(a) * 8, my + Math.sin(a) * 8, hx, hy, 1);
          s.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
          line(s, INK.fire, hx - Math.cos(a) * 18, hy - Math.sin(a) * 18, hx, hy, 3);
          line(s, INK.fireCore, hx - Math.cos(a) * 10, hy - Math.sin(a) * 10, hx, hy, 2);
          box(s, INK.dark, hx - 2, hy - 2, 5, 5);
          box(s, INK.white, hx - 1, hy - 1, 3, 3);
          s.globalAlpha = 1;
        }
      }
    },
  },
  {
    // 넓은 살포: 잔 알이 넓은 부채로 퍼져 반원으로 둘러싼 적을 한 방에 쓸어 낸다
    id: 'assault_wide_spread',
    loop: 2.6,
    still: 0.86,
    draw(s, t) {
      const [x, g] = [46, 62];
      const shot = 0.75;
      const [mx, my] = gunTip(x, g, 'shotgun');
      const n = 7;
      const drawn: [number, () => void][] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / (n - 1) - 0.5) * 1.56;
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        const r = 33 + (i % 2) * 6;
        const hitAt = shot + 0.07 + (i % 2) * 0.03;
        // 둘러싸며 조여 온다
        const d = r + Math.max(0, hitAt - t) * 12;
        const [px, py] = [mx + ux * d, my + uy * d + 7];
        const dir = a < -0.3 ? 3 : a > 0.3 ? 5 : 4;
        drawn.push([py, () => {
          if (t < hitAt) s.alien('chaser', px, py, { act: 'move', k: t * (1.7 + hash(i) * 0.5) + hash(i + 3), dir });
          else fall(s, 'chaser', px, py, t - hitAt, [ux * 10, uy * 8], dir);
        }]);
      }
      drawn.sort((p, q) => p[0] - q[0]);
      for (const [py, draw] of drawn) if (py < g) draw();
      gunner(s, x, g, t, [shot]);
      for (const [py, draw] of drawn) if (py >= g) draw();
      pellets(s, mx, my, 0, ease(t, shot, shot + 0.3), { n: 15, spread: 1.7, range: 46 });
      // 부채의 가장자리 (얼마나 넓게 퍼지는가)
      const k = ease(t, shot, shot + 0.4);
      if (k > 0 && k < 1) {
        s.globalAlpha = 0.6 * (1 - k);
        for (const side of [-1, 1]) line(s, INK.fireCore, mx + 4, my + side * 3, mx + Math.cos(side * 0.85) * 46, my + Math.sin(side * 0.85) * 46, 1);
        s.globalAlpha = 1;
      }
    },
  },
  {
    // 치고 빠지기: 처치하면 빨라져 자리를 옮기고, 옮긴 자리에서 또 처치해 빠른 걸음이 이어진다
    id: 'assault_hit_and_run',
    loop: 3,
    still: 0.74,
    draw(s, t) {
      // 쏘고 → 물러나고 → 쏘고 → 물러나고 → 쏘고 → 빈 자리로 다시 달려 나간다
      const posts = [[86, 60], [62, 54], [38, 66], [86, 60]] as const;
      const shots = [0.4, 1.1, 1.8];
      const moves = [[0.56, 0.92], [1.26, 1.62], [2.0, 2.6]] as const;
      let [x, g] = [posts[0][0], posts[0][1]] as [number, number];
      let going: readonly [number, number] | null = null;
      for (const [i, [a, b]] of moves.entries()) {
        if (t < a) break;
        const k = smooth(ease(t, a, b));
        [x, g] = [lerp(posts[i][0], posts[i + 1][0], k), lerp(posts[i][1], posts[i + 1][1], k)];
        going = t < b ? [posts[i + 1][0] - posts[i][0], posts[i + 1][1] - posts[i][1]] : null;
        if (t < b + 0.4) dust(s, posts[i][0], posts[i + 1][0], lerp(posts[i][1], posts[i + 1][1], 0.5), t - a, 4);
      }
      // 뒤쫓아 오는 세 쌍: 쏠 때마다 총구 앞에 와 있다
      const speeds = [22, 30, 36];
      const marks: (() => void)[] = [];
      for (const [j, at] of shots.entries()) {
        for (const n of [0, 1]) {
          const hitAt = at + 0.06 + n * 0.03;
          const [px, py] = [posts[j][0] + 34 + n * 7, posts[j][1] + (n ? 6 : -5)];
          const f = foe(s, px + speeds[j] * hitAt, py, t, { i: j * 2 + n, speed: speeds[j], hitAt, push: [9, 0] });
          if (n === 0) marks.push(() => killMark(s, f.x + 4, py - 18, ease(t, hitAt, hitAt + 0.5)));
        }
      }
      gunner(s, x, g, t, shots, { moving: going !== null });
      if (going) {
        boost(s, x, g, going[0], going[1], true);
        speedLines(s, x, g, t, going[0] > 0 ? 1 : -1, INK.white, 3);
      }
      volley(s, x, g, t, shots, { n: 7, spread: 0.7, range: 42 });
      for (const draw of marks) draw();
    },
  },
  {
    // 반격 충격: 맞거나 막는 순간 둘레의 적을 밀어낸다
    id: 'assault_counter',
    loop: 2.6,
    still: 0.92,
    draw(s, t) {
      const hit = 0.7;
      const [x, g] = [66, 62];
      const ring = [[92, 58], [88, 72], [44, 74], [40, 56], [70, 44], [100, 68]] as const;
      for (const [i, [px, py]] of ring.entries()) {
        const d = Math.hypot(px - x, py - g) || 1;
        const push = [((px - x) / d) * 26, ((py - g) / d) * 18] as const;
        // 먼저 덤벼든 한 마리는 팔을 휘두른다
        if (i === 0 && t < hit) s.alien('chaser', px - t * 8, py, { act: t < 0.45 ? 'wind' : 'strike', k: ease(t, 0, 0.45) });
        else foe(s, px - (i === 0 ? hit * 8 : 0), py, t, { i, dir: px < x ? 0 : 4, speed: px < x ? -6 : 6, hitAt: hit + 0.05, kill: i % 3 === 1, push, stun: 0.9 });
        pushArrow(s, lerp(x, px, 0.75), lerp(g - 8, py - 8, 0.75), push[0], push[1], ease(t, hit + 0.02, hit + 0.5), INK.fire);
      }
      s.soldier('assault', x, g, t, { gun: 'pumpShotgun', hitFlash: within(t, hit - 0.05, hit + 0.04), act: within(t, hit - 0.05, hit + 0.17) ? { kind: 'hit', k: ease(t, hit - 0.05, hit + 0.17) } : null });
      cellsBar(s, x, g, t < hit - 0.05 || t > 2.3 ? 3 : 2, 3, { lost: ease(t, hit - 0.05, hit + 0.45) });
      guardRing(s, x, g, ease(t, hit - 0.05, hit + 0.3), 'lost');
      hexFlash(s, x, g - 10, 13, ease(t, hit, hit + 0.3), INK.fire);
      shockRing(s, INK.fire, x, g - 6, 38, ease(t, hit, hit + 0.5));
    },
  },
  {
    // 광란 돌격: 돌입 중에 처치할 때마다 머리 위 시간 막대가 다시 늘어 돌입이 끝나지 않는다
    id: 'assault_frenzy',
    loop: 4,
    still: 1.92,
    draw(s, t) {
      const [home, front, g] = [28, 60, 62];
      const shots = [0.6, 0.9, 1.2, 1.5, 1.8, 2.1];
      const [gain, drain] = [0.2, 0.6];
      // 남은 돌입 시간 (막대 전체가 1, 처음에는 절반)
      let left = 0.5;
      let from = 0.4;
      let flash = 1;
      for (const at of shots) {
        const hitAt = at + 0.06;
        if (t < hitAt) break;
        left = Math.min(1, left - (hitAt - from) * drain + gain);
        from = hitAt;
        flash = ease(t, hitAt, hitAt + 0.25);
      }
      left = Math.max(0, left - Math.max(0, t - from) * drain);
      const over = t >= 0.4 && left <= 0;
      const end = shots[5] + 0.06 + (0.5 + 6 * gain - (shots[5] + 0.06 - 0.4) * drain) / drain;
      const x = lerp(home, front, smooth(ease(t, 0.15, 0.4)) - smooth(ease(t, end, end + 0.4)));
      for (const [i, at] of shots.entries()) {
        const hitAt = at + 0.06;
        const lane = [56, 66, 50, 62, 70, 54][i];
        foe(s, 84 + (i % 2) * 8 + 13 * hitAt, lane, t, { i, speed: 13, hitAt, push: [10, (lane - 60) * 0.3] });
      }
      foe(s, 150, 58, t, { i: 8, speed: 5 });
      if (t > 0.15 && t < end + 0.4) homeMark(s, home, g);
      dust(s, home, front, g, t - 0.15, 4);
      gunner(s, x, g, t, shots, { moving: within(t, 0.15, 0.4) || within(t, end, end + 0.4) });
      if (within(t, 0.15, 0.4)) speedLines(s, x, g, t, 1, INK.white);
      volley(s, x, g, t, shots, { n: 7, spread: 0.7, range: 44 });
      if (t >= 0.4 && !over) {
        // 시간 막대: 주황은 남은 시간, 가운데 금은 원래 끝나는 길이, 방금 늘어난 몫은 희게 번쩍인다
        const [w, bx, by] = [26, Math.round(x) - 13, g - 33];
        box(s, INK.dark, bx - 1, by - 1, w + 2, 6);
        box(s, '#3a3b48', bx, by, w, 4);
        const fill = Math.round(left * w);
        box(s, INK.fire, bx, by, fill, 4);
        box(s, INK.fireCore, bx, by, fill, 1);
        if (flash < 1 && t > shots[0]) {
          const add = Math.round(gain * w);
          box(s, INK.white, bx + Math.max(0, fill - add), by, Math.min(add, fill), 4);
          // 떠오르는 +
          s.globalAlpha = 1 - flash;
          const [px, py] = [bx + w + 5, by + 1 - flash * 5];
          box(s, INK.dark, px - 3, py - 1, 7, 3);
          box(s, INK.dark, px - 1, py - 3, 3, 7);
          box(s, INK.white, px - 2, py, 5, 1);
          box(s, INK.white, px, py - 2, 1, 5);
          s.globalAlpha = 1;
        }
        box(s, INK.dark, bx + w / 2, by - 1, 1, 6);
      }
    },
  },
  {
    // 버티기: 한 칸 남은 대원이 큰 적의 일격에도 쓰러지지 않고, 깜박이는 동안 아무것도 통하지 않는다
    id: 'assault_hold_on',
    loop: 3.4,
    still: 0.86,
    draw(s, t) {
      const [x, g] = [50, 62];
      const blow = 0.75;
      const shots = [1.5, 2.15];
      const [safeFrom, safeTo] = [blow, 2.75];
      // 큰 적: 치켜들었다 내리친다 → 두 방에 쓰러진다
      const bx = t < 0.3 ? lerp(96, 80, t / 0.3) : 80;
      if (t < shots[1] + 0.08) {
        if (!swing(s, 'brute', bx, 64, t, blow)) s.alien('brute', bx + (within(t, shots[0] + 0.08, shots[0] + 0.3) ? 3 : 0), 64, within(t, shots[0] + 0.08, shots[0] + 0.3) ? { act: 'hurt', k: 0, flash: t < shots[0] + 0.16 } : { act: 'move', k: t < 0.3 ? t * 2 : 0 });
      } else fall(s, 'brute', bx, 64, t - shots[1] - 0.08, [8, 0]);
      // 작은 적 둘: 깜박이는 동안 쳐 보지만 통하지 않는다
      const small = [[74, 48, 1.25, shots[0]], [76, 78, 1.85, shots[1]]] as const;
      for (const [i, [px, py, at, dieAt]] of small.entries()) {
        const cx = t < 0.9 ? lerp(px + 30, px, t / 0.9) : px;
        const dir = i === 0 ? 3 : 5;
        if (t >= dieAt + 0.08) fall(s, 'chaser', cx, py, t - dieAt - 0.08, [9, (py - 62) * 0.5], dir);
        else if (!swing(s, 'chaser', cx, py, t, at, dir)) s.alien('chaser', cx, py, { act: 'move', k: t < 0.9 ? t * 2 + i * 0.4 : 0, dir });
      }
      // 무적의 테: 버틴 뒤 서서히 줄어든다
      const safe = ease(t, safeFrom, safeTo);
      if (safe > 0 && safe < 1) {
        s.globalAlpha = safe > 0.8 ? (1 - safe) / 0.2 : 1;
        ringAt(s, INK.dark, x, g - 9, 15, 2, 2);
        ringAt(s, INK.shield, x, g - 10, 15, 2, 2);
        s.globalAlpha = 1;
      }
      gunner(s, x, g, t, shots, {
        hitFlash: within(t, blow, blow + 0.08),
        invulnerable: within(t, blow + 0.2, safeTo),
        ...(within(t, blow, blow + 0.25) ? { act: { kind: 'hit', k: ease(t, blow, blow + 0.25) } } : {}),
      });
      // 마지막 한 칸: 닳지 않고 희게 번쩍인다
      cellsBar(s, x, g, 1, 3);
      const held = ease(t, blow, blow + 0.5);
      if (held > 0 && held < 1 && Math.floor(held * 6) % 2 === 0) {
        box(s, INK.white, x - 7, g + 1, 13, 5);
        box(s, INK.safe, x - 5, g + 2, 3, 3);
      }
      hexFlash(s, x + 2, g - 10, 16, ease(t, blow, blow + 0.45));
      shockRing(s, INK.shield, x, g - 8, 30, ease(t, blow, blow + 0.5));
      sparks(s, x + 10, g - 12, ease(t, blow, blow + 0.35), INK.white, 9, 12);
      // 통하지 않는 공격
      for (const [px, py, at] of small) sparks(s, lerp(x, px, 0.62), lerp(g - 10, py - 8, 0.62), ease(t, at, at + 0.3), INK.white, 6, 6);
      volley(s, x, g, t, shots, { n: 9, spread: 1.3, range: 44 });
    },
  },
  {
    // 선봉: 처치할 때마다 눈금이 쌓여 탄이 세지고, 열 칸이 다 차면 무리를 밀고 나아간다
    id: 'assault_spearhead',
    loop: 3.8,
    still: 2.56,
    draw(s, t) {
      const [home, front, g] = [26, 60, 62];
      const shots = [0.4, 0.8, 1.2, 1.6, 2.0, 2.5, 2.9];
      const full = shots[4] + 0.1;
      const x = lerp(home, front, smooth(ease(t, 2.15, 3.0)) - smooth(ease(t, 3.3, 3.75)));
      let stacks = 0;
      for (const [j, at] of shots.entries()) {
        const hitAt = at + 0.06;
        if (t >= hitAt) stacks = Math.min(10, stacks + 2);
        const far = j < 5 ? 68 : j === 5 ? 94 : 106;
        for (const n of [0, 1]) {
          const lane = 62 + (n ? 8 : -7) + ((j * 3) % 5) - 2;
          const speed = j < 5 ? 30 + j * 12 : 60;
          foe(s, far + n * 7 + speed * hitAt, lane, t, { i: j * 2 + n, speed, hitAt: hitAt + n * 0.03, push: [8 + j * 2, (lane - 62) * 0.4] });
        }
      }
      const marching = within(t, 2.15, 3.0);
      shockRing(s, INK.fire, x, g - 6, 26, ease(t, full, full + 0.45));
      if (marching) dust(s, home, x, g, t - 2.15, 5);
      gunner(s, x, g, t, shots, { moving: marching || within(t, 3.3, 3.75) });
      if (marching) {
        speedLines(s, x, g, t, 1, INK.fireCore, 4);
        boost(s, x, g, 1, 0, true);
      }
      // 눈금이 찰수록 산탄이 굵고 멀리 간다
      const [mx, my] = gunTip(x, g, 'shotgun');
      for (const [j, at] of shots.entries()) pellets(s, mx, my, 0, ease(t, at, at + 0.25), { n: 7 + Math.min(j, 4), spread: 0.75, range: 40 + Math.min(j, 5) * 3, thick: j >= 3 });
      const fade = ease(t, 3.3, 3.7);
      if (fade < 1) {
        s.globalAlpha = 1 - fade;
        pips(s, x, g - 31, stacks, 10, stacks >= 10 && Math.floor(t * 8) % 2 === 0 ? INK.white : stacks >= 10 ? INK.fireCore : INK.fire, 2);
        s.globalAlpha = 1;
      }
    },
  },
];

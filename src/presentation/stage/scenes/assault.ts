// 돌격병 능력의 장면 (classes.ts 의 assault_*). 돌격병은 산탄총을 들고 대열을 지킨 채(발 옆의 흰 꺾쇠) 코앞의 무리를 밀어낸다.
// 돌파 갈래를 가르는 것: 근접 제압 = 제자리에서 좌우로 네 발, 관통 산탄 = 굵은 탄 하나가 줄을 꿰뚫고 길이 열림,
// 연속 제압 = 머리 위 눈금이 일곱 칸, 소이 산탄 = 부채꼴 바닥이 불탐, 대구경 산탄 = 굵은 알이 한 줄을 뚫음,
// 광란 사격 = 처치 네 칸이 차면 시간 막대 동안 쏟아부음, 선봉 = 뒤의 분대가 같은 곳을 함께 쏨.
// 방호 갈래: 반격 충격 = 맞는 순간 둘레를 밀어냄, 사방 제압 = 한가운데서 네 쪽으로 돌아가며 쏨, 투지 = 처치마다 칸이 참,
// 넓은 살포 = 잔 알이 부채로 퍼짐, 버티기 = 마지막 칸이 닳지 않고 둘레가 밀려남, 수호 = 떨어진 동료 둘레에서 충격이 터짐.
import { INK, beat, box, cellsBar, ease, easeOut, foe, guardRing, gunTip, hash, healCross, hexFlash, killMark, lerp, line, pellets, puff, pushArrow, ringAt, scorch, shockRing, smooth, sparks, targetMark, tracer, within, type SceneArt, type SoldierOpt, type Stage } from '../stage';
import { arrive, burning, closer, cone, pips, stand, timeBar, type Spot } from '../weaponArt';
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
 * 걸어오다가 hits 의 시각마다 뒤로 밀리고 마지막에 쓰러지는 적 (근접 제압). 지금 자리를 돌려준다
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

// ─── 근접 제압 ───
/** 근접 제압의 발사 시각 */
const blastTimes = (first: number, n: number, gap: number): number[] => Array.from({ length: n }, (_, i) => first + i * gap);
/** 좌우로 번갈아 가는 각 (짝수 발은 위, 홀수 발은 아래) */
const BLAST_ANGLES = [-0.36, 0.36, -0.12, 0.14, -0.3, 0.3, -0.02] as const;
/** 앞의 무리: [처음 맞는 순간의 x, 발밑 y, 몇 번째 줄] */
type BlastFoe = readonly [number, number, number];
const CQ_PACK: readonly BlastFoe[] = [[84, 46, 0], [94, 52, 0], [80, 58, 0], [86, 67, 0], [96, 72, 0], [82, 78, 0]];
const RAPID_PACK: readonly BlastFoe[] = [[84, 46, 0], [80, 58, 0], [86, 67, 0], [82, 78, 0], [96, 50, 1], [98, 62, 1], [94, 74, 1], [106, 44, 2], [108, 56, 2], [104, 68, 2], [110, 80, 2]];
const BLAST_RUN = 12;
/** 그 적이 맞는 두 번: 제 쪽으로 오는 발 가운데 줄에 맞는 것과 그다음 것. 처음에는 밀리고 마지막에 쓰러진다 */
function blastHits(f: BlastFoe, i: number, shots: readonly number[]): [number, number] {
  const mine = shots.filter((_, j) => (j % 2 === 0) === f[1] < 62);
  const a = Math.min(f[2], mine.length - 2);
  return [mine[a] + 0.06, mine[Math.min(mine.length - 1, a + 1 + (mine.length > 2 ? i % 2 : 0))] + 0.06];
}
function blastPack(s: Stage, t: number, pack: readonly BlastFoe[], shots: readonly number[], loop: number): void {
  for (const [i, f] of pack.entries()) {
    const hits = blastHits(f, i, shots);
    shoved(s, f[0] + BLAST_RUN * hits[0], f[1], t, i, BLAST_RUN, hits, 15);
  }
  arrive(s, pack.map((f, i) => [f[0] + BLAST_RUN * blastHits(f, i, shots)[0], f[1]] as const), t, loop, BLAST_RUN);
}
/** 제자리에서 쏘는 돌격병 (발 옆의 꺾쇠 = 대열을 지킨다) */
function blaster(s: Stage, x: number, g: number, t: number, shots: readonly number[], o: SoldierOpt = {}): void {
  const cur = shots.findIndex((at) => within(t, at - 0.06, at + 0.14));
  stand(s, x, g);
  s.soldier('assault', x, g, t, { gun: 'pumpShotgun', firing: shots.some((at) => within(t, at, at + 0.09)), aimX: 1, aimY: cur < 0 ? 0 : Math.sin(BLAST_ANGLES[cur % BLAST_ANGLES.length]), ...o });
}
/** 발마다 좌우로 번갈아 넓게 퍼지는 산탄 */
function blastFans(s: Stage, x: number, g: number, t: number, shots: readonly number[]): void {
  const [mx, my] = gunTip(x, g, 'shotgun');
  for (const [i, at] of shots.entries()) {
    const a = BLAST_ANGLES[i % BLAST_ANGLES.length];
    pellets(s, mx, my + Math.sin(a) * 6, a, ease(t, at, at + 0.25), { n: 9, spread: 0.85, range: 54 });
  }
}

// ─── 광란 사격 ───
const FRENZY = { x: 36, g: 62, on: 1.52, off: 3.45 };
const FRENZY_SLOW = [0.3, 0.68, 1.06, 1.44] as const;
const FRENZY_FAST: readonly number[] = Array.from({ length: 14 }, (_, i) => FRENZY.on + 0.12 + i * 0.13);
const frenzyAngle = (n: number): number => (n < 4 ? [0, 0.22, -0.2, 0.08][n] : ((n % 4) - 1.5) * 0.25);

export const ASSAULT_SCENES: readonly SceneArt[] = [
  {
    // 근접 제압: 적 셋이 가까이 오면 제자리에서(발 옆 꺾쇠) 산탄 네 발을 좌우로 넓게 잇달아 쏴, 앞의 무리를 밀어낸다
    id: 'assault_close_quarters',
    loop: 3,
    still: 0.98,
    draw(s, t) {
      const [x, g] = [38, 62];
      const shots = blastTimes(0.7, 4, 0.2);
      blastPack(s, t, CQ_PACK, shots, 3);
      blaster(s, x, g, t, shots);
      blastFans(s, x, g, t, shots);
      if (within(t, shots[0] - 0.25, shots[3] + 0.45)) pips(s, x, g - 32, shots.filter((at) => t >= at).length, 4, INK.fireCore);
    },
  },
  {
    // 관통 산탄: 굵은 탄 하나가 줄지어 선 무리를 일직선으로 꿰뚫고, 맞은 적을 양옆으로 밀쳐 길을 연다
    id: 'assault_slug',
    loop: 2.8,
    still: 0.8,
    draw(s, t) {
      const [x, g] = [26, 62];
      const [mx, my] = gunTip(x, g, 'shotgun');
      const [shot, flight, reach] = [0.6, 0.26, 118];
      const file = [70, 82, 94, 106, 118, 130, 142];
      const k = ease(t, shot, shot + flight);
      const open = ease(t, shot, shot + 0.2) - ease(t, shot + 1, shot + 1.6);
      if (open > 0) {
        // 열린 길: 탄이 지나간 줄 양옆의 흰 점선
        s.globalAlpha = 0.6 * open;
        for (let px = mx + 8; px < mx + 8 + k * reach; px += 5) {
          box(s, INK.white, px, my - 9, 3, 1);
          box(s, INK.white, px, my + 9, 3, 1);
        }
        s.globalAlpha = 1;
      }
      const arrows: (() => void)[] = [];
      const draws: [number, () => void][] = [];
      for (const [i, fx] of file.entries()) {
        const side = i % 2 ? 1 : -1;
        const fy = g + (i % 2 ? 3 : -2);
        const hitAt = shot + (flight * (fx - mx - 8)) / reach;
        draws.push([fy, () => {
          const f = foe(s, fx + 5 * hitAt, fy, t, { i, speed: 5, hitAt, kill: i % 3 !== 2, push: [4, side * 16], stun: 1.3 });
          arrows.push(() => pushArrow(s, f.x, fy - 9 + side * 6, 0, side, ease(t, hitAt, hitAt + 0.5), INK.white));
          arrows.push(() => sparks(s, fx, my, ease(t, hitAt, hitAt + 0.3), INK.fireCore, 6, 8));
        }]);
      }
      for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
      arrive(s, file.map((fx, i) => [fx + 5 * (shot + (flight * (fx - mx - 8)) / reach), g + (i % 2 ? 3 : -2)] as const).filter((_, i) => i % 3 !== 2), t, 2.8, 5);
      gunner(s, x, g, t, [shot]);
      pellets(s, mx, my, 0, k * 0.9, { n: 0, spread: 0.3, range: 44 });
      if (k > 0 && k < 1) {
        // 굵은 탄 하나와 그 꼬리
        const hx = mx + 8 + k * reach;
        s.globalAlpha = 0.4;
        line(s, INK.fireCore, mx + 8, my, hx, my, 1);
        s.globalAlpha = 1;
        line(s, INK.fire, hx - 24, my - 1, hx, my - 1, 3);
        line(s, INK.fireCore, hx - 13, my - 1, hx, my - 1, 2);
        box(s, INK.dark, hx - 2, my - 3, 8, 7);
        box(s, INK.white, hx - 1, my - 2, 6, 5);
      }
      for (const draw of arrows) draw();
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
    // 연속 제압: 근접 제압이 네 발에서 일곱 발이 된다. 머리 위 눈금에 흰 테의 세 칸이 더 붙고, 더 깊은 줄까지 밀어낸다
    id: 'assault_rapid_blast',
    loop: 3.2,
    still: 1.6,
    draw(s, t) {
      const [x, g] = [38, 62];
      const shots = blastTimes(0.5, 7, 0.19);
      blastPack(s, t, RAPID_PACK, shots, 3.2);
      blaster(s, x, g, t, shots);
      blastFans(s, x, g, t, shots);
      if (within(t, shots[0] - 0.25, shots[6] + 0.45)) pips(s, x, g - 32, shots.filter((at) => t >= at).length, 7, INK.fireCore, 3, 4);
    },
  },
  {
    // 사방 제압: 근접 제압이 앞, 아래, 뒤, 위로 돌아가며 온 둘레의 적을 밀어낸다
    id: 'assault_sweep_blast',
    loop: 3,
    still: 1.1,
    draw(s, t) {
      const [x, g] = [80, 60];
      const shots = blastTimes(0.6, 4, 0.22);
      const dirs = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      const cur = shots.findIndex((at) => within(t, at - 0.1, at + 0.12));
      const last = Math.max(0, shots.filter((at) => t >= at - 0.1).length - 1);
      const face = t > shots[3] + 0.4 ? 0 : dirs[cur < 0 ? last : cur];
      // 도는 쪽을 알리는 발밑의 꼬리
      if (within(t, shots[0] - 0.1, shots[3] + 0.3)) {
        const now = ((t - shots[0]) / 0.22) * (Math.PI / 2);
        for (let d = 0; d < 2.2; d += 0.18) {
          s.globalAlpha = 0.8 * (1 - d / 2.2);
          box(s, INK.white, x + Math.cos(now - d) * 17 - 1, g - 2 + Math.sin(now - d) * 10, 2, 2);
        }
        s.globalAlpha = 1;
      }
      const draw = (front: boolean): void => {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + 0.3;
          if (Math.sin(a) >= 0 !== front) continue;
          // 가장 가까운 쪽의 한 발에 맞는다
          let j = 0;
          for (let n = 1; n < 4; n++) if (Math.cos(a - dirs[n]) > Math.cos(a - dirs[j])) j = n;
          const hitAt = shots[j] + 0.06;
          const r = 34 + (i % 2) * 6;
          closer(s, x, g, a, r + 5 * hitAt, t, { i, speed: 5, hitAt, kill: i % 3 !== 0, push: 20, stun: 1.1 });
          if (t > 2.55 && i % 3 !== 0) {
            s.globalAlpha = ease(t, 2.55, 3);
            closer(s, x, g, a, r + 5 * hitAt, t - 3, { i, speed: 5 });
            s.globalAlpha = 1;
          }
        }
      };
      draw(false);
      stand(s, x, g);
      s.soldier('assault', x, g, t, { gun: 'pumpShotgun', firing: shots.some((at) => within(t, at, at + 0.09)), faceX: Math.cos(face), faceY: Math.sin(face), aimX: Math.cos(face), aimY: Math.sin(face) });
      draw(true);
      for (const [j, at] of shots.entries()) {
        const [ux, uy] = [Math.cos(dirs[j]), Math.sin(dirs[j])];
        pellets(s, x + ux * 13, g - 8 + uy * 10, dirs[j], ease(t, at, at + 0.25), { n: 9, spread: 1.15, range: uy ? 36 : 46 });
      }
      if (within(t, shots[0] - 0.25, shots[3] + 0.45)) pips(s, x, g - 32, shots.filter((at) => t >= at).length, 4, INK.fireCore);
    },
  },
  {
    // 소이 산탄: 앞쪽 부채꼴에 불을 질러, 3초 동안 그리로 들어서는 적이 타 쓰러진다
    id: 'assault_dragon_breath',
    loop: 3.8,
    still: 1.52,
    draw(s, t) {
      const [x, g, shot, out] = [30, 62, 0.5, 3.3];
      const [mx, my] = gunTip(x, g, 'shotgun');
      /** 불붙는 자리: [각, 거리] */
      const zones = [[-0.44, 46], [0, 38], [0.44, 46], [-0.2, 66], [0.22, 68]] as const;
      for (const [a, d] of zones) {
        const [zx, zy] = [mx + Math.cos(a) * d, my + 7 + Math.sin(a) * d];
        if (t > shot) scorch(s, zx, zy, 12, 0.5 * (1 - ease(t, 3.3, 3.75)));
        if (within(t, shot + 0.12, out)) s.fire(zx, zy, 13, t, out - t);
      }
      const first: readonly Spot[] = [[74, 52], [82, 62], [72, 72]];
      /** 뒤따라 뛰어드는 무리: [t = 0 의 x, 발밑 y, 불에 닿는 x] */
      const late = [[166, 50, 100], [140, 56, 112], [176, 62, 114], [158, 70, 104], [180, 76, 100]] as const;
      for (const [i, [px, py]] of first.entries()) foe(s, px + 4, py, t, { i, hitAt: shot + 0.07 + i * 0.02, push: [10, (py - 62) * 0.4] });
      const burnt: [number, number, number][] = [];
      for (const [i, [px, py, at]] of late.entries()) {
        const hitAt = (px - at) / 26;
        const f = foe(s, px, py, t, { i: i + 3, speed: 26, hitAt, push: [-4, 0] });
        burnt.push([f.x, f.ground, hitAt]);
      }
      arrive(s, first.map(([px, py]) => [px + 4, py] as const), t, 3.8);
      if (within(t, shot, out)) {
        // 불붙은 부채의 테
        s.globalAlpha = 0.55 * (1 - ease(t, out - 0.4, out));
        cone(s, INK.fire, mx, my + 5, 0.62, 86, true);
        s.globalAlpha = 1;
      }
      gunner(s, x, g, t, [shot]);
      // 불을 뿜는 한 방
      if (within(t, shot, shot + 0.35)) s.flame(mx, my, 0, 64, 0.5, t);
      pellets(s, mx, my, 0, ease(t, shot, shot + 0.3), { n: 11, spread: 1.1, range: 60 });
      for (const [fx, fy, hitAt] of burnt) {
        burning(s, fx, fy, t, ease(t, hitAt - 0.1, hitAt + 0.5));
        sparks(s, fx, fy - 10, ease(t, hitAt - 0.1, hitAt + 0.5), INK.fire, 6, 8);
      }
    },
  },
  {
    // 투지: 가까운 적을 쓰러뜨릴 때마다 머리 위 눈금이 쌓이고, 다 차면 체력 한 칸이 돌아온다 (눈금은 세 칸으로 줄여 보인다)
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
    // 광란 사격: 잇달아 넷을 쓰러뜨리면(머리 위 네 칸) 자리를 지킨 채, 시간 막대가 다할 때까지 장전 없이 두 배로 쏟아붓는다
    id: 'assault_frenzy',
    loop: 4,
    still: 2.36,
    draw(s, t) {
      const { x, g, on, off } = FRENZY;
      const [mx, my] = gunTip(x, g, 'shotgun');
      const shots = [...FRENZY_SLOW, ...FRENZY_FAST];
      const wild = within(t, on, off);
      const draws: [number, () => void][] = [];
      for (const [n, at] of shots.entries()) {
        const a = frenzyAngle(n);
        const d = n < 4 ? 40 : 34 + (n % 3) * 7;
        const speed = n < 4 ? 10 : 24;
        const [fx, fy] = [mx + Math.cos(a) * d, my + Math.sin(a) * d + 7];
        draws.push([fy, () => void foe(s, fx + speed * (at + 0.06), fy, t, { i: n, speed, hitAt: at + 0.06, push: [10, Math.sin(a) * 9] })]);
      }
      for (const [, draw] of draws.sort((p, q) => p[0] - q[0])) draw();
      if (wild) {
        // 달아오른 발밑
        ringAt(s, INK.dark, x, g, 13, 2, 2);
        ringAt(s, beat(t, 0.2) < 0.5 ? INK.fire : INK.fireCore, x, g - 1, 13, 2, 2);
      }
      stand(s, x, g);
      const cur = shots.findIndex((at) => within(t, at - 0.05, at + 0.1));
      const aimY = cur < 0 ? 0 : Math.sin(frenzyAngle(cur));
      if (t < on) gunner(s, x, g, t, FRENZY_SLOW, { aimX: 1, aimY });
      else s.soldier('assault', x, g, t, { gun: 'pumpShotgun', firing: FRENZY_FAST.some((at) => within(t, at, at + 0.06)), aimX: 1, aimY });
      shockRing(s, INK.fire, x, g - 8, 30, ease(t, on, on + 0.45));
      for (const [n, at] of shots.entries()) pellets(s, mx, my + Math.sin(frenzyAngle(n)) * 6, frenzyAngle(n), ease(t, at, at + 0.22), { n: 7, spread: 0.62, range: 44 });
      for (const [n, at] of FRENZY_SLOW.entries()) killMark(s, mx + 46, my - 14 + Math.sin(frenzyAngle(n)) * 40, ease(t, at + 0.06, at + 0.55));
      // 머리 위: 처치 네 칸이 차면 광란의 시간 막대로 바뀐다
      const got = FRENZY_SLOW.filter((at) => t >= at + 0.06).length;
      if (t < on) pips(s, x, g - 32, got, 4, got >= 4 ? INK.white : INK.fire);
      else if (t < off) timeBar(s, x, g - 34, 1 - ease(t, on, off), INK.fire, ease(t, on, on + 0.3));
    },
  },
  {
    // 버티기: 쓰러질 일격을 마지막 한 칸으로 버티고 둘레의 적을 크게 밀어낸다. 깜박이는 동안은 아무것도 통하지 않는다
    id: 'assault_hold_on',
    loop: 3.4,
    still: 0.86,
    draw(s, t) {
      const [x, g] = [50, 62];
      const blow = 0.75;
      const shots = [1.5, 2.15];
      const [safeFrom, safeTo] = [blow, 2.75];
      // 큰 적: 치켜들었다 내리친다 → 두 방에 쓰러진다
      const bx = (t < 0.3 ? lerp(96, 80, t / 0.3) : 80) + 12 * easeOut((t - blow - 0.22) / 0.3) - 8 * smooth(ease(t, blow + 0.7, shots[0]));
      if (t < shots[1] + 0.08) {
        if (!swing(s, 'brute', bx, 64, t, blow)) s.alien('brute', bx + (within(t, shots[0] + 0.08, shots[0] + 0.3) ? 3 : 0), 64, within(t, shots[0] + 0.08, shots[0] + 0.3) ? { act: 'hurt', k: 0, flash: t < shots[0] + 0.16 } : { act: 'move', k: t < 0.3 ? t * 2 : 0 });
      } else fall(s, 'brute', bx, 64, t - shots[1] - 0.08, [8, 0]);
      // 작은 적 둘: 버티는 순간 멀리 밀려났다가 다시 다가오고, 그사이에 차례로 쓰러진다
      const small = [[72, 48, shots[0]], [74, 78, shots[1]]] as const;
      const flung: (() => void)[] = [];
      for (const [i, [px, py, dieAt]] of small.entries()) {
        const dir = i === 0 ? 3 : 5;
        const [ux, uy] = [(px - x) / 28, (py - g) / 28];
        const out = t < blow ? 0 : 26 * easeOut((t - blow) / 0.3) - 16 * smooth(ease(t, blow + 0.6, dieAt));
        const [cx, cy] = [(t < blow ? lerp(px + 22, px, t / blow) : px) + ux * out, py + uy * out];
        if (t >= dieAt + 0.08) fall(s, 'chaser', cx, cy, t - dieAt - 0.08, [9, (py - 62) * 0.5], dir);
        else s.alien('chaser', cx, cy, within(t, blow, blow + 0.3) ? { act: 'hurt', k: 0, flash: t < blow + 0.08, dir } : { act: 'move', k: t * 2 + i * 0.4, dir });
        flung.push(() => pushArrow(s, px + ux * 8, py - 9 + uy * 8, ux, uy, ease(t, blow + 0.02, blow + 0.55), INK.white));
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
      shockRing(s, INK.shield, x, g - 8, 48, ease(t, blow, blow + 0.55));
      shockRing(s, INK.white, x, g - 8, 34, ease(t, blow + 0.06, blow + 0.55));
      flung.push(() => pushArrow(s, 76, 50, 1, 0, ease(t, blow + 0.2, blow + 0.7), INK.white));
      sparks(s, x + 10, g - 12, ease(t, blow, blow + 0.35), INK.white, 9, 12);
      for (const draw of flung) draw();
      volley(s, x, g, t, shots, { n: 9, spread: 1.3, range: 44 });
    },
  },
  {
    // 선봉: 근접 제압을 쏠 때마다 뒤의 분대 전원이 같은 곳(노란 표적)을 함께 쏜다
    id: 'assault_spearhead',
    loop: 3,
    still: 1.0,
    draw(s, t) {
      const [x, g] = [56, 62];
      const shots = blastTimes(0.7, 4, 0.2);
      const [tx, ty] = [104, 55];
      const pack: readonly BlastFoe[] = CQ_PACK.map(([px, py, row]) => [px + 18, py, row] as const);
      const firing = shots.some((at) => within(t, at, at + 0.14));
      const on = within(t, shots[0] - 0.3, shots[3] + 0.35);
      /** 뒤따르는 분대: 보병(위)과 기관총병(아래) */
      const [ax, ag, bx, bg] = [22, 46, 20, 80];
      const [amx, amy] = gunTip(ax, ag, 'rifle');
      const [bmx, bmy] = gunTip(bx, bg, 'mg');
      const aim = (mx: number, my: number): { aimX: number; aimY: number } => {
        const d = Math.hypot(tx - mx, ty - my);
        return on ? { aimX: (tx - mx) / d, aimY: (ty - my) / d } : { aimX: 1, aimY: 0 };
      };
      blastPack(s, t, pack, shots, 3);
      s.soldier('infantry', ax, ag, t, { gun: 'assaultRifle', firing, ...aim(amx, amy) });
      blaster(s, x, g, t, shots);
      s.soldier('heavy', bx, bg, t, { gun: 'hmg', firing, spin: 0.5, ...aim(bmx, bmy) });
      if (on) targetMark(s, tx, ty, 14, t);
      blastFans(s, x, g, t, shots);
      for (const [j, at] of shots.entries()) {
        for (let n = 0; n < 3; n++) {
          const k = (t - at - n * 0.045) / 0.17;
          const [ox, oy] = [(hash(j * 3 + n) - 0.5) * 16, (hash(j * 3 + n + 9) - 0.5) * 14];
          tracer(s, amx, amy + 1, tx + ox, ty + oy, k, 'conventional', 10);
          tracer(s, bmx, bmy - 1, tx - ox, ty - oy, k, 'conventional', 10, true);
        }
        sparks(s, tx, ty, ease(t, at + 0.15, at + 0.45), INK.target, 8, 13);
      }
      if (within(t, shots[0] - 0.25, shots[3] + 0.45)) pips(s, x, g - 32, shots.filter((at) => t >= at).length, 4, INK.fireCore);
    },
  },
  {
    // 수호: 떨어져 있는 동료가 맞는 순간, 돌격병에게서 건너간 충격이 그 동료 둘레의 적을 떨쳐 낸다
    id: 'assault_guardian',
    loop: 2.8,
    still: 0.96,
    draw(s, t) {
      const [x, g] = [26, 72];
      const [ax, ag, hit] = [98, 56, 0.7];
      const burst = hit + 0.1;
      const d = Math.hypot(ax - x, ag - g);
      // 지켜 주는 줄: 돌격병과 동료를 잇는 옅은 점선
      s.globalAlpha = 0.4;
      for (let i = 14; i < d - 12; i += 5) box(s, INK.fireCore, lerp(x, ax, i / d), lerp(g - 10, ag - 10, i / d), 2, 1);
      s.globalAlpha = 1;
      const arrows: (() => void)[] = [];
      const draw = (front: boolean): void => {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + 0.25;
          if (Math.sin(a) >= 0 !== front) continue;
          const r = 19 + (i % 2) * 5;
          // 먼저 덤벼든 한 마리는 팔을 휘두른다
          if (i === 0 && t < burst) s.alien('chaser', ax + Math.cos(a) * r, ag + Math.sin(a) * r * 0.7, { act: t < hit - 0.25 ? 'move' : t < hit ? 'wind' : 'strike', k: t < hit - 0.25 ? t * 2 : t < hit ? ease(t, hit - 0.25, hit) : ease(t, hit, burst) });
          else {
            const f = closer(s, ax, ag, a, r + 5 * burst, t, { i, speed: 5, hitAt: burst, kill: i % 3 !== 1, push: 26, stun: 1.1 });
            if (t > 2.35 && i % 3 !== 1) {
              s.globalAlpha = ease(t, 2.35, 2.8);
              closer(s, ax, ag, a, r + 5 * burst, t - 2.8, { i, speed: 5 });
              s.globalAlpha = 1;
            }
            arrows.push(() => pushArrow(s, f.x, f.ground - 9, Math.cos(a), Math.sin(a) * 0.7, ease(t, burst + 0.02, burst + 0.5), INK.fire));
          }
        }
      };
      draw(false);
      s.soldier('infantry', ax, ag, t, { gun: 'assaultRifle', n: 1, hitFlash: within(t, hit, hit + 0.08), ...(within(t, hit, hit + 0.2) ? { act: { kind: 'hit', k: ease(t, hit, hit + 0.2) } } : {}) });
      cellsBar(s, ax, ag, t < hit ? 3 : 2, 3, { lost: ease(t, hit, hit + 0.5) });
      draw(true);
      s.soldier('assault', x, g, t, { gun: 'pumpShotgun', aimX: (ax - x) / d, aimY: (ag - g) / d });
      guardRing(s, ax, ag, ease(t, hit, hit + 0.3), 'lost');
      // 돌격병에게서 건너가는 충격
      const k = ease(t, hit, burst);
      if (k > 0 && k < 1) {
        const [px, py] = [lerp(x + 8, ax, k), lerp(g - 10, ag - 10, k)];
        line(s, INK.fire, lerp(x + 8, ax, Math.max(0, k - 0.3)), lerp(g - 10, ag - 10, Math.max(0, k - 0.3)), px, py, 2);
        box(s, INK.white, px - 1, py - 1, 3, 3);
      }
      shockRing(s, INK.fire, x, g - 8, 14, ease(t, hit, hit + 0.3));
      hexFlash(s, ax, ag - 10, 13, ease(t, burst, burst + 0.3), INK.fire);
      shockRing(s, INK.fire, ax, ag - 6, 42, ease(t, burst, burst + 0.5));
      shockRing(s, INK.fireCore, ax, ag - 6, 30, ease(t, burst + 0.06, burst + 0.5));
      for (const drawArrow of arrows) drawArrow();
    },
  },
];

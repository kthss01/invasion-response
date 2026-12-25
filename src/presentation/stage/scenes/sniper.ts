// 저격병 능력의 장면 (classes.ts 의 sniper_*). 저격은 무리 너머의 한 표적을 긴 줄 하나로 꿰뚫는다.
// 서로 견주어 다르게 그린다: 관통 탄 = 가는 한 줄이 한 줄로 선 적을 모두 지난다, 쌍발 = 두 줄이 한꺼번에 벌어져 나간다,
// 연쇄 저격 = 쓰러뜨린 자리에서 사슬이 다음 표적으로 이어지고 한 발이 더 나간다, 급소 사격 = 굵은 강화 사격에 가위표가 줄줄이 뜬다.
import { INK, beam, beat, box, ease, easeOut, foe, hash, lerp, line, link, pushArrow, ringAt, shockRing, sparks, stream, firingAt, stunStars, targetMark, within, type SceneArt, type Stage } from '../stage';
import type { LookId } from '../../aliens/bake';

/** 재래식 탄의 색 [탄, 흰 심] (stage.ts 의 ROUND 와 같다) */
const ROUND = '#ffd27a';
const CORE = '#fff6d8';
/** 적 체력 막대의 색 */
const HP = '#e9e9f2';
/** 저격총 총구까지의 길이 */
const REACH = 19;

/** (tx, ty) 를 겨눈 저격병의 총구 자리와 조준 방향 */
export function aimAt(x: number, ground: number, tx: number, ty: number): { mx: number; my: number; aimX: number; aimY: number } {
  const a = Math.atan2(ty - (ground - 7), tx - x);
  return { mx: x + Math.cos(a) * REACH, my: ground - 7 + Math.sin(a) * REACH, aimX: Math.cos(a), aimY: Math.sin(a) };
}

/** 강화 사격(정밀 사수)의 굵은 저격선: 흰 심에 노란 테, 총구의 섬광. k 0→1 */
export function heavyBeam(s: Stage, x0: number, y0: number, x1: number, y1: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  if (k < 0.3) {
    line(s, ROUND, x0, y0 - 2, x1, y1 - 2, 5);
    line(s, INK.white, x0, y0 - 1, x1, y1 - 1, 3);
    s.disc(INK.white, x0 + 2, y0, 5 - k * 8);
    return;
  }
  s.globalAlpha = 1 - (k - 0.3) / 0.7;
  line(s, ROUND, x0, y0 - 1, x1, y1 - 1, 3);
  line(s, CORE, x0, y0, x1, y1, 1);
  s.globalAlpha = 1;
}

/** 조준경의 반짝임: 강화 사격이 준비됐다. k 0→1 로 커졌다 사라지는 네 갈래 별 */
export function glint(s: Stage, x: number, y: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const r = Math.round(Math.sin(k * Math.PI) * 5);
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, ROUND, cx - r, cy, r * 2 + 1, 1);
  box(s, ROUND, cx, cy - r, 1, r * 2 + 1);
  box(s, INK.white, cx - (r >> 1), cy, (r >> 1) * 2 + 1, 1);
  box(s, INK.white, cx, cy - (r >> 1), 1, (r >> 1) * 2 + 1);
  box(s, INK.white, cx - 1, cy - 1, 3, 3);
}

/**
 * 적 머리 위의 체력 막대. now 는 남은 양(0~1). from 과 k 를 넘기면 방금 깎인 조각이 하얗게 번쩍이다 떨어진다.
 * bonus 는 깎인 조각 가운데 능력이 더 깎은 몫(노랑), low 는 마무리 문턱 아래(빨강)
 */
function hpBar(s: Stage, x: number, y: number, w: number, now: number, o: { from?: number; k?: number; bonus?: number; low?: boolean } = {}): void {
  const x0 = Math.round(x - w / 2);
  const fill = Math.round(w * now);
  box(s, INK.dark, x0 - 1, y - 1, w + 2, 5);
  box(s, '#3a2a34', x0, y, w, 3);
  box(s, o.low ? INK.risk : HP, x0, y, fill, 3);
  const k = o.k ?? 1;
  if (o.from === undefined || k <= 0 || k >= 1) return;
  const lost = Math.round(w * o.from) - fill;
  const extra = Math.min(lost, Math.round(w * (o.bonus ?? 0)));
  const drop = k < 0.4 ? 0 : Math.round(((k - 0.4) / 0.6) ** 2 * 9);
  s.globalAlpha = k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6;
  box(s, INK.white, x0 + fill + extra, y + drop, lost - extra, 3);
  box(s, INK.target, x0 + fill, y + drop, extra, 3);
  s.globalAlpha = 1;
}

/** 걸어오다 from~to 동안 굳어 서는 적 (맞지 않고 멈춘 적). 지금 x 를 돌려준다 */
export function halted(s: Stage, look: LookId, x: number, ground: number, t: number, i: number, speed: number, from: number, to: number): number {
  const walked = t < from ? t : t < to ? from : t - (to - from);
  const px = x - speed * walked;
  s.alien(look, px, ground, { act: 'move', k: walked * 1.8 + hash(i) * 3 });
  return px;
}

/** 처치 표시: 굵은 흰 가위표가 떠오르며 사라진다 (1배로 줄여도 보이게 killMark 보다 크다). k 0→1 */
function xMark(s: Stage, x: number, y: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const [cx, cy] = [Math.round(x), Math.round(y - easeOut(k) * 5)];
  s.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
  for (const [pad, color] of [[1, INK.dark], [0, INK.white]] as const) {
    for (let i = -3; i <= 3; i++) {
      box(s, color, cx + i - pad, cy + i - pad, 2 + pad * 2, 2 + pad * 2);
      box(s, color, cx + i - pad, cy - i - pad, 2 + pad * 2, 2 + pad * 2);
    }
  }
  s.globalAlpha = 1;
}

/** 사슬: 쓰러진 적에서 다음 표적으로 이어지는 흰 고리 줄. k 0→1 로 뻗는다 */
function chain(s: Stage, x0: number, y0: number, x1: number, y1: number, k: number): void {
  if (k <= 0) return;
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 5));
  for (let i = 0; i <= n * Math.min(1, k); i++) {
    const [px, py] = [Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n))];
    box(s, INK.dark, px - 2, py - 2, 5, 5);
    box(s, i % 2 ? INK.white : INK.allyLight, px - 1, py - 1, 3, 3);
    box(s, INK.dark, px, py, 1, 1);
  }
}

/** 흔들림 없는 손의 한 줄: 걸으면서 쏜다. steady 가 아니면 조준이 벌어져 두 발 모두 빗나간다 */
function walkingShots(s: Stage, t: number, ground: number, steady: boolean): void {
  const shots = [0.8, 1.8];
  const x = 18 + t * 5;
  const [mx, my] = [x + REACH, ground - 7];
  for (const [i, fx] of [116, 142].entries()) foe(s, fx, ground, t, { i: i + (steady ? 0 : 5), speed: 5, hitAt: steady ? shots[i] + 0.03 : undefined, push: [6, 0] });
  // 조준 폭: 굳은 손은 한 줄, 흔들리는 손은 벌어져 출렁이는 부채
  const half = steady ? 0 : 0.15 + Math.sin(t * 11) * 0.05;
  s.globalAlpha = 0.55;
  for (const a of steady ? [0] : [-half, half]) {
    for (let d = 3; d < 70; d += 3) box(s, INK.target, mx + Math.cos(a) * d, my + Math.sin(a) * d, steady ? 2 : 1, 1);
  }
  s.globalAlpha = 1;
  s.soldier('sniper', x, ground, t, { gun: 'sniperRifle', moving: true, firing: shots.some((at) => within(t, at, at + 0.1)) });
  for (const [i, at] of shots.entries()) {
    const k = ease(t, at, at + 0.45);
    if (steady) {
      beam(s, mx, my, [116, 142][i] - 5 * at - 4, my, k);
      sparks(s, [116, 142][i] - 5 * at - 4, my, ease(t, at + 0.02, at + 0.35), INK.target, 8, 9);
      continue;
    }
    // 빗나간 탄: 한 발은 머리 위로, 한 발은 발 앞 땅에 박혀 먼지만 인다
    const a = i ? 0.17 : -0.17;
    const end = i ? 64 : 120;
    beam(s, mx, my, mx + Math.cos(a) * end, my + Math.sin(a) * end, k);
    if (i) sparks(s, mx + Math.cos(a) * end, my + Math.sin(a) * end, ease(t, at + 0.02, at + 0.4), '#8a8a96', 7, 7);
  }
}

export const SNIPER_SCENES: readonly SceneArt[] = [
  {
    // 정밀 사수: 조준경이 반짝이면 준비 끝. 무리 뒤의 정예를 죄어 겨눴다가 빗나가지 않는 굵은 한 발로 쓰러뜨린다.
    // 그 한 발은 사선에 선 무리를 그대로 뚫고(무리는 다치지 않는다) 표적까지 간다
    id: 'sniper_marksman',
    loop: 2.8,
    still: 1.24,
    draw(s, t) {
      const shot = 1.2;
      for (const [i, [x, y]] of ([[100, 44], [112, 86], [122, 40], [152, 88]] as const).entries()) foe(s, x, y, t, { i, speed: 4 });
      // 사선을 가로막은 무리: 탄이 지나가는 순간 움찔할 뿐 쓰러지지 않는다
      const blockers = ([[88, 70], [108, 68]] as const).map(([x, y], i) => [x - t * 4, y, i] as const);
      for (const [x, y, i] of blockers) s.alien('chaser', x, y, { act: 'move', k: t * 2 + i * 0.4 });
      const elite = foe(s, 142, 69, t, { look: 'trooper', elite: true, speed: 2, hitAt: shot + 0.03, push: [8, 0] });
      s.soldier('sniper', 24, 64, t, { gun: 'sniperRifle', firing: within(t, shot, shot + 0.1) });
      const [mx, my] = [24 + REACH, 57];
      glint(s, 31, 53, ease(t, 0.1, 0.6));
      // 겨누는 동안: 표적을 죄는 노란 꺾쇠와 조준선
      if (t < shot) {
        s.globalAlpha = ease(t, 0.3, 0.6) * 0.8;
        link(s, INK.target, mx, my, elite.x - 9, my, t);
        s.globalAlpha = 1;
        targetMark(s, elite.x, elite.ground - 12, 22 - ease(t, 0.3, 0.95) * 9, t);
      }
      heavyBeam(s, mx, my, elite.x - 2, my, ease(t, shot, shot + 0.5));
      // 뚫고 지나간 자리: 무리의 몸에 남는 작은 노란 테 (피해는 없다)
      for (const [x] of blockers) shockRing(s, INK.target, x, my, 6, ease(t, shot, shot + 0.3));
      shockRing(s, INK.target, elite.x - 2, my, 15, ease(t, shot + 0.02, shot + 0.4));
      sparks(s, elite.x - 2, my, ease(t, shot + 0.02, shot + 0.45), INK.target, 14, 15);
    },
  },
  {
    // 관통 탄: 가는 한 줄이 한 줄로 선 적 넷을 차례로 꿰뚫고 지나간다. 줄 밖의 적은 그대로 걸어온다
    id: 'sniper_pierce',
    loop: 2.2,
    still: 0.8,
    draw(s, t) {
      const shot = 0.7;
      foe(s, 114, 42, t, { i: 7, speed: 4 });
      const row = [88, 108, 128, 148].map((x, i) => foe(s, x, 67, t, { i, speed: 4, hitAt: shot + 0.02 + i * 0.035, push: [5, 0] }));
      foe(s, 138, 88, t, { i: 8, speed: 4 });
      s.soldier('sniper', 24, 64, t, { gun: 'sniperRifle', firing: within(t, shot, shot + 0.1) });
      const [mx, my] = [24 + REACH, 57];
      beam(s, mx, my, 164, my, ease(t, shot, shot + 0.5));
      // 뚫고 나간 자리마다 뒤쪽으로 튀는 불티
      for (const [i, at] of row.entries()) {
        const k = ease(t, shot + 0.02 + i * 0.035, shot + 0.4 + i * 0.035);
        sparks(s, at.x + 5, my, k, INK.target, 6, 8);
        if (k > 0 && k < 0.5) box(s, INK.white, at.x - 8, my - 2, 2, 5);
      }
    },
  },
  {
    // 경직탄: 맞은 적은 버티지만 굳고, 맞은 자리 둘레의 적도 함께 멈춘다. 고리 밖의 적은 그대로 걸어온다
    id: 'sniper_stagger',
    loop: 2.8,
    still: 0.7,
    draw(s, t) {
      const shot = 0.6;
      const [cx, cy, r] = [110, 60, 27];
      const held = within(t, shot, shot + 0.9);
      // 멈춘 자리의 고리 (바닥)
      if (held) {
        s.globalAlpha = t > shot + 0.7 ? (shot + 0.9 - t) / 0.2 : 1;
        ringAt(s, INK.dark, cx, cy + 1, r, 2, 2);
        ringAt(s, INK.white, cx, cy, r, 2, 2);
        s.globalAlpha = 1;
      }
      const stars: [number, number][] = [];
      foe(s, 150, 44, t, { i: 5, speed: 6 });
      for (const [i, [x, y]] of ([[97, 54], [127, 56]] as const).entries()) stars.push([halted(s, 'chaser', x, y, t, i, 5, shot + 0.04, shot + 0.84), y - 24]);
      const hit = foe(s, 113, 68, t, { look: 'brute', speed: 4, hitAt: shot + 0.03, kill: false, stun: 1 });
      for (const [i, [x, y]] of ([[100, 84], [126, 82]] as const).entries()) stars.push([halted(s, 'chaser', x, y, t, i + 2, 5, shot + 0.04, shot + 0.84), y - 24]);
      foe(s, 156, 80, t, { i: 6, speed: 6 });
      s.soldier('sniper', 24, 66, t, { gun: 'sniperRifle', firing: within(t, shot, shot + 0.1) });
      const [mx, my] = [24 + REACH, 59];
      beam(s, mx, my, hit.x - 6, my, ease(t, shot, shot + 0.45));
      shockRing(s, INK.white, cx, cy, r, ease(t, shot + 0.02, shot + 0.4));
      sparks(s, hit.x - 6, my, ease(t, shot + 0.02, shot + 0.35), INK.target, 8, 10);
      if (held) for (const [x, y] of stars) stunStars(s, x, y, t);
      if (within(t, shot + 0.03, shot + 1.03)) stunStars(s, hit.x, hit.ground - 30, t);
    },
  },
  {
    // 흔들림 없는 손: 위는 없을 때(걸으면 조준이 벌어져 빗나간다), 아래는 있을 때(걸으면서도 한 줄로 맞힌다)
    id: 'sniper_steady_hand',
    loop: 2.6,
    still: 0.9,
    draw(s, t) {
      walkingShots(s, t, 42, false);
      // 위쪽(없을 때)은 어둡게 덮는다
      s.globalAlpha = 0.42;
      box(s, '#0b0b12', 0, 0, 160, 46);
      s.globalAlpha = 1;
      for (let x = 2; x < 160; x += 6) box(s, '#3c3e4e', x, 46, 3, 1);
      walkingShots(s, t, 84, true);
    },
  },
  {
    // 먼 시야: 옛 사거리(어두운 점선) 바깥에 새 사거리(밝은 호)가 생기고, 적이 그 사이에 들어서자마자 쓰러진다
    id: 'sniper_far_sight',
    loop: 3,
    still: 0.9,
    draw(s, t) {
      const [x, g] = [22, 66];
      const [cx, cy] = [x, g - 8];
      const [near, far] = [74, 102];
      // 사거리 호와 그 사이의 띠
      for (let a = -0.62; a <= 0.62; a += 0.012) {
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        const n = Math.round((a + 0.62) / 0.012);
        if (n % 6 < 3) box(s, '#8a8fa6', cx + ux * near, cy + uy * near, 2, 2);
        box(s, INK.dark, cx + ux * far - 1, cy + uy * far - 1, 4, 4);
      }
      for (let a = -0.62; a <= 0.62; a += 0.012) box(s, INK.allyLight, cx + Math.cos(a) * far, cy + Math.sin(a) * far, 2, 2);
      s.globalAlpha = 0.13;
      for (let y = 0; y < 90; y++) {
        const [x0, x1] = [cx + Math.sqrt((near + 3) ** 2 - (y - cy) ** 2), cx + Math.sqrt((far - 2) ** 2 - (y - cy) ** 2)];
        box(s, INK.allyLight, x0, y, x1 - x0, 1);
      }
      s.globalAlpha = 1;
      for (const a of [-0.42, 0, 0.42]) pushArrow(s, cx + Math.cos(a) * (near + 4), cy + Math.sin(a) * (near + 4), Math.cos(a), Math.sin(a), beat(t, 1, a), INK.allyLight);
      // 적은 새 사거리에 닿는 순간 맞는다 (3초마다 다시 걸어 들어온다)
      let aim = aimAt(x, g, 140, g - 7);
      let firing = false;
      const shots: (() => void)[] = [];
      for (const [i, [fg, at]] of ([[60, 0.8], [78, 2.3]] as const).entries()) {
        const since = beat(t, 3, at) * 3;
        const fx = 122;
        if (since < 0.45) s.alien('chaser', fx + easeOut(since / 0.3) * 5, fg, { act: 'die', k: since / 0.45, flash: since < 0.08 });
        else s.alien('chaser', fx + 16 * (3 - since), fg, { act: 'move', k: since * 2 + i });
        if (since < 0.6 || since > 2.7) aim = aimAt(x, g, fx, fg - 10);
        if (since < 0.1) firing = true;
        shots.push(() => {
          const m = aimAt(x, g, fx, fg - 10);
          beam(s, m.mx, m.my, fx - 4, fg - 10, since / 0.45);
          sparks(s, fx - 4, fg - 10, since / 0.4, INK.target, 8, 9);
        });
      }
      s.soldier('sniper', x, g, t, { gun: 'sniperRifle', firing, aimX: aim.aimX, aimY: aim.aimY });
      for (const draw of shots) draw();
    },
  },
  {
    // 우선 표적: 같은 한 발인데 보통 적(위)은 조금, 금테 두른 정예(아래)는 훨씬 많이 깎인다. 더 깎인 몫이 노랗게 빛난다
    id: 'sniper_priority',
    loop: 3,
    still: 1.72,
    draw(s, t) {
      const [x, g] = [22, 66];
      const [plainAt, eliteAt] = [0.5, 1.6];
      const [px, pg, ex, eg] = [124, 42, 124, 86];
      const m = aimAt(x, g, t < 1.1 || t > 2.6 ? px : ex, (t < 1.1 || t > 2.6 ? pg : eg) - 12);
      s.alien('trooper', px, pg, within(t, plainAt, plainAt + 0.25) ? { act: 'hurt', flash: t < plainAt + 0.08 } : { act: 'move', k: 0 });
      hpBar(s, px, pg - 31, 30, t < plainAt ? 1 : 0.7, { from: 1, k: ease(t, plainAt, plainAt + 0.8) });
      s.soldier('sniper', x, g, t, { gun: 'sniperRifle', firing: within(t, plainAt, plainAt + 0.1) || within(t, eliteAt, eliteAt + 0.1), aimX: m.aimX, aimY: m.aimY });
      s.alien('trooper', ex, eg, within(t, eliteAt, eliteAt + 0.3) ? { act: 'hurt', flash: t < eliteAt + 0.1, elite: true } : { act: 'move', k: 0, elite: true });
      hpBar(s, ex, eg - 31, 30, t < eliteAt ? 1 : 0.4, { from: 1, k: ease(t, eliteAt, eliteAt + 1), bonus: 0.3 });
      beam(s, m.mx, m.my, px - 5, pg - 12, ease(t, plainAt, plainAt + 0.45));
      sparks(s, px - 5, pg - 12, ease(t, plainAt + 0.02, plainAt + 0.35), ROUND, 6, 8);
      beam(s, m.mx, m.my, ex - 5, eg - 12, ease(t, eliteAt, eliteAt + 0.45));
      shockRing(s, INK.target, ex - 4, eg - 12, 17, ease(t, eliteAt + 0.02, eliteAt + 0.45));
      sparks(s, ex - 5, eg - 12, ease(t, eliteAt + 0.02, eliteAt + 0.5), INK.target, 16, 17);
    },
  },
  {
    // 쌍발: 한 번 당기면 두 줄이 벌어져 나가 두 적이 한꺼번에 쓰러진다
    id: 'sniper_twin_shot',
    loop: 2.4,
    still: 0.57,
    draw(s, t) {
      const volleys = [0.5, 1.5];
      const [mx, my] = [24 + REACH, 57];
      // [처음 x, 발밑 y, 몇 번째 사격에 맞는가]
      const pack = [[101, 60, 0], [107, 76, 0], [127, 57, 1], [133, 79, 1]] as const;
      foe(s, 152, 42, t, { i: 8, speed: 5 });
      const at = pack.map(([x, y, v], i) => foe(s, x, y, t, { i, speed: 5, hitAt: volleys[v] + 0.03, push: [7, (y - 66) * 0.3] }));
      foe(s, 156, 88, t, { i: 9, speed: 5 });
      s.soldier('sniper', 24, 64, t, { gun: 'sniperRifle', firing: volleys.some((v) => within(t, v, v + 0.1)) });
      for (const [i, [, y, v]] of pack.entries()) {
        const k = ease(t, volleys[v], volleys[v] + 0.45);
        const [tx, ty] = [at[i].x - 4, y - 10];
        beam(s, mx, my + (i % 2 ? 2 : -2), tx, ty, k);
        sparks(s, tx, ty, ease(t, volleys[v] + 0.02, volleys[v] + 0.35), INK.target, 7, 9);
      }
      // 두 발이 함께 나간 총구의 겹불꽃
      for (const v of volleys) {
        if (!within(t, v, v + 0.1)) continue;
        box(s, INK.white, mx, my - 4, 4, 3);
        box(s, INK.white, mx, my + 2, 4, 3);
      }
    },
  },
  {
    // 급소 사격: 굵은 강화 사격이 지나간 보통 적은 덩치까지 모두 한 발에 쓰러지고 가위표가 뜬다. 금테 정예만 버틴다
    id: 'sniper_execute',
    loop: 3,
    still: 1.2,
    draw(s, t) {
      const shot = 1.1;
      const [mx, my] = [24 + REACH, 57];
      const a = foe(s, 86, 67, t, { i: 0, speed: 3, hitAt: shot + 0.02, push: [5, -2] });
      const b = foe(s, 110, 66, t, { look: 'brute', i: 1, speed: 3, hitAt: shot + 0.05, push: [5, 0] });
      const c = foe(s, 132, 67, t, { i: 2, speed: 3, hitAt: shot + 0.08, push: [5, 2] });
      const elite = foe(s, 154, 69, t, { look: 'trooper', elite: true, speed: 3, hitAt: shot + 0.1, kill: false, push: [3, 0], stun: 0.4 });
      foe(s, 142, 90, t, { i: 7, speed: 3 });
      s.soldier('sniper', 24, 64, t, { gun: 'sniperRifle', firing: within(t, shot, shot + 0.1) });
      glint(s, 31, 53, ease(t, 0.25, 0.8));
      heavyBeam(s, mx, my, elite.x - 6, my, ease(t, shot, shot + 0.5));
      sparks(s, elite.x - 6, my, ease(t, shot + 0.1, shot + 0.45), INK.target, 8, 9);
      for (const [i, [at, up]] of ([[a, 27], [b, 40], [c, 27]] as const).entries()) {
        const k = ease(t, shot + 0.04 + i * 0.04, shot + 1.1 + i * 0.04);
        if (k <= 0 || k >= 1) continue;
        xMark(s, at.x, at.ground - up, k);
      }
    },
  },
  {
    // 표적 지정: 저격병이 정예에 노란 표식을 걸면 분대의 탄이 모두 그리로 몰려 체력이 빠르게 깎인다
    id: 'sniper_mark',
    loop: 3.2,
    still: 1.5,
    draw(s, t) {
      const [ex, eg] = [130 - t * 2, 66];
      const [tx, ty] = [ex - 4, eg - 14];
      const on = within(t, 0.55, 2.9);
      const shooting = within(t, 0.9, 2.7);
      foe(s, 100, 42, t, { i: 0, speed: 3 });
      foe(s, 156, 50, t, { i: 1, speed: 3 });
      const me = aimAt(22, 44, tx, ty);
      s.soldier('sniper', 22, 44, t, { gun: 'sniperRifle', aimX: me.aimX, aimY: me.aimY, firing: within(t, 1.45, 1.55) || within(t, 2.4, 2.5) });
      s.alien('warden', ex, eg, { act: 'move', k: t * 1.2, elite: true, flash: shooting && beat(t, 0.45, 0.1) < 0.15 });
      s.soldier('heavy', 46, 66, t, { gun: 'lmg', firing: firingAt(t, 0.9, 2.7, 0.12) });
      foe(s, 112, 90, t, { i: 2, speed: 3 });
      foe(s, 156, 88, t, { i: 3, speed: 3 });
      s.soldier('support', 24, 88, t, { gun: 'assaultRifle', aimX: 1, aimY: -0.2, firing: firingAt(t, 1, 2.7, 0.16) });
      // 표식을 거는 줄
      if (within(t, 0.15, 0.7)) link(s, INK.target, me.mx, me.my, tx, ty, t);
      stream(s, 46 + 17, 59, tx, ty + 3, t, { from: 0.9, to: 2.7, every: 0.12, thick: true, spread: 6, seed: 1 });
      stream(s, 24 + 15, 78, tx, ty + 6, t, { from: 1, to: 2.7, every: 0.16, spread: 6, seed: 2 });
      for (const at of [1.45, 2.4]) beam(s, me.mx, me.my, tx, ty, ease(t, at, at + 0.4));
      if (shooting) sparks(s, tx, ty + 3, beat(t, 0.3), INK.target, 10, 13);
      // 표식: 죄어드는 꺾쇠, 걸린 뒤에는 머리 위의 노란 쐐기
      if (within(t, 0.15, 2.9)) targetMark(s, ex, eg - 14, 26 - ease(t, 0.15, 0.55) * 10, t);
      if (on) {
        const y = eg - 44 + (beat(t, 0.5) < 0.5 ? 0 : 1);
        for (let j = 0; j < 5; j++) box(s, INK.dark, ex - 5 + j, y + j - 1, 11 - j * 2, 3);
        for (let j = 0; j < 4; j++) box(s, INK.target, ex - 3 + j, y + j, 7 - j * 2, 1);
      }
      const hp = 1 - ease(t, 0.9, 2.7) * 0.75;
      if (t < 2.95) hpBar(s, ex, eg - 36, 32, hp, shooting ? { from: Math.min(1, hp + 0.09), k: 0.2, bonus: 0.04 } : {});
    },
  },
  {
    // 마무리 사격: 첫 발에 체력이 문턱 아래로 떨어져 막대가 빨갛게 깜박이고, 다음 한 발이 크게 터지며 끝낸다
    id: 'sniper_finisher',
    loop: 3,
    still: 1.8,
    draw(s, t) {
      const [first, last] = [0.5, 1.7];
      const [bx, bg] = [116 - Math.min(t, last) * 3, 68];
      const [mx, my] = [24 + REACH, 57];
      foe(s, 142, 44, t, { i: 3, speed: 4 });
      const since = t - last;
      if (t < last) s.alien('brute', bx, bg, within(t, first, first + 0.25) ? { act: 'hurt', flash: t < first + 0.08 } : { act: 'move', k: t * 1.3 });
      else if (since < 0.5) s.alien('brute', bx + easeOut(since / 0.3) * 8, bg, { act: 'die', k: since / 0.5, flash: since < 0.1 });
      foe(s, 150, 88, t, { i: 4, speed: 4 });
      s.soldier('sniper', 24, 64, t, { gun: 'sniperRifle', firing: within(t, first, first + 0.1) || within(t, last, last + 0.1) });
      beam(s, mx, my, bx - 8, my, ease(t, first, first + 0.45));
      sparks(s, bx - 8, my, ease(t, first + 0.02, first + 0.35), ROUND, 7, 9);
      // 마무리: 같은 줄이지만 맞은 자리가 크게 터진다
      beam(s, mx, my, bx - 8, my, ease(t, last, last + 0.45));
      shockRing(s, INK.fire, bx - 2, my, 22, ease(t, last + 0.02, last + 0.5));
      if (within(t, last, last + 0.07)) s.disc(INK.white, bx - 4, my, 8);
      sparks(s, bx - 4, my, ease(t, last + 0.02, last + 0.6), INK.fireCore, 18, 20);
      xMark(s, bx + 4, bg - 50, ease(t, last + 0.1, last + 1.2));
      // 체력 막대: 40% 문턱의 눈금, 그 아래면 빨갛게 깜박인다
      if (since < 0.9) {
        const low = t >= first;
        const [w, y] = [34, bg - 40];
        const hp = t < first ? 0.72 : t < last ? 0.32 : 0;
        if (low && t < last && beat(t, 0.3) < 0.5) box(s, INK.risk, bx - w / 2 - 2, y - 2, w + 4, 7);
        hpBar(s, bx, y, w, hp, t < last ? { from: 0.72, k: ease(t, first, first + 0.7), low } : { from: 0.32, k: ease(t, last, last + 0.8), bonus: 0.14, low });
        box(s, INK.dark, bx - w / 2 + w * 0.4 - 1, y - 4, 3, 4);
        box(s, INK.target, bx - w / 2 + w * 0.4, y - 3, 1, 3);
      }
    },
  },
  {
    // 엄호 경계: 적이 동료 둘레의 고리 안으로 뛰어드는 순간, 멀리 있던 저격병이 곧바로 그 적을 쏜다
    id: 'sniper_close_guard',
    loop: 3.4,
    still: 1.18,
    draw(s, t) {
      const [sx, sg] = [22, 84];
      const [ax, ag] = [88, 58];
      const [cx, cy, r] = [ax, ag - 9, 24];
      // [들어서는 시각, 들어서는 자리 x, 발밑 y, 오는 방향 x, y]
      const rushes = [[1.1, 117, 66, 1, 0.15], [2.6, 104, 86, 0.6, 0.8]] as const;
      const alarm = rushes.some(([at]) => within(t, at, at + 0.35));
      // 동료 둘레의 경계 고리
      ringAt(s, INK.dark, cx, cy + 1, r, 2, 3);
      ringAt(s, alarm ? INK.white : INK.allyLight, cx, cy, r, 2, alarm ? 1 : 3);
      let aim = aimAt(sx, sg, 150, sg - 7);
      let firing = false;
      const over: (() => void)[] = [];
      for (const [i, [at, ex, eg, dx, dy]] of rushes.entries()) {
        const shot = at + 0.07;
        const [fx, fg] = t < shot ? [ex + dx * 46 * (shot - t), eg + dy * 46 * (shot - t)] : [ex, eg];
        if (t < shot) {
          if (fx < 172 && fg < 106) s.alien('runner', fx, fg, { act: 'move', k: t * 4 + i });
        } else if (t < shot + 0.45) s.alien('runner', fx + easeOut((t - shot) / 0.3) * 6 * dx, fg + easeOut((t - shot) / 0.3) * 6 * dy, { act: 'die', k: (t - shot) / 0.45, flash: t < shot + 0.08 });
        if (within(t, at - 0.15, at + 0.9)) aim = aimAt(sx, sg, ex, eg - 9);
        if (within(t, shot, shot + 0.1)) firing = true;
        over.push(() => {
          const m = aimAt(sx, sg, ex, eg - 9);
          beam(s, m.mx, m.my, ex - 3, eg - 9, ease(t, shot, shot + 0.45));
          sparks(s, ex - 3, eg - 9, ease(t, shot + 0.02, shot + 0.4), INK.target, 9, 10);
          // 들어선 순간의 느낌표
          if (within(t, at - 0.05, at + 0.4)) {
            box(s, INK.dark, ex - 2, eg - 34, 5, 11);
            box(s, INK.target, ex - 1, eg - 33, 3, 5);
            box(s, INK.target, ex - 1, eg - 27, 3, 3);
            box(s, INK.dark, ex - 1, eg - 28, 3, 1);
          }
        });
      }
      s.soldier('support', ax, ag, t, { gun: 'assaultRifle' });
      s.soldier('sniper', sx, sg, t, { gun: 'sniperRifle', firing, aimX: aim.aimX, aimY: aim.aimY });
      for (const draw of over) draw();
    },
  },
  {
    // 연쇄 저격: 한 발로 쓰러뜨리면 그 자리에서 사슬이 다음 표적으로 이어지고, 곧바로 한 발이 더 나간다
    id: 'sniper_chain_shot',
    loop: 2.8,
    still: 1.0,
    draw(s, t) {
      const [one, two] = [0.6, 0.95];
      const [x, g] = [24, 66];
      const b = foe(s, 136, 46, t, { i: 1, speed: 5, hitAt: two + 0.03, push: [6, -3] });
      const a = foe(s, 106, 76, t, { i: 0, speed: 5, hitAt: one + 0.03, push: [6, 0] });
      foe(s, 154, 62, t, { i: 2, speed: 5 });
      const [ax, ay, bx, by] = [106 - 5 * one, 66, 136 - 5 * two, 36];
      const m = t < one + 0.2 || t > 2.2 ? aimAt(x, g, ax, ay) : aimAt(x, g, bx, by);
      s.soldier('sniper', x, g, t, { gun: 'sniperRifle', firing: within(t, one, one + 0.1) || within(t, two, two + 0.1), aimX: m.aimX, aimY: m.aimY });
      beam(s, m.mx, m.my, ax - 3, ay, ease(t, one, one + 0.4));
      sparks(s, ax - 3, ay, ease(t, one + 0.02, one + 0.35), INK.target, 8, 9);
      // 사슬이 뻗고, 다음 표적이 죄인다
      if (within(t, one + 0.06, two + 0.5)) {
        s.globalAlpha = t > two + 0.2 ? (two + 0.5 - t) / 0.3 : 1;
        chain(s, ax + 2, ay - 2, bx - 2, by + 2, ease(t, one + 0.06, two - 0.08));
        s.globalAlpha = 1;
      }
      if (within(t, one + 0.15, two + 0.03)) targetMark(s, b.x, b.ground - 10, 13, t, INK.white);
      beam(s, m.mx, m.my, bx - 3, by, ease(t, two, two + 0.45));
      sparks(s, bx - 3, by, ease(t, two + 0.02, two + 0.4), INK.target, 10, 11);
      xMark(s, a.x, a.ground - 24, ease(t, one + 0.05, one + 1));
      xMark(s, b.x, b.ground - 27, ease(t, two + 0.05, two + 1));
    },
  },
];

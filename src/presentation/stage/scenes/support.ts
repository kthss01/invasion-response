// 의무병 능력의 장면 (classes.ts 의 support_*, 칸 규칙의 이름과 효과는 cellText.ts). 이름과 수치는 [잠정]이다.
// 의무병은 드론을 부린다(그림은 ../gadgetArt.ts). 치료 드론은 배에 초록 십자, 공격 드론은 빨간 눈과 아래 총열이다.
// 회복은 드론이 내리쬐는 초록 기둥과 십자, 차오르는 체력 칸으로 읽힌다. 보호막은 흰 기둥과 육각, 강화는 머리 위의 작은 화살표다.
// 같은 계급의 두 능력을 가르는 것: 방호 자극제 = 호박색 파동과 보호막 / 공격 드론 = 드론이 무리 위에서 쏨,
// 야전 처치 = 두 명을 잇달아 고침 / 급강하 = 내리꽂혀 터짐, 치료 연막 = 연막 / 교란 전파 = 푸른 고리에 적이 굳음,
// 이중 방호 = 고치고 보호막, 분대가 밀고 나감 / 쌍둥이 드론 = 두 대가 따로 일함, 재기 = 쓰러진 대원이 일어남 / 과부하 = 빙글빙글 돌며 사방 사격,
// 생명선 = 출혈 눈금과 두 번의 치료 / 드론 편대 = 세 대가 한 표적에 함께 내리꽂힘.
import { INK, beam, beat, blastAt, bolt, box, cellsBar, ease, easeOut, firingAt, foe, guardRing, gunTip, hash, healCross, hexFlash, lerp, line, lob, pellets, polyRing, ringAt, scorch, shockRing, smooth, sparks, speedLines, stream, stunStars, targetMark, tracer, within, type SceneArt, type Stage } from '../stage';
import { careBeam, drone, path } from '../gadgetArt';

/** 자극제의 호박색 (전투의 강화 배지와 같다) */
const STIM = '#ffb547';
const TAU = Math.PI * 2;

// ─── 이 묶음의 도우미 ─────────────────────────────────────────────

/** 위를 가리키는 작은 화살표 (검은 테). (x, y) 는 꼭짓점 */
function upArrow(s: Stage, x: number, y: number, color: string): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 1, cy - 1, 3, 7);
  box(s, INK.dark, cx - 2, cy, 5, 3);
  box(s, INK.dark, cx - 3, cy + 1, 7, 3);
  box(s, color, cx, cy, 1, 5);
  box(s, color, cx - 1, cy + 1, 3, 1);
  box(s, color, cx - 2, cy + 2, 5, 1);
}

/** 강화된 대원 머리 위에서 솟는 화살표 둘 */
function boost(s: Stage, x: number, ground: number, t: number, color: string): void {
  for (let i = 0; i < 2; i++) upArrow(s, x - 3 + i * 7, ground - 31 - Math.round(beat(t, 0.5, i * 0.25) * 3), color);
}

/** 의무병의 손에서 대원에게 뻗는 줄기. from~to 동안 뻗고 0.3초에 걸쳐 사라진다 */
export function flow(s: Stage, x0: number, y0: number, x1: number, y1: number, t: number, from: number, to: number, color: string = INK.safe): void {
  if (t < from || t >= to + 0.3) return;
  const k = ease(t, from, to);
  const [hx, hy] = [lerp(x0, x1, k), lerp(y0, y1, k)];
  s.globalAlpha = t > to ? 1 - (t - to) / 0.3 : 1;
  line(s, INK.dark, x0 - 1, y0 - 1, hx - 1, hy - 1, 3);
  line(s, color, x0, y0, hx, hy, 1);
  box(s, INK.white, hx - 1, hy - 1, 3, 3);
  s.globalAlpha = 1;
}

/** 보호막이 걸리는 순간: 발밑 고리가 조여들고 육각이 번쩍인다. k 0→1 */
export function shieldOn(s: Stage, x: number, ground: number, k: number): void {
  guardRing(s, x, ground, k, 'gain');
  hexFlash(s, x, ground - 10, 13, k);
}

/** 보호막이 걸려 있는 동안 몸을 두른 옅은 육각 */
export function shielded(s: Stage, x: number, ground: number): void {
  s.globalAlpha = 0.5;
  polyRing(s, INK.shield, x, ground - 10, 13, 6, Math.PI / 6);
  s.globalAlpha = 1;
}

/** 쓰러진 대원과 핏자국 */
function fallen(s: Stage, classId: 'assault' | 'heavy', x: number, ground: number, t: number): void {
  s.globalAlpha = 0.7;
  s.disc('#5c141e', x + 1, ground - 5, 8);
  s.globalAlpha = 1;
  s.soldier(classId, x, ground, t, { life: 'downed' });
}

/** 일어나는 순간: 초록 고리와 솟는 빛줄기, 큰 십자. k 0→1 */
function riseUp(s: Stage, x: number, ground: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  shockRing(s, INK.safe, x, ground - 6, 24, k);
  s.globalAlpha = 1 - k;
  for (const [dx, h] of [[-8, 9], [-4, 14], [0, 18], [4, 13], [8, 8]] as const) box(s, dx ? INK.safe : INK.white, x + dx, ground - 6 - easeOut(k) * 22 - h, dx % 8 ? 1 : 2, h);
  s.globalAlpha = 1;
  healCross(s, x, ground - 30, k, 5);
}

/** 시계 눈금판: k 0→1 만큼 위에서 시계 방향으로 찬다 */
export function dial(s: Stage, x: number, y: number, r: number, k: number, color: string): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    for (let dx = -r - 1; dx <= r + 1; dx++) {
      const d = dx * dx + dy * dy;
      if (d > (r + 1) * (r + 1) + 1) continue;
      const a = (Math.atan2(dx, -dy) / TAU + 1) % 1;
      box(s, d > r * r ? INK.dark : a < k ? color : '#22303a', cx + dx, cy + dy, 1, 1);
    }
  }
  line(s, INK.white, cx, cy, cx + Math.sin(k * TAU) * (r - 1), cy - Math.cos(k * TAU) * (r - 1), 1);
}

/**
 * 출혈 눈금 (쓰러진 대원 위). 왼쪽 호박색이 원래 시간, 오른쪽 초록이 생명선이 늘려 준 절반이다.
 * frac 1→0 으로 왼쪽부터 닳는다
 */
function bleedBar(s: Stage, x: number, y: number, frac: number): void {
  const [base, extra] = [20, 10];
  const w = base + extra;
  const x0 = Math.round(x - w / 2);
  box(s, INK.dark, x0 - 1, y - 1, w + 2, 5);
  for (let i = 0; i < w; i++) {
    const lit = i >= (1 - frac) * w;
    box(s, i < base ? (lit ? STIM : '#3a2a14') : lit ? INK.safe : '#17301f', x0 + i, y, 1, 3);
  }
  box(s, INK.dark, x0 + base, y - 1, 1, 5);
  // 핏방울
  box(s, INK.dark, x0 - 8, y - 2, 5, 7);
  box(s, '#ff465a', x0 - 6, y - 1, 1, 1);
  box(s, '#ff465a', x0 - 7, y, 3, 3);
  box(s, INK.white, x0 - 7, y + 1, 1, 1);
}

/** 치료를 받은 횟수의 작은 십자 눈 */
function pip(s: Stage, x: number, y: number, on: boolean): void {
  box(s, INK.dark, x - 3, y - 3, 7, 7);
  box(s, on ? INK.safe : '#3d5245', x - 2, y, 5, 1);
  box(s, on ? INK.safe : '#3d5245', x, y - 2, 1, 5);
  if (on) box(s, INK.white, x, y, 1, 1);
}

/** 야전 지휘의 둘레: 옅은 초록 원판과 천천히 도는 점선 고리 */
export function aura(s: Stage, x: number, y: number, r: number, t: number): void {
  s.globalAlpha = 0.08;
  s.disc(INK.safe, x, y, r);
  s.globalAlpha = 1;
  const n = 44;
  for (let i = 0; i < n; i += 2) {
    const a = t * 0.5 + (i / n) * TAU;
    box(s, INK.safe, x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 1);
  }
}

// ─── 드론 ───

/** 드론이 머무는 높이 (대원 발밑에서 머리 위까지) */
const OVER = 31;

/** 드론이 쉬는 자리: 의무병의 어깨 위 */
const perch = (mx: number, mg: number, n = 0): readonly [number, number] => [mx - 4 + n * 12, mg - OVER - 3 - n * 5];

/**
 * 드론의 심부름 길: 쉬는 자리에서 stops 의 대원 머리 위로 차례로 날아가 hold 초씩 머물고 돌아온다.
 * stops = [닿는 시각, 대원 x, 발밑 y]
 */
function errand(t: number, home: readonly [number, number], stops: readonly (readonly [number, number, number])[], hold = 0.4): [number, number] {
  const pts: [number, number, number][] = [[stops[0][0] - 0.45, home[0], home[1]]];
  for (const [at, x, g] of stops) pts.push([at, x, g - OVER], [at + hold, x, g - OVER]);
  pts.push([stops[stops.length - 1][0] + hold + 0.5, home[0], home[1]]);
  return path(t, pts);
}

/** 드론이 대원을 고치는 순간: 초록 기둥, 발밑 고리, 떠오르는 십자. at 은 닿는 시각 */
function care(s: Stage, t: number, at: number, dx: number, dy: number, x: number, g: number): void {
  careBeam(s, dx, dy, x, g - 12, ease(t, at, at + 0.45));
  shockRing(s, INK.safe, x, g - 8, 14, ease(t, at + 0.1, at + 0.55));
  healCross(s, x + 9, g - 22, ease(t, at + 0.1, at + 1.1), 4);
}

/** 드론이 보호막을 씌우는 순간: 흰 기둥과 육각 */
function ward(s: Stage, t: number, at: number, dx: number, dy: number, x: number, g: number): void {
  careBeam(s, dx, dy, x, g - 12, ease(t, at, at + 0.35), INK.shield);
  shieldOn(s, x, g, ease(t, at + 0.1, at + 0.6));
}

/** 공격 드론의 사격: shots = [쏘는 시각, 표적 x, y]. 드론의 자리 (dx, dy) 에서 짧은 탄이 나간다 */
function droneFire(s: Stage, t: number, dx: number, dy: number, shots: readonly (readonly [number, number, number])[]): boolean {
  for (const [at, tx, ty] of shots) {
    tracer(s, dx + 6, dy + 5, tx, ty, (t - at) / 0.12, 'conventional', 8);
    sparks(s, tx, ty, ease(t, at + 0.1, at + 0.4), INK.fire, 5, 7);
  }
  return shots.some(([at]) => within(t, at, at + 0.08));
}

/** 내리꽂히는 드론의 꼬리줄 */
function diveTrail(s: Stage, x0: number, y0: number, x: number, y: number): void {
  s.globalAlpha = 0.7;
  line(s, INK.white, lerp(x0, x, 0.55), lerp(y0, y, 0.55), x, y - 4, 1);
  line(s, INK.risk, lerp(x0, x, 0.3) + 2, lerp(y0, y, 0.3), x + 2, y - 4, 1);
  s.globalAlpha = 1;
}

/** from~to 동안 굳어 선 적 (전파에 멈춤). 지금 x 를 돌려준다 */
function stalled(s: Stage, x: number, ground: number, t: number, i: number, speed: number, from: number, to: number, dieAt: number): number {
  const walked = t < from ? t : t < to ? from : t - (to - from);
  const px = x - speed * walked;
  if (t >= dieAt) {
    if (t - dieAt < 0.45) s.alien('chaser', px + 6 * easeOut((t - dieAt) / 0.3), ground, { act: 'die', k: (t - dieAt) / 0.45, flash: t - dieAt < 0.08 });
  } else s.alien('chaser', px, ground, { act: 'move', k: walked * 1.8 + hash(i) * 3, frozen: within(t, from, to) });
  return px;
}

export const SUPPORT_SCENES: readonly SceneArt[] = [
  {
    // 의무 드론: 의무병 어깨 위에 떠 있던 드론이 다친 대원 머리 위로 날아가 초록 기둥으로 1칸을 고치고 돌아온다
    id: 'support_medic_kit',
    loop: 3,
    still: 1.5,
    draw(s, t) {
      const [hurt, heal] = [0.4, 1.3];
      const [mx, mg, ax, ag] = [34, 72, 84, 60];
      const shots = [0.62, 2.0, 2.45];
      const firing = shots.some((at) => within(t, at, at + 0.09));
      s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', firing, hitFlash: within(t, hurt, hurt + 0.1), act: within(t, hurt, hurt + 0.2) ? { kind: 'hit', k: ease(t, hurt, hurt + 0.2) } : null });
      // 덤벼든 한 마리가 대원의 칸을 깎는다
      if (t < hurt + 0.15) s.alien('chaser', 110 - Math.min(t, 0.25) * 36, 62, { act: t < 0.2 ? 'move' : t < hurt ? 'wind' : 'strike', k: t < 0.2 ? t * 6 : ease(t, 0.2, hurt) });
      else foe(s, 101, 62, t, { i: 0, speed: 0, hitAt: shots[0] + 0.04, push: [10, 0] });
      foe(s, 152, 54, t, { i: 1, speed: 14, hitAt: shots[1] + 0.05, push: [8, -2] });
      foe(s, 160, 68, t, { i: 2, speed: 14, hitAt: shots[2] + 0.05, push: [8, 2] });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      cellsBar(s, mx, mg, 3, 3);
      cellsBar(s, ax, ag, t < hurt || t >= heal + 0.25 ? 3 : 2, 3, { lost: ease(t, hurt, hurt + 0.5) });
      guardRing(s, ax, ag, ease(t, hurt, hurt + 0.35), 'lost');
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.25), { n: 6, spread: 0.6, range: 44 });
      const [dx, dy] = errand(t, perch(mx, mg), [[heal, ax, ag]]);
      drone(s, dx, dy, t, { shadow: lerp(mg, ag, ease(t, heal - 0.45, heal)) + 2 });
      care(s, t, heal, dx, dy, ax, ag);
    },
  },
  {
    // 방호 자극제: 호박색 파동이 퍼져 둘레의 대원이 빨리 쏘고, 드론이 한 명에게 보호막을 날라다 주어 한 번을 막는다
    id: 'support_combat_stim',
    loop: 3.2,
    still: 1.3,
    draw(s, t) {
      const [stim, block] = [0.9, 2.72];
      const [mx, mg, hx, hg, ax, ag] = [30, 70, 58, 50, 84, 84];
      const on = within(t, stim + 0.1, 3.05);
      const guarded = within(t, stim + 0.3, block);
      shockRing(s, STIM, mx, mg - 6, 54, ease(t, stim, stim + 0.6));
      const top = [[122, 46], [130, 56], [138, 48], [146, 58], [154, 50]] as const;
      const topHit = [0.5, 1.35, 1.7, 2.05, 2.4];
      for (const [i, [x, y]] of top.entries()) foe(s, x, y, t, { i, speed: 6, hitAt: topHit[i], push: [7, 0] });
      const shots = [0.3, 1.3, 1.62, 1.94, 2.26, 2.9];
      const low = [[116, 82], [126, 76], [134, 86], [142, 78], [150, 84]] as const;
      for (const [i, [x, y]] of low.entries()) foe(s, x, y, t, { i: i + 5, speed: 6, hitAt: shots[i] + 0.05, push: [9, 0] });
      // 빠져나온 한 마리가 보호막에 막힌다
      if (t < block + 0.2) s.alien('runner', Math.max(ax + 16, 152 - t * 21), ag - 2, { act: t < block - 0.25 ? 'move' : t < block ? 'wind' : 'strike', k: t < block - 0.25 ? t * 4 : ease(t, block - 0.25, block) });
      else foe(s, ax + 16, ag - 2, t, { look: 'runner', i: 11, speed: 0, hitAt: shots[5] + 0.03, push: [12, 0] });
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', firing: firingAt(t, 0, stim, 0.22) || firingAt(t, stim + 0.2, 2.95, 0.08), spin: on ? 1 : 0 });
      s.soldier('support', mx, mg, t, { gun: 'carbine', act: within(t, stim - 0.15, stim + 0.4) ? { kind: 'throw', k: 0.7 } : null });
      const firing = shots.some((at) => within(t, at, at + 0.08));
      s.soldier('assault', ax, ag, t, { gun: 'autoShotgun', firing });
      if (guarded) shielded(s, ax, ag);
      cellsBar(s, ax, ag, 3, 3, { shield: guarded ? 1 : 0 });
      const [tx, ty] = gunTip(hx, hg, 'mg');
      stream(s, tx, ty, 132, 46, t, { from: 0, to: stim, every: 0.22, spread: 10, thick: true });
      stream(s, tx, ty, 132, 46, t, { from: stim + 0.2, to: 2.95, every: 0.08, spread: 10, thick: true, seed: 2 });
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.22), { n: 6, spread: 0.55, range: 44 });
      const [dx, dy] = errand(t, perch(mx, mg), [[stim + 0.2, ax, ag]]);
      drone(s, dx, dy, t);
      ward(s, t, stim + 0.2, dx, dy, ax, ag);
      guardRing(s, ax, ag, ease(t, block, block + 0.4), 'block');
      hexFlash(s, ax + 6, ag - 10, 12, ease(t, block, block + 0.35));
      if (on) for (const [x, g] of [[mx, mg], [hx, hg], [ax, ag]] as const) boost(s, x, g - (x === ax ? 8 : 0), t, STIM);
    },
  },
  {
    // 공격 드론: 고칠 사람이 없으면(모두 칸이 가득) 드론이 스스로 무리 위로 날아가, 옮겨 다니며 하나씩 쏘아 쓰러뜨린다
    id: 'support_attack_drone',
    loop: 3.4,
    still: 1.52,
    draw(s, t) {
      const [mx, mg, hx, hg] = [28, 72, 50, 54];
      const pack = [[112, 48], [124, 58], [106, 66], [130, 76], [118, 84], [142, 52], [146, 70]] as const;
      const hit = (i: number): number => 0.75 + i * 0.32;
      const at = pack.map(([x, y], i) => foe(s, x + 5 * hit(i), y, t, { i, speed: 5, hitAt: hit(i) + 0.1, push: [5, 2] }));
      s.soldier('heavy', hx, hg, t, { gun: 'hmg' });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      cellsBar(s, mx, mg, 3, 3);
      cellsBar(s, hx, hg, 4, 4);
      const home = perch(mx, mg);
      const [dx, dy] = path(t, [[0.15, home[0], home[1]], [0.7, 92, 34], [1.6, 100, 44], [2.3, 108, 56], [2.95, 116, 40], [3.38, home[0], home[1]]]);
      const firing = droneFire(s, t, dx, dy, pack.map(([x, y], i) => [hit(i), x, y - 9] as const));
      // 겨눈 적을 잇는 가는 빨간 줄
      const n = Math.floor((t - 0.6) / 0.32);
      if (n >= 0 && n < pack.length && t < hit(n)) {
        s.globalAlpha = 0.6;
        for (let k = 0.1; k < 1; k += 0.1) box(s, INK.risk, lerp(dx + 6, at[n].x, k), lerp(dy + 5, at[n].ground - 9, k), 1, 1);
        s.globalAlpha = 1;
      }
      drone(s, dx, dy, t, { kind: 'attack', shadow: dy + 34, firing });
    },
  },
  {
    // 야전 처치: 드론이 한 번 나가서 다친 두 명을 잇달아 고치고 돌아온다
    id: 'support_field_care',
    loop: 3.2,
    still: 1.86,
    draw(s, t) {
      const heals = [1.05, 1.75];
      const [mx, mg] = [34, 70];
      const [ax, ag, hx, hg] = [86, 50, 80, 84];
      // 끝에서 다시 맞아 처음으로 이어진다
      const again = 2.85;
      const spit = [[142, 48], [144, 82]] as const;
      for (const [x, y] of spit) s.alien('spitter', x, y, { act: within(t, 2.3, 2.55) ? 'wind' : within(t, 2.55, 2.7) ? 'strike' : within(t, 2.0, 2.2) ? 'hurt' : 'move', k: within(t, 2.3, 2.55) ? ease(t, 2.3, 2.55) : 0, flash: within(t, 2.0, 2.08) });
      const shots = [1.95, 2.4];
      s.soldier('assault', ax, ag, t, { gun: 'autoShotgun', firing: shots.some((at) => within(t, at, at + 0.09)), hitFlash: within(t, again, again + 0.1) });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', firing: firingAt(t, 1.9, 2.5, 0.1), hitFlash: within(t, again, again + 0.1) });
      const low = (i: number): boolean => t < heals[i] + 0.25 || t >= again;
      cellsBar(s, ax, ag, low(0) ? 1 : 2, 3, { lost: ease(t, again, again + 0.5) });
      cellsBar(s, hx, hg, low(1) ? 2 : 3, 4, { lost: ease(t, again, again + 0.5) });
      for (const [x, g] of [[ax, ag], [hx, hg]] as const) guardRing(s, x, g, ease(t, again, again + 0.35), 'lost');
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.25), { n: 6, spread: 0.5, range: 44 });
      const [tx, ty] = gunTip(hx, hg, 'mg');
      stream(s, tx, ty, 140, 74, t, { from: 1.9, to: 2.5, spread: 6, thick: true });
      // 적의 탄 두 발
      const fly = ease(t, 2.6, again);
      if (fly > 0 && fly < 1) {
        s.shot('plasma', lerp(134, ax + 6, fly), lerp(40, ag - 10, fly), Math.PI, t);
        s.shot('plasma', lerp(136, hx + 6, fly), lerp(74, hg - 10, fly), Math.PI, t);
      }
      const [dx, dy] = errand(t, perch(mx, mg), [[heals[0], ax, ag], [heals[1], hx, hg]], 0.35);
      // 지나온 길: 첫째에서 둘째로 이어지는 초록 점선
      if (within(t, heals[0] + 0.3, heals[1] + 0.4)) {
        s.globalAlpha = 0.7;
        for (let k = 0; k < 1; k += 0.12) box(s, INK.safe, lerp(ax, hx, k), lerp(ag - OVER, hg - OVER, k), 2, 1);
        s.globalAlpha = 1;
      }
      drone(s, dx, dy, t);
      care(s, t, heals[0], dx, dy, ax, ag);
      care(s, t, heals[1], dx, dy, hx, hg);
    },
  },
  {
    // 급강하: 드론이 높이 솟았다가 무리 한가운데로 내리꽂혀 터뜨리고, 연기 속에서 다시 떠올라 돌아온다
    id: 'support_drone_dive',
    loop: 3.2,
    still: 1.5,
    draw(s, t) {
      const [mx, mg] = [28, 72];
      const [cx, cy] = [118, 64];
      const [dive, boom] = [1.05, 1.35];
      if (t > boom) scorch(s, cx, cy, 20, 0.5 * (1 - ease(t, 2.5, 3.1)));
      const pack = [[-10, -8], [4, -10], [-4, 2], [12, 0], [-14, 10], [6, 12], [18, -12]] as const;
      for (const [i, [px, py]] of pack.entries()) foe(s, cx + px + 5 * boom, cy + 6 + py, t, { i, speed: 5, hitAt: boom + hash(i) * 0.05, push: [px * 0.5, py * 0.3] });
      s.soldier('infantry', 52, 54, t, { gun: 'assaultRifle', firing: firingAt(t, 2.0, 2.9, 0.2) });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      const [ix, iy] = gunTip(52, 54);
      stream(s, ix, iy, 150, 50, t, { from: 2.0, to: 2.9, every: 0.2, spread: 8 });
      if (within(t, 0.5, boom)) targetMark(s, cx, cy - 2, 16 - ease(t, 0.5, dive) * 5, t, INK.risk);
      const home = perch(mx, mg);
      const top: readonly [number, number] = [96, 12];
      const [dx, dy] = t < dive ? path(t, [[0.2, home[0], home[1]], [dive, top[0], top[1]]]) : t < boom ? [lerp(top[0], cx, ((t - dive) / (boom - dive)) ** 2), lerp(top[1], cy - 6, ((t - dive) / (boom - dive)) ** 2)] : path(t, [[boom + 0.15, cx, cy - 10], [boom + 0.6, cx - 8, 24], [3.1, home[0], home[1]]]);
      if (within(t, dive, boom)) diveTrail(s, top[0], top[1], dx, dy);
      blastAt(s, cx, cy - 2, 30, ease(t, boom, boom + 0.85));
      shockRing(s, INK.fire, cx, cy - 2, 34, ease(t, boom, boom + 0.5));
      if (t < boom || t > boom + 0.15) drone(s, dx, dy, t, { kind: 'attack', flash: within(t, boom + 0.15, boom + 0.3), shadow: t < dive ? undefined : cy + 4 });
    },
  },
  {
    // 치료 연막: 연막이 적의 탄을 막고, 연막 안에서 마지막 한 칸인 대원이 1칸 회복한다
    id: 'support_long_smoke',
    loop: 3.6,
    still: 2.0,
    draw(s, t) {
      const [toss, pop, heal] = [0.65, 1.15, 1.75];
      const [mx, mg, ax, ag, hx, hg] = [30, 72, 64, 56, 62, 82];
      const [cx, cy] = [66, 62];
      const volleys = [0.1, 1.5, 2.3];
      const spit = [[138, 46], [146, 64], [140, 82]] as const;
      for (const [x, y] of spit) {
        const v = volleys.find((at) => within(t, at - 0.25, at + 0.12));
        s.alien('spitter', x, y, { act: v === undefined ? 'move' : t < v ? 'wind' : 'strike', k: v === undefined ? 0 : ease(t, v - 0.25, v) });
      }
      s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', hitFlash: within(t, 0.5, 0.6), act: within(t, 0.5, 0.7) ? { kind: 'hit', k: ease(t, 0.5, 0.7) } : null });
      s.soldier('support', mx, mg, t, { act: within(t, toss, pop) ? { kind: 'throw', k: ease(t, toss, toss + 0.3) } : null });
      s.soldier('heavy', hx, hg, t, { gun: 'hmg' });
      const k = ease(t, toss + 0.15, pop);
      if (k > 0 && k < 1) s.shot('grenade', ...lob(mx - 2, mg - 22, cx, cy, k, 16), k * 6, t);
      if (t >= pop && t < 3.48) s.smoke(cx, cy, 6 + easeOut(ease(t, pop, pop + 0.4)) * 28, t, (3.5 - t) * 2.2);
      const hurt = t >= 0.5 && t < heal;
      cellsBar(s, ax, ag, hurt ? 1 : 2, 3, { lost: ease(t, 0.5, 1) });
      cellsBar(s, hx, hg, 3, 4);
      guardRing(s, ax, ag, ease(t, 0.5, 0.85), 'lost');
      // 적의 탄: 첫 발은 맞고, 연막이 선 뒤에는 연막 가장자리에서 꺼진다
      for (const [v, at] of volleys.entries()) {
        for (const [i, [x, y]] of spit.entries()) {
          if (v === 0 && i !== 0) continue;
          const [ex, ey] = v === 0 ? [ax + 6, ag - 10] : [cx + 34 - i * 3, [50, 62, 76][i]];
          const fly = ease(t, at, at + (v === 0 ? 0.4 : 0.3));
          if (fly > 0 && fly < 1) s.shot('plasma', lerp(x - 8, ex, fly), lerp(y - 8, ey, fly), Math.PI, t);
          if (v > 0) {
            const out = ease(t, at + 0.3, at + 0.65);
            sparks(s, ex, ey, out, INK.shield, 6, 7);
            hexFlash(s, ex - 2, ey, 5, out);
          }
        }
      }
      shockRing(s, INK.safe, ax, ag - 8, 14, ease(t, heal, heal + 0.45));
      healCross(s, ax, ag - 28, ease(t, heal, heal + 1), 4);
    },
  },
  {
    // 교란 전파: 무리 위에 뜬 드론에서 푸른 전파가 퍼져 둘레의 적이 굳는다. 굳은 사이 분대가 쏘아 쓰러뜨린다
    id: 'support_drone_emp',
    loop: 3.4,
    still: 1.42,
    draw(s, t) {
      const [mx, mg] = [28, 72];
      const [cx, cy, r] = [112, 62, 36];
      const [emp, wake] = [1.2, 2.7];
      const held = within(t, emp, wake);
      if (held) {
        s.globalAlpha = (t > wake - 0.3 ? (wake - t) / 0.3 : 1) * 0.8;
        ringAt(s, INK.spark, cx, cy, r, 2, 2);
        s.globalAlpha = 1;
      }
      const pack = [[98, 50], [124, 46], [110, 62], [132, 64], [100, 78], [122, 82]] as const;
      const dies = [1.7, 2.3, 1.9, 2.5, 2.1, 2.65];
      const at = pack.map(([x, y], i) => [stalled(s, x + 7 * emp, y, t, i, 7, emp, wake, dies[i]), y] as const);
      foe(s, 176, 44, t, { i: 8, speed: 8 });
      foe(s, 182, 88, t, { i: 9, speed: 8 });
      s.soldier('heavy', 52, 54, t, { gun: 'hmg', firing: firingAt(t, 1.5, 2.7, 0.1) });
      s.soldier('support', mx, mg, t, { gun: 'carbine', firing: firingAt(t, 1.6, 2.7, 0.3) });
      const [hx, hy] = gunTip(52, 54, 'mg');
      stream(s, hx, hy, 112, 54, t, { from: 1.5, to: 2.7, spread: 30, thick: true });
      const [gx, gy] = gunTip(mx, mg);
      stream(s, gx, gy, 108, 72, t, { from: 1.6, to: 2.7, every: 0.3, spread: 14, seed: 2 });
      const home = perch(mx, mg);
      const [dx, dy] = path(t, [[0.15, home[0], home[1]], [0.95, cx, cy - 34], [wake - 0.2, cx, cy - 34], [3.3, home[0], home[1]]]);
      // 전파: 드론에서 바닥으로 번개가 내리고 푸른 고리가 두 겹으로 퍼진다
      const k = ease(t, emp, emp + 0.5);
      if (k > 0 && k < 0.6) for (const [i, [x, y]] of at.entries()) if (t < dies[i]) bolt(s, dx, dy + 4, x, y - 12, Math.floor(t * 12) + i);
      if (within(t, emp, emp + 0.08)) s.disc(INK.white, dx, dy + 2, 9);
      shockRing(s, INK.spark, cx, cy, r, k);
      shockRing(s, INK.spark, cx, cy, r * 0.7, ease(t, emp + 0.1, emp + 0.6));
      if (held) for (const [i, [x, y]] of at.entries()) if (t < dies[i]) stunStars(s, x, y - 24, t);
      drone(s, dx, dy, t, { kind: 'attack', shadow: dy + 36, flash: within(t, emp, emp + 0.1) });
    },
  },
  {
    // 이중 방호: 드론이 고친 대원에게 보호막까지 씌우고 한 명에게 더 날라다 준다. 그 뒤 분대가 빠르게 밀고 나간다
    id: 'support_combat_care',
    loop: 3.2,
    still: 1.42,
    draw(s, t) {
      const [heal, ward2] = [0.7, 1.3];
      const adv = smooth(ease(t, 1.7, 2.8)) * 20;
      const moving = within(t, 1.7, 2.8);
      const [mx, mg, ax, ag, hx, hg] = [26 + adv, 72, 60 + adv, 56, 54 + adv, 86];
      const top = [[118, 50], [128, 60], [138, 50], [148, 60], [158, 52]] as const;
      const shots = [0.3, 1.85, 2.15, 2.45, 2.75];
      for (const [i, [x, y]] of top.entries()) foe(s, x, y, t, { i, speed: 4, hitAt: shots[i] + 0.05, push: [10, 0] });
      const low = [[122, 82], [136, 78], [148, 86], [158, 80]] as const;
      const lowHit = [0.5, 2.0, 2.4, 2.8];
      for (const [i, [x, y]] of low.entries()) foe(s, x, y, t, { i: i + 5, speed: 4, hitAt: lowHit[i], push: [8, 0] });
      const [guardA, guardH] = [t >= heal + 0.45, t >= ward2 + 0.2];
      s.soldier('assault', ax, ag, t, { gun: 'autoShotgun', moving, firing: shots.some((at) => within(t, at, at + 0.08)) });
      s.soldier('support', mx, mg, t, { gun: 'carbine', moving });
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', moving, firing: firingAt(t, 0, 0.6, 0.2) || firingAt(t, 1.8, 2.95, 0.08) });
      if (guardA) shielded(s, ax, ag);
      if (guardH) shielded(s, hx, hg);
      if (moving) for (const [x, g] of [[mx, mg], [ax, ag], [hx, hg]] as const) speedLines(s, x - 4, g, t, 1, INK.white);
      cellsBar(s, ax, ag, t < heal + 0.25 ? 2 : 3, 3, { shield: guardA ? 1 : 0 });
      cellsBar(s, hx, hg, 4, 4, { shield: guardH ? 1 : 0 });
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.22), { n: 6, spread: 0.55, range: 46 });
      const [tx, ty] = gunTip(hx, hg, 'mg');
      stream(s, tx, ty, 126, 76, t, { from: 0, to: 0.6, every: 0.2, spread: 8, thick: true });
      stream(s, tx, ty, 134, 76, t, { from: 1.8, to: 2.95, every: 0.08, spread: 10, thick: true, seed: 7 });
      // 초록 기둥(치료)에 이어 흰 기둥(보호막), 그리고 둘째 대원에게 흰 기둥
      const home = perch(mx, mg);
      const [dx, dy] = path(t, [[heal - 0.45, home[0], home[1]], [heal, ax, ag - OVER], [heal + 0.5, ax, ag - OVER], [ward2, hx, hg - OVER], [ward2 + 0.35, hx, hg - OVER], [ward2 + 0.8, home[0], home[1]]]);
      drone(s, dx, dy, t);
      care(s, t, heal, dx, dy, ax, ag);
      ward(s, t, heal + 0.25, dx, dy, ax, ag);
      ward(s, t, ward2, dx, dy, hx, hg);
    },
  },
  {
    // 쌍둥이 드론: 드론이 두 대다. 초록 한 대가 다친 대원을 고치는 동안, 빨간 눈의 한 대는 무리 위에서 쉬지 않고 쏜다
    id: 'support_twin_drone',
    loop: 3.4,
    still: 1.48,
    draw(s, t) {
      const [mx, mg, ax, ag] = [28, 74, 70, 82];
      const heal = 1.3;
      const pack = [[116, 46], [126, 58], [110, 64], [134, 72], [144, 50], [150, 66]] as const;
      const hit = (i: number): number => 0.6 + i * 0.4;
      for (const [i, [x, y]] of pack.entries()) foe(s, x + 5 * hit(i), y, t, { i, speed: 5, hitAt: hit(i) + 0.1, push: [5, 2] });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', hitFlash: t < 0.1 });
      cellsBar(s, ax, ag, t < heal + 0.25 ? 1 : 2, 3);
      guardRing(s, ax, ag, ease(t, 0, 0.35), 'lost');
      const home = perch(mx, mg);
      const [dx, dy] = errand(t, home, [[heal, ax, ag]], 0.5);
      drone(s, dx, dy, t);
      care(s, t, heal, dx, dy, ax, ag);
      // 둘째 드론: 같은 때에 무리 위에서 싸운다
      const away = perch(mx, mg, 1);
      const [ex, ey] = path(t, [[0.1, away[0], away[1]], [0.55, 92, 30], [1.6, 100, 42], [2.6, 112, 36], [3.35, away[0], away[1]]]);
      const firing = droneFire(s, t, ex, ey, pack.map(([x, y], i) => [hit(i), x, y - 9] as const));
      drone(s, ex, ey, t, { kind: 'attack', firing, n: 1, shadow: ey + 34 });
    },
  },
  {
    // 재기: 안정화된 쓰러진 대원을 한 번에 2칸으로 일으켜 세운다
    id: 'support_rally',
    loop: 3.4,
    still: 1.62,
    draw(s, t) {
      const rise = 1.4;
      const [mx, mg, ax, ag] = [56, 70, 86, 62];
      const pack = [[132, 54], [140, 68], [150, 58], [158, 72]] as const;
      const hits = [1.0, 2.05, 2.08, 2.55];
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 7, hitAt: hits[i], push: [9, 0] });
      const up = t >= rise;
      const shots = [2.0, 2.5];
      if (up) s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', hitFlash: t < rise + 0.1, firing: shots.some((at) => within(t, at, at + 0.09)), act: shots.some((at) => within(t, at + 0.12, at + 0.3)) ? { kind: 'pump', k: 0.5 } : null });
      else {
        fallen(s, 'assault', ax, ag, t);
        // 안정화된 대원의 초록 점선 고리
        ringAt(s, INK.safe, ax, ag - 7, 14, 1, 3);
      }
      s.soldier('support', mx, mg, t, { act: within(t, 0.5, rise + 0.3) ? { kind: 'heal', k: ease(t, 0.5, rise + 0.3) } : null });
      s.soldier('heavy', 24, 82, t, { gun: 'hmg', firing: firingAt(t, 0.3, 1.2, 0.12), aimY: -0.3 });
      stream(s, 40, 72, 128, 46, t, { from: 0.3, to: 1.2, every: 0.12, spread: 8, thick: true });
      if (up) cellsBar(s, ax, ag, 2, 3);
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.25), { n: 7, spread: 0.7, range: 46 });
      flow(s, mx + 8, mg - 9, ax - 6, ag - 8, t, rise - 0.3, rise);
      riseUp(s, ax, ag, ease(t, rise, rise + 0.9));
    },
  },
  {
    // 과부하: 드론이 분대 둘레를 빙글빙글 돌며 사방으로 탄을 쏟아붓는다. 어느 쪽에서 오는 적이든 돌아가며 쓰러진다
    id: 'support_drone_overdrive',
    loop: 3.4,
    still: 1.6,
    draw(s, t) {
      const [cx, cy] = [76, 60];
      const [on, off] = [0.5, 3.0];
      const spin = 5.5;
      const angle = (tt: number): number => (tt - on) * spin;
      const at = (tt: number): readonly [number, number] => [cx + Math.cos(angle(tt)) * 26, cy - 14 + Math.sin(angle(tt)) * 15];
      // 도는 길
      if (within(t, on, off)) {
        s.globalAlpha = 0.5;
        for (let i = 0; i < 40; i++) if ((i + Math.floor(t * 20)) % 4 < 2) box(s, STIM, cx + Math.cos((i / 40) * TAU) * 26, cy - 14 + Math.sin((i / 40) * TAU) * 15, 2, 1);
        s.globalAlpha = 1;
      }
      // 사방에서 조여 오는 적: 드론의 총구가 그쪽을 지날 때 쓰러진다
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.35;
        const dieAt = on + 0.25 + ((((a - 0.25 * spin) % TAU) + TAU) % TAU) / spin + (i % 2) * (TAU / spin);
        const far = 60 + (dieAt - Math.min(t, dieAt)) * 9;
        const [px, py] = [cx + Math.cos(a) * far, cy + Math.sin(a) * far * 0.62];
        const dir = Math.cos(a) > 0 ? 4 : 0;
        if (t < dieAt) s.alien('chaser', px, py, { act: 'move', k: t * 1.9 + hash(i) * 3, dir });
        else if (t - dieAt < 0.45) s.alien('chaser', px + Math.cos(a) * 6 * easeOut((t - dieAt) / 0.3), py, { act: 'die', k: (t - dieAt) / 0.45, flash: t - dieAt < 0.08, dir });
      }
      s.soldier('heavy', 60, 56, t, { gun: 'hmg' });
      s.soldier('support', 84, 70, t, { gun: 'carbine' });
      const home = perch(84, 70);
      const [dx, dy] = t < on ? path(t, [[0.1, home[0], home[1]], [on, at(on)[0], at(on)[1]]]) : t < off ? at(t) : path(t, [[off, at(off)[0], at(off)[1]], [3.35, home[0], home[1]]]);
      // 쏟아붓는 탄: 도는 방향 바깥으로 짧은 줄이 줄줄이 나간다
      for (let n = Math.floor((t - on) / 0.05) - 5; n <= (t - on) / 0.05; n++) {
        const tt = on + n * 0.05;
        if (tt < on || tt > off) continue;
        const a = angle(tt) + (hash(n) - 0.5) * 0.3;
        const [ox, oy] = at(tt);
        tracer(s, ox, oy + 2, ox + Math.cos(a) * 52, oy + 2 + Math.sin(a) * 34, (t - tt) / 0.22, 'conventional', 8, n % 3 === 0);
      }
      drone(s, dx, dy, t, { kind: 'attack', firing: within(t, on, off) && beat(t, 0.1) < 0.5, flash: within(t, on, off) && beat(t, 0.3) < 0.15 });
    },
  },
  {
    // 생명선: 출혈 시간이 절반 더 길고(초록 눈금), 쓰러진 대원이 드론의 치료를 두 번 받으면 1칸으로 일어난다
    id: 'support_lifeline',
    loop: 3.8,
    still: 2.3,
    draw(s, t) {
      const [first, second, rise] = [1.0, 2.2, 2.4];
      const [mx, mg, hx, hg] = [44, 74, 88, 66];
      const up = t >= rise;
      const pack = [[136, 52], [144, 78], [152, 62], [160, 74]] as const;
      const hits = [0.75, 1.75, 3.1, 3.4];
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 5, hitAt: hits[i], push: [8, 0] });
      if (up) s.soldier('heavy', hx, hg, t, { gun: 'hmg', hitFlash: t < rise + 0.1, firing: firingAt(t, 2.9, 3.6, 0.1) });
      else fallen(s, 'heavy', hx, hg, t);
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      s.soldier('sniper', 18, 86, t, { gun: 'sniperRifle', firing: within(t, 0.7, 0.78) || within(t, 1.7, 1.78), aimY: -0.2 });
      beam(s, 36, 78, 132, 46, ease(t, 0.7, 1.0));
      beam(s, 36, 78, 135, 70, ease(t, 1.7, 2.0));
      const home = perch(mx, mg);
      const [dx, dy] = path(t, [[first - 0.45, home[0], home[1]], [first, hx - 14, hg - 26], [rise + 0.3, hx - 14, hg - 26], [rise + 0.8, home[0], home[1]]]);
      if (up) {
        cellsBar(s, hx, hg, 1, 4);
        const [tx, ty] = gunTip(hx, hg, 'mg');
        stream(s, tx, ty, 138, 60, t, { from: 2.9, to: 3.6, spread: 14, thick: true });
      } else {
        bleedBar(s, hx + 4, hg - 32, lerp(0.85, 0.4, t / rise));
        pip(s, hx, hg - 22, t >= first + 0.2);
        pip(s, hx + 9, hg - 22, t >= second);
        sparks(s, hx, hg - 22, ease(t, first + 0.2, first + 0.6), INK.safe, 6, 7);
        sparks(s, hx + 9, hg - 22, ease(t, second, second + 0.4), INK.safe, 6, 7);
      }
      drone(s, dx, dy, t);
      for (const at of [first, second - 0.2]) {
        careBeam(s, dx, dy, hx - 4, hg - 6, ease(t, at, at + 0.45));
        shockRing(s, INK.safe, hx, hg - 8, 14, ease(t, at + 0.1, at + 0.5));
      }
      riseUp(s, hx, hg, ease(t, rise, rise + 0.9));
    },
  },
  {
    // 드론 편대: 세 대가 쐐기꼴로 날아가 큰 적 하나에 한꺼번에 내리꽂힌다. 세 번의 폭발이 한 자리에 겹친다
    id: 'support_drone_wing',
    loop: 3.4,
    still: 1.62,
    draw(s, t) {
      const [mx, mg] = [26, 74];
      const [cx, cy] = [118, 68];
      const [dive, boom] = [1.15, 1.45];
      if (t > boom) scorch(s, cx, cy, 24, 0.5 * (1 - ease(t, 2.6, 3.2)));
      for (const [i, [px, py]] of ([[-16, -8], [14, -10], [-12, 12], [16, 10]] as const).entries()) foe(s, cx + px + 4 * boom, cy + 4 + py, t, { i, speed: 4, hitAt: boom + 0.05 + i * 0.03, push: [px * 0.5, py * 0.4] });
      const big = foe(s, cx + 3 * boom, cy + 6, t, { look: 'brute', i: 5, speed: 3, hitAt: boom + 0.12, push: [6, 0] });
      s.soldier('sniper', 50, 54, t, { gun: 'sniperRifle' });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      if (within(t, 0.4, boom)) targetMark(s, big.x, big.ground - 14, 18 - ease(t, 0.4, dive) * 5, t, INK.risk);
      // 쐐기꼴 셋: 가운데가 앞서고 양옆이 뒤따른다. 내리꽂힐 때는 세 쪽에서 한 점으로 모인다
      for (const [n, [ox, oy]] of ([[0, 0], [-12, -8], [-12, 8]] as const).entries()) {
        const home = perch(mx, mg, n);
        const top: readonly [number, number] = [96 + ox + (n ? 0 : 6), 16 + oy + (n === 2 ? 4 : 0)];
        const lag = n * 0.05;
        const q = ((t - dive - lag) / (boom - dive)) ** 2;
        const hitAt = boom + lag;
        const end: readonly [number, number] = [cx + (n === 1 ? -6 : n === 2 ? 6 : 0), cy - 8 + (n ? 4 : 0)];
        const [dx, dy] = t < dive + lag ? path(t, [[0.15, home[0], home[1]], [dive, top[0], top[1]]]) : t < hitAt ? [lerp(top[0], end[0], q), lerp(top[1], end[1], q)] : path(t, [[hitAt + 0.15, end[0], end[1] - 4], [hitAt + 0.6, cx - 12 + ox, 22 + oy], [3.3, home[0], home[1]]]);
        if (within(t, dive + lag, hitAt)) diveTrail(s, top[0], top[1], dx, dy);
        blastAt(s, end[0] + (n === 1 ? -8 : n === 2 ? 8 : 0), end[1] + 4, 22, ease(t, hitAt, hitAt + 0.8));
        if (t < hitAt || t > hitAt + 0.15) drone(s, dx, dy, t, { kind: 'attack', n, flash: within(t, hitAt + 0.15, hitAt + 0.3) });
      }
      shockRing(s, INK.fire, cx, cy - 2, 40, ease(t, boom, boom + 0.55));
      shockRing(s, INK.white, cx, cy - 2, 30, ease(t, boom + 0.1, boom + 0.6));
    },
  },
];

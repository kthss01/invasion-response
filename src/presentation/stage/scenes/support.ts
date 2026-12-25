// 의무병 능력의 장면 (classes.ts 의 support_*, 칸 규칙의 이름과 효과는 cellText.ts). 이름과 수치는 [잠정]이다.
// 회복은 초록 줄기와 십자, 차오르는 체력 칸으로 읽힌다. 보호막은 흰 육각, 강화는 머리 위의 작은 화살표다.
// 한 명(의무 장비) · 두 명(야전 처치) · 모두(일제 처치)와, 한 번에 일으킴(재기) · 두 번 받아 일어남(생명선)을 서로 다르게 그린다.
import {
  INK,
  beam,
  beat,
  box,
  cellsBar,
  ease,
  easeOut,
  firingAt,
  foe,
  guardRing,
  gunTip,
  healCross,
  hexFlash,
  killMark,
  lerp,
  line,
  link,
  lob,
  pellets,
  polyRing,
  ringAt,
  shockRing,
  smooth,
  sparks,
  speedLines,
  stream,
  targetMark,
  tracer,
  within,
  type SceneArt,
  type Stage,
} from '../stage';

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

/** 장전 막대 (머리 위). k 0→1 */
function reloadBar(s: Stage, x: number, ground: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const [x0, y] = [Math.round(x) - 8, Math.round(ground) - 31];
  box(s, INK.dark, x0 - 1, y - 1, 18, 5);
  box(s, '#3a2a14', x0, y, 16, 3);
  box(s, STIM, x0, y, Math.round(16 * k), 3);
}

/** 탄창 한 개 (던져 주는 것) */
function magazine(s: Stage, x: number, y: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 3, cy - 4, 6, 9);
  box(s, INK.steel, cx - 2, cy - 3, 4, 7);
  box(s, STIM, cx - 2, cy - 3, 4, 2);
  box(s, INK.white, cx - 2, cy - 1, 1, 4);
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

export const SUPPORT_SCENES: readonly SceneArt[] = [
  {
    // 의무 장비: 다친 대원 한 명에게 초록 줄기가 닿아 1칸이 찬다
    id: 'support_medic_kit',
    loop: 3,
    still: 1.42,
    draw(s, t) {
      const [hurt, heal] = [0.4, 1.3];
      const [mx, mg, ax, ag] = [40, 70, 80, 60];
      const shots = [0.62, 2.0, 2.45];
      shockRing(s, INK.safe, mx, mg - 6, 48, ease(t, heal - 0.35, heal + 0.25));
      const firing = shots.some((at) => within(t, at, at + 0.09));
      s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', firing, hitFlash: within(t, hurt, hurt + 0.1), act: within(t, hurt, hurt + 0.2) ? { kind: 'hit', k: ease(t, hurt, hurt + 0.2) } : null });
      // 덤벼든 한 마리가 대원의 칸을 깎는다
      if (t < hurt + 0.15) s.alien('chaser', 106 - Math.min(t, 0.25) * 36, 62, { act: t < 0.2 ? 'move' : t < hurt ? 'wind' : 'strike', k: t < 0.2 ? t * 6 : ease(t, 0.2, hurt) });
      else foe(s, 97, 62, t, { i: 0, speed: 0, hitAt: shots[0] + 0.04, push: [10, 0] });
      foe(s, 150, 54, t, { i: 1, speed: 14, hitAt: shots[1] + 0.05, push: [8, -2] });
      foe(s, 158, 68, t, { i: 2, speed: 14, hitAt: shots[2] + 0.05, push: [8, 2] });
      s.soldier('support', mx, mg, t, { act: within(t, heal - 0.45, heal + 0.4) ? { kind: 'heal', k: ease(t, heal - 0.45, heal + 0.4) } : null });
      cellsBar(s, mx, mg, 3, 3);
      cellsBar(s, ax, ag, t < hurt || t >= heal ? 3 : 2, 3, { lost: ease(t, hurt, hurt + 0.5) });
      guardRing(s, ax, ag, ease(t, hurt, hurt + 0.35), 'lost');
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.25), { n: 6, spread: 0.6, range: 44 });
      flow(s, mx + 8, mg - 9, ax - 3, ag - 12, t, heal - 0.3, heal);
      shockRing(s, INK.safe, ax, ag - 8, 14, ease(t, heal, heal + 0.45));
      healCross(s, ax, ag - 28, ease(t, heal, heal + 1), 4);
    },
  },
  {
    // 야전 지휘: 의무병 둘레 안의 대원은 빠르고 곧게 쏜다. 둘레 밖의 대원(아래)과 견준다
    id: 'support_field_command',
    loop: 3,
    still: 1.0,
    draw(s, t) {
      const [mx, mg] = [58, 54];
      aura(s, mx, mg - 6, 28, t);
      const top = [[124, 48], [132, 58], [142, 50], [150, 60], [158, 52], [166, 62]] as const;
      for (const [i, [x, y]] of top.entries()) foe(s, x, y, t, { i, speed: 7, hitAt: 0.35 + i * 0.45, push: [7, 0] });
      const low = [[118, 80], [130, 86], [140, 79]] as const;
      for (const [i, [x, y]] of low.entries()) foe(s, x, y, t, { i: i + 6, speed: 7, hitAt: 0.9 + i, push: [6, 0] });
      s.soldier('support', mx, mg, t, { firing: firingAt(t, 0.1, 2.9, 0.4) });
      s.soldier('heavy', 78, 62, t, { gun: 'hmg', firing: firingAt(t, 0, 2.95, 0.09), spin: 1 });
      s.soldier('heavy', 20, 84, t, { gun: 'hmg', firing: firingAt(t, 0, 2.95, 0.24), n: 1 });
      const [rx, ry] = gunTip(mx, mg);
      stream(s, rx, ry, 130, 50, t, { from: 0.1, to: 2.9, every: 0.4, spread: 6 });
      const [ix, iy] = gunTip(78, 62, 'mg');
      stream(s, ix, iy, 134, 52, t, { from: 0, to: 2.95, every: 0.09, spread: 7, thick: true });
      const [ox, oy] = gunTip(20, 84, 'mg');
      stream(s, ox, oy, 124, 77, t, { from: 0, to: 2.95, every: 0.24, spread: 22, thick: true, seed: 3 });
      boost(s, 78, 62, t, INK.safe);
    },
  },
  {
    // 야전 처치: 의무 장비가 두 명을 한꺼번에 치료한다. 줄기가 둘로 갈라진다
    id: 'support_field_care',
    loop: 3,
    still: 1.42,
    draw(s, t) {
      const heal = 1.3;
      const [mx, mg] = [42, 68];
      const [ax, ag, hx, hg] = [84, 52, 80, 82];
      // 끝에서 다시 맞아 처음으로 이어진다
      const again = 2.65;
      const low = t < heal || t >= again;
      shockRing(s, INK.safe, mx, mg - 6, 52, ease(t, heal - 0.35, heal + 0.25));
      const spit = [[142, 50], [144, 80]] as const;
      for (const [x, y] of spit) s.alien('spitter', x, y, { act: within(t, 2.1, 2.35) ? 'wind' : within(t, 2.35, 2.5) ? 'strike' : within(t, 1.7, 1.9) ? 'hurt' : 'move', k: within(t, 2.1, 2.35) ? ease(t, 2.1, 2.35) : 0, flash: within(t, 1.7, 1.78) });
      const shots = [1.65, 2.2];
      s.soldier('assault', ax, ag, t, { gun: 'autoShotgun', firing: shots.some((at) => within(t, at, at + 0.09)), hitFlash: within(t, again, again + 0.1) });
      s.soldier('support', mx, mg, t, { act: within(t, heal - 0.45, heal + 0.4) ? { kind: 'heal', k: ease(t, heal - 0.45, heal + 0.4) } : null });
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', firing: firingAt(t, 1.5, 2.3, 0.1), hitFlash: within(t, again, again + 0.1) });
      cellsBar(s, ax, ag, low ? 1 : 2, 3, { lost: ease(t, again, again + 0.5) });
      cellsBar(s, hx, hg, low ? 2 : 3, 4, { lost: ease(t, again, again + 0.5) });
      for (const [x, g] of [[ax, ag], [hx, hg]] as const) guardRing(s, x, g, ease(t, again, again + 0.35), 'lost');
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.25), { n: 6, spread: 0.5, range: 44 });
      const [tx, ty] = gunTip(hx, hg, 'mg');
      stream(s, tx, ty, 140, 72, t, { from: 1.5, to: 2.3, spread: 6, thick: true });
      // 적의 탄 두 발
      const fly = ease(t, 2.4, again);
      if (fly > 0 && fly < 1) {
        s.shot('plasma', lerp(134, ax + 6, fly), lerp(42, ag - 10, fly), Math.PI, t);
        s.shot('plasma', lerp(136, hx + 6, fly), lerp(72, hg - 10, fly), Math.PI, t);
      }
      flow(s, mx + 8, mg - 9, ax - 4, ag - 10, t, heal - 0.3, heal);
      flow(s, mx + 8, mg - 9, hx - 5, hg - 12, t, heal - 0.3, heal);
      for (const [x, g] of [[ax, ag], [hx, hg]] as const) {
        shockRing(s, INK.safe, x, g - 8, 14, ease(t, heal, heal + 0.45));
        healCross(s, x, g - 28, ease(t, heal, heal + 1), 4);
      }
    },
  },
  {
    // 방호 자극제: 호박색 파동이 퍼져 둘레의 대원이 빨리 쏘고, 한 명에게 보호막이 걸려 한 번을 막는다
    id: 'support_combat_stim',
    loop: 3.2,
    still: 1.3,
    draw(s, t) {
      const [stim, block] = [0.9, 2.72];
      const [mx, mg, hx, hg, ax, ag] = [30, 70, 58, 50, 84, 84];
      const on = within(t, stim + 0.1, 3.05);
      const guarded = within(t, stim + 0.15, block);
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
      s.soldier('support', mx, mg, t, { act: within(t, stim - 0.15, stim + 0.4) ? { kind: 'throw', k: 0.7 } : null });
      const firing = shots.some((at) => within(t, at, at + 0.08));
      s.soldier('assault', ax, ag, t, { gun: 'autoShotgun', firing });
      if (guarded) shielded(s, ax, ag);
      cellsBar(s, ax, ag, 3, 3, { shield: guarded ? 1 : 0 });
      const [tx, ty] = gunTip(hx, hg, 'mg');
      stream(s, tx, ty, 132, 46, t, { from: 0, to: stim, every: 0.22, spread: 10, thick: true });
      stream(s, tx, ty, 132, 46, t, { from: stim + 0.2, to: 2.95, every: 0.08, spread: 10, thick: true, seed: 2 });
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.22), { n: 6, spread: 0.55, range: 44 });
      flow(s, mx + 6, mg - 18, ax - 4, ag - 14, t, stim, stim + 0.15, INK.shield);
      shieldOn(s, ax, ag, ease(t, stim + 0.15, stim + 0.6));
      guardRing(s, ax, ag, ease(t, block, block + 0.4), 'block');
      hexFlash(s, ax + 6, ag - 10, 12, ease(t, block, block + 0.35));
      if (on) for (const [x, g] of [[mx, mg], [hx, hg], [ax, ag]] as const) boost(s, x, g, t, STIM);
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
    // 표적 공유: 의무병이 맞힌 적에 표식이 붙고, 분대의 탄이 그 적에 몰려 더 크게 박힌다
    id: 'support_target_share',
    loop: 3,
    still: 1.3,
    draw(s, t) {
      const [tag, dead] = [0.5, 2.15];
      const [mx, mg] = [34, 56];
      const at = foe(s, 128, 62, t, { look: 'brute', i: 0, speed: 5, hitAt: dead, push: [6, 0] });
      const [bx, by] = [at.x, at.ground - 13];
      for (const [i, [x, y]] of ([[148, 44], [152, 80], [160, 60]] as const).entries()) foe(s, x, y, t, { i: i + 1, speed: 5 });
      const marked = within(t, tag, dead);
      s.soldier('support', mx, mg, t, { firing: within(t, 0.3, 0.38) || firingAt(t, 0.9, dead, 0.35) });
      s.soldier('heavy', 56, 80, t, { gun: 'hmg', firing: firingAt(t, tag + 0.25, dead, 0.1), spin: marked ? 1 : 0, aimY: -0.3 });
      s.soldier('sniper', 18, 84, t, { gun: 'sniperRifle', firing: within(t, 1.2, 1.28) || within(t, 1.9, 1.98), aimY: -0.25 });
      const [rx, ry] = gunTip(mx, mg);
      tracer(s, rx, ry, bx, by, ease(t, 0.3, tag), 'conventional', 9);
      stream(s, rx, ry, bx, by, t, { from: 0.9, to: dead, every: 0.35, spread: 4 });
      stream(s, 72, 69, bx, by + 2, t, { from: tag + 0.25, to: dead, every: 0.1, spread: 6, thick: true });
      for (const shot of [1.2, 1.9]) beam(s, 36, 73, bx, by, ease(t, shot, shot + 0.3));
      shockRing(s, INK.target, bx, by, 18, ease(t, tag, tag + 0.4));
      if (marked) {
        targetMark(s, bx, by, 13, t);
        sparks(s, bx - 7, by + 1, beat(t, 0.2, tag), INK.fireCore, 7, 9);
        if (t > tag + 0.3) upArrow(s, bx, by - 24 - Math.round(beat(t, 0.5) * 3), INK.target);
      }
      killMark(s, bx, by - 10, ease(t, dead, dead + 0.7));
    },
  },
  {
    // 빠른 처치: 의무 장비가 더 자주 돈다. 위는 없을 때, 아래는 있을 때 (같은 시간에 세 번과 두 번)
    id: 'support_quick_care',
    loop: 4,
    still: 3.72,
    draw(s, t) {
      for (let x = 4; x < 156; x += 6) box(s, '#3a3d4c', x, 47, 3, 1);
      const row = (ground: number, every: number, quick: boolean): void => {
        const n = Math.floor(t / every);
        const k = beat(t, every);
        const [mx, px] = [36, 100];
        s.soldier('support', mx, ground, t, { act: (n > 0 && k < 0.25) || k > 0.85 ? { kind: 'heal', k } : null, n: quick ? 0 : 1 });
        s.soldier('heavy', px, ground, t, { gun: 'hmg', n: quick ? 0 : 1 });
        cellsBar(s, px, ground, Math.min(4, 1 + n), 4);
        dial(s, 68, ground - 12, 7, k, quick ? INK.safe : '#7d9a86');
        if (quick) speedLines(s, 68 + 16, ground + 2, t, 1, INK.safe, 2);
        for (let j = 1; j <= n; j++) {
          flow(s, 76, ground - 12, px - 8, ground - 12, t, j * every, j * every + 0.12);
          shockRing(s, INK.safe, px, ground - 8, 13, ease(t, j * every + 0.1, j * every + 0.5));
          healCross(s, px, ground - 27, ease(t, j * every + 0.1, j * every + 0.9), 3);
        }
      };
      row(42, 1.6, false);
      row(84, 1.2, true);
    },
  },
  {
    // 탄약 분배: 곁의 대원에게 탄창을 던져 주어 장전이 빨리 끝난다. 먼 대원(아래)은 늦게 끝난다
    id: 'support_ammo_share',
    loop: 3.2,
    still: 1.62,
    draw(s, t) {
      const [dry, near, far] = [0.6, 1.5, 1.9];
      const [mx, mg, nx, ng, fx, fg] = [46, 66, 82, 52, 18, 84];
      const top = [[124, 44], [132, 54], [140, 46], [148, 56], [156, 48], [164, 54]] as const;
      const topHit = [0.3, 1.65, 1.95, 2.25, 2.55, 2.85];
      for (const [i, [x, y]] of top.entries()) foe(s, x, y, t, { i, speed: 7, hitAt: topHit[i], push: [7, 0] });
      const low = [[116, 78], [128, 86], [136, 78], [146, 84]] as const;
      const lowHit = [0.4, 2.1, 2.5, 2.9];
      for (const [i, [x, y]] of low.entries()) foe(s, x, y, t, { i: i + 6, speed: 7, hitAt: lowHit[i], push: [6, 0] });
      const loadN = ease(t, dry, near);
      const loadF = ease(t, dry, far);
      s.soldier('heavy', nx, ng, t, { gun: 'hmg', firing: firingAt(t, 0, dry, 0.1) || firingAt(t, near, 3.05, 0.1), reload: within(t, dry, near) ? loadN : null, magazine: 40 });
      s.soldier('support', mx, mg, t, { act: within(t, dry, dry + 0.45) ? { kind: 'throw', k: ease(t, dry, dry + 0.3) } : null });
      s.soldier('heavy', fx, fg, t, { gun: 'hmg', firing: firingAt(t, 0, dry, 0.1) || firingAt(t, far, 3.05, 0.1), reload: within(t, dry, far) ? loadF : null, magazine: 40, n: 1 });
      const [ax, ay] = gunTip(nx, ng, 'mg');
      const [bx, by] = gunTip(fx, fg, 'mg');
      for (const [from, to] of [[0, dry], [near, 3.05]] as const) stream(s, ax, ay, 134, 44, t, { from, to, spread: 10, thick: true });
      for (const [from, to] of [[0, dry], [far, 3.05]] as const) stream(s, bx, by, 124, 76, t, { from, to, spread: 10, thick: true, seed: 4 });
      // 나눠 주는 사이를 잇는 호박색 줄 (먼 대원에게는 닿지 않는다)
      if (within(t, dry + 0.5, far)) link(s, STIM, mx + 6, mg - 14, nx - 8, ng - 12, t);
      const k = ease(t, dry + 0.15, dry + 0.5);
      if (k > 0 && k < 1) magazine(s, ...lob(mx - 2, mg - 24, nx - 2, ng - 16, k, 12));
      sparks(s, nx - 2, ng - 16, ease(t, dry + 0.5, dry + 0.8), STIM, 6, 8);
      reloadBar(s, nx, ng, loadN);
      reloadBar(s, fx, fg, loadF);
      shockRing(s, STIM, nx, ng - 8, 13, ease(t, near, near + 0.35));
      if (within(t, dry + 0.5, near)) boost(s, nx, ng - 6, t, STIM);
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
    // 사기 진작: 두 박자다. 대원이 1칸만 남으면 그 대원에게만 보호막이 걸리고 분대의 탄이 굵어진다(작은 파동).
    // 그 보호막이 한 번을 막아 주고, 끝내 쓰러지면 남은 대원 모두에게 보호막이 걸린다(큰 파동)
    id: 'support_morale',
    loop: 4,
    still: 2.52,
    draw(s, t) {
      /** 큰 적이 치는 세 번: 1칸으로 깎고, 보호막에 막히고, 쓰러뜨린다 */
      const [low, block, fall] = [0.4, 1.25, 1.95];
      const [first, call] = [low + 0.15, fall + 0.2];
      const [mx, mg, ax, ag] = [38, 62, 82, 56];
      const rest = [[mx, mg], [16, 84], [60, 84]] as const;
      const roused = within(t, first + 0.15, 3.85);
      const on = within(t, call + 0.15, 3.85);
      const lone = within(t, first + 0.05, block);
      shockRing(s, INK.white, mx, mg - 6, 46, ease(t, first, first + 0.45));
      shockRing(s, INK.white, mx, mg - 6, 66, ease(t, call, call + 0.6));
      if (t >= fall) fallen(s, 'assault', ax, ag, t);
      else s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun', hitFlash: within(t, low, low + 0.1) || t > fall - 0.08, firing: within(t, 0.12, 0.2) || within(t, 1.5, 1.58) });
      const dead = 3;
      const blow = [low, block, fall].find((h) => within(t, h - 0.28, h + 0.2));
      if (t >= dead) foe(s, 106, 58, t, { look: 'brute', i: 0, speed: 0, hitAt: dead, push: [8, 0] });
      else if (blow === undefined) s.alien('brute', 118 - Math.min(t, 0.12) * 100, 58, { act: 'move', k: t < 0.12 ? t * 5 : 0 });
      else s.alien('brute', t < blow ? 106 : 103, 58, t < blow ? { act: 'wind', k: ease(t, blow - 0.28, blow) } : { act: 'strike', k: ease(t, blow, blow + 0.2) });
      const pack = [[138, 46], [146, 72], [152, 58], [160, 80]] as const;
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i: i + 1, speed: 5, hitAt: 3.1 + i * 0.17, push: [8, 0] });
      s.soldier('support', mx, mg, t, { act: within(t, first - 0.1, first + 0.35) || within(t, call - 0.1, call + 0.45) ? { kind: 'throw', k: 0.7 } : null, firing: firingAt(t, 2.7, 3.75, 0.3) });
      s.soldier('sniper', 16, 84, t, { gun: 'sniperRifle', firing: within(t, 2.6, 2.68) || within(t, 3.3, 3.38), aimY: -0.2 });
      s.soldier('heavy', 60, 84, t, { gun: 'hmg', firing: firingAt(t, 0, first, 0.25) || firingAt(t, first + 0.2, 3.75, 0.09), spin: roused ? 1 : 0, aimY: -0.3 });
      if (lone) shielded(s, ax, ag);
      if (on) for (const [x, g] of rest) shielded(s, x, g);
      if (t < fall) cellsBar(s, ax, ag, t < low ? 2 : 1, 3, { shield: lone ? 1 : 0, lost: ease(t, low, low + 0.45) });
      guardRing(s, ax, ag, ease(t, low, low + 0.35), 'lost');
      guardRing(s, ax, ag, ease(t, fall, fall + 0.4), 'lost');
      for (const [x, g] of rest) cellsBar(s, x, g, 2, 3, { shield: on ? 1 : 0 });
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      pellets(s, gx, gy, 0, ease(t, 0.12, 0.34), { n: 6, spread: 0.6, range: 30 });
      pellets(s, gx, gy, 0, ease(t, 1.5, 1.72), { n: 6, spread: 0.6, range: 30, thick: true });
      // 진작 전에는 가는 탄, 뒤에는 굵은 탄
      stream(s, 76, 73, 108, 50, t, { from: 0, to: first, every: 0.25, spread: 6 });
      const aim = t < dead ? ([108, 48] as const) : ([140, 62] as const);
      stream(s, 76, 73, aim[0], aim[1], t, { from: first + 0.2, to: 3.75, every: 0.09, spread: t < dead ? 8 : 30, thick: true, seed: 5 });
      const [rx, ry] = gunTip(mx, mg);
      stream(s, rx, ry, aim[0], aim[1] - 2, t, { from: 2.7, to: 3.75, every: 0.3, spread: 10, thick: true, seed: 6 });
      beam(s, 34, 75, 106, 48, ease(t, 2.6, 2.9));
      beam(s, 34, 75, 136, 68, ease(t, 3.3, 3.6));
      // 1칸 남은 대원에게만 걸린 보호막이 다음 일격을 막아 낸다
      shieldOn(s, ax, ag, ease(t, first + 0.05, first + 0.5));
      hexFlash(s, ax + 6, ag - 10, 15, ease(t, block, block + 0.45));
      guardRing(s, ax, ag, ease(t, block, block + 0.4), 'block');
      sparks(s, ax + 12, ag - 11, ease(t, block, block + 0.4), INK.white, 10, 12);
      for (const [i, [x, g]] of rest.entries()) shieldOn(s, x, g, ease(t, call + 0.15 + i * 0.05, call + 0.6 + i * 0.05));
      if (roused) {
        for (const [x, g] of rest) boost(s, x, g, t, INK.target);
        if (t < fall) boost(s, ax, ag, t, INK.target);
      }
    },
  },
  {
    // 일제 처치: 모두가 위태로울 때 큰 초록 파동이 분대 전체를 한꺼번에 1칸씩 회복한다
    id: 'support_shelter',
    loop: 3,
    still: 1.32,
    draw(s, t) {
      const heal = 1.1;
      const [mx, mg] = [62, 70];
      const squad = [['sniper', 22, 58, 3], ['heavy', 32, 84, 4], ['assault', 98, 60, 3]] as const;
      const healed = t >= heal;
      // 한꺼번에 퍼지는 초록 바닥과 겹고리
      const wave = ease(t, heal, heal + 0.7);
      if (wave > 0 && wave < 1) {
        s.globalAlpha = 0.16 * (1 - wave);
        s.disc(INK.safe, mx, mg - 8, 20 + easeOut(wave) * 56);
        s.globalAlpha = 1;
      }
      shockRing(s, INK.safe, mx, mg - 8, 78, wave);
      shockRing(s, INK.safe, mx, mg - 8, 54, ease(t, heal + 0.12, heal + 0.8));
      const pack = [[130, 50], [138, 68], [146, 56], [152, 78], [160, 62]] as const;
      const hits = [1.7, 1.95, 2.2, 2.5, 2.8];
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 8, hitAt: hits[i], push: [9, 0] });
      // 끝에서 날아온 탄이 처음의 중화기병을 맞힌다 (되풀이가 이어진다)
      const fly = (t >= 2.7 ? t - 2.7 : t + 0.3) / 0.5;
      const struck = within(t, 0.2, heal);
      const shots = [1.68, 2.18, 2.78];
      s.soldier('sniper', 22, 58, t, { gun: 'sniperRifle', firing: within(t, 1.93, 2.01) });
      s.soldier('assault', 98, 60, t, { gun: 'autoShotgun', firing: shots.some((at) => within(t, at, at + 0.08)) });
      s.soldier('support', mx, mg, t, { act: within(t, heal - 0.4, heal + 0.45) ? { kind: 'heal', k: ease(t, heal - 0.4, heal + 0.45) } : null });
      s.soldier('heavy', 32, 84, t, { gun: 'hmg', firing: firingAt(t, 2.3, 2.6, 0.1), hitFlash: within(t, 0.2, 0.3) });
      cellsBar(s, mx, mg, healed ? 2 : 1, 3);
      for (const [classId, x, g, max] of squad) cellsBar(s, x, g, healed || (classId === 'heavy' && !struck) ? 2 : 1, max, { lost: classId === 'heavy' ? ease(t, 0.2, 0.7) : 0 });
      guardRing(s, 32, 84, ease(t, 0.2, 0.55), 'lost');
      if (fly > 0 && fly < 1) s.shot('plasma', lerp(166, 40, fly), lerp(60, 74, fly), Math.PI, t);
      const [gx, gy] = gunTip(98, 60, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.22), { n: 6, spread: 0.6, range: 44 });
      beam(s, 41, 51, 126, 60, ease(t, 1.93, 2.23));
      stream(s, 49, 77, 132, 74, t, { from: 2.3, to: 2.6, spread: 6, thick: true });
      for (const [x, g] of [[mx, mg], [22, 58], [32, 84], [98, 60]] as const) healCross(s, x, g - 28, ease(t, heal + 0.08, heal + 1.1), 5);
    },
  },
  {
    // 이중 방호: 치료받은 대원에게 보호막까지 걸리고(두 명에게), 그 뒤 분대가 빠르게 밀고 나간다
    id: 'support_combat_care',
    loop: 3.2,
    still: 1.42,
    draw(s, t) {
      const [heal, ward] = [0.85, 1.15];
      const adv = smooth(ease(t, 1.5, 2.7)) * 22;
      const moving = within(t, 1.5, 2.7);
      const [mx, mg, ax, ag, hx, hg] = [26 + adv, 70, 58 + adv, 56, 52 + adv, 84];
      const top = [[118, 50], [128, 60], [138, 50], [148, 60], [158, 52]] as const;
      const shots = [0.3, 1.75, 2.05, 2.35, 2.65];
      for (const [i, [x, y]] of top.entries()) foe(s, x, y, t, { i, speed: 4, hitAt: shots[i] + 0.05, push: [10, 0] });
      const low = [[122, 82], [136, 78], [148, 86], [158, 80]] as const;
      const lowHit = [0.7, 1.9, 2.3, 2.7];
      for (const [i, [x, y]] of low.entries()) foe(s, x, y, t, { i: i + 5, speed: 4, hitAt: lowHit[i], push: [8, 0] });
      const guarded = t >= ward;
      s.soldier('assault', ax, ag, t, { gun: 'autoShotgun', moving, firing: shots.some((at) => within(t, at, at + 0.08)) });
      s.soldier('support', mx, mg, t, { moving, act: within(t, heal - 0.4, ward + 0.25) ? { kind: 'heal', k: ease(t, heal - 0.4, ward + 0.25) } : null });
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', moving, firing: firingAt(t, 0, 0.8, 0.2) || firingAt(t, 1.6, 2.95, 0.08) });
      if (guarded) for (const [x, g] of [[ax, ag], [hx, hg]] as const) shielded(s, x, g);
      if (moving) for (const [x, g] of [[mx, mg], [ax, ag], [hx, hg]] as const) speedLines(s, x - 4, g, t, 1, INK.white);
      cellsBar(s, ax, ag, t < heal ? 2 : 3, 3, { shield: guarded ? 1 : 0 });
      cellsBar(s, hx, hg, 4, 4, { shield: guarded ? 1 : 0 });
      const [gx, gy] = gunTip(ax, ag, 'shotgun');
      for (const at of shots) pellets(s, gx, gy, 0, ease(t, at, at + 0.22), { n: 6, spread: 0.55, range: 46 });
      const [tx, ty] = gunTip(hx, hg, 'mg');
      stream(s, tx, ty, 126, 76, t, { from: 0, to: 0.8, every: 0.2, spread: 8, thick: true });
      stream(s, tx, ty, 134, 76, t, { from: 1.6, to: 2.95, every: 0.08, spread: 10, thick: true, seed: 7 });
      // 초록 줄기(치료)에 이어 흰 줄기 둘(보호막)
      flow(s, mx + 8, mg - 9, ax - 4, ag - 10, t, heal - 0.25, heal);
      shockRing(s, INK.safe, ax, ag - 8, 14, ease(t, heal, heal + 0.4));
      healCross(s, ax, ag - 30, ease(t, heal, heal + 0.9), 4);
      flow(s, mx + 8, mg - 11, ax - 6, ag - 14, t, ward - 0.15, ward, INK.shield);
      flow(s, mx + 8, mg - 7, hx - 8, hg - 12, t, ward - 0.15, ward, INK.shield);
      for (const [x, g] of [[ax, ag], [hx, hg]] as const) shieldOn(s, x, g, ease(t, ward, ward + 0.5));
    },
  },
  {
    // 생명선: 출혈 시간이 절반 더 길고(초록 눈금), 쓰러진 대원이 의무 장비를 두 번 받으면 1칸으로 일어난다
    id: 'support_lifeline',
    loop: 3.8,
    still: 2.3,
    draw(s, t) {
      const [first, second, rise] = [1.0, 2.2, 2.4];
      const [mx, mg, hx, hg] = [48, 72, 88, 66];
      const up = t >= rise;
      const pack = [[136, 52], [144, 78], [152, 62], [160, 74]] as const;
      const hits = [0.75, 1.75, 3.1, 3.4];
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 5, hitAt: hits[i], push: [8, 0] });
      if (up) s.soldier('heavy', hx, hg, t, { gun: 'hmg', hitFlash: t < rise + 0.1, firing: firingAt(t, 2.9, 3.6, 0.1) });
      else fallen(s, 'heavy', hx, hg, t);
      const healing = within(t, first - 0.35, first + 0.3) || within(t, second - 0.35, rise + 0.3);
      s.soldier('support', mx, mg, t, { act: healing ? { kind: 'heal', k: 0.5 } : null });
      s.soldier('sniper', 18, 84, t, { gun: 'sniperRifle', firing: within(t, 0.7, 0.78) || within(t, 1.7, 1.78), aimY: -0.2 });
      beam(s, 36, 76, 132, 46, ease(t, 0.7, 1.0));
      beam(s, 36, 76, 135, 70, ease(t, 1.7, 2.0));
      if (up) {
        cellsBar(s, hx, hg, 1, 4);
        const [tx, ty] = gunTip(hx, hg, 'mg');
        stream(s, tx, ty, 138, 60, t, { from: 2.9, to: 3.6, spread: 14, thick: true });
      } else {
        // 의무병과 쓰러진 대원을 잇는 초록 줄
        link(s, INK.safe, mx + 8, mg - 9, hx - 8, hg - 8, t);
        bleedBar(s, hx + 2, hg - 30, lerp(0.85, 0.4, t / rise));
        pip(s, hx - 3, hg - 21, t >= first);
        pip(s, hx + 6, hg - 21, t >= second);
        sparks(s, hx - 3, hg - 21, ease(t, first, first + 0.4), INK.safe, 6, 7);
        sparks(s, hx + 6, hg - 21, ease(t, second, second + 0.4), INK.safe, 6, 7);
      }
      for (const at of [first, second]) {
        shockRing(s, INK.safe, hx, hg - 8, 14, ease(t, at, at + 0.4));
        if (at === first) healCross(s, hx, hg - 12, ease(t, at, at + 0.7), 3);
      }
      riseUp(s, hx, hg, ease(t, rise, rise + 0.9));
    },
  },
];

// 소형 장비 장면 가운데 막고 버티고 회복하는 장비 (gear.ts 가 GEAR_SCENES 에 이어 붙인다). 이름과 수치는 [잠정]이다.
// 늘 듣는 장비(조끼·내피·갑판)는 위아래 두 줄로 견준다: 위는 장비가 없는 대원, 아래는 장비를 한 대원. 같은 공격을 받고 아래만 버틴다.
// 비슷한 장비의 차이: 내피는 날아오는 산성 침과 총탄, 갑판은 붙은 적의 주먹. 방탄 방패는 군청·회색에 흰 띠, 갑주 방패는 더 넓고 외계 껍질 색.
// 정신 차폐 장치는 든 대원만, 정신 방호구는 둘레의 동료까지 감싼다.
import type { ClassId, GunId } from '../../../squad/contract';
import { INK, beat, box, cellsBar, ease, easeOut, firingAt, foe, guardRing, gunTip, hash, healCross, hexFlash, inOrder, lerp, lob, pellets, polyRing, puff, pushArrow, shockRing, smooth, sparks, stream, stunStars, tracer, within, type SceneArt, type Stage } from '../stage';
import { ACID, STIM, TAU, TEAL, acidShot, assault, dizzy, fallen, firingIn, heavy, iconPop, sniper, stand, support, syringe, timerBar, volley, waves, type Icon, type Member, type Shots } from './gearKit';
import { dial, shieldOn, shielded } from './support';

// ─── 물건 그림 ─────────────────────────────────────────────────────

/** 방탄 방패의 군청·회색, 갑주 방패의 보랏빛 갈색·뼈색 */
const RIOT = { body: '#2c4372', edge: '#8793a3', band: INK.white };
const SHELL = { body: '#5c3a55', edge: '#8a5f7a', bone: '#e8dcc0' };

type SlabKind = 'riot' | 'carapace';

/** 들고 선 방패. (x, ground) 는 방패 앞면의 발밑. 갑주 방패는 더 넓고 높으며 가운데가 불룩하다 */
function slab(s: Stage, x: number, ground: number, kind: SlabKind, flash = false): void {
  const [cx, g] = [Math.round(x), Math.round(ground)];
  if (kind === 'riot') {
    box(s, INK.dark, cx - 3, g - 21, 7, 22);
    box(s, flash ? INK.white : RIOT.body, cx - 2, g - 20, 5, 20);
    box(s, flash ? INK.white : RIOT.edge, cx + 2, g - 20, 1, 20);
    box(s, RIOT.edge, cx - 2, g - 20, 5, 1);
    box(s, RIOT.band, cx - 2, g - 13, 5, 2);
    box(s, INK.allyLight, cx - 1, g - 18, 3, 2);
    return;
  }
  for (let j = 0; j < 30; j++) {
    const bulge = Math.round(Math.sin((j / 29) * Math.PI) * 3);
    box(s, INK.dark, cx - 4, g - 31 + j, 7 + bulge, 1);
  }
  for (let j = 1; j < 29; j++) {
    const bulge = Math.round(Math.sin((j / 29) * Math.PI) * 3);
    box(s, flash ? INK.white : SHELL.body, cx - 3, g - 31 + j, 5 + bulge, 1);
    box(s, flash ? INK.white : SHELL.edge, cx + 1 + bulge, g - 31 + j, 1, 1);
    // 껍질 마디마다 뼈색 줄
    if (j % 6 === 3) box(s, SHELL.bone, cx - 3, g - 31 + j, 4 + bulge, 1);
  }
  box(s, SHELL.bone, cx - 3, g - 30, 3, 1);
  box(s, SHELL.bone, cx - 3, g - 3, 3, 1);
}

/** 땅에 세운 장갑판: 발이 달린 높은 판. k 0→1 로 가운데에서 위아래로 펼쳐진다. (x, y0~y1) 이 막는 폭 */
function plate(s: Stage, x: number, y0: number, y1: number, k: number, flash = false): void {
  if (k <= 0) return;
  const mid = (y0 + y1) / 2;
  const [a, b] = [Math.round(lerp(mid, y0, k)), Math.round(lerp(mid, y1, k))];
  box(s, INK.dark, x - 1, a - 1, 9, b - a + 2);
  box(s, flash ? INK.white : '#55616e', x, a, 7, b - a);
  box(s, flash ? INK.white : INK.steel, x, a, 2, b - a);
  box(s, INK.ally, x + 3, a, 1, b - a);
  for (let y = a + 8; y < b - 2; y += 10) box(s, INK.dark, x, y, 7, 1);
  if (k >= 1) {
    // 받침 발과 노란 모서리
    for (const y of [a + 3, b - 5]) {
      box(s, INK.dark, x - 4, y, 4, 3);
      box(s, INK.target, x - 3, y + 1, 3, 1);
    }
  }
}

/** 몸에 걸친 것: 방탄 조끼 (군청 판과 흰 어깨끈) */
function vest(s: Stage, x: number, g: number): void {
  box(s, INK.dark, x - 5, g - 17, 10, 9);
  box(s, '#3f66a0', x - 4, g - 16, 8, 7);
  box(s, INK.allyLight, x - 4, g - 16, 2, 2);
  box(s, INK.allyLight, x + 2, g - 16, 2, 2);
  box(s, INK.ally, x - 4, g - 12, 8, 1);
}
/** 독 저항 내피: 몸을 두른 청록 안감 */
function liner(s: Stage, x: number, g: number): void {
  box(s, TEAL, x - 5, g - 17, 10, 1);
  box(s, TEAL, x - 5, g - 9, 10, 1);
  box(s, TEAL, x - 5, g - 17, 1, 9);
  box(s, TEAL, x + 4, g - 17, 1, 9);
  box(s, '#c8fff2', x - 5, g - 17, 2, 1);
}
/** 충격 흡수 갑판: 가슴 앞의 두꺼운 강철판과 못 */
function chestPlate(s: Stage, x: number, g: number): void {
  box(s, INK.dark, x - 1, g - 18, 8, 11);
  box(s, INK.steel, x, g - 17, 6, 9);
  box(s, '#c9d2da', x, g - 17, 6, 2);
  box(s, INK.dark, x + 1, g - 13, 1, 1);
  box(s, INK.dark, x + 4, g - 13, 1, 1);
  box(s, '#55616e', x, g - 10, 6, 2);
}

const vestIcon: Icon = (s, x, y) => vest(s, x, y + 12);
const linerIcon: Icon = (s, x, y) => {
  box(s, INK.dark, x - 6, y - 5, 12, 11);
  liner(s, x, y + 13);
};
const plateIcon: Icon = (s, x, y) => chestPlate(s, x - 3, y + 13);

// ─── 두 줄 견주기 ──────────────────────────────────────────────────

const LANE = [40, 84] as const;

interface Duel {
  x: number;
  cls: ClassId;
  gun: GunId;
  /** 칸 수 [없는 대원, 한 대원] */
  max: readonly [number, number];
  /** 맞는 시각들 */
  hits: readonly number[];
  /** 장비가 받아 낸 타격의 번호 (칸이 닳지 않는다) */
  saved: readonly number[];
  wear: (s: Stage, x: number, g: number) => void;
  icon: Icon;
  /** 아래 대원이 쏘는 순간인가 */
  firing?: boolean;
}

/** 가운데 점선과 두 대원, 체력 칸. 남은 칸 [위, 아래] 를 돌려준다 */
function duel(s: Stage, t: number, o: Duel): [number, number] {
  for (let x = 2; x < 160; x += 5) box(s, '#2c2e3c', x, 48, 3, 1);
  const left: [number, number] = [0, 0];
  for (const lane of [0, 1] as const) {
    const g = LANE[lane];
    const me: Member = { cls: o.cls, x: o.x, g, gun: o.gun, kind: 'rifle' };
    const cost = o.hits.filter((at, i) => t >= at && !(lane === 1 && o.saved.includes(i)));
    const n = Math.max(0, o.max[lane] - cost.length);
    left[lane] = n;
    const last = o.hits.reduce((best, at, i) => (t >= at ? i : best), -1);
    const kept = lane === 1 && o.saved.includes(last);
    const at = last < 0 ? -9 : o.hits[last];
    if (n === 0) fallen(s, me, t, lane);
    else stand(s, me, t, { n: lane, hitFlash: !kept && within(t, at, at + 0.1), firing: lane === 1 && o.firing });
    if (lane === 1 && n > 0) o.wear(s, o.x, g);
    cellsBar(s, o.x, g, n, o.max[lane], { lost: kept ? 0 : ease(t, at, at + 0.5) });
    guardRing(s, o.x, g, ease(t, at, at + 0.35), kept ? 'block' : 'lost');
    if (kept) hexFlash(s, o.x + 5, g - 11, 10, ease(t, at, at + 0.35), INK.ally);
  }
  // 아래 대원이 이 장비를 했다: 처음에 그림이 솟고 하늘색 고리가 조인다
  iconPop(s, o.x, LANE[1], ease(t, 0, 0.75), o.icon);
  guardRing(s, o.x, LANE[1], ease(t, 0, 0.45), 'gain');
  return left;
}

// ─── 방패 두 가지 ──────────────────────────────────────────────────

interface GuardSetup {
  kind: SlabKind;
  bearer: Member;
  mates: readonly Member[];
  /** 멀리서 쏘는 적 */
  spit: readonly (readonly [number, number])[];
  /** 붙는 무리: 방패 앞에 닿았을 때의 자리 (방패 앞면에서 잰 x, 발밑 y) */
  pack: readonly (readonly [number, number, ('brute' | 'chaser')?])[];
  /** 밀쳐 내는 거리 */
  push: number;
  /** 탄이 방패에 닿는 높이의 폭 */
  cover: number;
}

/** 방패를 든 대원이 앞에 서서 탄을 막고, 붙은 무리를 밀쳐 내는 동안 뒤의 동료가 쏜다 */
function guardScene(s: Stage, t: number, c: GuardSetup, loop: number): void {
  const [step, press, bash] = [0.5, 1.3, 2.0];
  const b = c.bearer;
  const bx = lerp(b.x - 22, b.x, smooth(ease(t, 0, step)));
  const lunge = 6 * easeOut(ease(t, bash, bash + 0.12)) * (1 - ease(t, bash + 0.35, bash + 0.7));
  const face = bx + 12 + lunge;
  const front = b.x + 12;
  const volleys = [0.75, 1.2, 1.65, 2.5];
  const killAt = (i: number): number => bash + 0.35 + i * (0.9 / c.pack.length);
  const spitAt = (i: number): number => bash + 1.15 + i * 0.16;
  /** 탄이 방패에 닿는 자리 */
  const land = (v: number, i: number): [number, number] => [front + 3, b.g - 10 + (hash(v * 5 + i) - 0.5) * c.cover];
  const blocked = volleys.some((at) => within(t, at, at + 0.1)) || within(t, press + 0.25, press + 0.33) || within(t, press + 0.55, press + 0.63);
  const items: (readonly [number, () => void])[] = [];
  for (const m of c.mates) items.push([m.g, () => stand(s, m, t, { firing: firingAt(t, press, loop - 0.4, m.kind === 'mg' ? 0.1 : 0.22) })]);
  items.push([b.g, () => {
    s.soldier(b.cls, bx, b.g, t, { gun: b.gun, moving: t < step });
    slab(s, face, b.g + 1, c.kind, blocked);
  }]);
  waves(s, t, loop, (tt) => {
    for (const [i, [x, y]] of c.spit.entries()) {
      const v = volleys.find((at) => within(tt, at - 0.5, at - 0.3));
      if (tt < spitAt(i)) s.alien('spitter', x, y, v === undefined ? {} : { act: 'wind', k: ease(tt, v - 0.5, v - 0.3) });
      else if (tt < spitAt(i) + 0.45) s.alien('spitter', x + 5 * easeOut((tt - spitAt(i)) / 0.3), y, { act: 'die', k: (tt - spitAt(i)) / 0.45, flash: tt < spitAt(i) + 0.08 });
    }
  });
  for (const [i, [dx, y, look]] of c.pack.entries()) {
    items.push([y, () => waves(s, t, loop, (tt) => {
      const kind = look ?? 'chaser';
      const ax = front + dx;
      if (tt < press) s.alien(kind, ax + 40 * (press - tt), y, { act: 'move', k: tt * 4 + i * 0.3 });
      else if (tt < bash) {
        const cyc = beat(tt, 0.3, press + i * 0.04);
        s.alien(kind, ax, y, { act: cyc < 0.6 ? 'wind' : 'strike', k: cyc < 0.6 ? cyc / 0.6 : (cyc - 0.6) / 0.4 });
      } else {
        const px = ax + c.push * easeOut((tt - bash) / 0.35);
        if (tt < killAt(i)) {
          s.alien(kind, px, y, { act: 'hurt', k: 0, flash: tt < bash + 0.08 });
          stunStars(s, px, y - (kind === 'brute' ? 32 : 24), tt + i);
        } else if (tt < killAt(i) + 0.45) s.alien(kind, px + 5 * easeOut((tt - killAt(i)) / 0.3), y, { act: 'die', k: (tt - killAt(i)) / 0.45, flash: tt < killAt(i) + 0.08 });
      }
    })]);
  }
  inOrder(items);
  // 적의 탄: 방패의 폭 안에서 모두 꺼진다
  for (const [v, at] of volleys.entries()) {
    for (const [i, [x, y]] of c.spit.entries()) {
      if (at > spitAt(i)) continue;
      const [lx, ly] = land(v, i);
      const fly = ease(t, at - 0.3, at);
      if (fly > 0 && fly < 1) s.shot('plasma', lerp(x - 8, lx, fly), lerp(y - 9, ly, fly), Math.PI, t);
      sparks(s, lx, ly, ease(t, at, at + 0.3), INK.shield, 6, 7);
    }
  }
  if (within(t, press, bash)) sparks(s, front + 4, b.g - 10, beat(t, 0.3, press + 0.25), INK.shield, 5, 6);
  // 동료의 탄: 방패 너머의 무리로
  const [cx, cy] = [front + 12 + (t >= bash ? c.push : 0), b.g - 9];
  for (const [i, m] of c.mates.entries()) {
    const [tx, ty] = gunTip(m.x, m.g, m.kind);
    stream(s, tx, ty, cx, cy, t, { from: press, to: bash + 1.1, every: m.kind === 'mg' ? 0.1 : 0.22, spread: c.cover, thick: m.kind === 'mg', seed: i });
    for (const [j, [x, y]] of c.spit.entries()) if (j % c.mates.length === i) tracer(s, tx, ty, x, y - 9, ease(t, spitAt(j) - 0.12, spitAt(j)), 'conventional', 9, m.kind === 'mg');
  }
  // 밀치기: 흰 고리와 화살표
  shockRing(s, INK.white, front + 6, b.g - 9, c.push + 12, ease(t, bash, bash + 0.5));
  for (const dy of [-c.cover / 2, 0, c.cover / 2]) pushArrow(s, front + 10, b.g - 9 + dy, 1, 0, ease(t, bash, bash + 0.55));
}

// ─── 정신 차폐와 정신 방호구 ───────────────────────────────────────

/** 정신 파동 한 겹: (x, y) 에서 왼쪽으로 퍼지는 호. 막는 구역(bx, by, br) 안에는 그리지 않는다 */
function psiWave(s: Stage, x: number, y: number, r: number, k: number, bx: number, by: number, br: number): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = 1 - k * k;
  for (const [rr, color, dot] of [[r, INK.psi, 2], [r - 5, INK.psiLight, 1], [r - 11, INK.psi, 1]] as const) {
    if (rr < 4) continue;
    const n = Math.ceil(rr * 1.9);
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * 0.55 + (i / n) * Math.PI * 0.9;
      const [px, py] = [x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.9];
      if (Math.hypot(px - bx, py - by) < br) continue;
      if ((i + Math.round(rr)) % 4 === 3) continue;
      box(s, color, px, py, dot, dot);
    }
  }
  s.globalAlpha = 1;
}

/** guard 가 false 면 차폐 장치(든 대원만), true 면 방호구(둘레의 동료까지) */
function mindScene(s: Stage, t: number, guard: boolean): void {
  const [ex, eg] = [132, 62];
  const me = support(44, 62);
  const mates = [sniper(22, 46), heavy(22, 82)];
  const [bx, by, br] = guard ? [34, 54, 37] : [me.x, me.g - 13, 13];
  const wavesAt = [0.5, 1.6];
  const dead = guard ? 2.3 : 2.9;
  /** 파동이 분대에 닿는 시각 (첫 파동) */
  const reach = wavesAt[0] + 0.5;
  const dazed = !guard && within(t, reach, dead + 0.15);
  // 막는 구역의 바닥 고리
  s.globalAlpha = 0.5;
  polyRing(s, INK.ally, bx, by + (guard ? 8 : 12), br * (guard ? 1 : 0.7), 8, Math.PI / 8, 1);
  s.globalAlpha = 1;
  const wind = wavesAt.find((at) => within(t, at - 0.35, at + 0.25));
  if (t < dead) s.alien('controller', ex, eg, wind === undefined ? { act: 'move', k: t * 0.8 } : t < wind ? { act: 'wind', k: ease(t, wind - 0.35, wind) } : { act: 'strike', k: ease(t, wind, wind + 0.25) });
  else if (t < dead + 0.45) s.alien('controller', ex + 4, eg, { act: 'die', k: (t - dead) / 0.45, flash: t < dead + 0.08 });
  for (const at of wavesAt) if (at < dead) psiWave(s, ex - 4, eg - 16, 10 + 118 * ease(t, at, at + 0.9), ease(t, at, at + 0.9), bx, by, br);
  const every = (m: Member): number => (m.kind === 'mg' ? 0.1 : m.kind === 'sniper' ? 0.5 : 0.2);
  for (const [i, m] of [mates[0], me, mates[1]].entries()) {
    const mine = m === me;
    const firing = t < dead && !(dazed && !mine) && firingAt(t, 0.15, dead, every(m));
    if (dazed && !mine) s.soldier(m.cls, m.x + Math.round(Math.sin(t * 9 + i) * 1.5), m.g, t, { gun: m.gun, face: beat(t, 0.5, i * 0.2) < 0.5 ? 1 : -1, n: i });
    else stand(s, m, t, { firing, n: i });
    if (dazed && !mine) dizzy(s, m.x, m.g, t + i);
  }
  // 차폐 장치: 머리띠의 하늘색 불빛
  box(s, INK.dark, me.x - 4, me.g - 23, 8, 3);
  box(s, guard ? INK.white : INK.ally, me.x - 3, me.g - 22, 6, 1);
  for (const m of [mates[0], me, mates[1]]) {
    const stop = dazed && m !== me ? reach : dead;
    const [tx, ty] = gunTip(m.x, m.g, m.kind);
    stream(s, tx, ty, ex - 6, eg - 16, t, { from: 0.15, to: stop - 0.1, every: every(m), spread: 10, thick: m.kind === 'mg' });
  }
  sparks(s, ex - 8, eg - 16, beat(t, 0.2), INK.fire, t > 0.4 && t < dead ? 4 : 0, 6);
  // 막는 구역: 파동이 닿으면 번쩍인다
  s.globalAlpha = guard ? 0.75 : 0.9;
  polyRing(s, guard ? INK.allyLight : INK.ally, bx, by, br, guard ? 8 : 6, Math.PI / (guard ? 8 : 6), 1);
  s.globalAlpha = 1;
  for (const at of wavesAt) {
    if (at >= dead) continue;
    const hit = at + (guard ? 0.42 : 0.52);
    hexFlash(s, bx, by, br, ease(t, hit, hit + 0.45), INK.ally);
    sparks(s, bx + br * 0.9, by, ease(t, hit, hit + 0.4), INK.psiLight, 7, 9);
  }
}

// ─── 장면 ─────────────────────────────────────────────────────────

export const GUARD_SCENES: readonly SceneArt[] = [
  {
    // 방탄 조끼: 같은 탄을 세 번 맞는다. 위(세 칸)는 쓰러지고, 아래(조끼로 네 칸)는 한 칸이 남아 되쏘아 잡는다
    id: 'gear_vest',
    loop: 3.2,
    still: 2.0,
    draw(s, t) {
      const hits = [0.6, 1.2, 1.8];
      const [x, kill] = [38, 2.45];
      for (const g of LANE) {
        const v = hits.find((at) => within(t, at - 0.6, at - 0.3));
        if (g === LANE[0] || t < kill) s.alien('spitter', 132, g, v === undefined ? {} : { act: 'wind', k: ease(t, v - 0.6, v - 0.3) });
        else if (t < kill + 0.45) s.alien('spitter', 137, g, { act: 'die', k: (t - kill) / 0.45, flash: t < kill + 0.08 });
      }
      const shots: Shots = [[2.2, 128, LANE[1] - 9], [kill, 128, LANE[1] - 9]];
      const left = duel(s, t, { x, cls: 'support', gun: 'assaultRifle', max: [3, 4], hits, saved: [], wear: vest, icon: vestIcon, firing: firingIn(t, shots) });
      // 조끼가 더해 준 칸: 처음에 하늘색 테가 깜박인다
      if (t < 0.9 && beat(t, 0.3) < 0.6) {
        box(s, INK.ally, x + 2, LANE[1] + 1, 5, 1);
        box(s, INK.ally, x + 2, LANE[1] + 5, 5, 1);
        box(s, INK.ally, x + 6, LANE[1] + 1, 1, 5);
      }
      for (const g of LANE) {
        for (const at of hits) {
          const fly = ease(t, at - 0.3, at);
          if (fly > 0 && fly < 1) s.shot('plasma', lerp(124, x + 6, fly), g - 10, Math.PI, t);
          sparks(s, x + 5, g - 10, ease(t, at, at + 0.3), INK.risk, 5, 7);
        }
      }
      if (left[1] > 0) volley(s, support(x, LANE[1]), t, shots);
    },
  },
  {
    // 독 저항 내피: 날아오는 산성 침과 총탄을 다섯 번 맞는다. 위는 다섯 칸을 다 잃고, 아래는 덜 닳아 한 칸이 남는다
    id: 'gear_toxin_liner',
    loop: 3.4,
    still: 2.24,
    draw(s, t) {
      const hits = [0.5, 0.9, 1.3, 1.7, 2.1];
      const [x, kill] = [38, 2.75];
      for (const g of LANE) {
        const v = hits.find((at, i) => i % 2 === 0 && within(t, at - 0.55, at - 0.3));
        if (g === LANE[0] || t < kill) s.alien('spitter', 126, g, v === undefined ? {} : { act: 'wind', k: ease(t, v - 0.55, v - 0.3) });
        else if (t < kill + 0.45) s.alien('spitter', 131, g, { act: 'die', k: (t - kill) / 0.45, flash: t < kill + 0.08 });
      }
      const shots: Shots = [[2.5, 122, LANE[1] - 9], [kill, 122, LANE[1] - 9]];
      const left = duel(s, t, { x, cls: 'support', gun: 'assaultRifle', max: [5, 5], hits, saved: [4], wear: liner, icon: linerIcon, firing: firingIn(t, shots) });
      for (const [lane, g] of LANE.entries()) {
        for (const [i, at] of hits.entries()) {
          const fly = ease(t, at - 0.3, at);
          // 짝수는 산성 침(포물선), 홀수는 화면 밖에서 오는 붉은 총탄
          if (i % 2 === 0) {
            if (fly > 0 && fly < 1) acidShot(s, ...lob(118, g - 14, x + 6, g - 11, fly, 7), 2);
            sparks(s, x + 5, g - 11, ease(t, at, at + 0.35), ACID, lane ? 4 : 9, lane ? 5 : 10);
          } else {
            tracer(s, 158, g - 20, x + 6, g - 11, fly, 'laser', 10, true);
            sparks(s, x + 5, g - 11, ease(t, at, at + 0.3), INK.risk, lane ? 3 : 7, lane ? 5 : 9);
          }
          // 내피에 닿은 산은 김이 되어 흩어진다
          if (lane === 1) puff(s, x + 6, g - 14, 4, ease(t, at, at + 0.4), TEAL);
        }
      }
      if (left[1] > 0) volley(s, support(x, LANE[1]), t, shots);
    },
  },
  {
    // 충격 흡수 갑판: 붙은 적의 주먹을 다섯 번 맞는다. 위는 쓰러지고, 아래는 갑판이 받아 내 한 칸이 남아 쏘아 잡는다
    id: 'gear_impact_plate',
    loop: 3.4,
    still: 2.34,
    draw(s, t) {
      const hits = [0.6, 1.0, 1.4, 1.8, 2.2];
      const [x, kill] = [44, 2.65];
      for (const [lane, g] of LANE.entries()) {
        const next = hits.find((at) => within(t, at - 0.3, at + 0.1));
        // 갑판에 부딪힌 주먹은 튕겨 나간다
        const back = lane === 1 && next !== undefined && t >= next ? 3 : 0;
        const act = next === undefined ? ({ act: 'move', k: 0 } as const) : t < next - 0.06 ? ({ act: 'wind', k: ease(t, next - 0.3, next - 0.06) } as const) : ({ act: 'strike', k: ease(t, next - 0.06, next + 0.1) } as const);
        const come = 30 * (1 - ease(t, 0, 0.35));
        if (lane === 0 || t < kill) s.alien('chaser', x + 19 + back + come, g, t < 0.35 ? { act: 'move', k: t * 5 } : act);
        else if (t < kill + 0.45) s.alien('chaser', x + 19 + 9 * easeOut((t - kill) / 0.3), g, { act: 'die', k: (t - kill) / 0.45, flash: t < kill + 0.08 });
      }
      const left = duel(s, t, { x, cls: 'assault', gun: 'pumpShotgun', max: [5, 5], hits, saved: [4], wear: chestPlate, icon: plateIcon, firing: within(t, kill - 0.1, kill) });
      for (const [lane, g] of LANE.entries()) {
        for (const at of hits) {
          sparks(s, x + 8, g - 12, ease(t, at, at + 0.3), lane ? INK.white : INK.risk, lane ? 8 : 6, lane ? 9 : 7);
          if (lane === 1) hexFlash(s, x + 6, g - 12, 7, ease(t, at, at + 0.25), INK.steel);
        }
      }
      if (left[1] > 0) pellets(s, ...gunTip(x, LANE[1], 'shotgun'), 0, ease(t, kill - 0.1, kill + 0.15), { n: 6, spread: 0.5, range: 26 });
    },
  },
  {
    // 방탄 방패: 든 대원이 앞에 나서서 탄을 막고, 붙은 무리를 밀쳐 내는 동안 뒤의 동료가 쏜다
    id: 'gear_riot_shield',
    loop: 3.8,
    still: 2.1,
    draw(s, t) {
      guardScene(s, t, { kind: 'riot', bearer: assault(62, 64), mates: [support(24, 50), heavy(24, 80)], spit: [[146, 42], [148, 84]], pack: [[9, 56], [10, 70], [18, 62], [20, 78], [27, 52]], push: 24, cover: 14 }, 3.8);
    },
  },
  {
    // 갑주 방패: 방탄 방패보다 넓어 더 많은 탄과 큰 적까지 막고, 더 멀리 밀쳐 낸다
    id: 'gear_carapace_shield',
    loop: 3.8,
    still: 2.1,
    draw(s, t) {
      guardScene(s, t, { kind: 'carapace', bearer: heavy(60, 66), mates: [sniper(22, 46), support(12, 64), assault(24, 82)], spit: [[146, 36], [150, 62], [146, 86]], pack: [[9, 50], [10, 80], [22, 44], [24, 86], [30, 60], [34, 74], [14, 66, 'brute']], push: 42, cover: 26 }, 3.8);
    },
  },
  {
    // 전개 장갑판: 탄과 무리가 밀려온다 → 판을 세운다 → 적의 탄과 무리는 판에 막히고, 아군의 탄만 지나가 쓰러뜨린다
    id: 'gear_deploy_plate',
    loop: 3.6,
    still: 1.9,
    draw(s, t) {
      const [toss, up] = [0.45, 0.8];
      const [px, y0, y1] = [80, 34, 84];
      const squad = [support(28, 50), assault(42, 66), heavy(26, 82)];
      const spit = [[146, 44], [148, 80]] as const;
      const volleys = [0.4, 1.3, 2.0, 2.7];
      const pack = [[98, 46], [100, 60], [97, 74], [110, 52], [109, 68], [111, 82]] as const;
      const killAt = (i: number): number => 1.6 + i * 0.3;
      plate(s, px, y0, y1, ease(t, toss + 0.1, up), volleys.some((at) => within(t, at, at + 0.08)));
      waves(s, t, 3.6, (tt) => {
        for (const [x, y] of spit) {
          const v = volleys.find((at) => within(tt, at - 0.55, at - 0.3));
          s.alien('spitter', x, y, v === undefined ? {} : { act: 'wind', k: ease(tt, v - 0.55, v - 0.3) });
        }
        for (const [i, [x, y]] of pack.entries()) {
          const fx = Math.max(x, x + 34 * (1.2 - tt));
          if (tt < killAt(i)) s.alien('chaser', fx, y, { act: 'move', k: tt * 4 + i * 0.3 });
          else if (tt < killAt(i) + 0.45) s.alien('chaser', x + 6 * easeOut((tt - killAt(i)) / 0.3), y, { act: 'die', k: (tt - killAt(i)) / 0.45, flash: tt < killAt(i) + 0.08 });
        }
      });
      const shots = squad.map((_, m): Shots => pack.flatMap(([x, y], i) => (i % 3 === m ? [[killAt(i), x, y - 9] as const] : [])));
      for (const [i, m] of squad.entries()) stand(s, m, t, { firing: firingIn(t, shots[i]), hitFlash: i === 1 && within(t, 0.4, 0.5), act: i === 0 && within(t, toss - 0.15, toss + 0.25) ? { kind: 'throw', k: ease(t, toss - 0.15, toss + 0.25) } : null });
      cellsBar(s, squad[1].x, squad[1].g, t < 0.4 ? 3 : 2, 3, { lost: ease(t, 0.4, 0.9) });
      guardRing(s, squad[1].x, squad[1].g, ease(t, 0.4, 0.75), 'lost');
      for (const [i, m] of squad.entries()) volley(s, m, t, shots[i]);
      for (const [v, at] of volleys.entries()) {
        for (const [i, [x, y]] of spit.entries()) {
          const fly = ease(t, at - 0.3, at);
          const [lx, ly] = v === 0 ? [squad[1].x + 6, squad[1].g - 10] : [px + 9, y - 9 + (i ? -8 : 8) * (v % 2)];
          if (v === 0 && i === 1) continue;
          if (fly > 0 && fly < 1) s.shot('plasma', lerp(x - 8, lx, fly), lerp(y - 9, ly, fly), Math.PI, t);
          if (v > 0) sparks(s, lx, ly, ease(t, at, at + 0.3), INK.shield, 6, 7);
        }
      }
      const k = ease(t, toss - 0.05, toss + 0.12);
      if (k > 0 && k < 1) {
        const [bx, by] = lob(32, 30, px + 3, 58, k, 10);
        box(s, INK.dark, bx - 3, by - 3, 7, 7);
        box(s, INK.steel, bx - 2, by - 2, 5, 5);
      }
      shockRing(s, INK.ally, px + 3, 60, 26, ease(t, up - 0.1, up + 0.4));
      if (t >= up) timerBar(s, px + 3, y0 - 7, 22, 1 - (t - up) / 4.2, INK.ally);
    },
  },
  {
    // 전투 자극제: 한 칸 남은 채 둘러싸였다 → 주사 → 한동안 맞아도 닳지 않고, 그 사이 둘레를 쓸어 낸다
    id: 'gear_combat_stim',
    loop: 3.6,
    still: 1.6,
    draw(s, t) {
      const [on, off] = [0.6, 3.1];
      const me = assault(76, 64);
      const ring = [[100, 62], [94, 78], [58, 80], [52, 62], [60, 46], [96, 48]] as const;
      const killAt = (i: number): number => 1.1 + i * 0.36;
      const safe = within(t, on, off);
      /** 지금 쏘는 적의 번호 */
      const aim = ring.findIndex((_, i) => within(t, killAt(i) - 0.12, killAt(i) + 0.14));
      const face = aim >= 0 ? (ring[aim][0] < me.x ? -1 : 1) : t > killAt(1) + 0.2 && t < killAt(4) + 0.2 ? -1 : 1;
      const items: (readonly [number, () => void])[] = [];
      for (const [i, [x, y]] of ring.entries()) {
        items.push([y, () => waves(s, t, 3.6, (tt) => {
          const cyc = beat(tt, 0.5, i * 0.17);
          if (tt < killAt(i)) s.alien('chaser', x, y, { act: cyc < 0.6 ? 'wind' : 'strike', k: cyc < 0.6 ? cyc / 0.6 : (cyc - 0.6) / 0.4, dir: x < me.x ? 0 : 4 });
          else if (tt < killAt(i) + 0.45) s.alien('chaser', x + (x < me.x ? -8 : 8) * easeOut((tt - killAt(i)) / 0.3), y, { act: 'die', k: (tt - killAt(i)) / 0.45, flash: tt < killAt(i) + 0.08, dir: x < me.x ? 0 : 4 });
        })]);
      }
      items.push([me.g, () => stand(s, me, t, { face, firing: aim >= 0 && t < killAt(aim), hitFlash: within(t, 0.2, 0.3) })]);
      inOrder(items);
      cellsBar(s, me.x, me.g, t < 0.2 ? 2 : 1, 4, { lost: ease(t, 0.2, 0.7) });
      guardRing(s, me.x, me.g, ease(t, 0.2, 0.5), 'lost');
      if (safe) {
        // 닳지 않는 몸: 호박색 육각과 맞을 때마다 튀는 불티
        s.globalAlpha = t > off - 0.5 && beat(t, 0.16) < 0.5 ? 0.35 : 1;
        polyRing(s, INK.dark, me.x, me.g - 10, 15, 6, Math.PI / 6, 2);
        polyRing(s, STIM, me.x, me.g - 10, 14, 6, Math.PI / 6, 1);
        s.globalAlpha = 1;
        for (const [i, [x, y]] of ring.entries()) {
          if (t >= killAt(i)) continue;
          const cyc = beat(t, 0.5, i * 0.17);
          sparks(s, lerp(me.x, x, 0.55), lerp(me.g, y, 0.55) - 9, ease(cyc, 0.7, 1), STIM, 5, 6);
        }
        timerBar(s, me.x, me.g - 34, 22, 1 - (t - on) / (off - on), STIM);
      }
      for (const [i, [x, y]] of ring.entries()) {
        const [gx, gy] = gunTip(me.x, me.g, 'shotgun', x < me.x ? -1 : 1);
        pellets(s, gx, gy, Math.atan2(y - 9 - gy, x - gx), ease(t, killAt(i) - 0.1, killAt(i) + 0.14), { n: 5, spread: 0.5, range: Math.max(12, Math.hypot(x - gx, y - 9 - gy) + 4) });
      }
      shockRing(s, STIM, me.x, me.g - 8, 24, ease(t, on, on + 0.45));
      iconPop(s, me.x, me.g - 4, ease(t, on - 0.2, on + 0.5), syringe(STIM));
    },
  },
  {
    // 개인 보호막: 큰 적의 한 방이 떨어진다 → 보호막이 통째로 막고 깨진다 → 칸은 그대로, 되쏘아 잡는 사이 보호막이 다시 찬다
    id: 'gear_personal_shield',
    loop: 3.6,
    still: 1.42,
    draw(s, t) {
      const [hit, kill, back] = [1.35, 2.3, 3.25];
      const me = assault(54, 66);
      const up = t < hit || t >= back;
      const bx = lerp(118, 80, smooth(ease(t, 0, 0.85)));
      waves(s, t, 3.6, (tt) => {
        const x = lerp(118, 80, smooth(ease(tt, 0, 0.85)));
        if (tt < kill) s.alien('brute', x + (tt > hit ? 5 * easeOut((tt - hit) / 0.2) : 0), 68, tt < 0.85 ? { act: 'move', k: tt * 2.2 } : tt < hit - 0.08 ? { act: 'wind', k: ease(tt, 0.85, hit - 0.08) } : tt < hit + 0.2 ? { act: 'strike', k: ease(tt, hit - 0.08, hit + 0.2) } : { act: 'hurt', k: 0, flash: within(tt, 1.85, 1.93) });
        else if (tt < kill + 0.45) s.alien('brute', x + 5 + 8 * easeOut((tt - kill) / 0.3), 68, { act: 'die', k: (tt - kill) / 0.45, flash: tt < kill + 0.08 });
      });
      stand(s, me, t, { firing: within(t, 1.75, 1.85) || within(t, kill - 0.1, kill) });
      if (up) shielded(s, me.x, me.g);
      cellsBar(s, me.x, me.g, 3, 3, { shield: up ? 1 : 0 });
      if (t < hit && t > 0.85) {
        // 떨어지는 주먹을 알리는 빨간 표시
        const k = ease(t, 0.85, hit);
        polyRing(s, INK.risk, me.x + 10, me.g - 12, 16 - k * 8, 4, Math.PI / 4, 1);
      }
      // 막아 냈다: 큰 육각이 번쩍이고 조각으로 깨져 흩어진다
      hexFlash(s, me.x, me.g - 10, 18, ease(t, hit, hit + 0.5));
      guardRing(s, me.x, me.g, ease(t, hit, hit + 0.45), 'block');
      const sh = ease(t, hit + 0.05, hit + 0.7);
      if (sh > 0 && sh < 1) {
        s.globalAlpha = 1 - sh;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + 0.3;
          const d = 14 + sh * (12 + hash(i) * 12);
          box(s, i % 3 ? INK.shield : INK.ally, me.x + Math.cos(a) * d, me.g - 10 + Math.sin(a) * d * 0.8 + sh * sh * 8, 2 + (i % 2), 2);
        }
        s.globalAlpha = 1;
      }
      for (const at of [1.85, kill]) pellets(s, ...gunTip(me.x, me.g, 'shotgun'), 0, ease(t, at - 0.1, at + 0.14), { n: 7, spread: 0.6, range: 30 });
      sparks(s, bx - 6, 54, ease(t, 1.85, 2.1), INK.fire, 6, 8);
      // 다시 차는 시계 → 보호막이 돌아온다
      if (within(t, hit + 0.5, back)) dial(s, me.x, me.g - 36, 5, ease(t, hit + 0.5, back), INK.shield);
      shieldOn(s, me.x, me.g, ease(t, back, back + 0.34));
    },
  },
  {
    // 호흡 보호구: 다친 대원이 뒤로 물러나 맞지 않고 있으면, 시계가 찰 때마다 한 칸씩 돌아온다 (표시한 칸까지만)
    id: 'gear_rebreather',
    loop: 3.6,
    still: 1.45,
    draw(s, t) {
      const me = assault(34, 66);
      const line1 = [heavy(84, 50), support(86, 80)];
      const gains = [1.25, 2.5];
      const pack = [[136, 44], [142, 58], [134, 72], [148, 84], [152, 48], [156, 68]] as const;
      const killAt = (i: number): number => 0.5 + i * 0.5;
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y]] of pack.entries()) foe(s, x, y, tt, { i, speed: 7, hitAt: killAt(i), push: [6, 0] });
      });
      const shots = line1.map((_, m): Shots => pack.flatMap(([x, y], i) => (i % 2 === m ? [[killAt(i), x - 7 * killAt(i), y - 9] as const] : [])));
      for (const [i, m] of line1.entries()) stand(s, m, t, { firing: firingIn(t, shots[i]) });
      for (const [i, m] of line1.entries()) volley(s, m, t, shots[i]);
      stand(s, me, t, { healing: gains.some((at) => within(t, at, at + 0.3)) });
      // 얼굴의 청록 마스크와 내쉬는 김
      box(s, INK.dark, me.x + 1, me.g - 19, 5, 4);
      box(s, TEAL, me.x + 2, me.g - 18, 3, 2);
      puff(s, me.x + 8, me.g - 17, 3, beat(t, 0.9), '#c8fff2');
      const n = 1 + gains.filter((at) => t >= at).length;
      cellsBar(s, me.x, me.g, n, 5);
      // 여기까지만 찬다는 표시 (셋째 칸 위의 흰 꺾쇠)
      box(s, INK.white, me.x + 2, me.g + 7, 1, 2);
      box(s, INK.white, me.x - 7, me.g + 8, 10, 1);
      box(s, INK.white, me.x - 7, me.g + 7, 1, 2);
      // 맞지 않고 버틴 시간의 시계: 다 차면 한 칸
      const from = [0.1, ...gains.map((at) => at + 0.1)];
      const seg = from.findIndex((a, i) => t >= a && t < (gains[i] ?? 9));
      if (n < 3 && seg >= 0) dial(s, me.x, me.g - 34, 5, ease(t, from[seg], gains[seg]), TEAL);
      else if (n >= 3) dial(s, me.x, me.g - 34, 5, 0.999, '#3d5a55');
      for (const [i, at] of gains.entries()) {
        healCross(s, me.x - 4 + i * 3, me.g - 16, ease(t, at, at + 0.8), 4);
        shockRing(s, INK.safe, me.x, me.g - 6, 16, ease(t, at, at + 0.5));
      }
    },
  },
  {
    // 수리 드론: 대원이 맞아 칸이 닳는다 → 따라다니던 드론이 날아가 초록 빛을 쏜다 → 칸이 돌아온다
    id: 'gear_repair_drone',
    loop: 3.6,
    still: 2.0,
    draw(s, t) {
      const [fly, beamOn, heal, home] = [1.0, 1.5, 1.95, 2.4];
      const squad = [support(28, 48), assault(64, 64), heavy(26, 82)];
      const hurt = squad[1];
      const spit = [[142, 46, 1.6], [146, 80, 2.7]] as const;
      const hits = [0.45, 0.85];
      waves(s, t, 3.6, (tt) => {
        for (const [x, y, at] of spit) {
          const v = hits.find((h) => within(tt, h - 0.55, h - 0.3));
          if (tt < at) s.alien('spitter', x, y, v === undefined ? {} : { act: 'wind', k: ease(tt, v - 0.55, v - 0.3) });
          else if (tt < at + 0.45) s.alien('spitter', x + 5 * easeOut((tt - at) / 0.3), y, { act: 'die', k: (tt - at) / 0.45, flash: tt < at + 0.08 });
        }
      });
      const shots: Shots = spit.map(([x, y, at]) => [at, x, y - 9] as const);
      stand(s, squad[0], t, { firing: firingIn(t, [shots[0]]) });
      stand(s, hurt, t, { hitFlash: hits.some((at) => within(t, at, at + 0.1)), healing: within(t, beamOn, heal + 0.2) });
      stand(s, squad[2], t, { firing: firingIn(t, [shots[1]]) });
      volley(s, squad[0], t, [shots[0]]);
      volley(s, squad[2], t, [shots[1]]);
      const lost = hits.filter((at) => t >= at).length;
      const lastHit = hits.reduce((b, at) => (t >= at ? at : b), -9);
      cellsBar(s, hurt.x, hurt.g, 4 - lost + (t >= heal ? 1 : 0), 4, { lost: t < heal ? ease(t, lastHit, lastHit + 0.5) : 0 });
      guardRing(s, hurt.x, hurt.g, ease(t, lastHit, lastHit + 0.35), 'lost');
      for (const [i, at] of hits.entries()) {
        const k = ease(t, at - 0.3, at);
        if (k > 0 && k < 1) s.shot('plasma', lerp(spit[i][0] - 8, hurt.x + 6, k), lerp(spit[i][1] - 9, hurt.g - 10, k), Math.PI, t);
      }
      // 드론: 의무병 곁에 떠 있다가 다친 대원 위로 갔다가 돌아온다
      const go = smooth(ease(t, fly, beamOn)) * (1 - smooth(ease(t, home, home + 0.6)));
      const [dx, dy] = [lerp(40, hurt.x + 2, go), lerp(30, hurt.g - 38, go) + Math.round(Math.sin(t * 5) * 1.5)];
      s.globalAlpha = 0.3;
      s.disc(INK.dark, dx, lerp(52, hurt.g, go), 4);
      s.globalAlpha = 1;
      if (within(t, beamOn, home)) {
        // 초록 수리 빛
        for (let y = dy + 6; y < hurt.g - 20; y += 2) box(s, (y + Math.floor(t * 16)) % 4 < 2 ? INK.safe : INK.white, dx - 1 + ((y >> 1) % 2), y, 2, 1);
        shockRing(s, INK.safe, hurt.x, hurt.g - 6, 16, beat(t, 0.45, beamOn));
      }
      s.shot('drone', dx, dy, 0, t);
      healCross(s, hurt.x + 6, hurt.g - 22, ease(t, heal, heal + 0.8), 4);
      if (within(t, home + 0.5, 3.6)) dial(s, dx + 12, dy - 2, 3, ease(t, home + 0.5, 3.6) * 0.3, INK.safe);
    },
  },
  {
    // 정신 차폐 장치: 정신 파동이 덮친다 → 장치를 든 대원만 멀쩡하다 (동료는 흐려져 멈춘다) → 혼자 쏘아 조종체를 잡는다
    id: 'gear_mind_shield',
    loop: 3.6,
    still: 1.5,
    draw(s, t) {
      mindScene(s, t, false);
    },
  },
  {
    // 정신 방호구: 정신 파동이 덮친다 → 든 대원 둘레의 동료까지 감싼다 → 모두 멀쩡히 쏘아 더 빨리 잡는다
    id: 'gear_psi_guard',
    loop: 3.6,
    still: 1.5,
    draw(s, t) {
      mindScene(s, t, true);
    },
  },
];

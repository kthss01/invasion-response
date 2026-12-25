// 갈래 전문화의 장면 (content/lineMastery.ts 의 LINE_MASTERY). id 는 mastery_<병과>_<갈래 번호>. 이름과 수치는 [잠정]이다.
// 한 갈래의 능력을 다섯 개 모두 골랐을 때(2단계)의 덤이 주인공이다. 스킬 트리에서 갈래 끝에 놓여 "여기까지 가면 이렇게 된다"를 보인다.
// 여덟 장이 한 묶음으로 보이게, 주인공 머리 위에 같은 모양의 칭호 표식(병과 색 별과 양 날개)을 단다.
// 같은 병과의 능력 장면과 가르는 것: 돌파 = 돌입 끝에 둘레를 터뜨림, 생존 = 출발선을 넘으며 보호막, 폭파 = 큰 폭발이 금세 또,
// 제압 = 탄통 하나로 끝까지 쏨, 저격 = 정예 둘을 잇달아, 엄호 = 넓은 경직 고리와 잦은 엄호, 구명 = 넓은 둘레와 잦은 치료, 지원 = 출발선에서 둘에게 보호막.
import { MASTERY_FX } from '../../../content/lineMastery';
import { CLASS_COLORS } from '../../../content/visuals';
import type { CombatClassId } from '../../../content/classes';
import {
  INK,
  beam,
  beat,
  blastAt,
  box,
  cellsBar,
  crack,
  ease,
  easeOut,
  foe,
  guardRing,
  gunTip,
  hash,
  healCross,
  hexFlash,
  inOrder,
  lerp,
  puff,
  pushArrow,
  ringAt,
  scorch,
  shockRing,
  smooth,
  sparks,
  speedLines,
  stunStars,
  targetMark,
  tracer,
  within,
  type SceneArt,
  type Stage,
} from '../stage';
import { dust, fall, gunner, homeMark, swing, volley } from './assault';
import { launching, rocket } from './heavy';
import { aimAt, glint, halted, heavyBeam } from './sniper';
import { aura, dial, flow, shieldOn, shielded } from './support';

const ACCENT = (id: CombatClassId): string => CLASS_COLORS[id].accent;
/** 전의 범위·반경 (회색 점선) */
const OLD = '#7d8090';
const BRASS = '#ffd27a';

// ─── 이 묶음의 도우미 ─────────────────────────────────────────────

const STAR = ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];

/** 칭호 표식: 머리 위의 병과 색 별과 양 날개. 가끔 희게 반짝인다 */
function title(s: Stage, classId: CombatClassId, x: number, ground: number, t: number): void {
  const [x0, y0] = [Math.round(x) - 3, Math.round(ground) - 34];
  const lit = beat(t, 1.6, 0.2) < 0.08;
  for (const [pad, color] of [[1, INK.dark], [0, lit ? INK.white : ACCENT(classId)]] as const) {
    for (const [j, row] of STAR.entries()) for (let i = 0; i < 7; i++) if (row[i] === '#') box(s, color, x0 + i - pad, y0 + j - pad, 1 + pad * 2, 1 + pad * 2);
    for (const side of [-1, 1]) box(s, color, x0 + 3 + side * 7 - 1 - pad, y0 + 3 - pad, 3 + pad * 2, 1 + pad * 2);
  }
  box(s, INK.white, x0 + 3, y0, 1, 2);
  box(s, INK.white, x0 + 1, y0 + 2, 2, 1);
}

/** 칭호 표식 옆의 작은 시계: 다시 쓸 수 있을 때까지. 다 차면 흰 테가 깜박인다 */
function recharge(s: Stage, classId: CombatClassId, x: number, ground: number, k: number, t: number): void {
  const [cx, cy] = [Math.round(x) + 15, Math.round(ground) - 31];
  dial(s, cx, cy, 4, Math.min(k, 0.999), ACCENT(classId));
  if (k >= 1 && beat(t, 0.24) < 0.5) ringAt(s, INK.white, cx, cy, 6, 1, 1);
}

/** 작전의 출발선: 바닥의 흰 점선과 오른쪽으로 흐르는 꺾쇠 */
function startLine(s: Stage, x: number, t: number): void {
  s.globalAlpha = 0.5;
  for (let y = 38; y < 90; y += 4) box(s, INK.white, x, y, 1, 2);
  s.globalAlpha = 1;
  for (const [n, y] of [44, 66, 86].entries()) {
    const k = beat(t, 0.8, n * 0.2);
    s.globalAlpha = 0.75 * (1 - k);
    const px = Math.round(x + 3 + k * 7);
    for (let i = 0; i < 3; i++) {
      box(s, INK.white, px + i, y - 3 + i, 1, 1);
      box(s, INK.white, px + i, y + 3 - i, 1, 1);
    }
    s.globalAlpha = 1;
  }
}

/** 되풀이의 끝 0.45초: 쓰러졌던 적이 t = 0 의 자리로 옅게 걸어 들어온다 (이음매가 튀지 않게). (x, ground) 는 t = 0 의 자리 */
function again(s: Stage, look: 'chaser' | 'runner' | 'brute' | 'trooper', x: number, ground: number, t: number, loop: number, o: { speed?: number; elite?: boolean; i?: number } = {}): void {
  const k = ease(t, loop - 0.45, loop);
  if (k <= 0) return;
  s.globalAlpha = k;
  s.alien(look, x + (o.speed ?? 6) * (loop - t), ground, { act: 'move', k: t * 1.8 + hash(o.i ?? 0) * 3, elite: o.elite });
  s.globalAlpha = 1;
}

// ─── 돌파 전문 ───
const BREACH = { loop: 3.2, burst: 1.45, near: 21, push: 25, speed: 13, wake: 2.75 };
/** 돌입한 자리를 둘러싸는 적의 방향(라디안) */
const BREACH_RING = [-0.55, 0.5, 1.35, 2.3, 3.5, -1.5] as const;

// ─── 폭파 전문 ───
const BLAST = { loop: 3.4, fires: [0.3, 1.85], hits: [0.72, 2.27], r: 37, old: 29 } as const;
const BLAST_SPOTS = [[126, 50, 5], [112, 62, 30]] as const;
/** 폭발 가운데에서 본 적의 자리. 뒤의 셋은 전의 반경 밖이다 */
const BLAST_PACK = [[-10, -6], [4, -9], [-3, 3], [13, 2], [-31, 5], [25, -15], [19, 23]] as const;

// ─── 제압 전문 ───
const GUN = { loop: 3, every: 0.075, period: 0.5, first: 0.3, speed: 30, cells: 6 };
const GUN_LANES = [-6, 5, -1, 8, -4, 2] as const;
/** j 번째로 쓰러지는 적 (여섯마다 같은 줄이라 되풀이가 이어진다) */
function gunFoe(j: number): { hitAt: number; x: number; ground: number; m: number } {
  const m = ((j % 6) + 6) % 6;
  return { hitAt: GUN.first + j * GUN.period, x: 102 + ((m * 7) % 17), ground: 64 + GUN_LANES[m], m };
}

export const MASTERY_SCENES: readonly SceneArt[] = [
  {
    // 돌파 전문: 돌입이 끝나는 순간 둘러싼 적을 큰 충격 고리로 밀어낸다. 절반은 그 자리에서 쓰러진다
    id: 'mastery_assault_0',
    loop: BREACH.loop,
    still: 1.62,
    draw(s, t) {
      const [home, front, g] = [26, 68, 62];
      const { loop, burst } = BREACH;
      const x = lerp(home, front, smooth(ease(t, 0.2, 0.5)) - smooth(ease(t, 2.0, 2.45)));
      const shots = [0.62, 0.95];
      const since = t - burst;
      const drawn: [number, () => void][] = [];
      const over: (() => void)[] = [];
      // 총구 앞의 넷은 산탄에 쓰러진다
      for (const [i, [px, py]] of ([[98, 57], [104, 67], [110, 53], [115, 63]] as const).entries()) {
        drawn.push([py, () => {
          foe(s, px, py, t, { i, speed: 5, hitAt: shots[i >> 1] + 0.06 + (i & 1) * 0.05, push: [9, (py - 60) * 0.3] });
          again(s, 'chaser', px, py, t, loop, { speed: 5, i });
        }]);
      }
      // 둘러싸며 조여 오는 여섯: 충격에 밀려나고, 하나 건너 하나는 쓰러진다
      for (const [i, a] of BREACH_RING.entries()) {
        const [ux, uy] = [Math.cos(a), Math.sin(a) * 0.7];
        const dies = i % 2 === 1;
        const r = since < 0 ? BREACH.near + -since * BREACH.speed : BREACH.near + BREACH.push * easeOut(since / 0.3) - Math.max(0, t - BREACH.wake) * BREACH.speed;
        const [px, py] = [front + ux * r, g + uy * r];
        const dir = ux > 0 ? 4 : 0;
        drawn.push([py, () => {
          if (since < 0) s.alien('chaser', px, py, { act: 'move', k: t * 1.9 + hash(i) * 3, dir });
          else if (dies) {
            if (since < 0.45) s.alien('chaser', px, py, { act: 'die', k: since / 0.45, flash: since < 0.08, dir });
            const k = ease(t, loop - 0.45, loop);
            if (k > 0) {
              const far = BREACH.near + (burst + loop - t) * BREACH.speed;
              s.globalAlpha = k;
              s.alien('chaser', front + ux * far, g + uy * far, { act: 'move', k: t * 1.9 + hash(i) * 3, dir });
              s.globalAlpha = 1;
            }
          } else s.alien('chaser', px, py, since < 0.25 ? { act: 'hurt', k: 0, flash: since < 0.08, dir } : { act: 'move', k: t < BREACH.wake ? 0 : t * 1.9 + hash(i) * 3, dir });
        }]);
        over.push(() => {
          pushArrow(s, front + ux * 30, g - 8 + uy * 30, ux, uy, ease(t, burst + 0.02, burst + 0.55), INK.white);
          if (!dies && within(t, burst + 0.25, BREACH.wake)) stunStars(s, px, py - 24, t);
        });
      }
      // 터진 자리의 금과 그을음
      if (since > 0) {
        s.globalAlpha = 1 - ease(t, 2.5, 3.1);
        scorch(s, front, g - 2, 16, 0.4 * (1 - ease(t, 2.5, 3.1)));
        s.globalAlpha = 1 - ease(t, 2.5, 3.1);
        crack(s, front, g - 1, 26, since / 0.15, 3);
        s.globalAlpha = 1;
      }
      // 곧 터질 둘레
      if (within(t, 0.5, burst)) {
        s.globalAlpha = 0.25 + 0.35 * ease(t, 1.0, burst);
        ringAt(s, ACCENT('assault'), front, g - 6, 36, 1, 3);
        s.globalAlpha = 1;
      }
      if (t > 0.2 && t < 2.45) homeMark(s, home, g);
      dust(s, home, front, g, t - 0.2, 4);
      dust(s, front, home, g, t - 2.0, 4);
      const running = within(t, 0.2, 0.5) || within(t, 2.0, 2.45);
      drawn.push([g, () => {
        gunner(s, x, g, t, shots, { moving: running, ...(within(t, burst - 0.04, burst + 0.2) ? { act: { kind: 'pump', k: ease(t, burst - 0.04, burst + 0.2) } } : {}) });
        title(s, 'assault', x, g, t);
      }]);
      inOrder(drawn);
      if (within(t, 0.2, 0.5)) speedLines(s, x, g, t, 1, INK.white);
      volley(s, x, g, t, shots, { n: 7, spread: 0.7, range: 44 });
      // 충격 고리: 흰 섬광 → 병과 색 굵은 고리 → 뒤따르는 흰 고리
      if (since > 0 && since < 0.1) s.disc(INK.white, front, g - 6, 10 + since * 120);
      shockRing(s, ACCENT('assault'), front, g - 6, 44, ease(t, burst, burst + 0.6));
      shockRing(s, INK.white, front, g - 6, 34, ease(t, burst + 0.08, burst + 0.6));
      sparks(s, front, g - 6, ease(t, burst, burst + 0.5), INK.fireCore, 14, 34);
      for (const draw of over) draw();
    },
  },
  {
    // 생존 전문: 출발선을 넘는 순간 보호막이 둘린다(칸 옆의 방패). 첫 일격은 보호막이 막아 칸이 닳지 않는다
    id: 'mastery_assault_1',
    loop: 3.4,
    still: 0.66,
    draw(s, t) {
      const g = 62;
      const x = lerp(8, 48, smooth(ease(t, 0, 0.6)));
      const [on, block] = [0.36, 1.75];
      const shots = [2.1, 2.55];
      startLine(s, 22, t);
      // 덤벼드는 한 마리와 뒤따르는 한 마리
      const ax = lerp(118, 67, ease(t, 0.2, 1.4));
      if (t >= shots[0] + 0.06) fall(s, 'chaser', ax - 3, 64, t - shots[0] - 0.06, [10, 0]);
      else if (!swing(s, 'chaser', ax, 64, t, block)) s.alien('chaser', ax - (t > block ? 3 : 0), 64, { act: 'move', k: t < 1.4 ? t * 2.2 : 0 });
      foe(s, 150, 56, t, { i: 2, speed: 26, hitAt: shots[1] + 0.06, push: [9, -1] });
      const held = within(t, on, block);
      gunner(s, x, g, t, shots, { moving: t < 0.6 });
      if (held) shielded(s, x, g);
      title(s, 'assault', x, g, t);
      cellsBar(s, x, g, 3, 3, { shield: held ? 1 : 0 });
      shieldOn(s, x, g, ease(t, on, on + 0.55));
      // 방패가 켜지는 순간 칸 옆에서 번쩍인다
      if (within(t, on, on + 0.3) && beat(t, 0.1) < 0.5) box(s, INK.white, Math.round(x) + 8, g, 6, 7);
      // 막아 냄: 육각 방패가 깨지고 칸은 그대로다
      hexFlash(s, x + 5, g - 10, 15, ease(t, block, block + 0.45));
      guardRing(s, x, g, ease(t, block, block + 0.4), 'block');
      sparks(s, x + 11, g - 11, ease(t, block, block + 0.4), INK.white, 10, 12);
      volley(s, x, g, t, shots, { n: 7, spread: 0.6, range: 44 });
    },
  },
  {
    // 폭파 전문: 로켓이 전의 반경(회색 점선)보다 크게 터지고, 시계가 금세 차 한 발이 또 나간다
    id: 'mastery_heavy_0',
    loop: BLAST.loop,
    still: 0.98,
    draw(s, t) {
      const [x, g] = [26, 66];
      const { fires, hits, loop } = BLAST;
      for (const [n, [cx, cy]] of BLAST_SPOTS.entries()) if (t > hits[n]) scorch(s, cx, cy, 24, 0.5 * (1 - ease(t, hits[n] + 0.9, hits[n] + 1.4)));
      const drawn: [number, () => void][] = [];
      for (const [n, [cx, cy, speed]] of BLAST_SPOTS.entries()) {
        for (const [i, [dx, dy]] of BLAST_PACK.entries()) {
          const [px, py] = [cx + dx + speed * hits[n], cy + 6 + dy];
          drawn.push([py, () => {
            foe(s, px, py, t, { i: i + n * 7, speed, hitAt: hits[n] + hash(i) * 0.06, push: [dx * 0.4, dy * 0.3] });
            again(s, 'chaser', px, py, t, loop, { speed, i: i + n * 7 });
          }]);
        }
      }
      inOrder(drawn);
      s.soldier('heavy', x, g, t, { gun: 'hmg', act: launching(t, fires[0]) ?? launching(t, fires[1]) });
      title(s, 'heavy', x, g, t);
      recharge(s, 'heavy', x, g, t < fires[0] ? 1 : t < fires[1] ? ease(t, fires[0], fires[1] - 0.12) : ease(t, fires[1], loop - 0.1), t);
      for (const [n, [cx, cy]] of BLAST_SPOTS.entries()) {
        rocket(s, t, fires[n], hits[n], cx - 2, cy - 1, n ? -6 : 8, x + 14, g - 13);
        puff(s, x - 6, g - 10, 5, ease(t, fires[n], fires[n] + 0.6), '#8a8880');
        blastAt(s, cx, cy, BLAST.r, ease(t, hits[n], hits[n] + 0.85));
        // 전의 반경과 넓어진 반경
        const k = ease(t, hits[n], hits[n] + 0.9);
        if (k > 0 && k < 1) {
          s.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
          ringAt(s, INK.dark, cx, cy + 1, BLAST.old, 2, 3);
          ringAt(s, OLD, cx, cy, BLAST.old, 2, 3);
          s.globalAlpha = 1;
        }
        shockRing(s, ACCENT('heavy'), cx, cy, BLAST.r + 2, ease(t, hits[n], hits[n] + 0.55));
      }
    },
  },
  {
    // 제압 전문: 큰 탄통 하나로 끊기지 않고 쏜다. 전의 탄창이 다 닳은 뒤에도 덤 한 칸(흰 테)으로 계속 쏘고, 탄은 좁게 모인다
    id: 'mastery_heavy_1',
    loop: GUN.loop,
    still: 1.52,
    draw(s, t) {
      const [x, g] = [34, 64];
      const [mx, my] = gunTip(x, g, 'mg');
      // 전의 퍼짐 (회색 점선 부채)
      s.globalAlpha = 0.5;
      for (const side of [-1, 1]) for (let d = 10; d < 100; d += 5) box(s, OLD, mx + d, my + side * d * 0.2, 2, 1);
      s.globalAlpha = 1;
      const drawn: [number, () => void][] = [];
      for (let j = -1; j <= Math.ceil((t + 2) / GUN.period); j++) {
        const f = gunFoe(j);
        drawn.push([f.ground, () => void foe(s, f.x + GUN.speed * f.hitAt, f.ground, t, { i: f.m, speed: GUN.speed, hitAt: f.hitAt, push: [5, 0] })]);
      }
      inOrder(drawn);
      // 발치의 큰 탄통과 총으로 이어진 탄띠
      box(s, INK.dark, x - 25, g - 11, 15, 13);
      box(s, '#4f5a3a', x - 24, g - 10, 13, 11);
      box(s, '#8a9666', x - 24, g - 10, 13, 2);
      box(s, '#3a4329', x - 24, g - 3, 13, 1);
      for (let i = 0; i < 3; i++) box(s, BRASS, x - 22 + i * 4, g - 7, 2, 3);
      const fed = Math.floor(t / GUN.every);
      for (let i = 0; i < 8; i++) box(s, (i + fed) % 2 ? BRASS : '#8a6b2c', x - 11 + i * 2, g - 10 - Math.round(Math.sin((i / 7) * Math.PI) * 3), 2, 1);
      s.soldier('heavy', x, g, t, { gun: 'hmg', firing: beat(t, GUN.every) < 0.5 });
      title(s, 'heavy', x, g, t);
      for (let n = fed - 3; n <= fed; n++) {
        const at = n * GUN.every;
        const f = gunFoe(Math.ceil((at - GUN.first) / GUN.period));
        tracer(s, mx, my, Math.min(158, f.x + GUN.speed * (f.hitAt - at)) - 3, f.ground - 8 + (hash(n + 400) - 0.5) * 3, (t - at) / 0.2, 'conventional', 9, true);
        // 튀어 나가는 탄피
        const k = (t - at) / 0.3;
        if (k > 0 && k < 1) box(s, BRASS, Math.round(x + 5 - k * (7 + hash(n + 500) * 4)), Math.round(g - 11 - Math.sin(k * Math.PI) * 7 + k * 8), 1, 2);
      }
      // 탄창 눈금: 오른쪽부터 닳는다. 맨 왼쪽 흰 테 칸이 덤이다
      const frac = 1 - (t / GUN.loop) * 0.97;
      const w = GUN.cells * 5 + 1;
      const [bx, by] = [x + 12, g - 35];
      const only = frac * GUN.cells <= 1;
      box(s, INK.dark, bx - 1, by - 1, w + 2, 8);
      for (let i = 0; i < GUN.cells; i++) box(s, frac * GUN.cells > i ? BRASS : '#3a3320', bx + 1 + i * 5, by + 1, 4, 4);
      const frame = only && beat(t, 0.16) < 0.5 ? BRASS : INK.white;
      box(s, frame, bx, by, 6, 1);
      box(s, frame, bx, by + 5, 6, 1);
      box(s, frame, bx, by, 1, 6);
      box(s, frame, bx + 5, by, 1, 6);
    },
  },
  {
    // 저격 전문: 정예를 한 발에 쓰러뜨리고, 시계가 금세 차 다음 정예를 곧바로 다시 겨눈다
    id: 'mastery_sniper_0',
    loop: 3.4,
    still: 0.79,
    draw(s, t) {
      const [x, g] = [22, 66];
      const loop = 3.4;
      const shots = [0.75, 2.3];
      const elites = [[136, 54], [128, 82]] as const;
      for (const [i, [px, py]] of ([[100, 40], [150, 44], [108, 64]] as const).entries()) foe(s, px, py, t, { i, speed: 4 });
      const at = elites.map(([px, py], n) => {
        const f = foe(s, px, py, t, { look: 'trooper', elite: true, i: n + 4, speed: 2, hitAt: shots[n] + 0.03, push: [8, 0] });
        again(s, 'trooper', px, py, t, loop, { speed: 2, elite: true, i: n + 4 });
        return f;
      });
      foe(s, 152, 74, t, { i: 3, speed: 4 });
      // 지금 겨누는 정예
      const n = t < shots[0] + 0.5 ? 0 : 1;
      const tx = elites[n][0] - 2 * Math.min(t, shots[n]);
      const aim = aimAt(x, g, tx, elites[n][1] - 9);
      s.soldier('sniper', x, g, t, { gun: 'sniperRifle', firing: shots.some((a) => within(t, a, a + 0.1)), aimX: aim.aimX, aimY: aim.aimY });
      title(s, 'sniper', x, g, t);
      recharge(s, 'sniper', x, g, t < shots[0] ? 1 : t < shots[1] ? ease(t, shots[0], 1.75) : ease(t, shots[1], loop - 0.1), t);
      for (const [i, shot] of shots.entries()) {
        const from = i ? 1.75 : 0.1;
        const m = aimAt(x, g, at[i].x, at[i].ground - 9);
        glint(s, x + 8, g - 12, ease(t, from, from + 0.4));
        if (within(t, from + 0.1, shot)) targetMark(s, at[i].x, at[i].ground - 12, 21 - ease(t, from + 0.1, shot - 0.1) * 9, t);
        heavyBeam(s, m.mx, m.my, at[i].x - 2, at[i].ground - 9, ease(t, shot, shot + 0.5));
        shockRing(s, INK.target, at[i].x - 2, at[i].ground - 9, 15, ease(t, shot + 0.02, shot + 0.4));
        sparks(s, at[i].x - 2, at[i].ground - 9, ease(t, shot + 0.02, shot + 0.45), INK.target, 14, 15);
      }
    },
  },
  {
    // 엄호 전문: 동료 둘레에 뛰어든 적을 곧바로 쏘고(엄호 경계가 금세 다시 선다), 경직탄은 전의 고리(회색)보다 넓게 무리를 멈춘다
    id: 'mastery_sniper_1',
    loop: 3.6,
    still: 1.58,
    draw(s, t) {
      const [sx, sg] = [20, 84];
      const [ax, ag] = [60, 52];
      const [cx, cy, r] = [ax, ag - 9, 22];
      const stag = { at: 1.45, x: 118, y: 62, old: 15, r: 15 + MASTERY_FX.overwatch.staggerRadius / 2 };
      // [들어서는 시각, 들어서는 자리 x, 발밑 y, 오는 방향 x, y]
      const rushes = [[0.55, 79, 43, 0.85, -0.5], [2.6, 78, 60, 0.9, 0.42]] as const;
      const alarm = rushes.some(([at]) => within(t, at, at + 0.35));
      ringAt(s, INK.dark, cx, cy + 1, r, 2, 3);
      ringAt(s, alarm ? INK.white : INK.allyLight, cx, cy, r, 2, alarm ? 1 : 3);
      // 경직 고리: 전의 둘레(회색)와 넓어진 둘레(흰색)
      const held = within(t, stag.at, stag.at + 1);
      if (held) {
        s.globalAlpha = t > stag.at + 0.8 ? (stag.at + 1 - t) / 0.2 : 1;
        ringAt(s, OLD, stag.x, stag.y, stag.old, 2, 2);
        ringAt(s, INK.dark, stag.x, stag.y + 1, stag.r, 2, 2);
        ringAt(s, INK.white, stag.x, stag.y, stag.r, 2, 2);
        s.globalAlpha = 1;
      }
      let aim = aimAt(sx, sg, stag.x, stag.y);
      let firing = within(t, stag.at, stag.at + 0.1);
      const over: (() => void)[] = [];
      for (const [i, [at, ex, eg, dx, dy]] of rushes.entries()) {
        const shot = at + 0.07;
        const [fx, fg] = t < shot ? [ex + dx * 46 * (shot - t), eg + dy * 46 * (shot - t)] : [ex, eg];
        if (t < shot) {
          if (fx < 172 && fg < 106) s.alien('runner', fx, fg, { act: 'move', k: t * 4 + i });
        } else if (t < shot + 0.45) s.alien('runner', fx + easeOut((t - shot) / 0.3) * 6 * dx, fg + easeOut((t - shot) / 0.3) * 6 * dy, { act: 'die', k: (t - shot) / 0.45, flash: t < shot + 0.08 });
        if (within(t, at - 0.2, at + 0.5)) aim = aimAt(sx, sg, ex, eg - 9);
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
      // 경직탄에 멈추는 무리: 가운데 덩치는 맞고, 넓어진 고리 안의 넷도 함께 멈춘다
      const stars: [number, number][] = [];
      const pack = [[111, 56], [143, 58], [117, 80], [140, 78]] as const;
      for (const [i, [px, py]] of pack.entries()) if (py < 70) stars.push([halted(s, 'chaser', px, py, t, i, 5, stag.at + 0.04, stag.at + 1), py - 24]);
      const hit = foe(s, 127, 70, t, { look: 'brute', speed: 5, hitAt: stag.at + 0.03, kill: false, stun: 1 });
      for (const [i, [px, py]] of pack.entries()) if (py >= 70) stars.push([halted(s, 'chaser', px, py, t, i, 5, stag.at + 0.04, stag.at + 1), py - 24]);
      s.soldier('assault', ax, ag, t, { gun: 'pumpShotgun' });
      s.soldier('sniper', sx, sg, t, { gun: 'sniperRifle', firing, aimX: aim.aimX, aimY: aim.aimY });
      title(s, 'sniper', sx, sg, t);
      for (const draw of over) draw();
      const m = aimAt(sx, sg, hit.x - 6, hit.ground - 12);
      beam(s, m.mx, m.my, hit.x - 6, hit.ground - 12, ease(t, stag.at, stag.at + 0.45));
      shockRing(s, INK.white, stag.x, stag.y, stag.r, ease(t, stag.at + 0.02, stag.at + 0.4));
      sparks(s, hit.x - 6, hit.ground - 12, ease(t, stag.at + 0.02, stag.at + 0.35), INK.target, 8, 10);
      if (held) {
        for (const [px, py] of stars) stunStars(s, px, py, t);
        stunStars(s, hit.x, hit.ground - 30, t);
      }
    },
  },
  {
    // 구명 전문: 의무 장비가 전의 둘레(회색 점선) 밖의 대원까지 닿고, 시계가 금세 차 다음 대원을 또 치료한다
    id: 'mastery_support_0',
    loop: 3.4,
    still: 0.74,
    draw(s, t) {
      const [mx, mg] = [52, 62];
      const [cx, cy] = [mx, mg - 8];
      const [old, wide] = [26, 37];
      const loop = 3.4;
      const heals = [0.62, 2.05];
      // [병과, x, 발밑 y, 처음 칸, 모든 칸] 둘 다 전의 둘레 밖, 넓어진 둘레 안에 있다
      const mates = [['heavy', 86, 48, 1, 3], ['assault', 22, 80, 2, 3]] as const;
      aura(s, cx, cy, wide, t);
      ringAt(s, OLD, cx, cy, old, 1, 3);
      shockRing(s, INK.safe, cx, cy, wide, ease(t, heals[0] - 0.3, heals[0] + 0.25));
      shockRing(s, INK.safe, cx, cy, wide, ease(t, heals[1] - 0.3, heals[1] + 0.25));
      // 위쪽 대원이 막고 있는 적
      const kills = [1.25, 1.75, 2.7];
      for (const [i, at] of kills.entries()) foe(s, 128 + i * 5 + 16 * at, 46 + (i % 2) * 6, t, { i, speed: 16, hitAt: at, push: [6, 0] });
      const acting = heals.find((at) => within(t, at - 0.45, at + 0.4));
      inOrder([
        ...mates.map(([classId, px, py], i) => [py, (): void => s.soldier(classId, px, py, t, i ? { gun: 'pumpShotgun' } : { gun: 'hmg', firing: kills.some((at) => within(t, at - 0.3, at)) && beat(t, 0.1) < 0.5 })] as const),
        [mg, (): void => s.soldier('support', mx, mg, t, { act: acting === undefined ? null : { kind: 'heal', k: ease(t, acting - 0.45, acting + 0.4) } })] as const,
      ]);
      const [gx, gy] = gunTip(mates[0][1], mates[0][2], 'mg');
      for (const [i, at] of kills.entries()) for (let n = 0; n < 3; n++) tracer(s, gx, gy, 126 + i * 5, 40 + (i % 2) * 6, (t - (at - 0.3 + n * 0.1)) / 0.12, 'conventional', 8, true);
      title(s, 'support', mx, mg, t);
      recharge(s, 'support', mx, mg, t < heals[0] ? 1 : t < heals[1] ? ease(t, heals[0], heals[1] - 0.15) : ease(t, heals[1], loop - 0.1), t);
      cellsBar(s, mx, mg, 3, 3);
      for (const [i, [, px, py, n, max]] of mates.entries()) {
        const heal = heals[i];
        cellsBar(s, px, py, t >= heal ? n + 1 : n, max);
        if (within(t, heal, heal + 0.25)) box(s, INK.white, px - 6 + n * 4, py + 2, 3, 3);
        flow(s, mx + (i ? -8 : 8), mg - 9, px + (i ? 4 : -4), py - 12, t, heal - 0.3, heal);
        shockRing(s, INK.safe, px, py - 8, 14, ease(t, heal, heal + 0.45));
        healCross(s, px, py - 28, ease(t, heal, heal + 1), 4);
      }
    },
  },
  {
    // 지원 전문: 출발선을 넘으며 체력 칸이 가장 적은 둘에게 보호막을 둘러 준다. 앞선 대원의 첫 일격은 보호막이 막는다
    id: 'mastery_support_1',
    loop: 3.6,
    still: 1.02,
    draw(s, t) {
      const dx = -16 * (1 - smooth(ease(t, 0, 0.55)));
      const [give, block] = [0.8, 2.1];
      // [병과, x, 발밑 y, 체력 칸]. 칸이 적은 순서로 둘이 보호막을 받는다
      const squad = [['sniper', 24, 48, 2], ['assault', 76, 56, 3], ['heavy', 62, 82, 4], ['support', 42, 68, 4]] as const;
      const picked = [...squad].filter(([c]) => c !== 'support').sort((a, b) => a[3] - b[3]).slice(0, MASTERY_FX.backing.shields);
      const [mx, mg] = [squad[3][1] + dx, squad[3][2]];
      startLine(s, 14, t);
      // 덤벼드는 적: 앞선 돌격병을 친 한 마리, 중화기병이 막는 둘
      const ex = lerp(140, 95, ease(t, 0.9, 1.8));
      const shots = [2.45];
      if (t >= shots[0] + 0.06) fall(s, 'chaser', ex - 3, 58, t - shots[0] - 0.06, [10, 0]);
      else if (!swing(s, 'chaser', ex, 58, t, block)) s.alien('chaser', ex - (t > block ? 3 : 0), 58, { act: 'move', k: t < 1.8 ? t * 2.2 : 0 });
      const kills = [2.3, 2.9];
      for (const [i, at] of kills.entries()) foe(s, 118 + i * 8 + 22 * at, 84 - i * 4, t, { i: i + 1, speed: 22, hitAt: at, push: [6, 0] });
      const moving = t < 0.55;
      inOrder(squad.map(([classId, px, py]) => [py, (): void => {
        const x = px + dx;
        if (classId === 'assault') gunner(s, x, py, t, shots, { moving });
        else if (classId === 'heavy') s.soldier('heavy', x, py, t, { gun: 'hmg', moving, firing: kills.some((at) => within(t, at - 0.3, at)) && beat(t, 0.1) < 0.5 });
        else if (classId === 'sniper') s.soldier('sniper', x, py, t, { gun: 'sniperRifle', moving });
        else s.soldier('support', x, py, t, { moving, act: within(t, give - 0.35, give + 0.5) ? { kind: 'heal', k: ease(t, give - 0.35, give + 0.5) } : null });
      }] as const));
      title(s, 'support', mx, mg, t);
      const [hx, hy] = gunTip(squad[2][1], squad[2][2], 'mg');
      for (const [i, at] of kills.entries()) for (let n = 0; n < 3; n++) tracer(s, hx, hy, 116 + i * 8, 76 - i * 4, (t - (at - 0.3 + n * 0.1)) / 0.12, 'conventional', 8, true);
      for (const [classId, px, py, cells] of squad) {
        const x = px + dx;
        const got = picked.some(([c]) => c === classId);
        const held = got && t >= give && (classId !== 'assault' || t < block);
        if (held) shielded(s, x, py);
        cellsBar(s, x, py, cells, cells, { shield: held ? 1 : 0 });
        if (!got) continue;
        flow(s, mx + (px > squad[3][1] ? 8 : -8), mg - 10, x + (px > squad[3][1] ? -5 : 5), py - 10, t, give - 0.25, give, INK.shield);
        shieldOn(s, x, py, ease(t, give, give + 0.6));
      }
      // 막아 냄
      const [ax, ag] = [squad[1][1], squad[1][2]];
      hexFlash(s, ax + 5, ag - 10, 15, ease(t, block, block + 0.45));
      guardRing(s, ax, ag, ease(t, block, block + 0.4), 'block');
      sparks(s, ax + 11, ag - 11, ease(t, block, block + 0.4), INK.white, 10, 12);
      volley(s, ax, ag, t, shots, { n: 7, spread: 0.6, range: 44 });
    },
  },
];

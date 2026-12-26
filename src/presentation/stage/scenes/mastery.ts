// 갈래 전문화의 장면 (content/lineMastery.ts 의 LINE_MASTERY). id 는 mastery_<병과>_<갈래 번호>. 이름과 수치는 [잠정]이다.
// 한 갈래의 능력을 다섯 개 모두 골랐을 때(2단계)의 덤이 주인공이다. 스킬 트리에서 갈래 끝에 놓여 "여기까지 가면 이렇게 된다"를 보인다.
// 열네 장(일곱 병과 × 두 갈래)이 한 묶음으로 보이게, 주인공 머리 위에 같은 모양의 칭호 표식(병과 색 별과 양 날개)을 단다.
// 같은 병과의 두 갈래를 가르는 것: 돌파 = 근접 제압 끝에 둘레를 터뜨림 / 방호 = 출발선을 넘으며 보호막,
// 속사 = 좁게 모인 탄과 잦은 집중 사격 / 유탄 = 던진 유탄의 큰 폭발이 금세 또, 폭파 = 로켓의 큰 폭발이 금세 또 / 대장갑 = 휘는 유도탄이 정예 둘을 잇달아,
// 제압 = 탄통 하나로 끝까지 쏨 / 거치 = 출발선을 넘으며 보호막이 탄을 막음, 저격 = 정예 둘을 잇달아 / 엄호 = 넓은 경직 고리와 잦은 엄호,
// 구명 = 드론이 넓은 둘레 밖까지 자주 감 / 드론 = 굵은 탄과 잦은 급강하, 포탑 = 굵은 탄과 덤으로 서 있는 시간 / 폭파 공병 = 넓어진 부채와 잦은 폭약.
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
import { fall, gunner, swing, volley } from './assault';
import { launching, rocket } from './heavy';
import { aimAt, glint, halted, heavyBeam } from './sniper';
import { aura, dial, shieldOn, shielded } from './support';
import { careBeam, claymore, coneBlast, coneZone, drone, path, turret, turretTip } from '../gadgetArt';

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

/**
 * 폭발 전문 둘(보병의 유탄 전문, 로켓병의 폭파 전문): 전의 반경(회색 점선)보다 크게 터지고, 시계가 금세 차 한 발이 또 나간다.
 * lobbed 면 손으로 던진 유탄이 높이 휘어 날아가고, 아니면 어깨의 로켓이 곧게 날아간다
 */
function blaster(id: string, classId: 'infantry' | 'rocketeer', gun: 'assaultRifle' | 'carbine', lobbed: boolean): SceneArt {
  return {
    id,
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
      const throwing = lobbed ? fires.find((at) => within(t, at, at + 0.4)) : undefined;
      s.soldier(classId, x, g, t, { gun, act: lobbed ? (throwing === undefined ? null : { kind: 'throw', k: ease(t, throwing, throwing + 0.3) }) : (launching(t, fires[0]) ?? launching(t, fires[1])) });
      title(s, classId, x, g, t);
      recharge(s, classId, x, g, t < fires[0] ? 1 : t < fires[1] ? ease(t, fires[0], fires[1] - 0.12) : ease(t, fires[1], loop - 0.1), t);
      for (const [n, [cx, cy]] of BLAST_SPOTS.entries()) {
        if (lobbed) {
          const k = ease(t, fires[n] + 0.1, hits[n]);
          if (k > 0 && k < 1) s.shot('grenade', ...lob(x + 2, g - 22, cx, cy, k, 22), k * 7, t);
        } else {
          rocket(s, t, fires[n], hits[n], cx - 2, cy - 1, n ? -6 : 8, x + 14, g - 13);
          puff(s, x - 6, g - 10, 5, ease(t, fires[n], fires[n] + 0.6), '#8a8880');
        }
        blastAt(s, cx, cy, BLAST.r, ease(t, hits[n], hits[n] + 0.85));
        // 전의 반경과 넓어진 반경
        const k = ease(t, hits[n], hits[n] + 0.9);
        if (k > 0 && k < 1) {
          s.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
          ringAt(s, INK.dark, cx, cy + 1, BLAST.old, 2, 3);
          ringAt(s, OLD, cx, cy, BLAST.old, 2, 3);
          s.globalAlpha = 1;
        }
        shockRing(s, ACCENT(classId), cx, cy, BLAST.r + 2, ease(t, hits[n], hits[n] + 0.55));
      }
    },
  };
}

export const MASTERY_SCENES: readonly SceneArt[] = [
  {
    // 돌파 전문: 제자리에서 근접 제압을 마치는 순간 둘러싼 적을 큰 충격 고리로 밀어낸다. 절반은 그 자리에서 쓰러진다
    id: 'mastery_assault_0',
    loop: BREACH.loop,
    still: 1.62,
    draw(s, t) {
      const [front, g] = [60, 62];
      const { loop, burst } = BREACH;
      const x = front;
      const shots = [0.62, 0.95];
      const since = t - burst;
      const drawn: [number, () => void][] = [];
      const over: (() => void)[] = [];
      // 총구 앞의 넷은 산탄에 쓰러진다
      for (const [i, [px, py]] of ([[90, 57], [96, 67], [102, 53], [107, 63]] as const).entries()) {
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
      drawn.push([g, () => {
        gunner(s, x, g, t, shots, { ...(within(t, burst - 0.04, burst + 0.2) ? { act: { kind: 'pump', k: ease(t, burst - 0.04, burst + 0.2) } } : {}) });
        title(s, 'assault', x, g, t);
      }]);
      inOrder(drawn);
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
    // 속사 전문: 탄이 전의 퍼짐(회색 점선)보다 좁게 모이고, 시계가 금세 차 집중 사격(굵고 빠른 연사)이 곧 또 나간다
    id: 'mastery_infantry_0',
    loop: 3.4,
    still: 0.62,
    draw(s, t) {
      const [x, g] = [30, 64];
      const loop = 3.4;
      const bursts = [0.35, 2.0];
      const [mx, my] = gunTip(x, g);
      s.globalAlpha = 0.5;
      for (const side of [-1, 1]) for (let d = 10; d < 100; d += 5) box(s, OLD, mx + d, my + side * d * 0.22, 2, 1);
      s.globalAlpha = 1;
      // 집중 사격이 끊어 내는 큰 적 둘과, 그 사이 한 발씩 쓰러지는 무리
      const bigs = [[124, 60], [130, 70]] as const;
      const drawn: [number, () => void][] = [];
      for (const [n, [px, py]] of bigs.entries()) {
        drawn.push([py, () => {
          foe(s, px + 4 * bursts[n], py, t, { look: 'brute', i: n + 8, speed: 4, hitAt: bursts[n] + 0.5, push: [8, 0] });
          again(s, 'brute', px + 4 * bursts[n], py, t, loop, { speed: 4, i: n + 8 });
        }]);
      }
      const pack = [[108, 52], [116, 76], [140, 56], [146, 74]] as const;
      const hits = [1.2, 1.5, 2.85, 3.1];
      for (const [i, [px, py]] of pack.entries()) drawn.push([py, () => void foe(s, px + 5 * hits[i], py, t, { i, speed: 5, hitAt: hits[i], push: [6, 0] })]);
      inOrder(drawn);
      const burst = bursts.find((at) => within(t, at, at + 0.5));
      s.soldier('infantry', x, g, t, { gun: 'assaultRifle', firing: burst !== undefined ? beat(t, 0.06) < 0.5 : hits.some((at) => within(t, at - 0.12, at - 0.04)) });
      title(s, 'infantry', x, g, t);
      recharge(s, 'infantry', x, g, t < bursts[0] ? 1 : t < bursts[1] ? ease(t, bursts[0] + 0.5, bursts[1] - 0.1) : ease(t, bursts[1] + 0.5, loop - 0.05), t);
      for (const [n, at] of bursts.entries()) {
        for (let i = 0; i < 8; i++) tracer(s, mx, my, bigs[n][0] - 6, bigs[n][1] - 12 + (hash(i + n * 9) - 0.5) * 4, (t - at - i * 0.06) / 0.14, 'conventional', 12, true);
        if (within(t, at, at + 0.5)) sparks(s, bigs[n][0] - 6, bigs[n][1] - 12, beat(t, 0.18), INK.fireCore, 8, 9);
        shockRing(s, ACCENT('infantry'), x, g - 8, 18, ease(t, at, at + 0.4));
      }
      for (const [i, at] of hits.entries()) tracer(s, mx, my, pack[i][0] - 3, pack[i][1] - 9, (t - at + 0.12) / 0.12, 'conventional', 8);
    },
  },
  blaster('mastery_infantry_1', 'infantry', 'assaultRifle', true),
  blaster('mastery_rocketeer_0', 'rocketeer', 'carbine', false),
  {
    // 대장갑 전문: 유도탄이 휘어 날아가 금테 정예에 크게 꽂히고, 시계가 금세 차 다음 정예에게 또 나간다
    id: 'mastery_rocketeer_1',
    loop: 3.4,
    still: 0.92,
    draw(s, t) {
      const [x, g] = [26, 66];
      const loop = 3.4;
      const fires = [0.3, 1.9];
      const hits = [0.85, 2.45];
      const elites = [[132, 52], [124, 82]] as const;
      for (const [i, [px, py]] of ([[100, 42], [110, 66], [150, 68]] as const).entries()) foe(s, px, py, t, { i, speed: 4 });
      const at = elites.map(([px, py], n) => {
        const f = foe(s, px, py, t, { look: 'trooper', elite: true, i: n + 4, speed: 2, hitAt: hits[n], push: [8, 0] });
        again(s, 'trooper', px, py, t, loop, { speed: 2, elite: true, i: n + 4 });
        return f;
      });
      s.soldier('rocketeer', x, g, t, { gun: 'carbine', act: launching(t, fires[0]) ?? launching(t, fires[1]) });
      title(s, 'rocketeer', x, g, t);
      recharge(s, 'rocketeer', x, g, t < fires[0] ? 1 : t < fires[1] ? ease(t, fires[0], fires[1] - 0.12) : ease(t, fires[1], loop - 0.1), t);
      for (const [n, [px, py]] of elites.entries()) {
        const [tx, ty] = [px - 2 * hits[n] - 2, py - 10];
        if (within(t, fires[n] - 0.25, hits[n])) targetMark(s, at[n].x, at[n].ground - 12, 18 - ease(t, fires[n] - 0.25, hits[n]) * 6, t);
        // 유도탄: 크게 휘어 표적을 쫓는다
        rocket(s, t, fires[n], hits[n], tx, ty, n ? -22 : 22, x + 14, g - 13);
        puff(s, x - 6, g - 10, 5, ease(t, fires[n], fires[n] + 0.6), '#8a8880');
        blastAt(s, tx, ty, 18, ease(t, hits[n], hits[n] + 0.7));
        shockRing(s, INK.target, tx, ty, 20, ease(t, hits[n], hits[n] + 0.45));
        sparks(s, tx, ty, ease(t, hits[n], hits[n] + 0.5), INK.target, 16, 20);
      }
    },
  },
  {
    // 제압 전문: 큰 탄통 하나로 끊기지 않고 쏜다. 전의 탄창이 다 닳은 뒤에도 덤 한 칸(흰 테)으로 계속 쏘고, 탄은 좁게 모인다
    id: 'mastery_heavy_0',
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
    // 거치 전문: 출발선을 넘어 기관총을 거치하는 순간 보호막이 둘린다(칸 옆의 방패). 날아온 첫 탄은 보호막이 막아 칸이 닳지 않는다
    id: 'mastery_heavy_1',
    loop: 3.4,
    still: 0.7,
    draw(s, t) {
      const g = 64;
      const x = lerp(8, 44, smooth(ease(t, 0, 0.6)));
      const [on, block] = [0.4, 1.7];
      startLine(s, 20, t);
      s.alien('spitter', 148, 46, within(t, block - 0.7, block - 0.4) ? { act: 'wind', k: ease(t, block - 0.7, block - 0.4) } : within(t, block - 0.4, block - 0.2) ? { act: 'strike', k: 0 } : { act: 'move', k: 0 });
      const kills = [1.2, 2.2, 2.6, 3.0];
      for (const [i, at] of kills.entries()) foe(s, 118 + i * 7 + 8 * at, 60 + (i % 2) * 14, t, { i, speed: 8, hitAt: at, push: [6, 0] });
      const held = within(t, on, block);
      const firing = within(t, 0.9, 3.1);
      s.soldier('heavy', x, g, t, { gun: 'hmg', moving: t < 0.6, firing: firing && beat(t, 0.09) < 0.5, spin: firing ? 1 : 0 });
      if (held) shielded(s, x, g);
      title(s, 'heavy', x, g, t);
      cellsBar(s, x, g, 4, 4, { shield: held ? 1 : 0 });
      shieldOn(s, x, g, ease(t, on, on + 0.55));
      if (within(t, on, on + 0.3) && beat(t, 0.1) < 0.5) box(s, INK.white, Math.round(x) + 8, g, 6, 7);
      const [mx, my] = gunTip(44, g, 'mg');
      for (const [i, at] of kills.entries()) for (let n = 0; n < 3; n++) tracer(s, mx, my, 116 + i * 7, 52 + (i % 2) * 14, (t - (at - 0.3 + n * 0.1)) / 0.12, 'conventional', 8, true);
      // 날아온 탄을 막아 냄: 육각 방패가 깨지고 칸은 그대로다
      const fly = ease(t, block - 0.4, block);
      if (fly > 0 && fly < 1) s.shot('plasma', lerp(140, x + 8, fly), lerp(38, g - 12, fly), Math.PI, t);
      hexFlash(s, x + 5, g - 10, 15, ease(t, block, block + 0.45));
      guardRing(s, x, g, ease(t, block, block + 0.4), 'block');
      sparks(s, x + 11, g - 11, ease(t, block, block + 0.4), INK.white, 10, 12);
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
    // 구명 전문: 의무 드론이 전의 둘레(회색 점선) 밖의 대원까지 날아가고, 시계가 금세 차 다음 대원에게 또 간다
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
      // 위쪽 대원이 막고 있는 적
      const kills = [1.25, 1.75, 2.7];
      for (const [i, at] of kills.entries()) foe(s, 128 + i * 5 + 16 * at, 46 + (i % 2) * 6, t, { i, speed: 16, hitAt: at, push: [6, 0] });
      inOrder([
        ...mates.map(([classId, px, py], i) => [py, (): void => s.soldier(classId, px, py, t, i ? { gun: 'pumpShotgun' } : { gun: 'hmg', firing: kills.some((at) => within(t, at - 0.3, at)) && beat(t, 0.1) < 0.5 })] as const),
        [mg, (): void => s.soldier('support', mx, mg, t, { gun: 'carbine' })] as const,
      ]);
      const [gx, gy] = gunTip(mates[0][1], mates[0][2], 'mg');
      for (const [i, at] of kills.entries()) for (let n = 0; n < 3; n++) tracer(s, gx, gy, 126 + i * 5, 40 + (i % 2) * 6, (t - (at - 0.3 + n * 0.1)) / 0.12, 'conventional', 8, true);
      title(s, 'support', mx, mg, t);
      recharge(s, 'support', mx, mg, t < heals[0] ? 1 : t < heals[1] ? ease(t, heals[0], heals[1] - 0.15) : ease(t, heals[1], loop - 0.1), t);
      cellsBar(s, mx, mg, 3, 3);
      const home: readonly [number, number] = [mx - 16, mg - 28];
      const stops = mates.map(([, px, py], i) => [heals[i], px, py - 31] as const);
      const [dx, dy] = path(t, [[heals[0] - 0.45, ...home], [stops[0][0], stops[0][1], stops[0][2]], [stops[0][0] + 0.4, stops[0][1], stops[0][2]], [stops[0][0] + 0.85, ...home], [heals[1] - 0.45, ...home], [stops[1][0], stops[1][1], stops[1][2]], [stops[1][0] + 0.4, stops[1][1], stops[1][2]], [stops[1][0] + 0.85, ...home]]);
      drone(s, dx, dy, t);
      for (const [i, [, px, py, n, max]] of mates.entries()) {
        const heal = heals[i];
        cellsBar(s, px, py, t >= heal ? n + 1 : n, max);
        if (within(t, heal, heal + 0.25)) box(s, INK.white, px - 6 + n * 4, py + 2, 3, 3);
        careBeam(s, dx, dy, px, py - 12, ease(t, heal, heal + 0.45));
        shockRing(s, INK.safe, px, py - 8, 14, ease(t, heal, heal + 0.45));
        healCross(s, px + 9, py - 22, ease(t, heal, heal + 1), 4);
      }
    },
  },
  {
    // 드론 전문: 공격 드론의 탄이 굵어지고, 시계가 금세 차 급강하를 곧바로 또 한다
    id: 'mastery_support_1',
    loop: 3.6,
    still: 1.2,
    draw(s, t) {
      const [mx, mg] = [28, 70];
      const loop = 3.6;
      const dives = [0.75, 2.3];
      const booms = [1.05, 2.6];
      const spots = [[122, 54], [112, 78]] as const;
      for (const [n, [cx, cy]] of spots.entries()) if (t > booms[n]) scorch(s, cx, cy, 16, 0.45 * (1 - ease(t, booms[n] + 0.7, booms[n] + 1.1)));
      for (const [n, [cx, cy]] of spots.entries()) {
        for (const [i, [px, py]] of ([[-9, -5], [5, -7], [-2, 5], [11, 4]] as const).entries()) {
          foe(s, cx + px + 5 * booms[n], cy + 6 + py, t, { i: n * 4 + i, speed: 5, hitAt: booms[n] + hash(i) * 0.05, push: [px * 0.5, py * 0.3] });
          again(s, 'chaser', cx + px + 5 * booms[n], cy + 6 + py, t, loop, { speed: 5, i: n * 4 + i });
        }
      }
      const shots = [[1.6, 150, 44], [1.85, 146, 62], [3.1, 150, 84]] as const;
      for (const [i, [at, px, py]] of shots.entries()) foe(s, px + 8 * at, py + 9, t, { i: i + 9, speed: 8, hitAt: at + 0.1, push: [5, 0] });
      s.soldier('support', mx, mg, t, { gun: 'carbine' });
      title(s, 'support', mx, mg, t);
      recharge(s, 'support', mx, mg, t < dives[0] ? 1 : t < dives[1] ? ease(t, booms[0], dives[1] - 0.1) : ease(t, booms[1], loop - 0.05), t);
      const home: readonly [number, number] = [mx - 16, mg - 28];
      const top = (n: number): readonly [number, number] => [spots[n][0] - 22, 12];
      const n = t < booms[0] + 0.15 ? 0 : 1;
      const q = ((t - dives[n]) / (booms[n] - dives[n])) ** 2;
      const [dx, dy] = t < dives[0]
        ? path(t, [[0.15, home[0], home[1]], [dives[0], top(0)[0], top(0)[1]]])
        : within(t, dives[n], booms[n])
          ? [lerp(top(n)[0], spots[n][0], q), lerp(top(n)[1], spots[n][1] - 6, q)]
          : n === 0
            ? [0, 0]
            : t < dives[1]
              ? path(t, [[booms[0] + 0.15, spots[0][0], spots[0][1] - 10], [booms[0] + 0.5, 118, 30], [dives[1], top(1)[0], top(1)[1]]])
              : path(t, [[booms[1] + 0.15, spots[1][0], spots[1][1] - 10], [booms[1] + 0.5, 90, 34], [loop - 0.1, home[0], home[1]]]);
      // 굵어진 탄 (급강하 사이에 쏜다)
      let firing = false;
      for (const [at, px, py] of shots) {
        tracer(s, dx + 6, dy + 5, px, py, (t - at) / 0.12, 'conventional', 10, true);
        shockRing(s, ACCENT('support'), px, py, 9, ease(t, at + 0.1, at + 0.4));
        if (within(t, at, at + 0.08)) firing = true;
      }
      for (const [k, [cx, cy]] of spots.entries()) {
        if (within(t, dives[k] - 0.3, booms[k])) targetMark(s, cx, cy - 2, 14, t, INK.risk);
        blastAt(s, cx, cy - 2, 26, ease(t, booms[k], booms[k] + 0.8));
        shockRing(s, INK.fire, cx, cy - 2, 30, ease(t, booms[k], booms[k] + 0.5));
      }
      const hidden = booms.some((at) => within(t, at, at + 0.15));
      if (!hidden) {
        if (within(t, dives[n], booms[n])) {
          s.globalAlpha = 0.7;
          box(s, INK.white, dx - 3, dy - 14, 1, 10);
          box(s, INK.risk, dx + 3, dy - 16, 1, 10);
          s.globalAlpha = 1;
        }
        drone(s, dx, dy, t, { kind: 'attack', firing });
      }
    },
  },
  {
    // 포탑 전문: 포탑의 탄이 굵어지고, 전의 눈금이 다한 뒤에도 덤(흰 테 칸)만큼 더 서서 쏜다
    id: 'mastery_engineer_0',
    loop: 3.4,
    still: 2.5,
    draw(s, t) {
      const [x, g, tx, tg] = [24, 70, 62, 62];
      const [up, old, end] = [0.5, 2.2, 3.1];
      const pack = [[116, 48], [124, 66], [132, 54], [140, 76], [148, 60], [154, 46], [160, 72]] as const;
      const hits = [0.9, 1.25, 1.6, 1.95, 2.4, 2.7, 3.0];
      for (const [i, [px, py]] of pack.entries()) foe(s, px, py, t, { i, speed: 7, hitAt: hits[i], push: [8, 0] });
      s.soldier('engineer', x, g, t, { gun: 'carbine' });
      title(s, 'engineer', x, g, t);
      const life = 1 - ease(t, up, end);
      const firing = within(t, up + 0.2, end);
      const angle = Math.sin(t * 2.2) * 0.2 - 0.05;
      if (t < end + 0.15) turret(s, tx, tg, t, { k: ease(t, 0.1, up), angle, firing: firing && beat(t, 0.14) < 0.5, left: life, bonus: true });
      puff(s, tx, tg - 6, 6, ease(t, end + 0.15, end + 0.3));
      const [mx, my] = turretTip(tx, tg, angle);
      for (const [i, at] of hits.entries()) {
        for (let n = 0; n < 2; n++) tracer(s, mx, my, pack[i][0] - 7 * at - 3, pack[i][1] - 9, (t - (at - 0.2 + n * 0.1)) / 0.12, 'conventional', 10, true);
        shockRing(s, ACCENT('engineer'), pack[i][0] - 7 * at - 3, pack[i][1] - 9, 9, ease(t, at, at + 0.3));
      }
      // 전이라면 여기서 접혔다: 덤으로 서 있는 동안 흰 테가 깜박인다
      if (within(t, old, end) && beat(t, 0.24) < 0.5) ringAt(s, INK.white, tx, tg - 5, 14, 1, 2);
    },
  },
  {
    // 폭파 공병: 지향성 폭약이 전의 부채(회색 점선)보다 넓게 터지고, 시계가 금세 차 하나를 곧 또 심는다
    id: 'mastery_engineer_1',
    loop: 3.4,
    still: 1.02,
    draw(s, t) {
      const [x, g] = [24, 66];
      const loop = 3.4;
      const sets = [0.15, 1.75];
      const booms = [0.9, 2.5];
      const spots = [[68, 54], [72, 80]] as const;
      const [half, range, was] = [0.62, 54, 42];
      for (const [n, [cx, cy]] of spots.entries()) {
        if (t > booms[n]) scorch(s, cx + 24, cy - 6, 18, 0.45 * (1 - ease(t, booms[n] + 0.7, booms[n] + 1.1)));
        if (within(t, sets[n] + 0.3, booms[n] + 0.5)) {
          coneZone(s, cx + 3, cy - 5, 0, half, was, OLD, 0.7);
          if (t < booms[n]) coneZone(s, cx + 3, cy - 5, 0, half, range, ACCENT('engineer'), 0.8);
        }
      }
      const drawn: [number, () => void][] = [];
      for (const [n, [cx, cy]] of spots.entries()) {
        // 부채 안의 넷: 뒤의 둘은 전의 부채 밖이다
        for (const [i, [px, py]] of ([[12, 0], [24, -9], [44, 6], [48, -8]] as const).entries()) {
          drawn.push([cy + py, () => {
            foe(s, cx + px + 12 * booms[n], cy + py, t, { i: n * 4 + i, speed: 12, hitAt: booms[n] + 0.02 + i * 0.03, push: [10, py * 0.4] });
            again(s, 'chaser', cx + px + 12 * booms[n], cy + py, t, loop, { speed: 12, i: n * 4 + i });
          }]);
        }
      }
      inOrder(drawn);
      const throwing = sets.find((at) => within(t, at, at + 0.4));
      s.soldier('engineer', x, g, t, { gun: 'carbine', act: throwing === undefined ? null : { kind: 'throw', k: ease(t, throwing, throwing + 0.3) } });
      title(s, 'engineer', x, g, t);
      recharge(s, 'engineer', x, g, t < sets[0] ? 1 : t < sets[1] ? ease(t, sets[0], sets[1] - 0.12) : ease(t, sets[1], loop - 0.1), t);
      for (const [n, [cx, cy]] of spots.entries()) {
        const k = ease(t, sets[n] + 0.05, sets[n] + 0.3);
        if (k > 0 && k < 1) box(s, INK.white, lerp(x + 2, cx, k) - 1, lerp(g - 20, cy - 4, k) - 4 * 12 * k * (1 - k) / 4 - 1, 3, 3);
        if (within(t, sets[n] + 0.3, booms[n])) claymore(s, cx, cy, t);
        coneBlast(s, cx + 3, cy - 5, 0, half, range, ease(t, booms[n], booms[n] + 0.7));
      }
    },
  },
];


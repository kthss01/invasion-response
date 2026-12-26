// 기술병 능력의 장면 (classes.ts 의 engineer_*). 기술병은 자리를 만든다: 포탑을 세우고 폭약을 심고 벽을 올린다. 이름과 수치는 [잠정]이다.
// 포탑·폭약·상자·방벽의 그림은 ../gadgetArt.ts 에 있고, 포탑의 실루엣은 어느 장면에서나 같다.
// 같은 계급의 두 능력을 가르는 것: 어깨 포탑 = 걷고 장전하는 동안 등에서 나가는 탄 / 지향성 폭약 = 심어 둔 판이 앞쪽 부채꼴로 터짐,
// 쌍포탑 = 두 대가 두 줄로 쏨 / 자폭 장치 = 눈금이 다한 포탑이 크게 터짐, 탄약 상자 = 빈 탄창이 곧바로 참 / 방벽 = 적과 탄이 벽에 막힘,
// 포탑 로켓 = 포탑 위의 통에서 로켓 / 파편 = 사방으로 뻗는 밝은 줄, 중포탑 = 큰 포탑이 포탄을 던짐 / 줄폭약 = 한 줄로 차례로 터짐,
// 걷는 포탑 = 분대와 함께 걸으며 쏨 / 지뢰밭 = 걸어온 자리에 남긴 지뢰를 뒤쫓는 적이 밟음.
import { INK, beat, blastAt, box, ease, easeOut, firingAt, foe, gunTip, hash, lerp, line, link, lob, puff, ringAt, scorch, shockRing, sparks, stream, within, type SceneArt, type Stage } from '../stage';
import { LAMP, barricade, blocked, claymore, coneBlast, coneZone, crate, landmine, satchel, shoulderGun, shoulderTip, shrapnel, turret, turretTip, type TurretOpt } from '../gadgetArt';

const BRASS = '#ffd27a';

// ─── 이 묶음의 도우미 ─────────────────────────────────────────────

interface SentryOpt extends TurretOpt {
  every?: number;
  spread?: number;
  seed?: number;
}

/** 스스로 쏘는 포탑 한 대: from~to 동안 aim 쪽으로 탄 줄기를 쏜다 */
function sentry(s: Stage, t: number, x: number, g: number, from: number, to: number, aim: readonly [number, number], o: SentryOpt = {}): void {
  const every = o.every ?? 0.16;
  const angle = Math.atan2(aim[1] - (g - 8), aim[0] - x) + Math.sin(t * 2.3 + x) * 0.07;
  turret(s, x, g, t, { angle, firing: firingAt(t, from, to, every), ...o });
  const [mx, my] = turretTip(x, g, angle, o.heavy);
  stream(s, mx, my, aim[0], aim[1], t, { from, to, every, spread: o.spread ?? 14, seed: o.seed });
}

/** 기술병이 던져 놓는 꾸러미: from 에 손을 떠나 to 에 (x1, y1) 에 닿는다 */
function toss(s: Stage, t: number, from: number, to: number, x0: number, y0: number, x1: number, y1: number): void {
  const k = ease(t, from, to);
  if (k <= 0 || k >= 1) return;
  const [px, py] = lob(x0, y0, x1, y1, k, 12);
  box(s, INK.dark, px - 3, py - 3, 6, 6);
  box(s, '#7f8c96', px - 2, py - 2, 4, 4);
  box(s, LAMP, px - 2, py - 2, 4, 1);
}

/** 설치물이 서는 순간의 호박색 고리와 먼지 */
function planted(s: Stage, x: number, g: number, k: number): void {
  shockRing(s, LAMP, x, g - 2, 14, k);
  puff(s, x - 5, g, 3, k, '#6f7079');
  puff(s, x + 5, g, 3, k, '#6f7079');
}

/** 기술병. from~to 동안 던지는 동작, shots 의 시각마다 카빈을 한 발 쏜다 */
function engineer(s: Stage, x: number, g: number, t: number, from: number, shots: readonly number[] = [], moving = false): void {
  s.soldier('engineer', x, g, t, { gun: 'carbine', moving, firing: shots.some((at) => within(t, at, at + 0.08)), act: within(t, from, from + 0.4) ? { kind: 'throw', k: ease(t, from, from + 0.3) } : null });
}

/** 벽 앞까지 와서 막힌 채 벽을 치다가 dieAt 에 쓰러지는 적 */
function piled(s: Stage, t: number, x0: number, y: number, i: number, stop: number, dieAt: number): number {
  const reach = (x0 - stop) / 16;
  if (t >= dieAt) {
    if (t - dieAt < 0.45) s.alien('chaser', stop + 6 * easeOut((t - dieAt) / 0.3), y, { act: 'die', k: (t - dieAt) / 0.45, flash: t - dieAt < 0.08 });
    return stop;
  }
  if (t < reach) s.alien('chaser', x0 - 16 * t, y, { act: 'move', k: t * 2 + hash(i) * 3 });
  else {
    const q = beat(t, 0.7, reach + hash(i) * 0.3);
    s.alien('chaser', stop - (q > 0.6 ? 1 : 0), y, q < 0.6 ? { act: 'wind', k: q / 0.6 } : { act: 'strike', k: (q - 0.6) / 0.4 });
  }
  return Math.max(stop, x0 - 16 * t);
}

/** 머리 위의 탄창 눈금: 다섯 칸 가운데 n 칸. full 이면 방금 찬 흰 테 */
function mag(s: Stage, x: number, top: number, n: number, full: boolean, t: number): void {
  const [x0, y] = [Math.round(x) - 8, Math.round(top)];
  box(s, full ? INK.white : n === 0 && beat(t, 0.2) < 0.5 ? INK.risk : INK.dark, x0 - 1, y - 1, 17, 6);
  box(s, INK.dark, x0, y, 15, 4);
  for (let i = 0; i < 5; i++) box(s, i >= n ? '#3a3326' : full ? INK.white : BRASS, x0 + i * 3, y, 2, 4);
}

/** 작은 로켓 한 발 (포탑 로켓): at 에 떠나 hit 에 닿는다. 꼬리 연기를 끈다 */
function dart(s: Stage, t: number, at: number, hit: number, x0: number, y0: number, x1: number, y1: number): void {
  const k = (t - at) / (hit - at);
  if (k <= 0 || k >= 1) return;
  for (let i = 3; i >= 1; i--) if (k - i * 0.08 > 0) puff(s, ...lob(x0, y0, x1, y1, k - i * 0.08, 10), 2, i / 4, '#8a8880');
  const [x, y] = lob(x0, y0, x1, y1, k, 10);
  const [nx, ny] = lob(x0, y0, x1, y1, k + 0.03, 10);
  s.shot('rocket', x, y, Math.atan2(ny - y, nx - x), t);
}

/** 중포탑의 포탄: 굵은 검은 알과 흰 심이 낮게 휘어 날아간다 */
function shell(s: Stage, t: number, at: number, hit: number, x0: number, y0: number, x1: number, y1: number): void {
  const k = (t - at) / (hit - at);
  if (k <= 0 || k >= 1) return;
  const [x, y] = lob(x0, y0, x1, y1, k, 14);
  const [qx, qy] = lob(x0, y0, x1, y1, Math.max(0, k - 0.12), 14);
  line(s, INK.fire, qx, qy, x, y, 1);
  box(s, INK.dark, x - 3, y - 3, 6, 6);
  box(s, '#c9ced6', x - 2, y - 2, 4, 4);
  box(s, INK.white, x - 2, y - 2, 2, 2);
}

export const ENGINEER_SCENES: readonly SceneArt[] = [
  {
    // 자동 포탑: 기술병이 던진 꾸러미가 펼쳐져 포탑이 서고, 눈금이 닳는 동안 스스로 쏜다
    id: 'engineer_turret',
    loop: 3.6,
    still: 1.7,
    draw(s, t) {
      const [ex, eg, tx, tg] = [26, 70, 64, 60];
      const [set, up, end] = [0.2, 0.8, 3.25];
      const pack = [[118, 50], [128, 66], [136, 54], [144, 72], [152, 58], [160, 68]] as const;
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 7, hitAt: up + 0.35 + i * 0.4, push: [7, 0] });
      engineer(s, ex, eg, t, set, [1.5, 2.4]);
      toss(s, t, set + 0.1, set + 0.4, ex + 2, eg - 20, tx, tg - 4);
      if (t >= set + 0.4 && t < end + 0.2) sentry(s, t, tx, tg, up, end, [126, 56], { k: ease(t, set + 0.4, up), left: 1 - ease(t, up, end + 0.2) });
      planted(s, tx, tg, ease(t, set + 0.4, up + 0.2));
      puff(s, tx, tg - 6, 6, ease(t, end + 0.2, end + 0.35 + 0.2));
      const [gx, gy] = gunTip(ex, eg);
      stream(s, gx, gy, 132, 68, t, { from: 1.5, to: 2.5, every: 0.9, spread: 4 });
    },
  },
  {
    // 어깨 포탑: 걸으면서도, 탄창을 갈아 끼우는 동안에도 등에 멘 작은 포탑이 쉬지 않고 쏜다
    id: 'engineer_shoulder_gun',
    loop: 3,
    still: 1.3,
    draw(s, t) {
      const g = 68;
      const x = 22 + t * 9;
      const [from, to] = [0.15, 2.85];
      const pack = [[110, 48], [120, 62], [128, 80], [138, 52], [146, 70], [154, 60], [162, 80]] as const;
      for (const [i, [px, py]] of pack.entries()) foe(s, px, py, t, { i, speed: 8, hitAt: 0.45 + i * 0.36, push: [7, 0] });
      const load = ease(t, 0.5, 2.3);
      s.soldier('engineer', x, g, t, { gun: 'carbine', moving: true, reload: load > 0 && load < 1 ? load : null });
      const angle = -0.12 + Math.sin(t * 2.1) * 0.2;
      shoulderGun(s, x, g, t, angle, firingAt(t, from, to, 0.1));
      const [mx, my] = shoulderTip(x, g, angle);
      stream(s, mx, my, 124, 58 + Math.sin(t * 2.1) * 16, t, { from, to, every: 0.1, spread: 10 });
      // 장전 막대: 손의 총은 쉬고 있다
      if (load > 0 && load < 1) {
        box(s, INK.dark, x + 2, g - 33, 18, 5);
        box(s, '#3a2a14', x + 3, g - 32, 16, 3);
        box(s, LAMP, x + 3, g - 32, Math.round(16 * load), 3);
      }
    },
  },
  {
    // 지향성 폭약: 적이 오는 길에 판을 심는다. 첫 적이 밟는 순간 앞쪽 부채꼴로만 터지고, 부채 밖의 적은 그대로 온다
    id: 'engineer_claymore',
    loop: 3.2,
    still: 1.72,
    draw(s, t) {
      const [ex, eg, cx, cg] = [24, 68, 70, 66];
      const [set, boom] = [0.2, 1.6];
      const [half, range] = [0.62, 50];
      if (t > boom) scorch(s, cx + 24, cg - 6, 20, 0.45 * (1 - ease(t, 2.5, 3.1)));
      if (within(t, set + 0.35, boom)) coneZone(s, cx + 3, cg - 5, 0, half, range);
      // 부채 안으로 걸어 들어오는 무리 (boom 에 닿는 자리)
      const inside = [[82, 66], [96, 56], [100, 74], [112, 62], [114, 80]] as const;
      for (const [i, [x, y]] of inside.entries()) foe(s, x + 14 * boom, y, t, { i, speed: 14, hitAt: boom + 0.02 + i * 0.03, push: [10, (y - 66) * 0.4] });
      // 부채 밖
      foe(s, 150, 42, t, { i: 7, speed: 14, hitAt: 2.55, push: [6, 0] });
      foe(s, 176, 88, t, { i: 8, speed: 14 });
      engineer(s, ex, eg, t, set, [2.5]);
      toss(s, t, set + 0.1, set + 0.35, ex + 2, eg - 20, cx, cg - 4);
      if (within(t, set + 0.35, boom)) claymore(s, cx, cg, t);
      planted(s, cx, cg, ease(t, set + 0.35, set + 0.8));
      coneBlast(s, cx + 3, cg - 5, 0, half, range, ease(t, boom, boom + 0.7));
      const [gx, gy] = gunTip(ex, eg);
      stream(s, gx, gy, 116, 36, t, { from: 2.5, to: 2.56, every: 0.5 });
    },
  },
  {
    // 쌍포탑: 꾸러미 둘이 날아가 포탑 두 대가 나란히 서고, 두 줄로 쏜다
    id: 'engineer_twin_turret',
    loop: 3.6,
    still: 1.7,
    draw(s, t) {
      const [ex, eg] = [24, 66];
      const [set, up, end] = [0.2, 0.8, 3.25];
      const spots = [[62, 50], [66, 82]] as const;
      const pack = [[116, 44], [124, 78], [130, 54], [138, 86], [144, 46], [150, 76], [158, 56], [162, 84]] as const;
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 7, hitAt: up + 0.3 + i * 0.3, push: [7, 0] });
      for (const [n, [tx, tg]] of spots.entries()) {
        if (n === 1) engineer(s, ex, eg, t, set);
        toss(s, t, set + 0.1, set + 0.4, ex + 2, eg - 20, tx, tg - 4);
        if (t >= set + 0.4 && t < end + 0.2) sentry(s, t, tx, tg, up + n * 0.08, end, [128, n ? 78 : 46], { k: ease(t, set + 0.4, up), left: 1 - ease(t, up, end + 0.2), seed: n, spread: 12 });
        planted(s, tx, tg, ease(t, set + 0.4, up + 0.2));
        puff(s, tx, tg - 6, 6, ease(t, end + 0.2, end + 0.35));
      }
    },
  },
  {
    // 자폭 장치: 눈금이 다한 포탑이 빨갛게 깜박이다가 둘러싼 무리 한가운데에서 크게 터진다
    id: 'engineer_self_destruct',
    loop: 3.4,
    still: 1.6,
    draw(s, t) {
      const [ex, eg, tx, tg] = [24, 68, 88, 62];
      const [boom, again] = [1.4, 2.7];
      if (t > boom) scorch(s, tx, tg - 2, 24, 0.5 * (1 - ease(t, 2.6, 3.2)));
      // 포탑을 둘러싸고 조여드는 무리
      const around = [[-0.3, 30], [0.5, 34], [1.5, 28], [-1.3, 30], [2.6, 34], [0.1, 46], [-0.8, 44], [3.6, 32]] as const;
      const drawFoe = (i: number): void => {
        const [a, d] = around[i];
        const far = d + (boom - Math.min(t, boom)) * 10;
        const [px, py] = [tx + Math.cos(a) * far, tg + Math.sin(a) * far * 0.7];
        if (t < boom) s.alien('chaser', px, py, { act: 'move', k: t * 1.9 + hash(i) * 3, dir: Math.cos(a) > 0 ? 4 : 0 });
        else if (t - boom < 0.45) s.alien('chaser', px + Math.cos(a) * 12 * easeOut((t - boom) / 0.3), py + Math.sin(a) * 8 * easeOut((t - boom) / 0.3), { act: 'die', k: (t - boom) / 0.45, flash: t - boom < 0.1, dir: Math.cos(a) > 0 ? 4 : 0 });
      };
      for (const i of [3, 6, 7]) drawFoe(i);
      engineer(s, ex, eg, t, again - 0.4, [0.5, 1.0]);
      if (t < boom) sentry(s, t, tx, tg, 0, boom - 0.1, [124, 58], { left: 0.32 * (1 - t / boom), every: 0.18, spread: 20 });
      else if (t >= again) turret(s, tx, tg, t, { k: ease(t, again, again + 0.5), left: 1 });
      for (const i of [0, 1, 2, 4, 5]) drawFoe(i);
      toss(s, t, again - 0.3, again, ex + 2, eg - 20, tx, tg - 4);
      planted(s, tx, tg, ease(t, again, again + 0.6));
      // 터지기 직전의 빨간 고리
      if (within(t, 0.7, boom) && beat(t, 0.2) < 0.5) ringAt(s, INK.risk, tx, tg - 4, 30, 1, 3);
      blastAt(s, tx, tg - 4, 38, ease(t, boom, boom + 0.9));
      shockRing(s, INK.fire, tx, tg - 4, 44, ease(t, boom, boom + 0.55));
    },
  },
  {
    // 탄약 상자: 포탑 곁에 상자가 놓인다. 상자 곁의 대원은 탄창이 비는 순간 곧바로 다시 차서 쉬지 않고 쏜다
    id: 'engineer_ammo_crate',
    loop: 3.4,
    still: 1.28,
    draw(s, t) {
      const [cx, cg, hx, hg] = [60, 82, 32, 86];
      const dry = [1.15, 2.6];
      const since = Math.min(...dry.map((at) => (t >= at ? t - at : 9)));
      ringAt(s, LAMP, cx, cg - 4, 34, 1, 3);
      const pack = [[112, 46], [118, 76], [126, 56], [132, 84], [140, 48], [146, 72], [154, 58], [160, 82]] as const;
      for (const [i, [x, y]] of pack.entries()) foe(s, x, y, t, { i, speed: 7, hitAt: 0.4 + i * 0.36, push: [7, 0] });
      sentry(s, t, 70, 52, 0, 3.4, [130, 50], { every: 0.2, spread: 12 });
      engineer(s, 20, 48, t, 9);
      crate(s, cx, cg);
      s.soldier('heavy', hx, hg, t, { gun: 'hmg', firing: beat(t, 0.09) < 0.5, spin: 1 });
      const [mx, my] = gunTip(hx, hg, 'mg');
      stream(s, mx, my, 132, 76, t, { from: 0, to: 3.4, every: 0.09, spread: 14, thick: true, seed: 3 });
      // 탄창 눈금: 닳다가 비는 순간 상자에서 놋쇠 줄이 닿아 가득 찬다
      const last = Math.max(0, ...dry.filter((at) => t >= at));
      const next = dry.find((at) => t < at) ?? 3.4 + dry[0];
      const n = Math.max(0, Math.ceil(5 * (1 - (t - last) / (next - last)) - 0.001));
      mag(s, hx, hg - 33, since < 0.3 ? 5 : n, since < 0.3, t);
      if (since < 0.35) {
        link(s, BRASS, cx - 2, cg - 10, hx + 2, hg - 26, t);
        shockRing(s, BRASS, hx, hg - 28, 12, since / 0.35);
        sparks(s, cx, cg - 10, since / 0.35, BRASS, 6, 8);
      }
    },
  },
  {
    // 방벽: 땅에서 강철 벽이 솟아 달려든 무리와 적의 탄을 막는다. 분대는 벽 뒤에서 쏜다
    id: 'engineer_barricade',
    loop: 3.6,
    still: 1.72,
    draw(s, t) {
      const wx = 80;
      const [up, down] = [0.35, 3.3];
      const k = ease(t, up, up + 0.4) - ease(t, down, down + 0.25);
      const volleys = [1.5, 2.45];
      for (const [i, y] of [46, 86].entries()) {
        const v = volleys.find((at) => within(t, at - 0.3, at + 0.1));
        s.alien('spitter', 146 + i * 4, y, { act: v === undefined ? 'move' : t < v ? 'wind' : 'strike', k: v === undefined ? 0 : ease(t, v - 0.3, v) });
      }
      const pack = [[124, 52, 91], [118, 64, 90], [130, 76, 91], [142, 58, 101], [146, 70, 100]] as const;
      const dies = [2.0, 2.3, 2.6, 2.85, 3.05];
      s.soldier('infantry', 40, 50, t, { gun: 'assaultRifle', firing: firingAt(t, 1.6, 3.1, 0.2) });
      barricade(s, wx, 50, wx, 64, k);
      for (const [i, [x, y, stop]] of pack.entries()) piled(s, t, x, y, i, stop, dies[i]);
      barricade(s, wx, 70, wx, 86, k);
      engineer(s, 26, 72, t, up - 0.25, [1.8, 2.4, 2.9]);
      // 벽에 막히는 주먹과 탄
      if (within(t, 1.0, dies[1])) blocked(s, wx + 5, 58, beat(t, 0.7, 0.2));
      for (const [v, at] of volleys.entries()) {
        for (const [i, y] of [46, 86].entries()) {
          const fly = ease(t, at, at + 0.3);
          const ty = i ? 76 : 52;
          if (fly > 0 && fly < 1) s.shot('plasma', lerp(138, wx + 6, fly), lerp(y - 8, ty, fly), Math.PI, t);
          blocked(s, wx + 5, ty, ease(t, at + 0.3, at + 0.65 + v * 0.01));
        }
      }
      const [ax, ay] = gunTip(40, 50);
      stream(s, ax, ay, 122, 46, t, { from: 1.6, to: 3.1, every: 0.2, spread: 16 });
      const [gx, gy] = gunTip(26, 72);
      stream(s, gx, gy, 116, 66, t, { from: 1.8, to: 3, every: 0.55, spread: 10, seed: 2 });
      if (k > 0.9) {
        box(s, INK.dark, wx - 8, 88, 16, 2);
        box(s, LAMP, wx - 7, 88, Math.round(14 * (1 - ease(t, up + 0.4, down))), 1);
      }
    },
  },
  {
    // 포탑 로켓: 포탑 위의 통에서 작은 로켓이 날아가 뒤쪽 무리를 터뜨린다. 총은 그대로 앞의 적을 쏜다
    id: 'engineer_turret_rocket',
    loop: 3.4,
    still: 1.72,
    draw(s, t) {
      const [tx, tg] = [58, 66];
      const [fire, hit] = [1.15, 1.6];
      const [bx, by] = [130, 56];
      if (t > hit) scorch(s, bx, by, 16, 0.45 * (1 - ease(t, 2.6, 3.2)));
      const back = [[-8, -6], [4, -8], [-2, 4], [10, 3], [0, 12]] as const;
      for (const [i, [dx, dy]] of back.entries()) foe(s, bx + dx + 5 * hit, by + 6 + dy, t, { i, speed: 5, hitAt: hit + hash(i) * 0.05, push: [dx * 0.5, dy * 0.3] });
      const near = [[100, 78], [108, 64], [116, 84], [122, 72]] as const;
      for (const [i, [x, y]] of near.entries()) foe(s, x, y, t, { i: i + 5, speed: 6, hitAt: 0.5 + i * 0.7, push: [7, 0] });
      engineer(s, 24, 70, t, 9, [0.9, 2.2]);
      sentry(s, t, tx, tg, 0, 3.3, [108, 72], { pod: true, every: 0.2, spread: 12 });
      // 로켓이 통을 떠나는 순간의 불빛과 연기
      if (within(t, fire, fire + 0.08)) box(s, INK.white, tx - 3, tg - 22, 6, 4);
      puff(s, tx - 8, tg - 18, 4, ease(t, fire, fire + 0.5), '#8a8880');
      dart(s, t, fire, hit, tx + 2, tg - 19, bx, by);
      blastAt(s, bx, by, 24, ease(t, hit, hit + 0.8));
      shockRing(s, INK.fire, bx, by, 26, ease(t, hit, hit + 0.45));
    },
  },
  {
    // 파편: 폭약이 터지는 순간 부채 밖으로도 밝은 파편 줄이 사방으로 뻗어, 옆과 뒤의 적까지 쓰러진다
    id: 'engineer_shrapnel',
    loop: 3.2,
    still: 1.5,
    draw(s, t) {
      const [ex, eg, cx, cg] = [22, 68, 78, 66];
      const [set, boom] = [0.15, 1.35];
      if (t > boom) scorch(s, cx + 14, cg - 6, 16, 0.45 * (1 - ease(t, 2.5, 3.1)));
      if (within(t, set + 0.35, boom)) coneZone(s, cx + 3, cg - 5, 0, 0.6, 40);
      // 부채 안 셋, 부채 밖(위·아래·먼 곳) 다섯
      const inside = [[90, 66], [104, 58], [108, 76]] as const;
      for (const [i, [x, y]] of inside.entries()) foe(s, x + 12 * boom, y, t, { i, speed: 12, hitAt: boom + 0.03, push: [9, (y - 66) * 0.4] });
      const outside = [[76, 42], [98, 40], [84, 90], [108, 92], [132, 60]] as const;
      for (const [i, [x, y]] of outside.entries()) foe(s, x + 12 * boom, y, t, { i: i + 3, speed: 12, hitAt: boom + 0.14, push: [(x - cx) * 0.2, (y - 62) * 0.3] });
      engineer(s, ex, eg, t, set);
      toss(s, t, set + 0.1, set + 0.35, ex + 2, eg - 20, cx, cg - 4);
      if (within(t, set + 0.35, boom)) claymore(s, cx, cg, t);
      coneBlast(s, cx + 3, cg - 5, 0, 0.6, 40, ease(t, boom, boom + 0.7));
      shrapnel(s, cx + 2, cg - 6, 56, ease(t, boom, boom + 0.55), 14);
      for (const [x, y] of outside) sparks(s, x, y - 8, ease(t, boom + 0.14, boom + 0.5), BRASS, 6, 8);
    },
  },
  {
    // 중포탑: 같은 모양의 큰 포탑이 굵은 포신으로 포탄을 던져, 먼 무리를 한 덩이씩 터뜨린다
    id: 'engineer_heavy_turret',
    loop: 3.8,
    still: 1.72,
    draw(s, t) {
      const [tx, tg] = [58, 68];
      const [set, up] = [0.1, 0.75];
      const fires = [1.05, 2.0, 2.95];
      const spots = [[126, 50], [118, 76], [142, 64]] as const;
      for (const [n, [x, y]] of spots.entries()) if (t > fires[n] + 0.4) scorch(s, x, y, 16, 0.45 * (1 - ease(t, 3.3, 3.75)));
      for (const [n, [x, y]] of spots.entries()) {
        for (const [i, [dx, dy]] of ([[-7, -3], [5, -5], [0, 6], [10, 4]] as const).entries()) foe(s, x + dx + 5 * (fires[n] + 0.4), y + 5 + dy, t, { i: n * 4 + i, speed: 5, hitAt: fires[n] + 0.4 + hash(i) * 0.05, push: [dx * 0.6, dy * 0.4] });
      }
      engineer(s, 22, 72, t, set);
      toss(s, t, set + 0.1, set + 0.35, 24, 52, tx, tg - 4);
      const n = fires.findIndex((at) => t < at + 0.5);
      const aim = spots[n < 0 ? 2 : n];
      const angle = Math.atan2(aim[1] - 14 - (tg - 11), aim[0] - tx);
      if (t >= set + 0.35) turret(s, tx, tg, t, { heavy: true, angle, k: ease(t, set + 0.35, up), firing: fires.some((at) => within(t, at, at + 0.1)), left: 1 - ease(t, up, 3.8) * 0.5 });
      planted(s, tx, tg, ease(t, set + 0.35, up + 0.2));
      const [mx, my] = turretTip(tx, tg, angle, true);
      for (const [i, at] of fires.entries()) {
        puff(s, mx, my, 5, ease(t, at, at + 0.4), '#8a8880');
        shockRing(s, '#8a8a96', tx, tg, 16, ease(t, at, at + 0.3));
        shell(s, t, at, at + 0.4, mx, my, spots[i][0], spots[i][1]);
        blastAt(s, spots[i][0], spots[i][1], 26, ease(t, at + 0.4, at + 1.2));
      }
    },
  },
  {
    // 줄폭약: 줄에 꿴 폭약 다섯 개가 무리 속으로 뻗어 나가 심기고, 가까운 것부터 차례로 터진다
    id: 'engineer_line_charge',
    loop: 3.4,
    still: 1.86,
    draw(s, t) {
      const [ex, eg] = [22, 66];
      const [set, laid, boom, gap] = [0.2, 0.75, 1.5, 0.15];
      const at = (j: number): readonly [number, number] => [62 + j * 21, 66 + (j % 2 ? 3 : -3)];
      for (let j = 0; j < 5; j++) if (t > boom + j * gap) scorch(s, at(j)[0], at(j)[1], 12, 0.45 * (1 - ease(t, 2.7, 3.3)));
      // 줄
      const reach = ease(t, set + 0.1, laid);
      if (reach > 0 && t < boom + 4 * gap) {
        const end = lerp(ex + 14, 148, reach);
        line(s, INK.dark, ex + 14, eg - 5, end, 67, 3);
        for (let x = ex + 14; x < end; x += 4) box(s, LAMP, x, lerp(eg - 6, 66, (x - ex - 14) / (148 - ex - 14)), 2, 1);
      }
      const pack = [[60, 54], [70, 78], [84, 58], [90, 80], [100, 52], [110, 76], [120, 60], [128, 82], [140, 56], [148, 74]] as const;
      for (const [i, [x, y]] of pack.entries()) {
        const j = Math.min(4, Math.max(0, Math.round((x - 62) / 21)));
        foe(s, x + 4 * (boom + j * gap), y, t, { i, speed: 4, hitAt: boom + j * gap + 0.03, push: [0, (y - 66) * 0.5] });
      }
      engineer(s, ex, eg, t, set);
      for (let j = 0; j < 5; j++) {
        const [x, y] = at(j);
        if (reach * 126 > x - ex - 14 && t < boom + j * gap) satchel(s, x, y, t, j);
        blastAt(s, x, y - 2, 19, ease(t, boom + j * gap, boom + j * gap + 0.75));
      }
    },
  },
  {
    // 걷는 포탑: 포탑이 네 다리로 분대 곁을 따라 걸으며 쏜다 (세워 두고 떠나지 않는다)
    id: 'engineer_walking_turret',
    loop: 3.2,
    still: 1.5,
    draw(s, t) {
      const dx = t * 10;
      const [tx, tg] = [48 + dx, 58];
      // 지나온 발자국
      s.globalAlpha = 0.5;
      for (let x = 40; x < tx - 8; x += 6) box(s, '#3c3e4e', x, tg + (Math.round(x / 6) % 2 ? 1 : -2), 2, 1);
      s.globalAlpha = 1;
      const pack = [[122, 46], [132, 62], [140, 80], [150, 52], [158, 70], [166, 58]] as const;
      for (const [i, [x, y]] of pack.entries()) foe(s, x + 8, y, t, { i, speed: 5, hitAt: 0.5 + i * 0.45, push: [7, 0] });
      sentry(s, t, tx, tg, 0.2, 3.1, [132, 58], { legs: t * 3, every: 0.18, spread: 18 });
      puff(s, tx - 8, tg + 1, 3, beat(t, 0.5), '#6f7079');
      s.soldier('infantry', 16 + dx, 84, t, { gun: 'assaultRifle', moving: true });
      engineer(s, 24 + dx, 70, t, 9, [], true);
    },
  },
  {
    // 지뢰밭: 걸어온 자리마다 지뢰가 남고, 뒤쫓아 오던 적이 차례로 밟아 터진다
    id: 'engineer_minefield',
    loop: 3.4,
    still: 2.24,
    draw(s, t) {
      const g = 66;
      const x = 30 + t * 20;
      /** j 번째 지뢰: 떨구는 시각과 자리 */
      const drop = (j: number): readonly [number, number, number] => [0.2 + j * 0.45, 28 + 9 * j, g + (j % 2 ? 4 : -2)];
      /** 뒤쫓는 적 i 가 j 번째 지뢰를 밟는 시각 */
      const booms = [0, 1, 2].map((i) => (drop(i)[1] + 8 + i * 16) / 30);
      for (const [i, at] of booms.entries()) if (t > at) scorch(s, drop(i)[1], drop(i)[2], 10, 0.4);
      for (let j = 0; j < 8; j++) {
        const [at, mx, my] = drop(j);
        if (t < at || (j < 3 && t >= booms[j])) continue;
        landmine(s, mx, my, t, t > at + 0.25, j);
        shockRing(s, LAMP, mx, my, 8, ease(t, at, at + 0.3));
      }
      for (const [i, at] of booms.entries()) foe(s, -8 - i * 16, g + (i % 2 ? 5 : -1), t, { i, speed: -30, dir: 0, hitAt: at, push: [0, -4] });
      for (const [i, [px, py]] of ([[150, 50], [158, 80]] as const).entries()) foe(s, px, py, t, { i: i + 4, speed: 3, hitAt: 1.0 + i * 1.3, push: [6, 0] });
      engineer(s, x, g, t, 9, [0.95, 2.25], true);
      const [gx, gy] = gunTip(x, g);
      for (const [i, at] of [0.95, 2.25].entries()) stream(s, 30 + at * 20 + (gx - x), gy, 146, i ? 72 : 42, t, { from: at, to: at + 0.05, every: 0.5 });
      for (const [i, at] of booms.entries()) {
        blastAt(s, drop(i)[1], drop(i)[2] - 2, 16, ease(t, at, at + 0.7));
        shockRing(s, INK.fire, drop(i)[1], drop(i)[2], 16, ease(t, at, at + 0.4));
      }
    },
  },
];

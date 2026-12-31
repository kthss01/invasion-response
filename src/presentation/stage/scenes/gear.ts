// 소형 장비의 "언제 쓰나" 장면 (items.ts 의 slot 'item', id 는 gear_<장비 id>). 이름과 수치는 [잠정]이다.
// 장비를 고르는 화면에서 글보다 먼저 보인다. 한 장면은 [곤란한 상황] → [장비를 씀] → [좋아진 결과] 순서다.
// 이 파일은 던지거나 눌러 쓰는 장비와 사격 장비, gearGuard.ts 는 막고 버티고 회복하는 장비다.
import { INK, beam, beat, blastAt, bolt, box, cellsBar, ease, easeOut, firingAt, foe, guardRing, gunTip, hash, lerp, line, lob, pellets, puff, pushArrow, ringAt, scorch, shockRing, smooth, sparks, speedLines, stream, stunStars, targetMark, tracer, within, type SceneArt, type Stage } from '../stage';
import { GUARD_SCENES } from './gearGuard';
import { ACID, ACID_DEEP, STIM, TAU, TEAL, acidBlast, acidShot, assault, can, check, fallen, firingIn, glint, heavy, iconPop, medBox, noSign, oval, pips, question, riseUp, sniper, stand, support, syringe, timerBar, volley, waves, type Icon, type Shots } from './gearKit';

/** 추적체의 머리 위 (별·물음표를 띄우는 높이) */
const HEAD = 24;

// ─── 이 파일의 작은 그림 ───────────────────────────────────────────

/** 조준경: 둥근 렌즈와 십자선 */
const lens: Icon = (s, x, y) => {
  box(s, INK.dark, x - 5, y - 5, 11, 11);
  oval(s, INK.allyLight, x, y, 4, 4, 1, 0);
  box(s, INK.white, x - 2, y, 5, 1);
  box(s, INK.white, x, y - 2, 1, 5);
};

/** 감지기: 작은 상자와 안테나, 퍼지는 호 */
const sensor: Icon = (s, x, y) => {
  box(s, INK.dark, x - 4, y - 2, 9, 7);
  box(s, INK.steel, x - 3, y - 1, 7, 5);
  box(s, INK.ally, x - 2, y, 3, 3);
  box(s, INK.white, x + 2, y - 5, 1, 4);
  box(s, INK.allyLight, x + 4, y - 6, 1, 1);
  box(s, INK.allyLight, x + 5, y - 5, 1, 2);
};

/** 추진 장치: 등짐과 두 줄 분사 */
const thruster: Icon = (s, x, y) => {
  box(s, INK.dark, x - 4, y - 4, 9, 9);
  box(s, INK.steel, x - 3, y - 3, 7, 5);
  box(s, INK.spark, x - 3, y + 2, 2, 2);
  box(s, INK.spark, x + 2, y + 2, 2, 2);
  box(s, INK.white, x - 3, y - 3, 7, 1);
};

/** 충격기: 두 갈래 집게와 불꽃 */
const stunner: Icon = (s, x, y) => {
  box(s, INK.dark, x - 5, y - 3, 11, 7);
  box(s, INK.steel, x - 4, y - 1, 5, 3);
  box(s, INK.white, x + 1, y - 2, 3, 1);
  box(s, INK.white, x + 1, y + 2, 3, 1);
  box(s, INK.spark, x + 4, y, 1, 1);
};

/** 벽 한 토막 (위에서 본 담). 윗면은 밝고 앞면은 어둡다 */
function wall(s: Stage, x: number, y0: number, y1: number): void {
  box(s, INK.dark, x - 1, y0 - 1, 10, y1 - y0 + 8);
  box(s, '#3c4350', x, y0, 8, y1 - y0);
  box(s, '#4d5665', x, y0, 8, 2);
  box(s, '#2a2f3a', x, y1, 8, 6);
  for (let y = y0 + 9; y < y1; y += 9) box(s, '#2f3541', x, y, 8, 1);
}

/** 적의 체력 막대: mark 아래로 내려가면 노랗게 바뀐다 (제압할 수 있다) */
function foeBar(s: Stage, x: number, y: number, k: number, mark: number): void {
  const [x0, w] = [Math.round(x) - 10, 20];
  box(s, INK.dark, x0 - 1, y - 1, w + 2, 5);
  box(s, '#3a1a20', x0, y, w, 3);
  box(s, k <= mark ? INK.target : INK.risk, x0, y, Math.max(1, Math.round(w * k)), 3);
  box(s, INK.white, x0 + Math.round(w * mark), y - 2, 1, 7);
}

/** 한 발에 쓰러지는 적: at 까지 (x, g) 에 서 있다가 맞고 쓰러진다. 살아 있는지를 돌려준다 */
function dropAt(s: Stage, x: number, g: number, t: number, at: number, o: { look?: Parameters<Stage['alien']>[0]; k?: number; act?: 'move' | 'wind' | 'hurt'; dir?: number; push?: number } = {}): boolean {
  const look = o.look ?? 'chaser';
  if (t < at) {
    s.alien(look, x, g, { act: o.act ?? 'move', k: o.k ?? 0, dir: o.dir });
    return true;
  }
  const since = t - at;
  if (since < 0.45) s.alien(look, x + (o.push ?? 6) * easeOut(since / 0.3), g, { act: 'die', k: since / 0.45, flash: since < 0.08, dir: o.dir });
  return false;
}

// ─── 탄창 견주기 (확장 탄창) ───────────────────────────────────────

/** 한 줄: 탄창 size 발을 다 쏘면 장전한다. 줄지어 오는 적 여섯 */
function magLane(s: Stage, t: number, g: number, size: number, n: number): void {
  const x = 34;
  const shotAt = (i: number): number => 0.4 + 0.3 * i;
  /** 첫 탄창으로 잡는 수. 나머지는 장전이 끝난 뒤에 잡는다 */
  const [reload0, reload1] = size >= 6 ? [2.3, 3.3] : [shotAt(size - 1) + 0.15, 3.0];
  const late = [3.1, 3.35];
  const killAt = (i: number): number => (i < size ? shotAt(i) : late[i - size]);
  let hurtAt = 9;
  const [tx, ty] = gunTip(x, g, 'rifle');
  for (let i = 5; i >= 0; i--) {
    const enter = shotAt(i) - 2;
    const fx = Math.max(x + 18 + (i - 4) * 9 * (i >= size ? 1 : 0), 170 - 40 * (t - enter));
    const reached = enter + (170 - (x + 18 + (i - 4) * 9)) / 40;
    if (i >= size && i === 4) hurtAt = reached + 0.3;
    if (t < killAt(i)) {
      const waiting = i >= size && t >= reached;
      const cyc = beat(t, 0.55, reached);
      s.alien('chaser', fx, g, waiting ? { act: cyc < 0.55 ? 'wind' : 'strike', k: cyc < 0.55 ? cyc / 0.55 : (cyc - 0.55) / 0.45 } : { act: 'move', k: t * 3 + i * 0.4 });
    } else dropAt(s, fx, g, t, killAt(i));
    tracer(s, tx, ty, Math.max(x + 18, 170 - 40 * (killAt(i) - enter)) - 2, g - 9, ease(t, killAt(i) - 0.1, killAt(i)));
  }
  const reloading = within(t, reload0, reload1);
  const fired = [0, 1, 2, 3, 4, 5].filter((i) => t >= killAt(i) - 0.1);
  const ammo = t >= reload1 ? size - fired.filter((i) => killAt(i) > reload1).length : Math.max(0, size - fired.length);
  const hurt = size < 6 && t >= hurtAt;
  s.soldier('support', x, g, t, { gun: 'assaultRifle', n, firing: fired.some((i) => within(t, killAt(i) - 0.12, killAt(i) - 0.02)), reload: reloading ? ease(t, reload0, reload1) : null, hitFlash: within(t, hurtAt, hurtAt + 0.1) });
  cellsBar(s, x, g, hurt ? 2 : 3, 3, { lost: ease(t, hurtAt, hurtAt + 0.5) });
  guardRing(s, x, g, ease(t, hurtAt, hurtAt + 0.35), 'lost');
  pips(s, x, g - 31, ammo, size, size >= 6 ? INK.ally : INK.dark);
  if (reloading) timerBar(s, x, g - 37, size * 3, 1 - ease(t, reload0, reload1), STIM);
}

// ─── 장면 ─────────────────────────────────────────────────────────

export const GEAR_SCENES: readonly SceneArt[] = [
  {
    // 구급 키트: 쓰러진 대원에게 무리가 다가온다 → 상자를 던져 준다 → 일어나 체력 칸이 차고 함께 쏜다
    id: 'gear_medkit',
    loop: 3.4,
    still: 1.78,
    draw(s, t) {
      const [toss, heal, up] = [0.8, 1.2, 1.55];
      const hurt = assault(70, 62);
      const medic = support(lerp(20, 40, smooth(ease(t, 0.1, toss))), 72);
      const gunner = heavy(28, 46);
      const pack = [[112, 58], [124, 70], [130, 50], [142, 62], [150, 76], [156, 52]] as const;
      const kills = [0.7, 1.45, 2.05, 2.4, 2.75, 3.05];
      waves(s, t, 3.4, (tt) => {
        for (const [i, [x, y]] of pack.entries()) foe(s, x, y, tt, { i, speed: 8, hitAt: kills[i], push: [7, 0] });
      });
      const far: Shots = [0, 1, 2].map((i) => [kills[i], pack[i][0] - 8 * kills[i], pack[i][1] - 9] as const);
      stand(s, gunner, t, { firing: firingIn(t, far) });
      if (t < up) {
        fallen(s, hurt, t);
        if (beat(t, 0.4) < 0.5) ringAt(s, INK.risk, hurt.x, hurt.g - 4, 13, 1, 2);
      } else stand(s, hurt, t, { firing: [3, 4, 5].some((i) => within(t, kills[i] - 0.12, kills[i])) });
      stand(s, medic, t, { moving: within(t, 0.1, toss), act: within(t, toss, heal) ? { kind: 'throw', k: ease(t, toss, heal) } : within(t, heal, up) ? { kind: 'heal', k: ease(t, heal, up) } : null });
      cellsBar(s, hurt.x, hurt.g, t < up ? 0 : 2, 4);
      volley(s, gunner, t, far);
      const [gx, gy] = gunTip(hurt.x, hurt.g, 'shotgun');
      for (const i of [3, 4, 5]) {
        const [ex, ey] = [pack[i][0] - 8 * kills[i], pack[i][1] - 9];
        pellets(s, gx, gy, Math.atan2(ey - gy, ex - gx), ease(t, kills[i] - 0.12, kills[i] + 0.1), { n: 5, spread: 0.4, range: Math.hypot(ex - gx, ey - gy) });
      }
      const k = ease(t, toss + 0.1, heal);
      if (k > 0 && k < 1) medBox(s, ...(lob(medic.x + 4, medic.g - 20, hurt.x, hurt.g - 8, k, 14).map(Math.round) as [number, number]));
      if (within(t, heal, up)) {
        medBox(s, hurt.x, hurt.g - 12);
        shockRing(s, INK.safe, hurt.x, hurt.g - 6, 16, ease(t, heal, up));
      }
      riseUp(s, hurt.x, hurt.g, ease(t, up, up + 0.75));
    },
  },
  {
    // 수류탄: 무리가 길을 막았다 → 한가운데에 던진다 → 가운데는 쓰러지고 나머지는 양옆으로 밀려 비틀거린다 → 열린 길로 분대가 나간다
    id: 'gear_grenade',
    loop: 3.4,
    still: 1.22,
    draw(s, t) {
      const [toss, boom, go, end] = [0.3, 0.95, 1.5, 2.9];
      const [cx, cy] = [104, 64];
      const pack = [[88, 52], [90, 76], [94, 64], [100, 46], [102, 58], [104, 70], [106, 82], [112, 62], [114, 50], [116, 74], [124, 58], [126, 70]] as const;
      const horde = (tt: number, upper: boolean): void => {
        for (const [i, [x, y]] of pack.entries()) {
          if (y < cy !== upper) continue;
          const [dx, dy] = [x - 3 - cx, y - cy];
          const near = Math.hypot(dx, dy) < 11;
          const side = dy < 0 || (dy === 0 && i % 2 === 0) ? -1 : 1;
          const at = foe(s, x, y, tt, { i, speed: 3, hitAt: boom + 0.02, kill: near, push: near ? [dx, dy] : [dx * 0.35, side * Math.max(6, 21 - Math.abs(dy))], stun: 3 });
          if (!near && tt > boom + 0.3) stunStars(s, at.x, at.ground - HEAD, tt + i);
        }
      };
      if (t > boom) scorch(s, cx, cy, 15, 0.5 * (1 - ease(t, 2.9, 3.4)));
      waves(s, t, 3.4, (tt) => horde(tt, true));
      const run = 84 * smooth(ease(t, go, end));
      const lane = smooth(ease(t, go, go + 0.6));
      const moving = within(t, go, end);
      const squad = [support(18 + run, lerp(50, 58, lane)), assault(38 + run, 64), heavy(18 + run, lerp(80, 71, lane))];
      for (const [i, m] of squad.entries()) stand(s, m, t, { moving, act: i === 0 && within(t, toss, toss + 0.4) ? { kind: 'throw', k: ease(t, toss, toss + 0.4) } : null });
      if (moving) speedLines(s, squad[1].x, squad[1].g, t);
      waves(s, t, 3.4, (tt) => horde(tt, false));
      const k = ease(t, toss + 0.15, boom);
      if (k > 0 && k < 1) s.shot('grenade', ...lob(22, 30, cx, cy, k, 18), k * 6, t);
      blastAt(s, cx, cy, 30, ease(t, boom, boom + 0.8));
      for (const dy of [-1, 1]) for (const dx of [-10, 6]) pushArrow(s, cx + dx, cy + dy * 12, 0, dy, ease(t, boom + 0.05, boom + 0.6));
    },
  },
  {
    // 섬광탄: 무리가 덮치려 한다 → 눈앞에서 터진다 → 모두 별을 띄우고 멈춘 사이 하나씩 쏘아 쓰러뜨린다
    id: 'gear_flashbang',
    loop: 3.6,
    still: 1.5,
    draw(s, t) {
      const [toss, pop] = [0.35, 0.9];
      const [cx, cy] = [94, 58];
      const squad = [support(24, 48), assault(40, 64), heavy(24, 80)];
      const pack = [[72, 50], [78, 70], [90, 58], [94, 80], [102, 46], [108, 66], [118, 54], [122, 76]] as const;
      const killAt = (i: number): number => pop + 0.4 + i * 0.24;
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y]] of pack.entries()) {
          if (tt < pop) s.alien('chaser', x + 60 * (pop - tt), y, tt < pop - 0.25 ? { act: 'move', k: tt * 5 + i * 0.3 } : { act: 'wind', k: ease(tt, pop - 0.25, pop) });
          else if (dropAt(s, x, y, tt, killAt(i), { act: 'hurt' })) stunStars(s, x, y - HEAD, tt + i * 0.2);
        }
      });
      const shots = squad.map((_, m): Shots => pack.flatMap(([x, y], i) => (i % 3 === m ? [[killAt(i), x, y - 9] as const] : [])));
      for (const [i, m] of squad.entries()) stand(s, m, t, { firing: firingIn(t, shots[i]), act: i === 1 && within(t, toss, toss + 0.4) ? { kind: 'throw', k: ease(t, toss, toss + 0.4) } : null });
      for (const [i, m] of squad.entries()) volley(s, m, t, shots[i]);
      const k = ease(t, toss + 0.12, pop);
      if (k > 0 && k < 1) can(s, ...lob(44, 44, cx, cy, k, 16), INK.white);
      // 섬광: 화면을 덮는 흰빛이 한순간, 이어서 뻗는 빛살
      const f = ease(t, pop, pop + 0.7);
      if (f > 0 && f < 1) {
        s.globalAlpha = f < 0.14 ? 1 : (1 - f) * 0.5;
        s.disc(INK.white, cx, cy, f < 0.14 ? 52 : 20 * (1 - f));
        s.globalAlpha = 1 - f;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + 0.2;
          const [r0, r1] = [10 + f * 20, 22 + f * 44 + (i % 2) * 8];
          line(s, i % 2 ? INK.target : INK.white, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.8, 1);
        }
        s.globalAlpha = 1;
      }
      shockRing(s, INK.white, cx, cy, 62, ease(t, pop, pop + 0.6));
    },
  },
  {
    // 조준경: 닿지 않는 먼 적이 쏘아 댄다 → 조준경으로 사거리가 늘어난다 → 멀리 있는 적을 하나씩 정확히 맞힌다
    id: 'gear_scope',
    loop: 3.2,
    still: 1.4,
    draw(s, t) {
      const me = sniper(28, 64);
      const [on, r0, r1] = [0.85, 62, 114];
      const [tx, ty] = gunTip(me.x, me.g, 'sniper');
      const far = [[132, 46, 1.4, 'spitter'], [138, 78, 2.0, 'spitter'], [150, 60, 2.6, 'chaser']] as const;
      const reach = lerp(r0, r1, easeOut(ease(t, on, on + 0.4)));
      // 닿는 거리: 옅은 고리가 원래, 하늘색 고리가 조준경을 단 뒤
      ringAt(s, '#5a6270', me.x, me.g - 6, r0, 1, 3);
      if (t >= on) ringAt(s, INK.ally, me.x, me.g - 6, reach, 2, 2);
      for (const [i, [x, y, at, look]] of far.entries()) {
        const spit = i === 0 && t < 0.3 ? { act: 'wind' as const, k: ease(t, 0, 0.3) } : {};
        const alive = dropAt(s, i === 2 ? x - 4 * Math.min(t, at) : x, y, t, at, { look, k: i === 2 ? t * 2 : 0, ...spit });
        if (alive && t > at - 0.45 && t > on + 0.3) targetMark(s, i === 2 ? x - 4 * t : x, y - 9, 8, t);
      }
      stand(s, me, t, { firing: within(t, 0.3, 0.38) || far.some(([, , at]) => within(t, at - 0.08, at)), hitFlash: within(t, 0.62, 0.72) });
      cellsBar(s, me.x, me.g, t < 0.62 ? 3 : 2, 3, { lost: ease(t, 0.62, 1.1) });
      guardRing(s, me.x, me.g, ease(t, 0.62, 0.95), 'lost');
      // 적의 탄은 닿고, 내 탄은 닿지 못하고 떨어진다
      const fly = ease(t, 0.3, 0.62);
      if (fly > 0 && fly < 1) s.shot('plasma', lerp(124, me.x + 6, fly), lerp(36, me.g - 10, fly), Math.PI, t);
      tracer(s, tx, ty, me.x + r0 * 0.96, me.g - 6 - r0 * 0.26, ease(t, 0.3, 0.5));
      puff(s, me.x + r0 * 0.96, me.g - 6 - r0 * 0.26, 4, ease(t, 0.5, 0.9));
      if (within(t, 0.5, 0.85)) question(s, me.x + r0 * 0.96, me.g - 16 - r0 * 0.26, INK.risk);
      for (const [i, [x, y, at]] of far.entries()) beam(s, tx, ty, i === 2 ? x - 4 * at : x, y - 9, ease(t, at - 0.06, at + 0.3));
      iconPop(s, me.x, me.g, ease(t, on, on + 0.8), lens);
      if (within(t, on, on + 0.3)) glint(s, tx - 6, ty - 3, 3);
    },
  },
  {
    // 확장 탄창: 위는 보통 탄창(네 발), 아래는 확장 탄창(여섯 발). 위는 장전하는 사이 붙은 적에게 맞고, 아래는 끊기지 않고 다 잡는다
    id: 'gear_extended_mag',
    loop: 3.6,
    still: 2.05,
    draw(s, t) {
      for (let x = 2; x < 160; x += 5) box(s, '#2c2e3c', x, 48, 3, 1);
      magLane(s, t, 40, 4, 0);
      magLane(s, t, 84, 6, 1);
      if (t < 0.6 && beat(t, 0.3) < 0.6) for (const i of [4, 5]) box(s, INK.white, 34 - 8 + i * 3, 84 - 32, 2, 6);
    },
  },
  {
    // 제압 충격기: 정예의 체력을 깎아 표시 아래로 내린다 → 다가가 충격을 준다 → 죽이지 않고 묶어 사로잡는다
    id: 'gear_stun_device',
    loop: 3.4,
    still: 1.75,
    draw(s, t) {
      const [low, zap, bound] = [1.0, 1.5, 1.95];
      const [ex, eg] = [112, 64];
      const gunner = heavy(24, 48);
      const me = assault(lerp(36, 86, smooth(ease(t, low, zap))), lerp(74, 66, smooth(ease(t, low, zap))));
      const hp = t < low ? lerp(0.62, 0.2, ease(t, 0.15, low)) : 0.2;
      const caught = t >= bound;
      s.alien('trooper', ex + (t < low ? 6 - 6 * ease(t, 0, low) : 0), eg, caught || within(t, zap, bound) ? { act: 'hurt', k: 0, flash: within(t, zap, bound) && beat(t, 0.12) < 0.5 } : t < low ? { act: 'move', k: t * 1.6 } : { act: 'hurt', k: ease(t, low, low + 0.3) });
      stand(s, gunner, t, { firing: firingAt(t, 0.15, low - 0.05, 0.12) });
      stand(s, me, t, { moving: within(t, low, zap), act: within(t, zap, bound) ? { kind: 'hit', k: ease(t, zap, bound) } : null });
      const [tx, ty] = gunTip(gunner.x, gunner.g, 'mg');
      stream(s, tx, ty, ex - 4, eg - 14, t, { from: 0.15, to: low - 0.1, every: 0.12, spread: 8, thick: true });
      sparks(s, ex - 6, eg - 14, beat(t, 0.24), INK.fire, t < low ? 5 : 0, 6);
      foeBar(s, ex, eg - 44, hp, 0.25);
      if (within(t, low, zap) && beat(t, 0.25) < 0.6) targetMark(s, ex, eg - 14, 13, t);
      if (within(t, zap, bound)) {
        bolt(s, me.x + 10, me.g - 12, ex - 6, eg - 16, Math.floor(t * 14));
        bolt(s, me.x + 10, me.g - 10, ex - 4, eg - 8, Math.floor(t * 14) + 5);
        sparks(s, ex - 4, eg - 14, beat(t, 0.2), INK.spark, 8, 12);
      }
      iconPop(s, me.x, me.g, ease(t, zap - 0.1, zap + 0.7), stunner);
      if (caught) {
        // 묶는 띠 둘과 별, 떠오르는 체크표
        const sq = 1 - easeOut(ease(t, bound, bound + 0.25));
        for (const dy of [-20, -9]) {
          oval(s, INK.dark, ex, eg + dy + 1, 13 + sq * 8, 4 + sq * 3, 2, 0);
          oval(s, INK.target, ex, eg + dy, 13 + sq * 8, 4 + sq * 3, 2, 1);
        }
        stunStars(s, ex, eg - 36, t);
        if (t > bound + 0.25) check(s, ex + 16, eg - 34 - easeOut(ease(t, bound + 0.25, bound + 0.6)) * 4);
      }
      shockRing(s, INK.target, ex, eg - 12, 26, ease(t, bound, bound + 0.5));
    },
  },
  {
    // 반응 촉진제: 쫓아오는 무리가 따라붙는다 → 주사 → 분대 모두가 오래 빨라져 무리가 점점 뒤로 처진다
    id: 'gear_reflex_stim',
    loop: 3.6,
    still: 2.0,
    draw(s, t) {
      const on = 0.9;
      const fast = t >= on;
      /** 분대가 달린 거리 (바닥 줄무늬가 그만큼 뒤로 흐른다) */
      const dist = t < on ? 34 * t : 34 * on + 80 * (t - on);
      for (let i = 0; i < 9; i++) {
        const x = ((((i * 37 + 20 - dist) % 190) + 190) % 190) - 15;
        box(s, '#2c2e3c', x, 44 + ((i * 17) % 42), fast ? 12 : 5, 1);
      }
      const lead = t < on ? 34 + 26 * t : 34 + 26 * on - 30 * (t - on);
      const pack = [[0, 52], [-8, 66], [-2, 80], [-16, 58], [-20, 74], [-30, 50], [-32, 66], [-38, 82]] as const;
      for (const [i, [dx, y]] of pack.entries()) {
        const near = !fast && dx > -10 && t > on - 0.3;
        s.alien(i % 3 === 0 ? 'runner' : 'chaser', lead + dx, y, near ? { act: 'wind', k: ease(t, on - 0.3, on), dir: 0 } : { act: 'move', k: t * 3.2 + i * 0.3, dir: 0 });
      }
      const squad = [sniper(88, 50), support(108, 58), assault(84, 70), heavy(104, 80)];
      // 걸음이 빨라진 만큼 화면에서도 조금 앞으로 나간다
      const ahead = 22 * smooth(ease(t, on, on + 1.2));
      if (fast) for (const m of squad) shockRing(s, STIM, m.x + ahead, m.g - 3, 12, ease(t, on, on + 0.5));
      for (const [i, m] of squad.entries()) s.soldier(m.cls, m.x + ahead, m.g, t * (fast ? 1.5 : 1), { gun: m.gun, moving: true, n: i });
      if (fast) {
        for (const [i, m] of squad.entries()) {
          speedLines(s, m.x + ahead, m.g, t + i * 0.07, 1, i % 2 ? STIM : INK.white);
          // 머리 위의 호박색 화살표 (빨라졌다)
          const [ax, ay] = [Math.round(m.x + ahead), Math.round(m.g - 30 - beat(t, 0.5, i * 0.12) * 3)];
          box(s, INK.dark, ax - 3, ay - 1, 7, 5);
          box(s, STIM, ax - 2, ay + 1, 5, 1);
          box(s, STIM, ax - 1, ay, 3, 1);
          box(s, STIM, ax, ay - 1, 1, 1);
          box(s, STIM, ax - 1, ay + 2, 3, 1);
        }
        timerBar(s, 80, 6, 60, 1 - (t - on) / 9, STIM);
      }
      iconPop(s, squad[1].x + ahead, squad[1].g, ease(t, on - 0.15, on + 0.7), syringe(STIM));
    },
  },
  {
    // 투척탄: 수류탄으로는 모자란 큰 무리 → 녹색 산이 크게 터진다 → 큰 적까지 녹고 둘레는 멀리 밀려난다
    id: 'gear_alien_grenade',
    loop: 3.4,
    still: 1.3,
    draw(s, t) {
      const [toss, boom] = [0.3, 1.0];
      const [cx, cy] = [110, 62];
      const squad = [support(18, 50), assault(34, 64), heavy(18, 80)];
      const pack = [[84, 50], [86, 74], [92, 62], [96, 42], [98, 82], [102, 54], [104, 72], [118, 46], [120, 78], [124, 60], [130, 50], [132, 72], [142, 62], [144, 44]] as const;
      const late: Shots = [[2.2, 146, 28], [2.5, 152, 62], [2.8, 148, 80]];
      if (t > boom) {
        // 남은 산 웅덩이가 끓는다
        s.globalAlpha = 0.34 * (1 - ease(t, 2.8, 3.4));
        for (let i = 0; i < 6; i++) s.disc(ACID_DEEP, cx + (hash(i + 3) - 0.5) * 44, cy + (hash(i + 13) - 0.5) * 26, 9 + hash(i) * 6);
        s.globalAlpha = 1 - ease(t, 2.8, 3.4);
        for (let i = 0; i < 8; i++) if (beat(t, 0.5, hash(i) * 0.5) < 0.4) box(s, ACID, cx + (hash(i + 23) - 0.5) * 50, cy + (hash(i + 33) - 0.5) * 30, 2, 1);
        s.globalAlpha = 1;
      }
      waves(s, t, 3.4, (tt) => {
        for (const [i, [x, y]] of pack.entries()) {
          const [dx, dy] = [x - 3 - cx, y - cy];
          const d = Math.hypot(dx, dy) || 1;
          const near = d < 21;
          const at = foe(s, x, y, tt, { i, speed: 3, hitAt: boom + 0.02, kill: near || i >= 11, push: near ? [dx * 0.4, dy * 0.4] : [(dx / d) * 30, (dy / d) * 26], stun: 3 });
          if (at.alive && tt > boom + 0.3) stunStars(s, at.x, at.ground - HEAD, tt + i);
        }
        foe(s, cx + 6, cy + 6, tt, { look: 'brute', i: 20, speed: 3, hitAt: boom + 0.04, push: [5, 0] });
      });
      for (const [i, m] of squad.entries()) stand(s, m, t, { firing: i === 2 && firingIn(t, late), act: i === 1 && within(t, toss, toss + 0.4) ? { kind: 'throw', k: ease(t, toss, toss + 0.4) } : null });
      const k = ease(t, toss + 0.15, boom);
      if (k > 0 && k < 1) {
        for (const back of [0.16, 0.08]) if (k > back) box(s, ACID, ...(lob(38, 44, cx, cy, k - back, 24).map(Math.round) as [number, number]), 2, 2);
        acidShot(s, ...lob(38, 44, cx, cy, k, 24), 3);
      }
      acidBlast(s, cx, cy, 44, ease(t, boom, boom + 0.9));
      shockRing(s, ACID, cx, cy, 58, ease(t, boom, boom + 0.6));
    },
  },
  {
    // 추진 보조 장치: 무리의 벽에 막혔다 → 한 번에 튀어 나간다 → 길의 무리는 옆으로 밀리고 분대는 건너편에 있다
    id: 'gear_thrust_pack',
    loop: 2.9,
    still: 1.08,
    draw(s, t) {
      const [go, land] = [0.9, 1.25];
      const k = easeOut(ease(t, go, land));
      const jump = 106 * k;
      const base = [support(20, 52), assault(32, 66), heavy(18, 80)];
      const pack = [[62, 50], [66, 70], [70, 84], [74, 58], [80, 44], [82, 76], [88, 62], [92, 50], [96, 82], [100, 68], [106, 56], [110, 76], [116, 46]] as const;
      const horde = (tt: number, upper: boolean): void => {
        for (const [i, [x, y]] of pack.entries()) {
          if (y < 66 !== upper) continue;
          const hit = go + 0.06 + ((land - go) * 0.5 * (x - 50)) / 70;
          const at = foe(s, x + 4, y, tt, { i, speed: 4, hitAt: hit, kill: false, push: [4, y < 66 ? -15 : 15], stun: 3 });
          if (tt > hit + 0.25) stunStars(s, at.x, at.ground - HEAD, tt + i);
        }
      };
      // 지나간 자리의 빛줄기
      if (t > go) {
        s.globalAlpha = 0.85 * (1 - ease(t, land, land + 0.6));
        for (const m of base) {
          box(s, INK.spark, m.x - 6, m.g - 14, jump, 7);
          box(s, INK.white, m.x - 6, m.g - 12, jump, 3);
          for (let x = 0; x < jump; x += 6) box(s, INK.allyLight, m.x - 6 + x, m.g - 16 + ((x / 6) % 2) * 10, 4, 1);
        }
        s.globalAlpha = 1;
      }
      waves(s, t, 2.9, (tt) => horde(tt, true));
      for (const [i, m] of base.entries()) {
        const x = m.x + jump;
        if (within(t, go - 0.4, go)) glint(s, m.x - 7, m.g - 12, 1 + Math.round(ease(t, go - 0.4, go) * 2), INK.spark);
        s.soldier(m.cls, x, m.g, t, { gun: m.gun, moving: within(t, go, land), invulnerable: within(t, go, land + 0.2), n: i });
        if (within(t, go, land + 0.1)) {
          box(s, INK.white, x - 16, m.g - 13, 8, 3);
          box(s, INK.spark, x - 24, m.g - 13, 8, 3);
        }
      }
      waves(s, t, 2.9, (tt) => horde(tt, false));
      for (const x of [70, 96]) for (const dy of [-1, 1]) pushArrow(s, x, 66 + dy * 16, 0, dy, ease(t, go + 0.1 + (x - 70) * 0.004, go + 0.7));
      shockRing(s, INK.spark, base[1].x + jump, base[1].g - 8, 22, ease(t, land, land + 0.45));
      iconPop(s, base[1].x, base[1].g, ease(t, go - 0.5, go + 0.1), thruster);
    },
  },
  {
    // 위장 감지기: 담 너머가 보이지 않는다 → 훑는 고리가 담을 지나간다 → 숨은 적이 표시되고, 돌아 나오는 대로 쉽게 쓰러진다
    id: 'gear_mimic_sensor',
    loop: 3.6,
    still: 1.5,
    draw(s, t) {
      const scan = 0.55;
      const me = support(34, 58);
      const mate = heavy(22, 80);
      const hidden = [[104, 36, 2.1], [122, 52, 2.5], [108, 62, 2.9], [136, 40, 3.2]] as const;
      const r = 124 * ease(t, scan, scan + 0.9);
      wall(s, 82, 20, 66);
      waves(s, t, 3.6, (tt) => {
        const rr = 124 * ease(tt, scan, scan + 0.9);
        for (const [i, [x, y, at]] of hidden.entries()) {
          const seen = rr > Math.hypot(x - me.x, y - me.g);
          // 돌아 나온다: 담 아래를 지나 분대 쪽으로
          const out = smooth(ease(tt, at - 1.1, at));
          const [px, py] = [lerp(x, 92 + i * 3, out), lerp(y, 78, out)];
          const base = s.globalAlpha;
          if (!seen) s.globalAlpha = base * 0.16;
          const alive = dropAt(s, px, py, tt, at, { k: tt * 2 + i * 0.3, dir: out > 0 && out < 1 ? 3 : 4 });
          s.globalAlpha = base;
          if (seen && alive) targetMark(s, px, py - 9, 8, tt + i * 0.1, i % 2 ? INK.target : INK.risk);
        }
      });
      const shots: Shots = hidden.map(([, , at], i) => [at, 92 + i * 3, 69] as const);
      stand(s, me, t, { firing: firingIn(t, shots.filter((_, i) => i % 2 === 0)), act: within(t, scan - 0.1, scan + 0.4) ? { kind: 'psi', k: 0.4 } : null });
      stand(s, mate, t, { firing: firingIn(t, shots.filter((_, i) => i % 2 === 1)) });
      volley(s, me, t, shots.filter((_, i) => i % 2 === 0));
      volley(s, mate, t, shots.filter((_, i) => i % 2 === 1));
      // 훑는 고리: 담을 그대로 지나간다
      if (r > 0 && r < 124) {
        s.globalAlpha = 1 - ease(t, scan + 0.6, scan + 0.9);
        ringAt(s, INK.ally, me.x, me.g - 8, r, 2, 1);
        ringAt(s, INK.white, me.x, me.g - 8, r * 0.93, 1, 3);
        s.globalAlpha = 1;
      }
      if (t < scan) for (const [i, [x, y]] of hidden.entries()) if (beat(t, 0.5, i * 0.1) < 0.6 && i < 3) question(s, x - 4, y - 14, '#8a93a3');
      iconPop(s, me.x, me.g, ease(t, scan - 0.15, scan + 0.8), sensor);
    },
  },
  {
    // 번식 억제제: 숙주가 자꾸 새끼를 낳는다 → 약제 구름을 뿌린다 → 구름 안에서는 번식이 멈추고 느려져, 숙주를 쏘아 없앤다
    id: 'gear_brood_inhibitor',
    loop: 3.8,
    still: 2.0,
    draw(s, t) {
      const [toss, pop] = [0.75, 1.25];
      const [cx, cy] = [116, 60];
      const hosts = [[108, 52, 2.6], [124, 72, 3.2]] as const;
      const squad = [support(22, 50), assault(36, 66), heavy(20, 82)];
      /** 낳은 새끼: [숙주, 나오는 시각, 맞는 시각] */
      const brood = [[0, 0.0, 0.75], [1, 0.3, 1.1], [0, 0.7, 1.5], [1, 1.0, 1.85]] as const;
      const cloud = t >= pop;
      const shots: Shots = [...brood.map(([h, born, hit], i) => [hit, hosts[h][0] - 10 - 46 * (hit - born), hosts[h][1] - 6 + (i % 2 ? 4 : -4)] as const), ...hosts.map(([x, y, at]) => [at, x, y - 10] as const)];
      waves(s, t, 3.8, (tt) => {
        for (const [i, [x, y, at]] of hosts.entries()) {
          // 낳으려고 부풀 때마다 빨간 고리가 뛴다. 구름 안에서는 뛰지 않는다
          const pulse = beat(tt, 0.7, i * 0.3);
          if (tt < pop && tt >= 0) shockRing(s, INK.risk, x, y - 8, 14, pulse);
          dropAt(s, x, y, tt, at, { look: 'host', act: tt < pop && pulse < 0.3 ? 'wind' : 'move', k: tt < pop ? pulse / 0.3 : 0 });
        }
        for (const [i, [h, born, hit]] of brood.entries()) {
          if (tt < born) continue;
          const [x, y] = [hosts[h][0] - 10 - 46 * (Math.min(tt, hit) - born), hosts[h][1] + (i % 2 ? 4 : -4)];
          dropAt(s, x, y, tt, hit, { look: 'runner@infested', k: tt * 5 });
        }
      });
      for (const [i, m] of squad.entries()) stand(s, m, t, { firing: firingIn(t, shots.filter((_, j) => j % 3 === i)), act: i === 0 && within(t, toss, toss + 0.4) ? { kind: 'throw', k: ease(t, toss, toss + 0.4) } : null });
      for (const [i, m] of squad.entries()) volley(s, m, t, shots.filter((_, j) => j % 3 === i));
      const k = ease(t, toss + 0.12, pop);
      if (k > 0 && k < 1) can(s, ...lob(26, 30, cx, cy, k, 22), TEAL);
      if (cloud) {
        const grow = easeOut(ease(t, pop, pop + 0.45));
        const fade = 1 - ease(t, 3.4, 3.8);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + t * 0.3;
          s.globalAlpha = (i % 2 ? 0.2 : 0.3) * fade;
          s.disc(i % 3 ? TEAL : '#c8fff2', cx + Math.cos(a) * 20 * grow, cy + Math.sin(a) * 13 * grow, 13 * grow + (i % 3));
        }
        s.globalAlpha = fade;
        oval(s, TEAL, cx, cy, 38 * grow, 26 * grow, 2, 2);
        s.globalAlpha = 1;
        for (const [x, y, at] of hosts) if (t < at && t > pop + 0.3) noSign(s, x, y - 30 - (beat(t, 0.6) < 0.5 ? 1 : 0), INK.white);
      }
      shockRing(s, TEAL, cx, cy, 40, ease(t, pop, pop + 0.5));
    },
  },
  {
    // 은폐 연막탄: 무리가 달려들고 탄이 날아온다 → 발밑에 연막 → 무리는 분대를 놓치고 둘레를 헤매며, 탄은 연막에서 꺼진다
    id: 'gear_stealth_smoke',
    loop: 3.8,
    still: 2.2,
    draw(s, t) {
      const [toss, pop] = [0.45, 1.0];
      const [cx, cy] = [52, 64];
      const squad = [support(44, 52), assault(60, 66), heavy(42, 80)];
      const pack = [[98, 44], [106, 60], [100, 80], [116, 50], [120, 72], [132, 60], [136, 82]] as const;
      waves(s, t, 3.8, (tt) => {
        for (const [i, [x, y]] of pack.entries()) {
          if (tt < pop) {
            s.alien('chaser', x + 44 * (pop - tt), y, { act: 'move', k: tt * 5 + i * 0.3 });
            continue;
          }
          // 놓쳤다: 제자리 둘레를 위아래로 느리게 헤맨다
          const a = (tt - pop) * 1.3 + i * 2.1;
          const [px, py] = [x + (Math.cos(a * 0.8) - Math.cos(i * 1.68)) * 6 + 6 * ease(tt, pop, pop + 0.6), y + (Math.sin(a) - Math.sin(i * 2.1)) * 8];
          s.alien('chaser', px, py, { act: 'move', k: tt * 1.1 + i * 0.3, dir: Math.cos(a) > 0 ? 2 : 6 });
          if (beat(tt, 1.1, i * 0.23) < 0.62 && tt > pop + 0.15) question(s, px, py - HEAD - 2);
        }
        s.alien('spitter', 148, 34, within(tt, 1.5, 1.75) || within(tt, 2.5, 2.75) || within(tt, 0.05, 0.3) ? { act: 'wind', k: beat(tt, 1, 0.5) * 4 } : {});
      });
      stand(s, squad[0], t, { act: within(t, toss, toss + 0.4) ? { kind: 'throw', k: ease(t, toss, toss + 0.4) } : null });
      stand(s, squad[1], t, { hitFlash: within(t, 0.62, 0.72) });
      stand(s, squad[2], t);
      cellsBar(s, squad[1].x, squad[1].g, t < 0.62 ? 3 : 2, 3, { lost: ease(t, 0.62, 1.1) });
      guardRing(s, squad[1].x, squad[1].g, ease(t, 0.62, 0.95), 'lost');
      const k = ease(t, toss + 0.12, pop);
      if (k > 0 && k < 1) can(s, ...lob(48, 32, cx, cy, k, 10), '#9aa0aa');
      if (t >= pop && t < 3.75) s.smoke(cx, cy, 6 + easeOut(ease(t, pop, pop + 0.4)) * 30, t, (3.8 - t) * 2.2);
      // 첫 탄은 맞고, 연막이 선 뒤의 탄은 가장자리에서 꺼진다
      const first = ease(t, 0.3, 0.62);
      if (first > 0 && first < 1) s.shot('plasma', lerp(140, squad[1].x + 6, first), lerp(26, squad[1].g - 10, first), Math.PI, t);
      for (const at of [1.75, 2.75]) {
        const fly = ease(t, at, at + 0.3);
        if (fly > 0 && fly < 1) s.shot('plasma', lerp(140, 90, fly), lerp(26, 46, fly), Math.PI, t);
        puff(s, 88, 47, 5, ease(t, at + 0.3, at + 0.7), '#9aa0aa');
      }
    },
  },
  ...GUARD_SCENES,
];

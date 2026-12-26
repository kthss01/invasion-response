// 지휘 명령의 장면 (commandOrders.ts 의 order_*). 명령은 흰 겹갈매기(계급장 모양)로 나타낸다.
// 장교(officer 차림, 분대장 표식)가 손을 들면 발밑에서 흰 고리가 퍼지고, 겹갈매기가 대원 머리 위로 날아가 명령이 듣는 동안 떠 있다.
import type { WeaponKind } from '../../../content/visuals';
import { COMMAND } from '../../../content/commandOrders';
import type { ClassId, GunId } from '../../../squad/contract';
import { barricade, blocked } from '../gadgetArt';
import { INK, beat, blastAt, box, cellsBar, chest, chevrons, diamond, ease, easeOut, firingAt, foe, guardRing, gunTip, hash, hexFlash, killMark, lerp, line, link, mechLook, mechWalk, orderCall, orderMark, pellets, polyRing, psiHand, puff, pushArrow, ringAt, scorch, shockRing, smooth, sparks, speedLines, stream, targetMark, tracer, within, type SceneArt, type SoldierOpt, type Stage } from '../stage';

type Role = Exclude<ClassId, 'rookie'>;
interface Man {
  cls: Role;
  x: number;
  g: number;
  kind: WeaponKind;
  gun: GunId;
  officer: boolean;
}
const KIT: Readonly<Record<Role, readonly [WeaponKind, GunId]>> = {
  sniper: ['sniper', 'sniperRifle'],
  assault: ['shotgun', 'pumpShotgun'],
  support: ['rifle', 'carbine'],
  heavy: ['mg', 'hmg'],
  infantry: ['rifle', 'assaultRifle'],
  rocketeer: ['rifle', 'carbine'],
  engineer: ['rifle', 'carbine'],
};
const man = (cls: Role, x: number, g: number, officer = false): Man => ({ cls, x, g, kind: KIT[cls][0], gun: KIT[cls][1], officer });

/** 왼쪽에 두 줄로 선 분대. 장교가 앞줄 위에 선다 */
function crew(lead: Role): readonly Man[] {
  const rest = (['sniper', 'assault', 'support', 'heavy'] as const).filter((c) => c !== lead);
  return [man(rest[0], 14, 47), man(lead, 36, 58, true), man(rest[1], 14, 71), man(rest[2], 36, 83)];
}

/** 분대를 그린다. calling 이면 장교가 한 손을 치켜든다. dx 는 함께 나아간 거리 */
function squad(s: Stage, t: number, men: readonly Man[], calling: boolean, opt?: (m: Man, i: number) => SoldierOpt, dx = 0): void {
  for (const [i, m] of men.entries()) {
    const lead: SoldierOpt = m.officer ? { officer: 3, leader: true, act: calling ? { kind: 'psi', k: 0.4 } : null } : {};
    s.soldier(m.cls, m.x + dx, m.g, t, { gun: m.gun, ...lead, ...opt?.(m, i) });
  }
}

/** 명령: at 에 장교(ox, og)에게서 고리와 겹갈매기가 솟고, 대원들에게 날아가 until 까지 머리 위에 머문다 */
function order(s: Stage, t: number, men: readonly Man[], at: number, until: number, dx = 0, from?: readonly [number, number], lift = 0): void {
  const lead = men.find((m) => m.officer);
  const [ox, og] = from ?? [lead?.x ?? 36, lead?.g ?? 58];
  orderCall(s, ox, og, ease(t, at, at + 0.7), 40);
  const k = ease(t, at + 0.12, at + 0.5);
  for (const m of men) {
    if (m.officer) continue;
    if (k > 0 && k < 1) chevrons(s, lerp(ox, m.x, k), lerp(og - 36, m.g - 31 - lift, k) - Math.sin(k * Math.PI) * 5, 2, INK.white, 2);
    else if (within(t, at + 0.5, until)) orderMark(s, m.x + dx, m.g - lift, t);
  }
  if (lead && within(t, at + 0.7, until)) orderMark(s, lead.x + dx, lead.g - 3 - lift, t);
}

/** 되풀이의 이음매: 끝 0.5초 동안 지금 무리는 옅어지고 다음 바퀴의 무리가 나타난다. draw 는 외계인만 그린다 */
function waves(s: Stage, t: number, loop: number, draw: (tt: number) => void): void {
  const k = ease(t, loop - 0.5, loop);
  s.globalAlpha = 1 - k;
  draw(t);
  if (k > 0) {
    s.globalAlpha = k;
    draw(t - loop);
  }
  s.globalAlpha = 1;
}

/** 머리 위의 탄창 눈금 (y 는 윗변): 다섯 칸 가운데 n 칸. state 는 low(비어 간다), fill(방금 채움), locked(줄지 않는다) */
function ammo(s: Stage, x: number, top: number, n: number, state: 'low' | 'fill' | 'locked', t: number): void {
  const [x0, y] = [Math.round(x) - 8, Math.round(top)];
  const frame = state === 'fill' || state === 'locked' ? INK.white : n === 0 && beat(t, 0.3) < 0.5 ? INK.risk : INK.dark;
  box(s, frame, x0 - 1, y - 1, 17, 6);
  box(s, INK.dark, x0, y, 15, 4);
  for (let i = 0; i < 5; i++) box(s, i >= n ? '#3a3326' : state === 'fill' ? INK.white : '#ffd27a', x0 + i * 3, y, 2, 4);
}

/** 근접한 적 하나: 제자리에서 준비했다가 strikes 의 시각마다 때리고, dieAt 에 쓰러진다 */
function brawler(s: Stage, x: number, ground: number, tt: number, i: number, strikes: readonly number[], dieAt: number): void {
  if (tt >= dieAt) {
    if (tt - dieAt < 0.45) s.alien('chaser', x + 6 * easeOut((tt - dieAt) / 0.3), ground, { act: 'die', k: (tt - dieAt) / 0.45, flash: tt - dieAt < 0.08 });
    return;
  }
  const px = x + Math.max(0, 0.25 - tt) * 30;
  const next = strikes.find((st) => tt < st + 0.15);
  if (next !== undefined && tt >= next) s.alien('chaser', px - 2, ground, { act: 'strike', k: (tt - next) / 0.15 });
  else if (next !== undefined && tt >= next - 0.3) s.alien('chaser', px, ground, { act: 'wind', k: (tt - next + 0.3) / 0.3 });
  else s.alien('chaser', px, ground, { act: 'move', k: tt * 1.4 + i * 0.3 });
}

const CHARGE = crew('assault');
const FIRE = crew('heavy');
const FOCUS = crew('sniper');
const LINKED = crew('support');
const ADVANCE = crew('infantry');
const BARRAGE = crew('rocketeer');
const FORTIFY = crew('engineer');
/** 버텨라: 장교(의무)는 뒤에서 외치고 세 대원이 앞에서 맞는다 */
const HOLD: readonly Man[] = [man('assault', 40, 48), man('support', 16, 66, true), man('sniper', 62, 66), man('heavy', 40, 84)];
/** 내 뒤로: 기갑 장교 뒤에 모인 세 대원 */
const COVERED: readonly Man[] = [man('assault', 14, 48), man('sniper', 22, 66), man('support', 14, 85)];
const COVER_MECH = mechLook({ stage: 2, classId: 'heavy', officer: 3 });

export const COMMAND_SCENES: readonly SceneArt[] = [
  {
    // 돌격 앞으로: 분대가 빨라지고, 모두의 탄이 맞은 적을 밀어내며 나아간다
    id: 'order_charge',
    loop: 3.6,
    still: 1.62,
    draw(s, t) {
      const [call, go, end] = [0.25, 0.75, 2.75];
      const on = within(t, go, end);
      const adv = 20 * smooth(ease(t, go, end)) - 20 * smooth(ease(t, 3, 3.6));
      const pack = [[92, 48], [100, 64], [94, 80], [110, 54], [114, 72], [126, 46], [130, 64], [138, 82], [148, 56]] as const;
      /** i 번째 적이 n 번째로 탄에 맞는 시각 */
      const hitAt = (i: number, n: number): number => go + 0.2 + (i % 3) * 0.11 + n * 0.4;
      const dieAt = (i: number): number => (i === 1 ? hitAt(i, 2) : i === 4 ? hitAt(i, 3) : i === 6 ? hitAt(i, 4) : 99);
      /** 그 적의 자리와 마지막으로 맞은 뒤 흐른 시간 */
      const at = (tt: number, i: number): [number, number] => {
        let [x, since] = [pack[i][0] + 4 - 5 * Math.min(Math.max(tt, -1), go) - 5 * Math.max(0, tt - end), 9];
        for (let n = 0; n < 5 && hitAt(i, n) < end; n++) {
          x += 6 * easeOut((tt - hitAt(i, n)) / 0.15);
          if (tt >= hitAt(i, n)) since = tt - hitAt(i, n);
        }
        return [x, since];
      };
      waves(s, t, 3.6, (tt) => {
        for (const [i, [, y]] of pack.entries()) {
          const [x, since] = at(tt, i);
          if (tt >= dieAt(i)) {
            if (tt - dieAt(i) < 0.45) s.alien('chaser', x, y, { act: 'die', k: (tt - dieAt(i)) / 0.45, flash: since < 0.08 });
          } else s.alien('chaser', x, y, { act: since < 0.14 ? 'hurt' : 'move', k: tt * 1.8 + i * 0.3, flash: since < 0.07 });
        }
      });
      squad(s, t, CHARGE, within(t, call, go - 0.05), (m, i) => ({ moving: on, firing: !m.officer && firingAt(t, go, end, 0.2) && (i + Math.floor(t / 0.2)) % 2 === 0 }), adv);
      if (on) {
        for (const [i, m] of CHARGE.entries()) {
          speedLines(s, m.x + adv, m.g, t + i * 0.07, 1, INK.white, 2);
          const [mx, my] = gunTip(m.x + adv, m.g, m.kind);
          if (m.officer) pellets(s, mx, my, 0, beat(t, 0.4, go) / 0.55, { n: 5, spread: 0.5, range: 44 });
          else stream(s, mx, my, 124, m.g - 8, t, { from: go, to: end, every: 0.2, spread: 10, seed: i, thick: m.kind === 'mg' });
        }
        // 맞은 적은 뒤로 밀린다
        for (const [i, [, y]] of pack.entries()) {
          const [x, since] = at(t, i);
          if (t < dieAt(i) && i % 2 === 0) pushArrow(s, x + 5, y - 9, 1, 0, since / 0.4);
        }
      }
      order(s, t, CHARGE, call, end, adv);
    },
  },
  {
    // 전탄 발사: 비어 가던 모두의 탄창이 한꺼번에 차고, 탄이 줄지 않는 채로 쏟아붓는다
    id: 'order_fire',
    loop: 3.4,
    still: 1.72,
    draw(s, t) {
      const [call, full, end] = [0.35, 0.85, 2.9];
      const low = [1, 2, 0, 1];
      const pack = [[84, 50], [90, 74], [98, 60], [104, 84], [110, 44], [114, 68], [122, 54], [126, 80], [134, 62], [140, 46], [146, 74], [154, 58]] as const;
      waves(s, t, 3.4, (tt) => {
        for (const [i, [x, y]] of pack.entries()) foe(s, x + 5, y, tt, { i, speed: 5, hitAt: i === 0 ? 0.3 : 1.05 + (i - 1) * 0.16, push: [5, 0] });
      });
      const rapid = within(t, full + 0.1, end);
      squad(s, t, FIRE, within(t, call, full - 0.1), (m, i) => ({
        firing: rapid ? firingAt(t + i * 0.03, full, end, m.kind === 'mg' ? 0.08 : 0.12) : i === 0 && firingAt(t, 0, call, 0.3),
        reload: i === 2 && t < full ? 0.2 + t * 0.4 : null,
        spin: rapid ? 1 : 0,
      }));
      for (const [i, m] of FIRE.entries()) {
        const [mx, my] = gunTip(m.x, m.g, m.kind);
        if (i === 0) stream(s, mx, my, 96, 44, t, { from: 0.05, to: call, every: 0.3 });
        stream(s, mx, my, 150, m.g - 8, t, { from: full + 0.1, to: end, every: m.kind === 'mg' ? 0.08 : 0.12, spread: 22, seed: i, thick: true, speed: 260 });
        ammo(s, m.x, m.g - (m.officer ? 34 : 30), t < full ? low[i] : 5, t < full ? 'low' : t < full + 0.18 ? 'fill' : t < end ? 'locked' : 'low', t);
        // 탄창이 차는 순간
        shockRing(s, INK.white, m.x, m.g - (m.officer ? 32 : 28), 11, ease(t, full, full + 0.35));
      }
      order(s, t, FIRE, call, end, 0, undefined, 8);
    },
  },
  {
    // 표적 지시: 장교가 가리킨 정예 하나를 모두가 겨눈다. 탄은 길목의 무리를 지나쳐 표적에 꽂힌다
    id: 'order_focus',
    loop: 3.6,
    still: 1.7,
    draw(s, t) {
      const [call, go, dead] = [0.25, 0.8, 2.85];
      const [ex, eg] = [136 - 3 * Math.min(t, go), 66];
      const [tx, ty] = [ex, eg - 12];
      const pack = [[82, 50], [90, 74], [100, 60], [108, 84], [112, 46], [118, 72]] as const;
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y]] of pack.entries()) foe(s, x + 4, y, tt, { i, speed: 3 });
        const x = 136 - 3 * Math.min(tt, go);
        if (tt < dead) s.alien('trooper', x, eg, { elite: true, act: tt > go + 0.15 && beat(tt, 0.3) < 0.25 ? 'hurt' : 'move', k: tt * 1.2, flash: tt > go + 0.15 && beat(tt, 0.3) < 0.12 });
        else if (tt - dead < 0.5) s.alien('trooper', x + 5 * easeOut((tt - dead) / 0.3), eg, { elite: true, act: 'die', k: (tt - dead) / 0.5, flash: tt - dead < 0.08 });
      });
      const on = within(t, go, dead);
      /** 표적을 겨눈 대원의 총구와 겨눈 방향 */
      const tip = (m: Man): [number, number, number, number] => {
        const d = Math.hypot(tx - m.x, ty - (m.g - 7));
        const [ux, uy] = [(tx - m.x) / d, (ty - (m.g - 7)) / d];
        const reach = gunTip(0, 0, m.kind)[0];
        return [m.x + ux * reach, m.g - 7 + uy * reach, ux, uy];
      };
      squad(s, t, FOCUS, within(t, call, go - 0.05), (m, i) => {
        const [, , ux, uy] = tip(m);
        return on ? { aimX: ux, aimY: uy, firing: firingAt(t + i * 0.04, go, dead, m.kind === 'mg' ? 0.1 : 0.2) } : {};
      });
      // 장교의 손에서 표적으로 이어지는 흰 지시선
      if (within(t, call + 0.15, go)) link(s, INK.white, 31, 36, tx, ty - 4, t);
      for (const [i, m] of FOCUS.entries()) {
        const [mx, my] = tip(m);
        stream(s, mx, my, tx, ty, t, { from: go, to: dead, every: m.kind === 'mg' ? 0.1 : 0.2, spread: 5, seed: i, thick: m.kind === 'mg' });
      }
      if (on) sparks(s, tx, ty, beat(t, 0.3), INK.white, 6, 9);
      if (within(t, call + 0.3, dead)) {
        targetMark(s, tx, ty, 14, t);
        // 표적 위에 내려앉은 겹갈매기: 명령이 가리킨 적
        chevrons(s, tx, eg - 39 - 10 * (1 - easeOut(ease(t, call + 0.3, call + 0.6))) - (beat(t, 0.6) < 0.5 ? 1 : 0), 2, INK.white, 4);
      }
      killMark(s, tx, eg - 22, ease(t, dead, dead + 0.7));
      order(s, t, FOCUS, call, dead);
    },
  },
  {
    // 버텨라: 한 칸 남은 대원들이 맞아도 마지막 칸이 닳지 않는다
    id: 'order_hold',
    loop: 3.6,
    still: 1.9,
    draw(s, t) {
      const [call, on, end] = [0.55, 1, 3];
      // 대원마다 붙은 적: [x, 발 y, 맞는 대원, 때리는 시각들, 쓰러지는 시각]
      const melee = [
        [57, 49, 0, [1.5, 2.35], 2.85],
        [79, 67, 2, [0.35, 1.25, 2.1], 2.95],
        [57, 85, 3, [1.05, 1.85, 2.65], 3.02],
      ] as const;
      for (const [, , who, strikes] of melee) {
        for (const st of strikes) if (st < on) guardRing(s, HOLD[who].x, HOLD[who].g, ease(t, st, st + 0.45), 'lost');
      }
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y, , strikes, dieAt]] of melee.entries()) brawler(s, x, y, tt, i, strikes, dieAt);
        for (const [i, [x, y]] of ([[96, 52], [98, 82], [114, 68]] as const).entries()) foe(s, x + 2, y, tt, { i: i + 3, speed: 2, hitAt: 3.05 + i * 0.04, push: [5, 0] });
      });
      squad(s, t, HOLD, within(t, call, on - 0.05), (m, i) => ({
        hitFlash: i === 2 && within(t, 0.35, 0.47),
        act: i === 2 && within(t, 0.35, 0.6) ? { kind: 'hit', k: ease(t, 0.35, 0.6) } : m.officer && within(t, call, on - 0.05) ? { kind: 'psi', k: 0.4 } : null,
        firing: !m.officer && firingAt(t + i * 0.1, 1.2, 3.1, 0.3),
      }));
      for (const [i, m] of HOLD.entries()) {
        if (m.officer) continue;
        // 명령이 듣는 동안 마지막 칸을 흰 테가 잠근다
        if (within(t, on, end)) box(s, INK.white, m.x - 8, m.g, 15, 7);
        cellsBar(s, m.x, m.g, i === 2 && t < 0.35 ? 2 : 1, 3, { lost: i === 2 ? ease(t, 0.35, 0.95) : 0 });
      }
      for (const [, , who, strikes] of melee) {
        for (const st of strikes) {
          if (st < on) continue;
          // 맞았지만 막아 낸다: 흰 육각과 흰 고리
          shockRing(s, INK.white, HOLD[who].x + 4, HOLD[who].g - 10, 14, ease(t, st, st + 0.4));
          hexFlash(s, HOLD[who].x + 10, HOLD[who].g - 10, 9, ease(t, st, st + 0.4));
        }
      }
      order(s, t, HOLD, call, end);
    },
  },
  {
    // 내 뒤로: 기갑 장교가 앞으로 나서 대원에게 오던 공격을 대신 받아 낸다. 두 번(COMMAND.cover.blocks, 대위 전) 받아 내면 끝난다
    id: 'order_cover',
    loop: 3.6,
    still: 1.56,
    draw(s, t) {
      const [call, set] = [0.25, 0.85];
      const mx = lerp(48, 68, smooth(ease(t, call + 0.1, set))) - 20 * smooth(ease(t, 3.1, 3.6));
      const mg = 70;
      const blocks = COMMAND.cover.blocks[0];
      /** 대원을 노린 플라스마를 대신 받아 내는 시각. 다 받아 내면 감싸기가 끝난다 */
      const soak = [1.45, 2.25].slice(0, blocks);
      const end = soak[soak.length - 1] + 0.5;
      /** 기갑병에게 덤빈 적의 주먹 (감싸기와 상관없이 기갑병이 맞는다) */
      const punches = [1.8, 2.6];
      const left = blocks - soak.filter((a) => t >= a).length;
      // 감싸는 둘레: 이 안의 대원에게 오는 공격을 대신 받는다
      if (within(t, set, end)) {
        s.globalAlpha = 0.5;
        ringAt(s, INK.white, mx, mg - 8, 58, 1, 3);
        s.globalAlpha = 1;
      }
      for (const [i, y] of [46, 86].entries()) {
        const aiming = i < soak.length && within(t, soak[i] - 0.55, soak[i] - 0.3);
        s.alien('spitter', 146 + i * 2, y, { act: aiming ? 'wind' : 'move', k: aiming ? (t - soak[i] + 0.55) / 0.25 : 0 });
      }
      waves(s, t, 3.6, (tt) => {
        brawler(s, 88, 62, tt, 0, [punches[0]], 2.8);
        brawler(s, 90, 78, tt, 1, [punches[1]], 2.92);
        foe(s, 106, 52, tt, { i: 2, speed: 2, hitAt: 3, push: [5, 0] });
        foe(s, 110, 70, tt, { i: 3, speed: 2, hitAt: 3.06, push: [5, 0] });
      });
      squad(s, t, COVERED, false);
      const hurt = [...soak, ...punches].some((a) => within(t, a, a + 0.05));
      const shooting = within(t, 2.7, 3.1);
      s.mech(COVER_MECH, mx, mg, t, t < set && t > call + 0.1 ? mechWalk(t) : t > 3.1 ? mechWalk(t) : shooting ? { pose: 'fire', i: Math.floor(t * 12) % 2, firing: true } : { pose: within(t, call - 0.1, call + 0.1) ? 'slam' : 'idle', i: 0, flash: hurt });
      // 대원을 노린 플라스마: 붉은 조준선은 대원을 향하지만 탄은 기갑병에게 끌려와 막힌다
      for (const [i, [sy, who]] of ([[40, 0], [78, 2]] as const).slice(0, soak.length).entries()) {
        const hit = soak[i];
        const k = ease(t, hit - 0.3, hit);
        const m = COVERED[who];
        if (within(t, hit - 0.6, hit + 0.2)) {
          s.globalAlpha = 0.7 * (1 - ease(t, hit, hit + 0.2));
          for (let d = 0; d < 1; d += 0.03) if (Math.floor(d * 33 + t * 10) % 2 === 0) box(s, INK.risk, lerp(138, m.x + 8, d), lerp(sy, m.g - 10, d), 1, 1);
          s.globalAlpha = 1;
        }
        if (k > 0 && k < 1) {
          // 대원 쪽으로 가다가 기갑병 앞으로 꺾인다
          const [cx, cy] = [lerp(138, m.x + 8, 0.35), lerp(sy, m.g - 10, 0.35)];
          const [ax, ay] = [mx + 15, mg - 14];
          const at = (q: number): [number, number] => [(1 - q) ** 2 * 138 + 2 * q * (1 - q) * cx + q * q * ax, (1 - q) ** 2 * sy + 2 * q * (1 - q) * cy + q * q * ay];
          const [[px, py], [qx, qy]] = [at(k), at(Math.min(1, k + 0.05))];
          s.shot('plasma', px, py, Math.atan2(qy - py, qx - px), t);
        }
      }
      for (const a of soak) {
        hexFlash(s, mx + 14, mg - 14, 13, ease(t, a, a + 0.4));
        sparks(s, mx + 15, mg - 14, ease(t, a, a + 0.35), INK.white, 8, 10);
      }
      if (shooting) {
        tracer(s, mx + 18, mg - 12, 92, 54, beat(t, 0.12), 'conventional', 9, true);
        tracer(s, mx + 18, mg - 12, 108, 62, beat(t, 0.12, 0.06), 'conventional', 9, true);
      }
      for (const a of punches) sparks(s, mx + 17, mg - 10, ease(t, a, a + 0.3), INK.risk, 6, 8);
      // 받아 낼 수 있는 횟수: 머리 위의 마름모가 하나씩 꺼진다
      if (within(t, set, end)) for (let i = 0; i < blocks; i++) diamond(s, mx - (blocks - 1) * 4 + i * 8, mg - 44, 2, i < left ? INK.white : '#3a4654');
      order(s, t, COVERED, call, end, 0, [mx, mg - 8]);
    },
  },
  {
    // 정신 연결: 대원들이 보라 실로 이어져 조준이 흔들리지 않고, 탄이 적 하나를 더 뚫는다
    id: 'order_link',
    loop: 3.6,
    still: 1.36,
    draw(s, t) {
      const [call, go, end] = [0.25, 0.75, 2.95];
      const on = within(t, go, end);
      const lead = LINKED[1];
      const shooters = [LINKED[0], LINKED[2], LINKED[3]];
      /** r 번째 줄의 v 번째 사격 */
      const shotAt = (r: number, v: number): number => 1.05 + v * 0.95 + r * 0.22;
      if (on) for (const m of LINKED) polyRing(s, INK.psi, m.x, m.g - 2, 9, 6, t * 0.8, 1);
      waves(s, t, 3.6, (tt) => {
        // 줄마다 두 기씩 겹쳐 걸어온다: 한 발이 둘을 함께 뚫는다
        for (const [r, m] of shooters.entries()) {
          for (let v = 0; v < 2; v++) {
            for (let j = 0; j < 2; j++) foe(s, 96 + r * 5 + v * 40 + j * 17, m.g + 8 - r * 2, tt, { i: r * 4 + v * 2 + j, speed: 7, hitAt: shotAt(r, v) + 0.05 + j * 0.04, push: [5, 0] });
          }
        }
      });
      squad(s, t, LINKED, within(t, call, end), (m) => ({ firing: !m.officer && [0, 1].some((v) => within(t, shotAt(shooters.indexOf(m), v), shotAt(shooters.indexOf(m), v) + 0.09)) }));
      if (within(t, call, end)) psiHand(s, lead.x, lead.g);
      if (on) {
        const [hx, hy] = chest(lead.x, lead.g);
        for (const m of shooters) {
          const [cx, cy] = chest(m.x, m.g);
          link(s, INK.psi, hx, hy + 1, cx, cy + 1, t);
          link(s, INK.psiLight, hx, hy, cx, cy, t);
          diamond(s, cx, cy - 16, 1, INK.psiLight);
        }
      }
      for (const [r, m] of shooters.entries()) {
        const [mx, my] = gunTip(m.x, m.g, m.kind);
        for (let v = 0; v < 2; v++) {
          const at = shotAt(r, v);
          // 흔들림 없이 곧게 뻗어 두 적을 꿰는 한 줄
          if (within(t, at + 0.04, at + 0.5)) {
            s.globalAlpha = 1 - ease(t, at + 0.04, at + 0.5);
            line(s, INK.psi, mx, my, 158, my, 1);
            s.globalAlpha = 1;
          }
          tracer(s, mx, my, 158, my, ease(t, at, at + 0.16), 'conventional', 34, true);
        }
      }
      order(s, t, LINKED, call, end);
    },
  },
  {
    // 엄호 전진: 흩어지던 탄이 한 줄로 곧아지고, 분대가 쏘면서 걸어 나간다. 갈던 탄창도 금세 끝난다
    id: 'order_advance',
    loop: 3.6,
    still: 1.8,
    draw(s, t) {
      const [call, go, end] = [0.25, 0.75, 2.85];
      const on = within(t, go, end);
      const adv = 22 * smooth(ease(t, go, end)) - 22 * smooth(ease(t, 3.05, 3.6));
      const pack = [[104, 46], [112, 62], [108, 80], [124, 52], [130, 72], [140, 44], [146, 62], [152, 82], [160, 54]] as const;
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y]] of pack.entries()) foe(s, x + 6, y, tt, { i, speed: 5, hitAt: i === 1 ? 0.5 : go + 0.25 + i * 0.22, push: [6, 0] });
      });
      /** 장전하던 대원: 명령이 떨어지면 남은 장전이 곧바로 끝난다 */
      const loading = 2;
      const load = t < go ? 0.15 + t * 0.3 : 1;
      squad(s, t, ADVANCE, within(t, call, go - 0.05), (m, i) => ({
        moving: on,
        firing: !m.officer && (on ? firingAt(t + i * 0.05, go, end, 0.16) : i !== loading && firingAt(t + i * 0.1, 0, go, 0.3)),
        reload: i === loading && t < go ? load : null,
      }), adv);
      for (const [i, m] of ADVANCE.entries()) {
        const [mx, my] = gunTip(m.x + adv, m.g, m.kind);
        // 명령 전: 탄이 위아래로 흩어진다
        if (i !== loading) stream(s, mx, my, 126, m.g - 8, t, { from: 0, to: go, every: 0.3, spread: 34, seed: i, thick: m.kind === 'mg' });
        if (!on) continue;
        // 명령 중: 걸으면서도 흔들리지 않는 곧은 조준선과 곧은 탄
        s.globalAlpha = 0.6;
        for (let d = 4; d < 64; d += 4) box(s, INK.white, mx + d, my, 2, 1);
        s.globalAlpha = 1;
        stream(s, mx, my, 150, my, t, { from: go, to: end, every: 0.16, spread: 0, seed: i, thick: m.kind === 'mg' });
        speedLines(s, m.x + adv, m.g, t + i * 0.07, 1, INK.white, 2);
      }
      // 장전 막대: 느리게 차다가 명령과 함께 가득 찬다
      const lm = ADVANCE[loading];
      if (t < go + 0.35) {
        box(s, t >= go ? INK.white : INK.dark, lm.x - 9, lm.g - 39, 18, 5);
        box(s, '#3a2a14', lm.x - 8, lm.g - 38, 16, 3);
        box(s, t >= go ? INK.white : '#ffb547', lm.x - 8, lm.g - 38, Math.round(16 * load), 3);
      }
      shockRing(s, INK.white, lm.x, lm.g - 30, 12, ease(t, go, go + 0.35));
      order(s, t, ADVANCE, call, end, adv);
    },
  },
  {
    // 화력 요청: 장교가 가리킨 세 곳에 빨간 표식이 뜨고, 하늘에서 로켓이 잇달아 내리꽂혀 무리를 차례로 터뜨린다
    id: 'order_barrage',
    loop: 3.6,
    still: 1.82,
    draw(s, t) {
      const [call, mark, first] = [0.25, 0.6, 1.3];
      const gap = COMMAND.barrage.gapSec;
      const spots = [[104, 56], [136, 46], [124, 78]].slice(0, COMMAND.barrage.spots[0]) as [number, number][];
      const end = first + (spots.length - 1) * gap + 0.6;
      for (const [n, [x, y]] of spots.entries()) if (t > first + n * gap) scorch(s, x, y, 20, 0.5 * (1 - ease(t, 2.9, 3.4)));
      waves(s, t, 3.6, (tt) => {
        for (const [n, [x, y]] of spots.entries()) {
          for (const [i, [dx, dy]] of ([[-9, -5], [5, -8], [-3, 5], [11, 3], [1, -1]] as const).entries()) foe(s, x + dx + 4 * (first + n * gap), y + 6 + dy, tt, { i: n * 5 + i, speed: 4, hitAt: first + n * gap + hash(i) * 0.05, push: [dx * 0.6, dy * 0.4] });
        }
      });
      squad(s, t, BARRAGE, within(t, call, mark + 0.3));
      for (const [n, [x, y]] of spots.entries()) {
        const hit = first + n * gap;
        // 떨어질 자리의 빨간 표식과 반경
        if (within(t, mark + n * 0.1, hit)) {
          targetMark(s, x, y, 15 - ease(t, mark + n * 0.1, hit) * 4, t, INK.risk);
          s.globalAlpha = 0.5;
          ringAt(s, INK.risk, x, y, 24, 1, 3);
          s.globalAlpha = 1;
        }
        // 왼쪽 위 하늘에서 내리꽂히는 로켓과 꼬리 연기
        const k = ease(t, hit - 0.45, hit);
        if (k > 0 && k < 1) {
          const [px, py] = [lerp(x - 44, x, k), lerp(y - 96, y - 2, k)];
          for (let i = 1; i <= 4; i++) puff(s, px - i * 5, py - i * 11, 3, i / 5, '#8a8880');
          s.shot('rocket', px, py, Math.atan2(94, 44), t);
        }
        blastAt(s, x, y, 30, ease(t, hit, hit + 0.85));
        shockRing(s, INK.fire, x, y, 32, ease(t, hit, hit + 0.5));
      }
      order(s, t, BARRAGE, call, end);
    },
  },
  {
    // 진지 구축: 분대 둘레에 방벽 세 장이 솟는다. 달려든 무리는 벽에 막히고, 분대는 벽 사이로 쏜다
    id: 'order_fortify',
    loop: 3.6,
    still: 1.8,
    draw(s, t) {
      const [call, up, end] = [0.25, 0.7, 3.0];
      const k = ease(t, up, up + 0.35) - ease(t, end, end + 0.25);
      // 벽 세 장: 위 비스듬히, 앞, 아래 비스듬히
      const walls = [[44, 40, 62, 48], [68, 56, 68, 74], [62, 84, 46, 90]] as const;
      // 벽에 붙는 적: [x, 발 y, 벽에 닿는 자리 x, y, 치는 시각들, 쓰러지는 시각]
      const melee = [
        [70, 44, 62, 40, [1.3, 2.1], 2.6],
        [80, 60, 73, 54, [1.1, 1.9], 2.45],
        [82, 72, 73, 66, [1.5, 2.3], 2.75],
        [72, 90, 64, 82, [1.25, 2.05], 2.9],
      ] as const;
      barricade(s, ...walls[0], k);
      waves(s, t, 3.6, (tt) => {
        for (const [i, [x, y, , , strikes, dieAt]] of melee.entries()) brawler(s, x, y, tt, i, strikes, dieAt);
        for (const [i, [x, y]] of ([[110, 50], [118, 68], [112, 84], [134, 58]] as const).entries()) foe(s, x, y, tt, { i: i + 4, speed: 5, hitAt: 2.95 + i * 0.05, push: [5, 0] });
      });
      barricade(s, ...walls[1], k);
      squad(s, t, FORTIFY, within(t, call, up - 0.05), (m, i) => ({ firing: !m.officer && firingAt(t + i * 0.1, 1.2, 3.05, 0.3) }));
      barricade(s, ...walls[2], k);
      for (const [i, m] of FORTIFY.entries()) {
        if (m.officer) continue;
        const [mx, my] = gunTip(m.x, m.g, m.kind);
        stream(s, mx, my, 96, [44, 62, 86][i > 1 ? i - 1 : i], t, { from: 1.2, to: 3.05, every: 0.3, spread: 10, seed: i, thick: m.kind === 'mg' });
      }
      // 벽이 막아 낸 주먹
      for (const [, , bx, by, strikes] of melee) for (const st of strikes) blocked(s, bx, by, ease(t, st, st + 0.35));
      for (const [x0, y0, x1, y1] of walls) shockRing(s, INK.white, (x0 + x1) / 2, (y0 + y1) / 2 - 4, 14, ease(t, up, up + 0.4));
      order(s, t, FORTIFY, call, end);
    },
  },
];


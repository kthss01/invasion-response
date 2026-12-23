// 무기별 장전 동작 (결정 73, 분대 설계 12.12): 탄창 빼기 → 새 탄창 끼우기 → 노리쇠 / 산탄 한 발씩 / 탄통과 탄띠 / 전지 교환.
// 시점은 소리와 같은 시간표(content/reloadCues.ts)를 읽으므로 딸깍 소리와 그림이 함께 움직인다.
// reloadMotion 은 순수 함수, drawReload 는 총과 소품을 픽셀로 그린다. 원작 동작을 옮겨 그리지 않은 자체 도안이다. 색·거리는 [잠정].
import { PIXEL, TIER_PALETTES, WEAPON_SPRITE, CARTOON, type WeaponKind } from '../../content/visuals';
import { BELT_FEED, RELOAD_CUES, SHELL_PUSH, reloadCueOf } from '../../content/reloadCues';
import type { WeaponTier } from '../../squad/contract';
import type { Grid } from '../sprites';

const PX = PIXEL.wuPerPx;

export interface ReloadMotion {
  /** 몸 프레임: 0 = 손이 허리(새 탄창), 1 = 손이 총 */
  frame: 0 | 1;
  /** 총구를 든 방향 칸 (16방향 한 칸 = 22.5°) */
  tiltStep: 0 | 1;
  /** 총에 탄창이 꽂혀 있는가 */
  loaded: boolean;
  /** 헌 탄창이 총에서 빠져나온 정도 0~1 (loaded 일 때) */
  slide: number;
  /** 헌 탄창이 떨어지는 진행 0~1, 없으면 null */
  drop: number | null;
  /** 새 탄창·산탄을 쥔 손이 허리에서 총까지 간 정도 0~1, 없으면 null */
  carry: number | null;
  /** 노리쇠가 뒤로 간 정도 0~1 */
  bolt: number;
  /** 덮개를 연 상태 (기관총) */
  lid: boolean;
  /** 탄띠가 걸린 정도 0~1, 없으면 null (기관총) */
  belt: number | null;
  /** 전지 충전 0~1, 없으면 null (에너지 무기) */
  charge: number | null;
  /** 끼움·노리쇠 전진 순간의 흔들림 (아트 픽셀) */
  kick: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const span = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));

/** 헌 탄창이 바닥에 떨어지는 시간, 끼움·노리쇠 충격이 남는 시간 (기준 길이의 비율) */
const DROP_SHARE = 0.16;
const KICK_SHARE = 0.05;

const still: ReloadMotion = { frame: 1, tiltStep: 1, loaded: true, slide: 0, drop: null, carry: null, bolt: 0, lid: false, belt: null, charge: null, kick: 0 };

/**
 * 지금 동작. step = 탄창 교체 전체의 진행 0~1, 한 발씩 넣는 총이면 그 한 발의 진행 0~1.
 */
export function reloadMotion(kind: WeaponKind, tier: WeaponTier, perShell: boolean, step: number): ReloadMotion {
  const k = clamp01(step);
  if (perShell) {
    // 손이 허리의 탄띠에서 한 발을 꺼내 총 아래로 밀어 넣는다
    const pushed = k >= SHELL_PUSH;
    return { ...still, frame: k < SHELL_PUSH * 0.5 ? 0 : 1, carry: pushed ? null : k / SHELL_PUSH, kick: pushed ? 1 : 0 };
  }
  const id = reloadCueOf(kind, tier);
  const cue = RELOAD_CUES[id];
  const t = k * cue.dur;
  // 기관총은 새 탄통을 먼저 달고(탄띠를 거는 동안) 덮개를 닫는 소리가 'in' 이다
  const seat = id === 'belt' ? BELT_FEED.from : cue.in;
  const loaded = t < cue.out || t >= seat;
  const dropFor = cue.dur * DROP_SHARE;
  const carry = t >= cue.out && t < seat ? span(t, cue.out + (seat - cue.out) * 0.35, seat) : null;
  const kickFor = cue.dur * KICK_SHARE;
  const hit = (at: number): boolean => t >= at && t < at + kickFor;
  return {
    frame: carry !== null && carry < 0.55 ? 0 : 1,
    tiltStep: id !== 'belt' && t < cue.ready ? 1 : 0, // 기관총은 수평으로 받치고 덮개를 연다
    loaded,
    slide: t < cue.out ? span(t, cue.release, cue.out) : 0,
    drop: t >= cue.out && t < cue.out + dropFor ? span(t, cue.out, cue.out + dropFor) : null,
    carry,
    bolt: id !== 'cell' && t >= cue.rack && t < cue.ready ? span(t, cue.rack, cue.rack + (cue.ready - cue.rack) * 0.6) : 0,
    lid: id === 'belt' && t >= cue.release && t < cue.in,
    belt: id === 'belt' && t >= BELT_FEED.from ? span(t, BELT_FEED.from, BELT_FEED.to) : null,
    charge: id === 'cell' && t >= cue.rack ? span(t, cue.rack, cue.ready) : null,
    kick: hit(cue.in) || hit(cue.ready) ? 1 : 0,
  };
}

/** 총에서 탄창·노리쇠의 자리 (무기 기준 반지름 r 에 대한 비율, +x = 총구, +y = 총 아래). shapes.ts drawWeapon 의 배치와 맞춘다 */
const PARTS: Readonly<Record<WeaponKind, { mag: [number, number]; size: [number, number]; bolt: [number, number] }>> = {
  rifle: { mag: [0.83, 0.56], size: [2, 3], bolt: [0.72, 0.14] },
  shotgun: { mag: [0.72, 0.52], size: [2, 3], bolt: [1.2, 0.36] },
  mg: { mag: [0.75, 0.66], size: [4, 3], bolt: [0.6, 0.06] },
  sniper: { mag: [0.85, 0.5], size: [2, 2], bolt: [0.62, 0.16] },
};

function snap(v: number): number {
  return Math.round(v / PX) * PX;
}

export interface ReloadDraw {
  kind: WeaponKind;
  tier: WeaponTier;
  perShell: boolean;
  motion: ReloadMotion;
  /** 무기 그림: 0열 = 온전한 총, 1열 = 탄창 뺀 총 */
  weapon: Grid;
  /** 대원 중심과 반지름, 총을 놓는 쪽 (1 = 오른쪽) */
  x: number;
  y: number;
  radius: number;
  side: 1 | -1;
  kneel: boolean;
}

/** 장전 중인 총과 손·탄창을 그린다. 조준 방향과 무관하게 몸 옆으로 들어, 어느 쪽을 보든 탄창이 보인다 */
export function drawReload(ctx: CanvasRenderingContext2D, d: ReloadDraw): void {
  const { motion: m, side, weapon } = d;
  const scale = d.radius / WEAPON_SPRITE.baseRadius;
  const r = d.radius * CARTOON.weaponScale;
  const ox = snap(d.x - side * PX * 2);
  const oy = snap(d.y - (d.kneel ? PX : PX * 2) - m.kick * PX); // 가슴 높이: 발밑 막대에 탄창이 가리지 않게
  const row = (weapon.rows - m.tiltStep) % weapon.rows; // 총구를 들면 반시계 방향
  const angle = (-m.tiltStep / weapon.rows) * Math.PI * 2;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  /** 총 좌표(r 비율) → 월드 좌표. 왼쪽을 볼 때는 좌우만 뒤집어 탄창이 늘 아래에 온다 */
  const at = (gx: number, gy: number): [number, number] => [ox + side * (ca * gx - sa * gy) * r, oy + (sa * gx + ca * gy) * r];
  const p = PX * Math.max(1, Math.round(scale));
  const block = (cx: number, cy: number, w: number, h: number, color: string, outline = true): void => {
    const x = snap(cx - (w * p) / 2);
    const y = snap(cy - (h * p) / 2);
    if (outline) {
      ctx.fillStyle = PIXEL.outline;
      ctx.fillRect(x - p, y - p, (w + 2) * p, (h + 2) * p);
    }
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * p, h * p);
  };

  // 총 (탄창이 빠졌으면 1열)
  const size = weapon.cell * weapon.wu * scale;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(side, 1);
  ctx.drawImage(weapon.canvas, (m.loaded && m.slide === 0 ? 0 : 1) * weapon.cell, row * weapon.cell, weapon.cell, weapon.cell, -size / 2, -size / 2, size, size);
  ctx.restore();

  const part = PARTS[d.kind];
  const [mw, mh] = part.size;
  const [mx, my] = at(part.mag[0], part.mag[1]);
  const energy = d.tier !== 'conventional';
  const accent = TIER_PALETTES[d.tier][2];
  const drawMag = (cx: number, cy: number, fresh: boolean): void => {
    if (d.perShell) {
      block(cx, cy, 1, 2, energy ? accent : '#d8333d');
      block(cx, cy + p, 1, 1, energy ? '#ffffff' : '#d9b44a', false);
    } else if (energy) {
      // 전지: 다 쓴 것은 꺼져 있고 새것은 빛난다
      block(cx, cy, mw, mh, '#3a4048');
      block(cx, cy, Math.max(1, mw - 1), 1, fresh ? accent : '#1a202a', false);
    } else if (d.kind === 'mg') {
      block(cx, cy, mw, mh, '#6e5a2e');
      block(cx, cy - p, mw, 1, fresh ? '#d9b44a' : '#4a3c1e', false);
    } else {
      block(cx, cy, mw, mh, '#6b7480');
      if (fresh) block(cx, cy - ((mh - 1) * p) / 2, mw, 1, '#d9b44a', false); // 새 탄창 위로 탄이 보인다
    }
  };

  if (m.slide > 0) drawMag(mx, my + m.slide * p * 3, false);
  if (m.drop !== null) {
    // 가속하며 발밑으로 떨어지고 닿을 즈음 사라진다
    ctx.save();
    if (m.drop > 0.75) ctx.globalAlpha *= (1 - m.drop) / 0.25;
    drawMag(mx + side * p * m.drop * 2, my + p * 3 + m.drop * m.drop * Math.max(p, d.y + d.radius - my), false);
    ctx.restore();
  }
  if (m.carry !== null) {
    // 허리 → 총 아래 → 위로 밀어 넣기
    const hx = d.x + side * p;
    const hy = d.y + p * 3;
    const reach = clamp01(m.carry / 0.7);
    const push = clamp01((m.carry - 0.7) / 0.3);
    const cx = hx + (mx - hx) * reach;
    const cy = hy + (my + p * 2 - hy) * reach - push * p * 2;
    drawMag(cx, cy, true);
    block(cx - side * p * 0.5, cy + p * (d.perShell ? 1.5 : mh / 2 + 0.5), 2, 1, '#e0b48c'); // 탄창을 쥔 손
  }
  if (m.lid) {
    const [lx, ly] = at(0.62, -0.2);
    block(lx, ly, 4, 1, TIER_PALETTES[d.tier][0]);
  }
  if (m.belt !== null) {
    // 탄통에서 기관부로 올라가는 탄띠: 걸리는 만큼 한 알씩 늘어난다
    const [tx, ty] = at(0.5, m.lid ? 0.0 : 0.16);
    const n = 5;
    for (let i = 0; i < Math.round(m.belt * n); i++) {
      const f = i / (n - 1);
      block(mx + (tx - mx) * f, my - p * 2 + (ty - my + p * 2) * f, 1, 1, i % 2 ? '#8f7a32' : '#ffdf7a', false);
    }
  }
  if (m.bolt > 0) {
    const [bx, by] = at(part.bolt[0] - m.bolt * 0.3, part.bolt[1]);
    block(bx, by, 2, 1, '#e4ebe6');
    block(bx - side * p, by + p, 2, 1, '#e0b48c', false); // 노리쇠를 잡은 손
  }
  if (m.charge !== null) {
    // 충전: 총열을 따라 불빛이 차오른다
    const n = 4;
    for (let i = 0; i < Math.ceil(m.charge * n); i++) {
      const [gx, gy] = at(0.65 + i * 0.18, 0.28);
      block(gx, gy, 1, 1, m.charge >= 1 ? '#ffffff' : accent, false);
    }
  }
}

/** 산탄총 장전 끝의 펌프: 총을 뒤로 당겼다가 민다. 반환 = 총을 뒤로 당긴 양 (아트 픽셀) */
export function pumpBack(k: number): number {
  return k < 0.2 ? 1 : k < 0.5 ? 2 : 0;
}

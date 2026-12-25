// 무장·편대 표시 (결정 56): 미사일 고정 꺾쇠, 모선 부위, 적 유도 미사일·유인탄, 편대원 이름표·상태판, 미사일 칸, 편대 명령.
// 상태를 읽어 그리기만 한다. 글자·막대 그리기는 AirRenderer 가 넘기는 도구(HudKit)를 쓴다.
import { targetPoint } from '../../air/missiles';
import { leadCover, leadMoving } from '../../air/orders';
import { partPos } from '../../air/parts';
import type { AirState, Craft } from '../../air/state';
import { AIR_WING, WING_ORDERS, wingOrderEffect, type WingOrder } from '../../content/aircraft';
import { AIR_RUN, ENEMY_MISSILE } from '../../content/airWaves';
import type { AirArt } from './airSprites';

export interface HudKit {
  ctx: CanvasRenderingContext2D;
  viewW: number;
  viewH: number;
  bar(x: number, y: number, w: number, h: number, frac: number, color: string): void;
  label(text: string, x: number, y: number, color?: string, size?: number, align?: CanvasTextAlign, font?: string): void;
  uiFont: string;
}

/** 편대 자리별 색 (1·2·3번기). 이름표·상태판·화면 밖 화살표가 같은 색을 쓴다 */
export const SLOT_COLORS = ['#5aa8ff', '#6cf08a', '#ffd27a'] as const;
const DANGER = '#ff5d6c';
const AMBER = '#ffb547';
const GOOD = '#6cf08a';
const MUTED = '#8a9a9c';
const TEXT = '#e4ebe6';
const PANEL = 'rgba(8, 13, 16, 0.82)';

export function slotColor(c: Craft): string {
  return SLOT_COLORS[c.slot % SLOT_COLORS.length];
}

function corners(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const k = r * 0.5;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    ctx.moveTo(x + sx * r, y + sy * (r - k));
    ctx.lineTo(x + sx * r, y + sy * r);
    ctx.lineTo(x + sx * (r - k), y + sy * r);
  }
  ctx.stroke();
}

/** 편대장기 미사일 고정: 고정 중에는 꺾쇠가 오므라들고, 고정되면 붉은 마름모가 붙는다 */
export function drawMissileSeek(ctx: CanvasRenderingContext2D, state: AirState): void {
  const c = state.craft[0];
  const seek = c.seek;
  if (!seek || !c.alive || !c.missile) return;
  const locked = seek.left <= 0;
  const k = seek.total > 0 ? Math.max(0, seek.left / seek.total) : 0;
  const seen = new Set<string>();
  ctx.lineWidth = 2;
  ctx.strokeStyle = locked ? 'rgba(255, 93, 108, 0.95)' : 'rgba(255, 181, 71, 0.8)';
  for (const t of seek.targets) {
    const p = targetPoint(state, t);
    if (!p) continue;
    const key = `${Math.round(p.x)}:${Math.round(p.y)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = Math.min(60, p.radius + 6) + k * 26;
    corners(ctx, p.x, p.y, r);
    if (!locked) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 7);
    ctx.lineTo(p.x + 7, p.y);
    ctx.lineTo(p.x, p.y + 7);
    ctx.lineTo(p.x - 7, p.y);
    ctx.closePath();
    ctx.stroke();
  }
}

/** 모선 부위: 살아 있으면 얇은 테두리(다치면 내구 막대), 부서지면 그을린 자리(hasArt 면 부서진 그림이 따로 있어 생략) */
export function drawBossParts(ctx: CanvasRenderingContext2D, state: AirState, t: number, hasArt = false): void {
  const b = state.boss;
  if (!b || !b.alive) return;
  b.parts.forEach((p, i) => {
    const at = partPos(state, b, i);
    if (!p.alive) {
      if (hasArt) return;
      ctx.fillStyle = 'rgba(10, 8, 10, 0.85)';
      ctx.beginPath();
      ctx.arc(at.x, at.y, p.radius * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 138, 60, ${0.45 + 0.3 * Math.sin(t * 9 + i)})`;
      ctx.fillRect(at.x - 2, at.y - 2, 4, 4);
      return;
    }
    if (p.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(at.x, at.y, p.radius * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = p.kind === 'turret' ? 'rgba(255, 154, 213, 0.65)' : 'rgba(255, 210, 122, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(at.x, at.y, p.radius, 0, Math.PI * 2);
    ctx.stroke();
    if (p.hp < p.maxHp) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(at.x - 13, at.y + p.radius + 3, 26, 4);
      ctx.fillStyle = AMBER;
      ctx.fillRect(at.x - 12, at.y + p.radius + 4, 24 * Math.max(0, p.hp / p.maxHp), 2);
    }
  });
}

/** 적 유도 미사일과 유인탄. art 가 없으면 단순 도형으로 그린다 */
export function drawEnemyMissiles(ctx: CanvasRenderingContext2D, state: AirState, t: number, art: AirArt | null = null): void {
  for (const f of state.flares) {
    if (art) {
      art.decoy(ctx, f.x, f.y, t, f.x);
      continue;
    }
    ctx.fillStyle = `rgba(255, 246, 200, ${0.6 + 0.4 * Math.sin(t * 40 + f.x)})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 154, 60, 0.35)';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const m of state.enemyMissiles) {
    if (!m.alive) continue;
    if (art) art.missile(ctx, 'enemy', m.heading, t, m.x, m.y);
    else {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.heading);
      ctx.fillStyle = 'rgba(255, 93, 108, 0.35)';
      ctx.fillRect(-34, -2, 26, 4);
      ctx.fillStyle = '#ffe27a';
      ctx.fillRect(-13, -2, 5, 4);
      ctx.fillStyle = '#1a0a18';
      ctx.fillRect(-9, -5, 19, 10);
      ctx.fillStyle = DANGER;
      ctx.fillRect(-7, -3, 15, 6);
      ctx.fillStyle = '#fff0fb';
      ctx.fillRect(5, -2, 3, 4);
      ctx.restore();
    }
    // 요격할 수 있다는 표시: 옅은 고리
    ctx.strokeStyle = `rgba(255, 93, 108, ${0.45 + 0.3 * Math.sin(t * 14)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.radius + 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 발사 경고: 노리는 기체 둘레에 오므라드는 붉은 고리
  for (const c of state.craft) {
    if (!c.alive || c.missileWarn <= 0) continue;
    const k = Math.min(1, c.missileWarn / ENEMY_MISSILE.warn);
    ctx.strokeStyle = 'rgba(255, 93, 108, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 24 + 34 * k, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** 동료 기체 이름표: 번호와 작은 내구 막대 */
export function drawWingTags(kit: HudKit, state: AirState): void {
  for (const c of state.craft.slice(1)) {
    if (!c.alive) continue;
    kit.label(`${c.slot + 1}`, c.x, c.y - 28, slotColor(c), 12, 'center');
    const frac = c.hull / c.hullMax;
    kit.bar(c.x - 16, c.y - 24, 32, 3, frac, frac <= AIR_RUN.hullWarningFrac ? DANGER : slotColor(c));
  }
}

/** 동료 상태 글: 가장 급한 것 하나 */
export function craftStateText(c: Craft): { text: string; danger: boolean } {
  if (!c.alive) return { text: '격추됨', danger: true };
  if (c.missileWarn > 0) return { text: '미사일 경고', danger: true };
  if (c.hull <= c.hullMax * AIR_RUN.hullWarningFrac) return { text: '손상 심각', danger: true };
  if (c.dashLeft > 0) return { text: '회피', danger: false };
  if (!c.missile) return { text: '교전', danger: false };
  if (c.missileCooldown > 0) return { text: `재장전 ${c.missileCooldown.toFixed(1)}`, danger: false };
  return { text: c.seek && c.seek.left <= 0 ? '미사일 고정' : '미사일 준비', danger: false };
}

/** 왼쪽 아래 편대 상태판: 동료마다 한 줄, 그 위에 명령 */
export function drawWingPanel(kit: HudKit, state: AirState, bottom: number): void {
  if (state.wingSize <= 1) return;
  const { ctx } = kit;
  const x = 8;
  const w = 300;
  const rowH = 32;
  const others = state.craft.slice(1).sort((a, b) => a.slot - b.slot);
  let y = bottom - others.length * (rowH + 4) - 48;
  // 명령 1·2·3
  const orders = Object.entries(WING_ORDERS) as [WingOrder, (typeof WING_ORDERS)[WingOrder]][];
  const ow = w / orders.length;
  orders.forEach(([id, o], i) => {
    const on = state.wingOrder === id;
    ctx.fillStyle = on ? 'rgba(255, 181, 71, 0.9)' : PANEL;
    ctx.fillRect(x + i * ow, y, ow - 3, 22);
    ctx.font = `bold 11px ${kit.uiFont}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#14100a' : MUTED;
    ctx.fillText(`${o.key} ${o.name}`, x + i * ow + (ow - 3) / 2, y + 15);
  });
  // 지금 명령의 효과. 모여서 방어는 실제로 곁에 붙어 막고 있는 만큼을 보여 준다
  y += 24;
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w - 3, 20);
  const cover = leadCover(state);
  const effect = cover > 0 ? `막는 중: 편대장 피해 −${Math.round(cover * 100)}%` : leadMoving(state) ? wingOrderEffect(state.wingOrder) : state.leadIdle > AIR_WING.idleAfter ? '멈춰 있음 — 동료 화력과 명령 효과가 준다' : '움직여야 명령 효과가 난다';
  kit.label(effect, x + (w - 3) / 2, y + 14, cover > 0 ? GOOD : TEXT, 11, 'center', kit.uiFont);
  y += 24;
  for (const c of others) {
    const st = craftStateText(c);
    ctx.globalAlpha = c.alive ? 1 : 0.6;
    ctx.fillStyle = PANEL;
    ctx.fillRect(x, y, w, rowH);
    ctx.fillStyle = slotColor(c);
    ctx.fillRect(x, y, 4, rowH);
    kit.label(`${c.slot + 1}번기 ${c.pilot?.callsign ?? c.name}`, x + 12, y + 14, slotColor(c), 12, 'left', kit.uiFont);
    kit.label(st.text, x + w - 8, y + 14, st.danger ? DANGER : TEXT, 11, 'right', kit.uiFont);
    const frac = c.alive ? c.hull / c.hullMax : 0;
    kit.bar(x + 12, y + 21, 210, 6, frac, frac <= AIR_RUN.hullWarningFrac ? DANGER : slotColor(c));
    kit.label(`${Math.max(0, Math.ceil(c.hull))}`, x + w - 8, y + 28, TEXT, 11, 'right');
    ctx.globalAlpha = 1;
    y += rowH + 4;
  }
}

/** 미사일 보류 표시 색 (편대 명령 배너와 같은 파랑) */
const HOLD = '#5aa8ff';

/** 자물쇠 표식 (10×13) */
function lockIcon(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y, 8, 2);
  ctx.fillRect(x + 1, y, 2, 6);
  ctx.fillRect(x + 7, y, 2, 6);
  ctx.fillRect(x, y + 5, 10, 8);
  ctx.fillStyle = '#0a0c12';
  ctx.fillRect(x + 4, y + 7, 2, 4);
}

/** 미사일 칸과 유인탄 (회피·부스트 판 오른쪽) */
export function drawMissilePanel(kit: HudKit, state: AirState, x: number, y: number, clock: number): void {
  const c = state.craft[0];
  const { ctx } = kit;
  const w = 168;
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w, 84);
  const m = c.missile;
  const hold = state.missileHold;
  if (hold) {
    // 미사일 보류(T): 칸에 파란 테를 두르고 자물쇠와 글로 알린다 (색 하나에만 기대지 않는다)
    ctx.strokeStyle = HOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, 82);
    lockIcon(ctx, x + w - 52, y + 5, HOLD);
    kit.label('보류', x + w - 8, y + 16, HOLD, 12, 'right', kit.uiFont);
  } else if (state.craft.some((k) => k.alive && k.missile)) kit.label('T 보류', x + w - 8, y + 16, MUTED, 10, 'right', kit.uiFont);
  if (m) {
    const manual = m.manual && !state.autoHeavy;
    const locked = c.seek !== null && c.seek.left <= 0;
    const ready = c.missileCooldown <= 0;
    // 보류 중에도 직접 쏘는 대형은 쏠 수 있다. 자동 미사일은 조준도 발사도 멈춘다
    const held = hold && !manual;
    kit.label(m.name, x + 8, y + 16, TEXT, 12, 'left', kit.uiFont);
    const state1 = !ready ? `재장전 ${c.missileCooldown.toFixed(1)}초` : held ? '발사 멈춤 — T 해제' : locked ? (manual ? '고정 — R 발사' : '발사') : c.seek ? '고정 중' : '표적 없음';
    const hot = ready && locked && manual;
    kit.label(state1, x + 8, y + 34, held && ready ? HOLD : hot && Math.floor(clock * 6) % 2 === 0 ? '#ffffff' : hot ? DANGER : ready ? AMBER : MUTED, 11, 'left', kit.uiFont);
    kit.label(manual ? '[R]' : held ? '멈춤' : '자동', x + w - 8, y + 34, manual ? AMBER : MUTED, 11, 'right');
    const frac = !ready ? 1 - c.missileCooldown / m.reload : held ? 1 : c.seek && c.seek.total > 0 ? 1 - c.seek.left / c.seek.total : 0;
    kit.bar(x + 8, y + 41, w - 16, 5, frac, !ready ? '#5aa8ff' : held ? 'rgba(90, 168, 255, 0.4)' : locked ? DANGER : AMBER);
    if (held && ready) {
      // 잠긴 막대: 빗금
      ctx.fillStyle = '#0a0c12';
      for (let i = 6; i < w - 16; i += 12) ctx.fillRect(x + 8 + i, y + 41, 4, 5);
    }
  } else kit.label('미사일 없음', x + 8, y + 16, MUTED, 12, 'left', kit.uiFont);
  // 유인탄: 적 미사일이 가까우면 저절로 나간다
  kit.label('유인탄', x + 8, y + 68, MUTED, 11, 'left', kit.uiFont);
  for (let i = 0; i < c.flareMax; i++) {
    ctx.fillStyle = i < c.flares ? '#ffe27a' : 'rgba(255, 226, 122, 0.18)';
    ctx.fillRect(x + 56 + i * 16, y + 59, 11, 11);
  }
  if (c.missileWarn > 0 || state.enemyMissiles.some((e) => e.alive && e.target === c)) {
    if (Math.floor(clock * 8) % 2 === 0) kit.label('미사일!', x + w - 8, y + 68, DANGER, 12, 'right', kit.uiFont);
  }
}

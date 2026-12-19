// 분대 그리기 (작업 C): 병과 5종 대원, 무기 단계 3개, 쓰러짐·출혈 시간·업기, 대원별 HP 막대, 분대장 표식.
// 분대 시뮬레이션 상태(작업 A)의 모양에 묶이지 않도록, 렌더러가 상태를 SoldierDrawState 로 바꿔 넘긴다.
// 상태를 읽기만 하고, 애니메이션은 시뮬레이션 시간(time)을 쓴다(일시정지 중 정지).
// 모든 표시는 장식이며 판정과 무관하다.
import { CLASS_NAMES } from '../content/content';
import {
  AGENT_SHEET,
  CARTOON,
  CLASS_COLORS,
  CLASS_WEAPON_KIND,
  PIXEL,
  SOLDIER_FX,
  TIER_FX,
  WEAPON_SPRITE,
  type WeaponKind,
} from '../content/visuals';
import { findGun } from '../content/guns';
import type { ClassId, GunId, WeaponTier } from '../squad/contract';
import { BUFF_INFO, type BuffKind } from './squadBuffs';
import { weaponMuzzle } from './shapes';
import { drawGuardFans, drawKneelingCell, drawPoseOverlay, poseOf, standingAdjust, walkFrame } from './squadPoseDraw';
import type { Grid, SpriteBank } from './sprites';

/**
 * 런 안 대원 상태 (표시용). active = 싸우는 중, downed = 쓰러짐, carried = 업힘,
 * dead = 전사(빛바랜 시신 + 인식표), extracted = 탈출 완료(그리지 않음)
 */
export type SoldierLife = 'active' | 'downed' | 'carried' | 'dead' | 'extracted';

export interface SoldierDrawState {
  id: string;
  name: string;
  classId: ClassId;
  tier: WeaponTier;
  x: number;
  y: number;
  /** 충돌 반지름 (스프라이트 크기 기준과 같으면 1배) */
  radius: number;
  hp: number;
  maxHp: number;
  life: SoldierLife;
  /** 바라보는 방향 (이동 방향 또는 조준 방향) */
  faceX: number;
  faceY: number;
  /** 무기 조준 방향 (없으면 바라보는 방향) */
  aimX?: number;
  aimY?: number;
  moving: boolean;
  /** 피격 번쩍임 중 */
  hitFlash: boolean;
  /** 무적 깜박임 중 */
  invulnerable?: boolean;
  /** 막 발사함 (총구 섬광) */
  firing: boolean;
  /** 다른 대원을 업고 있음 (사격 불가) */
  carrying: boolean;
  /** 업힌 대원이면 업은 대원 id */
  carrierId: string | null;
  /** 출혈 시간 (쓰러짐·업힘일 때). 남은 초 / 최대 초 */
  bleedLeft: number;
  bleedMax: number;
  /** 안정화됨 (출혈 정지) */
  stabilized: boolean;
  /** 분대장 */
  leader: boolean;
  /**
   * 장전 (결정 28, 분대 설계 3.5). 없으면 탄창 표시를 하지 않는다(로켓·수류탄 전용 등).
   * ammo = 탄창에 남은 탄, magazine = 탄창 크기, reload = 장전 진행 0~1 (장전 중이 아니면 null),
   * perShell = 한 발씩 장전(산탄총): 탄이 한 칸씩 차오르는 표시
   */
  ammo?: number;
  magazine?: number;
  reload?: number | null;
  perShell?: boolean;
  /** 든 총 (결정 35·43). 있으면 손에 든 무기 모양을 총 계열로, 없으면 병과 대표 무기로 그린다 */
  gun?: GunId;
  /** 의무병 야전 지휘 오라 반경 (활동 중이고 능력이 있으면 > 0, 분대 설계 12.10) */
  auraRadius?: number;
  /** 기관총 예열 0~1 (12.8, Soldier.spin). 총구 화염이 커지고 탄창 막대 아래에 예열 눈금 */
  spin?: number;
  /** 켜진 강화 (야전 지휘·전투 자극제·사기 진작, 12.10). 발밑 HP 막대 오른쪽에 작은 표시 */
  buffs?: readonly BuffKind[];
}

/** 손에 든 무기 스프라이트 종류: 총 계열(돌격소총·산탄총·저격총·기관총) 또는 병과 대표 무기 */
export function weaponKindOf(s: Pick<SoldierDrawState, 'classId' | 'gun'>): WeaponKind {
  const fam = s.gun ? findGun(s.gun)?.family : undefined;
  return fam ?? CLASS_WEAPON_KIND[s.classId];
}

/** 의무병 오라 색 (강화 = 초록) */
const AURA_COLOR = '#6cf08a';

const PX = PIXEL.wuPerPx;
const FONT = "'Cascadia Mono', 'D2Coding', Consolas, monospace";
const SHEET_RADIUS = 14; // 요원 시트 16px = 32wu 가 판정 반지름 14 기준

function snap(v: number): number {
  return Math.round(v / PX) * PX;
}

function drawCell(ctx: CanvasRenderingContext2D, g: Grid, col: number, row: number, x: number, y: number, scale: number): void {
  const size = g.cell * g.wu * scale;
  ctx.drawImage(g.canvas, col * g.cell, row * g.cell, g.cell, g.cell, snap(x) - size / 2, snap(y) - size / 2, size, size);
}

function dirRow(angle: number, rows: number): number {
  const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.round((a / (Math.PI * 2)) * rows) % rows;
}

function faceRow(fx: number, fy: number): number {
  const r = AGENT_SHEET.rows;
  return Math.abs(fx) >= Math.abs(fy) ? (fx >= 0 ? r.right : r.left) : fy >= 0 ? r.down : r.up;
}

/** 누운 몸: 아래 보기 첫 프레임을 90° 돌려 그린다 (90° 회전은 픽셀이 깨지지 않는다) */
function drawLying(ctx: CanvasRenderingContext2D, sheet: Grid, x: number, y: number, scale: number, flip: boolean): void {
  const cell = sheet.cell;
  const size = cell * sheet.wu * scale;
  ctx.save();
  ctx.translate(snap(x), snap(y));
  ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2);
  ctx.drawImage(sheet.canvas, 0, AGENT_SHEET.rows.down * cell, cell, cell, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** 스프라이트가 없을 때의 단순 대원 표시 (병과 색 몸 + 방향 표시) */
function drawFallbackSoldier(ctx: CanvasRenderingContext2D, s: SoldierDrawState, lying: boolean): void {
  const c = CLASS_COLORS[s.classId];
  const r = s.radius;
  ctx.save();
  ctx.translate(s.x, s.y);
  if (lying) {
    ctx.fillStyle = s.hitFlash ? '#ffffff' : c.shade;
    ctx.fillRect(-r, -r * 0.45, r * 2, r * 0.9);
    ctx.fillStyle = c.main;
    ctx.fillRect(r * 0.4, -r * 0.4, r * 0.6, r * 0.8);
  } else {
    ctx.rotate(Math.atan2(s.faceY, s.faceX));
    ctx.fillStyle = s.hitFlash ? '#ffffff' : c.main;
    ctx.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
    ctx.fillStyle = c.shade;
    ctx.fillRect(r * 0.2, -r * 0.2, r * 1.0, r * 0.4);
  }
  ctx.restore();
}

/** 바닥 층: 쓰러진 대원의 핏자국(출혈 진행에 따라 커짐), 활동 중 대원의 발밑 고리 */
export function drawSquadGround(ctx: CanvasRenderingContext2D, members: readonly SoldierDrawState[]): void {
  drawGuardFans(ctx, members); // 사주경계 부채꼴 (설정에서 끔)
  for (const s of members) if (s.auraRadius && s.life === 'active') drawAuraRing(ctx, s.x, s.y + s.radius * 0.7, s.auraRadius);
  for (const s of members) {
    if (s.life === 'downed' || s.life === 'dead') {
      const k = s.life === 'dead' || s.bleedMax <= 0 ? 1 : 1 - s.bleedLeft / s.bleedMax;
      const r = 6 + k * 10;
      ctx.fillStyle = 'rgba(92, 20, 30, 0.75)';
      const x = snap(s.x + 2);
      const y = snap(s.y + 4);
      ctx.fillRect(x - snap(r), y - snap(r * 0.6), snap(r * 2), snap(r * 1.2));
      ctx.fillRect(x - snap(r * 0.6), y - snap(r), snap(r * 1.2), snap(r * 2));
    } else if (s.life === 'active') {
      const c = CLASS_COLORS[s.classId];
      ctx.strokeStyle = s.leader ? 'rgba(255, 209, 102, 0.7)' : hexAlpha(c.accent, 0.45);
      ctx.lineWidth = s.leader ? 2 : 1.5;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + s.radius * 0.7, s.radius + 4, (s.radius + 4) * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/** 의무병 야전 지휘 오라: 옅은 원판 + 픽셀 점선 고리 (반경 = 시뮬레이션 수치) */
function drawAuraRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = hexAlpha(AURA_COLOR, 0.045);
  ctx.beginPath();
  ctx.ellipse(x, y, r, r, 0, 0, Math.PI * 2);
  ctx.fill();
  const n = 48;
  ctx.fillStyle = hexAlpha(AURA_COLOR, 0.42);
  for (let i = 0; i < n; i += 2) {
    const a = (i / n) * Math.PI * 2;
    ctx.fillRect(snap(x + Math.cos(a) * r) - PX / 2, snap(y + Math.sin(a) * r) - PX / 2, PX * 2, PX);
  }
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** 몸 층: 쓰러진 몸, 활동 중 대원과 무기·총구 섬광, 업힌 대원(업은 대원 어깨 위) */
export function drawSquadBodies(
  ctx: CanvasRenderingContext2D,
  bank: SpriteBank | null,
  members: readonly SoldierDrawState[],
  time: number,
): void {
  // 전사자: 빛바랜 누운 몸 (가장 아래)
  for (const s of members) {
    if (s.life !== 'dead') continue;
    const sheet = bank?.soldiers?.[s.classId];
    ctx.globalAlpha = 0.5;
    if (sheet) drawLying(ctx, sheet, s.x, s.y + 4, s.radius / SHEET_RADIUS, (hashId(s.id) & 1) === 0);
    else drawFallbackSoldier(ctx, s, true);
    ctx.globalAlpha = 1;
  }
  // 쓰러진 몸 (서 있는 대원보다 아래)
  for (const s of members) {
    if (s.life !== 'downed') continue;
    const sheet = (s.hitFlash ? bank?.soldiersFlash : bank?.soldiers)?.[s.classId];
    if (sheet) drawLying(ctx, sheet, s.x, s.y + 4, s.radius / SHEET_RADIUS, (hashId(s.id) & 1) === 0);
    else drawFallbackSoldier(ctx, s, true);
  }
  // 위쪽(화면 뒤)부터 그려 겹침 순서를 맞춘다
  const standing = members.filter((s) => s.life === 'active').sort((a, b) => a.y - b.y);
  for (const s of standing) {
    if (s.invulnerable && Math.sin(time * 40) < 0) ctx.globalAlpha = 0.45;
    drawStanding(ctx, bank, s, time);
    ctx.globalAlpha = 1;
    // 업힌 대원: 업은 대원 어깨 위에 가로로 눕혀 그린다
    if (s.carrying) {
      const carried = members.find((m) => m.life === 'carried' && m.carrierId === s.id);
      if (carried) {
        const sheet = bank?.soldiers?.[carried.classId];
        const cx = s.x;
        const cy = s.y - s.radius * 0.9;
        if (sheet) drawLying(ctx, sheet, cx, cy, (carried.radius / SHEET_RADIUS) * 0.85, false);
        else drawFallbackSoldier(ctx, { ...carried, x: cx, y: cy }, true);
      }
    }
  }
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return h >>> 0;
}

function drawStanding(ctx: CanvasRenderingContext2D, bank: SpriteBank | null, s: SoldierDrawState, time: number): void {
  const sheet = (s.hitFlash ? bank?.soldiersFlash : bank?.soldiers)?.[s.classId];
  // 사주경계 자세 (결정 30, squadPoseDraw.ts): 몸·총은 경계 구역을 보고, 조준 중에는 시뮬레이션 방향 그대로
  const adj = standingAdjust(s, poseOf(s));
  const faceX = adj ? adj.faceX : s.faceX;
  const faceY = adj ? adj.faceY : s.faceY;
  const angle = adj ? adj.weaponAngle : Math.atan2(s.aimY ?? s.faceY, s.aimX ?? s.faceX);
  const aimY = Math.sin(angle);
  const scale = s.radius / SHEET_RADIUS;
  const weapon = !s.carrying ? bank?.set?.weapons[weaponKindOf(s)][s.tier] : undefined;
  // 위를 겨누면 무기가 몸 뒤로 간다
  const weaponBehind = aimY < -0.35;
  // 무기 스프라이트는 이미 CARTOON.weaponScale 로 크게 구워져 있다
  const wScale = s.radius / WEAPON_SPRITE.baseRadius;
  const wx = s.x + (adj?.weaponDX ?? 0);
  const wy = s.y + 2 + (adj?.weaponDY ?? 0);
  if (weapon && weaponBehind) drawCell(ctx, weapon, 0, dirRow(angle, weapon.rows), wx, wy, wScale);
  if (sheet) {
    const row = faceRow(faceX, faceY);
    if (adj?.kneel) {
      drawKneelingCell(ctx, sheet, 0, row, s.x, s.y, scale, CLASS_COLORS[s.classId].shade, faceX);
    } else {
      const frame = adj ? walkFrame(time, adj.walkRate, hashId(s.id)) : s.moving ? Math.floor(time * AGENT_SHEET.framesPerSecond + hashId(s.id) * 0.13) % AGENT_SHEET.frames : 0;
      drawCell(ctx, sheet, frame, row, s.x, s.y, scale);
    }
  } else {
    drawFallbackSoldier(ctx, adj ? { ...s, faceX, faceY } : s, false);
  }
  if (weapon && !weaponBehind) drawCell(ctx, weapon, 0, dirRow(angle, weapon.rows), wx, wy, wScale);
  if (s.firing && !s.carrying) drawMuzzle(ctx, { ...s, x: wx, y: wy - 2 }, angle);
}

/** 단계 색 총구 섬광 (픽셀 십자) */
function drawMuzzle(ctx: CanvasRenderingContext2D, s: SoldierDrawState, angle: number): void {
  const m = weaponMuzzle(weaponKindOf(s), (s.radius / SHEET_RADIUS) * WEAPON_SPRITE.baseRadius * CARTOON.weaponScale);
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const x = snap(s.x + ca * m.x - sa * m.y);
  const y = snap(s.y + 2 + sa * m.x + ca * m.y);
  const fx = TIER_FX[s.tier];
  // 기관총 예열(12.8): 예열될수록 화염 십자가 길어지고, 거의 다 오르면 대각 불꽃까지 (큰 총구 화염)
  const heat = weaponKindOf(s) === 'mg' ? Math.max(0, Math.min(1, s.spin ?? 0)) : 0;
  const arm = PX * (2 + Math.round(heat * 3));
  ctx.fillStyle = fx.muzzle;
  ctx.fillRect(x - arm, y - PX / 2, arm * 2, PX);
  ctx.fillRect(x - PX / 2, y - arm, PX, arm * 2);
  if (heat >= 0.75) {
    for (const [dx, dy] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      ctx.fillRect(x + dx * PX * 2 - PX / 2, y + dy * PX * 2 - PX / 2, PX, PX);
    }
  }
  ctx.fillStyle = fx.core;
  ctx.fillRect(x - PX / 2, y - PX / 2, PX, PX);
  if (heat >= 0.5) ctx.fillRect(x - PX - PX / 2, y - PX / 2, PX * 3, PX);
}

/** 위 층: HP 막대, 분대장 표식, 출혈 시간 고리·숫자, 업힘 표시 */
export function drawSquadOverlay(ctx: CanvasRenderingContext2D, members: readonly SoldierDrawState[], time: number): void {
  const f = SOLDIER_FX;
  for (const s of members) {
    if (s.life === 'active') {
      drawHpBar(ctx, s);
      if (s.buffs?.length) drawBuffPips(ctx, s, s.buffs);
      if (!s.carrying) {
        drawAmmo(ctx, s);
        drawSpin(ctx, s);
        drawReload(ctx, s);
      }
      if (s.leader) {
        // 금색 갈매기 표식 (분대장)
        const x = snap(s.x);
        const y = snap(s.y - s.radius - 14);
        ctx.fillStyle = '#000000';
        ctx.fillRect(x - PX * 3, y - PX, PX * 6, PX * 3);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(x - PX * 2, y - PX, PX, PX);
        ctx.fillRect(x + PX, y - PX, PX, PX);
        ctx.fillRect(x - PX, y, PX * 2, PX);
      }
    } else if (s.life === 'downed') {
      drawBleed(ctx, s, s.x, s.y + 4, time, f.bleedRing);
    } else if (s.life === 'dead') {
      drawDogTag(ctx, s.x, s.y - 14);
      label(ctx, `${s.name} · 전사`, s.x, s.y + 20, 'rgba(200, 200, 200, 0.75)', 10);
    } else if (s.life === 'carried') {
      const carrier = members.find((m) => m.id === s.carrierId);
      if (carrier) {
        // 업힌 동안 출혈 시간은 멈춘다: 흐린 숫자로만 표시
        label(ctx, `업힘 ${Math.ceil(s.bleedLeft)}`, carrier.x, carrier.y - carrier.radius - 30, 'rgba(255, 209, 102, 0.9)', 10);
      }
    }
  }
  drawPoseOverlay(ctx, members); // "접촉!" 말풍선·분대장 수신호 (결정 30)
}

/** 인식표: 사슬에 달린 작은 은색 판 (전사 표식) */
function drawDogTag(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const x = snap(cx);
  const y = snap(cy);
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - PX * 3, y - PX * 2, PX * 6, PX * 6);
  ctx.fillStyle = '#9aa3ae';
  ctx.fillRect(x - PX * 2, y - PX * 3, PX, PX);
  ctx.fillRect(x + PX, y - PX * 3, PX, PX);
  ctx.fillStyle = '#c9ced6';
  ctx.fillRect(x - PX * 2, y - PX, PX * 4, PX * 4);
  ctx.fillStyle = '#5b636e';
  ctx.fillRect(x - PX, y, PX * 2, PX);
  ctx.fillRect(x - PX, y + PX * 2, PX * 2, PX);
}

/** 탄창: HP 막대 바로 아래. 탄창이 작으면(≤8) 탄 칸, 크면 막대. 30% 아래는 주황, 장전 중은 진행만큼 차오름 */
function drawAmmo(ctx: CanvasRenderingContext2D, s: SoldierDrawState): void {
  if (s.magazine === undefined || s.ammo === undefined || s.magazine <= 0) return;
  const f = SOLDIER_FX;
  const w = f.hpBarW;
  const x = snap(s.x - w / 2);
  const y = snap(s.y + s.radius + 6) + f.hpBarH + PX;
  const reloading = s.reload !== null && s.reload !== undefined;
  // 한 발씩 장전은 실제 탄 수가 차오르고, 통째 장전은 진행률을 막대로 보여 준다
  const ratio = reloading && !s.perShell ? s.reload! : s.ammo / s.magazine;
  const low = !reloading && ratio < 0.3;
  const color = reloading ? '#7fd4ff' : low ? '#ffb547' : '#e4ebe6';
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - PX / 2, y - PX / 2, w + PX, PX * 2);
  if (s.magazine <= 8) {
    const cell = w / s.magazine;
    const filled = reloading && !s.perShell ? Math.floor(s.reload! * s.magazine) : s.ammo;
    for (let i = 0; i < s.magazine; i++) {
      ctx.fillStyle = i < filled ? color : '#2a2f33';
      ctx.fillRect(snap(x + i * cell), y, Math.max(PX, snap(cell) - PX), PX);
    }
  } else {
    ctx.fillStyle = '#2a2f33';
    ctx.fillRect(x, y, w, PX);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, snap(w * Math.max(0, Math.min(1, ratio))), PX);
  }
}

/** 예열 눈금 색: 식음 → 주황 → 붉은 주황 → 백열 */
export function spinColor(spin: number): string {
  if (spin >= 0.95) return '#fff3b0';
  if (spin >= 0.6) return '#ff6a3a';
  return '#ffb547';
}

/** 기관총 예열 (12.8): 탄창 막대 바로 아래 6칸 눈금. 예열이 조금이라도 있을 때만 */
function drawSpin(ctx: CanvasRenderingContext2D, s: SoldierDrawState): void {
  const spin = s.spin ?? 0;
  if (spin <= 0.02 || weaponKindOf(s) !== 'mg') return;
  const f = SOLDIER_FX;
  const w = f.hpBarW;
  const x = snap(s.x - w / 2);
  const y = snap(s.y + s.radius + 6) + f.hpBarH + PX * 3;
  const n = 6;
  const cell = w / n;
  const on = Math.ceil(Math.min(1, spin) * n);
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - PX / 2, y - PX / 2, w + PX, PX * 2);
  const color = spinColor(spin);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i < on ? color : '#2a2320';
    ctx.fillRect(snap(x + i * cell), y, Math.max(PX, snap(cell) - PX), PX);
  }
}

/** 장전 중: 머리 위 원형 진행(픽셀 칸 12개) */
function drawReload(ctx: CanvasRenderingContext2D, s: SoldierDrawState): void {
  if (s.reload === null || s.reload === undefined) return;
  const n = 12;
  // 머리 오른쪽 위 (분대장 표식과 겹치지 않게)
  const cx = s.x + s.radius + 6;
  const cy = s.y - s.radius - 2;
  const r = 6;
  const on = Math.floor(s.reload * n);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const px = snap(cx + Math.cos(a) * r);
    const py = snap(cy + Math.sin(a) * r);
    ctx.fillStyle = '#000000';
    ctx.fillRect(px - PX, py - PX, PX * 2, PX * 2);
    ctx.fillStyle = i < on ? '#7fd4ff' : '#2a3a42';
    ctx.fillRect(px - PX / 2, py - PX / 2, PX, PX);
  }
  // 장전 외침 말풍선은 무기별 문구·반복 제한이 있는 tactical/reloadShout.ts 가 그린다 (분대 설계 12.2)
}

/**
 * 강화 표시 (12.10 "발밑에 작은 표시"): HP 막대 오른쪽에 강화마다 작은 픽셀 기호를 나란히.
 * 야전 지휘 = 초록 십자, 전투 자극제 = 주황 위 화살표, 사기 진작 = 금색 갈매기
 */
function drawBuffPips(ctx: CanvasRenderingContext2D, s: SoldierDrawState, buffs: readonly BuffKind[]): void {
  const y = snap(s.y + s.radius + 6) + PX;
  buffs.forEach((b, i) => {
    const x = snap(s.x + SOLDIER_FX.hpBarW / 2 + 4 + i * PX * 4);
    ctx.fillStyle = '#000000';
    ctx.fillRect(x - PX * 2, y - PX * 2, PX * 4, PX * 4);
    ctx.fillStyle = BUFF_INFO[b].color;
    if (b === 'command') {
      ctx.fillRect(x - PX - PX / 2, y - PX / 2, PX * 3, PX);
      ctx.fillRect(x - PX / 2, y - PX - PX / 2, PX, PX * 3);
    } else if (b === 'stim') {
      ctx.fillRect(x - PX / 2, y - PX - PX / 2, PX, PX * 3);
      ctx.fillRect(x - PX - PX / 2, y - PX / 2, PX, PX);
      ctx.fillRect(x + PX / 2, y - PX / 2, PX, PX);
    } else {
      ctx.fillRect(x - PX - PX / 2, y + PX / 2, PX, PX);
      ctx.fillRect(x - PX / 2, y - PX / 2, PX, PX);
      ctx.fillRect(x + PX / 2, y + PX / 2, PX, PX);
    }
  });
}

function drawHpBar(ctx: CanvasRenderingContext2D, s: SoldierDrawState): void {
  const f = SOLDIER_FX;
  const ratio = Math.max(0, Math.min(1, s.hp / Math.max(1, s.maxHp)));
  const w = f.hpBarW;
  const x = snap(s.x - w / 2);
  const y = snap(s.y + s.radius + 6);
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - PX / 2, y - PX / 2, w + PX, f.hpBarH + PX);
  ctx.fillStyle = '#2a1418';
  ctx.fillRect(x, y, w, f.hpBarH);
  ctx.fillStyle = ratio > 0.5 ? '#6cf08a' : ratio > 0.25 ? '#ffb547' : '#ff5d6c';
  ctx.fillRect(x, y, snap(w * ratio), f.hpBarH);
  // 병과 색 눈금 (누구의 막대인지)
  ctx.fillStyle = CLASS_COLORS[s.classId].accent;
  ctx.fillRect(x - PX * 2, y, PX, f.hpBarH);
}

function drawBleed(ctx: CanvasRenderingContext2D, s: SoldierDrawState, x: number, y: number, time: number, ring: number): void {
  const f = SOLDIER_FX;
  const frac = s.bleedMax > 0 ? Math.max(0, s.bleedLeft / s.bleedMax) : 0;
  const critical = !s.stabilized && frac < f.bleedCritical;
  const blinkOff = critical && Math.sin(time * 12) < 0;
  const color = s.stabilized ? '#6cf08a' : critical ? '#ff5d6c' : '#ffb547';
  // 픽셀 칸 고리: 남은 비율만큼 칸이 켜진다 (12시 방향부터 시계 방향으로 줄어든다)
  const n = f.bleedSegments;
  const on = s.stabilized ? n : Math.ceil(frac * n);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const px = snap(x + Math.cos(a) * ring);
    const py = snap(y + Math.sin(a) * ring * 0.8);
    ctx.fillStyle = '#000000';
    ctx.fillRect(px - PX, py - PX, PX * 2, PX * 2);
    if (i < on && !blinkOff) {
      ctx.fillStyle = color;
      ctx.fillRect(px - PX / 2, py - PX / 2, PX, PX);
    }
  }
  const text = s.stabilized ? '안정' : `${Math.ceil(s.bleedLeft)}`;
  label(ctx, text, x, y - ring - 12, blinkOff ? 'rgba(255, 93, 108, 0.5)' : color, s.stabilized ? 12 : 15);
  label(ctx, s.name || CLASS_NAMES[s.classId], x, y + ring + 10, 'rgba(228, 235, 230, 0.8)', 10);
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number): void {
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

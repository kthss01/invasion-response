// 분대 그리기 (작업 C): 병과 5종 대원, 무기 단계 3개, 쓰러짐·출혈 시간·업기, 대원별 HP 막대, 분대장 표식.
// 분대 시뮬레이션 상태(작업 A)의 모양에 묶이지 않도록, 렌더러가 상태를 SoldierDrawState 로 바꿔 넘긴다.
// 상태를 읽기만 하고, 애니메이션은 시뮬레이션 시간(time)을 쓴다(일시정지 중 정지).
// 모든 표시는 장식이며 판정과 무관하다.
import { CLASS_NAMES } from '../content/content';
import {
  CARTOON,
  CLASS_COLORS,
  CLASS_WEAPON_KIND,
  PIXEL,
  SOLDIER_FX,
  WEAPON_SPRITE,
  type WeaponKind,
} from '../content/visuals';
import { findGun } from '../content/guns';
import type { ClassId, GunId, WeaponTier } from '../squad/contract';
import { BUFF_INFO, type BuffKind } from './squadBuffs';
import { weaponMuzzle } from './shapes';
import type { SoldierPose } from './squadPose';
import { drawGuardFans, drawPoseOverlay, poseOf, standingAdjust, walkFrame } from './squadPoseDraw';
import type { ArmorTier } from './soldier/armorLook';
import { fieldSheet } from './soldier/fieldSheets';
import type { OfficerGrade } from './soldier/officerLook';
import { FIELD_FRAMES, FIELD_ROWS } from './soldier/fieldSoldierArt';
import type { SoldierAct } from './soldier/soldierActs';
import { drawReload, pumpBack, reloadMotion, type ReloadMotion } from './soldier/reloadMotion';
import { AMMO_COLORS, PIP_OFF, pipWidth, type AmmoState } from './ammoPips';
import { drawCells, type CellView } from './cellsView';
import { visualSettings } from './visualSettings';
import { drawChevrons } from './fx/commandFx';
import { gunLook } from './fx/gunLook';
import { drawMuzzleFx } from './fx/weaponFx';
import type { GeneLook } from './enhanced/marks';
import { MECH_HEAD, barDrop, drawMech, drawMechDown, drawMechWork, headRise, type MechDraw } from './enhanced/mechView';
import type { Grid, SpriteBank } from './sprites';

/**
 * 런 안 대원 상태 (표시용). active = 싸우는 중, downed = 쓰러짐, carried = 업힘,
 * dead = 전사(빛바랜 시신 + 인식표), extracted = 탈출 완료(그리지 않음), boarding = 수송기에 막 오름(잠깐 오르는 모습)
 */
export type SoldierLife = 'active' | 'downed' | 'carried' | 'dead' | 'extracted' | 'boarding';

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
  /** 체력 칸 규칙이 켜진 런의 칸·보호막 (cellsView.ts). 없으면 체력 막대 */
  cells?: CellView | null;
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
  /** 지금 지휘하는 대원 (분대장, 쓰러지면 지휘 대행) */
  leader: boolean;
  /** 지휘 대행인가 (갈매기가 한 줄이다) */
  acting?: boolean;
  /**
   * 장전 (결정 28, 분대 설계 3.5). 없으면 탄창 표시를 하지 않는다(로켓·수류탄 전용 등).
   * ammo = 탄창에 남은 탄, magazine = 탄창 크기, reload = 장전 진행 0~1 (장전 중이 아니면 null),
   * perShell = 한 발씩 장전(산탄총): 탄이 한 칸씩 차오르는 표시
   */
  ammo?: number;
  magazine?: number;
  reload?: number | null;
  perShell?: boolean;
  /** 지금 장전 동작 하나의 진행 0~1 (한 발씩이면 그 한 발). 없으면 reload 에서 짐작한다 */
  reloadStep?: number | null;
  /** 탄약 칸 (ammoPips.ts, 분대 카드와 같은 값) */
  pips?: number;
  filled?: number;
  ammoState?: AmmoState;
  /** 든 총 (결정 35·43). 있으면 손에 든 무기 모양을 총 계열로, 없으면 병과 대표 무기로 그린다 */
  gun?: GunId;
  /** 의무병 야전 지휘 오라 반경 (활동 중이고 능력이 있으면 > 0, 분대 설계 12.10) */
  auraRadius?: number;
  /** 기관총 예열 0~1 (12.8, Soldier.spin). 총구 화염이 커지고 탄창 막대 아래에 예열 눈금 */
  spin?: number;
  /** 방어구 겉모습 단계 (결정 57, soldier/armorLook.ts). 없으면 기본 */
  armor?: ArmorTier;
  /** 짧은 동작 (투척·치료·피격·로켓·탑승, soldier/soldierActs.ts) */
  act?: SoldierAct | null;
  /** 구급 키트로 동료를 처치하는 중 (무릎 꿇고 치료 자세) */
  healing?: boolean;
  /** 켜진 강화 (야전 지휘·전투 자극제·사기 진작, 12.10). 발밑 HP 막대 오른쪽에 작은 표시 */
  buffs?: readonly BuffKind[];
  /** 슈트를 입은 기갑병 (enhanced/mechView.ts 가 몸을 그린다). 없으면 보병 */
  mech?: MechDraw;
  /** 유전자 강화의 작은 표시 (enhanced/marks.ts) */
  gene?: GeneLook;
  /** 장교 차림 (soldier/officerLook.ts). 분대장 표시(leader)와는 따로다 */
  officer?: OfficerGrade;
  /** 감응병. 장교일 때 가슴에 보라 띠를 두른다 */
  psi?: boolean;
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
  const r = FIELD_ROWS;
  return Math.abs(fx) >= Math.abs(fy) ? (fx >= 0 ? r.right : r.left) : fy >= 0 ? r.down : r.up;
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
      ctx.fillStyle = s.mech ? 'rgba(16, 18, 24, 0.7)' : 'rgba(92, 20, 30, 0.75)'; // 기갑병은 피 대신 기름
      const x = snap(s.x + 2);
      const y = snap(s.y + 4);
      ctx.fillRect(x - snap(r), y - snap(r * 0.6), snap(r * 2), snap(r * 1.2));
      ctx.fillRect(x - snap(r * 0.6), y - snap(r), snap(r * 1.2), snap(r * 2));
    } else if (s.life === 'active') {
      const c = CLASS_COLORS[s.classId];
      ctx.strokeStyle = s.leader ? 'rgba(255, 255, 255, 0.75)' : hexAlpha(c.accent, 0.45); // 지휘하는 대원은 흰 고리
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

/** 대원 시트: 절차 생성 필드 시트(결정 57, soldier/fieldSheets.ts). 스프라이트를 못 쓰면 null → 도형 폴백 */
function sheetOf(bank: SpriteBank | null, s: SoldierDrawState, flash: boolean): Grid | null {
  if (!bank?.set) return null;
  return fieldSheet({ id: s.id, classId: s.classId, tier: s.tier, armor: s.armor, gene: s.gene, officer: s.officer, psi: s.psi }, flash);
}

/** 누운 몸 (쓰러짐·전사·업힘): 누움 프레임을 90° 돌려 그린다 (90° 회전은 픽셀이 깨지지 않는다) */
function drawLyingField(ctx: CanvasRenderingContext2D, sheet: Grid, x: number, y: number, scale: number, flip: boolean): void {
  const cell = sheet.cell;
  const size = cell * sheet.wu * scale;
  ctx.save();
  ctx.translate(snap(x), snap(y));
  ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2);
  ctx.drawImage(sheet.canvas, FIELD_FRAMES.lying * cell, FIELD_ROWS.down * cell, cell, cell, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** 몸 층: 쓰러진 몸, 활동 중 대원과 무기·총구 섬광, 업힌 대원(업은 대원 어깨 위), 수송기 탑승 */
export function drawSquadBodies(
  ctx: CanvasRenderingContext2D,
  bank: SpriteBank | null,
  members: readonly SoldierDrawState[],
  time: number,
): void {
  // 전사자: 빛바랜 누운 몸 (가장 아래)
  for (const s of members) {
    if (s.life !== 'dead') continue;
    if (s.mech) {
      drawMechDown(ctx, s, s.mech.look, time, true, 0.8);
      continue;
    }
    const sheet = sheetOf(bank, s, false);
    ctx.globalAlpha = 0.5;
    if (sheet) drawLyingField(ctx, sheet, s.x, s.y + 4, s.radius / sheet.baseRadius, (hashId(s.id) & 1) === 0);
    else drawFallbackSoldier(ctx, s, true);
    ctx.globalAlpha = 1;
  }
  // 쓰러진 몸 (서 있는 대원보다 아래). 출혈 중이면 숨이 가쁘게 들썩인다
  for (const s of members) {
    if (s.life !== 'downed') continue;
    if (s.mech) {
      drawMechDown(ctx, s, s.mech.look, time, false);
      continue;
    }
    const sheet = sheetOf(bank, s, s.hitFlash);
    const heave = !s.stabilized && Math.sin(time * 9 + hashId(s.id)) > 0.6 ? -PX / 2 : 0;
    if (sheet) drawLyingField(ctx, sheet, s.x, s.y + 4 + heave, s.radius / sheet.baseRadius, (hashId(s.id) & 1) === 0);
    else drawFallbackSoldier(ctx, s, true);
  }
  // 수송기 탑승: 위로 걸어 올라가며 작아지고 사라진다
  for (const s of members) {
    if (s.life !== 'boarding') continue;
    const k = s.act?.kind === 'board' ? s.act.k : 1;
    if (s.mech) {
      ctx.globalAlpha = Math.max(0, 1 - k);
      drawMech(ctx, { ...s, y: s.y - k * 16, faceX: 0, faceY: -1, aimX: 0, aimY: -1, moving: true, firing: false }, time);
      ctx.globalAlpha = 1;
      continue;
    }
    const sheet = sheetOf(bank, s, false);
    ctx.globalAlpha = Math.max(0, 1 - k);
    if (sheet) drawCell(ctx, sheet, FIELD_FRAMES.run[Math.floor(time * 10) % 4], FIELD_ROWS.up, s.x, s.y - k * 16, (s.radius / sheet.baseRadius) * (1 - k * 0.3));
    ctx.globalAlpha = 1;
  }
  // 위쪽(화면 뒤)부터 그려 겹침 순서를 맞춘다
  const standing = members.filter((s) => s.life === 'active').sort((a, b) => a.y - b.y);
  for (const s of standing) {
    // 기갑병은 늘 맞으며 버티므로 몸이 비쳐 보이지 않게 옅게만 깜박인다 (18 문서 5절)
    if (s.invulnerable && Math.sin(time * 40) < 0) ctx.globalAlpha = s.mech ? 0.85 : 0.75; // 무리에 둘러싸이면 내내 무적이라, 옅으면 대원이 사라져 보인다
    drawStanding(ctx, bank, s, time, poseOf(s));
    ctx.globalAlpha = 1;
    // 업힌 대원: 업은 대원 어깨 위에 가로로 눕혀 그린다 (업은 대원은 두 팔을 어깨 위로 올린 자세)
    if (s.carrying) {
      const carried = members.find((m) => m.life === 'carried' && m.carrierId === s.id);
      if (carried) {
        const sheet = sheetOf(bank, carried, false);
        const cx = s.x;
        const cy = s.y - s.radius * 0.75;
        if (sheet) drawLyingField(ctx, sheet, cx, cy, (carried.radius / sheet.baseRadius) * 0.85, false);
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

/** 총구를 위로 amt 라디안 들어 올린 각도 (보는 쪽에 따라 회전 방향이 다르다) */
function tiltUp(angle: number, amt: number): number {
  return Math.cos(angle) >= 0 ? angle - amt : angle + amt;
}

/** 지금 그릴 몸 프레임과 무기 자세 (결정 57: 서 있기·달리기·반동·장전·투척·치료·피격·무릎 쏴·업기) */
export interface BodyFrame {
  col: number;
  /** 무기를 숨김 (업기·치료 중 총을 멘다) */
  hideWeapon: boolean;
  /** 무기 각도 보정 (총구를 위로 든 양, 음수면 아래로) */
  weaponTilt: number;
  /** 무기를 뒤로 당긴 양 (wu, 반동) */
  weaponBack: number;
  /** 무기를 아래로 내린 양 (wu) */
  weaponDrop: number;
  /** 장전 동작 (있으면 총과 탄창을 soldier/reloadMotion.ts 가 그린다) */
  reload?: ReloadMotion;
}

export function bodyFrameOf(s: SoldierDrawState, kneel: boolean, walkRate: number | null, time: number): BodyFrame {
  const f: BodyFrame = { col: FIELD_FRAMES.idle[0], hideWeapon: false, weaponTilt: 0, weaponBack: 0, weaponDrop: 0 };
  const seed = hashId(s.id);
  const runCol = (rate: number): number => FIELD_FRAMES.run[walkFrame(time, rate, seed) % 4];
  const act = s.act ?? null;
  if (s.carrying) {
    f.col = FIELD_FRAMES.carry[s.moving ? walkFrame(time, 0.8, seed) % 4 : 1];
    f.hideWeapon = true;
    return f;
  }
  if (act?.kind === 'hit') {
    f.col = FIELD_FRAMES.hit;
    f.weaponTilt = 0.45 * (1 - act.k);
    return f;
  }
  if (act?.kind === 'psi') {
    // 감응 발동: 한 손을 치켜든다. 손의 빛은 enhanced/psiFx.ts
    f.col = FIELD_FRAMES.throw[0];
    f.hideWeapon = true;
    return f;
  }
  if (act?.kind === 'throw') {
    f.col = FIELD_FRAMES.throw[act.k < 0.5 ? 0 : 1];
    f.weaponTilt = -0.9; // 던지는 동안 총은 반대 손에 늘어뜨린다
    f.weaponDrop = PX * 2;
    return f;
  }
  if (s.healing || act?.kind === 'heal') {
    f.col = FIELD_FRAMES.heal[Math.floor(time * 5 + seed) % 2];
    f.hideWeapon = true;
    return f;
  }
  if (act?.kind === 'rocket') {
    // 어깨의 로켓 통 발사: 크게 뒤로 밀린다
    f.col = act.k < 0.5 ? FIELD_FRAMES.recoil : FIELD_FRAMES.idle[0];
    f.weaponTilt = 0.3 * (1 - act.k);
    return f;
  }
  if (s.reload !== null && s.reload !== undefined) {
    const shells = s.perShell ?? weaponKindOf(s) === 'shotgun';
    const step = s.reloadStep ?? (shells ? (s.reload * (s.magazine ?? 6)) % 1 : s.reload);
    const m = reloadMotion(weaponKindOf(s), s.tier, shells, step);
    f.reload = m;
    f.col = FIELD_FRAMES.reload[m.frame];
    f.weaponTilt = m.tiltStep * (Math.PI / 8);
    return f;
  }
  if (act?.kind === 'pump' && !s.firing) {
    f.col = FIELD_FRAMES.reload[1];
    f.weaponBack = pumpBack(act.k) * PX;
    return f;
  }
  if (kneel) {
    f.col = FIELD_FRAMES.kneel;
  } else if (walkRate !== null ? walkRate > 0 : s.moving) {
    f.col = runCol(walkRate ?? 1);
  } else {
    // 서 있을 때도 숨 쉬듯 조금 움직인다 (reduced-motion 이면 멈춤)
    f.col = FIELD_FRAMES.idle[reducedMotion() ? 0 : Math.floor(time * 1.1 + (seed % 7) * 0.13) % 2];
  }
  if (s.firing) {
    if (!kneel && (walkRate ?? 0) <= 0 && !s.moving) f.col = FIELD_FRAMES.recoil;
    const kind = weaponKindOf(s);
    const look = gunLook(s.gun);
    if (look) {
      // 총마다 반동이 다르다 (fx/gunLook.ts): 무거운 한 발은 크게 밀리고, 연사 총은 한 칸씩 떨린다
      f.weaponBack = (look.back + (look.rattle && !reducedMotion() && Math.floor(time * 30) % 2 === 1 ? 1 : 0)) * PX;
      f.weaponTilt = look.tilt;
    } else {
      f.weaponBack = kind === 'shotgun' || kind === 'sniper' ? PX * 2 : PX;
      f.weaponTilt = kind === 'shotgun' ? 0.14 : kind === 'sniper' ? 0.1 : 0;
    }
  }
  return f;
}

const reducedMotion = (): boolean => visualSettings().reduceMotion;

/** 기지 화면의 큰 대원 그림 (결정 67): 작전의 자세 추적기와 무관하게 정면으로 선 모습 한 장 */
export function drawSoldierFigure(ctx: CanvasRenderingContext2D, bank: SpriteBank | null, s: SoldierDrawState): void {
  drawStanding(ctx, bank, s, 0, undefined);
}

function drawStanding(ctx: CanvasRenderingContext2D, bank: SpriteBank | null, s: SoldierDrawState, time: number, pose: SoldierPose | undefined): void {
  if (s.mech) {
    drawMech(ctx, s, time);
    return;
  }
  const sheet = sheetOf(bank, s, s.hitFlash);
  // 사주경계 자세 (결정 30, squadPoseDraw.ts): 몸·총은 경계 구역을 보고, 조준 중에는 시뮬레이션 방향 그대로
  const adj = standingAdjust(s, pose);
  const faceX = adj ? adj.faceX : s.faceX;
  const faceY = adj ? adj.faceY : s.faceY;
  const body = bodyFrameOf(s, !!adj?.kneel, adj ? adj.walkRate : null, time);
  let angle = adj ? adj.weaponAngle : Math.atan2(s.aimY ?? s.faceY, s.aimX ?? s.faceX);
  if (body.weaponTilt) angle = tiltUp(angle, body.weaponTilt);
  const aimY = Math.sin(angle);
  const scale = s.radius / SHEET_RADIUS;
  const weapon = !body.hideWeapon ? bank?.set?.weapons[weaponKindOf(s)][s.tier] : undefined;
  // 위를 겨누면 무기가 몸 뒤로 간다
  const weaponBehind = aimY < -0.35;
  // 장전: 총을 몸 옆으로 들어 탄창이 보이게 한다. 등을 보이던 대원도 옆으로 선다
  if (body.reload && weapon) {
    const side = faceX >= 0 ? 1 : -1;
    const row = Math.abs(faceY) > Math.abs(faceX) && faceY > 0 ? FIELD_ROWS.down : side > 0 ? FIELD_ROWS.right : FIELD_ROWS.left;
    if (sheet) drawCell(ctx, sheet, body.col, row, s.x, s.y, s.radius / sheet.baseRadius);
    else drawFallbackSoldier(ctx, s, false);
    drawReload(ctx, { kind: weaponKindOf(s), tier: s.tier, perShell: s.perShell ?? false, motion: body.reload, weapon, x: s.x, y: s.y, radius: s.radius, side, kneel: !!adj?.kneel });
    return;
  }
  // 무기 스프라이트는 이미 CARTOON.weaponScale 로 크게 구워져 있다
  const wScale = s.radius / WEAPON_SPRITE.baseRadius;
  const kneelDrop = body.col === FIELD_FRAMES.kneel || body.col === FIELD_FRAMES.heal[0] || body.col === FIELD_FRAMES.heal[1] ? PX * 2 : 0;
  const wx = s.x + (adj?.weaponDX ?? 0) - Math.cos(angle) * body.weaponBack;
  const wy = s.y + 4 + (adj?.weaponDY ?? 0) - (adj?.kneel ? PX * 2 : 0) + kneelDrop + body.weaponDrop - Math.sin(angle) * body.weaponBack;
  if (weapon && weaponBehind) drawCell(ctx, weapon, 0, dirRow(angle, weapon.rows), wx, wy, wScale);
  if (sheet) {
    drawCell(ctx, sheet, body.col, faceRow(faceX, faceY), s.x, s.y, s.radius / sheet.baseRadius);
  } else {
    drawFallbackSoldier(ctx, adj ? { ...s, faceX, faceY } : s, false);
  }
  if (weapon && !weaponBehind) drawCell(ctx, weapon, 0, dirRow(angle, weapon.rows), wx, wy, wScale);
  drawActProps(ctx, s, faceX, time, scale);
  if (s.firing && !body.hideWeapon) drawMuzzle(ctx, { ...s, x: wx, y: wy - 2 }, angle, time);
}

/** 동작 소품: 투척 수류탄, 치료 십자 반짝임 (모두 픽셀 몇 칸) */
function drawActProps(ctx: CanvasRenderingContext2D, s: SoldierDrawState, faceX: number, time: number, scale: number): void {
  const side = faceX >= 0 ? 1 : -1;
  const p = PX * Math.max(1, Math.round(scale));
  if (s.act?.kind === 'throw' && s.act.k < 0.5) {
    // 머리 뒤로 든 손의 수류탄
    const x = snap(s.x - side * p * 4);
    const y = snap(s.y - p * 9);
    ctx.fillStyle = '#000000';
    ctx.fillRect(x - p * 1.5, y - p * 1.5, p * 3, p * 3);
    ctx.fillStyle = '#4f6b3a';
    ctx.fillRect(x - p, y - p, p * 2, p * 2);
    ctx.fillStyle = '#c9ced6';
    ctx.fillRect(x - p / 2, y - p * 1.5, p, p / 2 + p / 2);
  }
  if ((s.healing || s.act?.kind === 'heal') && Math.floor(time * 6) % 2 === 0) {
    const x = snap(s.x + side * p * 4);
    const y = snap(s.y + p * 4);
    ctx.fillStyle = AURA_COLOR;
    ctx.fillRect(x - p * 1.5, y - p / 2, p * 3, p);
    ctx.fillRect(x - p / 2, y - p * 1.5, p, p * 3);
  }
}

/** 총구 섬광: 총기 계열·무기 단계별 모양은 fx/weaponFx.ts */
function drawMuzzle(ctx: CanvasRenderingContext2D, s: SoldierDrawState, angle: number, time: number): void {
  const kind = weaponKindOf(s);
  const m = weaponMuzzle(kind, (s.radius / SHEET_RADIUS) * WEAPON_SPRITE.baseRadius * CARTOON.weaponScale);
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  // 기관총 예열(12.8): 예열될수록 화염이 길어진다
  const heat = kind === 'mg' ? Math.max(0, Math.min(1, s.spin ?? 0)) : 0;
  drawMuzzleFx(ctx, kind, s.tier, s.x + ca * m.x - sa * m.y, s.y + 2 + sa * m.x + ca * m.y, angle, heat, time, s.gun);
}

/** 위 층: HP 막대, 분대장 표식, 출혈 시간 고리·숫자, 업힘 표시 */
export function drawSquadOverlay(ctx: CanvasRenderingContext2D, members: readonly SoldierDrawState[], time: number): void {
  const f = SOLDIER_FX;
  for (const s of members) {
    if (s.life === 'active') {
      let right = s.x + SOLDIER_FX.hpBarW / 2;
      if (s.cells) right = Math.max(right, drawCells(ctx, s, s.cells, time, barDrop(s) - PX));
      else drawHpBar(ctx, s);
      if (s.buffs?.length) drawBuffPips(ctx, s, s.buffs, right);
      if (!s.carrying) {
        drawAmmo(ctx, s);
        drawSpin(ctx, s);
        drawAmmoWarning(ctx, s, time);
      }
      // 지금 지휘하는 대원: 머리 위의 흰 겹갈매기. 지휘 대행은 한 줄이다 (18 문서 4절, 명령의 갈매기와 같은 모양)
      if (s.leader) drawChevrons(ctx, s.x, s.y - (s.mech ? MECH_HEAD + 8 : s.radius + 16), s.acting ? 1 : 2, 2);
    } else if (s.life === 'downed') {
      drawBleed(ctx, s, s.x, s.y + 4, time, s.mech ? f.bleedRing * 1.6 : f.bleedRing);
      if (s.mech) drawMechWork(ctx, s.x, s.y, s.mech);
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

/** 탄약 칸이 차지하는 높이 (테두리 포함) */
const PIP_H = PX * 2;

/** 탄약 칸: HP 막대 바로 아래. 분대 카드와 같은 칸 수·색 (ammoPips.ts). 장전 중에는 파란 칸이 차오르고, 비면 빨간 테두리 */
function drawAmmo(ctx: CanvasRenderingContext2D, s: SoldierDrawState): void {
  if (!s.pips) return;
  const state = s.ammoState ?? 'ok';
  const w = pipWidth(s.pips) * PX;
  const total = s.pips * w + (s.pips - 1) * PX;
  const x = snap(s.x - total / 2);
  const y = snap(s.y + barDrop(s)) + SOLDIER_FX.hpBarH + PX;
  ctx.fillStyle = state === 'empty' ? AMMO_COLORS.empty : '#000000';
  ctx.fillRect(x - PX / 2, y - PX / 2, total + PX, PIP_H + PX);
  for (let i = 0; i < s.pips; i++) {
    ctx.fillStyle = i < (s.filled ?? 0) ? AMMO_COLORS[state] : state === 'empty' ? '#4a1820' : PIP_OFF;
    ctx.fillRect(x + i * (w + PX), y, w, PIP_H);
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
  const y = snap(s.y + barDrop(s)) + f.hpBarH + PX * 4;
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

/** 탄 경고: 머리 오른쪽 위 작은 기호. 부족 = 주황 느낌표, 비었음 = 빨간 가위표(깜박임), 대기 = 순번을 기다리는 점 셋 */
function drawAmmoWarning(ctx: CanvasRenderingContext2D, s: SoldierDrawState, time: number): void {
  const state = s.ammoState;
  if (state !== 'low' && state !== 'empty' && state !== 'queued') return;
  const x = snap(s.x + (s.mech ? 26 : s.radius + 4));
  const y = snap(s.y - headRise(s) - 8);
  if (state === 'queued') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(x - PX, y + PX * 2, PX * 7, PX * 3);
    ctx.fillStyle = AMMO_COLORS.reloading;
    for (let i = 0; i < 3; i++) ctx.fillRect(x + i * PX * 2, y + PX * 3, PX, PX);
    return;
  }
  if (state === 'empty' && !reducedMotion() && Math.floor(time * 5) % 2 === 1) return;
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - PX, y - PX, PX * 7, PX * 7);
  ctx.fillStyle = AMMO_COLORS[state];
  if (state === 'low') {
    ctx.fillRect(x + PX * 2, y, PX, PX * 3);
    ctx.fillRect(x + PX * 2, y + PX * 4, PX, PX);
  } else {
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(x + i * PX, y + i * PX, PX, PX);
      ctx.fillRect(x + (4 - i) * PX, y + i * PX, PX, PX);
    }
  }
}

/**
 * 강화 표시 (12.10 "발밑에 작은 표시"): HP 막대 오른쪽에 강화마다 작은 픽셀 기호를 나란히.
 * 야전 지휘 = 초록 십자, 전투 자극제 = 주황 위 화살표, 사기 진작 = 금색 갈매기
 */
function drawBuffPips(ctx: CanvasRenderingContext2D, s: SoldierDrawState, buffs: readonly BuffKind[], right: number): void {
  const y = snap(s.y + barDrop(s)) + PX;
  buffs.forEach((b, i) => {
    const x = snap(right + 4 + i * PX * 4);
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
  const w = s.mech ? f.hpBarW * 1.5 : f.hpBarW; // 기갑병은 막대도 길다
  const x = snap(s.x - w / 2);
  const y = snap(s.y + barDrop(s));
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

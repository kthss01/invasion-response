// 장비 창의 큰 대원 그림 (결정 67): 작전 화면과 같은 필드 대원·무기 스프라이트를 정수 배로 키워 그린다.
// 방어구 단계는 몸 색과 모양으로, 총 계열과 무기 단계는 손에 든 총으로 보인다. 강화 병사는 슈트·유전자·감응 표시까지 보인다. 자세 추적기(사주경계)는 쓰지 않는다.
import { CLASS_COLORS } from '../../content/visuals';
import type { SoldierRecord } from '../../squad/contract';
import { mechAbilityIds } from '../../content/mech';
import { PSI_DIAMOND, marksKey, recordMarks } from '../enhanced/marks';
import { mechKey, type MechLook } from '../enhanced/mechBody';
import { drawMechFigure } from '../enhanced/mechView';
import { gearOf } from '../enhanced/sources';
import { armorTierOf } from '../soldier/armorLook';
import { officerGrade } from '../soldier/officerLook';
import { activeSpriteBank } from '../sprites';
import { drawSoldierFigure } from '../squadView';
import { soldierGun } from '../base/model';

/** 그림 영역 (월드 단위)와 확대 배율. 스프라이트 1px = 2wu 이므로 배율 3이면 도트 하나가 6px */
const VIEW_W = 88;
const VIEW_H = 64;
const SCALE = 3;
/** 기갑병은 키가 커서 한 단계 작게 그린다 (그림 영역 132×96) */
const MECH_SCALE = 2;

/** 슈트를 입은 기갑병의 겉모습. 슈트를 잃었거나 기갑병이 아니면 null (보통 대원으로 그린다) */
export function figureMech(s: SoldierRecord): MechLook | null {
  const m = s.enhance?.mech;
  if (!m || m.suit === 0) return null;
  return { stage: m.suit, classId: s.classId, tier: m.weaponTier, gear: gearOf(mechAbilityIds({ suit: m.suit, picks: m.picks }, s.classId)), officer: officerGrade(s.rank) };
}

/** 겉모습이 같은지 비교하는 키 */
export function figureKey(s: SoldierRecord): string {
  const mech = figureMech(s);
  if (mech) return `${s.id}|${mechKey(mech)}`;
  return `${s.id}|${s.classId}|${soldierGun(s)}|${s.loadout.weaponTier}|${armorTierOf(s.loadout.armor)}${marksKey(recordMarks(s.enhance) ?? {})}|o${officerGrade(s.rank)}`;
}

export function soldierFigure(s: SoldierRecord): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = VIEW_W * SCALE;
  canvas.height = VIEW_H * SCALE;
  canvas.className = 'lo-figure';
  canvas.dataset.figure = figureKey(s);
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  const mech = figureMech(s);
  if (mech) {
    ctx.scale(MECH_SCALE, MECH_SCALE);
    const mx = canvas.width / MECH_SCALE / 2;
    const my = canvas.height / MECH_SCALE / 2 + 10;
    drawBase(ctx, s, mx, my + 24, 42, 9);
    drawMechFigure(ctx, mech, mx, my);
    return canvas;
  }
  ctx.scale(SCALE, SCALE);
  const x = VIEW_W / 2 - 4;
  const y = VIEW_H / 2 - 2;
  drawBase(ctx, s, x, y + 22, 30, 7);
  drawSoldierFigure(ctx, activeSpriteBank(), {
    id: s.id,
    name: s.name,
    classId: s.classId,
    tier: s.loadout.weaponTier,
    armor: armorTierOf(s.loadout.armor),
    gene: recordMarks(s.enhance)?.gene,
    officer: officerGrade(s.rank),
    psi: recordMarks(s.enhance)?.psi,
    gun: soldierGun(s),
    x,
    y,
    radius: 14,
    hp: 1,
    maxHp: 1,
    life: 'active',
    faceX: 0,
    faceY: 1,
    aimX: 1,
    aimY: 0.3,
    moving: false,
    hitFlash: false,
    firing: false,
    carrying: false,
    carrierId: null,
    bleedLeft: 0,
    bleedMax: 0,
    stabilized: false,
    leader: false,
  });
  if (recordMarks(s.enhance)?.psi) {
    // 감응병: 초상과 같은 자리(왼쪽 위 구석)의 마름모
    for (const [px, py, w, c] of PSI_DIAMOND) {
      ctx.fillStyle = c;
      ctx.fillRect(px * 2, py * 2, w * 2, 2);
    }
  }
  return canvas;
}

/** 발밑: 병과 색 받침 */
function drawBase(ctx: CanvasRenderingContext2D, s: SoldierRecord, x: number, y: number, rx: number, ry: number): void {
  ctx.fillStyle = CLASS_COLORS[s.classId].main;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

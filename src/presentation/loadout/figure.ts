// 장비 창의 큰 대원 그림 (결정 67): 작전 화면과 같은 필드 대원·무기 스프라이트를 정수 배로 키워 그린다.
// 방어구 단계는 몸 색과 모양으로, 총 계열과 무기 단계는 손에 든 총으로 보인다. 자세 추적기(사주경계)는 쓰지 않는다.
import { CLASS_COLORS } from '../../content/visuals';
import type { SoldierRecord } from '../../squad/contract';
import { marksKey, recordMarks } from '../enhanced/marks';
import { armorTierOf } from '../soldier/armorLook';
import { activeSpriteBank } from '../sprites';
import { drawSoldierFigure } from '../squadView';
import { soldierGun } from '../base/model';

/** 그림 영역 (월드 단위)와 확대 배율. 스프라이트 1px = 2wu 이므로 배율 3이면 도트 하나가 6px */
const VIEW_W = 88;
const VIEW_H = 64;
const SCALE = 3;

/** 겉모습이 같은지 비교하는 키 */
export function figureKey(s: SoldierRecord): string {
  return `${s.id}|${s.classId}|${soldierGun(s)}|${s.loadout.weaponTier}|${armorTierOf(s.loadout.armor)}${marksKey({ gene: recordMarks(s.enhance)?.gene })}`;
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
  ctx.scale(SCALE, SCALE);
  const x = VIEW_W / 2 - 4;
  const y = VIEW_H / 2 - 2;
  // 발밑: 병과 색 받침과 그림자
  ctx.fillStyle = CLASS_COLORS[s.classId].main;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.ellipse(x, y + 22, 30, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  drawSoldierFigure(ctx, activeSpriteBank(), {
    id: s.id,
    name: s.name,
    classId: s.classId,
    tier: s.loadout.weaponTier,
    armor: armorTierOf(s.loadout.armor),
    gene: recordMarks(s.enhance)?.gene,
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
  return canvas;
}

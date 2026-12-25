// 기갑 화면의 전신 그림: 보병과 슈트를 같은 정수 배율로 그려, 크기 차이가 그대로 보이게 한다.
// 그림은 전투와 같은 것(필드 대원 시트, 기갑 시트)이고 여기서는 자리와 크기만 정한다.
import { mechAbilityIds, type MechSuitTier } from '../../content/mech';
import { CLASS_COLORS } from '../../content/visuals';
import type { SoldierRecord, WeaponTier } from '../../squad/contract';
import { recordMarks } from '../enhanced/marks';
import { mechKey, type MechLook } from '../enhanced/mechBody';
import { drawMechFigure } from '../enhanced/mechView';
import { gearOf } from '../enhanced/sources';
import { armorTierOf } from '../soldier/armorLook';
import { officerGrade } from '../soldier/officerLook';
import { activeSpriteBank } from '../sprites';
import { drawSoldierFigure } from '../squadView';
import { soldierGun } from './model';

/** 그림 영역 (월드 단위). 스프라이트 1px = 2wu */
const SUIT_W = 92;
const SUIT_H = 96;
const BODY_W = 44;
const BODY_H = 48;

/** 이 대원이 그 슈트·능력·기관포를 갖췄을 때의 겉모습. 아직 개조하지 않은 대원의 미리 보기에도 쓴다 */
export function suitLook(s: SoldierRecord, o: { suit: MechSuitTier; picks: readonly string[]; tier?: WeaponTier }): MechLook {
  return { stage: o.suit, classId: s.classId, tier: o.tier ?? s.enhance?.mech?.weaponTier ?? 'conventional', gear: gearOf(mechAbilityIds({ suit: o.suit, picks: [...o.picks] }, s.classId)), officer: officerGrade(s.rank) };
}

function canvas(w: number, h: number, scale: number, className: string): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  c.className = className;
  c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.scale(scale, scale);
  }
  return [c, ctx];
}

function base(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, rx: number, ry: number): void {
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** 슈트 전신. scale 2 = 도트 하나가 4px (208×192) */
export function suitFigure(look: MechLook, scale = 2): HTMLCanvasElement {
  const [c, ctx] = canvas(SUIT_W, SUIT_H, scale, 'mech-figure');
  c.dataset.figure = mechKey(look);
  if (!ctx) return c;
  const x = SUIT_W / 2 - 4;
  const y = SUIT_H - 40;
  base(ctx, CLASS_COLORS[look.classId].main, x, y + 24, 40, 9);
  drawMechFigure(ctx, look, x, y);
  return c;
}

/** 슈트를 입지 않은 지금 모습. 슈트 그림과 같은 배율로 그리면 발밑이 같은 줄에 온다 */
export function bodyFigure(s: SoldierRecord, scale = 2): HTMLCanvasElement {
  const [c, ctx] = canvas(BODY_W, BODY_H, scale, 'mech-figure is-body');
  if (!ctx) return c;
  const x = BODY_W / 2 - 4;
  const y = BODY_H - 26;
  base(ctx, CLASS_COLORS[s.classId].main, x, y + 20, 20, 5);
  const marks = recordMarks(s.enhance);
  drawSoldierFigure(ctx, activeSpriteBank(), {
    id: s.id,
    name: s.name,
    classId: s.classId,
    tier: s.loadout.weaponTier,
    armor: armorTierOf(s.loadout.armor),
    gene: marks?.gene,
    officer: officerGrade(s.rank),
    psi: marks?.psi,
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
  return c;
}

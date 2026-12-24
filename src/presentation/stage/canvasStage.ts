// 실제 캔버스에 그리는 무대. 전투의 그리기 함수를 그대로 부른다.
// 전투 그리기 함수는 월드 단위(2 = 도트 1)라 0.5배 변환을 걸고 좌표에 2를 곱해 넘긴다.
// 외계인과 기갑 슈트는 필요한 칸만 한 장씩 구워 둔다(전투용 시트는 외형마다 시트 전체를 잡고, 바쁘면 다른 자세를 내준다).
// 쓰지 않는 것: drawSoldierFigure(시간이 멈춰 있다), drawMech(전투의 동작 기록을 함께 쓴다), FxKit(난수와 누적 시간), AlienSheets.
import type { RunState, Soldier, Enemy } from '../../simulation/state';
import type { ClassId } from '../../squad/contract';
import { drawFieldFxOver, drawFieldFxUnder } from '../abilityFxView';
import { bakeCell, variant, type LookId } from '../aliens/bake';
import { LOOKS } from '../aliens/catalog';
import { poseAt, whitened } from '../aliens/sheets';
import { MECH_CELL, MECH_DIRS, MECH_GROUND, MECH_POSES, bakeMech, mechCol, mechKey, mechPoint, type MechLook } from '../enhanced/mechBody';
import { drawFlame, drawMine, mistGround, mistOver } from '../enhanced/mechFx';
import { afraid, dominated, drawShot, steady, wardDome, wardGround } from '../enhanced/psiFx';
import { drawDisc } from '../fx/bake';
import { drawMuzzleFx } from '../fx/weaponFx';
import { activeSpriteBank, type Grid } from '../sprites';
import { drawSquadBodies, type SoldierDrawState } from '../squadView';
import { leaderMark, type AlienAct, type AlienOpt, type MechOpt, type PsiKind, type ShotArt, type SoldierOpt, type Stage } from './stage';

/** 구운 칸 (외계인·슈트의 한 자세 한 방향). 오래된 것부터 버린다 */
const MAX_CELLS = 400;
const cells = new Map<string, HTMLCanvasElement>();
/** 확인용 집계 */
export const stageCellStats = { baked: 0, ms: 0 };

function cell(key: string, size: number, bake: () => Uint8ClampedArray): HTMLCanvasElement {
  const hit = cells.get(key);
  if (hit) return hit;
  const t0 = performance.now();
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d')!.putImageData(new ImageData(bake() as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
  if (cells.size >= MAX_CELLS) cells.delete(cells.keys().next().value as string);
  cells.set(key, c);
  stageCellStats.baked++;
  stageCellStats.ms += performance.now() - t0;
  return c;
}

/** 이동 동작 뒤에 놓인 자세의 [첫 열, 장수] (aliens/catalog.ts EXTRA_POSES) */
const EXTRA: Readonly<Record<Exclude<AlienAct, 'move'>, readonly [number, number]>> = { wind: [0, 2], strike: [2, 1], hurt: [3, 1], die: [4, 3] };
const TAU = Math.PI * 2;
const always = (): boolean => true;

export class CanvasStage implements Stage {
  constructor(private readonly g: CanvasRenderingContext2D) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
  }

  get fillStyle(): string | CanvasGradient | CanvasPattern {
    return this.g.fillStyle;
  }
  set fillStyle(v: string | CanvasGradient | CanvasPattern) {
    this.g.fillStyle = v;
  }
  get globalAlpha(): number {
    return this.g.globalAlpha;
  }
  set globalAlpha(v: number) {
    this.g.globalAlpha = v;
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    this.g.fillRect(x, y, w, h);
  }

  /** 전투 그리기 함수를 도트 1:1 로 부른다 (2 월드 단위 = 1 도트) */
  private world(draw: (g: CanvasRenderingContext2D) => void): void {
    this.g.save();
    this.g.setTransform(0.5, 0, 0, 0.5, 0, 0);
    draw(this.g);
    this.g.restore();
  }

  soldier(classId: ClassId, x: number, ground: number, t: number, { carry, face, n, ...o }: SoldierOpt = {}): void {
    const faceX = face ?? 1;
    const me: SoldierDrawState = {
      id: `scene:${classId}:${n ?? 0}`,
      name: '',
      classId,
      tier: 'conventional',
      armor: 1,
      x: Math.round(x) * 2,
      y: (Math.round(ground) - 10) * 2,
      radius: 14,
      hp: 1,
      maxHp: 1,
      life: 'active',
      faceX,
      faceY: 0,
      aimX: faceX,
      aimY: 0,
      moving: false,
      hitFlash: false,
      firing: false,
      carrying: !!carry,
      carrierId: null,
      bleedLeft: 0,
      bleedMax: 0,
      stabilized: false,
      ...o,
      leader: false,
    };
    const list = carry ? [me, { ...me, id: `${me.id}:carried`, classId: carry, life: 'carried' as const, carrying: false, carrierId: me.id, officer: undefined }] : [me];
    this.world((g) => drawSquadBodies(g, activeSpriteBank(), list, t));
    if (o.leader) leaderMark(this, x, ground);
  }

  alien(look: LookId, x: number, ground: number, o: AlienOpt = {}): void {
    const l = LOOKS[look];
    const act = o.act ?? 'move';
    const k = o.k ?? 0;
    const dir = o.dir ?? 4;
    const col = act === 'move' ? Math.floor((((k % 1) + 1) % 1) * l.frames) : l.frames + EXTRA[act][0] + Math.min(EXTRA[act][1] - 1, Math.max(0, Math.floor(k * EXTRA[act][1])));
    const v = variant(look, { stage: o.stage, elite: o.elite, frozen: o.frozen });
    const img = cell(`a|${v.key}|${col}|${dir}|${o.flash ? 1 : 0}`, l.cell, () => {
      const px = bakeCell(v, poseAt(look, col), dir);
      return o.flash ? whitened(px) : px;
    });
    this.g.drawImage(img, Math.round(x) - (l.cell >> 1), Math.round(ground) - l.ground - (l.cell >> 1));
  }

  mech(look: MechLook, x: number, ground: number, t: number, o: MechOpt = {}): void {
    const col = mechCol(o.pose ?? 'idle', o.i ?? 0);
    const dir = o.dir ?? 0;
    const img = cell(`m|${mechKey(look)}|${col}|${dir}|${o.flash ? 1 : 0}`, MECH_CELL, () => {
      const px = bakeMech(look, MECH_POSES[col], dir);
      return o.flash ? whitened(px) : px;
    });
    const [cx, cy] = [Math.round(x), Math.round(ground) - MECH_GROUND];
    this.g.drawImage(img, cx - MECH_CELL / 2, cy - MECH_CELL / 2);
    if (o.firing) {
      const [mx, my] = mechPoint('muzzle', dir);
      this.world((g) => drawMuzzleFx(g, 'mg', look.tier, (cx + mx) * 2, (cy + my) * 2, (dir / MECH_DIRS) * TAU, 0.8, t));
    }
  }

  shot(art: ShotArt, x: number, y: number, angle = 0, t = 0): void {
    const set = activeSpriteBank()?.set;
    if (!set) return;
    const a: Grid = art === 'grenade' || art === 'rocket' ? set.ordnance[art] : art === 'drone' ? set.drone : art === 'plasma' ? set.plasma : set.rounds[art];
    const row = ((Math.round((angle / TAU) * a.rows) % a.rows) + a.rows) % a.rows;
    this.g.drawImage(a.canvas, (Math.floor(t * 12) % a.cols) * a.cell, row * a.cell, a.cell, a.cell, Math.round(x) - (a.cell >> 1), Math.round(y) - (a.cell >> 1), a.cell, a.cell);
  }

  disc(color: string, x: number, y: number, r: number): void {
    this.world((g) => drawDisc(g, color, x * 2, y * 2, r * 2));
  }

  psi(kind: PsiKind, k: number, x: number, y: number, tx: number, ty: number, r: number): void {
    if (k <= 0 || k >= 1) return;
    // 전투의 효과는 대원의 몸 가운데에서 손 높이(18 위)를 스스로 찾는다
    this.world((g) => drawShot(g, { kind, x: x * 2, y: y * 2, tx: tx * 2, ty: ty * 2, radius: r * 2, t0: 0, life: 1 }, k));
  }

  mark(kind: 'dominated' | 'afraid' | 'steady', x: number, ground: number, t: number, left = 1, radius = 12): void {
    this.world((g) => {
      if (kind === 'steady') steady(g, { x: x * 2, y: (ground - 10) * 2, radius: 14, index: 0 } as Soldier, left, t);
      else {
        const e = { id: 0, x: x * 2, y: (ground - Math.round(radius * 0.36)) * 2, radius } as Enemy;
        if (kind === 'dominated') dominated(g, e, left, t);
        else afraid(g, e, left, t);
      }
    });
  }

  ward(layer: 'ground' | 'dome', x: number, y: number, r: number, t: number, strength = 1): void {
    const w = { x: x * 2, y: y * 2, radius: r * 2, left: 3, max: 4, strength, strengthMax: 1 };
    this.world((g) => (layer === 'ground' ? wardGround(g, w, t) : wardDome(g, w, t)));
  }

  flame(x: number, y: number, angle: number, range: number, half: number, t: number): void {
    this.world((g) => drawFlame(g, x * 2, y * 2, angle, range * 2, half, t, 1));
  }

  mine(x: number, y: number, t: number, armed = true, n = 0): void {
    this.world((g) => drawMine(g, { id: n, x: x * 2, y: y * 2, armLeft: armed ? 0 : 1, left: 9 }, t));
  }

  mist(layer: 'ground' | 'over', x: number, y: number, r: number, t: number): void {
    const m = { x: x * 2, y: y * 2, radius: r * 2, left: 1 };
    this.world((g) => (layer === 'ground' ? mistGround(g, m, t) : mistOver(g, m, t)));
  }

  fire(x: number, y: number, r: number, t: number, left = 5): void {
    const state = { squadFx: { fires: [{ x: x * 2, y: y * 2, radius: r * 2, left, tickLeft: 1 }] } } as unknown as RunState;
    this.world((g) => drawFieldFxUnder(g, state, t, always));
  }

  smoke(x: number, y: number, r: number, t: number, left = 5): void {
    const state = { squadFx: { smokes: [{ x: x * 2, y: y * 2, radius: r * 2, left, reduction: 0.5 }], careLeft: 0, shelterLeft: 0 } } as unknown as RunState;
    this.world((g) => drawFieldFxOver(g, state, null, t, always));
  }

  shelter(x: number, ground: number, t: number): void {
    const state = { squadFx: { smokes: [], careLeft: 0, shelterLeft: 5 } } as unknown as RunState;
    const who = [{ x: x * 2, y: (ground - 10) * 2, life: 'active' }] as unknown as SoldierDrawState[];
    this.world((g) => drawFieldFxOver(g, state, who, t, always));
  }
}

// 공중전 그림 묶음: 렌더러가 부르는 창구. 모형과 무늬는 craftArt·ufoArt·skyArt·blastArt 에 있고
// 여기서는 시트를 만들어 캐시하고, 상태 값(방향·기울기·내구 비율)을 그림 칸으로 바꾼다.
// 표시 전용이며 시뮬레이션 상태와 게임 RNG 를 바꾸지 않는다.
import type { EscortKind } from '../../content/airWaves';
import type { UfoClass } from '../../squad/contract';
import { AIR_WU, LazySheet, makeCanvas } from './airPixels';
import * as Blast from './blastArt';
import * as Craft from './craftArt';
import * as Sky from './skyArt';
import * as Ufo from './ufoArt';

export { AIR_WU } from './airPixels';
export type { CraftSlot, MissileKind } from './craftArt';
export type { DebrisKind } from './blastArt';
export type { SkyRegion } from './skyArt';

type Ctx = CanvasRenderingContext2D;
type Mode = 'normal' | 'flash' | 'shadow';
const TAU = Math.PI * 2;

/** 각도 → 방향 칸 */
export function dirIndex(angle: number, dirs: number): number {
  return ((Math.round((angle / TAU) * dirs) % dirs) + dirs) % dirs;
}

/** 요격기 손상 단계 (내구 비율) */
export function craftDamage(hullFrac: number): number {
  return hullFrac <= 0.3 ? 2 : hullFrac <= 0.65 ? 1 : 0;
}

/** 모선 손상 단계. 위협 단계 경계(교전·격화·최후)와 같다 */
export function bossDamage(hpFrac: number): number {
  return hpFrac <= 0.33 ? 2 : hpFrac <= 0.66 ? 1 : 0;
}

export interface CraftLook {
  hullType: string;
  /** 주무장 ID (미사일 ID 를 넣어도 된다) */
  weapon: string;
  /** 미사일 칸 ID, 장전됐는가 (안 됐으면 빈 걸이) */
  missile?: string;
  missileReady?: boolean;
  /** 출격 때 정한 편대 자리 0~2 (도색) */
  slot?: Craft.CraftSlot;
  /** 지금 편대장인가 (흰 표식). 자리와 따로 옮겨 간다 */
  lead?: boolean;
  heading: number;
  /** 기울기(rad). CraftPoser 가 계산한 값이나 추락 연출 값. 한 바퀴 모두 그릴 수 있다 */
  roll?: number;
  /** 남은 내구 비율 0~1 */
  hullFrac?: number;
}

interface CraftSet {
  sheets: (LazySheet | null)[];
  flame: LazySheet;
}

export class AirArt {
  private crafts = new Map<string, CraftSet>();
  private readonly flames = new Map<Craft.CraftHull, LazySheet>();
  private escorts = new Map<EscortKind, LazySheet>();
  private bosses = new Map<string, LazySheet>();
  private chunks = new Map<string, { pieces: readonly Ufo.BossChunk[]; sheet: LazySheet; cracks: LazySheet }>();
  private turret: LazySheet;
  private hangar: LazySheet;
  private blasts = new Map<number, LazySheet>();
  private craters = new Map<string, LazySheet>();
  private smokes: [LazySheet, LazySheet];
  private fires: LazySheet;
  private decoys: LazySheet;
  private missiles = new Map<Craft.MissileKind, LazySheet>();
  private debrisSheets = new Map<Blast.DebrisKind, LazySheet>();
  private grounds = new Map<Sky.SkyRegion, HTMLCanvasElement>();
  private cloudBmps: { lit: HTMLCanvasElement; shadow: HTMLCanvasElement }[] = [];
  /** 전투 중 끊기지 않게 프레임마다 조금씩 굽는 일감 */
  private queue: (() => void)[] = [];
  buildMs = 0;

  constructor() {
    const t0 = performance.now();
    for (const kind of Object.keys(Ufo.ESCORT_ART) as EscortKind[]) {
      const d = Ufo.ESCORT_ART[kind];
      this.escorts.set(kind, new LazySheet(d.cell, d.frames, d.dirs, (c, r) => Ufo.renderEscort(kind, c, r)));
    }
    this.turret = new LazySheet(Ufo.TURRET_CELL, 3, Ufo.TURRET_DIRS, (c, r) => Ufo.renderTurret(r, c === 0 ? 'idle' : c === 1 ? 'hot' : 'broken'));
    this.hangar = new LazySheet(Ufo.HANGAR_CELL, Ufo.HANGAR_FRAMES + 1, 1, (c) => Ufo.renderHangar(c));
    const smoke = (dark: boolean) => new LazySheet(Blast.SMOKE_CELL, Blast.SMOKE_FRAMES, Blast.SMOKE_VARIANTS, (c, r) => Blast.renderSmoke(c, r, dark));
    this.smokes = [smoke(false), smoke(true)];
    this.decoys = new LazySheet(Blast.DECOY_CELL, Blast.DECOY_FRAMES, 1, (c) => Blast.renderDecoy(c));
    this.fires = new LazySheet(Blast.FIRE_CELL, Blast.FIRE_FRAMES, 1, (c) => Blast.renderFire(c));
    Sky.CLOUD_SIZES.forEach((_, i) => this.cloudBmps.push(cloudCanvases(Sky.renderCloud(i))));
    // 작은 비행체는 떼로 나오므로 전투 중 조금씩 미리 굽는다
    for (const [kind, sheet] of this.escorts) {
      const d = Ufo.ESCORT_ART[kind];
      for (let r = 0; r < d.dirs; r++) for (let c = 0; c < d.frames; c++) this.queue.push(() => sheet.warm([c], [r]));
    }
    this.buildMs = performance.now() - t0;
  }

  /** 출격 때 한 번: 지역 지형과 이 전투에 나오는 기체·모선을 준비한다 */
  prepare(o: { region: Sky.SkyRegion; crafts: CraftLook[]; ufo: UfoClass; bossRadius: number }): void {
    const t0 = performance.now();
    this.groundFor(o.region);
    const boss = this.bossSheet(o.ufo, o.bossRadius);
    boss.warm([0], [2]);
    const job = (f: () => void) => this.queue.unshift(f);
    // 급한 것이 앞에 오도록 뒤에서부터 넣는다: 손상 모선 → 기울기 → 요격기 자세 → 모선 불빛
    for (const dmg of [2, 1]) for (const tilt of [3, 1, 2]) for (let f = 0; f < Ufo.BOSS_FRAMES; f++) job(() => boss.warm([f], [dmg * Ufo.BOSS_TILTS + tilt]));
    for (const c of o.crafts) {
      const set = this.craftSet(c);
      for (const roll of [14, 2, 15, 1, 0]) for (let d = 0; d < Craft.CRAFT_DIRS; d++) job(() => this.craftSheet(set, c, 0).warm([roll], [d]));
    }
    for (const tilt of [3, 1, 2]) for (let f = 0; f < Ufo.BOSS_FRAMES; f++) job(() => boss.warm([f], [tilt]));
    for (let i = 0; i < Ufo.HANGAR_FRAMES; i++) this.hangar.warm([i], [0]);
    // 공중 폭파 조각은 급하지 않다: 다른 그림을 다 구운 뒤에 나눠 둔다
    this.queue.push(() => this.chunkSet(o.ufo, o.bossRadius));
    this.buildMs += performance.now() - t0;
  }

  /** 프레임마다 부른다. 정해진 시간 안에서만 미리 굽는다 */
  tick(budgetMs = 2): void {
    const t0 = performance.now();
    while (this.queue.length > 0 && performance.now() - t0 < budgetMs) this.queue.shift()!();
  }

  get pending(): number {
    return this.queue.length;
  }

  // ─── 요격기 ───

  private craftSet(c: CraftLook): CraftSet {
    const hull = Craft.hullKind(c.hullType);
    const key = `${hull}:${c.weapon}:${c.slot ?? 0}:${c.missile ?? ''}:${c.missileReady === false ? 0 : 1}:${c.lead ? 1 : 0}`;
    let set = this.crafts.get(key);
    if (!set) {
      let flame = this.flames.get(hull);
      if (!flame) this.flames.set(hull, (flame = new LazySheet(Craft.FLAME_CELL, Craft.FLAME_COLS, Craft.CRAFT_DIRS, (col, row) => Craft.renderFlame(hull, col, row))));
      set = { sheets: [null, null, null], flame };
      this.crafts.set(key, set);
    }
    return set;
  }

  private craftSheet(set: CraftSet, c: CraftLook, damage: number): LazySheet {
    return (set.sheets[damage] ??= (() => {
      const mesh = Craft.craftMesh(Craft.hullKind(c.hullType), c.weapon, c.slot ?? 0, damage, c.missile, c.missileReady !== false, c.lead);
      return new LazySheet(Craft.CRAFT_CELL, Craft.CRAFT_ROLLS, Craft.CRAFT_DIRS, (col, row) => Craft.renderCraft(mesh, row, col, damage));
    })());
  }

  craft(ctx: Ctx, c: CraftLook, x: number, y: number, mode: Mode = 'normal', scale = 1): void {
    // 그림자는 장전 여부를 가리지 않는다 (굽는 칸을 줄인다)
    if (mode === 'shadow') c = { ...c, missileReady: true };
    const set = this.craftSet(c);
    this.craftSheet(set, c, craftDamage(c.hullFrac ?? 1)).draw(ctx, dirIndex(c.roll ?? 0, Craft.CRAFT_ROLLS), dirIndex(c.heading, Craft.CRAFT_DIRS), x, y, mode, scale);
  }

  /** 엔진 불꽃 (기체보다 먼저 그린다). power 0 순항, 1 가속, 2 부스트 */
  flame(ctx: Ctx, c: CraftLook, power: 0 | 1 | 2, clock: number, x: number, y: number): void {
    this.craftSet(c).flame.draw(ctx, power * 3 + (Math.floor(clock * 24) % 3), dirIndex(c.heading, Craft.CRAFT_DIRS), x, y);
  }

  // ─── 외계 비행체 ───

  escort(ctx: Ctx, kind: EscortKind, heading: number, clock: number, id: number, x: number, y: number, flash: boolean): void {
    const d = Ufo.ESCORT_ART[kind];
    const sheet = this.escorts.get(kind)!;
    // 방패정은 세 갈래 대칭이라 1/3 바퀴만 굽고 스스로 천천히 돈다. 기뢰·군집은 방향이 없다
    const row = d.dirs === 1 ? 0 : kind === 'shield' ? dirIndex((clock * 1.2 + id) * 3, d.dirs) : dirIndex(heading, d.dirs);
    sheet.draw(ctx, Math.floor((clock * 7 + id * 0.37) % d.frames), row, x, y, flash ? 'flash' : 'normal');
  }

  private bossSheet(cls: UfoClass, radius: number): LazySheet {
    const key = `${cls}:${radius}`;
    let s = this.bosses.get(key);
    if (!s) {
      s = new LazySheet(Ufo.bossCell(radius), Ufo.BOSS_FRAMES, Ufo.BOSS_TILTS * Ufo.BOSS_DAMAGES, (col, row) => Ufo.renderBoss(cls, radius, col, row % Ufo.BOSS_TILTS, Math.floor(row / Ufo.BOSS_TILTS)));
      this.bosses.set(key, s);
    }
    return s;
  }

  /** 모선. tilt −2~2 (0 수평, ±2 는 추락용 큰 기울기) */
  boss(ctx: Ctx, cls: UfoClass, radius: number, o: { clock: number; tilt: number; hpFrac: number }, x: number, y: number, mode: Mode = 'normal', scale = 1): void {
    const tilt = Math.max(-2, Math.min(2, Math.round(o.tilt))) + 2;
    this.bossSheet(cls, radius).draw(ctx, Math.floor(o.clock * 5) % Ufo.BOSS_FRAMES, bossDamage(o.hpFrac) * Ufo.BOSS_TILTS + tilt, x, y, mode, scale);
  }

  private chunkSet(cls: UfoClass, radius: number): { pieces: readonly Ufo.BossChunk[]; sheet: LazySheet; cracks: LazySheet } {
    const key = `${cls}:${radius}`;
    let s = this.chunks.get(key);
    if (!s) {
      const c = Ufo.bossChunks(cls, radius);
      s = {
        pieces: c.pieces,
        sheet: new LazySheet(c.cell, Ufo.CHUNK_ROTS, c.pieces.length, (rot, piece) => Ufo.renderChunk(cls, radius, piece, rot)),
        cracks: new LazySheet(Ufo.bossCell(radius), Ufo.CRACK_LEVELS, 1, (level) => Ufo.renderCracks(cls, radius, level)),
      };
      this.chunks.set(key, s);
    }
    return s;
  }

  /** 공중 폭파 때 모선이 갈라지는 조각들 (모선 그림 중심 기준 자리, 아트 픽셀) */
  bossChunks(cls: UfoClass, radius: number): readonly Ufo.BossChunk[] {
    return this.chunkSet(cls, radius).pieces;
  }

  /** 모선 조각 하나. spin 은 회전(바퀴) */
  bossChunk(ctx: Ctx, cls: UfoClass, radius: number, piece: number, spin: number, x: number, y: number, mode: Mode = 'normal', scale = 1): void {
    this.chunkSet(cls, radius).sheet.draw(ctx, dirIndex(spin * TAU, Ufo.CHUNK_ROTS), piece, x, y, mode, scale);
  }

  /** 부서지기 직전 선체에 번지는 금. k 는 0~1 */
  bossCracks(ctx: Ctx, cls: UfoClass, radius: number, k: number, x: number, y: number): void {
    this.chunkSet(cls, radius).cracks.draw(ctx, Math.max(0, Math.min(Ufo.CRACK_LEVELS - 1, Math.floor(k * Ufo.CRACK_LEVELS))), 0, x, y);
  }

  /** 선체 포탑: angle 쪽을 겨눈다. broken 이면 부서진 받침 */
  bossTurret(ctx: Ctx, angle: number, state: 'idle' | 'hot' | 'broken', x: number, y: number): void {
    this.turret.draw(ctx, state === 'idle' ? 0 : state === 'hot' ? 1 : 2, dirIndex(angle, Ufo.TURRET_DIRS), x, y);
  }

  /** 출격구: open 0(닫힘)~1(활짝), 부서졌으면 'broken' */
  bossHangar(ctx: Ctx, open: number | 'broken', x: number, y: number): void {
    this.hangar.draw(ctx, open === 'broken' ? Ufo.HANGAR_BROKEN : Math.round(Math.max(0, Math.min(1, open)) * (Ufo.HANGAR_FRAMES - 1)), 0, x, y);
  }

  /** 날아가는 미사일 (아군 3종, 적) */
  missile(ctx: Ctx, kind: Craft.MissileKind, angle: number, clock: number, x: number, y: number): void {
    let sh = this.missiles.get(kind);
    if (!sh) {
      sh = new LazySheet(Craft.MISSILE_CELL, 2, Craft.MISSILE_DIRS, (c, r) => Craft.renderMissile(kind, c, r));
      this.missiles.set(kind, sh);
    }
    sh.draw(ctx, Math.floor(clock * 20) % 2, dirIndex(angle, Craft.MISSILE_DIRS), x, y);
  }

  /** 유인탄: 미사일을 꾀는 불티. seed 로 반짝임이 서로 어긋난다 */
  decoy(ctx: Ctx, x: number, y: number, clock: number, seed = 0): void {
    this.decoys.draw(ctx, Math.floor(clock * 16 + Math.abs(seed)) % Blast.DECOY_FRAMES, 0, x, y);
  }

  // ─── 폭발·추락 재료 ───

  /** 폭발. radius 는 월드 단위, k 는 진행도 0~1. 픽셀 크기를 지키려고 준비된 크기 중 가까운 것을 그대로 그린다 */
  blast(ctx: Ctx, x: number, y: number, radius: number, k: number, seed = 0): void {
    const px = radius / AIR_WU;
    const r = Blast.BLAST_RADII.reduce((a, b) => (Math.abs(b - px) < Math.abs(a - px) ? b : a));
    let s = this.blasts.get(r);
    if (!s) {
      s = new LazySheet(r * 2 + 4, Blast.BLAST_FRAMES, 3, (c, v) => Blast.renderBlast(r, c, v));
      this.blasts.set(r, s);
    }
    s.draw(ctx, Math.min(Blast.BLAST_FRAMES - 1, Math.floor(k * Blast.BLAST_FRAMES)), Math.floor(Math.abs(seed)) % 3, x, y);
  }

  /** 연기 뭉치. k 는 나이 0~1 */
  smoke(ctx: Ctx, x: number, y: number, k: number, seed: number, dark: boolean): void {
    this.smokes[dark ? 1 : 0].draw(ctx, Math.min(Blast.SMOKE_FRAMES - 1, Math.floor(k * Blast.SMOKE_FRAMES)), Math.floor(Math.abs(seed)) % Blast.SMOKE_VARIANTS, x, y);
  }

  /** 추락 자국. radius 는 월드 단위, k 는 충돌 뒤 진행 0~1 (바다 거품이 퍼진다), clock 은 불씨 깜박임 */
  crater(ctx: Ctx, region: Sky.SkyRegion, radius: number, k: number, clock: number, x: number, y: number): void {
    const kind = region === 'sea' ? 'sea' : 'land';
    const r = Math.max(6, Math.round(radius / AIR_WU));
    const key = `${kind}:${r}`;
    let s = this.craters.get(key);
    if (!s) this.craters.set(key, (s = new LazySheet(Math.ceil(r * 2.9) + 4, Blast.CRATER_FRAMES, 1, (c) => Blast.renderCrater(kind, r, c))));
    s.draw(ctx, kind === 'sea' ? Math.min(Blast.CRATER_FRAMES - 1, Math.floor(k * Blast.CRATER_FRAMES)) : Math.floor(clock * 6) % Blast.CRATER_FRAMES, 0, x, y);
  }

  /** 기체에 붙은 불 (반복 애니메이션) */
  fire(ctx: Ctx, x: number, y: number, clock: number, seed = 0): void {
    this.fires.draw(ctx, Math.floor(clock * 14 + seed) % Blast.FIRE_FRAMES, 0, x, y);
  }

  /** 구르는 파편. spin 은 회전 진행(바퀴) */
  debris(ctx: Ctx, kind: Blast.DebrisKind, shape: number, spin: number, x: number, y: number): void {
    let s = this.debrisSheets.get(kind);
    if (!s) {
      s = new LazySheet(Blast.DEBRIS_CELL, Blast.DEBRIS_FRAMES, Blast.DEBRIS_SHAPES, (c, r) => Blast.renderDebris(kind, r, c));
      this.debrisSheets.set(kind, s);
    }
    s.draw(ctx, dirIndex(spin * TAU, Blast.DEBRIS_FRAMES), Math.floor(Math.abs(shape)) % Blast.DEBRIS_SHAPES, x, y);
  }

  // ─── 하늘과 땅 ───

  private groundFor(region: Sky.SkyRegion): HTMLCanvasElement {
    let g = this.grounds.get(region);
    if (!g) {
      const b = Sky.renderGround(region);
      const { canvas, ctx } = makeCanvas(b.w, b.h);
      ctx.putImageData(new ImageData(b.data as Uint8ClampedArray<ArrayBuffer>, b.w, b.h), 0, 0);
      g = canvas;
      this.grounds.set(region, g);
    }
    return g;
  }

  /** 땅·구름 그림자·구름을 멀리 있는 순서로 그린다. scroll 은 흐른 거리(wu), 가까운 겹일수록 빨리 흐른다 */
  sky(ctx: Ctx, region: Sky.SkyRegion, viewW: number, viewH: number, camX: number, camY: number, scroll: number, streaks: boolean): void {
    const g = this.groundFor(region);
    const tw = g.width * AIR_WU;
    const th = g.height * AIR_WU;
    const gx = snap(mod(-camX * 0.4, tw)) - tw;
    const gy = snap(mod(-camY * 0.4 + scroll * Sky.GROUND_SCROLL, th)) - th;
    for (let y = gy; y < viewH; y += th) {
      if (y + th <= 0) continue;
      for (let x = gx; x < viewW; x += tw) if (x + tw > 0) ctx.drawImage(g, x, y, tw, th);
    }
    // 낮은 구름의 그림자 → 낮은 구름 → 높은 구름
    ctx.globalAlpha = 0.34;
    this.cloudLayer(ctx, LOW, true, viewW, viewH, camX, camY, scroll);
    ctx.globalAlpha = 0.5;
    this.cloudLayer(ctx, LOW, false, viewW, viewH, camX, camY, scroll);
    ctx.globalAlpha = 0.62;
    this.cloudLayer(ctx, HIGH, false, viewW, viewH, camX, camY, scroll);
    if (streaks) {
      // 스치는 빛줄기: 빠르게 난다는 느낌을 준다
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = '#cfe4f2';
      for (let i = 0; i < 16; i++) {
        const len = 50 + ((i * 37) % 60);
        const x = snap(mod(i * 173 - camX * 1.1, viewW + 40)) - 20;
        const y = mod(i * 331 - camY * 1.1 + scroll * (5 + (i % 3)), viewH + 240) - 120;
        ctx.fillRect(x, y, 2, len);
      }
    }
    ctx.globalAlpha = 1;
  }

  private cloudLayer(ctx: Ctx, l: CloudLayer, shadow: boolean, viewW: number, viewH: number, camX: number, camY: number, scroll: number): void {
    for (const [ux, uy, n] of l.spots) {
      const c = this.cloudBmps[n];
      const img = shadow ? c.shadow : c.lit;
      const w = img.width * AIR_WU;
      const h = img.height * AIR_WU;
      // 화면보다 큰 판 위에 띄엄띄엄 놓고 판을 이어 붙인다
      const x0 = snap(mod(ux * SPAN - camX * l.par, SPAN)) - 480 + (shadow ? 60 : 0);
      const y0 = snap(mod(uy * SPAN - camY * l.par + scroll * l.flow, SPAN)) - 260 + (shadow ? 96 : 0);
      for (let x = x0; x < viewW; x += SPAN) for (let y = y0; y < viewH; y += SPAN) if (x + w > 0 && y + h > 0) ctx.drawImage(img, x, y, w, h);
    }
  }
}

/** 구름이 반복되는 판 크기 (wu) */
const SPAN = 2080;
/** 구름 겹: 자리(판 비율), 구름 번호, 카메라 시차, 흐름 배율 */
interface CloudLayer {
  par: number;
  flow: number;
  spots: readonly (readonly [number, number, number])[];
}
const LOW: CloudLayer = { par: 0.6, flow: 1, spots: [[0.05, 0.12, 0], [0.38, 0.3, 1], [0.72, 0.08, 2], [0.88, 0.5, 0], [0.2, 0.62, 2], [0.55, 0.78, 1]] };
const HIGH: CloudLayer = { par: 0.85, flow: 2, spots: [[0.15, 0.42, 3], [0.62, 0.9, 1], [0.8, 0.28, 2]] };

function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** 그림을 아트 픽셀 격자에 맞춘다 (배경이 물결치듯 떨리지 않게) */
function snap(v: number): number {
  return Math.round(v / AIR_WU) * AIR_WU;
}

function cloudCanvases(b: Sky.Bitmap): { lit: HTMLCanvasElement; shadow: HTMLCanvasElement } {
  const draw = (black: boolean) => {
    const { canvas, ctx } = makeCanvas(b.w, b.h);
    const data = new Uint8ClampedArray(b.data);
    if (black) for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 3;
    ctx.putImageData(new ImageData(data, b.w, b.h), 0, 0);
    return canvas;
  };
  return { lit: draw(false), shadow: draw(true) };
}

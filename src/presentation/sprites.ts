// 스프라이트 저장소.
// 1) 자체 제작 픽셀 스프라이트: shapes.ts 의 벡터 실루엣을 저해상도(PIXEL.wuPerPx)로 래스터화한 뒤
//    팔레트 양자화 + 1px 검은 외곽선을 입혀 시설 팩과 같은 픽셀 스타일로 만든다. 방향별(16)로 미리 구워
//    회전 없이 그리므로 픽셀이 깨지지 않는다. 시작 시 동기적으로 한 번 굽는다.
// 2) 승인된 외부 이미지(요원·바닥 장식, CC0)는 비동기로 불러와 준비되는 대로 쓴다.
// 어느 단계든 실패하면 상태를 남기고, 렌더러는 같은 실루엣을 직접 그리는 벡터 경로로 폴백한다.
// 매 프레임 새 이미지 생성·픽셀 readback·DOM 생성은 하지 않는다(readback 은 굽는 시점에만).
import { COLORS } from '../content/content';
import type { ClassId, WeaponTier } from '../squad/contract';
import {
  AGENT_SHEET,
  ALIEN_PALETTES,
  CARTOON,
  CLASS_COLORS,
  CLASS_WEAPON_KIND,
  LOOT_KINDS,
  LOOT_PALETTES,
  LOOT_SPRITE,
  ORDNANCE_PALETTES,
  ORDNANCE_SPRITE,
  ALIEN_SPRITES,
  ALIEN_SKIN_PALETTES,
  ALIEN_SKIN_SPRITES,
  CROWD_KINDS,
  NEST_OVERLAY,
  PLASMA_SHOT_PALETTE,
  PLASMA_SHOT_SPRITE,
  DECOR_CELLS,
  DRONE_PALETTE,
  DRONE_SPRITE,
  EXTRA_PALETTES,
  EXTRA_SPRITES,
  GROUND,
  IMAGE_ASSETS,
  PIXEL,
  PIXEL_GROUND,
  ROUND_PALETTE,
  ROUND_SPRITE,
  SAMPLE_PALETTE,
  SAMPLE_SPRITE,
  TIER_PALETTES,
  TIER_ROUND_PALETTES,
  WEAPON_SPRITE,
  type AlienKind,
  type AlienSkin,
  type AlienSpriteSpec as AlienSkinSpec,
  type CrowdKind,
  type DecorId,
  type ExtraSpriteId,
  type ImageAssetId,
  type LootKind,
  type WeaponKind,
} from '../content/visuals';
import {
  drawAcidGlob,
  drawAlien,
  drawCaptureLock,
  drawDrone,
  drawEvacBeacon,
  drawEvacPad,
  drawGroundTile,
  drawPulseRound,
  drawSalvage,
  drawSample,
  drawGrenade,
  drawLoot,
  drawPlasmaShot,
  drawRocket,
  drawTierRound,
  drawWeapon,
  hash2,
} from './shapes';
import { SKIN_DRAW, drawNestVeins } from './alienShapes';

export type SpriteStatus = 'ready' | 'failed';
export type ImageStatus = 'loading' | 'ready' | 'failed';

/** 같은 크기 셀이 cols × rows 로 늘어선 픽셀 시트. 셀 중심이 개체 위치. */
export interface Grid {
  canvas: HTMLCanvasElement;
  cols: number;
  rows: number;
  /** 셀 한 변 (아트 픽셀) */
  cell: number;
  /** 아트 1픽셀당 월드 단위 */
  wu: number;
  /** 구울 때 기준 반지름 (실제 반지름과의 비율로 확대·축소) */
  baseRadius: number;
}

/** 벡터 바닥 폴백용 가로 스트립 */
export interface Strip {
  canvas: HTMLCanvasElement;
  frames: number;
  tile: number;
}

/** 계통 스킨 스프라이트 키 '군중ID@계통' (예: chaser@infested) */
export type AlienSkinKey = `${CrowdKind}@${Exclude<AlienSkin, 'vanguard'>}`;

export interface SpriteSet {
  /**
   * 선발대(기본) 외형. 행 = 방향(PIXEL.dirs), 열 = 애니메이션 프레임.
   * ALIEN_SPRITES[k].alert 면 마지막 열(= frames)이 예고 자세다.
   */
  aliens: Record<AlienKind, Grid>;
  aliensFlash: Record<AlienKind, Grid>;
  /** 계통 스킨 (없는 키는 aliens 로 폴백) */
  skins: Partial<Record<AlienSkinKey, { grid: Grid; flash: Grid }>>;
  /** 잿빛 사수 플라스마 탄: 행 = 방향, 열 = 꼬리 프레임 */
  plasma: Grid;
  /** 혼성 군중 둥지 문양 덧그림 (외곽선 없음, 행 = 방향). 군중 ID 별 기준 반지름 */
  nest: Record<CrowdKind, Grid>;
  /** 열 0 = 작은 시료, 열 1 = 큰 시료 */
  samples: Grid;
  /** 열 0 = 표시등 꺼짐, 열 1 = 켜짐 */
  drone: Grid;
  /** 행 = 방향 */
  round: Grid;
  /** 작전 목표 표시물 (열 = 프레임, 1행) */
  extras: Record<ExtraSpriteId, Grid>;
  /** 손에 든 병과 무기: 종류 × 단계, 행 = 조준 방향 */
  weapons: Record<WeaponKind, Record<WeaponTier, Grid>>;
  /** 단계별 탄, 행 = 방향 */
  rounds: Record<WeaponTier, Grid>;
  /** 수류탄·로켓: 열 = 프레임(점멸·불꽃), 행 = 방향 */
  ordnance: { grenade: Grid; rocket: Grid };
  /** 처치 전리품 6종 (열 = 반짝임 프레임, 1행) */
  loot: Record<LootKind, Grid>;
  /** 외부 이미지 없이도 쓰는 벡터 바닥 (이미지 준비 전·실패 시) */
  ground: Strip;
}

export interface SpriteBuildOptions {
  /** 검증용: 자체 제작 스프라이트 굽기 실패를 강제한다 */
  fail?: boolean;
  /** 검증용: 외부 이미지를 깨진 데이터로 불러와 로딩 실패 경로를 확인한다 */
  brokenImages?: boolean;
  /** 외부 이미지를 불러오지 않는다 (단위 검증·폴백 확인용) */
  skipImages?: boolean;
}

type Ctx2D = CanvasRenderingContext2D;
type Rgb = [number, number, number];

function createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('스프라이트용 2D 컨텍스트를 만들 수 없습니다');
  return { canvas, ctx };
}

function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 카툰 톤: 채도·명도를 조금 올린다 (CARTOON). 회색·검정은 거의 그대로 */
export function toonRgb([r, g, b]: Rgb): Rgb {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  let l = (max + min) / 2;
  const d = max - min;
  if (d === 0) {
    const v = Math.round(Math.min(CARTOON.maxLightness, l * CARTOON.lightness) * 255);
    return l > CARTOON.maxLightness ? [r, g, b] : [v, v, v];
  }
  let s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === rf ? (gf - bf) / d + (gf < bf ? 6 : 0) : max === gf ? (bf - rf) / d + 2 : (rf - gf) / d + 4;
  h /= 6;
  s = Math.min(1, s * CARTOON.saturation);
  if (l < CARTOON.maxLightness) l = Math.min(CARTOON.maxLightness, l * CARTOON.lightness);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number): number => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [Math.round(hue(h + 1 / 3) * 255), Math.round(hue(h) * 255), Math.round(hue(h - 1 / 3) * 255)];
}

/** 불투명 픽셀 둘레에 외곽선 고리를 thickness 겹 입힌다 (4방향 이웃) */
function addOutline(img: ImageData, outline: Rgb, thickness: number): void {
  const { data, width: w, height: h } = img;
  let solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = data[i * 4 + 3] > 0 ? 1 : 0;
  for (let t = 0; t < thickness; t++) {
    const next = solid.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (solid[i]) continue;
        const near =
          (x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w]);
        if (!near) continue;
        const o = i * 4;
        data[o] = outline[0];
        data[o + 1] = outline[1];
        data[o + 2] = outline[2];
        data[o + 3] = 255;
        next[i] = 1;
      }
    }
    solid = next;
  }
}

/**
 * 래스터화된 픽셀을 팔레트 최근접색으로 맞추고(출력은 카툰 톤 색), 알파 컷 → 외곽선(CARTOON.outlinePx 겹)을 입힌다.
 */
function quantizeOutline(img: ImageData, palette: Rgb[], outline: Rgb, out: Rgb[] = palette, outlinePx: number = CARTOON.outlinePx): void {
  const { data, width: w, height: h } = img;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (data[o + 3] < PIXEL.alphaCut) {
      data[o + 3] = 0;
      continue;
    }
    let best = 0;
    let bestD = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const c = palette[p];
      const d = (data[o] - c[0]) ** 2 + (data[o + 1] - c[1]) ** 2 + (data[o + 2] - c[2]) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    data[o] = out[best][0];
    data[o + 1] = out[best][1];
    data[o + 2] = out[best][2];
    data[o + 3] = 255;
  }
  if (outlinePx > 0) addOutline(img, outline, outlinePx);
}

/** 외곽선이 아닌 불투명 픽셀을 흰색으로 (피격 번쩍임 변형) */
function whiten(img: ImageData, outline: Rgb): void {
  const d = img.data;
  for (let o = 0; o < d.length; o += 4) {
    if (d[o + 3] === 0) continue;
    if (d[o] === outline[0] && d[o + 1] === outline[1] && d[o + 2] === outline[2]) continue;
    d[o] = d[o + 1] = d[o + 2] = 255;
  }
}

/**
 * 벡터 그림 → 픽셀 시트. draw(ctx, col, row) 는 원점 중심·월드 단위 좌표로 그린다.
 * flash 가 있으면 같은 크기의 흰색 변형 시트도 함께 만든다.
 */
function pixelGrid(
  cols: number,
  rows: number,
  diameterWu: number,
  baseRadius: number,
  paletteHex: string[],
  draw: (ctx: Ctx2D, col: number, row: number) => void,
  withFlash: boolean,
  outlined = true,
): { grid: Grid; flash: Grid | null } {
  const wu = PIXEL.wuPerPx;
  const cell = Math.ceil(diameterWu / wu) + 2 * CARTOON.outlinePx; // 외곽선 여백
  const palette = paletteHex.map(hexRgb);
  const toon = palette.map(toonRgb);
  const outline = hexRgb(PIXEL.outline);
  const sheet = createCanvas(cols * cell, rows * cell);
  const flashSheet = withFlash ? createCanvas(cols * cell, rows * cell) : null;
  const scratch = createCanvas(cell, cell);
  const sc = scratch.ctx;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.clearRect(0, 0, cell, cell);
      sc.setTransform(1 / wu, 0, 0, 1 / wu, cell / 2, cell / 2);
      sc.save();
      draw(sc, c, r);
      sc.restore();
      const img = sc.getImageData(0, 0, cell, cell);
      quantizeOutline(img, palette, outline, toon, outlined ? CARTOON.outlinePx : 0);
      sheet.ctx.putImageData(img, c * cell, r * cell);
      if (flashSheet) {
        whiten(img, outline);
        flashSheet.ctx.putImageData(img, c * cell, r * cell);
      }
    }
  }
  const mk = (canvas: HTMLCanvasElement): Grid => ({ canvas, cols, rows, cell, wu, baseRadius });
  return { grid: mk(sheet.canvas), flash: flashSheet ? mk(flashSheet.canvas) : null };
}

function buildSet(): SpriteSet {
  const dirs = PIXEL.dirs;
  const kinds = Object.keys(ALIEN_SPRITES) as AlienKind[];
  const aliens = {} as Record<AlienKind, Grid>;
  const aliensFlash = {} as Record<AlienKind, Grid>;
  for (const k of kinds) {
    const spec = ALIEN_SPRITES[k];
    const { grid, flash } = pixelGrid(
      spec.frames + (spec.alert ? 1 : 0),
      dirs,
      spec.cell,
      spec.baseRadius,
      ALIEN_PALETTES[k],
      (ctx, f, d) => {
        ctx.rotate((d / dirs) * Math.PI * 2);
        const alert = f === spec.frames; // 마지막 열 = 예고 자세
        drawAlien(ctx, k, spec.baseRadius, alert ? 0 : f / spec.frames, COLORS[k], alert);
      },
      true,
    );
    aliens[k] = grid;
    aliensFlash[k] = flash!;
  }
  // 계통 스킨 (03 3.4 안 A): 그림 함수와 사양이 모두 있는 것만 굽는다
  const skins: SpriteSet['skins'] = {};
  for (const [skin, table] of Object.entries(ALIEN_SKIN_SPRITES) as [Exclude<AlienSkin, 'vanguard'>, Partial<Record<CrowdKind, AlienSkinSpec>>][]) {
    for (const [kind, spec] of Object.entries(table) as [CrowdKind, AlienSkinSpec][]) {
      const key = `${kind}@${skin}` as AlienSkinKey;
      const draw = SKIN_DRAW[key];
      const palette = ALIEN_SKIN_PALETTES[skin]?.[kind];
      if (!draw || !palette) continue;
      const { grid, flash } = pixelGrid(spec.frames, dirs, spec.cell, spec.baseRadius, palette, (ctx, f, d) => {
        ctx.rotate((d / dirs) * Math.PI * 2);
        draw(ctx, spec.baseRadius, f / spec.frames, palette[0]);
      }, true);
      skins[key] = { grid, flash: flash! };
    }
  }
  const nest = {} as Record<CrowdKind, Grid>;
  for (const k of CROWD_KINDS) {
    const spec = ALIEN_SPRITES[k];
    nest[k] = pixelGrid(1, dirs, spec.cell, spec.baseRadius, [NEST_OVERLAY.color], (ctx, _c, d) => {
      ctx.rotate((d / dirs) * Math.PI * 2);
      drawNestVeins(ctx, spec.baseRadius);
    }, false, false).grid;
  }
  const plasma = pixelGrid(PLASMA_SHOT_SPRITE.frames, dirs, PLASMA_SHOT_SPRITE.cell, PLASMA_SHOT_SPRITE.baseRadius, PLASMA_SHOT_PALETTE, (ctx, f, d) => {
    ctx.rotate((d / dirs) * Math.PI * 2);
    drawPlasmaShot(ctx, PLASMA_SHOT_SPRITE.baseRadius, f / PLASMA_SHOT_SPRITE.frames);
  }, false).grid;
  const samples = pixelGrid(2, 1, SAMPLE_SPRITE.cell, SAMPLE_SPRITE.sizes[0], SAMPLE_PALETTE, (ctx, c) =>
    drawSample(ctx, SAMPLE_SPRITE.sizes[c]),
  false).grid;
  const drone = pixelGrid(2, 1, DRONE_SPRITE.cell, DRONE_SPRITE.baseRadius, DRONE_PALETTE, (ctx, c) =>
    drawDrone(ctx, DRONE_SPRITE.baseRadius, c === 1),
  false).grid;
  const round = pixelGrid(1, dirs, ROUND_SPRITE.cellW, ROUND_SPRITE.baseRadius, ROUND_PALETTE, (ctx, _c, d) => {
    ctx.rotate((d / dirs) * Math.PI * 2);
    // 탄 머리가 셀 중심보다 조금 앞에 오도록 꼬리 쪽으로 밀어 둔다
    ctx.translate(ROUND_SPRITE.baseRadius * 1.2, 0);
    drawPulseRound(ctx, ROUND_SPRITE.baseRadius);
  }, false).grid;
  const extras = {} as Record<ExtraSpriteId, Grid>;
  for (const id of Object.keys(EXTRA_SPRITES) as ExtraSpriteId[]) {
    const spec = EXTRA_SPRITES[id];
    const r = spec.baseRadius;
    extras[id] = pixelGrid(spec.frames, 1, spec.cell, r, EXTRA_PALETTES[id], (ctx, f) => {
      const ph = f / spec.frames;
      if (id === 'acidShot') drawAcidGlob(ctx, r, ph);
      else if (id === 'salvage') drawSalvage(ctx, r, f === 1);
      else if (id === 'evacBeacon') drawEvacBeacon(ctx, r, f === 1);
      else if (id === 'evacPad') drawEvacPad(ctx, spec.cell / 2 - 3);
      else drawCaptureLock(ctx, r, ph);
    }, false).grid;
  }
  const tiers: WeaponTier[] = ['conventional', 'laser', 'pulse'];
  const weapons = {} as Record<WeaponKind, Record<WeaponTier, Grid>>;
  for (const kind of ['rifle', 'shotgun', 'mg', 'sniper'] as const) {
    weapons[kind] = {} as Record<WeaponTier, Grid>;
    for (const tier of tiers) {
      // 카툰: 무기는 CARTOON.weaponScale 만큼 크게 굽는다 (그릴 때 비정수 배율로 픽셀이 깨지지 않도록)
      const wr = WEAPON_SPRITE.baseRadius * CARTOON.weaponScale;
      weapons[kind][tier] = pixelGrid(1, dirs, WEAPON_SPRITE.cell * CARTOON.weaponScale, WEAPON_SPRITE.baseRadius, TIER_PALETTES[tier], (ctx, _c, d) => {
        ctx.rotate((d / dirs) * Math.PI * 2);
        drawWeapon(ctx, kind, tier, wr);
      }, false).grid;
    }
  }
  const rounds = {} as Record<WeaponTier, Grid>;
  for (const tier of tiers) {
    rounds[tier] = pixelGrid(1, dirs, ROUND_SPRITE.cellW, ROUND_SPRITE.baseRadius, TIER_ROUND_PALETTES[tier], (ctx, _c, d) => {
      ctx.rotate((d / dirs) * Math.PI * 2);
      ctx.translate(ROUND_SPRITE.baseRadius * 1.2, 0);
      drawTierRound(ctx, ROUND_SPRITE.baseRadius, tier);
    }, false).grid;
  }
  const o = ORDNANCE_SPRITE;
  const ordnance = {
    grenade: pixelGrid(2, dirs, o.cell, o.baseRadius, ORDNANCE_PALETTES.grenade, (ctx, f, d) => {
      ctx.rotate((d / dirs) * Math.PI * 2);
      drawGrenade(ctx, o.baseRadius, f === 1);
    }, false).grid,
    rocket: pixelGrid(2, dirs, o.cell, o.baseRadius, ORDNANCE_PALETTES.rocket, (ctx, f, d) => {
      ctx.rotate((d / dirs) * Math.PI * 2);
      drawRocket(ctx, o.baseRadius, f === 1);
    }, false).grid,
  };
  const loot = {} as Record<LootKind, Grid>;
  for (const kind of LOOT_KINDS) {
    loot[kind] = pixelGrid(LOOT_SPRITE.frames, 1, LOOT_SPRITE.cell, LOOT_SPRITE.baseRadius, LOOT_PALETTES[kind], (ctx, f) => {
      drawLoot(ctx, kind, LOOT_SPRITE.baseRadius, f === 1);
    }, false).grid;
  }
  // 벡터 바닥 (이미지 준비 전·실패 시)
  const g = GROUND;
  const gr = createCanvas(g.tile * g.variants, g.tile);
  for (let v = 0; v < g.variants; v++) {
    gr.ctx.save();
    gr.ctx.translate(v * g.tile, 0);
    drawGroundTile(gr.ctx, g.tile, v);
    gr.ctx.restore();
  }
  return { aliens, aliensFlash, skins, plasma, nest, samples, drone, round, extras, weapons, rounds, ordnance, loot, ground: { canvas: gr.canvas, frames: g.variants, tile: g.tile } };
}

/** 대원 시트 셀 여백 (머리 확대 절반 + 추가 외곽선) */
export const SOLDIER_PAD = CARTOON.headWiden / 2 + Math.max(0, CARTOON.outlinePx - 1);
/** 머리로 보는 행 수 (실루엣 맨 위부터, 시트 원본 기준) */
const HEAD_ROWS = 6;

/**
 * 요원 시트 → 카툰 대원 시트 (불러온 뒤 1회):
 * 색 치환(흰 방호복 → 지정 색) + 카툰 톤, 머리 폭 확대(가운데 두 열 복제 = 얼굴 창이 넓어짐),
 * 외곽선 한 겹 추가, 셀 여백 확장. flash 면 외곽선 외 모두 흰색(피격 변형).
 */
function recolorAgent(img: HTMLImageElement, recolor: [string, string][] = AGENT_SHEET.recolor, flash = false): Grid {
  const src = AGENT_SHEET.cell;
  const pad = SOLDIER_PAD;
  const cell = src + pad * 2;
  const cols = Math.floor(img.naturalWidth / src);
  const rows = Math.floor(img.naturalHeight / src);
  const input = createCanvas(img.naturalWidth, img.naturalHeight);
  input.ctx.drawImage(img, 0, 0);
  const sd = input.ctx.getImageData(0, 0, input.canvas.width, input.canvas.height);
  const sw = sd.width;
  const map = recolor.map(([a, b]) => [hexRgb(a), toonRgb(hexRgb(b))] as const);
  const outline = hexRgb(PIXEL.outline);
  const isOutline = (o: number): boolean => sd.data[o] === outline[0] && sd.data[o + 1] === outline[1] && sd.data[o + 2] === outline[2];
  // 색 치환 + 카툰 톤 (외곽선 검정 제외)
  for (let o = 0; o < sd.data.length; o += 4) {
    if (sd.data[o + 3] === 0 || isOutline(o)) continue;
    const hit = map.find(([from]) => sd.data[o] === from[0] && sd.data[o + 1] === from[1] && sd.data[o + 2] === from[2]);
    const rgb = hit ? hit[1] : toonRgb([sd.data[o], sd.data[o + 1], sd.data[o + 2]]);
    sd.data[o] = rgb[0];
    sd.data[o + 1] = rgb[1];
    sd.data[o + 2] = rgb[2];
  }
  const out = createCanvas(cols * cell, rows * cell);
  const frame = new ImageData(cell, cell);
  const half = CARTOON.headWiden / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      frame.data.fill(0);
      // 실루엣 범위
      let top = -1;
      let minX = src;
      let maxX = -1;
      for (let y = 0; y < src; y++) {
        for (let x = 0; x < src; x++) {
          if (sd.data[((r * src + y) * sw + c * src + x) * 4 + 3] === 0) continue;
          if (top < 0) top = y;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
        }
      }
      const mid = Math.floor((minX + maxX) / 2);
      for (let y = 0; y < src; y++) {
        const head = top >= 0 && y >= top && y < top + HEAD_ROWS && half > 0;
        for (let x = 0; x < src; x++) {
          const so = ((r * src + y) * sw + c * src + x) * 4;
          if (sd.data[so + 3] === 0) continue;
          // 머리 행: 가운데 기준 왼쪽은 half 만큼 왼쪽으로, 오른쪽은 오른쪽으로 밀고 가운데 두 열을 복제
          const targets = !head ? [x] : x < mid ? [x - half] : x === mid ? [x - half, x] : x === mid + 1 ? [x, x + half] : [x + half];
          for (const tx of targets) {
            const d = ((y + pad) * cell + tx + pad) * 4;
            frame.data[d] = sd.data[so];
            frame.data[d + 1] = sd.data[so + 1];
            frame.data[d + 2] = sd.data[so + 2];
            frame.data[d + 3] = 255;
          }
        }
      }
      // 외곽선 한 겹 추가: 넓어진 머리가 몸 위로 튀어나온 칸 아래도 함께 메워진다
      addOutline(frame, outline, Math.max(0, CARTOON.outlinePx - 1));
      if (flash) whiten(frame, outline);
      out.ctx.putImageData(frame, c * cell, r * cell);
    }
  }
  return { canvas: out.canvas, cols, rows, cell, wu: PIXEL.wuPerPx, baseRadius: 14 };
}

/** 바닥 변형별로 놓을 장식 (변형 번호 → 장식 목록). 장식 전용, 판정 없음. */
const GROUND_DECOR: DecorId[][] = [
  [],
  ['goo'],
  ['plate'],
  ['debrisA'],
  [],
  ['vent'],
  ['gooBig'],
  ['debrisB', 'chip'],
  [],
  ['hazard'],
  ['goo', 'debrisA'],
  ['debrisA', 'chip'],
  [],
  ['warning'],
  ['radiation'],
  ['chip'],
];

/** 장식이 없는 변형 중 일부에 교전 흔적(그을음·탄흔)을 직접 찍는다 (변형 번호 → 종류) */
const BATTLE_MARKS: Partial<Record<number, 'scorch' | 'holes'>> = { 4: 'scorch', 8: 'holes', 12: 'scorch' };

/** 그을음 자국(불규칙한 어두운 얼룩과 옅은 테두리) 또는 탄흔(작은 구멍 몇 개)을 아트 픽셀로 찍는다 */
function stampBattleMark(ctx: Ctx2D, x0: number, cell: number, v: number, kind: 'scorch' | 'holes'): void {
  const h = hash2(v, 3301);
  if (kind === 'scorch') {
    const cx = x0 + 16 + (h % (cell - 32));
    const cy = 16 + ((h >>> 8) % (cell - 32));
    const r = 7 + ((h >>> 16) % 4);
    for (let y = -r - 2; y <= r + 2; y++) {
      for (let x = -r - 2; x <= r + 2; x++) {
        const n = hash2(v * 977 + x, y);
        const d = Math.hypot(x, y * 1.25) + ((n & 7) - 3.5) * 0.45;
        if (d <= r * 0.65) ctx.fillStyle = PIXEL_GROUND.scorch;
        else if (d <= r) ctx.fillStyle = PIXEL_GROUND.dark;
        else if (d <= r + 1.5 && (n & 3) === 0) ctx.fillStyle = PIXEL_GROUND.dark;
        else continue;
        ctx.fillRect(cx + x, cy + y, 1, 1);
      }
    }
    return;
  }
  for (let i = 0; i < 4; i++) {
    const hh = hash2(v * 31 + i, 6007);
    const x = x0 + 6 + (hh % (cell - 12));
    const y = 6 + ((hh >>> 9) % (cell - 12));
    ctx.fillStyle = PIXEL_GROUND.scorch;
    ctx.fillRect(x, y, 2, 2);
    ctx.fillStyle = PIXEL_GROUND.light;
    ctx.fillRect(x + 2, y + 2, 1, 1);
  }
}

/** 시설 팩 장식을 얹은 픽셀 아스팔트 바닥 (64px = 128wu, 변형 16종) */
function bakePixelGround(tiles: HTMLImageElement, doodads: HTMLImageElement): Grid {
  const wu = PIXEL.wuPerPx;
  const cell = GROUND.tile / wu;
  const n = GROUND.variants;
  const { canvas, ctx } = createCanvas(cell * n, cell);
  ctx.imageSmoothingEnabled = false;
  const sheets = { tiles, doodads };
  for (let v = 0; v < n; v++) {
    const x0 = v * cell;
    ctx.fillStyle = PIXEL_GROUND.base;
    ctx.fillRect(x0, 0, cell, cell);
    // 아스팔트 잡티
    for (let i = 0; i < 70; i++) {
      const h = hash2(v * 131 + i, 4099);
      ctx.fillStyle = h & 1 ? PIXEL_GROUND.light : PIXEL_GROUND.dark;
      ctx.fillRect(x0 + (h >>> 3) % cell, (h >>> 11) % cell, 1 + ((h >>> 20) & 1), 1);
    }
    // 포장 이음매 (위·왼쪽 1px)
    ctx.fillStyle = PIXEL_GROUND.seam;
    ctx.fillRect(x0, 0, cell, 1);
    ctx.fillRect(x0, 0, 1, cell);
    const mark = BATTLE_MARKS[v];
    if (mark) stampBattleMark(ctx, x0, cell, v, mark);
    GROUND_DECOR[v % GROUND_DECOR.length].forEach((id, k) => {
      const dc = DECOR_CELLS[id];
      const w = 16 * dc.w;
      const h = hash2(v, 7919 + k);
      const px = 4 + (h % Math.max(1, cell - w - 8));
      const py = 4 + ((h >>> 9) % (cell - 24));
      // 표지·판은 바닥에 칠한 것처럼 조금 어둡게 (적·시료와 경쟁하지 않도록)
      ctx.globalAlpha = id === 'warning' || id === 'radiation' || id === 'hazard' ? 0.45 : id === 'plate' ? 0.35 : 0.7;
      ctx.drawImage(sheets[dc.sheet], dc.col * 16, dc.row * 16, w, 16, x0 + px, py, w, 16);
      ctx.globalAlpha = 1;
    });
  }
  return { canvas, cols: n, rows: 1, cell, wu, baseRadius: 1 };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지 로딩 실패: ${url}`));
    img.src = url;
  });
}

/** 깨진 PNG 데이터 (로딩 실패 경로 검증용. 네트워크 요청·404 없이 onerror 를 낸다) */
const BROKEN_IMAGE = 'data:image/png;base64,AAAA';

export class SpriteBank {
  status: SpriteStatus;
  error: string | null = null;
  set: SpriteSet | null = null;
  /** 외부 이미지별 상태 */
  images: Record<ImageAssetId, ImageStatus> = { agent: 'loading', tiles: 'loading', doodads: 'loading' };
  imageErrors: string[] = [];
  /** 외부 이미지에서 만든 시트 (준비 전·실패 시 null) */
  agent: Grid | null = null;
  /** 병과별 대원 시트(색 치환)와 피격 흰색 변형 */
  soldiers: Record<ClassId, Grid> | null = null;
  soldiersFlash: Record<ClassId, Grid> | null = null;
  pixelGround: Grid | null = null;
  /** 자체 제작 스프라이트 굽기 시간(ms) */
  buildMs = 0;
  /** 모든 외부 이미지 처리가 끝나면 resolve (성공·실패 무관) */
  readonly imagesSettled: Promise<void>;
  private disposed = false;

  constructor(options: SpriteBuildOptions = {}) {
    const t0 = performance.now();
    try {
      if (options.fail) throw new Error('강제 실패(검증용)');
      this.set = buildSet();
      this.status = 'ready';
    } catch (e) {
      this.set = null;
      this.status = 'failed';
      this.error = e instanceof Error ? e.message : String(e);
      // 진행을 막지 않고 도형 렌더러로 폴백한다. 최소한의 오류 상태만 남긴다.
      console.warn(`[sprites] 스프라이트 준비 실패, 도형 그래픽으로 표시합니다: ${this.error}`);
    }
    this.buildMs = performance.now() - t0;
    if (options.skipImages || options.fail) {
      this.images = { agent: 'failed', tiles: 'failed', doodads: 'failed' };
      this.imagesSettled = Promise.resolve();
    } else {
      this.imagesSettled = this.loadImages(!!options.brokenImages);
    }
  }

  /** 렌더러가 새 저장소로 교체할 때 이전 비동기 로딩 결과를 버린다 */
  dispose(): void {
    this.disposed = true;
  }

  private async loadImages(broken: boolean): Promise<void> {
    const base = import.meta.env.BASE_URL;
    const ids = Object.keys(IMAGE_ASSETS) as ImageAssetId[];
    const loaded: Partial<Record<ImageAssetId, HTMLImageElement>> = {};
    await Promise.all(
      ids.map(async (id) => {
        try {
          loaded[id] = await loadImage(broken ? BROKEN_IMAGE : `${base}${IMAGE_ASSETS[id]}`);
          if (!this.disposed) this.images[id] = 'ready';
        } catch (e) {
          if (this.disposed) return;
          this.images[id] = 'failed';
          this.imageErrors.push(e instanceof Error ? e.message : String(e));
        }
      }),
    );
    if (this.disposed) return;
    try {
      if (loaded.agent) {
        this.agent = recolorAgent(loaded.agent);
        const soldiers = {} as Record<ClassId, Grid>;
        const flash = {} as Record<ClassId, Grid>;
        for (const id of Object.keys(CLASS_COLORS) as ClassId[]) {
          const c = CLASS_COLORS[id];
          const map: [string, string][] = [
            ['#ffffff', c.main],
            ['#afafaf', c.shade],
          ];
          soldiers[id] = recolorAgent(loaded.agent, map);
          flash[id] = recolorAgent(loaded.agent, map, true);
        }
        this.soldiers = soldiers;
        this.soldiersFlash = flash;
      }
      if (loaded.tiles && loaded.doodads) this.pixelGround = bakePixelGround(loaded.tiles, loaded.doodads);
    } catch (e) {
      this.imageErrors.push(e instanceof Error ? e.message : String(e));
      this.agent = null;
      this.soldiers = null;
      this.soldiersFlash = null;
      this.pixelGround = null;
    }
    if (this.imageErrors.length > 0) {
      console.warn(`[sprites] 일부 이미지를 쓰지 못해 자체 그래픽으로 표시합니다: ${this.imageErrors.join(' | ')}`);
    }
  }

  /** 스프라이트 메모리(픽셀 바이트) 추정치 */
  bytes(): number {
    const canvases: HTMLCanvasElement[] = [];
    if (this.set) {
      const s = this.set;
      const weaponGrids = Object.values(s.weapons).flatMap((t) => Object.values(t));
      for (const sk of Object.values(s.skins)) canvases.push(sk.grid.canvas, sk.flash.canvas);
      canvases.push(s.plasma.canvas, ...Object.values(s.nest).map((g) => g.canvas));
      for (const g of [...Object.values(s.aliens), ...Object.values(s.aliensFlash), ...Object.values(s.extras), ...weaponGrids, ...Object.values(s.rounds), s.ordnance.grenade, s.ordnance.rocket, ...Object.values(s.loot), s.samples, s.drone, s.round]) {
        canvases.push(g.canvas);
      }
      canvases.push(s.ground.canvas);
    }
    if (this.agent) canvases.push(this.agent.canvas);
    for (const g of [...Object.values(this.soldiers ?? {}), ...Object.values(this.soldiersFlash ?? {})]) canvases.push(g.canvas);
    if (this.pixelGround) canvases.push(this.pixelGround.canvas);
    return canvases.reduce((n, c) => n + c.width * c.height * 4, 0);
  }
}

// ---------- 다른 표시 모듈(objectiveView 등)용 추가 스프라이트 ----------
// 렌더러가 현재 쓰는 저장소를 알려 두면, 카메라 변환이 걸린 ctx 에 월드 좌표로 그릴 수 있다.

let activeBank: SpriteBank | null = null;

/** 렌더러 전용: 현재 프레임에 쓸 저장소 (스프라이트를 끄면 null) */
export function setActiveSpriteBank(bank: SpriteBank | null): void {
  activeBank = bank;
}

export interface ExtraSpriteOptions {
  /** 시뮬레이션 시간(초). 프레임 선택에 쓴다 (일시정지 중 멈춤). frame 이 있으면 무시 */
  time?: number;
  /** 프레임 번호를 직접 고른다 (열 수로 나눈 나머지) */
  frame?: number;
  /** 이 반지름(월드 단위)에 맞춰 확대·축소. 없으면 구운 크기 그대로 */
  radius?: number;
  /** 겹쳐 그릴 때의 투명도 (0~1) */
  alpha?: number;
  /** 위상 엇갈림용 시드 (예: 개체 id) */
  seed?: number;
}

/**
 * 추가 스프라이트를 월드 좌표 (x, y) 중심에 그린다. 준비되지 않았거나 스프라이트를 끈 상태면 false 를 돌려주므로
 * 호출하는 쪽은 false 일 때 기존 벡터 그림을 그리면 된다.
 * 예) if (!drawExtraSprite(ctx, 'acidShot', s.x, s.y, { time, radius: s.radius, seed: i })) { ...벡터 }
 */
export function drawExtraSprite(
  ctx: CanvasRenderingContext2D,
  id: ExtraSpriteId,
  x: number,
  y: number,
  options: ExtraSpriteOptions = {},
): boolean {
  const g = activeBank?.set?.extras[id];
  if (!g) return false;
  const spec = EXTRA_SPRITES[id];
  let frame = options.frame ?? 0;
  if (options.frame === undefined && options.time !== undefined && g.cols > 1) {
    const v = options.time * spec.cyclesPerSecond + ((options.seed ?? 0) * 0.37) % 1;
    frame = Math.floor((v - Math.floor(v)) * g.cols);
  }
  frame = ((frame % g.cols) + g.cols) % g.cols;
  const scale = options.radius !== undefined ? options.radius / g.baseRadius : 1;
  const size = g.cell * g.wu * scale;
  const smoothing = ctx.imageSmoothingEnabled;
  const alpha = ctx.globalAlpha;
  ctx.imageSmoothingEnabled = false;
  if (options.alpha !== undefined) ctx.globalAlpha = alpha * options.alpha;
  ctx.drawImage(g.canvas, frame * g.cell, 0, g.cell, g.cell, x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = smoothing;
  return true;
}

/**
 * 적 탄(잿빛 사수 플라스마 탄)을 진행 방향(angle, 라디안)으로 돌려 그린다. 스프라이트가 없으면 false.
 * 03 3.5 A4: 방향 없는 산성 탄 대신 길쭉한 플라스마 탄.
 */
export function drawEnemyShotSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  options: { time?: number; radius?: number; seed?: number } = {},
): boolean {
  const g = activeBank?.set?.plasma;
  if (!g) return false;
  const v = (options.time ?? 0) * PLASMA_SHOT_SPRITE.cyclesPerSecond + ((options.seed ?? 0) * 0.37) % 1;
  const frame = Math.floor((v - Math.floor(v)) * g.cols) % g.cols;
  const n = g.rows;
  const row = ((Math.round((angle / (Math.PI * 2)) * n) % n) + n) % n;
  const scale = options.radius !== undefined ? options.radius / g.baseRadius : 1;
  const size = g.cell * g.wu * scale;
  const smoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(g.canvas, frame * g.cell, row * g.cell, g.cell, g.cell, x - size / 2, y - size / 2, size, size);
  ctx.imageSmoothingEnabled = smoothing;
  return true;
}

/** 현재 저장소 (squadView 등 다른 표시 모듈이 읽는다). 스프라이트를 끄면 null */
export function activeSpriteBank(): SpriteBank | null {
  return activeBank;
}

/**
 * 기지 화면용 대원 초상: 병과 색 전투복(아래 보기 첫 프레임)을 3배로 키우고 무기를 오른쪽으로 든 모습.
 * 이미지가 아직 준비되지 않았으면 병과 색 실루엣으로 대신한다. DOM 캔버스를 새로 만들어 돌려준다.
 */
export function soldierPortrait(classId: ClassId, tier: WeaponTier): HTMLCanvasElement {
  // 초상 = 흉상: 대원 셀 위쪽 14px(머리·상체)를 4배로 (56px, 정수 배율). 카툰 머리가 잘 보이도록
  const crop = 14;
  const zoom = 4;
  const size = crop * zoom;
  const { canvas, ctx } = createCanvas(size, size);
  canvas.className = 'portrait';
  canvas.setAttribute('aria-hidden', 'true');
  ctx.imageSmoothingEnabled = false;
  const bank = activeBank;
  const sheet = bank?.soldiers?.[classId];
  if (sheet) {
    const off = (sheet.cell - crop) / 2;
    ctx.drawImage(sheet.canvas, off, AGENT_SHEET.rows.down * sheet.cell + 1, crop, crop, 0, 0, size, size);
  } else {
    const c = CLASS_COLORS[classId];
    ctx.fillStyle = c.shade;
    ctx.fillRect(15, 21, 18, 18);
    ctx.fillStyle = c.main;
    ctx.fillRect(18, 9, 12, 12);
    ctx.fillRect(15, 24, 18, 9);
  }
  const w = bank?.set?.weapons[CLASS_WEAPON_KIND[classId]][tier];
  if (w) {
    // 오른쪽(방향 0)을 향한 무기를 아래쪽에 겹친다
    // 오른쪽(방향 0)을 향한 무기를 가슴 아래에 2배로 겹친다 (단계 색이 보이도록)
    const s = 2;
    const d = w.cell * s;
    ctx.drawImage(w.canvas, 0, 0, w.cell, w.cell, size / 2 - d / 2 - 8, size - d / 2 - 18, d, d);
  }
  return canvas;
}

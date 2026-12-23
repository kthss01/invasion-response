// 게임 그림을 프롤로그 장면에 옮기는 도구: 외계인(같은 뼈대를 더 크게 굽는다), 비행체, 필드 대원, 지형 조각.
import type { ClassId } from '../../../squad/contract';
import type { UfoClass } from '../../../squad/contract';
import { PixelBuf } from '../../../terrain/pixelBuf';
import type { PlaceId } from '../../../terrain/places';
import type { Feature } from '../../../terrain/scene';
import { createScene } from '../../../terrain/scenes';
import type { Pose, Trim } from '../../aliens/body';
import { LOOKS, type Look } from '../../aliens/catalog';
import { Rig, rasterize } from '../../aliens/raster';
import { pose, renderMesh } from '../../air/airPixels';
import { bossMesh } from '../../air/ufoArt';
import { fieldSheet } from '../../soldier/fieldSheets';
import { FIELD_ROWS } from '../../soldier/fieldSoldierArt';
import { canvasOf, stampPixels, type Ctx, type Sheet } from './kit';

export interface AlienOptions {
  /** 0 = 화면 오른쪽, 2 = 정면(아래), 4 = 왼쪽 (45도 단위, 소수도 된다) */
  dir?: number;
  scale?: number;
  pose?: Pose;
  trim?: Trim;
  /** 그늘색을 덮는 정도 0~1 (역광) */
  shade?: number;
  shadeColor?: string;
}

/** 외계인을 (x, 발밑 y) 에 그린다. 확대는 픽셀을 키우지 않고 뼈대를 키워 다시 굽는다 */
export function alien(g: Ctx, look: keyof typeof LOOKS, x: number, footY: number, o: AlienOptions = {}): void {
  const l: Look = LOOKS[look];
  const k = o.scale ?? 1;
  const cell = Math.ceil((l.cell * k) / 2) * 2 + 4;
  const ground = Math.round(l.ground * k);
  const rig = new Rig();
  rig.at([0, 0, 0], { scale: k }, () => l.draw(rig, o.pose ?? { name: 'move', k: 0.25 }, o.trim ?? {}));
  const data = rasterize(rig, ((o.dir ?? 2) / 8) * Math.PI * 2, { cell, ground, outline: '#07070c', outlinePx: 1 });
  const c = canvasOf(cell, cell);
  stampPixels(c.g, data, cell, cell / 2, cell / 2);
  shadeOver(c.g, cell, cell, o.shadeColor ?? '#0a0714', o.shade ?? 0);
  g.drawImage(c.canvas, Math.round(x - cell / 2), Math.round(footY - cell / 2 - ground));
}

/** 이미 그린 부분에만 색을 덮는다 */
export function shadeOver(g: Ctx, w: number, h: number, color: string, k: number): void {
  if (k <= 0) return;
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = k;
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.restore();
}

/** 외계 비행체를 비스듬히 옆에서 본 모습. radius 는 아트 픽셀, tilt 는 눕힌 정도(라디안, 0 = 위에서 봄) */
export function ship(g: Ctx, cls: UfoClass, x: number, y: number, radius: number, tilt: number, shade = 0): void {
  const size = Math.ceil(radius * 3.8);
  const cell = size + (size % 2);
  const img = renderMesh(bossMesh(cls, radius * 2, 0), pose(0, tilt), cell, { outline: 1, castShadow: false });
  const c = canvasOf(cell, cell);
  stampPixels(c.g, img.data, cell, cell / 2, cell / 2);
  shadeOver(c.g, cell, cell, '#0b0a18', shade);
  g.drawImage(c.canvas, Math.round(x - cell / 2), Math.round(y - cell / 2));
}

export interface TrooperOptions {
  facing?: keyof typeof FIELD_ROWS;
  frame?: number;
  shade?: number;
  /** 쓰러진 자세로 눕힌다 */
  down?: boolean;
  /** 총을 겨눈 방향 (라디안). 없으면 총을 그리지 않는다 */
  aim?: number;
}

/** 필드 대원을 (x, 발밑 y) 에 그린다 */
export function trooper(g: Ctx, id: string, classId: ClassId, x: number, footY: number, o: TrooperOptions = {}): void {
  const sheet = fieldSheet({ id, classId, tier: 'conventional', armor: 0 });
  if (!sheet) return;
  const n = sheet.cell;
  const c = canvasOf(n, n);
  c.g.drawImage(sheet.canvas, (o.frame ?? 0) * n, FIELD_ROWS[o.down ? 'down' : (o.facing ?? 'down')] * n, n, n, 0, 0, n, n);
  shadeOver(c.g, n, n, '#070a14', o.shade ?? 0);
  g.save();
  g.translate(Math.round(x), Math.round(footY - n * 0.36));
  if (o.down) g.rotate(Math.PI / 2);
  g.drawImage(c.canvas, -n / 2, -n / 2);
  g.restore();
  if (o.aim !== undefined) {
    const gx = x + Math.cos(o.aim) * 3;
    const gy = footY - n * 0.3 + Math.sin(o.aim) * 3;
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i < 3 ? '#2a2f36' : '#4d565f';
      const X = Math.round(gx + Math.cos(o.aim) * i);
      const Y = Math.round(gy + Math.sin(o.aim) * i);
      g.fillRect(X, Y, 1, i < 8 ? 2 : 1);
    }
  }
}

/** 전장 지형의 한 조각을 무대 전체에 깐다. extra 는 장면 전용 지형물(무대 좌표가 아니라 지형 좌표) */
export function terrain(s: Sheet, place: PlaceId, seed: number, x0: number, y0: number, extra: (ox: number, oy: number) => readonly Feature[] = () => []): void {
  const SIZE = 128;
  const scene = createScene(place, seed);
  const buf = new PixelBuf(SIZE);
  const more = extra(x0, y0);
  for (let y = -s.m; y < s.h + s.m; y += SIZE) {
    for (let x = -s.m; x < s.w + s.m; x += SIZE) {
      buf.moveTo(x0 + x, y0 + y);
      scene.paint(buf);
      for (const f of more) f.draw(buf);
      const c = canvasOf(SIZE, SIZE);
      c.g.putImageData(new ImageData(new Uint8ClampedArray(buf.data), SIZE, SIZE), 0, 0);
      s.g.drawImage(c.canvas, x, y);
    }
  }
}

// 낮은 엄폐물 (결정 62). 전장에 보이는 폐차·방호벽·모래주머니·통나무·바위·건초, 부서진 선체가 적 탄을 막는다.
// 아군 탄과 양쪽의 이동은 막지 않는다. 자리는 장소와 시드만으로 정해지며(terrain/scenes.ts) 전투 난수를 쓰지 않는다.
import type { MissionOffer } from '../squad/contract';
import { placeForMission } from '../terrain/places';
import type { Scene, Solid } from '../terrain/scene';
import { createScene } from '../terrain/scenes';

/** 엄폐물이 되는 물체. 건물 외곽과 담(wall·building)은 넣지 않는다: 벽은 실내 임무에만 둔다 (결정 61) */
export const LOW_COVER: ReadonlySet<Solid['kind']> = new Set<Solid['kind']>(['vehicle', 'barrier', 'sandbag', 'log', 'rock', 'bale', 'hull']);

const TILE = 256;

interface Piece {
  x: number;
  y: number;
  cos: number;
  sin: number;
  hw: number;
  hh: number;
}

export class CoverField {
  private readonly tiles = new Map<string, readonly Piece[]>();

  constructor(readonly scene: Pick<Scene, 'obstacles'>) {}

  /** (x, y) 가 엄폐물 안인가 */
  at(x: number, y: number): boolean {
    for (const p of this.tile(Math.floor(x / TILE), Math.floor(y / TILE))) {
      const dx = x - p.x;
      const dy = y - p.y;
      if (Math.abs(dx * p.cos + dy * p.sin) <= p.hw && Math.abs(dy * p.cos - dx * p.sin) <= p.hh) return true;
    }
    return false;
  }

  /** 타일에 걸치는 엄폐물. 처음 볼 때 한 번 만든다. 만드는 순서와 상관없이 결과가 같다 */
  private tile(i: number, j: number): readonly Piece[] {
    const key = `${i},${j}`;
    let list = this.tiles.get(key);
    if (!list) {
      const x0 = i * TILE;
      const y0 = j * TILE;
      const out: Piece[] = [];
      for (const s of this.scene.obstacles(x0, y0, x0 + TILE, y0 + TILE)) {
        if (!LOW_COVER.has(s.kind)) continue;
        const r = Math.hypot(s.w, s.h) / 2;
        if (s.x + r < x0 || s.x - r > x0 + TILE || s.y + r < y0 || s.y - r > y0 + TILE) continue;
        out.push({ x: s.x, y: s.y, cos: Math.cos(s.angle), sin: Math.sin(s.angle), hw: s.w / 2, hh: s.h / 2 });
      }
      list = out;
      this.tiles.set(key, list);
    }
    return list;
  }
}

export function createCover(mission: MissionOffer, seed: number): CoverField {
  return new CoverField(createScene(placeForMission(mission, seed), seed, mission.ufoClass));
}

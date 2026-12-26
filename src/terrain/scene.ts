// 장소 하나의 배치와 그리기 틀. 배치는 칸(cell) 단위로 만들어 캐시하고, 구획을 그릴 때 겹치는 것만 꺼내 쓴다.
// 같은 시드·같은 칸이면 항상 같은 배치가 나오므로 구획을 어떤 순서로 그려도 경계가 이어진다.
import { PIXEL } from '../content/visuals';
import type { Grade, PixelBuf } from './pixelBuf';

/** 움직이는 약한 빛 (매 프레임 그린다) */
export interface Glow {
  kind: 'fire' | 'lamp' | 'plant';
  /** 아트 픽셀 좌표 */
  x: number;
  y: number;
  r: number;
  color: number;
  phase: number;
}

/** 막힌 것처럼 보이는 물체의 자리 (회전 사각형). 낮은 것은 적 탄을 막는 엄폐물이 된다 (simulation/cover.ts, 결정 62) */
export interface Solid {
  /** building 은 건물 전체 넓이, wall 은 그 외곽이나 담에서 실제로 남은 벽 토막 */
  kind: 'wall' | 'building' | 'vehicle' | 'barrier' | 'sandbag' | 'log' | 'rock' | 'bale' | 'hull';
  /** 중심 좌표, 길이(angle 방향), 폭, 기울기(라디안) */
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
}

export interface Feature {
  kind: string;
  /** 아트 픽셀 중심 좌표와 둘러싸는 반지름 */
  x: number;
  y: number;
  r: number;
  /** 그리는 순서: 0 바닥 얼룩·표식, 1 건물 바닥·큰 지형물, 2 소품, 3 빛 */
  z: number;
  draw: (b: PixelBuf) => void;
  glow?: Glow;
  /** 막힌 것처럼 보이는 부분 (아트 픽셀) */
  solids?: () => Solid[];
}

/** 공기 중에 떠다니는 것과 안개 */
export interface Ambience {
  /** 안개 색과 최대 불투명도 */
  fog: number;
  fogAlpha: number;
  /** 떠다니는 알갱이: 재, 먼지, 잎, 포자 */
  mote: number;
  moteAlpha: number;
  motes: number;
  /** 흐르는 속도 (월드 단위/초) */
  windX: number;
  windY: number;
}

/** 큰 지형물이 칸 밖으로 나갈 수 있는 최대 거리 (아트 픽셀) */
export const MAX_FEATURE_R = 280;
const CELL_CACHE = 160;

export abstract class Scene {
  private cells = new Map<string, Feature[]>();

  constructor(
    readonly seed: number,
    readonly ambience: Ambience,
    /** 빛을 얹기 전에 입히는 밤 색조 */
    readonly night: Grade | null = null,
  ) {}

  /** 바닥 재질로 구획 전체를 채운다 */
  protected abstract ground(b: PixelBuf): void;
  /** 이 사각형에 걸리는 칸 번호 목록 */
  protected abstract cellsIn(x0: number, y0: number, x1: number, y1: number): [number, number][];
  /** 칸 하나의 배치 */
  protected abstract populate(i: number, j: number): Feature[];

  cell(i: number, j: number): readonly Feature[] {
    const key = `${i},${j}`;
    let f = this.cells.get(key);
    if (!f) {
      if (this.cells.size >= CELL_CACHE) this.cells.delete(this.cells.keys().next().value!);
      f = this.populate(i, j);
      this.cells.set(key, f);
    }
    return f;
  }

  features(x0: number, y0: number, x1: number, y1: number): Feature[] {
    const m = MAX_FEATURE_R;
    const out: Feature[] = [];
    for (const [i, j] of this.cellsIn(x0 - m, y0 - m, x1 + m, y1 + m)) {
      for (const f of this.cell(i, j)) if (f.x + f.r > x0 && f.x - f.r < x1 && f.y + f.r > y0 && f.y - f.r < y1) out.push(f);
    }
    // 순서가 구획마다 같아야 경계에서 겹침이 어긋나지 않는다
    return out.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  }

  paint(b: PixelBuf): void {
    this.ground(b);
    let graded = false;
    for (const f of this.features(b.x0, b.y0, b.x0 + b.size, b.y0 + b.size)) {
      if (!graded && f.z >= 3) {
        if (this.night) b.grade(this.night);
        graded = true;
      }
      f.draw(b);
    }
    if (!graded && this.night) b.grade(this.night);
  }

  glows(x0: number, y0: number, x1: number, y1: number): Glow[] {
    const out: Glow[] = [];
    for (const f of this.features(x0, y0, x1, y1)) if (f.glow) out.push(f.glow);
    return out;
  }

  /** 사각형에 걸리는 담·건물 외곽·폐차·방호벽과 낮은 소품(모래주머니·통나무·바위·건초). 입력과 출력 모두 월드 단위다. 같은 시드면 같은 목록이 나온다 */
  obstacles(x0: number, y0: number, x1: number, y1: number): Solid[] {
    const k = PIXEL.wuPerPx;
    const out: Solid[] = [];
    for (const f of this.features(x0 / k, y0 / k, x1 / k, y1 / k)) {
      for (const s of f.solids?.() ?? []) out.push({ ...s, x: s.x * k, y: s.y * k, w: s.w * k, h: s.h * k });
    }
    return out;
  }
}

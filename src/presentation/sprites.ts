// 스프라이트 저장소: 자체 제작 벡터 실루엣(shapes.ts)을 시작 시 한 번 오프스크린 캔버스에 구워 둔다.
// 렌더러는 매 프레임 drawImage 로 셀을 복사만 한다(매 프레임 새 이미지 생성·픽셀 readback·DOM 생성 없음).
// 굽기에 실패하면 status='failed' 로 남기고, 렌더러는 같은 실루엣을 직접 그리는 도형 경로로 폴백한다.
// 게임 진행은 이 결과와 무관하게 계속된다.
import { COLORS } from '../content/content';
import {
  AGENT_SPRITE,
  ALIEN_SPRITES,
  DRONE_SPRITE,
  GROUND,
  ROUND_SPRITE,
  SAMPLE_SPRITE,
  SPRITE_RES,
  type AlienKind,
} from '../content/visuals';
import { drawAgent, drawAlien, drawDrone, drawGroundTile, drawPulseRound, drawSample } from './shapes';

export type SpriteStatus = 'ready' | 'failed';

/** 프레임이 가로로 늘어선 한 장의 캔버스. 국소 원점은 각 셀의 (originX, originY) 월드 단위 위치. */
export interface Strip {
  canvas: HTMLCanvasElement;
  frames: number;
  /** 셀 크기 (월드 단위) */
  w: number;
  h: number;
  /** 셀 안에서 국소 원점 위치 (월드 단위) */
  originX: number;
  originY: number;
  /** 구울 때 기준 반지름 (실제 반지름과의 비율로 확대·축소) */
  baseRadius: number;
}

export interface SpriteSet {
  aliens: Record<AlienKind, Strip>;
  aliensFlash: Record<AlienKind, Strip>;
  agent: Strip;
  samples: [Strip, Strip];
  drone: Strip;
  round: Strip;
  /** 바닥 타일 변형들 (가로로 나열) */
  ground: Strip;
}

export interface SpriteBuildOptions {
  /** 검증용: 굽기 실패를 강제로 일으킨다 */
  fail?: boolean;
}

type Ctx2D = CanvasRenderingContext2D;

function makeStrip(
  frames: number,
  w: number,
  h: number,
  originX: number,
  originY: number,
  baseRadius: number,
  draw: (ctx: Ctx2D, frame: number) => void,
): Strip {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * frames * SPRITE_RES);
  canvas.height = Math.ceil(h * SPRITE_RES);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('스프라이트용 2D 컨텍스트를 만들 수 없습니다');
  for (let f = 0; f < frames; f++) {
    ctx.save();
    ctx.setTransform(SPRITE_RES, 0, 0, SPRITE_RES, (f * w + originX) * SPRITE_RES, originY * SPRITE_RES);
    // 셀 경계 밖으로 그림이 번지지 않도록 자른다
    ctx.beginPath();
    ctx.rect(-originX, -originY, w, h);
    ctx.clip();
    draw(ctx, f);
    ctx.restore();
  }
  return { canvas, frames, w, h, originX, originY, baseRadius };
}

function alienStrip(kind: AlienKind, flash: boolean): Strip {
  const spec = ALIEN_SPRITES[kind];
  const half = spec.cell / 2;
  const body = flash ? '#ffffff' : COLORS[kind];
  return makeStrip(spec.frames, spec.cell, spec.cell, half, half, spec.baseRadius, (ctx, f) =>
    drawAlien(ctx, kind, spec.baseRadius, f / spec.frames, body),
  );
}

function buildSet(): SpriteSet {
  const kinds: AlienKind[] = ['chaser', 'runner', 'brute', 'boss'];
  const aliens = {} as Record<AlienKind, Strip>;
  const aliensFlash = {} as Record<AlienKind, Strip>;
  for (const k of kinds) {
    aliens[k] = alienStrip(k, false);
    aliensFlash[k] = alienStrip(k, true);
  }
  const a = AGENT_SPRITE;
  const agentR = a.baseRadius * a.scale;
  const agent = makeStrip(a.frames, a.cell, a.cell, a.cell / 2, a.cell / 2, a.baseRadius, (ctx, f) =>
    drawAgent(ctx, agentR, Math.sin((f / a.frames) * Math.PI * 2), false),
  );
  const sc = SAMPLE_SPRITE.cell;
  const samples = SAMPLE_SPRITE.sizes.map((size) =>
    makeStrip(1, sc, sc, sc / 2, sc / 2, size, (ctx) => drawSample(ctx, size)),
  ) as [Strip, Strip];
  const d = DRONE_SPRITE;
  const drone = makeStrip(2, d.cell, d.cell, d.cell / 2, d.cell / 2, d.baseRadius, (ctx, f) =>
    drawDrone(ctx, d.baseRadius, f === 1),
  );
  const r = ROUND_SPRITE;
  // 펄스 탄은 꼬리(빛줄기)가 뒤로 길다: 원점을 셀 앞쪽에 둔다
  const round = makeStrip(1, r.cellW, r.cellH, r.cellW * 0.72, r.cellH / 2, r.baseRadius, (ctx) =>
    drawPulseRound(ctx, r.baseRadius),
  );
  const g = GROUND;
  const ground = makeStrip(g.variants, g.tile, g.tile, 0, 0, 1, (ctx, f) => drawGroundTile(ctx, g.tile, f));
  return { aliens, aliensFlash, agent, samples, drone, round, ground };
}

export class SpriteBank {
  status: SpriteStatus;
  error: string | null = null;
  set: SpriteSet | null = null;
  /** 굽기에 걸린 시간(ms) — 검증·기록용 */
  buildMs = 0;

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
  }

  /** 스프라이트 메모리(픽셀 바이트) 추정치 */
  bytes(): number {
    if (!this.set) return 0;
    const s = this.set;
    const strips: Strip[] = [
      ...Object.values(s.aliens),
      ...Object.values(s.aliensFlash),
      s.agent,
      ...s.samples,
      s.drone,
      s.round,
      s.ground,
    ];
    return strips.reduce((n, st) => n + st.canvas.width * st.canvas.height * 4, 0);
  }
}

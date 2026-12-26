// 전장 표식 그림 (결정 66): 종류마다 윤곽이 달라 색을 빼도 구분된다. 미니맵(반지름 4~7)과 화살표(반지름 9~11)가 같이 쓴다.
// 원작 아이콘을 본뜨지 않은 자체 도형이다.
import type { MarkerKind } from './markers';

type Pen = CanvasRenderingContext2D;

function poly(ctx: Pen, r: number, points: readonly (readonly [number, number])[]): void {
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
  ctx.closePath();
}

function box(ctx: Pen, r: number, x: number, y: number, w: number, h: number): void {
  ctx.rect(x * r, y * r, w * r, h * r);
}

/** 종류별 윤곽. evenodd 로 채우므로 안쪽 도형은 구멍이 된다 */
const SHAPES: Record<MarkerKind, (ctx: Pen, r: number) => void> = {
  // 육각 부품: 가운데가 뚫린 너트
  debris: (ctx, r) => {
    poly(ctx, r, [[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]]);
    ctx.moveTo(r * 0.36, 0);
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  },
  // 네 모서리 조준 꺾쇠와 가운데 점
  capture: (ctx, r) => {
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      poly(ctx, r, [[sx, sy], [sx * 0.25, sy], [sx * 0.25, sy * 0.68], [sx * 0.68, sy * 0.68], [sx * 0.68, sy * 0.25], [sx, sy * 0.25]]);
    }
    ctx.moveTo(r * 0.34, 0);
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  },
  // 사람: 머리와 어깨
  civilian: (ctx, r) => {
    ctx.arc(0, -r * 0.52, r * 0.42, 0, Math.PI * 2);
    poly(ctx, r, [[-0.75, 1], [-0.6, 0.2], [-0.25, 0], [0.25, 0], [0.6, 0.2], [0.75, 1]]);
  },
  // 첨탑: 넓은 받침 위 뾰족한 기둥
  structure: (ctx, r) => {
    poly(ctx, r, [[0, -1.1], [0.42, 0.45], [0.95, 0.45], [0.95, 1], [-0.95, 1], [-0.95, 0.45], [-0.42, 0.45]]);
  },
  // 번개
  node: (ctx, r) => {
    poly(ctx, r, [[0.25, -1.1], [-0.7, 0.15], [-0.05, 0.15], [-0.3, 1.1], [0.7, -0.25], [0.05, -0.25]]);
  },
  // 고리 안의 핵
  core: (ctx, r) => {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.moveTo(r * 0.68, 0);
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.moveTo(r * 0.36, 0);
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  },
  // 화물차 옆모습
  vehicle: (ctx, r) => {
    box(ctx, r, -1.1, -0.65, 1.3, 1.05);
    poly(ctx, r, [[0.3, -0.3], [0.8, -0.3], [1.1, 0.05], [1.1, 0.4], [0.3, 0.4]]);
    for (const x of [-0.6, 0.65]) {
      ctx.moveTo((x + 0.28) * r, r * 0.68);
      ctx.arc(x * r, r * 0.68, r * 0.28, 0, Math.PI * 2);
    }
  },
  // 가위표
  block: (ctx, r) => {
    poly(ctx, r, [[-1, -0.6], [-0.6, -1], [0, -0.4], [0.6, -1], [1, -0.6], [0.4, 0], [1, 0.6], [0.6, 1], [0, 0.4], [-0.6, 1], [-1, 0.6], [-0.4, 0]]);
  },
  // 깃발
  goal: (ctx, r) => {
    box(ctx, r, -0.75, -1.05, 0.28, 2.1);
    poly(ctx, r, [[-0.4, -1.05], [0.95, -0.55], [-0.4, -0.05]]);
  },
  // 단말기: 화면과 받침
  device: (ctx, r) => {
    box(ctx, r, -1, -0.95, 2, 1.35);
    box(ctx, r, -0.66, -0.62, 1.32, 0.7);
    box(ctx, r, -0.65, 0.62, 1.3, 0.38);
  },
  // 갈라진 구멍: 들쭉날쭉한 별
  breach: (ctx, r) => {
    poly(ctx, r, [[0, -1.1], [0.3, -0.35], [1.05, -0.45], [0.5, 0.15], [0.8, 1], [0, 0.55], [-0.8, 1], [-0.5, 0.15], [-1.05, -0.45], [-0.3, -0.35]]);
  },
  // 착륙장: 둥근 판에 뚫린 H
  evac: (ctx, r) => {
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    poly(ctx, r, [[-0.55, -0.6], [-0.22, -0.6], [-0.22, -0.16], [0.22, -0.16], [0.22, -0.6], [0.55, -0.6], [0.55, 0.6], [0.22, 0.6], [0.22, 0.16], [-0.22, 0.16], [-0.22, 0.6], [-0.55, 0.6]]);
  },
  // 말풍선 안의 사람 머리: 우리 요원
  agent: (ctx, r) => {
    poly(ctx, r, [[-1, -1], [1, -1], [1, 0.55], [0.3, 0.55], [0, 1.1], [-0.3, 0.55], [-1, 0.55]]);
    ctx.moveTo(r * 0.42, -r * 0.22);
    ctx.arc(0, -r * 0.22, r * 0.42, 0, Math.PI * 2);
  },
  // 세 발 위의 접시
  beacon: (ctx, r) => {
    ctx.ellipse(0, -r * 0.5, r * 0.95, r * 0.5, 0, 0, Math.PI * 2);
    poly(ctx, r, [[-0.18, 0.05], [0.18, 0.05], [0.85, 1.05], [0.5, 1.05], [0, 0.4], [-0.5, 1.05], [-0.85, 1.05]]);
  },
  // 고리를 쓴 사람: 머리 위의 테와 어깨
  chief: (ctx, r) => {
    box(ctx, r, -0.9, -1.1, 1.8, 0.26);
    ctx.moveTo(r * 0.4, -r * 0.35);
    ctx.arc(0, -r * 0.35, r * 0.4, 0, Math.PI * 2);
    poly(ctx, r, [[-0.85, 1.05], [-0.6, 0.2], [0.6, 0.2], [0.85, 1.05]]);
  },
  // 뿔 달린 머리와 두 눈
  boss: (ctx, r) => {
    poly(ctx, r, [[-1.1, -1.1], [-0.45, -0.6], [0.45, -0.6], [1.1, -1.1], [0.95, 0.15], [0.4, 1.05], [-0.4, 1.05], [-0.95, 0.15]]);
    poly(ctx, r, [[-0.6, -0.15], [-0.15, 0.1], [-0.2, 0.35], [-0.6, 0.15]]);
    poly(ctx, r, [[0.6, -0.15], [0.15, 0.1], [0.2, 0.35], [0.6, 0.15]]);
  },
  // 아래로 향한 겹화살
  commander: (ctx, r) => {
    poly(ctx, r, [[-1, -0.9], [0, -0.25], [1, -0.9], [1, -0.3], [0, 0.35], [-1, -0.3]]);
    poly(ctx, r, [[-1, -0.05], [0, 0.6], [1, -0.05], [1, 0.45], [0, 1.1], [-1, 0.45]]);
  },
  // 십자
  downed: (ctx, r) => {
    poly(ctx, r, [[-0.36, -1], [0.36, -1], [0.36, -0.36], [1, -0.36], [1, 0.36], [0.36, 0.36], [0.36, 1], [-0.36, 1], [-0.36, 0.36], [-1, 0.36], [-1, -0.36], [-0.36, -0.36]]);
  },
  // 뚜껑 있는 통과 가운데 방울
  gel: (ctx, r) => {
    box(ctx, r, -0.7, -1.05, 1.4, 0.32);
    box(ctx, r, -0.9, -0.6, 1.8, 1.65);
    ctx.moveTo(r * 0.42, r * 0.25);
    ctx.arc(0, r * 0.25, r * 0.42, 0, Math.PI * 2);
  },
  // 작은 마름모
  loot: (ctx, r) => {
    poly(ctx, r, [[0, -1], [0.8, 0], [0, 1], [-0.8, 0]]);
  },
  // 보급 상자: 낙하산(반원과 두 줄) 아래 매달린 상자
  crate: (ctx, r) => {
    ctx.moveTo(-r * 1.05, -r * 0.3);
    ctx.arc(0, -r * 0.3, r * 1.05, Math.PI, 0);
    ctx.closePath();
    poly(ctx, r, [[-1.05, -0.3], [-0.8, -0.3], [-0.3, 0.4], [-0.55, 0.4]]);
    poly(ctx, r, [[1.05, -0.3], [0.8, -0.3], [0.3, 0.4], [0.55, 0.4]]);
    box(ctx, r, -0.55, 0.4, 1.1, 0.7);
  },
  // 폭격 요청 무전기: 한쪽에 긴 안테나가 선 몸통과 화면 구멍
  radio: (ctx, r) => {
    box(ctx, r, 0.4, -1.15, 0.3, 0.95);
    box(ctx, r, -0.8, -0.2, 1.6, 1.25);
    box(ctx, r, -0.5, 0.1, 1, 0.32);
  },
  // 보급품: 목을 묶은 자루
  supply: (ctx, r) => {
    poly(ctx, r, [[-0.45, -1.05], [0.45, -1.05], [0.22, -0.62], [0.9, 0.15], [0.9, 1], [-0.9, 1], [-0.9, 0.15], [-0.22, -0.62]]);
  },
  // 궤짝: 널 사이가 두 줄 벌어진 네모
  prop: (ctx, r) => {
    box(ctx, r, -1, -0.9, 2, 1.8);
    box(ctx, r, -0.68, -0.48, 1.36, 0.3);
    box(ctx, r, -0.68, 0.18, 1.36, 0.3);
  },
};

/** 표식 하나. dim 이면 속을 비우고 테두리만 그린다 (아직 쓸 수 없는 곳) */
export function drawMarkerIcon(ctx: CanvasRenderingContext2D, kind: MarkerKind, x: number, y: number, r: number, color: string, dim = false): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  SHAPES[kind](ctx, r);
  ctx.lineJoin = 'round';
  ctx.lineWidth = dim ? 3 : 2.5;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.stroke();
  if (dim) {
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = color;
    ctx.globalAlpha *= 0.8;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill('evenodd');
  }
  ctx.restore();
}

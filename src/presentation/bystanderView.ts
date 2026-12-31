// 전장의 일반인 그림 (결정 85) [잠정]. 상태를 읽기만 한다. 규칙은 src/simulation/bystanders.ts.
// - 구조 대상 시민과 같은 사람 그림(civilians/civilianArt.ts)을 쓴다. 달림(두 팔을 휘젓는다)·웅크림(머리를 감싼다)·
//   넘어짐(누웠다가 손을 짚고 일어난다)이 실루엣으로 구별된다. 모두 어른이다.
// - 구해야 하는 시민과 헷갈리지 않게 고리·이름표·체력 칸을 붙이지 않는다.
// - 쓰러진 사람은 누운 채 흐려지며 사라진다. 피와 상처는 그리지 않는다.
import { BYSTANDERS } from '../content/bystanders';
import type { Bystander } from '../simulation/bystanders';
import type { RunState } from '../simulation/state';
import { CIVILIAN_FRAMES, CIVILIAN_ROWS } from './civilians/civilianArt';
import { CIVILIAN_SIZE, civilianRow, drawCivilianFrame, drawCivilianShadow } from './civilians/civilianView';

/** 모드 → 시트 열 (civilianArt.ts 의 CIVILIAN_FRAMES) */
export function bystanderColumn(p: Pick<Bystander, 'mode' | 'modeTime' | 'id'>): number {
  if (p.mode === 'cower') return CIVILIAN_FRAMES.cower[Math.floor(p.modeTime * 5) % 2];
  if (p.mode === 'lost') return CIVILIAN_FRAMES.lying;
  if (p.mode === 'trip') return p.modeTime > BYSTANDERS.tripTime * 0.65 ? CIVILIAN_FRAMES.rise : CIVILIAN_FRAMES.lying;
  return CIVILIAN_FRAMES.run[Math.floor(p.modeTime * 9 + p.id) % 4];
}

/** 적보다 아래, 바닥 표시보다 위에 그린다 (renderer.ts). 켜지 않은 런에서는 아무것도 하지 않는다 */
export function drawBystanders(ctx: CanvasRenderingContext2D, state: RunState, inView: (x: number, y: number, m: number) => boolean): void {
  const people = state.bystanders?.people;
  if (!people) return;
  for (const p of people) {
    if (!inView(p.x, p.y, CIVILIAN_SIZE)) continue;
    const col = bystanderColumn(p);
    const flat = col === CIVILIAN_FRAMES.lying;
    // 넘어진 사람은 가던 쪽으로 엎어진다: 누운 그림은 머리가 왼쪽이라 오른쪽으로 가던 사람은 뒤집는다
    const side = p.dirX >= 0 ? CIVILIAN_ROWS.right : CIVILIAN_ROWS.left;
    const row = flat ? (p.dirX >= 0 ? CIVILIAN_ROWS.left : CIVILIAN_ROWS.right) : col === CIVILIAN_FRAMES.rise ? side : civilianRow(p.dirX, p.dirY);
    // 쓰러진 사람은 잠깐 뒤 흐려지며 사라진다
    const alpha = p.mode === 'lost' ? Math.max(0, Math.min(1, (BYSTANDERS.lostTime - p.modeTime) / 1.4)) : 1;
    drawCivilianShadow(ctx, p.x, p.y, flat, alpha);
    ctx.globalAlpha = alpha;
    drawCivilianFrame(ctx, p.look, col, row, p.x, p.y, { hurt: p.hurt });
  }
  ctx.globalAlpha = 1;
}

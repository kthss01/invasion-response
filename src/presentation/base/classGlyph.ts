// 병과 도안: 병과표(viewParts.ts classBadge)의 글자 앞에 붙는 단색 픽셀 그림.
// 그 병과의 물건 하나를 실루엣만으로 알아보게 그린다. 자체 도안이고 외부 그림을 쓰지 않는다.
import { CLASS_COLORS } from '../../content/visuals';
import type { ClassId } from '../../squad/contract';

/** 도안 크기 (기갑 병과표의 슈트 도안과 같다). 화면에는 두 배(18×14)로, 병과 고르기 카드에는 세 배로 보인다 */
export const GLYPH_W = 9;
export const GLYPH_H = 7;

/** '#' = 칠한 점, '.' = 빈 점 */
export const CLASS_GLYPHS: Record<ClassId, readonly string[]> = {
  // 둥근 철모: 반구와 넓은 챙, 턱끈
  rookie: ['..#####..', '.#######.', '.#######.', '#########', '.........', '..#...#..', '...###...'],
  // 방호판: 위가 반듯하고 아래가 뾰족한 판, 내다보는 틈
  assault: ['#########', '##.....##', '#########', '#########', '.#######.', '..#####..', '....#....'],
  // 소총: 긴 총열과 가늠쇠, 탄창, 아래로 처진 개머리판
  infantry: ['.........', '...##..#.', '#########', '######...', '##..##...', '#...##...', '.........'],
  // 비스듬한 로켓: 오른쪽 위를 향한 탄두, 꼬리 날개
  rocketeer: ['.......##', '.....####', '....####.', '#..###...', '#####....', '.###.....', '.####....'],
  // 탄띠: 나란한 탄 세 발과 이어 주는 띠
  heavy: ['#..#..#..', '##.##.##.', '##.##.##.', '#########', '##.##.##.', '##.##.##.', '.........'],
  // 조준경: 고리와 십자
  sniper: ['..#####..', '.#..#..#.', '#...#...#', '#########', '#...#...#', '.#..#..#.', '..#####..'],
  // 십자
  support: ['...###...', '...###...', '#########', '#########', '#########', '...###...', '...###...'],
  // 렌치: 벌어진 턱과 비스듬한 자루
  engineer: ['.....#..#', '.....#..#', '.....####', '....###..', '...###...', '.###.....', '.##......'],
};

/** 글자 배열을 한 점씩 캔버스에 굽는다. '.' 은 비우고, 나머지 글자의 색은 colorOf 가 정한다 */
export function bakeGlyph(rows: readonly string[], className: string, colorOf: (ch: string) => string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = className;
  c.setAttribute('aria-hidden', 'true');
  c.width = rows[0].length;
  c.height = rows.length;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue;
      ctx.fillStyle = colorOf(row[x]);
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return c;
}

/** 병과 도안 캔버스 (병과 강조색 한 가지) */
export function classGlyph(classId: ClassId): HTMLCanvasElement {
  const color = CLASS_COLORS[classId].accent;
  return bakeGlyph(CLASS_GLYPHS[classId], 'class-glyph', () => color);
}

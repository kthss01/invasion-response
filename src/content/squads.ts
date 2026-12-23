// 분대 배속 수치 (docs/design/16-squads-and-fatigue.md 1절) [잠정].
// 전투 중에만 오르는 "분대 레벨"(15 문서)과는 다른 기능이다.
export const SQUAD_ROSTER = {
  /** 분대 정원. 출격 인원(4~6명)보다 많을 수 있어 분대 안에서 교대한다 */
  capacity: 6,
  maxSquads: 4,
  /** 분대 이름 최대 글자 수 */
  nameMax: 12,
} as const;

/** 처음 이름: 1분대, 2분대 … */
export function defaultSquadName(serial: number): string {
  return `${serial}분대`;
}

export type SquadEmblemId = 'spark' | 'ridge' | 'ring' | 'arrow' | 'wave' | 'cross';

export interface SquadEmblemDef {
  id: SquadEmblemId;
  name: string;
  color: string;
  /** 9×9 픽셀 문양 (# = 칠함). 자체 도안 */
  art: readonly string[];
}

/** 분대 표식 [잠정]. 색과 모양을 함께 달리해 색만으로 구별하지 않게 한다 */
export const SQUAD_EMBLEMS: readonly SquadEmblemDef[] = [
  { id: 'spark', name: '불꽃', color: '#ffb547', art: ['....#....', '...##....', '..###.#..', '..#####..', '.######..', '.#######.', '.##.####.', '..#..##..', '...##....'] },
  { id: 'ridge', name: '산등성이', color: '#6cf08a', art: ['.........', '....#....', '...###...', '...###.#.', '..#######', '.#####.##', '.########', '#########', '.........'] },
  { id: 'ring', name: '고리', color: '#58b8ff', art: ['..#####..', '.##...##.', '##.....##', '#...#...#', '#..###..#', '#...#...#', '##.....##', '.##...##.', '..#####..'] },
  { id: 'arrow', name: '화살', color: '#ff6f61', art: ['....#....', '...###...', '..#####..', '.##.#.##.', '#...#...#', '....#....', '....#....', '...###...', '..#.#.#..'] },
  { id: 'wave', name: '물결', color: '#7de3e1', art: ['.........', '.##...##.', '#..#.#..#', '....#....', '.##...##.', '#..#.#..#', '....#....', '.........', '#########'] },
  { id: 'cross', name: '빗금', color: '#d5a6ff', art: ['##.....##', '###...###', '.###.###.', '..#####..', '...###...', '..#####..', '.###.###.', '###...###', '##.....##'] },
];

export function findSquadEmblem(id: unknown): SquadEmblemDef | undefined {
  return SQUAD_EMBLEMS.find((e) => e.id === id);
}

// 분대 표식 그림 (결정 90): 9×9 픽셀 문양. 색과 모양이 모두 달라 색만으로 구별하지 않는다.
import { findSquadEmblem, type SquadEmblemId } from '../../content/squads';

/** 표식 캔버스. 크기는 CSS(.sq-emblem)가 정수 배로 키운다. 옆에 분대 이름이 늘 있어 읽기 이름은 붙이지 않는다 */
export function squadEmblem(id: SquadEmblemId): HTMLCanvasElement {
  const def = findSquadEmblem(id);
  const size = def?.art.length ?? 9;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  c.className = 'sq-emblem';
  c.dataset.emblem = id;
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (!g || !def) return c;
  g.fillStyle = def.color;
  def.art.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && g.fillRect(x, y, 1, 1)));
  return c;
}

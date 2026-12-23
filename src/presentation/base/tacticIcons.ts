// 표적 우선순위(결정 39) 아이콘 (사격 방식 아이콘은 결정 81로 없앴다): 16×16 SVG 선 그림. 색은 currentColor 를 따른다.
// 자체 도안이며 원작 아이콘을 옮기지 않는다.
import type { TargetPriority } from '../../squad/contract';

const NS = 'http://www.w3.org/2000/svg';

type Shape = ['circle', number, number, number, boolean?] | ['path', string, boolean?] | ['rect', number, number, number, number, boolean?];

/** 표적 우선순위 도안 */
const TARGET_SHAPES: Readonly<Record<TargetPriority, readonly Shape[]>> = {
  // 가장 가까운 적: 나(작은 원) 바로 옆의 적
  nearest: [
    ['circle', 4, 8, 2.2],
    ['circle', 10.5, 8, 2.6, true],
    ['path', 'M6.5 8 L7.8 8'],
  ],
  // 위험한 적: 경고 삼각형
  dangerous: [['path', 'M8 2 L14.5 14 L1.5 14 Z M8 6.5 L8 10'], ['circle', 8, 12, 0.6, true]],
  // 원거리 적: 멀리 있는 적과 날아오는 탄
  ranged: [
    ['circle', 12.5, 4, 2.3, true],
    ['path', 'M2 14 L4 12 M5.5 10.5 L7.5 8.5'],
    ['circle', 9.3, 6.7, 0.9, true],
  ],
  // 단단한 적: 방패
  tough: [['path', 'M8 1.5 L14 4 L13 10 Q11 13.5 8 15 Q5 13.5 3 10 L2 4 Z']],
  // 마무리: 거의 빈 체력 막대
  finisher: [
    ['rect', 1.5, 5.5, 13, 5],
    ['rect', 2.5, 6.5, 2.5, 3, true],
  ],
  // 밀집 지역: 모인 적 셋
  cluster: [
    ['circle', 5, 10.5, 2.4, true],
    ['circle', 11, 10.5, 2.4, true],
    ['circle', 8, 5, 2.4, true],
  ],
};

function svg(shapes: readonly Shape[], label: string): SVGSVGElement {
  const root = document.createElementNS(NS, 'svg');
  root.setAttribute('viewBox', '0 0 16 16');
  root.setAttribute('width', '16');
  root.setAttribute('height', '16');
  root.setAttribute('class', 'tactic-icon');
  root.setAttribute('aria-hidden', 'true');
  root.dataset.icon = label;
  for (const sh of shapes) {
    let node: SVGElement;
    let filled: boolean;
    if (sh[0] === 'circle') {
      node = document.createElementNS(NS, 'circle');
      node.setAttribute('cx', String(sh[1]));
      node.setAttribute('cy', String(sh[2]));
      node.setAttribute('r', String(sh[3]));
      filled = sh[4] ?? false;
    } else if (sh[0] === 'rect') {
      node = document.createElementNS(NS, 'rect');
      node.setAttribute('x', String(sh[1]));
      node.setAttribute('y', String(sh[2]));
      node.setAttribute('width', String(sh[3]));
      node.setAttribute('height', String(sh[4]));
      filled = sh[5] ?? false;
    } else {
      node = document.createElementNS(NS, 'path');
      node.setAttribute('d', sh[1]);
      filled = sh[2] ?? false;
    }
    node.setAttribute('fill', filled ? 'currentColor' : 'none');
    node.setAttribute('stroke', 'currentColor');
    node.setAttribute('stroke-width', filled ? '0.6' : '1.5');
    node.setAttribute('stroke-linecap', 'round');
    node.setAttribute('stroke-linejoin', 'round');
    root.append(node);
  }
  return root;
}

export function targetIcon(p: TargetPriority): SVGSVGElement {
  return svg(TARGET_SHAPES[p], p);
}

/** 모든 도안이 있는가 (테스트용) */
export const TACTIC_ICON_KEYS = { target: Object.keys(TARGET_SHAPES) as TargetPriority[] };

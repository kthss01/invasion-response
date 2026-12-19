// 사격 방식(결정 38)·표적 우선순위(결정 39) 아이콘: 16×16 SVG 선 그림. 색은 currentColor 를 따른다.
// 자체 도안이며 원작 아이콘을 옮기지 않는다.
import type { FireMode, TargetPriority } from '../../squad/contract';

const NS = 'http://www.w3.org/2000/svg';

type Shape = ['circle', number, number, number, boolean?] | ['path', string, boolean?] | ['rect', number, number, number, number, boolean?];

/** 사격 방식 도안: 탄 모양·개수로 구분 */
const FIRE_SHAPES: Readonly<Record<FireMode, readonly Shape[]>> = {
  // 단발: 탄 하나
  single: [['circle', 8, 8, 2.2, true]],
  // 3점사: 탄 셋 나란히
  burst: [
    ['circle', 3.5, 8, 1.6, true],
    ['circle', 8, 8, 1.6, true],
    ['circle', 12.5, 8, 1.6, true],
  ],
  // 연발: 점점 작아지는 탄 줄
  auto: [
    ['circle', 2.5, 8, 1.8, true],
    ['circle', 6.5, 8, 1.5, true],
    ['circle', 10, 8, 1.2, true],
    ['circle', 13, 8, 0.9, true],
  ],
  // 산탄: 부채꼴로 퍼지는 알
  buckshot: [
    ['path', 'M2 8 L14 3 M2 8 L14 8 M2 8 L14 13'],
    ['circle', 14, 3, 1.2, true],
    ['circle', 14, 8, 1.2, true],
    ['circle', 14, 13, 1.2, true],
  ],
  // 슬러그: 굵은 탄 하나와 긴 궤적
  slug: [
    ['rect', 9, 5.5, 5, 5, true],
    ['path', 'M2 8 L9 8'],
  ],
  // 조준 사격: 조준선
  aimed: [
    ['circle', 8, 8, 5],
    ['path', 'M8 1 L8 5 M8 11 L8 15 M1 8 L5 8 M11 8 L15 8'],
  ],
  // 속사: 겹친 화살 꺾쇠
  rapid: [['path', 'M3 4 L7 8 L3 12 M8 4 L12 8 L8 12']],
  // 짧은 점사: 끊긴 짧은 선 둘
  shortBurst: [['path', 'M2 8 L6 8 M9 8 L13 8'], ['circle', 14.5, 8, 0.9, true]],
  // 지속 사격: 끊김 없는 긴 선과 열기
  sustained: [['path', 'M1 9 L15 9 M4 5 Q5 3 6 5 M8 5 Q9 3 10 5']],
};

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

export function fireModeIcon(mode: FireMode): SVGSVGElement {
  return svg(FIRE_SHAPES[mode], mode);
}

export function targetIcon(p: TargetPriority): SVGSVGElement {
  return svg(TARGET_SHAPES[p], p);
}

/** 모든 도안이 있는가 (테스트용) */
export const TACTIC_ICON_KEYS = { fire: Object.keys(FIRE_SHAPES) as FireMode[], target: Object.keys(TARGET_SHAPES) as TargetPriority[] };

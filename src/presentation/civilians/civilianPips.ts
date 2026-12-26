// 화면 위의 남은 시민 표시 [잠정]: 구조 작전의 목표 줄 아래에 시민 한 명당 사람 아이콘 하나.
// 상태는 색만이 아니라 모양으로도 구별된다: 기다림 = 윤곽만 / 따라옴 = 꽉 참 / 다침 = 아래 절반만 참 /
// 탑승 = 꽉 차고 위 화살표 / 사망 = 어둡고 X. 상태를 읽기만 하고, 바뀔 때만 DOM 을 고친다.
import type { RunState } from '../../simulation/state';

export type CivilianPip = 'waiting' | 'following' | 'hurt' | 'boarded' | 'dead';

const NAMES: Readonly<Record<CivilianPip, string>> = { waiting: '기다림', following: '따라옴', hurt: '다침', boarded: '탑승', dead: '사망' };
const ORDER: readonly CivilianPip[] = ['following', 'hurt', 'waiting', 'boarded', 'dead'];

/** 시민마다의 표시 상태 (순수 함수). 구조 작전이 아니면 null */
export function civilianPipStates(state: RunState): CivilianPip[] | null {
  const o = state.objective;
  if (o.kind !== 'rescue') return null;
  return o.civilians.map((c) => (c.state === 'following' ? (c.hp < c.maxHp ? 'hurt' : 'following') : c.state));
}

/** 읽어 주는 글: "시민 5명: 따라옴 2, 다침 1, 기다림 2" */
export function civilianPipLabel(pips: readonly CivilianPip[]): string {
  const parts = ORDER.map((k) => [k, pips.filter((p) => p === k).length] as const).filter(([, n]) => n > 0);
  return `시민 ${pips.length}명: ${parts.map(([k, n]) => `${NAMES[k]} ${n}`).join(', ')}`;
}

const HEAD = '<circle cx="7" cy="4" r="3"/>';
const BODY = '<path d="M2 17.5V12a5 4.5 0 0 1 10 0v5.5z"/>';
/** 상태별 아이콘 안쪽 (viewBox 0 0 14 19) */
const ICONS: Readonly<Record<CivilianPip, string>> = {
  waiting: `<g class="line">${HEAD}${BODY}</g>`,
  following: `<g class="fill">${HEAD}${BODY}</g>`,
  hurt: `<path class="half" d="M2 17.5V13h10v4.5z"/><g class="line">${HEAD}${BODY}</g>`,
  boarded: `<g class="fill">${HEAD}${BODY}</g><path class="mark" d="M7 16.5V10.5M4.2 13 7 10.2 9.8 13"/>`,
  dead: `<g class="fill">${HEAD}${BODY}</g><path class="mark" d="M2.5 3.5l9 13M11.5 3.5l-9 13"/>`,
};

export class CivilianPips {
  readonly node: HTMLDivElement;
  private key = '';

  constructor() {
    this.node = document.createElement('div');
    this.node.className = 'op-civilians hidden';
    this.node.setAttribute('role', 'img');
  }

  update(state: RunState): void {
    const pips = civilianPipStates(state);
    const key = pips ? pips.join(',') : '';
    if (key === this.key) return;
    this.key = key;
    this.node.classList.toggle('hidden', !pips || pips.length === 0);
    if (!pips) return;
    this.node.setAttribute('aria-label', civilianPipLabel(pips));
    this.node.innerHTML = pips.map((p) => `<svg class="op-civilian ${p}" viewBox="0 0 14 19" aria-hidden="true">${ICONS[p]}</svg>`).join('');
  }
}

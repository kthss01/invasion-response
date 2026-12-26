// 서둘러 끝내기 단추 (결정 118): 누르기 전에 값과 내고 남는 양이 보인다. 진행 상황 화면·연구실·정비소·기지 건설이 함께 쓴다.
import { MATERIAL_NAMES } from '../../content/content';
import type { ProgressRush, ProgressRushTarget } from './model';

/** 내는 것의 이름. 자금은 에너지 시료다 */
export const rushMoney = (r: Pick<ProgressRush, 'currency'>): string => (r.currency === 'alloy' ? MATERIAL_NAMES.alloy : '자금');

/** 단추에 적는 글: 값 → 남는 양, 모자라면 가진 양과 모자란 만큼 */
export function rushText(r: ProgressRush): { label: string; cost: string; after: string } {
  const money = rushMoney(r);
  return { label: '바로 끝내기', cost: `${money} ${r.cost}`, after: r.ok ? `남는 ${money} ${r.after}` : `${money} ${-r.after} 모자람` };
}

export function rushButton(r: ProgressRush, onRush: (target: ProgressRushTarget) => void): HTMLButtonElement {
  const t = rushText(r);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'rush-btn';
  b.disabled = !r.ok;
  b.dataset.rush = `${r.target.kind}:${r.target.id}`;
  for (const [cls, text] of [['rush-label', t.label], ['rush-cost', t.cost], ['rush-after', t.after]] as const) {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    b.append(s);
  }
  b.addEventListener('click', () => onRush(r.target));
  return b;
}

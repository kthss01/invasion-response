// 서둘러 끝내기 단추 (결정 118): 누르기 전에 값과 내고 남는 양이 보인다. 진행 상황 화면·연구실·정비소·기지 건설이 함께 쓴다.
import './rushButton.css';
import { withJosa } from '../../core/josa';
import { MATERIAL_NAMES } from '../../content/content';
import type { ProgressRush, ProgressRushTarget } from './model';

/** 내는 것의 이름. 자금은 에너지 시료다 */
export const rushMoney = (r: Pick<ProgressRush, 'currency'>): string => (r.currency === 'alloy' ? MATERIAL_NAMES.alloy : '자금');

/** 단추에 적는 글: 값 → 남는 양, 모자라면 가진 양과 모자란 만큼 */
export function rushText(r: ProgressRush): { label: string; cost: string; after: string } {
  const money = rushMoney(r);
  return { label: '바로 끝내기', cost: `${money} ${r.cost}`, after: r.ok ? `남는 양 ${r.after}` : `${-r.after} 모자람` };
}

/**
 * 두 줄 단추: 위에 "바로 끝내기", 아래에 값 → 내고 남는 양. 모자라면 막히고 모자란 만큼이 적힌다.
 * 색만으로 나누지 않도록 모자랄 때는 머리 표시(▶▶ → ✕)와 글이 함께 바뀐다.
 */
export function rushButton(r: ProgressRush, onRush: (target: ProgressRushTarget) => void): HTMLButtonElement {
  const t = rushText(r);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `rush-btn rush-${r.currency}${r.ok ? '' : ' is-short'}`;
  b.disabled = !r.ok;
  b.dataset.rush = `${r.target.kind}:${r.target.id}`;
  b.title = r.ok ? `${withJosa(t.cost, '을')} 내고 지금 끝낸다 — ${t.after}` : `${t.cost} 필요 — ${t.after}`;
  for (const [cls, text] of [['rush-label', t.label], ['rush-cost', t.cost], ['rush-after', t.after]] as const) {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    b.append(s);
  }
  b.addEventListener('click', () => onRush(r.target));
  return b;
}

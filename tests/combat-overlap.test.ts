// 병과·분대·지휘·기갑·감응이 서로 만날 때 (docs/reviews/2026-12-25-identity-overhaul-review.md 17번부터). 한 규칙만 볼 때는 맞지만 겹치면 어긋나던 것들이다.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { storyLaunch } from '../src/simulation/launch';
import { softenTouch } from '../src/simulation/shiftHorde';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState } from '../src/simulation/state';
import type { DeployedSoldier } from '../src/squad/contract';
import { addEnemy, soldier } from './helpers';

const man = (id: string, opts: Partial<DeployedSoldier> = {}): DeployedSoldier => soldier({ id, ...opts });
const suit = (id: string, opts: Partial<DeployedSoldier> = {}): DeployedSoldier => man(id, { classId: 'assault', rank: 1, mech: { suit: 1, picks: [] }, ...opts });

describe('막기의 겹침 (17번)', () => {
  /** 많은 적을 켠 실제 수치의 런. 맨 앞 대원이 cells 칸으로 무리에게 400번 닿았을 때 칸이 닳은 횟수와 남은 막기의 최댓값 */
  const touched = (d: DeployedSoldier, threat: number, cells: number): { hurt: number; most: number } => {
    const s = createRunState(1, BALANCE, { ...storyLaunch(CHAPTERS[1], 1, [d, man('z')], threat), survivorShift: {}, hpCells: true }, CHAPTERS[1]);
    expect(s.shift!.hordeRate).toBeGreaterThan(1);
    const e = Object.assign(addEnemy(s, 'chaser', 10, 0), { horde: true });
    const m = s.squad[0];
    let hurt = 0;
    let most = 0;
    for (let n = 0; n < 400; n++) {
      Object.assign(m, { hp: cells, state: 'active', invuln: 0 });
      m.cells!.shield = 0;
      softenTouch(s, m, e);
      damageSoldier(s, m, 10, false, false, 'melee');
      if (m.hp < cells) hurt++;
      most = Math.max(most, m.cells!.guard);
    }
    return { hurt, most };
  };
  const heavy = man('h', { classId: 'heavy', defense: 5 });

  it('피해 감소가 겹쳐도 늘 막는 대원은 없고, 남는 막기는 1을 넘지 않는다', () => {
    for (const threat of [1, 3, 6]) {
      for (const d of [heavy, suit('m'), suit('m3', { mech: { suit: 3, picks: [] } })]) {
        const by = [1, 2, 3].map((cells) => touched(d, threat, cells));
        for (const { hurt, most } of by) {
          expect(hurt).toBeGreaterThan(0);
          expect(most).toBeLessThan(1);
        }
        expect(by[0].hurt).toBeLessThan(by[2].hurt);
      }
    }
  });

  it('피해 감소가 없는 대원은 전과 같고, 피해 감소가 큰 대원일수록 덜 닳는다', () => {
    expect(touched(man('r'), 3, 1).hurt).toBe(20);
    const [r, h, m] = [man('r'), heavy, suit('m')].map((d) => touched(d, 3, 2).hurt);
    expect(r).toBe(100);
    expect(h).toBeLessThan(r);
    expect(m).toBeLessThan(h);
  });
});

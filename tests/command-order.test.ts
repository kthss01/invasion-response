// 장교의 지휘 명령과 지휘 승계 (18 문서 4절, simulation/commandOrder.ts)
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { commandBonus } from '../src/content/classes';
import { squadBarModel } from '../src/presentation/hud/squadBarModel';
import { storyLaunch } from '../src/simulation/launch';
import { activeCommand, damageSoldier } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import type { ClassId, DeployedSoldier, RankIndex, RunLaunch } from '../src/squad/contract';
import { noFire, quietBalance, soldier } from './helpers';

const man = (id: string, classId: ClassId, rank: RankIndex, opts: Partial<DeployedSoldier> = {}): DeployedSoldier => soldier({ id, classId, rank, ...opts });

/** 적이 저절로 나오지 않고 대원의 탄이 피해를 주지 않는 런. 지휘 명령을 켠다 */
function field(squad: DeployedSoldier[], opts: Partial<RunLaunch> = {}): RunState {
  return createRunState(1, quietBalance(noFire), { ...storyLaunch(CHAPTERS[0], 1, squad), commandOrders: true, ...opts }, CHAPTERS[0]);
}

function down(s: RunState, i: number): void {
  s.squad[i].invuln = 0;
  damageSoldier(s, s.squad[i], 1e6);
}

describe('계급 보너스', () => {
  it('지휘하던 분대장 자신이 쓰러지면 출혈 시간에 보너스가 붙지 않는다', () => {
    const s = field([man('l', 'assault', 7), man('b', 'heavy', 1)]);
    const bonus = commandBonus(7)!;
    down(s, 1);
    const q = s.balance.squad;
    expect(s.squad[1].bleed - s.squad[1].bleedMax).toBeCloseTo(bonus.bleedOutSec + q.bleedTime * q.bleedPerWill * bonus.will, 6);
    down(s, 0);
    expect(s.squad[0].bleed).toBe(s.squad[0].bleedMax);
  });

  it('HUD 의 지휘 글은 실제로 걸리는 값과 같다 (개량 공방 보정, 지휘 대행의 몫)', () => {
    const text = (s: RunState) => squadBarModel(s).map((m) => m.command);
    const squad = [man('l', 'assault', 7), man('b', 'heavy', 4), man('c', 'sniper', 3)];
    const plain = field(squad);
    expect(text(plain)).toEqual(['분대장 지휘: 분대 조준 +6, 의지 +10, 출혈 시간 +10초 (분대장이 활동 중일 때)', null, null]);
    const linked = field(squad, { campaignMods: { commandBonusMul: 1.5 } });
    expect(text(linked)[0]).toContain('조준 +9, 의지 +15, 출혈 시간 +15초');
    expect(activeCommand(linked)).toEqual({ aim: 9, will: 15, bleedOutSec: 15 });
    // 소위가 이어받으면 소위 값의 60% × 1.5
    Object.assign(linked.command!, { index: 1, acting: true });
    expect(text(linked)).toEqual([null, '지휘 대행: 분대 조준 +2.7, 의지 +2.7, 출혈 시간 +3.6초 (대행이 활동 중일 때)', null]);
    expect(activeCommand(linked)!.aim).toBeCloseTo(2.7, 9);
    Object.assign(linked.command!, { index: 2, acting: true });
    expect(text(linked)[2]).toBe('지휘 대행: 장교가 아니어서 계급 보너스는 없고 명령만 내린다');
    expect(activeCommand(linked)).toBeNull();
  });
});

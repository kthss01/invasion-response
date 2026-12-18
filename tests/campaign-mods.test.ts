// 캠페인 보정(RunLaunch.campaignMods)과 개량 공방 효과의 런 적용 (05 5.2, 06, 07 3절)
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { commandBonus } from '../src/content/classes';
import { CHAPTERS } from '../src/content/chapters';
import { storyLaunch } from '../src/simulation/launch';
import { activeCommand, damageSoldier } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import { step } from '../src/simulation/simulation';
import type { CampaignMods, DeployedSoldier } from '../src/squad/contract';
import { noFire, quietBalance, run, soldier } from './helpers';
import { queueCommand } from '../src/simulation/commands';

function runWith(mods: CampaignMods | undefined, squad: DeployedSoldier[] = [soldier()]): RunState {
  const launch = storyLaunch(CHAPTERS[0], 1, squad);
  if (mods) launch.campaignMods = mods;
  return createRunState(1, quietBalance(noFire), launch, CHAPTERS[0]);
}

describe('캠페인 보정 숫자 필드', () => {
  it('magazineMul·reloadMul 은 대원 탄창·장전 배율에 곱한다', () => {
    const plain = runWith(undefined).squad[0];
    const m = runWith({ magazineMul: 1.25, reloadMul: 0.8 }).squad[0];
    expect(m.magazine).toBe(Math.round(BALANCE.squadWeapons.rifle.magazine * 1.25));
    expect(m.mods.reloadMul).toBeCloseTo(plain.mods.reloadMul * 0.8);
  });

  it('commandBonusMul 은 분대장 지휘 보너스를 키운다', () => {
    const squad = [soldier({ id: 'l', rank: 7 }), soldier({ id: 'b' })];
    const base = commandBonus(7)!;
    const c = activeCommand(runWith({ commandBonusMul: 1.5 }, squad))!;
    expect(c.aim).toBeCloseTo(base.aim * 1.5);
    expect(c.bleedOutSec).toBeCloseTo(base.bleedOutSec * 1.5);
  });
});

describe('개량 공방 과제 (campaignMods.foundry, 시뮬레이션 적용분)', () => {
  it('조준경 개량: 조준경을 단 대원 조준 +5', () => {
    const scoped = [soldier({ aim: 60, items: ['scope'] })];
    const a = runWith(undefined, scoped).squad[0].aim;
    const b = runWith({ foundry: ['foundry:scope-plus'] }, scoped).squad[0].aim;
    expect(b - a).toBe(5);
  });

  it('로켓 탄두 개량: 로켓 폭발 반경 ×1.2', () => {
    const heavy = [soldier({ classId: 'heavy' })];
    expect(runWith({ foundry: ['foundry:rocket-plus'] }, heavy).squad[0].mods.rocketRadiusMul).toBeCloseTo(BALANCE.foundrySim.rocketRadiusMul);
  });

  it('플라스마 분산 코팅: 받는 원거리 피해 −15%, 근접 피해는 그대로', () => {
    const s = runWith({ foundry: ['foundry:acid-coating'] });
    const m = s.squad[0];
    damageSoldier(s, m, 100, true);
    expect(m.hp).toBe(100 - 85);
    m.hp = 100;
    m.invuln = 0;
    damageSoldier(s, m, 10);
    expect(m.hp).toBe(90);
  });

  it('기관총 냉각 총열: 가열이 절반 속도로 오른다', () => {
    // 연사 중인 상태(매 틱 발사 기록)를 두고 가열만 본다
    const heatAfter = (mods?: CampaignMods) => {
      const s = runWith(mods, [soldier({ classId: 'heavy' })]);
      const m = s.squad[0];
      m.kitTimer = 1e9;
      for (let i = 0; i < 30; i++) {
        m.firedTick = s.tick;
        step(s);
      }
      return s;
    };
    const a = heatAfter();
    const b = heatAfter({ foundry: ['foundry:heavy-barrel'] });
    expect(b.squad[0].heat).toBeCloseTo(a.squad[0].heat * BALANCE.foundrySim.mgHeatRiseMul, 2);
  });

  it('구급 키트 개량: 구급 키트가 쓰러진 대원을 HP 30%로 일으킨다', () => {
    // 구급 키트는 명령으로 쓴다 (분대 설계 12.4): a 가 쓰러진 b 에게 달려가 처치한다
    const squad = [soldier({ id: 'a', items: ['medkit'] }), soldier({ id: 'b' })];
    const plain = runWith(undefined, squad);
    damageSoldier(plain, plain.squad[1], 1e9);
    expect(plain.squad[1].stabilized).toBe(false); // 자동으로 쓰지 않는다
    queueCommand(plain, { type: 'useItem', soldier: 'a', slot: 0, target: null });
    run(plain, 3);
    expect(plain.squad[1].state).toBe('downed');
    expect(plain.squad[1].stabilized).toBe(true);
    const s = runWith({ foundry: ['foundry:medkit-plus'] }, squad);
    damageSoldier(s, s.squad[1], 1e9);
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: null });
    run(s, 3);
    expect(s.squad[1].state).toBe('active');
    expect(s.squad[1].hp).toBe(Math.round(100 * BALANCE.foundrySim.medkitReviveFrac));
  });
});

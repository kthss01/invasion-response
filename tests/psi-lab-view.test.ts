// 감응 시험 화면의 표시 데이터 (09 6절): 확률 순서, 막힌 이유, 진행 중인 시험, 능력 2택
import { describe, expect, it } from 'vitest';
import { PSI_LEVEL_XP, PSI_TEST } from '../src/content/psi';
import { beginPsiTests, newCampaign, psiChance } from '../src/meta';
import { anyChance, buildPsiLab } from '../src/presentation/base/psiLabModel';
import { ok, withFacilities } from './meta-helpers';

describe('감응 시험 화면', () => {
  it('시험 전에 실제 판정과 같은 확률을 높은 순서로 보여 준다', () => {
    const v = buildPsiLab(withFacilities(newCampaign(11), 'psi-lab'));
    expect(v.built).toBe(true);
    for (const c of v.candidates) expect(c.chance).toBe(psiChance(c.soldier));
    const list = v.candidates.map((c) => c.chance);
    expect(list).toEqual([...list].sort((a, b) => b - a));
    expect(anyChance([50, 50])).toBe(75);
    expect(anyChance([])).toBe(0);
  });

  it('시설이 없으면 대원마다 이유가 있고, 기갑병과 감응병은 목록에 없다', () => {
    const c = newCampaign(11);
    c.roster[0].enhance = { mech: { suit: 1, picks: [], weaponTier: 'conventional' } };
    c.roster[1].enhance = { psi: { gifted: true, tests: 1, level: 3, xp: PSI_LEVEL_XP[3], picks: ['psi_dread'] } };
    const v = buildPsiLab(c);
    expect(v.built).toBe(false);
    expect(v.candidates.every((x) => x.block !== null)).toBe(true);
    expect(v.candidates.map((x) => x.soldier.id)).not.toContain(c.roster[0].id);
    expect(v.gifted).toHaveLength(1);
    expect(v.gifted[0].next).toBeNull();
    expect(v.gifted[0].abilities.map((a) => a.id)).toEqual(['psi_rupture', 'psi_dread']);
    expect(v.gifted[0].choices.map((x) => [x.level, x.options.map((o) => o.id)])).toEqual([[3, ['psi_ward', 'psi_dominate']]]);
  });

  it('시험 중인 대원은 남은 날과 함께 따로 보인다', () => {
    const c = withFacilities(newCampaign(11), 'psi-lab');
    const v = buildPsiLab(ok(beginPsiTests(c, [c.roster[0].id, c.roster[1].id])).campaign);
    expect(v.running.map((r) => [r.soldier.id, r.daysLeft])).toEqual([[c.roster[0].id, PSI_TEST.days], [c.roster[1].id, PSI_TEST.days]]);
    expect(v.slotsLeft).toBe(1);
    expect(v.candidates.some((x) => x.soldier.id === c.roster[0].id)).toBe(false);
  });
});

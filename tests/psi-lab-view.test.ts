// 감응 시험 화면의 표시 데이터 (09 6절): 확률 순서, 막힌 이유, 진행 중인 시험, 능력 2택
import { describe, expect, it } from 'vitest';
import { PSI_LEVEL_XP, PSI_TEST } from '../src/content/psi';
import { beginPsiTests, newCampaign, psiChance } from '../src/meta';
import { campaignActions } from '../src/presentation/base/campaignAdapter';
import { anyChance, buildPsiLab } from '../src/presentation/base/psiLabModel';
import { enhanceView } from '../src/presentation/enhance/model';
import { ok, withFacilities } from './meta-helpers';

describe('감응 시험 화면', () => {
  it('시험 전에 실제 판정과 같은 확률을 높은 순서로 보여 준다', () => {
    const lab = withFacilities(newCampaign(11), 'psi-lab');
    lab.roster[0].enhance = { psi: { gifted: false, tests: 1, level: 0, xp: 0, picks: [] } };
    const v = buildPsiLab(lab);
    expect(v.built).toBe(true);
    for (const c of v.candidates) expect(c.chance).toBe(psiChance(lab, c.soldier));
    // 고른 대원이 시험을 시작하면 보여 준 확률이 그대로 작업에 적힌다
    const picked = v.candidates.slice(0, 3);
    expect(ok(beginPsiTests(lab, picked.map((c) => c.soldier.id))).campaign.enhanceJobs.map((j) => j.chance)).toEqual(picked.map((c) => c.chance));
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

  it('강화 창: 감응을 알기 전에는 탭이 없고, 감응 신호 분석을 시작하면 생긴다', () => {
    const c = newCampaign(11);
    expect(enhanceView(c)).toBeUndefined();
    c.research.started['analysis:psi'] = 1;
    expect(enhanceView(c)?.tabs).toEqual(['psi']);
    c.stores.gel = 3;
    expect(enhanceView(c)?.tabs).toEqual(['gene', 'psi']);
  });

  it('화면 행동이 기지 규칙으로 이어진다: 시험 시작, 능력 고르기', () => {
    const c = withFacilities(newCampaign(11), 'psi-lab');
    const [a, b] = c.roster;
    const tested = campaignActions.psiTest(c, [a.id, b.id]);
    if (!tested.ok) return expect.fail(tested.message);
    expect(tested.campaign.enhanceJobs.map((j) => j.soldierId)).toEqual([a.id, b.id]);
    a.enhance = { psi: { gifted: true, tests: 1, level: 2, xp: PSI_LEVEL_XP[2], picks: [] } };
    expect(enhanceView(c)?.psi?.gifted[0].choices).toHaveLength(1);
    const chosen = campaignActions.psiChoose(c, a.id, 'psi_courage');
    if (!chosen.ok) return expect.fail(chosen.message);
    expect(enhanceView(chosen.campaign)?.psi?.gifted[0].choices).toHaveLength(0);
  });
});

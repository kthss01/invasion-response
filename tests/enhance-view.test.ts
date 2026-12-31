// 대원 강화 창 (강화 병사 09): 표시 모델이 메타 판정과 같은지, 전후 수치가 작전 수치와 같은지, 아이콘이 빠지지 않았는지.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { GENE_SLOTS, GENES } from '../src/content/genes';
import { advanceEnhanceDay, beginGene, geneBlock, newCampaign, type CampaignState } from '../src/meta';
import { campaignActions, campaignToBaseVm } from '../src/presentation/base/campaignAdapter';
import { enhanceView, geneChanges } from '../src/presentation/enhance/model';
import { knownIcon } from '../src/presentation/hud/abilityIcons';
import { createRunState } from '../src/simulation/state';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { geneConfig } from '../src/sandbox/augments';
import { defaultSoldier, normalizeSoldier } from '../src/sandbox/config';
import { toDeployedSoldier } from '../src/sandbox/launch';
import { ok, rich, withFacilities } from './meta-helpers';

function lab(): CampaignState {
  const c = withFacilities(rich(newCampaign(11)), 'gene-lab');
  c.stores.gel = 60;
  c.research.done.push(...GENES.map((g) => g.autopsy));
  return c;
}
const option = (c: CampaignState, i: number, id: string) => enhanceView(c)!.soldiers[c.roster[i].id].genes.flatMap((g) => g.options).find((o) => o.id === id)!;

describe('강화 창 표시 모델', () => {
  it('겔을 얻기 전에는 없고, 겔을 얻으면 할 일을 알려 준다', () => {
    const c = newCampaign(11);
    expect(enhanceView(c)).toBeUndefined();
    expect(campaignToBaseVm(c).enhance).toBeUndefined();
    c.stores.gel = 1;
    expect(enhanceView(c)!.geneSteps.length).toBe(3);
    expect(enhanceView(lab())!.geneSteps).toEqual([]);
  });

  it('부위 다섯에 둘씩 있고, 상태가 메타 판정과 같다', () => {
    const c = lab();
    c.research.done = c.research.done.filter((r) => r !== 'autopsy:brute');
    const v = enhanceView(c)!.soldiers[c.roster[0].id];
    expect(v.genes.map((g) => g.slot)).toEqual(GENE_SLOTS);
    for (const g of v.genes) {
      expect(g.options.length).toBe(2);
      for (const o of g.options) {
        const block = geneBlock(c, c.roster[0], o.id);
        expect(o.state, o.id).toBe(block === null ? 'open' : 'locked');
      }
    }
    expect(option(c, 0, 'second_heart').reason).toContain('먼저 할 연구');
  });

  it('재료가 모자라면 얼마나 모자란지 적고, 시설이 없으면 고를 수 없다', () => {
    const c = lab();
    c.stores.gel = 4;
    expect(option(c, 0, 'mind_wall')).toMatchObject({ state: 'blocked', reason: '모자란 재료: 공생 겔 6' });
    const none = rich(newCampaign(11));
    none.stores.gel = 60;
    none.research.done.push('autopsy:linker');
    expect(option(none, 0, 'mind_wall').state).toBe('blocked');
  });

  it('시술 중에는 남은 날과 돌려받을 재료를 보이고, 끝나면 지금 가진 강화가 된다', () => {
    const c = lab();
    const id = c.roster[0].id;
    const r = campaignActions.gene(c, id, 'mind_wall');
    if (!r.ok) throw new Error(r.message);
    const v = enhanceView(r.campaign)!.soldiers[id];
    expect(v.job).toMatchObject({ kind: 'gene', days: 2, daysLeft: 2, paused: false });
    expect(v.job!.refund).toContain('공생 겔 5');
    expect(option(r.campaign, 0, 'mind_wall').state).toBe('working');
    expect(option(r.campaign, 0, 'tracking_eye').state).toBe('blocked');
    const back = campaignActions.cancelEnhance(r.campaign, id);
    expect(back.ok && back.campaign.stores.gel).toBe(55);
    const done = r.campaign;
    for (let i = 0; i < 2; i++) advanceEnhanceDay(done);
    expect(option(done, 0, 'mind_wall').state).toBe('current');
    // 같은 부위의 다른 것으로 바꾸면 지금 것이 사라진다고 알린다
    expect(option(done, 0, 'mind_recoil').changes.at(-1)).toEqual({ label: '신경 방벽', from: '있음', to: '사라진다' });
    expect(ok(beginGene(done, id, 'mind_recoil')).job.gene?.id).toBe('mind_recoil');
  });

  it('전후 수치가 작전에 들어간 수치와 같다', () => {
    const c = lab();
    const d = defaultSquad(1)[0];
    const s = { ...c.roster[0], will: d.will, aim: d.aim, mobility: d.mobility };
    const run = (genes?: Record<string, string>) => createRunState(1, BALANCE, storyLaunch(CHAPTERS[0], 1, [{ ...d, ...(genes ? { genes } : {}) }], 1)).squad[0];
    expect(geneChanges(s, 'mind_wall')[0].to).toBe(String(run({ brain: 'mind_wall' }).will));
    expect(geneChanges(s, 'mind_recoil').at(-1)!.to).toBe(String(run({ brain: 'mind_recoil' }).aim));
    expect(run().will).toBe(d.will);
  });

  it('부위와 유전자마다 바뀌는 것과 그림이 있다', () => {
    const c = lab();
    for (const slot of GENE_SLOTS) expect(knownIcon(`gene-${slot}`), slot).toBe(true);
    for (const g of GENES) {
      expect(knownIcon(`gene-${g.id}`), g.id).toBe(true);
      expect(geneChanges(c.roster[0], g.id).length, g.id).toBeGreaterThan(0);
    }
  });

  it('해부 연구 화면은 강화를 안 뒤에만 여는 유전자를 알린다', () => {
    const c = newCampaign(11);
    c.stores['specimen:brute'] = 1;
    const texts = (x: CampaignState) => campaignToBaseVm(x).research.find((r) => r.id === 'autopsy:brute')?.unlockItems?.map((u) => u.text) ?? [];
    expect(texts(c).some((t) => t.includes('유전자'))).toBe(false);
    c.stores.gel = 1;
    expect(texts(c)).toContain('유전자 강화: 예비 심장');
  });
});

describe('테스트 모드의 유전자', () => {
  it('부위 줄에서 고른 유전자가 출격 대원에 들어가고, 없으면 필드가 없다', () => {
    const base = defaultSoldier('assault', 3);
    expect('genes' in toDeployedSoldier(normalizeSoldier(base), 0)).toBe(false);
    for (const g of GENES) {
      const s = normalizeSoldier({ ...base, augments: geneConfig(g.id) });
      expect(toDeployedSoldier(s, 0).genes, g.id).toEqual({ [g.slot]: g.id });
    }
  });

  it('기갑병이면 유전자를 넘기지 않는다', () => {
    const s = normalizeSoldier({ ...defaultSoldier('heavy', 3), augments: { ...geneConfig('second_heart'), mech: { tier: 1, picks: [] } } });
    const d = toDeployedSoldier(s, 0);
    expect(d.mech).toBeDefined();
    expect(d.genes).toBeUndefined();
  });
});

describe('강화 창의 탭', () => {
  it('기갑 연구를 마치면 기갑 탭이 더해지고, 유전자만 알면 유전자뿐이다', () => {
    const c = lab();
    expect(campaignToBaseVm(c).enhance!.tabs).toEqual(['gene']);
    c.research.done.push('analysis:mech-frame');
    expect(campaignToBaseVm(c).enhance!.tabs).toEqual(['gene', 'mech']);
  });
});

// 강화 병사 공통 기반 (09): 강화 상태 저장, 작업 진행, 옛 저장 변환
import { describe, expect, it } from 'vitest';
import { GENES, GENE_SLOTS, genesOf } from '../src/content/genes';
import { findResearch } from '../src/content/research';
import { beginEnhance, cancelEnhance, chooseMission, dismissSoldier, newCampaign, parseSave, passDays, pendingAbilityRanks, serializeSave, toDeployed } from '../src/meta';
import type { CampaignState } from '../src/meta';
import { err, ok, withFacilities } from './meta-helpers';

const NOW = '2026-12-24T00:00:00.000Z';

/** 유전자 연구실을 놓고 재료를 채운 캠페인 */
function labCampaign(): CampaignState {
  const c = withFacilities(newCampaign(11), 'gene-lab');
  c.materials.sample = 200;
  c.stores.gel = 40;
  return c;
}

const gene = { kind: 'gene' as const, days: 2, gene: { slot: 'legs' as const, id: 'spring_legs' } };
const load = (c: CampaignState): CampaignState => {
  const r = parseSave(serializeSave(c, NOW));
  if (r.status !== 'success') throw new Error(r.status);
  return r.campaign;
};

describe('유전자 데이터', () => {
  it('부위마다 두 가지이고, 조건 해부가 모두 있다', () => {
    for (const slot of GENE_SLOTS) expect(genesOf(slot)).toHaveLength(2);
    for (const g of GENES) expect(findResearch(g.autopsy), g.id).toBeDefined();
  });
});

describe('강화 작업', () => {
  it('재료를 내고, 하는 동안 출격·해고할 수 없고, 날이 지나면 유전자가 붙는다', () => {
    const c = labCampaign();
    const id = c.roster[0].id;
    let r = ok(beginEnhance(c, id, gene, { gel: 10, sample: 25 })).campaign;
    expect(r.stores.gel).toBe(30);
    expect(r.materials.sample).toBe(175);
    expect(err(beginEnhance(r, id, gene, {}))).toBe('soldier_enhancing');
    expect(err(dismissSoldier(r, id))).toBe('soldier_enhancing');
    expect(err(chooseMission(r, r.missions[0].id, [id]))).toBe('soldier_unavailable');
    r = ok(passDays(r, 1)).campaign;
    expect(r.roster[0].status).toBe('enhancing');
    const done = ok(passDays(r, 1));
    expect(done.enhanceCompleted.map((j) => j.soldierId)).toEqual([id]);
    expect(done.campaign.roster[0]).toMatchObject({ status: 'ready', enhance: { genes: { legs: 'spring_legs' } } });
    expect(toDeployed(done.campaign.roster[0]).genes).toEqual({ legs: 'spring_legs' });
  });

  it('취소하면 재료 절반을 돌려받는다. 시설이 없으면 시작할 수 없다', () => {
    const c = labCampaign();
    const id = c.roster[0].id;
    const r = ok(cancelEnhance(ok(beginEnhance(c, id, gene, { gel: 10, sample: 25 })).campaign, id));
    expect(r.refunded).toEqual({ gel: 5, sample: 12 });
    expect(r.campaign.roster[0].status).toBe('ready');
    expect(err(beginEnhance(newCampaign(11), id, gene, {}))).toBe('no_facility');
  });

  it('기갑병은 병과 능력을 쓰지 않고, 유전자 강화를 받을 수 없다', () => {
    const c = labCampaign();
    Object.assign(c.roster[0], { classId: 'assault', rank: 3, abilities: ['assault_close_quarters'], enhance: { mech: { suit: 1, picks: ['x'], weaponTier: 'laser' } } });
    expect(pendingAbilityRanks(c.roster[0])).toEqual([]);
    expect(toDeployed(c.roster[0])).toMatchObject({ abilities: [], mech: { suit: 1, picks: ['x'] }, loadout: { weaponTier: 'laser' } });
    expect(err(beginEnhance(c, c.roster[0].id, gene, {}))).toBe('mech_exclusive');
  });
});

describe('저장 형식 16', () => {
  it('강화 상태와 진행 중 작업이 저장을 거쳐도 그대로다', () => {
    const c = labCampaign();
    c.roster[1].enhance = { genes: { eyes: 'far_eye' }, psi: { gifted: true, tests: 1, level: 2, xp: 40, picks: ['a'] } };
    c.roster[2].enhance = { mech: { suit: 0, picks: ['a', 'b'], weaponTier: 'pulse' } };
    const busy = ok(beginEnhance(c, c.roster[0].id, gene, { gel: 10 })).campaign;
    const back = load(busy);
    expect(back.roster.map((s) => s.enhance)).toEqual(busy.roster.map((s) => s.enhance));
    expect(back.enhanceJobs).toEqual(busy.enhanceJobs);
    expect(back.roster[0].status).toBe('enhancing');
  });

  it('형식 15 저장은 강화 없는 상태로 열린다', () => {
    const c = newCampaign(3);
    const old = JSON.parse(serializeSave(c, NOW)) as { schemaVersion: number; campaign: Record<string, unknown> };
    old.schemaVersion = 15;
    delete old.campaign.enhanceJobs;
    const r = parseSave(JSON.stringify(old));
    expect(r).toMatchObject({ status: 'success', migratedFrom: 15, repaired: [] });
    if (r.status === 'success') expect(r.campaign).toEqual(c);
  });

  it('모르는 유전자는 격리하고, 작업 없이 강화 중인 대원은 돌려보낸다', () => {
    const c = newCampaign(3);
    c.roster[0].enhance = { genes: { brain: 'gone', legs: 'spring_legs' } };
    c.roster[1].status = 'enhancing';
    const back = load(c);
    expect(back.roster[0].enhance).toEqual({ genes: { legs: 'spring_legs' } });
    expect(back.quarantine['gene:gone']).toBe(1);
    expect(back.roster[1].status).toBe('ready');
  });
});

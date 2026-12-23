// 감응 시험실과 성장 (강화 병사 09 6절): 여러 명 시험, 확률 미리 보기, 쓴 만큼 성장, 2택, 마지막 작전의 균열
import { describe, expect, it } from 'vitest';
import { grantFinalPsi, PSI_FINAL, PSI_LEVEL_XP, PSI_TEST } from '../src/content/psi';
import { applyMissionReport, beginEnhance, beginPsiTests, chooseMission, choosePsiAbility, newCampaign, nextPsiXp, parseSave, passDays, pendingPsiLevels, psiBlock, psiChance, psiSlotsLeft, serializeSave, toDeployed } from '../src/meta';
import type { CampaignState } from '../src/meta';
import type { PsiRecord, SoldierRecord } from '../src/squad/contract';
import { err, ok, withFacilities } from './meta-helpers';

const lab = (seed = 11): CampaignState => withFacilities(newCampaign(seed), 'psi-lab');
const gifted = (over: Partial<PsiRecord> = {}): PsiRecord => ({ gifted: true, tests: 1, level: 1, xp: 0, picks: [], ...over });
const withWill = (s: SoldierRecord, will: number, psi?: PsiRecord): SoldierRecord => ({ ...s, will, ...(psi ? { enhance: { psi } } : {}) });

describe('감응 시험', () => {
  it('확률은 의지를 따라 오르고 범위 안이며, 떨어질 때마다 조금 오른다', () => {
    const s = lab().roster[0];
    expect(psiChance(withWill(s, 0))).toBe(PSI_TEST.min);
    expect(psiChance(withWill(s, 100))).toBe(PSI_TEST.max);
    expect(psiChance(withWill(s, 60))).toBeGreaterThan(psiChance(withWill(s, 45)));
    expect(psiChance(withWill(s, 50, gifted({ gifted: false, level: 0, tests: 2 })))).toBe(psiChance(withWill(s, 50)) + 2 * PSI_TEST.retry);
  });

  it('세 명까지 함께 시험하고, 재료 없이 10일이 걸린다. 그동안 출격할 수 없다', () => {
    const c = lab();
    const ids = c.roster.slice(0, 4).map((s) => s.id);
    expect(err(beginPsiTests(c, ids))).toBe('psi_slots_full');
    const r = ok(beginPsiTests(c, ids.slice(0, 3))).campaign;
    expect(r.materials).toEqual(c.materials);
    expect(psiSlotsLeft(r)).toBe(0);
    expect(psiBlock(r, r.roster[3])).toBe('psi_slots_full');
    expect(err(chooseMission(r, r.missions[0].id, [ids[0]]))).toBe('soldier_unavailable');
    let d = r;
    for (let i = 0; i < PSI_TEST.days - 1; i++) d = ok(passDays(d, 1)).campaign;
    expect(d.enhanceJobs).toHaveLength(3);
    d = ok(passDays(d, 1)).campaign;
    expect(d.enhanceJobs).toHaveLength(0);
    for (const s of d.roster.slice(0, 3)) {
      expect(s.status).toBe('ready');
      expect(s.enhance!.psi!.tests).toBe(1);
      expect(s.enhance!.psi!.level).toBe(s.enhance!.psi!.gifted ? 1 : 0);
      expect({ will: s.will, aim: s.aim, maxHp: s.maxHp }).toEqual({ will: c.roster.find((x) => x.id === s.id)!.will, aim: c.roster.find((x) => x.id === s.id)!.aim, maxHp: c.roster.find((x) => x.id === s.id)!.maxHp });
    }
  });

  it('보여 준 확률과 실제 비율이 맞는다', () => {
    let n = 0;
    const runs = 400;
    for (let i = 0; i < runs; i++) {
      const c = lab(100 + i);
      c.roster[0].will = 65; // 40%
      c.roster[0].status = 'enhancing';
      c.enhanceJobs = [{ soldierId: c.roster[0].id, kind: 'psi', days: 10, daysLeft: 1, paid: {} }];
      if (ok(passDays(c, 1)).campaign.roster[0].enhance!.psi!.gifted) n++;
    }
    expect(n / runs).toBeGreaterThan(0.32);
    expect(n / runs).toBeLessThan(0.48);
  });

  it('기갑병과 이미 감응병인 대원은 시험할 수 없고, 시설이 있어야 한다. 한 명이라도 안 되면 아무도 시작하지 않는다', () => {
    const c = lab();
    c.roster[0].enhance = { mech: { suit: 1, picks: [], weaponTier: 'conventional' } };
    c.roster[1].enhance = { psi: gifted() };
    const [a, b, d] = c.roster.map((s) => s.id);
    expect(err(beginPsiTests(c, [d, a]))).toBe('mech_exclusive');
    expect(err(beginPsiTests(c, [b]))).toBe('psi_gifted');
    expect(c.enhanceJobs).toHaveLength(0);
    expect(err(beginPsiTests(newCampaign(11), [d]))).toBe('no_facility');
  });
});

describe('감응 성장', () => {
  it('작전에서 쓴 만큼 오르고 병과 경험치는 따로다. 단계가 오르면 2택을 고른다', () => {
    const c = lab();
    const id = c.roster[0].id;
    c.roster[0].enhance = { psi: gifted({ xp: PSI_LEVEL_XP[2] - 3 }) };
    const go = ok(chooseMission(c, c.missions[0].id, [id]));
    expect(go.launch.squad[0].psi).toEqual({ level: 1, picks: [] });
    const report = { missionId: c.missions[0].id, outcome: 'aborted' as const, soldiers: [{ id, outcome: 'ok' as const, kills: 0, damageTaken: 0, downedCount: 0, shotsFired: 0, shotsHit: 0, psiUses: 5 }], materialsGained: {}, timeSec: 60 };
    const plain = ok(applyMissionReport(go.campaign, { ...report, soldiers: [{ ...report.soldiers[0], psiUses: 0 }] }));
    const r = ok(applyMissionReport(go.campaign, report));
    const s = r.campaign.roster.find((x) => x.id === id)!;
    expect(s.enhance!.psi).toMatchObject({ level: 2, xp: PSI_LEVEL_XP[2] + 2 });
    expect(r.debrief.psiLevelUps).toEqual([id]);
    expect(s.xp).toBe(plain.campaign.roster.find((x) => x.id === id)!.xp);
    expect(nextPsiXp(s)).toBe(PSI_LEVEL_XP[3]);
    expect(pendingPsiLevels(s)).toEqual([2]);
    expect(err(choosePsiAbility(r.campaign, id, 'psi_ward'))).toBe('invalid_psi_choice');
    expect(err(choosePsiAbility(r.campaign, id, 'psi_rift'))).toBe('invalid_psi_choice');
    const picked = ok(choosePsiAbility(r.campaign, id, 'psi_dread')).campaign;
    expect(pendingPsiLevels(picked.roster.find((x) => x.id === id)!)).toEqual([]);
    expect(err(choosePsiAbility(picked, id, 'psi_courage'))).toBe('invalid_psi_choice');
    const back = parseSave(serializeSave(picked, '2026-12-24T00:00:00.000Z'));
    expect(back.status === 'success' && back.campaign.roster.find((x) => x.id === id)!.enhance).toEqual(picked.roster.find((x) => x.id === id)!.enhance);
  });

  it('기갑병으로 개조하면 감응이 사라진다', () => {
    const c = withFacilities(lab(), 'mech-lab');
    c.roster[0].enhance = { psi: gifted({ level: 3 }) };
    const r = ok(beginEnhance(c, c.roster[0].id, { kind: 'mech', days: 1, mech: { suit: 1 } }, {})).campaign;
    const s = ok(passDays(r, 1)).campaign.roster[0];
    expect(s.enhance!.psi).toBeUndefined();
    expect(toDeployed(s).psi).toBeUndefined();
  });
});

describe('마지막 작전의 균열', () => {
  const squad = () => {
    const c = lab();
    c.roster[1].enhance = { psi: gifted({ level: 2, picks: ['psi_dread'] }) };
    c.roster[2].enhance = { psi: gifted({ level: 3, picks: ['psi_dread', 'psi_ward'] }) };
    return c.roster.slice(0, 4).map(toDeployed);
  };

  it('가장 뛰어난 감응병 한 명만 얻고, 다른 작전에서는 아무도 얻지 못한다', () => {
    const s = squad();
    expect(grantFinalPsi(s, PSI_FINAL.chapterId).map((x) => x.psi?.picks.includes('psi_rift') ?? false)).toEqual([false, false, true, false]);
    expect(grantFinalPsi(s, 'ch6-nest')).toBe(s);
    expect(grantFinalPsi(s, undefined)).toBe(s);
  });

  it('감응병이 없으면 분대가 그대로다 (출격 조건도 없다)', () => {
    const s = newCampaign(11).roster.slice(0, 4).map(toDeployed);
    expect(grantFinalPsi(s, PSI_FINAL.chapterId)).toBe(s);
  });
});

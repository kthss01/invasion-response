// 개량 공방 (06 6.2, 과제 목록 05 5.2): 조건, 비용, 기간, 진행, 효과(campaignMods), 취소, 저장
import { describe, expect, it } from 'vitest';
import { FOUNDRY_PROJECTS, findFoundryProject } from '../src/content/foundry';
import { findResearch } from '../src/content/research';
import {
  cancelFoundry,
  chooseMission,
  foundryDays,
  foundryMods,
  listFoundry,
  newCampaign,
  parseSave,
  passDays,
  serializeSave,
  startFoundry,
  totalEngineers,
} from '../src/meta';
import type { CampaignState } from '../src/meta';
import { err, ok, rich, withFacilities } from './meta-helpers';

/** 개량 공방 + 기술자 13명(스토리 2) + 파편 분석 완료 */
function ready(seed = 1): CampaignState {
  const c = withFacilities(rich(newCampaign(seed), 500), 'foundry');
  c.storyProgress = 2;
  c.research.done.push('analysis:fragments');
  c.stores.fragment = 100;
  return c;
}

function launchMods(c: CampaignState) {
  const g = c.missions.find((m) => !m.story)!;
  return ok(chooseMission(c, g.id, c.roster.slice(0, 2).map((s) => s.id))).launch.campaignMods;
}

describe('개량 공방 과제 데이터 (05 5.2)', () => {
  it('16개 과제 모두 선행 연구가 해금 키를 연다', () => {
    expect(FOUNDRY_PROJECTS).toHaveLength(16);
    for (const p of FOUNDRY_PROJECTS) {
      expect(p.id.startsWith('foundry:')).toBe(true);
      expect(findResearch(p.prereq)?.unlocks, p.id).toContain(p.id);
      expect(p.minEngineers).toBeGreaterThan(0);
      expect(p.baseDays).toBeGreaterThan(0);
    }
    expect(new Set(FOUNDRY_PROJECTS.map((p) => p.id)).size).toBe(16);
  });
});

describe('개량 공방 규칙 (06 6.2)', () => {
  it('조건: 연구 해금, 개량 공방, 최소 기술자, 자금(시료)·재료', () => {
    const base = rich(newCampaign(1), 500);
    expect(err(startFoundry(base, 'foundry:salvage'))).toBe('locked');
    base.research.done.push('analysis:fragments');
    expect(err(startFoundry(base, 'foundry:salvage'))).toBe('no_facility');
    const withShop = withFacilities(base, 'foundry');
    expect(totalEngineers(withShop)).toBe(5);
    expect(err(startFoundry(withShop, 'foundry:salvage'))).toBe('not_enough_engineers'); // 최소 8
    const poor = ready();
    poor.materials.alloy = 0;
    expect(err(startFoundry(poor, 'foundry:salvage'))).toBe('not_enough_materials');
    expect(listFoundry(poor).find((v) => v.def.id === 'foundry:salvage')).toMatchObject({
      status: 'blocked',
      shortages: [{ kind: 'material', key: 'alloy', need: 15, have: 0 }],
    });
    expect(err(startFoundry(ready(), 'nope'))).toBe('unknown_item');
  });

  it('시작하면 자금(기본 일수 × 20)과 재료를 내고, 기간은 기술자 보정으로 시작 순간 고정한다', () => {
    const c = ready();
    const def = findFoundryProject('foundry:salvage')!;
    expect(foundryDays(c, def)).toBe(3); // 3 × (1 − 0.02 × 5) = 2.7 → 올림 3
    expect(foundryDays(c, def, 40)).toBe(2); // 기술자 보정 하한 50%, 올림
    const r = ok(startFoundry(c, 'foundry:salvage'));
    expect(r.days).toBe(3);
    expect(r.campaign.materials.sample).toBe(500 - 60);
    expect(r.campaign.materials.alloy).toBe(500 - 15);
    expect(r.campaign.foundry.active).toEqual([{ id: 'foundry:salvage', days: 3, daysLeft: 3, paid: { funds: 60, items: { alloy: 15 } } }]);
    expect(err(startFoundry(r.campaign, 'foundry:salvage'))).toBe('already_queued');
    // 동시 진행 제한 없음
    expect(startFoundry(r.campaign, 'foundry:scope-plus').ok).toBe(true);
  });

  it('하루 단위로 진행해 끝나면 효과가 켜지고, 런 입력(campaignMods)에 실린다', () => {
    let c = ready();
    expect(launchMods(c)).toBeUndefined();
    c = ok(startFoundry(c, 'foundry:salvage')).campaign;
    c = ok(passDays(c, 2)).campaign;
    expect(c.foundry.active[0].daysLeft).toBe(1);
    const r = ok(passDays(c, 1));
    expect(r.foundryCompleted).toEqual(['foundry:salvage']);
    expect(r.campaign.foundry.done).toEqual(['foundry:salvage']);
    expect(launchMods(r.campaign)).toEqual({ salvage: true, foundry: ['foundry:salvage'] });
    expect(err(startFoundry(r.campaign, 'foundry:salvage'))).toBe('foundry_done');
  });

  it('급탄 장치·대용량 탄창·응급 지혈·지휘 체계 효과는 숫자로 모으고, 출혈 시간은 훈련 과제와 더한다', () => {
    const c = ready();
    c.foundry.done.push('foundry:mag-feed', 'foundry:extended-mag', 'foundry:bleed-out', 'foundry:command-link', 'foundry:rocket-plus');
    c.training.push('training_bleed_control');
    expect(foundryMods(c)).toEqual({
      foundry: ['foundry:mag-feed', 'foundry:extended-mag', 'foundry:bleed-out', 'foundry:rocket-plus', 'foundry:command-link'],
      reloadMul: 0.8,
      magazineMul: 1.25,
      commandBonusMul: 1.5,
      bleedOutBonusSec: 10,
    });
    expect(launchMods(c)?.bleedOutBonusSec).toBe(20);
  });

  it('개량 공방이 없으면 진행이 멈추고 효과도 꺼진다', () => {
    let c = ready();
    c = ok(startFoundry(c, 'foundry:salvage')).campaign;
    c.foundry.done.push('foundry:mag-feed');
    c.base.cells.forEach((cell) => {
      if (cell.facility === 'foundry') delete cell.facility;
    });
    c = ok(passDays(c, 10)).campaign;
    expect(c.foundry.active[0].daysLeft).toBe(3);
    expect(foundryMods(c)).toEqual({});
    expect(listFoundry(c).find((v) => v.def.id === 'foundry:salvage')).toMatchObject({ status: 'active', paused: true });
    expect(listFoundry(c).find((v) => v.def.id === 'foundry:mag-feed')).toMatchObject({ status: 'done', effectOn: false });
  });

  it('취소하면 진행은 사라지고 자금·재료 50%(내림)를 돌려받는다', () => {
    const started = ok(startFoundry(ready(), 'foundry:salvage')).campaign;
    const r = ok(cancelFoundry(started, 'foundry:salvage'));
    expect(r.refunded).toEqual({ sample: 30, alloy: 7 });
    expect(r.campaign.foundry.active).toEqual([]);
    expect(r.campaign.materials.sample).toBe(500 - 60 + 30);
    expect(err(cancelFoundry(r.campaign, 'foundry:salvage'))).toBe('not_queued');
  });

  it('저장 왕복, 알 수 없는 과제는 격리', () => {
    let c = ok(startFoundry(ready(), 'foundry:salvage')).campaign;
    c.foundry.done.push('foundry:scope-plus');
    const raw = JSON.parse(serializeSave(c, '2026-12-19T00:00:00.000Z')) as { campaign: CampaignState };
    let r = parseSave(JSON.stringify(raw));
    expect(r.status === 'success' && r.campaign.foundry).toEqual(c.foundry);
    raw.campaign.foundry.done.push('foundry:gone');
    r = parseSave(JSON.stringify(raw));
    expect(r.status).toBe('success');
    if (r.status !== 'success') return;
    expect(r.campaign.foundry.done).toEqual(['foundry:scope-plus']);
    expect(r.campaign.quarantine['foundry-project:foundry:gone']).toBe(1);
    c = r.campaign;
    expect(c.foundry.active).toHaveLength(1);
  });
});

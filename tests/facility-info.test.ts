import { describe, expect, it } from 'vitest';
import { pinCampaignRules } from './campaign-rules-helper';
import { itemName } from '../src/content/content';
import { ITEMS } from '../src/content/items';
import { RESEARCH, SQUAD_SIZE_UPGRADES } from '../src/content/research';
import { STORY_MISSIONS } from '../src/content/missions';
import { listResearch, newCampaign, nextStoryMission, type CampaignState } from '../src/meta';
import { craftDetail, effectTexts, researchDetail, researchMasked, storyGateView, storyResearch, trainingNeeds, trainingTarget, unlockItem, unlockText, upgradeNeeds } from '../src/presentation/base/facilityInfo';
import { hasItemArt } from '../src/presentation/art/itemArt';
import { campaignToBaseVm } from '../src/presentation/base/campaignAdapter';
import { createMockBase } from '../src/presentation/base/mock';
import { costShort, sourceTexts } from '../src/presentation/base/model';

const fresh = (): CampaignState => newCampaign(2026);
/** 스토리 장을 끝낸 것으로 친 캠페인 (n 장까지) */
function afterChapter(n: number): CampaignState {
  const c = fresh();
  c.storyProgress = n;
  return c;
}

describe('정비소 설명 (결정 57)', () => {
  pinCampaignRules({ hpCells: false }); // 수치로 보이는 화면. 칸 화면은 cell-screens.test.ts
  it('장비 효과를 수치로 적고, 수치가 없으면 비운다', () => {
    expect(effectTexts({ aim: 10, rangeMul: 1.15 })).toEqual(['조준 +10', '사거리 +15%']);
    expect(effectTexts({ maxHp: 50, damageReduction: 0.2, mobility: -10 })).toEqual(['최대 HP +50', '받는 피해 −20%', '기동 −10']);
    expect(effectTexts({})).toEqual([]);
  });

  it('총은 같은 계열 기본 총과 비교하고, 잠긴 장비는 필요한 연구를 알린다', () => {
    const c = fresh();
    const gun = ITEMS.find((i) => i.gun && i.weaponTier === 'laser');
    expect(gun).toBeDefined();
    const d = craftDetail(c, gun!);
    expect(d.group).toBe('weapon');
    expect(d.chips?.some((x) => x.delta === 'up')).toBe(true);
    expect(d.versus).toContain('재래식');
    expect(d.research?.length).toBeGreaterThan(0);
  });

  it('부족한 재료만 고르고 얻는 곳을 문장으로 만든다', () => {
    expect(costShort({ sample: 5, alloy: 0, core: 2 }, { sample: 10, core: 1 })).toEqual([['sample', 5]]);
    const vm = { shortages: [{ key: 'alloy' as const, name: '외계 합금', have: 0, shortBy: 5, shortTotal: 5, story: false, blocking: [], sources: [{ kind: 'mission' as const, label: '붉은 둥지', missionId: 'm', amount: 40, hoursLeft: 19.2 }] }] };
    expect(sourceTexts(vm, 'alloy')).toEqual(['작전 「붉은 둥지」 (+40, 20시간 남음)']);
    expect(sourceTexts(vm, 'core')).toEqual([]);
  });
});

describe('정비소 그림 (결정 68)', () => {
  it('정비소에 나오는 장비·재료·개량 과제·납품 품목에 모두 그림이 있다', () => {
    for (const [name, vm] of [['캠페인', campaignToBaseVm(fresh())], ['목업', createMockBase()]] as const) {
      const keys = [
        ...vm.crafts.flatMap((c) => [c.id, ...Object.keys(c.cost)]),
        ...[...vm.armors, ...vm.items].filter((g) => g.owned !== null).map((g) => g.id),
        ...(vm.foundry ?? []).flatMap((f) => [f.def.id, ...Object.keys(f.items)]),
        ...(vm.councilRequests ?? []).map((r) => r.item ?? '없음'),
        'satellite',
      ];
      expect([...new Set(keys)].filter((k) => !hasItemArt(k)), name).toEqual([]);
    }
  });

  it('쓰는 곳을 알리고, 대원이 쓰는 총이 있으면 그 총과 비교한다', () => {
    const c = fresh();
    const gun = ITEMS.find((i) => i.gun === 'dmr' && i.weaponTier === 'laser')!;
    expect(craftDetail(c, gun).versus).toMatch(/^기본 재래식/);
    Object.assign(c.roster[0], { classId: 'sniper' });
    c.roster[0].loadout.gun = 'sniperRifle';
    expect(craftDetail(c, gun).versus).toBe('저격병이 지금 쓰는 재래식 저격총');
    expect(craftDetail(c, ITEMS.find((i) => i.id === 'armor_alloy')!)).toMatchObject({ use: expect.stringContaining('방어구'), now: expect.stringContaining('기본 방탄복') });
  });
});

describe('연구실 설명 (결정 57)', () => {
  it('해금 키는 모두 읽을 수 있는 이름이 되거나 뜻이 없으면 null 이다 (날 키가 화면에 새지 않는다)', () => {
    for (const r of RESEARCH) for (const k of r.unlocks) expect(unlockText(k) ?? '', `${r.id} ${k}`).not.toContain(k);
    expect(unlockText('unknown:thing')).toBeNull();
  });

  it('끝나면 열리는 것에는 모두 그림이 있다 (스토리 작전 조건만 글)', () => {
    for (const r of RESEARCH) {
      for (const k of r.unlocks) {
        const u = unlockItem(k);
        if (u) expect(u.use, `${r.id} ${k} 쓰는 곳`).toMatch(/^(정비소|개량 공방|기지 건설|격납고|작전실) · /);
        if (u && !k.startsWith('chapter:')) expect(u.item ?? u.facility, `${r.id} ${k}`).toBeDefined();
      }
    }
    expect(unlockItem('unknown:thing')).toBeNull();
  });

  it('연구에 드는 재료는 모두 읽을 수 있는 이름이다', () => {
    for (const r of RESEARCH) for (const k of Object.keys(r.cost)) expect(itemName(k), `${r.id} ${k}`).not.toMatch(/[a-z*()]/);
  });

  it('만나지 못한 적은 가리고, 조우하거나 유해를 얻으면 드러낸다', () => {
    const c = fresh();
    expect(researchMasked(c, 'autopsy:warden')).toBe(true);
    expect(researchMasked({ ...c, encountered: ['warden'] }, 'autopsy:warden')).toBe(false);
    expect(researchMasked({ ...c, stores: { 'specimen:warden': 1 } }, 'autopsy:warden')).toBe(false);
    expect(researchMasked({ ...c, research: { ...c.research, done: ['autopsy:warden'] } }, 'interrogate:warden')).toBe(false);
    expect(researchMasked(c, 'analysis:alloy')).toBe(false);
  });

  it('잠긴 연구는 먼저 끝낼 연구를, 끝난 연구는 보고서를 보인다', () => {
    const c = fresh();
    const rows = (x: CampaignState) => new Map(listResearch(x).map((v) => [v.def.id, researchDetail(x, v, new Map())]));
    const shield = rows(c).get('equipment:personal-shield');
    expect(shield?.prereqs?.map((p) => [p.id, p.done, p.masked ?? false])).toEqual([['autopsy:warden', false, true], ['analysis:core', false, false]]);
    expect(shield?.report).toBeUndefined();
    const done = rows({ ...c, research: { ...c.research, done: ['analysis:alloy'] } }).get('analysis:alloy');
    expect(done?.report?.length).toBeGreaterThan(0);
    expect(done?.prereqs).toBeUndefined();
  });

  it('다음에 이어지는 연구: 끝난 것과 아직 드러나지 않은 스토리 연구는 뺀다', () => {
    const c = fresh();
    const next = (x: CampaignState, id: string) => researchDetail(x, listResearch(x).find((v) => v.def.id === id)!, new Map()).next?.map((p) => p.id) ?? [];
    expect(next(c, 'analysis:alloy')).toContain('analysis:core');
    expect(next(c, 'analysis:alloy')).not.toContain('story:wreck-analysis');
    expect(next({ ...c, stores: { 'artifact:crash-core': 1 } }, 'analysis:alloy')).toContain('story:wreck-analysis');
    expect(next({ ...c, research: { ...c.research, done: ['analysis:core'] } }, 'analysis:alloy')).not.toContain('analysis:core');
  });

  it('스토리 관문 연구는 gate, 그 앞 연구는 path', () => {
    const c = afterChapter(2);
    expect(nextStoryMission(c)?.def.number).toBe(3);
    const s = storyResearch(c);
    expect(s.get('equipment:stun-device')).toBe('gate');
    for (const [id, kind] of s) {
      expect(c.research.done).not.toContain(id);
      if (kind === 'path') expect(nextStoryMission(c)?.gate.missingResearch).not.toContain(id);
    }
    const row = listResearch(c).find((v) => v.def.id === 'autopsy:chaser');
    if (row) expect(researchDetail(c, row, s).story).toBe('gate');
  });

  it('관문 조건의 충족 여부가 메타 판정과 같다', () => {
    for (let n = 0; n < STORY_MISSIONS.length; n++) {
      const c = afterChapter(n);
      const gate = nextStoryMission(c)!.gate;
      const missing = gate.missingResearch.length + gate.missingFacilities.length + Object.keys(gate.missingItems).length + gate.missingStrategy.length;
      expect(storyGateView(c)!.needs.filter((x) => !x.met), `${n + 1}장`).toHaveLength(missing);
    }
    expect(storyGateView(afterChapter(STORY_MISSIONS.length))).toBeNull();
  });
});

describe('훈련소 설명 (결정 57)', () => {
  it('계급과 시설 조건을 하나씩 판정한다', () => {
    const c = fresh();
    expect(trainingNeeds(c, 4).map((n) => n.met)).toEqual([false, false]);
    c.roster[1].rank = 4;
    expect(trainingNeeds(c, 4)[0]).toMatchObject({ met: true, detail: expect.stringContaining(c.roster[1].name) });
    const last = SQUAD_SIZE_UPGRADES[SQUAD_SIZE_UPGRADES.length - 1];
    expect(upgradeNeeds(c, last).some((n) => n.text.includes('먼저'))).toBe(true);
  });

  it('대상 대원: 지금 출격할 수 있는 대원, 또는 앞으로 생길 대원', () => {
    const c = fresh();
    c.roster[0].status = 'wounded';
    c.roster[0].woundMissions = 2;
    expect(trainingTarget({ bleedOutBonusSec: 10 }, c.roster).names).not.toContain(c.roster[0].name);
    expect(trainingTarget({ recruitRank1: true }, c.roster).names).toEqual([]);
  });
});

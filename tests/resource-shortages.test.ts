// 부족 자원 안내 데이터 (결정 51의 4)
import { describe, expect, it } from 'vitest';
import { RESOURCE_MISSION } from '../src/content/strategy';
import { CRASH_SITES, DEBRIS_FIELDS } from '../src/content/ufos';
import { missionGains, missionResourceHints, newCampaign, nowHour, resourceShortages } from '../src/meta';
import { createResourceMission } from '../src/meta/strategy';
import type { MissionOffer } from '../src/squad/contract';

describe('부족 자원 안내', () => {
  it('새 캠페인: 합금이 0이라 합금 장비(조준경 등)가 막히고, 얻는 곳에 합금 수집·추락지가 나온다', () => {
    const c = newCampaign(1);
    c.materials.alloy = 0;
    const list = resourceShortages(c);
    const alloy = list.find((s) => s.key === 'alloy')!;
    expect(alloy).toBeDefined();
    expect(alloy.have).toBe(0);
    expect(alloy.blocking.some((n) => n.kind === 'craft' && n.id === 'scope')).toBe(true);
    expect(alloy.shortBy).toBe(5); // 조준경·방탄 조끼 합금 5
    expect(alloy.sources.map((x) => x.kind)).toEqual(expect.arrayContaining(['resourceMission', 'crash']));
    // 비행체 회수는 추락지와 잔해 지대를 함께 안내한다 (합금은 잔해 지대가 많다)
    expect(alloy.sources.find((x) => x.kind === 'crash')!.label).toBe(
      `비행체 회수 (추락지·착륙지 합금 ${CRASH_SITES.scoutSmall.alloy}~${CRASH_SITES.command.alloy}, 잔해 지대 ${DEBRIS_FIELDS.scoutSmall.alloy}~${DEBRIS_FIELDS.command.alloy})`,
    );
  });

  it('지도에 잔해 지대가 있으면 그 작전의 합금과 부품을 얻는 곳으로 알려 준다', () => {
    const c = newCampaign(6);
    c.materials.alloy = 0;
    const offer: MissionOffer = { id: 'debris_9', origin: 'debris', kind: 'recover', title: '잔해 지대 — 수송선', region: '잔해 낙하 지대', difficulty: 2, story: false, rewards: { alloy: DEBRIS_FIELDS.transport.alloy }, threatOnIgnore: 0, seed: 1, ufoClass: 'transport', expiresAtHour: nowHour(c) + 72 };
    c.missions.push(offer);
    expect(resourceShortages(c).find((s) => s.key === 'alloy')!.sources.find((x) => x.missionId === 'debris_9')).toMatchObject({ kind: 'mission', amount: DEBRIS_FIELDS.transport.alloy, hoursLeft: 72 });
    expect(missionGains(offer)).toEqual({ alloy: DEBRIS_FIELDS.transport.alloy, ...DEBRIS_FIELDS.transport.parts });
  });

  it('지도의 작전이 그 재료를 주면 시한과 함께 일반 안내보다 앞에 나온다 (시한 짧은 순)', () => {
    const c = newCampaign(2);
    c.materials.alloy = 0;
    const m = createResourceMission(c, 'salvage')!;
    c.missions.push(m);
    const alloy = resourceShortages(c).find((s) => s.key === 'alloy')!;
    const missions = alloy.sources.filter((x) => x.kind === 'mission');
    expect(alloy.sources.slice(0, missions.length)).toEqual(missions);
    const hours = missions.map((x) => x.hoursLeft ?? Infinity); // 시한 없는 작전(스토리)은 맨 뒤
    expect(hours).toEqual([...hours].sort((p, q) => p - q));
    expect(missions.find((x) => x.missionId === m.id)).toMatchObject({ kind: 'mission', missionId: m.id, amount: RESOURCE_MISSION.rewards.salvage.alloy, hoursLeft: RESOURCE_MISSION.deadlineHours });
  });

  it('재료가 넉넉하면 그 재료는 목록에 없다', () => {
    const c = newCampaign(3);
    c.materials.alloy = 9999;
    c.materials.sample = 9999;
    const keys = resourceShortages(c).map((s) => s.key);
    expect(keys).not.toContain('alloy');
    expect(keys).not.toContain('sample');
  });

  it('브리핑: 작전이 주는 재료 중 모자란 것을 먼저, 막힌 것을 여는지 표시', () => {
    const c = newCampaign(4);
    c.materials.alloy = 0;
    const m = createResourceMission(c, 'salvage')!;
    const hints = missionResourceHints(c, m);
    expect(hints[0]).toMatchObject({ key: 'alloy', amount: RESOURCE_MISSION.rewards.salvage.alloy, short: true, unlocks: true });
    c.materials.alloy = 9999;
    expect(missionResourceHints(c, m).find((h) => h.key === 'alloy')).toMatchObject({ short: false, unlocks: false });
  });

  it('캠페인을 바꾸지 않는다', () => {
    const c = newCampaign(5);
    const before = JSON.stringify(c);
    resourceShortages(c);
    missionResourceHints(c, c.missions[0]);
    expect(JSON.stringify(c)).toBe(before);
  });

  it('다음 관문 시설의 건설 재료도 스토리 부족으로 나온다 (7장 관문실의 희귀 10)', () => {
    const c = newCampaign(7);
    c.storyProgress = 6;
    c.ufosShotDown = 1;
    c.research.done.push('story:source-coordinates');
    c.stores['rare'] = 4;
    c.stores['artifact:nest-device'] = 1;
    c.materials.alloy = 100;
    c.materials.sample = 500;
    const rare = resourceShortages(c).find((s) => s.key === 'rare')!;
    expect(rare).toBeDefined();
    expect(rare.story).toBe(true);
    expect(rare.blocking.find((n) => n.kind === 'facility')).toMatchObject({ id: 'gate-chamber', need: 10, story: true });
    expect(rare.shortBy).toBeLessThanOrEqual(6);
    // 있는 재료(합금·자금·둥지 통제 장치)는 부족으로 나오지 않는다
    expect(resourceShortages(c).some((s) => s.blocking.some((n) => n.kind === 'facility') && s.key !== 'rare')).toBe(false);
  });
});

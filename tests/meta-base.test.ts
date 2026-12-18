// 기지 건설 ↔ 캠페인 연결 (src/meta/base.ts): 자금(시료) 지불·환불, 시간 진행, 연구 인력, 시설 조건
import { describe, expect, it } from 'vitest';
import {
  advanceCampaignDays,
  buildContext,
  buildFacility,
  cancelBaseJob,
  dismantleFacility,
  excavateCell,
  hasFacility,
  newCampaign,
  passDays,
  researchRate,
} from '../src/meta';
import type { BaseActionResult, CampaignState } from '../src/meta';

function done(r: BaseActionResult): CampaignState {
  if (!r.ok) expect.fail(`기지 행동 실패: ${r.shortages.map((s) => s.kind).join(', ')}`);
  return r.campaign;
}

function funded(seed: number, sample = 500): CampaignState {
  const c = newCampaign(seed);
  c.materials.sample = sample;
  c.staffing.scientists = 10;
  return c;
}

describe('기지 건설 연결', () => {
  it('새 캠페인은 시작 기지(승강 통로·위성 관제소·발전실 2)를 갖고, 시드가 같으면 지열 칸도 같다', () => {
    const a = newCampaign(3);
    const b = newCampaign(3);
    expect(a.base).toEqual(b.base);
    expect(a.base.cells.filter((x) => x.facility).map((x) => x.facility)).toEqual(['power', 'power', 'uplink', 'lift']);
  });

  it('굴착은 자금(시료)을 내고, 취소하면 전액 돌려받는다', () => {
    const c = funded(4);
    const dug = done(excavateCell(c, 1, 4));
    expect(dug.materials.sample).toBe(490); // 1층 굴착 10
    expect(dug.base.jobs).toHaveLength(1);
    const back = done(cancelBaseJob(dug, dug.base.jobs[0].id));
    expect(back.materials.sample).toBe(500);
    expect(back.base.jobs).toHaveLength(0);
  });

  it('자금이 모자라면 사유(shortages)와 함께 실패하고 캠페인은 그대로', () => {
    const c = funded(4, 5);
    const r = excavateCell(c, 1, 4);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBe('base_blocked');
      expect(r.shortages).toContainEqual({ kind: 'funds', need: 10, have: 5 });
    }
    expect(c.materials.sample).toBe(5);
  });

  it('연구동을 지으면 완공 다음 날부터 연구 인력에 반영된다 (연구와 공사가 함께 진행)', () => {
    let c = funded(5);
    c = done(excavateCell(c, 1, 4));
    c = done(buildFacility(c, 1, 4, 'lab')); // 굴착이 끝나면 착공
    expect(c.materials.sample).toBe(500 - 10 - 120);
    const before = researchRate(c);
    const r = passDays(c, 20);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.baseEvents.map((e) => e.kind)).toEqual(expect.arrayContaining(['excavated', 'started', 'built']));
    expect(hasFacility(r.campaign, 'lab')).toBe(true);
    expect(r.campaign.staffing).toEqual({ scientists: 10, labs: 1, labAdjacency: 0 });
    expect(researchRate(r.campaign)).toBeCloseTo(before * 1.2);
    expect(r.campaign.day).toBe(20);
  });

  it('시설 해금이 없으면 건설할 수 없다 (연구는 건설 허가)', () => {
    const c = done(excavateCell(funded(6), 1, 4));
    const r = buildFacility(c, 1, 4, 'containment');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.shortages).toContainEqual({ kind: 'research', unlock: 'facility:containment' });
    c.research.done.push('autopsy:chaser');
    expect(buildContext(c).unlocks).toContain('facility:containment');
    expect(buildFacility(c, 1, 4, 'containment').ok).toBe(true);
  });

  it('장교 훈련 시설은 병장 이상 대원이 있어야 한다', () => {
    const c = done(excavateCell(funded(7), 1, 4));
    expect(buildContext(c).hasSergeant).toBe(false);
    const r = buildFacility(c, 1, 4, 'officer-school');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.shortages).toContainEqual({ kind: 'sergeant' });
    c.roster[0].rank = 3;
    expect(buildFacility(c, 1, 4, 'officer-school').ok).toBe(true);
  });

  it('철거는 비용을 돌려주지 않고, 작전 3일 동안 공사도 진행된다', () => {
    let c = funded(9);
    c = done(excavateCell(c, 1, 4));
    const t = structuredClone(c);
    const r = advanceCampaignDays(t, 5);
    expect(r.baseEvents.some((e) => e.kind === 'excavated')).toBe(true);
    c = t;
    c = done(buildFacility(c, 1, 4, 'lab'));
    advanceCampaignDays(c, 10);
    const sample = c.materials.sample;
    const d = done(dismantleFacility(c, 1, 4));
    expect(d.materials.sample).toBe(sample);
    expect(hasFacility(d, 'lab')).toBe(false);
    expect(d.staffing.labs).toBe(0);
  });
});

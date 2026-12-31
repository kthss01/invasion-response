// 편대 자리와 안내 (19 문서 8절): 열린 자리와 조건, 자리가 열린 순간의 알림, 편대 짜기, 모자란 것, 저장
import { describe, expect, it } from 'vitest';
import { createCommandClock, wingAlerts } from '../src/app/commandAdapter';
import { launchWing, newCampaign, openedWingSlot, parseSave, serializeSave, setWingSeat, wingGaps, wingPlan, wingSlots, WING_RESEARCH, type CampaignState } from '../src/meta';
import { wingSeatViews } from '../src/presentation/hangar/model';
import { err, ok } from './meta-helpers';

const NOW = '2026-12-26T00:00:00.000Z';
function camp(kills = 1, research = false): CampaignState {
  const c = newCampaign(5);
  c.ufosShotDown = kills;
  if (research) c.research.done.push(WING_RESEARCH);
  return c;
}
const ids = (l: { id: string }[]): string[] => l.map((i) => i.id);

describe('편대 자리', () => {
  it('처음 하나, 첫 격추 뒤 둘, 비행체 기술 분석 뒤 셋이 열리고 잠긴 자리에는 조건이 있다', () => {
    const open = (c: CampaignState) => wingSlots(c).map((s) => s.open);
    expect(open(camp(0))).toEqual([true, false, false]);
    expect(open(camp())).toEqual([true, true, false]);
    expect(open(camp(1, true))).toEqual([true, true, true]);
    expect(wingSlots(camp(0)).slice(1).every((s) => s.needText.length > 0)).toBe(true);
  });

  it('자리가 열린 순간에만 격납고로 가는 알림이 뜬다', () => {
    expect(openedWingSlot(camp(0), camp(1))).toBe(2);
    expect(openedWingSlot(camp(1), camp(1, true))).toBe(3);
    expect(openedWingSlot(camp(1), camp(2))).toBeNull();
    const clock = createCommandClock();
    const [a] = wingAlerts(clock, camp(0), camp(1));
    expect(a).toMatchObject({ type: 'wingSlotOpen' });
    expect(a.actions[0].id).toBe('openHangar');
    expect(wingAlerts(clock, camp(1), camp(2))).toEqual([]);
  });

  it('자리를 누르면 기체가 서로 바뀌고, 요격 창은 그 차례로 열린다', () => {
    const c = camp();
    const [a, b] = ids(c.interceptors);
    expect(ids(wingPlan(c))).toEqual([a, b]);
    const r = ok(setWingSeat(c, 0, b)).campaign;
    expect(ids(wingPlan(r))).toEqual([b, a]);
    expect(ids(launchWing(r))).toEqual([b, a]);
    expect(err(setWingSeat(c, 2, a))).toBe('squadron_limit');
    expect(err(setWingSeat(c, 0, 'nope'))).toBe('unknown_interceptor');
    r.interceptors[1].status = 'repairing';
    r.interceptors[1].repairDays = 3;
    expect(ids(launchWing(r))).toEqual([a]);
    expect(wingSeatViews(r)[0].craft).toMatchObject({ id: b, ready: false });
  });

  it('모자란 것을 기체·조종사·정비로 나누어 말한다', () => {
    expect(wingGaps(camp())).toEqual([]);
    expect(wingGaps(camp(1, true)).map((g) => g.kind)).toEqual(['craft']);
    const c = camp();
    c.interceptors[0].status = 'repairing';
    c.interceptors[0].repairDays = 4;
    expect(wingGaps(c)[0]).toMatchObject({ kind: 'repair', daysLeft: 4 });
    const p = camp();
    p.pilots.find((x) => x.interceptorId === p.interceptors[0].id)!.interceptorId = null;
    expect(wingGaps(p)[0].kind).toBe('pilot');
    const w = camp();
    Object.assign(w.pilots[0], { status: 'resting', restDays: 2 });
    expect(wingGaps(w)[0]).toMatchObject({ kind: 'rest', daysLeft: 2 });
  });

  it('짜 둔 편대와 안내를 본 기록이 저장되고, 없는 기체는 빠지며, 옛 저장에는 없어도 열린다', () => {
    const c = ok(setWingSeat(camp(), 0, camp().interceptors[1].id)).campaign;
    c.wingBriefed = true;
    const load = (x: CampaignState) => {
      const r = parseSave(serializeSave(x, NOW));
      if (r.status !== 'success') throw new Error(r.status);
      return r;
    };
    expect(load(c).campaign).toMatchObject({ wingPlan: c.wingPlan, wingBriefed: true });
    expect(load({ ...c, wingPlan: ['gone', ...c.wingPlan!] }).campaign.wingPlan).toEqual(c.wingPlan);
    const old = load(camp());
    expect(old.repaired).toEqual([]);
    expect(old.campaign.wingPlan).toBeUndefined();
    expect(old.campaign.wingBriefed).toBeUndefined();
  });
});

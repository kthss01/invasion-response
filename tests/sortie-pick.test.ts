// 분대 정원 10명의 교대 (19 문서 8절): 덜 지친 대원부터 고르기, 쉰 대원으로 바꾸기, 회복 날 수, 빈자리 채우기, 옛 저장의 6명 분대
import { describe, expect, it } from 'vitest';
import { FATIGUE, fatigueStage } from '../src/content/fatigue';
import { SQUAD_ROSTER } from '../src/content/squads';
import { fillSquad, newCampaign, parseSave, pickSortie, restForecast, restSwaps, serializeSave, type CampaignState } from '../src/meta';
import { createRecruit } from '../src/meta/campaign';
import type { PickSoldier } from '../src/meta/sortiePick';
import { crewAdvice, rotationOf, slotSwaps, squadSlots, swapRested } from '../src/presentation/squads/model';
import { campaignToBaseVm } from '../src/presentation/base/campaignAdapter';
import { err, ok } from './meta-helpers';

const NOW = '2026-12-26T00:00:00.000Z';
const man = (id: string, classId: PickSoldier['classId'], fatigue = 0, rank: PickSoldier['rank'] = 1): PickSoldier => ({ id, classId, fatigue, rank });
const names = (l: readonly PickSoldier[]): string[] => l.map((s) => s.id);

function camp(n: number, inSquad = n): CampaignState {
  const c = newCampaign(11, { rosterSize: Math.min(n, 6) });
  while (c.roster.length < n) c.roster.push(createRecruit(c));
  c.squads[0].memberIds = c.roster.slice(0, inSquad).map((s) => s.id);
  return c;
}

describe('나갈 사람 고르기', () => {
  it('덜 지친 대원부터 고르고, 임명한 장교는 지쳤어도 탈진 전까지 앞에 선다', () => {
    const list = [man('boss', 'assault', 60, 4), man('a', 'heavy', 90), man('b', 'heavy', 0), man('c', 'sniper', 10), man('d', 'assault', 95), man('e', 'assault', 5)];
    expect(names(pickSortie(list, 4, 'boss')).sort()).toEqual(['b', 'boss', 'c', 'e']);
    expect(names(pickSortie(list, 4, 'boss'))[0]).toBe('boss');
    list[0].fatigue = 100;
    expect(names(pickSortie(list, 3, 'boss'))).not.toContain('boss');
  });

  it('피로가 비슷하면 병과가 겹치지 않게 고른다', () => {
    const list = [man('h1', 'heavy'), man('h2', 'heavy'), man('h3', 'heavy', 4), man('s', 'sniper', 6), man('a', 'assault', 6)];
    const roles = pickSortie(list, 3).map((s) => s.classId);
    expect(new Set(roles).size).toBe(3);
  });

  it('사람이 모자라면 있는 대로, 입력은 바꾸지 않는다', () => {
    const list = [man('a', 'heavy', 90), man('b', 'sniper')];
    const before = structuredClone(list);
    expect(pickSortie(list, 6)).toHaveLength(2);
    expect(list).toEqual(before);
  });
});

describe('쉰 대원으로 바꾸기', () => {
  it('단계가 낮아지는 교대만, 같은 병과를 먼저 짝짓고 한 사람은 한 번만 쓴다', () => {
    const going = [man('x', 'heavy', 90), man('y', 'sniper', 80), man('z', 'assault', 0)];
    const bench = [man('p', 'sniper', 5), man('q', 'heavy', 5), man('r', 'assault', 95)];
    const swaps = restSwaps(going, bench);
    expect(swaps.map((s) => [s.out.id, s.in.id, s.sameRole])).toEqual([['x', 'q', true], ['y', 'p', true]]);
  });

  it('하나뿐인 장교는 장교로만 바꾸고, 탈진했으면 누구든 바꾼다', () => {
    const tired = FATIGUE.max - 1;
    const boss = man('boss', 'assault', 60, 4);
    expect(fatigueStage(60).id).not.toBe('exhausted');
    expect(restSwaps([boss], [man('p', 'assault')])).toEqual([]);
    expect(restSwaps([boss], [man('p', 'assault', 0, 4)]).map((s) => s.in.id)).toEqual(['p']);
    expect(restSwaps([{ ...boss, fatigue: tired }], [man('p', 'assault')]).map((s) => s.in.id)).toEqual(['p']);
  });
});

describe('회복까지 남은 날', () => {
  it('하루 회복량으로 날을 올림해 센다', () => {
    expect(restForecast(0)).toEqual({ normal: 0, clear: 0 });
    const f = restForecast(FATIGUE.max);
    expect(f.clear).toBe(Math.ceil(FATIGUE.max / FATIGUE.recoverPerDay));
    expect(f.normal).toBeLessThan(f.clear);
    expect(fatigueStage(FATIGUE.max - f.normal * FATIGUE.recoverPerDay).id).toBe('fresh');
    expect(fatigueStage(FATIGUE.max - (f.normal - 1) * FATIGUE.recoverPerDay).id).not.toBe('fresh');
  });
});

describe('정원 10명 분대', () => {
  it('옛 저장의 6명 분대는 그대로 열리고 빈자리만 생긴다', () => {
    const c = camp(6);
    const r = parseSave(serializeSave(c, NOW));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.repaired).toEqual([]);
    expect(r.campaign.squads[0].memberIds).toEqual(c.squads[0].memberIds);
    expect(SQUAD_ROSTER.capacity - r.campaign.squads[0].memberIds.length).toBe(4);
  });

  it('빈자리는 예비 인원으로 정원까지 채우고, 꽉 차면 막힌다', () => {
    const c = camp(12, 6);
    const r = ok(fillSquad(c, c.squads[0].id));
    expect(r.added).toHaveLength(4);
    expect(r.campaign.squads[0].memberIds).toHaveLength(10);
    expect(err(fillSquad(r.campaign, c.squads[0].id))).toBe('squad_full');
  });

  it('빈자리 안내: 예비 인원이 있으면 채우기, 없으면 병영, 꽉 찼으면 없다', () => {
    const advice = (c: CampaignState) => {
      const vm = campaignToBaseVm(c);
      return crewAdvice(vm, vm.squads![0])?.act;
    };
    expect(advice(camp(12, 6))).toBe('fill');
    expect(advice(camp(5))).toBe('barracks');
    expect(advice(camp(6))).toBeUndefined(); // 넷이 나가고 둘이 쉰다: 재촉하지 않는다
    expect(advice(camp(10))).toBeUndefined();
  });

  it('나가는 대원과 교대조가 나뉘고, 지친 칸을 바꾸면 쉰 대원이 들어온다', () => {
    const c = camp(10);
    const vm = campaignToBaseVm(c);
    const id = c.squads[0].id;
    const slots = squadSlots(vm, id);
    const rot = rotationOf(vm, vm.squads![0]);
    expect(rot.going).toHaveLength(slots.filter(Boolean).length);
    expect(rot.going.length + rot.bench.length + rot.out.length).toBe(10);
    for (const s of c.roster) if (slots.includes(s.id)) s.fatigue = 90;
    const tiredVm = campaignToBaseVm(c);
    const n = Object.keys(slotSwaps(tiredVm, id, slots)).length;
    expect(n).toBeGreaterThan(0);
    const next = swapRested(tiredVm, id, slots);
    expect(next.filter((x, i) => x !== slots[i])).toHaveLength(Math.min(slots.filter(Boolean).length, 10 - slots.filter(Boolean).length));
    expect(new Set(next.filter(Boolean)).size).toBe(slots.filter(Boolean).length);
  });
});

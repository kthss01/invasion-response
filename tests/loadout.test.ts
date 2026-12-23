// 대원 장비 창 (결정 67): 막힌 이유 판정이 장착 규칙과 같은지, 모두 벗기기, 바꾸기 전후 수치가 작전 수치와 같은지.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { ITEMS } from '../src/content/items';
import { chooseMission, equip, equipBlock, equippedBy, listMissions, newCampaign, unequipAll, type CampaignState } from '../src/meta';
import { campaignActions, campaignToBaseVm, soldierLoadout } from '../src/presentation/base/campaignAdapter';
import { changeText, diffStats, loadoutOf, loadoutStats, optionLabel, optionState, previewSoldier, statusNote } from '../src/presentation/loadout/model';
import { createRunState } from '../src/simulation/state';
import { err, ok, rich } from './meta-helpers';

const seed = 2026;

/** 연구를 끝낸 복사본 */
function withResearch(c: CampaignState, ...ids: string[]): CampaignState {
  const out = structuredClone(c);
  out.research.done.push(...ids);
  return out;
}

/** 병과·총을 정한 대원 한 명을 앞에 둔 캠페인 */
function withClass(classId: 'assault' | 'heavy' | 'sniper' | 'support', gun: 'pumpShotgun' | 'hmg' | 'sniperRifle' | 'assaultRifle'): CampaignState {
  const c = rich(newCampaign(seed));
  c.roster[0] = { ...c.roster[0], classId, rank: 1, abilities: [], loadout: { weaponTier: 'conventional', gun, armor: 'armor_basic', items: [] } };
  return c;
}

describe('장착 판정 equipBlock', () => {
  it('모든 장비에서 equip 의 결과와 같다 (재고 있음·없음, 병과 4종)', () => {
    for (const [cls, gun] of [['assault', 'pumpShotgun'], ['heavy', 'hmg'], ['sniper', 'sniperRifle'], ['support', 'assaultRifle']] as const) {
      const base = withResearch(withClass(cls, gun), 'tier:laser', 'analysis:alloy');
      for (const stocked of [false, true]) {
        const c = structuredClone(base);
        if (stocked) for (const d of ITEMS) if (!d.standard) c.inventory[d.id] = 1;
        for (const d of ITEMS) {
          if (d.slot === 'artifact') continue;
          const r = equip(c, c.roster[0].id, d.slot, d.id);
          expect(equipBlock(c, c.roster[0].id, d.slot, d.id), `${cls} ${d.id}`).toBe(r.ok ? null : r.error);
        }
      }
    }
  });

  it('부상 중에는 바꿀 수 있고, 출격 중에는 바꿀 수 없다', () => {
    const c = newCampaign(seed);
    const id = c.roster[0].id;
    c.roster[0].status = 'wounded';
    c.roster[0].woundMissions = 2;
    expect(equipBlock(c, id, 'item', 'medkit')).toBeNull();
    c.roster[0].status = 'ready';
    const m = listMissions(c)[0];
    const out = ok(chooseMission(c, m.id, [id])).campaign;
    expect(equipBlock(out, id, 'item', 'medkit')).toBe('mission_in_progress');
    expect(err(unequipAll(out, id))).toBe('mission_in_progress');
    expect(soldierLoadout(out, out.roster[0]).locked).toContain('출격 중');
  });
});

describe('모두 벗기기 unequipAll', () => {
  it('재고로 세는 장비만 창고로 가고, 총 수량은 그대로다', () => {
    let c = withResearch(withClass('sniper', 'sniperRifle'), 'tier:laser');
    const id = c.roster[0].id;
    c.inventory = { gun_sniper_rifle_laser: 1, armor_alloy: 2, scope: 1 };
    c.roster[0].loadout = { weaponTier: 'laser', gun: 'sniperRifle', fireMode: 'rapid', armor: 'armor_alloy', items: ['scope'] };
    const r = ok(unequipAll(c, id));
    expect(r.returned).toEqual(['gun_sniper_rifle_laser', 'armor_alloy', 'scope']);
    c = r.campaign;
    expect(c.roster[0].loadout).toEqual({ weaponTier: 'conventional', gun: 'sniperRifle', fireMode: 'rapid', armor: 'armor_basic', items: [] });
    expect(c.inventory).toEqual({ gun_sniper_rifle_laser: 2, armor_alloy: 3, scope: 2 });
    expect(err(unequipAll(c, id))).toBe('nothing_equipped');
    expect(err(unequipAll(c, 'ghost'))).toBe('unknown_soldier');
  });
});

describe('장비 선택지와 막힌 이유', () => {
  it('없는 장비는 누가 쓰는지, 아무도 안 쓰면 제작, 잠긴 것은 연구, 병과 전용은 병과를 적는다', () => {
    const c = ok(equip(rich(newCampaign(seed)), newCampaign(seed).roster[1].id, 'item', 'medkit')).campaign;
    const user = c.roster[1].name;
    expect(equippedBy(c, 'medkit').map((s) => s.name)).toEqual([user]);
    const view = soldierLoadout(c, c.roster[0]);
    const item = (key: string) => view.item.find((o) => o.key === key)!;
    expect(item('medkit').block).toBe(`${user} 사용 중`);
    expect(item('scope').block).toBe('재고 없음 · 정비소에서 제작');
    expect(item('deploy_plate').block).toContain('연구 필요');
    expect(item('grenade').block).toBeNull();
    expect(optionLabel(item('grenade'))).toBe('수류탄 (여유 2)');
    expect(optionState(item('grenade'))).toBe('여유 2');
    expect(view.weapon.find((o) => o.key === 'assaultRifle:conventional')).toMatchObject({ equipped: true, stock: null, block: null });
  });

  it('병영과 출격 준비가 같은 목록을 읽고, 화면 행동이 그대로 메타에 간다', () => {
    const c = newCampaign(seed);
    const vm = campaignToBaseVm(c);
    const s = vm.roster[0];
    expect(loadoutOf(vm, s)).toBe(vm.loadouts![s.id]);
    const pick = loadoutOf(vm, s).item.find((o) => o.key === 'grenade')!;
    const r = campaignActions.equip(c, s.id, pick.change);
    if (!r.ok) throw new Error(r.message);
    expect(r.campaign.roster[0].loadout.items).toEqual(['grenade']);
    expect(soldierLoadout(r.campaign, r.campaign.roster[0]).returnable).toEqual(['수류탄']);
    const back = campaignActions.unequipAll(r.campaign, s.id);
    expect(back.ok && back.campaign.inventory.grenade).toBe(2);
  });

  it('부상 안내: 바꿀 수 있다고 적는다', () => {
    const c = newCampaign(seed);
    Object.assign(c.roster[0], { status: 'wounded', woundMissions: 2 });
    const note = statusNote(c.roster[0], soldierLoadout(c, c.roster[0]));
    expect(note.tone).toBe('caution');
    expect(note.text).toContain('장비는 지금 바꿀 수 있다');
  });
});

describe('바꾸기 전후 수치', () => {
  it('화면 수치가 작전에 들어간 대원의 수치와 같다 (능력·개량 없음)', () => {
    for (const [cls, gun] of [['assault', 'pumpShotgun'], ['heavy', 'hmg'], ['sniper', 'sniperRifle'], ['support', 'assaultRifle']] as const) {
      for (const [armor, item] of [['armor_basic', 'extended_mag'], ['armor_alloy', 'scope'], ['armor_top', 'vest']] as const) {
        const c = withClass(cls, gun);
        c.roster[0].loadout.armor = armor;
        c.roster[0].loadout.items = [item];
        const { launch } = ok(chooseMission(c, listMissions(c)[0].id, [c.roster[0].id]));
        const run = createRunState(1, BALANCE, launch).squad[0];
        const stat = (k: string) => loadoutStats(c.roster[0]).find((x) => x.key === k)!.value;
        expect(stat('magazine'), `${cls} ${item}`).toBe(run.magazine);
        expect(stat('maxHp')).toBe(run.maxHp);
        expect(stat('aim')).toBe(run.aim);
        expect(stat('mobility')).toBe(run.mobility);
        expect(stat('defense')).toBe(Math.round(run.mods.damageReduction * 100));
      }
    }
  });

  it('조준경·확장 탄창·방어구·무기 단계·사격 방식의 변화', () => {
    const s = withClass('sniper', 'sniperRifle').roster[0];
    const diff = (change: Parameters<typeof previewSoldier>[1]) => Object.fromEntries(diffStats(s, previewSoldier(s, change)).filter((d) => d.next).map((d) => [d.key, d.delta]));
    expect(diff({ slot: 'item', index: 0, id: 'scope' })).toEqual({ spread: 'up', range: 'up', aim: 'up' });
    expect(diff({ slot: 'item', index: 0, id: 'extended_mag' })).toEqual({ magazine: 'up' });
    expect(diff({ slot: 'armor', id: 'armor_alloy' })).toEqual({ maxHp: 'up', defense: 'up', mobility: 'down' });
    expect(diff({ slot: 'weapon', gun: 'sniperRifle', tier: 'laser' })).toMatchObject({ damage: 'up', interval: 'up' });
    expect(diff({ slot: 'fireMode', mode: 'rapid' })).toMatchObject({ damage: 'down', interval: 'up', spread: 'down', pierce: 'down' });
    expect(changeText(s, previewSoldier(s, { slot: 'item', index: 0, id: 'extended_mag' }))).toBe('탄창 5발 → 8발');
    expect(s.loadout.items).toEqual([]); // 원본은 그대로
  });

  it('총을 바꾸면 못 쓰는 사격 방식은 메타와 같이 새 총의 기본 방식으로', () => {
    const c = withClass('support', 'assaultRifle');
    c.roster[0].loadout.fireMode = 'burst';
    c.inventory.gun_carbine_conventional = 1;
    const change = { slot: 'weapon', gun: 'carbine', tier: 'conventional' } as const;
    const r = ok(equip(c, c.roster[0].id, 'weapon', 'gun_carbine_conventional'));
    expect(previewSoldier(c.roster[0], change).loadout.fireMode).toBe(r.campaign.roster[0].loadout.fireMode);
  });
});

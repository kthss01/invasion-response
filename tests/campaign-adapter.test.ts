import { describe, expect, it, vi } from 'vitest';
import { listResearch, newCampaign, type CampaignState } from '../src/meta';
import { defeatBriefing } from '../src/presentation/base/defeat';
import {
  buildLaunch,
  classTraitText,
  fillSlots,
  gunOptionBlocked,
  gunOptionLabel,
  gunStatsText,
  initialUiState,
  recommendedClasses,
  satelliteOrderBlocks,
  soldierGunName,
} from '../src/presentation/base/model';
import { RANK_XP } from '../src/content/classes';
import {
  bindBaseActions,
  campaignActions,
  campaignToBaseVm,
  campaignToDefeatView,
  baseActivity,
  completionNotices,
  splitCost,
} from '../src/presentation/base/campaignAdapter';

const fresh = (): CampaignState => newCampaign(2026);

describe('캠페인 → 기지 화면 뷰 모델', () => {
  const c = fresh();
  const vm = campaignToBaseVm(c, { notices: ['개량 완료: 정밀 회수 기법'] });

  it('명단·자원·작전·분대 크기를 그대로 옮긴다', () => {
    expect(vm.roster.map((s) => s.id)).toEqual(c.roster.map((s) => s.id));
    expect(vm.materials).toEqual(c.materials);
    expect(vm.missions.map((m) => m.id)).toEqual(c.missions.map((m) => m.id));
    expect(vm.squadSize).toBe(c.squadSize);
    expect(vm.threat).toBe(c.threat);
    expect(vm.threatMax).toBeGreaterThan(0);
    expect(vm.rankXp).toHaveLength(7);
    expect(vm.notices).toEqual(['개량 완료: 정밀 회수 기법']);
  });

  it('뷰 모델은 캠페인과 메모리를 공유하지 않는다 (화면이 고쳐도 캠페인 불변)', () => {
    vm.roster[0].name = '바뀐 이름';
    vm.materials.sample = -1;
    expect(c.roster[0].name).not.toBe('바뀐 이름');
    expect(c.materials.sample).not.toBe(-1);
  });

  it('기지 건설·개량 공방·무기 수치를 채운다', () => {
    expect(vm.base?.layout).toBe(c.base);
    expect(vm.base?.ctx.funds).toBeGreaterThanOrEqual(0);
    expect(vm.foundry).toHaveLength(16);
    expect(vm.engineers).toBeGreaterThan(0);
    expect(vm.weaponStats?.shotgun).toMatchObject({ magazine: 6, perShell: true });
    expect(vm.weaponStats?.sniper?.perShell).toBeUndefined();
    expect(vm.researchQueueMax).toBe(3);
  });

  it('장비 보유 수 = 재고 + 장착 중 (기본 장비는 무제한)', () => {
    const armorBasic = vm.armors.find((a) => a.id === 'armor_basic');
    expect(armorBasic?.owned).toBeNull();
    const grenade = vm.items.find((i) => i.id === 'grenade');
    const equipped = c.roster.filter((s) => s.loadout.items.includes('grenade')).length;
    expect(grenade?.owned).toBe((c.inventory.grenade ?? 0) + equipped);
  });

  it('연구 목록은 메타가 보이는 것만, 상태를 화면 상태로 바꾼다', () => {
    expect(vm.research.map((r) => r.id)).toEqual(listResearch(c).map((r) => r.def.id));
    for (const r of vm.research) expect(['locked', 'available', 'active', 'done']).toContain(r.state);
  });

  it('출격 입력을 조립할 수 있다 (화면 buildLaunch 와 호환)', () => {
    const ui = { ...initialUiState(vm), missionId: vm.missions[0].id };
    ui.slots = fillSlots(vm.roster, vm.squadSize, ui.slots);
    expect(buildLaunch(vm, ui)?.squad.length).toBeGreaterThan(0);
  });
});

const candidate = (): CampaignState['rescue']['candidates'][number] => ({ id: 's900', name: '시험 후보', background: 'nurse', aptitude: 'steady', willing: true, aim: 65, maxHp: 100, mobility: 220, will: 44, missionId: 'm', missionTitle: '시험', rescuedDay: 0, calmed: false });

describe('구조 후보 표시 (결정 50)', () => {
  it('입대 의사가 없거나 명단이 가득 차면 영입을 막는 사유를 보인다', () => {
    const c = fresh();
    c.rescue.candidates.push(candidate(), { ...candidate(), id: 's901', willing: false });
    const rows = campaignToBaseVm(c).rescue.candidates;
    expect(rows[0]).toMatchObject({ background: '간호사', aptitude: '침착함', enlistBlock: null });
    expect(rows[1].enlistBlock).toContain('원하지 않아');
    while (c.roster.length < 20) c.roster.push({ ...structuredClone(c.roster[0]), id: `f${c.roster.length}` });
    expect(campaignToBaseVm(c).rescue.candidates[0].enlistBlock).toContain('가득');
  });

  it('출격할 대원이 없어도 구조 요청에는 지원 대원과 함께 나갈 수 있다', () => {
    const c = fresh();
    c.missions.push({ id: 'rescue_x', kind: 'rescue', title: '구조 요청', region: '', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 1, origin: 'rescue' });
    for (const s of c.roster) s.status = 'wounded';
    const vm = campaignToBaseVm(c);
    expect(vm.rescue.support).toBe(4);
    const launch = buildLaunch(vm, { ...initialUiState(vm), missionId: 'rescue_x' })!;
    const r = campaignActions.launch(c, launch);
    expect(r.ok && r.launch.squad.length).toBe(4);
    expect(buildLaunch(vm, { ...initialUiState(vm), missionId: c.missions[0].id })).toBeNull();
  });
});

describe('화면 행동 → 메타 규칙', () => {
  it('영입: 새 캠페인 + 저장 필요, 입력 캠페인은 그대로', () => {
    const c = fresh();
    c.rescue.candidates.push(candidate());
    const n = c.roster.length;
    const r = campaignActions.enlist(c, 's900');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save).toBe(true);
    expect(r.campaign.roster.length).toBe(n + 1);
    expect(c.roster.length).toBe(n);
  });

  it('연구: 진행 중이 없으면 시작, 있으면 대기열에 추가', () => {
    let c = fresh();
    c.materials = { sample: 9999, alloy: 9999, core: 99 };
    c.stores = { ...c.stores, fragment: 99, rare: 99 };
    const avail = listResearch(c).filter((v) => v.status === 'available');
    expect(avail.length).toBeGreaterThanOrEqual(2);
    const a = campaignActions.research(c, avail[0].def.id);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    c = a.campaign;
    expect(c.research.active).toBe(avail[0].def.id);
    const b = campaignActions.research(c, avail[1].def.id);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.campaign.research.queue).toEqual([avail[1].def.id]);
    const row = campaignToBaseVm(b.campaign).research.find((r) => r.id === avail[1].def.id);
    expect(row?.note).toBe('대기열 1번');
  });

  it('진입 열쇠(관문 4 조건)는 연구 뒤 제작 목록에 나오고 재고는 1개까지', () => {
    const c = fresh();
    expect(campaignToBaseVm(c).crafts.find((x) => x.id === 'nest_key')).toMatchObject({ unlocked: false, max: 1, owned: 0 });
    const done = { ...c, research: { ...c.research, done: [...c.research.done, 'story:nest-key'] }, materials: { ...c.materials, sample: 100, alloy: 50 } };
    expect(campaignToBaseVm(done).crafts.find((x) => x.id === 'nest_key')?.unlocked).toBe(true);
    const r = campaignActions.craft(done, 'nest_key');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.campaign.inventory.nest_key).toBe(1);
    expect(campaignToBaseVm(r.campaign).crafts.find((x) => x.id === 'nest_key')).toMatchObject({ owned: 1, max: 1 });
    const again = campaignActions.craft(r.campaign, 'nest_key');
    expect(again.ok).toBe(false);
  });

  it('단면도 연출 입력과 격납고 요약 (결정 57·47)', () => {
    const c = fresh();
    const vm = campaignToBaseVm(c);
    expect(vm.hangar).toEqual({ interceptors: c.interceptors.length, pilots: c.pilots.length });
    expect(vm.base?.activity).toMatchObject({ research: c.research.active !== null, captives: 0 });
    const busy = { ...c, inventory: { ...c.inventory, 'captive:sectoid': 2 }, research: { ...c.research, active: 'x' } };
    expect(baseActivity(busy)).toMatchObject({ research: true, captives: 2 });
  });

  it('실패는 한국어 사유', () => {
    const c = fresh();
    const r = campaignActions.foundryStart(c, 'foundry:salvage');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.message.length).toBeGreaterThan(0);
    const bad = campaignActions.squadUpgrade(c, c.squadSize + 2);
    expect(bad.ok).toBe(false);
  });

  it('위성 제작 주문 (04 3.4): 뷰 모델·막힌 이유·주문 결과', () => {
    const c = fresh();
    const vm0 = campaignToBaseVm(c);
    const sat = vm0.satellites!;
    expect(sat.unitCost).toBe(100);
    expect(sat.days).toBe(12);
    expect(sat.stock).toBe(c.strategy.satelliteStock);
    // 막힌 이유는 메타 검사와 같다
    const blocks = satelliteOrderBlocks(sat, 1);
    const meta = campaignActions.orderSatellites(c, 1);
    expect(blocks.length === 0).toBe(meta.ok);
    if (!meta.ok) expect(meta.message.length).toBeGreaterThan(0);
    expect(satelliteOrderBlocks({ ...sat, engineers: 2, funds: 50 }, 1)).toEqual(['기술자 부족 (2/5명)', '자금 부족 (에너지 시료 50/100)']);
    expect(satelliteOrderBlocks({ ...sat, engineers: 9, funds: 150 }, 2)).toEqual(['자금 부족 (에너지 시료 150/200)']);
  });

  it('위성 제작 주문이 통과하면 자금이 줄고 주문이 생긴다', () => {
    const c = fresh();
    c.materials.sample = 1000;
    const eng = campaignToBaseVm(c).satellites!.engineers;
    const r = campaignActions.orderSatellites(c, 2);
    if (eng < 5) {
      expect(r.ok).toBe(false);
      return;
    }
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.campaign.materials.sample).toBe(800);
    const vm = campaignToBaseVm(r.campaign);
    expect(vm.satellites!.orders).toEqual([{ id: expect.any(Number), quantity: 2, daysLeft: 12, days: 12 }]);
    expect(r.notices[0]).toContain('위성 2기');
  });

  it('기지 굴착: 성공하면 공사 대기열, 이미 굴착한 칸은 사유 문구', () => {
    const c = fresh();
    c.materials.sample = 5000;
    const ok = campaignActions.excavate(c, 1, 4);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.campaign.base.jobs.length).toBeGreaterThan(c.base.jobs.length);
    // 이미 굴착한 칸 → 사유 문구 (기지 건설 shortageText)
    const no = campaignActions.excavate(c, 1, 2);
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.message).toContain('굴착');
  });

  it('출격: 메타 chooseMission 이 activeMission 을 저장하고 런 입력을 돌려준다', () => {
    const c = fresh();
    const vm = campaignToBaseVm(c);
    const ui = { ...initialUiState(vm), missionId: vm.missions[0].id };
    ui.slots = fillSlots(vm.roster, vm.squadSize, ui.slots);
    const launch = buildLaunch(vm, ui)!;
    const r = campaignActions.launch(c, launch);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.campaign.activeMission?.offer.id).toBe(launch.mission.id);
    expect(r.launch.squad.map((s) => s.id)).toEqual(launch.squad.map((s) => s.id));
  });

  it('시간 진행 알림 문구', () => {
    expect(
      completionNotices({
        researchCompleted: ['autopsy:chaser'],
        foundryCompleted: ['foundry:salvage'],
        baseEvents: [
          { kind: 'built', floor: 1, col: 4, facility: 'lab', day: 3, refund: 0 },
          { kind: 'excavated', floor: 1, col: 5, day: 3 },
        ],
      }),
    ).toEqual(['완공: 연구동', expect.stringMatching(/^연구 완료: .*잿빛 척후체/), '개량 완료: 정밀 회수 기법']);
  });

  it('비용 나누기: 기본 3종과 그 밖의 재료', () => {
    expect(splitCost({ sample: 10, 'specimen:chaser': 1, alloy: 0 })).toEqual({ cost: { sample: 10 }, items: [['specimen:chaser', 1]] });
  });
});

describe('BaseScreen 행동 묶음', () => {
  it('성공은 commit, 실패는 onError, 출격은 onLaunch', () => {
    let c = fresh();
    c.rescue.candidates.push(candidate());
    const commit = vi.fn((r: { campaign: CampaignState }) => {
      c = r.campaign;
    });
    const onError = vi.fn();
    const onLaunch = vi.fn();
    const actions = bindBaseActions({ getCampaign: () => c, commit, onError, onLaunch, onExit: () => {} });
    const n = c.roster.length;
    actions.rescue.enlist('s900');
    expect(commit).toHaveBeenCalledTimes(1);
    expect(c.roster.length).toBe(n + 1);
    actions.foundryStart?.('foundry:salvage');
    expect(onError).toHaveBeenCalledTimes(1);
    const vm = campaignToBaseVm(c);
    const ui = { ...initialUiState(vm), missionId: vm.missions[0].id };
    ui.slots = fillSlots(vm.roster, vm.squadSize, ui.slots);
    actions.launch(buildLaunch(vm, ui)!);
    expect(onLaunch).toHaveBeenCalledTimes(1);
    expect(actions.baseBuild?.advance).toBeUndefined();
  });
});

describe('캠페인 패배 화면 뷰 모델 (04 3.3)', () => {
  const lost = (): CampaignState => {
    const c = fresh();
    c.strategy.regions.slice(0, 7).forEach((r) => (r.left = true));
    c.strategy.lost = true;
    c.day = 95;
    c.missionsFlown = 11;
    c.ufosShotDown = 4;
    c.roster[0].kills = 9;
    const dead = c.roster.splice(1, 1)[0];
    c.memorial.push({ id: dead.id, name: dead.name, classId: dead.classId, rank: dead.rank, officer: false, kills: 5, missions: 3, missionId: 'm1', missionTitle: '작전 「시험」', missionNumber: 4 });
    return c;
  };

  it('지역 15곳·이탈 수·통계·추모를 옮기고 캠페인은 그대로', () => {
    const c = lost();
    const before = JSON.stringify(c);
    const v = campaignToDefeatView(c);
    expect(JSON.stringify(c)).toBe(before);
    expect(v.regions).toHaveLength(15);
    expect(v.regions.filter((r) => r.left)).toHaveLength(7);
    expect(v.regionsLeft).toBe(7);
    expect(v.regionsLeftLimit).toBe(7);
    expect(v.day).toBe(95);
    expect(v.months).toBe(3);
    expect(v.missionsFlown).toBe(11);
    expect(v.ufosShotDown).toBe(4);
    expect(v.storyTotal).toBe(7);
    expect(v.alienKills).toBe(c.roster.reduce((n, s) => n + s.kills, 0) + 5);
    expect(v.fallen).toEqual([expect.objectContaining({ kills: 5, lostIn: '작전 「시험」', missionNumber: 4 })]);
    expect(v.survivors).toBe(c.roster.length);
    expect(new Set(v.regions.map((r) => r.area)).size).toBe(5);
  });

  it('이사회 전문은 이탈 수와 날짜를 담는 고유 문구', () => {
    const lines = defeatBriefing({ regionsLeft: 7, day: 95 });
    expect(lines.length).toBeGreaterThanOrEqual(5);
    expect(lines.join('\n')).toContain('7곳');
    expect(lines.join('\n')).toContain('95일차');
  });
});

describe('총기 선택 (결정 35)', () => {
  it('뷰 모델: 대원마다 병과 총기 × 단계, 들고 있는 총 하나, 기본 총 재래식은 무한', () => {
    const c = fresh();
    const vm = campaignToBaseVm(c);
    const s = c.roster[0];
    const opts = vm.gunOptions![s.id];
    expect(opts.length).toBeGreaterThanOrEqual(3);
    expect(opts.filter((o) => o.equipped)).toHaveLength(1);
    const held = opts.find((o) => o.equipped)!;
    expect(held.stock).toBeNull();
    expect(held.name).toBe(soldierGunName(s));
    expect(opts.filter((o) => o.tier !== 'conventional').every((o) => !o.unlocked && gunOptionBlocked(o))).toBe(true);
  });

  it('총기 장착: 재고가 있으면 바뀌고 재고가 준다, 재고가 없으면 사유', () => {
    const c = fresh();
    const s = c.roster[0];
    const bad = campaignActions.equip(c, s.id, { slot: 'weapon', gun: 'carbine', tier: 'conventional' });
    expect(bad.ok).toBe(false);
    c.inventory.gun_carbine_conventional = 1;
    const r = campaignActions.equip(c, s.id, { slot: 'weapon', gun: 'carbine', tier: 'conventional' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const after = r.campaign.roster.find((x) => x.id === s.id)!;
    expect(after.loadout.gun).toBe('carbine');
    expect(r.campaign.inventory.gun_carbine_conventional ?? 0).toBe(0);
    expect(soldierGunName(after)).toBe('재래식 카빈');
    // 단계만 넘기는 예전 호출도 그대로 동작 (지금 총 유지)
    const same = campaignActions.equip(r.campaign, s.id, { slot: 'weapon', tier: 'conventional' });
    expect(same.ok).toBe(true);
  });

  it('표시 문구: 잠김·재고·수치', () => {
    const base = { gun: 'dmr', tier: 'laser', name: '레이저 지정사수 소총', desc: '', unlocked: true, equipped: false, stats: { damage: 20, fireInterval: 0.5, burst: 1, pellets: 1, magazine: 12, reloadTime: 2, range: 400, pierce: 0, borrowed: true } } as const;
    expect(gunOptionLabel({ ...base, stock: 2 })).toBe('레이저 지정사수 소총 (재고 2)');
    expect(gunOptionLabel({ ...base, stock: 0 })).toBe('레이저 지정사수 소총 (재고 없음)');
    expect(gunOptionBlocked({ ...base, stock: 0 })).toBe(true);
    expect(gunOptionBlocked({ ...base, stock: 0, equipped: true })).toBe(false);
    expect(gunOptionLabel({ ...base, stock: 2, unlocked: false })).toBe('레이저 지정사수 소총 (연구 필요)');
    expect(gunStatsText({ ...base.stats, pellets: 6, burst: 3, pierce: 1 })).toBe('피해 20×6 · 간격 0.5초 3점사 · 탄창 12 · 장전 2초 · 사거리 400 · 관통 1');
  });
});

describe('병과 선택 (결정 37)', () => {
  it('대기 대원·네 병과 카드·추천, 선택하면 일병·병과 총·알림', () => {
    const c = fresh();
    const s = c.roster[0];
    s.xp = RANK_XP[1];
    const vm = campaignToBaseVm(c);
    expect(vm.classChoice!.pending).toEqual([s.id]);
    expect(vm.classChoice!.options.map((o) => o.classId)).toEqual(['assault', 'heavy', 'sniper', 'support']);
    expect(vm.classChoice!.options.every((o) => o.guns.length >= 1 && o.trait.length > 0)).toBe(true);
    const r = campaignActions.chooseClass(c, s.id, 'sniper');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const after = r.campaign.roster.find((x) => x.id === s.id)!;
    expect(after.classId).toBe('sniper');
    expect(after.rank).toBe(1);
    expect(soldierGunName(after)).toBe('재래식 저격총');
    expect(r.notices[0]).toContain('저격병');
    expect(campaignToBaseVm(r.campaign).classChoice!.pending).toEqual([]);
    const again = campaignActions.chooseClass(r.campaign, s.id, 'heavy');
    expect(again.ok).toBe(false);
  });

  it('의무병은 일병 능력 2개(의무 장비 + 야전 지휘)를 카드와 알림에 모두 보인다 (결정 45)', () => {
    const c = fresh();
    const s = c.roster[0];
    s.xp = RANK_XP[1];
    const support = campaignToBaseVm(c).classChoice!.options.find((o) => o.classId === 'support')!;
    expect(support.abilities.map((a) => a.name)).toEqual(['의무 장비', '야전 지휘']);
    expect(campaignToBaseVm(c).classChoice!.options.find((o) => o.classId === 'sniper')!.abilities).toHaveLength(1);
    const r = campaignActions.chooseClass(c, s.id, 'support');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.notices[0]).toContain('의무병');
    expect(r.notices[0]).toContain('능력 획득: 의무 장비, 야전 지휘');
  });

  it('특성 문구와 추천 (모두 같으면 추천 없음)', () => {
    expect(classTraitText({ maxHp: 10, mobility: -20, defense: 5 })).toBe('체력 +10 · 기동 -20 · 방어 +5%');
    expect(classTraitText({ maxHp: 0, mobility: 0, defense: 0 })).toBe('보정 없음');
    expect(recommendedClasses({ a: 1, b: 0.5, c: 1 })).toEqual(['a', 'c']);
    expect(recommendedClasses({ a: 1, b: 1 })).toEqual([]);
  });
});

describe('협약 요청 납품·장교 훈련 과제 (04 3.6, 3.2)', () => {
  const withRequest = (have: number): CampaignState => {
    const c = fresh();
    c.materials.alloy = have;
    const region = c.strategy.regions.find((r) => !r.left)!;
    c.strategy.requests.push({ id: 'req_t', regionId: region.id, kind: 'item', key: 'alloy', quantity: 15, rewardFunds: 40, rewardStaff: { kind: 'engineers', count: 1 }, createdDay: c.day, expiresDay: c.day + 10 });
    return c;
  };

  it('요청 줄: 보유/필요·보상·남은 날, 부족하면 사유', () => {
    const row = campaignToBaseVm(withRequest(5)).councilRequests!.find((r) => r.id === 'req_t')!;
    expect(row.label).toContain('15');
    expect(row.have).toBe(5);
    expect(row.daysLeft).toBe(10);
    expect(row.rewardText).toContain('자금 +40');
    expect(row.block).toBe('보유 5/15');
    expect(campaignActions.fulfillRequest(withRequest(5), 'req_t').ok).toBe(false);
  });

  it('납품하면 재료가 줄고 요청이 사라지며 알림', () => {
    const c = withRequest(20);
    expect(campaignToBaseVm(c).councilRequests!.find((r) => r.id === 'req_t')!.block).toBeNull();
    const r = campaignActions.fulfillRequest(c, 'req_t');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.campaign.materials.alloy).toBe(5);
    expect(campaignToBaseVm(r.campaign).councilRequests!.some((x) => x.id === 'req_t')).toBe(false);
    expect(r.notices[0]).toContain('협약 요청 납품');
  });

  it('훈련 과제: 할인이 없으면 원래 비용, 유럽 권역 본부면 50%와 원래 비용 함께', () => {
    const plain = campaignToBaseVm(fresh()).trainings!;
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every((t) => t.baseCost === undefined)).toBe(true);
    const eu = campaignToBaseVm(newCampaign(2026, { hqRegion: 'eu-west' })).trainings!;
    const t = eu[0];
    expect(t.baseCost).toBeDefined();
    expect(t.cost.sample).toBeLessThan(t.baseCost!.sample!);
  });
});

describe('사격 방식·표적 우선순위 (결정 38·39)', () => {
  it('기본값: 총의 기본 사격 방식, 병과 기본 표적. 아이콘 도안은 모든 값에 있다', async () => {
    const { soldierFireMode, soldierFireModes, soldierTarget } = await import('../src/presentation/base/model');
    const { FIRE_MODE_IDS, TARGET_PRIORITY_IDS } = await import('../src/content/guns');
    const { TACTIC_ICON_KEYS } = await import('../src/presentation/base/tacticIcons');
    const s = fresh().roster[0];
    expect(soldierFireModes(s)).toContain(soldierFireMode(s));
    expect(soldierTarget(s)).toBe('nearest');
    expect([...TACTIC_ICON_KEYS.fire].sort()).toEqual([...FIRE_MODE_IDS].sort());
    expect([...TACTIC_ICON_KEYS.target].sort()).toEqual([...TARGET_PRIORITY_IDS].sort());
  });

  it('어댑터: 허용된 방식·표적은 저장, 총이 못 쓰는 방식은 사유', async () => {
    const { soldierFireMode, soldierTarget } = await import('../src/presentation/base/model');
    const c = fresh();
    const s = c.roster[0]; // 신병 돌격소총: 단발·3점사·연발
    const r = campaignActions.fireMode(c, s.id, 'auto');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(soldierFireMode(r.campaign.roster[0])).toBe('auto');
    const bad = campaignActions.fireMode(c, s.id, 'slug');
    expect(bad.ok).toBe(false);
    const t = campaignActions.targetPriority(r.campaign, s.id, 'cluster');
    expect(t.ok).toBe(true);
    if (!t.ok) return;
    expect(soldierTarget(t.campaign.roster[0])).toBe('cluster');
  });
});

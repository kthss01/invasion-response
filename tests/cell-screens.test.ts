// 기지 화면의 체력 칸 표시 (설계 17의 8절, 결정 91): 대원 칸이 전투와 같은지, 글이 규칙 수치를 따라가는지, 꺼진 상태는 그대로인지.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CAMPAIGN_RULES } from '../src/content/campaignRules';
import { ABILITIES } from '../src/content/classes';
import { abilityName, cellAbilityText, withCellText } from '../src/content/cellText';
import { FOUNDRY_PROJECTS } from '../src/content/foundry';
import { GENES } from '../src/content/genes';
import { ITEMS } from '../src/content/items';
import { MECH_ABILITIES } from '../src/content/mech';
import { chooseMission, listMissions, newCampaign, toDeployed, type CampaignState } from '../src/meta';
import { campaignToBaseVm, soldierLoadout } from '../src/presentation/base/campaignAdapter';
import { buildDebrief, woundCause } from '../src/presentation/base/debrief';
import { effectTexts } from '../src/presentation/base/facilityInfo';
import { createMockBase, createMockDebrief } from '../src/presentation/base/mock';
import { classTraitText } from '../src/presentation/base/model';
import { bodyCellsText, guardText, soldierCells } from '../src/presentation/cells/soldierCells';
import { RuleGuide } from '../src/presentation/guide/ruleGuide';
import { diffStats, loadoutStats } from '../src/presentation/loadout/model';
import { skillTreeModel, triggerText } from '../src/presentation/skilltree/model';
import { takeCellHit } from '../src/simulation/healthCells';
import { createRunState, type RunState } from '../src/simulation/state';
import { pinCampaignRules } from './campaign-rules-helper';
import { ok, rich } from './meta-helpers';

const DEFS = [...ABILITIES, ...MECH_ABILITIES, ...GENES, ...ITEMS, ...FOUNDRY_PROJECTS];
const base = (): CampaignState => rich(newCampaign(2026));

function launchRun(c: CampaignState): RunState {
  const offer = listMissions(c)[0];
  const r = ok(chooseMission(c, offer.id, c.roster.slice(0, 4).map((s) => s.id)));
  return createRunState(7, BALANCE, r.launch);
}

pinCampaignRules({ hpCells: true });
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('칸 규칙을 켠 기지 화면', () => {
  it('대원의 칸과 보호막이 실제로 출격했을 때와 같다 (방어구·소형 장비·피로)', () => {
    const c = base();
    const gear: [string, string[]][] = [['armor_basic', []], ['armor_reinforced', ['vest']], ['armor_alloy', ['carapace_plate']], ['armor_top', ['vest', 'medkit']]];
    gear.forEach(([armor, items], i) => {
      c.roster[i] = { ...c.roster[i], maxHp: [90, 130, 129, 171][i], fatigue: [0, 80, 0, 80][i], loadout: { ...c.roster[i].loadout, armor, items } };
    });
    const views = c.roster.slice(0, 4).map((s) => soldierCells(s)!);
    const run = launchRun(c);
    // 첫 스토리 작전은 모두에게 보호막을 더 준다
    const extra = run.launch.mission.story ? BALANCE.hpCells.ease.shield : 0;
    run.squad.forEach((s, i) => {
      expect(s.maxHp, `${i}번 칸`).toBe(views[i].cells);
      expect(s.cells!.shield, `${i}번 보호막`).toBe(Math.min(BALANCE.hpCells.shieldMax, views[i].shield + extra));
    });
    expect(new Set(views.map((v) => v.cells)).size).toBeGreaterThan(1);
  });

  it('기갑병의 칸도 출격 데이터로 잰다', () => {
    const c = base();
    c.roster[0] = { ...c.roster[0], enhance: { ...c.roster[0].enhance, mech: { suit: 2, picks: [], weaponTier: 'conventional', from: 'heavy' } } } as (typeof c.roster)[number];
    const d = toDeployed(c.roster[0]);
    if (!d.mech) return expect(d.mech).toBeDefined();
    expect(soldierCells(c.roster[0])!.cells).toBeGreaterThanOrEqual(BALANCE.hpCells.base + BALANCE.hpCells.suitCells[2]);
    expect(guardText(c.roster[0])).toContain('번에 한 번쯤');
  });

  it('바뀐 설명 어디에도 체력 수치(HP, 체력 %)와 피해 감소 비율이 남지 않는다', () => {
    // 적의 남은 HP 를 말하는 글은 그대로다 (적은 칸이 아니다)
    const enemyHp = ['sniper_finisher', 'mind_recoil', 'foundry:stun-plus'];
    for (const d of DEFS.filter((x) => !enemyHp.includes(x.id))) {
      const text = withCellText(d).description;
      expect(text, d.id).not.toMatch(/HP (?:−|-|\+)?\d|HP를|최대 HP|최대 체력|받는 피해 (?:−|-)|피해 감소|undefined|NaN/);
    }
  });

  it('글의 숫자는 규칙 데이터를 따라간다', () => {
    const medic = BALANCE.hpCells.medic as { interval: number };
    const old = medic.interval;
    try {
      medic.interval = 33;
      expect(cellAbilityText('support_medic_kit')!.description).toContain('33초마다');
    } finally {
      medic.interval = old;
    }
    expect(effectTexts({ maxHp: 20, damageReduction: 0.1 }, 'armor_alloy')).toEqual([`체력 +${BALANCE.hpCells.gear.armor_alloy.cells}칸`]);
  });

  it('장비 창은 칸과 보호막을 견준다', () => {
    const c = base();
    c.roster[0] = { ...c.roster[0], loadout: { ...c.roster[0].loadout, armor: 'armor_basic', items: [] } };
    const s = campaignToBaseVm(c).roster[0];
    const stats = loadoutStats(s);
    expect(stats.find((x) => x.key === 'maxHp')!.text).toMatch(/칸$/);
    expect(stats.some((x) => x.key === 'defense')).toBe(false);
    const diff = diffStats(s, { ...s, loadout: { ...s.loadout, armor: 'armor_top' } });
    expect(diff.find((x) => x.key === 'maxHp')?.delta).toBe('up');
    expect(diff.find((x) => x.key === 'shield')?.delta).toBe('up');
    expect(JSON.stringify(soldierLoadout(c, c.roster[0]))).not.toMatch(/최대 HP|피해 감소/);
  });

  it('의무병 갈래와 능력 이름이 칸 규칙의 것이다', () => {
    const c = base();
    c.roster[0] = { ...c.roster[0], classId: 'support', rank: 2, abilities: ['support_medic_kit'] };
    const text = JSON.stringify(skillTreeModel(campaignToBaseVm(c).roster[0]));
    expect(text).toContain('치료 드론');
    expect(text).toContain(abilityName('support_combat_stim'));
    for (const a of ABILITIES) expect(triggerText(a), a.id).not.toMatch(/HP/);
  });

  it('구조 후보의 체력과 병과 특성도 칸으로 말한다', () => {
    expect(bodyCellsText(100)).toBe('3칸');
    expect(classTraitText({ maxHp: 10, mobility: 0, defense: 5 })).not.toMatch(/%|\+10/);
  });

  it('귀환 보고: 잃은 칸과 다친 까닭', () => {
    const d = createMockDebrief(createMockBase());
    const v = buildDebrief(d.report, d.mission, d.before, d.after, d.loot);
    expect(v.soldiers.every((s) => s.cells)).toBe(true);
    expect(v.soldiers.find((s) => s.outcome === 'wounded')!.woundCause).toBeTruthy();
    expect(v.soldiers.find((s) => s.outcome !== 'wounded')!.woundCause).toBeUndefined();
    expect(woundCause({ downedCount: 0 })).toBe('마지막 1칸까지 몰렸다');
    expect(woundCause({ downedCount: 2 })).toBe('2번 쓰러졌다');
  });
});

describe('규칙을 끈 기지 화면', () => {
  it('정의와 표시가 그대로다', () => {
    CAMPAIGN_RULES.hpCells = false;
    for (const d of DEFS) expect(withCellText(d)).toBe(d);
    const s = base().roster[0];
    expect(soldierCells(s)).toBeNull();
    expect(loadoutStats(campaignToBaseVm(base()).roster[0]).map((x) => x.key)).toContain('defense');
  });
});

describe('새 규칙 안내 무전', () => {
  it('처음 맞을 때 한 번씩만 나오고, 본 뒤의 다른 작전에서는 나오지 않는다', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    CAMPAIGN_RULES.survivorShift = true;
    const run = launchRun(base());
    const guide = new RuleGuide();
    guide.start(run);
    expect(guide.lines(run, [])).toEqual([]); // 본부의 첫 무전이 먼저다
    run.time = 5;
    expect(guide.lines(run, [])[0]).toContain('분대 레벨');
    const s = run.squad[0];
    s.cells!.shield = 0;
    s.hp = 2;
    s.cells!.guard = 0;
    run.events.length = 0;
    takeCellHit(run, s, 1, false);
    const said = guide.lines(run, run.events);
    expect(said).toHaveLength(2);
    expect(said[1]).toContain('다쳐서');
    expect(guide.lines(run, run.events)).toEqual([]);
    // 스토리 첫 작전이 아니면 저장된 기록을 따른다
    const next = { ...run, launch: { ...run.launch, mission: { ...run.launch.mission, story: false } } } as RunState;
    const again = new RuleGuide();
    again.start(next);
    expect(again.lines(next, run.events)).toEqual([]);
    again.start(null);
    expect(again.lines(run, run.events)).toEqual([]);
  });

  it('규칙이 꺼진 작전에서는 아무 말도 하지 않는다', () => {
    Object.assign(CAMPAIGN_RULES, { hpCells: false, survivorShift: false });
    const run = launchRun(base());
    const guide = new RuleGuide();
    guide.start(run);
    expect(guide.lines(run, [])).toEqual([]);
  });
});

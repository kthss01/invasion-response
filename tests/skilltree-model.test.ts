// 스킬 트리 표시 모델 (결정 54, 07 9.3): 칸 상태·미리보기·총기 궁합·바뀌는 수치·처음 고를 칸
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { ABILITIES, COMBAT_CLASSES, MAX_RANK } from '../src/content/classes';
import { GUNS } from '../src/content/guns';
import { newCampaign } from '../src/meta';
import {
  abilityDetail,
  defaultSelection,
  gunFitView,
  rankDetails,
  skillTreeModel,
  statChanges,
  treeAbilityIds,
  triggerText,
  type SkillTreeSubject,
} from '../src/presentation/skilltree/model';
import type { SoldierRecord } from '../src/squad/contract';
import { pinCampaignRules } from './campaign-rules-helper';

function soldier(patch: Partial<SoldierRecord>): SoldierRecord {
  const s = structuredClone(newCampaign(7).roster[0]);
  Object.assign(s, patch);
  return s;
}

const states = (m: ReturnType<typeof skillTreeModel>) =>
  Object.fromEntries(m!.columns.flatMap((c) => c.cells.map((x) => [x.ability.id, x.state])));

describe('skillTreeModel', () => {
  it('저격병 병장: 고름·안 고름·지금 고를 수 있음·잠김', () => {
    const s = soldier({ classId: 'sniper', rank: 3, abilities: ['sniper_marksman', 'sniper_mark'] });
    const m = skillTreeModel(s)!;
    const st = states(m);
    expect(m.preview).toBe(false);
    expect(m.soldierId).toBe(s.id);
    expect(m.columns).toHaveLength(MAX_RANK);
    expect(st.sniper_marksman).toBe('chosen');
    expect(st.sniper_mark).toBe('chosen');
    expect(st.sniper_close_guard).toBe('skipped');
    expect(m.pendingRank).toBe(3);
    expect(m.available).toHaveLength(2);
    for (const id of m.available) expect(st[id]).toBe('available');
    expect(m.columns.slice(3).every((c) => c.cells.every((x) => x.state === 'locked'))).toBe(true);
  });

  it('두 계급을 밀린 대원: 낮은 계급만 지금 고르고, 위 계급은 대기', () => {
    const s = soldier({ classId: 'heavy', rank: 3, abilities: ['heavy_pinning_fire'] });
    const m = skillTreeModel(s)!;
    expect(m.pendingRank).toBe(2);
    const r3 = m.columns[2].cells.map((x) => x.state);
    expect(r3).toEqual(['queued', 'queued']);
    expect(m.columns[1].cells.map((x) => x.state)).toEqual(['available', 'available']);
  });

  it('고정 계급은 일병뿐이다. 소령도 두 갈래 중 하나를 고른다 (19 문서 2.3절)', () => {
    const s = soldier({ classId: 'assault', rank: 7, abilities: ['assault_close_quarters', 'assault_slug', 'assault_rapid_blast', 'assault_dragon_breath', 'assault_buckshot', 'assault_frenzy'] });
    const m = skillTreeModel(s)!;
    expect(m.columns.map((c) => c.fixed)).toEqual([true, false, false, false, false, false, false]);
    expect(m.columns[0].cells).toHaveLength(1);
    expect(m.pendingRank).toBe(7);
    expect(m.available).toEqual(['assault_spearhead', 'assault_guardian']);
    for (const c of m.columns.filter((x) => !x.fixed)) {
      expect(c.cells.map((x) => x.ability.line)).toEqual([0, 1]);
    }
  });

  it('병과 선택 미리보기: 모든 칸 잠김, 고를 칸 없음, 병과 기본 총', () => {
    const rookie = soldier({ classId: 'rookie', rank: 0, abilities: [] });
    for (const cls of COMBAT_CLASSES) {
      const m = skillTreeModel(rookie, cls)!;
      expect(m.preview).toBe(true);
      expect(m.soldierId).toBeNull();
      expect(m.available).toEqual([]);
      expect(m.columns.every((c) => c.cells.every((x) => x.state === 'locked'))).toBe(true);
      // 트리에 그 병과 능력이 모두 한 번씩 들어간다
      const ids = m.columns.flatMap((c) => c.cells.map((x) => x.ability.id)).sort();
      expect(ids).toEqual(treeAbilityIds(cls).sort());
    }
    expect(skillTreeModel(rookie)).toBeNull();
  });

  it('처음 상세에 보일 능력: 고를 칸 → 최근 능력 → 일병 능력', () => {
    const pending = skillTreeModel(soldier({ classId: 'sniper', rank: 3, abilities: ['sniper_marksman', 'sniper_mark'] }))!;
    expect(defaultSelection(pending)).toBe(pending.available[0]);
    const done = skillTreeModel(soldier({ classId: 'sniper', rank: 2, abilities: ['sniper_marksman', 'sniper_close_guard'] }))!;
    expect(defaultSelection(done)).toBe('sniper_close_guard');
    const preview = skillTreeModel(soldier({ classId: 'rookie', rank: 0, abilities: [] }), 'heavy')!;
    expect(defaultSelection(preview)).toBe(preview.columns[0].cells[0].ability.id);
  });
});

describe('능력 상세', () => {
  const find = (id: string) => ABILITIES.find((a) => a.id === id)!;

  it('발동 문구: 항상 / 쿨다운 / 작전당 횟수', () => {
    expect(triggerText(find('sniper_pierce'))).toBe('항상 켜짐');
    expect(triggerText(find('assault_counter'))).toContain('초마다');
    expect(triggerText(find('assault_counter'))).toContain('피격될 때');
    for (const a of ABILITIES) expect(triggerText(a)).not.toContain('undefined');
  });

  it('총기 궁합: 잘 맞음 / 효과 없음 / 무관', () => {
    expect(gunFitView(find('assault_buckshot'), 'pumpShotgun').fit).toBe('good');
    expect(gunFitView(find('heavy_spin_up'), 'hmg').fit).toBe('good');
    expect(gunFitView(find('heavy_spin_up'), 'pumpShotgun').fit).toBe('none');
    expect(gunFitView(find('sniper_pierce'), 'sniperRifle').fit).toBe('any');
  });

  it('바뀌는 수치: 사거리·산탄 알 수는 지금 총 기준, 피해는 지금 무기 단계 기준', () => {
    const s: SkillTreeSubject = soldier({ classId: 'sniper', rank: 3, abilities: [] });
    const range = statChanges(find('heavy_long_barrel'), s, 'hmg').find((c) => c.label === '사거리')!;
    expect(Number(range.to)).toBeGreaterThan(Number(range.from));
    // 알 수를 늘리는 능력은 넓은 살포뿐이다 (18 문서 1.1: 대구경 산탄은 굵은 알로 바뀌었다)
    const many = statChanges(find('assault_wide_spread'), s, 'pumpShotgun');
    expect(many.some((c) => c.label === '산탄 알 수')).toBe(true);
    // 산탄이 없는 총이면 산탄 알 수 줄을 보이지 않는다
    expect(statChanges(find('assault_wide_spread'), s, 'sniperRifle').some((c) => c.label === '산탄 알 수')).toBe(false);
    // 행동이 바뀌는 능력은 abilityFx 를 읽는다. 칸 규칙에서는 누구나 맞으면 조금 밀어내므로 그 값과 견준다 (18 문서 1.1)
    const { counter } = BALANCE.abilityFx;
    const { push } = BALANCE.hpCells;
    expect(statChanges(find('assault_counter'), { ...s, loadout: { ...s.loadout, weaponTier: 'pulse' } }, 'pumpShotgun')).toEqual([
      { label: '맞을 때 밀어내는 반경', from: String(push.radius), to: String(counter.radius) },
      { label: '맞을 때 밀어내는 거리', from: String(push.dist), to: String(counter.push) },
      { label: '밀려난 적이 받는 피해', from: '없음', to: String(Math.round(counter.damage * BALANCE.weaponTiers.pulse.damageMul)) },
    ]);
    const { closeBlast } = BALANCE.acts;
    expect(statChanges(find('assault_rapid_blast'), s, 'pumpShotgun')).toEqual([{ label: '근접 제압', from: `${closeBlast.shots}발`, to: `${closeBlast.rapid}발` }]);
  });

  describe.each([true, false])('칸 규칙 %s', (hpCells) => {
    pinCampaignRules({ hpCells });
    it('병과가 드는 어느 총이든 모든 능력에 바뀌는 수치가 있고 전과 후가 다르다. 칸 규칙에서는 HP 수치를 말하지 않는다', () => {
      for (const a of ABILITIES) {
        for (const gun of GUNS.filter((g) => g.classes.includes(a.classId))) {
          const rows = statChanges(a, soldier({ classId: a.classId, rank: 7, abilities: [] }), gun.id);
          expect(rows.length, a.id).toBeGreaterThan(0);
          expect(new Set(rows.map((r) => r.label)).size, a.id).toBe(rows.length);
          for (const r of rows) {
            expect(r.from, `${a.id} ${gun.id} ${r.label}`).not.toBe(r.to);
            expect(`${r.label} ${r.from} ${r.to}`, a.id).not.toMatch(hpCells ? /HP|undefined|NaN/ : /undefined|NaN/);
          }
        }
      }
    });
  });

  it('abilityDetail: 갈래 이름과 상태', () => {
    const s = soldier({ classId: 'sniper', rank: 3, abilities: ['sniper_marksman', 'sniper_pierce'] });
    const m = skillTreeModel(s)!;
    const d = abilityDetail(m, s, 'sniper_stagger')!;
    expect(d.state).toBe('skipped');
    expect(d.lineName).toBe('감시 갈래');
    expect(abilityDetail(m, s, 'sniper_marksman')!.lineName).toContain('고정');
    expect(abilityDetail(m, s, 'no_such')).toBeNull();
  });

  it('rankDetails: 한 계급의 능력을 갈래 순서로 모은다. 일병은 하나, 나머지는 둘', () => {
    const s = soldier({ classId: 'sniper', rank: 3, abilities: ['sniper_marksman', 'sniper_mark'] });
    const m = skillTreeModel(s)!;
    const r3 = rankDetails(m, s, 'sniper_stagger')!;
    expect(r3).toMatchObject({ rank: 3, fixed: false });
    expect(r3.details.map((d) => [d.ability.id, d.state])).toEqual([['sniper_pierce', 'available'], ['sniper_stagger', 'available']]);
    // 지금 고를 두 능력에는 전문화 전망이 붙는다
    expect(r3.details.every((d) => d.mastery !== undefined)).toBe(true);
    expect(rankDetails(m, s, 'sniper_marksman')).toMatchObject({ rank: 1, fixed: true, details: [{ state: 'chosen' }] });
    expect(rankDetails(m, s, 'sniper_all_guard')!.details.map((d) => d.ability.id)).toEqual(['sniper_chain_shot', 'sniper_all_guard']);
    expect(rankDetails(m, s, 'no_such')).toBeNull();
  });

  describe('갈래 전문화 (18 문서 1.2)', () => {
    const breach = ['assault_close_quarters', 'assault_slug', 'assault_rapid_blast', 'assault_dragon_breath', 'assault_buckshot'];

    it('눈금: 고른 갈래 능력 수와 단계 (4개 1단계, 5개 2단계). 미리보기는 0', () => {
      const m = skillTreeModel(soldier({ classId: 'assault', rank: 5, abilities: breach }))!;
      expect(m.gauges.map((g) => [g.count, g.stage, g.title])).toEqual([[4, 1, '돌파 전문'], [0, 0, '방호 전문']]);
      const all = skillTreeModel(soldier({ classId: 'assault', rank: 6, abilities: [...breach, 'assault_frenzy'] }))!;
      expect(all.gauges[0]).toMatchObject({ count: 5, stage: 2 });
      expect(skillTreeModel(soldier({ classId: 'rookie', rank: 0, abilities: [] }), 'sniper')!.gauges.map((g) => g.count)).toEqual([0, 0]);
    });

    it('고르면 어떻게 되는가: 단계가 오르면 칭호를 말하고, 닿을 수 없으면 그렇게 말한다', () => {
      const s = soldier({ classId: 'assault', rank: 6, abilities: breach });
      const m = skillTreeModel(s)!;
      expect(abilityDetail(m, s, 'assault_frenzy')!.mastery).toEqual({ text: '이 갈래 5개째 — 돌파 전문 2단계', gain: true, stage: 2 });
      expect(abilityDetail(m, s, 'assault_hold_on')!.mastery).toMatchObject({ gain: false, stage: 0 });
      expect(abilityDetail(m, s, 'assault_hold_on')!.mastery!.text).toContain('전문화는 없다');
      // 이미 고른 능력과 고정 능력에는 없다
      expect(abilityDetail(m, s, 'assault_rapid_blast')!.mastery).toBeUndefined();
      const early = soldier({ classId: 'assault', rank: 3, abilities: breach.slice(0, 2) });
      expect(abilityDetail(skillTreeModel(early)!, early, 'assault_rapid_blast')!.mastery).toEqual({ text: '이 갈래 2개째 — 2개 더 고르면 돌파 전문', gain: false, stage: 0 });
    });
  });
});

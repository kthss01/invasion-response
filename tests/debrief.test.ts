import { describe, expect, it } from 'vitest';
import { itemName } from '../src/content/content';
import { sortiePoints } from '../src/content/squadLevels';
import { buildDebrief, formatAccuracy, growthParts, pickHighlights } from '../src/presentation/base/debrief';
import { DEBRIEF_PREVIEWS, debriefPreviewView } from '../src/presentation/base/debriefPreview';
import { createMockBase, createMockDebrief } from '../src/presentation/base/mock';
import type { RankIndex } from '../src/squad/contract';

describe('디브리핑 보기 (작전 보고 + 명단 → 대원별 기록)', () => {
  const vm = createMockBase();
  const d = createMockDebrief(vm);
  const view = buildDebrief(d.report, d.mission, d.before, d.after, d.loot);

  it('출격 대원마다 처치·명중률·쓰러짐·피해를 담는다', () => {
    expect(view.soldiers).toHaveLength(5);
    const first = view.soldiers[0];
    expect(first.kills).toBe(61);
    expect(first.accuracy).toBeCloseTo(301 / 420);
    expect(formatAccuracy(first.accuracy)).toBe('72%');
    // 사격이 없으면 명중률은 비어 있다 (0% 와 구분)
    const carrier = view.soldiers[4];
    expect(carrier.accuracy).toBeNull();
    expect(formatAccuracy(carrier.accuracy)).toBe('—');
  });

  it('분대 합계: 처치 합, 사격 가중 명중률, 부상·전사·진급 수', () => {
    expect(view.totals.kills).toBe(61 + 34 + 48 + 9 + 0);
    expect(view.totals.accuracy).toBeCloseTo((301 + 97 + 352 + 51) / (420 + 118 + 640 + 96));
    expect(view.totals.kia).toBe(1);
    expect(view.totals.wounded).toBe(1);
    expect(view.totals.promoted).toBe(1); // 신병은 진급하지 않고 병과 선택 대기 (결정 37)
  });

  it('진급·병과 선택 대기·경험치는 작전 전후 명단 비교로 구한다', () => {
    const heavy = view.soldiers[2];
    expect(heavy.promotedTo).toBe(d.before[2].rank + 1);
    expect(heavy.newClass).toBeNull();
    expect(heavy.classChoiceReady).toBe(false);
    // 결정 37: 신병은 일병 경험치를 채워도 진급하지 않고 병영에서 병과를 고른다
    const rookie = view.soldiers[4];
    expect(rookie.promotedTo).toBeNull();
    expect(rookie.classId).toBe('rookie');
    expect(rookie.newClass).toBeNull();
    expect(rookie.classChoiceReady).toBe(true);
    expect(view.soldiers[0].xpGained).toBe(140);
    expect(view.soldiers[1].woundMissions).toBe(2);
  });

  it('진급으로 자동 얻은 고정 능력은 여러 개라도 모두 이름으로 보인다 (결정 45)', () => {
    const after = d.after.map((s, i) => (i === 2 ? { ...s, abilities: [...s.abilities, 'support_medic_kit', 'support_field_command'] } : s));
    const v = buildDebrief(d.report, d.mission, d.before, after, d.loot);
    expect(v.soldiers[2].grantedAbilities).toEqual(['의무 장비', '야전 지휘']);
    expect(v.soldiers[0].grantedAbilities).toEqual([]);
  });

  it('전사자는 작전 후 명단에 없어도 기록되고, 진급·경험치는 비운다', () => {
    const kia = view.soldiers[3];
    expect(kia.outcome).toBe('kia');
    expect(kia.promotedTo).toBeNull();
    expect(kia.xpGained).toBeNull();
  });

  it('작전 후 명단 없이도 만들 수 있다 (진급 정보만 빠짐)', () => {
    const v = buildDebrief(d.report, d.mission, d.before);
    expect(v.soldiers.every((s) => s.promotedTo === null && s.xpGained === null)).toBe(true);
    expect(v.totals.kills).toBe(view.totals.kills);
  });

  it('전리품 나눔이 없으면 보고서 재료(0보다 큰 것)를 모두 확보분으로 본다', () => {
    const v = buildDebrief(d.report, d.mission, d.before);
    expect(v.loot.secured).toEqual([
      ['sample', 84],
      ['alloy', 12],
    ]);
    expect(v.loot.recovered).toEqual([]);
  });

  it('결정 27 회수 규칙: 성공 = 확보 + 회수반, 철수 = 확보만, 전멸 = 없음', () => {
    expect(view.loot.secured).toContainEqual(['specimen:chaser', 1]);
    expect(view.loot.recovered).toContainEqual(['rare', 1]);
    const aborted = buildDebrief({ ...d.report, outcome: 'aborted' }, d.mission, d.before, d.after, d.loot);
    expect(aborted.loot.secured.length).toBeGreaterThan(0);
    expect(aborted.loot.recovered).toEqual([]);
    const failed = buildDebrief({ ...d.report, outcome: 'failed' }, d.mission, d.before, d.after, d.loot);
    expect(failed.loot.secured).toEqual([]);
    expect(failed.loot.recovered).toEqual([]);
  });

  it('출격 당시 기록과 얻은 능력의 ID 를 함께 담는다 (장면 띠의 전신, 능력 아이콘)', () => {
    expect(view.soldiers.map((s) => s.record)).toEqual(d.before);
    const after = d.after.map((s, i) => (i === 2 ? { ...s, abilities: [...s.abilities, 'support_medic_kit'] } : s));
    expect(buildDebrief(d.report, d.mission, d.before, after, d.loot).soldiers[2].grantedAbilityIds).toEqual(['support_medic_kit']);
  });

  it('재료 키 표시명', () => {
    expect(itemName('fragment')).toBe('무기 파편');
    expect(itemName('specimen:chaser')).toBe('잿빛 척후체 유해');
    expect(itemName('craft:ufo-power')).toBe('비행체 동력 장치');
    expect(itemName('unknown-key')).toBe('unknown-key');
  });
});

describe('귀환 결과: 눈에 띈 한 가지', () => {
  const s = (id: string, kills: number, shotsFired: number, shotsHit: number, damageTaken = 0, downedCount = 0, outcome: 'ok' | 'wounded' | 'kia' = 'ok') => ({
    id, kills, shotsFired, downedCount, damageTaken, outcome, accuracy: shotsFired > 0 ? shotsHit / shotsFired : null,
  });

  it('가장 많이 처치 → 가장 잘 맞힘 → 무피해 → 끝까지 버팀 → 다시 일어섬 순서로, 대원마다 하나씩만 준다', () => {
    const marks = pickHighlights([
      s('kill', 90, 400, 200, 1),
      s('aim', 40, 100, 95, 1),
      s('clean', 30, 20, 10),
      s('tank', 10, 20, 10, 3),
      s('up', 5, 20, 10, 2, 1, 'wounded'),
      s('none', 0, 0, 0, 1),
    ]);
    expect(Object.fromEntries(marks)).toEqual({ kill: 'kills', aim: 'aim', clean: 'untouched', tank: 'anchor', up: 'stoodUp' });
  });

  it('가장 많이 처치한 대원이 명중률도 가장 높으면 명사수는 다음 대원에게 간다', () => {
    const marks = pickHighlights([s('a', 90, 100, 99), s('b', 40, 100, 80), s('c', 1, 10, 10)]);
    expect(marks.get('a')).toBe('kills');
    expect(marks.get('b')).toBe('aim');
    // 30발 못 쏜 대원은 명중률로 견주지 않는다
    expect(marks.has('c')).toBe(false);
  });

  it('혼자 나갔거나 아무도 맞지 않은 작전에는 견줄 것이 없다', () => {
    expect(pickHighlights([s('solo', 50, 100, 90)]).size).toBe(0);
    const marks = pickHighlights([s('a', 9, 10, 5), s('b', 4, 10, 5)]);
    expect([...marks.values()]).toEqual(['kills']);
  });

  it('전사자도 가장 많이 처치했으면 표시된다. 걸어서 돌아오지 못한 대원은 버팀·무피해가 아니다', () => {
    const marks = pickHighlights([s('dead', 80, 10, 5, 4, 2, 'kia'), s('hurt', 10, 10, 5, 3, 0, 'wounded'), s('ok', 5, 10, 5, 1)]);
    expect(Object.fromEntries(marks)).toEqual({ dead: 'kills', ok: 'anchor' });
  });

  it('보기를 만들 때 대원 줄에 붙는다', () => {
    const d = createMockDebrief(createMockBase());
    const view = buildDebrief(d.report, d.mission, d.before, d.after, d.loot);
    expect(view.soldiers.map((x) => x.highlight)).toEqual(['kills', 'aim', 'anchor', undefined, undefined]);
  });
});

describe('귀환 결과: 분대의 성장과 첫 장교', () => {
  const d = createMockDebrief(createMockBase());
  const squad = { name: '1분대', sorties: 1, successes: 1, kills: 0, benefit: true, emblem: 'spark', specialty: 'battery', mixed: false } as const;
  const growth = (gained: number) => ({ squadId: 'q1', gained, pointsBefore: 20, pointsAfter: 20 + gained, levelBefore: 1, levelAfter: 2 });

  it('이번 점수의 내역 = 분대 레벨(상한 30) + 성공 10, 실패·섞임은 절반 (squadLevels.sortiePoints 와 같은 셈)', () => {
    for (const [outcome, level, mixed] of [['success', 12, false], ['success', 44, false], ['failed', 15, false], ['aborted', 9, true], ['failed', 21, true]] as const) {
      const view = buildDebrief({ ...d.report, outcome, squadLevel: level }, d.mission, d.before, d.after, d.loot);
      const gained = sortiePoints({ battleLevel: level, outcome, mixed });
      view.squad = { ...squad, mixed, growth: growth(gained) };
      const p = growthParts(view)!;
      expect(p.gained).toBe(gained);
      let sum = (p.battle ?? 0) + p.success;
      for (let i = 0; i < p.halved.length; i++) sum *= 0.5;
      expect(Math.floor(sum)).toBe(gained);
      expect(p.halved).toEqual([...(outcome === 'failed' ? ['failed'] : []), ...(mixed ? ['mixed'] : [])]);
    }
  });

  it('점수가 늘지 않았거나 분대 없이 나갔으면 내역이 없다', () => {
    const view = buildDebrief(d.report, d.mission, d.before, d.after, d.loot);
    expect(view.squadLevel).toBeUndefined();
    expect(growthParts(view)).toBeNull();
    view.squad = { ...squad };
    expect(growthParts(view)).toBeNull();
  });

  it('이번 작전으로 처음 장교가 된 대원에게만 지휘 명령을 알린다 (기갑 > 감응 > 병과)', () => {
    const before = d.before.map((x, i) => ({ ...x, classId: 'sniper' as const, rank: (i === 0 ? 3 : i === 1 ? 4 : 3) as RankIndex }));
    const after = before.filter((_, i) => i !== 3).map((x, i) => ({ ...x, rank: (i === 0 ? 4 : i === 1 ? 5 : 3) as RankIndex }));
    const view = buildDebrief(d.report, d.mission, before, after, d.loot);
    expect(view.soldiers[0].officerOrder).toBe('order_focus');
    // 이미 장교였던 대원의 진급과 병사의 진급에는 알리지 않는다
    expect(view.soldiers[1].officerOrder).toBeUndefined();
    expect(view.soldiers[2].officerOrder).toBeUndefined();
    const mech = after.map((x, i) => (i === 0 ? { ...x, enhance: { mech: { suit: 1 as const, picks: [], weaponTier: 'conventional' as const } } } : x));
    expect(buildDebrief(d.report, d.mission, before, mech, d.loot).soldiers[0].officerOrder).toBe('order_cover');
  });
});

describe('귀환 결과: 격추로 생긴 회수 작전', () => {
  const d = createMockDebrief(createMockBase());

  it('머리의 작전 종류는 어디서 온 작전인지를 먼저 적는다 (지구본의 핀과 같은 이름)', () => {
    const kind = (origin?: 'crash' | 'debris' | 'terror') => buildDebrief(d.report, { ...d.mission, kind: 'recover', ...(origin ? { origin } : {}) }, d.before).missionKind;
    expect(kind('debris')).toBe('잔해 회수');
    expect(kind('crash')).toBe('추락지 회수');
    // 그 밖의 작전은 전과 같이 작전 종류다
    expect(kind('terror')).toBe(kind());
  });

  it('잔해 지대 미리보기는 필요한 수보다 더 모은 조각을 담는다', () => {
    const view = debriefPreviewView('debris');
    expect(view.missionKind).toBe('잔해 회수');
    expect(view.pieces).toEqual({ found: 7, need: 5, total: 9, scattered: true });
    expect(debriefPreviewView('full').pieces).toBeUndefined();
  });
});

describe('귀환 결과 미리보기 상황 (개발용)', () => {
  it('상황마다 보기가 만들어지고, 분대가 있으면 점수 내역이 맞는다', () => {
    for (const id of DEBRIEF_PREVIEWS) {
      const view = debriefPreviewView(id);
      expect(view.soldiers.length).toBeGreaterThan(0);
      expect(view.soldiers.every((x) => x.record)).toBe(true);
      const p = growthParts(view);
      if (id === 'bare') expect(view.squad).toBeUndefined();
      else expect(p?.gained).toBe(sortiePoints({ battleLevel: view.squadLevel, outcome: view.outcome, mixed: view.squad!.mixed }));
    }
  });
});

// 분대 초상화 HUD 뷰 모델(squadBarModel) 단위 테스트: 계급 = 레벨, 분대장, 쓰러짐·업힘·전사, 능력 쿨다운, 장비 횟수, 장전 선택적 읽기.
import { describe, expect, it } from 'vitest';
import { detectTrigger, squadBarModel, type AbilityIcon } from '../src/presentation/hud/squadBarModel';
import { readAmmo } from '../src/presentation/squadPoseInput';
import { quietBalance, soldier, squadRun } from './helpers';

function run() {
  return squadRun(quietBalance(), [
    soldier({ id: 'a', name: '가', classId: 'heavy', rank: 2, abilities: ['heavy_wide_blast'], items: ['grenade'] }),
    soldier({ id: 'b', name: '나', classId: 'support', rank: 5 }),
    soldier({ id: 'c', name: '다', classId: 'sniper', rank: 3, abilities: ['sniper_pierce', 'sniper_far_sight', 'sniper_steady_hand', 'sniper_priority', 'sniper_twin_shot'] }),
  ]);
}

describe('분대 HUD 뷰 모델', () => {
  it('대원마다 카드: 계급명·병과·처치 수, 분대장은 가장 높은 계급', () => {
    const m = squadBarModel(run());
    expect(m.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(m[0].rankName).toBe('상병');
    expect(m[1].officer).toBe(true);
    expect(m.map((x) => x.leader)).toEqual([false, true, false]);
    expect(m[1].command).toMatch(/분대장 지휘/);
    expect(m[0].command).toBeNull();
    expect(m[0].kills).toBe(0);
  });

  it('1계급 행동이 없으면 병과 보조 행동(로켓)이 첫 아이콘, kitTimer 로 쿨다운, 능력은 최대 4개', () => {
    const st = run();
    st.squad[0].kitTimer = st.balance.classKits.rocket.interval / 2;
    const m = squadBarModel(st);
    expect(m[0].abilities[0].id).toBe('kit_rocket');
    expect(m[0].abilities[0].ready).toBeCloseTo(0.5);
    expect(m[0].abilities[1].ready).toBeNull();
    expect(m[2].abilities).toHaveLength(4);
    expect(m[1].abilities[0].id).toBe('kit_heal');
  });

  it('능력 순서는 hudAbilities(쿨다운·횟수 먼저), 시뮬레이션 AbilityHudState 가 있으면 그 값을 쓴다', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'x', classId: 'assault', rank: 6, abilities: ['assault_breach_fire', 'assault_close_quarters', 'assault_hold_on'] })]);
    let m = squadBarModel(st)[0].abilities;
    // 발동 능력이 먼저(계급 높은 순: 버티기 6 → 돌입 1), 그다음 패시브
    expect(m.map((a) => a.kind)).toEqual(['perMission', 'cooldown', 'passive']);
    expect(m[1].icon).toBe('breach');
    expect(m[0].uses).toBe(1);
    Object.assign(st.squad[0], {
      abilityStates: [
        { id: 'assault_close_quarters', cooldownLeft: 9, cooldownMax: 12, activeLeft: 0 },
        { id: 'assault_hold_on', cooldownLeft: 0, cooldownMax: 0, usesLeft: 0, activeLeft: 1.5 },
      ],
    });
    m = squadBarModel(st)[0].abilities;
    expect(m[1].ready).toBeCloseTo(0.25);
    expect(m[0].uses).toBe(0);
    expect(m[0].activeLeft).toBeCloseTo(1.5);
  });

  it('기갑병: 이름과 총은 기갑병 것, 병과 보조 행동 아이콘은 없고, 쓰러지면 수리·빼내기를 알린다', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'm', classId: 'heavy', rank: 3, mech: { suit: 2, picks: ['mech_flamer', 'mech_repair_mist'] } })]);
    const m = squadBarModel(st)[0];
    expect([m.className, m.classShort, m.weaponName]).toEqual(['기갑병', '기갑', '회전식 기관포']);
    expect(m.abilities.map((a) => a.id).sort()).toEqual(['mech_flamer', 'mech_guard', 'mech_repair_mist', 'mech_trace_heavy']); // 막아서기는 타고난 능력 (18 문서 5절)
    expect(m.mechDown).toBeNull();
    const s = st.squad[0];
    s.state = 'downed';
    expect(squadBarModel(st)[0].mechDown).toBe('슈트 멈춤 · 수리 필요');
    s.mech!.repair = 0.5;
    expect(squadBarModel(st)[0].mechDown).toBe('수리 50%'); // 일으키던 의무병이 떠났다 (검토 28번)
    st.mechFx = { mines: [], mists: [{ x: s.x, y: s.y, radius: 60, left: 2, owner: 0, healed: [] }], frontX: 1, frontY: 0, nextId: 1 };
    expect(squadBarModel(st)[0].mechDown).toBe('수리 중 50%');
    st.mechFx.mists = [];
    s.mech!.repair = 0;
    s.mech!.repairsLeft = 0;
    expect(squadBarModel(st)[0].mechDown).toBe('슈트 멈춤 · 빼내야 함');
    s.mech!.lost = true;
    expect(squadBarModel(st)[0].mechDown).toBeNull();
  });

  it('소형 장비 재사용까지 남은 초', () => {
    const m = squadBarModel(run());
    expect(m[0].items).toEqual([{ id: 'grenade', name: '수류탄', left: 0 }]);
  });

  it('쓰러짐·업힘·전사 상태와 업은 대원 이름, 분대장이 쓰러지면 다음 계급으로', () => {
    const st = run();
    const [a, b] = st.squad;
    b.state = 'carried';
    b.carriedBy = 0;
    b.bleed = 21.4;
    a.carrying = 1;
    st.squad[2].state = 'dead';
    const m = squadBarModel(st);
    expect(m[1].life).toBe('carried');
    expect(m[1].carrierName).toBe('가');
    expect(m[0].carryingName).toBe('나');
    expect(m[1].bleedLeft).toBeCloseTo(21.4);
    expect(m[2].life).toBe('dead');
    // 업힌 분대장(중위)은 여전히 분대장 계산에 들어간다(squadDraw 와 같은 규칙)
    expect(m[1].leader).toBe(true);
  });

  it('장교가 없으면 분대장도 없다 (시뮬레이션 commandLeader)', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'p', rank: 3 }), soldier({ id: 'q', rank: 2 })]);
    expect(squadBarModel(st).some((m) => m.leader)).toBe(false);
  });

  it('탄창·장전: 탄창 교체는 진행률, 한 발씩 장전(펌프 산탄총)은 탄창이 차오르는 비율', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'h', classId: 'heavy' }), soldier({ id: 's', classId: 'assault' })]);
    const [mg, sg] = st.squad;
    expect(readAmmo(mg, st.balance)).toEqual({ ammo: mg.magazine, magazine: mg.magazine, reload: null, perShell: false, step: null, pips: 7, filled: 7, state: 'ok' });
    Object.assign(mg, { ammo: 0, reloading: true, reloadLeft: 1, reloadTime: 4 });
    expect(readAmmo(mg, st.balance)?.reload).toBeCloseTo(0.75);
    sg.gun = 'pumpShotgun';
    Object.assign(sg, { ammo: 3, magazine: 6, reloading: true, reloadLeft: 0.2, reloadTime: 0.4 });
    expect(readAmmo(sg, st.balance)?.perShell).toBe(true);
    expect(readAmmo(sg, st.balance)?.reload).toBeCloseTo(3.5 / 6);
  });

  it('자동 산탄총은 산탄총 계열이지만 상자 탄창을 통째 갈아 끼운다 (총기 수치 reloadPerRound)', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'a', classId: 'assault' })]);
    const s = st.squad[0];
    s.gun = 'autoShotgun';
    Object.assign(s, { ammo: 2, magazine: 8, reloading: true, reloadLeft: 1.3, reloadTime: 2.6 });
    const a = readAmmo(s, st.balance);
    expect(a?.perShell).toBe(false);
    expect(a?.reload).toBeCloseTo(0.5);
  });

  it('초상 대상(얼굴 시드·계급·체력 상태)·총 이름·의무병 야전 지휘(시뮬레이션 판정)', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'm', classId: 'support', rank: 2, abilities: ['support_field_command'] }), soldier({ id: 'h', classId: 'heavy', rank: 5 })]);
    const [med, hv] = st.squad;
    hv.gun = 'hmg';
    hv.hp = hv.maxHp * 0.2;
    hv.x = med.x + 50;
    hv.y = med.y;
    const [a, b] = squadBarModel(st);
    expect(a.portrait).toEqual({ id: 'm', rank: 2, condition: 'fit', buffed: true, armor: 0 });
    expect(b.portrait.condition).toBe('critical');
    expect(b.weaponName).toBe('중기관총');
    expect([a.buffs, b.buffs]).toEqual([['command'], ['command']]);
    hv.x = med.x + 500;
    expect(squadBarModel(st)[1].buffs).toEqual([]);
    // 사기 진작 (squadFx.moraleLeft): 활동 중 대원 모두
    st.squadFx.moraleLeft = 3;
    expect(squadBarModel(st).map((m) => m.buffs)).toEqual([['command', 'morale'], ['morale']]);
    st.squadFx.moraleLeft = 0;
    // 전투 자극제 (의무병 능력 지속 중, 반경 안)
    med.abilityStates = [{ id: 'support_combat_stim', cooldownLeft: 8, cooldownMax: 10, activeLeft: 2 }];
    expect(squadBarModel(st).map((m) => m.buffs)).toEqual([['command', 'stim'], []]);
    med.abilityStates = [];
    med.state = 'downed';
    expect(squadBarModel(st)[0].portrait.condition).toBe('down');
    expect(squadBarModel(st).every((m) => m.buffs.length === 0)).toBe(true);
  });

  it('발동 감지: 쿨다운 재시작·횟수 감소·지속 시작·최대 중첩, 첫 프레임과 변화 없음은 아님', () => {
    const base: AbilityIcon = { id: 'x', icon: 'rocket', glyph: '로', name: '로켓', description: '', kind: 'cooldown', ready: 1, uses: null, activeLeft: 0, stacks: 0, stackMax: 0 };
    const snap = (o: Partial<AbilityIcon>) => ({ ready: base.ready, uses: base.uses, activeLeft: 0, stacks: 0, ...o });
    expect(detectTrigger(undefined, base)).toBe(false);
    expect(detectTrigger(snap({}), base)).toBe(false);
    expect(detectTrigger(snap({ ready: 1 }), { ...base, ready: 0.02 })).toBe(true);
    expect(detectTrigger(snap({ ready: 0.4 }), { ...base, ready: 0.45 })).toBe(false);
    expect(detectTrigger(snap({ ready: null, uses: 1 }), { ...base, kind: 'perMission', ready: null, uses: 0 })).toBe(true);
    expect(detectTrigger(snap({ activeLeft: 0 }), { ...base, activeLeft: 4 })).toBe(true);
    expect(detectTrigger(snap({ stacks: 9 }), { ...base, stacks: 10 })).toBe(true);
    expect(detectTrigger(snap({ stacks: 10 }), { ...base, stacks: 10 })).toBe(false);
  });

  it('결정 54 능력: 반격 충격 쿨다운·새 아이콘, 지속 효과(치고 빠지기·재빠른 몸놀림), 가속 사격 3단계, 없어진 능력은 빠진다', () => {
    const st = squadRun(quietBalance(), [
      soldier({ id: 'a', classId: 'assault', rank: 5, abilities: ['assault_counter', 'assault_hit_and_run', 'assault_quick_recover', 'assault_tough'] }),
      soldier({ id: 'h', classId: 'heavy', rank: 2, abilities: ['heavy_rocket_launcher', 'heavy_spin_up', 'heavy_bulwark'] }),
    ]);
    const [a, h] = st.squad;
    const set = (s: typeof a, id: string, o: Record<string, number>): void => {
      const live = s.abilityStates.find((x) => x.id === id);
      if (live) Object.assign(live, o);
      else s.abilityStates.push({ id, cooldownLeft: 0, cooldownMax: 0, activeLeft: 0, ...o });
    };
    set(a, 'assault_counter', { cooldownLeft: 2.5, cooldownMax: 5 });
    set(a, 'assault_hit_and_run', { activeLeft: 0.6 });
    set(h, 'heavy_spin_up', { stacks: 3 });
    const [ma, mh] = squadBarModel(st);
    expect(ma.abilities.map((x) => x.id)).toEqual(['assault_counter', 'assault_hit_and_run', 'assault_quick_recover']);
    const counter = ma.abilities[0];
    expect(counter.kind).toBe('cooldown');
    expect(counter.icon).toBe('counter');
    expect(counter.ready).toBeCloseTo(0.5);
    expect(ma.abilities[1].icon).toBe('sprint-fire');
    expect(ma.abilities[1].activeLeft).toBeGreaterThan(0);
    const spin = mh.abilities.find((x) => x.id === 'heavy_spin_up');
    expect(spin?.stackMax).toBe(3);
    expect(spin?.stacks).toBe(3);
    expect(mh.abilities.some((x) => x.id === 'heavy_bulwark')).toBe(false);
    // 가속 사격은 3단계에서 최대 (선봉 기본값 10 이 아니라)
    const snap = { ready: null, uses: null, activeLeft: 0, stacks: 2 };
    expect(detectTrigger(snap, spin!)).toBe(true);
  });

  it('시뮬레이션이 채운 abilityStates 를 그대로 읽는다 (07 능력 발동, 310c45b)', () => {
    const st = squadRun(quietBalance(), [soldier({ id: 'h', classId: 'heavy', rank: 1, abilities: ['heavy_rocket_launcher'] })]);
    const live = st.squad[0].abilityStates.find((a) => a.id === 'heavy_rocket_launcher');
    expect(live).toBeDefined();
    const icon = squadBarModel(st)[0].abilities[0];
    expect(icon.id).toBe('heavy_rocket_launcher');
    expect(icon.kind).toBe('cooldown');
  });
});

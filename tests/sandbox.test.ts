// 테스트 모드(샌드박스, 결정 40): 설정 정규화, 런 입력 변환, 보조 기능, 결과 요약, 분리 원칙(캠페인 저장 무변경)
import { describe, expect, it, vi } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { abilityOptions, ABILITIES, findAbility } from '../src/content/classes';
import { foundryMods, newCampaign, SAVE_KEY, serializeSave } from '../src/meta';
import { createAirRun } from '../src/air/state';
import { stepAir } from '../src/air/air';
import { damageMul } from '../src/air/weapons';
import { AIR_FOUNDRY_EFFECT, airFoundryDamageMul } from '../src/content/aircraft';
import { DEBRIS_FIELDS } from '../src/content/ufos';
import { craftAgility, damageCraft, damageReduction, rollCooldown, rollInvuln } from '../src/air/craft';
import {
  airFoundryIds,
  defaultConfig,
  groundFoundryIds,
  missionIds,
  normalizeConfig,
  normalizeSoldier,
  SANDBOX_ITEM_SLOTS,
  SANDBOX_PLACES,
  SANDBOX_SQUAD_MAX,
  type SandboxConfig,
} from '../src/sandbox/config';
import { buildAirLaunch, buildRunLaunch, sandboxCampaignMods, sandboxOffer, sandboxRegion, soldierAbilities, toDeployedSoldier } from '../src/sandbox/launch';
import { cardLook, focusPoint, frameOn } from '../src/presentation/sandbox/cardLook';
import { placeForMission } from '../src/terrain/places';
import { SANDBOX_PRESETS } from '../src/sandbox/presets';
import { findScenario, SANDBOX_SCENARIOS } from '../src/sandbox/scenarios';
import { applyScene, defaultAirScene, defaultScene, normalizeScene, SCENE_START_MAX, sceneEnemiesLeft } from '../src/sandbox/scenes';
import { hitsWall } from '../src/simulation/walls';
import { loadSandboxConfig, loadSituations, saveSandboxConfig, saveSituations, SANDBOX_KEY, SANDBOX_SAVES_KEY, withSituation, type SandboxStorage } from '../src/sandbox/storage';
import { compareRows, groundSummary, SandboxEventTally } from '../src/sandbox/stats';
import { attachSandbox, sandboxRequestExtraction, sandboxSpawn, setSandboxOptions } from '../src/sandbox/tools';
import { setMoveInput, step } from '../src/simulation/simulation';
import { chooseTactic } from '../src/simulation/shift';
import { SUPPLY_KINDS } from '../src/content/fieldSupply';
import { BOOST_IDS, SHIFT, SUPPORT_IDS, TACTIC_SLOTS } from '../src/content/survivorShift';
import { COMMAND_ORDER_LIST } from '../src/content/commandOrders';
import { SQUAD_SPECIALTIES } from '../src/content/squadSpecialties';
import { createRunState, type RunState } from '../src/simulation/state';
import { withFacilities, rich } from './meta-helpers';

// 전투를 몇십 초씩 돌리는 검사가 많다. 여러 프로그램이 CPU 를 함께 쓸 때 기본 5초를 넘긴 적이 있어 이 파일만 30초로 둔다
vi.setConfig({ testTimeout: 30_000 });

/** 호출을 기록하는 가짜 저장소 */
class RecordingStorage implements SandboxStorage {
  readonly data = new Map<string, string>();
  readonly log: string[] = [];
  getItem(key: string): string | null {
    this.log.push(`get ${key}`);
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.log.push(`set ${key}`);
    this.data.set(key, value);
  }
}

function runFor(state: RunState, sec: number): void {
  const n = Math.round(sec / BALANCE.run.fixedDt);
  for (let i = 0; i < n && state.phase === 'playing'; i++) step(state);
}

function groundState(c: SandboxConfig = defaultConfig(), opts = { invincible: false, spawnPaused: false }): RunState {
  const launch = buildRunLaunch(c.ground);
  const s = createRunState(launch.mission.seed, BALANCE, launch);
  attachSandbox(s, opts);
  return s;
}

describe('테스트 모드 설정 정규화', () => {
  it('아무 값이나 넣어도 유효한 설정이 된다', () => {
    for (const junk of [null, 1, 'x', [], { ground: { squad: [] } }, { ground: { squad: 'x', threat: 99, difficulty: 9, mission: 'nope' } }]) {
      const c = normalizeConfig(junk);
      expect(c.ground.squad.length).toBeGreaterThanOrEqual(1);
      expect(c.ground.squad.length).toBeLessThanOrEqual(SANDBOX_SQUAD_MAX);
      expect(missionIds()).toContain(c.ground.mission);
      expect(c.ground.difficulty).toBeGreaterThanOrEqual(1);
      expect(c.ground.difficulty).toBeLessThanOrEqual(3);
    }
  });

  it('병과에 맞지 않는 계급·총기·장비·능력은 걸러진다', () => {
    const rookie = normalizeSoldier({ classId: 'rookie', rank: 5, gun: 'sniperRifle', picks: ['assault_grit'] });
    expect(rookie.rank).toBe(0);
    expect(rookie.gun).toBe('assaultRifle');
    expect(rookie.picks).toEqual([]);
    const s = normalizeSoldier({ classId: 'assault', rank: 4, gun: 'lmg', picks: ['assault_grit', 'sniper_pierce'], items: ['grenade', 'medkit', 'scope', 'nope'] });
    expect(s.gun).toBe('pumpShotgun');
    expect(s.picks).toEqual(['assault_grit']);
    expect(s.items).toHaveLength(SANDBOX_ITEM_SLOTS);
  });

  it('표적 우선순위는 6종 중 하나 (결정 39). 옛 설정의 사격 방식은 버린다 (결정 81)', () => {
    const a = normalizeSoldier({ classId: 'heavy', rank: 2, gun: 'hmg', fireMode: 'shortBurst', targetPriority: 'cluster' });
    expect(a.targetPriority).toBe('cluster');
    expect('fireMode' in a).toBe(false);
    const b = normalizeSoldier({ classId: 'heavy', rank: 2, gun: 'hmg', targetPriority: 'nope' });
    expect(b.targetPriority).toBe('tough'); // 병과 기본 우선순위
    const d = toDeployedSoldier(a, 0);
    expect('fireMode' in d.loadout).toBe(false);
    expect(d.targetPriority).toBe('cluster');
  });

  it('6명보다 많은 분대는 6명으로 자른다', () => {
    const c = normalizeConfig({ ground: { squad: Array.from({ length: 9 }, () => ({ classId: 'heavy', rank: 2 })) } });
    expect(c.ground.squad).toHaveLength(SANDBOX_SQUAD_MAX);
  });
});

describe('테스트 설정 → 런 입력', () => {
  it('계급마다 능력: 고정 계급은 자동, 선택 계급은 고른 것(없으면 첫 번째)', () => {
    const s = normalizeSoldier({ classId: 'sniper', rank: 7, picks: ['sniper_stagger'] });
    const ab = soldierAbilities(s);
    expect(ab).toHaveLength(7);
    expect(ab).toContain('sniper_marksman');
    expect(ab).toContain('sniper_stagger');
    expect(ab).not.toContain('sniper_pierce');
    expect(ab).toContain('sniper_chain_shot');
    for (let k = 2; k <= 6; k++) expect(ab).toContain(abilityOptions('sniper', k as 2)[k === 3 ? 1 : 0].id);
  });

  it('병과 카드 (19 문서 2절): 일곱 병과의 두 갈래마다 한 장, 소령이 그 갈래를 끝까지 고르고 나온다', () => {
    const cards = SANDBOX_SCENARIOS.filter((x) => x.group === 'classes');
    expect(cards).toHaveLength(14);
    for (const card of cards) {
      const [, classId, line] = card.id.split('-');
      const major = card.apply(defaultConfig()).ground.squad[0];
      expect(major).toMatchObject({ classId, rank: 7 });
      expect(major.picks.map((id) => findAbility(id)!.line), card.id).toEqual(Array(6).fill(Number(line)));
      expect(soldierAbilities(major)).toHaveLength(7);
    }
  });

  it('출격 대원: 장비·총기·단계가 그대로 들어가고 계급이 높을수록 능력치가 오른다', () => {
    const lo = toDeployedSoldier(normalizeSoldier({ classId: 'heavy', rank: 1, tier: 'pulse', gun: 'hmg', armor: 'armor_alloy', items: ['grenade'] }), 0);
    const hi = toDeployedSoldier(normalizeSoldier({ classId: 'heavy', rank: 7 }), 1);
    expect(lo.loadout).toEqual({ weaponTier: 'pulse', gun: 'hmg', armor: 'armor_alloy', items: ['grenade'] });
    expect(hi.aim).toBeGreaterThan(lo.aim);
    expect(hi.maxHp).toBeGreaterThan(lo.maxHp);
    expect(lo.id).not.toBe(hi.id);
  });

  it('런 대원은 고른 총기·표적 우선순위로 출격한다 (결정 35·39)', () => {
    const cfg = normalizeConfig({
      ground: {
        squad: [
          { classId: 'heavy', rank: 3, gun: 'hmg', targetPriority: 'cluster' },
          { classId: 'sniper', rank: 2, gun: 'dmr', targetPriority: 'finisher' },
        ],
      },
    });
    const state = groundState(cfg);
    expect(state.squad.map((s) => [s.gun, s.targetPriority])).toEqual([
      ['hmg', 'cluster'],
      ['dmr', 'finisher'],
    ]);
  });

  it('모든 작전 종류가 기존 createRunState 경로로 시작되고 10초 진행된다', () => {
    for (const mission of missionIds()) {
      const c = normalizeConfig({ ground: { ...defaultConfig().ground, mission, threat: 5, ufoClass: 'command' } });
      const s = groundState(c);
      runFor(s, 10);
      expect(s.launch.mission.id, mission).toBe('sandbox-mission');
      expect(s.squad.length, mission).toBe(mission === 'covert:defend' ? 5 : 4); // 자료 지키기는 요원이 처음부터 함께 있다
      if (mission === 'crash' || mission === 'debris') {
        expect(s.launch.mission.origin).toBe(mission);
        expect(s.launch.mission.ufoClass).toBe('command');
      }
    }
  });

  it('잔해 회수: 비행체 등급으로 난이도가 정해지고, 조각 9개 중 5개면 되는 작전과 잔해 낙하 지대 전장을 쓴다', () => {
    const run = (ufoClass: 'scoutSmall' | 'command') => groundState(normalizeConfig({ ground: { ...defaultConfig().ground, mission: 'debris', ufoClass, difficulty: 2 } }));
    const small = run('scoutSmall');
    const command = run('command');
    expect([small.launch.mission.difficulty, command.launch.mission.difficulty]).toEqual([DEBRIS_FIELDS.scoutSmall.difficulty, DEBRIS_FIELDS.command.difficulty]);
    expect(command.objective).toMatchObject({ kind: 'recover', need: 5 });
    expect(command.objective?.kind === 'recover' && command.objective.debris.length).toBe(9);
    expect(placeForMission(command.launch.mission, command.seed)).toBe('debris');
  });

  it('모든 프리셋이 유효한 설정을 만들고 런을 시작할 수 있다', () => {
    for (const p of SANDBOX_PRESETS) {
      const c = p.apply(defaultConfig());
      expect(normalizeConfig(c), p.id).toEqual(c);
      expect(c.lab).toBe(p.lab);
      if (p.lab === 'ground') runFor(groundState(c), 2);
      else expect(createAirRun(buildAirLaunch(c.air)).launch.interceptor.weaponPart).toBe(c.air.weaponPart);
    }
  });

  it('개량 공방 보정은 메타 foundryMods 와 같은 규칙이다', () => {
    const ids = groundFoundryIds();
    const camp = withFacilities(rich(newCampaign(3)), 'foundry');
    camp.foundry.done.push(...ids);
    const meta = foundryMods(camp);
    const mine = sandboxCampaignMods(ids)!;
    expect({ ...mine, foundry: [...(mine.foundry ?? [])].sort() }).toEqual({ ...meta, foundry: [...(meta.foundry ?? [])].sort() });
    expect(sandboxCampaignMods([])).toBeUndefined();
    expect(buildRunLaunch(defaultConfig().ground).campaignMods).toBeUndefined();
  });

  it('공중전 입력: 기체 등급·무장·모듈·비행체·진척 단계', () => {
    const c = normalizeConfig({ air: { hullType: 'interceptor-adv', weaponPart: 'air-lance', moduleParts: ['mod-plating', 'mod-fcs', 'mod-aim'], ufoClass: 'command', alienStage: 8, seed: 5 } });
    const l = buildAirLaunch(c.air);
    expect(l.interceptor.hullType).toBe('interceptor-adv');
    expect(l.interceptor.moduleParts).toEqual(['mod-plating', 'mod-fcs']);
    expect(l.contact.ufoClass).toBe('command');
    expect(l.alienStage).toBe(8);
    // 기본 요격기는 상위 전용 무장을 못 단다
    expect(normalizeConfig({ air: { hullType: 'interceptor', weaponPart: 'air-lance' } }).air.weaponPart).toBe('air-cannon');
  });

  it('공중전 편대·미사일 (결정 56): 예전 설정은 기관포 + 중형으로 풀고, 동료는 2대까지, 무장은 기체마다 고른다', () => {
    const old = normalizeConfig({ air: { weaponPart: 'air-missile' } }).air;
    expect([old.weaponPart, old.missilePart, old.wing.length]).toEqual(['air-cannon', 'air-missile', 0]);
    const c = normalizeConfig({ air: { weaponPart: 'air-laser', missilePart: 'none', wing: [{ weaponPart: 'air-pulse', missilePart: 'air-missile-multi' }, { weaponPart: '없는 무장' }, {}], order: 'focus' } });
    const zero = { aim: 0, maneuver: 0, composure: 0 };
    expect(c.air.wing).toEqual([{ weaponPart: 'air-pulse', missilePart: 'air-missile-multi', skills: zero }, { weaponPart: 'air-laser', missilePart: 'none', skills: zero }]);
    const l = buildAirLaunch(c.air);
    expect(l.interceptor.missilePart).toBeNull();
    const s = createAirRun(l);
    expect(s.craft.map((x) => [x.weapon.id, x.missile?.id ?? null])).toEqual([['air-laser', null], ['air-pulse', 'air-missile-multi'], ['air-laser', null]]);
  });
});

describe('파일럿 숙련 (결정 47)', () => {
  it('숙련은 0~10 정수로 정리하고, 예전 설정(숙련 없음)은 0으로 읽는다', () => {
    const old = normalizeConfig({ air: { hullType: 'interceptor', wing: [{}] } }).air;
    expect(old.skills).toEqual({ aim: 0, maneuver: 0, composure: 0 });
    expect(old.wing[0].skills).toEqual({ aim: 0, maneuver: 0, composure: 0 });
    const c = normalizeConfig({ air: { skills: { aim: 14, maneuver: 3.7, composure: -2 }, wing: [{ skills: { aim: 'x', maneuver: 10 } }] } }).air;
    expect(c.skills).toEqual({ aim: 10, maneuver: 3, composure: 0 });
    expect(c.wing[0].skills).toEqual({ aim: 0, maneuver: 10, composure: 0 });
  });

  it('기체마다 고른 숙련이 공중전 기체에 들어가고 효과가 난다', () => {
    const ace = { aim: 10, maneuver: 10, composure: 10 };
    const c = normalizeConfig({ air: { skills: ace, wing: [{ skills: { aim: 5, maneuver: 0, composure: 2 } }] } }).air;
    const l = buildAirLaunch(c);
    expect(l.pilot?.skills).toEqual(ace);
    expect(l.wing?.[0].pilot?.skills).toEqual({ aim: 5, maneuver: 0, composure: 2 });
    expect(l.pilot?.id).not.toBe(l.wing?.[0].pilot?.id);
    const s = createAirRun(l);
    expect(s.craft.map((x) => x.skills)).toEqual([ace, { aim: 5, maneuver: 0, composure: 2 }]);
    const rookie = createAirRun(buildAirLaunch(normalizeConfig({ air: {} }).air));
    expect(craftAgility(s, s.craft[0])).toBeGreaterThan(craftAgility(rookie, rookie.craft[0]));
    expect(damageReduction(s)).toBeGreaterThan(damageReduction(rookie));
    expect(rollCooldown(s)).toBeLessThan(rollCooldown(rookie));
    expect(rollInvuln(s)).toBeGreaterThan(rollInvuln(rookie));
  });

  it('숙련 0인 시험 파일럿은 파일럿 없이 낸 출격과 같은 결과를 낸다 (규칙 불변)', () => {
    const l = buildAirLaunch(normalizeConfig({ air: { seed: 7 } }).air);
    const a = createAirRun(l);
    const b = createAirRun({ ...l, pilot: null });
    for (let i = 0; i < 60 * 20; i++) {
      stepAir(a);
      stepAir(b);
    }
    expect(a.craft[0].hull).toBe(b.craft[0].hull);
    expect(a.boss?.hp).toBe(b.boss?.hp);
    expect(a.stats.shotsFired).toBe(b.stats.shotsFired);
  });
});

describe('공중전 개량 공방 (05 5.2)', () => {
  it('공중전 안 효과가 있는 과제만 남기고, 예전 설정(개량 없음)은 빈 목록으로 읽는다', () => {
    expect(airFoundryIds()).toEqual(['foundry:interceptor-guns']);
    expect(normalizeConfig({ air: { hullType: 'interceptor' } }).air.foundry).toEqual([]);
    const c = normalizeConfig({ air: { foundry: ['foundry:interceptor-guns', 'foundry:air-repair', 'foundry:mag-feed', 'nope', 'foundry:interceptor-guns'] } }).air;
    expect(c.foundry).toEqual(['foundry:interceptor-guns']);
  });

  it('켜면 출격 입력에 실리고 편대 모든 기체의 무장 피해가 +15%', () => {
    const off = normalizeConfig({ air: { wing: [{}] } }).air;
    expect(buildAirLaunch(off).foundry).toBeUndefined();
    const on = { ...off, foundry: ['foundry:interceptor-guns'] };
    expect(buildAirLaunch(on).foundry).toEqual(['foundry:interceptor-guns']);
    const a = createAirRun(buildAirLaunch(off));
    const b = createAirRun(buildAirLaunch(on));
    expect(a.foundryDamageMul).toBe(1);
    expect(b.foundryDamageMul).toBeCloseTo(AIR_FOUNDRY_EFFECT['foundry:interceptor-guns'].damageMul);
    for (const i of [0, 1]) expect(damageMul(b, b.craft[i]) / damageMul(a, a.craft[i])).toBeCloseTo(1.15);
    expect(airFoundryDamageMul(['nope'])).toBe(1);
  });

  it('켜면 같은 시드에서 모선에 준 피해가 늘어난다', () => {
    const base = normalizeConfig({ air: { seed: 11 } }).air;
    const a = createAirRun(buildAirLaunch(base));
    const b = createAirRun(buildAirLaunch({ ...base, foundry: ['foundry:interceptor-guns'] }));
    a.sandbox = { invincible: true };
    b.sandbox = { invincible: true };
    for (let i = 0; i < 60 * 15; i++) {
      stepAir(a);
      stepAir(b);
    }
    const dealt = (s: typeof a) => s.craft.reduce((n, c) => n + c.stats.bossDamage + c.stats.escortDamage, 0);
    expect(dealt(b)).toBeGreaterThan(dealt(a));
  });
});

describe('보조 기능 (테스트 모드 런에서만)', () => {
  it('무적: 오래 버텨도 피해·쓰러짐이 없다', () => {
    const c = normalizeConfig({ ground: { ...defaultConfig().ground, mission: 'general:eliminate', threat: 12, difficulty: 3 } });
    const s = groundState(c, { invincible: true, spawnPaused: false });
    sandboxSpawn(s, 'brute', 20);
    runFor(s, 40);
    expect(s.stats.damageTaken).toBe(0);
    expect(s.squad.every((m) => m.state === 'active')).toBe(true);
  });

  it('적 생성 정지: 시간표 생성이 멈춘다 (즉시 생성은 된다)', () => {
    const s = groundState(normalizeConfig({ ground: { ...defaultConfig().ground, mission: 'general:eliminate' } }), { invincible: true, spawnPaused: true });
    runFor(s, 15);
    expect(s.enemies.filter((e) => e.kind !== 'boss' && !e.commander).length).toBe(0);
    expect(sandboxSpawn(s, 'spitter', 5, true)).toBe(5);
    expect(s.enemies.filter((e) => e.variant === 'elite').length).toBe(5);
    expect(sandboxSpawn(s, 'commander', 1)).toBe(1);
    expect(sandboxSpawn(s, 'boss', 3)).toBe(1);
    expect(sandboxSpawn(s, 'boss', 1)).toBe(0); // 보스는 하나만
    setSandboxOptions(s, { spawnPaused: false });
    runFor(s, 5);
    expect(s.enemies.length).toBeGreaterThan(7);
  });

  it('캠페인·일반 런(state.sandbox 없음)에서는 보조 기능이 아무것도 하지 않는다', () => {
    const launch = buildRunLaunch(defaultConfig().ground);
    const s = createRunState(launch.mission.seed, BALANCE, launch);
    expect(sandboxSpawn(s, 'brute', 5)).toBe(0);
    expect(sandboxRequestExtraction(s)).toBe(false);
    expect(setSandboxOptions(s, { invincible: true })).toBe(false);
    expect(s.sandbox).toBeUndefined();
    expect(s.enemies).toHaveLength(0);
  });

  it('보조 기능을 끈 테스트 런은 같은 입력의 일반 런과 같은 결과를 낸다 (규칙 불변)', () => {
    const launch = buildRunLaunch(defaultConfig().ground);
    const a = createRunState(launch.mission.seed, BALANCE, launch);
    const b = createRunState(launch.mission.seed, BALANCE, launch);
    attachSandbox(b, { invincible: false, spawnPaused: false });
    runFor(a, 30);
    runFor(b, 30);
    expect([b.kills, b.stats.damageTaken, b.enemies.length, b.tick]).toEqual([a.kills, a.stats.damageTaken, a.enemies.length, a.tick]);
  });

  it('즉시 탈출 요청은 기존 명령 큐로 수송기를 부른다', () => {
    const s = groundState();
    expect(sandboxRequestExtraction(s)).toBe(true);
    step(s);
    expect(s.dropship).not.toBeNull();
    expect(s.commandLog.map((c) => c.cmd.type)).toEqual(['requestExtraction']);
  });

  it('공중전 무적: 테스트 모드 공중전만 피해를 받지 않는다', () => {
    const l = buildAirLaunch(defaultConfig().air);
    const a = createAirRun(l);
    const b = createAirRun(l);
    b.sandbox = { invincible: true };
    expect(damageCraft(a, a.craft[0], 10)).toBe(true);
    expect(damageCraft(b, b.craft[0], 10)).toBe(false);
    expect(b.craft[0].hull).toBe(b.craft[0].hullMax);
  });
});

describe('결과 요약', () => {
  it('능력 발동·장비 사용 횟수를 대원별로 센다', () => {
    const c = SANDBOX_PRESETS.find((p) => p.id === 'veterans-threat8')!.apply(defaultConfig());
    const s = groundState(c, { invincible: true, spawnPaused: false });
    const tally = new SandboxEventTally();
    const n = Math.round(60 / BALANCE.run.fixedDt);
    for (let i = 0; i < n && s.phase === 'playing'; i++) {
      step(s);
      tally.add(s.events);
      s.events.length = 0;
    }
    const sum = groundSummary(s, tally);
    expect(sum.outcome).toContain('중단');
    expect(sum.kills).toBeGreaterThan(0);
    expect(sum.soldiers).toHaveLength(6);
    const fired = sum.soldiers.reduce((n, x) => n + x.abilities.reduce((m, a) => m + a.count, 0), 0);
    expect(fired).toBeGreaterThan(0);
    for (const x of sum.soldiers) for (const a of x.abilities) expect(ABILITIES.some((d) => d.name === a.name)).toBe(true);
    expect(sum.accuracy).not.toBeNull();
  });
});

describe('분리 원칙 (결정 40)', () => {
  it('설정은 별도 키에만 저장하고 캠페인 저장 바이트는 그대로다', () => {
    const store = new RecordingStorage();
    const campaignBytes = serializeSave(newCampaign(7), '2026-12-19T00:00:00.000Z');
    store.data.set(SAVE_KEY, campaignBytes);
    const c = SANDBOX_PRESETS[1].apply(loadSandboxConfig(store));
    expect(saveSandboxConfig(c, store)).toBe(true);
    // 테스트 런 한 판 (보조 기능 켬)
    const s = groundState(c, { invincible: true, spawnPaused: false });
    runFor(s, 20);
    groundSummary(s, new SandboxEventTally());
    expect(store.data.get(SAVE_KEY)).toBe(campaignBytes);
    expect(store.log.every((l) => l.endsWith(SANDBOX_KEY))).toBe(true);
    expect(SANDBOX_KEY.startsWith('survivors-lab:save')).toBe(false);
    expect(loadSandboxConfig(store)).toEqual(normalizeConfig(c));
  });

  it('깨진 설정 저장값은 기본값으로 읽는다', () => {
    const store = new RecordingStorage();
    store.data.set(SANDBOX_KEY, '{깨짐');
    expect(loadSandboxConfig(store)).toEqual(defaultConfig());
    expect(loadSandboxConfig(null)).toEqual(defaultConfig());
  });
});

describe('상황 카드와 도중 시작 (결정 75)', () => {
  const ready = SANDBOX_SCENARIOS.filter((s) => !s.pending);

  function sceneState(c: SandboxConfig): RunState {
    const s = groundState(c, { invincible: true, spawnPaused: false });
    applyScene(s, c.ground.scene);
    return s;
  }

  it('도중 시작 설정은 범위 안으로 정리하고, 기본값이면 런을 그대로 둔다', () => {
    const n = normalizeScene({ startSec: 99999, hp: 0, ammo: 300, downed: 9, bossHp: 2, enemies: [{ kind: 'nope' }, { kind: 'brute', count: 500, dist: 'x' }] });
    expect(n).toMatchObject({ startSec: SCENE_START_MAX, hp: 5, ammo: 100, downed: 3, bossHp: 5 });
    expect(n.enemies).toEqual([{ kind: 'brute', count: 60, elite: false, dist: 'mid' }]);
    expect(normalizeConfig({ ground: {} }).ground.scene).toEqual(defaultScene());
    const a = groundState();
    const b = groundState();
    applyScene(b, defaultScene());
    runFor(a, 3);
    runFor(b, 3);
    expect(b.enemies.length).toBe(a.enemies.length);
    expect(b.squad.map((m) => m.hp)).toEqual(a.squad.map((m) => m.hp));
  });

  it('테스트 모드 런이 아니면 도중 시작이 아무것도 하지 않는다 (캠페인 런 조작 불가)', () => {
    const c = findScenario('surrounded')!.apply(defaultConfig());
    const launch = buildRunLaunch(c.ground);
    const s = createRunState(launch.mission.seed, BALANCE, launch);
    const before = s.enemies.length;
    expect(applyScene(s, c.ground.scene)).toEqual({ enemies: 0, boss: false, downed: 0 });
    expect(s.enemies.length).toBe(before);
    expect(s.tick).toBe(0);
  });

  it('카드마다 실제로 시작되고, 몇 초 진행해도 오류 없이 돌아간다', () => {
    for (const sc of ready.filter((s) => s.lab === 'ground')) {
      const c = sc.apply(defaultConfig());
      expect(c.lab).toBe('ground');
      expect(c.scenario).toBe(sc.id);
      const s = sceneState(c);
      runFor(s, 2);
      expect(s.phase, sc.id).toBe('playing');
    }
    for (const sc of ready.filter((s) => s.lab === 'air')) {
      const c = sc.apply(defaultConfig());
      const a = createAirRun(buildAirLaunch(c.air));
      for (let i = 0; i < 120; i++) stepAir(a);
      expect(a.phase, sc.id).toBe('playing');
    }
  });

  it('포위당한 분대: 3분째, 분대 곁에 적이 둘러싼다', () => {
    const s = sceneState(findScenario('surrounded')!.apply(defaultConfig()));
    expect(s.time).toBe(180);
    const near = s.enemies.filter((e) => e.alive && Math.hypot(e.x - s.player.x, e.y - s.player.y) < 260);
    expect(near.length).toBeGreaterThanOrEqual(30);
    expect(s.enemies.filter((e) => e.kind === 'brute').length).toBeGreaterThanOrEqual(4);
    expect(s.enemies.some((e) => e.ranged)).toBe(true);
  });

  it('감응병 카드 둘: 고른 감응 능력이 런에 들어가고 20초 안에 실제로 쓰인다', () => {
    const cards: [string, string[]][] = [
      ['psi-scatter', ['psi_dread', 'psi_dominate']],
      ['psi-shelter', ['psi_courage', 'psi_ward']],
    ];
    for (const [id, picks] of cards) {
      const s = sceneState(findScenario(id)!.apply(defaultConfig()));
      const psi = s.squad.filter((m) => m.psi);
      expect(psi.length, id).toBe(1);
      expect(psi[0].psi!.abilities).toEqual(['psi_rupture', ...picks]);
      const used = new Set<string>();
      for (let i = 0; i < 20 * 60; i++) {
        runFor(s, 1 / 60);
        for (const e of s.events) if (e.type === 'psiCast') used.add(e.abilityId);
        s.events.length = 0;
      }
      for (const p of picks) expect([...used], id).toContain(p);
    }
    expect(sceneState(findScenario('surrounded')!.apply(defaultConfig())).psi).toBeUndefined();
  });

  it('기갑병 시험: 첫 대원이 고른 능력을 가진 3단계 기갑병이다', () => {
    const s = sceneState(findScenario('mech-front')!.apply(defaultConfig()));
    expect(s.squad.map((x) => x.mech?.suit)).toEqual([3, undefined, undefined, undefined]);
    expect(s.squad[0].gun).toBe('rotaryCannon');
    expect(s.squad[0].abilities).toEqual(['mech_guard', 'mech_charge_punch', 'mech_grenade', 'mech_mines', 'mech_trace_assault']);
  });

  it('보스전 마지막 국면: 챕터 보스가 HP 20%로 나와 있고 분대 HP 60%', () => {
    const s = sceneState(findScenario('boss-final')!.apply(defaultConfig()));
    expect(s.boss?.alive).toBe(true);
    expect(s.boss!.role).toBe('brood_mother');
    expect(s.boss!.hp / s.boss!.maxHp).toBeCloseTo(0.2, 2);
    expect(s.squad.every((m) => m.hp === Math.round(m.maxHp * 0.6))).toBe(true);
    const id = s.boss!.id;
    runFor(s, 1);
    // 보스 시각(2:30)이 지났어도 두 번 나오지 않는다 (HP 20%라 1초 안에 쓰러질 수도 있다)
    expect(s.boss!.id).toBe(id);
    expect(s.enemies.filter((e) => e.role === 'brood_mother').length).toBeLessThanOrEqual(1);
  });

  it('탈출 직전: 수송기를 부른 상태, HP 40%·탄약 30%', () => {
    const s = sceneState(findScenario('extraction-edge')!.apply(defaultConfig()));
    expect(s.squad.every((m) => m.ammo === Math.floor(m.magazine * 0.3))).toBe(true);
    runFor(s, 0.5);
    expect(s.dropship).not.toBeNull();
  });

  it('쓰러진 대원 구하기: 둘이 쓰러져 출혈 중이고, 그 피해는 결과 통계에 들어가지 않는다', () => {
    const s = sceneState(findScenario('downed-rescue')!.apply(defaultConfig()));
    const down = s.squad.filter((m) => m.state === 'downed');
    expect(down.length).toBe(2);
    expect(down.every((m) => m.bleed > 0)).toBe(true);
    expect(s.squad[0].state).toBe('active');
    expect(s.stats.damageTaken).toBe(0);
    expect(s.sandbox?.invincible).toBe(true); // 무적은 원래대로
  });

  it('탄약 부족: 탄창이 비어 있다', () => {
    const s = sceneState(findScenario('low-ammo')!.apply(defaultConfig()));
    expect(s.squad.every((m) => m.ammo === 0)).toBe(true);
  });

  it('무리장과 갑주 돌격체 · 지휘 개체와 연결체: 고른 적이 실제 규칙대로 나와 있다', () => {
    const p = sceneState(findScenario('packs-armor')!.apply(defaultConfig()));
    expect(p.enemies.filter((e) => e.pack && e.pack.leaderId === e.id).length).toBe(2);
    expect(p.enemies.filter((e) => e.kind === 'brute' && e.armorBroken === false).length).toBe(5);
    const l = sceneState(findScenario('commander-linker')!.apply(defaultConfig()));
    expect(l.enemies.filter((e) => e.commander).length).toBe(1);
    expect(l.enemies.filter((e) => e.role === 'linker').length).toBe(4);
  });

  it('같은 카드·같은 시드면 같은 상황이 나온다', () => {
    const c = findScenario('surrounded')!.apply(defaultConfig());
    const sig = (s: RunState) => JSON.stringify([s.tick, s.enemies.map((e) => [e.kind, Math.round(e.x), Math.round(e.y), e.hp]), s.squad.map((m) => [m.hp, m.ammo, m.state])]);
    const a = sceneState(c);
    const b = sceneState(c);
    expect(sig(a)).toBe(sig(b));
    runFor(a, 3);
    runFor(b, 3);
    expect(sig(a)).toBe(sig(b));
  });

  it('공중전 도중 시작: 모선 남은 HP·기체 내구가 출격 입력과 런에 들어간다', () => {
    const c = findScenario('air-warship-final')!.apply(defaultConfig());
    const l = buildAirLaunch(c.air);
    expect(l.contact.bossHpFrac).toBe(0.25);
    expect(l.interceptor.hull).toBe(Math.round(l.interceptor.hullMax * 0.5));
    const a = createAirRun(l);
    expect(a.boss!.hp / a.boss!.maxHp).toBeCloseTo(0.25, 2);
    expect(a.craft[0].hull).toBe(l.interceptor.hull);
    expect(normalizeConfig({ air: {} }).air.scene).toEqual(defaultAirScene());
  });

  it('뱀서 전환 카드: 켜면 무리가 늘고, 끄면 평소 출격과 같다. 인간 적과 기지 방어전에는 넣지 않는다', () => {
    for (const id of ['shift-first', 'shift-month3', 'shift-late', 'shift-enhanced']) {
      const c = findScenario(id)!.apply(defaultConfig());
      const on = createRunState(1, BALANCE, buildRunLaunch(c.ground));
      const offLaunch = buildRunLaunch({ ...c.ground, survivorShift: false });
      expect(on.shift?.level).toBe(1);
      expect(on.balance.spawn.maxActive).toBe(SHIFT.horde.cap);
      expect(offLaunch).not.toHaveProperty('survivorShift');
      expect(createRunState(1, BALANCE, offLaunch).shift).toBeUndefined();
    }
    const base = { ...defaultConfig().ground, survivorShift: true };
    for (const g of [{ ...base, rival: '40' as const }, { ...base, mission: 'covert:extract' as const }, { ...base, mission: 'defend:room' as const }]) {
      expect(buildRunLaunch(normalizeConfig({ ground: g }).ground)).not.toHaveProperty('survivorShift');
    }
    expect(normalizeConfig({ ground: {} }).ground.survivorShift).toBe(false);
  });

  it('쓸어버리기 카드: 분대 레벨과 지원 화기·강화, 진화 넷을 갖춘 채로 후반에서 시작하고, 이어서 레벨이 오른다', () => {
    for (const id of ['shift-sweep', 'shift-sweep-fire']) {
      const s = createRunState(1, BALANCE, buildRunLaunch(findScenario(id)!.apply(defaultConfig()).ground));
      attachSandbox(s, { invincible: false, spawnPaused: false });
      applyScene(s, findScenario(id)!.apply(defaultConfig()).ground.scene);
      expect(s.shift!.level).toBe(18);
      expect(s.shift!.xpNext).toBeGreaterThan(s.shift!.xpUnit);
      expect(s.shift!.combos.length).toBe(4);
      for (const ids of [SUPPORT_IDS, BOOST_IDS]) expect(ids.filter((t) => s.shift!.tactics[t] > 0).length).toBeLessThanOrEqual(TACTIC_SLOTS);
      const kills = s.kills;
      for (let i = 0; i < 20 * 60 && s.phase !== 'ended'; i++) {
        if (s.phase === 'levelup') chooseTactic(s, 0);
        setMoveInput(s, Math.cos(s.time), Math.sin(s.time));
        step(s);
        s.events.length = 0;
      }
      expect(s.kills - kills).toBeGreaterThan(200);
    }
    const g = normalizeConfig({ ground: { scene: { squadLevel: 999, tactics: ['pierce', '없는 전술', 3] } } }).ground;
    expect([g.scene.squadLevel, g.scene.tactics]).toEqual([40, ['pierce']]);
  });

  it('줍는 물건 카드: 물건 네 가지와 군용 물건, 보급 상자가 가까이에 있다. 뱀서 전환이 꺼져 있으면 아무것도 놓지 않는다', () => {
    const c = findScenario('shift-supplies')!.apply(defaultConfig()).ground;
    const start = (survivorShift: boolean) => {
      const s = createRunState(1, BALANCE, buildRunLaunch({ ...c, survivorShift }));
      attachSandbox(s, { invincible: false, spawnPaused: false });
      applyScene(s, c.scene);
      return s;
    };
    const { supply } = start(true).shift!;
    expect(supply.items.map((i) => i.kind).sort()).toEqual([...SUPPLY_KINDS].sort());
    expect([supply.props.length, supply.drops.length]).toEqual([2, 1]);
    expect(start(false).shift).toBeUndefined();
  });

  it('뱀서 전환 강화 병사 카드: 기갑병·감응병·유전자 강화가 함께 싸우고 분대 레벨이 오른다', () => {
    const s = createRunState(1, BALANCE, buildRunLaunch(findScenario('shift-enhanced')!.apply(defaultConfig()).ground));
    expect(s.squad.filter((m) => m.mech)).toHaveLength(1);
    expect(s.squad.filter((m) => m.psi)).toHaveLength(2);
    expect(s.launch.squad.filter((m) => m.genes)).toHaveLength(3);
    for (let i = 0; i < 60 * 60 && s.phase !== 'ended'; i++) {
      if (s.phase === 'levelup') chooseTactic(s, 0);
      setMoveInput(s, Math.cos(s.time * 0.5), Math.sin(s.time * 0.5));
      step(s);
      s.events.length = 0;
    }
    expect(s.shift!.level).toBeGreaterThanOrEqual(3);
    expect(s.squad.find((m) => m.mech)!.kills).toBeGreaterThan(0);
    expect(s.squad.filter((m) => m.psi).some((m) => m.psi!.uses > 0)).toBe(true);
  });

  it('특기 카드와 지휘 카드는 25초 안에 그 스킬과 명령이 실제로 나간다 (18 문서 2·4절)', () => {
    const seen = (id: string, type: string): boolean => {
      const c = findScenario(id)!.apply(defaultConfig());
      const s = groundState(c);
      applyScene(s, c.ground.scene);
      for (let t = 0; t < 25 * 60 && s.phase !== 'ended'; t++) {
        if (s.phase === 'levelup') chooseTactic(s, 0);
        step(s);
        if (s.events.some((e) => e.type === type)) return true;
      }
      return false;
    };
    for (const sp of SQUAD_SPECIALTIES) expect(seen(`squad-${sp.id}`, 'squadSkill'), sp.name).toBe(true);
    for (const o of COMMAND_ORDER_LIST) expect(seen(`command-${o.role}`, 'commandOrder'), o.name).toBe(true);
  });

  it('준비 중 카드는 설정을 바꾸지 않는다', () => {
    const c = defaultConfig();
    for (const sc of SANDBOX_SCENARIOS.filter((s) => s.pending)) expect(sc.apply(c)).toBe(c);
  });
});

describe('저장한 상황·이전 판 비교 (결정 75)', () => {
  it('상황을 이름 붙여 저장·덮어쓰기·불러오기 (테스트 모드 키에만)', () => {
    const mem = new Map<string, string>();
    const st: SandboxStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
    const c = findScenario('low-ammo')!.apply(defaultConfig());
    let list = withSituation([], '  탄약 연습 ', c);
    list = withSituation(list, '둘째', defaultConfig());
    list = withSituation(list, '탄약 연습', { ...c, ground: { ...c.ground, threat: 9 } });
    expect(list.map((s) => s.name)).toEqual(['탄약 연습', '둘째']);
    expect(list[0].config.ground.threat).toBe(9);
    expect(saveSituations(list, st)).toBe(true);
    expect([...mem.keys()]).toEqual([SANDBOX_SAVES_KEY]);
    const back = loadSituations(st);
    expect(back[0].config.ground.scene.ammo).toBe(0);
    expect(back[0].config.scenario).toBe('low-ammo');
    mem.set(SANDBOX_SAVES_KEY, '{깨짐');
    expect(loadSituations(st)).toEqual([]);
  });

  it('이전 판과 나란히: 같은 종류면 수치와 차이, 좋은 쪽 방향', () => {
    const base = { kind: 'ground' as const, outcome: 'a', tone: 'good' as const, timeSec: 60, kills: 10, damageTaken: 50, peakEnemies: 30, accuracy: 50, soldiers: [], killsByEnemy: [], loot: [], downs: 1, revives: 0 };
    const rows = compareRows({ ...base, kills: 14, damageTaken: 20 }, base);
    expect(rows.find((r) => r.label === '처치')).toMatchObject({ delta: 4, good: 'up' });
    expect(rows.find((r) => r.label === '받은 피해')).toMatchObject({ delta: -30, good: 'down' });
    expect(rows[0]).toMatchObject({ label: '결과', delta: null });
  });
});

describe('실내전 시험 (결정 70)', () => {
  const indoor = () => findScenario('indoor')!.apply(defaultConfig());

  it('실내 맵을 골라 출격 입력에 실리고, 평소 설정(야외)은 그대로', () => {
    expect(normalizeConfig({ ground: {} }).ground.interior).toBe('none');
    expect(buildRunLaunch(defaultConfig().ground).interior).toBeUndefined();
    const c = indoor();
    expect(c.ground.interior).toBe('ship');
    const l = buildRunLaunch(c.ground);
    expect(l.interior?.cols).toBeGreaterThan(0);
    expect(normalizeConfig({ ground: { interior: 'nope' } }).ground.interior).toBe('none');
  });

  it('벽에 끼지 않고, 적이 길을 찾아오고, 탄이 벽에 막히고, 모두 잡으면 끝난다', () => {
    const c = indoor();
    const s = groundState(c, { invincible: true, spawnPaused: false });
    applyScene(s, c.ground.scene);
    expect(s.walls).not.toBeNull();
    expect(s.sandbox?.spawnPaused).toBe(true); // 모두 처치하면 끝 → 생성 표 멈춤
    const placed = sceneEnemiesLeft(s);
    expect(placed).toBeGreaterThanOrEqual(21);
    expect(s.enemies.filter((e) => hitsWall(s, e.x, e.y))).toEqual([]);
    const far0 = Math.min(...s.enemies.map((e) => Math.hypot(e.x - s.player.x, e.y - s.player.y)));
    let wallHits = 0;
    let stuck = 0;
    let nearest = far0;
    for (let i = 0; i < 60 * 90 && s.phase === 'playing' && sceneEnemiesLeft(s) > 0; i++) {
      step(s);
      for (const ev of s.events) if (ev.type === 'wallHit') wallHits++;
      if (i % 30 === 0) {
        stuck += s.squad.filter((m) => m.state === 'active' && hitsWall(s, m.x, m.y)).length;
        for (const e of s.enemies) if (e.alive) nearest = Math.min(nearest, Math.hypot(e.x - s.player.x, e.y - s.player.y));
      }
    }
    expect(stuck).toBe(0);
    expect(nearest).toBeLessThan(far0); // 벽 너머에서 길을 따라 다가왔다
    expect(wallHits).toBeGreaterThan(0);
    expect(sceneEnemiesLeft(s)).toBe(0);
  });
});

describe('비행체 돌입 카드 (결정 61·62)', () => {
  it('맵 설정은 야외 그대로, 작전이 실내 맵을 골라 벽 속에 대원이 없다', () => {
    const c = findScenario('mission-raid')!.apply(defaultConfig());
    expect(c.ground.mission).toBe('general:raid');
    expect(c.ground.interior).toBe('none');
    const s = groundState(c, { invincible: true, spawnPaused: false });
    applyScene(s, c.ground.scene);
    expect(s.walls).not.toBeNull();
    for (let i = 0; i < 60 * 5; i++) step(s);
    expect(s.squad.filter((m) => m.state === 'active' && hitsWall(s, m.x, m.y))).toEqual([]);
  });
});

describe('상황 카드 그림 구도·전장 장소 (결정 75 보완)', () => {
  it('전장 장소: auto 는 예전 그대로 "시험장", 고르면 그 장소 바닥·엄폐물로 런이 열린다', () => {
    expect(defaultConfig().ground.place).toBe('auto');
    expect(sandboxRegion('auto')).toBe('시험장');
    expect(sandboxOffer(defaultConfig().ground).region).toBe('시험장');
    for (const place of SANDBOX_PLACES.filter((p) => p !== 'auto')) {
      // 스토리 작전은 챕터 장소를 따르므로 일반 작전으로 본다
      const g = { ...defaultConfig().ground, mission: 'general:eliminate' as const, place };
      expect(placeForMission(sandboxOffer(g), g.seed)).toBe(place);
    }
    expect(normalizeConfig({ ground: { place: 'moon' } }).ground.place).toBe('auto');
    // 카드마다 장소가 달라 그림이 서로 다르다 (야외 카드 15장에 장소 6곳 이상)
    const used = new Set(SANDBOX_SCENARIOS.filter((s) => s.lab === 'ground').map((s) => s.apply(defaultConfig()).ground.place).filter((p) => p !== 'auto'));
    expect(used.size).toBeGreaterThanOrEqual(6);
  });

  it('카드마다 구도가 있고, 배율은 평소보다 1.6~3배', () => {
    for (const s of SANDBOX_SCENARIOS) {
      const l = cardLook(s.id);
      expect(l.zoom).toBeGreaterThanOrEqual(1.6);
      expect(l.zoom).toBeLessThanOrEqual(3);
    }
    expect(cardLook(null)).toMatchObject({ focus: 'squad', time: 'day' });
  });

  it('대상 찾기: 쓰러진 대원·보스·무리장(역할)·호송 차량', () => {
    const pick = (id: string) => {
      const c = findScenario(id)!.apply(defaultConfig());
      const s = groundState(c, { invincible: true, spawnPaused: false });
      applyScene(s, c.ground.scene);
      return s;
    };
    const d = pick('downed-rescue');
    expect(focusPoint(d, 'downed')).toBe(d.squad.find((m) => m.state === 'downed'));
    const b = pick('boss-final');
    expect(focusPoint(b, 'boss')).toBe(b.boss);
    const p = pick('packs-armor');
    const leader = focusPoint(p, 'kind:packLeader') as RunState['enemies'][number];
    expect(leader.pack?.leaderId).toBe(leader.id);
    const e = pick('mission-escort');
    step(e);
    expect(e.objective.kind === 'escort' && focusPoint(e, 'objective')).toBe(e.objective.kind === 'escort' ? e.objective.vehicle : null);
  });

  it('구도: 대상과 분대가 가까우면 함께 담고, 멀면 대상만 본다. 배율은 카드 값을 넘지 않는다', () => {
    const look = cardLook('downed-rescue');
    const near = frameOn({ x: 0, y: 0 }, { x: 60, y: 20 }, look, 1280, 720);
    expect(near.zoom).toBe(look.zoom);
    expect(near.x).toBeCloseTo(39);
    const far = frameOn({ x: 0, y: 0 }, { x: 900, y: 0 }, look, 1280, 720);
    expect(far).toEqual({ x: 900, y: 0, zoom: look.zoom });
    const mid = frameOn({ x: 0, y: 0 }, { x: 400, y: 0 }, look, 1280, 720);
    expect(mid.zoom).toBeGreaterThanOrEqual(1.6);
    expect(mid.zoom).toBeLessThan(look.zoom);
    expect(frameOn({ x: 5, y: 6 }, null, look, 1280, 720)).toEqual({ x: 5, y: 6, zoom: look.zoom });
  });
});

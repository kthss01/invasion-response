// 비행 특기와 복무 기록 (결정 89): 고르기 규칙, 저장 호환, 공중전 효과, 진급 알림
import { describe, expect, it } from 'vitest';
import { AIR_FLARE, makeInterceptor } from '../src/content/aircraft';
import { PERK_FX, PERK_RANKS, PILOT_PERK_PAIRS, findPerk } from '../src/content/pilotPerks';
import { PILOT_RANK_XP, PILOT_RANKS } from '../src/content/pilots';
import { airRoll, createAirRun, stepAir } from '../src/air/air';
import { damageCraft } from '../src/air/craft';
import { runBot } from '../src/air/botRun';
import { damageMul } from '../src/air/weapons';
import { perkEscortMul, perkPartMul } from '../src/air/perks';
import { applyPilotReport, choosePerk, interceptorStats, newCampaign, pendingPerkRanks } from '../src/meta';
import { PILOT_LOG_MAX } from '../src/meta/pilots';
import { parseSave, serializeSave } from '../src/meta/save';
import { rankProgress, progressText } from '../src/presentation/hangar/pilotCard';
import { renderRankBadge } from '../src/presentation/hangar/rankBadge';
import { pilotDebriefText } from '../src/presentation/air/pilotText';
import { hubTodos } from '../src/presentation/base/hubSummary';
import { campaignToBaseVm } from '../src/presentation/base/campaignAdapter';
import type { AirReport, PilotRecord } from '../src/squad/contract';
import { err, ok } from './meta-helpers';

const pilot = (perks: string[], over: Partial<PilotRecord> = {}): PilotRecord => ({
  id: 'p', name: '시험', callsign: '서리', rank: 5, xp: 50, skills: { aim: 0, maneuver: 0, composure: 0 }, sorties: 0, kills: 0, escortKills: 0, status: 'ready', restDays: 0, interceptorId: 'a', perks, ...over,
});
const run = (perks: string[], wing: string[] | null = null) =>
  createAirRun({
    contact: { id: 'c', ufoClass: 'scoutSmall', bossHpFrac: 1 },
    interceptor: makeInterceptor('a', '하나', 'interceptor'),
    pilot: pilot(perks),
    alienStage: 0,
    seed: 3,
    ...(wing ? { wing: [{ interceptor: makeInterceptor('b', '둘', 'interceptor'), pilot: pilot(wing, { id: 'q', interceptorId: 'b' }) }] } : {}),
  });

describe('특기 고르기', () => {
  it('계급마다 둘 중 하나이고 모두 8가지다', () => {
    expect(PERK_RANKS).toEqual([1, 2, 3, 4]);
    const ids = PERK_RANKS.flatMap((r) => PILOT_PERK_PAIRS[r].map((d) => d.id));
    expect(new Set(ids).size).toBe(8);
    expect(PERK_RANKS.every((r) => PILOT_RANKS[r])).toBe(true);
  });

  it('지금 계급까지만, 한 계급에 하나만 고르고 되돌릴 수 없다', () => {
    const c = newCampaign(1);
    const p = c.pilots[0];
    expect(pendingPerkRanks(p)).toEqual([]);
    expect(err(choosePerk(c, p.id, 'spare-flares'))).toBe('perk_unavailable');
    p.rank = 2; // 특기가 없던 옛 저장의 파일럿도 지금 계급까지 고를 수 있다
    expect(pendingPerkRanks(p)).toEqual([1, 2]);
    expect(err(choosePerk(c, p.id, 'escort-hunter'))).toBe('perk_unavailable');
    const n = ok(choosePerk(c, p.id, 'quick-reload')).campaign;
    expect(c.pilots[0].perks).toBeUndefined();
    expect(pendingPerkRanks(n.pilots[0])).toEqual([2]);
    expect(err(choosePerk(n, p.id, 'spare-flares'))).toBe('perk_unavailable');
    expect(err(choosePerk(n, 'nobody', 'roll-counter'))).toBe('unknown_pilot');
  });

  it('저장: 특기가 없는 옛 저장을 그대로 읽고, 잘못된 특기는 버린다', () => {
    const c = newCampaign(1);
    const old = parseSave(serializeSave(c, '2026-12-24'));
    if (old.status !== 'success') throw new Error(old.status);
    expect(old.campaign.pilots[0].perks).toBeUndefined();
    Object.assign(c.pilots[0], { rank: 2, perks: ['quick-reload', 'spare-flares', 'nothing', 'last-stand', 'roll-counter'] });
    c.pilots[0].log = [{ day: 3, ufoClass: 'hunter', outcome: 'shotDown', craft: '늑대 1', escortKills: 4, xp: 4, promotedTo: 1 }];
    const r = parseSave(serializeSave(c, '2026-12-24'));
    if (r.status !== 'success') throw new Error(r.status);
    expect(r.campaign.pilots[0].perks).toEqual(['quick-reload', 'roll-counter']);
    expect(r.campaign.pilots[0].log).toEqual(c.pilots[0].log);
  });
});

describe('복무 기록과 진급 알림', () => {
  const report = (c: ReturnType<typeof newCampaign>, kills: number): AirReport =>
    ({ contactId: 'none', interceptorId: c.interceptors[0].id, pilotId: c.pilots[0].id, outcome: 'shotDown', escortKills: kills, damageTaken: 0, hullAfter: 50, bossHpFracAfter: 0 }) as unknown as AirReport;

  it('출격마다 기록이 쌓이고, 진급하면 특기를 고르라고 알린다', () => {
    const c = newCampaign(1);
    const [d] = applyPilotReport(c, report(c, 0));
    expect(d).toMatchObject({ rankBefore: 0, rankAfter: 1, perkReady: true });
    expect(pilotDebriefText(d)).toMatch(/진급 부조종.*특기를 고를 수 있다/);
    expect(c.pilots[0].log?.[0]).toMatchObject({ outcome: 'shotDown', craft: c.interceptors[0].name, xp: 4, promotedTo: 1 });
    for (let i = 0; i < PILOT_LOG_MAX + 3; i++) applyPilotReport(c, report(c, 1));
    expect(c.pilots[0].log).toHaveLength(PILOT_LOG_MAX);
    const todos = hubTodos(campaignToBaseVm(c), { missionId: null }, false);
    expect(todos.find((t) => t.id === 'pilot-perk')).toMatchObject({ go: 'hangar' });
  });

  it('다음 계급까지 남은 경험을 계산한다', () => {
    expect(rankProgress({ rank: 1, xp: 7 })).toEqual({ next: PILOT_RANK_XP[2], left: 3, frac: 0.5 });
    expect(progressText({ rank: 1, xp: 7 })).toBe('조종까지 경험 3');
    expect(progressText({ rank: 5, xp: 60 })).toContain('최고 계급');
  });

  it('계급장은 여섯 계급이 모두 다르다', () => {
    expect(new Set(PILOT_RANKS.map((_, r) => renderRankBadge(r).data.join())).size).toBe(PILOT_RANKS.length);
  });
});

describe('공중전 효과', () => {
  it('여분 유인탄·빠른 재장전', () => {
    expect(run([]).craft[0]).toMatchObject({ flares: AIR_FLARE.max, flareMax: AIR_FLARE.max });
    expect(run(['spare-flares']).craft[0].flares).toBe(AIR_FLARE.max + PERK_FX.flareAdd);
    const i = newCampaign(1).interceptors[0];
    expect(interceptorStats(i, pilot(['quick-reload'])).bossDps).toBeGreaterThan(interceptorStats(i, pilot([])).bossDps);
  });

  it('회피 반격은 회피 뒤 잠깐만 세고, 편대 지휘는 동료에게만 걸린다', () => {
    const s = run(['roll-counter']);
    const base = damageMul(s);
    expect(airRoll(s)).toBe(true);
    expect(damageMul(s)).toBeCloseTo(base * PERK_FX.counterDamage);
    for (let i = 0; i < PERK_FX.counterTime * 60 + 2; i++) stepAir(s);
    expect(damageMul(s)).toBeCloseTo(base);
    const [a, b] = [run([], []), run(['wing-lead'], [])];
    expect(damageMul(b, b.craft[1])).toBeCloseTo(damageMul(a, a.craft[1]) * PERK_FX.wingDamage);
    expect(damageMul(b)).toBeCloseTo(damageMul(a));
  });

  it('추력 관리는 부스트를 오래 쓰게 한다', () => {
    const left = (perks: string[]): number => {
      const s = run(perks);
      s.moveX = 1;
      s.boostHeld = true;
      for (let i = 0; i < 60; i++) stepAir(s);
      return s.craft[0].boost;
    };
    expect(left(['thrust-control'])).toBeGreaterThan(left([]) + 0.05);
  });

  it('호위기 사냥·급소 사격은 자기 기체의 피해에만 걸린다', () => {
    const [hunter, weak, none] = [run(['escort-hunter']), run(['weak-point']), run([])].map((s) => s.craft[0]);
    expect([perkEscortMul(hunter), perkEscortMul(weak), perkEscortMul(none), perkEscortMul(null)]).toEqual([PERK_FX.escortDamage, 1, 1, 1]);
    expect([perkPartMul(weak), perkPartMul(hunter), perkPartMul(null)]).toEqual([PERK_FX.partDamage, 1, 1]);
  });

  it('버티기는 출격마다 한 번만 살린다', () => {
    const s = run(['last-stand']);
    const c = s.craft[0];
    c.invuln = 0;
    damageCraft(s, c, 9999);
    expect(c).toMatchObject({ alive: true, hull: 1, invuln: PERK_FX.lastStandInvuln });
    c.invuln = 0;
    damageCraft(s, c, 9999);
    expect(c.alive).toBe(false);
  });

  it('특기가 있어도 같은 시드는 같은 결과이고, 모르는 특기는 무시한다', () => {
    const play = (perks: string[]) => JSON.stringify(runBot({ ufoClass: 'scoutSmall', seed: 5, skills: { aim: 1 }, perks, maxSec: 30 }).report);
    const all = ['quick-reload', 'roll-counter', 'escort-hunter', 'last-stand'];
    expect(play(all)).toBe(play(all));
    expect(play(['nothing'])).toBe(play([]));
    expect(findPerk('nothing')).toBeNull();
  }, 60000);
});

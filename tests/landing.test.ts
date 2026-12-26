// 불시착 (19 문서 12.3·12.4절): 언제 생기는가, 어떤 작전이 되는가, 등급별 맵, 출입구를 여는 바깥 단계.
import { describe, expect, it } from 'vitest';
import { createAirRun, skipAirCrash, stepAir, type AirState } from '../src/air/air';
import { damageBoss } from '../src/air/combat';
import { AIR_BREAKUP_WEAPONS, AIR_LANDING_CHANCE, makeInterceptor } from '../src/content/aircraft';
import { BALANCE } from '../src/content/balance';
import { validateChapter } from '../src/content/chapters';
import { consoleVents, consoleZone, landingConsoles, landingMap } from '../src/content/landingMaps';
import { landingSite, UFO_NAMES } from '../src/content/ufos';
import { CELL, validateLayout, zoneCenter } from '../src/interior/layout';
import { applyAirReport } from '../src/meta/air';
import { newCampaign } from '../src/meta/campaign';
import { parseSave, serializeSave } from '../src/meta/save';
import { nearestTarget, objectiveMarkers } from '../src/presentation/guide/markers';
import { defaultSquad, missionChapter } from '../src/simulation/launch';
import type { RaidObjectiveState } from '../src/simulation/raid';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import type { MissionOffer, UfoClass } from '../src/squad/contract';
import { placeSquad } from './helpers';

const CLASSES = Object.keys(UFO_NAMES) as UfoClass[];

function shot(seed: number, weapon: string, firstKill = false): AirState {
  const s = createAirRun({ contact: { id: 'c1', ufoClass: 'scoutSmall', bossHpFrac: 1 }, interceptor: makeInterceptor('i1', '까마귀 1'), alienStage: 0, seed, ...(firstKill ? { firstKill: true as const } : {}) });
  damageBoss(s, 1e9, weapon);
  return s;
}
const share = (weapon: string, first = false): number => {
  let n = 0;
  for (let seed = 1; seed <= 400; seed++) if (shot(seed, weapon, first).boss!.fall === 'landing') n++;
  return n / 400;
};

describe('불시착이 생기는 때', () => {
  it('포로 끝내면 가끔, 교란포면 더 자주. 미사일과 첫 격추에서는 생기지 않는다', () => {
    expect(Math.abs(share('air-cannon') - AIR_LANDING_CHANCE.base)).toBeLessThan(0.07);
    expect(share('air-disruptor')).toBeGreaterThan(share('air-cannon') + 0.1);
    expect(share([...AIR_BREAKUP_WEAPONS][0])).toBe(0);
    expect(share('air-cannon', true)).toBe(0);
  });

  it('터지지 않고 내려앉으며, 보고에 불시착으로 남는다', () => {
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((k) => shot(k, 'air-cannon').boss!.fall === 'landing')!;
    const s = shot(seed, 'air-cannon');
    skipAirCrash(s);
    const crashed: unknown[] = [];
    for (let i = 0; i < 1200 && s.phase !== 'ended'; i++) {
      stepAir(s);
      for (const e of s.events) if (e.type === 'bossCrashed') crashed.push(e);
      s.events.length = 0;
    }
    const report = s.report ?? undefined;
    expect(crashed).toHaveLength(1);
    expect(crashed[0]).toMatchObject({ soft: true });
    expect(report?.crashSite).toMatchObject({ missionKind: 'raid', landing: true, salvageFrac: 1 });
  });
});

describe('불시착 작전과 저장', () => {
  const landed = () => {
    const c = newCampaign(5);
    c.contacts = [{ id: 'k1', regionId: 'eu-west', ufoClass: 'abductor', bossHpFrac: 1, expiresAtHour: 999, purpose: 'scout' } as unknown as (typeof c.contacts)[number]];
    const id = c.interceptors[0].id;
    const r = applyAirReport(c, {
      contactId: 'k1', interceptorId: id, outcome: 'shotDown', hullAfter: c.interceptors[0].hullMax, bossHpFracAfter: 0, escortKills: 0, damageTaken: 0, disruptorKill: false, timeSec: 60,
      crashSite: { ufoClass: 'abductor', missionKind: 'raid', expiresInHours: 48, salvageFrac: 1, landing: true },
    });
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r;
  };

  it('돌입 작전이 생기고 합금이 추락지보다 많으며, 저장을 거쳐도 그대로다', () => {
    const r = landed();
    const m = r.debrief.crashMission!;
    expect(m).toMatchObject({ kind: 'raid', origin: 'grounded', ufoClass: 'abductor', salvageFrac: 1, rewards: { alloy: landingSite('abductor').alloy } });
    const back = parseSave(serializeSave(r.campaign, 'x'));
    if (!('campaign' in back) || !back.campaign) throw new Error('불러오기 실패');
    expect(back.campaign.missions.find((x) => x.id === m.id)).toEqual(r.campaign.missions.find((x) => x.id === m.id));
  });
});

describe('불시착한 비행체의 맵', () => {
  it('등급과 시드마다 길이 이어지고, 작전이 가리키는 구역·환기구·문이 있다', () => {
    for (const u of CLASSES) {
      expect(validateChapter(missionChapter(offer(u)), BALANCE), u).toEqual([]);
      for (let seed = 1; seed <= 4; seed++) {
        const l = landingMap(u, seed);
        expect(validateLayout(l), `${u} ${seed}`).toEqual([]);
        const zones = new Set(l.zones.map((z) => z.id));
        const spawns = new Set(l.spawns.map((z) => z.id));
        for (let i = 0; i < landingConsoles(u); i++) {
          expect(zones.has(consoleZone(i))).toBe(true);
          for (const v of consoleVents(i)) expect(spawns.has(v), `${u} ${v}`).toBe(true);
        }
        for (const z of ['hatch-panel', 'bridge', 'command-seat']) expect(zones.has(z), z).toBe(true);
        expect(l.doors.map((d) => d.id)).toEqual(expect.arrayContaining(['hatch', 'bulkhead']));
      }
    }
  });

  it('등급마다 방 배치가 다르다', () => {
    expect(new Set(CLASSES.map((u) => landingMap(u, 1).cells.join('\n'))).size).toBe(CLASSES.length);
  });

  it('조종실은 출입구를 열어도 격문이 막고 있다', () => {
    for (const u of CLASSES) {
      const l = landingMap(u, 2);
      const closed = new Set<string>();
      for (const d of l.doors) if (d.id === 'bulkhead') for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) closed.add(`${d.cx + x},${d.cy + y}`);
      const at = (p: { x: number; y: number }) => [Math.floor((p.x - l.originX) / CELL), Math.floor((p.y - l.originY) / CELL)] as const;
      const seen = new Set<string>();
      const q = [at({ x: 0, y: 0 })];
      while (q.length > 0) {
        const [x, y] = q.pop()!;
        const k = `${x},${y}`;
        if (seen.has(k) || closed.has(k) || !'.~'.includes(l.cells[y]?.[x] ?? '#')) continue;
        seen.add(k);
        q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      expect(seen.has(at(zoneCenter(l, consoleZone(0))).join()), u).toBe(true);
      expect(seen.has(at(zoneCenter(l, 'command-seat')).join()), u).toBe(false);
    }
  });
});

function offer(ufoClass: UfoClass): MissionOffer {
  return { id: 'm', kind: 'raid', title: '', region: '', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 2, origin: 'grounded', ufoClass };
}
function landing(u: UfoClass): { s: RunState; o: RaidObjectiveState } {
  const s = createRunState(2, BALANCE, { mission: offer(u), squad: defaultSquad(4), threat: 1 });
  if (s.objective.kind !== 'raid') throw new Error('돌입 목표가 아님');
  return { s, o: s.objective };
}

describe('출입구를 여는 바깥 단계', () => {
  it('경비가 자리를 지키다가 가까이 가면 깨어난다', () => {
    const { s, o } = landing('transport');
    step(s);
    expect(o.guards.length).toBeGreaterThan(3);
    const g = [...o.guards];
    expect(g.every((e) => e.goal !== undefined)).toBe(true);
    placeSquad(s, o.hatch!.x - 250, o.hatch!.y);
    step(s);
    expect(o.guards).toHaveLength(0);
    expect(g.every((e) => e.goal === undefined)).toBe(true);
  });

  it('출입구 곁에 머물면 문이 열리고, 그 전에는 화살표가 출입구를 가리키고 제어반은 움직이지 않는다', () => {
    const { s, o } = landing('abductor');
    s.sandbox = { invincible: true, spawnPaused: true };
    step(s);
    const door = s.walls!.layout.doors.find((d) => d.id === 'hatch')!;
    const shut = (): boolean => s.walls!.grid.blocked(door.cx, door.cy + 2);
    expect(shut()).toBe(true);
    expect(nearestTarget(objectiveMarkers(s), s.player.x, s.player.y)).toMatchObject({ label: '출입구' });
    placeSquad(s, o.consoles[0].x, o.consoles[0].y);
    for (let i = 0; i < 30; i++) step(s);
    expect(o.consoles[0].ticks).toBe(0);
    placeSquad(s, o.hatch!.x, o.hatch!.y);
    let opened = 0;
    for (let i = 0; i <= o.hatch!.need; i++) {
      step(s);
      opened += s.events.filter((e) => e.type === 'hatchOpened').length;
      s.events.length = 0;
    }
    expect(opened).toBe(1);
    expect(shut()).toBe(false);
    expect(nearestTarget(objectiveMarkers(s), s.player.x, s.player.y)).toMatchObject({ label: '제어반' });
  });
});

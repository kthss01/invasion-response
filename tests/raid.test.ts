// 비행체 돌입 (결정 62, 11 문서 3.4): 제어반 → 조종실 격문 → 지휘 개체 → 착륙장 탈출, 착륙지 작전 생성
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { validateChapter } from '../src/content/chapters';
import { GENERAL_OPERATIONS } from '../src/content/operations';
import { newCampaign } from '../src/meta/campaign';
import { createLandedMission } from '../src/meta/strategy/offers';
import { routeAhead } from '../src/presentation/interiorView';
import { nearestTarget, objectiveMarkers } from '../src/presentation/guide/markers';
import { placeGuides } from '../src/presentation/guide/placeGuides';
import { minimapTerrain } from '../src/presentation/minimap/minimapModel';
import { damageEnemy } from '../src/simulation/combat';
import { defaultSquad } from '../src/simulation/launch';
import { objectiveAchieved, objectiveComplete } from '../src/simulation/objectives';
import type { RaidObjectiveState } from '../src/simulation/raid';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import type { MissionOffer } from '../src/squad/contract';
import { levelBot } from '../tools/level/bot';
import { placeSquad } from './helpers';

const OFFER: MissionOffer = { id: 't', kind: 'raid', title: '시험', region: '시험장', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 3 };

function raid(seed = 3): { s: RunState; o: RaidObjectiveState } {
  const s = createRunState(seed, BALANCE, { mission: { ...OFFER, seed }, squad: defaultSquad(4), threat: 1 });
  s.sandbox = { invincible: true, spawnPaused: true };
  if (s.objective.kind !== 'raid') throw new Error('돌입 목표가 아님');
  return { s, o: s.objective };
}
const ticks = (s: RunState, n: number): void => {
  for (let i = 0; i < n; i++) step(s);
};
/** 제어반 곁에 서서 끝까지 머문다 */
function cut(s: RunState, o: RaidObjectiveState, i: number): void {
  placeSquad(s, o.consoles[i].x, o.consoles[i].y);
  ticks(s, o.consoles[i].need + 1);
}
const doorOpen = (s: RunState): boolean => {
  const d = s.walls!.layout.doors.find((x) => x.id === 'bulkhead')!;
  return !s.walls!.grid.blocked(d.cx, d.cy + 2);
};

describe('비행체 돌입', () => {
  it('실내 맵에서 시작하고, 제어반과 지휘 개체 자리는 어떤 시드에서도 빈 바닥이다', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { s, o } = raid(seed);
      expect(s.walls).not.toBeNull();
      expect(o.consoles).toHaveLength(2);
      for (const c of o.consoles) expect(s.walls!.grid.blockedAt(c.x, c.y), `시드 ${seed}`).toBe(false);
      expect(doorOpen(s)).toBe(false);
    }
  });

  it('제어반을 어느 순서로 꺼도 둘 다 꺼야 격문이 열리고 지휘 개체가 나온다', () => {
    for (const order of [[0, 1], [1, 0]]) {
      const { s, o } = raid();
      cut(s, o, order[0]);
      expect(o.cut).toBe(1);
      expect(doorOpen(s)).toBe(false);
      expect(o.leader).toBeNull();
      cut(s, o, order[1]);
      expect(doorOpen(s)).toBe(true);
      expect(o.leader?.alive).toBe(true);
      expect(objectiveAchieved(s)).toBe(false);
    }
  });

  it('지휘 개체를 쓰러뜨리면 착륙장으로 수송기가 오고, 타고 떠나면 성공이다', () => {
    const { s, o } = raid();
    cut(s, o, 0);
    cut(s, o, 1);
    damageEnemy(s, o.leader!, 1e9, 0);
    if (o.leader!.alive) damageEnemy(s, o.leader!, 1e9, 0); // 첫 피해는 보호막이 받는다
    ticks(s, 2);
    expect(objectiveAchieved(s)).toBe(true);
    const landing = s.walls!.layout.landing!;
    expect(s.dropship).toMatchObject({ x: landing.x, y: landing.y });
    placeSquad(s, landing.x, landing.y);
    for (let i = 0; i < 60 * 60 && s.phase !== 'ended'; i++) step(s);
    expect(objectiveComplete(s)).toBe(true);
    expect(s.outcome).toMatchObject({ result: 'victory', reason: 'raided' });
  });

  it('제어반에 머무는 동안 그 방에서 경비가 나오고, 발밑에서는 나오지 않는다', () => {
    const { s, o } = raid();
    s.sandbox = { invincible: true, spawnPaused: false };
    s.balance.spawn.schedule = [];
    placeSquad(s, o.consoles[0].x, o.consoles[0].y);
    step(s);
    expect(s.enemies).toHaveLength(o.def.alarm.count);
    for (const e of s.enemies) expect(Math.hypot(e.x - s.player.x, e.y - s.player.y)).toBeGreaterThan(250);
    ticks(s, Math.round(o.def.alarm.interval * 60));
    // 실내 무리 배율 (결정 82): 소수 몫은 모아 두었다가 다음 경비에 더한다
    expect(s.enemies.length + s.kills).toBe(Math.floor(o.def.alarm.count * 2 * s.balance.spawn.horde.count));
  });

  it('지휘 개체는 분대가 조종실에 들어오기 전에는 자리를 지킨다', () => {
    const { s, o } = raid();
    cut(s, o, 0);
    cut(s, o, 1);
    const at = { x: o.leader!.x, y: o.leader!.y };
    ticks(s, 300);
    expect(Math.hypot(o.leader!.x - at.x, o.leader!.y - at.y)).toBeLessThan(30);
    expect(o.engagedTick).toBe(-1);
    placeSquad(s, at.x - 500, at.y);
    ticks(s, 60);
    expect(o.engagedTick).toBeGreaterThan(0);
    expect(o.leader!.x).toBeLessThan(at.x - 30);
  });

  it('싸우던 분대가 멀리 달아나도 지휘 개체는 순간 이동하지 않고 길을 따라 쫓는다', () => {
    const { s, o } = raid();
    cut(s, o, 0);
    cut(s, o, 1);
    placeSquad(s, o.leader!.x - 400, o.leader!.y);
    ticks(s, 30);
    const from = { x: o.leader!.x, y: o.leader!.y };
    placeSquad(s, 0, 0);
    ticks(s, 60);
    const moved = Math.hypot(o.leader!.x - from.x, o.leader!.y - from.y);
    expect(moved).toBeGreaterThan(40);
    expect(moved).toBeLessThan(o.leader!.speed * 1.5);
  });

  it('같은 시드로 같은 판을 돌리면 결과가 같다', () => {
    const run = (): string => {
      const { s } = raid(11);
      s.sandbox = { invincible: true, spawnPaused: false };
      for (let i = 0; i < 1500; i++) {
        levelBot(s, 'standard');
        step(s);
      }
      return JSON.stringify([s.objective, s.enemies.map((e) => [e.x, e.y, e.hp]), s.squad.map((m) => [m.x, m.y])]);
    };
    expect(run()).toBe(run());
  });

  it('화살표는 벽 너머가 아니라 가는 길을 가리키고, 표시 때문에 시뮬레이션이 달라지지 않는다', () => {
    const { s, o } = raid();
    ticks(s, 1);
    const at = routeAhead(s, o.consoles[0].x, o.consoles[0].y)!;
    expect(s.walls!.grid.clear(s.player.x, s.player.y, at.x, at.y)).toBe(true);
    expect(s.walls!.squadField.builds).toBe(1);
    placeSquad(s, o.consoles[0].x + 60, o.consoles[0].y);
    expect(routeAhead(s, o.consoles[0].x, o.consoles[0].y)).toBeNull();
  });

  it('목표 화살표가 벽 너머 직선이 아니라 길을 가리키고 거리는 길의 길이다', () => {
    const { s } = raid();
    ticks(s, 1);
    const p = s.player;
    const markers = objectiveMarkers(s);
    const target = nearestTarget(markers, p.x, p.y)!;
    expect(target.label).toBe('제어반');
    const view = { cx: 683, cy: 384, halfW: 683, halfH: 384, scale: 1 };
    const main = placeGuides(markers, p.x, p.y, view, [], (m) => routeAhead(s, m.x, m.y)).find((g) => g.size === 'main')!;
    expect(main.distance).toBeGreaterThan(Math.hypot(target.x - p.x, target.y - p.y));
    expect(Math.abs(main.angle)).toBeLessThan(0.5); // 두 방은 위아래지만 먼저 오른쪽 선체 틈으로 가야 한다
  });

  it('미니맵에 벽과 닫힌 격문이 그려지고, 격문이 열리면 사라진다', () => {
    const { s, o } = raid();
    const d = s.walls!.layout.doors[0];
    const at = { x: s.walls!.layout.originX + (d.cx + 0.5) * 40, y: s.walls!.layout.originY + (d.cy + 2.5) * 40 };
    const blocked = (): boolean => minimapTerrain(s)!.walls.some((b) => at.x > b.x0 && at.x < b.x1 && at.y > b.y0 && at.y < b.y1);
    expect(blocked()).toBe(true);
    cut(s, o, 0);
    cut(s, o, 1);
    expect(blocked()).toBe(false);
  });

  it('실내 맵이 없는 돌입 정의는 검증에서 걸린다', () => {
    expect(validateChapter({ ...GENERAL_OPERATIONS.raid!, interior: undefined }, BALANCE).join()).toContain('interior');
  });
});

describe('착륙지 작전', () => {
  const kinds = (ufoClass: 'scoutSmall' | 'transport'): Set<string> => {
    const out = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const c = newCampaign(seed);
      const contact = { ufoClass, regionId: c.missions.find((m) => m.regionId)?.regionId } as Parameters<typeof createLandedMission>[1];
      const m = createLandedMission(c, contact);
      if (m) out.add(m.kind);
    }
    return out;
  };
  it('내려앉은 비행체에서 돌입이 나오고, 소형 정찰선에서는 나오지 않는다', () => {
    expect(kinds('transport')).toContain('raid');
    expect(kinds('transport').size).toBeGreaterThan(1);
    const small = kinds('scoutSmall');
    expect(small.size).toBeGreaterThan(0);
    expect(small).not.toContain('raid');
  });
});

// 기지 방어전 (docs/design/13-base-defense.md 3절): 침입 지점, 장치, 승패, 벽
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { BASE_DEFENSE } from '../src/content/baseDefense';
import { validateChapter } from '../src/content/chapters';
import { SUPPORTED_MISSION_KINDS } from '../src/squad/contract';
import { defaultConfig, defendIdOf, missionIds, normalizeConfig } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { SANDBOX_PRESETS } from '../src/sandbox/presets';
import { groundSummary, SandboxEventTally } from '../src/sandbox/stats';
import { findScenario } from '../src/sandbox/scenarios';
import { applyScene } from '../src/sandbox/scenes';
import type { SandboxDefendId } from '../src/sandbox/bases';
import { nearestTarget, objectiveMarkers } from '../src/presentation/guide/markers';
import { eventNotice, objectiveLine } from '../src/presentation/objectiveText';
import { queueCommand } from '../src/simulation/commands';
import type { DefendObjectiveState } from '../src/simulation/defend';
import { damageEnemy } from '../src/simulation/combat';
import { createEnemy } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { run, wipe } from './helpers';

function defend(id: SandboxDefendId, seed = 1): { s: RunState; o: DefendObjectiveState } {
  const base = defaultConfig().ground;
  const s = createRunState(seed, structuredClone(BALANCE), buildRunLaunch({ ...base, mission: `defend:${id}`, garrison: false, horde: false, seed }));
  if (s.objective.kind !== 'defend') throw new Error('방어 목표가 아니다');
  return { s, o: s.objective };
}

/** 대원이 죽지 않게 하고 시각 t 까지 진행 */
function until(s: RunState, t: number, each?: () => void): void {
  while (s.time < t && !s.outcome) {
    for (const m of s.squad) m.hp = m.maxHp;
    each?.();
    step(s);
  }
}

describe('기지 방어전 정의', () => {
  it('작전 정의가 검증을 통과하고, 캠페인이 내는 종류에는 들어가지 않는다', () => {
    for (const c of Object.values(BASE_DEFENSE)) expect(validateChapter(c, BALANCE)).toEqual([]);
    expect(SUPPORTED_MISSION_KINDS as readonly string[]).not.toContain('defend');
  });

  it('테스트 모드 목록·프리셋에 있고 설정을 저장했다 읽어도 남는다', () => {
    expect(missionIds().filter((m) => defendIdOf(m))).toHaveLength(4);
    const presets = SANDBOX_PRESETS.filter((p) => p.id.startsWith('defend-'));
    expect(presets).toHaveLength(3);
    for (const p of presets) {
      const c = p.apply(defaultConfig());
      expect(defendIdOf(c.ground.mission)).not.toBeNull();
      expect(normalizeConfig(JSON.parse(JSON.stringify(c))).ground.mission).toBe(c.ground.mission);
    }
  });
});

describe('침입과 장치', () => {
  it('예고 5초 뒤에 열리고, 적은 열린 침입 지점에서만 나온다', () => {
    const { s, o } = defend('room');
    const seen: string[] = [];
    const known = new Set<number>();
    while (s.time < 30) {
      s.events.length = 0;
      step(s);
      for (const e of s.events) if (e.type === 'breachWarning' || e.type === 'breachOpened') seen.push(`${e.type}@${Math.round(s.time)}`);
      for (const e of s.enemies) {
        if (known.has(e.id)) continue;
        known.add(e.id);
        expect(o.breaches.some((b) => b.state === 'open' && Math.hypot(b.x - e.x, b.y - e.y) < 120)).toBe(true);
      }
    }
    expect(seen).toEqual(['breachWarning@0', 'breachOpened@5', 'breachWarning@20', 'breachOpened@25']);
    expect(known.size).toBeGreaterThan(5);
  });

  it('붙은 적이 0.5초마다 장치를 깎고, 지휘실 장치가 0이 되면 함락이다', () => {
    const { s, o } = defend('room');
    const d = o.devices[0];
    for (const m of s.squad) m.invuln = 1e9;
    s.balance.squadWeapons = Object.fromEntries(Object.entries(s.balance.squadWeapons).map(([k, w]) => [k, { ...w, damage: 0 }])) as typeof s.balance.squadWeapons;
    const e = createEnemy(s, 'chaser', d.x, d.y - 40);
    e.id = 0; // 장치를 노리는 쪽
    e.hp = e.maxHp = 1e9;
    run(s, 1.2);
    expect(d.maxHp - d.hp).toBeGreaterThanOrEqual(e.contactDamage * 2);
    d.hp = 1;
    run(s, 1);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'overrun' });
  });

  it('시설을 잃어도 끝나지 않고 알림만 뜬다', () => {
    const { s, o } = defend('normal');
    const hangar = o.devices[0];
    hangar.hp = 1;
    for (let i = 0; i < 4; i++) createEnemy(s, 'chaser', hangar.x + 30, hangar.y);
    const notices: string[] = [];
    for (let i = 0; i < 120 && hangar.hp > 0; i++) {
      s.events.length = 0;
      step(s);
      for (const ev of s.events) if (ev.type === 'deviceLost') notices.push(eventNotice(ev) ?? '');
    }
    expect(hangar.hp).toBe(0);
    expect(notices).toEqual(['격납고 상실 — 적이 더 몰려온다.']);
    expect(s.outcome).toBeNull();
  });
});

describe('승패', () => {
  it('방 하나는 90초를 버티면 이긴다. 쓰러진 대원도 살아 돌아온다', () => {
    const { s, o } = defend('room');
    until(s, 89, () => {
      o.devices[0].hp = o.devices[0].maxHp;
    });
    expect(s.outcome).toBeNull();
    s.squad[0].state = 'downed';
    s.squad[0].bleed = 30;
    run(s, 2);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'held' });
    expect(s.squad[0].state).not.toBe('dead');
    const g = groundSummary(s, new SandboxEventTally());
    expect(g.outcome).toBe('방어 성공');
    expect(g.devices?.[0].name).toBe('지휘실');
    expect(g.devices?.[0].left).toBeGreaterThan(0);
  });

  it('기지는 3막 순서로 열리고, 침공 대장을 쓰러뜨려야 이긴다', () => {
    const { s, o } = defend('small');
    const acts = new Set<number>();
    until(s, 286, () => {
      for (const d of o.devices) d.hp = d.maxHp;
      for (const e of s.enemies) if (!e.commander && s.tick % 60 === 0) damageEnemy(s, e, 1e9);
      for (const b of o.breaches) if (b.state === 'open') acts.add(b.act);
    });
    expect([...acts]).toEqual([0, 1, 2]);
    expect(o.leader?.alive).toBe(true);
    expect(s.outcome).toBeNull();
    o.leader!.elite!.shield = 0;
    damageEnemy(s, o.leader!, 1e9);
    run(s, 0.1);
    expect(s.outcome).toEqual({ result: 'victory', reason: 'held' });
  });

  it('전멸하면 지고, 철수 명령은 듣지 않는다', () => {
    const { s } = defend('normal');
    queueCommand(s, { type: 'requestExtraction' });
    run(s, 0.5);
    expect(s.dropship).toBeNull();
    expect(s.abortRequested).toBe(false);
    wipe(s);
    run(s, 0.5);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
  });
});

describe('벽과 결정성', () => {
  it('3막 내내 대원과 적이 벽 밖으로 나가지 않는다', { timeout: 30_000 }, () => {
    const { s, o } = defend('deep', 2);
    let checked = 0;
    until(s, 150, () => {
      for (const d of o.devices) d.hp = d.maxHp;
      s.moveX = Math.sin(s.time * 0.7);
      s.moveY = Math.cos(s.time * 0.31);
      if (s.tick % 10) return;
      for (const q of [...s.squad, ...s.enemies.filter((e) => e.alive)]) {
        expect(s.walls!.grid.blockedAt(q.x, q.y)).toBe(false);
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(1000);
  });

  it('같은 시드와 입력이면 같은 결과다', () => {
    const go = (): string => {
      const { s, o } = defend('normal', 9);
      run(s, 60);
      return JSON.stringify([s.kills, o.devices.map((d) => d.hp), s.squad.map((m) => [m.x, m.y, m.hp])]);
    };
    expect(go()).toBe(go());
  });

  it('화살표는 이번 막에서 맞고 있는 장치를 먼저 가리키고, 미니맵에는 침입 지점도 나온다', () => {
    const { s, o } = defend('normal');
    until(s, 1);
    expect(nearestTarget(objectiveMarkers(s), s.player.x, s.player.y)?.label).toBe('격납고');
    expect(objectiveMarkers(s).some((m) => m.kind === 'breach')).toBe(true); // 5초 예고 중
    until(s, 100, () => {
      for (const d of o.devices) d.hp = d.maxHp;
    });
    for (const d of o.devices) d.hitTick = -1;
    const hit = o.devices.filter((d) => d.act === 1)[1];
    hit.hitTick = s.tick;
    const targets = objectiveMarkers(s).filter((m) => m.guide === 'target');
    expect(targets).toHaveLength(1);
    expect([targets[0].x, targets[0].y]).toEqual([hit.x, hit.y]);
  });

  it('상황 카드: 마지막 방어는 3막 직전에서 시작하고, 앞 막의 침입 지점은 닫혀 있다', () => {
    const c = findScenario('defend-final')!.apply(defaultConfig());
    const s = createRunState(5, structuredClone(BALANCE), buildRunLaunch({ ...c.ground, horde: false }));
    s.sandbox = { invincible: false, spawnPaused: false };
    applyScene(s, c.ground.scene);
    step(s);
    expect(s.garrison!.groups.every((g) => g.arrived && g.members.length === 4)).toBe(true); // 도중에 시작해도 지원조까지 와 있다
    const o = s.objective;
    if (o.kind !== 'defend') throw new Error('방어 목표가 아니다');
    expect(s.time).toBeGreaterThan(231);
    expect(o.act).toBe(2);
    expect(o.breaches.filter((b) => b.act < 2).every((b) => b.state === 'done')).toBe(true);
    until(s, 290, () => {
      for (const d of o.devices) d.hp = d.maxHp;
    });
    expect(o.leader).not.toBeNull();
  });

  it('목표 문구가 막마다 바뀐다', () => {
    const { s, o } = defend('normal');
    run(s, 0.1);
    expect(objectiveLine(s).text).toContain('격납고 방어');
    until(s, 80, () => {
      for (const d of o.devices) d.hp = d.maxHp;
    });
    expect(objectiveLine(s).text).toContain('숨 고르기');
  });
});

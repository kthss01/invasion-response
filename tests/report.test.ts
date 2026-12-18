// 런 → 기지 결과 보고 (MissionReport). 작업 A 6단계.
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { applyMissionReport, chooseMission, newCampaign } from '../src/meta';
import { damageEnemy, enemyStableId } from '../src/simulation/combat';
import { requestAbort } from '../src/simulation/objectives';
import { buildMissionReport } from '../src/simulation/report';
import { resolveLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { addEnemy, noFire, placeSquad, quietBalance, quietRun, run, soldier, squadRun, wipe } from './helpers';

const HZ = 60;

describe('MissionReport (작업 A 6단계)', () => {
  it('작전이 끝나기 전에는 만들 수 없다', () => {
    expect(() => buildMissionReport(quietRun())).toThrow();
  });

  it('철수: aborted, 업혀 나온 대원은 부상, 남겨진 대원은 전사', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' }), soldier({ id: 'b' }), soldier({ id: 'c' })]);
    const [a, b, c] = s.squad;
    b.state = 'carried';
    b.hp = 0;
    b.carriedBy = 0;
    b.downedCount = 1;
    a.carrying = 1;
    c.state = 'downed';
    c.hp = 0;
    c.downedCount = 1;
    requestAbort(s);
    const ex = s.extraction!;
    placeSquad(s, ex.x, ex.y);
    c.x = ex.x + 2000;
    step(s);
    const r = buildMissionReport(s);
    expect(r.missionId).toBe(s.launch.mission.id);
    expect(r.outcome).toBe('aborted');
    expect(r.soldiers.map((x) => [x.id, x.outcome])).toEqual([
      ['a', 'ok'],
      ['b', 'wounded'],
      ['c', 'kia'],
    ]);
    expect(r.loot?.captives).toEqual([]);
  });

  it('전멸: failed, 전원 전사', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' }), soldier({ id: 'b' })]);
    wipe(s);
    step(s);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('failed');
    expect(r.soldiers.every((x) => x.outcome === 'kia')).toBe(true);
  });

  it('처치 기록: 대원별 처치·사격 수, 적 안정 ID별 처치와 폭발 처치', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' }), soldier({ id: 'b' })]);
    const e1 = addEnemy(s, 'chaser', 300, 0);
    const e2 = addEnemy(s, 'brute', 300, 50);
    const e3 = addEnemy(s, 'chaser', 300, 100);
    damageEnemy(s, e1, 1e6, 0);
    damageEnemy(s, e2, 1e6, 1);
    damageEnemy(s, e3, 1e6, 1, true); // 폭발 처치
    s.squad[0].shotsFired = 12;
    s.squad[0].shotsHit = 7;
    requestAbort(s);
    placeSquad(s, s.extraction!.x, s.extraction!.y);
    step(s);
    const r = buildMissionReport(s);
    expect(r.soldiers.map((x) => x.kills)).toEqual([1, 2]);
    expect([r.soldiers[0].shotsFired, r.soldiers[0].shotsHit]).toEqual([12, 7]);
    expect(r.loot?.killsByEnemy).toEqual({ chaser: 2, brute: 1 });
    expect(r.loot?.explosiveKillsByEnemy).toEqual({ chaser: 1 });
  });

  it('안정 ID: 보스는 invasion_leader, 포획 대상은 warden, 원거리 개체는 원거리 종류', () => {
    const s = quietRun();
    s.tick = 300 * HZ - 1;
    step(s);
    expect(enemyStableId(s.boss!)).toBe('invasion_leader');
    const w = addEnemy(s, 'brute', 100, 0);
    w.captureHp = 10;
    expect(enemyStableId(w)).toBe('warden');
  });

  it('포획 작전 성공: 지휘 개체를 포로로 데려온다', () => {
    const ch3 = CHAPTERS.find((c) => c.objective.kind === 'capture')!;
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' })], 3, ch3);
    const obj = s.objective;
    if (obj.kind !== 'capture') throw new Error('포획 작전이 아니다');
    obj.captured = true;
    step(s);
    const ex = s.extraction!;
    expect(ex.cause).toBe('objective');
    placeSquad(s, ex.x, ex.y);
    step(s);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('success');
    expect(r.loot?.captives).toEqual(['warden']);
  });

  it('메타 왕복: 작전실 출격 → 런 → 보고 → applyMissionReport 가 받아들인다', () => {
    const c = newCampaign(21);
    const story = c.missions.find((m) => m.story)!;
    const ids = c.roster.filter((x) => x.status === 'ready').slice(0, 4).map((x) => x.id);
    const chosen = chooseMission(c, story.id, ids);
    if (!chosen.ok) throw new Error(chosen.error);
    const launch = chosen.launch;
    const { chapter, launch: resolved } = resolveLaunch(launch, 21);
    const s = createRunState(21, quietBalance(noFire), resolved, chapter);
    run(s, 2);
    wipe(s); // 결과 형식만 본다
    step(s);
    const r = buildMissionReport(s);
    expect(r.soldiers.map((x) => x.id)).toEqual(ids);
    const applied = applyMissionReport(chosen.campaign, r);
    if (!applied.ok) throw new Error(applied.error);
    expect(applied.debrief.outcome).toBe('failed');
    expect(applied.debrief.kia.length).toBe(4);
  });
});

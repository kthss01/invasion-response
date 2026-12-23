// 챕터 4~7 (작업 04): 구조·파괴 목표, 연결체, 예고 구역 피해, 챕터 보스 행동, 2부 연속 작전.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { spawnChapterBoss, spawnLinkerPair } from '../src/simulation/chapterThreats';
import { damageEnemy, enemyStableId } from '../src/simulation/combat';
import { objectiveAchieved } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import type { RunState } from '../src/simulation/state';
import { addEnemy, noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

/** 자동 생성·연결체 일정이 없는 챕터 복사본 */
function quietChapter(id: string, mutate?: (c: ChapterDef) => void): ChapterDef {
  const c = structuredClone(findChapter(id)!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  mutate?.(c);
  return c;
}

/** 쏘지 않는 분대로 챕터 런 */
function chapterRun(id: string, mutate?: (c: ChapterDef) => void, squad = [soldier()]): RunState {
  return squadRun(quietBalance(noFire), squad, 1, quietChapter(id, mutate));
}

describe('챕터 4~7 데이터', () => {
  it('챕터 1~7 이 검증을 통과하고, 4~7 은 목표나 보스 행동이 앞 챕터와 다르다', () => {
    for (const c of CHAPTERS) expect(validateChapter(c, BALANCE), c.id).toEqual([]);
    const sig = CHAPTERS.map((c) => `${c.objective.kind}/${c.boss.enabled ? (c.boss.profile ?? 'charger') : '-'}`);
    expect(new Set(sig).size).toBe(sig.length);
  });
});

describe('연결체 (03 3.2)', () => {
  it('3초 뒤 원천이 근처 대형 개체에 연결, 받는 쪽은 피해 −30%·회복, 원천이 죽으면 대형은 최대 HP 10% 피해', () => {
    const s = chapterRun('ch4-night-of-fear');
    placeSquad(s, -700, 0);
    const brute = addEnemy(s, 'brute', 0, 0);
    brute.speed = 0;
    spawnLinkerPair(s, 60, 0);
    const [src, mate] = s.enemies.filter((e) => e.role === 'linker');
    src.speed = mate.speed = 0;
    expect(src.link!.source).toBe(true);
    run(s, BALANCE.linker.linkDelay + 0.1);
    expect(src.link!.targetId).toBe(brute.id);
    expect(brute.linkCount).toBe(1);
    expect(s.events.some((e) => e.type === 'linkFormed')).toBe(true);
    const hp = brute.hp;
    damageEnemy(s, brute, 10, 0);
    expect(hp - brute.hp).toBe(Math.round(10 * BALANCE.linker.damageTakenMul));
    brute.hp = 50;
    run(s, 1);
    expect(brute.hp).toBeGreaterThan(50);
    const before = brute.hp;
    damageEnemy(s, src, 1e6, 0);
    expect(brute.linkCount).toBe(0);
    expect(before - brute.hp).toBeCloseTo(brute.maxHp * BALANCE.linker.largeBreakFrac, 0);
    expect(enemyStableId(src)).toBe('linker');
  });

  it('대형 개체가 없으면 짝에게 연결, 원천이 죽으면 짝도 즉사한다', () => {
    const s = chapterRun('ch4-night-of-fear');
    placeSquad(s, -700, 0);
    spawnLinkerPair(s, 0, 0);
    const [src, mate] = s.enemies.filter((e) => e.role === 'linker');
    src.speed = mate.speed = 0;
    run(s, BALANCE.linker.linkDelay + 0.1);
    expect(src.link!.targetId).toBe(mate.id);
    damageEnemy(s, src, 1e6, 0);
    expect(mate.alive).toBe(false);
  });

  it('연결선이 연막을 지나면 끊긴다 (의무병 대응수)', () => {
    const s = chapterRun('ch4-night-of-fear');
    placeSquad(s, -700, 0);
    spawnLinkerPair(s, 0, 0);
    const [src, mate] = s.enemies.filter((e) => e.role === 'linker');
    src.speed = mate.speed = 0;
    run(s, BALANCE.linker.linkDelay + 0.1);
    expect(mate.linkCount).toBe(1);
    s.squadFx.smokes.push({ x: 0, y: 0, radius: 100, left: 5, reduction: 0.4 });
    step(s);
    expect(mate.linkCount).toBe(0);
    expect(s.events.some((e) => e.type === 'linkBroken' && e.cause === 'smoke')).toBe(true);
  });
});

describe('챕터 보스', () => {
  it('번식 모체: 움직이지 않고 5초마다 번식체 2 를 낳는다', () => {
    const s = chapterRun('ch4-night-of-fear');
    placeSquad(s, -1500, 0);
    const b = spawnChapterBoss(s, 'brood_mother', 0, 0);
    run(s, BALANCE.chapterBosses.brood_mother.spawnInterval + 0.05);
    expect(b.x).toBe(0);
    expect(s.enemies.filter((e) => e.role === 'infector')).toHaveLength(2);
    expect(enemyStableId(b)).toBe('brood_mother');
  });

  it('중보행 포대: 대원 자리에 예고 원을 깔고, 예고가 끝나면 원 안 대원이 다친다', () => {
    const s = chapterRun('ch5-backtrace');
    const b = spawnChapterBoss(s, 'walker', 600, 0);
    b.speed = 0;
    const w = BALANCE.chapterBosses.walker;
    run(s, w.volleyInterval + 0.05);
    expect(s.hazards.length).toBeGreaterThan(0);
    const hp = s.squad[0].hp;
    const h = s.hazards[0];
    h.x = s.squad[0].x; // 산포를 없애 확실히 맞게
    h.y = s.squad[0].y;
    run(s, w.telegraph);
    expect(s.squad[0].hp).toBeLessThan(hp);
    expect(s.events.some((e) => e.type === 'hazardBlast')).toBe(true);
  });

  it('둥지 통제체: 연결체를 불러 자신에게 연결하면 받는 피해 ×0.3, 정신 파동 예고', () => {
    const s = chapterRun('ch6-nest');
    placeSquad(s, -1500, 0);
    const b = spawnChapterBoss(s, 'nest_controller', 0, 0);
    b.speed = 0;
    const c = BALANCE.chapterBosses.nest_controller;
    run(s, c.linkInterval + BALANCE.linker.linkDelay + 0.2);
    for (const e of s.enemies) if (e.role === 'linker') e.speed = 0;
    expect(b.linkCount).toBe(c.linkPairs);
    expect(s.hazards.some((h) => h.kind === 'pulse') || s.events.some((e) => e.type === 'bossAction' && e.action === 'pulse')).toBe(true);
    const hp = b.hp;
    damageEnemy(s, b, 100, 0);
    expect(hp - b.hp).toBe(Math.round(100 * c.linkedDamageMul));
  });

  it('챕터 7: 주재체 흰빛 막이면 피해 무효, 쓰러지면 작전 보스가 아니며 4초 뒤 근원체가 나온다', () => {
    const s = chapterRun('ch7-source');
    placeSquad(s, -1500, 0);
    const o = spawnChapterBoss(s, 'overseer', 0, 0);
    o.ai!.wardLeft = 1;
    const hp = o.hp;
    damageEnemy(s, o, 100, 0);
    expect(o.hp).toBe(hp);
    o.ai!.wardLeft = 0;
    damageEnemy(s, o, 1e9, 0);
    expect(o.alive).toBe(false);
    expect(s.bossDefeated).toBe(false);
    expect(s.events.some((e) => e.type === 'stageCleared')).toBe(true);
    run(s, BALANCE.chapterBosses.origin.stageDelay + 0.1);
    expect(s.boss?.role).toBe('origin');
    expect(s.boss?.alive).toBe(true);
    const origin = s.boss!;
    // 방사 탄
    run(s, BALANCE.chapterBosses.origin.ringInterval + 0.1);
    expect(s.enemyShots.length).toBeGreaterThan(0);
    damageEnemy(s, origin, 1e9, 0);
    expect(s.bossDefeated).toBe(true);
    expect(objectiveAchieved(s)).toBe(true);
  });
});

describe('구조 목표 (챕터 4)', () => {
  it('대원이 다가가면 따라오고, 필요 인원 + 번식 모체 처치면 목표 달성', () => {
    const s = chapterRun('ch4-night-of-fear', (c) => (c.boss.time = 1));
    const o = s.objective;
    if (o.kind !== 'rescue') throw new Error('구조 목표가 아님');
    for (let i = 0; i < o.def.required; i++) {
      const c = o.civilians[i];
      placeSquad(s, c.x, c.y);
      step(s);
      expect(c.state).toBe('following');
    }
    run(s, 1);
    expect(o.following).toBe(o.def.required);
    expect(objectiveAchieved(s)).toBe(false); // 번식 모체가 아직 살아 있다
    damageEnemy(s, s.boss!, 1e9, 0);
    step(s);
    expect(objectiveAchieved(s)).toBe(true);
    expect(s.dropship).not.toBeNull();
  });

  it('살아 있는 시민이 필요 인원보다 적어지면 구조 불가로 자동 철수 (진행이 막히지 않는다)', () => {
    const s = chapterRun('ch4-night-of-fear');
    const o = s.objective;
    if (o.kind !== 'rescue') throw new Error('구조 목표가 아님');
    const kill = o.civilians.length - o.def.required + 1;
    // 숨은 시민은 다치지 않는다
    const c0 = o.civilians[0];
    addEnemy(s, 'brute', c0.x, c0.y).speed = 0;
    run(s, 0.2);
    expect(c0.state).toBe('waiting');
    expect(c0.hp).toBe(c0.maxHp);
    for (let i = 0; i < kill; i++) {
      const c = o.civilians[i];
      c.state = 'following';
      addEnemy(s, 'brute', c.x, c.y).speed = 0;
      c.hp = 1;
    }
    run(s, 0.2);
    expect(o.failed).toBe(true);
    expect(s.abortRequested).toBe(true);
    expect(s.dropship?.cause).toBe('abort');
  });
});

describe('파괴 목표 (챕터 5)', () => {
  it('구조물이 서고 적을 내보내며, 하나 남으면 그 곁에 보행 포대, 모두 부수면 목표 달성', () => {
    const s = chapterRun('ch5-backtrace');
    step(s);
    const o = s.objective;
    if (o.kind !== 'destroy') throw new Error('파괴 목표가 아님');
    expect(o.structures).toHaveLength(3);
    for (const e of o.structures) expect(enemyStableId(e)).toBe('outpost_spire');
    run(s, BALANCE.structure.spawnInterval);
    expect(s.enemies.filter((e) => !e.fixed && e.kind === 'chaser').length).toBeGreaterThan(0);
    // 구조물은 움직이지 않는다 (재배치 거리 밖이어도)
    const p0 = { x: o.structures[0].x, y: o.structures[0].y };
    damageEnemy(s, o.structures[0], 1e9, 0);
    damageEnemy(s, o.structures[1], 1e9, 0);
    expect(o.destroyed).toBe(2);
    step(s);
    expect(s.boss?.role).toBe('walker');
    const last = o.structures[2];
    expect(Math.hypot(s.boss!.x - last.x, s.boss!.y - last.y)).toBeLessThan(200);
    expect(objectiveAchieved(s)).toBe(false);
    damageEnemy(s, last, 1e9, 0);
    expect(objectiveAchieved(s)).toBe(true);
    expect(p0.x).toBe(o.structures[0].x);
  });
});

describe('결정성', () => {
  it('챕터 4~7 은 같은 시드면 같은 결과', () => {
    for (const id of ['ch4-night-of-fear', 'ch5-backtrace', 'ch6-nest', 'ch7-source']) {
      const ch = findChapter(id)!;
      const sig = () => {
        const s = squadRun(structuredClone(BALANCE), [soldier({ classId: 'heavy' }), soldier({ id: 'b', classId: 'sniper' })], 7, ch);
        run(s, 40);
        return `${s.kills}:${s.enemies.length}:${s.hazards.length}:${Math.round(s.squad[0].hp)}`;
      };
      expect(sig(), id).toBe(sig());
    }
  }, 30_000);
});

describe('표시용 이벤트 (combat-fx·sound·alien-art)', () => {
  it('주재체는 흰빛 막 0.5초 전에 준비 동작(wardCharge), 막힌 사격은 shielded 피격 이벤트', () => {
    const s = chapterRun('ch7-source');
    placeSquad(s, -1500, 0);
    const o = spawnChapterBoss(s, 'overseer', 0, 0);
    const c = BALANCE.chapterBosses.overseer;
    run(s, c.wardInterval - c.wardCharge + 0.05);
    expect(o.ai!.charge).toBe('ward');
    expect(o.ai!.wardLeft).toBe(0);
    expect(s.events.some((e) => e.type === 'bossAction' && e.action === 'wardCharge')).toBe(true);
    run(s, c.wardCharge);
    expect(o.ai!.wardLeft).toBeGreaterThan(0);
    s.events.length = 0;
    damageEnemy(s, o, 50, 0);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'enemyHit', id: o.id, amount: 0, shielded: true, stableId: 'overseer' }));
  });

  it('피격·처치 이벤트는 적 id·안정 ID·폭발 여부를 담는다', () => {
    const s = chapterRun('ch4-night-of-fear');
    const e = addEnemy(s, 'chaser', 500, 0);
    damageEnemy(s, e, 1, 0);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'enemyHit', id: e.id, kind: 'chaser', stableId: 'chaser' }));
    damageEnemy(s, e, 1e6, 0, true);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'enemyKilled', id: e.id, explosive: true }));
  });

  it('근원체 단계 전환은 bossPhase 이벤트', () => {
    const s = chapterRun('ch7-source');
    placeSquad(s, -1500, 0);
    const b = spawnChapterBoss(s, 'origin', 0, 0);
    b.hp = b.maxHp * 0.5;
    step(s);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'bossPhase', role: 'origin', phase: 1 }));
  });
});

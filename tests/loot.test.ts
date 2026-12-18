// 처치 전리품 (결정 26·27, 분대 설계 4.2): 드롭 → 줍기(확보) → 작전 결과별 회수 → MissionReport.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { damageEnemy } from '../src/simulation/combat';
import { fieldLoot } from '../src/simulation/loot';
import { requestAbort } from '../src/simulation/objectives';
import { buildMissionReport } from '../src/simulation/report';
import { step } from '../src/simulation/simulation';
import { addEnemy, noFire, placeSquad, quietBalance, run, soldier, squadRun, wipe } from './helpers';

const sure = (b: Parameters<NonNullable<Parameters<typeof quietBalance>[0]>>[0]) => {
  // 드롭 확률을 1로 두어 결과를 정한다
  for (const row of Object.values(b.loot.table)) for (const e of Object.values(row)) if (e) (e as [number, number])[0] = 1;
  b.enemies.brute.speed = 0;
  b.enemies.chaser.speed = 0;
};

describe('처치 전리품 (결정 27)', () => {
  it('지상 작전에서는 경험치 보석·레벨업이 없다 (결정 26)', () => {
    const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [soldier()]);
    for (let i = 0; i < 20; i++) addEnemy(s, 'chaser', 150 + i * 5, 0).hp = 1;
    run(s, 3);
    expect(s.kills).toBeGreaterThan(5);
    expect(s.gems.length).toBe(0);
    expect(s.xp).toBe(0);
    expect(s.level).toBe(1);
    expect(s.phase).toBe('playing');
  });

  it('적 종류별 표대로 떨어지고, 유해는 종류마다 첫 처치에 1구', () => {
    const s = squadRun(quietBalance(sure), [soldier()]);
    const a = addEnemy(s, 'brute', 900, 0);
    const b = addEnemy(s, 'brute', 900, 300);
    damageEnemy(s, a, 1e6, 0);
    damageEnemy(s, b, 1e6, 0);
    expect(fieldLoot(s)).toEqual({ sample: 2, alloy: 2, 'specimen:brute': 1 });
  });

  it('폭발 처치는 무기 파편만 빠진다 (결정 20), 유해와 다른 재료는 남는다', () => {
    const s = squadRun(quietBalance(sure), [soldier()]);
    const shot = addEnemy(s, 'brute', 900, 0);
    shot.ranged = { kind: 'spitter', mode: 'move', timer: 0, dirX: 1, dirY: 0 };
    damageEnemy(s, shot, 1e6, 0, true);
    expect(fieldLoot(s)).toEqual({ sample: 1, 'specimen:spitter': 1 });
    const t = squadRun(quietBalance(sure), [soldier()]);
    const e = addEnemy(t, 'brute', 900, 0);
    e.ranged = { kind: 'spitter', mode: 'move', timer: 0, dirX: 1, dirY: 0 };
    damageEnemy(t, e, 1e6, 0);
    expect(fieldLoot(t)).toEqual({ sample: 1, fragment: 1, 'specimen:spitter': 1 });
  });

  it('정밀 회수 기법(campaignMods.salvage)이면 폭발 처치 파편 손실이 절반', () => {
    const count = (salvage: boolean) => {
      const s = squadRun(quietBalance(sure), [soldier()], 4);
      s.launch.campaignMods = { salvage };
      for (let i = 0; i < 200; i++) {
        const e = addEnemy(s, 'brute', 900, i * 3);
        e.ranged = { kind: 'spitter', mode: 'move', timer: 0, dirX: 1, dirY: 0 };
        damageEnemy(s, e, 1e6, 0, true);
      }
      return fieldLoot(s).fragment ?? 0;
    };
    expect(count(false)).toBe(0);
    expect(count(true)).toBeGreaterThan(60);
    expect(count(true)).toBeLessThan(140);
  });

  it('대원이 지나가며 줍는다: 끌어오기 반경 안은 끌려와 확보, 밖은 남는다', () => {
    const s = squadRun(quietBalance(sure), [soldier()]);
    const m = s.squad[0];
    s.loot.drops.push(
      { id: 1, x: m.x + BALANCE.loot.magnetRadius - 5, y: m.y, key: 'sample', amount: 2, alive: true, tick: 0 },
      { id: 2, x: m.x + 400, y: m.y, key: 'alloy', amount: 1, alive: true, tick: 0 },
    );
    run(s, 0.5);
    expect(s.loot.secured).toEqual({ sample: 2 });
    expect(fieldLoot(s)).toEqual({ alloy: 1 });
  });

  it('같은 틱에 떨어진 전리품은 다음 틱부터 줍는다, 줍기 이벤트는 재료 키를 담는다', () => {
    const s = squadRun(quietBalance(sure), [soldier()]);
    const m = s.squad[0];
    const e = addEnemy(s, 'brute', m.x + 10, m.y);
    e.hp = 1;
    damageEnemy(s, e, 1e6, 0);
    expect(Object.keys(s.loot.secured).length).toBe(0);
    s.events.length = 0;
    step(s);
    const picked = s.events.filter((ev) => ev.type === 'lootPicked').map((ev) => (ev.type === 'lootPicked' ? ev.item : ''));
    expect(picked.sort()).toEqual(['alloy', 'sample', 'specimen:brute']);
  });

  it('같은 시드면 같은 드롭 (전리품 전용 난수)', () => {
    const drops = () => {
      const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [soldier()], 9);
      for (let i = 0; i < 60; i++) damageEnemy(s, addEnemy(s, 'chaser', 900 + i, 0), 1e6, 0);
      return JSON.stringify(s.loot.drops.map((d) => [d.key, d.amount, Math.round(d.x)]));
    };
    expect(drops()).toBe(drops());
  });
});

describe('작전 결과별 회수 (분대 설계 4.2)', () => {
  const setup = () => {
    const s = squadRun(quietBalance((b) => { sure(b); noFire(b); }), [soldier()]);
    s.loot.secured = { sample: 3, fragment: 1 };
    s.loot.drops.push({ id: 1, x: 5000, y: 5000, key: 'alloy', amount: 2, alive: true, tick: 0 }, { id: 2, x: 5000, y: 5200, key: 'specimen:chaser', amount: 1, alive: true, tick: 0 });
    return s;
  };

  it('철수: 확보분만 (기본 3종은 materialsGained, 연구 재료는 loot.items)', () => {
    const s = setup();
    requestAbort(s);
    placeSquad(s, s.extraction!.x, s.extraction!.y);
    step(s);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('aborted');
    expect(r.materialsGained).toEqual({ sample: 3 });
    expect(r.loot?.items).toEqual({ fragment: 1 });
  });

  it('성공: 확보분 + 현장 전부', () => {
    const ch3 = CHAPTERS.find((c) => c.objective.kind === 'capture')!;
    const s = squadRun(quietBalance((b) => { sure(b); noFire(b); }), [soldier()], 3, ch3);
    s.loot.secured = { sample: 3, fragment: 1 };
    s.loot.drops.push({ id: 1, x: 5000, y: 5000, key: 'alloy', amount: 2, alive: true, tick: 0 }, { id: 2, x: 5000, y: 5200, key: 'specimen:chaser', amount: 1, alive: true, tick: 0 });
    const obj = s.objective;
    if (obj.kind !== 'capture') throw new Error('포획 작전이 아니다');
    obj.captured = true;
    step(s);
    placeSquad(s, s.extraction!.x, s.extraction!.y);
    step(s);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('success');
    expect(r.materialsGained).toEqual({ sample: 3, alloy: 2 });
    // 무장한 지휘 개체를 생포하면 노획 무기도 온다
    expect(r.loot?.items).toEqual({ fragment: 1, 'specimen:chaser': 1, 'weapon:warden': 1 });
    expect(r.loot?.captives).toEqual(['warden']);
  });

  it('전멸: 아무것도 없다 (처치 기록은 남긴다)', () => {
    const s = setup();
    damageEnemy(s, addEnemy(s, 'chaser', 900, 0), 1e6, 0);
    wipe(s);
    step(s);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('failed');
    expect(r.materialsGained).toEqual({});
    expect(r.loot?.items).toEqual({});
    expect(r.loot?.killsByEnemy).toEqual({ chaser: 1 });
  });
});

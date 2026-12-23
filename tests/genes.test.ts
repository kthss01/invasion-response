// 유전자 강화 (강화 병사 09 5절): 부위 능력의 전투 효과, 시술 규칙, 유전자 없는 런의 결과 보존.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { GENE_FX as F, GENE_SLOTS, GENES, genesOf } from '../src/content/genes';
import { advanceEnhanceDay, applyMissionReport, beginGene, chooseMission, geneBlock, newCampaign, woundDuration } from '../src/meta';
import type { CampaignState } from '../src/meta/types';
import { reviveSoldier } from '../src/simulation/abilities';
import { damageEnemy } from '../src/simulation/combat';
import { createController } from '../src/simulation/controllers';
import { enemyTarget } from '../src/simulation/enemies';
import { targetSoldier } from '../src/simulation/genes';
import { defaultSquad } from '../src/simulation/launch';
import { damageSoldier, squadSpeed } from '../src/simulation/squad';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import type { GeneSlot, RunLaunch } from '../src/squad/contract';
import { withFacilities } from './meta-helpers';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

type Genes = Partial<Record<GeneSlot, string>>;
const geneRun = (genes: Genes, extra = 1, fire = false): RunState => {
  const squad = [{ ...soldier({ id: 'g' }), genes }];
  for (let i = 0; i < extra; i++) squad.push({ ...soldier({ id: `m${i}` }), genes: {} });
  return squadRun(quietBalance((b) => { if (!fire) noFire(b); }), squad);
};
const fired = (s: RunState, id: string) => s.events.filter((e) => e.type === 'geneTriggered' && e.geneId === id);
const down = (s: RunState, i = 0): void => {
  s.squad[i].invuln = 0;
  damageSoldier(s, s.squad[i], 1e6);
};

describe('유전자 데이터', () => {
  it('다섯 부위에 둘씩 있다', () => {
    expect(GENES).toHaveLength(10);
    for (const slot of GENE_SLOTS) expect(genesOf(slot)).toHaveLength(2);
    expect(new Set(GENES.map((g) => g.autopsy)).size).toBe(10);
  });
});

describe('뇌', () => {
  /** 통제체 한 기가 유전자 대원을 교란할 때까지 진행한다 */
  const struck = (genes: Genes) => {
    const s = geneRun(genes, 0);
    const e = createController(s, 300, 0);
    e.hp = e.maxHp = 1000;
    e.speed = 0;
    e.mind!.timer = 0;
    for (let i = 0; i < 60 * 10; i++) {
      step(s);
      const hit = s.events.find((x) => x.type === 'mindStruck');
      if (hit?.type === 'mindStruck') return { s, e, hit };
    }
    throw new Error('교란이 걸리지 않았다');
  };
  it('신경 방벽: 의지가 오르고 교란 시간이 줄어든다', () => {
    expect(geneRun({ brain: 'mind_wall' }).squad[0].will).toBe(50 + F.mindWall.will);
    const { hit } = struck({ brain: 'mind_wall' });
    const full = hit.resisted ? BALANCE.controller.resistTime : BALANCE.controller.failTime;
    expect(hit.duration).toBeCloseTo(full * F.mindWall.mindMul);
  });
  it('신경 반격: 건 적이 최대 HP 의 절반을 잃고 멈춘다', () => {
    const { s, e, hit } = struck({ brain: 'mind_recoil' });
    const full = hit.resisted ? BALANCE.controller.resistTime : BALANCE.controller.failTime;
    expect(hit.duration).toBeCloseTo(full * F.mindRecoil.mindMul);
    expect(e.hp).toBe(500);
    expect(e.fx!.stunLeft).toBeGreaterThan(2.9);
    expect(fired(s, 'mind_recoil')).toHaveLength(1);
  });
});

describe('눈', () => {
  it('추적 시야: 빗나가면 다음 사격의 퍼짐이 줄고, 쏘면 지워진다', () => {
    const s = geneRun({ eyes: 'tracking_eye' }, 0, true);
    const e = addEnemy(s, 'brute', 250, 0);
    e.hp = e.maxHp = 1e6;
    e.speed = 0;
    s.squad[0].aim = 0;
    let missed = 0;
    for (let i = 0; i < 60 * 20; i++) {
      step(s);
      if (s.squad[0].genes!.missed) missed += 1;
    }
    expect(missed).toBeGreaterThan(0);
    const plain = geneRun({}, 0, true);
    const p = addEnemy(plain, 'brute', 250, 0);
    p.hp = p.maxHp = 1e6;
    p.speed = 0;
    plain.squad[0].aim = 0;
    run(plain, 20);
    expect(s.squad[0].shotsHit).toBeGreaterThan(plain.squad[0].shotsHit);
  });
  it('원시 망막: 먼 적을 네 번째 맞힐 때마다 피해가 두 배다. 가까운 적은 세지 않는다', () => {
    const at = (x: number) => {
      const s = geneRun({ eyes: 'far_eye' }, 0, true);
      const e = addEnemy(s, 'brute', x, 0);
      e.hp = e.maxHp = 1e6;
      e.speed = 0;
      const hits: number[] = [];
      for (let i = 0; i < 60 * 8; i++) {
        s.events.length = 0;
        step(s);
        for (const ev of s.events) if (ev.type === 'enemyHit') hits.push(ev.amount);
      }
      return hits;
    };
    const far = at(340);
    expect(far.length).toBeGreaterThan(8);
    const base = Math.min(...far);
    far.forEach((n, i) => expect(n, `${i + 1}번째`).toBe((i + 1) % F.farEye.every === 0 ? base * F.farEye.damageMul : base));
    expect(new Set(at(120)).size).toBe(1);
  });
});

describe('심장', () => {
  it('예비 심장: 쓰러지면 지혈되고 정한 시간 뒤 일어난다. 한 번뿐이다', () => {
    const s = geneRun({ heart: 'second_heart' });
    s.squad[1].x = s.squad[1].y = 900; // 업지 않게
    down(s);
    const g = s.squad[0];
    expect(g).toMatchObject({ state: 'downed', stabilized: true, downedCount: 1 });
    for (let i = 0; i < 60 * (F.secondHeart.delaySec - 1); i++) step(s);
    expect(g.state).not.toBe('active');
    run(s, 1.1);
    expect(g.state).toBe('active');
    expect(g.hp).toBe(Math.round(g.maxHp * F.secondHeart.hpFrac));
    down(s);
    expect(g.stabilized).toBe(false);
    run(s, F.secondHeart.delaySec + 1);
    expect(g.state).not.toBe('active');
  });
  it('예비 심장: 업힌 채 일어나면 업은 대원의 손이 빈다', () => {
    const s = geneRun({ heart: 'second_heart' });
    down(s);
    s.squad[0].x = s.squad[0].y = 0; // 혼자 남은 대원이 서는 자리
    run(s, 1);
    expect(s.squad[0].state).toBe('carried');
    run(s, F.secondHeart.delaySec);
    expect(s.squad[0].state).toBe('active');
    expect(s.squad[1].carrying).toBe(-1);
  });
  it('예비 심장: 먼저 일으켜 세우면 나중에 다시 일어나는 일은 없다', () => {
    const s = geneRun({ heart: 'second_heart' });
    down(s);
    reviveSoldier(s, s.squad[0], 50);
    run(s, 1);
    expect(s.squad[0].genes!.heartLeft).toBe(0);
  });
  it('투쟁 분비샘: 처치가 쌓이면 가까운 대원의 피해가 오른다', () => {
    const s = geneRun({ heart: 'battle_rush' }, 2);
    s.squad[2].x = 2000;
    for (let i = 0; i < F.battleRush.kills; i++) {
      expect(fired(s, 'battle_rush')).toHaveLength(0);
      damageEnemy(s, addEnemy(s, 'chaser', 600, 0), 1e6, 0);
    }
    expect(fired(s, 'battle_rush')).toHaveLength(1);
    expect(s.squad.map((x) => x.rushLeft ?? 0)).toEqual([F.battleRush.sec, F.battleRush.sec, 0]);
    run(s, F.battleRush.sec + 0.1);
    expect(s.squad[1].rushLeft).toBe(0);
  });
});

describe('피부', () => {
  it('감지 피부: 움직이는 동안 원거리 피해만 줄어든다', () => {
    const hurt = (still: number, ranged: boolean): number => {
      const s = geneRun({ skin: 'sensing_skin' });
      s.squad[0].stillTime = still;
      damageSoldier(s, s.squad[0], 50, ranged);
      return s.squad[0].damageTaken;
    };
    expect(hurt(0, true)).toBe(Math.round(50 * F.sensingSkin.rangedMul));
    expect(hurt(1, true)).toBe(50);
    expect(hurt(0, false)).toBe(50);
  });
  it('보호색 피부: 멈춰 있으면 적이 조금 더 먼 대원을 노린다', () => {
    const s = geneRun({ skin: 'camo_skin' });
    const [a, b] = s.squad;
    a.x = 100; a.y = 0; b.x = -150; b.y = 0;
    a.stillTime = 0;
    expect(targetSoldier(s, 0, 0)).toBe(a);
    a.stillTime = F.camoSkin.stillSec;
    expect(targetSoldier(s, 0, 0)).toBe(b);
    expect(enemyTarget(s, { x: 0, y: 0 })).toBe(b);
    b.x = -400; // 훨씬 멀면 그래도 노린다
    expect(targetSoldier(s, 0, 0)).toBe(a);
  });
});

describe('다리', () => {
  it('도약 근육: 기동이 오르고 업어도 느려지지 않는다', () => {
    const s = geneRun({ legs: 'spring_legs' }, 0);
    expect(s.squad[0].mobility).toBeCloseTo(BALANCE.squad.speed * F.springLegs.mobilityMul);
    const free = squadSpeed(s);
    s.squad[0].carrying = 0;
    expect(squadSpeed(s)).toBeCloseTo(free);
  });
  it('재생 골수: 맞지 않으면 정한 비율까지만 차오르고, 맞으면 다시 센다', () => {
    const s = geneRun({ legs: 'marrow_legs' }, 0);
    const g = s.squad[0];
    g.hp = 30;
    run(s, F.marrowLegs.calmSec - 0.5);
    expect(g.hp).toBe(30);
    run(s, 10.5);
    expect(g.hp).toBe(45);
    damageSoldier(s, g, 1);
    const hp = g.hp;
    run(s, F.marrowLegs.calmSec - 0.5);
    expect(g.hp).toBe(hp);
    run(s, 60);
    expect(g.hp).toBe(g.maxHp * F.marrowLegs.capFrac);
  });
  it('재생 골수: 부상 기간이 절반이고 최소 1작전은 남는다', () => {
    const r = { id: 'x', outcome: 'wounded' as const, kills: 0, damageTaken: 0, downedCount: 2, shotsFired: 0, shotsHit: 0 };
    const full = woundDuration(r);
    expect(full).toBeGreaterThan(1);
    expect(woundDuration(r, 0, F.marrowLegs.woundMul)).toBe(Math.ceil(full / 2));
    expect(woundDuration({ ...r, downedCount: 0 }, 0, F.marrowLegs.woundMul)).toBe(1);
  });
});

describe('강화하지 않은 분대', () => {
  const play = (edit: (l: RunLaunch) => void): { state: RunState; print: string } => {
    const launch: RunLaunch = { mission: { id: 'm', kind: 'eliminate', title: '', region: '', difficulty: 2, story: false, rewards: {}, threatOnIgnore: 0, seed: 5 }, squad: defaultSquad(4), threat: 5 };
    edit(launch);
    const s = createRunState(5, BALANCE, launch);
    for (let i = 0; i < 60 * 45 && s.phase === 'playing'; i++) {
      setMoveInput(s, Math.cos(i / 150), Math.sin(i / 150));
      step(s);
      s.events.length = 0;
    }
    return { state: s, print: JSON.stringify([s.tick, s.kills, s.loot, s.rng, s.aimRng, s.squad, s.enemies]) };
  };
  it('빈 유전자나 모르는 유전자는 상태를 만들지 않고 결과가 똑같다', () => {
    const base = play(() => undefined);
    expect(base.state.squad.every((x) => !('genes' in x) && !('rushLeft' in x))).toBe(true);
    expect(play((l) => (l.squad[0].genes = {})).print).toBe(base.print);
    expect(play((l) => (l.squad[0].genes = { brain: 'no_such_gene' })).print).toBe(base.print);
    expect(play((l) => (l.squad[0].genes = { legs: 'spring_legs', heart: 'battle_rush' })).print).not.toBe(base.print);
  }, 20000);
});

describe('시술 규칙', () => {
  const ready = (): CampaignState => {
    const c = withFacilities(newCampaign(11), 'gene-lab');
    c.research.done.push('autopsy:brute', 'autopsy:infector');
    c.stores.gel = 100;
    c.materials.sample = 500;
    return c;
  };
  const newLabless = (c: CampaignState): CampaignState => ({ ...newCampaign(11), research: c.research });
  it('해부 연구와 시설이 있어야 한다', () => {
    const c = ready();
    const s = c.roster[0];
    expect(geneBlock(c, s, 'second_heart')).toBeNull();
    expect(geneBlock(c, s, 'mind_wall')).toBe('locked');
    expect(geneBlock(c, s, 'nope')).toBe('unknown_gene');
    expect(geneBlock(newLabless(c), s, 'second_heart')).toBe('no_facility');
  });
  it('재료를 내고 정한 날 뒤 능력이 생기며, 출격 데이터와 부상 기간에 반영된다', () => {
    const r = beginGene(ready(), ready().roster[0].id, 'marrow_legs');
    if (!r.ok) throw new Error(r.error);
    const c = r.campaign;
    expect(c.stores.gel).toBe(85);
    expect(c.roster[0].status).toBe('enhancing');
    expect(advanceEnhanceDay(c)).toHaveLength(0);
    advanceEnhanceDay(c);
    expect(advanceEnhanceDay(c)).toHaveLength(1);
    expect(c.roster[0]).toMatchObject({ status: 'ready', enhance: { genes: { legs: 'marrow_legs' } } });
    expect(geneBlock(c, c.roster[0], 'marrow_legs')).toBe('gene_active');
    const m = chooseMission(c, c.missions[0].id, [c.roster[0].id]);
    if (!m.ok) throw new Error(m.error);
    expect(m.launch.squad[0].genes).toEqual({ legs: 'marrow_legs' });
    const done = applyMissionReport(m.campaign, {
      missionId: c.missions[0].id, outcome: 'aborted', materialsGained: {}, timeSec: 10,
      soldiers: [{ id: c.roster[0].id, outcome: 'wounded', kills: 0, damageTaken: 0, downedCount: 1, shotsFired: 0, shotsHit: 0 }],
    });
    if (!done.ok) throw new Error(done.error);
    expect(done.debrief.wounded[0].missions).toBe(1);
  });
});

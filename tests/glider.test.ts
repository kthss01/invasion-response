// 강하체 (03 3.6.4, 챕터 4): 보충, 날아오르기(피격 불가) → 착지 원 → 분대 뒤 착지 → 멈춤.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { rebuildHash } from '../src/simulation/enemies';
import { createGlider, isAirborne } from '../src/simulation/gliders';
import type { RunState } from '../src/simulation/state';
import { noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

const G = BALANCE.glider;

/** 자동 생성·연결체·보스 없는 챕터 4 (쏘지 않는 분대) */
function gliderRun(mutate?: (c: ChapterDef) => void): RunState {
  const c: ChapterDef = structuredClone(findChapter('ch4-night-of-fear')!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  delete c.gliders;
  c.boss = { enabled: false };
  mutate?.(c);
  const s = squadRun(quietBalance((b) => noFire(b)), [soldier()], 1, c);
  s.squad[0].hp = s.squad[0].maxHp = 1e9;
  return s;
}

/** 강하가 시작될 때까지 돌린다 */
function untilPhase(s: RunState, e: { glide?: { phase: string } }, phase: string, limit = 20): void {
  for (let t = 0; t < limit && e.glide!.phase !== phase; t += s.balance.run.fixedDt) run(s, s.balance.run.fixedDt);
}

describe('강하체 (03 3.6.4)', () => {
  it('기본 수치와 챕터 4 데이터가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
    expect(validateChapter(findChapter('ch4-night-of-fear')!, BALANCE)).toEqual([]);
    expect(findChapter('ch4-night-of-fear')!.gliders).toBeDefined();
  });

  it('챕터 4 에서 from 초부터 interval 초마다 count 기씩 나온다', () => {
    const s = gliderRun((c) => (c.gliders = { from: 10, interval: 5, count: 1 }));
    run(s, 9.5);
    expect(s.enemies.filter((e) => e.role === 'glider')).toHaveLength(0);
    run(s, 11);
    const gs = s.enemies.filter((e) => e.role === 'glider');
    expect(gs.length).toBe(3);
    expect(gs[0].ranged?.kind).toBe('spitter');
    expect(gs[0].maxHp).toBe(G.hp);
  });

  it('날아오르는 동안·비행 중에는 공간 해시에서 빠진다 (맞지 않고 닿지 않는다)', () => {
    const s = gliderRun();
    placeSquad(s, 0, 0);
    const g = createGlider(s, 300, 0);
    untilPhase(s, g, 'rise');
    expect(g.glide!.phase).toBe('rise');
    expect(isAirborne(g)).toBe(true);
    rebuildHash(s);
    const found: unknown[] = [];
    s.hash.query(g.x, g.y, 50, found as never, 50);
    expect(found).not.toContain(g);
  });

  it('riseTime 뒤 분대 진행 반대쪽 landMin~landMax 에 착지 원을 예고하고, landTime 뒤 거기 내려앉아 stallTime 멈춘다', () => {
    const s = gliderRun();
    placeSquad(s, 0, 0);
    s.squad[0].invuln = 0;
    const hp0 = 1e9;
    const g = createGlider(s, 300, 0);
    s.moveX = 1; // 분대가 +x 로 움직인다 → 뒤쪽은 -x
    untilPhase(s, g, 'air');
    const h = s.hazards.find((z) => z.kind === 'landing');
    expect(h).toBeDefined();
    expect(h!.x).toBeLessThan(s.player.x);
    const d = Math.hypot(h!.x - s.player.x, h!.y - s.player.y);
    expect(d).toBeGreaterThanOrEqual(G.landMin - 1);
    expect(d).toBeLessThanOrEqual(G.landMax + 1);
    expect(h!.delayLeft).toBeCloseTo(G.landTime, 1);
    untilPhase(s, g, 'stall');
    expect(g.x).toBeCloseTo(h!.x, 3);
    expect(g.y).toBeCloseTo(h!.y, 3);
    const x = g.x;
    run(s, G.stallTime * 0.8);
    expect(g.glide!.phase).toBe('stall');
    expect(g.x).toBe(x);
    expect(g.ranged!.mode).toBe('move');
    run(s, G.stallTime * 0.4);
    expect(g.glide!.phase).toBe('ground');
    expect(s.squad[0].hp).toBeLessThanOrEqual(hp0);
  });

  it('분대가 서 있으면 강하체 반대편(분대 너머)에 내려앉는다', () => {
    const s = gliderRun();
    placeSquad(s, 0, 0);
    s.moveX = 0;
    s.moveY = 0;
    const g = createGlider(s, 0, 300);
    untilPhase(s, g, 'air');
    const h = s.hazards.find((z) => z.kind === 'landing')!;
    expect(h.y).toBeLessThan(s.player.y);
  });

  it('착지 원 안의 대원은 landDamage 를 받는다', () => {
    const s = gliderRun();
    placeSquad(s, 0, 0);
    const sol = s.squad[0];
    sol.hp = sol.maxHp = 1000;
    const g = createGlider(s, 300, 0);
    untilPhase(s, g, 'air');
    const h = s.hazards.find((z) => z.kind === 'landing')!;
    sol.invuln = 0;
    // 대원을 착지 원 한가운데로 옮긴다
    const dx = h.x - sol.x;
    const dy = h.y - sol.y;
    placeSquad(s, s.player.x + dx, s.player.y + dy);
    s.moveX = 0;
    untilPhase(s, g, 'stall');
    expect(sol.hp).toBeLessThan(1000);
  });

  it('너무 멀면 날아오르지 않고 걸어서 다가온다', () => {
    const s = gliderRun();
    placeSquad(s, 0, 0);
    const g = createGlider(s, G.jumpRange + 400, 0);
    run(s, G.interval * 1.5);
    expect(g.glide!.phase).toBe('ground');
    expect(g.x).toBeLessThan(G.jumpRange + 400);
  });

  it('같은 시드면 같다 (결정성)', () => {
    const go = () => {
      const s = gliderRun((c) => (c.gliders = { from: 5, interval: 6, count: 2 }));
      run(s, 40);
      return s.enemies.map((e) => `${e.id}:${e.role}:${e.x.toFixed(2)},${e.y.toFixed(2)}:${e.glide?.phase}`).join('|');
    };
    expect(go()).toBe(go());
  });
});

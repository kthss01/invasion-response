// 난이도 관계 테스트 (결정 53, docs/design/08-level-design.md). 수치가 아니라 지켜야 할 관계를 본다.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS, resolveChapterBalance } from '../src/content/chapters';
import { ABILITIES } from '../src/content/classes';
import { spawnPoint, waveAngle } from '../src/simulation/enemies';
import { defaultSquad, resolveMissionBalance, storyLaunch } from '../src/simulation/launch';
import { createRunState } from '../src/simulation/state';
import type { WeaponTier } from '../src/squad/contract';
import { CAMPAIGN_STAGES, STAGES, abilityMix, findStage, stageLaunch } from '../tools/level/stages';

/** 챕터 n 작전을 위협도 threat 로 나갈 때의 밸런스 (기본은 일반 미션) */
function at(n: number, threat: number, story = false, size = 4): Balance {
  const ch = CHAPTERS[n - 1];
  const l = storyLaunch(ch, 1, defaultSquad(size), threat);
  l.mission.story = story;
  return resolveMissionBalance(resolveChapterBalance(BALANCE, ch), l);
}

const totalSpawn = (b: Balance) => b.spawn.schedule.reduce((a, s) => a + s.rate * (s.to - s.from), 0);
/** 관통·치명 없이 몇 발에 쓰러지는가 */
const shots = (hp: number, damage: number, tier: WeaponTier) => Math.ceil(hp / Math.round(damage * BALANCE.weaponTiers[tier].damageMul));

/** 캠페인 진행 단계: 위협도와 그때 쓰는 무기 단계 (docs/design/08 2절) */
const STEPS: [number, WeaponTier][] = [[1, 'conventional'], [3, 'conventional'], [4, 'laser'], [6, 'laser'], [7, 'pulse'], [9, 'pulse']];

describe('위협도와 난이도', () => {
  it.each(CHAPTERS.map((c) => c.number))('챕터 %i: 위협도가 오르면 적 수·체력·피해가 줄지 않고 적 수는 늘어난다', (n) => {
    for (let t = 1; t < 10; t++) {
      const a = at(n, t);
      const b = at(n, t + 1);
      expect(totalSpawn(b)).toBeGreaterThan(totalSpawn(a));
      for (const k of ['chaser', 'runner', 'brute'] as const) {
        expect(b.enemies[k].hp).toBeGreaterThanOrEqual(a.enemies[k].hp);
        expect(b.enemies[k].contactDamage).toBeGreaterThanOrEqual(a.enemies[k].contactDamage);
      }
      expect(b.boss.hp).toBeGreaterThan(a.boss.hp);
      expect(b.spawn.eliteChance).toBeGreaterThanOrEqual(a.spawn.eliteChance);
    }
  });

  it('같은 위협도면 작전 종류가 달라도 적 한 마리의 체력·피해가 같다', () => {
    for (const [t] of STEPS) {
      const ref = at(1, t);
      for (const c of CHAPTERS) expect(at(c.number, t).enemies, `챕터 ${c.number} 위협도 ${t}`).toEqual(ref.enemies);
    }
  });

  it('압박은 체력보다 적 수에서 온다: 위협도 1 → 9 에서 적 수 증가율이 군중 체력 증가율보다 크다', () => {
    const lo = at(1, 1);
    const hi = at(1, 9);
    expect(totalSpawn(hi) / totalSpawn(lo)).toBeGreaterThan(hi.enemies.chaser.hp / lo.enemies.chaser.hp);
  });
});

describe('처치에 드는 발 수 (같은 단계 무기)', () => {
  const w = BALANCE.squadWeapons;

  it.each(STEPS)('위협도 %i, %s: 군중은 돌격소총 3~7발, 저격총 한 발, 갑주 돌격체는 40발 안', (threat, tier) => {
    const b = at(1, threat);
    expect(shots(b.enemies.chaser.hp, w.rifle.damage, tier)).toBeGreaterThanOrEqual(3);
    expect(shots(b.enemies.chaser.hp, w.rifle.damage, tier)).toBeLessThanOrEqual(7);
    expect(shots(b.enemies.chaser.hp, w.sniperRifle.damage, tier)).toBe(1);
    expect(shots(b.enemies.brute.hp, w.rifle.damage, tier)).toBeLessThanOrEqual(40);
  });

  it('새 무기 단계로 바꾸면 같은 적에게 드는 발 수가 줄어든다', () => {
    const chaser = at(1, 5).enemies.chaser.hp;
    expect(shots(chaser, w.rifle.damage, 'laser')).toBeLessThan(shots(chaser, w.rifle.damage, 'conventional'));
    const brute = at(1, 7).enemies.brute.hp;
    expect(shots(brute, w.rifle.damage, 'pulse')).toBeLessThan(shots(brute, w.rifle.damage, 'laser'));
  });
});

describe('작전 안 흐름', () => {
  it('모든 작전: 구간이 0초부터 제한 시간까지 이어지고, 숨 고르기가 두 번 이상, 마지막 절정이 첫 물결보다 세다', () => {
    for (const c of CHAPTERS) {
      const b = resolveChapterBalance(BALANCE, c);
      const s = b.spawn.schedule;
      expect(s[0].from).toBe(0);
      s.slice(1).forEach((seg, i) => expect(seg.from, `챕터 ${c.number}`).toBe(s[i].to));
      expect(s[s.length - 1].to).toBe(b.run.timeLimit);
      const rests = s.filter((seg, i) => i > 0 && seg.rate <= s[i - 1].rate * 0.5);
      expect(rests.length, `챕터 ${c.number} 숨 고르기`).toBeGreaterThanOrEqual(2);
      const waves = s.filter((seg) => seg.arc && seg.rate >= 1.5);
      expect(waves.length, `챕터 ${c.number} 물결`).toBeGreaterThanOrEqual(1);
      expect(Math.max(...s.map((x) => x.rate))).toBeGreaterThan(waves[0].rate);
    }
  });

  it('새 적은 혼자 먼저 나온다: 챕터 1 의 추진 척후체·갑주 돌격체, 챕터 2 의 사수', () => {
    const first = (n: number, kind: string) => resolveChapterBalance(BALANCE, CHAPTERS[n - 1]).spawn.schedule.find((s) => kind in s.weights)!;
    expect(Object.keys(first(1, 'runner').weights)).toEqual(['runner']);
    expect(Object.keys(first(1, 'brute').weights)).toEqual(['brute']);
    expect(Object.keys(first(2, 'spitter').weights)).toEqual(['spitter']);
  });

  it('물결 구간의 적은 정해진 부채꼴에서만 나오고 방향은 시드로 정해진다', () => {
    const seg = BALANCE.spawn.schedule.find((s) => s.arc)!;
    const s = createRunState(11);
    const mid = waveAngle(s, seg);
    for (let i = 0; i < 200; i++) {
      const p = spawnPoint(s, seg);
      const a = Math.atan2(p.y - s.player.y, p.x - s.player.x);
      const diff = Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid)));
      expect(diff).toBeLessThanOrEqual(seg.arc! / 2 + 1e-9);
    }
    expect(waveAngle(createRunState(11), seg)).toBe(mid);
    expect(waveAngle(createRunState(12), seg)).not.toBe(mid);
  });
});

describe('전리품', () => {
  it('적 수가 늘어도 처치 전리품 기대량은 크게 늘지 않고, 보스 확정 전리품은 그대로다', () => {
    const per = (t: number) => totalSpawn(at(1, t)) * at(1, t).loot.table.chaser.sample![0];
    expect(per(9) / per(1)).toBeLessThan(1.6);
    expect(per(9)).toBeGreaterThanOrEqual(per(1) * 0.8);
    expect(at(1, 9).loot.table.invasion_leader).toEqual(BALANCE.loot.table.invasion_leader);
  });
});

describe('첫 두 작전', () => {
  it('스토리 첫 출격만 완화하고, 같은 작전의 일반 미션과 이후 챕터에는 걸리지 않는다', () => {
    for (const n of [1, 2]) {
      expect(totalSpawn(at(n, 1, true))).toBeLessThan(totalSpawn(at(n, 1)));
      expect(at(n, 1, true).enemies.chaser.contactDamage).toBeLessThan(at(n, 1).enemies.chaser.contactDamage);
      expect(at(n, 1, true).enemies.chaser.hp).toBe(at(n, 1).enemies.chaser.hp);
    }
    for (const n of [3, 4, 5, 6, 7]) expect(at(n, 3, true)).toEqual(at(n, 3));
  });

  it('첫 작전에는 정예가 섞이지 않는다', () => {
    expect(at(1, 1, true).spawn.eliteChance).toBe(0);
    expect(at(2, 1, true).spawn.eliteChance).toBe(0);
    expect(at(1, 3).spawn.eliteChance).toBeGreaterThan(0);
  });
});

describe('능력 비교 측정 (tools/level)', () => {
  it('능력을 섞으면 자리마다 없음·두 갈래가 고르게, 서로 독립으로 나온다', () => {
    const seeds = Array.from({ length: 360 }, (_, i) => i + 1);
    const slots = (['assault', 'heavy', 'sniper', 'support'] as const).flatMap((c) => [2, 3, 4, 5, 6].map((r) => seeds.map((s) => abilityMix(c, r, s))));
    for (const s of slots) for (const v of [-1, 0, 1]) expect(s.filter((x) => x === v).length / 360).toBeGreaterThan(0.22);
    slots.forEach((a, i) => slots.slice(i + 1).forEach((b) => expect(a.filter((x, k) => x === b[k]).length / 360).toBeLessThan(0.45)));
  });

  it('1·7계급 고정 능력은 섞어도 그대로다', () => {
    const fixed = ABILITIES.filter((a) => a.rank === 1 || a.rank === 7);
    for (const seed of [1, 2, 3]) for (const m of stageLaunch(findStage('G'), 1, seed, { mixAbilities: true }).squad) {
      expect(m.abilities).toEqual(expect.arrayContaining(fixed.filter((a) => a.classId === m.classId).map((a) => a.id)));
      expect(new Set(m.abilities).size).toBe(m.abilities.length);
    }
  });

  it('계급 하나의 갈래만 고정하면 나머지 능력은 같은 시드에서 그대로다 (--pick)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const at = (line: 0 | 1) => stageLaunch(findStage('G'), 1, seed, { mixAbilities: true, picks: { assault2: line } }).squad;
      const [a, b] = [at(0), at(1)];
      a.forEach((m, i) => {
        const isAssault = m.classId === 'assault';
        expect(m.abilities.includes('assault_breach_fire')).toBe(isAssault);
        expect(b[i].abilities.includes('assault_quick_recover')).toBe(isAssault);
        const rest = (x: typeof m) => x.abilities.filter((id) => id !== 'assault_breach_fire' && id !== 'assault_quick_recover');
        expect(rest(m)).toEqual(rest(b[i]));
      });
    }
  });

  it('측정 단계 이름은 겹치지 않고, 날짜별 단계는 상한이 하한보다 약하지 않다', () => {
    const ids = [...STAGES, ...CAMPAIGN_STAGES].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const hi of CAMPAIGN_STAGES.filter((s) => s.id === s.id.toUpperCase())) {
      const lo = findStage(hi.id.toLowerCase());
      expect(hi.threat).toBe(lo.threat);
      expect(hi.rank).toBeGreaterThan(lo.rank);
      expect(hi.classes.length).toBeGreaterThanOrEqual(lo.classes.length);
    }
  });

  it('미션 난이도를 덮어쓰면 분대와 위협도는 그대로다 (--difficulty)', () => {
    const base = stageLaunch(findStage('q'), 5, 3);
    const hard = stageLaunch(findStage('q'), 5, 3, { difficulty: 3 });
    expect(base.mission.difficulty).toBe(findStage('q').difficulty);
    expect(hard.mission.difficulty).toBe(3);
    expect(hard.squad).toEqual(base.squad);
    expect(hard.threat).toBe(base.threat);
  });
});

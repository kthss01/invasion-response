// 직접 장전의 화력 비교 (결정 73): 같은 시드·같은 표적에서 자동만 / 숨 돌릴 때 R / R 연타를 잰다.
// 실행: npm run sim:balance -- tools/reload.sim.ts --silent=false --reporter=verbose
import { it } from 'vitest';
import { queueCommand } from '../src/simulation/commands';
import { step } from '../src/simulation/simulation';
import { addEnemy, quietBalance, soldier, squadRun } from '../tests/helpers';

type Mode = 'auto' | 'lull' | 'spam';
const SQUAD = ['rookie', 'assault', 'heavy', 'sniper'] as const;

/** fight 초 싸우고 rest 초 쉬기를 되풀이한다 (rest 0 = 끊임없는 교전). 분대의 초당 피해를 돌려준다 */
function measure(mode: Mode, fight: number, rest: number, seed: number): number[] {
  const s = squadRun(quietBalance((b) => ((b.enemies.chaser.speed = 0), (b.enemies.chaser.contactDamage = 0))), SQUAD.map((classId, i) => soldier({ id: `m${i}`, classId, aim: 70 })), seed);
  const targets = Array.from({ length: 16 }, (_, i) => {
    const e = addEnemy(s, 'chaser', s.player.x + Math.cos((i * Math.PI) / 8) * 200, s.player.y + Math.sin((i * Math.PI) / 8) * 200);
    e.hp = e.maxHp = 1e9;
    return { e, x: e.x, y: e.y };
  });
  const cycle = fight + rest;
  const total = 120;
  for (let i = 0; i < total * 60 && !s.outcome; i++) {
    const t = (i / 60) % cycle;
    // 쉬는 동안 표적을 사거리 밖으로 치운다
    for (const o of targets) [o.e.x, o.e.y] = t < fight ? [o.x, o.y] : [o.x + 3000, o.y];
    if (mode === 'spam' ? i % 60 === 0 : mode === 'lull' && rest > 0 && Math.abs(t - fight) < 1 / 120) queueCommand(s, { type: 'reload' });
    step(s);
    s.events.length = 0;
  }
  return s.squad.map((m) => m.damageDealt / total);
}

it('직접 장전 화력 비교', () => {
  const seeds = [1, 2, 3];
  const sum = (xs: number[]): number => xs.reduce((a, x) => a + x, 0);
  for (const [name, fight, rest] of [['끊임없는 교전', 120, 0], ['12초 교전 · 4초 휴식', 12, 4], ['6초 교전 · 3초 휴식', 6, 3]] as const) {
    const by = (['auto', 'lull', 'spam'] as Mode[]).map((m) => {
      const rows = seeds.map((sd) => measure(m, fight, rest, sd));
      return SQUAD.map((_, i) => sum(rows.map((r) => r[i])) / seeds.length);
    });
    const pct = (a: number, b: number): string => `${((a / b - 1) * 100).toFixed(1)}%`;
    console.log(`${name}: 자동 ${sum(by[0]).toFixed(1)}/초, 쉴 때 R ${pct(sum(by[1]), sum(by[0]))}, 1초마다 R ${pct(sum(by[2]), sum(by[0]))} | 병과별(쉴 때 R / 연타) ${SQUAD.map((c, i) => `${c} ${pct(by[1][i], by[0][i])} / ${pct(by[2][i], by[0][i])}`).join(', ')}`);
  }
}, 120_000);

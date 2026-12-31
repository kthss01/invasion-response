// 던지는 장비가 한 번에 몇 명을 잡고 멈추는지 잰다 (19 문서 6절). scripts/gear-throws.mjs 가 묶어서 부른다.
import { BALANCE } from '../../src/content/balance';
import { itemAdvice } from '../../src/presentation/tactical/itemAdvice';
import { queueCommand } from '../../src/simulation/commands';
import { itemSlots } from '../../src/simulation/items';
import { chooseTactic } from '../../src/simulation/shift';
import { step } from '../../src/simulation/simulation';
import { createRunState } from '../../src/simulation/state';
import { levelBot } from './bot';
import { findStage, stageLaunch } from './stages';

const args = JSON.parse(process.argv[2]) as { cell: string; seeds: number; gear: string[]; old?: boolean; advice?: boolean; maxSec?: number };
const [stage, chapter] = [args.cell[0], Number(args.cell[1])];
const sum = new Map<string, { n: number; early: number[]; late: number[]; stop: number[]; hp: number[] }>();
let wins = 0;
/** 한 칸은 40초까지만 돌린다. 넘으면 하던 판을 그 자리에서 끊는다 (던진 횟수로 재므로 표본만 준다) */
const until = Date.now() + 40_000;
let played = 0;
let kills = 0;
let fallen = 0;
let up = 0;
let lifts = 0;
let guarded = 0;
let shots = 0;
let secs = 0;
for (let seed = 1; seed <= args.seeds && Date.now() < until; seed++) {
  played++;
  const b = structuredClone(BALANCE);
  const st = findStage(stage);
  if (args.old) {
    // 고치기 전: 무기 단계와 분대 레벨을 따르지 않던 때
    Object.assign(b.items.blast, { damagePerLevel: 0, radiusPerLevel: 0, flashPerLevel: 0, stopPerLevel: 0, dazeSec: 0 });
    b.grenade.damage /= b.weaponTiers[st.tier].damageMul;
  }
  const s = createRunState(seed, b, { ...stageLaunch(st, chapter, seed, { gear: args.gear, hpCells: true }), survivorShift: {} });
  while (s.phase !== 'ended' && s.time < (args.maxSec ?? 420) && (s.tick % 600 !== 0 || Date.now() < until)) {
    if (s.phase === 'levelup') chooseTactic(s, ((seed * 2654435761 + s.shift!.picks.length * 97) >>> 0) % s.shift!.choices.length);
    levelBot(s, 'novice', !args.advice);
    if (args.advice && s.tick % 20 === 0) {
      // 단추가 빛날 때만 쓴다 (itemAdvice.ts). 한 번에 하나씩
      const use = s.squad.flatMap((m) => itemSlots(m).map((x) => ({ m, x }))).find(({ m, x }) => itemAdvice(s, m, x.slot) !== null);
      if (use) queueCommand(s, { type: 'useItem', soldier: use.m.id, slot: use.x.slot, target: null });
    }
    step(s);
    for (const e of s.events) {
      if (e.type === 'shieldBlocked') {
        if (e.melee) guarded++;
        else shots++;
      }
      if (e.type === 'shieldDown') lifts++;
      if (e.type !== 'itemResult') continue;
      const r = sum.get(e.itemId) ?? { n: 0, early: [], late: [], stop: [], hp: [] };
      sum.set(e.itemId, r);
      r.n++;
      ((s.shift?.level ?? 1) < 10 ? r.early : r.late).push(e.kills ?? 0);
      r.stop.push((e.stopped ?? 0) + (e.pushed ?? 0) + (e.lost ?? 0) + (e.slowed ?? 0));
    }
    s.events.length = 0;
    for (const m of s.squad) if (m.gear?.guard && m.state === 'active') up += m.gear.guard.downLeft <= 0 ? 1 / 60 : 0;
  }
  secs += s.time;
  kills += s.kills;
  if (s.outcome?.result === 'victory') wins++;
  fallen += s.squad.reduce((a, m) => a + m.downedCount, 0);
}
const avg = (v: number[]): string => (v.length ? (v.reduce((a, x) => a + x, 0) / v.length).toFixed(1) : '-');
const mid = (v: number[]): string => (v.length ? String([...v].sort((a, x) => a - x)[v.length >> 1]) : '-');
console.log(`${args.cell} ${args.old ? '전' : '후'}${args.advice ? '(빛날 때)' : ''} 승 ${wins}/${played} 처치/판 ${Math.round(kills / played)} 쓰러짐/판 ${(fallen / played).toFixed(1)} 평균 ${Math.round(secs / played)}초`);
for (const [id, r] of sum) console.log(`   ${id}: ${r.n}번, 처치 레벨<10 ${avg(r.early)} / 10이상 ${avg(r.late)} (중앙값 ${mid(r.late)}), 멈춤·밀림 ${avg(r.stop)}`);
if (up > 0) console.log(`   방패: 든 시간 ${((up / secs) * 100).toFixed(0)}%, 분당 막은 탄 ${((shots / secs) * 60).toFixed(1)}, 붙은 공격 ${((guarded / secs) * 60).toFixed(1)}, 깨짐 ${((lifts / secs) * 60).toFixed(2)}`);

// 돌입 한 판을 1초마다 적어 본다 (난이도 원인 찾기). 실행: node scripts/interior-sim.mjs trace B 5
import { step } from '../../src/simulation/simulation';
import { createRunState } from '../../src/simulation/state';
import { levelBot, type BotStyleId } from '../level/bot';
import { findStage, stageLaunch } from '../level/stages';

const [stage = 'B', seed = '5', bot = 'standard'] = process.argv.slice(2);
const s = createRunState(Number(seed), undefined, stageLaunch(findStage(stage), 'raid', Number(seed)));
let dmg = 0;
while (s.phase !== 'ended' && s.time < 400) {
  levelBot(s, bot as BotStyleId);
  step(s);
  s.events.length = 0;
  if (s.tick % 60 !== 0) continue;
  const { layout } = s.walls!;
  const cx = Math.floor((s.player.x - layout.originX) / 40);
  const cy = Math.floor((s.player.y - layout.originY) / 40);
  const zone = layout.zones.find((z) => cx >= z.cx && cx < z.cx + z.w && cy >= z.cy && cy < z.cy + z.h)?.id ?? '통로';
  const o = s.objective;
  const near = s.enemies.filter((e) => e.alive && Math.hypot(e.x - s.player.x, e.y - s.player.y) < 200);
  const lead = o.kind === 'raid' && o.leader ? ` 지휘 ${Math.round(o.leader.hp)}+${Math.round(o.leader.elite!.shield)} 거리 ${Math.round(Math.hypot(o.leader.x - s.player.x, o.leader.y - s.player.y))}` : '';
  const hp = s.squad.map((m) => (m.state === 'active' ? Math.round(m.hp) : m.state)).join('/');
  console.log(`${s.time.toFixed(0)}초 (${cx},${cy}) ${zone} 끈 수 ${o.kind === 'raid' ? o.cut : '-'} 적 ${s.enemies.length} 곁 ${near.length} 피해 ${Math.round(s.stats.damageTaken - dmg)} 분대 ${hp}${lead}`);
  dmg = s.stats.damageTaken;
}
console.log(s.outcome?.result, s.outcome?.reason);

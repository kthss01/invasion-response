// 비밀 작전 측정 (계획 12 의 3.5·6.4): 방식별 성공률, 걸린 시간, 요원 결과, 조당 교전 시간.
// 실행: SIM=1 npx vitest run tools/covert.sim.ts  (환경 변수: SEEDS=6, OPS=extract,defend,base, STAGE=C, BOT=standard|novice, SQUAD=네 병과(쉼표), OUT=결과 파일)
// 같은 분대로 회수 작전(OPS=recover)도 돌려 성공률을 비교한다. 봇은 사람보다 단순하므로 상대 비교로만 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { COVERT_AGENT_RESULT, COVERT_OPERATIONS, type CovertMode } from '../src/content/covertMissions';
import { attachSandbox } from '../src/sandbox/tools';
import { sumRivalKills } from '../src/sandbox/stats';
import { covertAgentStatus } from '../src/simulation/covert';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import type { ClassId } from '../src/squad/contract';
import { levelBot, type BotStyleId } from './level/bot';
import { findStage, stageLaunch } from './level/stages';

const SEEDS = Number(process.env.SEEDS ?? 6);
const FROM = Number(process.env.FROM ?? 1);
const MODES = (process.env.OPS ?? 'extract,defend,base').split(',');
const STAGE = process.env.STAGE ?? 'C';
const BOT = (process.env.BOT ?? 'standard') as BotStyleId;
const SQUAD = process.env.SQUAD?.split(',') as ClassId[] | undefined;
const MAX_SEC = 700;

const avg = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(0) : '—');

it('비밀 작전 측정', { timeout: 900_000 }, () => {
  const rows: Record<string, string | number>[] = [];
  for (const mode of MODES) {
    if (mode !== 'recover' && !(mode in COVERT_OPERATIONS)) throw new Error(`없는 작전: ${mode}`);
    const time: number[] = [];
    const dmg: number[] = [];
    const downs: number[] = [];
    const fight: number[] = [];
    const share: number[] = [];
    const agent: Record<string, number> = {};
    let win = 0;
    let rk = 0;
    let stuck = 0;
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      const launch = stageLaunch(findStage(STAGE), 2, seed, SQUAD ? { classes: SQUAD } : {}); // 회수 작전 출격을 바탕으로 한다
      if (mode !== 'recover') launch.mission = { ...launch.mission, kind: 'defend', chapterId: `covert-${mode}`, story: false };
      const s = createRunState(seed, structuredClone(BALANCE), launch, mode === 'recover' ? undefined : COVERT_OPERATIONS[mode as CovertMode]);
      attachSandbox(s, { invincible: false, spawnPaused: false });
      while (s.phase !== 'ended' && s.time < MAX_SEC) {
        levelBot(s, BOT);
        step(s);
        s.events.length = 0;
      }
      if (s.phase !== 'ended') stuck++;
      if (s.outcome?.result === 'victory') win++;
      time.push(s.time);
      dmg.push(s.stats.damageTaken);
      downs.push(s.squad.reduce((a, m) => a + m.downedCount, 0));
      fight.push(...(s.rival?.stats.fightSec ?? []));
      rk += sumRivalKills(s.killLog.killsByEnemy);
      share.push((100 * s.squad.filter((m) => m.classId === 'assault').reduce((a, m) => a + m.kills, 0)) / Math.max(1, s.kills));
      const r = covertAgentStatus(s);
      if (r) agent[COVERT_AGENT_RESULT[r]] = (agent[COVERT_AGENT_RESULT[r]] ?? 0) + 1;
    }
    rows.push({
      작전: mode,
      성공: `${win}/${SEEDS}`,
      '시간(초)': avg(time),
      받은피해: avg(dmg),
      쓰러짐: avg(downs),
      '응답회 처치': rk,
      '조당 교전(초)': avg(fight),
      '돌격병 비중(%)': avg(share),
      요원: Object.entries(agent).map(([k, n]) => `${k} ${n}`).join(', ') || '—',
      '끝나지 않음': stuck,
    });
  }
  const keys = Object.keys(rows[0]);
  const table = [keys, keys.map(() => '---'), ...rows.map((r) => keys.map((k) => r[k]))].map((l) => `| ${l.join(' | ')} |`).join('\n');
  const out = `단계 ${STAGE}, 봇 ${BOT}, 시드 ${FROM}~${FROM + SEEDS - 1}${SQUAD ? `, 분대 ${SQUAD.join('·')}` : ''}\n${table}\n`;
  console.log(out);
  if (process.env.OUT) writeFileSync(process.env.OUT, out);
});

// 공중전 무장·편대 측정 (결정 56): 장착 × 모선 등급 × 기체 수마다 봇을 돌려 역할, 낭비, 기체별 기여를 잰다.
// 실행: SIM=1 npx vitest run tools/air-weapons.sim.ts
// 나눠 돌리기(동시에 여러 개):
//   AIR_LOAD=air-cannon+air-missile,air-laser+none   주무장+미사일 쉼표 목록 (기본: 전체 주무장 × 중형)
//   AIR_UFO=scoutSmall,command  AIR_CRAFT=1,2,3  AIR_ORDER=focus|escort|guard  AIR_SEEDS=8  AIR_REACT=0.2
//   AIR_SKILL=3 (세 숙련 모두)  AIR_STAGE=0  AIR_IDLE=1 (편대장 정지)  AIR_AUTO=1 (대형도 자동)
//   AIR_MISTAKE=0.3 (편대장 조종의 실수 비율 0~1)
//   AIR_HULL=interceptor-adv  AIR_MODS=mod-dodge,mod-plating
import { test } from 'vitest';
import { runBot } from '../src/air/botRun';
import { AIR_MISSILES, AIR_WEAPONS, type WingOrder } from '../src/content/aircraft';
import { UFO_ORDER, UFOS } from '../src/content/airWaves';
import type { UfoClass } from '../src/squad/contract';

const env = process.env;
const list = (v: string | undefined, all: readonly string[]) => (v ? v.split(',').filter(Boolean) : [...all]);
const SEEDS = Number(env.AIR_SEEDS ?? 8);
const REACT = Number(env.AIR_REACT ?? 0.2);
const LOADS = list(env.AIR_LOAD, Object.keys(AIR_WEAPONS).map((w) => `${w}+air-missile`));
const CLASSES = list(env.AIR_UFO, UFO_ORDER) as UfoClass[];
const CRAFT = list(env.AIR_CRAFT, ['1']).map(Number);
const MODS = list(env.AIR_MODS, []);
const skill = env.AIR_SKILL === undefined ? undefined : Number(env.AIR_SKILL);
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '-');

test('공중전 무장·편대 측정 표', () => {
  const rows = [
    '| 주무장 + 미사일 | 모선 | 기체 | 격추 | 전멸 | 잃은 기체 | 격추 시간(제한) | 남은 내구 | 편대장 받은 피해 | 모선 피해 몫 주무장/미사일 | 소형기 처치 | 초과 피해 주무장/미사일 | 부순 부위 | 기체별 모선 피해 | 기체별 처치 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const load of LOADS) {
    const [weapon, mis] = load.split('+');
    const missile = !mis || mis === 'none' ? null : mis;
    const hullType = env.AIR_HULL ?? (AIR_WEAPONS[weapon].advOnly ? 'interceptor-adv' : 'interceptor');
    for (const u of CLASSES) {
      for (const n of CRAFT) {
        let shot = 0;
        let lost = 0;
        let lostCraft = 0;
        let win = 0;
        let hull = 0;
        let leadHurt = 0;
        let parts = 0;
        let kills = 0;
        const gun = { escort: 0, boss: 0, overkill: 0 };
        const msl = { escort: 0, boss: 0, overkill: 0 };
        const bossBy = [0, 0, 0];
        const killBy = [0, 0, 0];
        for (let seed = 1; seed <= SEEDS; seed++) {
          const { state, report } = runBot({
            ufoClass: u,
            seed,
            hullType,
            weaponPart: weapon,
            missilePart: missile,
            moduleParts: MODS,
            alienStage: Number(env.AIR_STAGE ?? 0),
            reaction: REACT,
            mistake: Number(env.AIR_MISTAKE ?? 0),
            skills: skill === undefined ? undefined : { aim: skill, maneuver: skill, composure: skill },
            wing: Array.from({ length: n - 1 }, () => ({})),
            order: (env.AIR_ORDER as WingOrder | undefined) ?? 'escort',
            idle: env.AIR_IDLE === '1',
            autoHeavy: env.AIR_AUTO === '1',
          });
          if (report.outcome === 'shotDown') {
            shot++;
            win += report.timeSec;
          } else if (report.outcome === 'lost') lost++;
          kills += report.escortKills;
          parts += state.stats.partsDestroyed;
          for (const c of state.craft) {
            if (!c.alive) lostCraft++;
            hull += c.alive ? c.hull / c.hullMax / n : 0;
            if (c.slot === 0) leadHurt += c.stats.damageTaken;
            bossBy[c.slot] += c.stats.bossDamage;
            killBy[c.slot] += c.stats.escortKills;
          }
          for (const [id, t] of Object.entries(state.stats.byWeapon)) {
            const into = AIR_MISSILES[id] ? msl : gun;
            into.escort += t.escort;
            into.boss += t.boss;
            into.overkill += t.overkill;
          }
        }
        const all = gun.boss + msl.boss;
        const sumB = bossBy.reduce((a, b) => a + b, 0);
        const sumK = killBy.reduce((a, b) => a + b, 0);
        const share = (xs: number[], sum: number) => xs.slice(0, n).map((x) => pct(x, sum)).join(' / ');
        rows.push(
          `| ${AIR_WEAPONS[weapon].name} + ${missile ? AIR_MISSILES[missile].name : '없음'} | ${UFOS[u].name} | ${n} | ${pct(shot, SEEDS)} | ${pct(lost, SEEDS)} | ${(lostCraft / SEEDS).toFixed(1)} | ${shot ? (win / shot).toFixed(0) : '-'}초 (${UFOS[u].timeSec}) | ${(hull / SEEDS).toFixed(2)} | ${(leadHurt / SEEDS).toFixed(0)} | ${pct(gun.boss, all)} / ${pct(msl.boss, all)} | ${(kills / SEEDS).toFixed(0)} | ${pct(gun.overkill, gun.escort + gun.overkill)} / ${pct(msl.overkill, msl.escort + msl.overkill)} | ${(parts / SEEDS).toFixed(1)} | ${share(bossBy, sumB)} | ${share(killBy, sumK)} |`,
        );
      }
    }
  }
  process.stdout.write(
    `\n시드 ${SEEDS}개, 반응 ${REACT}초, 실수 ${env.AIR_MISTAKE ?? 0}, 숙련 ${skill ?? '없음'}, 진척 ${env.AIR_STAGE ?? 0}, 명령 ${env.AIR_ORDER ?? 'escort'}${env.AIR_IDLE === '1' ? ', 편대장 정지' : ''}${env.AIR_AUTO === '1' ? ', 대형 자동' : ''}${MODS.length ? `, 모듈 ${MODS.join('+')}` : ''}\n${rows.join('\n')}\n`,
  );
}, 600_000);

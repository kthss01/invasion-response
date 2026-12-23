// 공중전 난이도 측정 (작업 04 균형): 등급마다 "알맞은 장비 + 그 시기 숙련"으로 봇을 돌려
// 격추율·전멸률·격추 시간 분포(중앙값·느린 20%)·남은 내구를 낸다. 목표 [잠정]: 기준 봇 격추율 70~85%.
// 실행: SIM=1 npx vitest run tools/air-balance.sim.ts
//   AIR_UFO=scoutSmall,command  AIR_SEEDS=8  AIR_REACT=0.35 (기준 봇)  AIR_CRAFT=1
//   AIR_SKILL=+1 (시기 숙련에 더함, 음수 가능)  AIR_STAGE=0  AIR_IDLE=1 (편대장 정지)
// 무장 표 전체는 tools/air-weapons.sim.ts 를 쓴다. 이 도구는 등급별 기준 장비 하나만 본다.
import { test } from 'vitest';
import { runBot } from '../src/air/botRun';
import { UFO_ORDER, UFOS } from '../src/content/airWaves';
import type { UfoClass } from '../src/squad/contract';

/** 등급별 기준 장비와 그 등급을 만날 즈음의 파일럿 숙련 (세 숙련 같은 값) [잠정] */
export const AIR_BALANCE_REF: Record<UfoClass, { weapon: string; missile: string; hull: string; skill: number }> = {
  scoutSmall: { weapon: 'air-cannon', missile: 'air-missile', hull: 'interceptor', skill: 1 },
  scoutLarge: { weapon: 'air-cannon', missile: 'air-missile', hull: 'interceptor', skill: 1 },
  hunter: { weapon: 'air-cannon', missile: 'air-missile', hull: 'interceptor', skill: 1 },
  abductor: { weapon: 'air-laser', missile: 'air-missile', hull: 'interceptor', skill: 2 },
  transport: { weapon: 'air-laser', missile: 'air-missile', hull: 'interceptor', skill: 2 },
  warship: { weapon: 'air-pulse', missile: 'air-missile', hull: 'interceptor-adv', skill: 3 },
  command: { weapon: 'air-pulse', missile: 'air-missile', hull: 'interceptor-adv', skill: 3 },
};

const env = process.env;
const SEEDS = Number(env.AIR_SEEDS ?? 8);
const REACT = Number(env.AIR_REACT ?? 0.35);
const CRAFT = Number(env.AIR_CRAFT ?? 1);
const SKILL_ADD = Number(env.AIR_SKILL ?? 0);
const CLASSES = (env.AIR_UFO ? env.AIR_UFO.split(',') : [...UFO_ORDER]) as UfoClass[];
const pct = (a: number, b: number) => `${Math.round((a / Math.max(1, b)) * 100)}%`;
const at = (xs: number[], q: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(q * xs.length))].toFixed(0) : '-');

test('공중전 등급별 난이도 표', () => {
  const rows = ['| 모선 | 장비·숙련 | 기체 | 격추 | 이탈 | 전멸 | 잃은 기체 | 격추 시간 중앙·느린20% (제한) | 남은 내구 평균·최저 |', '|---|---|---|---|---|---|---|---|---|'];
  for (const u of CLASSES) {
    const ref = AIR_BALANCE_REF[u];
    const skill = Math.max(0, ref.skill + SKILL_ADD);
    const times: number[] = [];
    let esc = 0;
    let lost = 0;
    let lostCraft = 0;
    let hullSum = 0;
    let hullMin = 1;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { state, report } = runBot({
        ufoClass: u,
        seed,
        hullType: ref.hull,
        weaponPart: ref.weapon,
        missilePart: ref.missile,
        reaction: REACT,
        skills: { aim: skill, maneuver: skill, composure: skill },
        wing: Array.from({ length: CRAFT - 1 }, () => ({})),
        alienStage: Number(env.AIR_STAGE ?? 0),
        idle: env.AIR_IDLE === '1',
      });
      if (report.outcome === 'shotDown') times.push(report.timeSec);
      else if (report.outcome === 'escaped') esc++;
      else if (report.outcome === 'lost') lost++;
      let h = 0;
      for (const c of state.craft) {
        if (!c.alive) lostCraft++;
        h += c.alive ? c.hull / c.hullMax : 0;
      }
      h /= state.craft.length;
      hullSum += h;
      hullMin = Math.min(hullMin, h);
    }
    times.sort((a, b) => a - b);
    rows.push(
      `| ${UFOS[u].name} | ${ref.weapon.replace('air-', '')}+${ref.missile.replace('air-', '')}, 숙련 ${skill} | ${CRAFT} | ${pct(times.length, SEEDS)} | ${pct(esc, SEEDS)} | ${pct(lost, SEEDS)} | ${(lostCraft / SEEDS).toFixed(1)} | ${at(times, 0.5)} · ${at(times, 0.8)}초 (${UFOS[u].timeSec}) | ${(hullSum / SEEDS).toFixed(2)} · ${hullMin.toFixed(2)} |`,
    );
  }
  process.stdout.write(`\n시드 ${SEEDS}개, 반응 ${REACT}초, 숙련 가감 ${SKILL_ADD}, 진척 ${env.AIR_STAGE ?? 0}${env.AIR_IDLE === '1' ? ', 편대장 정지' : ''}\n${rows.join('\n')}\n`);
}, 600_000);

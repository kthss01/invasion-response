// 공중전 난이도 측정 (작업 04 균형): 등급마다 "알맞은 장비 + 그 시기 숙련"으로 봇을 돌려
// 격추율·전멸률·격추 시간 분포(중앙값·느린 20%)·남은 내구를 낸다. 목표 [잠정]: 기준 봇 격추율 70~85%.
// 실행: SIM=1 npx vitest run tools/air-balance.sim.ts
//   AIR_UFO=scoutSmall,command  AIR_SEEDS=8  AIR_REACT=0.35 (기준 봇)  AIR_CRAFT=1
//   AIR_SKILL=+1 (시기 숙련에 더함, 음수 가능)  AIR_SKILL_ABS=0 (숙련을 이 값으로 고정: 첫 요격은 0)
//   AIR_NOROLL=1 (회피 기동을 쓰지 않는 봇: 처음 하는 사람 흉내, 결정 71)  AIR_STAGE=0  AIR_IDLE=1 (편대장 정지)
// 받은 피해의 출처(모선 탄막·포탑·사격정·몸통 충돌·적 미사일·기뢰), 맞은 탄이 날아온 시간(= 피할 수 있던 시간),
// 화면 안 적 탄 수(평균·최대)도 함께 낸다.
//   AIR_MISTAKE=0.3 (편대장 조종의 실수 비율 0~1)  AIR_ORDER=focus|escort|guard (편대 명령, 기본 escort)
//   AIR_PERKS=spare-flares,roll-counter (비행 특기, 결정 89. 편대원도 같은 특기)
// 무장 표 전체는 tools/air-weapons.sim.ts 를 쓴다. 이 도구는 등급별 기준 장비 하나만 본다.
import { test } from 'vitest';
import { runBot } from '../src/air/botRun';
import { UFO_ORDER, UFOS } from '../src/content/airWaves';
import type { WingOrder } from '../src/content/aircraft';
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
const MISTAKE = Number(env.AIR_MISTAKE ?? 0);
const ORDER = env.AIR_ORDER as WingOrder | undefined;
const CRAFT = Number(env.AIR_CRAFT ?? 1);
const SKILL_ADD = Number(env.AIR_SKILL ?? 0);
const SKILL_ABS = env.AIR_SKILL_ABS === undefined ? null : Number(env.AIR_SKILL_ABS);
const PERKS = env.AIR_PERKS ? env.AIR_PERKS.split(',') : [];
const NO_ROLL = env.AIR_NOROLL === '1';
const SRC_NAME: Record<string, string> = { pattern: '탄막', turret: '포탑', gunship: '사격정', rusher: '돌격정', swarm: '군집', shield: '방패정', missile: '미사일', mine: '기뢰' };
const CLASSES = (env.AIR_UFO ? env.AIR_UFO.split(',') : [...UFO_ORDER]) as UfoClass[];
const pct = (a: number, b: number) => `${Math.round((a / Math.max(1, b)) * 100)}%`;
const at = (xs: number[], q: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(q * xs.length))].toFixed(0) : '-');

test('공중전 등급별 난이도 표', () => {
  const rows = [
    '| 모선 | 장비·숙련 | 기체 | 격추 | 이탈 | 전멸 | 잃은 기체 | 격추 시간 중앙·느린20% (제한) | 남은 내구 평균·최저 | 받은 피해/판 | 피해 출처 (큰 순) | 맞은 탄 비행 시간 | 화면 적 탄 평균·최대 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const u of CLASSES) {
    const ref = AIR_BALANCE_REF[u];
    const skill = SKILL_ABS ?? Math.max(0, ref.skill + SKILL_ADD);
    const hitBy: Record<string, { damage: number; hits: number; age: number }> = {};
    let taken = 0;
    let scrAvg = 0;
    let scrMax = 0;
    const times: number[] = [];
    let esc = 0;
    let lost = 0;
    let lostCraft = 0;
    let hullSum = 0;
    let hullMin = 1;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { state, report, probe } = runBot({
        ufoClass: u,
        seed,
        hullType: ref.hull,
        weaponPart: ref.weapon,
        missilePart: ref.missile,
        reaction: REACT,
        mistake: MISTAKE,
        skills: { aim: skill, maneuver: skill, composure: skill },
        perks: PERKS,
        wing: Array.from({ length: CRAFT - 1 }, () => ({})),
        alienStage: Number(env.AIR_STAGE ?? 0),
        idle: env.AIR_IDLE === '1',
        noRoll: NO_ROLL,
        order: ORDER,
      });
      taken += state.stats.damageTaken;
      scrAvg += probe.shotsOnScreenAvg;
      scrMax = Math.max(scrMax, probe.shotsOnScreenMax);
      for (const [k, v] of Object.entries(state.stats.hitBy)) {
        const t = (hitBy[k] ??= { damage: 0, hits: 0, age: 0 });
        t.damage += v.damage;
        t.hits += v.hits;
        t.age += v.age;
      }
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
    const srcTotal = Object.values(hitBy).reduce((a, v) => a + v.damage, 0);
    const src = Object.entries(hitBy)
      .sort((a, b) => b[1].damage - a[1].damage)
      .slice(0, 3)
      .map(([k, v]) => `${SRC_NAME[k] ?? k} ${pct(v.damage, srcTotal)}`)
      .join(', ');
    const shotHits = ['pattern', 'turret', 'gunship'].map((k) => hitBy[k]).filter((v) => v);
    const hitN = shotHits.reduce((a, v) => a + v.hits, 0);
    const age = hitN ? (shotHits.reduce((a, v) => a + v.age, 0) / hitN).toFixed(2) : '-';
    rows.push(
      `| ${UFOS[u].name} | ${ref.weapon.replace('air-', '')}+${ref.missile.replace('air-', '')}, 숙련 ${skill} | ${CRAFT} | ${pct(times.length, SEEDS)} | ${pct(esc, SEEDS)} | ${pct(lost, SEEDS)} | ${(lostCraft / SEEDS).toFixed(1)} | ${at(times, 0.5)} · ${at(times, 0.8)}초 (${UFOS[u].timeSec}) | ${(hullSum / SEEDS).toFixed(2)} · ${hullMin.toFixed(2)} | ${(taken / SEEDS).toFixed(0)} | ${src || '-'} | ${age}초 | ${(scrAvg / SEEDS).toFixed(1)} · ${scrMax} |`,
    );
  }
  process.stdout.write(`\n시드 ${SEEDS}개, 반응 ${REACT}초, 실수 ${MISTAKE}, ${SKILL_ABS === null ? `숙련 가감 ${SKILL_ADD}` : `숙련 ${SKILL_ABS} 고정`}${NO_ROLL ? ', 회피 기동 안 씀' : ''}, 특기 ${PERKS.join('·') || '없음'}, 명령 ${ORDER ?? "escort"}, 진척 ${env.AIR_STAGE ?? 0}${env.AIR_IDLE === '1' ? ', 편대장 정지' : ''}\n${rows.join('\n')}\n`);
}, 600_000);

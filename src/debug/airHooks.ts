// 개발·E2E 전용 공중전 미리보기 훅. 프로덕션 빌드에는 포함되지 않는다 (main.ts 의 import.meta.env 조건).
// 진입: 주소에 ?air=scoutSmall (등급 생략 시 소형 정찰선) &weapon=air-laser &modules=mod-dodge,mod-aim
//       &hull=interceptor-adv &seed=3 &stage=0 &bot=1
// 콘솔: window.__air.start({ ufo: 'warship', weapon: 'air-pulse' }), __air.snapshot(), __air.fastForwardAuto(30),
//       __air.shootDown('air-missile') (공중 폭파) · __air.shootDown('air-cannon') (추락)
import { stepAir } from '../air/air';
import { airBotInput } from '../air/bot';
import { applyBotInput } from '../air/botRun';
import { createEscort } from '../air/escorts';
import { spawnBoss } from '../air/boss';
import { damageBoss } from '../air/combat';
import { makeInterceptor } from '../content/aircraft';
import { UFOS } from '../content/airWaves';
import type { AirReport, PilotRecord, PilotSkills, UfoClass } from '../squad/contract';
import type { AirRunHandle } from '../presentation/air/airMode';

export interface AirStartOptions {
  ufo?: UfoClass;
  weapon?: string;
  /** 미사일 부품 ('none' = 비움) */
  missile?: string;
  /** 동료 기체의 '주무장+미사일' (최대 2) */
  wing?: string[];
  modules?: string[];
  hull?: string;
  seed?: number;
  stage?: number;
  bossHpFrac?: number;
  bot?: boolean;
  skipResult?: boolean;
  /** 파일럿 숙련 (기본: 개발용 파일럿 조준 2·기동 2·침착 1). false 면 파일럿 없음 */
  pilot?: Partial<PilotSkills> | false;
}

/** 개발 미리보기용 파일럿 */
function devPilot(sk: Partial<PilotSkills>): PilotRecord {
  return {
    id: 'dev-pilot',
    name: '한서윤',
    callsign: '서리',
    rank: 1,
    xp: 0,
    skills: { aim: sk.aim ?? 2, maneuver: sk.maneuver ?? 2, composure: sk.composure ?? 1 },
    sorties: 0,
    kills: 0,
    escortKills: 0,
    status: 'ready',
    restDays: 0,
    interceptorId: 'dev-1',
  };
}

export function installAirHooks(): void {
  let handle: AirRunHandle | null = null;
  const reports: AirReport[] = [];
  const eventCounts: Record<string, number> = {};

  const hooks = {
    reports,
    eventCounts,
    get handle() {
      return handle;
    },
    /** 공중전 시작. 이미 진행 중이면 정리하고 새로 시작한다 */
    async start(o: AirStartOptions = {}): Promise<boolean> {
      const { startAirRun } = await import('../presentation/air/airMode');
      handle?.stop();
      const ufo = o.ufo && o.ufo in UFOS ? o.ufo : 'scoutSmall';
      const rec = makeInterceptor('dev-1', '까마귀 1', o.hull ?? 'interceptor', o.weapon, o.modules ?? [], o.missile === 'none' ? null : o.missile);
      const wing = (o.wing ?? []).map((w, i) => {
        const [gun, missile] = w.split('+');
        return {
          interceptor: makeInterceptor(`dev-${i + 2}`, `까마귀 ${i + 2}`, o.hull, gun || undefined, o.modules ?? [], missile === 'none' ? null : missile),
          pilot: { ...devPilot({}), id: `dev-pilot-${i + 2}`, name: ['이도현', '박시우'][i % 2], callsign: ['모루', '여울'][i % 2], interceptorId: `dev-${i + 2}` },
        };
      });
      for (const k of Object.keys(eventCounts)) delete eventCounts[k];
      handle = startAirRun(
        {
          contact: { id: `dev-${ufo}`, ufoClass: ufo, bossHpFrac: o.bossHpFrac ?? 1 },
          interceptor: rec,
          wing,
          pilot: o.pilot === false ? null : devPilot(o.pilot ?? {}),
          alienStage: o.stage ?? 0,
          seed: o.seed ?? 1,
        },
        {
          bot: o.bot,
          skipResult: o.skipResult,
          onEvents: (evs) => {
            for (const e of evs) eventCounts[e.type] = (eventCounts[e.type] ?? 0) + 1;
          },
          onEnd: (r) => {
            reports.push(r);
            handle = null;
          },
        },
      );
      return true;
    },
    stop(): void {
      handle?.stop();
      handle = null;
    },
    /** 시뮬레이션을 seconds 만큼 즉시 진행 (입력 없음). 종료에서 멈춘다 */
    fastForward(seconds: number): number {
      const s = handle?.state;
      if (!s) return 0;
      const n = Math.round(seconds * 60);
      let i = 0;
      for (; i < n && s.phase === 'playing'; i++) stepAir(s);
      return i / 60;
    },
    /** 봇 조종으로 즉시 진행. 종료되면 멈춘다 */
    fastForwardAuto(seconds: number): number {
      const s = handle?.state;
      if (!s) return 0;
      const n = Math.round(seconds * 60);
      let i = 0;
      for (; i < n && s.phase !== 'ended'; i++) {
        s.aimAngle = null; // 빨리 감기는 자동 조준 (마우스 조준이 남아 있지 않게)
        applyBotInput(s, airBotInput(s));
        stepAir(s);
      }
      s.boostHeld = false;
      return i / 60;
    },
    /** 모선이 없으면 만든다 (새 구조에서는 출격 시점부터 있다. 옛 E2E 호환) */
    spawnBoss(): void {
      const s = handle?.state;
      if (s) spawnBoss(s);
    },
    /** 모선을 이 무기의 마지막 일격으로 지금 격추한다: 포 부품이면 추락('air-cannon'), 미사일 부품이면 공중 폭파('air-missile') */
    shootDown(weapon: string): void {
      const s = handle?.state;
      if (!s?.boss) return;
      s.boss.shielded = false;
      s.boss.hp = 1;
      damageBoss(s, 1, weapon);
    },
    /** 성능 측정 fixture: 무적, 발진 중지, 작은 비행체 n 기(죽지 않음), 모선 탄막 최대, 느린 적 탄 shots 발 */
    stress(n: number, shots = 0): void {
      const s = handle?.state;
      if (!s) return;
      const c = s.craft[0];
      c.hull = c.hullMax = 1e9;
      s.ufo = structuredClone(s.ufo);
      s.ufo.launch = { ...s.ufo.launch, interval: 1e9 };
      if (s.boss) {
        s.boss.launchTimer = 1e9;
        s.boss.launchOpen = -1;
      }
      s.ufo.patternGap = 0.2;
      s.pendingSwarms = [];
      s.pendingFormations = [];
      s.pendingMines = [];
      const kinds = ['rusher', 'gunship', 'swarm'] as const;
      for (let i = 0; i < n; i++) {
        const a = s.rng.range(0, Math.PI * 2);
        const d = s.rng.range(120, 700);
        const e = createEscort(s, kinds[i % 3], c.x + Math.cos(a) * d, c.y + Math.sin(a) * d);
        if (e) e.hp = e.maxHp = 1e9;
      }
      spawnBoss(s);
      if (s.boss) s.boss.hp = s.boss.maxHp = 1e9;
      s.contactLeft = 1e9;
      // 화면 주위를 천천히 도는 적 탄 (기체에 닿으면 사라지므로 바깥 고리에 둔다)
      for (let i = 0; i < shots && s.enemyShots.length < 500; i++) {
        const a = (i / Math.max(1, shots)) * Math.PI * 2 * 7;
        const d = 160 + (i % 40) * 14;
        s.enemyShots.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: -Math.sin(a) * 30, vy: Math.cos(a) * 30, radius: 6, damage: 0, travelLeft: 1e9, alive: true, boss: i % 2 === 0 });
      }
    },
    startMetrics(): void {
      if (handle) handle.metrics = { frame: [], sim: [], render: [], droppedFrames: 0 };
    },
    stopMetrics() {
      const m = handle?.metrics;
      if (!handle || !m) return null;
      handle.metrics = null;
      const pct = (arr: number[], p: number) => {
        if (arr.length === 0) return 0;
        const sorted = arr.slice().sort((a, b) => a - b);
        return +sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))].toFixed(2);
      };
      const sum = (arr: number[]) => ({ n: arr.length, p50: pct(arr, 50), p95: pct(arr, 95), p99: pct(arr, 99), max: pct(arr, 100) });
      const s = handle.state;
      return {
        frame: sum(m.frame),
        simPerFrame: sum(m.sim),
        render: sum(m.render),
        droppedFrames: m.droppedFrames,
        escorts: s.escorts.length,
        playerShots: s.shots.length,
        enemyShots: s.enemyShots.length,
      };
    },
    snapshot() {
      const h = handle;
      if (!h) return { screen: 'none', reports: reports.length };
      const s = h.state;
      const c = s.craft[0];
      return {
        screen: h.screen,
        phase: s.phase,
        stage: s.stage,
        time: +s.time.toFixed(2),
        hangarOpen: s.boss ? +s.boss.launchOpen.toFixed(2) : -1,
        hull: c.hull,
        x: +c.x.toFixed(1),
        y: +c.y.toFixed(1),
        heading: +c.heading.toFixed(2),
        speed: +Math.hypot(c.vx, c.vy).toFixed(1),
        rollCharges: c.rollCharges,
        rollMax: c.rollMax,
        invuln: +c.invuln.toFixed(2),
        boost: +c.boost.toFixed(2),
        boosting: c.boosting,
        aim: s.aimAngle === null ? null : +s.aimAngle.toFixed(2),
        pilot: s.pilot,
        order: s.wingOrder,
        craft: s.craft.map((k) => ({
          name: k.name,
          slot: k.slot,
          alive: k.alive,
          hull: Math.round(k.hull),
          weapon: k.weapon.id,
          missile: k.missile?.id ?? null,
          reload: +k.missileCooldown.toFixed(2),
          locked: k.seek !== null && k.seek.left <= 0,
          flares: k.flares,
          x: +k.x.toFixed(1),
          y: +k.y.toFixed(1),
          stats: { ...k.stats },
        })),
        parts: s.boss ? s.boss.parts.map((p) => ({ kind: p.kind, hp: p.hp, alive: p.alive })) : [],
        enemyMissiles: s.enemyMissiles.length,
        skills: { ...s.skills },
        escorts: s.escorts.length,
        enemyShots: s.enemyShots.length,
        playerShots: s.shots.length,
        kills: s.stats.escortKills,
        boss: s.boss ? { hp: s.boss.hp, maxHp: s.boss.maxHp, shielded: s.boss.shielded, phase: s.boss.phase } : null,
        contactLeft: +s.contactLeft.toFixed(2),
        outcome: s.outcome,
        missileHold: s.missileHold,
        fall: s.boss?.fall ?? null,
        modules: s.modules.map((m) => ({ id: m.id, charges: m.charges, cooldown: +m.cooldown.toFixed(2) })),
        sprites: h.renderer.spriteInfo(),
      };
    },
  };
  (window as unknown as { __air: typeof hooks }).__air = hooks;

  // 주소 쿼리로 바로 진입 (?air=...)
  const q = new URLSearchParams(location.search);
  if (q.has('air')) {
    const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : undefined);
    void hooks.start({
      ufo: (q.get('air') || 'scoutSmall') as UfoClass,
      weapon: q.get('weapon') ?? undefined,
      missile: q.get('missile') ?? undefined,
      // 주소의 + 는 빈칸으로 읽히므로 쌍은 : 로도 나눈다 (wing=air-laser:air-missile,air-cannon:none)
      wing: list(q.get('wing'))?.map((w) => w.replace(/[: ]/, '+')),
      modules: list(q.get('modules')),
      hull: q.get('hull') ?? undefined,
      seed: q.has('seed') ? Number(q.get('seed')) : undefined,
      stage: q.has('stage') ? Number(q.get('stage')) : undefined,
      bot: q.get('bot') === '1',
    });
  }
}

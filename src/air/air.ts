// 공중전 시뮬레이션 진입점. 시스템 실행 순서를 이 파일 한 곳에서 관리한다.
// 사용: const s = createAirRun(launch); 매 고정 틱 setAirInput(s, x, y); stepAir(s);
// 조준 setAirAim(s, 각|null), 부스트 setAirBoost(s, 누름), 회피 기동 airRoll(s).
// 능동 모듈은 useModule(s, key), 대형 미사일은 fireMissile(s), 미사일 보류는 toggleMissileHold(s), 편대 명령은 setWingOrder(s, 명령), 철수는 abortAir(s).
// 런 안 레벨업은 없다(결정 47). s.craft[0] 이 언제나 지금 플레이어가 모는 기체다(결정 56 편대).
// s.phase === 'ended' 가 되면 s.report (AirReport) 를 메타에 넘긴다.
import { normalizeInput } from '../core/math';
import { AIR_RUN } from '../content/airWaves';
import type { AirCrewResult, AirReport } from '../squad/contract';
import { updateBoss } from './boss';
import { updateCraft } from './craft';
import { applyContactDamage, moveEscorts, rebuildHash, updateEnemyShots } from './escorts';
import { updateEnemyMissiles } from './enemyMissiles';
import { updateMissiles } from './missiles';
import { type AirState, type Craft } from './state';
import { updateGuns, updatePointDefense, updateProjectiles } from './weapons';
import { updateWing } from './wing';

export { createAirRun, type AirState } from './state';
export { useModule, airRoll } from './craft';
export { fireMissile, toggleMissileHold } from './missiles';
export { setWingOrder } from './wing';
export { skipAirCrash, bossBreakupView, bossCrashView } from './crash';

/** 이동 입력 (대각선은 길이 1로 보정) */
export function setAirInput(state: AirState, x: number, y: number): void {
  const v = normalizeInput(x, y);
  state.moveX = v.x;
  state.moveY = v.y;
}

/** 수동 조준 각(rad). null 이면 자동 조준으로 돌아간다 (결정 42) */
export function setAirAim(state: AirState, angle: number | null): void {
  state.aimAngle = angle === null || !Number.isFinite(angle) ? null : angle;
}

/** 부스트 키 상태 */
export function setAirBoost(state: AirState, held: boolean): void {
  state.boostHeld = held;
}

/** 플레이어 철수 (기체 보존). 이미 결과가 정해졌으면 무시한다 */
export function abortAir(state: AirState): boolean {
  if (state.phase === 'ended' || state.outcome) return false;
  state.outcome = 'aborted';
  state.endingLeft = 0.8;
  return true;
}

function compact(state: AirState): void {
  state.escorts = state.escorts.filter((e) => e.alive);
  state.shots = state.shots.filter((s) => s.alive);
  state.enemyShots = state.enemyShots.filter((s) => s.alive);
  state.enemyMissiles = state.enemyMissiles.filter((m) => m.alive);
}

/** 종료 연출: 결과가 정해진 뒤 잠깐 세계를 움직이고 끝낸다 (피해·생성 없음) */
function updateEnding(state: AirState, dt: number): void {
  // 결과가 정해지면 더 쏘지 않는다. 주무장 표적 표시(lock)와 미사일 고정을 지워 떨어지는 모선에 표시가 남지 않게 한다
  for (const c of state.craft) {
    c.lock = null;
    c.seek = null;
    c.fireQueued = 0;
  }
  for (const c of state.craft) {
    if (!c.alive) continue;
    if (state.outcome === 'aborted') {
      // 철수: 아래쪽으로 급선회해 이탈
      c.vy += 900 * dt;
      c.heading = Math.atan2(c.vy, c.vx);
    }
    c.x += c.vx * dt;
    c.y += c.vy * dt;
  }
  updateBoss(state, dt);
  for (const s of state.enemyShots) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  updateEnemyMissiles(state, dt);
  state.endingLeft -= dt;
  if (state.endingLeft <= 0) finish(state);
}

function finish(state: AirState): void {
  state.phase = 'ended';
  state.report = buildAirReport(state);
  state.events.push({ type: 'runEnded', outcome: state.outcome! });
}

/**
 * 고정 1틱(1/60초) 진행. 'playing' 단계에서만 진행된다.
 * 처리 순서: 시간 → 동료 판단 → 요격기 이동·모듈 → 모선(이동·페이즈·발진·포탑·미사일·탄막) → 작은 비행체 행동
 * → 공간 해시 → 주무장 → 미사일 고정·발사 → 탄 → 접촉 피해 → 적 탄 → 적 미사일 → 정리
 */
export function stepAir(state: AirState): void {
  if (state.phase !== 'playing') return;
  const dt = AIR_RUN.fixedDt;
  state.tick += 1;
  state.time = state.tick * dt;
  if (state.outcome) {
    updateEnding(state, dt);
    compact(state);
    return;
  }
  updateWing(state, dt);
  updateCraft(state, dt);
  updateBoss(state, dt);
  moveEscorts(state, dt);
  rebuildHash(state);
  updateGuns(state, dt);
  updatePointDefense(state, dt);
  updateMissiles(state, dt);
  updateProjectiles(state, dt);
  applyContactDamage(state);
  updateEnemyShots(state, dt);
  updateEnemyMissiles(state, dt);
  compact(state);
  const st = state.stats;
  st.peakEscorts = Math.max(st.peakEscorts, state.escorts.length);
  st.peakEnemyShots = Math.max(st.peakEnemyShots, state.enemyShots.length);
  st.peakPlayerShots = Math.max(st.peakPlayerShots, state.shots.length);
  if (state.outcome && state.endingLeft <= 0) {
    finish(state);
  }
}

/** 기체 하나의 결과 (4.15): 생존·내구·처치·모선 피해를 기체와 파일럿마다 따로 반영한다 */
function crewResult(c: Craft): AirCrewResult {
  return {
    interceptorId: c.id,
    pilotId: c.pilot?.id ?? null,
    survived: c.alive,
    hullAfter: c.alive ? Math.round(c.hull) : 0,
    escortKills: c.stats.escortKills,
    damageTaken: c.stats.damageTaken,
    bossDamage: c.stats.bossDamage,
  };
}

/**
 * 결과 보고 (04 문서 8.3 AirReport). 종료 전에 부르면 지금까지의 값으로 만든다.
 * interceptorId·hullAfter·pilotId 는 출격 때의 편대장기(자리 0) 기준이고, escortKills·damageTaken 은 편대 합계다.
 */
export function buildAirReport(state: AirState): AirReport {
  const crew = state.craft.slice().sort((p, q) => p.slot - q.slot);
  const c = crew[0];
  const b = state.boss;
  const outcome = state.outcome ?? 'aborted';
  const bossHpFracAfter = outcome === 'shotDown' ? 0 : b ? b.hp / b.maxHp : state.bossHpFracStart;
  const disruptorKill = outcome === 'shotDown' && state.stats.lastBossHitBy === 'air-disruptor';
  const site = { ufoClass: state.ufo.id, missionKind: 'recover' as const };
  return {
    contactId: state.launch.contact.id,
    interceptorId: c.id,
    outcome,
    hullAfter: c.alive ? Math.round(c.hull) : 0,
    bossHpFracAfter: +bossHpFracAfter.toFixed(4),
    escortKills: state.stats.escortKills,
    damageTaken: state.stats.damageTaken,
    disruptorKill,
    // 공중 폭파면 부품이 남은 선체가 없다 (salvageFrac 0). 잔해 회수 미션의 보상은 메타가 등급별 표에서 정한다
    crashSite:
      outcome !== 'shotDown'
        ? null
        : b?.fall === 'breakup'
          ? { ...site, expiresInHours: AIR_RUN.debrisExpiresHours, salvageFrac: 0, breakup: true }
          : b?.fall === 'landing'
            ? { ...site, missionKind: 'raid' as const, expiresInHours: AIR_RUN.crashExpiresHours, salvageFrac: 1, landing: true as const }
            : { ...site, expiresInHours: AIR_RUN.crashExpiresHours, salvageFrac: disruptorKill ? 1 : 0.5 },
    timeSec: +state.time.toFixed(2),
    pilotId: c.pilot?.id ?? null,
    crew: crew.map(crewResult),
  };
}

/** 결정성 검증용 상태 요약 해시 */
export function airStateHash(state: AirState): string {
  let h = 2166136261;
  const mix = (v: number) => {
    const n = Math.round(v * 1000) | 0;
    h = Math.imul(h ^ n, 16777619) >>> 0;
  };
  mix(state.tick);
  mix(state.contactLeft);
  for (const c of state.craft) {
    mix(c.x);
    mix(c.y);
    mix(c.hull);
  }
  for (const e of state.escorts) {
    mix(e.id);
    mix(e.x);
    mix(e.y);
    mix(e.hp);
  }
  for (const s of state.shots) {
    mix(s.x);
    mix(s.y);
  }
  for (const s of state.enemyShots) {
    mix(s.x);
    mix(s.y);
  }
  for (const m of state.enemyMissiles) {
    mix(m.x);
    mix(m.y);
  }
  if (state.boss) {
    for (const p of state.boss.parts) mix(p.hp);
    mix(state.boss.x);
    mix(state.boss.y);
    mix(state.boss.hp);
  }
  mix(state.stats.escortKills);
  mix(state.stats.damageTaken);
  return h.toString(16);
}

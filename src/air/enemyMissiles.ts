// 적 유도 미사일과 유인탄 (결정 56, 04 문서 4.14.6). 경고 → 발사 → 추적. 급선회·기관포·유인탄으로 벗어난다.
import { tallyHit } from './escorts';
import { ENEMY_MISSILE as EM } from '../content/airWaves';
import { damageCraft } from './craft';
import type { AirState, Boss, Craft } from './state';

/** 모선의 미사일 발사: warn 초 전에 노리는 기체들에 경고한다. 편대가 크면 그만큼 더 쏘고 서로 다른 기체를 노린다 */
export function updateMissileLaunch(state: AirState, b: Boss, dt: number): void {
  const def = state.ufo.missiles;
  if (!def) return;
  if (b.missileOpen >= 0) {
    b.missileOpen -= dt;
    if (b.missileOpen >= 0) return;
    b.missileMarks.forEach((c, i) => {
      if (!c.alive || state.enemyMissiles.length >= EM.max) return;
      // 선체 양옆에서 비스듬히 나온 뒤 꺾어 들어온다
      const to = Math.atan2(c.y - b.y, c.x - b.x) + (i % 2 === 0 ? 0.9 : -0.9);
      const x = b.x + Math.cos(to) * b.radius;
      const y = b.y + Math.sin(to) * b.radius;
      state.enemyMissiles.push({
        id: state.nextId++,
        x,
        y,
        vx: Math.cos(to) * EM.speed,
        vy: Math.sin(to) * EM.speed,
        heading: to,
        speed: EM.speed,
        radius: EM.radius,
        hp: EM.hp,
        damage: def.damage,
        life: EM.life,
        target: c,
        flare: null,
        alive: true,
      });
      state.events.push({ type: 'enemyMissileFired', x, y });
    });
    b.missileMarks = [];
    b.missileTimer = def.interval * state.rng.range(0.9, 1.1);
    return;
  }
  b.missileTimer -= dt;
  if (b.missileTimer > 0) return;
  b.missileOpen = EM.warn;
  const alive = state.craft.filter((c) => c.alive);
  const n = def.count + state.wingSize - 1;
  const marks: Craft[] = [];
  for (let i = 0; i < n; i++) marks.push(alive[i % alive.length]);
  b.missileMarks = marks;
  for (const c of new Set(marks)) {
    c.missileWarn = EM.warn;
    state.events.push(c === state.craft[0] ? { type: 'enemyMissileWarn', x: c.x, y: c.y } : { type: 'enemyMissileWarn', x: c.x, y: c.y, wing: true });
  }
}

export function updateEnemyMissiles(state: AirState, dt: number): void {
  for (const f of state.flares) {
    f.life -= dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
  }
  state.flares = state.flares.filter((f) => f.life > 0);
  for (const m of state.enemyMissiles) {
    if (!m.alive) continue;
    m.life -= dt;
    if (m.life <= 0) {
      m.alive = false;
      state.events.push({ type: 'enemyMissileDown', x: m.x, y: m.y });
      continue;
    }
    // 쫓던 기체가 격추되면 그대로 직진한다. 유인탄이 꺼져도 다시 물지 않는다
    if (m.target && !m.target.alive) m.target = null;
    const to = m.flare && m.flare.life > 0 ? m.flare : m.target;
    if (to) {
      const want = Math.atan2(to.y - m.y, to.x - m.x);
      const diff = Math.atan2(Math.sin(want - m.heading), Math.cos(want - m.heading));
      const turn = EM.turnRate * dt;
      m.heading += Math.max(-turn, Math.min(turn, diff));
    }
    m.vx = Math.cos(m.heading) * m.speed;
    m.vy = Math.sin(m.heading) * m.speed;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    if (m.flare && m.flare.life > 0 && (m.x - m.flare.x) ** 2 + (m.y - m.flare.y) ** 2 < 18 * 18) {
      m.alive = false;
      state.events.push({ type: 'enemyMissileDown', x: m.x, y: m.y });
      continue;
    }
    if (state.outcome) continue;
    for (const c of state.craft) {
      if (!c.alive || c.invuln > 0) continue; // 무적(회피 기동) 중에는 지나간다
      const r = c.radius * 0.8 + m.radius;
      if ((m.x - c.x) ** 2 + (m.y - c.y) ** 2 > r * r) continue;
      m.alive = false;
      state.events.push({ type: 'explosion', x: m.x, y: m.y, radius: 34, source: 'craft' });
      const before = c.hull;
      damageCraft(state, c, m.damage);
      tallyHit(state, 'missile', before - c.hull, 0);
      break;
    }
  }
}

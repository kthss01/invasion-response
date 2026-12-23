// 공중전 시뮬레이션 단위 테스트: 결정성, 모선(출격 시점부터 상주·발진·포탑·위협 단계), 승패 4종, 부품별 발사, 모듈, 파일럿 숙련(결정 47), 보고, 콘텐츠 검증.
import { describe, expect, it } from 'vitest';
import { abortAir, airRoll, airStateHash, buildAirReport, createAirRun, setAirAim, setAirBoost, setAirInput, stepAir, useModule, type AirState } from '../src/air/air';
import { airBotInput } from '../src/air/bot';
import { applyBotInput } from '../src/air/botRun';
import { craftAgility, craftMaxSpeed, damageReduction, rollCooldown, rollInvuln } from '../src/air/craft';
import { aimAssistDeg, damageMul } from '../src/air/weapons';
import { runBot } from '../src/air/botRun';
import { hangarPos, launchInterval, spawnBoss } from '../src/air/boss';
import { createEscort } from '../src/air/escorts';
import { AIR_CONTROL, AIR_MODULES, AIR_WEAPONS, HULLS, PILOT_SKILL_EFFECT, airRepairAfter, makeInterceptor } from '../src/content/aircraft';
import { AIR_RUN, BOSS_PATTERNS, ESCORTS, UFO_ORDER, UFOS } from '../src/content/airWaves';
import type { PilotRecord, PilotSkills, UfoClass } from '../src/squad/contract';

interface RunOpts {
  ufo?: UfoClass;
  seed?: number;
  hullType?: string;
  weapon?: string;
  modules?: string[];
  bossHpFrac?: number;
  /** 모선 발진·포탑·이벤트 웨이브 끄기 (개별 시스템 검증) */
  quiet?: boolean;
  /** 모선을 멀리 치우고 탄막도 멈춘다 (무장 검증) */
  park?: boolean;
  /** 파일럿 숙련 (없으면 파일럿 없음) */
  skills?: Partial<PilotSkills>;
}

function pilot(sk: Partial<PilotSkills>): PilotRecord {
  return {
    id: 'p1',
    name: '한서윤',
    callsign: '서리',
    rank: 0,
    xp: 0,
    skills: { aim: sk.aim ?? 0, maneuver: sk.maneuver ?? 0, composure: sk.composure ?? 0 },
    sorties: 0,
    kills: 0,
    escortKills: 0,
    status: 'ready',
    restDays: 0,
    interceptorId: 'i1',
  };
}

function air(o: RunOpts = {}): AirState {
  const s = createAirRun({
    contact: { id: 'c1', ufoClass: o.ufo ?? 'scoutSmall', bossHpFrac: o.bossHpFrac ?? 1 },
    interceptor: makeInterceptor('i1', '까마귀 1', o.hullType ?? 'interceptor', o.weapon ?? 'air-missile', o.modules ?? []),
    pilot: o.skills ? pilot(o.skills) : null,
    alienStage: 0,
    seed: o.seed ?? 7,
  });
  if (o.quiet || o.park) {
    const u = structuredClone(s.ufo);
    u.launch.interval = 1e9;
    u.turrets = { ...u.turrets, count: 0 };
    s.ufo = u;
    s.boss!.launchTimer = 1e9;
    s.pendingSwarms = [];
    s.pendingFormations = [];
    s.pendingMines = [];
  }
  if (o.park) {
    const b = s.boss!;
    b.y = -6000;
    b.gap = 1e9;
    b.shieldPending = 0;
    b.shielded = false;
  }
  return s;
}

function steps(s: AirState, seconds: number, onTick?: () => void): void {
  const n = Math.round(seconds / AIR_RUN.fixedDt);
  for (let i = 0; i < n && s.phase !== 'ended'; i++) {
    onTick?.();
    stepAir(s);
  }
}

function invulnerable(s: AirState): void {
  const c = s.craft[0];
  c.hull = c.hullMax = 1e9;
}

describe('콘텐츠 데이터', () => {
  it('비행체 등급 7종이 모두 정의되고 패턴·요격정 참조가 유효하다', () => {
    expect(UFO_ORDER).toHaveLength(7);
    for (const id of UFO_ORDER) {
      const u = UFOS[id];
      expect(u.id).toBe(id);
      expect(u.timeSec).toBeGreaterThan(30);
      expect(u.hangars).toBeGreaterThan(0);
      expect(u.phases.length).toBeGreaterThan(0);
      for (const ph of u.phases) for (const p of ph) expect(BOSS_PATTERNS[p]).toBeDefined();
      for (const k of Object.keys(u.launch.weights)) expect(ESCORTS[k as keyof typeof ESCORTS]).toBeDefined();
      expect(u.launch.group[0]).toBeLessThanOrEqual(u.launch.group[1]);
    }
  });

  it('무장 부품은 6종이고 무기 단계(재래식 → 레이저 → 펄스)를 모두 포함한다', () => {
    const ws = Object.values(AIR_WEAPONS);
    expect(ws).toHaveLength(6);
    const tiers = new Set(ws.map((w) => w.tier));
    for (const t of ['conventional', 'laser', 'pulse']) expect(tiers.has(t as never)).toBe(true);
    expect(new Set(ws.map((w) => w.mode)).size).toBe(6); // 부품마다 발사 방식이 다르다
    for (const w of ws) expect(w.id.startsWith('air-')).toBe(true);
  });

  it('보조 모듈은 능동 2종·수동 4종이다 (회피 장치는 기본 회피 기동 강화로 바뀜, 결정 42)', () => {
    const ms = Object.values(AIR_MODULES);
    expect(ms.filter((m) => m.kind === 'active')).toHaveLength(2);
    expect(ms.filter((m) => m.kind === 'passive')).toHaveLength(4);
  });

  it('수리 규칙: 무피해 재무장 1일, 피해 비례 수리 1~7일', () => {
    expect(airRepairAfter(100, 100)).toEqual({ status: 'rearming', days: 1 });
    expect(airRepairAfter(99, 100)).toEqual({ status: 'repairing', days: 1 });
    expect(airRepairAfter(50, 100)).toEqual({ status: 'repairing', days: 4 });
    expect(airRepairAfter(1, 100)).toEqual({ status: 'repairing', days: 7 });
  });

  it('기체 등급 기본값으로 기록을 만들고 모듈 칸 수를 넘지 않는다', () => {
    const r = makeInterceptor('a', 'b', 'interceptor', 'air-laser', ['mod-aim', 'mod-dodge']);
    expect(r.hullMax).toBe(HULLS.interceptor.hullMax);
    expect(r.moduleParts).toEqual(['mod-aim']);
  });
});

describe('결정성', () => {
  it('같은 시드 + 같은 입력이면 같은 상태, 다른 시드면 다르다', () => {
    const play = (seed: number) => {
      const s = air({ seed, ufo: 'scoutLarge', modules: ['mod-dodge'] });
      steps(s, 50, () => {
        applyBotInput(s, airBotInput(s));
        // 수동 조준 입력도 결정적이어야 한다 (일정 주기로 각을 바꾼다)
        setAirAim(s, s.tick % 600 < 300 ? null : (s.tick / 60) % (Math.PI * 2));
      });
      return airStateHash(s);
    };
    expect(play(3)).toBe(play(3));
    expect(play(3)).not.toBe(play(4));
  });
});

describe('모선 (결정 41)', () => {
  it('출격 직후부터 모선이 전장에 있고 포착 알림이 나간다', () => {
    const s = air();
    expect(s.boss).not.toBeNull();
    expect(s.boss!.maxHp).toBe(UFOS.scoutSmall.bossHp);
    expect(s.events.some((e) => e.type === 'bossSpawned')).toBe(true);
    expect(s.contactLeft).toBe(UFOS.scoutSmall.timeSec);
  });

  it('출격구가 먼저 열리고(예고) 그 자리에서 작은 비행체가 나온다', () => {
    const s = air();
    invulnerable(s);
    const seen: string[] = [];
    let launchAt: { x: number; y: number } | null = null;
    let launchedIds: number[] = [];
    steps(s, 5, () => {
      for (const ev of s.events) {
        if (ev.type === 'hangarOpen' || ev.type === 'hangarLaunch') seen.push(ev.type);
        if (ev.type === 'hangarLaunch' && !launchAt) {
          launchAt = { x: ev.x, y: ev.y };
          launchedIds = s.escorts.slice(-ev.count).map((e) => e.id);
        }
      }
      s.events.length = 0;
    });
    expect(seen[0]).toBe('hangarOpen');
    expect(seen).toContain('hangarLaunch');
    expect(launchAt).not.toBeNull();
    expect(launchedIds.length).toBeGreaterThan(0);
  });

  it('발진 위치는 모선 선체 둘레(출격구)다', () => {
    const s = air();
    const b = s.boss!;
    for (let i = 0; i < b.hangars; i++) {
      const h = hangarPos(b, i);
      expect(Math.hypot(h.x - b.x, h.y - b.y)).toBeLessThanOrEqual(b.radius);
    }
  });

  it('모선 HP 가 줄수록 발진 간격이 짧아지고 위협 단계가 오른다', () => {
    const s = air({ quiet: true });
    invulnerable(s);
    const b = s.boss!;
    const full = launchInterval(s, b);
    b.hp = Math.round(b.maxHp * 0.5);
    expect(launchInterval(s, b)).toBeLessThan(full);
    const stages: string[] = [];
    steps(s, 0.2, () => {
      for (const ev of s.events) if (ev.type === 'stageChanged') stages.push(ev.stage);
      s.events.length = 0;
    });
    expect(s.stage).toBe('escalate');
    b.hp = Math.round(b.maxHp * 0.2);
    steps(s, 0.2, () => {
      for (const ev of s.events) if (ev.type === 'stageChanged') stages.push(ev.stage);
      s.events.length = 0;
    });
    expect(stages).toEqual(['escalate', 'final']);
  });

  it('모선은 요격기를 따라 움직이지만 요격기보다 느려 떨쳐 낼 수 있다', () => {
    const s = air({ quiet: true });
    invulnerable(s);
    setAirInput(s, 1, 0);
    steps(s, 6);
    const c = s.craft[0];
    const b = s.boss!;
    expect(c.x).toBeGreaterThan(900);
    expect(b.x).toBeGreaterThan(600); // 따라온다
    expect(Math.hypot(b.x - c.x, b.y - c.y)).toBeGreaterThan(AIR_RUN.bossOrbitDistance + AIR_RUN.bossOrbitSwing); // 하지만 뒤처진다
  });

  it('포탑: 사거리 안이면 요격기를 조준 연사한다 (대형 정찰선)', () => {
    const s = air({ ufo: 'scoutLarge' });
    invulnerable(s);
    let turret = 0;
    steps(s, 6, () => {
      for (const ev of s.events) if (ev.type === 'turretFire') turret++;
      s.events.length = 0;
    });
    expect(turret).toBeGreaterThan(0);
  });

  it('모선 손상(진행도)에 따라 군집 드론 떼가 모선에서 방출된다', () => {
    const s = air();
    invulnerable(s);
    s.boss!.hp = Math.round(s.boss!.maxHp * 0.45);
    let swarm = false;
    steps(s, 0.1, () => {
      for (const ev of s.events) if (ev.type === 'swarmIncoming') swarm = true;
      s.events.length = 0;
    });
    expect(swarm).toBe(true);
    const drones = s.escorts.filter((e) => e.kind === 'swarm');
    expect(drones.length).toBeGreaterThanOrEqual(AIR_RUN.swarmSize[0]);
    const b = s.boss!;
    for (const d of drones) expect(Math.hypot(d.x - b.x, d.y - b.y)).toBeLessThan(b.radius + 40);
  });

  it('페이즈가 오르면 페이즈 이벤트가 나가고, 지휘함은 방패정을 다시 편다', () => {
    const s = air({ quiet: true, ufo: 'command', hullType: 'interceptor-adv' });
    invulnerable(s);
    for (const e of s.escorts) e.alive = false;
    s.boss!.shieldPending = 0;
    s.boss!.shielded = false;
    s.boss!.hp = Math.round(s.boss!.maxHp * 0.5);
    let phased = false;
    steps(s, 0.05, () => {
      if (s.events.some((e) => e.type === 'bossPhase')) phased = true;
    });
    expect(s.boss!.phase).toBeGreaterThan(0);
    expect(phased || s.events.some((e) => e.type === 'bossPhase')).toBe(true);
    expect(s.boss!.shieldPending + s.escorts.filter((e) => e.guarding && e.alive).length).toBeGreaterThan(0);
  });

  it('재교전이면 모선 HP 비율을 이어받고, spawnBoss 는 이미 있으면 아무것도 안 한다', () => {
    const s = air({ quiet: true, bossHpFrac: 0.4 });
    const b = s.boss;
    spawnBoss(s);
    expect(s.boss).toBe(b);
    expect(s.boss!.hp).toBe(Math.round(s.boss!.maxHp * 0.4));
  });

  it('방패정이 살아 있으면 보스 피해가 막히고, 모두 잡으면 풀린다', () => {
    const s = air({ quiet: true, ufo: 'abductor', hullType: 'interceptor-adv', weapon: 'air-pulse' });
    invulnerable(s);
    steps(s, AIR_RUN.shieldDeployAt + 0.05);
    const guards = s.escorts.filter((e) => e.guarding);
    expect(guards).toHaveLength(UFOS.abductor.shieldCraft);
    expect(s.boss!.shielded).toBe(true);
    const hp = s.boss!.hp;
    steps(s, 2);
    // 방패정이 살아 있는 동안은 보스 HP 가 그대로다
    if (s.escorts.some((e) => e.guarding && e.alive)) expect(s.boss!.hp).toBe(hp);
    for (const g of guards) g.hp = 1;
    let down = false;
    steps(s, 12, () => {
      for (const ev of s.events) if (ev.type === 'bossShieldDown') down = true;
      s.events.length = 0;
    });
    expect(down).toBe(true);
    expect(s.boss!.hp).toBeLessThan(hp);
  });

  it('모선 탄막은 예고 후 발사된다 (예고 이벤트가 발사보다 먼저)', () => {
    const s = air({ quiet: true });
    invulnerable(s);
    const order: string[] = [];
    steps(s, 8, () => {
      for (const ev of s.events) if (ev.type === 'bossTelegraph' || ev.type === 'bossFire') order.push(ev.type);
      s.events.length = 0;
    });
    expect(order[0]).toBe('bossTelegraph');
    expect(order).toContain('bossFire');
  });
});

describe('결과 4종과 보고', () => {
  it('격추: 보스 HP 0 → shotDown, 추락지 회수 미션 48시간·부품 50%', () => {
    const s = air({ quiet: true });
    invulnerable(s);
    s.boss!.hp = 1;
    steps(s, 10);
    expect(s.phase).toBe('ended');
    expect(s.outcome).toBe('shotDown');
    const r = s.report!;
    expect(r.bossHpFracAfter).toBe(0);
    expect(r.crashSite).toEqual({ ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 });
    expect(r.disruptorKill).toBe(false);
  });

  it('전자 교란포로 격추하면 추락지 자원 100% 보존', () => {
    const s = air({ quiet: true, weapon: 'air-disruptor' });
    invulnerable(s);
    s.boss!.hp = 1;
    steps(s, 10);
    expect(s.report!.disruptorKill).toBe(true);
    expect(s.report!.crashSite!.salvageFrac).toBe(1);
  });

  it('이탈: 교전 시간이 지나면 모선이 빠져나가고 escaped, 남은 HP 비율을 보고', () => {
    const s = air({ quiet: true });
    invulnerable(s);
    s.boss!.hp = s.boss!.maxHp = 1e9;
    steps(s, UFOS.scoutSmall.timeSec + AIR_RUN.bossEscapeTime + 1);
    expect(s.outcome).toBe('escaped');
    expect(s.report!.crashSite).toBeNull();
    expect(s.report!.bossHpFracAfter).toBeGreaterThan(0.99);
  });

  it('손실: 내구 0 → lost, hullAfter 0', () => {
    const s = air({ quiet: true });
    s.craft[0].hull = 5;
    const e = createEscort(s, 'rusher', s.craft[0].x, s.craft[0].y - 30)!;
    e.contactDamage = 50;
    steps(s, 5);
    expect(s.outcome).toBe('lost');
    expect(s.report!.hullAfter).toBe(0);
    expect(s.report!.damageTaken).toBeGreaterThan(0);
  });

  it('철수: abortAir → aborted, 내구 보존', () => {
    const s = air({ quiet: true });
    s.craft[0].hull = 70;
    steps(s, 0.1);
    expect(abortAir(s)).toBe(true);
    steps(s, 2);
    expect(s.outcome).toBe('aborted');
    expect(s.report!.hullAfter).toBe(70);
    expect(abortAir(s)).toBe(false);
  });

  it('보고는 계약 필드를 모두 채운다', () => {
    const s = air();
    steps(s, 3);
    const r = buildAirReport(s);
    expect(r.contactId).toBe('c1');
    expect(r.interceptorId).toBe('i1');
    expect(typeof r.timeSec).toBe('number');
  });
});

describe('무장 부품별 발사', () => {
  /** 기체 정면(위쪽)에 적을 세우고 첫 발사를 본다 */
  function fireOnce(weapon: string, hullType = 'interceptor', place?: (s: AirState) => void) {
    const s = air({ park: true, weapon, hullType });
    invulnerable(s);
    const c = s.craft[0];
    if (place) place(s);
    else {
      for (let i = 0; i < 3; i++) {
        const e = createEscort(s, 'shield', c.x, c.y - 150 - i * 60)!;
        e.speed = 0;
        e.turnRate = 0;
        e.hp = e.maxHp = 1000;
      }
    }
    const fired: string[] = [];
    let explosions = 0;
    steps(s, 1.2, () => {
      for (const ev of s.events) {
        if (ev.type === 'weaponFired') fired.push(ev.weapon);
        if (ev.type === 'explosion' && ev.source === 'shell') explosions++;
      }
      s.events.length = 0;
    });
    return { s, fired, explosions };
  }

  it('미사일: 유도탄 2발이 서로 다른 대상을 쫓는다', () => {
    const s = air({ park: true });
    const c = s.craft[0];
    createEscort(s, 'shield', c.x, c.y - 200);
    createEscort(s, 'shield', c.x + 150, c.y - 200);
    steps(s, 0.7);
    const missiles = s.shots.filter((x) => x.kind === 'missile');
    expect(missiles).toHaveLength(2);
    expect(missiles[0].target).not.toBe(missiles[1].target);
  });

  it('기관포: 회전 포탑이라 기수 방향과 상관없이 사거리 안 적을 쏜다 (결정 42)', () => {
    const front = fireOnce('air-cannon');
    expect(front.fired.length).toBeGreaterThan(3);
    const behind = fireOnce('air-cannon', 'interceptor', (s) => {
      const c = s.craft[0];
      const e = createEscort(s, 'shield', c.x, c.y + 200)!;
      e.speed = 0;
      e.turnRate = 0;
    });
    expect(behind.fired.length).toBeGreaterThan(3);
    const far = fireOnce('air-cannon', 'interceptor', (s) => {
      const c = s.craft[0];
      const e = createEscort(s, 'shield', c.x, c.y + 600)!;
      e.speed = 0;
      e.turnRate = 0;
    });
    expect(far.fired).toHaveLength(0); // 사거리 밖은 쏘지 않는다
  });

  it('레이저: 관통 광선이 일렬의 적 모두에게 피해를 준다', () => {
    const { s } = fireOnce('air-laser');
    const hurt = s.escorts.filter((e) => e.hp < e.maxHp);
    expect(hurt).toHaveLength(3);
  });

  it('펄스: 착탄 폭발이 주변 적까지 맞힌다', () => {
    const { s, explosions } = fireOnce('air-pulse', 'interceptor', (st) => {
      const c = st.craft[0];
      for (const dx of [0, 30]) {
        const e = createEscort(st, 'shield', c.x + dx, c.y - 220)!;
        e.speed = 0;
        e.turnRate = 0;
        e.hp = e.maxHp = 1000;
      }
    });
    expect(explosions).toBeGreaterThan(0);
    expect(s.escorts.filter((e) => e.hp < e.maxHp)).toHaveLength(2);
  });

  it('교란포: 보스가 사거리 안이면 더 가까운 요격정보다 보스를 노린다', () => {
    const s = air({ park: true, weapon: 'air-disruptor' });
    invulnerable(s);
    const b = s.boss!;
    b.x = s.craft[0].x;
    b.y = s.craft[0].y - 300;
    const e = createEscort(s, 'shield', s.craft[0].x + 120, s.craft[0].y)!;
    e.speed = 0;
    s.craft[0].weaponCooldown = 0;
    stepAir(s);
    expect(s.shots.some((x) => x.kind === 'disruptor' && x.targetBoss)).toBe(true);
  });

  it('융합 창: 상위 요격기 전용, 관통해 일렬을 모두 맞힌다', () => {
    const basic = air({ weapon: 'air-lance' });
    expect(basic.weapon.id).toBe('air-missile'); // 기본 요격기는 장착 불가 → 기본 무장
    const s = air({ park: true, weapon: 'air-lance', hullType: 'interceptor-adv' });
    expect(s.weapon.id).toBe('air-lance');
    const c = s.craft[0];
    for (let i = 0; i < 3; i++) {
      const e = createEscort(s, 'shield', c.x, c.y - 150 - i * 60)!;
      e.speed = 0;
      e.turnRate = 0;
      e.hp = e.maxHp = 1000;
    }
    steps(s, 4.5);
    expect(s.escorts.filter((e) => e.hp < e.maxHp)).toHaveLength(3);
  });
});

describe('조종 (결정 42)', () => {
  function speedOf(s: AirState): number {
    return Math.hypot(s.craft[0].vx, s.craft[0].vy);
  }

  it('반대 방향 입력은 0.35초 안에 최고 속도 90%로 꺾는다 (빠른 방향 전환)', () => {
    const s = air({ park: true });
    invulnerable(s);
    setAirInput(s, 1, 0);
    steps(s, 1);
    const max = craftMaxSpeed(s, s.craft[0]);
    setAirInput(s, -1, 0);
    steps(s, 0.35);
    expect(s.craft[0].vx).toBeLessThan(-max * 0.9);
  });

  it('손을 떼면 거의 멈춘다 (표류는 최고 속도의 10% 이하)', () => {
    const s = air({ park: true });
    invulnerable(s);
    setAirInput(s, 1, 0);
    steps(s, 1);
    setAirInput(s, 0, 0);
    steps(s, 0.5);
    expect(speedOf(s)).toBeLessThanOrEqual(craftMaxSpeed(s, s.craft[0]) * 0.1 + 1);
  });

  it('회피 기동: 누구나 쓸 수 있고 무적 + 빠른 이동, 횟수를 다 쓰면 재사용 대기 뒤 충전', () => {
    const s = air({ park: true });
    setAirInput(s, 1, 0);
    expect(airRoll(s)).toBe(true);
    expect(s.craft[0].invuln).toBeGreaterThanOrEqual(AIR_CONTROL.rollInvuln - 1e-9);
    expect(s.events.some((e) => e.type === 'roll')).toBe(true);
    const x0 = s.craft[0].x;
    steps(s, AIR_CONTROL.rollTime);
    expect(s.craft[0].x - x0).toBeGreaterThan(110);
    expect(airRoll(s)).toBe(false); // 1회를 다 썼다
    steps(s, AIR_CONTROL.rollCooldown + 0.05);
    expect(airRoll(s)).toBe(true);
  });

  it('회피 장치 모듈: 회피 기동 2회 연속, 재사용 단축, 무적 추가', () => {
    const s = air({ park: true, modules: ['mod-dodge'] });
    expect(s.craft[0].rollMax).toBe(2);
    expect(airRoll(s)).toBe(true);
    expect(s.craft[0].invuln).toBeCloseTo(AIR_CONTROL.rollInvuln + (AIR_MODULES['mod-dodge'].rollInvulnAdd ?? 0));
    steps(s, AIR_CONTROL.rollTime + 0.02);
    expect(airRoll(s)).toBe(true);
    steps(s, AIR_CONTROL.rollTime + 0.02);
    expect(airRoll(s)).toBe(false);
  });

  it('부스트: 누르는 동안 최고 속도가 오르고 게이지가 줄며, 떼면 잠시 뒤 회복된다', () => {
    const s = air({ park: true });
    invulnerable(s);
    setAirInput(s, 0, -1);
    setAirBoost(s, true);
    steps(s, 1);
    const c = s.craft[0];
    expect(c.boosting).toBe(true);
    expect(speedOf(s)).toBeGreaterThan(craftMaxSpeed(s, c) * 1.3);
    expect(c.boost).toBeLessThan(0.7);
    let wentOff = false;
    steps(s, 3, () => {
      if (!c.boosting) wentOff = true;
    });
    expect(wentOff).toBe(true); // 게이지가 바닥나면 꺼진다 (최소 게이지까지 다시 차야 켜진다)
    expect(c.boost).toBeLessThan(AIR_CONTROL.boostMin + 0.05);
    setAirBoost(s, false);
    steps(s, AIR_CONTROL.boostRegenDelay + 1);
    expect(c.boost).toBeGreaterThan(0.2);
  });

  it('수동 조준: 조준 방향 보조 각 안의 대상을 노리고, 다른 쪽 가까운 적은 무시한다', () => {
    const s = air({ park: true, weapon: 'air-pulse' });
    invulnerable(s);
    const c = s.craft[0];
    const near = createEscort(s, 'shield', c.x - 120, c.y)!; // 왼쪽 가까이
    const aimed = createEscort(s, 'shield', c.x + 400, c.y + 30)!; // 오른쪽 멀리
    for (const e of [near, aimed]) {
      e.speed = 0;
      e.turnRate = 0;
    }
    setAirAim(s, 0); // 오른쪽 조준
    c.weaponCooldown = 0;
    stepAir(s);
    const shell = s.shots.find((x) => x.kind === 'shell');
    expect(shell?.target).toBe(aimed);
    expect(s.lock?.x).toBeCloseTo(aimed.x, 0);
  });

  it('수동 조준: 보조 각 안에 대상이 없으면 조준 방향으로 그냥 쏜다 (사거리 안에 적이 있을 때만)', () => {
    const s = air({ park: true, weapon: 'air-pulse' });
    invulnerable(s);
    const c = s.craft[0];
    const e = createEscort(s, 'shield', c.x, c.y - 200)!;
    e.speed = 0;
    setAirAim(s, Math.PI / 2); // 아래쪽 조준 (적은 위쪽)
    c.weaponCooldown = 0;
    stepAir(s);
    const shell = s.shots.find((x) => x.kind === 'shell');
    expect(shell).toBeDefined();
    expect(shell!.target).toBeNull();
    expect(shell!.vy).toBeGreaterThan(0);
  });
});

describe('보조 모듈', () => {
  it('추적 장치: 교전 시간 +10초, 출격당 1회', () => {
    const s = air({ quiet: true, modules: ['mod-track'] });
    const before = s.contactLeft;
    expect(useModule(s, 0)).toBe(true);
    expect(s.contactLeft).toBeCloseTo(before + 10);
    expect(useModule(s, 0)).toBe(false);
  });

  it('조준 보정기: 사용 중 모든 탄 유도·피해 +20%, 2회', () => {
    const s = air({ park: true, modules: ['mod-aim'], weapon: 'air-cannon' });
    expect(useModule(s, 0)).toBe(true);
    expect(useModule(s, 0)).toBe(true);
    expect(useModule(s, 0)).toBe(false);
    const c = s.craft[0];
    const e = createEscort(s, 'shield', c.x, c.y - 250)!;
    e.speed = 0;
    c.weaponCooldown = 0;
    stepAir(s);
    const shot = s.shots.find((x) => x.kind === 'cannon');
    expect(shot?.turnRate).toBeGreaterThan(0);
    expect(shot?.damage).toBeCloseTo(AIR_WEAPONS['air-cannon'].damage * 1.2);
  });

  it('장갑판: 받는 피해 −15%', () => {
    const a = air({ quiet: true });
    const b = air({ quiet: true, modules: ['mod-plating'] });
    for (const s of [a, b]) {
      const e = createEscort(s, 'shield', s.craft[0].x, s.craft[0].y - 20)!;
      e.contactDamage = 40;
      e.speed = 0;
      steps(s, 0.1);
    }
    expect(a.stats.damageTaken).toBe(40);
    expect(b.stats.damageTaken).toBe(34);
  });

  it('같은 모듈은 두 칸에 겹쳐 달 수 없다', () => {
    const s = air({ hullType: 'interceptor-adv', modules: ['mod-dodge', 'mod-dodge'] });
    expect(s.modules).toHaveLength(1);
  });
});

describe('런 안 성장 없음과 파일럿 숙련 (결정 47)', () => {
  it('작은 비행체를 아무리 잡아도 레벨업·카드·일시정지가 없다', () => {
    const s = air({ quiet: true });
    invulnerable(s);
    const c = s.craft[0];
    for (let i = 0; i < 40; i++) {
      const e = createEscort(s, 'rusher', c.x + 150 + i, c.y)!;
      e.speed = 0;
    }
    steps(s, 8);
    expect(s.stats.escortKills).toBeGreaterThan(3);
    expect(s.phase).toBe('playing');
    expect('levelUpChoices' in s || 'xp' in s || 'shards' in s || 'cards' in s).toBe(false);
  });

  it('파일럿이 없으면 숙련 0, 숙련은 상한 10으로 자른다', () => {
    expect(air().skills).toEqual({ aim: 0, maneuver: 0, composure: 0 });
    expect(air().pilot).toBeNull();
    const s = air({ skills: { aim: 99, maneuver: -3, composure: 2.7 } });
    expect(s.skills).toEqual({ aim: PILOT_SKILL_EFFECT.max, maneuver: 0, composure: 2 });
    expect(s.pilot?.callsign).toBe('서리');
  });

  it('조준 숙련: 무장 피해·조준 보조 각이 오른다', () => {
    const base = air();
    const ace = air({ skills: { aim: 5 } });
    expect(damageMul(ace)).toBeCloseTo(damageMul(base) * (1 + PILOT_SKILL_EFFECT.aimDamage * 5));
    expect(aimAssistDeg(ace)).toBe(AIR_CONTROL.aimAssistDeg + 5 * PILOT_SKILL_EFFECT.aimAssistDeg);
  });

  it('기동 숙련: 기동이 오르고 회피 재사용이 짧아진다', () => {
    const base = air();
    const ace = air({ skills: { maneuver: 5 } });
    expect(craftAgility(ace, ace.craft[0])).toBe(Math.min(100, craftAgility(base, base.craft[0]) + 5 * PILOT_SKILL_EFFECT.maneuverAgility));
    expect(rollCooldown(ace)).toBeLessThan(rollCooldown(base));
  });

  it('침착 숙련: 받는 피해가 줄고 회피 무적이 길어진다', () => {
    const base = air();
    const ace = air({ skills: { composure: 4 } });
    expect(damageReduction(ace)).toBeCloseTo(4 * PILOT_SKILL_EFFECT.composureReduction);
    expect(rollInvuln(ace)).toBeCloseTo(rollInvuln(base) + 4 * PILOT_SKILL_EFFECT.composureInvuln);
  });

  it('보고에 파일럿 id 와 기체별 결과(crew)를 싣는다', () => {
    const s = air({ quiet: true, skills: { aim: 1 } });
    steps(s, 0.5);
    abortAir(s);
    steps(s, 2);
    expect(s.report!.pilotId).toBe('p1');
    expect(s.report!.crew).toEqual([{ interceptorId: 'i1', pilotId: 'p1', survived: true, hullAfter: s.report!.hullAfter, escortKills: s.report!.escortKills, damageTaken: s.report!.damageTaken }]);
  });
});

describe('성능 상한과 봇 완주', () => {
  it('적 탄·아군 탄·요격정 수는 상한을 넘지 않는다', () => {
    const s = air({ ufo: 'command', hullType: 'interceptor-adv', weapon: 'air-cannon' });
    invulnerable(s);
    s.boss!.hp = s.boss!.maxHp = 1e9;
    s.contactLeft = 1e9;
    const u = structuredClone(s.ufo);
    u.patternGap = 0;
    u.launch.interval = 0.05;
    s.ufo = u;
    steps(s, 30);
    expect(s.stats.peakEnemyShots).toBeLessThanOrEqual(AIR_RUN.maxEnemyShots);
    expect(s.stats.peakPlayerShots).toBeLessThanOrEqual(AIR_RUN.maxPlayerShots);
    expect(s.stats.peakEscorts).toBeLessThanOrEqual(AIR_RUN.maxEscorts);
  });

  it('봇이 소형 정찰선을 기본 장비로 끝까지 진행하고 결과를 낸다', () => {
    const outcomes = [1, 2, 3].map((seed) => runBot({ ufoClass: 'scoutSmall', seed }).report);
    for (const r of outcomes) {
      expect(['shotDown', 'escaped', 'aborted', 'lost']).toContain(r.outcome);
      expect(r.timeSec).toBeLessThan(UFOS.scoutSmall.timeSec + 10);
    }
    expect(outcomes.some((r) => r.outcome === 'shotDown')).toBe(true);
  });
});

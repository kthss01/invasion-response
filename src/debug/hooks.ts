// 개발·E2E 전용 검증 훅. 프로덕션 빌드에는 포함되지 않는다 (main.ts 의 import.meta.env 조건).
// 실시간 6분을 기다리지 않고 브라우저에서 흐름을 검증하기 위해 시뮬레이션을 직접 진행시킨다.
import { frameLoad } from '../presentation/frameLoad';
import { setVisualSettings } from '../presentation/visualSettings';
import { CAMPAIGN_RULES } from '../content/campaignRules';
import type { App } from '../app/app';
import { createEnemy } from '../simulation/enemies';
import { chooseUpgrade } from '../simulation/progression';
import { chooseTactic } from '../simulation/shift';
import type { EnemyKind } from '../content/balance';
import { CHAPTERS, findChapter } from '../content/chapters';
import { INTERIORS, type InteriorId } from '../content/interiors';
import { findResearch } from '../content/research';
import { nextStoryMission } from '../meta';
import { objectiveAchieved } from '../simulation/objectives';
import { setMoveInput, step } from '../simulation/simulation';
import { defaultSquad } from '../simulation/launch';
import { routeAhead } from '../presentation/interiorView';
import { minimapTerrain } from '../presentation/minimap/minimapModel';
import type { MissionOffer } from '../squad/contract';
import { buildMissionReport } from '../simulation/report';
import { damageSoldier, syncAnchor } from '../simulation/squad';
import { spawnBoss as spawnAirBoss } from '../air/boss';
import type { Enemy, RunState } from '../simulation/state';

/** 목표 상태 요약 (엔티티 참조를 직렬화 가능한 값으로 바꾼다) */
function objectiveSummary(s: RunState) {
  const o = s.objective;
  switch (o.kind) {
    case 'defend':
      return { kind: o.kind, act: o.act, held: o.held, fallen: o.fallen, leader: o.leader ? { x: o.leader.x, y: o.leader.y, hp: o.leader.hp } : null, devices: o.devices.map((d) => ({ x: d.x, y: d.y, name: d.name, key: d.key, hp: d.hp, maxHp: d.maxHp })), breaches: o.breaches.map((b) => ({ x: b.x, y: b.y, act: b.act, state: b.state })) };
    case 'survive':
      // 챕터 6·7: boss 는 지금 보스(챕터 7 은 주재체 → stageCleared 4초 뒤 근원체), stagePending = 근원체 대기 중
      return { kind: o.kind, bossDefeated: s.bossDefeated, boss: s.boss ? { role: s.boss.role ?? 'invasion_leader', hp: s.boss.hp, alive: s.boss.alive, x: s.boss.x, y: s.boss.y } : null, stagePending: s.chapterRun.stageTick >= 0 };
    case 'rescue':
      // 검증: 기다리는 시민 자리로 moveSquad → following, required 명을 모으고 보스(번식 모체)를 처치하면 achieved → 수송기
      return {
        kind: o.kind,
        required: o.def.required,
        following: o.following,
        alive: o.civilians.filter((c) => c.state !== 'dead').length,
        boarded: o.boarded.slice(),
        achieved: o.achieved,
        failed: o.failed,
        civilians: o.civilians.map((c) => ({ x: c.x, y: c.y, state: c.state, hp: c.hp })),
        boss: s.boss ? { role: s.boss.role, hp: s.boss.hp, alive: s.boss.alive } : null,
      };
    case 'destroy':
      // 검증: structures 의 hp 를 낮추거나 근처로 moveSquad 해서 부순다. 첫 틱에 세워지므로 그 전에는 빈 목록
      return { kind: o.kind, destroyed: o.destroyed, total: o.structures.length || o.def.structures, structures: o.structures.map((e) => ({ id: e.id, x: e.x, y: e.y, hp: e.hp, alive: e.alive })) };
    case 'escort':
      return { kind: o.kind, traveled: o.vehicle.traveled, distance: o.def.distance, hp: o.vehicle.hp, halt: o.vehicle.halt, arrived: o.arrived, failed: o.failed, vehicle: { x: o.vehicle.x, y: o.vehicle.y }, blocks: o.blocks.map((b) => ({ x: b.x, y: b.y, done: b.done })) };
    case 'raid':
      return { kind: o.kind, hatch: o.hatch ? { x: o.hatch.x, y: o.hatch.y, done: o.hatch.done } : null, cut: o.cut, opened: o.openedTick >= 0, consoles: o.consoles.map((c) => ({ x: c.x, y: c.y, done: c.done })), leader: o.leader ? { x: o.leader.x, y: o.leader.y, hp: o.leader.hp, alive: o.leader.alive } : null, leaderDown: o.leaderDown };
    case 'defuse':
      return { kind: o.kind, cut: o.cut, required: o.def.required, left: o.leftTicks, failed: o.failed, stopped: o.core.done, nodes: o.nodes.map((n) => ({ x: n.x, y: n.y, done: n.done })), core: { x: o.core.x, y: o.core.y } };
    case 'covert':
      return {
        kind: o.kind,
        mode: o.mode,
        failed: o.failed,
        done: o.done,
        stage: o.stage,
        waves: o.waves,
        agent: s.squad[o.agentIndex]?.state ?? null,
        hideout: o.hideout,
        points: o.points.map((p) => ({ x: p.x, y: p.y, done: p.done })),
        relays: o.relays.map((r) => ({ x: r.x, y: r.y, lost: r.lost })),
        room: o.room,
        hall: o.hall,
        cells: s.rival?.cells.length ?? 0,
        beacons: s.rival?.beacons.map((b) => ({ x: b.x, y: b.y, on: b.on })) ?? [],
      };
    case 'recover':
      // total = 수송기를 부르는 데 필요한 수, pieces = 현장의 모든 조각 수
      return { kind: o.kind, collected: o.collected, total: o.need, pieces: o.debris.length, extractionOpen: o.extractionOpen, extracted: o.extracted };
    case 'capture':
      return { kind: o.kind, spawned: o.target !== null, targetHp: o.target?.hp ?? null, suppressed: o.suppressed, holdTicks: o.holdTicks, holdTicksRequired: o.holdTicksRequired, captured: o.captured };
  }
}

export function installDebugHooks(app: App): void {
  const hooks = {
    /** 캠페인 규칙 (결정 91). 켬·끔 화면을 검사할 때 값을 바꾼 뒤 화면을 다시 그린다 */
    campaignRules: CAMPAIGN_RULES,
    app,
    /** 실내 맵 데이터. startCampaignRun 에 넘기는 출격 입력의 interior 로 쓴다 */
    interior: (id: InteriorId, seed: number) => INTERIORS[id](seed),
    /** 캠페인 요격 공중전(app.flow.air): 기체를 무적으로, 모선 보호막(방패정)을 걷는다. 공중전이 없으면 false */
    airBoss(): boolean {
      const s = app.flow.air?.state;
      if (!s) return false;
      for (const c of s.craft) c.hull = c.hullMax = 1e9;
      if (!s.boss) spawnAirBoss(s);
      // 모선은 출격 시점부터 있다(결정 41). 바로 격추 판정을 볼 수 있게 보호막(방패정)·대기 웨이브를 걷는다
      for (const e of s.escorts) if (e.guarding) e.alive = false;
      if (s.boss) s.boss.shieldPending = 0;
      s.ufo = { ...s.ufo, shieldRedeploy: false };
      s.pendingSwarms = [];
      s.pendingFormations = [];
      s.pendingMines = [];
      return true;
    },
    /** 모든 대원 HP 를 hp 로 (기본: 사실상 무적). 분대 HP 합계 표시도 갱신한다. */
    tank(hp = 1e9): void {
      const s = app.state;
      if (!s) return;
      for (const m of s.squad) {
        if (m.state !== 'active') continue;
        // 체력 칸 규칙에서는 hp 가 칸 수라 큰 값을 넣으면 화면이 그만큼 그린다. 대신 맞지 않게 한다
        if (m.cells) {
          m.invuln = hp;
          m.cells.invulnFull = hp * 2; // 피격 번쩍임이 나지 않게
        } else m.hp = m.maxHp = hp;
      }
      syncAnchor(s);
    },
    /** 활동 중인 대원을 모두 쓰러뜨린다 (전멸). 다음 스텝에서 패배로 판정된다. */
    wipe(): void {
      const s = app.state;
      if (!s) return;
      for (const m of s.squad) {
        if (m.state !== 'active') continue;
        // 체력 칸 규칙에서는 한 번에 한두 칸씩 잃는다
        for (let i = 0; i < 40 && m.state === 'active'; i++) {
          m.invuln = 0;
          damageSoldier(s, m, 1e12);
        }
      }
    },
    /** 철수 요청 (일시정지 중 X 키와 같다) */
    abort(): void {
      app.requestAbort();
    },
    /** 적 하나를 (x, y)에 만든다 (움직이지 않고 잘 죽지 않음, 화면 검증용) */
    spawnEnemy(kind: EnemyKind, x: number, y: number): boolean {
      const s = app.state;
      if (!s) return false;
      const e = createEnemy(s, kind, x, y);
      e.speed = 0;
      e.hp = e.maxHp = 1e6;
      return true;
    },
    /** 전술 조작 상태 (장전 말풍선 수, 조준 중 여부) */
    tacticalInfo() {
      const s = app.state;
      return { bubbles: s ? app.tactical.shouts.active(s.time).length : 0, aiming: app.tactical.aiming };
    },
    /** 미니맵과 목표 화살표에 지금 나오는 것 (결정 66 검증용). 화살표 좌표는 CSS 픽셀 */
    guideInfo() {
      return {
        minimap: app.minimap.info(),
        /** 기지 방어전 구역 지도의 자리 (CSS 픽셀). 없으면 null */
        panel: app.compass.panel,
        /** 미니맵에 그리는 벽 조각 수 (실내 맵이 아니면 0) */
        walls: app.state ? (minimapTerrain(app.state)?.walls.length ?? 0) : 0,
        arrows: app.compass.placed.map((g) => ({ kind: g.marker.kind, size: g.size, count: g.count, x: g.x, y: g.y, angle: g.angle, distance: g.distance })),
      };
    },
    /** 오고 있는 수송기를 다음 틱에 착륙시킨다 (검증용, 12.1). 수송기가 없거나 이미 내렸으면 false */
    hurryDropship(): boolean {
      const s = app.state;
      const ship = s?.dropship;
      if (!s || !ship || ship.phase !== 'inbound') return false;
      ship.arriveTick = s.tick + 1;
      return true;
    },
    /**
     * 수송기 탈출을 끝까지 진행한다 (검증용): 수송기를 바로 착륙시키고 분대를 착륙 지점으로 옮긴 뒤,
     * finish 면 이륙해 작전이 끝날 때까지 빨리 감는다(최대 30초). 수송기가 없으면 false
     */
    toExtraction(finish = true): boolean {
      const s = app.state;
      const ex = s?.extraction;
      if (!s || !ex) return false;
      hooks.hurryDropship();
      hooks.moveSquad(ex.x, ex.y);
      if (finish) hooks.fastForwardAuto(30);
      return true;
    },
    /**
     * 진행 중인 작전의 목표를 달성해 수송기를 부른다 (탑승은 toExtraction). 완주·챕터 검사용.
     * 분대와 시민은 무적으로 하고 목표 대상의 HP 를 1 남겨, 마지막 한 발과 달성 판정은 실제 시뮬레이션이 한다.
     */
    completeObjective(): { ok: boolean; time: number; objective: ReturnType<typeof objectiveSummary> | null } {
      const s = app.state;
      if (!s) return { ok: false, time: 0, objective: null };
      const o = s.objective;
      /** 대상 곁으로 가서 실제 무기로 쓰러뜨린다. 다른 적은 치워 조준이 몰리게 한다 */
      const finishOff = (t: Enemy): void => {
        for (const e of s.enemies) if (e !== t && e.kind !== 'boss' && !(o.kind === 'destroy' && o.structures.includes(e))) e.alive = false;
        if (t.elite) {
          t.elite.shield = 0;
          t.elite.regenDelay = 1e9;
        }
        t.hp = Math.min(t.hp, (t.captureHp ?? 0) + 1);
        // 실내 맵에서는 벽에 가리지 않는 쪽에 선다
        const seen = (x: number, y: number): boolean => !s.walls || s.walls.grid.clear(x, y, t.x, t.y);
        if (Math.hypot(t.x - s.player.x, t.y - s.player.y) > 200 || !seen(s.player.x, s.player.y)) hooks.moveSquad(t.x + (seen(t.x - 120, t.y) ? -120 : 120), t.y);
      };
      hooks.tank();
      if (o.kind === 'rescue') {
        for (const c of o.civilians) c.hp = c.maxHp = 1e9;
        for (const c of o.civilians) {
          hooks.moveSquad(c.x, c.y);
          hooks.fastForwardAuto(1 / 60);
          // 일반 구조 작전은 곁에 머물러야 나온다 (freeTime)
          for (let i = 0; i < 100 && c.state === 'waiting' && s.phase !== 'ended'; i++) {
            hooks.moveSquad(c.x, c.y);
            hooks.fastForwardAuto(0.1);
          }
        }
      } else if (o.kind === 'escort') {
        // 막힌 곳을 치우고 도착 직전까지 옮긴다: 마지막 구간은 실제로 달린다
        o.vehicle.hp = o.vehicle.maxHp = 1e9;
        for (const b of o.blocks) b.done = true;
        o.vehicle.traveled = Math.max(o.vehicle.traveled, o.def.distance - 1);
        hooks.moveSquad(o.startX + o.dirX * o.def.distance, o.startY + o.dirY * o.def.distance);
      } else if (o.kind === 'defuse') {
        // 필요한 전원 장치와 본체를 차례로: 마지막 한 틱만 실제로 머문다
        for (const n of [...o.nodes.slice(0, o.def.required), o.core]) {
          n.ticks = n.need - 1;
          hooks.moveSquad(n.x, n.y);
          hooks.fastForwardAuto(1 / 60);
        }
      } else if (o.kind === 'raid') {
        for (const n of o.hatch ? [o.hatch, ...o.consoles] : o.consoles) {
          n.ticks = Math.max(n.ticks, n.need - 1);
          hooks.moveSquad(n.x, n.y);
          hooks.fastForwardAuto(1 / 60);
        }
      } else if (o.kind === 'recover') {
        for (const d of o.debris.slice(0, o.need)) {
          hooks.moveSquad(d.x, d.y);
          hooks.fastForwardAuto(1 / 60);
        }
      }
      // 회수 작전은 후송 지점이 처음부터 정해져 있으므로 extraction 만 보면 안 된다
      while (s.phase !== 'ended' && s.extraction?.cause !== 'abort' && !(objectiveAchieved(s) && s.extraction)) {
        hooks.tank();
        const boss = s.enemies.find((e) => e.alive && e.kind === 'boss');
        const structure = o.kind === 'destroy' ? o.structures.find((e) => e.alive) : undefined;
        if (o.kind === 'capture' && o.target?.suppressed) hooks.moveSquad(o.target.x + 20, o.target.y);
        const target = o.kind === 'raid' ? (o.leader?.alive ? o.leader : null) : o.kind === 'capture' ? (o.target?.suppressed ? null : o.target) : (structure ?? boss);
        if (target) finishOff(target);
        hooks.fastForwardAuto(target ? 0.1 : 0.5);
      }
      return { ok: s.extraction !== null && s.extraction.cause !== 'abort' && objectiveAchieved(s), time: s.time, objective: objectiveSummary(s) };
    },
    /** 캠페인 없이 작전 하나를 기본 분대로 바로 시작한다 (일반 작전 검사) */
    startMission(mission: MissionOffer, size = 4): void {
      app.startCampaignRun({ mission, squad: defaultSquad(size), threat: 1 });
    },
    objective() {
      return app.state ? objectiveSummary(app.state) : null;
    },
    /** 한 방향으로 seconds 만큼 계속 걷는다 (빨리 감기) */
    pushMove(x: number, y: number, seconds: number): void {
      const s = app.state;
      if (!s) return;
      for (let i = 0; i < seconds * 60 && s.phase === 'playing'; i++) {
        setMoveInput(s, x, y);
        step(s);
      }
      setMoveInput(s, 0, 0);
    },
    /** 화살표가 가리키는 길을 따라 (x, y)에서 near 안까지 걷는다 (빨리 감기). 순간 이동하지 않는다 */
    walkTo(x: number, y: number, near: number, limit: number): { arrived: boolean; time: number } {
      const s = app.state;
      if (!s) return { arrived: false, time: 0 };
      const from = s.time;
      let left = Infinity;
      while (s.phase === 'playing' && s.time - from < limit) {
        left = Math.hypot(x - s.player.x, y - s.player.y);
        if (left <= near) break;
        const at = routeAhead(s, x, y) ?? { x, y };
        const d = Math.hypot(at.x - s.player.x, at.y - s.player.y) || 1;
        setMoveInput(s, (at.x - s.player.x) / d, (at.y - s.player.y) / d);
        step(s);
      }
      setMoveInput(s, 0, 0);
      return { arrived: left <= near, time: s.time - from };
    },
    /** 분대 중심과 대원들을 (x, y) 대형 위치로 즉시 옮긴다 */
    moveSquad(x: number, y: number): void {
      const s = app.state;
      if (!s) return;
      const dx = x - s.player.x;
      const dy = y - s.player.y;
      s.player.x = x;
      s.player.y = y;
      for (const m of s.squad) {
        m.x += dx;
        m.y += dy;
      }
      // 일반 구조 작전: 따라오는 시민도 함께 옮긴다 (두고 가면 수송기에 타지 못한다)
      const o = s.objective;
      if (o.kind === 'rescue' && o.def.evac) {
        for (const c of o.civilians) {
          if (c.state !== 'following') continue;
          c.x += dx;
          c.y += dy;
        }
      }
    },
    /**
     * 지정 챕터로 작전 런을 바로 시작한다(브리핑 생략, 결과는 디브리핑).
     * id 는 챕터 id(예: 'ch2-crash-site') 또는 번호(2). 알 수 없으면 false.
     */
    startChapter(id: string | number, seed = 1): boolean {
      const chapter = typeof id === 'number' ? CHAPTERS.find((c) => c.number === id) : findChapter(id);
      if (!chapter) return false;
      app.startRun(seed, chapter, true);
      return true;
    },
    /** 시뮬레이션을 seconds 만큼 즉시 진행. 레벨업 선택이나 종료가 발생하면 멈춘다. */
    fastForward(seconds: number): number {
      const s = app.state;
      if (!s) return 0;
      const n = Math.round(seconds / s.balance.run.fixedDt);
      let i = 0;
      for (; i < n && s.phase === 'playing'; i++) step(s);
      return i * s.balance.run.fixedDt;
    },
    /** 레벨업이 뜨면 첫 선택지를 자동 선택하며 진행. 종료되면 멈춘다. */
    fastForwardAuto(seconds: number): number {
      const s = app.state;
      if (!s) return 0;
      const n = Math.round(seconds / s.balance.run.fixedDt);
      let i = 0;
      for (; i < n && s.phase !== 'ended'; i++) {
        if (s.phase === 'levelup' && !chooseTactic(s, 0)) chooseUpgrade(s, 0);
        step(s);
      }
      return i * s.balance.run.fixedDt;
    },
    /**
     * 고정 부하 성능 측정 fixture: 생성 중지, 적 n 마리를 화면 주변에 배치(죽지 않음), 무기·패시브 최대, 무적.
     * withBoss 이면 보스도 등장시킨다.
     */
    stressFixture(n: number, withBoss = true): void {
      const s = app.state;
      if (!s) return;
      s.balance = structuredClone(s.balance); // 공유 밸런스 데이터를 변경하지 않도록 복사
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      hooks.tank(1e12); // 체력 칸 규칙이면 칸을 늘리지 않고 맞지 않게만 한다
      s.weaponLevels = { projectile: 3, orbit: 3, pulse: 3 };
      s.passiveLevels = { speed: 3, maxHp: 3, might: 3 };
      const kinds: EnemyKind[] = ['chaser', 'runner', 'brute'];
      for (let i = 0; i < n; i++) {
        const a = s.rng.range(0, Math.PI * 2);
        const d = s.rng.range(60, 700);
        const e = createEnemy(s, kinds[i % 3], s.player.x + Math.cos(a) * d, s.player.y + Math.sin(a) * d);
        e.hp = e.maxHp = 1e12;
      }
      if (withBoss) {
        s.tick = Math.round(s.balance.run.bossTime / s.balance.run.fixedDt) - 1;
        step(s);
        if (s.boss) s.boss.hp = s.boss.maxHp = 1e12;
        s.tick = 60; // 제한 시간 종료를 피하기 위해 시간만 되돌림 (보스는 이미 등장)
      }
    },
    /** 자동 조절 단계(frameLoad.ts). 값을 주면 그 단계로 고정하고 그림 해상도를 다시 맞춘다 */
    loadLevel(fix?: 0 | 1 | 2): number {
      if (fix !== undefined) {
        setVisualSettings({ autoQuality: false });
        frameLoad.level = fix;
        window.dispatchEvent(new Event('resize'));
      }
      return frameLoad.level;
    },
    startMetrics(): void {
      app.metrics = { frame: [], sim: [], tick: [], render: [], droppedFrames: 0 };
    },
    stopMetrics() {
      const m = app.metrics;
      app.metrics = null;
      if (!m) return null;
      const pct = (arr: number[], p: number) => {
        if (arr.length === 0) return 0;
        const sorted = arr.slice().sort((a, b) => a - b);
        return +sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))].toFixed(2);
      };
      const sum = (arr: number[]) => ({ n: arr.length, p50: pct(arr, 50), p95: pct(arr, 95), p99: pct(arr, 99), max: pct(arr, 100) });
      const s = app.state;
      return {
        frame: sum(m.frame),
        simPerFrame: sum(m.sim),
        tick: sum(m.tick),
        render: sum(m.render),
        droppedFrames: m.droppedFrames,
        enemies: s?.enemies.length ?? 0,
        projectiles: s?.projectiles.length ?? 0,
        gems: s?.gems.length ?? 0,
      };
    },
    /** 스프라이트 준비 상태 (ready/failed, 사용 여부, 굽기 시간, 메모리 추정) */
    /** 분대 그래픽 미리보기를 현재 런의 플레이어 주위에 그린다 (on=false 면 끔). 작업 C 검증용 */
    async squadPreview(on = true): Promise<void> {
      const m = await import('../presentation/squadPreview');
      const p = app.state?.player;
      // 끄면 실제 분대 표시로 돌아간다 (작업 A 연결 후)
      app.squadPreview = on && p ? m.buildSquadPreview(p.x, p.y) : null;
    },
    /** 전리품 드롭·HUD "확보 전리품" 미리보기 (on=false 면 끔). 작업 C 검증용 */
    async lootPreview(on = true): Promise<void> {
      const m = await import('../presentation/squadPreview');
      const p = app.state?.player;
      const view = on && p ? m.buildLootPreview(p.x, p.y) : null;
      app.lootPreview = view; // 매 프레임 app 이 실제 전리품 대신 이 값을 넘긴다 (끄면 실제 표시)
    },
    /** 실제 새 캠페인을 어댑터(campaignAdapter)로 기지 화면에 띄운다. 저장하지 않음 (작업 C 검증용, window.__slCamp) */
    async baseCampaign(seed = 2026): Promise<void> {
      const m = await import('../presentation/base/preview');
      (window as unknown as { __slCamp: unknown }).__slCamp = m.openBaseCampaign(document.getElementById('ui')!, seed);
    },
    /** 귀환 결과 → 스킬 트리 흐름 미리보기 (결정 54, squad-meta 검증용, window.__slTree) */
    async skillTreeDebriefPreview(seed = 2026): Promise<void> {
      const m = await import('../presentation/skilltree/preview');
      (window as unknown as { __slTree: unknown }).__slTree = m.openSkillTreeDebriefPreview(document.getElementById('ui')!, seed);
    },
    /** 귀환 결과를 꾸민 상황으로 띄운다 (window.__slDebrief). 상황 이름은 presentation/base/debriefPreview.ts */
    async debriefPreview(id?: string, seed = 2026): Promise<void> {
      const m = await import('../presentation/base/debriefPreview');
      (window as unknown as { __slDebrief?: { screen: { hide(): void } } }).__slDebrief?.screen.hide();
      (window as unknown as { __slDebrief: unknown }).__slDebrief = m.openDebriefPreview(document.getElementById('ui')!, id as (typeof m.DEBRIEF_PREVIEWS)[number] | undefined, seed);
    },
    /** 캠페인 패배 화면을 꾸민 캠페인으로 띄운다 (작업 C 검증용, window.__slDefeat) */
    async defeatPreview(seed = 2026): Promise<void> {
      (window as unknown as { __slDefeat: unknown }).__slDefeat = (await import('../presentation/base/preview')).openDefeatPreview(document.getElementById('ui')!, seed);
    },
    /** 캠페인 엔딩 화면을 꾸민 캠페인으로 띄운다 (작업 C 검증용, window.__slEnding) */
    async endingPreview(seed = 2026): Promise<void> {
      (window as unknown as { __slEnding: unknown }).__slEnding = (await import('../presentation/base/preview')).openEndingPreview(document.getElementById('ui')!, seed);
    },
    /** 기지 화면을 목업 캠페인으로 띄운다 (작업 C 검증용, window.__slBase 에 핸들) */
    async baseMock(): Promise<void> {
      const m = await import('../presentation/base/preview');
      (window as unknown as { __slBase: unknown }).__slBase = m.openBaseMock(document.getElementById('ui')!);
    },
    /** 지휘소·타이틀 화면을 목업으로 띄운다 (window.__slCommand / __slTitle 에 핸들). 통합은 app.ts 담당 세션 */
    async commandMock(): Promise<void> {
      (window as unknown as { __slCommand: unknown }).__slCommand = (await import('../presentation/command/preview')).openCommandMock(document.getElementById('ui')!);
    },
    async titleMock(hasSave = true): Promise<void> {
      (window as unknown as { __slTitle: unknown }).__slTitle = (await import('../presentation/title/preview')).openTitleMock(document.getElementById('ui')!, hasSave);
    },
    /** 기지 단면도(건설) 화면을 실제 건설 규칙과 목업 자원으로 띄운다 (기지 건설 검증용, window.__slBaseBuild 에 핸들) */
    async baseBuildMock(): Promise<void> {
      const m = await import('../presentation/basebuild/preview');
      (window as unknown as { __slBaseBuild: unknown }).__slBaseBuild = m.openBaseBuildMock(document.getElementById('ui')!);
    },
    sprites() {
      return app.renderer.spriteInfo();
    },
    /** 스프라이트 사용 여부 전환 (false = 도형 폴백 경로, 성능 비교용) */
    setSprites(on: boolean): void {
      app.renderer.setSpritesEnabled(on);
    },
    /**
     * 스프라이트 다시 준비. fail 이면 자체 제작 스프라이트 굽기 실패를, brokenImages 면 외부 이미지 로딩 실패를
     * 강제해 폴백을 검증한다. 외부 이미지 처리가 끝나면 resolve.
     */
    rebuildSprites(fail = false, brokenImages = false): Promise<void> {
      return app.renderer.rebuildSprites({ fail, brokenImages });
    },
    /** 외부 이미지 로딩이 끝날 때까지 기다린다 */
    imagesSettled(): Promise<void> {
      return app.renderer.imagesSettled();
    },
    /** 런별 연출 상태 개수 (재도전 시 초기화 확인) */
    effects() {
      return app.renderer.effectCounts();
    },
    /** 실시간 봇 입력 계산용: 플레이어 기준 상대 좌표의 주변 정보 */
    sense() {
      const s = app.state;
      if (!s) return null;
      const p = s.player;
      return {
        phase: s.phase,
        mode: app.mode,
        enemies: s.enemies.filter((e) => e.kind !== 'boss').map((e) => [e.x - p.x, e.y - p.y, e.radius]),
        // 결정 26·27: 경험치 보석 대신 처치 전리품 위치 (봇이 주우러 간다, 필드 이름은 기존 스크립트 호환)
        gems: s.loot.drops.filter((d) => d.alive).map((d) => [d.x - p.x, d.y - p.y]),
        boss: s.boss && s.boss.alive ? { x: s.boss.x - p.x, y: s.boss.y - p.y, mode: s.boss.brain?.mode } : null,
        heap: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0,
      };
    },
    /** 다음 스토리 작전의 번호·실행 가능 여부·관문 상태 (읽기 전용, 완주 검사용). 캠페인을 다 끝냈거나 캠페인이 없으면 null */
    nextStory() {
      const c = app.flow.campaign;
      const n = c ? nextStoryMission(c) : null;
      return n ? { number: n.def.number, chapterId: n.def.chapterId, playable: n.playable, gate: n.gate } : null;
    },
    /** 연구 id 를 끝내려면 남은 연구를 선행 순서대로 (읽기 전용, 완주 검사용). prereqsAny 는 묶음마다 첫 후보를 고른다 */
    researchChain(id: string): string[] {
      const c = app.flow.campaign;
      const out: string[] = [];
      const visit = (r: string): void => {
        if (!c || c.research.done.includes(r) || out.includes(r)) return;
        const def = findResearch(r);
        if (!def) return;
        for (const p of def.prereqs) visit(p);
        for (const group of def.prereqsAny ?? []) if (!group.some((p) => c.research.done.includes(p))) visit(group[0]);
        out.push(r);
      };
      visit(id);
      return out;
    },
    /** 끝난 작전의 결과 보고 (MissionReport). 끝나지 않았으면 null */
    report() {
      const s = app.state;
      return s && s.outcome ? buildMissionReport(s) : null;
    },
    /** 분대 중심 옆에 전리품을 놓는다 (줍기 검증용) */
    dropLootNearSquad(key = 'sample', amount = 3) {
      const s = app.state;
      if (!s) return;
      s.loot.drops.push({ id: s.loot.nextId++, x: s.player.x + 6, y: s.player.y, key, amount, alive: true, tick: s.tick });
    },
    snapshot() {
      const s = app.state;
      if (!s) return { mode: app.mode };
      return {
        mode: app.mode,
        phase: s.phase,
        time: s.time,
        hp: s.player.hp,
        x: s.player.x,
        level: s.level,
        kills: s.kills,
        enemies: s.enemies.length,
        bossSpawned: s.bossSpawned,
        outcome: s.outcome,
        choices: s.levelUpChoices.slice(),
        chapter: s.chapter.id,
        objective: objectiveSummary(s),
        radio: s.radio.log.map((m) => m.text),
        extraction: s.extraction,
        dropship: s.dropship ? { phase: s.dropship.phase, cause: s.dropship.cause, boarded: s.dropship.boarded.length, left: s.dropship.leftBehind.length } : null,
        loot: { secured: { ...s.loot.secured }, field: s.loot.drops.filter((d) => d.alive).length },
        squad: s.squad.map((m) => ({ id: m.id, classId: m.classId, state: m.state, hp: m.hp, maxHp: m.maxHp, kills: m.kills, carrying: m.carrying })),
      };
    },
  };
  (window as unknown as { __sl: typeof hooks }).__sl = hooks;
}

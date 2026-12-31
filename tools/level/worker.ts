// 레벨 디자인 측정 작업자: 부모(scripts/level-sim.mjs)가 보낸 (조건, 시드) 하나를 끝까지 돌리고 측정값을 돌려준다.
import { BALANCE } from '../../src/content/balance';
import { CHAPTERS } from '../../src/content/chapters';
import { GENERAL_OPERATIONS } from '../../src/content/operations';
import type { MissionKind, RunLaunch } from '../../src/squad/contract';
import { distSq } from '../../src/core/math';
import { buildMissionReport } from '../../src/simulation/report';
import { queueCommand } from '../../src/simulation/commands';
import { step } from '../../src/simulation/simulation';
import { enemyTarget } from '../../src/simulation/enemies';
import { createRunState, type Enemy, type RunState } from '../../src/simulation/state';
import { levelBot, type BotStyleId } from './bot';
import { SUPPLY } from '../../src/content/fieldSupply';
import { SHIFT, TACTIC_MAX_RANK, type TacticId } from '../../src/content/survivorShift';
import { chooseTactic } from '../../src/simulation/shift';
import type { SurvivorShiftOptions } from '../../src/squad/contract';
import { fillAbilities, findStage, stageLaunch, type LaunchOptions } from './stages';

export interface Job extends LaunchOptions {
  key: string;
  stage: string;
  chapter: number | MissionKind;
  seed: number;
  bot: BotStyleId;
  /** 봇이 소형 장비를 쓰는가. 없으면 봇 성향대로 */
  items?: boolean;
  /** false 면 낮은 엄폐물 없이 잰다 (결정 62 전후 비교) */
  cover?: boolean;
  /** 직접 장전 (결정 73): smart = 가까이 적이 없을 때만, spam = 1초마다. 없으면 자동 장전만 */
  reload?: 'smart' | 'spam';
  /** 뱀서 전환 (결정 79). 없으면 평소 규칙 */
  shift?: SurvivorShiftOptions;
  /** 캠페인 측정(tools/economy.sim.ts LAUNCHES)이 남긴 실제 출격 데이터. 있으면 단계의 분대·위협도 가정 대신 그대로 쓴다 (결정 92) */
  launch?: RunLaunch;
  /** 전술 고르기: mix(기본) = 후보에서 시드로, none = 고르지 않음, 전술 ID = 그 전술만 (전술 하나의 세기 비교용) */
  tactic?: 'mix' | 'none' | TacticId;
}

/** 전술 고르기 창이 열렸으면 정책대로 고르고 이어 간다 */
function pickTactic(s: RunState, job: Job): void {
  const shift = s.shift;
  if (!shift || s.phase !== 'levelup') return;
  const policy = job.tactic ?? 'mix';
  if (policy === 'mix') {
    chooseTactic(s, ((job.seed * 2654435761 + shift.picks.length * 97) >>> 0) % shift.choices.length);
    return;
  }
  if (policy !== 'none' && shift.tactics[policy] < TACTIC_MAX_RANK) {
    shift.choices = [policy];
    chooseTactic(s, 0);
    return;
  }
  shift.pendingPicks = 0;
  shift.choices = [];
  s.phase = 'playing';
}

/** 시간 구간 길이(초)와 "가까운 적" 반경 */
const BUCKET = 10;
const NEAR = 250;
/** 논리 화면(가운데가 분대장)의 절반 크기 — 화면 안에 보이는 적을 센다 */
const VIEW_X = BALANCE.world.viewWidth / 2;
const VIEW_Y = BALANCE.world.viewHeight / 2;
/** 이 거리 안에 적이 없으면 한숨 돌리는 순간으로 보고 직접 장전한다 */
const LULL = 380;
const MAX_SEC = 900;

type Json = Record<string, unknown>;

/** 보스 구간 측정 (결정 98): 보스나 포획 대상이 나온 뒤부터 쓰러뜨리거나 확보할 때까지. 시각은 초, 없으면 -1 */
interface BossWatch {
  spawn: number;
  /** 보호막이 처음 벗겨진 시각과 벗겨진 횟수 */
  shieldAt: number;
  breaks: number;
  suppressedAt: number;
  doneAt: number;
  /** 구간의 길이(초), 그중 겨누는 대원이 있던 시간, 400 안에 있던 시간 */
  sec: number;
  aimed: number;
  close: number;
  /** 가까운 적(250 안) 수의 합 (sec 로 나누면 평균), 받은 피해, 쓰러짐 */
  near: number;
  dmg: number;
  downs: number;
  /** 겨눈 대원·초, 활동 대원·초 */
  aimMen: number;
  men: number;
}

/** 실험용 덮어쓰기: { balance: {...}, chapters: { "1": {...} } } 를 깊게 합친다 (배열은 통째로 교체) */
function deepPatch(target: Json, patch: Json): void {
  for (const [k, v] of Object.entries(patch)) {
    const t = target[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && t && typeof t === 'object') deepPatch(t as Json, v as Json);
    else target[k] = v;
  }
}

function runJob(job: Job) {
  const s = createRunState(job.seed, structuredClone(BALANCE), { ...(job.launch ? fillAbilities(job.launch, job.seed) : stageLaunch(findStage(job.stage), job.chapter, job.seed, job)), ...(job.shift ? { survivorShift: job.shift } : {}) });
  if (job.cover === false) s.cover = null;
  const buckets: { alive: number; near: number; view: number; kills: number; dmg: number; ticks: number }[] = [];
  const firstHit = new Map<Enemy, number>();
  const ttk: Record<string, [number, number]> = {};
  let hits = 0;
  /** 무리장 등장·처치 수 */
  const packs = [0, 0];
  /** 구조 작전: 잃은 시민 수(감염 포함)와 감염된 시각들 */
  let civiliansLost = 0;
  const infectedAt: number[] = [];
  const wall: WallWatch = { n: [0, 0, 0, 0], last: new Map() };
  let firstDown = -1;
  let firstHalf = -1;
  /** 분대 고유 스킬과 지휘 명령이 나간 시각(초) (18 문서) */
  const skillAt: number[] = [];
  /** 보급(장전 없는 사격) 동안의 모든 처치 */
  let supplyKills = 0;
  const orderAt: number[] = [];
  let handovers = 0;
  const downAt = s.squad.map(() => -1);
  let objectiveAt = -1;
  /** 멀쩡히 서 있었지만 수송기를 놓쳐 전사로 처리된 대원 수 (맞아서 죽은 것과 구분한다) */
  let missed = 0;
  /** 탈출 구간 (결정 99): 수송기 호출~착륙, 착륙~이륙에 받은 피해와 쓰러짐 수, 착륙·이륙 시각 */
  const exit = { flyDmg: 0, landDmg: 0, flyDowns: 0, landDowns: 0, landAt: -1, leaveAt: -1, coverKills: 0 };
  let peakNear = 0;
  const fullHp = s.squad.reduce((a, m) => a + m.maxHp, 0);
  const bw: BossWatch = { spawn: -1, shieldAt: -1, breaks: 0, suppressedAt: -1, doneAt: -1, sec: 0, aimed: 0, close: 0, near: 0, dmg: 0, downs: 0, aimMen: 0, men: 0 };
  while (s.phase !== 'ended' && s.time < MAX_SEC) {
    pickTactic(s, job);
    const kills = s.kills;
    const dmg = s.stats.damageTaken;
    const downsBefore = s.squad.reduce((a, m) => a + m.downedCount, 0);
    const exitPhase = s.dropship?.phase;
    levelBot(s, job.bot, job.items);
    const standing = s.squad.map((m) => (m.state === 'active' ? m.downedCount : -1));
    if (job.reload && s.tick % 60 === 0 && (job.reload === 'spam' || !s.enemies.some((e) => e.alive && distSq(e.x, e.y, s.player.x, s.player.y) <= LULL * LULL))) queueCommand(s, { type: 'reload' });
    step(s);
    for (const ev of s.events) {
      if (ev.type === 'enemyHit') hits++;
      else if (ev.type === 'squadSkill') skillAt.push(Math.round(s.time));
      else if (ev.type === 'commandOrder') orderAt.push(Math.round(s.time));
      else if (ev.type === 'commandHandover') handovers++;
      else if (ev.type === 'packSpawned') packs[0]++;
      else if (ev.type === 'packBroken') packs[1]++;
      else if (ev.type === 'civilianLost') civiliansLost++;
      else if (ev.type === 'civilianInfected') infectedAt.push(s.time);
      else if (ev.type === 'soldierDowned' && firstDown < 0) firstDown = s.time;
      else if (ev.type === 'dropshipInbound' && ev.cause === 'objective') objectiveAt = s.time;
      else if (ev.type === 'shieldBroken' && s.objective.kind === 'capture') {
        bw.breaks++;
        if (bw.shieldAt < 0) bw.shieldAt = s.time;
      } else if (ev.type === 'eliteSuppressed') bw.suppressedAt = s.time;
      if (ev.type === 'soldierDowned' && bw.spawn >= 0 && bw.doneAt < 0) bw.downs++;
    }
    if (exitPhase === 'inbound' || exitPhase === 'landed') {
      const landed = exitPhase === 'landed';
      exit[landed ? 'landDmg' : 'flyDmg'] += s.stats.damageTaken - dmg;
      exit[landed ? 'landDowns' : 'flyDowns'] += s.squad.reduce((a, m) => a + m.downedCount, 0) - downsBefore;
    }
    if (exit.landAt < 0 && s.dropship?.phase === 'landed') exit.landAt = s.time;
    if (exit.leaveAt < 0 && s.dropship?.phase === 'departing') exit.leaveAt = s.time;
    exit.coverKills = (s.dropship as { cover?: { kills: number } } | null)?.cover?.kills ?? 0;
    s.events.length = 0;
    if (s.walls && s.tick % 60 === 0) watchWalls(s, wall);
    s.squad.forEach((m, i) => {
      if (downAt[i] < 0 && m.downedCount > 0) downAt[i] = s.time;
      if (standing[i] === m.downedCount && m.state === 'dead') missed++;
    });
    const b = (buckets[Math.floor(s.time / BUCKET)] ??= { alive: 0, near: 0, view: 0, kills: 0, dmg: 0, ticks: 0 });
    let near = 0;
    let view = 0;
    let alive = 0;
    for (const e of s.enemies) {
      if (!e.alive) continue;
      alive++;
      if (distSq(e.x, e.y, s.player.x, s.player.y) <= NEAR * NEAR) near++;
      if (Math.abs(e.x - s.player.x) <= VIEW_X && Math.abs(e.y - s.player.y) <= VIEW_Y) view++;
      if (!firstHit.has(e) && (e.hp < e.maxHp || (e.elite && e.elite.shield < e.elite.shieldMax))) firstHit.set(e, s.time);
    }
    b.alive += alive;
    b.near += near;
    b.view += view;
    b.kills += s.kills - kills;
    if ((s.squadSkill?.supplyLeft ?? 0) > 0) supplyKills += s.kills - kills;
    b.dmg += s.stats.damageTaken - dmg;
    b.ticks++;
    peakNear = Math.max(peakNear, near);
    watchBoss(s, bw, near, s.stats.damageTaken - dmg);
    // 맞은 적의 처치까지 걸린 시간. 한 번에 죽은 적은 firstHit 에 없으므로 부모가 0초로 채운다
    for (const [e, t] of firstHit) {
      if (e.alive) continue;
      const id = (e.variant === 'elite' ? 'elite:' : '') + (e.kind === 'boss' ? 'boss' : e.commander ? 'commander' : e.ranged ? e.ranged.kind : e.kind);
      const r = (ttk[id] ??= [0, 0]);
      r[0] += s.time - t;
      r[1]++;
      firstHit.delete(e);
    }
    if (firstHalf < 0 && s.squad.reduce((a, m) => a + (m.state === 'active' || m.state === 'extracted' ? m.hp : 0), 0) < fullHp * 0.5) firstHalf = s.time;
  }
  return {
    key: job.key,
    seed: job.seed,
    win: s.outcome?.result === 'victory',
    reason: s.outcome?.reason ?? 'unfinished',
    time: s.time,
    objectiveAt,
    ...(bw.spawn >= 0 ? { boss: bw } : {}),
    kills: s.kills,
    killsBy: { ...s.killLog.killsByEnemy },
    hits,
    dmg: s.stats.damageTaken,
    fullHp,
    peak: s.stats.peakEnemies,
    peakNear,
    coverBlocked: s.stats.coverBlocked,
    skipped: s.stats.spawnSkipped,
    packs,
    civiliansLost,
    infectedAt,
    ...(s.shift ? { level: s.shift.level, picks: s.shift.picks.map((p) => [Math.round((p.tick * s.balance.run.fixedDt)), p.id]), combos: s.shift.combos, crates: s.shift.supply.opened, supplies: s.shift.supply.picked } : {}),
    ...(s.squadSkill ? { skillAt, supportKills: s.squadSkill.kills, supplyKills } : {}),
    ...(s.command ? { orderAt, handovers } : {}),
    downs: s.squad.reduce((a, m) => a + m.downedCount, 0),
    ...(s.psi ? { psiUses: s.squad.filter((m) => m.psi).map((m) => m.psi!.uses) } : {}),
    dead: s.squad.filter((m) => m.state === 'dead').length,
    missed,
    exit,
    size: s.squad.length,
    wounded: s.outcome ? buildMissionReport(s).soldiers.filter((r) => r.outcome === 'wounded').length : 0,
    /** 캠페인 인원 측정(tools/economy.sim.ts BATTLE)의 입력: 작전 결과와 대원마다 [결과, 쓰러진 횟수, 가장 적게 남은 칸(칸 규칙이 꺼졌으면 없음), 받은 피해] */
    outcome: s.outcome ? buildMissionReport(s).outcome : 'failed',
    fates: s.outcome ? buildMissionReport(s).soldiers.map((r, i) => [r.outcome, r.downedCount, s.squad[i].cells?.low ?? null, Math.round(r.damageTaken)]) : s.squad.map(() => ['kia', 0, null, 0]),
    /** 살아 돌아온 대원 가운데 조금이라도 다친 수 */
    scratched: s.squad.filter((m) => m.state !== 'dead' && m.hp < m.maxHp).length,
    firstDown,
    firstHalf,
    buckets: buckets.map((b) => [b.alive / b.ticks, b.near / b.ticks, b.kills, b.dmg, b.view / b.ticks]),
    ttk,
    ...(job.mixAbilities ? { abilities: [...new Set(s.squad.flatMap((m) => m.abilities))] } : {}),
    // 실내 맵 (11 문서 7절): [본 적 수, 끼인 수, 본 대원 수, 떨어진 수] (1초마다)
    ...(s.walls ? { wall: wall.n } : {}),
    /** 작전에서 실제로 가져온 자원 (성공 = 현장 전부, 철수 = 확보분) */
    materials: s.outcome ? buildMissionReport(s).materialsGained : {},
    // 일반 구조 작전 (결정 50): 수송기에 탄 시민 / 잃은 시민
    ...(s.objective.kind === 'rescue' && s.objective.def.evac ? { boarded: s.objective.boarded.length, civDead: s.objective.civilians.filter((c) => c.state === 'dead').length, civHurt: s.objective.civilians.filter((c) => c.state !== 'dead' && c.hp < c.maxHp).length } : {}),
    // 전장의 일반인 (결정 85): 빠져나간 사람 / 쓰러진 사람
    ...(s.bystanders ? { bystanders: [s.bystanders.escaped, s.bystanders.lost] } : {}),
    contrib: s.squad.map((m, i) => [m.mech ? `기갑(${m.classId})` : m.classId, m.damageDealt, m.kills, m.damageTaken, m.downedCount, downAt[i]]),
  };
}

function watchBoss(s: RunState, w: BossWatch, near: number, dmg: number): void {
  if (w.doneAt >= 0) return;
  const o = s.objective;
  const t = o.kind === 'capture' ? o.target : s.boss;
  if (!t) return;
  if (w.spawn < 0) w.spawn = s.time;
  if (o.kind === 'capture' ? o.captured : s.bossDefeated) {
    w.doneAt = s.time;
    return;
  }
  const dt = s.balance.run.fixedDt;
  const men = s.squad.filter((m) => m.state === 'active');
  const aim = men.filter((m) => m.targetId === t.id).length;
  w.sec += dt;
  w.near += near * dt;
  w.dmg += dmg;
  w.men += men.length * dt;
  w.aimMen += aim * dt;
  if (aim > 0) w.aimed += dt;
  if (distSq(t.x, t.y, s.player.x, s.player.y) <= 400 * 400) w.close += dt;
}

/** 실내 맵 끼임 측정: 3초 동안 한 칸도 못 나아간 적(표적 곁·조준 중 제외), 분대 중심에서 길로 400 넘게 떨어진 대원 */
interface WallWatch {
  n: [number, number, number, number];
  last: Map<Enemy, { x: number; y: number; at: number }>;
}
function watchWalls(s: RunState, w: WallWatch): void {
  const field = s.walls!.squadField;
  for (const e of s.enemies) {
    if (!e.alive || e.kind === 'boss' || e.fixed || e.suppressed) continue;
    const p = w.last.get(e);
    if (!p || distSq(p.x, p.y, e.x, e.y) > 40 * 40) {
      w.last.set(e, { x: e.x, y: e.y, at: s.tick });
      w.n[0]++;
      continue;
    }
    const t = enemyTarget(s, e);
    const reach = e.ranged ? s.balance.ranged[e.ranged.kind].holdDistance + 20 : 110; // 표적 곁에 몰려 선 적은 끼인 것이 아니다
    w.n[0]++;
    if (s.tick - p.at >= 180 && (distSq(e.x, e.y, t.x, t.y) > reach * reach || !s.walls!.grid.clear(e.x, e.y, t.x, t.y))) w.n[1]++;
  }
  for (const m of s.squad) {
    if (m.state !== 'active') continue;
    w.n[2]++;
    if (field.lengthFrom(m.x, m.y) > 400) w.n[3]++;
  }
}

export type RunResult = ReturnType<typeof runJob>;

if (process.env.LEVEL_PATCH) {
  const patch = JSON.parse(process.env.LEVEL_PATCH) as { balance?: Json; chapters?: Record<string, Json>; shift?: Json; supply?: Json };
  if (patch.shift) deepPatch(SHIFT as unknown as Json, patch.shift); // 뱀서 전환 수치 (content/survivorShift.ts)
  if (patch.supply) deepPatch(SUPPLY as unknown as Json, patch.supply); // 맵에서 줍는 물건 (content/fieldSupply.ts)
  if (patch.balance) deepPatch(BALANCE as unknown as Json, patch.balance);
  for (const [n, p] of Object.entries(patch.chapters ?? {})) deepPatch((GENERAL_OPERATIONS[n as MissionKind] ?? CHAPTERS.find((c) => String(c.number) === n)) as unknown as Json, p);
}
process.on('message', (job: Job) => process.send!(runJob(job)));
process.send!('ready');

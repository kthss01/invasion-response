// 테스트 모드 도중 시작 (결정 75): 작전을 처음부터가 아니라 중간 상황(경과 시간, 분대 HP·탄약, 쓰러진 대원,
// 이미 나와 있는 적, 보스 남은 HP, 수송기 호출)에서 시작한다.
// 런을 만든 직후 첫 틱 전에 한 번 적용한다. 테스트 모드 런(state.sandbox)에서만 동작하고 그 밖에서는 아무것도 하지 않는다.
// 배치는 난수 없이 각도를 나누고, 적 생성은 기존 생성 함수를 부른다. 같은 설정·같은 시드 → 같은 상황.
import { SUPPLY_KINDS } from '../content/fieldSupply';
import { TACTIC_IDS, TACTIC_MAX_RANK, TACTIC_SLOTS, type TacticId } from '../content/survivorShift';
import { packStartTime, giveCrowdRoles, onCrowdSpawned } from '../simulation/crowdRoles';
import { spawnChapterBoss, spawnLinkerPair } from '../simulation/chapterThreats';
import { countNormalAlive, createSpawn, makeElite } from '../simulation/enemies';
import { exposeSoldier } from '../simulation/healthCells';
import { damageSoldier } from '../simulation/squad';
import { queueCommand } from '../simulation/commands';
import { callAirdrop, placeSupply, supplySpot } from '../simulation/fieldSupply';
import { startShiftAt } from '../simulation/shift';
import { ticksPerSecond, type RunState } from '../simulation/state';
import { clearSpot, pickSpawn } from '../simulation/walls';
import { isSandboxRun, spawnBoss, spawnCommander } from './tools';

/** 미리 놓을 수 있는 적 */
export type SceneEnemyKind = 'chaser' | 'runner' | 'brute' | 'spitter' | 'packLeader' | 'linker' | 'commander';

export const SCENE_ENEMY_KINDS: readonly SceneEnemyKind[] = ['chaser', 'runner', 'brute', 'spitter', 'packLeader', 'linker', 'commander'];

export const SCENE_ENEMY_NAMES: Record<SceneEnemyKind, string> = {
  chaser: '척후체',
  runner: '추진 척후체',
  brute: '갑주 돌격체',
  spitter: '사수',
  packLeader: '무리장 (무리원과 함께)',
  linker: '연결체 한 쌍',
  commander: '지휘 개체',
};

/** 분대에서 떨어진 거리 */
export type SceneDistance = 'near' | 'mid' | 'far';
export const SCENE_DISTANCES: readonly SceneDistance[] = ['near', 'mid', 'far'];
export const SCENE_DISTANCE_NAMES: Record<SceneDistance, string> = { near: '바로 곁 (포위)', mid: '화면 가장자리', far: '화면 밖' };
const DIST_PX: Record<SceneDistance, number> = { near: 190, mid: 330, far: 560 };

export interface SceneEnemy {
  kind: SceneEnemyKind;
  /** 마리 수 (연결체는 쌍 수, 무리장은 무리 수) */
  count: number;
  elite: boolean;
  dist: SceneDistance;
}

export interface SandboxScene {
  /** 경과 시간(초)부터 시작. 생성 표·위협 상승·보스 시각이 이 시간을 기준으로 이어진다 */
  startSec: number;
  /** 활동 중인 대원 HP (%) */
  hp: number;
  /** 탄창에 남은 탄 (%) */
  ammo: number;
  /** 쓰러진 채 시작하는 대원 수 (분대장은 빼고 뒤에서부터) */
  downed: number;
  /** 구조 작전: 이미 따라오고 있는 시민 수 */
  escorting: number;
  /** 미리 나와 있는 적 묶음 */
  enemies: SceneEnemy[];
  /** 보스를 꺼내 두고 남은 HP (%). 0 이면 보스 없음 */
  bossHp: number;
  /** 수송기를 불러 둔 채 시작 (오는 중) */
  extraction: boolean;
  /** 뱀서 전환: 이 분대 레벨과 전술(하나 적을 때마다 한 단계)을 갖춘 채로 시작 (결정 100). 1 이면 처음부터 */
  squadLevel: number;
  tactics: TacticId[];
  /** 뱀서 전환: 맵에서 줍는 물건 네 가지와 군용 물건, 보급 상자를 가까이에 놓고 시작 (19 문서 5.2절) */
  supplies: boolean;
  /** 적을 모두 처치하면 끝 (생성 표를 멈추고, 미리 놓은 적만 상대한다) */
  clearToWin: boolean;
}

export const SCENE_START_MAX = 900;
export const SCENE_GROUPS_MAX = 6;
export const SCENE_COUNT_MAX = 60;

export function defaultScene(): SandboxScene {
  return { startSec: 0, hp: 100, ammo: 100, downed: 0, escorting: 0, enemies: [], bossHp: 0, extraction: false, squadLevel: 1, tactics: [], supplies: false, clearToWin: false };
}

/** 아무것도 바꾸지 않는 설정인가 (기본값이면 런을 처음부터 그대로 시작한다) */
export function isNeutralScene(s: SandboxScene): boolean {
  return s.startSec === 0 && s.hp === 100 && s.ammo === 100 && s.downed === 0 && s.escorting === 0 && s.enemies.length === 0 && s.bossHp === 0 && !s.extraction && s.squadLevel === 1 && s.tactics.length === 0 && !s.supplies && !s.clearToWin;
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function intIn(x: unknown, min: number, max: number, fallback: number): number {
  const n = typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeScene(x: unknown): SandboxScene {
  const d = defaultScene();
  const o = isObj(x) ? x : {};
  const enemies = (Array.isArray(o.enemies) ? o.enemies : [])
    .filter(isObj)
    .filter((g) => SCENE_ENEMY_KINDS.includes(g.kind as SceneEnemyKind))
    .slice(0, SCENE_GROUPS_MAX)
    .map((g) => ({
      kind: g.kind as SceneEnemyKind,
      count: intIn(g.count, 1, SCENE_COUNT_MAX, 1),
      elite: g.elite === true,
      dist: SCENE_DISTANCES.includes(g.dist as SceneDistance) ? (g.dist as SceneDistance) : 'mid',
    }));
  const bossHp = intIn(o.bossHp, 0, 100, d.bossHp);
  return {
    startSec: intIn(o.startSec, 0, SCENE_START_MAX, d.startSec),
    hp: intIn(o.hp, 5, 100, d.hp),
    ammo: intIn(o.ammo, 0, 100, d.ammo),
    downed: intIn(o.downed, 0, 3, d.downed),
    escorting: intIn(o.escorting, 0, 5, d.escorting),
    enemies,
    bossHp: bossHp > 0 ? Math.max(5, bossHp) : 0,
    extraction: o.extraction === true,
    squadLevel: intIn(o.squadLevel, 1, 40, d.squadLevel),
    tactics: (Array.isArray(o.tactics) ? o.tactics : []).filter((t): t is TacticId => TACTIC_IDS.includes(t as TacticId)).slice(0, TACTIC_SLOTS * TACTIC_MAX_RANK * 2), // 지원 화기 6칸 + 강화 6칸
    supplies: o.supplies === true,
    clearToWin: o.clearToWin === true,
  };
}

/**
 * 묶음 g 의 i 번째 자리: 묶음마다 각도를 비켜 둔다 (난수 없음).
 * 실내 맵(결정 70)이면 벽 속에 놓지 않는다: 가까운 자리는 벽 밖 빈자리로 옮기고, 화면 밖은 실내 생성 지점을 쓴다
 */
function placeAt(state: RunState, gi: number, i: number, n: number, dist: SceneDistance): { x: number; y: number } {
  if (state.walls && dist === 'far') return pickSpawn(state, state.walls);
  const a = (Math.PI * 2 * (i + 0.5)) / n + gi * 0.9;
  const d = DIST_PX[dist] + (i % 3) * 14;
  return clearSpot(state, state.player.x + Math.cos(a) * d, state.player.y + Math.sin(a) * d, 16);
}

/** 무리장 하나: 실제 생성 규칙(onCrowdSpawned)으로 무리장과 무리원을 세운다. 이 작전에서 무리장이 꺼져 있으면 0 */
function spawnPack(state: RunState, x: number, y: number): number {
  const from = packStartTime(state);
  if (from === null) return 0;
  const e = createSpawn(state, 'chaser', x, y);
  const crowd = (state.crowd ??= { chaserSpawns: 0 });
  const cfg = state.balance.crowdRoles.packs;
  // 다음 척후체가 무리장이 되도록 계수를 맞추고, 시각 조건만 잠깐 채운다 (규칙 함수는 그대로)
  crowd.chaserSpawns = Math.ceil((crowd.chaserSpawns + 1) / cfg.every) * cfg.every - 1;
  const time = state.time;
  state.time = Math.max(time, from);
  const members = onCrowdSpawned(state, e, Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state)));
  state.time = time;
  state.spawnBudget += members; // 배치한 적은 생성 예산에서 빼지 않는다
  return members > 0 ? 1 : 0;
}

function spawnGroup(state: RunState, g: SceneEnemy, gi: number): number {
  let n = 0;
  for (let i = 0; i < g.count; i++) {
    const p = placeAt(state, gi, i, g.count, g.dist);
    if (g.kind === 'commander') {
      spawnCommander(state, p.x, p.y);
      n++;
    } else if (g.kind === 'linker') {
      if (spawnLinkerPair(state, p.x, p.y)) n++;
    } else if (g.kind === 'packLeader') {
      n += spawnPack(state, p.x, p.y);
    } else {
      const e = createSpawn(state, g.kind, p.x, p.y);
      giveCrowdRoles(e);
      if (g.elite) makeElite(state, e);
      n++;
    }
  }
  return n;
}

/** 보스: 작전에 챕터 보스가 있으면 그 보스, 없으면 돌진형. 남은 HP 비율을 맞춘다 */
function placeBoss(state: RunState, hpPct: number): boolean {
  if (state.boss?.alive) return false;
  const p = state.player;
  const { x, y } = clearSpot(state, p.x + 300, p.y - 120, 40);
  const profile = state.chapter.boss.enabled ? state.chapter.boss.profile : undefined;
  const boss = profile ? spawnChapterBoss(state, profile, x, y) : spawnBoss(state, x, y);
  if (!boss) return false;
  boss.hp = Math.max(1, Math.round((boss.maxHp * hpPct) / 100));
  return true;
}

/** "모두 처치하면 끝" 판정에 세는 적: 살아 있는 적 (구조물·응답회 제외) */
export function sceneEnemiesLeft(state: RunState): number {
  let n = 0;
  for (const e of state.enemies) if (e.alive && !e.fixed && !e.rival) n++;
  return n;
}

/** 물건 네 가지는 걸어갈 만한 거리에, 군용 물건과 보급 상자는 그보다 조금 멀리 놓는다. 뱀서 전환이 아니면 아무것도 하지 않는다 */
function laySupplies(state: RunState): void {
  const run = state.shift?.supply;
  if (!run) return;
  for (const kind of SUPPLY_KINDS) {
    const at = supplySpot(state, 150, 260);
    if (at) placeSupply(state, kind, at.x, at.y);
  }
  for (const look of [0, 1] as const) {
    const at = supplySpot(state, 260, 340);
    if (at) run.props.push({ id: run.nextId++, ...at, look, tick: state.tick });
  }
  callAirdrop(state, 220, 320);
}

/** 적용 결과 (검사·화면 안내용) */
export interface SceneApplied {
  enemies: number;
  boss: boolean;
  downed: number;
}

/**
 * 도중 시작 상황을 런에 적용한다. 런을 만든 직후(첫 틱 전) 한 번 부른다.
 * 테스트 모드 런이 아니면 아무것도 하지 않는다. 상황을 만들며 받은 피해는 결과 통계에 넣지 않는다.
 */
export function applyScene(state: RunState, scene: SandboxScene): SceneApplied {
  const out: SceneApplied = { enemies: 0, boss: false, downed: 0 };
  if (!isSandboxRun(state) || isNeutralScene(scene)) return out;
  if (scene.startSec > 0) {
    state.tick = Math.round(scene.startSec * ticksPerSecond(state.balance));
    state.time = state.tick / ticksPerSecond(state.balance);
  }
  startShiftAt(state, scene.squadLevel, scene.tactics); // 뱀서 전환을 켠 런만
  if (scene.supplies) laySupplies(state);
  // 분대: HP·탄약
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    s.hp = Math.max(1, Math.round((s.maxHp * scene.hp) / 100));
    s.ammo = Math.floor((s.magazine * scene.ammo) / 100);
  }
  // 쓰러진 대원: 실제 피해 규칙으로 쓰러뜨린다 (출혈 시간·사기 진작 그대로). 무적은 잠깐 끈다
  const inv = state.sandbox.invincible;
  const taken = { run: state.stats.damageTaken, each: state.squad.map((s) => s.damageTaken) };
  state.sandbox.invincible = false;
  // 구조 작전: 앞의 몇 명은 이미 찾아서 데려오는 중이다
  if (state.objective.kind === 'rescue') {
    state.objective.civilians.slice(0, scene.escorting).forEach((c, i) => {
      c.state = 'following';
      c.slot = i + 1;
      c.x = state.player.x - 42 - i * 20;
      c.y = state.player.y;
    });
  }
  const want = Math.min(scene.downed, Math.max(0, state.squad.length - 1));
  for (let k = 0; k < want; k++) {
    const s = state.squad[state.squad.length - 1 - k];
    for (let tries = 0; tries < 4 && s.state === 'active'; tries++) {
      s.invuln = 0;
      exposeSoldier(s); // 체력 칸 규칙이면 1칸만 남긴다
      damageSoldier(state, s, s.maxHp * 100 + 1000);
    }
    if (s.state === 'downed') out.downed++;
    s.invuln = 0;
  }
  state.sandbox.invincible = inv;
  state.stats.damageTaken = taken.run;
  state.squad.forEach((s, i) => (s.damageTaken = taken.each[i]));
  // 적
  scene.enemies.forEach((g, gi) => (out.enemies += spawnGroup(state, g, gi)));
  if (scene.bossHp > 0) out.boss = placeBoss(state, scene.bossHp);
  if (scene.extraction && !state.dropship) queueCommand(state, { type: 'requestExtraction' });
  if (scene.clearToWin) state.sandbox.spawnPaused = true;
  // 상황을 만들며 생긴 피격 알림은 버린다 (첫 화면에 피격 번쩍임이 남지 않게)
  state.events = state.events.filter((e) => e.type !== 'soldierHurt' && e.type !== 'playerHurt');
  return out;
}

// ─── 공중전 ───

/** 공중전 도중 시작: 모선 남은 HP 와 편대 기체 내구 */
export interface SandboxAirScene {
  /** 모선 남은 HP (%) — 출격 입력의 접촉 bossHpFrac */
  bossHp: number;
  /** 기체 내구 (%) */
  hull: number;
}

export function defaultAirScene(): SandboxAirScene {
  return { bossHp: 100, hull: 100 };
}

export function normalizeAirScene(x: unknown): SandboxAirScene {
  const o = isObj(x) ? x : {};
  return { bossHp: intIn(o.bossHp, 5, 100, 100), hull: intIn(o.hull, 10, 100, 100) };
}

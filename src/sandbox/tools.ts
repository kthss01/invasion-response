// 테스트 모드 런 보조 기능 (결정 40): 적 즉시 생성·즉시 탈출 요청·수송기 즉시 착륙.
// 모두 state.sandbox 가 있는 런(테스트 모드 런)에서만 동작하고, 그 밖의 런에서는 아무것도 하지 않는다.
// 시뮬레이션 규칙은 바꾸지 않고 기존 생성 함수·명령 큐를 그대로 부른다. 앱이 틱 사이에 부른다.
import { createController } from '../simulation/controllers';
import { giveCrowdRoles } from '../simulation/crowdRoles';
import { createGlider } from '../simulation/gliders';
import { createTrooper } from '../simulation/troopers';
import { createBreaker } from '../simulation/breakers';
import { createEnemy, createSpawn, makeElite } from '../simulation/enemies';
import { queueCommand } from '../simulation/commands';
import type { Enemy, RunState, SandboxRunOptions } from '../simulation/state';
import type { SpawnKind } from '../content/balance';
import { clearSpot } from '../simulation/walls';

/** 즉시 생성할 수 있는 적 종류 */
export type SandboxSpawnKind = SpawnKind | 'commander' | 'boss' | 'glider' | 'controller' | 'trooper' | 'breaker';

export const SANDBOX_SPAWN_KINDS: readonly SandboxSpawnKind[] = ['chaser', 'runner', 'brute', 'spitter', 'glider', 'controller', 'trooper', 'breaker', 'commander', 'boss'];

/** 테스트 모드 런인가 */
export function isSandboxRun(state: RunState | null | undefined): state is RunState & { sandbox: SandboxRunOptions } {
  return !!state && !!state.sandbox && !state.outcome;
}

/** 런에 보조 기능을 켠다 (테스트 모드 런 시작 때 한 번) */
export function attachSandbox(state: RunState, opts: SandboxRunOptions): void {
  state.sandbox = { ...opts };
}

/** 분대 중심 둘레 화면 안쪽 고리의 i 번째 위치 (난수 없이 각도를 나눈다: 전투 난수열을 건드리지 않는다) */
function ringPoint(state: RunState, i: number, n: number): { x: number; y: number } {
  const a = (Math.PI * 2 * (i + 0.5)) / n + state.tick * 0.37;
  const d = 330;
  return { x: state.player.x + Math.cos(a) * d, y: state.player.y + Math.sin(a) * d };
}

/** 지휘 개체 (enemies.ts 의 지휘 개체 생성과 같은 값). 상황 카드 배치(scenes.ts)도 쓴다 */
export function spawnCommander(state: RunState, x: number, y: number): Enemy {
  const c = state.balance.commander;
  const e = createEnemy(state, c.baseKind, x, y);
  e.hp = e.maxHp = c.hp;
  e.speed = c.speed;
  e.contactDamage = c.contactDamage;
  e.radius = c.radius;
  e.commander = true;
  e.elite = { shield: c.shield.max, shieldMax: c.shield.max, regenDelay: c.shield.regenDelay, regenRate: c.shield.regenRate, sinceHit: 0 };
  state.events.push({ type: 'eliteSpawned', x: e.x, y: e.y });
  return e;
}

/** 보스 (boss.ts updateBossSpawn 과 같은 값). 한 런에 하나만 있다 */
export function spawnBoss(state: RunState, x: number, y: number): Enemy | null {
  if (state.boss && state.boss.alive) return null;
  const b = state.balance.boss;
  const boss: Enemy = {
    id: state.nextId++,
    kind: 'boss',
    x,
    y,
    radius: b.radius,
    hp: b.hp,
    maxHp: b.hp,
    speed: b.speed,
    contactDamage: b.contactDamage,
    xp: 0,
    alive: true,
    hitFlash: 0,
    orbitReady: 0,
    brain: { mode: 'chase', timer: 0, dirX: 1, dirY: 0, dashLeft: 0 },
    ranged: null,
    elite: null,
    captureHp: 0,
    suppressed: false,
  };
  state.enemies.push(boss);
  state.boss = boss;
  state.bossSpawned = true;
  state.events.push({ type: 'bossSpawned' });
  return boss;
}

/**
 * 적 즉시 생성. count 마리를 분대 둘레에 놓는다. elite 면 정예 변형(일반·원거리 적만).
 * 테스트 모드 런이 아니면 0 을 돌려주고 아무것도 하지 않는다. 생성한 수를 돌려준다.
 */
export function sandboxSpawn(state: RunState | null, kind: SandboxSpawnKind, count = 1, elite = false): number {
  if (!isSandboxRun(state)) return 0;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const at = ringPoint(state, i, count);
    const p = clearSpot(state, at.x, at.y, 24); // 실내 맵이면 벽 밖의 빈자리
    if (kind === 'boss') {
      if (spawnBoss(state, p.x, p.y)) n++;
      break;
    }
    if (kind === 'commander') {
      spawnCommander(state, p.x, p.y);
      n++;
      continue;
    }
    if (kind === 'glider' || kind === 'controller' || kind === 'trooper' || kind === 'breaker') {
      // 행동이 붙은 새 적 (03 3.6.4): 작전 데이터 없이도 바로 불러 본다
      const e = kind === 'glider' ? createGlider(state, p.x, p.y) : kind === 'trooper' ? createTrooper(state, p.x, p.y) : kind === 'breaker' ? createBreaker(state, p.x, p.y) : createController(state, p.x, p.y);
      if (elite) makeElite(state, e);
      n++;
      continue;
    }
    const e = createSpawn(state, kind, p.x, p.y);
    giveCrowdRoles(e); // 갑주 파괴·측면 우회 (03 3.6.4): 생성 표의 적과 같게
    if (elite) makeElite(state, e);
    n++;
  }
  return n;
}

/** 즉시 탈출 요청 (수송기 호출, 기존 명령 큐). 테스트 모드 런이 아니면 false */
export function sandboxRequestExtraction(state: RunState | null): boolean {
  if (!isSandboxRun(state) || state.dropship) return false;
  queueCommand(state, { type: 'requestExtraction' });
  return true;
}

/** 오고 있는 수송기를 다음 틱에 착륙시킨다. 테스트 모드 런이 아니거나 수송기가 없으면 false */
export function sandboxHurryDropship(state: RunState | null): boolean {
  if (!isSandboxRun(state)) return false;
  const ship = state.dropship;
  if (!ship || ship.phase !== 'inbound') return false;
  ship.arriveTick = state.tick + 1;
  return true;
}

/** 보조 기능 토글 반영 (무적·생성 정지). 테스트 모드 런이 아니면 false */
export function setSandboxOptions(state: RunState | null, patch: Partial<SandboxRunOptions>): boolean {
  if (!isSandboxRun(state)) return false;
  Object.assign(state.sandbox, patch);
  return true;
}

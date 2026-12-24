import { BALANCE, type Balance, type EnemyKind } from '../src/content/balance';
import { CHAPTERS, type ChapterDef } from '../src/content/chapters';
import { createEnemy } from '../src/simulation/enemies';
import { storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import type { ClassId, DeployedSoldier, WeaponTier } from '../src/squad/contract';

export const DT = BALANCE.run.fixedDt;

/** 자동 생성이 없는 밸런스 복사본 (개별 시스템 검증용) */
export function quietBalance(mutate?: (b: Balance) => void): Balance {
  const b = structuredClone(BALANCE);
  for (const seg of b.spawn.schedule) seg.rate = 0;
  mutate?.(b);
  return b;
}

/** 대원의 주무기 피해를 모두 0으로 (탄은 나가지만 피해 없음) */
export function noFire(b: Balance): void {
  for (const w of Object.values(b.squadWeapons)) w.damage = 0;
  b.classKits.rocket.damage = 0;
}

/** 테스트용 대원 (기본: 조준 100 = 흩어짐 0 인 신병) */
export function soldier(opts: Partial<DeployedSoldier> & { classId?: ClassId; tier?: WeaponTier; items?: string[] } = {}): DeployedSoldier {
  const { tier, items, ...rest } = opts;
  return {
    id: rest.id ?? 'test-1',
    name: rest.name ?? '시험 대원',
    classId: rest.classId ?? 'rookie',
    rank: rest.rank ?? 0,
    aim: rest.aim ?? 100,
    maxHp: rest.maxHp ?? 100,
    mobility: rest.mobility ?? BALANCE.squad.speed,
    will: rest.will ?? 50,
    defense: rest.defense ?? 0,
    abilities: rest.abilities ?? [],
    ...(rest.psi ? { psi: rest.psi } : {}),
    loadout: rest.loadout ?? { weaponTier: tier ?? 'conventional', armor: 'armor_basic', items: items ?? [] },
    ...(rest.mech ? { mech: rest.mech } : {}),
  };
}

/** 분대를 지정해 런을 만든다 (기본: 대원 1명) */
export function squadRun(balance: Balance, squad: DeployedSoldier[] = [soldier()], seed = 1, chapter: ChapterDef = CHAPTERS[0]): RunState {
  return createRunState(seed, balance, storyLaunch(chapter, seed, squad), chapter);
}

/** 자동 생성 없는 대원 1명 런 (조준 100) */
export function quietRun(mutate?: (b: Balance) => void, seed = 1): RunState {
  return squadRun(quietBalance(mutate), [soldier()], seed);
}

/** 분대 중심과 대원들을 (x, y) 대형 위치로 즉시 옮긴다 */
export function placeSquad(state: RunState, x: number, y: number): void {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  state.player.x = x;
  state.player.y = y;
  for (const s of state.squad) {
    s.x += dx;
    s.y += dy;
  }
}

export function addEnemy(state: RunState, kind: EnemyKind, x: number, y: number) {
  return createEnemy(state, kind, x, y);
}

/** seconds 동안 고정 스텝 진행 */
export function run(state: RunState, seconds: number): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) step(state);
}

/** 활동 중인 대원을 모두 쓰러뜨린다 (전멸 상황) */
export function wipe(state: RunState): void {
  for (const m of state.squad) {
    if (m.state !== 'active') continue;
    // 체력 칸 규칙에서는 아무리 큰 공격도 한 번에 한두 칸이고, 보호막과 막기가 먼저 받는다
    for (let i = 0; i < 40 && m.state === 'active'; i++) {
      m.invuln = 0;
      damageSoldier(state, m, 1e9);
    }
  }
}

/** 수송기가 착륙할 때까지 진행한다 (불리지 않았으면 오류). 반환: 착륙 지점 */
export function untilLanded(state: RunState): { x: number; y: number; radius: number } {
  const ship = state.dropship;
  if (!ship) throw new Error('수송기가 호출되지 않았다');
  while (ship.phase === 'inbound' && !state.outcome) step(state);
  return { x: ship.x, y: ship.y, radius: ship.radius };
}

/** 작전이 끝날 때까지(최대 maxSeconds) 진행한다 */
export function untilOutcome(state: RunState, maxSeconds = 60): void {
  const n = Math.round(maxSeconds / DT);
  for (let i = 0; i < n && !state.outcome; i++) step(state);
}

/** 수송기 착륙을 기다렸다가 분대를 착륙 지점으로 옮기고 이륙(작전 종료)까지 진행한다 */
export function flyOut(state: RunState): void {
  const lz = untilLanded(state);
  placeSquad(state, lz.x, lz.y);
  untilOutcome(state);
}

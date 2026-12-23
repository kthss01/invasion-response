// 외계인 외형 목록: 외형 ID → 몸 그림 함수·셀 크기·걸음 수. 순수 데이터이며 DOM 을 쓰지 않는다.
import type { Draw, Pose } from './body';
import { breaker, glider, grappler, heavyGlider, mimic, trooper, vanguardBreaker } from './assault';
import { broodMother, broodling, hardened, host, infector, larva } from './infested';
import { dart, drone, heavyWalker, miniWalker, repairDrone, spire, unfolder } from './machine';
import { beacon } from '../rivals/devices';
import * as rival from '../rivals/people';
import { nestController, origin, overseer } from './overmind';
import { bruiser, controller, gunner, jumper, linker, scout, warden } from './vanguard';

export interface Look {
  draw: Draw;
  /** 셀 한 변 (아트 px). 정예 장비와 치켜든 팔까지 담는다 */
  cell: number;
  /** 구울 때 기준 반지름 (월드 단위, 판정 반지름과 같게) */
  radius: number;
  /** 발밑이 판정 원 중심에서 아래로 내려온 정도 (px) */
  ground: number;
  /** 이동 동작 장수와 초당 반복 수 */
  frames: number;
  rate: number;
  /** 바닥 그림자 반지름 (px) */
  shadow: readonly [number, number];
  /** 겉모습 단계 수 (보스 피해 단계, 갑주 깨짐, 여닫힘). 없으면 1 */
  stages?: number;
  /** 이 단계에서 두르는 색 테 한 겹 (돌파체의 광분) */
  rim?: { stage: number; color: string };
  /** 무리장 크기 배율. 판정이 커지는 만큼 굽는 단계에서 키워 픽셀이 뭉개지지 않는다 */
  leader?: number;
  /** 공중에 뜬 단계 번호. 이 단계는 그림자를 굽지 않고, 높이에 맞춰 화면에서 따로 그린다 */
  aloft?: number;
}

const look = (draw: Draw, radius: number, cell: number, frames: number, rate: number, extra: Partial<Look> = {}): Look => ({
  draw,
  radius,
  cell,
  frames,
  rate,
  ground: Math.round(radius * 0.36),
  shadow: [radius * 0.5, radius * 0.24],
  ...extra,
});

export const LOOKS = {
  // 군중: 선발대 · 감염 · 기계
  chaser: look(scout, 12, 44, 4, 1.8, { leader: 1.2 }),
  runner: look(jumper, 10, 32, 4, 2.2),
  brute: look(bruiser, 18, 54, 4, 1.0, { stages: 2 }),
  'chaser@infested': look(larva, 12, 40, 4, 2.0, { leader: 1.2 }),
  'runner@infested': look(broodling, 10, 32, 4, 2.6),
  'brute@infested': look(hardened, 18, 48, 4, 0.9),
  'chaser@machine': look(drone, 12, 42, 4, 1.4, { leader: 1.2 }),
  'runner@machine': look(dart, 10, 34, 4, 2.4),
  'brute@machine': look(miniWalker, 18, 48, 4, 1.2),
  // 특수
  spitter: look(gunner, 12, 36, 4, 1.6),
  linker: look(linker, 11, 34, 4, 1.2, { stages: 2 }),
  controller: look(controller, 15, 46, 4, 0.8, { stages: 2 }),
  warden: look(warden, 24, 76, 4, 0.9),
  trooper: look(trooper, 17, 52, 4, 1.1, { stages: 3 }),
  breaker: look(breaker, 20, 54, 4, 1.1, { stages: 3, rim: { stage: 2, color: '#ff3d6e' } }),
  glider: look(glider, 12, 46, 4, 2.0, { stages: 3, aloft: 1 }),
  heavy_glider: look(heavyGlider, 16, 50, 4, 1.6, { stages: 3, aloft: 1 }),
  mimic: look(mimic, 12, 38, 4, 1.8),
  grappler: look(grappler, 12, 40, 4, 1.2, { stages: 2 }),
  infector: look(infector, 10, 44, 4, 2.4),
  host: look(host, 14, 40, 4, 0.8, { stages: 2 }),
  repair_drone: look(repairDrone, 9, 30, 4, 3.0, { stages: 2 }),
  unfolder: look(unfolder, 24, 58, 4, 0.6, { stages: 3 }),
  /** 거점 구조물 (챕터 5 파괴 목표). 걷지 않는다 */
  outpost_spire: look(spire, 30, 100, 4, 0.7, { stages: 3 }),
  // 응답회 (사람, rivals/people.ts). 이름은 Enemy.role 과 같고 반지름은 content/rival.ts 의 판정과 같다
  rival_agent: look(rival.agent, 12, 44, 6, 1.5, { stages: 3 }),
  rival_shield: look(rival.shield, 14, 50, 6, 1.5, { stages: 3 }),
  rival_gunner: look(rival.gunner, 14, 52, 6, 1.2, { stages: 2 }),
  rival_marksman: look(rival.marksman, 12, 60, 6, 1.5, { stages: 2 }),
  rival_medic: look(rival.medic, 12, 44, 6, 1.5, { stages: 3 }),
  rival_leader: look(rival.leader, 13, 58, 6, 1.5, { stages: 2 }),
  rival_chief: look(rival.chief, 20, 76, 6, 1.0, { stages: 2 }),
  rival_beacon: look(beacon, 20, 62, 6, 0.35, { stages: 3 }),
  // 보스 (겉모습 단계 셋)
  boss: look(vanguardBreaker, 40, 104, 8, 0.6, { stages: 3 }),
  brood_mother: look(broodMother, 34, 92, 4, 0.5, { stages: 3 }),
  walker: look(heavyWalker, 36, 96, 8, 0.5, { stages: 3 }),
  nest_controller: look(nestController, 36, 84, 8, 0.5, { stages: 3 }),
  overseer: look(overseer, 34, 82, 8, 0.5, { stages: 3 }),
  origin: look(origin, 40, 100, 8, 0.4, { stages: 3 }),
} satisfies Record<string, Look>;

/** 한 줄(방향)에 놓이는 동작 순서: 이동 frames 장 → 준비 2 → 공격 1 → 맞음 1 → 쓰러짐 3 */
export const EXTRA_POSES: readonly Pose[] = [
  { name: 'wind', k: 0 },
  { name: 'wind', k: 1 },
  { name: 'strike', k: 1 },
  { name: 'hurt', k: 1 },
  { name: 'die', k: 0.35 },
  { name: 'die', k: 0.75 },
  { name: 'die', k: 1 },
];

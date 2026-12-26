// 장교의 지휘 명령과 지휘 승계 (docs/design/18-identity-overhaul.md 4절). 이름과 수치는 모두 [잠정]이다.
// 명령은 그 병과의 싸우는 방식을 몇 초 동안 분대 전체에 퍼뜨린다. 규칙은 src/simulation/commandOrder.ts 가 맡는다.
// 계급에서 나오는 수치 보너스(classes.ts COMMAND_BONUS)는 이것과 따로 그대로 있다.
import type { RankIndex } from '../squad/contract';
import type { CombatRole } from './roles';

export type CommandOrderId = 'order_charge' | 'order_fire' | 'order_focus' | 'order_hold' | 'order_cover' | 'order_link' | 'order_advance' | 'order_barrage' | 'order_fortify';

export interface CommandOrderDef {
  id: CommandOrderId;
  role: CombatRole;
  name: string;
  /** 언제 나가는가 (화면 글) */
  when: string;
  text: string;
  /** 대위부터 달라지는 점 */
  senior: string;
  /** 대위 전과 대위부터의 지속 시간(초) */
  sec: readonly [number, number];
}

export const COMMAND_ORDERS: Readonly<Record<CombatRole, CommandOrderDef>> = {
  assault: {
    id: 'order_charge', role: 'assault', name: '돌격 앞으로', when: '적이 다가오면', sec: [4, 5],
    text: '분대가 빨라지고, 모두의 탄이 맞은 적을 밀어낸다', senior: '더 오래, 더 세게 밀어낸다',
  },
  infantry: {
    id: 'order_advance', role: 'infantry', name: '엄호 전진', when: '적이 몰리면', sec: [4, 6],
    text: '모두가 빨라지고, 걸으며 쏴도 흔들리지 않으며, 장전이 짧아진다', senior: '더 오래 이어진다',
  },
  rocketeer: {
    id: 'order_barrage', role: 'rocketeer', name: '화력 요청', when: '적이 몰리면', sec: [1.2, 2],
    text: '적이 몰린 세 곳에 로켓이 잇달아 떨어진다', senior: '다섯 곳에 떨어진다',
  },
  heavy: {
    id: 'order_fire', role: 'heavy', name: '전탄 발사', when: '적이 몰리면', sec: [3, 4],
    text: '모두의 탄창을 바로 채우고, 탄을 쓰지 않으면서 빠르게 쏜다', senior: '더 오래 쏜다',
  },
  sniper: {
    id: 'order_focus', role: 'sniper', name: '표적 지시', when: '정예나 보스가 보이면', sec: [5, 5],
    text: '모두가 그 표적을 겨눈다. 탄이 무리를 지나가고 표적은 피해를 더 받는다', senior: '표적이 쓰러지면 다음 표적으로 한 번 옮긴다',
  },
  support: {
    id: 'order_hold', role: 'support', name: '버텨라', when: '분대가 몰아 맞거나 쓰러질 위기면', sec: [4, 4],
    text: '잠깐 동안 아무도 마지막 칸을 잃지 않는다', senior: '끝날 때 가장 위험한 한 명이 한 칸 회복한다',
  },
  engineer: {
    id: 'order_fortify', role: 'engineer', name: '진지 구축', when: '적이 가까이 몰리면', sec: [7, 7],
    text: '분대 둘레에 방벽 세 장이 선다', senior: '모두에게 보호막도 준다',
  },
  mech: {
    id: 'order_cover', role: 'mech', name: '내 뒤로', when: '적이 가까이 몰리면', sec: [5, 5],
    text: '가까운 대원에게 오는 공격을 기갑병이 대신 받아 낸다', senior: '더 많이 받아 낸다',
  },
  psi: {
    id: 'order_link', role: 'psi', name: '정신 연결', when: '적이 몰리면', sec: [5, 7],
    text: '대원들의 마음이 이어져 조준이 흔들리지 않고 탄이 한 명을 더 뚫는다. 정신 교란에 걸리지 않는다', senior: '더 오래 이어진다',
  },
};

export const COMMAND_ORDER_LIST: readonly CommandOrderDef[] = Object.values(COMMAND_ORDERS);

export function findCommandOrder(id: unknown): CommandOrderDef | undefined {
  return COMMAND_ORDER_LIST.find((o) => o.id === id);
}

export const COMMAND = {
  /** 작전을 시작하고 첫 명령까지(초) */
  firstSec: 12,
  /** 장교 계급별 명령 간격(초). 280초쯤 걸리는 후반 작전에서 소령과 개량 공방을 함께 갖춰도 아홉 번을 넘지 않게 맞췄다 */
  interval: { 4: 40, 5: 38, 6: 36, 7: 34 } as Readonly<Record<4 | 5 | 6 | 7, number>>,
  /** 이 계급부터 명령이 세진다 (대위) */
  seniorRank: 6 as RankIndex,
  /** 버텨라는 한 번이 크므로 덜 자주 나간다 */
  intervalMul: { order_hold: 1.5 } as Readonly<Partial<Record<CommandOrderId, number>>>,
  /** 개량 공방의 지휘 체계 분석을 마쳤을 때의 간격 배율 */
  linkMul: 0.9,
  /** 조건을 다시 보는 간격(초) */
  checkSec: 0.25,
  /** 분대장이 쓰러졌을 때: delaySec 뒤 다음 장교가 이어받는다. share = 계급 보너스의 몫. 장교가 없으면 minRank(병장)부터 대행을 맡는다 */
  succession: { delaySec: 3, firstSec: 10, share: 0.6, intervalMul: 1.5, minRank: 3 as RankIndex },
  // 명령별 수치. 배열은 [대위 전, 대위부터]
  /** 한 적은 pushGapSec 에 한 번만 밀린다. 연사 총이 한 방에 끝까지 밀어 버리지 않게 한다 */
  charge: { range: 300, count: 8, moveMul: 1.2, push: [18, 26], pushGapSec: 0.12 },
  fire: { range: 300, count: 15, rate: 0.35 },
  focus: { range: 480, damageMul: 1.25, bossMul: 1.12, moves: [0, 1] },
  /**
   * 위기: lowCells 칸 이하인 대원이 lowCount 명 이상이거나, 누가 쓰러진 지 downedSec 초 안이거나, 분대가 lossSec 초 안에 lossCells 칸을 잃었을 때.
   * 칸 규칙이 꺼진 런에서는 lowFrac(최대 체력의 비율)과 lossCells × hpCells.hpPerCell 만큼의 체력으로 본다
   */
  hold: { lowCells: 1, lowFrac: 0.25, lowCount: 2, downedSec: 1, lossCells: 2, lossSec: 5, heal: [0, 1], healFrac: 0.15 },
  cover: { range: 220, count: 10, reach: 150, blocks: [2, 3] },
  link: { range: 300, count: 12, spreadMul: 0.3, pierce: 1 },
  advance: { range: 300, count: 10, moveMul: 1.2, reloadMul: 0.5 },
  barrage: { range: 440, count: 12, spots: [3, 5], gapSec: 0.4, radius: 75, damage: 45 },
  fortify: { range: 220, count: 8, distance: 74 },
};

/** 다음 명령까지의 시간(초). commandBonusMul 은 캠페인 보정(개량 공방), acting 은 지휘 대행인가 */
export function commandInterval(def: CommandOrderDef, rank: RankIndex, commandBonusMul = 1, acting = false): number {
  const base = COMMAND.interval[Math.min(7, Math.max(4, rank)) as 4 | 5 | 6 | 7];
  return base * (COMMAND.intervalMul[def.id] ?? 1) * (commandBonusMul > 1 ? COMMAND.linkMul : 1) * (acting ? COMMAND.succession.intervalMul : 1);
}

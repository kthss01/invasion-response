// 일반 작전 전용 정의 (docs/design/11-missions-and-maps.md 3.1). 스토리 챕터와 목표 규칙은 함께 쓰되,
// 보스·연결체·무전처럼 이야기나 특정 시기에 묶인 것은 빼고 첫 달부터 나와도 되게 만든다.
// 여기에 없는 종류는 같은 목표를 쓰는 챕터 정의를 그대로 빌린다 (simulation/launch.ts missionChapter).
import type { MissionKind } from '../squad/contract';
import type { ChapterDef } from './chapters';
import { RESCUE_OPERATION } from './rescueMission';

export const GENERAL_OPERATIONS: Partial<Record<MissionKind, ChapterDef>> = {
  /** 구조 (결정 50): 챕터 4(번식 모체·야간)가 아니라 전용 정의를 쓴다 */
  rescue: RESCUE_OPERATION,
  /** 생포 (결정 121): 어려워진 챕터 3과 떼어, 계급이 낮은 분대도 나갈 수 있는 이전 수치를 쓴다 */
  capture: {
    id: 'op-capture',
    number: 3,
    title: '생포', // [잠정]
    briefing: [
      // [잠정]
      '지휘 신호를 내는 개체가 이 일대에 있다.',
      '산 채로 잡는다. 쓰러지기 직전에 멈추니 마음껏 쏘고, 확보될 때까지 곁을 지켜라.',
    ],
    summary: '지휘 개체의 보호막을 벗기고 무력화한 뒤 곁에서 6초 확보 (5:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['확보한 개체를 기지로 이송했다.'],
      defeat: ['지휘 개체를 놓쳤다. 신호는 다시 잠잠해졌다.'],
    },
    objective: {
      kind: 'capture',
      spawnTime: 60, // [잠정]
      baseKind: 'brute', // [잠정] 전용 외형이 생기기 전까지 갑각형 외형을 빌린다
      hp: 420, // [잠정] 위협도 가산(objectiveHpShare 5)을 크게 거는 대신 기본값을 낮췄다 (08 4절)
      speed: 85, // [잠정]
      contactDamage: 18, // [잠정]
      radius: 24, // [잠정]
      suppressHp: 85, // [잠정] 최대 HP의 20%
      holdRadius: 80, // [잠정]
      holdTime: 6, // [잠정]
      shield: { max: 100, regenDelay: 6, regenRate: 30 }, // [잠정] 집중 공격해야 벗겨진다 (위협도 가산을 HP 와 같이 받는다)
      summon: { interval: 15, count: 2, kind: 'runner' }, // [잠정] 지휘 개체답게 호위를 부른다 (10초·3 → 15초·2)
    },
    timeLimit: 300, // [잠정]
    packs: { from: 90 }, // [잠정] 지휘 개체 등장 30초 뒤부터 (level-design 측정)
    boss: { enabled: false }, // [잠정]
    spawn: {
      // [잠정] 엘리트에 집중할 수 있도록 현행보다 완만한 일정
      schedule: [
        { from: 0, to: 20, rate: 0.8, weights: { chaser: 1 } },
        { from: 20, to: 45, rate: 1.8, arc: 1.8, weights: { chaser: 3, runner: 1 } }, // 첫 물결
        { from: 45, to: 60, rate: 0.5, weights: { chaser: 1 } }, // 지휘 개체 전 숨 고르기
        { from: 60, to: 90, rate: 1.6, weights: { chaser: 3, runner: 1 } },
        { from: 90, to: 120, rate: 2.6, arc: 2, weights: { chaser: 3, runner: 2, brute: 0.5, spitter: 0.5 } }, // 절정
        { from: 120, to: 140, rate: 1, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 140, to: 180, rate: 2.8, weights: { chaser: 3, runner: 2, brute: 0.8, spitter: 0.8 } },
        { from: 180, to: 200, rate: 1, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 200, to: 300, rate: 3.4, weights: { chaser: 3, runner: 2, brute: 1, spitter: 1 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 목표 개체는 아직 나타나지 않았다. 주변을 정리하라.' },
      { time: 60, text: '본부: 지휘 신호 포착. 호위에 막히지 말고 놈을 쏴라.' },
      { time: 87, text: '본부: 호위 무리가 한쪽에서 몰려온다. 목표에서 눈을 떼지 마라.' },
      { time: 240, text: '본부: 목표를 놓치면 작전 실패다.' },
    ],
  },

  /** 거점 파괴 (결정 62): 구조물 셋을 골라 가며 부순다. 구조물이 적을 계속 내보내므로 오래 두면 불리하다 */
  destroy: {
    id: 'op-destroy',
    number: 1, // 군중 외형을 고를 때만 쓴다 (선발대)
    title: '거점 파괴', // [잠정]
    briefing: [
      // [잠정]
      '놈들이 지상에 구조물 세 개를 세우고 있다. 완성되면 이 일대가 거점이 된다.',
      '구조물은 놈들을 계속 내보낸다. 자리를 잡기 전에 모두 부숴라.',
    ],
    summary: '구조물 3곳을 모두 파괴한 뒤 수송기로 탈출 (5:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['구조물이 모두 무너졌다. 이 일대의 외계 활동이 멎었다.'],
      defeat: ['구조물이 남았다. 놈들이 이곳을 발판으로 삼을 것이다.'],
    },
    objective: { kind: 'destroy', structures: 3, distMin: 800, distMax: 1600, spawnKind: 'chaser', structureHp: 480, hpShare: 0.3 }, // [잠정]
    timeLimit: 300, // [잠정]
    boss: { enabled: false },
    spawn: {
      // 물결과 숨 고르기 (08 3절) [잠정]. 구조물이 따로 적을 내보내므로 챕터 2보다 조금 성기다
      schedule: [
        { from: 0, to: 30, rate: 0.8, weights: { chaser: 1 } },
        { from: 30, to: 60, rate: 1.4, weights: { chaser: 3, runner: 1 } },
        { from: 60, to: 80, rate: 0.6, weights: { chaser: 3, spitter: 1 } }, // 사수가 먼저 드문드문
        { from: 80, to: 120, rate: 2, arc: 1.8, weights: { chaser: 3, runner: 2, spitter: 0.7 } }, // 첫 물결
        { from: 120, to: 145, rate: 0.7, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 145, to: 200, rate: 2.4, arc: 2, weights: { chaser: 3, runner: 2, brute: 0.6, spitter: 1 } }, // 절정
        { from: 200, to: 220, rate: 0.8, weights: { chaser: 3, runner: 1 } },
        { from: 220, to: 300, rate: 2.4, weights: { chaser: 3, runner: 2, brute: 1, spitter: 1 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 구조물 신호 셋. 어느 쪽부터 칠지는 현장이 정하라.' },
      { time: 75, text: '본부: 구조물마다 놈들이 계속 나온다. 오래 두지 마라.' },
      { time: 240, text: '본부: 후송 가능 시간이 얼마 남지 않았다.' },
    ],
  },

  /** 확산 저지 (결정 62): 줄어드는 시간 안에 가까운 곳과 안전한 곳 중 골라 달린다. 짧고 빡빡해서 처음부터 적이 많다 */
  defuse: {
    id: 'op-defuse',
    number: 1,
    title: '확산 저지', // [잠정]
    briefing: [
      // [잠정]
      '놈들이 이 일대에 확산기를 가동했다. 다 차오르면 도시 하나가 사라진다.',
      '전원 장치 다섯 곳 중 세 곳을 끄면 본체가 드러난다. 장치를 끌 때마다 시간을 번다.',
    ],
    summary: '전원 장치 3곳을 끄고 본체를 멈춘 뒤 탈출 (남은 시간이 0이 되면 실패)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['확산기가 멈췄다. 잔류물은 연구진이 수거한다.'],
      defeat: ['확산을 막지 못했다. 이 일대는 한동안 사람이 살 수 없다.'],
    },
    objective: { kind: 'defuse', nodes: 5, required: 3, distMin: 1200, distMax: 1900, coreDist: 600, holdRadius: 140, holdTime: 8, coreHoldTime: 10, startTime: 50, addTime: 15 }, // [잠정]
    timeLimit: 300, // [잠정] 확산 시간이 먼저 끝난다. 봇·표시용 상한
    boss: { enabled: false },
    spawn: {
      schedule: [
        // [잠정]
        { from: 0, to: 15, rate: 1.4, weights: { chaser: 1 } },
        { from: 15, to: 60, rate: 2.2, weights: { chaser: 3, runner: 2 } },
        { from: 60, to: 75, rate: 1, weights: { chaser: 3, spitter: 1 } },
        { from: 75, to: 300, rate: 2.8, weights: { chaser: 3, runner: 2, brute: 0.6, spitter: 1 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 확산까지 1분도 남지 않았다. 가까운 전원 장치부터 꺼라.' },
      { time: 20, text: '본부: 장치 곁에 머물러야 꺼진다. 안에서는 움직여도 된다.' },
    ],
  },

  /** 호송 (결정 62): 차량 둘레를 돌며 앞길을 연다. 앞질러 가 막힌 길을 치울지, 붙어서 지킬지 고른다 */
  escort: {
    id: 'op-escort',
    number: 1,
    title: '호송', // [잠정]
    briefing: [
      // [잠정]
      '협약국의 물자 차량이 고립됐다. 도착 지점까지 데려와라.',
      '분대가 곁에 없으면 차는 멈춘다. 길이 막힌 곳은 곁에 머물러 치워야 한다.',
    ],
    summary: '차량이 도착 지점에 닿을 때까지 지킨 뒤 탈출 (차량이 부서지면 실패)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['차량이 도착했다. 협약국이 물자를 넘겨받았다.'],
      defeat: ['차량을 잃었다. 협약국은 다른 길을 찾아야 한다.'],
    },
    objective: { kind: 'escort', distance: 3000, speed: 36, hp: 900, radius: 30, escortRadius: 260, blocks: 3, clearRadius: 140, clearTime: 6 }, // [잠정]
    timeLimit: 300, // [잠정]
    boss: { enabled: false },
    spawn: {
      schedule: [
        // [잠정]
        { from: 0, to: 20, rate: 0.9, weights: { chaser: 1 } },
        { from: 20, to: 50, rate: 1.7, weights: { chaser: 3, runner: 1 } },
        { from: 50, to: 65, rate: 0.7, weights: { chaser: 3, spitter: 1 } }, // 숨 고르기
        { from: 65, to: 105, rate: 2.4, arc: 1.8, weights: { chaser: 3, runner: 2, spitter: 0.8 } },
        { from: 105, to: 120, rate: 0.8, weights: { chaser: 3, runner: 1 } },
        { from: 120, to: 300, rate: 2.6, weights: { chaser: 3, runner: 2, brute: 0.7, spitter: 1 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 차량 출발. 곁에서 떨어지지 마라.' },
      { time: 15, text: '본부: 앞쪽 길이 막혀 있다. 먼저 가서 치우면 차가 서지 않는다.' },
    ],
  },

  /** 비행체 돌입 (결정 62): 실내 맵. 두 방을 어느 순서로 돌지 고르고, 조종실을 연 뒤 들어온 길로 빠져나온다 */
  raid: {
    id: 'op-raid',
    number: 1,
    title: '비행체 돌입', // [잠정]
    briefing: [
      // [잠정]
      '놈들의 비행체가 멀쩡한 채로 땅에 앉아 있다. 선체에 들어갈 만한 틈이 있다.',
      '조종실 격문은 안쪽 두 방의 제어반이 잠그고 있다. 둘 다 끄고 지휘 개체를 쓰러뜨려라.',
    ],
    summary: '제어반 2곳을 끄고 조종실의 지휘 개체를 쓰러뜨린 뒤 착륙장으로 탈출 (6:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['비행체는 이제 우리 것이다. 연구진이 통째로 뜯어볼 수 있게 됐다.'],
      defeat: ['비행체가 다시 떠올랐다. 다음에는 준비하고 있을 것이다.'],
    },
    interior: 'ship',
    objective: {
      kind: 'raid',
      consoles: [
        { zone: 'engine-console', vents: ['engine-a', 'engine-b', 'engine-c', 'engine-d'] },
        { zone: 'lab-console', vents: ['lab-a', 'lab-b', 'lab-c', 'lab-d'] },
      ],
      alarm: { kind: 'chaser', count: 1, interval: 2 },
      holdRadius: 140,
      holdTime: 12,
      door: 'bulkhead',
      leaderZone: 'command-seat',
      guardZone: 'bridge',
      leader: { baseKind: 'brute', hp: 500, speed: 85, contactDamage: 16, radius: 24, shield: { max: 60, regenDelay: 5, regenRate: 12 }, summon: { kind: 'chaser', count: 2, interval: 10 } },
    }, // [잠정]
    timeLimit: 360, // [잠정]
    boss: { enabled: false },
    spawn: {
      schedule: [
        // [잠정] 문과 통로에 몰리므로 열린 전장보다 성기게 시작한다
        { from: 0, to: 20, rate: 0.7, weights: { chaser: 1 } },
        { from: 20, to: 60, rate: 1.3, weights: { chaser: 3, runner: 1 } },
        { from: 60, to: 80, rate: 0.6, weights: { chaser: 3, spitter: 1 } },
        { from: 80, to: 130, rate: 1.8, weights: { chaser: 3, runner: 1.5, spitter: 0.7 } },
        { from: 130, to: 150, rate: 0.8, weights: { chaser: 3, runner: 1 } },
        { from: 150, to: 360, rate: 2.2, weights: { chaser: 3, runner: 1.5, brute: 0.6, spitter: 0.8 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 선체 틈으로 들어가라. 안은 좁다. 문 앞에서 멈춰 서지 마라.' },
      { time: 90, text: '본부: 환기구마다 놈들이 나온다. 뒤도 살펴라.' },
      { time: 300, text: '본부: 후송 가능 시간이 얼마 남지 않았다.' },
    ],
  },
};

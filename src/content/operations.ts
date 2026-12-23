// 일반 작전 전용 정의 (docs/design/11-missions-and-maps.md 3.1). 스토리 챕터와 목표 규칙은 함께 쓰되,
// 보스·연결체·무전처럼 이야기나 특정 시기에 묶인 것은 빼고 첫 달부터 나와도 되게 만든다.
// 여기에 없는 종류는 같은 목표를 쓰는 챕터 정의를 그대로 빌린다 (simulation/launch.ts missionChapter).
import type { MissionKind } from '../squad/contract';
import type { ChapterDef } from './chapters';

export const GENERAL_OPERATIONS: Partial<Record<MissionKind, ChapterDef>> = {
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
    objective: { kind: 'destroy', structures: 3, distMin: 700, distMax: 1500, spawnKind: 'chaser' }, // [잠정]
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
};

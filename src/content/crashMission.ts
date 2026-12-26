// 추락지 회수 작전 (19 문서 12절, 결정 120): 기관포로 떨어뜨린 비행체의 추락 현장. missionChapter 가 origin 'crash' 일 때 쓴다.
// 챕터 2(스토리)와 같은 회수지만 조각이 아무 데나 있지 않다. 선체 양옆에 둘, 코앞에 하나, 파인 자국 뒤쪽에 둘이 있어
// 선체를 엄폐물로 끼고 싸우다가 자국을 따라 되짚어 가고, 다시 선체 앞에 내리는 수송기로 돌아온다.
// 등급별 승무원 수와 지휘 개체는 balance.crashSite 가 정한다. 문구와 수치는 모두 [잠정]이다.
import type { ChapterDef } from './chapters';

const PIECES = 5;
/** 출격 전 화면의 목표 한 줄 */
export const CRASH_GOAL = `부서진 선체와 파인 자국에서 부품 ${PIECES}개를 회수한 뒤 수송기로 탈출`;

export const CRASH_OPERATION: ChapterDef = {
  id: 'op-crash',
  number: 2, // 군중 외형을 따로 정하지 않았을 때만 쓰인다 (캠페인은 진행 중인 챕터를 따른다)
  title: '추락 현장',
  briefing: [
    '비행체가 땅을 길게 파고 멈췄다. 살아남은 승무원이 선체를 지키고 있다.',
    '부품은 선체 둘레와 파인 자국을 따라 떨어져 있다. 모두 회수한다.',
    '부서진 선체는 놈들의 탄을 막아 준다. 끼고 싸워라.',
  ],
  summary: `선체 둘레와 파인 자국에서 부품 ${PIECES}개를 모두 회수하고, 2:30 이후 선체 앞에 내리는 수송기에 탑승 (5:00 제한)`,
  debrief: {
    victory: ['쓸 만한 부품을 놈들보다 먼저 뜯어냈다. 남은 선체는 불에 맡긴다.'],
    defeat: ['현장을 놓쳤다. 놈들이 부품을 거두고 선체를 태웠다.'],
  },
  objective: {
    kind: 'recover',
    debrisCount: PIECES,
    scatter: 'wreck',
    debrisDistMin: 300, // scatter 가 'wreck' 이면 선체 크기를 따라 놓고, 이 거리는 쓰지 않는다
    debrisDistMax: 1900,
    pickupRadius: 40,
    extractionDistMin: 300,
    extractionDistMax: 600,
    extractionRadius: 90,
    extractionOpenTime: 150,
  },
  timeLimit: 300,
  boss: { enabled: false },
  packs: { from: 120 },
  spawn: {
    schedule: [
      { from: 0, to: 25, rate: 0.8, weights: { chaser: 1 } }, // 선체를 지키던 승무원
      { from: 25, to: 50, rate: 1.5, weights: { chaser: 3, runner: 1 } },
      { from: 50, to: 65, rate: 0.5, arc: 0.8, weights: { spitter: 1 } }, // 사수만 한쪽에서: 선체 뒤로 숨을 때
      { from: 65, to: 95, rate: 2.3, arc: 1.8, weights: { chaser: 3, runner: 1.5, spitter: 0.6 } },
      { from: 95, to: 115, rate: 0.8, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
      { from: 115, to: 160, rate: 3.4, arc: 2.2, weights: { chaser: 3, runner: 2, brute: 0.5, spitter: 0.8 } }, // 착륙 앞뒤 절정
      { from: 160, to: 180, rate: 2, weights: { chaser: 3, runner: 2, brute: 0.6, spitter: 0.8 } },
      { from: 180, to: 200, rate: 1, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
      { from: 200, to: 240, rate: 3.5, weights: { chaser: 3, runner: 2, brute: 1, spitter: 1 } },
      { from: 240, to: 300, rate: 4, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1.2 } },
    ],
  },
  radio: [
    { time: 0, text: '본부: 선체가 눈앞이다. 부품 신호 다섯. 선체 둘레부터 훑어라.' },
    { time: 46, text: '본부: 사격형 개체 확인. 선체를 등지면 탄을 막을 수 있다.' },
    { time: 112, text: '본부: 수송기가 가까워지자 큰 무리가 움직인다.' },
    { time: 270, text: '본부: 수송기가 기다릴 수 있는 시간이 얼마 남지 않았다.' },
  ],
};

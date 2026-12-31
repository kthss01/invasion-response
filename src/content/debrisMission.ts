// 잔해 지대 회수 작전: 미사일로 공중에서 폭파한 비행체의 조각을 거둔다 (missionChapter 가 origin 'debris' 일 때 쓴다).
// 추락지 회수(챕터 2 정의를 빌린다)와 다른 점 두 가지.
// - 승무원이 없다. 처음은 비어 있고, 조각을 거두러 온 무리가 뒤늦게 물결로 온다.
// - 조각 아홉 가운데 가까운 다섯이면 수송기가 온다. 나머지 넷은 멀리 떨어져 있어, 거두러 가면 무리를 더 만나고 떠날 때를 놓칠 수 있다. 그만큼 합금을 더 챙긴다.
// 문구와 수치는 모두 [잠정]이다.
// 난이도 측정 (봇 standard·novice, 위협도 1·3·6, 시드 10개씩, 캠페인 규칙): 추락지처럼 모두 이기고, 다치는 대원은 추락지와 같거나 적다.
// 봇은 다섯 개를 33초쯤에 모으고, 먼 조각 두세 개를 더 줍다가 수송기 시각(1:50)에 맞춰 돌아온다. 아홉 개가 모두 가까울 때(500~2100)는 50초면 다 모아 고를 것이 없었다.
import type { ChapterDef } from './chapters';

const PIECES = 9;
const NEED = 5;
/** 출격 전 화면의 목표 한 줄 */
export const DEBRIS_GOAL = `조각 ${PIECES}개 가운데 ${NEED}개를 모은 뒤 수송기로 탈출. 더 모으면 합금 추가`;

export const DEBRIS_OPERATION: ChapterDef = {
  id: 'op-debris',
  number: 2, // 군중 외형을 따로 정하지 않았을 때만 쓰인다 (캠페인은 진행 중인 챕터를 따른다)
  title: '잔해 지대',
  briefing: [
    '비행체가 공중에서 부서졌다. 조각이 일대에 넓게 흩어졌다.',
    '승무원은 없다. 대신 조각을 거두려는 무리가 몰려오고 있다.',
    '가까운 다섯 개만 모으면 수송기가 온다. 멀리 떨어진 넷까지 거둘지는 현장에서 정한다.',
  ],
  summary: `흩어진 조각 ${PIECES}개 중 ${NEED}개를 모으고, 1:50 이후 도착하는 수송기에 탑승. 더 모으면 합금 추가 (5:00 제한)`,
  debrief: {
    victory: ['놈들보다 먼저 조각을 거뒀다. 선체는 남지 않았지만 합금은 바로 쓸 수 있다.'],
    defeat: ['조각은 놈들이 거두어 갔다. 다음에는 더 빨리 움직여야 한다.'],
  },
  objective: {
    kind: 'recover',
    debrisCount: PIECES,
    required: NEED,
    extra: { key: 'alloy', amount: 4 },
    allBonus: { key: 'rare', amount: 1 },
    scatter: 'band', // 조각이 날아온 띠를 따라 앞뒤로 놓인다
    debrisDistMin: 500,
    debrisDistMax: 2100,
    extraDist: [3000, 4200],
    pickupRadius: 40,
    extractionDistMin: 700,
    extractionDistMax: 1200,
    extractionRadius: 90,
    extractionOpenTime: 110,
  },
  timeLimit: 300,
  boss: { enabled: false },
  packs: { from: 120 },
  spawn: {
    schedule: [
      { from: 0, to: 40, rate: 0.6, weights: { chaser: 1 } }, // 승무원이 없다: 떠돌던 개체뿐
      { from: 40, to: 70, rate: 2, arc: 1.6, weights: { chaser: 3, runner: 2 } }, // 수거 무리의 첫 물결
      { from: 70, to: 90, rate: 0.7, weights: { chaser: 3, spitter: 1 } }, // 숨 고르기
      { from: 90, to: 130, rate: 3, arc: 2, weights: { chaser: 3, runner: 2, brute: 0.4, spitter: 0.7 } }, // 수송기 착륙 앞뒤
      { from: 130, to: 150, rate: 0.9, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
      { from: 150, to: 200, rate: 3.2, arc: 2.2, weights: { chaser: 3, runner: 2, brute: 0.7, spitter: 0.9 } },
      { from: 200, to: 220, rate: 1, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
      { from: 220, to: 300, rate: 3.7, weights: { chaser: 3, runner: 2, brute: 1.1, spitter: 1.1 } }, // 끝까지 남으면 추락지와 같은 압박
    ],
  },
  radio: [
    { time: 0, text: '본부: 조각 신호 아홉. 가까운 다섯이면 충분하다. 나머지 넷은 멀리 떨어졌다.' },
    { time: 36, text: '본부: 수거 무리가 온다. 놈들도 같은 조각을 노린다.' },
    { time: 106, text: '본부: 수송기가 상공에 닿았다. 다섯 개를 모았으면 곧 내린다. 모자라면 채운 뒤 20초가 걸린다.' },
    { time: 270, text: '본부: 수송기가 기다릴 수 있는 시간이 얼마 남지 않았다.' },
  ],
};

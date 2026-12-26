// 일반 구조 작전 (결정 50). 챕터 4의 구조 목표를 다시 쓰되 규칙 두 가지가 다르다.
// - 생존자는 숨어 있다. 대원이 곁에 freeTime 초 머물러야 나와서 따라온다 (도착한 곳에서 할 일이 생긴다).
// - evac: 수송기에 실제로 탄 사람만 구조로 센다. 모두 찾으면 수송기가 오고, 필요 인원만 채웠어도 플레이어가 먼저 부를 수 있다.
// 스토리 챕터 목록(CHAPTERS)에는 넣지 않는다. 문구와 수치는 모두 [잠정]이다.
import type { ChapterDef } from './chapters';
import { CIVILIAN_HP } from './civilians';

export const RESCUE_OPERATION: ChapterDef = {
  id: 'general-rescue',
  number: 4, // 군중 외형을 따로 정하지 않았을 때만 쓰인다 (캠페인은 진행 중인 챕터를 따른다)
  title: '구조 작전',
  briefing: ['고립된 생존자가 구조 신호를 보냈다.', '숨은 곳에서 꺼내 수송기까지 데려와라.', '모두 데려올지, 일부만 태우고 떠날지는 현장에서 정한다.'],
  summary: '흩어진 생존자를 찾아 수송기에 태운다. 2명 이상 태우면 성공 (5:00 제한)',
  objective: { kind: 'rescue', civilians: 4, required: 2, distMin: 900, distMax: 2300, findRadius: 110, hp: CIVILIAN_HP, freeTime: 4, evac: true },
  timeLimit: 300,
  boss: { enabled: false },
  spawn: {
    // 08 3절: 물결과 숨 고르기 반복. 뒤로 갈수록 거세져 네 번째 생존자까지 갈지 고민하게 한다
    schedule: [
      { from: 0, to: 12, rate: 0.8, weights: { chaser: 1 } },
      { from: 12, to: 30, rate: 1.8, weights: { chaser: 3, runner: 1 } },
      { from: 30, to: 48, rate: 2.8, arc: 1.8, weights: { chaser: 3, runner: 1.5, spitter: 0.5 } }, // 첫 물결 (둘째 생존자 무렵)
      { from: 48, to: 58, rate: 1, weights: { chaser: 3, runner: 1 } }, // 숨 고르기 — 지금 떠날지 고른다
      { from: 58, to: 90, rate: 3.6, arc: 2.2, weights: { chaser: 3, runner: 2, brute: 0.5, spitter: 0.7 } }, // 절정 (넷째 생존자와 탑승)
      { from: 90, to: 102, rate: 1.4, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
      { from: 102, to: 150, rate: 4, weights: { chaser: 3, runner: 2, brute: 0.8, spitter: 1 } },
      { from: 150, to: 300, rate: 4.6, weights: { chaser: 3, runner: 2.5, brute: 1.2, spitter: 1.2 } },
    ],
  },
  radio: [
    { time: 0, text: '본부: 구조 신호 넷. 가까운 곳부터 꺼내라.' },
    { time: 28, text: '본부: 놈들이 신호를 따라온다. 생존자가 맞지 않게 멈춰서 감싸라.' },
    { time: 50, text: '본부: 큰 무리가 다가온다. 지금 인원만 태우고 떠나도 된다.' },
    { time: 150, text: '본부: 더 버티기 어렵다. 수송기를 불러라.' },
  ],
};

/** 일반 구조 작전 한 번에 있는 생존자 수. 결과 보고의 번호를 확인하는 데도 쓴다 */
export const RESCUE_CIVILIANS = 4;

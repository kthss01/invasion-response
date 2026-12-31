// 불시착 강습 작전 (19 문서 12절, 결정 120): 격추했지만 거의 온전하게 내려앉은 비행체. missionChapter 가 origin 'grounded' 일 때 쓴다.
// 비행체 돌입(content/operations.ts raid)과 같은 목표에 한 단계가 앞에 붙는다: 마당의 경비를 뚫고 뒤쪽 출입구 곁에 머물러 문을 연다.
// 맵은 등급마다 다르고(content/landingMaps.ts), 승무원의 수와 단단함은 balance.landingSite 가 정한다. 문구와 수치는 모두 [잠정].
import type { UfoClass } from '../squad/contract';
import type { ChapterDef, RaidObjectiveDef } from './chapters';
import { consoleVents, consoleZone, landingConsoles } from './landingMaps';
import { UFO_NAMES } from './ufos';

/** 출격 전 화면의 목표 한 줄 */
export const LANDING_GOAL = '바깥 경비를 뚫고 출입구를 연 뒤, 선체 안 지휘 개체를 쓰러뜨리고 탈출';

function operation(ufoClass: UfoClass): ChapterDef {
  const consoles = Array.from({ length: landingConsoles(ufoClass) }, (_, i) => ({ zone: consoleZone(i), vents: consoleVents(i) }));
  const panels = consoles.length === 1 ? '제어반을 끄고' : `제어반 ${consoles.length}곳을 끄고`;
  const objective: RaidObjectiveDef = {
    kind: 'raid',
    hatch: {
      door: 'hatch',
      zone: 'hatch-panel',
      holdTime: 7,
      holdRadius: 150,
      wakeRadius: 320,
      guards: [{ kind: 'brute', count: 1 }, { kind: 'chaser', count: 4 }, { kind: 'spitter', count: 1 }],
    },
    consoles,
    alarm: { kind: 'chaser', count: 1, interval: 2 },
    holdRadius: 140,
    holdTime: 11,
    door: 'bulkhead',
    leaderZone: 'command-seat',
    guardZone: 'bridge',
    leader: { baseKind: 'brute', hp: 500, speed: 85, contactDamage: 16, radius: 24, shield: { max: 60, regenDelay: 5, regenRate: 12 }, summon: { kind: 'chaser', count: 2, interval: 10 } },
  };
  return {
    id: 'op-landing',
    number: 1,
    title: '불시착 강습',
    briefing: [
      `${UFO_NAMES[ufoClass]}이 거의 온전하게 내려앉았다. 승무원도 대부분 살아 있다.`,
      '뒤쪽 출입구를 경비가 지킨다. 경비를 치우고 문을 연 뒤 안으로 들어간다.',
      `${panels} 조종실의 지휘 개체를 쓰러뜨려라. 놈들이 다시 띄우기 전에 끝낸다.`,
    ],
    summary: `경비를 뚫고 출입구를 연 뒤 ${panels} 조종실의 지휘 개체를 쓰러뜨리고 탈출 (7:00 제한)`,
    debrief: {
      victory: ['온전한 비행체를 손에 넣었다. 부품이 하나도 상하지 않았다.'],
      defeat: ['놈들이 비행체를 스스로 태웠다. 남은 것은 재뿐이다.'],
    },
    interior: `landing:${ufoClass}`,
    objective,
    timeLimit: 420,
    boss: { enabled: false },
    spawn: {
      schedule: [
        { from: 0, to: 20, rate: 0.7, weights: { chaser: 1 } }, // 마당: 숲 가장자리에서 드문드문
        { from: 20, to: 60, rate: 1.3, weights: { chaser: 3, runner: 1 } },
        { from: 60, to: 80, rate: 0.6, weights: { chaser: 3, spitter: 1 } }, // 숨 고르기
        { from: 80, to: 130, rate: 1.8, weights: { chaser: 3, runner: 1.5, spitter: 0.7 } },
        { from: 130, to: 150, rate: 0.8, weights: { chaser: 3, runner: 1 } },
        { from: 150, to: 420, rate: 2.2, weights: { chaser: 3, runner: 1.5, brute: 0.6, spitter: 0.8 } },
      ],
    },
    radio: [
      { time: 0, text: '본부: 선체가 멀쩡하다. 뒤쪽 출입구에 경비가 있다. 놈들을 치우고 문을 열어라.' },
      { time: 75, text: '본부: 안은 좁다. 환기구마다 놈들이 나온다. 뒤도 살펴라.' },
      { time: 360, text: '본부: 후송 가능 시간이 얼마 남지 않았다.' },
    ],
  };
}

const cache = new Map<UfoClass, ChapterDef>();

/** 등급별 작전 정의. 같은 등급이면 같은 객체다 */
export function landingOperation(ufoClass: UfoClass): ChapterDef {
  let op = cache.get(ufoClass);
  if (!op) cache.set(ufoClass, (op = operation(ufoClass)));
  return op;
}

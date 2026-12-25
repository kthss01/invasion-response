// 기지 왼쪽 메뉴의 픽셀 아이콘 (14×14, 외곽선을 더해 16×16, 화면에는 2배 = 32px). 모두 자체 도안이다 [잠정].
// 지휘소 아이콘(command/icons.ts)과 같은 팔레트·자동 외곽선을 쓰고, 빛은 왼쪽 위에서 온다(오른쪽·아래가 어두운 색).
import { PAL } from '../command/icons';
import type { PixelArt } from '../command/pixel';
import type { BaseTab } from './model';

const NAV_PAL = { ...PAL, p: '#a88bff', P: '#6a4fd0', e: '#0a0f15', o: '#5d6f50', O: '#44543c', f: '#e0b48c', F: '#b98660' };
const art = (rows: string[]): PixelArt => ({ rows, palette: NAV_PAL });

export type NavIconId = BaseTab | 'globe';

export const NAV_ICONS: Record<NavIconId, PixelArt> = {
  // 지구본: 푸른 구와 초록 대륙
  globe: art([
    '....bbbbbb....',
    '..bbcbbggbbb..',
    '.bbcbbgggbbbB.',
    '.bcbbggggbbbB.',
    'bbbbbbgggbbbBB',
    'bbggbbbgbbbbBB',
    'bgggbbbbbbgbBB',
    'bgggbbbbbgggBB',
    'bbgggbbbbbggBB',
    'bbbggbbbbbbBBB',
    '.bbbgbbbbbBBB.',
    '.bbbbbbbbBBBB.',
    '..bbbbBBBBBB..',
    '....BBBBBB....',
  ]),
  // 기지 건설: 지면 아래 방 네 칸과 가운데 승강 통로
  hub: art([
    '......ss......',
    '.....swws.....',
    'GGGGGssssGGGGG',
    'aaaaaaSSaaaaaa',
    'abbbbASSayyyyA',
    'abwbbASSaywyyA',
    'abbbbASSayyyyA',
    'aAAAAASSaAAAAA',
    'appppASSaeeeeA',
    'apwppASSaeeaaA',
    'appppASSaeaaaA',
    'AAAAAASSAAAAAA',
    '.AAAAAAAAAAAA.',
    '..............',
  ]),
  // 작전실: 지도 위의 붉은 핀
  ops: art([
    '....rrrrrr....',
    '...rrrrrrrR...',
    '..rrrwwwwrRR..',
    '..rrwwwwwwRR..',
    '..rrwwRRwwRR..',
    '..rrwwRRwwRR..',
    '..rrwwwwwwRR..',
    '..rrrwwwwRRR..',
    '...rrrrrRRR...',
    '....rrrRRR....',
    '.....rRRR.....',
    '......RR......',
    '...SSSSSSSS...',
    '.....SSSS.....',
  ]),
  // 병영: 고글을 쓴 대원의 얼굴
  barracks: art([
    '....gggggg....',
    '...gggggggG...',
    '..ggwgggggGG..',
    '.ggwggggggGGG.',
    '.gggggggggGGG.',
    'GGGGGGGGGGGGGG',
    '.SeeeeeeeeeeS.',
    '.SebbeeeebbeS.',
    '.SewbeeeewbeS.',
    '.sSeeeeeeeeSS.',
    '..ssssssssSS..',
    '..sssssssSSS..',
    '...sseessSS...',
    '....ssssSS....',
  ]),
  // 정비소: 스패너와 톱니
  engineering: art([
    '.........sss..',
    '........ss....',
    '.......sss...s',
    '.......ssssssS',
    '......sssssSS.',
    '.....sssSS....',
    '....sssS......',
    '...sssS..y.y..',
    '..aaaS..yyyyy.',
    '.aaAA....yey..',
    'aaAA....yyyyA.',
    'aAA......y.A..',
    '..............',
    '..............',
  ]),
  // 연구실: 보라 시약이 든 플라스크
  lab: art([
    '....cccccc....',
    '.....cwwc.....',
    '.....cwwc.....',
    '.....cwwc.....',
    '....cwwwwc....',
    '...cwwwwwwc...',
    '..cppppppppc..',
    '..cpwppppPPc..',
    '.cppppwppPPPc.',
    '.cpppppppPPPc.',
    'cppwppppPPPPPc',
    'cpppppPPPPPPPc',
    '.cccccccccccc.',
    '..............',
  ]),
  // 장교 훈련소: 별과 겹 갈매기 계급장
  training: art([
    '......ww......',
    '.....wyyw.....',
    '.wyyyyyyyyyyw.',
    '..wyyyyyyyyA..',
    '...yyyyyyyA...',
    '..yyyA..yyyA..',
    '..............',
    'aaa........aaa',
    '.aaaa....aaaA.',
    '...aaaaaaaaA..',
    'AAA..aaaa..AAA',
    '.AAAA....AAAA.',
    '...AAAAAAAA...',
    '.....AAAA.....',
  ]),
  // 격납고: 위에서 본 요격기
  hangar: art([
    '......bb......',
    '.....bbbB.....',
    '.....bwwB.....',
    '.....bwwB.....',
    '....bbbbBB....',
    '...bbbbbbBB...',
    '.bbbbbbbbbbBB.',
    'bbbbbbbbbbbbBB',
    'BBBB.bbbB.BBBB',
    '.....bbbB.....',
    '.....bbbB.....',
    '....bbbbBB....',
    '...BBB..BBB...',
    '......aa......',
  ]),
  // 분대: 가운데 선 분대장(호박색 조끼)과 양옆의 두 대원. 세 사람이 나란히 선 모습으로 병영(머리 하나)과 가른다
  squads: art([
    '..............',
    '.....gggg.....',
    '....gggggG....',
    '....gffffG....',
    '.gg..ffFF..gg.',
    'ggggyyyyyaggGG',
    'gffgyywyyagfFG',
    '.ff.yyyyya.fF.',
    'ggggyyyyyaggGG',
    'ggGGyyyyyaggGG',
    'ggGG.yy.aa.gGG',
    '.gG..yy.aa..gG',
    '.ee..ee.ee..ee',
    '..............',
  ]),
  // 출격 준비: 엔진 불꽃을 뿜으며 뜨는 수송기 (쌍발, 뒤 경사로의 불빛)
  launch: art([
    '......ss......',
    '.....sbbS.....',
    '.....sbbS.....',
    '....ssssSS....',
    '.ss.ssssSS.sS.',
    'swsSssssSSswSS',
    'ssssssssSSSSSS',
    'sssSssssSSssSS',
    '.SS.ssssSS.SS.',
    '.aa.seeeeS.aa.',
    '.yy.eayyae.yy.',
    '.y...ayya...y.',
    '......aa......',
    '..............',
  ]),
};

/** 본부 알림 글이 가리키는 시설 (글머리로 가린다). 없으면 null */
export function noticeFacility(text: string): NavIconId | null {
  if (text.startsWith('연구 완료')) return 'lab';
  if (text.startsWith('개량 완료') || text.startsWith('제작 완료')) return 'engineering';
  if (text.startsWith('완공')) return 'hub';
  if (text.startsWith('협약 요청 납품')) return 'engineering';
  if (text.startsWith('중단된 작전') || text.startsWith('작전 결과')) return 'ops';
  if (text.startsWith('모든 스토리 작전') || text.startsWith('협약 지역')) return 'globe';
  return null;
}

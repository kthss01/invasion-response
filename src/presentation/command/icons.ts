// 지휘소·타이틀 화면의 자체 제작 픽셀 아이콘과 조직 표장. 원작 아이콘·로고는 쓰지 않는다.
// 카툰 느낌: 단순한 실루엣, 밝은 색, 자동 굵은 외곽선(pixel.ts). 문자 하나 = 한 칸.
import type { PixelArt } from './pixel';

/** 공용 팔레트 (style.css 색 변수와 맞춘 밝은 색 + 그림자 색) */
export const PAL: Readonly<Record<string, string>> = {
  a: '#ffb547', // 호박색
  A: '#c97a1c',
  y: '#ffd166',
  w: '#f4f1e6',
  g: '#6cf08a',
  G: '#2f9e57',
  b: '#4fc3d9',
  B: '#2a6f86',
  r: '#ff5d6c',
  R: '#b8323f',
  s: '#c3ccd2',
  S: '#6c7a84',
  t: '#3ff0d2',
  T: '#1d8f7f',
  k: '#1b2a31',
  c: '#cfe9f0',
};

const art = (rows: string[]): PixelArt => ({ rows, palette: PAL });

export const ICONS = {
  // 기지 단면: 지면 아래 방 네 칸과 가운데 승강 통로
  build: art([
    '....sss....',
    '....sws....',
    'GGGGsssGGGG',
    'AAAAAsAAAAA',
    'AbbbAsAyyyA',
    'AbwbAsAywyA',
    'AAAAAsAAAAA',
    'AgwgAsAkkkA',
    'AAAAAsAAAAA',
  ]),
  ops: art([
    '...rrrrr...',
    '..rrrrrrr..',
    '.rrrwwwrrr.',
    '.rrwwRwwrr.',
    '.rrrwwwrrr.',
    '..rrrrrrr..',
    '...rrrrr...',
    '....rrr....',
    '.....r.....',
  ]),
  barracks: art([
    '...GGGGG...',
    '..GgggggG..',
    '.GgwgggggG.',
    '.GgwgggggG.',
    '.GgggggggG.',
    'GGGGGGGGGGG',
    'SSSSSSSSSSS',
    '.S.......S.',
  ]),
  engineering: art([
    '.ss.....ss.',
    '.ss.....ss.',
    '.sssssssss.',
    '..sssssss..',
    '....sSs....',
    '....sSs....',
    '....sSs....',
    '....sSs....',
    '....sss....',
  ]),
  lab: art([
    '....ccc....',
    '....ccc....',
    '....ccc....',
    '...cgggc...',
    '..cgggggc..',
    '.cggwggggc.',
    'cgggggggggc',
    '.ccccccccc.',
  ]),
  training: art([
    '.....y.....',
    '....yyy....',
    'yyyyyyyyyyy',
    '.yyyyyyyyy.',
    '..yyyyyyy..',
    '..yyyAyyy..',
    '.yyy...yyy.',
    '.yy.....yy.',
  ]),
  hangar: art([
    '.....b.....',
    '....bbb....',
    '....bwb....',
    'bbbbbbbbbbb',
    'BBBBbbbBBBB',
    '....bbb....',
    '....bbb....',
    '...bbbbb...',
  ]),
  squads: art([
    '....ggg....',
    '....GGG....',
    '.gg.www.gg.',
    '.GG..w..GG.',
    '.ww.ggg.ww.',
    '.w.ggGgg.w.',
    'ggggGGGgggg',
    'GGG.ggg.GGG',
    'GGG.GGG.GGG',
  ]),
  satellite: art([
    'ttt.....ttt',
    'tTt..s..tTt',
    'tttsssssttt',
    'tTt.sws.tTt',
    'ttt.sss.ttt',
    '.....s.....',
    '....sss....',
  ]),
  ufo: art([
    '....ttt....',
    '...twwwt...',
    '.SSSSSSSSS.',
    'SsrsssssrsS',
    '.SSSSSSSSS.',
    '..t..t..t..',
  ]),
  report: art([
    'wwwwwwwww..',
    'wkkkkkkkw..',
    'wwwwwwwww..',
    'wkkkkkwww..',
    'wwwwwrrrrr.',
    'wkkkkrRRRr.',
    'wwwwwrRRRr.',
    '.....rrrrr.',
  ]),
  medic: art([
    '....www....',
    '....wrw....',
    '..wwwrwww..',
    '..wrrrrrw..',
    '..wwwrwww..',
    '....wrw....',
    '....www....',
  ]),
} satisfies Record<string, PixelArt>;

export type IconId = keyof typeof ICONS;

/**
 * 조직 표장 [잠정, 자체 디자인]: 방패 안의 행성과 궤도 띠, 위의 별, 아래의 겹 갈매기 표식.
 * 원작 조직 로고와 다른 형태·배색으로 그렸다.
 */
export const EMBLEM: PixelArt = art([
  '.AAAAAAAAAAAAAAA.',
  'AkkkkkkkykkkkkkkA',
  'AkkkkkkyyykkkkkkA',
  'AkkkkkkkykkkkkkkA',
  'AkkkkkbbbbbkkkkkA',
  'AkkkbbggbbbbbkkkA',
  'AkkbbbgggbbgbbkkA',
  'AaaaaaaaaaaaaaaaA',
  'AkkbbbbbggggbbkkA',
  'AkkkbbbbbggbbkkkA',
  'AkkkkkbbbbbkkkkkA',
  '.AkkkkkkkkkkkkkA.',
  '.AkkaakkkkkaakkA.',
  '..AkkaakkkaakkA..',
  '...AkkaakaakkA...',
  '....AkkaaakkA....',
  '.....AkkakkA.....',
  '......AkkkA......',
  '.......AAA.......',
]);

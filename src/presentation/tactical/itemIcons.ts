// 소형 장비 픽셀 아이콘 (12×12, 굵은 외곽선의 살짝 카툰 느낌). 아이템 바 칸에 쓴다.

const PALETTE: Record<string, string> = {
  k: '#11161a', // 외곽선
  g: '#5f8f3e', // 수류탄 몸체
  G: '#8cc35a',
  y: '#d9c14a', // 안전핀·손잡이
  p: '#7d4bd1', // 투척탄 (외계)
  P: '#c79bff',
  m: '#e6e9ec', // 구급 키트 상자
  r: '#e0393e',
  s: '#7b8790', // 연막통
  S: '#b4c0c8',
  w: '#e8f5ea', // 연기
  c: '#4fc3f7', // 자극제 약물
  C: '#bde9ff',
  q: '#9aa3ab',
  l: '#b9e08a', // 억제제 약제
  L: '#5f8a4a',
  a: '#7ff0ff', // 감지기 화면
  n: '#34558f', // 방탄 방패 (군청)
  N: '#5b7fc0',
  v: '#6d4659', // 갑주 방패 (껍질)
  V: '#99708a',
  o: '#e8dbb6', // 뼈색 띠
};

const ICONS: Record<string, string[]> = {
  grenade: [
    '....kkk.....',
    '...kyyyk....',
    '...kykkyk...',
    '...kkkkkk...',
    '..kGGgggk...',
    '.kGGgggggk..',
    '.kGgkgkggk..',
    '.kggggggkk..',
    '.kgkgkgggk..',
    '.kggggggk...',
    '..kkggggk...',
    '....kkkk....',
  ],
  alien_grenade: [
    '.....kk.....',
    '....kPPk....',
    '...kPPPpk...',
    '..kPPppppk..',
    '.kPPppPppk..',
    '.kPppPPppkk.',
    '.kppPPPpppk.',
    '.kpppPpppk..',
    '..kppppppk..',
    '...kppppk...',
    '....kkkk....',
    '............',
  ],
  flashbang: [
    '.y...ww...y.',
    '..y.kkkk.y..',
    '....kyyk....',
    '...kkkkkk...',
    'y..kSSSsk..y',
    '...kwwwwk...',
    'y..kSSSsk..y',
    '...kSSSsk...',
    '...kwwwwk...',
    '..ykSSSsky..',
    '.y.kkkkkk.y.',
    '............',
  ],
  reflex_stim: [
    '............',
    '..kkkkkkk...',
    '.kGGGGGGGk..',
    '.kkkkkkkkk..',
    '..kGGGGGk...',
    '..kGwGwGk...',
    '..kGGwGGk...',
    '..kGwGwGk...',
    '..kggggGk...',
    '..kggggGk...',
    '..kkkkkkk...',
    '............',
  ],
  thrust_pack: [
    '..kkk..kkk..',
    '.kSSskkSSsk.',
    '.kSsskkSssk.',
    '.kSsskkSssk.',
    '.kSsskkSssk.',
    '.kkkkkkkkkk.',
    '..kqk..kqk..',
    '..yyy..yyy..',
    '..yry..yry..',
    '..yry..yry..',
    '...r....r...',
    '............',
  ],
  stun_device: [
    '....c..c....',
    '...kC..Ck...',
    '...kckkck...',
    '...kkkkkk...',
    '...kqqqqk...',
    '...kqyyqk...',
    '...kqqqqk...',
    '....kqqk....',
    '....kqqk....',
    '....kqqk....',
    '....kkkk....',
    '............',
  ],
  stealth_smoke: [
    '.ww....ww...',
    'wwww..wwww..',
    '.wwwwwwww...',
    '...wkkkw....',
    '...kSSSk....',
    '...kSssk....',
    '...kyyyk....',
    '...kSssk....',
    '...kSssk....',
    '...kSssk....',
    '...kkkkk....',
    '............',
  ],
  brood_inhibitor: [
    '....kkkk....',
    '....kSSk....',
    '...kkkkkk...',
    '..kmmmmmmk..',
    '..kmllllmk..',
    '..kllLLllk..',
    '..klLllLlk..',
    '..kllLLllk..',
    '..klLllLlk..',
    '..kllllllk..',
    '..kkkkkkkk..',
    '............',
  ],
  deploy_plate: [
    '............',
    'kkkkkkkkkkkk',
    'kSSSkSSkSSSk',
    'kSmSkSSkSmSk',
    'kSSSkSSkSSSk',
    'kSssksskssSk',
    'kSssksskssSk',
    'kSssksskssSk',
    'kSmskssksmSk',
    'kkkkkkkkkkkk',
    '..kqk..kqk..',
    '.kkkk..kkkk.',
  ],
  riot_shield: [
    '..kkkkkkkk..',
    '.kNNNNNNNNk.',
    '.kNkkkkkknk.',
    '.kNkCaaaknk.',
    '.kNkkkkkknk.',
    '.kNnnnnnnnk.',
    '.kmmmmmmmmk.',
    '.kmmmmmmmmk.',
    '.kNnnnnnnnk.',
    '.kNnnnnnnnk.',
    '.kqnnnnnnqk.',
    '..kkkkkkkk..',
  ],
  carapace_shield: [
    '.ko......ok.',
    '.kokkkkkkok.',
    '.kVVVVVVVVk.',
    '.kVkkkkkkvk.',
    '.kVkPpppkvk.',
    '.kVkkkkkkvk.',
    '.kookookook.',
    '.kVvkVvkVvk.',
    '.kVvkVvkVvk.',
    '..kvkVvkvk..',
    '...kkVvkk...',
    '.....kk.....',
  ],
  mimic_sensor: [
    '.....kk.....',
    '.....kqk....',
    '....kkkk....',
    '..kkkkkkkk..',
    '.kaaaaaaaak.',
    '.kakkkkkkak.',
    '.kakaakkkak.',
    '.kakaakrkak.',
    '.kakkkkkkak.',
    '.kaaaaaaaak.',
    '..kkkkkkkk..',
    '....kqqk....',
  ],
  medkit: [
    '....kkkk....',
    '...k....k...',
    '.kkkkkkkkkk.',
    'kmmmmmmmmmmk',
    'kmmmmrrmmmmk',
    'kmmmmrrmmmmk',
    'kmmrrrrrrmmk',
    'kmmrrrrrrmmk',
    'kmmmmrrmmmmk',
    'kmmmmrrmmmmk',
    'kmmmmmmmmmmk',
    '.kkkkkkkkkk.',
  ],
  combat_stim: [
    '..........kk',
    '.........kqk',
    '........kqk.',
    '.......kCk..',
    '......kCck..',
    '.....kCcck..',
    '....kCcck...',
    '...kCcck....',
    '..kkcck.....',
    '.kqkkk......',
    'kqk.........',
    'kk..........',
  ],
};

const UNKNOWN = [
  '............',
  '.kkkkkkkkkk.',
  '.kqqqqqqqqk.',
  '.kqqkkkkqqk.',
  '.kqkqqqqkqk.',
  '.kqqqqqkqqk.',
  '.kqqqqkqqqk.',
  '.kqqqkqqqqk.',
  '.kqqqqqqqqk.',
  '.kqqqkqqqqk.',
  '.kkkkkkkkkk.',
  '............',
];

/** 장비 아이콘 캔버스 (scale 배 크기). 모르는 장비는 물음표 상자 */
export function itemIcon(itemId: string, scale = 2): HTMLCanvasElement {
  const rows = ICONS[itemId] ?? UNKNOWN;
  const c = document.createElement('canvas');
  c.width = 12 * scale;
  c.height = 12 * scale;
  const x = c.getContext('2d')!;
  for (let y = 0; y < rows.length; y++) {
    for (let i = 0; i < rows[y].length; i++) {
      const col = PALETTE[rows[y][i]];
      if (!col) continue;
      x.fillStyle = col;
      x.fillRect(i * scale, y * scale, scale, scale);
    }
  }
  return c;
}

/** 아이콘이 있는 장비인가 (검증용) */
export function hasItemIcon(itemId: string): boolean {
  return itemId in ICONS;
}

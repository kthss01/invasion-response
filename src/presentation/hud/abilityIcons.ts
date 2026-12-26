// 능력 아이콘 (07 문서 9.1): 12×12 자체 픽셀 글리프. 원작 아이콘을 따라 하지 않는다.
// 10×10 기본 도안 20여 개에 보조 표식(+, 2, 빠름)을 겹치고 1px 검은 외곽선을 둘러 카툰 느낌을 낸다.
// 아이콘 ID 는 classes.ts AbilityDef.icon. 모르는 ID 는 null (호출 쪽이 글자로 대신한다).

/** 색 글자: # 밝은 회백, a 호박, r 빨강, g 초록, b 하늘, y 노랑, d 짙은 회색, . 빈칸 */
const PALETTE: Record<string, string> = {
  '#': '#e4ebe6',
  a: '#ffb547',
  r: '#ff5d6c',
  g: '#6cf08a',
  b: '#7fd4ff',
  y: '#ffd166',
  d: '#7d8892',
  p: '#a08cff', // 아군 감응 (enhanced/psiFx.ts 와 같은 계열)
  w: '#e9e5ff',
};

const BASES: Record<string, string[]> = {
  rocket: ['..........', '..........', '.d........', '.dd####...', 'rdd######.', 'rdd#######', 'rdd######.', '.dd####...', '.d........', '..........'],
  blast: ['....a.....', '.a..aa..a.', '..aaaaaa..', '.aayyyyaa.', 'aayyyyyyaa', '.ayyyyyya.', '..ayyyyaa.', '.aa.aa..a.', '.a...a....', '..........'],
  burst: ['..........', '.aa.aa.aa.', '.##.##.##.', '.##.##.##.', '.##.##.##.', '.##.##.##.', '.dd.dd.dd.', '.dd.dd.dd.', '..........', '..........'],
  twin: ['..........', '..aa..aa..', '..##..##..', '..##..##..', '..##..##..', '..##..##..', '..dd..dd..', '..dd..dd..', '..........', '..........'],
  ammo: ['....aa....', '...a##a...', '...dddd...', '...d##d...', '...d##d...', '...d##d...', '...d##d...', '...d##d...', '...dddd...', '..........'],
  reload: ['...####...', '.##....#..', '.#.....###', '#.......#.', '#.........', '#........#', '#........#', '.#......#.', '..##..##..', '....##....'],
  crosshair: ['....##....', '..######..', '.#..##..#.', '.#......#.', '####..####', '####..####', '.#......#.', '.#..##..#.', '..######..', '....##....'],
  scope: ['..bbbbbb..', '.b......b.', 'b...##...b', 'b...##...b', 'b.######.b', 'b.######.b', 'b...##...b', 'b...##...b', '.b......b.', '..bbbbbb..'],
  pierce: ['...d...d..', '...d...d..', '...d...d#.', '##########', '##########', '...d...d#.', '...d...d..', '...d...d..', '..........', '..........'],
  heart: ['.rr....rr.', 'rrrr..rrrr', 'rr#rrrrrrr', 'rrrrrrrrrr', 'rrrrrrrrrr', '.rrrrrrrr.', '..rrrrrr..', '...rrrr...', '....rr....', '..........'],
  medic: ['..........', '...####...', '...#rr#...', '.###rr###.', '.#rrrrrr#.', '.#rrrrrr#.', '.###rr###.', '...#rr#...', '...####...', '..........'],
  smoke: ['..........', '...###....', '..#####...', '.#######..', '..##d####.', '.####dd###', '#########.', '.######...', '..........', '..........'],
  shield: ['.########.', '.#bbbbbb#.', '.#bbbbbb#.', '.#bbbbbb#.', '.#bbbbbb#.', '..#bbbb#..', '..#bbbb#..', '...#bb#...', '....##....', '..........'],
  sprint: ['..........', '##..##....', '.##..##...', '..##..##..', '...##..##.', '...##..##.', '..##..##..', '.##..##...', '##..##....', '..........'],
  star: ['....yy....', '....yy....', '...yyyy...', 'yyyyyyyyyy', '.yyyyyyyy.', '..yyyyyy..', '..yyyyyy..', '.yyy..yyy.', '.yy....yy.', '..........'],
  flag: ['.#........', '.#yyyyyy..', '.#yyyyy...', '.#yyyyyy..', '.#........', '.#........', '.#........', '.#........', '###.......', '..........'],
  skull: ['..######..', '.########.', '##..##..##', '##..##..##', '##########', '.###..###.', '..######..', '..#.##.#..', '..........', '..........'],
  bolt: ['.....yyy..', '....yyy...', '...yyy....', '..yyyyyy..', '.....yy...', '....yy....', '...yy.....', '..yy......', '.y........', '..........'],
  flame: ['....r.....', '...rr..r..', '..rrr.rr..', '..rraarr..', '.rraaaarr.', '.raayyaar.', '.raayyaar.', '..raaaar..', '...rrrr...', '..........'],
  drop: ['....g.....', '....g.....', '...ggg....', '...ggg....', '..ggggg...', '.ggg#ggg..', '.gg#gggg..', '.ggggggg..', '..ggggg...', '..........'],
  pellets: ['......a...', '.........a', '....a.....', '###...a...', '####....a.', '###...a...', '....a.....', '.........a', '......a...', '..........'],
  cone: ['........a.', '......aaa.', '....aaaaa.', '###aaaaaa.', '####aaaaa.', '###aaaaaa.', '....aaaaa.', '......aaa.', '........a.', '..........'],
  pin: ['...rrrr...', '..rrrrrr..', '...rrrr...', '....##....', '....##....', '....##....', '....#.....', '....#.....', '..........', '..........'],
  person: ['...##.....', '...##.....', '..####....', '.######...', '.#.##.#...', '...##.....', '..#..#....', '..#..#....', '.##..##...', '..........'],
  arrow: ['..........', '.....#....', '.....##...', '#########.', '##########', '#########.', '.....##...', '.....#....', '..........', '..........'],
  // 의무병 강화 계열 (결정 45): 겹 계급장 + 네 모서리 오라 / 주사기 / 신호를 쏘는 조준점 / 치켜든 주먹
  chevrons: ['b........b', '.b..yy..b.', '...yyyy...', '..yy..yy..', '.yy....yy.', '....yy....', '...yyyy...', '..yy..yy..', '.byy..yyb.', 'b........b'],
  syringe: ['..........', '#.######..', '###yyyy#..', '###yyyy###', '###yyyy#..', '#.######..', '..........', '..........', '..........', '..........'],
  broadcast: ['......bb..', '........b.', '.....bb..b', '.......b.b', '..rr...b.b', '.r..r.....', 'rr.#.rr...', '.r..r.....', '..rr......', '..........'],
  fist: ['..........', '.#d#d#d#..', '.#######..', '##d#####..', '########..', '.#######..', '..#####...', '..#####...', '..ddddd...', '..ddddd...'],
  // 유전자 강화 (강화 병사 09): 뇌 / 눈 / 손(피부) / 다리. 심장은 위의 heart 를 쓴다
  brain: ['..........', '..bbb.bb..', '.bb#bb#bb.', 'bb#bbb#bbb', 'b##b#bb##b', 'bbb#b#bbbb', '.bb##b#bb.', '..bbb#bb..', '....#d....', '....dd....'],
  eye: ['..........', '..........', '...####...', '.##bbbb##.', '##bbddbb##', '##bbddbb##', '.##bbbb##.', '...####...', '..........', '..........'],
  hand: ['...#.#....', '.#.#.#.#..', '.#.#.#.#..', '.#.#.#.#..', '.#######.#', '.#######.#', '.########.', '.#######..', '..#####...', '..#####...'],
  leg: ['..####....', '..####....', '..#####...', '...####...', '...###....', '...###....', '...###....', '...####...', '...######.', '...ddddddd'],
  // 호위 드론 (뱀서 전환 전술): 네 날개 기체
  drone: ['bb......bb', 'bdb....bdb', '.bdd##ddb.', '...####...', '...#aa#...', '...#aa#...', '...####...', '.bdd##ddb.', 'bdb....bdb', 'bb......bb'],
  // 광역 전술 (뱀서 전환, 결정 100): 떨어지는 포탄 / 도는 불줄기 / 꺾인 번개 / 굵은 광선 / 지뢰 / 미사일 셋 / 눈 결정 / 말려드는 덫 / 네 방향 사격 / 도는 화살과 장비
  tacShell: ['#....#....', '.#....#...', '..dd...dd.', '..d##..d##', '...###..##', '....##....', '..a....a..', '.aya..aya.', 'aayyaayyaa', '.aaaaaaaa.'],
  tacFlame: ['.....rr...', '....raar..', '.....ryar.', '......ar..', '.r..##....', 'rar.##....', 'rya.....r.', '.rarr.rrar', '..rayyyar.', '...rrrrr..'],
  tacArc: ['bb........', '.bbb......', '...bb.....', '..bb......', '.bb###....', '.....##b..', '....##bb..', '...##...bb', '....bbbbb.', '......bb..'],
  tacLance: ['........gg', '.......ggg', '......g#g.', '.....g#g..', '....g#g...', '...g#g....', '..g#g.....', 'dd#g......', 'ddd.......', '.dd.......'],
  tacMine: ['....aa....', '....aa....', '...dddd...', '.########.', '##########', 'dddddddddd', '..........', '.a..aa..a.', 'a........a', '..........'],
  tacSeeker: ['...##...##', '..d##..d##', '.d..d.d...', 'a..a......', '......##..', '.....d##..', '....d.....', '...a....##', '.......d##', '.....aad..'],
  tacCryo: ['....bb....', '.b..bb..b.', '..b.bb.b..', '...b##b...', 'bbb####bbb', 'bbb####bbb', '...b##b...', '..b.bb.b..', '.b..bb..b.', '....bb....'],
  tacWell: ['..bbbbbb..', '.b......b.', 'b..bbbb..b', 'b.b....b.b', 'b.b.##.b.b', 'b.b.##...b', 'b.b.....b.', 'b..bbbbb..', '.b........', '..bbbbbb..'],
  tacJoint: ['a...aa...a', '.a..aa..a.', '..a....a..', '....##....', 'aa.####.aa', 'aa.####.aa', '....##....', '..a....a..', '.a..aa..a.', 'a...aa...a'],
  tacGear: ['..####....', '.#....#.#.', '#......##.', '#..gg.###.', '..gggg....', '..gggg....', '.###gg..#.', '.##.....#.', '.#.#...#..', '....###...'],
  // 지원 화기와 강화 (19 문서 5.1절): 불타는 바닥 / 부채꼴 파편 / 공격기와 탄착 줄 / 연막통과 구름 / 신호기 / 조준 고리 / 자석 / 긴 탄창 / 군화
  tacFire: ['......dd..', '.....d##..', '....r.....', '.r..rr..r.', '.rr.rar.rr', 'rarrraarar', 'raayyaayar', 'rayyyyyyar', '.rrrrrrrr.', '..........'],
  tacFan: ['.......a..', '.....a...a', '.g.a...a..', 'gg...a....', 'gg.a...a.a', 'gg...a....', '.g.a...a..', '.d...a...a', 'd.d....a..', '..........'],
  tacStrafe: ['...#......', '...##.....', '#..###....', '#########b', '#..###....', '...##.....', '...#......', '..........', 'a.a.a.a.a.', '..........'],
  tacGas: ['...###....', '..#####.#.', '.#########', '.####.####', '..##.g.##.', '....ggg...', '....dgd...', '....ggg...', '....ggg...', '..........'],
  tacDecoy: ['y........y', '.y..rr..y.', 'y..rrrr..y', '.y..rr..y.', 'y...##...y', '....##....', '....##....', '...####...', '..dddddd..', '..........'],
  tacSnipe: ['...####...', '..#....#..', '.#..rr..#.', '#...rr...#', '#.rr..rr.#', '#.rr..rr.#', '#...rr...#', '.#..rr..#.', '..#....#..', '...####...'],
  tacMagnet: ['....bb....', '.rr.bb.rr.', '.rr....rr.', '.##....##.', '.##....##.', '.##....##.', '.###..###.', '..######..', '...####...', '..........'],
  tacMag: ['..aaaa....', '..d##d....', '..d##d....', '..d###d...', '...d##d...', '...d###d..', '....d##d..', '....d###d.', '.....dddd.', '..........'],
  tacBoot: ['..bbbb....', '..bbbb....', '..bbbb....', '..bbbb....', '..bbbbb...', '..bbbbbbb.', '..bbbbbbbb', '..bbbbbbbb', '..dddddddd', '..........'],
  // 감응병 (09 강화 병사): 터지는 육각 / 솟는 갈매기 팔각 / 가시 고리 / 돔 / 내려오는 화살표 / 찢어진 틈
  psiRupture: ['...pppp...', '..p....p..', '.p..w...p.', 'p..www...p', 'p.wwwwww.p', 'p..www.w.p', '.p..w...p.', '..p....p..', '...pppp...', '..........'],
  psiCourage: ['..pppppp..', '.p......p.', 'p...ww...p', 'p..wwww..p', 'p.ww..ww.p', 'p...ww...p', 'p..wwww..p', 'p.ww..ww.p', '.p......p.', '..pppppp..'],
  psiDread: ['p...pp...p', '.p.pppp.p.', '..pp..pp..', '.pp.ww.pp.', 'pp.wwww.pp', 'pp.wwww.pp', '.pp.ww.pp.', '..pp..pp..', '.p.pppp.p.', 'p...pp...p'],
  psiWard: ['..........', '...pppp...', '..pwp..p..', '.pw..p..p.', 'pw..p.p..p', 'p..p...p.p', 'p.p.ww..pp', 'p...ww...p', 'pppppppppp', '..........'],
  psiDominate: ['...pppp...', '...pwwp...', '...pwwp...', '.pppwwppp.', '..pwwwwp..', '...pwwp...', '....pp....', '.b......b.', '..bb..bb..', '....bb....'],
  psiRift: ['....ww....', '...wpw....', '...wpw..p.', '.p.wppw.p.', 'p.wpdpw..p', 'p.wpdpw.p.', '.p.wppw.p.', '...wpw....', '....wpw...', '....ww....'],
  // 기갑병: 철 주먹 / 방사구와 불 / 어깨 발사기 / 수리 안개 / 기뢰 / 코일
  mechFist: ['..........', 'bb.######.', '...######d', 'bb.##d#d##', '...##d#d##', 'bb.##d#d##', '...######d', 'bb.######.', '...dddd...', '..........'],
  mechFlame: ['..........', '......r.r.', 'dd...raar.', '#####ayyar', '#####yyyyr', '#####ayyar', 'dd...raar.', 'dd....r.r.', '..........', '..........'],
  mechGrenade: ['......aa..', '.....ayya.', '.....ayya.', '......aa..', '....d.....', '..d.......', '.####.....', '######....', '######....', '.dddd.....'],
  mechMist: ['..........', '...bbb....', '..b###bb..', '.b#####gb.', 'b#####ggg.', 'b######gb.', '.b#####bb.', '..bbbbb...', '..........', '..........'],
  mechMine: ['....bb....', '....bb....', '...dddd...', '..######..', '.########.', 'd##bbbb##d', '.########.', 'd.dddddd.d', 'd........d', '..........'],
  mechShock: ['b...##...b', '.b..##..b.', '..b.dd.b..', '...bddb...', '##dd##dd##', '##dd##dd##', '...bddb...', '..b.dd.b..', '.b..##..b.', 'b...##...b'],
  // 돌격 반격 충격 (결정 54): 몸을 중심으로 퍼지는 충격 고리
  ring: ['..........', '...####...', '..#....#..', '.#..aa..#.', '.#.aaaa.#.', '.#.aaaa.#.', '.#..aa..#.', '..#....#..', '...####...', '..........'],
};

/** 보조 표식 (오른쪽 아래에 겹친다) */
const BADGES: Record<string, string[]> = {
  plus: ['.g.', 'ggg', '.g.'],
  two: ['yyy', '..y', 'yyy', 'y..', 'yyy'],
  fast: ['y.y.', '.y.y', 'y.y.'],
};

interface IconSpec {
  base: string;
  badge?: keyof typeof BADGES;
  /** 색 바꾸기 [원래 글자, 새 글자] */
  tint?: [string, string];
  /** 진화한 지원 화기: 네 모서리에 금색 꺾쇠를 두른다 */
  gold?: true;
}

/** 아이콘 ID → 도안 (07 문서 4절 표의 아이콘 열) */
const ICONS: Record<string, IconSpec> = {
  acid: { base: 'drop' },
  tacShell: { base: 'tacShell' },
  tacFlame: { base: 'tacFlame' },
  tacArc: { base: 'tacArc' },
  tacLance: { base: 'tacLance' },
  tacMine: { base: 'tacMine' },
  tacSeeker: { base: 'tacSeeker' },
  tacCryo: { base: 'tacCryo' },
  tacWell: { base: 'tacWell' },
  tacJoint: { base: 'tacJoint' },
  tacGear: { base: 'tacGear' },
  tacFire: { base: 'tacFire' },
  tacFan: { base: 'tacFan' },
  tacStrafe: { base: 'tacStrafe' },
  tacGas: { base: 'tacGas' },
  tacDecoy: { base: 'tacDecoy' },
  tacSnipe: { base: 'tacSnipe' },
  tacRate: { base: 'burst', badge: 'fast' },
  tacBoot: { base: 'tacBoot', badge: 'fast' },
  tacMagnet: { base: 'tacMagnet' },
  tacMag: { base: 'tacMag', badge: 'plus' },
  tacBlast: { base: 'blast', badge: 'plus' },
  // 진화 열한 가지 (ComboId): 원래 지원 화기의 그림에 금색 꺾쇠
  'evo-saturation': { base: 'tacShell', gold: true },
  'evo-swarm': { base: 'tacSeeker', gold: true },
  'evo-stormDrone': { base: 'drone', gold: true },
  'evo-minefield': { base: 'tacMine', gold: true },
  'evo-firestorm': { base: 'tacFire', gold: true },
  'evo-prism': { base: 'tacFan', gold: true },
  'evo-crossStrafe': { base: 'tacStrafe', gold: true },
  'evo-absoluteZero': { base: 'tacGas', gold: true },
  'evo-bulwark': { base: 'ring', gold: true },
  'evo-decoy': { base: 'tacDecoy', gold: true },
  'evo-drillLine': { base: 'tacSnipe', gold: true },
  'gene-brain': { base: 'brain' },
  'gene-eyes': { base: 'eye' },
  'gene-heart': { base: 'heart' },
  'gene-skin': { base: 'hand' },
  'gene-legs': { base: 'leg' },
  'gene-mind_wall': { base: 'brain', tint: ['#', 'd'] },
  'gene-mind_recoil': { base: 'brain', tint: ['#', 'r'] },
  'gene-tracking_eye': { base: 'eye', tint: ['b', 'g'] },
  'gene-far_eye': { base: 'eye', tint: ['b', 'y'] },
  'gene-second_heart': { base: 'heart', badge: 'plus' },
  'gene-battle_rush': { base: 'heart', tint: ['r', 'a'] },
  'gene-sensing_skin': { base: 'hand', badge: 'fast' },
  'gene-camo_skin': { base: 'hand', tint: ['#', 'd'] },
  'gene-spring_legs': { base: 'leg', badge: 'fast' },
  'gene-marrow_legs': { base: 'leg', badge: 'plus' },
  adrenaline: { base: 'bolt', tint: ['y', 'r'] },
  ammo: { base: 'ammo' },
  barrage: { base: 'rocket', badge: 'two' },
  belt: { base: 'burst', tint: ['a', 'y'] },
  blast: { base: 'blast' },
  brace: { base: 'shield', tint: ['b', 'd'] },
  breach: { base: 'arrow', tint: ['#', 'a'] },
  bulwark: { base: 'shield' },
  burst: { base: 'burst' },
  carry: { base: 'person', badge: 'plus' },
  chain: { base: 'bolt', badge: 'two' },
  'close-fire': { base: 'pellets', tint: ['a', 'r'] },
  'command-aura': { base: 'chevrons' },
  counter: { base: 'ring' },
  cone: { base: 'cone' },
  crosshair: { base: 'crosshair' },
  drone: { base: 'drone' },
  dodge: { base: 'sprint', tint: ['#', 'b'] },
  execute: { base: 'skull', tint: ['#', 'r'] },
  finisher: { base: 'skull' },
  firestorm: { base: 'flame', badge: 'two' },
  fury: { base: 'flame' },
  guard: { base: 'shield', tint: ['b', 'g'] },
  'heal-plus': { base: 'medic', badge: 'plus' },
  heart: { base: 'heart' },
  'last-stand': { base: 'shield', tint: ['b', 'r'] },
  lifeline: { base: 'heart', badge: 'plus' },
  mark: { base: 'crosshair', tint: ['#', 'r'] },
  medic: { base: 'medic' },
  morale: { base: 'fist', tint: ['#', 'a'] },
  pellets: { base: 'pellets' },
  pierce: { base: 'pierce' },
  pin: { base: 'pin' },
  plate: { base: 'shield', tint: ['b', '#'] },
  priority: { base: 'star' },
  'quick-heal': { base: 'medic', badge: 'fast' },
  rally: { base: 'flag' },
  reach: { base: 'arrow', tint: ['#', 'g'] },
  reload: { base: 'reload' },
  rocket: { base: 'rocket' },
  'rocket-2': { base: 'rocket', badge: 'two' },
  scope: { base: 'scope' },
  shelter: { base: 'smoke', tint: ['d', 'b'] },
  'psi-rupture': { base: 'psiRupture' },
  'psi-courage': { base: 'psiCourage' },
  'psi-dread': { base: 'psiDread' },
  'psi-ward': { base: 'psiWard' },
  'psi-dominate': { base: 'psiDominate' },
  'psi-rift': { base: 'psiRift' },
  'mech-charge-punch': { base: 'mechFist' },
  'mech-flamer': { base: 'mechFlame' },
  'mech-grenade': { base: 'mechGrenade' },
  'mech-repair-mist': { base: 'mechMist' },
  'mech-mines': { base: 'mechMine' },
  'mech-shock': { base: 'mechShock' },
  shock: { base: 'bolt', tint: ['y', 'b'] },
  smoke: { base: 'smoke' },
  'smoke-plus': { base: 'smoke', badge: 'plus' },
  spearhead: { base: 'arrow', tint: ['#', 'y'] },
  sprint: { base: 'sprint' },
  'sprint-fire': { base: 'sprint', tint: ['#', 'a'], badge: 'fast' },
  stagger: { base: 'crosshair', tint: ['#', 'b'] },
  steady: { base: 'scope', tint: ['b', 'g'] },
  stim: { base: 'syringe', badge: 'fast' },
  suppress: { base: 'burst', tint: ['#', 'r'] },
  swift: { base: 'reload', badge: 'fast' },
  'target-share': { base: 'broadcast' },
  twin: { base: 'twin' },
};

export const ICON_SIZE = 12;
/** 진화의 금색 (shift.css 의 --evo 와 같다) */
const GOLD = '#ffd75e';

/** 아이콘 ID → 12×12 색 격자 (null = 빈칸). 모르는 ID 면 null. 순수 함수라 테스트할 수 있다 */
export function iconPixels(id: string): (string | null)[][] | null {
  const spec = ICONS[id];
  const base = spec ? BASES[spec.base] : undefined;
  if (!spec || !base) return null;
  const grid: (string | null)[][] = Array.from({ length: ICON_SIZE }, () => Array<string | null>(ICON_SIZE).fill(null));
  const put = (rows: string[], ox: number, oy: number) => {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        let ch = row[x];
        if (ch === '.') continue;
        if (spec.tint && ch === spec.tint[0]) ch = spec.tint[1];
        const gy = oy + y;
        const gx = ox + x;
        if (gy >= 0 && gy < ICON_SIZE && gx >= 0 && gx < ICON_SIZE) grid[gy][gx] = PALETTE[ch] ?? null;
      }
    });
  };
  put(base, 1, 1);
  if (spec.badge) {
    const b = BADGES[spec.badge];
    const w = b[0].length;
    // 표식 자리를 먼저 비워(외곽선이 생기도록) 아이콘과 구분한다
    for (let y = ICON_SIZE - 1 - b.length - 1; y < ICON_SIZE; y++) for (let x = ICON_SIZE - 1 - w - 1; x < ICON_SIZE; x++) grid[y][x] = null;
    put(b, ICON_SIZE - 1 - w, ICON_SIZE - 1 - b.length);
  }
  // 1px 검은 외곽선 (카툰)
  const out = grid.map((r) => r.slice());
  for (let y = 0; y < ICON_SIZE; y++) {
    for (let x = 0; x < ICON_SIZE; x++) {
      if (grid[y][x]) continue;
      const n = [grid[y - 1]?.[x], grid[y + 1]?.[x], grid[y][x - 1], grid[y][x + 1]];
      if (n.some((c) => c)) out[y][x] = '#000000';
    }
  }
  // 진화: 네 모서리에 금색 꺾쇠를 두른다 (그림은 가리지 않는다)
  if (spec.gold) {
    const last = ICON_SIZE - 1;
    for (const [cx, cy] of [[0, 0], [last, 0], [0, last], [last, last]]) {
      for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]]) {
        const [x, y] = [cx === 0 ? dx : last - dx, cy === 0 ? dy : last - dy];
        if (!grid[y][x]) out[y][x] = GOLD;
      }
    }
  }
  return out;
}

export function knownIcon(id: string): boolean {
  return id in ICONS;
}

const cache = new Map<string, HTMLCanvasElement | null>();

/** 아이콘을 그린 원본 캔버스 (한 번 굽고 재사용). 모르는 ID 면 null */
function iconSource(id: string): HTMLCanvasElement | null {
  if (cache.has(id)) return cache.get(id) ?? null;
  const px = iconPixels(id);
  let canvas: HTMLCanvasElement | null = null;
  if (px) {
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = ICON_SIZE;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      px.forEach((row, y) =>
        row.forEach((c, x) => {
          if (!c) return;
          ctx.fillStyle = c;
          ctx.fillRect(x, y, 1, 1);
        }),
      );
    }
  }
  cache.set(id, canvas);
  return canvas;
}

/** DOM 에 넣을 아이콘 캔버스 (새 요소). 모르는 ID 면 null */
export function abilityIconCanvas(id: string): HTMLCanvasElement | null {
  const src = iconSource(id);
  if (!src) return null;
  const c = document.createElement('canvas');
  c.width = c.height = ICON_SIZE;
  c.className = 'sb-ab-icon';
  c.setAttribute('aria-hidden', 'true');
  c.getContext('2d')?.drawImage(src, 0, 0);
  return c;
}

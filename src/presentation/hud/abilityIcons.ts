// 능력 아이콘 (07 문서 9.1): 12×12 자체 픽셀 글리프. 원작 아이콘을 따라 하지 않는다.
// 10×10 기본 도안에 보조 표식(+, 2, 빠름)을 겹치고 1px 검은 외곽선을 둘러 카툰 느낌을 낸다.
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
  flag: ['.#........', '.#yyyyyy..', '.#yyyyy...', '.#yyyyyy..', '.#........', '.#........', '.#........', '.#........', '###.......', '..........'],
  skull: ['..######..', '.########.', '##..##..##', '##..##..##', '##########', '.###..###.', '..######..', '..#.##.#..', '..........', '..........'],
  bolt: ['.....yyy..', '....yyy...', '...yyy....', '..yyyyyy..', '.....yy...', '....yy....', '...yy.....', '..yy......', '.y........', '..........'],
  flame: ['....r.....', '...rr..r..', '..rrr.rr..', '..rraarr..', '.rraaaarr.', '.raayyaar.', '.raayyaar.', '..raaaar..', '...rrrr...', '..........'],
  drop: ['....g.....', '....g.....', '...ggg....', '...ggg....', '..ggggg...', '.ggg#ggg..', '.gg#gggg..', '.ggggggg..', '..ggggg...', '..........'],
  pellets: ['......a...', '.........a', '....a.....', '###...a...', '####....a.', '###...a...', '....a.....', '.........a', '......a...', '..........'],
  cone: ['........a.', '......aaa.', '....aaaaa.', '###aaaaaa.', '####aaaaa.', '###aaaaaa.', '....aaaaa.', '......aaa.', '........a.', '..........'],
  pin: ['...rrrr...', '..rrrrrr..', '...rrrr...', '....##....', '....##....', '....##....', '....#.....', '....#.....', '..........', '..........'],
  arrow: ['..........', '.....#....', '.....##...', '#########.', '##########', '#########.', '.....##...', '.....#....', '..........', '..........'],
  // 의무병 자극제: 주사기
  syringe: ['..........', '#.######..', '###yyyy#..', '###yyyy###', '###yyyy#..', '#.######..', '..........', '..........', '..........', '..........'],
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
  // 돌격병 (19 문서 2.3): 굵은 탄이 줄을 꿰뚫음 / 산탄 탄피 셋 / 네 방향 부채 / 불 부채 / 고리 안의 동료
  slug: ['..........', '....d..d..', '....d..d..', 'aa.#####..', 'aaa######y', 'aaa######y', 'aa.#####..', '....d..d..', '....d..d..', '..........'],
  shells: ['..........', '.rr.rr.rr.', '.rr.rr.rr.', '.rr.rr.rr.', '.rr.rr.rr.', '.rr.rr.rr.', '.yy.yy.yy.', '.yy.yy.yy.', '..........', '..........'],
  sweep: ['...aaaa...', '....aa....', 'a...aa...a', 'aa......aa', 'aaa.##.aaa', 'aaa.##.aaa', 'aa......aa', 'a...aa...a', '....aa....', '...aaaa...'],
  dragon: ['.......rr.', '.....rraa.', '...rraayr.', '###aayyar.', '####yyyaar', '###aayyar.', '...rraayr.', '.....rraa.', '.......rr.', '..........'],
  guardian: ['..bbbbbb..', '.b......b.', 'b...##...b', 'b...##...b', 'b..####..b', 'b.#.##.#.b', 'b...##...b', '.b.#..#.b.', '..b#..#b..', '...bbbb...'],
  // 보병: 예광탄 세 줄 / 동료 너머로 쏘는 탄 / 무한 고리 / 두 표적으로 갈리는 탄 / 철갑탄 / 저지선
  focus: ['..........', '..d####a..', '..........', 'd######ya.', 'd#######ya', 'd######ya.', '..........', '..d####a..', '..........', '..........'],
  coverFire: ['..........', '....####a.', '..........', '.dd.####a.', '.dd.......', 'dddd.###a.', '.dd.......', '.dd.......', 'd..d......', '..........'],
  unbroken: ['..........', '.aa....aa.', 'a..a..a..a', 'a...aa...a', 'a...aa...a', 'a..a..a..a', '.aa....aa.', '..........', '#.#.#.#.#.', '..........'],
  twinTarget: ['......rrr.', '.....r.r.r', '....#.rrr.', '...#......', '###.......', '###.......', '...#......', '....#.rrr.', '.....r.r.r', '......rrr.'],
  apRound: ['....bb....', '.b..bb..b.', '..b.bb.b..', '...bbbb...', '...####...', '...####...', '...####...', '...dddd...', '...yyyy...', '..........'],
  holdLine: ['.r..r..r..', '.r..r..r..', '..........', 'aaaaaaaaaa', 'aaaaaaaaaa', '..........', '.#..#..#..', '.#..#..#..', '.#..#..#..', '..........'],
  // 보병 유탄: 유탄 / 예광탄 뒤의 유탄 / 섬광 / 갈라지는 작은 탄 넷 / 유탄 넷 / 불 위의 유탄
  grenade: ['..........', '...####...', '..######..', '..######..', '..aaaaaa..', '..dddddd..', '..dddddd..', '..dddddd..', '..yyyyyy..', '..........'],
  finishGrenade: ['..........', '......##..', '##a..####.', '.....####.', '###a.aaaa.', '.....dddd.', '##a..dddd.', '.....yyyy.', '..........', '..........'],
  flash: ['....y.....', '.y..y..y..', '..y.w.y...', '...w#w....', 'yyw###wyy.', '...w#w....', '..y.w.y...', '.y..y..y..', '....y.....', '..........'],
  cluster: ['##......##', '##......##', '...a..a...', '..aayyaa..', '...yyyy...', '...yyyy...', '..aayyaa..', '...a..a...', '##......##', '##......##'],
  volley: ['..........', '.###..###.', '.###..###.', '.aaa..aaa.', '.ddd..ddd.', '..........', '.###..###.', '.aaa..aaa.', '.ddd..ddd.', '..........'],
  thermobaric: ['...####...', '..######..', '..aaaaaa..', '..dddddd..', 'r.dddddd.r', 'rr.yyyy.rr', 'rarrrrrrar', 'raaayyaaar', '.raayyaar.', '..rrrrrr..'],
  // 로켓병: 로켓 셋 / 꼬리가 휘는 유도탄 / 표적을 하나씩 잡은 유도탄 셋 / 위에서 내리꽂는 미사일 / 벌집 발사구 / 뒤로 뿜는 불
  rockets3: ['.d####....', 'rd#####...', '.d####....', '....d####.', '...rd#####', '....d####.', '.d####....', 'rd#####...', '.d####....', '..........'],
  guided: ['.......#rr', '......###r', '.....####.', '....####..', '.b.####...', '.bb###....', '..bbb.....', '.a.bbb....', 'a..a......', '.aa.......'],
  guided3: ['.r..r..r..', '..........', '.#..#..#..', '.#..#..#..', '.#..#..#..', 'b#bb#bb#b.', '.a..a..a..', '.a..a..a..', '..........', '..........'],
  topAttack: ['..b.##.b..', '..bb##bb..', '...####...', '...####...', '...####...', '...####...', '....##....', '..........', '.rrr..rrr.', '..rrrrrr..'],
  swarm: ['..........', '..aa..aa..', '.a##aa##a.', '.a##aa##a.', '..aa..aa..', 'aa..aa..aa', '##aa##aa##', '##aa##aa##', 'aa..aa..aa', '..........'],
  backblast: ['..........', 'r.........', 'ar..dddd..', 'yar.dddd##', 'yyaddddd##', 'yar.dddd##', 'ar..dddd..', 'r.........', '..........', '..........'],
  // 기관총병: 탄띠 / 터지는 탄이 섞인 띠 / 방탄판과 총열 / 자물쇠 / 긴 총열 / 사방으로 쏘는 탄 / 꺾쇠 안의 동료 / 앞뒤 탄막 / 성벽
  belt: ['..........', 'a.a.a.a.a.', '#.#.#.#.#.', '#.#.#.#.#.', 'dddddddddd', '#.#.#.#.#.', 'y.y.y.y.y.', '..........', '..........', '..........'],
  heRounds: ['...yry....', '.aa.rr.aa.', '.##.rr.##.', '.##.rr.##.', '.##.rr.##.', '.##.rr.##.', '.dd.dd.dd.', '.dd.dd.dd.', '..........', '..........'],
  gunShield: ['.....bbb..', '.....b#b..', '.....b#b..', 'dddddb#b#a', 'dddddb#b#a', '.dd..b#b..', '.....b#b..', '.....b#b..', '.....bbb..', '..........'],
  lock: ['...####...', '..#....#..', '..#....#..', '.aaaaaaaa.', '.aaaaaaaa.', '.aaa##aaa.', '.aaa##aaa.', '.aaaaaaaa.', '.aaaaaaaa.', '..........'],
  longBarrel: ['..........', '..........', '........##', 'dd########', 'dd########', 'ddd.....##', '.dd.......', '..........', '#.#.#.#.a.', '..........'],
  ringFire: ['r...rr...r', '.r..rr..r.', '..r....r..', '....##....', 'rr.####.rr', 'rr.####.rr', '....##....', '..r....r..', '.r..rr..r.', 'r...rr...r'],
  allyCover: ['rr......rr', 'r........r', '....bb....', '....bb....', '...bbbb...', '..b.bb.b..', '....bb....', '...b..b...', 'r..b..b..r', 'rr......rr'],
  twinSweep: ['r........r', 'rr......rr', '.rr....rr.', '.rr.##.rr.', '.rr####rr.', '.rr####rr.', '.rr.##.rr.', '.rr....rr.', 'rr......rr', 'r........r'],
  fortress: ['#.##..##.#', '#.##..##.#', '##########', '.########.', '.##bbbb##.', '.##bbbb##.', '.##bbbb##.', '.########.', '##########', '..........'],
  // 저격병: 조명탄 / 조준경과 다섯 발 / 점선 고리 안의 눈 / 방패 셋
  flare: ['....yy....', '.y.yyyy.y.', '..yywwyy..', '.y.yyyy.y.', '....yy....', '....a.....', '...a......', '...a......', '..a.......', '..........'],
  breath: ['..bbbbbb..', '.b..##..b.', 'b...##...b', 'b.######.b', 'b...##...b', '.b..##..b.', '..bbbbbb..', '..........', '#.#.#.#.#.', '#.#.#.#.#.'],
  watch: ['..gg..gg..', '.g......g.', '....##....', 'g.##bb##.g', '.##bddb##.', '.##bddb##.', 'g.##bb##.g', '....##....', '.g......g.', '..gg..gg..'],
  shields3: ['.gg....gg.', 'gggg..gggg', 'gggg..gggg', '.gg....gg.', '...gggg...', '..gggggg..', '..gggggg..', '...gggg...', '....gg....', '..........'],
  // 의무병 드론 (쏘는 드론은 drone 의 붉은 심): 내리꽂는 드론 / 전파 고리 / 두 대 / 사방으로 쏟는 드론 / 세 대 편대
  droneDive: ['..b....b..', '...d##d...', '...#rr#...', '..b.##.b..', '....##....', '...####...', '....##....', '.a......a.', '..aayyaa..', '.a.ayya.a.'],
  droneEmp: ['..bbbbbb..', '.b......b.', 'b..b..b..b', 'b...##...b', 'b..#yy#..b', 'b..#yy#..b', 'b...##...b', 'b..b..b..b', '.b......b.', '..bbbbbb..'],
  twinDrone: ['b....b....', '.d##d.....', '.#aa#.....', 'b....b....', '..........', '....b....b', '.....d##d.', '.....#gg#.', '....b....b', '..........'],
  droneOverdrive: ['a...aa...a', '.a..aa..a.', '..b....b..', '...b##b...', 'aa.#rr#.aa', 'aa.#rr#.aa', '...b##b...', '..b....b..', '.a..aa..a.', 'a...aa...a'],
  droneWing: ['..........', '...b..b...', '...####...', '...#rr#...', '..........', 'b..b..b..b', '####..####', '#rr#..#rr#', '..........', '..........'],
  // 기술병: 삼각대 포탑 / 어깨 위의 포 / 지향성 폭약 / 포탑 둘 / 터지는 포탑 / 벽 / 로켓 쏘는 포탑 / 파편 / 큰 포탑 / 줄지은 폭약 / 다리 달린 포탑 / 지뢰 다섯
  turret: ['..........', '..####....', '.######ddd', '.######ddd', '..####....', '...dd.....', '...dd.....', '..d..d....', '.d....d...', 'dd....dd..'],
  shoulderGun: ['..........', '......###a', '......###.', '..##...d..', '.####..d..', '.####.ddd.', '..##.ddddd', '.ddddddddd', 'dddddddddd', 'dddddddddd'],
  claymore: ['a..a..a..a', '.a.a..a.a.', '..........', '.########.', '#dddddddd#', '#dddddddd#', '.########.', '..d....d..', '.d.d..d.d.', 'd..d..d..d'],
  twinTurret: ['..........', '..........', '.###..###.', '.###d.###d', '.###..###.', '..d....d..', '..d....d..', '.ddd..ddd.', '..........', '..........'],
  selfDestruct: ['a...a...a.', '.a..a..a..', '..######..', 'aa#rrrr#aa', '..#r##r#..', '..#rrrr#..', '..######..', '.a..dd.a..', 'a..d..d..a', '..d....d..'],
  barricade: ['..........', '.aaaaaaaa.', '.########.', '.#dd#ddd#.', '.########.', '.#ddd#dd#.', '.########.', '.#dd#ddd#.', 'dddddddddd', '..........'],
  turretRocket: ['....ad###r', '..........', '..####....', '.######ddd', '.######ddd', '..####....', '...dd.....', '..d..d....', '.d....d...', '..........'],
  shrapnel: ['#....#...#', '.#...#..#.', '..........', '...aaaa...', '##.ayya.##', '...ayya...', '...aaaa...', '..........', '.#..#...#.', '#...#....#'],
  heavyTurret: ['..........', '.#####....', '.#####ddda', '.#####ddda', '.#####ddda', '.#####....', '..ddd.....', 'dddddddd..', 'dddddddd..', '..........'],
  lineCharge: ['..........', '..........', '.r.r.r.r.r', '.a.a.a.a.a', 'yddddddddd', '.a.a.a.a.a', '.r.r.r.r.r', '..........', '..........', '..........'],
  walker: ['..####....', '.######ddd', '.######ddd', '..####....', '..#..#....', '.#....#...', '.#....#...', '..#....#..', '..#....#..', '.aa...aa..'],
  minefield: ['.a......a.', '###....###', 'ddd....ddd', '....a.....', '...###....', '...ddd....', '.a......a.', '###....###', 'ddd....ddd', '..........'],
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
  blast: { base: 'blast' },
  brace: { base: 'shield', tint: ['b', 'd'] },
  breach: { base: 'arrow', tint: ['#', 'a'] },
  burst: { base: 'burst' },
  chain: { base: 'bolt', badge: 'two' },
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
  pellets: { base: 'pellets' },
  pierce: { base: 'pierce' },
  pin: { base: 'pin' },
  plate: { base: 'shield', tint: ['b', '#'] },
  rally: { base: 'flag' },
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
  spearhead: { base: 'arrow', tint: ['#', 'y'] },
  sprint: { base: 'sprint' },
  stagger: { base: 'crosshair', tint: ['#', 'b'] },
  steady: { base: 'scope', tint: ['b', 'g'] },
  stim: { base: 'syringe', badge: 'fast' },
  suppress: { base: 'burst', tint: ['#', 'r'] },
  swift: { base: 'reload', badge: 'fast' },
  twin: { base: 'twin' },
  // 병과 7종 (19 문서 2.3)
  slug: { base: 'slug' },
  'rapid-blast': { base: 'shells', badge: 'fast' },
  'sweep-blast': { base: 'sweep' },
  'dragon-breath': { base: 'dragon' },
  guardian: { base: 'guardian' },
  'focus-fire': { base: 'focus' },
  'cover-fire': { base: 'coverFire' },
  'long-burst': { base: 'focus', badge: 'plus' },
  unbroken: { base: 'unbroken' },
  'twin-target': { base: 'twinTarget' },
  'ap-rounds': { base: 'apRound' },
  'hold-line': { base: 'holdLine' },
  'rifle-grenade': { base: 'grenade' },
  'finishing-grenade': { base: 'finishGrenade' },
  'flash-shell': { base: 'flash' },
  'cluster-shell': { base: 'cluster' },
  'grenade-volley': { base: 'volley' },
  thermobaric: { base: 'thermobaric' },
  barrage: { base: 'rockets3' },
  guided: { base: 'guided' },
  'triple-guided': { base: 'guided3' },
  'top-attack': { base: 'topAttack' },
  swarm: { base: 'swarm' },
  backblast: { base: 'backblast' },
  tandem: { base: 'blast', badge: 'two' },
  belt: { base: 'belt' },
  'he-rounds': { base: 'heRounds' },
  'gun-shield': { base: 'gunShield' },
  lockdown: { base: 'lock' },
  'long-barrel': { base: 'longBarrel' },
  'ring-fire': { base: 'ringFire' },
  'ally-cover': { base: 'allyCover' },
  'twin-sweep': { base: 'twinSweep' },
  fortress: { base: 'fortress' },
  flare: { base: 'flare' },
  breath: { base: 'breath' },
  'watch-zone': { base: 'watch' },
  'all-guard': { base: 'shields3' },
  'attack-drone': { base: 'drone', tint: ['a', 'r'] },
  'drone-dive': { base: 'droneDive' },
  'drone-emp': { base: 'droneEmp' },
  'twin-drone': { base: 'twinDrone' },
  'drone-overdrive': { base: 'droneOverdrive' },
  'drone-wing': { base: 'droneWing' },
  turret: { base: 'turret' },
  'shoulder-gun': { base: 'shoulderGun' },
  claymore: { base: 'claymore' },
  'twin-turret': { base: 'twinTurret' },
  'self-destruct': { base: 'selfDestruct' },
  barricade: { base: 'barricade' },
  'turret-rocket': { base: 'turretRocket' },
  shrapnel: { base: 'shrapnel' },
  'heavy-turret': { base: 'heavyTurret' },
  'line-charge': { base: 'lineCharge' },
  'walking-turret': { base: 'walker' },
  minefield: { base: 'minefield' },
  // 분대 명령 (squadBarModel.ts ORDER_ICON)
  shield: { base: 'shield' },
  brain: { base: 'brain' },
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

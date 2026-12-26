// 테스트 모드 빠른 프리셋 (결정 40). 프리셋은 현재 설정의 일부(지상 또는 공중)를 덮어쓴다. 수치는 [잠정].
import { GUNS } from '../content/guns';
import { CLASS_DEFAULT_GUN, type ClassId, type GunId, type RankIndex, type WeaponTier } from '../squad/contract';
import { defaultSoldier, normalizeAir, normalizeGround, normalizeSoldier, type SandboxConfig, type SandboxSoldierConfig } from './config';
import { defaultScene } from './scenes';

export interface SandboxPreset {
  id: string;
  name: string;
  desc: string;
  lab: 'ground' | 'air';
  apply(c: SandboxConfig): SandboxConfig;
}

function soldier(classId: ClassId, rank: RankIndex, tier: WeaponTier, extra: Partial<SandboxSoldierConfig> = {}): SandboxSoldierConfig {
  return normalizeSoldier({ ...defaultSoldier(classId, rank), tier, ...extra });
}

/** 병과의 둘째 총기(계열 안 다른 성격의 총). 없으면 기본 총 */
function altGun(classId: ClassId): GunId {
  return GUNS.find((g) => g.classes.includes(classId) && g.id !== CLASS_DEFAULT_GUN[classId])?.id ?? CLASS_DEFAULT_GUN[classId];
}

/** 응답회 시험 프리셋 (계획 12): 병과별 상병 4명, 회수 작전, 외계 무리 40% */
function rivalPreset(id: string, name: string, desc: string, patch: Partial<SandboxConfig['ground']>): SandboxPreset {
  return {
    id,
    name,
    desc,
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      ground: normalizeGround({
        ...c.ground,
        squad: [soldier('assault', 2, 'conventional'), soldier('heavy', 2, 'conventional'), soldier('sniper', 2, 'conventional'), soldier('support', 2, 'conventional', { items: ['medkit'] })],
        mission: 'general:recover',
        chapter: 3,
        difficulty: 2,
        threat: 3,
        skin: 'auto',
        foundry: [],
        rival: '40',
        rivalBeacons: 0,
        ...patch,
      }),
    }),
  };
}

/** 기지 방어전 프리셋: 중반 분대 6명, 보조 기능은 끈다 (수치는 [잠정]) */
function defendPreset(id: string, name: string, desc: string, mission: 'defend:room' | 'defend:normal' | 'defend:deep'): SandboxPreset {
  return {
    id,
    name,
    desc,
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      assist: { ...c.assist, invincible: false, spawnPaused: false, speed: 1 },
      ground: normalizeGround({
        ...c.ground,
        squad: [
          soldier('assault', 3, 'conventional', { armor: 'armor_reinforced', items: ['grenade'] }),
          soldier('infantry', 2, 'conventional', { items: ['grenade'] }),
          soldier('heavy', 3, 'conventional', { armor: 'armor_reinforced', items: ['grenade'] }),
          soldier('engineer', 2, 'conventional', {}),
          soldier('sniper', 3, 'conventional', { items: ['scope'] }),
          soldier('support', 3, 'conventional', { items: ['medkit'] }),
        ],
        mission,
        chapter: 6,
        difficulty: 1,
        threat: 3,
        skin: 'auto',
        foundry: [],
        rival: 'off',
        scene: defaultScene(),
        garrison: true,
        horde: true,
      }),
    }),
  };
}

export const SANDBOX_PRESETS: readonly SandboxPreset[] = [
  defendPreset('defend-room', '기지 방어 · 방 하나', '방 하나, 장치 하나, 90초 · 가장 짧은 시험', 'defend:room'),
  defendPreset('defend-base', '기지 방어 · 보통 기지', '지은 기지를 눕힌 전장 · 3막 · 약 6분', 'defend:normal'),
  defendPreset('defend-deep', '기지 방어 · 깊은 기지', '지하 4층까지 지은 기지 · 이동이 길다', 'defend:deep'),
  {
    id: 'rookies-ch1',
    name: '신병 분대 챕터 1',
    desc: '재래식 신병 4명 · 첫 작전 · 위협도 0',
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      ground: normalizeGround({
        ...c.ground,
        squad: [0, 1, 2, 3].map(() => soldier('rookie', 0, 'conventional', { items: ['grenade'] })),
        mission: 'story:ch1-first-signal',
        chapter: 1,
        difficulty: 1,
        threat: 0,
        skin: 'auto',
        foundry: [],
      }),
    }),
  },
  {
    id: 'veterans-threat8',
    name: '후반 분대 위협도 8',
    desc: '레이저 장교 6명 · 섬멸 · 난이도 3 · 혼성 계통',
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      ground: normalizeGround({
        ...c.ground,
        squad: [
          soldier('assault', 6, 'laser', { armor: 'armor_alloy', items: ['grenade', 'combat_stim'] }),
          soldier('heavy', 6, 'laser', { armor: 'armor_alloy', items: ['alien_grenade'] }),
          soldier('sniper', 6, 'laser', { armor: 'armor_reinforced', items: ['scope'] }),
          soldier('support', 6, 'laser', { armor: 'armor_reinforced', items: ['medkit', 'stealth_smoke'] }),
          soldier('infantry', 5, 'laser', { armor: 'armor_alloy', items: ['grenade'] }),
          soldier('rocketeer', 7, 'laser', { armor: 'armor_alloy', items: ['extended_mag'] }),
        ],
        mission: 'general:eliminate',
        chapter: 6,
        difficulty: 3,
        threat: 8,
        skin: 'mixed',
      }),
    }),
  },
  {
    id: 'pulse-all',
    name: '펄스 전 무기',
    desc: '병과별 펄스 총기를 고루 · 소령 4명 + 대위 2명 · 개량 공방 전부',
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      ground: normalizeGround({
        ...c.ground,
        squad: [
          soldier('assault', 7, 'pulse', { armor: 'armor_top' }),
          soldier('assault', 6, 'pulse', { armor: 'armor_top', gun: altGun('assault') }),
          soldier('heavy', 7, 'pulse', { armor: 'armor_top' }),
          soldier('heavy', 6, 'pulse', { armor: 'armor_top', gun: altGun('heavy') }),
          soldier('sniper', 7, 'pulse', { armor: 'armor_top', gun: altGun('sniper') }),
          soldier('support', 7, 'pulse', { armor: 'armor_top', gun: altGun('support') }),
        ],
        mission: 'general:eliminate',
        chapter: 5,
        difficulty: 3,
        threat: 6,
        skin: 'auto',
        foundry: ['foundry:mag-feed', 'foundry:extended-mag', 'foundry:heavy-barrel', 'foundry:rocket-plus', 'foundry:scope-plus', 'foundry:acid-coating', 'foundry:command-link'],
      }),
    }),
  },
  rivalPreset('rival-cell', '응답회 침투원 한 조', '상병 4명 · 회수 작전 · 침투원만 + 외계 무리 40%', { rivalTeam: 'agents' }),
  rivalPreset('rival-mixed', '응답회 섞인 조', '상병 4명 · 조장·방패수·제압수·관측 사수·응급수가 섞인 조', { rivalTeam: 'mixed' }),
  rivalPreset('rival-beacons', '응답회와 유인 신호기', '상병 4명 · 섞인 조 + 신호기 3개 (부수면 그쪽 무리가 끊긴다)', { rivalTeam: 'mixed', rivalBeacons: 3 }),
  rivalPreset('covert-extract', '비밀 작전: 자료 빼내기', '숨은 요원과 합류 → 신호기 2곳에서 자료 → 요원을 태우고 탈출', { mission: 'covert:extract', rival: 'off' }),
  rivalPreset('covert-defend', '비밀 작전: 자료 지키기', '중계 장치에 응답회 세 조가 차례로 온다. 곁을 비우면 빼앗긴다', { mission: 'covert:defend', rival: 'off' }),
  rivalPreset('covert-base', '비밀 작전: 본부 습격', '중사 4명 · 신호기 2개 → 기록실 → 정예 조와 수석 응답자', {
    mission: 'covert:base',
    rival: 'off',
    squad: [soldier('assault', 4, 'laser'), soldier('heavy', 4, 'laser'), soldier('sniper', 4, 'laser'), soldier('support', 4, 'laser', { items: ['medkit'] })],
  }),
  {
    id: 'crash-warship',
    name: '전투함 추락지',
    desc: '중견 분대 · 추락지 회수 (전투함 승무원)',
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      ground: normalizeGround({
        ...c.ground,
        squad: [soldier('assault', 4, 'laser'), soldier('heavy', 4, 'laser'), soldier('sniper', 4, 'laser'), soldier('support', 4, 'laser', { items: ['medkit'] })],
        mission: 'crash',
        ufoClass: 'warship',
        chapter: 4,
        threat: 4,
        skin: 'auto',
      }),
    }),
  },
  {
    id: 'debris-warship',
    name: '전투함 잔해 지대',
    desc: '중견 분대 · 잔해 회수 (흩어진 조각 9개 중 5개)',
    lab: 'ground',
    apply: (c) => ({
      ...c,
      lab: 'ground',
      ground: normalizeGround({
        ...c.ground,
        squad: [soldier('assault', 4, 'laser'), soldier('heavy', 4, 'laser'), soldier('sniper', 4, 'laser'), soldier('support', 4, 'laser', { items: ['medkit'] })],
        mission: 'debris',
        ufoClass: 'warship',
        chapter: 4,
        threat: 4,
        skin: 'auto',
      }),
    }),
  },
  {
    id: 'air-command',
    name: '공중전 지휘함',
    desc: '상위 요격기 · 융합 창 · 지휘함 · 진척 단계 최대',
    lab: 'air',
    apply: (c) => ({
      ...c,
      lab: 'air',
      air: normalizeAir({ ...c.air, hullType: 'interceptor-adv', weaponPart: 'air-lance', missilePart: 'air-missile-multi', wing: [], moduleParts: ['mod-plating', 'mod-fcs'], ufoClass: 'command', alienStage: 8 }),
    }),
  },
  {
    id: 'air-scout',
    name: '공중전 첫 요격',
    desc: '기본 요격기 · 기관포 + 중형 미사일 · 소형 정찰선',
    lab: 'air',
    apply: (c) => ({
      ...c,
      lab: 'air',
      air: normalizeAir({ ...c.air, hullType: 'interceptor', weaponPart: 'air-cannon', missilePart: 'air-missile', moduleParts: [], wing: [], ufoClass: 'scoutSmall', alienStage: 0 }),
    }),
  },
  {
    id: 'air-squadron',
    name: '공중전 3기 편대',
    desc: '레이저 편대 · 소형·중형·대형 미사일 분담 · 전투함',
    lab: 'air',
    apply: (c) => ({
      ...c,
      lab: 'air',
      air: normalizeAir({
        ...c.air,
        hullType: 'interceptor',
        weaponPart: 'air-laser',
        missilePart: 'air-missile-heavy',
        moduleParts: ['mod-dodge'],
        wing: [
          { weaponPart: 'air-cannon', missilePart: 'air-missile-multi' },
          { weaponPart: 'air-laser', missilePart: 'air-missile' },
        ],
        order: 'escort',
        ufoClass: 'warship',
        alienStage: 2,
      }),
    }),
  },
];

export function findPreset(id: string): SandboxPreset | undefined {
  return SANDBOX_PRESETS.find((p) => p.id === id);
}

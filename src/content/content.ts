// 표시용 문자열·색상 데이터.
// 주제(외계인 침공 / 2D 탑다운 뱀서류)는 사용자 확정(docs/decisions/2026-12-18-alien-invasion-2d.md),
// 아래 명칭·부제·색상은 docs/design/01-alien-invasion-2d.md 1·2절의 **임시 표시명**이다(미승인).
// 내부 ID(EnemyKind/WeaponId/UpgradeId)는 바꾸지 않는다.
import type { ClassId, MaterialId, MissionKind, RankIndex, WeaponTier } from '../squad/contract';
import { BALANCE, type EnemyKind, type UpgradeId, type WeaponId } from './balance';
import { CRASH_GOAL } from './crashMission';
import { DEBRIS_GOAL } from './debrisMission';
import { LANDING_GOAL } from './landingMission';
import { findEnemyResearch } from './research';
import type { AlienKind, AlienSkin, CrowdKind, LootKind } from './visuals';

export const GAME_TITLE = 'Invasion Response';
export const GAME_SUBTITLE = '침공 첫날';
/** 타이틀 화면 한 줄 상황 설명 (시나리오 가안) */
export const GAME_BRIEFING = '통신이 끊긴 도시 외곽. 몰려오는 외계 군집을 막고 에너지 시료로 장비를 강화해 구조 신호를 지켜라.';
/** 플레이어 표시명 */
export const PLAYER_NAME = '초동 대응 요원';

/**
 * 적 표시명 — 선발대(잿빛) 계통 기본 [잠정] (03 적 설계 개정 2, 결정 32). 안정 ID·수치·행동은 그대로다.
 * 개정 전: 군집체 / 도약체 / 갑각체 / 침공 지휘체.
 */
export const ENEMY_NAMES: Record<EnemyKind | 'boss', string> = {
  chaser: '잿빛 척후체',
  runner: '추진 척후체',
  brute: '갑주 돌격체',
  boss: '선봉 돌파체',
};

/** 계통 스킨별 군중 표시명 [잠정] (03 3.4 안 A 표). 선발대는 ENEMY_NAMES 와 같다 */
export const ALIEN_SKIN_NAMES: Record<AlienSkin, Record<CrowdKind, string>> = {
  vanguard: { chaser: '잿빛 척후체', runner: '추진 척후체', brute: '갑주 돌격체' },
  infested: { chaser: '번식 유충', runner: '새끼 번식체', brute: '굳은 숙주' },
  machine: { chaser: '정찰 드론', runner: '돌격 드론', brute: '소형 보행기' },
};

/** 표시 외형(AlienKind) + 계통 → 표시명 */
export function alienDisplayName(look: AlienKind, skin: AlienSkin = 'vanguard'): string {
  if (look === 'chaser' || look === 'runner' || look === 'brute') return ALIEN_SKIN_NAMES[skin][look];
  if (look === 'spitter') return '잿빛 사수';
  if (look === 'warden') return '지휘 개체';
  return ENEMY_NAMES.boss;
}

/**
 * 첫 조우 무전 한 줄과 대응 한 줄 [잠정] (03 4.2 표). 키 = 외형 또는 '외형@계통'.
 * 계통 군중(감염·기계)은 계통이 처음 바뀔 때 한 번 (키 '@infested' 등).
 */
export const FIRST_SIGHT: Record<string, { radio: string; counter: string }> = {
  chaser: { radio: '본부: 접촉! 작은 인간형 다수—회색이다. 무리 지어 온다.', counter: '무리째 몰려온다. 분대를 모아 화망을 겹쳐라' },
  runner: { radio: '본부: 빠른 반응—등에 추진 장치를 달았다. 옆으로 돈다.', counter: '측면을 보라. 빠르지만 약하다' },
  brute: { radio: '본부: 등껍질을 진 개체. 소총이 잘 안 먹힌다.', counter: '화력을 모으거나 지원 화기로 깨라' },
  boss: { radio: '본부: 대형 개체 확인. 저게 앞장서서 길을 연다.', counter: '진홍 선이 그어지면 옆으로 비켜라' },
  spitter: { radio: '본부: 회색 개체가 팔에서 뭔가를 쏜다!', counter: '관 끝이 밝아지면 움직여라' },
  '@infested': { radio: '본부: 바닥에… 작은 것들이 기어 다닌다.', counter: '숙주가 되기 전에 쓸어라' },
  '@machine': { radio: '본부: 소형 기계 신호 다수. 정찰기다.', counter: '작고 많다. 분대를 펼쳐 화망을 넓혀라' },
};

export const UPGRADE_NAMES: Record<UpgradeId, string> = {
  projectile: '재래식 소총', // 시작 무기. '펄스 소총'은 무기 3단계 이름 (분대 설계 5.2절)
  orbit: '방어 드론',
  pulse: '충격파 장치',
  speed: '기동 보조 장비',
  maxHp: '강화 전투복',
  might: '화력 증폭 모듈',
};

export function isWeapon(id: UpgradeId): id is WeaponId {
  return id === 'projectile' || id === 'orbit' || id === 'pulse';
}

/** 강화 카드에 표시할 효과 설명. level 은 강화 후 도달하는 레벨(1부터). */
export function describeUpgrade(id: UpgradeId, level: number): string {
  const i = level - 1;
  const w = BALANCE.weapons;
  const p = BALANCE.passives;
  switch (id) {
    case 'projectile':
      return `${w.projectile.cooldown}초마다 가장 가까운 외계체에 소총 사격 · 피해 ${w.projectile.damage[i]} · 사거리 ${w.projectile.range}`;
    case 'orbit':
      return `요원 주위를 도는 드론 ${w.orbit.blades[i]}기 · 피해 ${w.orbit.damage[i]} · 적마다 ${w.orbit.rehitInterval}초 간격`;
    case 'pulse':
      return `${w.pulse.cooldown}초마다 주변 충격파 · 반경 ${w.pulse.radius[i]} · 피해 ${w.pulse.damage[i]}`;
    case 'speed':
      return `이동 속도 +${Math.round(p.speed.perLevel * 100)}% (합계 +${Math.round(p.speed.perLevel * 100 * level)}%)`;
    case 'maxHp':
      return `최대 HP +${p.maxHp.perLevel}, 현재 HP +${p.maxHp.perLevel} (합계 +${p.maxHp.perLevel * level})`;
    case 'might':
      return `모든 무기 피해 +${Math.round(p.might.perLevel * 100)}% (합계 +${Math.round(p.might.perLevel * 100 * level)}%)`;
  }
}

/**
 * 시각 식별용 색상 (자체 제작 실루엣 그래픽).
 * 적은 색뿐 아니라 실루엣으로도 구별한다. 에너지 시료(XP)는 적·탄과 겹치지 않는 청록색.
 */
export const COLORS = {
  background: '#161b20', // 도시 외곽 아스팔트
  grid: '#1e252c', // 포장 이음매
  debris: '#2a323b', // 파편·균열
  stain: '#211e26', // 외계 오염 흔적 (적 색과 혼동되지 않도록 저채도)
  laneMark: '#3a3a2c', // 바랜 차선
  player: '#5aa8ff', // 파란 계열 전투복
  playerDark: '#1c355c',
  playerVisor: '#a9f1ff',
  playerGear: '#2a3038', // 소총·배낭
  playerHurt: '#ffffff',
  chaser: '#a7a3b8', // 회백 잿빛 척후체 (선발대 계통, 자홍 감각 띠)
  runner: '#a7a3b8', // 회백 추진 척후체 (주황 분사)
  brute: '#5b4a6e', // 짙은 자회색 등껍질 갑주 돌격체
  boss: '#ff3d6e', // 진홍 선봉 돌파체
  spitter: '#a7a3b8', // 회백 잿빛 사수 (팔 관 끝 연두 플라스마)
  warden: '#4b3b74', // 남보라 지휘 개체 (금색 표식)
  bossDark: '#3a0a1c',
  alienEye: '#e4ff6a',
  xp: '#3ff0d2', // 청록색 에너지 시료
  projectile: '#bff4ff',
  muzzle: '#fff3b0',
  orbit: '#9fe3ff',
  pulse: '#7fd0ff',
  telegraph: '#ff3d6e',
};

// ---------- 분대 시스템 표시명 [잠정] (docs/design/02-squad-system.md 3·5·7절) ----------
// 규칙 데이터(병과 수치·능력·연구)는 메타 쪽 content(classes.ts 등)에 두고, 여기에는 화면 문구만 둔다.

export const CLASS_NAMES: Record<ClassId, string> = {
  rookie: '신병',
  assault: '돌격병',
  infantry: '보병',
  rocketeer: '로켓병',
  heavy: '기관총병', // 19 문서 2절: 로켓을 로켓병에게 넘겨 중화기병 → 기관총병 (ID heavy 유지)
  sniper: '저격병',
  support: '의무병', // 결정 43: 지원병 → 의무병 (ID support 유지)
  engineer: '기술병',
};

/** 병과 짧은 표식 (배지·슬롯용 두 글자) */
export const CLASS_SHORT: Record<ClassId, string> = {
  rookie: '신병',
  assault: '돌격',
  infantry: '보병',
  rocketeer: '로켓',
  heavy: '기관총',
  sniper: '저격',
  support: '의무',
  engineer: '기술',
};

/** 계급 표시명: 사병 4계급 + 장교 4계급 (사용자 결정 2026-12-18) */
export const RANK_NAMES: Record<RankIndex, string> = {
  0: '이등병',
  1: '일병',
  2: '상병',
  3: '병장',
  4: '소위',
  5: '중위',
  6: '대위',
  7: '소령',
};

export const WEAPON_TIER_NAMES: Record<WeaponTier, string> = {
  conventional: '재래식',
  laser: '레이저',
  pulse: '펄스',
};

/** 병과별 주무기 종류 이름 (무기 단계 이름과 붙여 "재래식 소총", "펄스 저격총"처럼 쓴다) */
export const CLASS_WEAPON_NAMES: Record<ClassId, string> = {
  rookie: '돌격소총',
  assault: '산탄총',
  infantry: '돌격소총',
  rocketeer: '카빈',
  heavy: '기관총',
  sniper: '저격총',
  support: '카빈',
  engineer: '카빈',
};

export function weaponName(classId: ClassId, tier: WeaponTier): string {
  return `${WEAPON_TIER_NAMES[tier]} ${CLASS_WEAPON_NAMES[classId]}`;
}

/** 처치 전리품 표시 종류 이름 (visuals.ts LootKind) */
export const LOOT_NAMES: Record<LootKind, string> = {
  sample: '에너지 시료',
  alloy: '외계 합금',
  fragment: '무기 파편',
  core: '핵심 부품',
  rare: '공명 결정',
  specimen: '외계체 유해',
  gel: '공생 겔',
};

/** 재료 키(ItemKey) 표시명: 기본·확장 재료, specimen:<적>, captive:<적>, weapon:<적>, craft:<부품>, artifact:<id>. 모르는 키는 그대로 */
/** 스토리 노획물 이름 [잠정]: 연구·미션 설명에 쓰인 말과 같다 */
const ARTIFACT_NAMES: Readonly<Record<string, string>> = {
  'energy-sample': '에너지 표본',
  'crash-core': '추락선 핵심 잔해',
  'comm-device': '외계 통신 장치',
  'nest-core': '거점 핵',
  'nest-device': '둥지 통제 장치',
};

export function itemName(key: string): string {
  const base = (LOOT_NAMES as Record<string, string>)[key];
  if (base && key !== 'specimen') return base;
  const [prefix, id] = key.split(':');
  if (!id) return key;
  const enemy = findEnemyResearch(id)?.name ?? id;
  switch (prefix) {
    case 'specimen':
      return `${enemy} 유해`;
    case 'captive':
      return `${enemy} 포로`;
    case 'weapon':
      return id === '*' ? '노획 무기' : `${enemy} 무기`;
    case 'craft':
      return id === 'ufo-power' ? '비행체 동력 장치' : id === 'ufo-nav' ? '비행체 항법 장치' : `비행체 부품(${id})`;
    case 'artifact':
      return ARTIFACT_NAMES[id] ?? `노획물(${id})`;
    default:
      return key;
  }
}

export const MATERIAL_NAMES: Record<MaterialId, string> = {
  sample: '에너지 시료',
  alloy: '외계 합금',
  core: '핵심 부품',
};

export const MISSION_KIND_NAMES: Record<MissionKind, string> = {
  recover: '회수',
  rescue: '구조',
  destroy: '파괴',
  capture: '포획',
  eliminate: '섬멸',
  defend: '방어',
  defuse: '확산 저지', // [잠정]
  escort: '호송', // [잠정]
  raid: '비행체 돌입', // [잠정]
};

export const MISSION_KIND_GOALS: Record<MissionKind, string> = {
  recover: '흩어진 조각을 회수한 뒤 후송 지점으로 탈출',
  rescue: '민간인을 찾아 호위한 뒤 후송 지점으로 탈출',
  destroy: '적을 내보내는 구조물 3곳을 파괴한 뒤 후송 지점으로 탈출',
  capture: '지휘 개체를 무력화·확보한 뒤 후송 지점으로 탈출',
  eliminate: '지휘체를 처치한 뒤 후송 지점으로 탈출',
  defend: '제한 시간 동안 지점을 지키면 자동 후송',
  escort: '차량이 도착 지점에 닿을 때까지 지킨 뒤 탈출',
  raid: '제어반 2곳을 꺼 조종실을 열고 지휘 개체를 쓰러뜨린 뒤 착륙장으로 탈출',
  defuse: '전원 장치 5곳 중 3곳을 끄고 본체를 멈춘 뒤 탈출',
};

/** 떨어진 비행체의 전장은 자기 목표 문구를 쓴다 (19 문서 12절). 잔해 지대는 조각을 다 모으지 않아도 된다 */
const SITE_GOALS: Partial<Record<string, string>> = { debris: DEBRIS_GOAL, crash: CRASH_GOAL, grounded: LANDING_GOAL };

/** 작전의 목표 한 줄 */
export const missionGoal = (m: { kind: MissionKind; origin?: string }): string => ((m.origin && SITE_GOALS[m.origin]) || MISSION_KIND_GOALS[m.kind]);

export const DIFFICULTY_NAMES: Record<1 | 2 | 3, string> = { 1: '보통', 2: '어려움', 3: '매우 어려움' };

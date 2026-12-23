// 목업 캠페인: 메타(작업 B)가 올라오기 전 기지 화면 개발·검증용. 실제 규칙이 아니며 수치는 모두 임의 [잠정]이다.
// 결정적으로 만든다(Math.random 미사용). 개발·E2E 빌드의 검증 훅에서만 불러온다.
import type { ClassId, MissionOffer, MissionReport, RankIndex, SoldierRecord, WeaponTier } from '../../squad/contract';
import type { BaseViewModel, Cost, EquipChange } from './model';
import { gunStatChips, soldierFireModes } from './model';
import { trainingTarget } from './facilityInfo';
import { canAfford, gunOptionBlocked, recommendedClasses, classTraitText, soldierGun, type GunOptionView } from './model';
import { CLASS_DEFAULT_GUN, type FireMode, type TargetPriority } from '../../squad/contract';
import { COMBAT_CLASSES, RANK_XP, abilityOptions, classRule, type CombatClassId } from '../../content/classes';
import { TRAINING_PROJECTS } from '../../content/research';
import { RANK_NAMES } from '../../content/content';
import { STORY_MISSIONS } from '../../content/missions';
import { GUNS, TIER_ORDER, fitFireMode, gunDisplayName, gunStats, gunStockItem, gunsForClass } from '../../content/guns';
import { FOUNDRY_PROJECTS, foundryFunds } from '../../content/foundry';
import type { FoundryShortage, FoundryStatus, FoundryView } from '../../meta/foundry';

/**
 * 개량 공방 목업: 과제 16개에 상태를 고루 섞는다 (완료·효과 꺼짐 없음, 진행 중 1, 시작 가능, 기술자·재료 부족, 잠김).
 * 실제 화면은 squad-meta listFoundry(c) 를 그대로 넘긴다.
 */
function mockFoundry(): FoundryView[] {
  const pick: Record<string, { status: FoundryStatus; shortages?: FoundryShortage[]; daysLeft?: number }> = {
    'foundry:salvage': { status: 'done' },
    'foundry:mag-feed': { status: 'active', daysLeft: 4 },
    'foundry:medkit-plus': { status: 'available' },
    'foundry:scope-plus': { status: 'available' },
    'foundry:extended-mag': { status: 'blocked', shortages: [{ kind: 'engineers', need: 15, have: 13 }] },
    'foundry:bleed-out': { status: 'blocked', shortages: [{ kind: 'material', key: 'fragment', need: 6, have: 2 }] },
  };
  return FOUNDRY_PROJECTS.map((def) => {
    const p = pick[def.id] ?? { status: 'locked' as const, shortages: [{ kind: 'research', unlock: def.id, prereq: def.prereq } as const] };
    const items = { ...def.cost };
    delete items.sample;
    const days = Math.max(1, Math.ceil(def.baseDays * 0.8));
    const v: FoundryView = {
      def,
      status: p.status,
      effectOn: p.status === 'done',
      funds: foundryFunds(def) + (def.cost.sample ?? 0),
      items,
      days,
      shortages: p.shortages ?? (p.status === 'done' ? [{ kind: 'done' }] : p.status === 'active' ? [{ kind: 'active' }] : []),
    };
    if (p.status === 'active') {
      v.daysLeft = p.daysLeft;
      v.paused = false;
    }
    return v;
  });
}

const NAMES = ['한도윤', '서지아', '마태오', '윤하린', '강민재', '오세린', '배준호', '임가온', '노은채', '진우석', '탁서현', '문태린'];

/** 목업 별명 (병장 이상) [잠정] */
const NICKS: Record<ClassId, string> = {
  rookie: '새싹',
  assault: '돌파구',
  heavy: '방벽',
  sniper: '매눈',
  support: '등불',
};

function soldier(
  i: number,
  classId: ClassId,
  rank: RankIndex,
  opts: Partial<Pick<SoldierRecord, 'status' | 'woundMissions' | 'abilities' | 'kills' | 'missions' | 'xp' | 'nickname'>> & {
    tier?: WeaponTier;
    armor?: string;
    items?: string[];
  } = {},
): SoldierRecord {
  return {
    id: `s${i + 1}`,
    name: NAMES[i % NAMES.length],
    classId,
    rank,
    nickname: opts.nickname ?? (rank >= 3 ? NICKS[classId] : undefined),
    aim: 65 + rank * 4,
    maxHp: 40 + rank * 6,
    mobility: classId === 'heavy' ? 190 : classId === 'assault' ? 235 : 215,
    will: 30 + rank * 5,
    defense: 0,
    shotsFired: rank * 60,
    shotsHit: rank * 40,
    xp: opts.xp ?? [0, 90, 260, 520, 900, 1400, 2000, 2800][rank] + 20,
    abilities: opts.abilities ?? [],
    kills: opts.kills ?? rank * 14,
    missions: opts.missions ?? rank * 2,
    status: opts.status ?? 'ready',
    woundMissions: opts.woundMissions ?? 0,
    loadout: { weaponTier: opts.tier ?? 'conventional', armor: opts.armor ?? 'armor_basic', items: opts.items ?? [] },
  };
}

export function createMockBase(): BaseViewModel {
  mockGunStock = { ...MOCK_GUN_STOCK };
  const vm: BaseViewModel = {
    baseName: '전진 작전 기지 「등대」',
    materials: { sample: 340, alloy: 45, core: 2 },
    threat: 3,
    threatMax: 10,
    storyProgress: '스토리 2 / 7',
    missions: [
      {
        id: 'm-story-2',
        kind: 'recover',
        title: '추락 지점',
        region: '북부 산업 단지',
        difficulty: 2,
        story: true,
        chapterId: 'ch2-crash',
        rewards: { alloy: 30, sample: 60 },
        threatOnIgnore: 0,
        seed: 2002,
      },
      {
        id: 'm-gen-a',
        kind: 'capture',
        title: '침묵하는 송신탑',
        region: '서부 항만',
        difficulty: 1,
        story: false,
        rewards: { sample: 120 },
        threatOnIgnore: 1,
        seed: 3111,
      },
      {
        id: 'm-gen-b',
        kind: 'eliminate',
        title: '붉은 둥지',
        region: '남부 주거 지구',
        difficulty: 3,
        story: false,
        rewards: { alloy: 40, core: 1 },
        threatOnIgnore: 2,
        seed: 3112,
      },
    ],
    roster: [
      soldier(0, 'assault', 4, { abilities: ['close-burst', 'adrenaline'], items: ['medkit'] }),
      soldier(1, 'sniper', 2, { abilities: ['pierce'], items: ['scope'] }),
      soldier(2, 'heavy', 2, { abilities: ['wide-rocket'], armor: 'armor_reinforced' }),
      soldier(3, 'support', 1, { abilities: [], items: ['grenade'] }),
      soldier(4, 'rookie', 0),
      soldier(5, 'rookie', 0),
      soldier(6, 'assault', 1, { status: 'wounded', woundMissions: 2 }),
      // 결정 37: 일병 경험치를 채운 신병 → 병영에서 병과 선택 대기
      soldier(7, 'rookie', 0, { xp: 110 }),
    ],
    abilities: {
      'close-burst': { id: 'close-burst', name: '근접 집중', desc: '가까운 적에게 주는 피해 증가' },
      adrenaline: { id: 'adrenaline', name: '아드레날린', desc: '피격 직후 짧은 무적' },
      pierce: { id: 'pierce', name: '관통탄', desc: '탄이 적 하나를 더 관통' },
      reload: { id: 'reload', name: '빠른 장전', desc: '처치 시 재장전 단축' },
      'wide-rocket': { id: 'wide-rocket', name: '광역 로켓', desc: '로켓 폭발 반경 증가' },
      'long-burst': { id: 'long-burst', name: '지속 사격', desc: '연사 지속 시간 증가' },
      'field-medic': { id: 'field-medic', name: '야전 의무', desc: '분대 회복량 증가' },
      'thick-smoke': { id: 'thick-smoke', name: '짙은 연막', desc: '연막 지속 시간 증가' },
    },
    promotions: [
      {
        soldierId: 's4',
        rank: 2,
        choices: [
          { id: 'field-medic', name: '야전 의무', desc: '분대 회복량 증가' },
          { id: 'thick-smoke', name: '짙은 연막', desc: '연막 지속 시간 증가' },
        ],
        aimGain: 4,
      },
    ],
    memorial: [
      { name: '고하람', classId: 'heavy', rank: 1, missions: 3, kills: 41, lostIn: '첫 신호' },
      { name: '선우진', classId: 'support', rank: 4, missions: 9, kills: 120, lostIn: '붉은 둥지' },
    ],
    armors: [
      { id: 'armor_basic', name: '기본 방탄복', desc: '최대 HP +0', owned: null },
      { id: 'armor_reinforced', name: '강화 방호복', desc: '최대 HP +25 · 받는 피해 −10%', owned: 2 },
      { id: 'armor_alloy', name: '외계 합금 장갑', desc: '최대 HP +50 · 받는 피해 −20%', owned: 0 },
    ],
    items: [
      { id: 'medkit', name: '구급 키트', desc: '쓰러진 대원 즉시 안정화 1회', owned: 2 },
      { id: 'grenade', name: '수류탄', desc: '범위 폭발 2회', owned: 3 },
      { id: 'scope', name: '조준경', desc: '조준 +10 · 사거리 증가', owned: 1 },
      { id: 'vest', name: '방탄 조끼', desc: '최대 HP +15', owned: 0 },
    ],
    crafts: [
      { id: 'medkit', name: '구급 키트', desc: '쓰러진 대원 즉시 안정화 1회', cost: { sample: 40 }, unlocked: true, group: 'item', use: '출격 준비에서 소형 장비 칸에 장착', effects: ['작전당 1회'], owned: 1 },
      { id: 'grenade', name: '수류탄', desc: '범위 폭발 2회', cost: { sample: 30, alloy: 5 }, unlocked: true, group: 'item', use: '출격 준비에서 소형 장비 칸에 장착', effects: ['작전당 2회'], owned: 2 },
      { id: 'scope', name: '조준경', desc: '조준 +10 · 사거리 증가', cost: { sample: 60, alloy: 10 }, unlocked: true, group: 'item', use: '출격 준비에서 소형 장비 칸에 장착', effects: ['조준 +10', '사거리 +15%'], owned: 0 },
      { id: 'armor_reinforced', name: '강화 방호복', desc: '최대 HP +25 · 받는 피해 −10%', cost: { sample: 80, alloy: 20 }, unlocked: true, group: 'armor', use: '출격 준비에서 방어구 칸에 장착', now: '기본 방탄복 7명 · 강화 방호복 1명', effects: ['최대 HP +25', '받는 피해 −10%'], owned: 1 },
      { id: 'gun_dmr_conventional', name: '재래식 지정사수 소총', desc: '반자동 연사, 피해 중간, 사거리 김, 관통 없음', cost: { sample: 380, alloy: 60 }, unlocked: true, group: 'weapon', classes: ['저격병'], owned: 1, versus: `저격병이 지금 쓰는 ${gunDisplayName('sniperRifle', 'conventional')}`, use: '출격 준비에서 주무기로 장착', chips: gunStatChips(gunStats('dmr', 'conventional'), false, gunStats('sniperRifle', 'conventional')) },
      { id: 'armor_alloy', name: '외계 합금 장갑', desc: '최대 HP +50 · 받는 피해 −20%', cost: { alloy: 60, core: 1 }, unlocked: false, group: 'armor', use: '출격 준비에서 방어구 칸에 장착', now: '기본 방탄복 7명 · 강화 방호복 1명', effects: ['최대 HP +50', '받는 피해 −20%'], research: ['외계 합금 가공'], owned: 0 },
    ],
    research: [
      { id: 'laser', name: '레이저 무기', desc: '모든 병과 무기 2단계 해금', cost: { sample: 150, alloy: 30 }, state: 'active', progress: 0.4, days: 6, unlocks: ['레이저 무기 제작'], story: 'path', art: 'tier:laser', kindName: '기술 분석', unlockItems: [{ text: '레이저 무기 제작', use: '정비소 · 모든 병과의 총을 이 단계로 만든다', item: 'gun_assault_rifle_laser' }], next: [{ id: 'tier:pulse', name: '펄스 무기', done: false }] },
      { id: 'alloy-armor', name: '외계 합금 가공', desc: '외계 합금 장갑 제작 해금', cost: { alloy: 40 }, state: 'available', days: 5, unlocks: ['외계 합금 장갑 제작'], story: 'gate', art: 'armor:alloy', kindName: '기술 분석', unlockItems: [{ text: '외계 합금 장갑 제작', item: 'armor_alloy' }], prereqs: [{ id: 'autopsy:brute', name: '갑주 돌격체 해부', done: true }] },
      {
        id: 'pulse',
        name: '펄스 무기',
        desc: '모든 병과 무기 3단계 해금',
        cost: { sample: 300, core: 3 },
        state: 'locked',
        note: '선행: 레이저 무기',
        unlocks: ['펄스 무기 제작'],
        story: 'gate',
        art: 'tier:pulse',
        kindName: '기술 분석',
        unlockItems: [{ text: '펄스 무기 제작', item: 'gun_assault_rifle_pulse' }],
        prereqs: [
          { id: 'tier:laser', name: '레이저 무기', done: false },
          { id: 'autopsy:controller', name: '통제체 해부', done: false, masked: true },
        ],
      },
    ],
    unlockedTiers: ['conventional'],
    storyGate: {
      chapter: 3,
      title: STORY_MISSIONS[2].title,
      needs: [
        { kind: 'research', id: 'alloy-armor', text: '연구 「외계 합금 가공」', met: false },
        { kind: 'research', id: 'pulse', text: '연구 「펄스 무기」', met: false },
        { kind: 'facility', id: 'containment', text: '시설 「격리실」', met: true },
      ],
    },
    officerSchool: true,
    squadSize: 4,
    hangar: { interceptors: 2, pilots: 3 },
    squadUpgrades: [
      { size: 5, name: '분대 확장 I', cost: { sample: 200, alloy: 20 }, requirement: '소위 이상 보유', requirementMet: true, done: false, needs: [{ text: '소위 이상 1명', met: true }, { text: '장교 훈련 시설', met: true }] },
      { size: 6, name: '분대 확장 II', cost: { sample: 400, alloy: 60, core: 2 }, requirement: '대위 이상 보유', requirementMet: false, done: false, needs: [{ text: '대위 이상 1명', met: false, detail: '지금 가장 높은 계급은 소위' }, { text: '장교 훈련 시설', met: true }] },
    ],
    rescue: {
      candidates: [
        { id: 'c1', name: '한새봄', background: '간호사', region: '동유럽', aptitude: '침착함', aptitudeText: '의지 +8', suggests: '의무병', willing: true, stats: [['조준', 64], ['체력', 98], ['기동', 221], ['의지', 47]], enlistBlock: null, returnText: '동유럽 공포 −1' },
        { id: 'c2', name: '문가람', background: '요리사', region: '동유럽', aptitude: '평범함', aptitudeText: '두드러진 적성은 없다', willing: false, stats: [['조준', 61], ['체력', 104], ['기동', 214], ['의지', 33]], enlistBlock: '입대를 원하지 않아 영입할 수 없다', returnText: '동유럽 공포 −1' },
      ],
      roster: { count: 8, max: 20 },
      request: null,
      support: 0,
    },
    rankXp: [90, 260, 520, 900, 1400, 2000, 2800],
    foundry: mockFoundry(),
    engineers: 13,
    // 위성 제작 (04 3.4): 창고 1, 궤도 2/3, 주문 1건 진행 중
    satellites: { stock: 1, inUse: 2, capacity: 3, orders: [{ id: 1, quantity: 2, daysLeft: 7, days: 12 }], unitCost: 100, minEngineers: 5, days: 12, engineers: 13, funds: 340 },
    // 부족 자원과 얻는 곳 (결정 51 목업)
    shortages: [
      {
        key: 'sample', name: '에너지 시료', have: 340, shortBy: 40, shortTotal: 40, story: false,
        blocking: [{ kind: 'craft', id: 'gun_dmr_conventional', name: '재래식 지정사수 소총', need: 380, story: false }],
        sources: [
          { kind: 'mission', label: '침묵하는 송신탑', missionId: 'm-gen-a', amount: 120, hoursLeft: 38 },
          { kind: 'monthly', label: '월간 보고 지원금 (12일 뒤, 약 180)', amount: 180 },
        ],
      },
      {
        key: 'alloy', name: '외계 합금', have: 45, shortBy: 15, shortTotal: 15, story: false,
        blocking: [{ kind: 'craft', id: 'gun_dmr_conventional', name: '재래식 지정사수 소총', need: 60, story: false }],
        sources: [
          { kind: 'mission', label: '붉은 둥지', missionId: 'm-gen-b', amount: 40, hoursLeft: 20 },
          { kind: 'crash', label: '추락지·착륙지 회수' },
        ],
      },
    ],
    notices: ['개량 완료: 정밀 회수 기법', '연구 완료: 레이저 무기'],
    // 지휘실 위기·주의 (결정 52) 목업
    alerts: [
      { id: 'panic:eu-west', tone: 'risk', text: '서유럽 공포 5 / 5 — 월말에 이탈할 수 있다', go: 'command' },
      { id: 'defection', tone: 'caution', text: '협약 이탈 2 / 7개 지역 — 7개면 패배', go: 'command' },
    ],
    // 분대 설계 3.5 표 [잠정]
    weaponStats: {
      rifle: { magazine: 30, reloadSec: 1.6 },
      shotgun: { magazine: 6, reloadSec: 0.4, perShell: true },
      sniper: { magazine: 5, reloadSec: 2.2 },
      mg: { magazine: 100, reloadSec: 3.5 },
    },
    // 전략층 설계 1.2절 시작 상태 + 목업용 장교 훈련 시설·굴착 중 칸 [잠정]
    layout: {
      power: { used: 8, supply: 12 },
      cells: [
        { floor: 1, col: 3, state: 'built', name: '승강 통로' },
        { floor: 1, col: 2, state: 'built', name: '위성 관제소' },
        { floor: 1, col: 1, state: 'built', name: '발전실' },
        { floor: 1, col: 0, state: 'built', name: '발전실' },
        { floor: 1, col: 4, state: 'built', name: '장교 훈련 시설', tab: 'training' },
        { floor: 1, col: 5, state: 'building', name: '연구동', daysLeft: 6 },
        { floor: 1, col: 6, state: 'empty' },
        { floor: 2, col: 3, state: 'digging', daysLeft: 3 },
        { floor: 2, col: 1, state: 'rock', steam: true },
        { floor: 3, col: 5, state: 'rock', steam: true },
        { floor: 4, col: 2, state: 'rock', steam: true },
      ],
    },
  };
  refreshMockChoices(vm);
  // 협약 요청 (04 3.6 목업): 납품 가능 1건 + 재료 부족 1건
  vm.councilRequests = [
    { id: 'req-1', regionName: '서유럽', label: '외계 합금 20', item: 'alloy', quantity: 20, have: vm.materials.alloy, rewardText: '자금 +56 · 기술자 +1 · 공포 −1', daysLeft: 9, block: null },
    { id: 'req-2', regionName: '동아시아', label: '핵심 부품 3', item: 'core', quantity: 3, have: vm.materials.core, rewardText: '자금 +80 · 과학자 +2 · 공포 −1', daysLeft: 2, block: `보유 ${vm.materials.core}/3` },
  ];
  // 장교 훈련 과제 (목업: 유럽 권역 보너스로 50% 할인, 첫 과제 이수, 소위 4 이상만 있음)
  vm.trainings = TRAINING_PROJECTS.map((d, i) => ({
    id: d.id,
    name: d.name,
    desc: d.description,
    state: i === 0 ? 'done' : d.minRank <= 4 ? 'available' : 'locked',
    cost: Object.fromEntries(Object.entries(d.cost).map(([k, v]) => [k, Math.ceil((v ?? 0) / 2)])),
    baseCost: d.cost,
    requirement: `${RANK_NAMES[d.minRank]} 이상 장교 1명 · 장교 훈련 시설`,
    needs: [
      { text: `${RANK_NAMES[d.minRank]} 이상 1명`, met: i === 0 || d.minRank <= 4 },
      { text: '장교 훈련 시설', met: true },
    ],
    target: trainingTarget(d.effect, vm.roster),
  }));
  return vm;
}

function pay(vm: BaseViewModel, cost: Cost): boolean {
  if (!canAfford(vm.materials, cost)) return false;
  for (const [k, v] of Object.entries(cost)) vm.materials[k as keyof typeof vm.materials] -= v ?? 0;
  return true;
}

/** 목업 동작: 화면 확인용으로만 상태를 바꾼다 (실제 규칙은 메타 쪽) */
export const mockActions = {
  foundryStart(vm: BaseViewModel, id: string): void {
    const f = vm.foundry?.find((x) => x.def.id === id);
    if (!f || f.status !== 'available' || vm.materials.sample < f.funds) return;
    vm.materials.sample -= f.funds;
    f.status = 'active';
    f.daysLeft = f.days;
    f.paused = false;
    f.shortages = [{ kind: 'active' }];
  },
  foundryCancel(vm: BaseViewModel, id: string): void {
    const f = vm.foundry?.find((x) => x.def.id === id);
    if (!f || f.status !== 'active') return;
    vm.materials.sample += Math.floor(f.funds * 0.5);
    f.status = 'available';
    delete f.daysLeft;
    delete f.paused;
    f.shortages = [];
  },
  orderSatellites(vm: BaseViewModel, quantity: number): void {
    const s = vm.satellites;
    if (!s || s.engineers < s.minEngineers || vm.materials.sample < s.unitCost * quantity) return;
    vm.materials.sample -= s.unitCost * quantity;
    s.funds = vm.materials.sample;
    s.orders.push({ id: s.orders.length + 1, quantity, daysLeft: s.days, days: s.days });
  },
  enlist(vm: BaseViewModel, id: string): void {
    const row = vm.rescue.candidates.find((x) => x.id === id);
    if (!row || row.enlistBlock) return;
    vm.roster.push({ ...soldier(vm.roster.length + vm.memorial.length, 'rookie', 0), id: row.id, name: row.name });
    mockActions.returnHome(vm, id);
  },
  returnHome(vm: BaseViewModel, id: string): void {
    vm.rescue = { ...vm.rescue, candidates: vm.rescue.candidates.filter((x) => x.id !== id), roster: { ...vm.rescue.roster, count: vm.roster.length } };
  },
  craft(vm: BaseViewModel, id: string): void {
    const c = vm.crafts.find((x) => x.id === id);
    if (!c || !c.unlocked || !pay(vm, c.cost)) return;
    const g = vm.items.find((x) => x.id === id) ?? vm.armors.find((x) => x.id === id);
    if (g && g.owned !== null) g.owned++;
    c.owned = (c.owned ?? 0) + 1;
  },
  research(vm: BaseViewModel, id: string): void {
    const r = vm.research.find((x) => x.id === id);
    if (!r || r.state !== 'available' || vm.research.some((x) => x.state === 'active') || !pay(vm, r.cost)) return;
    r.state = 'active';
    r.progress = 0;
  },
  squadUpgrade(vm: BaseViewModel, size: number): void {
    const u = vm.squadUpgrades.find((x) => x.size === size);
    if (!u || u.done || !u.requirementMet || u.size !== vm.squadSize + 1 || !pay(vm, u.cost)) return;
    u.done = true;
    vm.squadSize = u.size;
  },
  promote(vm: BaseViewModel, soldierId: string, abilityId: string): void {
    const p = vm.promotions.find((x) => x.soldierId === soldierId);
    const s = vm.roster.find((x) => x.id === soldierId);
    if (!p || !s || !p.choices.some((c) => c.id === abilityId)) return;
    s.rank = p.rank;
    s.aim += p.aimGain;
    if (p.newClass) s.classId = p.newClass;
    s.abilities.push(abilityId);
    vm.promotions = vm.promotions.filter((x) => x !== p);
  },
  fireMode(vm: BaseViewModel, soldierId: string, mode: FireMode): void {
    const s = vm.roster.find((x) => x.id === soldierId);
    if (s && soldierFireModes(s).includes(mode)) s.loadout.fireMode = mode;
  },
  targetPriority(vm: BaseViewModel, soldierId: string, priority: TargetPriority): void {
    const s = vm.roster.find((x) => x.id === soldierId);
    if (s) s.targetPriority = priority;
  },
  fulfillRequest(vm: BaseViewModel, requestId: string): void {
    const r = vm.councilRequests?.find((x) => x.id === requestId);
    if (!r || r.block) return;
    if (r.label.startsWith('외계 합금')) vm.materials.alloy -= r.quantity;
    vm.materials.sample += 56;
    vm.councilRequests = vm.councilRequests!.filter((x) => x !== r);
  },
  training(vm: BaseViewModel, trainingId: string): void {
    const t = vm.trainings?.find((x) => x.id === trainingId);
    if (!t || t.state !== 'available' || !pay(vm, t.cost)) return;
    t.state = 'done';
  },
  /** 병과 선택 (결정 37 목업): 일병 진급·병과 기본 총·일병 능력 */
  chooseClass(vm: BaseViewModel, soldierId: string, classId: CombatClassId): void {
    const s = vm.roster.find((x) => x.id === soldierId);
    if (!s || !vm.classChoice?.pending.includes(soldierId)) return;
    const trait = classRule(classId).trait;
    s.classId = classId;
    s.rank = 1;
    s.maxHp += trait.maxHp;
    s.mobility += trait.mobility;
    s.defense += trait.defense;
    s.loadout.gun = CLASS_DEFAULT_GUN[classId];
    s.loadout.weaponTier = 'conventional';
    // 고정 계급 능력은 모두 얻는다 (의무병 일병 2개, 결정 45)
    for (const a of abilityOptions(classId, 1)) if (!s.abilities.includes(a.id)) s.abilities.push(a.id);
    refreshMockChoices(vm);
  },
  equip(vm: BaseViewModel, soldierId: string, change: EquipChange): void {
    const s = vm.roster.find((x) => x.id === soldierId);
    if (!s) return;
    if (change.slot === 'weapon') {
      const opt = vm.gunOptions?.[s.id]?.find((o) => o.gun === (change.gun ?? soldierGun(s)) && o.tier === change.tier);
      if (opt && !gunOptionBlocked(opt) && !opt.equipped) {
        // 재고: 들던 총은 돌려놓고 새 총을 꺼낸다 (기본 총 재래식은 무한)
        const old = gunStockItem(soldierGun(s), s.loadout.weaponTier);
        if (old) mockGunStock[old] = (mockGunStock[old] ?? 0) + 1;
        const neu = gunStockItem(opt.gun, opt.tier);
        if (neu) mockGunStock[neu] = (mockGunStock[neu] ?? 0) - 1;
        s.loadout.gun = opt.gun;
        s.loadout.weaponTier = opt.tier;
        s.loadout.fireMode = fitFireMode(opt.gun, s.loadout.fireMode);
        refreshMockChoices(vm);
      }
    } else if (change.slot === 'armor') {
      s.loadout.armor = change.id;
    } else {
      s.loadout.items = change.id ? [change.id] : [];
    }
  },
};

/**
 * 목업 디브리핑 재료: 목업 기지의 앞 5명이 출격해 성공한 작전.
 * 1명 전사, 1명 부상, 1명 진급, 신병 1명 병과 선택 대기(결정 37), 1명은 사격 없음(업기 전담).
 */
export function createMockDebrief(vm: BaseViewModel): {
  report: MissionReport;
  mission: MissionOffer;
  before: SoldierRecord[];
  after: SoldierRecord[];
  loot: { secured: Partial<Record<string, number>>; recovered: Partial<Record<string, number>> };
} {
  const before = vm.roster.slice(0, 5).map((s) => ({ ...s, loadout: { ...s.loadout, items: s.loadout.items.slice() } }));
  const mission = vm.missions[0];
  const report: MissionReport = {
    missionId: mission.id,
    outcome: 'success',
    timeSec: 612,
    materialsGained: { sample: 84, alloy: 12 },
    soldiers: [
      { id: before[0].id, outcome: 'ok', kills: 61, damageTaken: 38, downedCount: 0, shotsFired: 420, shotsHit: 301 },
      { id: before[1].id, outcome: 'wounded', kills: 34, damageTaken: 92, downedCount: 1, shotsFired: 118, shotsHit: 97 },
      { id: before[2].id, outcome: 'ok', kills: 48, damageTaken: 20, downedCount: 0, shotsFired: 640, shotsHit: 352 },
      { id: before[3].id, outcome: 'kia', kills: 9, damageTaken: 140, downedCount: 2, shotsFired: 96, shotsHit: 51 },
      { id: before[4].id, outcome: 'ok', kills: 0, damageTaken: 12, downedCount: 0, shotsFired: 0, shotsHit: 0 },
    ],
  };
  const after = before
    .filter((_, i) => i !== 3)
    .map((s, i) => {
      const gain = [140, 95, 120, 0, 110][i === 3 ? 4 : i] ?? 0;
      const next: SoldierRecord = { ...s, xp: s.xp + gain };
      if (i === 1) next.woundMissions = 2;
      if (i === 2) next.rank = (s.rank + 1) as RankIndex;
      // i === 3: 신병은 경험치 +110 으로 일병 경험치를 채워 병과 선택 대기가 된다 (결정 37, 진급은 병영에서)
      return next;
    });
  // 결정 27: 대원이 주운 것(확보) + 성공 시 회수반이 현장 잔여분 수거 [목업 수치]
  const loot = {
    secured: { sample: 58, alloy: 9, fragment: 4, core: 1, 'specimen:chaser': 1 },
    recovered: { sample: 26, alloy: 3, fragment: 2, rare: 1, 'specimen:runner': 1 },
  };
  return { report, mission, before, after, loot };
}

// ---------- 총기·병과 선택 목업 (결정 35·37) ----------

/** 목업 총기 재고 (재고 단위 = 총기 × 단계). 기본 총 재래식은 무한 */
const MOCK_GUN_STOCK: Readonly<Record<string, number>> = { gun_battle_rifle_conventional: 1, gun_dmr_conventional: 1, gun_carbine_conventional: 0 };
/** 목업에서 연구로 열린 총 (나머지 unlock 총은 잠김) */
const MOCK_GUN_UNLOCKED = new Set<string>(['dmr']);
let mockGunStock: Record<string, number> = { ...MOCK_GUN_STOCK };

function mockGunOptions(vm: BaseViewModel, s: SoldierRecord): GunOptionView[] {
  const held = soldierGun(s);
  const out: GunOptionView[] = [];
  for (const g of gunsForClass(s.classId)) {
    for (const tier of TIER_ORDER) {
      const stockItem = gunStockItem(g.id, tier);
      out.push({
        gun: g.id,
        tier,
        name: gunDisplayName(g.id, tier),
        desc: g.description,
        stock: stockItem ? (mockGunStock[stockItem] ?? 0) : null,
        unlocked: (!g.unlock || MOCK_GUN_UNLOCKED.has(g.id)) && vm.unlockedTiers.includes(tier),
        equipped: held === g.id && s.loadout.weaponTier === tier,
        stats: gunStats(g.id, tier),
        ...(g.standard && vm.weaponStats?.[g.family]?.perShell ? { perShell: true } : {}),
      });
    }
  }
  return out;
}

/** 총기 선택지·병과 선택 대기를 명단에서 다시 계산한다 */
function refreshMockChoices(vm: BaseViewModel): void {
  vm.gunOptions = Object.fromEntries(vm.roster.map((s) => [s.id, mockGunOptions(vm, s)]));
  const weights = Object.fromEntries(COMBAT_CLASSES.map((c) => [c, 1 / (1 + vm.roster.filter((s) => s.classId === c).length)])) as Record<CombatClassId, number>;
  const rec = recommendedClasses(weights);
  vm.classChoice = {
    pending: vm.roster.filter((s) => s.classId === 'rookie' && s.rank === 0 && s.xp >= RANK_XP[1]).map((s) => s.id),
    options: COMBAT_CLASSES.map((c) => {
      return {
        classId: c,
        trait: classTraitText(classRule(c).trait),
        abilities: abilityOptions(c, 1).map((a) => ({ id: a.id, name: a.name, desc: a.description })),
        guns: GUNS.filter((g) => g.classes.includes(c)).map((g) => g.name),
        recommended: rec.includes(c),
      };
    }),
  };
}

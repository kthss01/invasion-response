// 작전 정보 (작전실·지구본 브리핑의 그림 중심 개편): 예상되는 적, 보상 재료, 고르지 않으면 생기는 일, 현지 시각.
// 작전 정의(챕터·일반 작전)와 밸런스에서 읽기만 한다. 규칙·저장 형식·수치는 바꾸지 않는다.
// 아직 만나지 못한 적은 이름도 모습도 넘기지 않는다(look·name 이 null). 아는지는 연구실 그림 가림과 같은 기준이다 (facilityInfo enemyKnown).
import { BALANCE } from '../../content/balance';
import { ALIEN_SKIN_NAMES, MATERIAL_NAMES, itemName } from '../../content/content';
import { CHAPTERS } from '../../content/chapters';
import { GEL_MAX } from '../../content/gel';
import { STORY_MISSIONS } from '../../content/missions';
import { ENEMY_RESEARCH } from '../../content/research';
import { STRATEGY_REGIONS } from '../../content/strategy';
import { ALIEN_SKINS, crowdFamilyForChapter, skinForEnemy, type AlienSkin, type CrowdFamily } from '../../content/visuals';
import { nowHour } from '../../meta/clock';
import { gelCansFor } from '../../meta/gel';
import { missionExtraRewards } from '../../meta/missions';
import type { CampaignState } from '../../meta/types';
import { defaultSquad, missionChapter, resolveMissionBalance } from '../../simulation/launch';
import { resolveChapterBalance } from '../../content/chapters';
import type { Enemy } from '../../simulation/state';
import type { MissionOffer } from '../../squad/contract';
import { enemyKnown } from './facilityInfo';

/** 예상되는 적 한 종류. 모르는 적이면 look·name 이 null (미확인 신호) */
export interface ThreatView {
  look: string | null;
  name: string | null;
  /** 보스급 (크게 보인다) */
  boss: boolean;
}

/** 보상 한 칸: 품목 키·양. masked = 모르는 적의 유해·포로 (그림·이름을 가린다) */
export interface RewardView {
  key: string;
  amount: number;
  name: string;
  masked: boolean;
  /** 작전 중에 확보해야 얻는 것 (공생 겔 통). 양은 최대치다 */
  field?: boolean;
}

/** 그림 빛: 작전 지역의 현지 시각 (실내 작전은 실내 빛) */
export type SceneTime = 'day' | 'dawn' | 'dusk' | 'night' | 'interior';

export interface MissionIntelView {
  threats: ThreatView[];
  rewards: RewardView[];
  /** 현지 시각 0~24 */
  localHour: number;
  time: SceneTime;
  /** 고르지 않으면 생기는 일 (한 줄씩) */
  ignore: string[];
}

/** 예상 적 후보: 외형 ID, 아는지 볼 연구 ID, 첫 조우 키(있으면 조우 기록으로도 안다) */
interface Candidate {
  look: string;
  research: string | null;
  sight: string | null;
  name: string;
  boss: boolean;
}

const RESEARCH_NAME = new Map(ENEMY_RESEARCH.map((e) => [e.id, e.name]));
/** 외형 ID 와 적 설계 ID 가 다른 것 */
const RESEARCH_OF: Readonly<Record<string, string>> = { boss: 'invasion_leader' };
/** 첫 조우 기록(FirstSight 키)이 그 외형만 가리키는 것. 그 밖의 특수 적은 연구·창고로만 안다 */
const SIGHT_LOOKS: ReadonlySet<string> = new Set(['chaser', 'runner', 'brute', 'spitter', 'warden', 'boss']);
const BOSS_LOOK: Readonly<Record<string, string>> = { brood_mother: 'brood_mother', walker: 'walker', nest_controller: 'nest_controller', overseer: 'overseer' };

function special(look: string, boss = false): Candidate {
  const research = RESEARCH_OF[look] ?? look;
  return { look, research, sight: SIGHT_LOOKS.has(look) ? look : null, name: RESEARCH_NAME.get(research) ?? look, boss };
}

function crowd(kind: 'chaser' | 'runner' | 'brute', skin: AlienSkin): Candidate {
  if (skin === 'vanguard') return { look: kind, research: kind, sight: kind, name: ALIEN_SKIN_NAMES.vanguard[kind], boss: false };
  return { look: `${kind}@${skin}`, research: null, sight: `@${skin}`, name: ALIEN_SKIN_NAMES[skin][kind], boss: false };
}

/** 이 작전의 군중 계통: 스토리는 자기 챕터, 그 밖은 진행 중인 스토리 챕터 (app startCampaignRun 과 같다) */
export function missionCrowd(offer: MissionOffer, storyChapter: number): CrowdFamily {
  return crowdFamilyForChapter(offer.story ? missionChapter(offer).number : storyChapter);
}

/** 진행 중인 스토리 챕터 번호 (1~7) */
export function storyChapterOf(c: CampaignState): number {
  return Math.min(c.storyProgress + 1, CHAPTERS.length);
}

/** 작전 정의에서 나올 수 있는 적 (외형 기준, 중복 없이). 군중 → 특수 → 보스 순 */
export function missionCandidates(offer: MissionOffer, family: CrowdFamily): Candidate[] {
  const chapter = missionChapter(offer);
  const balance = resolveMissionBalance(resolveChapterBalance(BALANCE, chapter), { mission: offer, squad: defaultSquad(4), threat: 0 });
  const skins: readonly AlienSkin[] = family === 'mixed' ? ALIEN_SKINS : [family];
  const out: Candidate[] = [];
  const add = (c: Candidate): void => {
    if (!out.some((x) => x.look === c.look)) out.push(c);
  };
  const addKind = (k: string): void => {
    if (k === 'chaser' || k === 'runner' || k === 'brute') for (const s of skins) add(crowd(k, s));
    else if (k === 'spitter') add(special('spitter'));
  };
  for (const seg of balance.spawn.schedule) for (const [k, w] of Object.entries(seg.weights)) if ((w ?? 0) > 0) addKind(k);
  const o = chapter.objective;
  if (o.kind === 'destroy') addKind(o.spawnKind);
  if (o.kind === 'capture') {
    if (o.summon) addKind(o.summon.kind);
    add(special('warden'));
  }
  if (o.kind === 'raid' || balance.spawn.commanderTimes.length > 0) add(special('warden'));
  if (chapter.linkers) add(special('linker'));
  if (chapter.gliders) add(special('glider'));
  if (chapter.controllers) add(special('controller'));
  if (chapter.troopers) add(special('trooper'));
  if (chapter.breakers) add(special('breaker'));
  if (chapter.repairDrones) add(special('repair_drone'));
  if (chapter.boss.enabled) {
    const profile = chapter.boss.profile;
    if (profile === 'brood_mother') add(special('infector'));
    if (profile === 'nest_controller') add(special('linker'));
    add(special(profile ? BOSS_LOOK[profile] : 'boss', true));
    if (profile === 'overseer') add(special('origin', true));
  }
  return out;
}

function knownCandidate(c: CampaignState, x: Candidate): boolean {
  if (x.sight && (c.encountered ?? []).includes(x.sight)) return true;
  return x.research !== null && enemyKnown(c, x.research);
}

/** 예상되는 적 (모르는 적은 미확인) */
export function missionThreats(c: CampaignState, offer: MissionOffer): ThreatView[] {
  return missionCandidates(offer, missionCrowd(offer, storyChapterOf(c))).map((x) =>
    knownCandidate(c, x) ? { look: x.look, name: x.name, boss: x.boss } : { look: null, name: null, boss: x.boss },
  );
}

/**
 * 그림에서 가릴 적: 아직 모르는 외형. 외형은 aliens/choose.ts 와 같은 순서로 고른다
 * (역할 → 원거리 → 정예 → 보스 → 계통 군중)
 */
export function unknownEnemyFilter(c: CampaignState, offer: MissionOffer): (e: Enemy) => boolean {
  const family = missionCrowd(offer, storyChapterOf(c));
  const known = new Set(missionCandidates(offer, family).filter((x) => knownCandidate(c, x)).map((x) => x.look));
  return (e) => {
    if (e.rival || e.fixed || e.role === 'outpost_spire') return false; // 구조물은 작전 목표 물체다
    const look = e.role ?? (e.ranged ? 'spitter' : e.elite ? 'warden' : e.kind === 'boss' ? 'boss' : null);
    if (look) return !known.has(look) && !knownCandidate(c, special(look));
    const skin = skinForEnemy(family, e.id);
    return !knownCandidate(c, crowd(e.kind as 'chaser' | 'runner' | 'brute', skin));
  };
}

/** 품목 키가 가리키는 적 (유해·포로·노획 무기). 아니면 null */
function enemyOfKey(key: string): string | null {
  const m = /^(specimen|captive|weapon):(.+)$/.exec(key);
  return m ? m[2] : null;
}

/** 보상 재료: 기본 보상 + 확장 재료 + 스토리 보장 노획물 */
export function missionRewards(c: CampaignState, offer: MissionOffer): RewardView[] {
  const bag: Record<string, number> = {};
  const put = (k: string, n: number | undefined): void => {
    if (n && n > 0) bag[k] = (bag[k] ?? 0) + n;
  };
  for (const [k, n] of Object.entries(offer.rewards)) put(k, n);
  for (const [k, n] of Object.entries(missionExtraRewards(offer))) put(k, n);
  if (offer.story) {
    const def = STORY_MISSIONS.find((s) => s.chapterId === offer.chapterId);
    for (const [k, n] of Object.entries(def?.storyLoot ?? {})) put(k, n);
  }
  const views: RewardView[] = Object.entries(bag).map(([key, amount]) => {
    const enemy = enemyOfKey(key);
    const masked = enemy !== null && !enemyKnown(c, enemy);
    const name = masked ? '미확인 표본' : key === 'sample' || key === 'alloy' || key === 'core' ? MATERIAL_NAMES[key] : itemName(key);
    return { key, amount, name, masked };
  });
  if (gelCansFor(c, offer) > 0) views.push({ key: 'gel', amount: GEL_MAX, name: itemName('gel'), masked: false, field: true });
  return views;
}

/** 현지 시각: 캠페인 시각(협약 본부 기준 = 경도 0)에 지역 경도를 더한다 */
export function localHourOf(c: CampaignState, offer: MissionOffer): number {
  const lon = STRATEGY_REGIONS.find((r) => r.id === offer.regionId)?.lon ?? 0;
  const h = (nowHour(c) + lon / 15) % 24;
  return h < 0 ? h + 24 : h;
}

export function sceneTime(hour: number, interior: boolean): SceneTime {
  if (interior) return 'interior';
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19.5) return 'dusk';
  return 'night';
}

/** 고르지 않으면 생기는 일 */
export function ignoreLines(c: CampaignState, offer: MissionOffer): string[] {
  if (offer.story) return ['기다려도 사라지지 않는다. 그동안 침공은 계속 진행된다'];
  const out: string[] = [];
  if (offer.groupId) out.push('같은 납치 묶음에서 한 곳만 대응할 수 있다. 나머지는 미대응으로 공포가 오른다');
  if (offer.threatOnIgnore > 0) out.push(`${offer.region.split(' · ')[0] || '그 지역'} 공포 +${offer.threatOnIgnore}`);
  if (offer.expiresAtHour !== undefined) {
    const left = Math.max(0, offer.expiresAtHour - nowHour(c));
    out.push(left <= 0 ? '시한이 지나 곧 사라진다' : `${Math.ceil(left)}시간 안에 나가지 않으면 사라진다`);
  }
  if (out.length === 0) out.push('다른 일반 작전으로 출격하면 사라진다');
  return out;
}

export function missionIntel(c: CampaignState, offer: MissionOffer): MissionIntelView {
  const localHour = localHourOf(c, offer);
  return {
    threats: missionThreats(c, offer),
    rewards: missionRewards(c, offer),
    localHour,
    time: sceneTime(localHour, missionChapter(offer).interior !== undefined),
    ignore: ignoreLines(c, offer),
  };
}

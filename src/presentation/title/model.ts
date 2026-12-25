// 게임 시작(타이틀) 화면이 읽는 표시용 상태와 순수 함수. DOM 을 쓰지 않는다.
// 결정 23: "게임 시작화면도 XCOM 느낌" — 군사 지휘 단말기 분위기, 어두운 상황판 배경, 자체 조직 표장.
// 원작 타이틀·로고·글꼴은 쓰지 않는다. 이어하기는 저장이 있을 때만 보인다.
import type { CampaignSetupView } from './setup';
import type { ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import type { WorldRegion } from '../base/homeArt';

/** 저장 요약 (이어하기 카드). 저장 형식은 src/meta 담당이고, 여기서는 표시 문자열만 받는다 */
export interface SaveSummary {
  /** 예: "침공 2개월 차 · 14일" */
  when: string;
  /** 예: "대원 9명 · 스토리 2 / 7" */
  detail: string;
  /** 예: "협약 이탈 1 / 7" */
  status?: string;
  /** 가장 계급이 높은 대원 (초상). label 예: "대위 강지안" */
  leader?: { id: string; classId: ClassId; rank: RankIndex; tier: WeaponTier; label: string };
  /** 지역 상태 (작은 지도). 없으면 지도를 그리지 않는다 */
  regions?: WorldRegion[];
}

export interface TitleSettings {
  /** 0~100 */
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  /** 화면 흔들림 */
  screenShake: boolean;
  /** 움직임 줄이기 (배경 레이더·깜빡임 끔) */
  reducedMotion: boolean;
}

export const DEFAULT_SETTINGS: TitleSettings = {
  masterVolume: 80,
  musicVolume: 60,
  sfxVolume: 80,
  screenShake: true,
  reducedMotion: false,
};

export interface CreditSection {
  title: string;
  lines: string[];
}

export interface TitleViewModel {
  gameTitle: string;
  tagline: string;
  /** 조직명 [잠정] */
  orgName: string;
  version: string;
  save: SaveSummary | null;
  settings: TitleSettings;
  credits: CreditSection[];
  /** 새 캠페인 시작 설정 (결정 49). 있으면 "새 캠페인"이 시작 권역·난이도 화면을 연다 */
  setup?: CampaignSetupView;
  /** 프롤로그를 다시 볼 수 있는가 (결정 69). 있으면 메뉴에 "프롤로그 보기"가 나온다 */
  prologue?: boolean;
}

export type TitleMenuId = 'new' | 'continue' | 'prologue' | 'sandbox' | 'settings' | 'credits';
export type TitlePanel = 'menu' | 'settings' | 'credits' | 'confirmNew' | 'setup';

export interface TitleUiState {
  panel: TitlePanel;
  /** 시작 설정 화면에서 고른 권역·난이도 */
  setupArea?: string;
  setupDifficulty?: 'normal' | 'hard';
}

export interface TitleMenuItem {
  id: TitleMenuId;
  label: string;
  desc: string;
  primary?: boolean;
  /** 캠페인과 분리된 항목 (테스트 모드). 메뉴에서 구분선·다른 색으로 보인다 */
  separate?: boolean;
}

/** 메뉴 항목. 저장이 있으면 이어하기가 맨 위(기본 선택)다 */
export function titleMenu(vm: TitleViewModel): TitleMenuItem[] {
  const items: TitleMenuItem[] = [];
  if (vm.save) items.push({ id: 'continue', label: '이어하기', desc: `${vm.save.when} 기록에서 계속`, primary: true });
  items.push({ id: 'new', label: '새 캠페인', desc: '본부 권역을 고르고 침공 대응을 시작', primary: !vm.save });
  if (vm.prologue) items.push({ id: 'prologue', label: '프롤로그 보기', desc: '침공이 시작된 밤' });
  // 테스트 모드 (결정 40): 캠페인과 분리된 시험장. 결과는 캠페인에 반영되지 않는다
  items.push({ id: 'sandbox', label: '테스트 모드', desc: '결과는 캠페인에 반영되지 않음', separate: true });
  items.push({ id: 'settings', label: '설정', desc: '소리·화면 효과' });
  items.push({ id: 'credits', label: '제작진', desc: '만든 사람과 사용한 자료' });
  return items;
}

/** 0~100 으로 자른다 */
export function clampVolume(n: number): number {
  return Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 0)));
}

/** 설정 한 항목 바꾸기 (입력을 바꾸지 않고 새 객체) */
export function patchSettings(s: TitleSettings, patch: Partial<TitleSettings>): TitleSettings {
  const next = { ...s, ...patch };
  next.masterVolume = clampVolume(next.masterVolume);
  next.musicVolume = clampVolume(next.musicVolume);
  next.sfxVolume = clampVolume(next.sfxVolume);
  return next;
}

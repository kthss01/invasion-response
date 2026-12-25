// 개발·E2E 전용: 목업 데이터로 타이틀 화면을 띄운다 (검증 훅 __sl.titleMock 에서만 불러온다).
// 새 캠페인·이어하기는 기록만 한다(실제 화면 흐름 연결은 chapter-system 세션이 app.ts 통합 때 한다).
import { campaignSetupView } from './setup';
import { lonLatToMap } from '../command/geo';
import { STRATEGY_REGIONS } from '../../content/strategy';
import { visualSettings } from '../visualSettings';
import { audio } from '../../audio';
import { GAME_TITLE } from '../../content/content';
import { DEFAULT_SETTINGS, type TitleSettings, type TitleViewModel } from './model';
import { TitleScreen } from './titleScreen';

export const MOCK_CREDITS: TitleViewModel['credits'] = [
  { title: '■ 기획·개발', lines: ['Invasion Response 프로젝트', '설계·구현 보조: Claude Code'] },
  {
    title: '■ 그래픽',
    lines: ['Sci-Fi Facility Asset Pack — Murphy’s Dad (CC0 1.0)', '외계체·대원·지도·표장·아이콘: 프로젝트 자체 제작(코드로 그림)'],
  },
  { title: '■ 소리', lines: ['효과음·경보음·음악: 코드로 직접 합성(Web Audio) — 결정 25'] },
  {
    title: '■ 알림',
    lines: ['이 게임은 비공식 팬 프로젝트다.', '전략 게임 장르의 시스템 구조에서 영감을 받았고, 원작의 이름·캐릭터·아트·UI·로고·음악은 쓰지 않는다.'],
  },
];

/** 사운드 설정(0~1) → 타이틀 설정 음량(0~100). 통합 때도 이 대응을 쓰면 된다 */
export function settingsFromAudio(base: TitleSettings = DEFAULT_SETTINGS): TitleSettings {
  const v = audio.engine.settings.volume;
  // 화면 흔들림·움직임 줄이기는 공용 화면 연출 설정(visualSettings)이 원본이다
  const vis = visualSettings();
  return {
    ...base,
    masterVolume: Math.round(v.master * 100),
    musicVolume: Math.round(v.music * 100),
    sfxVolume: Math.round(v.sfx * 100),
    screenShake: vis.shake !== 'off',
    reducedMotion: vis.reduceMotion,
  };
}

/** 타이틀 설정 음량 → 사운드 엔진 (엔진이 저장소에 보관한다) */
export function applyAudioSettings(s: TitleSettings): void {
  audio.engine.setVolume('master', s.masterVolume / 100);
  audio.engine.setVolume('music', s.musicVolume / 100);
  audio.engine.setVolume('sfx', s.sfxVolume / 100);
}

export function createMockTitle(hasSave: boolean): TitleViewModel {
  return {
    gameTitle: GAME_TITLE,
    tagline: '외계 침공 대응 지휘 단말기',
    orgName: '방위 협약 직속 대응 본부 [가칭]',
    version: 'v0.4 개발판',
    save: hasSave
      ? {
          when: '침공 2개월 차 · 14일',
          detail: '대원 9명 · 스토리 2 / 7 · 위성 4기',
          status: '협약 이탈 1 / 7',
          leader: { id: 's1', classId: 'assault', rank: 5, tier: 'conventional', label: '중위 강지안' },
          regions: STRATEGY_REGIONS.map((d, i) => ({ ...lonLatToMap(d.lon, d.lat), left: i === 4, panic: (i * 2) % 5 })),
        }
      : null,
    settings: settingsFromAudio(),
    credits: MOCK_CREDITS,
    setup: campaignSetupView(),
  };
}

export interface TitleMockHandle {
  screen: TitleScreen;
  vm: TitleViewModel;
  log: string[];
  settings: TitleSettings[];
  close(): void;
}

export function openTitleMock(host: HTMLElement, hasSave = true): TitleMockHandle {
  const vm = createMockTitle(hasSave);
  const handle: TitleMockHandle = {
    screen: null as unknown as TitleScreen,
    vm,
    log: [],
    settings: [],
    close: () => {
      off();
      handle.screen.hide();
    },
  };
  handle.screen = new TitleScreen(host, {
    newCampaign: (choice) => handle.log.push(choice ? `new:${choice.areaId}:${choice.hqRegion}:${choice.difficulty}` : 'new'),
    continueCampaign: () => handle.log.push('continue'),
    changeSettings: (s) => {
      handle.settings.push(s);
      handle.vm = { ...handle.vm, settings: s };
      applyAudioSettings(s);
    },
  });
  // 구석 소리 버튼·M 키로 음량이 바뀌어도 타이틀 설정 표시를 맞춘다 (저장은 엔진 한 곳). 통합 때도 같은 방식으로 구독·해제한다
  const off = audio.engine.onChange(() => {
    const next = settingsFromAudio(handle.vm.settings);
    const cur = handle.vm.settings;
    if (next.masterVolume === cur.masterVolume && next.musicVolume === cur.musicVolume && next.sfxVolume === cur.sfxVolume) return;
    handle.vm = { ...handle.vm, settings: next };
    handle.screen.update(handle.vm);
  });
  handle.screen.show(vm);
  return handle;
}

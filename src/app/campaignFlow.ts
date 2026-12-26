// 캠페인 화면 흐름 (작업 명세 03 7단계, 결정 93): 타이틀 → 지구본(시간 진행·사건 카드) ↔ 시설 화면 → 출격 → 런 → 디브리핑 → 지구본.
// 지구본이 기본 화면이다. 새 캠페인·이어하기·귀환·엔딩 뒤에 바로 열리고, 시설 화면에서 나오면 지구본으로 돌아온다.
// 화면(타이틀·기지·지휘소·디브리핑)은 각 세션이 만든 컨트롤러를 그대로 쓰고, 이 파일은 캠페인 상태·저장·전환만 맡는다.
// 런 자체(고정 스텝 루프·HUD)는 app.ts 가 돌리고, 끝나면 finishRun(state) 으로 넘겨받는다.
import { STORY_CHAPTER_COUNT } from '../content/missions';
import { audio } from '../audio';
import { GAME_TITLE } from '../content/content';
import {
  abandonActiveMission,
  activeContacts,
  airLaunchFor,
  applyAirReport,
  applyMissionReport,
  campaignComplete,
  campaignLost,
  launchBlocker,
  launchSatellite,
  load,
  missionExtraRewards,
  newCampaign,
  pilotOf,
  nowHour,
  readyInterceptors,
  startResearch,
  resolveIncident,
  rushFinish,
  rushRepair,
  type RushDone,
  squadronLimit,
  launchWing,
  wingGaps,
  save,
  type CampaignState,
  type MissionDebrief,
  ufoSightKey,
} from '../meta';
import { BaseScreen } from '../presentation/base/baseScreen';
import { bindBaseActions, campaignToBaseVm, campaignToDefeatView, completionNotices } from '../presentation/base/campaignAdapter';
import { DefeatScreen } from '../presentation/base/defeat';
import { campaignToEndingView, EndingScreen } from '../presentation/base/ending';
import { buildDebrief, DebriefScreen } from '../presentation/base/debrief';
import type { BaseTab } from '../presentation/base/model';
import { CommandScreen } from '../presentation/command/commandScreen';
import type { CommandViewModel } from '../presentation/command/model';
import { craftPicture } from '../presentation/progress/pictures';
import { ProgressScreen } from '../presentation/progress/progressScreen';
import type { ProgressGo, ProgressPic, ProgressRushTarget } from '../presentation/progress/model';
import { pilotPortraitCanvas } from '../presentation/portrait/portrait';
import { addFinished, finishedBetween, progressView, rushItemId } from './progressBoard';
import { TitleScreen } from '../presentation/title/titleScreen';
import { DEFAULT_SETTINGS, type TitleSettings, type TitleViewModel } from '../presentation/title/model';
import { applyAudioSettings, MOCK_CREDITS, settingsFromAudio } from '../presentation/title/preview';
import { campaignSetupView, type CampaignSetupChoice } from '../presentation/title/setup';
import { rosterSubject } from '../presentation/base/viewParts';
import { savePictures } from '../presentation/title/saveView';
import { soldierPortrait } from '../presentation/sprites';
import { fieldLoot } from '../simulation/loot';
import { buildMissionReport } from '../simulation/report';
import type { RunState } from '../simulation/state';
import type { MissionOffer, RunLaunch } from '../squad/contract';
import type { AirRunHandle } from '../presentation/air/airMode';
import type { PrologueScreen } from '../presentation/prologue/prologueScreen';
import { deliver } from './alertDesk';
import type { HqBriefing } from './hqSummary';
import { InterceptPicker } from './interceptPicker';
import { HangarScreen } from '../presentation/hangar/hangarView';
import { wingSeatViews } from '../presentation/hangar/model';
import { MissionScenes, type MissionSceneHost } from './missionScenes';
import {
  ACTION_TABS,
  SHORTCUT_TABS,
  advanceCommand,
  airResultAlert,
  incidentResultAlert,
  newStoryAlerts,
  wingAlerts,
  campaignToCommandVm,
  createCommandClock,
  contactRegion,
  pruneAlerts,
  regionName,
  returnAlerts,
  rushAlerts,
  interceptTarget,
  type CommandClock,
} from './commandAdapter';

/** 캠페인 흐름의 화면 */
export type CampaignScreen = 'title' | 'prologue' | 'base' | 'command' | 'debrief' | 'defeat' | 'ending' | 'air';

/** app.ts 가 제공하는 것 */
export interface CampaignFlowHost {
  /** 런 시작 (메타가 만든 RunLaunch) */
  startCampaignRun(launch: RunLaunch, known?: Iterable<string>, storyChapter?: number): void;
  /** 이번 런에서 새로 조우한 적 키 (03 4.2 "조우함" 기록) */
  runSights(): string[];
  /** 작전 장면 그림 (작전실·지구본 브리핑). 없으면 그림 칸이 빈 채로 남는다 */
  previewMissionRun?: MissionSceneHost['previewMissionRun'];
  /** 화면 전환 알림 (app.mode·음악) */
  onScreen(screen: CampaignScreen): void;
  /** 타이틀의 "테스트 모드" (결정 40, 캠페인 저장과 분리된 별도 흐름) */
  openSandbox(): void;
  /** 새 캠페인을 시작할 때 프롤로그를 보일지 (결정 69). 타이틀의 "프롤로그 보기"는 이 값과 상관없이 된다 */
  readonly prologueOnStart: boolean;
}

/** 귀환 결과의 "작전 보상" 줄: 성공하면 받는 작전 보상과 종류별 추가 보상을 합친다 (표시 전용, 주는 것은 meta 가 한다) */
function missionReward(offer: MissionOffer): Record<string, number> {
  const out: Record<string, number> = {};
  for (const bag of [offer.rewards, missionExtraRewards(offer)]) {
    for (const [k, n] of Object.entries(bag)) if (typeof n === 'number' && n > 0) out[k] = (out[k] ?? 0) + n;
  }
  return out;
}

/** 캠페인 "조우함" 기록에 이번 런의 첫 조우를 더한다 (03 4.2). 새것이 없으면 그대로 */
function withEncountered(c: CampaignState, keys: readonly string[]): CampaignState {
  const known = new Set(c.encountered ?? []);
  const fresh = keys.filter((k) => !known.has(k));
  return fresh.length === 0 ? c : { ...c, encountered: [...known, ...fresh] };
}

function randomSeed(): number {
  return (Math.random() * 2 ** 32) >>> 0;
}

/** 저장 요약 (타이틀 이어하기 카드) */
function saveSummary(c: CampaignState): TitleViewModel['save'] {
  const month = Math.floor(c.day / 30) + 1;
  const day = (c.day % 30) + 1;
  const alive = c.roster.length;
  return {
    when: `침공 ${month}개월 차 · ${day}일`,
    detail: `대원 ${alive}명 · 스토리 ${c.storyProgress} / 7`,
    ...(c.memorial.length > 0 ? { status: `전사 ${c.memorial.length}명` } : {}),
    ...savePictures(c),
  };
}

export class CampaignFlow {
  /** 지금 캠페인 (타이틀에서 고르기 전에는 null) */
  campaign: CampaignState | null = null;
  screen: CampaignScreen | null = null;
  /** 새로 남긴 알림을 아직 지구본에서 보이지 않았다: 다음에 지구본을 열 때 '본부' 칸부터 보인다 */
  private freshBriefing = false;
  /** 지휘소 시계 (저장하지 않음) */
  clock: CommandClock = createCommandClock();
  /** 지구본 '본부' 칸에 남겨 둔 알림 (저장하지 않음). 시설에 다녀와도 남고, 날이 바뀌면 지운다 */
  briefing: HqBriefing | null = null;
  /** 마지막 저장 실패 사유 (검증용) */
  saveError: string | null = null;
  private title: TitleScreen | null = null;
  private base: BaseScreen | null = null;
  private command: CommandScreen | null = null;
  private debrief: DebriefScreen | null = null;
  private defeat: DefeatScreen | null = null;
  private ending: EndingScreen | null = null;
  /** 프롤로그 화면 (검증 훅이 읽는다). 처음 볼 때 불러온다 */
  prologue: PrologueScreen | null = null;
  /** 화면을 숨길 때마다 바뀐다. 프롤로그를 불러오는 사이 다른 화면으로 갔는지 확인한다 */
  private hides = 0;
  private settings: TitleSettings = settingsFromAudio(DEFAULT_SETTINGS);
  private offAudio: (() => void) | null = null;
  /** 진행 중인 공중전 (검증 훅이 읽는다) */
  air: AirRunHandle | null = null;
  private picker: InterceptPicker | null = null;
  private hangar: HangarScreen | null = null;
  /** 진행 상황 화면 (결정 118, 검증 훅이 읽는다) */
  progress: ProgressScreen | null = null;
  /** 진행 중인 런의 출격 정보 (디브리핑용: 작전·출격 전 명단) */
  private running: { offer: MissionOffer; before: CampaignState['roster'] } | null = null;
  /** 작전 장면 그림 (작전실·지구본 브리핑이 함께 쓴다) */
  private readonly scenes = new MissionScenes({ previewMissionRun: (...a) => this.app.previewMissionRun?.(...a) ?? null }, () => this.campaign);

  constructor(
    private readonly host: HTMLElement,
    private readonly app: CampaignFlowHost,
  ) {}

  // ─── 저장 ──────────────────────────────────────────

  private persist(): void {
    if (!this.campaign) return;
    const r = save(this.campaign);
    this.saveError = r.ok ? null : r.message;
  }

  /** 저장된 캠페인 (없거나 읽을 수 없으면 null) */
  private loadSaved(): CampaignState | null {
    const r = load();
    return r.status === 'success' ? r.campaign : null;
  }

  // ─── 화면 ──────────────────────────────────────────

  /** 캠페인 화면을 모두 숨긴다 (런으로 갈 때) */
  hideAll(): void {
    this.hides++;
    this.prologue?.hide();
    this.picker?.close();
    this.hangar?.close(false);
    this.progress?.close(false);
    this.title?.hide();
    this.base?.hide();
    this.command?.hide();
    this.debrief?.hide();
    this.defeat?.hide();
    this.ending?.hide();
    this.offAudio?.();
    this.offAudio = null;
  }

  private enter(screen: CampaignScreen): void {
    this.hideAll();
    this.screen = screen;
    this.app.onScreen(screen);
  }

  showTitle(): void {
    this.enter('title');
    this.settings = settingsFromAudio(this.settings); // 일시정지 창에서 바꾼 음량·화면 설정을 다시 읽는다
    const saved = this.loadSaved();
    this.title ??= new TitleScreen(this.host, {
      newCampaign: (choice) => this.startNew(undefined, choice),
      continueCampaign: () => this.continueSaved(),
      openSandbox: () => this.app.openSandbox(),
      openPrologue: () => void this.showPrologue('타이틀로', () => this.showTitle()),
      changeSettings: (s) => {
        this.settings = s;
        applyAudioSettings(s);
      },
    });
    const vm = (): TitleViewModel => ({
      gameTitle: GAME_TITLE,
      tagline: '외계 침공 대응 지휘 단말기',
      orgName: '방위 협약 직속 대응 본부 [가칭]',
      version: 'v0.5 개발판',
      save: saved ? saveSummary(saved) : null,
      settings: this.settings,
      credits: MOCK_CREDITS,
      setup: campaignSetupView(),
      prologue: true,
    });
    this.title.show(vm());
    // 구석 소리 버튼·M 키로 음량이 바뀌면 설정 표시를 맞춘다 (저장은 사운드 엔진 한 곳)
    this.offAudio = audio.engine.onChange(() => {
      const next = settingsFromAudio(this.settings);
      if (next.masterVolume === this.settings.masterVolume && next.musicVolume === this.settings.musicVolume && next.sfxVolume === this.settings.sfxVolume) return;
      this.settings = next;
      this.title?.update(vm());
    });
  }

  /** 새 캠페인 (저장이 있으면 타이틀이 덮어쓰기 확인을 받은 뒤 부른다) */
  startNew(seed = randomSeed(), choice?: CampaignSetupChoice): void {
    // 시작 설정 화면(결정 49)에서 고른 본부 지역·난이도. 없으면 기본(동아시아·보통)
    this.campaign = newCampaign(seed, choice ? { hqRegion: choice.hqRegion, difficulty: choice.difficulty } : {});
    this.clock = createCommandClock();
    this.persist(); // 프롤로그보다 먼저 저장한다: 보다가 닫아도 이어하기로 지구본부터 시작한다
    const begin = (): void => this.toHome(['새 캠페인을 시작했습니다. 지구본의 작전 핀을 눌러 출격하거나, 스캔(Space)으로 시간을 흘려 다음 사건을 기다리세요.']);
    if (this.app.prologueOnStart) void this.showPrologue('본부로', begin);
    else begin();
  }

  /** 프롤로그 (결정 69). 불러오지 못하면(배포가 바뀐 직후·연결 끊김) 건너뛰고 바로 then 으로 간다 */
  async showPrologue(doneLabel: string, then: () => void): Promise<void> {
    const ticket = this.hides;
    try {
      const { PrologueScreen } = await import('../presentation/prologue/prologueScreen');
      if (ticket !== this.hides) return; // 불러오는 사이 다른 화면으로 갔다
      this.enter('prologue');
      this.prologue ??= new PrologueScreen(this.host);
      this.prologue.play({ doneLabel, onDone: then });
    } catch (e) {
      console.warn(`[prologue] 프롤로그를 보이지 못해 건너뜁니다: ${e instanceof Error ? e.message : String(e)}`);
      this.prologue?.hide();
      if (this.screen === 'prologue' || ticket === this.hides) then();
    }
  }

  continueSaved(): void {
    const c = this.loadSaved();
    if (!c) {
      this.showTitle();
      return;
    }
    // 타이틀에 다녀온 것뿐이면(같은 캠페인·같은 시각) 아직 읽지 않은 보고를 남겨 둔다
    const same = this.campaign !== null && this.campaign.seed === c.seed && nowHour(this.campaign) === nowHour(c);
    this.campaign = c;
    if (!same) this.clock = createCommandClock();
    // 패배한 캠페인은 패배 화면으로 (시간이 더 흐르지 않으므로 지구본으로 가지 않는다)
    if (campaignLost(c)) {
      this.showDefeat(c);
      return;
    }
    const notices: string[] = [];
    // 런 도중 새로고침·이탈로 남은 작전은 철수로 처리한다 (메타 규칙: 대원은 살아 돌아오고 보상은 없다)
    if (c.activeMission) {
      const { offer } = c.activeMission;
      const r = abandonActiveMission(c);
      if (r.ok) {
        this.campaign = r.campaign;
        notices.push(`중단된 작전 「${r.debrief.title}」은 철수로 처리했습니다.`);
        this.reportReturn(c, r.campaign, r.debrief, offer);
        this.persist();
      }
    }
    // 타이틀에 다녀온 것뿐이면 본부 알림도 그대로 둔다
    if (same && notices.length === 0) this.toCommand();
    else this.toHome(notices);
  }

  /** 캠페인 패배 화면 (작업 C 40edc5d): 새 캠페인 또는 타이틀. 버튼·Esc 를 누르면 화면이 스스로 숨긴 뒤 콜백을 부른다 */
  showDefeat(c: CampaignState): void {
    this.enter('defeat');
    this.defeat ??= new DefeatScreen(this.host);
    this.defeat.show(campaignToDefeatView(c), { restart: () => this.startNew(), toTitle: () => this.showTitle() });
  }

  /** 캠페인 엔딩 (작업 04): 챕터 7 승리 디브리핑 뒤 한 번. 닫으면 지구본(일반 작전 계속) 또는 타이틀 */
  showEnding(c: CampaignState, notices: string[] = [], finishedResearch: readonly string[] = []): void {
    this.enter('ending');
    this.ending ??= new EndingScreen(this.host);
    this.ending.show(campaignToEndingView(c), { toBase: () => this.toHome(notices, finishedResearch), toTitle: () => this.showTitle() });
  }

  toBase(tab: BaseTab = 'hub', notices: string[] = [], missionId?: string, finishedResearch: readonly string[] = []): void {
    const c = this.campaign;
    if (!c) return this.showTitle();
    this.enter('base');
    this.base ??= new BaseScreen(
      this.host,
      {
        ...bindBaseActions({
          getCampaign: () => this.campaign!,
          commit: (r) => {
            if (r.rushed && this.campaign) this.reportRush(this.campaign, r.campaign, r.rushed.target, r.rushed.done);
            this.campaign = r.campaign;
            if (r.save) this.persist();
            this.base?.update(campaignToBaseVm(r.campaign, { notices: r.notices }));
          },
          onLaunch: (camp, launch) => this.launch(camp, launch),
          onExit: () => this.showTitle(),
        }),
        openCommand: () => this.toCommand(),
      },
      { portrait: soldierPortrait, missionScene: (m, cls) => this.scenes.picture(m, cls) },
    );
    if (campaignLost(c)) notices = [...notices, '협약 지역이 너무 많이 이탈해 방위 협약이 무너졌습니다. 캠페인 패배 — 시간은 더 흐르지 않습니다.'];
    this.base.show(campaignToBaseVm(c, { notices, finishedResearch }), tab, missionId);
  }

  /** 기본 화면(지구본)으로 돌아오며 본부 알림을 새로 남긴다 (결정 93) */
  toHome(notices: string[] = [], finishedResearch: readonly string[] = []): void {
    this.setBriefing(notices, finishedResearch);
    this.toCommand();
  }

  private setBriefing(notices: string[], finishedResearch: readonly string[] = []): void {
    this.briefing = this.campaign && notices.length + finishedResearch.length > 0 ? { notices, finishedResearch, day: this.campaign.day } : null;
    this.freshBriefing = this.briefing !== null;
  }

  private commandVm(c: CampaignState): CommandViewModel {
    if (this.briefing && c.day > this.briefing.day) this.briefing = null;
    return campaignToCommandVm(c, this.clock, this.briefing);
  }

  toCommand(): void {
    if (!this.campaign) return this.showTitle();
    pruneAlerts(this.campaign, this.clock);
    // 패배한 캠페인: 남은 보고(패배 카드 포함)를 읽으면 패배 화면, 읽을 것이 없으면 바로 패배 화면
    if (campaignLost(this.campaign) && this.clock.alerts.length === 0) return this.showDefeat(this.campaign);
    this.enter('command');
    this.command ??= new CommandScreen(this.host, {
      toggleScan: () => {
        this.clock.running = !this.clock.running && this.clock.alerts.length === 0;
        this.refreshCommand();
      },
      advance: (hours) => {
        if (!this.campaign) return;
        // 시한이 지나 사라질 작전도 "놓친 곳" 카드에 현장을 보여 줄 수 있게 기억해 둔다
        for (const m of this.campaign.missions) this.scenes.remember(m);
        const r = advanceCommand(this.campaign, this.clock, hours);
        if (r.campaign !== this.campaign) {
          // 시각은 캠페인에 있다(결정 51의 5). 저장은 날이 바뀌거나 사건이 생겼을 때만 한다
          this.campaign = r.campaign;
          if (r.daysPassed > 0 || this.clock.alerts.length > 0) this.persist();
        }
        this.refreshCommand();
      },
      contact: (contactId) => this.openPicker(contactId),
      openMission: (missionId) => this.toBase('launch', [], missionId),
      missionScene: (missionId, cls) => {
        const m = this.campaign?.missions.find((x) => x.id === missionId);
        // 목록에서 사라진 작전(다녀온 곳·놓친 곳)은 기억해 둔 현장을 쓴다
        return m ? this.scenes.picture(m, cls) : this.scenes.past(missionId, cls);
      },
      soldierFace: (soldierId) => {
        const s = this.campaign?.roster.find((x) => x.id === soldierId);
        return s ? soldierPortrait(s.classId, s.loadout.weaponTier, rosterSubject(s)) : null;
      },
      launchSatellite: (regionId) => {
        // 위성 발사 (04 3.4): 재고·관제 용량·지역 상태는 메타가 검사한다. 화면은 canLaunchSatellite 로 버튼을 막는다
        if (!this.campaign) return;
        const r = launchSatellite(this.campaign, regionId);
        if (r.ok) {
          this.campaign = r.campaign;
          this.persist();
        }
        this.refreshCommand();
      },
      act: (alertId, actionId, targetId) => {
        const alert = this.clock.alerts.find((a) => a.id === alertId);
        // 상황 사건의 선택: 카드를 그 결과 카드로 바꾼다 (결정 74)
        if (actionId === 'chooseIncident' && targetId && this.campaign) {
          const r = resolveIncident(this.campaign, targetId);
          if (r.ok) {
            this.campaign = r.campaign;
            this.persist();
            const result = incidentResultAlert(this.clock, r.campaign, r.result);
            this.clock.alerts = this.clock.alerts.map((a) => (a.id === alertId ? result : a));
          }
          this.refreshCommand();
          return;
        }
        // 연구 완료 카드에서 다음 연구를 바로 시작한다 (결정 74). 카드는 남아 "지금 연구"를 보여 준다
        if (actionId === 'startResearch' && targetId && this.campaign) {
          const r = startResearch(this.campaign, targetId);
          if (r.ok) {
            this.campaign = r.campaign;
            this.persist();
          }
          this.refreshCommand();
          return;
        }
        this.clock.alerts = this.clock.alerts.filter((a) => a.id !== alertId);
        // 캠페인 패배 카드: 확인하면 패배 화면 (저장은 남아 있어 이어하기로 다시 볼 수 있다)
        if (alert?.type === 'campaignLost' && this.campaign) {
          this.showDefeat(this.campaign);
          return;
        }
        if (actionId === 'openIntercept' && alert?.targetId) {
          this.refreshCommand();
          this.openPicker(alert.targetId);
          return;
        }
        // 격납고 보고 카드 → 요격기 격납고 창 (결정 47·48)
        if (actionId === 'openHangar' && this.openHangar()) return;
        // 카드에서 고른 작전의 출격 준비로 바로 간다 (결정 74)
        if (actionId === 'launchMission' && targetId) {
          this.toBase('launch', [], targetId);
          return;
        }
        const tab = ACTION_TABS[actionId];
        if (tab) this.toBase(tab);
        // 패배한 캠페인의 마지막 보고를 넘기면 패배 화면
        else if (this.campaign && campaignLost(this.campaign) && this.clock.alerts.length === 0) this.showDefeat(this.campaign);
        else this.refreshCommand();
      },
      // 아래 메뉴 "격납고" = 전체 화면 격납고 (지상 분대 출격 준비는 작전실·브리핑으로 간다)
      openFacility: (id) => (id === 'hangar' && this.openHangar()) || this.toBase(SHORTCUT_TABS[id]),
      openProgress: () => this.openProgress(),
      openProgressItem: (go) => this.goProgress(go),
      progressPicture: (pic) => this.progressPicture(pic),
      openResearchReport: (id) => {
        this.toBase('lab');
        this.base?.openResearch(id);
      },
      exit: () => this.showTitle(),
    });
    this.command.show(this.commandVm(this.campaign), this.freshBriefing ? 'hq' : undefined);
    this.freshBriefing = false;
  }

  private refreshCommand(): void {
    if (!this.campaign || this.screen !== 'command') return;
    pruneAlerts(this.campaign, this.clock);
    this.command?.update(this.commandVm(this.campaign));
  }

  // ─── 진행 상황 (결정 118) ──────────────────────────

  /** 서둘러 끝낸 일을 지구본의 완료 보고와 '막 끝난 일'에 올린다 */
  private reportRush(before: CampaignState, after: CampaignState, target: ProgressRushTarget, done: RushDone): void {
    deliver(this.clock, nowHour(after), rushAlerts(this.clock, before, after, done));
    this.clock.finished = addFinished(this.clock.finished, finishedBetween(before, after, rushItemId(target)));
  }

  /** 진행 상황 화면: 건설·연구·제작·훈련·부상·정비를 한눈에. 지구본 위에 뜨고, 닫으면 지구본으로 돌아온다 */
  openProgress(): boolean {
    if (!this.campaign || this.screen !== 'command') return false;
    this.clock.running = false;
    this.progress ??= new ProgressScreen(this.host, {
      go: (go) => this.goProgress(go),
      rush: (target) => this.rush(target),
      person: (pic) => this.progressPicture(pic),
      closed: () => {
        this.seenFinished();
        this.refreshCommand();
      },
    });
    this.progress.open(progressView(this.campaign, this.clock.finished));
    return true;
  }

  /** 막 끝난 일을 본 것으로 적는다 (진행 띠의 완료 표시가 꺼진다) */
  private seenFinished(id?: string): void {
    this.clock.finished = this.clock.finished.map((f) => (id === undefined || f.id === id ? { ...f, fresh: false } : f));
  }

  private rush(target: ProgressRushTarget): void {
    const c = this.campaign;
    if (!c) return;
    if (target.kind === 'repair') {
      const r = rushRepair(c, target.id);
      if (!r.ok) return;
      this.reportRush(c, r.campaign, target, { completed: [], baseEvents: [], foundryCompleted: [], strategyEvents: [] });
      this.campaign = r.campaign;
    } else {
      const r = rushFinish(c, target);
      if (!r.ok) return;
      this.reportRush(c, r.campaign, target, r.done);
      this.campaign = r.campaign;
    }
    this.persist();
    this.progress?.update(progressView(this.campaign, this.clock.finished));
    this.refreshCommand();
  }

  /** 진행 상황에서 고른 일의 화면으로 */
  private goProgress(go: ProgressGo): void {
    this.progress?.close(false);
    this.seenFinished();
    if (go.region) {
      this.refreshCommand();
      this.command?.selectRegion(go.region);
      return;
    }
    if (go.tab === 'hangar' && this.openHangar()) return;
    this.toBase(go.tab);
    this.base?.focusOn(go);
  }

  private progressPicture(pic: ProgressPic): HTMLElement | null {
    const c = this.campaign;
    if (!c) return null;
    if (pic.type === 'soldier') {
      const s = c.roster.find((x) => x.id === pic.id);
      return s ? soldierPortrait(s.classId, s.loadout.weaponTier, rosterSubject(s)) : null;
    }
    if (pic.type === 'pilot') {
      const p = c.pilots.find((x) => x.id === pic.id);
      return p ? pilotPortraitCanvas({ id: p.id, rank: p.rank, status: p.status }) : null;
    }
    return pic.type === 'craft' ? craftPicture(c.interceptors.find((i) => i.id === pic.id) ?? pic.id.replace(/^hull:/, '')) : null;
  }

  // ─── 요격 → 공중전 → 결과 ─────────────────────────

  /** 요격기 선택 창 (탐지 카드·지도 비행체 클릭). 접촉이 사라졌으면 열지 않는다 */
  openPicker(contactId: string): boolean {
    const c = this.campaign;
    const k = c ? activeContacts(c).find((x) => x.id === contactId) : undefined;
    if (!c || !k || this.screen !== 'command') return false;
    this.clock.running = false;
    this.refreshCommand();
    this.picker ??= new InterceptPicker(this.host);
    this.picker.open(
      {
        contactId,
        ...interceptTarget(c, k),
        regionName: regionName(contactRegion(k)),
        hoursLeft: Math.max(0, (k.endsDay + 1) * 24 - (c.day * 24 + c.hour)),
        bossHpFrac: k.bossHpFrac,
        interceptors: c.interceptors,
        crew: Object.fromEntries(c.interceptors.map((i) => [i.id, { pilot: pilotOf(c, i.id), blocker: launchBlocker(c, i) }])),
        limit: squadronLimit(c),
        plan: launchWing(c).map((i) => i.id),
        seats: (ids) => wingSeatViews(c, ids),
        gaps: wingGaps(c),
      },
      (interceptorId, wingIds) => void this.intercept(contactId, interceptorId, wingIds),
      () => this.openHangar(() => this.openPicker(contactId)),
    );
    return true;
  }

  /** 요격기 격납고 (결정 47·48): 파일럿 배치·장비 교체·긴급 수리. 닫으면 then (예: 요격기 선택 창 다시 열기) */
  openHangar(then?: () => void): boolean {
    const c = this.campaign;
    if (!c) return false;
    this.clock.running = false;
    this.hangar ??= new HangarScreen(this.host);
    this.hangar.open(c, {
      onChange: (next) => {
        this.campaign = next;
        this.persist();
      },
      onClose: () => {
        if (this.screen === 'command') this.refreshCommand();
        then?.();
      },
    });
    return true;
  }

  /** 비행체 요격: airLaunchFor → 공중전 런 → applyAirReport → 지휘소 결과 카드 */
  async intercept(contactId: string, interceptorId?: string, wingIds: readonly string[] = []): Promise<boolean> {
    const c = this.campaign;
    const icpt = c ? (interceptorId ? c.interceptors.find((i) => i.id === interceptorId) : readyInterceptors(c)[0]) : undefined;
    if (!c || !icpt) {
      this.refreshCommand();
      return false;
    }
    const r = airLaunchFor(c, contactId, icpt.id, wingIds);
    if (!r.ok) {
      this.refreshCommand();
      return false;
    }
    // 런 시드를 굴린 캠페인. 요격에 나서면 그 급을 본 것으로 적는다 (다음 탐지부터 윤곽이 아닌 제 모습)
    const sight = c.contacts.find((k) => k.id === contactId);
    this.campaign = sight ? withEncountered(r.campaign, [ufoSightKey(sight.ufoClass)]) : r.campaign;
    this.persist();
    this.clock.running = false;
    if (this.screen === 'command') await this.command?.flyIntercept(contactId, r.launch); // 결정 74·88: 격납고 발진 → 비행체 접근 → 조준 고정
    this.enter('air');
    // 공중전 모듈은 처음 요격할 때 불러온다 (첫 화면 번들을 가볍게)
    const { startAirRun } = await import('../presentation/air/airMode');
    // 부모는 기본(document.body): 게임 캔버스 위에 덮는다
    // 처음 편대로 나갈 때만 편대 명령을 알려 준다 (19 문서 8절)
    const brief = (r.launch.wing?.length ?? 0) > 0 && !this.campaign.wingBriefed;
    this.air = startAirRun(r.launch, {
      ...(brief
        ? {
            wingBrief: () => {
              if (!this.campaign) return;
              this.campaign = { ...this.campaign, wingBriefed: true };
              this.persist();
            },
          }
        : {}),
      onEnd: (report) => {
        this.air = null;
        const cur = this.campaign;
        if (cur) {
          const ar = applyAirReport(cur, report);
          if (ar.ok) {
            this.campaign = ar.campaign;
            this.persist();
            this.clock.alerts.push(airResultAlert(this.clock, ar.debrief), ...wingAlerts(this.clock, cur, ar.campaign), ...newStoryAlerts(this.clock, cur, ar.campaign));
          }
        }
        this.toCommand();
      },
    });
    return true;
  }

  // ─── 출격 → 런 → 디브리핑 ─────────────────────────

  private launch(c: CampaignState, launch: RunLaunch): void {
    const before = this.campaign ? this.campaign.roster : c.roster;
    // activeMission 이 들어간 캠페인. 추락지·착륙지로 가면 그 급의 비행체를 눈으로 본다
    this.campaign = launch.mission.ufoClass ? withEncountered(c, [ufoSightKey(launch.mission.ufoClass)]) : c;
    this.persist();
    this.running = { offer: launch.mission, before: structuredClone(before) };
    this.hideAll();
    this.screen = null;
    // 진행 중인 스토리 챕터 (다 깼으면 마지막 챕터)
    this.app.startCampaignRun(launch, c.encountered ?? [], Math.min(c.storyProgress + 1, STORY_CHAPTER_COUNT));
  }

  /** 지금 캠페인 런이 진행 중인가 */
  get inRun(): boolean {
    return this.running !== null;
  }

  /** 작전에 나간 동안 벌어진 일을 지구본의 카드·소식으로 쌓고(결정 74), 지구본보다 먼저 시설 화면으로 갈 때 띄울 안내를 돌려준다 */
  private reportReturn(before: CampaignState, after: CampaignState, debrief: MissionDebrief, offer: MissionOffer): string[] {
    this.scenes.remember(offer);
    const alerts = returnAlerts(this.clock, before, after, debrief, offer);
    // 방금 다녀온 일이 먼저, 떠나기 전에 읽지 않은 보고는 그 뒤에
    const seen = new Set(this.clock.news.map((x) => x.id));
    deliver(this.clock, nowHour(after), alerts, 'front');
    this.clock.finished = addFinished(this.clock.finished, finishedBetween(before, after));
    pruneAlerts(after, this.clock);
    const n = this.clock.alerts.length;
    const news = this.clock.news.filter((x) => !seen.has(x.id));
    return [
      ...(n > 0 ? [`지구본에 읽지 않은 보고 ${n}건: ${this.clock.alerts[0].title}${n > 1 ? ` 외 ${n - 1}건` : ''}`] : []),
      ...news.filter((x) => x.type === 'missionAftermath').map((x) => `현지 소식: ${x.text}`),
    ];
  }

  /** 런이 끝났다: 보고 → 메타 반영 → 저장 → 디브리핑 */
  finishRun(state: RunState): void {
    const run = this.running;
    const c = this.campaign;
    this.running = null;
    if (!run || !c) return this.showTitle();
    const report = buildMissionReport(state);
    const wasComplete = campaignComplete(c);
    const r = applyMissionReport(c, report);
    const notices: string[] = [];
    /** 병영으로 먼저 갈 때만 덧붙이는 줄: 연구 이름과 지구본에 쌓인 보고. 지구본에는 그림·카드·소식으로 이미 있다 */
    const away: string[] = [];
    if (r.ok) {
      this.campaign = withEncountered(r.campaign, this.app.runSights());
      this.persist();
      notices.push(...completionNotices({ ...r.debrief, researchCompleted: [] }, r.campaign));
      away.push(...completionNotices({ researchCompleted: r.debrief.researchCompleted }), ...this.reportReturn(c, r.campaign, r.debrief, run.offer));
    } else {
      notices.push('작전 결과를 반영하지 못했습니다.');
    }
    const finished = r.ok ? r.debrief.researchCompleted : [];
    const secured: Record<string, number> = { ...state.loot.secured };
    const view = buildDebrief(report, run.offer, run.before, this.campaign?.roster, {
      secured,
      recovered: report.outcome === 'success' ? fieldLoot(state) : {},
      // 성공 보상 (meta/missions.ts applyMissionReport 가 넣는 것과 같은 몫: 작전 보상 + 종류별 추가 보상)
      ...(report.outcome === 'success' ? { reward: missionReward(run.offer) } : {}),
    });
    // 회수 작전: 조각을 몇 개 모아 왔는가 (잔해 지대는 다 모으지 않아도 된다)
    const goal = state.objective;
    if (goal.kind === 'recover') view.pieces = { found: goal.collected, need: goal.need, total: goal.debris.length, scattered: run.offer.origin === 'debris' };
    const flown = r.ok ? r.campaign.squads.find((q) => q.id === r.debrief.squad.squadId) : undefined;
    if (r.ok && flown) {
      const { squad, squadGrowth: growth } = r.debrief;
      view.squad = {
        name: flown.name, sorties: flown.sorties, successes: flown.successes, kills: flown.kills, emblem: flown.emblem, specialty: flown.specialty,
        benefit: squad.status === 'active', mixed: squad.status === 'mixed', points: flown.points, ...(growth ? { growth } : {}),
      };
    }
    this.enter('debrief');
    this.debrief ??= new DebriefScreen(this.host, { portrait: soldierPortrait });
    // 장면 띠 뒤에 까는 그 작전의 현장 그림 (런이 치워진 뒤에 구워진다)
    const backdrop = this.scenes.picture(run.offer);
    // 이 작전으로 캠페인을 끝냈으면 디브리핑 다음에 엔딩
    const ending = r.ok && !wasComplete && campaignComplete(r.campaign);
    this.debrief.show(
      view,
      () => {
        if (ending && this.campaign) return this.showEnding(this.campaign, notices, finished);
        // 이번에 구한 사람이 있으면 병영에서 바로 고르게 한다 (결정 50). 병영에서 나오면 지구본이다
        const rescued = r.ok && (r.debrief.rescue?.candidates.length ?? 0) > 0;
        if (!rescued) return this.toHome(notices, finished);
        this.setBriefing(notices, finished);
        this.toBase('barracks', [...notices, ...away], undefined, finished);
        this.base?.openRescue();
      },
      // 귀환 결과 → 스킬 트리 (결정 54). 엔딩으로 가는 귀환에서는 버튼을 두지 않는다
      ending
        ? undefined
        : (id) => {
            this.setBriefing(notices, finished);
            this.toBase('barracks', [...notices, ...away], undefined, finished);
            this.base?.openSkillTree(id);
          },
      backdrop,
    );
  }

  /** 런 도중 포기 (일시정지 메뉴의 타이틀로): 철수로 처리하고 저장한 뒤 타이틀 */
  abandonRun(): void {
    const c = this.campaign;
    this.running = null;
    if (c?.activeMission) {
      const { offer } = c.activeMission;
      const r = abandonActiveMission(c);
      if (r.ok) {
        this.reportReturn(c, r.campaign, r.debrief, offer);
        this.campaign = r.campaign;
        this.persist();
      }
    }
    this.showTitle();
  }
}

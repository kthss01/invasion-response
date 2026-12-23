// 개발·E2E 전용: 목업 캠페인으로 기지 화면을 띄운다 (검증 훅 __sl.baseMock 에서만 불러온다).
// 출격하면 RunLaunch 를 기록만 하고 런은 시작하지 않는다(런 연결은 작업 A가 app.ts 에서 한다).
import { campaignToEndingView, EndingScreen } from './ending';
import type { ResourceBag, RunLaunch } from '../../squad/contract';
import { advanceDays, build, cancelJob, dismantle, excavate, type BaseResult } from '../../meta/facilities';
import { createMockBaseBuild } from '../basebuild/preview';
import { newCampaign, type CampaignState } from '../../meta';
import { bindBaseActions, campaignToBaseVm, campaignToDefeatView } from './campaignAdapter';
import { DefeatScreen } from './defeat';
import { soldierPortrait } from '../sprites';
import { BaseScreen } from './baseScreen';
import { DebriefScreen, buildDebrief } from './debrief';
import { createMockBase, createMockDebrief, mockActions } from './mock';
import type { BaseViewModel } from './model';
import type { BaseRenderOptions } from './view';

export interface BaseMockHandle {
  screen: BaseScreen;
  vm: BaseViewModel;
  launches: RunLaunch[];
  exits: number;
  /** 격납고 버튼 누른 횟수 (e2e) */
  hangarOpens: number;
  /** 디브리핑 목업을 띄운다. 복귀를 누르면 기지 화면으로 돌아오고 debriefsDone 이 오른다 */
  debrief(): void;
  debriefsDone: number;
  /** 지휘실을 기지 건설 위젯·화면 연결로 바꾼다 (vm.base 목업). 부르기 전에는 예전 DOM 격자(vm.layout) */
  enableBaseBuild(): void;
  /** 거부된 마지막 기지 건설 행동 사유 (없으면 null) */
  buildRefusal: string | null;
  close(): void;
}

export function openBaseMock(host: HTMLElement, options: BaseRenderOptions = { portrait: soldierPortrait }): BaseMockHandle {
  const vm = createMockBase();
  const handle: BaseMockHandle = {
    screen: null as unknown as BaseScreen,
    vm,
    launches: [],
    exits: 0,
    hangarOpens: 0,
    debriefsDone: 0,
    buildRefusal: null,
    enableBaseBuild: () => {
      // 단면도 연출 확인용: 연구·제작 진행 중, 포로 1 (결정 57)
      vm.base = { ...createMockBaseBuild(), activity: { research: true, engineering: true, foundry: true, captives: 1 } };
      refresh();
    },
    debrief: () => {
      const d = createMockDebrief(vm);
      handle.screen.hide();
      debrief.show(buildDebrief(d.report, d.mission, d.before, d.after, d.loot), () => {
        handle.debriefsDone++;
        handle.screen.show(vm);
      });
    },
    close: () => {
      handle.screen.hide();
      debrief.hide();
    },
  };
  const debrief = new DebriefScreen(host, options);
  const refresh = (): void => {
    // 목업: 위성 주문의 자금은 에너지 시료 재고를 따른다
    if (vm.satellites) vm.satellites.funds = vm.materials.sample;
    handle.screen.update(vm);
  };
  // 기지 건설 규칙(src/meta/facilities) 적용 → vm.base 갱신 → 기지 화면·건설 화면 함께 다시 그림 [목업: 기술자 보너스 생략]
  const applyBuild = (r: BaseResult): void => {
    if (!vm.base) return;
    if (!r.ok) {
      handle.buildRefusal = r.shortages.map((s) => s.kind).join(',');
      return;
    }
    handle.buildRefusal = null;
    const items: ResourceBag = { ...vm.base.ctx.items };
    for (const [k, v] of Object.entries(r.items)) items[k as keyof ResourceBag] = (items[k as keyof ResourceBag] ?? 0) - (v ?? 0);
    vm.base = { ...vm.base, layout: r.layout, ctx: { ...vm.base.ctx, funds: vm.base.ctx.funds - r.funds, items } };
    refresh();
  };
  const base = () => vm.base!;
  handle.screen = new BaseScreen(
    host,
    {
      equip: (id, change) => (mockActions.equip(vm, id, change), refresh()),
      promote: (id, ability) => (mockActions.promote(vm, id, ability), refresh()),
      chooseClass: (id, cls) => (mockActions.chooseClass(vm, id, cls), refresh()),
      fulfillRequest: (id) => (mockActions.fulfillRequest(vm, id), refresh()),
      training: (id) => (mockActions.training(vm, id), refresh()),
      fireMode: (id, m) => (mockActions.fireMode(vm, id, m), refresh()),
      targetPriority: (id, p) => (mockActions.targetPriority(vm, id, p), refresh()),
      rescue: {
        enlist: (id) => (mockActions.enlist(vm, id), refresh()),
        returnHome: (id) => (mockActions.returnHome(vm, id), refresh()),
      },
      craft: (id) => (mockActions.craft(vm, id), refresh()),
      research: (id) => (mockActions.research(vm, id), refresh()),
      squadUpgrade: (size) => (mockActions.squadUpgrade(vm, size), refresh()),
      launch: (l) => handle.launches.push(l),
      foundryStart: (id) => (mockActions.foundryStart(vm, id), refresh()),
      foundryCancel: (id) => (mockActions.foundryCancel(vm, id), refresh()),
      orderSatellites: (q) => (mockActions.orderSatellites(vm, q), refresh()),
      baseBuild: {
        excavate: (f, c) => applyBuild(excavate(base().layout, base().ctx, f, c)),
        build: (f, c, id) => applyBuild(build(base().layout, base().ctx, f, c, id)),
        cancel: (id) => applyBuild(cancelJob(base().layout, id)),
        dismantle: (f, c) => applyBuild(dismantle(base().layout, f, c)),
        advance: (n) => {
          const r = advanceDays(base().layout, n);
          vm.base = { ...base(), layout: r.layout, ctx: { ...base().ctx, funds: base().ctx.funds + r.refund } };
          refresh();
        },
      },
      openHangar: () => {
        handle.hangarOpens++;
      },
      exit: () => {
        handle.exits++;
        handle.screen.hide();
      },
    },
    options,
  );
  handle.screen.show(vm);
  return handle;
}

/** 실제 새 캠페인(squad-meta newCampaign)을 어댑터로 띄운다. 저장하지 않는다 (개발·E2E 전용, window.__slCamp) */
export interface BaseCampaignHandle {
  screen: BaseScreen;
  campaign: CampaignState;
  errors: string[];
  launches: RunLaunch[];
  notices: string[];
  /** 검사가 캠페인을 직접 꾸민 뒤 화면을 다시 그린다 */
  refresh(): void;
  close(): void;
}

export function openBaseCampaign(host: HTMLElement, seed = 2026): BaseCampaignHandle {
  const handle: BaseCampaignHandle = {
    screen: null as unknown as BaseScreen,
    campaign: newCampaign(seed),
    errors: [],
    launches: [],
    notices: [],
    refresh: () => handle.screen.update(campaignToBaseVm(handle.campaign)),
    close: () => handle.screen.hide(),
  };
  const actions = bindBaseActions({
    getCampaign: () => handle.campaign,
    commit: (r) => {
      handle.campaign = r.campaign;
      handle.notices = r.notices;
      handle.screen.update(campaignToBaseVm(handle.campaign, { notices: r.notices }));
    },
    onError: (m) => handle.errors.push(m),
    onLaunch: (c, l) => {
      handle.campaign = c;
      handle.launches.push(l);
      handle.screen.update(campaignToBaseVm(c));
    },
    onExit: () => handle.screen.hide(),
    devAdvance: true,
  });
  handle.screen = new BaseScreen(host, actions, { portrait: soldierPortrait });
  handle.screen.show(campaignToBaseVm(handle.campaign));
  return handle;
}

// ---------- 캠페인 패배 화면 미리보기 (04 3.3) ----------

export interface DefeatPreviewHandle {
  screen: DefeatScreen;
  campaign: CampaignState;
  /** 누른 버튼 기록 ('restart' | 'toTitle') */
  picks: string[];
}

/**
 * 실제 새 캠페인에 패배 상태를 꾸며 넣고 패배 화면을 띄운다 (저장하지 않음, 검증용).
 * 꾸밈: 지역 7곳 이탈, 112일 경과, 작전 23회, 격추 6, 명단 앞 3명을 추모 명단으로, 요격기 1기 손실.
 */
export function openDefeatPreview(host: HTMLElement, seed = 2026): DefeatPreviewHandle {
  const c = newCampaign(seed);
  const leave = ['na-west', 'central-am', 'sa-north', 'sa-south', 'af-north', 'af-south', 'eu-east'];
  for (const r of c.strategy.regions) {
    if (leave.includes(r.id)) r.left = true;
    else r.panic = Math.min(5, 2 + (r.id.length % 4));
  }
  c.strategy.lost = true;
  c.day = 112;
  c.missionsFlown = 23;
  c.storyProgress = 3;
  c.ufosShotDown = 6;
  const titles = ['작전 「잿빛 새벽」', '추락지 회수 「검은 비늘」', '테러 대응 「붉은 항구」'];
  c.roster.forEach((s, i) => {
    s.kills = 6 + ((i * 7) % 19);
    s.missions = 3 + (i % 6);
  });
  c.memorial = c.roster.splice(0, 3).map((s, i) => ({
    id: s.id,
    name: s.name,
    ...(s.nickname ? { nickname: s.nickname } : {}),
    classId: s.classId,
    rank: s.rank,
    officer: s.rank >= 4,
    kills: s.kills,
    missions: s.missions,
    missionId: `m${i}`,
    missionTitle: titles[i],
    missionNumber: 7 + i * 6,
  }));
  const handle: DefeatPreviewHandle = { screen: new DefeatScreen(host), campaign: c, picks: [] };
  const vm = campaignToDefeatView(c);
  vm.interceptorsLost = [{ name: '매-02', kills: 2 }];
  handle.screen.show(vm, { restart: () => handle.picks.push('restart'), toTitle: () => handle.picks.push('toTitle') });
  return handle;
}

/** 캠페인 엔딩 미리보기 (작업 C 검증용, __sl.endingPreview → window.__slEnding) */
export function openEndingPreview(host: HTMLElement, seed = 2026): { screen: EndingScreen; picks: string[] } {
  const c = newCampaign(seed);
  c.day = 164;
  c.missionsFlown = 31;
  c.storyProgress = 7;
  c.ufosShotDown = 9;
  c.roster.forEach((s, i) => {
    s.kills = 12 + ((i * 11) % 37);
    s.missions = 6 + (i % 9);
    s.rank = Math.min(6, 2 + (i % 5)) as typeof s.rank;
    if (i === 2) s.status = 'wounded';
  });
  c.memorial = c.roster.splice(0, 2).map((s, i) => ({
    id: s.id,
    name: s.name,
    ...(s.nickname ? { nickname: s.nickname } : {}),
    classId: s.classId,
    rank: s.rank,
    officer: s.rank >= 4,
    kills: s.kills,
    missions: s.missions,
    missionId: `m${i}`,
    missionTitle: ['작전 「검은 비늘」', '둥지 돌입 「마지막 불」'][i],
    missionNumber: 12 + i * 15,
  }));
  const handle = { screen: new EndingScreen(host), picks: [] as string[] };
  handle.screen.show(campaignToEndingView(c), { toBase: () => handle.picks.push('toBase'), toTitle: () => handle.picks.push('toTitle') });
  return handle;
}

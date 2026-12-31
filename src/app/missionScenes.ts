// 캠페인 작전 장면 그림 (작전실·지구본 브리핑): 상황 카드와 같은 미리보기 카메라로 그 작전의 현장·목표 물체를 그린다.
// 그 작전의 런을 따로 만들어 잠깐 진행해 그릴 뿐, 캠페인 상태·저장·규칙은 건드리지 않는다.
// 한 장에 수십 ms 가 들어 프레임마다 한 장씩 굽고, 같은 작전·시간대·조우 기록이면 다시 굽지 않는다.
import { BALANCE } from '../content/balance';
import { toDeployed } from '../meta/campaign';
import { launchThreat } from '../meta/missions';
import type { CampaignState } from '../meta/types';
import { missionCrowd, missionIntel, storyChapterOf, unknownEnemyFilter } from '../presentation/base/missionIntel';
import { missionLook, type CardLook } from '../presentation/sandbox/cardLook';
import type { CrowdFamily } from '../content/visuals';
import { defaultSquad, missionChapter } from '../simulation/launch';
import type { Enemy } from '../simulation/state';
import type { MissionOffer, RunLaunch } from '../squad/contract';

export interface MissionSceneHost {
  previewMissionRun(launch: RunLaunch, crowd: CrowdFamily | null, w: number, h: number, look: CardLook, hide?: (e: Enemy) => boolean): HTMLCanvasElement | null;
}

/** 그림 크기 (16:9). 작은 카드와 큰 그림이 같은 그림을 줄여 쓴다 */
export const SCENE_W = 640;
export const SCENE_H = 360;
const CACHE_LIMIT = 40;

interface Job {
  key: string;
  offer: MissionOffer;
}

export class MissionScenes {
  private readonly cache = new Map<string, string>();
  private readonly waiting = new Map<string, HTMLImageElement[]>();
  private readonly queue: Job[] = [];
  private scheduled = false;
  /** 그린 적이 있는 작전. 목록에서 사라진 뒤에도 그 현장을 다시 보여 준다 (작전 이후·놓친 곳 카드) */
  private readonly seen = new Map<string, MissionOffer>();

  constructor(
    private readonly host: MissionSceneHost,
    private readonly campaign: () => CampaignState | null,
  ) {}

  /** 이 작전을 기억해 둔다 (출격하느라 그림을 본 적이 없어도 돌아와서 그 현장을 보여 줄 수 있게) */
  remember(offer: MissionOffer): void {
    this.seen.delete(offer.id);
    this.seen.set(offer.id, offer);
    if (this.seen.size > CACHE_LIMIT) this.seen.delete(this.seen.keys().next().value as string);
  }

  /** 지나간 작전의 그림 칸. 기억에 없으면 null */
  past(missionId: string, className = ''): HTMLElement | null {
    const offer = this.seen.get(missionId);
    return offer ? this.picture(offer, className) : null;
  }

  /** 그림 칸. 그림이 준비되면 data-ready="1" 이 붙는다 */
  picture(offer: MissionOffer, className = ''): HTMLElement {
    this.remember(offer);
    const box = document.createElement('div');
    box.className = `scene-pic ${className}`.trim();
    box.dataset.scene = offer.id;
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    box.append(img);
    const c = this.campaign();
    if (!c) return box;
    // 시간대를 알려 둔다: 밤 현장을 배경으로 깔 때 덜 어둡게 누를 수 있다 (귀환 결과의 장면 띠)
    box.dataset.time = missionIntel(c, offer).time;
    const key = this.keyOf(c, offer);
    const hit = this.cache.get(key);
    if (hit) this.fill(img, box, hit);
    else {
      const list = this.waiting.get(key);
      if (list) list.push(img);
      else {
        this.waiting.set(key, [img]);
        this.queue.push({ key, offer });
      }
      this.schedule();
    }
    return box;
  }

  /** 같은 작전이라도 시간대(현지 시각)와 조우 기록(가릴 적)이 바뀌면 다시 그린다 */
  private keyOf(c: CampaignState, offer: MissionOffer): string {
    return `${offer.id}|${offer.seed}|${missionIntel(c, offer).time}|${(c.encountered ?? []).length}|${c.research.done.length}`;
  }

  private fill(img: HTMLImageElement, box: HTMLElement, url: string): void {
    img.src = url;
    box.dataset.ready = '1';
  }

  private schedule(): void {
    if (this.scheduled || this.queue.length === 0) return;
    this.scheduled = true;
    // 창이 가려져 있으면 rAF 가 멈추므로 타이머를 쓴다
    const next = (): void => {
      this.scheduled = false;
      this.drain();
    };
    if (document.hidden) setTimeout(next, 16);
    else requestAnimationFrame(next);
  }

  private drain(): void {
    const job = this.queue.shift();
    if (!job) return;
    const imgs = (this.waiting.get(job.key) ?? []).filter((i) => i.isConnected);
    const c = this.campaign();
    if (imgs.length === 0 || !c) {
      // 화면이 다시 그려져 버려진 칸이면 굽지 않는다 (다음에 부르면 다시 줄을 선다)
      this.waiting.delete(job.key);
      this.schedule();
      return;
    }
    const url = this.make(c, job.offer);
    if (url === null) {
      // 런이 진행 중이라 그릴 수 없다: 나중에 다시
      this.queue.push(job);
      setTimeout(() => this.schedule(), 500);
      return;
    }
    if (this.cache.size >= CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(job.key, url);
    for (const i of this.waiting.get(job.key) ?? []) if (i.parentElement) this.fill(i, i.parentElement, url);
    this.waiting.delete(job.key);
    this.schedule();
  }

  private make(c: CampaignState, offer: MissionOffer): string | null {
    const intel = missionIntel(c, offer);
    const chapter = missionChapter(offer);
    // 늦게 나오는 대상: 포획 대상(지휘 개체)·지휘체(보스). 아직 만나지 못했으면 모습을 드러내지 않는다
    let target: number | null = null;
    const o = chapter.objective;
    if (o.kind === 'capture') target = intel.threats.some((t) => t.look === 'warden') ? o.spawnTime : null;
    else if (chapter.boss.enabled) target = intel.threats.some((t) => t.boss && t.look !== null) ? (chapter.boss.time ?? BALANCE.run.bossTime) : null;
    const look = missionLook(offer.kind, intel.time, target, offer.origin);
    const ready = c.roster.filter((s) => s.status === 'ready').slice(0, c.squadSize);
    const launch: RunLaunch = { mission: offer, squad: ready.length > 0 ? ready.map(toDeployed) : defaultSquad(4), threat: launchThreat(c, offer) };
    const cv = this.host.previewMissionRun(launch, missionCrowd(offer, storyChapterOf(c)), SCENE_W, SCENE_H, look, unknownEnemyFilter(c, offer));
    return cv ? cv.toDataURL('image/jpeg', 0.82) : null;
  }
}

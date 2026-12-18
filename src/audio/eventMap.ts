// 게임 이벤트 → 소리 매핑. 소리와 이벤트를 잇는 곳은 이 파일 하나다.
// 시뮬레이션 타입에 직접 묶이지 않도록 구조적 타입(RunView)으로 읽는다. 현재 main 의 단일 요원 런과
// 분대 시뮬레이션(soldierFired·soldierDowned 등)을 모두 받는다.
// Web Audio 를 모르는 순수 로직이라 단위 테스트로 검증한다.
import type { TrackId } from './music';
import { WEAPON_SOUND, isSoundId, type SoundId } from './sounds';

/** 소리 매핑에 필요한 이벤트 필드만 읽는다 (GameEvent 의 각 형태가 그대로 들어온다) */
export interface AudioEventLike {
  readonly type: string;
  readonly x?: number;
  readonly y?: number;
  readonly kind?: string;
  readonly index?: number;
  readonly outcome?: { readonly result: string; readonly reason?: string };
}

export interface SoldierView {
  readonly x: number;
  readonly y: number;
  readonly state: string;
  readonly bleed: number;
  readonly stabilized?: boolean;
  readonly tier?: string;
}

/** RunState 를 그대로 넘길 수 있는 읽기 전용 모양 */
export interface RunView {
  readonly events: readonly AudioEventLike[];
  readonly phase: string;
  readonly time?: number;
  readonly player?: { readonly x: number; readonly y: number };
  readonly squad?: readonly SoldierView[];
  readonly enemies?: { readonly length: number };
  readonly boss?: { readonly alive: boolean } | null;
  readonly balance?: { readonly run?: { readonly bossTime?: number } };
}

export interface SoundRequest {
  id: SoundId;
  pan?: number;
  gain?: number;
  variant?: number;
  /** 지정 시 반복음 유지 키 (기관총) */
  sustain?: string;
}

export interface DirectorOutput {
  sounds: SoundRequest[];
  music: TrackId | null;
  intensity: number;
}

/** 화면 가로 절반(월드 단위). 이 거리에서 좌우로 최대한 치우친다 [잠정] */
const PAN_RANGE = 640;
const PAN_MAX = 0.7;
/** 이 거리 밖 소리는 최소 음량까지 줄어든다 */
const FAR = 1400;
const FAR_MIN_GAIN = 0.35;

/** 출혈 경고: 남은 시간이 이 값 이하면 위급 박동 */
export const BLEED_URGENT = 10;
/** 출혈 경고 박동 간격(초): 보통 / 위급 */
export const BLEED_INTERVAL = { normal: 1.5, urgent: 0.6 } as const;
/** 연속 수집으로 보는 간격(초) */
const XP_COMBO_GAP = 0.35;

const TIERS = new Set(['conventional', 'laser', 'pulse']);

/** 이벤트 종류 → 고정 소리 (위치만 반영) */
const SIMPLE: Record<string, SoundId> = {
  enemyHit: 'hit',
  playerHurt: 'soldier_hurt',
  soldierHurt: 'soldier_hurt',
  soldierDowned: 'soldier_downed',
  soldierPickedUp: 'carry',
  soldierDropped: 'drop',
  soldierStabilized: 'stabilized',
  soldierKilled: 'kia',
  explosion: 'explosion',
  squadHeal: 'squad_heal',
  fallbackHeal: 'squad_heal',
  pulse: 'pulse_wave',
  levelUp: 'level_up',
  bossSpawned: 'boss_spawn',
  bossTelegraph: 'boss_telegraph',
  bossDash: 'boss_dash',
  radio: 'radio',
  enemyAim: 'enemy_aim',
  enemyShot: 'enemy_shot',
  debrisCollected: 'debris',
  extractionOpen: 'extraction_open',
  eliteSpawned: 'elite_spawn',
  eliteSuppressed: 'elite_suppressed',
  shieldBroken: 'shield_break',
  eliteSummon: 'elite_summon',
};

/** 이 매핑이 아는 이벤트 종류 (테스트에서 GameEvent 와 대조) */
export const HANDLED_EVENTS: readonly string[] = [...Object.keys(SIMPLE), 'enemyKilled', 'soldierFired', 'xpPicked', 'runEnded'];

/** 사격 이벤트 → 소리. 무기 종류와 단계로 고른다. */
export function fireSound(kind: string | undefined, tier: string | undefined): { id: SoundId; loop: boolean } | null {
  if (kind === 'rocket' || kind === 'grenade') return { id: 'rocket_launch', loop: false };
  const prefix = kind ? WEAPON_SOUND[kind as keyof typeof WEAPON_SOUND] : undefined;
  if (!prefix) return null;
  const t = tier && TIERS.has(tier) ? tier : 'conventional';
  const id = `${prefix}_${t}`;
  return isSoundId(id) ? { id, loop: prefix === 'mg_loop' } : null;
}

export function killSound(kind: string | undefined): SoundId {
  if (kind === 'boss') return 'boss_death';
  if (kind === 'brute') return 'enemy_death_big';
  return 'enemy_death';
}

export function endSound(outcome: AudioEventLike['outcome']): SoundId {
  if (outcome?.result !== 'victory') return 'defeat';
  return outcome.reason === 'extracted' ? 'extraction_complete' : 'victory';
}

/**
 * 런 한 프레임의 상태를 읽어 낼 소리와 음악을 정한다.
 * 이벤트 외에 상태에서 읽는 것: 쓰러진 대원의 출혈 박동, 레벨업 선택 완료(단계 전환), 음악 곡·강도.
 */
export class RunAudioDirector {
  private lastPhase = '';
  /** 대원 index → 다음 박동을 낼 남은 출혈 시간 */
  private bleedMark = new Map<number, number>();
  private xpCombo = 0;
  private xpLast = -1;

  reset(): void {
    this.lastPhase = '';
    this.bleedMark.clear();
    this.xpCombo = 0;
    this.xpLast = -1;
  }

  /** 듣는 위치: 분대 활동 대원의 중심, 없으면 플레이어 */
  private listener(run: RunView): { x: number; y: number } {
    const squad = run.squad;
    if (squad && squad.length) {
      let x = 0;
      let y = 0;
      let n = 0;
      for (const s of squad) {
        if (s.state === 'active' || s.state === 'carried') {
          x += s.x;
          y += s.y;
          n++;
        }
      }
      if (n) return { x: x / n, y: y / n };
    }
    return run.player ?? { x: 0, y: 0 };
  }

  update(run: RunView): DirectorOutput {
    const out: SoundRequest[] = [];
    const ear = this.listener(run);
    const place = (x: number | undefined, y: number | undefined): { pan?: number; gain?: number } => {
      if (x === undefined || y === undefined) return {};
      const dx = x - ear.x;
      const dy = y - ear.y;
      const d = Math.hypot(dx, dy);
      return {
        pan: Math.max(-PAN_MAX, Math.min(PAN_MAX, (dx / PAN_RANGE) * PAN_MAX)),
        gain: Math.max(FAR_MIN_GAIN, 1 - d / FAR),
      };
    };
    const soldierAt = (i: number | undefined): SoldierView | undefined => (i === undefined ? undefined : run.squad?.[i]);
    const time = run.time ?? 0;

    for (const ev of run.events) {
      const simple = SIMPLE[ev.type];
      if (simple) {
        const s = soldierAt(ev.index);
        out.push({ id: simple, ...place(ev.x ?? s?.x, ev.y ?? s?.y) });
        if (ev.type === 'soldierDowned' && ev.index !== undefined) this.bleedMark.delete(ev.index);
        continue;
      }
      switch (ev.type) {
        case 'enemyKilled':
          out.push({ id: killSound(ev.kind), ...place(ev.x, ev.y) });
          break;
        case 'soldierFired': {
          const s = soldierAt(ev.index);
          const f = fireSound(ev.kind, s?.tier);
          if (!f) break;
          const req: SoundRequest = { id: f.id, ...place(ev.x ?? s?.x, ev.y ?? s?.y) };
          if (f.loop) req.sustain = `mg:${ev.index ?? 0}`;
          out.push(req);
          break;
        }
        case 'xpPicked': {
          // 연속 수집이면 음계를 한 칸씩 올린다
          this.xpCombo = this.xpLast >= 0 && time - this.xpLast <= XP_COMBO_GAP ? Math.min(4, this.xpCombo + 1) : 0;
          this.xpLast = time;
          out.push({ id: 'xp_pickup', variant: this.xpCombo });
          break;
        }
        case 'runEnded':
          out.push({ id: endSound(ev.outcome) });
          break;
        default:
          break; // 모르는 이벤트는 조용히 넘긴다
      }
    }

    // 레벨업 선택을 마치고 전투로 돌아오는 순간 (클릭·숫자키 모두)
    if (this.lastPhase === 'levelup' && run.phase === 'playing') out.push({ id: 'card_select' });
    this.lastPhase = run.phase;

    if (run.phase === 'playing') this.bleedTicks(run, out, place);

    return { sounds: out, ...this.musicFor(run) };
  }

  /** 쓰러진(업히지 않고 안정화되지 않은) 대원마다 출혈 박동. 한 프레임에 가장 위급한 하나만 낸다. */
  private bleedTicks(run: RunView, out: SoundRequest[], place: (x?: number, y?: number) => { pan?: number; gain?: number }): void {
    const squad = run.squad;
    if (!squad) return;
    let pick: SoldierView | null = null;
    for (let i = 0; i < squad.length; i++) {
      const s = squad[i];
      if (s.state !== 'downed' || s.stabilized) {
        this.bleedMark.delete(i);
        continue;
      }
      const mark = this.bleedMark.get(i);
      if (mark === undefined || s.bleed <= mark) {
        const urgent = s.bleed <= BLEED_URGENT;
        this.bleedMark.set(i, s.bleed - (urgent ? BLEED_INTERVAL.urgent : BLEED_INTERVAL.normal));
        // 쓰러진 순간에는 soldier_downed 가 이미 울리므로 첫 박동은 한 간격 뒤로 미룬다
        if (mark === undefined) continue;
        if (!pick || s.bleed < pick.bleed) pick = s;
      }
    }
    if (pick) out.push({ id: pick.bleed <= BLEED_URGENT ? 'bleed_tick_urgent' : 'bleed_tick', ...place(pick.x, pick.y) });
  }

  private musicFor(run: RunView): { music: TrackId | null; intensity: number } {
    if (run.phase === 'ended') return { music: null, intensity: 0 };
    if (run.boss && run.boss.alive) return { music: 'boss', intensity: 1 };
    const enemies = run.enemies?.length ?? 0;
    const bossTime = run.balance?.run?.bossTime ?? 600;
    const t = Math.min(1, (run.time ?? 0) / bossTime);
    // 적 밀도와 경과 시간으로 긴장도를 올린다 [잠정]
    const intensity = Math.min(1, (enemies / 200) * 0.7 + t * 0.5);
    return { music: 'combat', intensity };
  }
}

/** 앱 화면 상태 → 음악. 런 중(run)에는 RunAudioDirector 가 정한다. */
export function sceneMusic(mode: string): TrackId | null | 'run' {
  switch (mode) {
    case 'run':
    case 'paused':
      return 'run';
    case 'result':
      return null;
    default:
      // title·select·briefing 과 이후의 기지·지휘소 화면
      return 'base';
  }
}

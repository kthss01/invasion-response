// 게임 이벤트 → 소리 매핑. 소리와 이벤트를 잇는 곳은 이 파일 하나다.
// 시뮬레이션 타입에 직접 묶이지 않도록 구조적 타입(RunView)으로 읽는다. 현재 main 의 단일 요원 런과
// 분대 시뮬레이션(soldierFired·soldierDowned 등)을 모두 받는다.
// Web Audio 를 모르는 순수 로직이라 단위 테스트로 검증한다.
import type { TrackId } from './music';
import { SOUNDS, WEAPON_SOUND, isSoundId, type SoundId } from './sounds';

/** 소리 매핑에 필요한 이벤트 필드만 읽는다 (GameEvent 의 각 형태가 그대로 들어온다) */
export interface AudioEventLike {
  readonly type: string;
  readonly x?: number;
  readonly y?: number;
  readonly kind?: string;
  readonly index?: number;
  /** 지상: { result, reason }, 공중전: 'shotDown' 같은 문자열 */
  readonly outcome?: { readonly result: string; readonly reason?: string } | string;
  /** 전리품 재료 키 (ItemKey: 'alloy', 'fragment', 'specimen:<적 ID>' …) */
  readonly item?: string;
  readonly material?: string;
  /** 공중전 무장 부품 ID */
  readonly weapon?: string;
  /** 장전 시간(초). 있으면 장전음 재생 배율을 맞춘다 */
  readonly duration?: number;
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
  /** 재생 배율 (연속 줍기 음높이, 장전 시간 맞춤) */
  rate?: number;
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
/** 전리품 연속 줍기 간격(초) [잠정] */
const LOOT_COMBO_GAP = 0.6;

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

/** 전리품 줍기 이벤트 이름 (결정 27, 시뮬레이션 쪽 이름 확정 전이라 후보를 모두 받는다) */
const LOOT_EVENTS = new Set(['lootPicked', 'materialPicked', 'itemPicked']);
/** 장전 시작 / 산탄 한 발 (결정 28, 제안 단계 — 이름 확정 전 후보) */
const RELOAD_EVENTS = new Set(['soldierReload', 'reloadStarted']);
const SHELL_EVENTS = new Set(['soldierShellLoaded', 'shellLoaded']);

/** 이 매핑이 아는 이벤트 종류 (테스트에서 GameEvent 와 대조) */
export const HANDLED_EVENTS: readonly string[] = [
  ...Object.keys(SIMPLE),
  'enemyKilled',
  'soldierFired',
  'xpPicked',
  'runEnded',
  ...LOOT_EVENTS,
  ...RELOAD_EVENTS,
  ...SHELL_EVENTS,
];

/** 재료 키 → 줍기 소리. 'specimen:<적 ID>' 처럼 접두어가 붙은 키는 접두어로 고른다 */
export function lootSound(item: string | undefined): SoundId {
  const key = (item ?? '').split(':')[0];
  switch (key) {
    case 'sample':
      return 'loot_sample';
    case 'fragment':
      return 'loot_fragment';
    case 'core':
    case 'craft':
      return 'loot_core';
    case 'rare':
      return 'loot_rare';
    case 'specimen':
    case 'captive':
      return 'loot_specimen';
    case 'weapon':
    case 'artifact':
      return 'loot_heavy';
    default:
      return 'loot_alloy';
  }
}

/** 장전 시작음. 산탄총은 한 발씩(SHELL_EVENTS) 내므로 시작음이 없다 */
export function reloadSound(weapon: string | undefined, tier: string | undefined, shell: boolean): SoundId | null {
  const energy = tier === 'laser' || tier === 'pulse';
  if (shell) return energy ? 'reload_cell_shell' : 'reload_shell';
  if (weapon === 'shotgun' || weapon === 'rocket' || weapon === 'grenade') return null;
  if (energy) return 'reload_cell';
  if (weapon === 'mg') return 'reload_belt';
  if (weapon === 'sniperRifle') return 'reload_sniper';
  return 'reload_mag';
}

/** 5음 음계(반음): 연속 줍기마다 한 칸씩 올라간다 */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];

/** 연속 줍기 단계 세기. gap 안에 다시 주우면 한 칸 오르고, 아니면 처음으로 */
export class PickupCombo {
  private n = 0;
  private last = -1;
  constructor(
    private readonly gap: number,
    private readonly max: number,
  ) {}
  next(time: number): number {
    this.n = this.last >= 0 && time - this.last <= this.gap ? Math.min(this.max, this.n + 1) : 0;
    this.last = time;
    return this.n;
  }
  reset(): void {
    this.n = 0;
    this.last = -1;
  }
}

/** 단계 → 재생 배율 */
export function comboRate(step: number): number {
  return Math.pow(2, PENTA[Math.min(step, PENTA.length - 1)] / 12);
}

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
  if (typeof outcome === 'string') return outcome === 'shotDown' ? 'victory' : outcome === 'aborted' ? 'radio' : 'defeat';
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
  private readonly xp = new PickupCombo(XP_COMBO_GAP, 4);
  private readonly loot = new PickupCombo(LOOT_COMBO_GAP, PENTA.length - 1);

  reset(): void {
    this.lastPhase = '';
    this.bleedMark.clear();
    this.xp.reset();
    this.loot.reset();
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
          out.push({ id: 'xp_pickup', variant: this.xp.next(time) });
          break;
        }
        case 'runEnded':
          out.push({ id: endSound(ev.outcome) });
          break;
        default:
          if (LOOT_EVENTS.has(ev.type)) {
            // 재료 종류별 소리 + 연속 줍기 음높이 상승 (종류가 섞여도 하나의 음계로 이어진다)
            out.push({ id: lootSound(ev.item ?? ev.material ?? ev.kind), rate: comboRate(this.loot.next(time)), ...place(ev.x, ev.y) });
          } else if (RELOAD_EVENTS.has(ev.type) || SHELL_EVENTS.has(ev.type)) {
            const s = soldierAt(ev.index);
            const id = reloadSound(ev.kind ?? ev.weapon, s?.tier, SHELL_EVENTS.has(ev.type));
            if (!id) break;
            const req: SoundRequest = { id, ...place(ev.x ?? s?.x, ev.y ?? s?.y) };
            if (ev.duration && ev.duration > 0) req.rate = Math.min(1.6, Math.max(0.6, SOUNDS[id].dur / ev.duration));
            out.push(req);
          }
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

/** 앱 화면 상태 → 음악. 런 중에는 RunAudioDirector·AirAudioDirector 가 정한다. */
export function sceneMusic(mode: string): TrackId | null | 'run' {
  // 결과 화면은 음악을 멈추고 결과 소리만 남긴다
  if (/result/i.test(mode)) return null;
  // 지상 런(run)·공중전(air…)과 그 일시정지(…paused)는 런 쪽 연출이 곡을 정한다
  if (/^(run|air)/i.test(mode) || /paused/i.test(mode)) return 'run';
  // title·select·briefing·debrief 와 기지·지휘소 화면
  return 'base';
}

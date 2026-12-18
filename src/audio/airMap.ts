// 요격 공중전(비행기 뱀서) 이벤트 → 소리. src/air/state.ts 의 AirEvent 를 구조적 타입으로 읽는다.
// 공중전은 런 안 레벨업 카드를 유지하므로(분대 설계 4.1) 레벨업·카드 선택음도 여기서 낸다.
import { PickupCombo, endSound, type AudioEventLike, type DirectorOutput, type SoundRequest } from './eventMap';
import type { SoundId } from './sounds';

/** AirState 를 그대로 넘길 수 있는 읽기 전용 모양 */
export interface AirView {
  readonly events: readonly AudioEventLike[];
  readonly phase: string;
  readonly time?: number;
  /** 첫 기체 위치를 듣는 위치로 쓴다 */
  readonly craft?: readonly { readonly x: number; readonly y: number }[];
  readonly escorts?: { readonly length: number };
  readonly boss?: object | null;
}

/** 무장 부품 ID → 발사음 (src/content/aircraft.ts) */
const AIR_WEAPON: Record<string, SoundId> = {
  'air-missile': 'air_missile',
  'air-cannon': 'air_cannon',
  'air-laser': 'fire_rifle_laser',
  'air-pulse': 'fire_rifle_pulse',
  'air-disruptor': 'air_disruptor',
  'air-lance': 'fire_sniper_laser',
};

const AIR_SIMPLE: Record<string, SoundId> = {
  escortHit: 'hit',
  craftHit: 'craft_hit',
  hullWarning: 'hull_warning',
  levelUp: 'level_up',
  stageChanged: 'stage_change',
  swarmIncoming: 'swarm_warning',
  bossSpawned: 'boss_spawn',
  bossTelegraph: 'boss_telegraph',
  bossFire: 'enemy_shot',
  bossHit: 'hit',
  bossShieldBlocked: 'shield_block',
  bossShieldDown: 'shield_break',
  bossPhase: 'elite_summon',
  bossEscaping: 'swarm_warning',
  bossDestroyed: 'boss_death',
  explosion: 'explosion',
  mineArmed: 'mine_armed',
  moduleUsed: 'module_use',
  chaff: 'chaff',
  repair: 'squad_heal',
  craftLost: 'explosion',
};

export const AIR_HANDLED_EVENTS: readonly string[] = [...Object.keys(AIR_SIMPLE), 'weaponFired', 'escortKilled', 'shardPicked', 'runEnded'];

/** 공중전은 화면이 좁고 빠르므로 좌우 폭을 조금 좁힌다 [잠정] */
const PAN_RANGE = 700;
const PAN_MAX = 0.6;

export class AirAudioDirector {
  private lastPhase = '';
  private readonly shards = new PickupCombo(0.35, 4);

  reset(): void {
    this.lastPhase = '';
    this.shards.reset();
  }

  update(run: AirView): DirectorOutput {
    const out: SoundRequest[] = [];
    const ear = run.craft?.[0] ?? { x: 0, y: 0 };
    const pan = (x: number | undefined): { pan?: number } =>
      x === undefined ? {} : { pan: Math.max(-PAN_MAX, Math.min(PAN_MAX, ((x - ear.x) / PAN_RANGE) * PAN_MAX)) };
    const time = run.time ?? 0;

    for (const ev of run.events) {
      const simple = AIR_SIMPLE[ev.type];
      if (simple) {
        out.push({ id: simple, ...pan(ev.x) });
        continue;
      }
      switch (ev.type) {
        case 'weaponFired': {
          const id = AIR_WEAPON[ev.weapon ?? ''] ?? 'air_cannon';
          out.push({ id, ...pan(ev.x) });
          break;
        }
        case 'escortKilled':
          out.push({ id: 'air_kill', ...pan(ev.x) });
          break;
        case 'shardPicked':
          out.push({ id: 'xp_pickup', variant: this.shards.next(time) });
          break;
        case 'runEnded':
          out.push({ id: endSound(ev.outcome) });
          break;
        default:
          break;
      }
    }

    if (this.lastPhase === 'levelup' && run.phase === 'playing') out.push({ id: 'card_select' });
    this.lastPhase = run.phase;

    if (run.phase === 'ended') return { sounds: out, music: null, intensity: 0 };
    if (run.boss) return { sounds: out, music: 'boss', intensity: 1 };
    const escorts = run.escorts?.length ?? 0;
    return { sounds: out, music: 'combat', intensity: Math.min(1, 0.35 + escorts / 60) };
  }
}

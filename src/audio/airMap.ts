// 요격 공중전(비행기 뱀서) 이벤트 → 소리. src/air/state.ts 의 AirEvent 를 구조적 타입으로 읽는다.
// 런 안 레벨업·카드 선택은 결정 47(305c30d)로 없어졌다. 파일럿 숙련은 귀환 뒤에 오른다.
import { endSound, type AudioEventLike, type DirectorOutput, type SoundRequest } from './eventMap';
import type { SoundId } from './sounds';

/** AirState 를 그대로 넘길 수 있는 읽기 전용 모양 */
export interface AirView {
  readonly events: readonly AudioEventLike[];
  readonly phase: string;
  readonly time?: number;
  /** 첫 기체 위치를 듣는 위치로 쓴다 */
  readonly craft?: readonly { readonly x: number; readonly y: number; readonly boosting?: boolean; readonly alive?: boolean }[];
  readonly escorts?: { readonly length: number };
  readonly boss?: object | null;
  /** 위협 단계 (결정 41): engage → escalate → final. 예전 추격 단계(approach·breach·intercept)도 받는다 */
  readonly stage?: string;
}

/** 보스 탄막 발사음 최소 간격(초). 나선 탄막은 2초에 20회 발사하므로 줄인다 [잠정] */
export const BOSS_FIRE_GAP = 0.18;
/** 위협 단계별 음악 기본 강도 (호위기 수로 더 오른다) [잠정]. 예전 추격 단계 값도 남겨 둔다 */
const STAGE_INTENSITY: Record<string, number> = { engage: 0.35, escalate: 0.65, final: 0.9, approach: 0.3, breach: 0.6, intercept: 0.8 };
/** 모선 구조(결정 41)의 단계: 처음부터 모선이 있으므로 보스 곡은 최후 단계에서만 */
const MOTHERSHIP_STAGES = new Set(['engage', 'escalate', 'final']);
/** 발진 종류별 소리 높낮이 */
const LAUNCH_RATE: Record<string, number> = { rusher: 1.1, gunship: 0.8, swarm: 1.3, mine: 0.9 };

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
  escortHit: 'hit_mech',
  craftHit: 'craft_hit',
  hullWarning: 'hull_warning',
  stageChanged: 'stage_change',
  swarmIncoming: 'swarm_warning',
  bossSpawned: 'boss_spawn',
  bossTelegraph: 'boss_telegraph',
  bossHit: 'hit_armor',
  bossShieldBlocked: 'shield_block',
  bossShieldDown: 'shield_break',
  bossPhase: 'elite_summon',
  bossEscaping: 'swarm_warning',
  roll: 'air_roll',
  hangarOpen: 'hangar_open',
  turretFire: 'turret_fire',
  shieldDeployed: 'shield_deploy',
  mineArmed: 'mine_armed',
  moduleUsed: 'module_use',
  // 무장·편대 (결정 56, 881d195)
  missileLocked: 'missile_lock',
  partDestroyed: 'part_destroyed',
  enemyMissileWarn: 'enemy_missile_warn',
  enemyMissileFired: 'enemy_missile_fired',
  enemyMissileDown: 'enemy_missile_down',
  leadChanged: 'lead_changed',
};

/** 동료 기체의 일이면 내지 않는 소리 (편대장 경고와 헷갈리지 않게) */
const LEAD_ONLY = new Set(['hullWarning', 'enemyMissileWarn', 'craftHit', 'roll']);
/** 미사일 종류별 발사음 높낮이 (소형은 높고 대형은 낮다) */
const MISSILE_RATE: Record<string, number> = { 'air-missile-multi': 1.35, 'air-missile': 1, 'air-missile-heavy': 0.7 };
/** 모선 추락음 key: 지면 충돌·건너뛰기에서 끊는다 */
export const FALL_KEY = 'air:mothershipFall';
/** 모선 추락·공중 폭파 중(격추 뒤 이 시간 [잠정, 공중전 3.8초])에는 남은 비행체 폭발을 솎는다 */
const CRASH_WINDOW = 4;
/** 추락 중 비행체 폭발 최소 간격(초)·음량 */
const CRASH_KILL_GAP = 0.12;
const CRASH_KILL_GAIN = 0.6;
/** 동료 기체의 일은 이만큼 작게 (편대장 자신의 일과 구별) */
const WING_GAIN = 0.55;
/** 편대 명령 → wing_order 변형 (명령마다 확인음이 다르다) */
const WING_ORDER_VARIANT: Record<string, number> = { focus: 0, escort: 1, guard: 2 };

export const AIR_HANDLED_EVENTS: readonly string[] = [
  ...Object.keys(AIR_SIMPLE),
  'weaponFired',
  'missileFired',
  'missileHit',
  'craftLost',
  'flare',
  'wingOrder',
  'escortKilled',
  'missileHold',
  'bossDestroyed',
  'bossCrashed',
  'bossBrokeUp',
  'crashSkipped',
  'runEnded',
  'bossFire',
  'explosion',
  'hangarLaunch',
  'boost',
];

/** 폭발 원인별: 펄스 착탄은 작게, 기뢰·충돌은 크게, 보스 격추는 bossDestroyed 가 내므로 생략 */
export function airExplosionSound(source: string | undefined): SoundId | null {
  if (source === 'boss') return null;
  if (source === 'shell') return 'air_kill';
  if (source === 'missile') return 'explosion_large'; // 대형 미사일 착탄 (결정 56)
  return 'explosion';
}

/** 공중전은 화면이 좁고 빠르므로 좌우 폭을 조금 좁힌다 [잠정] */
const PAN_RANGE = 700;
const PAN_MAX = 0.6;

export class AirAudioDirector {
  private lastBossFire = -1;
  /** 모선 격추 시각 (추락 중 판단). 없으면 -1 */
  private crashStart = -1;
  private lastCrashKill = -Infinity;

  reset(): void {
    this.lastBossFire = -1;
    this.crashStart = -1;
    this.lastCrashKill = -Infinity;
  }

  update(run: AirView): DirectorOutput {
    const out: SoundRequest[] = [];
    const stops: string[] = [];
    const ear = run.craft?.[0] ?? { x: 0, y: 0 };
    const pan = (x: number | undefined): { pan?: number } =>
      x === undefined ? {} : { pan: Math.max(-PAN_MAX, Math.min(PAN_MAX, ((x - ear.x) / PAN_RANGE) * PAN_MAX)) };
    const time = run.time ?? 0;

    for (const ev of run.events) {
      if (ev.wing && LEAD_ONLY.has(ev.type)) continue;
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
        case 'missileFired':
          out.push({ id: 'air_missile', rate: MISSILE_RATE[ev.weapon ?? ''] ?? 1, ...(ev.wing ? { gain: WING_GAIN } : {}), ...pan(ev.x) });
          break;
        case 'missileHit':
          out.push({ id: 'missile_hit', rate: MISSILE_RATE[ev.weapon ?? ''] ?? 1, ...pan(ev.x) });
          break;
        case 'craftLost':
          // 동료 격추는 같은 추락음을 작게 (편대장 격추는 lead_changed 가 뒤따른다)
          out.push({ id: 'craft_crash', ...(ev.wing ? { gain: WING_GAIN } : {}), ...pan(ev.x) });
          break;
        case 'flare':
          out.push({ id: 'flare', ...(ev.wing ? { gain: WING_GAIN } : {}), ...pan(ev.x) });
          break;
        case 'wingOrder':
          out.push({ id: 'wing_order', variant: WING_ORDER_VARIANT[ev.order ?? ''] ?? 0 });
          break;
        case 'missileHold':
          // 편대에 내리는 지시라 명령 확인음을 빌린다: 보류는 내려가는 두 음, 해제는 올라가는 두 음
          out.push({ id: 'wing_order', variant: ev.on ? WING_ORDER_VARIANT.guard : WING_ORDER_VARIANT.focus, gain: 0.8 });
          break;
        case 'bossDestroyed':
          // 격추 순간 + 추락이 이어지는 동안 낮아지는 엔진 신음·작은 연쇄 폭발 (결정 48, 2c9799d)
          this.crashStart = time;
          out.push({ id: 'boss_death', ...pan(ev.x) });
          // 공중 폭파는 떨어지는 신음 없이 곧 부서진다 (bossBrokeUp)
          if (ev.fall !== 'breakup') out.push({ id: 'mothership_fall', key: FALL_KEY, ...pan(ev.x) });
          break;
        case 'bossBrokeUp':
          // 공중 폭파 [잠정]: 낮춘 큰 폭발에 금속이 찢기는 소리를 겹친다. 남은 비행체는 이 뒤에도 떨어지므로 솎기는 이어 간다
          out.push({ id: 'explosion_large', rate: 0.7, gain: 1.3, ...pan(ev.x) });
          out.push({ id: 'part_destroyed', rate: 0.75, ...pan(ev.x) });
          break;
        case 'bossCrashed':
          // 지면 충돌: 추락음을 끊고 큰 충돌·땅울림
          stops.push(FALL_KEY);
          out.push({ id: 'mothership_impact', ...(ev.soft ? { gain: 0.55, rate: 0.85 } : {}), ...pan(ev.x) }); // 불시착은 터지지 않아 작고 낮다
          this.crashStart = -1;
          break;
        case 'crashSkipped':
          // 바로 다음 틱에 bossCrashed 가 온다 (공중 폭파면 같은 틱의 bossBrokeUp): 추락음만 끊는다
          stops.push(FALL_KEY);
          break;
        case 'escortKilled':
          // 추락 중 흩어지는 남은 비행체: 솎아서 작게
          if (this.crashStart >= 0 && time - this.crashStart < CRASH_WINDOW) {
            if (time - this.lastCrashKill < CRASH_KILL_GAP) break;
            this.lastCrashKill = time;
            out.push({ id: 'air_kill', gain: CRASH_KILL_GAIN, ...pan(ev.x) });
            break;
          }
          // 방패정은 크고 낮게 터진다
          if (ev.kind === 'shield') out.push({ id: 'air_kill', gain: 1.3, rate: 0.8, ...pan(ev.x) });
          else out.push({ id: 'air_kill', ...pan(ev.x) });
          break;
        case 'bossFire':
          if (this.lastBossFire >= 0 && time - this.lastBossFire < BOSS_FIRE_GAP) break;
          this.lastBossFire = time;
          out.push({ id: 'enemy_shot', ...pan(ev.x) });
          break;
        case 'explosion': {
          const id = airExplosionSound(ev.source);
          if (id) out.push({ id, ...pan(ev.x) });
          break;
        }
        case 'boost':
          // 켜질 때 점화음. 꺼짐은 연소 반복음이 갱신 없이 끝나며 꼬리(boost_off)를 남긴다
          if (ev.on) out.push({ id: 'boost_ignite' });
          break;
        case 'hangarLaunch':
          out.push({ id: 'hangar_launch', rate: LAUNCH_RATE[ev.kind ?? ''] ?? 1, ...pan(ev.x) });
          break;
        case 'runEnded':
          out.push({ id: endSound(ev.outcome) });
          break;
        default:
          break;
      }
    }


    if (run.phase === 'ended') return { sounds: out, stops, music: null, intensity: 0 };
    // 부스트 중인 동안 연소음을 이어 낸다 (매 프레임 갱신, 멈추면 엔진이 꼬리를 남기고 끈다)
    const lead = run.craft?.[0];
    if (lead?.boosting && lead.alive !== false) out.push({ id: 'boost_burn', sustain: 'air:boost' });
    const stage = run.stage ?? '';
    const mothership = MOTHERSHIP_STAGES.has(stage);
    // 모선 구조: 교전·격화는 공중전 곡(단계로 강도), 최후 단계만 보스 곡. 예전 구조: 보스가 나오면 보스 곡
    if (mothership ? stage === 'final' : run.boss) return { sounds: out, stops, music: 'boss', intensity: 1 };
    const escorts = run.escorts?.length ?? 0;
    const base = STAGE_INTENSITY[stage] ?? 0.35;
    return { sounds: out, stops, music: 'air', intensity: Math.min(1, base + escorts / 60) };
  }
}

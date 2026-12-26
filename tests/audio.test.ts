// 사운드 모듈 단위 테스트: 설정 저장, 발음 제한, 이벤트 매핑, 출혈 박동, 가짜 AudioContext 로 엔진 동작.
import { describe, expect, it } from 'vitest';
import { AudioEngine, type EngineDeps } from '../src/audio/engine';
import {
  EXTRACTION_INTENSITY,
  endSound,
  ITEM_SOUND,
  itemSound,
  ABILITY_SOUND,
  BLEED_URGENT,
  HANDLED_EVENTS,
  abilitySound,
  RunAudioDirector,
  comboRate,
  fireSound,
  lootSound,
  reloadSound,
  sceneMusic,
  type AudioEventLike,
  type RunView,
  type SoldierView,
} from '../src/audio/eventMap';
import { AIR_HANDLED_EVENTS, AirAudioDirector, type AirView } from '../src/audio/airMap';
import { GameAudio } from '../src/audio/index';
import { ENGLISH_LINES, SquadVoice, voiceTraits, type SpeechLike, type UtteranceLike, type VoiceDeps, type VoiceLike } from '../src/audio/voice';
import { RELOAD_LINES } from '../src/presentation/tactical/reloadShout';
import { VoiceLimiter, type VoicePolicy } from '../src/audio/limiter';
import { HYSTERESIS, MusicPlayer, TRACKS, TRACKS_V1, barAt, cycleBars, gateOn, layerPattern, parseChord, type TrackId } from '../src/audio/music';
import { DEFAULT_SETTINGS, VOICE_REV, loadSettings, parseSettings, saveSettings, type KeyValueStore } from '../src/audio/settings';
import { RELOAD_GROUP_MAX, SOUNDS, isSoundId } from '../src/audio/sounds';
import type { AirEvent, AirState } from '../src/air/state';
import { BALANCE } from '../src/content/balance';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type GameEvent, type RunState } from '../src/simulation/state';
import { SHOUT_MAX_ON_SCREEN, SHOUT_REPEAT_GAP } from '../src/presentation/tactical/reloadShout';
import { callDropship } from '../src/simulation/dropship';
import { itemSlots, useItem } from '../src/simulation/items';
import { addEnemy, soldier, squadRun } from './helpers';

// 상태 타입이 그대로 소리 입력으로 들어가는지 (필드 이름이 바뀌면 타입 검사에서 걸린다)
export const runStateFitsView: (s: RunState) => RunView = (s) => s;
export const airStateFitsView: (s: AirState) => AirView = (s) => s;

// ─── 가짜 Web Audio ───

class FakeParam {
  value = 1;
  setValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number) {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v;
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}

class FakeNode {
  connected: unknown[] = [];
  connect<T>(n: T): T {
    this.connected.push(n);
    return n;
  }
  disconnect() {
    this.connected.length = 0;
  }
}

class FakeSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  playbackRate = new FakeParam();
  started = 0;
  stopped = 0;
  start() {
    this.started++;
  }
  stop() {
    this.stopped++;
  }
}

class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  sampleRate = 32000;
  destination = new FakeNode();
  sources: FakeSource[] = [];
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeParam() });
  }
  createDynamicsCompressor() {
    const p = () => new FakeParam();
    return Object.assign(new FakeNode(), { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(), { pan: new FakeParam() });
  }
  createBufferSource() {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
}

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

async function makeEngine(store: KeyValueStore | null = null) {
  const ctx = new FakeContext();
  const deps: EngineDeps = {
    createContext: () => ctx as unknown as AudioContext,
    renderer: () => async (def) => ({ duration: def.dur }) as AudioBuffer,
    store,
    limiter: { frameBudget: 4, totalVoices: 12 },
    music: false,
  };
  const engine = new AudioEngine(deps);
  engine.unlock();
  await engine.whenReady();
  return { engine, ctx };
}

// ─── 설정 ───

describe('사운드 설정', () => {
  it('손상된 저장값은 기본값으로 읽는다', () => {
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('"text"')).toEqual(DEFAULT_SETTINGS);
  });

  it('일부만 있거나 범위를 벗어난 값은 보정한다', () => {
    const s = parseSettings(JSON.stringify({ volume: { music: 3, sfx: -1, ui: 'x' }, muted: { master: true, sfx: 'yes' } }));
    expect(s.volume.music).toBe(1);
    expect(s.volume.sfx).toBe(0);
    expect(s.volume.ui).toBe(DEFAULT_SETTINGS.volume.ui);
    expect(s.muted.master).toBe(true);
    expect(s.muted.sfx).toBe(false);
  });

  it('저장한 설정을 다시 읽는다', () => {
    const store = new MemoryStore();
    const s = parseSettings(null);
    s.volume.music = 0.2;
    s.muted.ui = true;
    saveSettings(s, store);
    expect(loadSettings(store)).toEqual(s);
  });

  it('저장소가 예외를 던져도 동작한다', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, broken)).not.toThrow();
  });
});

// ─── 발음 제한 ───

describe('발음 제한', () => {
  const rep: VoicePolicy = { maxVoices: 2, minInterval: 0.05, priority: 0 };

  it('같은 소리 동시 발음 수를 넘지 않는다', () => {
    const l = new VoiceLimiter({ frameBudget: 100, totalVoices: 100 });
    expect(l.tryStart('a', 0, 1, rep)).toBeNull();
    expect(l.tryStart('a', 0.06, 1, rep)).toBeNull();
    expect(l.tryStart('a', 0.12, 1, rep)).toBe('voices');
    // 첫 발음이 끝나면 다시 된다
    expect(l.tryStart('a', 1.01, 1, rep)).toBeNull();
  });

  it('최소 간격 안의 재시작은 거부한다', () => {
    const l = new VoiceLimiter({ frameBudget: 100, totalVoices: 100 });
    expect(l.tryStart('a', 0, 0.01, rep)).toBeNull();
    expect(l.tryStart('a', 0.03, 0.01, rep)).toBe('interval');
    expect(l.tryStart('a', 0.05, 0.01, rep)).toBeNull();
  });

  it('프레임 예산을 넘는 반복 소리는 거부하고, 중요 소리는 통과시킨다', () => {
    const l = new VoiceLimiter({ frameBudget: 3, totalVoices: 100 });
    l.beginFrame(0);
    for (const id of ['a', 'b', 'c']) expect(l.tryStart(id, 0, 1, rep)).toBeNull();
    expect(l.tryStart('d', 0, 1, rep)).toBe('frame');
    expect(l.tryStart('e', 0, 1, { ...rep, priority: 2 })).toBeNull();
    l.beginFrame(0.016);
    expect(l.tryStart('d', 0.016, 1, rep)).toBeNull();
  });

  it('전체 발음 상한은 필수 소리만 넘을 수 있다', () => {
    const l = new VoiceLimiter({ frameBudget: 100, totalVoices: 2 });
    l.tryStart('a', 0, 1, rep);
    l.tryStart('b', 0, 1, rep);
    expect(l.tryStart('c', 0, 1, { ...rep, priority: 2 })).toBe('total');
    expect(l.tryStart('d', 0, 1, { ...rep, priority: 3 })).toBeNull();
    l.beginFrame(2);
    expect(l.activeVoices).toBe(0);
  });

  it('대량 연사(한 프레임 300발)도 프레임 예산 안에서만 시작한다', () => {
    const l = new VoiceLimiter({ frameBudget: 10, totalVoices: 40 });
    let started = 0;
    for (let f = 0; f < 60; f++) {
      const now = f / 60;
      l.beginFrame(now);
      for (let i = 0; i < 300; i++) if (l.tryStart(`s${i % 6}`, now, 0.3, { maxVoices: 4, minInterval: 0.035, priority: 0 }) === null) started++;
      expect(l.activeVoices).toBeLessThanOrEqual(40);
    }
    expect(started).toBeLessThanOrEqual(600);
    expect(started).toBeGreaterThan(0);
  });
});

// ─── 이벤트 매핑 ───

/** main 의 GameEvent 전 종류 (모양은 타입이 검사한다). 새 이벤트가 생기면 여기와 eventMap.ts 에 추가한다 */
const ALL_EVENTS: GameEvent[] = [
  { type: 'enemyHit', x: 10, y: 0, amount: 3 },
  { type: 'enemyKilled', kind: 'chaser', x: 0, y: 0 },
  { type: 'playerHurt', amount: 5 },
  { type: 'xpPicked', value: 1 },
  { type: 'levelUp', level: 2 },
  { type: 'pulse', x: 0, y: 0, radius: 10 },
  { type: 'bossSpawned' },
  { type: 'bossTelegraph' },
  { type: 'bossDash' },
  { type: 'fallbackHeal', amount: 3 },
  { type: 'radio', text: '...' },
  { type: 'enemyAim', x: 0, y: 0 },
  { type: 'enemyShot', x: 0, y: 0 },
  { type: 'debrisCollected', x: 0, y: 0, remaining: 2 },
  { type: 'extractionOpen', x: 0, y: 0 },
  { type: 'eliteSpawned', x: 0, y: 0 },
  { type: 'eliteSuppressed', x: 0, y: 0 },
  { type: 'shieldBroken', x: 0, y: 0 },
  { type: 'eliteSummon', x: 0, y: 0, count: 3 },
  { type: 'runEnded', outcome: { result: 'victory', reason: 'boss' } },
  // 분대 시뮬레이션 이벤트
  { type: 'soldierHurt', index: 0, amount: 4 },
  { type: 'soldierDowned', index: 0, x: 0, y: 0 },
  { type: 'soldierPickedUp', index: 0, by: 1 },
  { type: 'soldierDropped', index: 0, x: 0, y: 0 },
  { type: 'soldierStabilized', index: 0 },
  { type: 'soldierKilled', index: 0, x: 0, y: 0 },
  { type: 'soldierFired', index: 0, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'rifle' },
  { type: 'explosion', x: 0, y: 0, radius: 40 },
  { type: 'squadHeal', index: 0, x: 0, y: 0, radius: 60 },
  // 전리품 (결정 27, 977f99e)·장전 (결정 28, c9a9d60)
  { type: 'lootPicked', item: 'specimen:drone', amount: 1, x: 0, y: 0, index: 0 },
  { type: 'soldierReload', index: 0, x: 0, y: 0, kind: 'rifle', duration: 1.6 },
  // 능력 발동 (결정 31, 310c45b)
  { type: 'abilityTriggered', index: 0, abilityId: 'sniper_mark', x: 0, y: 0 },
  { type: 'soldierRevived', index: 0, x: 0, y: 0 },
  { type: 'smokeDeployed', x: 0, y: 0, radius: 150, duration: 6 },
  // 수송기 탈출·소형 장비 (결정 33·36, e57a766). soldierLeftBehind 는 soldierKilled 에 맡겨 소리가 없다(아래 테스트)
  { type: 'extractionCalled', x: 0, y: 0, cause: 'timeout' },
  { type: 'dropshipInbound', x: 0, y: 0, cause: 'abort', arriveIn: 12 },
  { type: 'dropshipLanded', x: 0, y: 0 },
  { type: 'soldierBoarded', index: 0, x: 0, y: 0, carried: -1 },
  { type: 'dropshipTakeoff', x: 0, y: 0, boarded: 3, left: 1 },
  { type: 'itemUsed', index: 0, itemId: 'grenade', slot: 0, x: 0, y: 0, tx: 100, ty: 0 },
  { type: 'itemFailed', index: 0, slot: 0, reason: 'cooldown' },
  { type: 'coverShot', gun: 0, x: 0, y: 0 },
];

function squadOf(...s: Partial<SoldierView>[]): SoldierView[] {
  return s.map((p) => ({ x: 0, y: 0, state: 'active', bleed: 40, stabilized: false, tier: 'conventional', ...p }));
}

/** 장전 무전 잡음은 따로 검사한다 (장전음 순서 비교에서 뺀다) */
const noRadio = (x: { id: string }): boolean => x.id !== 'reload_radio';

function view(p: Partial<RunView> = {}): RunView {
  return { events: [], phase: 'playing', time: 0, player: { x: 0, y: 0 }, enemies: [], boss: null, ...p };
}

describe('이벤트 → 소리 매핑', () => {
  it('GameEvent 전 종류를 소리로 바꾼다', () => {
    for (const ev of ALL_EVENTS) {
      expect(HANDLED_EVENTS, ev.type).toContain(ev.type);
      const d = new RunAudioDirector();
      const out = d.update(view({ events: [ev], squad: squadOf({}) }));
      expect(out.sounds.length, ev.type).toBeGreaterThanOrEqual(1);
      for (const s of out.sounds) expect(isSoundId(s.id)).toBe(true);
    }
  });

  it('모르는 이벤트는 무시한다', () => {
    const out = new RunAudioDirector().update(view({ events: [{ type: 'somethingNew' }] }));
    expect(out.sounds).toEqual([]);
  });

  it('뱀서 전환: 조각과 연쇄 폭발은 한꺼번에 쏟아져도 간격을 두고 하나씩 낸다', () => {
    const d = new RunAudioDirector();
    const events: AudioEventLike[] = [];
    for (let i = 0; i < 20; i++) events.push({ type: 'shardPicked', x: i, y: 0 }, { type: 'tacticBlast', x: i, y: 0, radius: 90 });
    const count = { xp_pickup: 0, chain_pop: 0 };
    const notes: (number | undefined)[] = [];
    // 1초 동안 매 틱 20개씩
    for (let t = 0; t < 60; t++) for (const s of d.update(view({ events, time: 10 + t / 60 })).sounds) {
      if (s.id in count) count[s.id as keyof typeof count]++;
      if (s.id === 'xp_pickup') notes.push(s.variant);
    }
    expect(count.xp_pickup).toBeGreaterThan(8);
    expect(count.xp_pickup).toBeLessThanOrEqual(17);
    expect(count.chain_pop).toBeGreaterThan(4);
    expect(count.chain_pop).toBeLessThanOrEqual(9);
    // 이어서 주워도 최고음에 붙지 않고 음계를 오르내린다
    expect(notes.slice(0, 10)).toEqual([0, 1, 2, 3, 4, 3, 2, 1, 0, 1]);
  });

  it('뱀서 전환: 광역 전술은 출처에 맞는 소리를 내고, 모르는 전술은 조용하다', () => {
    const d = new RunAudioDirector();
    let time = 10;
    const ids = (ev: AudioEventLike) => d.update(view({ events: [ev], time: (time += 2) })).sounds.map((s) => s.id);
    expect(ids({ type: 'tacticBlast', x: 0, y: 0, src: 'mine' })).toEqual(['chain_pop']);
    expect(ids({ type: 'tacticBlast', x: 0, y: 0, src: 'shell' })).toEqual(['tactic_shell']);
    expect(ids({ type: 'tacticBeam', x: 0, y: 0 })).toEqual(['tactic_beam']);
    expect(ids({ type: 'tacticBlast', x: 0, y: 0, src: 'fire' })).toEqual(['tactic_flame']);
    expect(ids({ type: 'tacticStrafe', x: 0, y: 0 })).toEqual(['tactic_arc']);
    expect(ids({ type: 'tacticFan', x: 0, y: 0 })).toEqual(['tactic_shell']);
    expect(['barrage', 'seekers', 'gravityWell', 'cryoField', 'pierce'].map((id) => ids({ type: 'tacticLaunch', id, x: 0, y: 0 })[0])).toEqual(['tactic_call', 'tactic_launch', 'tactic_well', 'tactic_smoke', undefined]);
    expect(ids({ type: 'tacticCombo', id: 'prism', x: 0, y: 0 })).toEqual(['tactic_combo']);
  });

  it('맵에서 줍는 물건: 부서지고, 줍고, 내려오고, 열리는 소리가 저마다 다르다', () => {
    const d = new RunAudioDirector();
    let time = 10;
    const ids = (ev: AudioEventLike) => d.update(view({ events: [ev], time: (time += 2) })).sounds.map((s) => s.id);
    const at = { x: 0, y: 0 };
    expect(['propBroken', 'airdropCalled', 'airdropLanded', 'supplyOpened'].map((type) => ids({ type, ...at })[0])).toEqual(['supply_break', 'supply_call', 'supply_land', 'supply_open']);
    expect(['beacon', 'medkit', 'ammo', 'radio'].map((kind) => ids({ type: 'supplyPicked', kind, ...at } as AudioEventLike))).toEqual([['supply_pick', 'supply_rush'], ['supply_pick'], ['supply_pick'], ['supply_pick', 'supply_strike']]);
  });

  it('뱀서 전환: 전술을 고르는 레벨은 전용 소리 하나만, 고를 때마다 card_select 한 번', () => {
    const d = new RunAudioDirector();
    const up = { type: 'squadLevelUp', x: 0, y: 0 };
    const offered = { type: 'tacticOffered' };
    const picked = { type: 'tacticPicked' };
    const ids = (phase: string, events: AudioEventLike[], time: number) => d.update(view({ phase, events, time })).sounds.map((s) => s.id);
    expect(ids('playing', [up], 1)).toEqual(['level_up']);
    expect(ids('levelup', [up, offered], 2)).toEqual(['level_up_tactic']);
    expect(ids('levelup', [picked, offered], 3)).toEqual(['card_select']); // 이어서 한 번 더 고른다
    expect(ids('playing', [picked], 4)).toEqual(['card_select']);
    expect(ids('playing', [], 5)).toEqual([]);
  });

  it('무기 종류와 단계에 따라 사격음이 갈린다', () => {
    expect(fireSound('rifle', 'conventional')?.id).toBe('fire_rifle_conventional');
    expect(fireSound('shotgun', 'laser')?.id).toBe('fire_shotgun_laser');
    expect(fireSound('sniperRifle', 'pulse')?.id).toBe('fire_sniper_pulse');
    expect(fireSound('mg', 'pulse')).toEqual({ id: 'fire_mg_pulse', loop: false });
    expect(fireSound('rocket', 'laser')?.id).toBe('rocket_launch');
    expect(fireSound('rifle', undefined)?.id).toBe('fire_rifle_conventional');
    expect(fireSound('unknown', 'laser')).toBeNull();
  });

  it('사격 단계는 쏜 대원의 장비에서 읽고, 기관총은 한 발씩(반복음 없음)', () => {
    const d = new RunAudioDirector();
    const squad = squadOf({ tier: 'laser' }, { tier: 'pulse' });
    const out = d.update(
      view({
        squad,
        events: [
          { type: 'soldierFired', index: 0, kind: 'rifle', x: 0, y: 0 },
          { type: 'soldierFired', index: 1, kind: 'mg', x: 0, y: 0 },
        ],
      }),
    );
    expect(out.sounds[0].id).toBe('fire_rifle_laser');
    expect(out.sounds[1]).toMatchObject({ id: 'fire_mg_pulse' });
    expect(out.sounds[1].sustain).toBeUndefined();
  });

  it('기관총 예열이 오를수록 한 발이 살짝 높아지고, 예광탄 발은 조금 크다 (결정 44)', () => {
    const shot = (spin: number, tracer?: boolean) =>
      new RunAudioDirector().update(view({ squad: squadOf({ spin }), events: [{ type: 'soldierFired', index: 0, kind: 'mg', x: 0, y: 0, tracer }] })).sounds[0];
    expect(shot(1).rate!).toBeGreaterThan(shot(0).rate!);
    expect(shot(0.5, true).gain!).toBeGreaterThan(shot(0.5).gain!);
  });

  it('저격총 치명타는 전용 소리 (결정 44, 12.9)', () => {
    const out = new RunAudioDirector().update(view({ events: [{ type: 'critHit', index: 0, x: 0, y: 0 }] })).sounds;
    expect(out.map((x) => x.id)).toEqual(['crit_hit']);
    expect(SOUNDS.crit_hit.policy.priority).toBeGreaterThanOrEqual(2);
  });

  it('처치·종료 결과에 맞는 소리를 고른다', () => {
    const d = new RunAudioDirector();
    const ids = (events: AudioEventLike[]) => d.update(view({ events })).sounds.map((s) => s.id);
    expect(ids([{ type: 'enemyKilled', kind: 'boss' }])).toEqual(['boss_death']);
    expect(ids([{ type: 'enemyKilled', kind: 'brute' }])).toEqual(['enemy_death_big']);
    expect(ids([{ type: 'runEnded', outcome: { result: 'victory', reason: 'extracted' } }])).toEqual(['extraction_complete']);
    expect(ids([{ type: 'runEnded', outcome: { result: 'defeat', reason: 'death' } }])).toEqual(['defeat']);
  });

  it('소리 위치는 듣는 위치 기준으로 좌우가 갈리고 멀수록 작아진다', () => {
    const out = new RunAudioDirector().update(
      view({
        events: [
          { type: 'enemyHit', x: 600, y: 0 },
          { type: 'enemyHit', x: -600, y: 0 },
          { type: 'enemyHit', x: 3000, y: 0 },
        ],
      }),
    );
    expect(out.sounds[0].pan).toBeGreaterThan(0.5);
    expect(out.sounds[1].pan).toBeLessThan(-0.5);
    expect(out.sounds[2].gain).toBeCloseTo(0.35);
  });

  it('연속 시료 수집은 음계를 올린다', () => {
    const d = new RunAudioDirector();
    const v = (time: number) => d.update(view({ time, events: [{ type: 'xpPicked' }] })).sounds[0].variant;
    expect(v(1)).toBe(0);
    expect(v(1.1)).toBe(1);
    expect(v(1.2)).toBe(2);
    expect(v(3)).toBe(0);
  });

  it('레벨업 선택을 마치면 카드 선택음을 낸다', () => {
    const d = new RunAudioDirector();
    d.update(view({ phase: 'playing' }));
    expect(d.update(view({ phase: 'levelup' })).sounds).toEqual([]);
    expect(d.update(view({ phase: 'playing' })).sounds.map((s) => s.id)).toEqual(['card_select']);
  });

  it('음악: 평소 전투, 보스가 살아 있으면 보스 변주, 종료 시 멈춤', () => {
    const d = new RunAudioDirector();
    expect(d.update(view()).music).toBe('combat');
    expect(d.update(view({ boss: { alive: true } })).music).toBe('boss');
    expect(d.update(view({ boss: { alive: false } })).music).toBe('combat');
    expect(d.update(view({ phase: 'ended' })).music).toBeNull();
    const calm = d.update(view({ time: 0, enemies: { length: 0 } })).intensity;
    const busy = d.update(view({ time: 300, enemies: { length: 250 } })).intensity;
    expect(busy).toBeGreaterThan(calm);
    expect(busy).toBeLessThanOrEqual(1);
  });

  it('화면 상태별 음악', () => {
    // 결정 72: 타이틀·엔딩은 주제곡, 지휘소·작전 선택·브리핑은 지휘소 곡
    expect(sceneMusic('title')).toBe('title');
    expect(sceneMusic('ending')).toBe('title');
    expect(sceneMusic('select')).toBe('command');
    expect(sceneMusic('command')).toBe('command');
    expect(sceneMusic('briefing')).toBe('command');
    expect(sceneMusic('base')).toBe('base');
    expect(sceneMusic('debrief')).toBe('base');
    expect(sceneMusic('run')).toBe('run');
    expect(sceneMusic('paused')).toBe('run');
    expect(sceneMusic('air')).toBe('run');
    expect(sceneMusic('airPaused')).toBe('run');
    expect(sceneMusic('result')).toBeNull();
    expect(sceneMusic('airResult')).toBeNull();
  });
});

describe('전리품 줍기 (결정 27)', () => {
  it('재료 종류별로 소리가 갈린다', () => {
    expect(lootSound('sample')).toBe('loot_sample');
    expect(lootSound('alloy')).toBe('loot_alloy');
    expect(lootSound('fragment')).toBe('loot_fragment');
    expect(lootSound('core')).toBe('loot_core');
    expect(lootSound('rare')).toBe('loot_rare');
    expect(lootSound('specimen:sectoid')).toBe('loot_specimen');
    expect(lootSound('weapon:drone')).toBe('loot_heavy');
    expect(lootSound('craft:power')).toBe('loot_core');
    expect(lootSound(undefined)).toBe('loot_alloy');
  });

  it('연속으로 주우면 종류가 섞여도 음높이가 오르고, 끊기면 처음으로', () => {
    const d = new RunAudioDirector();
    const pick = (time: number, item: string) => d.update(view({ time, events: [{ type: 'lootPicked', item, x: 0, y: 0 }] })).sounds[0];
    const a = pick(1, 'alloy');
    const b = pick(1.3, 'fragment');
    const c = pick(1.6, 'alloy');
    expect(a.rate).toBe(1);
    expect(b.id).toBe('loot_fragment');
    expect(b.rate).toBeGreaterThan(a.rate ?? 0);
    expect(c.rate).toBeGreaterThan(b.rate ?? 0);
    expect(pick(5, 'alloy').rate).toBe(1);
    expect(comboRate(99)).toBe(comboRate(7));
  });

  it('후보 이벤트 이름과 재료 필드를 모두 받는다', () => {
    const d = new RunAudioDirector();
    for (const ev of [
      { type: 'materialPicked', material: 'rare' },
      { type: 'itemPicked', kind: 'sample' },
    ]) {
      expect(d.update(view({ events: [ev] })).sounds[0].id).toMatch(/^loot_(rare|sample)$/);
    }
  });
});

describe('장전 (결정 28, 제안 단계)', () => {
  it('무기·단계별 장전음', () => {
    expect(reloadSound('rifle', 'conventional', false)).toBe('reload_mag');
    expect(reloadSound('sniperRifle', 'conventional', false)).toBe('reload_sniper');
    expect(reloadSound('mg', 'conventional', false)).toBe('reload_belt');
    expect(reloadSound('shotgun', 'conventional', false)).toBeNull();
    expect(reloadSound('shotgun', 'conventional', true)).toBe('reload_shell');
    expect(reloadSound('mg', 'pulse', false)).toBe('reload_cell');
    expect(reloadSound('shotgun', 'laser', true)).toBe('reload_cell_shell');
  });

  it('reloadStart: 탄창이 비었으면 빈 격발 → 장전음, 전술 장전은 장전음만. 시간에 맞춰 재생 배율', () => {
    const d = new RunAudioDirector();
    const out = d.update(
      view({
        squad: squadOf({ tier: 'conventional', id: 'a' }, { tier: 'laser', id: 'b' }),
        events: [
          { type: 'reloadStart', soldierId: 'a', weapon: 'rifle', duration: 1.2 },
          { type: 'reloadStart', soldierId: 'b', weapon: 'mg', tactical: true },
        ],
      }),
    );
    const snd = out.sounds.filter(noRadio);
    expect(snd.map((s) => s.id)).toEqual(['dry_fire', 'reload_mag', 'reload_cell']);
    expect(snd[1].rate).toBeCloseTo(1.6 / 1.2);
    expect(snd[1].key).toBe('reload:0');
    expect(snd[2].rate).toBeUndefined();
  });

  it('무기별 장전음: 저격총 노리쇠, 기관총 탄띠, 에너지 빈 격발', () => {
    const d = new RunAudioDirector();
    const ids = (weapon: string, tier: string) =>
      d.update(view({ squad: squadOf({ tier }), events: [{ type: 'reloadStart', index: 0, weapon }] })).sounds.filter(noRadio).map((s) => s.id);
    expect(ids('sniperRifle', 'conventional')).toEqual(['dry_fire', 'reload_sniper']);
    expect(ids('mg', 'conventional')).toEqual(['dry_fire', 'reload_belt']);
    expect(ids('rifle', 'pulse')).toEqual(['dry_fire_cell', 'reload_cell']);
  });

  it('산탄총은 끝날 때까지 한 발씩 짧은 소리, 끝에 펌프', () => {
    const d = new RunAudioDirector();
    const squad = squadOf({ tier: 'conventional' });
    const ids: string[] = [];
    for (let f = 0; f <= 150; f++) {
      const time = f / 60;
      const events: AudioEventLike[] = [];
      if (f === 0) events.push({ type: 'reloadStart', index: 0, weapon: 'shotgun', tactical: true });
      if (f === 150) events.push({ type: 'reloadEnd', index: 0, weapon: 'shotgun' });
      ids.push(...d.update(view({ time, squad, events })).sounds.filter(noRadio).map((s) => s.id));
    }
    // 0.2초 뒤 첫 발, 0.4초 간격 → 2.5초 동안 6발, 그리고 펌프
    expect(ids.filter((id) => id === 'reload_shell')).toHaveLength(6);
    expect(ids[ids.length - 1]).toBe('reload_pump');
    expect(d.reloadingCount).toBe(0);
  });

  it('장전 중 쓰러지거나 중단되면 장전음을 끊는다', () => {
    const d = new RunAudioDirector();
    d.update(view({ squad: squadOf({}), events: [{ type: 'reloadStart', index: 0, weapon: 'mg' }] }));
    expect(d.update(view({ time: 0.5, squad: squadOf({ state: 'downed' }) })).stops).toEqual(['reload:0']);
    d.update(view({ squad: squadOf({}), events: [{ type: 'reloadStart', index: 0, weapon: 'rifle' }] }));
    expect(d.update(view({ squad: squadOf({}), events: [{ type: 'reloadEnd', index: 0, interrupted: true }] })).stops).toEqual(['reload:0']);
  });
});

describe('출혈 경고 박동', () => {
  /** 쓰러진 대원 한 명의 출혈 시간을 60fps 로 흘리며 박동 소리를 모은다 */
  function simulate(seconds: number, opts: Partial<SoldierView> = {}, start = 40) {
    const d = new RunAudioDirector();
    const ticks: { id: string; bleed: number }[] = [];
    for (let f = 0; f <= seconds * 60; f++) {
      const bleed = Math.max(0, start - f / 60);
      const out = d.update(view({ squad: squadOf({ state: 'downed', bleed, ...opts }) }));
      for (const s of out.sounds) ticks.push({ id: s.id, bleed });
    }
    return ticks;
  }

  it('쓰러진 동안 일정 간격으로 박동하고, 남은 시간이 짧으면 위급 박동으로 빨라진다', () => {
    const ticks = simulate(40);
    const normal = ticks.filter((t) => t.id === 'bleed_tick');
    const urgent = ticks.filter((t) => t.id === 'bleed_tick_urgent');
    // 쓰러진 순간에는 박동하지 않는다 (쓰러짐 소리와 겹치지 않게)
    expect(ticks[0].bleed).toBeLessThan(40);
    expect(normal.length).toBeGreaterThanOrEqual(18);
    expect(normal.length).toBeLessThanOrEqual(21);
    expect(urgent.length).toBeGreaterThanOrEqual(14);
    for (const t of urgent) expect(t.bleed).toBeLessThanOrEqual(BLEED_URGENT);
    for (const t of normal) expect(t.bleed).toBeGreaterThan(BLEED_URGENT - 1.6);
  });

  it('업혀 있거나 안정화되면 박동하지 않는다', () => {
    expect(simulate(10, { state: 'carried' })).toEqual([]);
    expect(simulate(10, { stabilized: true })).toEqual([]);
  });

  it('여러 명이 쓰러져도 한 프레임에 하나만, 가장 위급한 대원 위치에서 낸다', () => {
    const d = new RunAudioDirector();
    const squad = (b: number) => squadOf({ state: 'downed', bleed: 30 - b, x: -500 }, { state: 'downed', bleed: 8 - b, x: 500 });
    d.update(view({ squad: squad(0) }));
    const out = d.update(view({ squad: squad(1) }));
    expect(out.sounds).toHaveLength(1);
    expect(out.sounds[0].id).toBe('bleed_tick_urgent');
    expect(out.sounds[0].pan).toBeGreaterThan(0);
  });
});

// ─── 엔진 (가짜 컨텍스트) ───

describe('오디오 엔진', () => {
  it('모든 소리 정의가 굽기 가능한 형태다', () => {
    for (const [id, def] of Object.entries(SOUNDS)) {
      expect(def.dur, id).toBeGreaterThan(0);
      expect(def.gain, id).toBeGreaterThan(0);
      expect(def.policy.maxVoices, id).toBeGreaterThanOrEqual(1);
    }
  });

  it('잠금 해제 전에는 소리를 내지 않는다', () => {
    const e = new AudioEngine({
      createContext: () => new FakeContext() as unknown as AudioContext,
      renderer: () => async (def) => ({ duration: def.dur }) as AudioBuffer,
      store: null,
      limiter: { frameBudget: 4, totalVoices: 12 },
      music: false,
    });
    expect(e.play('hit')).toBe(false);
  });

  it('프레임 예산과 소리별 상한을 지킨다', async () => {
    const { engine, ctx } = await makeEngine();
    engine.beginFrame();
    let n = 0;
    for (let i = 0; i < 50; i++) if (engine.play('hit')) n++;
    expect(n).toBe(1); // 최소 간격 안의 같은 소리
    ctx.currentTime = 0.1;
    engine.beginFrame();
    const ids = ['hit', 'enemy_death', 'fire_rifle_conventional', 'xp_pickup', 'enemy_shot', 'soldier_hurt'] as const;
    n = 0;
    for (const id of ids) if (engine.play(id)) n++;
    expect(n).toBe(4); // frameBudget
    // 필수 소리는 예산을 넘어도 난다
    expect(engine.play('soldier_downed')).toBe(true);
  });

  it('음소거·일시정지 규칙', async () => {
    const store = new MemoryStore();
    const { engine, ctx } = await makeEngine(store);
    engine.setMuted('sfx', true);
    expect(engine.play('explosion')).toBe(false);
    expect(engine.play('ui_click')).toBe(true);
    engine.setMuted('sfx', false);
    engine.setPaused(true);
    ctx.currentTime = 1;
    expect(engine.play('explosion')).toBe(false);
    expect(engine.play('ui_tab')).toBe(true); // 일시정지 화면의 버튼 소리는 난다
    engine.setPaused(false);
    expect(engine.play('explosion')).toBe(true);
    expect(engine.toggleMute()).toBe(true);
    ctx.currentTime = 2;
    expect(engine.play('ui_click')).toBe(false);
    // 설정이 저장되었다
    expect(loadSettings(store).muted.master).toBe(true);
  });

  it('반복음(sustain)은 갱신되는 동안 하나만 돌고, 끊기면 꼬리를 남기고 멈춘다', async () => {
    const { engine, ctx } = await makeEngine();
    for (let f = 0; f < 30; f++) {
      ctx.currentTime = f / 60;
      engine.beginFrame();
      engine.sustain('mg:0', 'fire_mg_conventional');
    }
    expect(engine.loopCount).toBe(1);
    const loops = ctx.sources.filter((s) => s.loop);
    expect(loops).toHaveLength(1);
    ctx.currentTime = 1;
    engine.beginFrame();
    expect(engine.loopCount).toBe(0);
    expect(loops[0].stopped).toBe(1);
  });
});

// ─── 요격 공중전 ───

const AIR_EVENTS: AirEvent[] = [
  { type: 'weaponFired', weapon: 'air-cannon', x: 0, y: 0, angle: 0 },
  { type: 'escortHit', x: 0, y: 0, amount: 1 },
  { type: 'escortKilled', kind: 'rusher', x: 0, y: 0 },
  { type: 'craftHit', x: 0, y: 0, amount: 1 },
  { type: 'hullWarning' },
  { type: 'stageChanged', stage: 'escalate' },
  { type: 'swarmIncoming' },
  { type: 'bossSpawned', x: 0, y: 0 },
  { type: 'bossTelegraph', pattern: 'ring', x: 0, y: 0, angle: 0 },
  { type: 'bossFire', pattern: 'ring', x: 0, y: 0 },
  { type: 'bossHit', x: 0, y: 0, amount: 1 },
  { type: 'bossShieldBlocked', x: 0, y: 0 },
  { type: 'bossShieldDown' },
  { type: 'bossPhase', phase: 1 },
  { type: 'bossEscaping' },
  { type: 'bossDestroyed', x: 0, y: 0, fall: 'crash' },
  { type: 'bossDestroyed', x: 0, y: 0, fall: 'breakup' },
  { type: 'bossCrashed', x: 0, y: 0, radius: 300 },
  { type: 'bossBrokeUp', x: 0, y: 0, radius: 300 },
  { type: 'missileHold', on: true },
  { type: 'crashSkipped' },
  { type: 'explosion', x: 0, y: 0, radius: 10, source: 'shell' },
  { type: 'mineArmed', x: 0, y: 0 },
  { type: 'moduleUsed', module: 'chaff' },
  { type: 'craftLost', x: 0, y: 0 },
  { type: 'missileLocked', weapon: 'air-missile-heavy', x: 0, y: 0 },
  { type: 'missileFired', weapon: 'air-missile-multi', x: 0, y: 0, count: 8 },
  { type: 'missileHit', weapon: 'air-missile', x: 0, y: 0 },
  { type: 'partDestroyed', part: 'turret', x: 0, y: 0 },
  { type: 'enemyMissileWarn', x: 0, y: 0 },
  { type: 'enemyMissileFired', x: 0, y: 0 },
  { type: 'enemyMissileDown', x: 0, y: 0 },
  { type: 'flare', x: 0, y: 0 },
  { type: 'wingOrder', order: 'focus' },
  { type: 'leadChanged', name: '까마귀 2', slot: 1, x: 0, y: 0 },
  { type: 'runEnded', outcome: 'shotDown' },
];

function airView(p: Partial<AirView> = {}): AirView {
  return { events: [], phase: 'playing', time: 0, craft: [{ x: 0, y: 0 }], escorts: [], boss: null, ...p };
}

describe('요격 공중전 소리', () => {
  it('AirEvent 전 종류를 소리로 바꾼다', () => {
    for (const ev of AIR_EVENTS) {
      expect(AIR_HANDLED_EVENTS, ev.type).toContain(ev.type);
      const out = new AirAudioDirector().update(airView({ events: [ev] }));
      // 모선 격추는 격추음 + 추락음 2개, 추락 건너뛰기는 소리 없이 추락음만 끊는다 (결정 48)
      expect(out.sounds.length + (out.stops?.length ?? 0), ev.type).toBeGreaterThan(0);
      expect(out.sounds.length, ev.type).toBeLessThanOrEqual(2);
      for (const s of out.sounds) expect(isSoundId(s.id), ev.type).toBe(true);
    }
  });

  it('동료 기체의 경고·피격·회피는 편대장 경고음을 내지 않는다 (결정 56)', () => {
    const d = new AirAudioDirector();
    for (const type of ['hullWarning', 'enemyMissileWarn', 'craftHit', 'roll']) {
      expect(d.update(airView({ events: [{ type, x: 0, y: 0, wing: true }] })).sounds, type).toEqual([]);
      expect(d.update(airView({ events: [{ type, x: 0, y: 0 }] })).sounds.length, type).toBe(1);
    }
  });

  it('무장 부품별 발사음, 결과별 종료음', () => {
    const d = new AirAudioDirector();
    const id = (ev: AudioEventLike) => d.update(airView({ events: [ev] })).sounds[0].id;
    expect(id({ type: 'weaponFired', weapon: 'air-missile' })).toBe('air_missile');
    expect(id({ type: 'weaponFired', weapon: 'air-laser' })).toBe('fire_rifle_laser');
    expect(id({ type: 'weaponFired', weapon: 'unknown-part' })).toBe('air_cannon');
    expect(id({ type: 'runEnded', outcome: 'shotDown' })).toBe('victory');
    expect(id({ type: 'runEnded', outcome: 'lost' })).toBe('defeat');
  });

  it('보스가 있으면 보스 곡, 끝나면 음악 없음 (런 안 레벨업은 결정 47로 없어졌다)', () => {
    const d = new AirAudioDirector();
    expect(d.update(airView({ boss: {} })).music).toBe('boss');
    expect(d.update(airView({ phase: 'ended' })).music).toBeNull();
  });
});

describe('공중전 빈도·원인별 소리', () => {
  it('나선 탄막(2초에 20발)은 발사음을 줄인다', () => {
    const d = new AirAudioDirector();
    let n = 0;
    for (let i = 0; i < 20; i++) n += d.update(airView({ time: i * 0.1, events: [{ type: 'bossFire', x: 0, y: 0 }] })).sounds.length;
    expect(n).toBe(10);
  });

  it('폭발 원인: 펄스 착탄은 작게, 보스 격추 폭발은 격추음에 맡긴다', () => {
    const d = new AirAudioDirector();
    const ids = (source: string) => d.update(airView({ events: [{ type: 'explosion', source, x: 0, y: 0 }] })).sounds.map((s) => s.id);
    expect(ids('shell')).toEqual(['air_kill']);
    expect(ids('mine')).toEqual(['explosion']);
    expect(ids('craft')).toEqual(['explosion']);
    expect(ids('boss')).toEqual([]);
  });

  it('방패정 격추는 크고 낮게, 추격 단계가 오를수록 음악 강도가 오른다', () => {
    const d = new AirAudioDirector();
    const s = d.update(airView({ events: [{ type: 'escortKilled', kind: 'shield', x: 0, y: 0 }] })).sounds[0];
    expect(s.rate).toBeLessThan(1);
    expect(s.gain).toBeGreaterThan(1);
    const approach = d.update(airView({ stage: 'approach' })).intensity;
    const breach = d.update(airView({ stage: 'breach' })).intensity;
    expect(breach).toBeGreaterThan(approach);
  });
});

describe('공중전 모선 구조 (결정 41, 0d8d988)', () => {
  it('출격구·발진·포탑·방패정 소리, 발진은 종류별 높낮이', () => {
    const ids = (ev: AudioEventLike) => new AirAudioDirector().update(airView({ events: [ev], stage: 'engage', boss: {} })).sounds;
    expect(ids({ type: 'hangarOpen', x: 0, y: 0 }).map((x) => x.id)).toEqual(['hangar_open']);
    expect(ids({ type: 'turretFire', x: 0, y: 0 }).map((x) => x.id)).toEqual(['turret_fire']);
    expect(ids({ type: 'shieldDeployed' }).map((x) => x.id)).toEqual(['shield_deploy']);
    const launch = (kind: string) => ids({ type: 'hangarLaunch', x: 0, y: 0, kind })[0];
    expect(launch('rusher').id).toBe('hangar_launch');
    expect(launch('swarm').rate!).toBeGreaterThan(launch('gunship').rate!);
    for (const t of ['hangarOpen', 'hangarLaunch', 'turretFire', 'shieldDeployed']) expect(AIR_HANDLED_EVENTS).toContain(t);
  });

  it('포탑 연사(4문 × 0.12초)는 동시 2개까지만', async () => {
    const { engine, ctx } = await makeEngine();
    let started = 0;
    for (let i = 0; i < 4; i++) {
      ctx.currentTime = i * 0.12;
      engine.beginFrame();
      if (engine.play('turret_fire')) started++;
    }
    expect(SOUNDS.turret_fire.policy.maxVoices).toBe(2);
    // 0.3초 소리가 둘 울리는 동안 세 번째 발은 묶인다
    expect(started).toBeLessThan(4);
    expect(started).toBeGreaterThanOrEqual(2);
  });

  it('회피 기동은 휙, 부스트는 점화음 + 누르는 동안 연소 반복음 (결정 42)', () => {
    const d = new AirAudioDirector();
    expect(d.update(airView({ events: [{ type: 'roll', x: 0, y: 0 }] })).sounds.map((x) => x.id)).toEqual(['air_roll']);
    const on = d.update(airView({ events: [{ type: 'boost', on: true }], craft: [{ x: 0, y: 0, boosting: true }] })).sounds;
    expect(on.map((x) => x.id)).toEqual(['boost_ignite', 'boost_burn']);
    expect(on[1].sustain).toBe('air:boost');
    const off = d.update(airView({ events: [{ type: 'boost', on: false }], craft: [{ x: 0, y: 0, boosting: false }] })).sounds;
    expect(off).toEqual([]);
    expect(d.update(airView({ craft: [{ x: 0, y: 0, boosting: true, alive: false }] })).sounds).toEqual([]);
    for (const t of ['roll', 'boost']) expect(AIR_HANDLED_EVENTS).toContain(t);
  });

  it('부스트 연소음은 갱신이 끊기면 꼬리(boost_off)를 남기고 멈춘다', async () => {
    const { engine, ctx } = await makeEngine();
    ctx.currentTime = 0;
    engine.beginFrame();
    expect(engine.sustain('air:boost', 'boost_burn')).toBe(true);
    const before = ctx.sources.length;
    ctx.currentTime = 1;
    engine.beginFrame();
    expect(engine.loopCount).toBe(0);
    expect(ctx.sources.length).toBe(before + 1);
    expect(SOUNDS.boost_burn.tail).toBe('boost_off');
  });

  it('모선이 처음부터 있어도 교전·격화는 공중전 곡(단계로 강도), 최후 단계만 보스 곡', () => {
    const d = new AirAudioDirector();
    const engage = d.update(airView({ stage: 'engage', boss: {} }));
    const escalate = d.update(airView({ stage: 'escalate', boss: {} }));
    const final = d.update(airView({ stage: 'final', boss: {} }));
    expect(engage.music).toBe('air');
    expect(escalate.music).toBe('air');
    expect(escalate.intensity).toBeGreaterThan(engage.intensity);
    expect(final.music).toBe('boss');
    // 예전 구조(추격 단계)에서는 보스가 나오면 보스 곡
    expect(d.update(airView({ stage: 'intercept', boss: {} })).music).toBe('boss');
  });
});

describe('화면 모드 덮어쓰기 (공중전)', () => {
  it('공중전 화면이 덮는 동안 app.ts 의 매 프레임 setMode 가 곡을 바꾸지 않는다', () => {
    const a = new GameAudio({ createContext: () => new FakeContext() as unknown as AudioContext, store: null, music: false });
    a.setMode('title');
    expect(a.engine.musicTrack).toBe('title');
    a.setOverride('air');
    a.onAir(airView({ boss: {} }));
    a.setMode('title'); // app.ts 프레임
    a.onAir(airView({ boss: {} }));
    expect(a.engine.musicTrack).toBe('boss');
    a.setOverride('airPaused');
    expect(a.engine.isPaused).toBe(true);
    a.setOverride('airResult');
    expect(a.engine.isPaused).toBe(false);
    expect(a.engine.musicTrack).toBeNull();
    a.setOverride(null);
    expect(a.engine.musicTrack).toBe('title');
  });
});

describe('디브리핑 소리', () => {
  async function makeAudio() {
    const ctx = new FakeContext();
    const a = new GameAudio({
      createContext: () => ctx as unknown as AudioContext,
      renderer: () => async (def) => ({ duration: def.dur }) as AudioBuffer,
      store: null,
      music: false,
    });
    a.engine.unlock();
    await a.engine.whenReady();
    const played: string[] = [];
    const play = a.engine.play.bind(a.engine);
    a.engine.play = (id, o) => {
      played.push(id);
      return play(id, o);
    };
    return { a, played };
  }

  it('전사자가 있으면 추모 종, 진급만 있으면 진급음, 둘 다 없으면 보고 수신음', async () => {
    const { a, played } = await makeAudio();
    a.debrief({ kia: 0, promoted: 2 });
    a.debrief({ kia: 0, promoted: 0 });
    a.debrief({ kia: 1, promoted: 0 });
    expect(played).toEqual(['promotion', 'alarm_report', 'memorial']);
  });
});

describe('장전: 대원 상태(ammo·reloading)로 따라가기 (시뮬레이션 18cf998)', () => {
  it('soldierReload 시작 때 탄이 0발이면 빈 격발, 남아 있으면 전술 장전. 장전 시간은 reloadTime', () => {
    const d = new RunAudioDirector();
    const empty = d.update(
      view({ squad: squadOf({ ammo: 0, magazine: 30, reloading: true, reloadTime: 2 }), events: [{ type: 'soldierReload', index: 0, kind: 'rifle' }] }),
    ).sounds.filter(noRadio);
    expect(empty.map((x) => x.id)).toEqual(['dry_fire', 'reload_mag']);
    expect(empty[1].rate).toBeCloseTo(1.6 / 2);
    const d2 = new RunAudioDirector();
    const tactical = d2.update(
      view({ squad: squadOf({ ammo: 12, magazine: 30, reloading: true, reloadTime: 1.6 }), events: [{ type: 'soldierReload', index: 0, kind: 'rifle' }] }),
    ).sounds.filter(noRadio);
    expect(tactical.map((x) => x.id)).toEqual(['reload_mag']);
  });

  it('산탄총은 탄이 한 발 늘 때마다 소리, 다 채우면 펌프, 중간에 쏘기 시작하면 펌프 없음', () => {
    const run = (fills: number[], end: { ammo: number }) => {
      const d = new RunAudioDirector();
      const ids: string[] = [];
      const sg = (ammo: number, reloading: boolean) => squadOf({ ammo, magazine: 6, reloading, reloadTime: 0.4 });
      ids.push(...d.update(view({ squad: sg(0, true), events: [{ type: 'soldierReload', index: 0, kind: 'shotgun' }] })).sounds.filter(noRadio).map((x) => x.id));
      for (const a of fills) ids.push(...d.update(view({ squad: sg(a, true) })).sounds.filter(noRadio).map((x) => x.id));
      ids.push(...d.update(view({ squad: sg(end.ammo, false) })).sounds.filter(noRadio).map((x) => x.id));
      return ids;
    };
    expect(run([1, 1, 2, 3, 4, 5], { ammo: 6 })).toEqual(['dry_fire', ...Array(6).fill('reload_shell'), 'reload_pump']);
    expect(run([1, 2], { ammo: 2 })).toEqual(['dry_fire', 'reload_shell', 'reload_shell']);
  });

  it('장전 중 업기 시작하면 장전음을 끊는다', () => {
    const d = new RunAudioDirector();
    d.update(view({ squad: squadOf({ ammo: 0, magazine: 100, reloading: true, reloadTime: 3.5 }), events: [{ type: 'soldierReload', index: 0, kind: 'mg' }] }));
    const out = d.update(view({ squad: squadOf({ ammo: 0, magazine: 100, reloading: true, carrying: 1 }) }));
    expect(out.stops).toEqual(['reload:0']);
    expect(d.reloadingCount).toBe(0);
  });

  it('실제 분대 시뮬레이션의 장전·전리품 이벤트가 소리로 이어진다', () => {
    const state = createRunState(7);
    const d = new RunAudioDirector();
    const ids = new Set<string>();
    for (const m of state.squad) m.hp = m.maxHp = 1e9;
    for (let i = 0; i < 60 * 60 && state.phase !== 'ended'; i++) {
      if (state.phase === 'levelup') chooseUpgrade(state, 0);
      // 떨어진 전리품 쪽으로 분대를 움직여 줍게 한다
      const drop = state.loot.drops[0];
      if (drop) setMoveInput(state, Math.sign(drop.x - state.player.x), Math.sign(drop.y - state.player.y));
      step(state);
      for (const x of d.update(state).sounds) ids.add(x.id);
      state.events.length = 0;
    }
    expect([...ids].some((id) => id.startsWith('reload_'))).toBe(true);
    // 처치 전리품 줍기음도 난다 (결정 27)
    expect([...ids].some((id) => id.startsWith('loot_'))).toBe(true);
  });
});

describe('능력 발동 (결정 31)', () => {
  const ab = (abilityId: string, extra: Partial<AudioEventLike> = {}): AudioEventLike => ({ type: 'abilityTriggered', index: 0, abilityId, x: 0, y: 0, ...extra });

  it('능력별 소리는 실제 소리이고, 모르는 능력은 일반 알림음', () => {
    for (const [id, snd] of Object.entries(ABILITY_SOUND)) if (snd) expect(isSoundId(snd), id).toBe(true);
    expect(abilitySound('someday_new_ability')).toBe('ability_generic');
    expect(abilitySound(undefined)).toBe('ability_generic');
  });

  it('회복·연막·재기는 같은 프레임의 squadHeal·smokeDeployed·soldierRevived 소리 하나만 난다', () => {
    const cases: [AudioEventLike[], string][] = [
      [[{ type: 'squadHeal', index: 0, x: 0, y: 0 }, ab('support_medic_kit')], 'squad_heal'],
      [[ab('support_long_smoke'), { type: 'smokeDeployed', x: 0, y: 0 }], 'smoke_pop'],
      [[ab('support_dense_smoke'), { type: 'smokeDeployed', x: 0, y: 0 }], 'smoke_pop'],
      [[ab('support_rally'), { type: 'soldierRevived', index: 1, x: 0, y: 0 }], 'revive'],
    ];
    for (const [events, id] of cases) {
      const out = new RunAudioDirector().update(view({ events, squad: squadOf({}, {}) }));
      expect(out.sounds.map((x) => x.id)).toEqual([id]);
    }
  });

  it('로켓 발사기는 soldierFired(rocket) 발사음 하나만, 일제 포격·버티기·보호 장막은 큰 소리', () => {
    const ids = (abilityId: string) => new RunAudioDirector().update(view({ events: [ab(abilityId)] })).sounds.map((x) => x.id);
    const rocket: AudioEventLike = { type: 'soldierFired', index: 0, x: 0, y: 0, kind: 'rocket' };
    const both = new RunAudioDirector().update(view({ events: [rocket, ab('heavy_rocket_launcher')], squad: squadOf({}) }));
    expect(both.sounds.map((x) => x.id)).toEqual(['rocket_launch']);
    expect(ids('heavy_barrage')).toEqual(['ability_barrage']);
    expect(ids('assault_hold_on')).toEqual(['ability_hold']);
    expect(ids('support_shelter')).toEqual(['ability_shelter']);
    for (const id of ['ability_hold', 'ability_shelter', 'revive'] as const) expect(SOUNDS[id].policy.priority).toBe(3);
  });

  it('연쇄 저격은 이어질수록 음이 오르고, 선봉 가득 참은 돌입보다 높다', () => {
    const d = new RunAudioDirector();
    const rate = (time: number) => d.update(view({ time, events: [ab('sniper_chain_shot')] })).sounds[0].rate ?? 1;
    const r = [rate(0), rate(0.2), rate(0.4), rate(3)];
    expect(r[1]).toBeGreaterThan(r[0]);
    expect(r[2]).toBeGreaterThan(r[1]);
    expect(r[3]).toBe(r[0]);
    const surge = (id: string) => new RunAudioDirector().update(view({ events: [ab(id)] })).sounds[0];
    expect(surge('assault_close_quarters').id).toBe(surge('assault_spearhead').id);
    expect(surge('assault_spearhead').rate ?? 1).toBeGreaterThan(surge('assault_close_quarters').rate ?? 1);
  });

  it('실제 계급 7 병과 분대 90초: 발동한 능력마다 매핑대로 소리를 낸다', () => {
    const squad = [
      soldier({ id: 'a', classId: 'assault', rank: 7, abilities: ['assault_close_quarters', 'assault_hold_on', 'assault_spearhead'] }),
      soldier({ id: 'h', classId: 'heavy', rank: 7, abilities: ['heavy_rocket_launcher', 'heavy_barrage', 'heavy_firestorm'] }),
      soldier({ id: 's', classId: 'sniper', rank: 7, aim: 80, abilities: ['sniper_marksman', 'sniper_mark', 'sniper_close_guard', 'sniper_chain_shot'] }),
      soldier({ id: 'u', classId: 'support', rank: 7, abilities: ['support_medic_kit', 'support_long_smoke', 'support_rally', 'support_shelter'] }),
    ];
    const state = squadRun(BALANCE, squad, 9);
    // 능력 조건을 만든다: 분대 HP 30%(회복·연막·보호 장막), 둘레에 적 30(돌입·로켓·일제 포격)
    for (const m of state.squad) m.hp = Math.round(m.maxHp * 0.3);
    for (let i = 0; i < 30; i++) addEnemy(state, 'chaser', state.player.x + Math.cos(i) * 110, state.player.y + Math.sin(i) * 110);
    const d = new RunAudioDirector();
    const seen = new Set<string>();
    let rockets = 0;
    let launches = 0;
    for (let i = 0; i < 60 * 90 && state.phase !== 'ended'; i++) {
      step(state);
      const out = d.update(state).sounds.map((x) => x.id as string);
      // 로켓 한 발(soldierFired rocket)마다 발사음 하나, 능력 발동이 겹쳐 더 내지 않는다
      rockets += state.events.filter((e) => e.type === 'soldierFired' && e.kind === 'rocket').length;
      launches += out.filter((id) => id === 'rocket_launch').length;
      for (const ev of state.events) {
        if (ev.type !== 'abilityTriggered') continue;
        seen.add(ev.abilityId);
        const want = abilitySound(ev.abilityId);
        if (want) expect(out, ev.abilityId).toContain(want);
      }
      state.events.length = 0;
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
    expect(rockets).toBeGreaterThan(0);
    expect(launches).toBe(rockets);
  });
});

describe('수송기 탈출 (결정 33)', () => {
  const ids = (events: AudioEventLike[]) => new RunAudioDirector().update(view({ events, squad: squadOf({}, {}) })).sounds;

  it('호출 → 출발 → 착륙 → 탑승 → 이륙 소리, 철수·시간 초과 호출은 신호음이 낮다', () => {
    const called = (cause: string) => ids([{ type: 'extractionCalled', x: 0, y: 0, cause }])[0];
    expect(called('objective').id).toBe('extraction_open');
    expect(called('objective').rate).toBeUndefined();
    expect(called('timeout').rate).toBeLessThan(1);
    expect(called('abort').rate).toBeLessThan(1);
    expect(ids([{ type: 'dropshipInbound', x: 0, y: 0 }]).map((x) => x.id)).toEqual(['dropship_inbound']);
    expect(ids([{ type: 'dropshipLanded', x: 0, y: 0 }]).map((x) => x.id)).toEqual(['dropship_land']);
    expect(ids([{ type: 'dropshipTakeoff', x: 0, y: 0 }]).map((x) => x.id)).toEqual(['extraction_complete', 'theme_takeoff']);
    const board = (carried: number) => ids([{ type: 'soldierBoarded', index: 0, x: 0, y: 0, carried }])[0];
    expect(board(-1).id).toBe('board_step');
    expect(board(-1).rate).toBeUndefined();
    expect(board(1).rate).toBeLessThan(1);
  });

  it('두고 간 대원은 같은 틱의 soldierKilled(kia) 하나만 낸다', () => {
    expect(HANDLED_EVENTS).toContain('soldierLeftBehind');
    const out = ids([
      { type: 'soldierLeftBehind', index: 1, x: 0, y: 0 },
      { type: 'soldierKilled', index: 1, x: 0, y: 0 },
    ]);
    expect(out.map((x) => x.id)).toEqual(['kia']);
  });

  it('실제 시뮬레이션: 철수 호출부터 이륙까지 소리가 이어진다', () => {
    const state = squadRun(BALANCE, [soldier({ id: 'a' }), soldier({ id: 'b' })], 3);
    for (const m of state.squad) m.hp = m.maxHp = 1e9;
    callDropship(state, 'abort');
    const d = new RunAudioDirector();
    const got: string[] = [];
    for (let i = 0; i < 60 * 120 && state.phase !== 'ended'; i++) {
      const ship = state.dropship;
      if (ship) setMoveInput(state, Math.sign(ship.x - state.player.x), Math.sign(ship.y - state.player.y));
      step(state);
      got.push(...d.update(state).sounds.map((x) => x.id as string));
      state.events.length = 0;
    }
    for (const id of ['dropship_inbound', 'dropship_land', 'board_step', 'extraction_complete']) expect(got, id).toContain(id);
    expect(got.indexOf('dropship_land')).toBeGreaterThan(got.indexOf('dropship_inbound'));
    expect(got.lastIndexOf('board_step')).toBeLessThan(got.indexOf('extraction_complete'));
  });
});

describe('소형 장비 (결정 36)', () => {
  const ids = (events: AudioEventLike[]) => new RunAudioDirector().update(view({ events, squad: squadOf({}, {}) })).sounds;
  const used = (itemId: string): AudioEventLike => ({ type: 'itemUsed', index: 0, itemId, x: 0, y: 0 });

  it('투척은 던지는 소리, 연막탄 터짐·구급 키트 회복은 다른 이벤트가 낸다', () => {
    for (const [id, snd] of Object.entries(ITEM_SOUND)) if (snd) expect(isSoundId(snd), id).toBe(true);
    expect(ids([used('grenade')]).map((x) => x.id)).toEqual(['item_throw']);
    expect(ids([used('alien_grenade')]).map((x) => x.id)).toEqual(['item_throw']);
    expect(ids([used('stealth_smoke'), { type: 'smokeDeployed', x: 50, y: 0 }]).map((x) => x.id)).toEqual(['item_throw', 'smoke_pop']);
    expect(ids([{ type: 'squadHeal', index: 1, x: 0, y: 0 }, used('medkit')]).map((x) => x.id)).toEqual(['squad_heal']);
    expect(ids([used('combat_stim')]).map((x) => x.id)).toEqual(['item_stim']);
    expect(itemSound('someday_item')).toBe('ability_generic');
  });

  it('사용 실패는 위치 없는 단말기 거절음', () => {
    const out = ids([{ type: 'itemFailed', index: 0, reason: 'carrying' }]);
    expect(out).toEqual([{ id: 'ui_error' }]);
    expect(SOUNDS.ui_error.bus).toBe('ui');
  });

  it('실제 시뮬레이션: 수류탄 투척·자극제 사용이 소리로 이어진다', () => {
    const state = squadRun(BALANCE, [soldier({ id: 'a', items: ['grenade', 'combat_stim'] })], 5);
    for (let i = 0; i < 30; i++) addEnemy(state, 'chaser', state.player.x + 150 + (i % 5) * 8, state.player.y + Math.floor(i / 5) * 8);
    const s = state.squad[0];
    const slots = itemSlots(s);
    const d = new RunAudioDirector();
    const got: string[] = [];
    slots.forEach((_, slot) => {
      useItem(state, s, slot, { x: state.player.x + 160, y: state.player.y + 20 });
      for (let i = 0; i < 90; i++) {
        step(state);
        got.push(...d.update(state).sounds.map((x) => x.id as string));
        state.events.length = 0;
      }
    });
    expect(got).toContain('item_throw');
    expect(got).toContain('item_stim');
  });
});

describe('장전 무전 잡음 (장전 외침)', () => {
  const reload = (index: number): AudioEventLike => ({ type: 'reloadStart', index, weapon: 'rifle', tactical: true });
  const radios = (d: RunAudioDirector, time: number, events: AudioEventLike[], n = 6) =>
    d.update(view({ time, events, squad: squadOf(...Array.from({ length: n }, () => ({}))) })).sounds.filter((x) => x.id === 'reload_radio').length;

  it('대원당 3초에 한 번', () => {
    const d = new RunAudioDirector();
    expect(radios(d, 0, [reload(0)])).toBe(1);
    expect(radios(d, 1, [reload(0)])).toBe(0);
    expect(radios(d, SHOUT_REPEAT_GAP + 0.1, [reload(0)])).toBe(1);
  });

  it('여럿이 한꺼번에 장전해도 동시 2개까지', () => {
    const d = new RunAudioDirector();
    expect(radios(d, 0, [0, 1, 2, 3, 4, 5].map(reload))).toBe(SHOUT_MAX_ON_SCREEN);
    // 창(1.5초) 안의 다른 대원도 막히고, 지나면 다시 난다
    expect(radios(d, 0.5, [reload(2)])).toBe(0);
    expect(radios(d, 2, [reload(3)])).toBe(1);
  });
});

describe('장전음 동시 제한', () => {
  it('분대 6명이 한꺼번에 장전해도 장전음은 묶음 상한까지만 겹치고, 끊으면 자리가 난다', async () => {
    const { engine, ctx } = await makeEngine();
    ctx.currentTime = 1;
    engine.beginFrame();
    const ids = ['reload_mag', 'reload_belt', 'reload_sniper', 'reload_cell', 'reload_mag', 'reload_belt'] as const;
    const started = ids.map((id, i) => engine.play(id, { key: `reload:${i}` }));
    expect(started.filter(Boolean)).toHaveLength(RELOAD_GROUP_MAX);
    expect(engine.limiter.voicesInGroup('reload', 1)).toBe(RELOAD_GROUP_MAX);
    expect(engine.stop('reload:0')).toBe(true);
    expect(engine.limiter.voicesInGroup('reload', 1)).toBe(RELOAD_GROUP_MAX - 1);
    ctx.currentTime = 1.2;
    engine.beginFrame();
    expect(engine.play('reload_sniper', { key: 'reload:3' })).toBe(true);
  });
});

describe('배경음 2차 (작업 일지 14차)', () => {
  const ids = Object.keys(TRACKS) as TrackId[];

  it('곡 정의: 화음 이름을 모두 읽고, 패턴은 16칸·허용 글자, 선율은 마디 안 (2차·3차 악보 모두)', () => {
    for (const [score, tracks] of [['v2', TRACKS], ['v1', TRACKS_V1]] as const)
    for (const id of ids) {
      const def = tracks[id];
      for (const sec of def.sections) {
        for (const ch of sec.chords) expect(() => parseChord(ch), `${score} ${id} ${ch}`).not.toThrow();
        for (const [bar, step, m, len] of [...(sec.melody ?? []), ...Object.values(sec.lines ?? {}).flat()]) {
          expect(bar, `${id}.${sec.name}`).toBeLessThan(sec.chords.length);
          expect(step + len, `${id}.${sec.name} 마디 ${bar}`).toBeLessThanOrEqual(16);
          expect(m).toBeGreaterThan(40);
        }
      }
      for (const layer of def.layers) {
        const pats = [layer.fill, ...(typeof layer.pattern === 'string' ? [layer.pattern] : Object.values(layer.pattern ?? {}))].filter(Boolean) as string[];
        for (const p of pats) {
          expect(p, `${id} ${layer.inst}`).toHaveLength(16);
          expect(p, `${id} ${layer.inst}`).toMatch(/^[.\-xXgroR0-4]+$/);
        }
      }
    }
  });

  it('반복 길이: 기지 곡은 60초 이상, 전투 곡은 25초 이상 (1차는 7~13초)', () => {
    const sec = (id: TrackId) => (cycleBars(TRACKS[id]) * 4 * 60) / TRACKS[id].bpm;
    expect(sec('base')).toBeGreaterThanOrEqual(60);
    for (const id of ['combat', 'boss', 'air'] as const) expect(sec(id), id).toBeGreaterThanOrEqual(25);
    // 기지는 느리게, 전투·보스·공중전 순으로 빨라진다
    expect(TRACKS.base.bpm).toBeLessThan(TRACKS.combat.bpm);
    expect(TRACKS.combat.bpm).toBeLessThan(TRACKS.boss.bpm);
    expect(TRACKS.boss.bpm).toBeLessThan(TRACKS.air.bpm);
  });

  it('화음 이름 → 근음·음정', () => {
    expect(parseChord('Dm')).toEqual({ root: 38, iv: [0, 3, 7] });
    expect(parseChord('Bbmaj7').root).toBe(46);
    expect(parseChord('A7b9').iv).toContain(13);
    expect(() => parseChord('H7')).toThrow();
  });

  it('구간 순서와 채움 마디 (2차 악보)', () => {
    const def = TRACKS_V1.combat;
    expect(barAt(def, 0).section.name).toBe('A');
    expect(barAt(def, 8).section.name).toBe('B');
    expect(barAt(def, 16)).toMatchObject({ inSection: 0 });
    expect(barAt(def, 16).section.name).toBe('C');
    expect(barAt(def, cycleBars(def)).section.name).toBe('A');
    const drum = def.layers.find((l) => l.inst === 'drum' && l.fill)!;
    expect(layerPattern(drum, 'A', 3)).toBe(drum.fill);
    expect(layerPattern(drum, 'A', 2)).not.toBe(drum.fill);
    const pad = TRACKS_V1.base.layers.find((l) => l.inst === 'pad')!;
    expect(pad.sections).not.toContain('C'); // 쉼 구간
  });

  it('강도 문턱은 히스테리시스로 깜박이지 않는다', () => {
    expect(gateOn(false, 0.54, 0.55)).toBe(false);
    expect(gateOn(false, 0.55, 0.55)).toBe(true);
    expect(gateOn(true, 0.55 - HYSTERESIS + 0.01, 0.55)).toBe(true);
    expect(gateOn(true, 0.55 - HYSTERESIS - 0.01, 0.55)).toBe(false);
    expect(gateOn(false, 0, 0)).toBe(true);
    // 전투 곡: 강도 0 과 1 에서 켜지는 층 수가 다르다
    const on = (level: number) => TRACKS.combat.layers.filter((l) => gateOn(false, level, l.min)).length;
    expect(on(0)).toBeLessThan(on(0.5));
    expect(on(0.5)).toBeLessThan(on(1));
  });

  it('지상 음악 강도: 쓰러진 대원·수송기 대기에서 오르고, 공중전은 전용 곡', () => {
    const base = { phase: 'playing', time: 0, enemies: { length: 20 }, boss: null } as const;
    const d = new RunAudioDirector();
    const calm = d.update(view({ ...base, squad: squadOf({}, {}) })).intensity;
    const hurt = d.update(view({ ...base, squad: squadOf({ state: 'downed' }, {}) })).intensity;
    expect(hurt).toBeGreaterThan(calm);
    const extract = d.update(view({ ...base, squad: squadOf({}, {}), dropship: { phase: 'landed' } })).intensity;
    expect(extract).toBeGreaterThanOrEqual(EXTRACTION_INTENSITY);
    expect(new AirAudioDirector().update(airView({})).music).toBe('air');
  });

  // 실제 Web Audio 없이 스케줄러를 돌려 보는 가짜 컨텍스트 (노드 수만 센다)
  function musicContext() {
    const counts = { osc: 0, src: 0, nodes: 0 };
    const P = () => ({
      value: 0,
      setValueAtTime() {
        return this;
      },
      exponentialRampToValueAtTime() {
        return this;
      },
      linearRampToValueAtTime() {
        return this;
      },
      setTargetAtTime() {
        return this;
      },
      cancelScheduledValues() {
        return this;
      },
    });
    const node = () => {
      counts.nodes++;
      return { frequency: P(), detune: P(), gain: P(), Q: P(), type: '', buffer: null as unknown, connect: <T,>(n: T) => n, disconnect() {}, start() {}, stop() {} };
    };
    const ctx = {
      currentTime: 0,
      sampleRate: 4000,
      createGain: node,
      createBiquadFilter: node,
      createConvolver: node,
      createWaveShaper: node,
      createOscillator: () => {
        counts.osc++;
        return node();
      },
      createBufferSource: () => {
        counts.src++;
        return node();
      },
      createBuffer: (ch: number, len: number) => {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      },
    };
    return { ctx, counts };
  }

  it('모든 곡을 90초씩 예약해도 오류가 없고, 초당 발진기 수가 적당하다', () => {
    for (const id of ids) {
      const { ctx, counts } = musicContext();
      // 수동 예약(오프라인 렌더와 같은 방식)으로 직접 돌린다
      const p = new MusicPlayer(ctx as unknown as AudioContext, ctx.createGain() as unknown as AudioNode, true);
      p.setIntensity(1);
      p.play(id);
      const before = counts.osc;
      for (let t = 0; t < 90; t += 0.025) {
        ctx.currentTime = t;
        p.tick();
      }
      const perSec = (counts.osc - before) / 90;
      expect(perSec, id).toBeGreaterThan(1);
      expect(perSec, id).toBeLessThan(120);
    }
  });

  it('곡 전환은 마디 경계에서, null 이면 멈춘다. 강도는 마디마다 부드럽게 따라간다', () => {
    const { ctx } = musicContext();
    const p = new MusicPlayer(ctx as unknown as AudioContext, ctx.createGain() as unknown as AudioNode, true);
    const run = p as unknown as { track: TrackId | null };
    p.play('combat');
    p.setIntensity(1);
    const tick = (sec: number) => {
      const end = ctx.currentTime + sec;
      while (ctx.currentTime < end) {
        ctx.currentTime += 0.025;
        p.tick();
      }
    };
    tick(0.5);
    expect(p.smoothedIntensity).toBeGreaterThan(0);
    expect(p.smoothedIntensity).toBeLessThan(1);
    tick(7); // 7.5초: 마디(약 2.14초) 중간
    expect(p.smoothedIntensity).toBeGreaterThan(0.9);
    p.play('boss');
    expect(p.current).toBe('boss');
    expect(run.track).toBe('combat'); // 아직 마디 중간
    tick(2.2);
    expect(run.track).toBe('boss');
    p.play(null);
    tick(2.5);
    expect(run.track).toBeNull();
  });

  it('짧은 테마(승리·패배·월간 보고)는 음악 버스로 나간다', () => {
    for (const id of ['victory', 'defeat', 'theme_report'] as const) expect(SOUNDS[id].bus).toBe('music');
    expect(endSound({ result: 'victory', reason: 'boss' })).toBe('victory');
  });
});

describe('대원 음성 (결정 46)', () => {
  class FakeSpeech implements SpeechLike {
    spoken: UtteranceLike[] = [];
    cancelled = 0;
    constructor(public voices: VoiceLike[]) {}
    speak(u: UtteranceLike): void {
      this.spoken.push(u);
    }
    cancel(): void {
      this.cancelled++;
    }
    getVoices(): readonly VoiceLike[] {
      return this.voices;
    }
  }
  const make = (voices: VoiceLike[], over: Partial<VoiceDeps> = {}) => {
    const synth = new FakeSpeech(voices);
    const played: string[] = [];
    let time = 0;
    let enabled = true;
    const v = new SquadVoice({
      synth,
      makeUtterance: (text) => ({ text, lang: '', voice: null, pitch: 1, rate: 1, volume: 1, onend: null, onerror: null }),
      now: () => time,
      play: (id) => played.push(id),
      volume: () => 0.5,
      unlocked: () => true,
      enabled: () => enabled,
      repeatGap: () => SHOUT_REPEAT_GAP,
      ...over,
    });
    return {
      v,
      synth,
      played,
      at: (t: number) => (time = t),
      setEnabled: (on: boolean) => (enabled = on),
    };
  };
  const KO: VoiceLike[] = [
    { name: 'ko-a', lang: 'ko-KR' },
    { name: 'ko-b', lang: 'ko-KR' },
  ];

  it('한국어 음성으로 외침을 말하고, 앞뒤에 무전음을 얹는다', () => {
    const f = make([{ name: 'en', lang: 'en-US' }, ...KO]);
    expect(f.v.say(0, '리로드!')).toBe('spoken');
    const u = f.synth.spoken[0];
    expect(u.text).toBe('리로드!');
    expect(u.voice?.lang).toBe('ko-KR');
    expect(u.volume).toBe(0.5);
    expect(f.played).toEqual(['radio_open']);
    u.onend?.();
    expect(f.played).toEqual(['radio_open', 'radio_close']);
  });

  it('대원마다 높낮이·속도가 다르고, 같은 대원은 늘 같다', () => {
    const a = voiceTraits(0);
    const b = voiceTraits(1);
    expect(voiceTraits(0)).toEqual(a);
    expect(a.pitch === b.pitch && a.rate === b.rate).toBe(false);
    for (let i = 0; i < 12; i++) {
      const t = voiceTraits(i);
      expect(t.pitch).toBeGreaterThanOrEqual(0.75);
      expect(t.pitch).toBeLessThanOrEqual(1.25);
      expect(t.rate).toBeGreaterThanOrEqual(1.05);
      expect(t.rate).toBeLessThanOrEqual(1.35);
    }
  });

  it('동시 음성 1개, 대원당 3초 간격. 말이 끝나면 다른 대원이 말할 수 있다', () => {
    const f = make(KO);
    expect(f.v.say(0, '장전!')).toBe('spoken');
    expect(f.v.say(1, '탄띠 교체!')).toBe('skipped'); // 말하는 중
    f.synth.spoken[0].onend?.();
    expect(f.v.say(1, '탄띠 교체!')).toBe('spoken');
    f.synth.spoken[1].onend?.();
    f.at(1);
    expect(f.v.say(0, '장전!')).toBe('skipped'); // 같은 대원 3초 안
    f.at(SHOUT_REPEAT_GAP + 0.1);
    expect(f.v.say(0, '장전!')).toBe('spoken');
  });

  it('끝 신호가 오지 않아도 일정 시간 뒤에는 다음 음성을 허용한다', () => {
    const f = make(KO);
    f.v.say(0, '장전!');
    f.at(1);
    expect(f.v.say(1, '장전!')).toBe('skipped');
    f.at(3.1);
    expect(f.v.say(1, '장전!')).toBe('spoken');
  });

  it('한국어 음성이 없으면 영어 음성으로 같은 뜻의 영어 외침', () => {
    const f = make([{ name: 'en', lang: 'en-GB' }]);
    f.v.say(0, '탄띠 교체!');
    expect(f.synth.spoken[0].text).toBe('Changing belt!');
    expect(f.synth.spoken[0].voice?.lang).toBe('en-GB');
    // 외침 문구 묶음의 모든 문구에 영어 외침이 있다
    for (const lines of Object.values(RELOAD_LINES)) for (const l of lines) expect(ENGLISH_LINES[l], l).toBeTruthy();
  });

  it('음성이 꺼졌거나 지원하지 않으면 무전 잡음만 (radioOnly), 소리가 풀리기 전·음소거면 말하지 않는다', () => {
    const off = make(KO);
    off.setEnabled(false);
    expect(off.v.active).toBe(false);
    expect(off.v.say(0, '장전!')).toBe('radioOnly');
    expect(make([]).v.say(0, '장전!')).toBe('radioOnly');
    expect(make(KO, { synth: null, makeUtterance: null }).v.say(0, '장전!')).toBe('radioOnly');
    const locked = make(KO, { unlocked: () => false });
    expect(locked.v.say(0, '장전!')).toBe('skipped');
    expect(locked.synth.spoken).toEqual([]);
    const muted = make(KO, { volume: () => 0 });
    expect(muted.v.say(0, '장전!')).toBe('skipped');
  });

  it('GameAudio: 음성이 외침을 맡으면 장전 무전 잡음을 빼고, 끄면 다시 낸다. 설정은 저장된다', async () => {
    const store = new MemoryStore();
    const synth = new FakeSpeech(KO);
    const ga = new GameAudio(
      { createContext: () => new FakeContext() as unknown as AudioContext, renderer: () => async (def) => ({ duration: def.dur }) as AudioBuffer, store, music: false },
      { synth, makeUtterance: (text) => ({ text, lang: '', voice: null, pitch: 1, rate: 1, volume: 1, onend: null, onerror: null }) },
    );
    ga.engine.unlock();
    await ga.engine.whenReady();
    // 결정 73: 기본은 꺼짐. 이 시험은 켠 뒤의 동작을 본다
    expect(ga.engine.settings.voice).toBe(false);
    ga.engine.setVoice(true);
    const played: string[] = [];
    const orig = ga.engine.play.bind(ga.engine);
    ga.engine.play = (id, o) => {
      played.push(id);
      return orig(id, o);
    };
    const reloadFrame = (t: number, i: number) =>
      ga.onRun(view({ time: t, squad: squadOf({}, {}, {}), events: [{ type: 'reloadStart', index: i, weapon: 'rifle', tactical: true }] }));
    reloadFrame(0, 0);
    expect(played).not.toContain('reload_radio');
    ga.shout(0, '리로드!');
    expect(synth.spoken.map((u) => u.text)).toEqual(['리로드!']);
    expect(played).toContain('radio_open');
    ga.engine.setVoice(false);
    expect(synth.cancelled).toBe(1); // 말하던 음성을 끊는다
    reloadFrame(5, 1);
    expect(played).toContain('reload_radio');
    expect(JSON.parse(store.data.get('survivors-lab.audio.v1') ?? '{}').voice).toBe(false);
  });

  it('결정 73: 시스템 목소리는 기본으로 끄고, 옛 판에 켜진 채 저장된 값도 한 번은 끈다. 새 판에서 다시 켜면 따른다', () => {
    expect(DEFAULT_SETTINGS.voice).toBe(false);
    expect(parseSettings(null).voice).toBe(false);
    // 옛 판(음성 판 표시 없음)에 켜 둔 사용자
    expect(parseSettings(JSON.stringify({ voice: true, volume: { music: 0.3 } }))).toMatchObject({ voice: false, voiceRev: VOICE_REV, volume: { music: 0.3 } });
    expect(parseSettings(JSON.stringify({ voice: true, voiceRev: 1 })).voice).toBe(false);
    // 새 판에서 다시 켠 값은 그대로
    expect(parseSettings(JSON.stringify({ voice: true, voiceRev: VOICE_REV })).voice).toBe(true);
    // 저장하면 판 표시가 함께 남는다
    const store = new MemoryStore();
    saveSettings({ ...DEFAULT_SETTINGS, voice: true }, store);
    expect(loadSettings(store).voice).toBe(true);
  });
});

// 사운드 3차 (결정 52): 타격감(재질·크기·흔들기)과 믹싱(경보 덕킹·거리감)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine, MIX, type EngineDeps } from '../src/audio/engine';
import { ABILITY_SOUND, BOSS_ACTION_SOUND, abilitySound, BOSS_PHASE_INTENSITY, DEADLINE_SEC, RunAudioDirector, URGENCY, bossPhaseOf, hitMaterial, reloadStepSound, type AudioEventLike, type RunView } from '../src/audio/eventMap';
import { AirAudioDirector, FALL_KEY, type AirView } from '../src/audio/airMap';
import { MusicPlayer, STALL_LIMIT, TRACKS, TRACKS_V1, TRACK_IDS, bassOf, cycleBars, gateOn, initialQuality, parseChord, voiceChord, type TrackId } from '../src/audio/music';
import { theme } from '../src/audio/score';
import { PUMP_TIME, RELOAD_CUES, reloadStepsOf, type ReloadCueId } from '../src/content/reloadCues';
import { SITES, SITE_DEFS, siteOf } from '../src/audio/ambience';
import { GameAudio } from '../src/audio/index';
import { BLAST_EDGES, GUN_SHAPE, blastSize } from '../src/audio/impact';
import { SOUNDS, type SoundDef, type SoundId } from '../src/audio/sounds';
import { seeded } from '../src/audio/lab/scenes';

class Param {
  value = 1;
  events: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.value = v;
    this.events.push(['set', v, t]);
    return this;
  }
  setTargetAtTime(v: number, t: number) {
    this.value = v;
    this.events.push(['target', v, t]);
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
class Node {
  connected: unknown[] = [];
  connect<T>(n: T): T {
    this.connected.push(n);
    return n;
  }
  disconnect() {}
}
class Source extends Node {
  buffer: unknown = null;
  loop = false;
  playbackRate = new Param();
  start() {}
  stop() {}
}
class Ctx {
  currentTime = 0;
  state: AudioContextState = 'running';
  sampleRate = 32000;
  destination = new Node();
  sources: Source[] = [];
  gains: (Node & { gain: Param })[] = [];
  filters: (Node & { frequency: Param })[] = [];
  createGain() {
    const g = Object.assign(new Node(), { gain: new Param() });
    this.gains.push(g);
    return g;
  }
  createBiquadFilter() {
    const f = Object.assign(new Node(), { type: 'lowpass', frequency: new Param(), Q: new Param() });
    this.filters.push(f);
    return f;
  }
  createDynamicsCompressor() {
    const p = () => new Param();
    return Object.assign(new Node(), { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
  }
  createStereoPanner() {
    return Object.assign(new Node(), { pan: new Param() });
  }
  createBufferSource() {
    const s = new Source();
    this.sources.push(s);
    return s;
  }
  resume() {
    return Promise.resolve();
  }
}

async function engine() {
  const ctx = new Ctx();
  const deps: EngineDeps = {
    createContext: () => ctx as unknown as AudioContext,
    renderer: () => async (def) => ({ duration: def.dur }) as AudioBuffer,
    store: null,
    limiter: { frameBudget: 40, totalVoices: 40 },
    music: false,
    random: seeded(5),
  };
  const e = new AudioEngine(deps);
  e.unlock();
  await e.whenReady();
  return { e, ctx };
}

const view = (p: Partial<RunView> = {}): RunView => ({ events: [], phase: 'playing', time: 0, player: { x: 0, y: 0 }, enemies: [], boss: null, ...p });
const ids = (r: RunView): SoundId[] => new RunAudioDirector().update(r).sounds.map((s) => s.id);

describe('타격감 (결정 52)', () => {
  it('맞은 대상의 재질로 착탄음을 고른다: 살·장갑·기계·보호막, 정예는 장갑', () => {
    expect(hitMaterial({ type: 'enemyHit', kind: 'chaser' })).toBe('flesh');
    expect(hitMaterial({ type: 'enemyHit', kind: 'brute' })).toBe('armor');
    expect(hitMaterial({ type: 'enemyHit', kind: 'chaser', elite: true })).toBe('armor');
    expect(hitMaterial({ type: 'enemyHit', kind: 'sentryDrone' })).toBe('mech');
    expect(hitMaterial({ type: 'enemyHit', kind: 'brute', shielded: true })).toBe('shield');
    expect(hitMaterial({ type: 'enemyHit' })).toBe('flesh');
    expect(ids(view({ events: [{ type: 'enemyHit', kind: 'brute', x: 0, y: 0 }] }))).toEqual(['hit_armor']);
    expect(ids(view({ events: [{ type: 'enemyHit', x: 0, y: 0, shielded: true }] }))).toEqual(['hit_shield']);
  });

  it('처치: 일반·대형·정예·보스가 다르다', () => {
    expect(ids(view({ events: [{ type: 'enemyKilled', kind: 'chaser', x: 0, y: 0 }] }))).toEqual(['enemy_death']);
    expect(ids(view({ events: [{ type: 'enemyKilled', kind: 'brute', x: 0, y: 0 }] }))).toEqual(['enemy_death_big']);
    expect(ids(view({ events: [{ type: 'enemyKilled', kind: 'chaser', elite: true, x: 0, y: 0 }] }))).toEqual(['enemy_death_elite']);
    expect(ids(view({ events: [{ type: 'enemyKilled', kind: 'boss', x: 0, y: 0 }] }))).toEqual(['boss_death']);
  });

  it('폭발 크기: 로켓 85 소, 수류탄 90 중, 개량 로켓 110 대', () => {
    expect(blastSize(85)).toBe('small');
    expect(blastSize(90)).toBe('medium');
    expect(blastSize(BLAST_EDGES.large)).toBe('large');
    const boom = (radius: number) => ids(view({ events: [{ type: 'explosion', x: 0, y: 0, radius }] }))[0];
    expect([boom(85), boom(90), boom(110)]).toEqual(['explosion_small', 'explosion', 'explosion_large']);
    expect(SOUNDS.explosion_large.dur).toBeGreaterThan(SOUNDS.explosion.dur);
    expect(SOUNDS.explosion.dur).toBeGreaterThan(SOUNDS.explosion_small.dur);
  });

  it('총기 계열: 저격 잔향이 가장 길고, 산탄 몸통이 가장 두껍고, 기관총 잔향은 소총보다 짧다', () => {
    expect(GUN_SHAPE.sniper.tail).toBeGreaterThan(GUN_SHAPE.shotgun.tail);
    expect(GUN_SHAPE.shotgun.body).toBeGreaterThan(GUN_SHAPE.rifle.body);
    expect(GUN_SHAPE.mg.tail).toBeLessThan(GUN_SHAPE.rifle.tail);
    expect(GUN_SHAPE.mg.subHz).toBeLessThan(GUN_SHAPE.rifle.subHz);
    for (const t of ['conventional', 'laser', 'pulse']) expect(SOUNDS[`fire_rifle_${t}` as SoundId].dur).toBe(GUN_SHAPE.rifle.dur);
  });

  it('같은 소리를 되풀이하면 높낮이·세기가 조금씩 다르다 (흔들기 폭 안)', async () => {
    const { e, ctx } = await engine();
    for (let i = 0; i < 12; i++) {
      ctx.currentTime = i * 0.2;
      e.beginFrame();
      e.play('fire_rifle_conventional', { variant: 0 });
    }
    const rates = ctx.sources.map((s) => s.playbackRate.value);
    expect(new Set(rates.map((r) => r.toFixed(4))).size).toBeGreaterThan(6);
    const j = SOUNDS.fire_rifle_conventional.jitter!;
    for (const r of rates) expect(Math.abs(r - 1)).toBeLessThanOrEqual(j.pitch + 1e-9);
  });
});

describe('믹싱 (결정 52)', () => {
  it('경보는 전투 효과음과 음악을 잠깐 낮추고, 총소리는 아무것도 낮추지 않는다', async () => {
    const { e, ctx } = await engine();
    e.play('fire_mg_conventional');
    e.play('hit');
    expect(e.duckState).toEqual({ musicDb: 0, sfxDb: 0 });
    ctx.currentTime = 1;
    e.beginFrame();
    e.play('boss_telegraph');
    expect(e.duckState.sfxDb).toBe(-MIX.alertBodyDb);
    expect(e.duckState.musicDb).toBeLessThan(0);
    // 다 울리고 나면 풀린다
    ctx.currentTime = 3;
    expect(e.duckState).toEqual({ musicDb: 0, sfxDb: 0 });
  });

  it('큰 폭발은 음악만 낮춘다 (작은 폭발은 낮추지 않는다)', async () => {
    const { e, ctx } = await engine();
    e.play('explosion_small');
    expect(e.duckState.musicDb).toBe(0);
    ctx.currentTime = 2;
    e.beginFrame();
    e.play('explosion_large');
    expect(e.duckState.musicDb).toBeLessThan(-2);
    expect(e.duckState.sfxDb).toBe(0);
  });

  it('경보 소리는 전투 효과음 묶음(덕킹 대상)을 거치지 않는다', async () => {
    const { e, ctx } = await engine();
    e.play('fire_rifle_conventional');
    e.play('elite_spawn');
    const [gun, alert] = ctx.sources.map((s) => s.connected[0] as Node);
    // 소스 → 음량 → (버스). 사격음은 sfxBody 로, 경보는 sfx 볼륨 노드로 곧장
    expect(gun.connected[0]).not.toBe(alert.connected[0]);
  });

  it('먼 소리는 고역 차단 필터를 거치고, 가까운 소리는 거치지 않는다', async () => {
    const { e, ctx } = await engine();
    const before = ctx.filters.length;
    e.play('hit', { far: 0.05 });
    expect(ctx.filters.length).toBe(before);
    e.play('hit_armor', { far: 0.9 });
    expect(ctx.filters.length).toBe(before + 1);
    expect(ctx.filters.at(-1)!.frequency.value).toBeLessThan(5000);
  });

  it('연출은 위치에 따라 좌우·거리를 붙인다', () => {
    const s = new RunAudioDirector().update(view({ events: [{ type: 'enemyKilled', kind: 'chaser', x: 900, y: 0 }] })).sounds[0];
    expect(s.pan).toBeGreaterThan(0.5);
    expect(s.far).toBeGreaterThan(0.5);
  });

  it('경보 지정: 보스 예고·정예·쓰러짐·무전은 경보, 사격·착탄은 아니다', () => {
    for (const id of ['boss_telegraph', 'elite_spawn', 'soldier_downed', 'reload_radio', 'radio_open', 'hull_warning'] as SoundId[]) expect((SOUNDS[id] as SoundDef).alert, id).toBe(true);
    for (const id of ['fire_rifle_conventional', 'fire_mg_pulse', 'hit', 'explosion'] as SoundId[]) expect((SOUNDS[id] as SoundDef).alert, id).toBeFalsy();
  });
});

describe('장면 음악 (결정 52)', () => {
  const music = (p: Partial<RunView>) => new RunAudioDirector().update(view(p));

  it('탈출: 접근 0.4 → 착륙 대기 0.7 → 탑승 마감 6초 전부터 1, 이륙하면 지휘소 곡으로 풀어 준다', () => {
    expect(music({ dropship: { phase: 'inbound' } }).urgency).toBe(URGENCY.inbound);
    expect(music({ dropship: { phase: 'landed', waitUntilTick: 1000 }, tick: 400 }).urgency).toBe(URGENCY.landed);
    const near = 1000 - Math.floor((DEADLINE_SEC - 1) * 60);
    expect(music({ dropship: { phase: 'landed', waitUntilTick: 1000 }, tick: near }).urgency).toBe(URGENCY.deadline);
    const off = music({ dropship: { phase: 'departing' } });
    expect(off.music).toBe('base');
    expect(off.urgency).toBe(0);
    const d = new RunAudioDirector();
    expect(d.update(view({ events: [{ type: 'dropshipTakeoff', x: 0, y: 0 }] })).sounds.map((s) => s.id)).toContain('theme_takeoff');
  });

  it('보스 단계: 체력 66%·33% 에서 단계가 오르고, 오를 때마다 전환음, 강도가 단계별로 오른다', () => {
    expect(bossPhaseOf({ alive: true, hp: 900, maxHp: 1000 })).toBe(1);
    expect(bossPhaseOf({ alive: true, hp: 500, maxHp: 1000 })).toBe(2);
    expect(bossPhaseOf({ alive: true, hp: 200, maxHp: 1000 })).toBe(3);
    const d = new RunAudioDirector();
    const at = (hp: number) => d.update(view({ boss: { alive: true, hp, maxHp: 1000 } }));
    const p1 = at(950);
    expect(p1.sounds.map((s) => s.id)).not.toContain('boss_phase');
    const p2 = at(600);
    expect(p2.sounds.map((s) => s.id)).toContain('boss_phase');
    expect(at(590).sounds.map((s) => s.id)).not.toContain('boss_phase');
    const p3 = at(300);
    expect(p3.sounds.map((s) => s.id)).toContain('boss_phase');
    expect(p2.intensity).toBeGreaterThan(p1.intensity);
    expect(p3.intensity).toBeGreaterThan(p2.intensity);
    expect([p1, p2, p3].every((o) => o.music === 'boss')).toBe(true);
  });

  it('보스 곡은 단계마다 켜지는 층 수가 늘고, 작전 곡에는 긴급도로만 켜지는 시계 층이 있다', () => {
    const on = (lv: number) => TRACKS.boss.layers.filter((l) => gateOn(false, lv, l.min) && !l.urgent).length;
    expect(on(BOSS_PHASE_INTENSITY[1])).toBeGreaterThan(on(BOSS_PHASE_INTENSITY[0]));
    expect(on(BOSS_PHASE_INTENSITY[2])).toBeGreaterThan(on(BOSS_PHASE_INTENSITY[1]));
    const urgentLayers = TRACKS.combat.layers.filter((l) => l.urgent !== undefined);
    expect(urgentLayers.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...urgentLayers.map((l) => l.urgent!))).toBeLessThanOrEqual(URGENCY.inbound);
    expect(Math.max(...urgentLayers.map((l) => l.urgent!))).toBeGreaterThan(URGENCY.landed);
  });

  it('반복 길이: 작전 곡 55초 이상, 보스 40초 이상, 공중전 38초 이상', () => {
    const sec = (id: TrackId) => (cycleBars(TRACKS[id]) * 240) / TRACKS[id].bpm;
    expect(sec('combat')).toBeGreaterThan(55);
    expect(sec('boss')).toBeGreaterThan(40);
    expect(sec('air')).toBeGreaterThan(38);
  });

  it('긴급도 층은 긴급도가 문턱을 넘을 때만 연주한다 (수동 예약)', () => {
    const osc = { n: 0 };
    const p = new MusicPlayer(musicCtx(osc) as unknown as AudioContext, musicCtx(osc).createGain() as unknown as AudioNode, true);
    const run = p as unknown as { c: { currentTime: number } };
    const play = (u: number) => {
      p.setUrgency(u);
      const before = osc.n;
      for (let i = 0; i < 200; i++) {
        run.c.currentTime += 0.025;
        p.tick();
      }
      return osc.n - before;
    };
    p.setIntensity(0);
    p.play('combat');
    const calm = play(0);
    const urgent = play(1);
    expect(urgent).toBeGreaterThan(calm);
  });
});

describe('환경음·단말기 음색 (결정 52)', () => {
  it('장소 이름 별칭을 받는다', () => {
    expect(siteOf('city')).toBe('city');
    expect(siteOf('crash_site')).toBe('crash');
    expect(siteOf('debris')).toBe('crash'); // 잔해 낙하 지대도 불·식는 쇳소리·불꽃
    expect(siteOf('Alien-Facility')).toBe('alien');
    expect(siteOf('unknown')).toBeNull();
    expect(siteOf('downtown')).toBe('city');
    expect(siteOf('forest')).toBe('wild');
    expect(siteOf('nest')).toBe('alien');
    expect(siteOf('industrial')).toBe('industrial');
    expect(siteOf('research')).toBe('industrial');
    expect(siteOf(null)).toBeNull();
    for (const s of SITES) expect(SITE_DEFS[s].beds.length + SITE_DEFS[s].hums.length).toBeGreaterThan(0);
  });

  it('화면 모드로 환경음 장소가 정해진다: 기지·지휘소·작전, 일시정지·결과·타이틀은 없음', () => {
    const a = new GameAudio({ store: null, music: false, createContext: () => new Ctx() as unknown as AudioContext, renderer: () => async (def) => ({ duration: def.dur }) as AudioBuffer }, { synth: null, makeUtterance: null });
    a.setMode('base');
    expect(a.engine.ambienceSite).toBe('base');
    a.setMode('command');
    expect(a.engine.ambienceSite).toBe('command');
    a.setMode('run');
    expect(a.engine.ambienceSite).toBe('city');
    a.onRun(view({ site: 'alien_facility' }));
    expect(a.engine.ambienceSite).toBe('alien');
    a.setMode('paused');
    expect(a.engine.ambienceSite).toBeNull();
    a.setMode('title');
    expect(a.engine.ambienceSite).toBeNull();
  });

  it('기지·지휘소 UI 소리는 모두 단말기 음색 계열 (ui 버스)', () => {
    for (const id of ['ui_click', 'ui_tab', 'ui_confirm', 'ui_back', 'ui_error', 'research_done', 'build_done', 'promotion', 'rescue', 'alarm_mission', 'alarm_report', 'alarm_ufo'] as SoundId[]) {
      expect(SOUNDS[id].bus, id).toBe('ui');
      expect(SOUNDS[id].render.toString(), id).toMatch(/termTone|termChord/);
    }
  });
});

/** 발진기 수만 세는 가짜 음악 컨텍스트 */
function musicCtx(osc: { n: number }) {
  const param = () => new Param();
  const node = () => Object.assign(new Node(), { gain: param(), frequency: param(), detune: param(), Q: param(), type: '', start() {}, stop() {}, buffer: null, loop: false, playbackRate: param() });
  return {
    currentTime: 0,
    sampleRate: 32000,
    createGain: node,
    createBiquadFilter: node,
    createDelay: node,
    createConvolver: node,
    createWaveShaper: node,
    createOscillator: () => {
      osc.n++;
      return node();
    },
    createBufferSource: node,
    createBuffer: (ch: number, len: number) => {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return { length: len, getChannelData: (i: number) => data[i] };
    },
  };
}

describe('결정 54 병과 능력 소리', () => {
  const NEW = ['assault_counter', 'assault_quick_recover', 'assault_hit_and_run', 'assault_frenzy', 'assault_grit', 'heavy_spin_up', 'sniper_execute'];

  it('새 능력은 모두 전용 소리가 있고, 자주 오는 투지·치고 빠지기는 간격 제한이 길다', () => {
    for (const id of NEW) {
      const s = abilitySound(id);
      expect(s, id).not.toBeNull();
      expect(s, id).not.toBe('ability_generic');
    }
    for (const id of ['assault_grit', 'assault_hit_and_run']) {
      const def = SOUNDS[abilitySound(id)!] as SoundDef;
      expect(def.policy.minInterval, id).toBeGreaterThanOrEqual(0.8);
      expect(def.policy.maxVoices, id).toBe(1);
    }
  });

  it('없어진 능력 ID 는 소리 표에 남지 않는다', () => {
    for (const id of ['assault_tough', 'assault_quick_hands', 'assault_plating', 'heavy_long_burst', 'heavy_bulwark', 'sniper_swift_reload', 'sniper_quick_hands']) {
      expect(Object.prototype.hasOwnProperty.call(ABILITY_SOUND, id), id).toBe(false);
    }
  });

  it('투지 이벤트는 ability_grit 으로 낸다 (잦은 반복은 엔진 최소 간격이 거른다)', () => {
    const d = new RunAudioDirector();
    const out = d.update(view({ events: Array.from({ length: 5 }, () => ({ type: 'abilityTriggered', index: 0, abilityId: 'assault_grit', x: 0, y: 0 })) }));
    expect(out.sounds.filter((s) => s.id === 'ability_grit').length).toBeGreaterThan(0);
  });
});

describe('공중전 무장·편대 소리 (결정 56)', () => {
  const air = (events: AudioEventLike[]) => new AirAudioDirector().update({ phase: 'playing', events, craft: [{ x: 0, y: 0 }] } as AirView).sounds;

  it('새 이벤트는 모두 전용 소리 (임시 연결을 교체)', () => {
    const ids = (ev: AudioEventLike) => air([ev]).map((s) => s.id);
    expect(ids({ type: 'missileLocked', x: 0, y: 0 })).toEqual(['missile_lock']);
    expect(ids({ type: 'missileHit', weapon: 'air-missile', x: 0, y: 0 })).toEqual(['missile_hit']);
    expect(ids({ type: 'partDestroyed', x: 0, y: 0 })).toEqual(['part_destroyed']);
    expect(ids({ type: 'enemyMissileWarn', x: 0, y: 0 })).toEqual(['enemy_missile_warn']);
    expect(ids({ type: 'enemyMissileFired', x: 0, y: 0 })).toEqual(['enemy_missile_fired']);
    expect(ids({ type: 'enemyMissileDown', x: 0, y: 0 })).toEqual(['enemy_missile_down']);
    expect(ids({ type: 'flare', x: 0, y: 0 })).toEqual(['flare']);
    expect(ids({ type: 'leadChanged', x: 0, y: 0 })).toEqual(['lead_changed']);
    expect(ids({ type: 'explosion', source: 'missile', x: 0, y: 0 })).toEqual(['explosion_large']);
  });

  it('편대 명령마다 확인음이 다르고, 동료 기체의 격추·유인탄은 작게, 동료 경보는 무음', () => {
    const v = (order: string) => air([{ type: 'wingOrder', order }])[0];
    expect(new Set(['focus', 'escort', 'guard'].map((o) => v(o).variant)).size).toBe(3);
    expect(air([{ type: 'craftLost', x: 0, y: 0, wing: true }])[0].gain).toBeLessThan(1);
    expect(air([{ type: 'craftLost', x: 0, y: 0 }])[0].gain).toBeUndefined();
    expect(air([{ type: 'flare', x: 0, y: 0, wing: true }])[0].gain).toBeLessThan(1);
    expect(air([{ type: 'enemyMissileWarn', x: 0, y: 0, wing: true }])).toEqual([]);
  });

  it('적 미사일 경보·편대장 인계는 경보 경로', () => {
    expect((SOUNDS.enemy_missile_warn as SoundDef).alert).toBe(true);
    expect((SOUNDS.lead_changed as SoundDef).alert).toBe(true);
  });
});

describe('모선 추락 소리 (결정 48)', () => {
  const frame = (d: AirAudioDirector, time: number, events: AudioEventLike[]) =>
    d.update({ phase: 'playing', time, events, craft: [{ x: 0, y: 0 }], stage: 'final' } as AirView);

  it('격추 → 격추음 + 추락음(key), 지면 충돌에 추락음을 끊고 충돌음, 건너뛰기는 추락음만 끊는다', () => {
    const d = new AirAudioDirector();
    const a = frame(d, 10, [{ type: 'bossDestroyed', x: 0, y: 0 }]);
    expect(a.sounds.map((s) => s.id)).toEqual(['boss_death', 'mothership_fall']);
    expect(a.sounds[1].key).toBe(FALL_KEY);
    const skip = frame(d, 11, [{ type: 'crashSkipped' }]);
    expect(skip.sounds).toEqual([]);
    expect(skip.stops).toContain(FALL_KEY);
    const hit = frame(d, 11.02, [{ type: 'bossCrashed', x: 0, y: 0, radius: 300 }]);
    expect(hit.sounds.map((s) => s.id)).toEqual(['mothership_impact']);
    expect(hit.stops).toContain(FALL_KEY);
  });

  it('공중 폭파는 떨어지는 신음 없이 격추음만 내고, 부서지는 순간 큰 폭발음을 낸다. 보류와 해제는 다른 확인음이다', () => {
    const d = new AirAudioDirector();
    expect(frame(d, 10, [{ type: 'bossDestroyed', x: 0, y: 0, fall: 'breakup' }]).sounds.map((s) => s.id)).toEqual(['boss_death']);
    expect(frame(d, 10.8, [{ type: 'bossBrokeUp', x: 0, y: 0, radius: 300 }]).sounds.map((s) => s.id)).toEqual(['explosion_large', 'part_destroyed']);
    // 부서진 뒤에도 남은 비행체가 떨어진다: 계속 작게 낸다
    expect(frame(d, 11.5, [{ type: 'escortKilled', x: 0, y: 0 }]).sounds[0].gain).toBeLessThan(1);
    const hold = (on: boolean) => frame(d, 20, [{ type: 'missileHold', on }]).sounds[0];
    expect([hold(true).id, hold(false).id]).toEqual(['wing_order', 'wing_order']);
    expect(hold(true).variant).not.toBe(hold(false).variant);
  });

  it('추락 중 남은 비행체 폭발 수십 개는 솎아서 작게 낸다', () => {
    const d = new AirAudioDirector();
    frame(d, 0, [{ type: 'bossDestroyed', x: 0, y: 0 }]);
    let n = 0;
    // 2.7초 동안 40개가 흩어짐, 프레임 60Hz
    for (let f = 1; f <= 162; f++) {
      const evs = f % 4 === 0 ? [{ type: 'escortKilled', x: 0, y: 0 }] : [];
      const out = frame(d, f / 60, evs);
      for (const s of out.sounds) {
        expect(s.gain).toBeLessThan(1);
        n++;
      }
    }
    expect(n).toBeLessThanOrEqual(Math.ceil(2.7 / 0.12) + 1);
    expect(n).toBeGreaterThan(5);
    // 추락이 끝난 뒤에는 원래대로
    expect(frame(d, 20, [{ type: 'escortKilled', x: 0, y: 0 }]).sounds[0].gain).toBeUndefined();
  });

  it('지면 충돌은 음악을 크게 누른다', () => {
    expect((SOUNDS.mothership_impact as SoundDef).duck).toBe(1);
  });
});

describe('챕터 보스·재질 필드 (chapter-system 054be3a)', () => {
  it('재질은 03 안정 ID 를 먼저 본다', () => {
    expect(hitMaterial({ type: 'enemyHit', kind: 'chaser', stableId: 'walker' })).toBe('mech');
    expect(hitMaterial({ type: 'enemyHit', kind: 'chaser', stableId: 'overseer' })).toBe('armor');
    expect(hitMaterial({ type: 'enemyHit', kind: 'brute', stableId: 'brute' })).toBe('armor');
    expect(hitMaterial({ type: 'enemyHit', kind: 'chaser', stableId: 'infector' })).toBe('flesh');
    expect(hitMaterial({ type: 'enemyHit', kind: 'chaser', stableId: 'linker' })).toBe('flesh');
    expect(hitMaterial({ type: 'enemyHit', kind: 'brute', stableId: 'outpost_spire' })).toBe('mech');
    expect(hitMaterial({ type: 'enemyHit', kind: 'boss', stableId: 'origin', shielded: true })).toBe('shield');
  });

  it('bossPhase 이벤트가 오면 전환음을 내고, 체력 추정 전환음과 겹치지 않는다', () => {
    const d = new RunAudioDirector();
    d.update(view({ boss: { alive: true, hp: 900, maxHp: 1000 } }));
    const o = d.update(view({ boss: { alive: true, hp: 650, maxHp: 1000 }, events: [{ type: 'bossPhase', x: 0, y: 0 }] }));
    expect(o.sounds.filter((s) => s.id === 'boss_phase').length).toBe(1);
    // 다음 단계도 이벤트로만
    expect(d.update(view({ boss: { alive: true, hp: 300, maxHp: 1000 } })).sounds.map((s) => s.id)).not.toContain('boss_phase');
  });

  it('보스 행동: 준비 자세는 보스 예고, phase 는 소리 없음', () => {
    const ids = (action: string) => new RunAudioDirector().update(view({ events: [{ type: 'bossAction', action, x: 0, y: 0 }] })).sounds.map((s) => s.id);
    expect(ids('ringCharge')).toEqual(['boss_telegraph']);
    expect(ids('wardCharge')).toEqual(['boss_telegraph']);
    expect(ids('link')).toEqual(['boss_link']);
    expect(ids('pulse')).toEqual(['boss_pulse']);
    expect(ids('phase')).toEqual([]);
    for (const a of Object.values(BOSS_ACTION_SOUND)) expect(SOUNDS[a.id]).toBeDefined();
  });

  it('연결선 생김·끊김 소리, 연막으로 끊기면 부드럽게', () => {
    const ids = (ev: AudioEventLike) => new RunAudioDirector().update(view({ events: [ev] })).sounds;
    expect(ids({ type: 'linkFormed' }).map((s) => s.id)).toEqual(['link_formed']);
    expect(ids({ type: 'linkBroken', cause: 'target' })[0]).toMatchObject({ id: 'link_broken' });
    expect(ids({ type: 'linkBroken', cause: 'smoke' })[0].gain).toBeLessThan(1);
  });

  it('탑승 마감 틱이 -1(착륙 전)이면 마감 긴급도로 오르지 않는다', () => {
    const d = new RunAudioDirector();
    expect(d.update(view({ dropship: { phase: 'landed', waitUntilTick: -1 }, tick: 100 })).urgency).toBe(URGENCY.landed);
  });
});

describe('배경음 3차 (결정 72)', () => {
  afterEach(() => vi.useRealTimers());

  it('자리바꿈 화음: 저음 악기는 페달음을 디딘다', () => {
    const ch = parseChord('Ab/C');
    expect(ch.root).toBe(44);
    expect(bassOf(ch)).toBe(36);
    expect(parseChord('Dm')).toEqual({ root: 38, iv: [0, 3, 7] });
    expect(voiceChord(ch, 'low')[0]).toBe(36);
    expect(voiceChord(parseChord('Dm'), 'open')).toEqual([50, 57, 65, 69]);
  });

  it('여섯 곡 모두 있고, 곡마다 공통 주제(으뜸음 → 5도 → 단6도)를 변주해 쓴다', () => {
    expect(Object.keys(TRACKS).sort()).toEqual([...TRACK_IDS].sort());
    for (const id of TRACK_IDS) {
      const lines = TRACKS[id].sections.flatMap((sec) => Object.values(sec.lines ?? {}));
      expect(lines.length, id).toBeGreaterThan(0);
      const heads = lines.map((l) => [l[1][2] - l[0][2], l[2][2] - l[0][2]]);
      expect(heads, id).toContainEqual([7, 8]);
    }
    expect(theme('head', 62).map((n) => n[2])).toEqual([62, 69, 70, 69]);
  });

  it('장면마다 성격이 다르다: 템포 기지 < 지휘소 < 작전 < 보스 < 공중전, 기지·지휘소·타이틀은 강도와 무관', () => {
    const bpm = (id: TrackId) => TRACKS[id].bpm;
    expect(bpm('base')).toBeLessThan(bpm('command'));
    expect(bpm('command')).toBeLessThan(bpm('combat'));
    expect(bpm('combat')).toBeLessThan(bpm('boss'));
    expect(bpm('boss')).toBeLessThan(bpm('air'));
    for (const id of ['title', 'base', 'command'] as const) expect(TRACKS[id].adaptive, id).toBe(false);
    // 2차 악보에는 타이틀·지휘소가 따로 없다 (기지 곡)
    expect(TRACKS_V1.title).toBe(TRACKS_V1.base);
    expect(TRACKS_V1.command).toBe(TRACKS_V1.base);
  });

  it('곡 길이: 기지 100초 이상, 지휘소·작전 60초 이상', () => {
    const sec = (id: TrackId) => (cycleBars(TRACKS[id]) * 240) / TRACKS[id].bpm;
    expect(sec('base')).toBeGreaterThan(100);
    expect(sec('command')).toBeGreaterThan(60);
    expect(sec('combat')).toBeGreaterThan(60);
    expect(sec('title')).toBeGreaterThan(40);
  });

  const tick = (p: MusicPlayer, c: { currentTime: number }, sec: number) => {
    const end = c.currentTime + sec;
    while (c.currentTime < end) {
      c.currentTime += 0.025;
      p.tick();
    }
  };

  it('악보 판은 다음 마디 경계에서 바뀌고, 같은 장면의 곡을 이어 연주한다', () => {
    const osc = { n: 0 };
    const c = musicCtx(osc);
    const p = new MusicPlayer(c as unknown as AudioContext, c.createGain() as unknown as AudioNode, true);
    const run = p as unknown as { score: string; track: TrackId | null };
    p.play('combat');
    tick(p, c, 1);
    p.setScore('v1');
    expect(p.currentScore).toBe('v1');
    expect(run.score).toBe('v2'); // 마디 중간
    tick(p, c, 2.5);
    expect(run.score).toBe('v1');
    expect(run.track).toBe('combat');
  });

  it('가벼운 판은 꾸밈 층을 빼고 합주 목소리를 줄인다', () => {
    const count = (q: 'full' | 'lite') => {
      const osc = { n: 0 };
      const c = musicCtx(osc);
      const p = new MusicPlayer(c as unknown as AudioContext, c.createGain() as unknown as AudioNode, true);
      p.setQuality(q);
      p.setIntensity(1);
      p.play('combat');
      tick(p, c, 30);
      return osc.n;
    };
    const full = count('full');
    const lite = count('lite');
    expect(lite).toBeLessThan(full * 0.75);
  });

  it('품질 자동: 코어 2개 이하·메모리 2GB 이하는 처음부터 가볍게, 예약이 자주 늦으면 가볍게 내린다', () => {
    expect(initialQuality({ hardwareConcurrency: 2 })).toBe('lite');
    expect(initialQuality({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe('lite');
    expect(initialQuality({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe('full');
    expect(initialQuality(undefined)).toBe('full');
    vi.useFakeTimers();
    const c = musicCtx({ n: 0 });
    const p = new MusicPlayer(c as unknown as AudioContext, c.createGain() as unknown as AudioNode, false);
    p.setQuality('full');
    p.setQuality('auto');
    p.play('combat');
    const sched = p as unknown as { schedule(): void };
    // 매번 0.3초씩 늦게 불린다 (메인 스레드가 막힌 상황)
    for (let i = 0; i <= STALL_LIMIT; i++) {
      c.currentTime += 0.3;
      sched.schedule();
    }
    expect(p.musicQuality.active).toBe('lite');
    p.dispose();
    // 고정 'full' 이면 내리지 않는다
    const c2 = musicCtx({ n: 0 });
    const p2 = new MusicPlayer(c2 as unknown as AudioContext, c2.createGain() as unknown as AudioNode, false);
    p2.setQuality('full');
    p2.play('combat');
    for (let i = 0; i <= STALL_LIMIT; i++) {
      c2.currentTime += 0.3;
      (p2 as unknown as { schedule(): void }).schedule();
    }
    expect(p2.musicQuality.active).toBe('full');
    p2.dispose();
  });
});

describe('장전음 다시 만들기 (결정 73)', () => {
  /** 소스가 시작하는 시각만 모으는 가짜 컨텍스트 */
  function starts() {
    const at: number[] = [];
    const param = () => new Param();
    const node = () => Object.assign(new Node(), { gain: param(), frequency: param(), detune: param(), Q: param(), delayTime: param(), type: '', buffer: null, playbackRate: param() });
    const src = () => Object.assign(node(), { start: (t = 0) => at.push(t), stop() {} });
    const ctx = {
      currentTime: 0,
      sampleRate: 8000,
      createGain: node,
      createBiquadFilter: node,
      createDelay: node,
      createWaveShaper: node,
      createOscillator: src,
      createBufferSource: src,
      createBuffer: (ch: number, len: number) => {
        const data = Array.from({ length: ch }, () => new Float32Array(len));
        return { length: len, getChannelData: (i: number) => data[i] };
      },
    };
    return { ctx, at };
  }
  const near = (at: number[], t: number) => at.some((x) => Math.abs(x - t) < 0.006);

  it('탄창·저격·탄띠·전지 장전음은 시간표(reloadCues)의 멈치·빠짐·끼움·노리쇠 시점에 소리가 난다', () => {
    const cases: [SoundId, keyof typeof RELOAD_CUES][] = [
      ['reload_mag', 'mag'],
      ['reload_sniper', 'sniper'],
      ['reload_belt', 'belt'],
      ['reload_cell', 'cell'],
    ];
    for (const [id, cue] of cases) {
      const { ctx, at } = starts();
      (SOUNDS[id] as SoundDef).render(ctx as unknown as BaseAudioContext, ctx.createGain() as unknown as AudioNode, 0);
      const k = RELOAD_CUES[cue];
      expect(SOUNDS[id].dur, id).toBe(k.dur);
      for (const name of ['release', 'out', 'in', 'rack', 'ready'] as const) expect(near(at, k[name]), `${id} ${name}`).toBe(true);
      // 끝난 뒤로 넘치는 소리가 없다
      expect(Math.max(...at), id).toBeLessThan(k.dur);
    }
  });

  it('펌프는 당긴 뒤 PUMP_TIME 에 밀어 닫고, 산탄 한 발은 곧바로 걸린다', () => {
    const pump = starts();
    (SOUNDS.reload_pump as SoundDef).render(pump.ctx as unknown as BaseAudioContext, pump.ctx.createGain() as unknown as AudioNode, 0);
    expect(near(pump.at, 0)).toBe(true);
    expect(near(pump.at, PUMP_TIME)).toBe(true);
    const shell = starts();
    (SOUNDS.reload_shell as SoundDef).render(shell.ctx as unknown as BaseAudioContext, shell.ctx.createGain() as unknown as AudioNode, 1);
    expect(Math.max(...shell.at)).toBeLessThan(0.1);
  });

  it('단계 소리는 0초에 걸리고(앞선 쓸림 없음), 다음 단계 전에 끝난다', () => {
    for (const cue of Object.keys(RELOAD_CUES) as ReloadCueId[]) {
      const steps = reloadStepsOf(cue);
      steps.forEach((st, i) => {
        const id = reloadStepSound(cue, st.step, 'conventional');
        expect(id, `${cue} ${st.step}`).not.toBeNull();
        const { ctx, at } = starts();
        (SOUNDS[id as SoundId] as SoundDef).render(ctx as unknown as BaseAudioContext, ctx.createGain() as unknown as AudioNode, 0);
        expect(Math.min(...at), id as string).toBeGreaterThanOrEqual(0);
        expect(near(at, 0), id as string).toBe(true);
        const next = steps[i + 1]?.at ?? RELOAD_CUES[cue].dur;
        expect(Math.max(...at), id as string).toBeLessThan(next - st.at);
      });
    }
  });
});

describe('장전 단계 이벤트 → 장전음 (결정 73, 12.12)', () => {
  const squad = [{ id: 'a', state: 'active', ammo: 0, magazine: 30, reloading: true, reloadTime: 0.8, tier: 'conventional', weapon: 'rifle', x: 0, y: 0 }];
  const run = (events: unknown[]) => ({ phase: 'playing', time: 1, tick: 60, squad, events }) as unknown as RunView;

  it('단계마다 그 단계 소리를 speed 배율로 내고, 탄띠 걸기·충전처럼 긴 소리는 대원 key 로 끊을 수 있다', () => {
    const d = new RunAudioDirector();
    const out = d.update(run([]), [
      { step: 'in', index: 0, x: 0, y: 0, cue: 'mag', tier: 'conventional', speed: 2 },
      { step: 'feed', index: 1, x: 0, y: 0, cue: 'belt', tier: 'conventional', speed: 1 },
      { step: 'rack', index: 2, x: 0, y: 0, cue: 'cell', tier: 'laser', speed: 3 },
    ]);
    expect(out.sounds.map((x) => [x.id, x.rate, x.key])).toEqual([
      ['reload_mag_in', 2, undefined],
      ['reload_belt_feed', 1, 'reload:1'],
      ['reload_cell_rack', 2, 'reload:2'], // 재생 배율은 최대 2
    ]);
  });

  it('stop 이면 그 대원의 이어지던 소리를 끊는다', () => {
    const out = new RunAudioDirector().update(run([]), [{ step: 'stop', index: 4, cue: 'belt', speed: 1 }]);
    expect(out.sounds).toEqual([]);
    expect(out.stops).toEqual(['reload:4']);
  });

  it('산탄: 밀어 넣기 → 다 들어감 → 펌프. 에너지 산탄은 한 발 충전음만', () => {
    const ids = (tier: string) =>
      new RunAudioDirector()
        .update(run([]), (['push', 'shell', 'push', 'shell', 'pump'] as const).map((step) => ({ step, index: 0, cue: 'shell', tier, speed: 1 })))
        .sounds.map((x) => x.id);
    expect(ids('conventional')).toEqual(['reload_shell_push', 'reload_shell', 'reload_shell_push', 'reload_shell', 'reload_pump']);
    expect(ids('pulse')).toEqual(['reload_cell_shell', 'reload_cell_shell']);
  });

  it('단계 이벤트를 받으면 장전 시작에 통째 장전음을 내지 않는다 (두 번 울리지 않게). 빈 탄창 격발음은 그대로', () => {
    const start = [{ type: 'soldierReload', index: 0, kind: 'rifle', duration: 0.8 }];
    const old = new RunAudioDirector().update(run(start)).sounds.map((x) => x.id);
    const now = new RunAudioDirector().update(run(start), []).sounds.map((x) => x.id);
    expect(old).toContain('reload_mag');
    expect(now).not.toContain('reload_mag');
    expect(now).toContain('dry_fire');
  });

  it('산탄총 장전도 단계 이벤트가 있으면 탄 수로 추정한 한 발·펌프 소리를 내지 않는다', () => {
    const d = new RunAudioDirector();
    const sg = [{ id: 'a', state: 'active', ammo: 0, magazine: 2, reloading: true, reloadTime: 0.4, tier: 'conventional', weapon: 'shotgun', x: 0, y: 0 }];
    const at = (time: number, ammo: number, reloading: boolean, events: unknown[]) =>
      d.update({ phase: 'playing', time, tick: 0, squad: [{ ...sg[0], ammo, reloading }], events } as unknown as RunView, []).sounds.map((x) => x.id);
    const all = [
      ...at(0, 0, true, [{ type: 'soldierReload', index: 0, kind: 'shotgun', duration: 0.4 }]),
      ...at(0.5, 1, true, []),
      ...at(1, 2, false, []),
    ];
    expect(all.filter((id) => id.startsWith('reload_') && id !== 'reload_radio')).toEqual([]);
  });
});

describe('지휘소 요격 연출 소리 (결정 88)', () => {
  const ids = ['scan_sweep', 'contact_blip', 'scramble', 'intercept_approach', 'intercept_engage', 'signal_lost'] as const;

  it('요청한 길이를 지키고, 위험 경보(alert)로 다루지 않는다', () => {
    const dur: Record<(typeof ids)[number], number> = { scan_sweep: 0.2, contact_blip: 0.6, scramble: 1.6, intercept_approach: 2.5, intercept_engage: 0.8, signal_lost: 0.75 };
    for (const id of ids) {
      const def: SoundDef = SOUNDS[id];
      expect(def.dur, id).toBe(dur[id]);
      expect(def.alert ?? false, id).toBe(false);
      expect(def.policy.maxVoices, id).toBe(1); // 편대 수만큼 불러도 겹치지 않는다
    }
    expect((SOUNDS.scan_sweep as SoundDef).duck).toBeUndefined(); // 되풀이 소리가 음악을 흔들지 않게
  });

  it('cue 에 key 를 주면 stopCue 로 끊을 수 있고, 모르는 이름은 무시한다', () => {
    const game = new GameAudio();
    const play = vi.spyOn(game.engine, 'play').mockReturnValue(true);
    const stop = vi.spyOn(game.engine, 'stop').mockReturnValue(true);
    game.cue('scan_sweep');
    game.cue('intercept_approach', 'intercept');
    game.cue('no_such_sound', 'intercept');
    game.stopCue('intercept');
    expect(play.mock.calls).toEqual([
      ['scan_sweep', undefined],
      ['intercept_approach', { key: 'cue:intercept' }],
    ]);
    expect(stop.mock.calls).toEqual([['cue:intercept']]);
  });
});

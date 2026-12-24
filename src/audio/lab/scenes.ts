// 측정·미리 듣기용 장면 대본 (결정 52): 게임을 돌리지 않고도 장면마다 같은 이벤트 흐름을 만든다.
// 실제 연출(RunAudioDirector·AirAudioDirector)에 그대로 넣으므로, 매핑·발음 제한·믹싱까지 게임과 같은 경로로 소리가 난다.
// 경보(alerts)는 넣은 렌더와 뺀 렌더를 비교해 "많은 소리 속에서 들리는가"를 잰다.
import type { AirView } from '../airMap';
import type { AudioEventLike, RunView, SoldierView } from '../eventMap';

/** 고정 시드 난수 (mulberry32) */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 소리 ID 마다 따로 흐르는 고정 시드 난수 (엔진 흔들기용) */
export function seededPerId(seed: number): (id?: string) => number {
  const streams = new Map<string, () => number>();
  return (id = '') => {
    let r = streams.get(id);
    if (!r) {
      let h = seed >>> 0;
      for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
      streams.set(id, (r = seeded(h)));
    }
    return r();
  };
}

export interface SceneFrame {
  /** 앱 화면 모드 (GameAudio.setMode) */
  mode: string;
  run?: RunView;
  air?: AirView;
  /** 화면 사건 소리 (audio.cue) */
  cues?: string[];
  /** 장소 (환경음) */
  site?: string;
}

export interface SceneDef {
  id: string;
  label: string;
  seconds: number;
  /** 경보 [시각, 설명]. 측정 창은 시각부터 ALERT_WINDOW 초 */
  alerts: readonly (readonly [number, string])[];
  /** t 초의 한 프레임. withAlerts=false 면 경보 이벤트를 뺀다 */
  frame(t: number, dt: number, rng: () => number, withAlerts: boolean): SceneFrame;
}

export const ALERT_WINDOW = 1.2;

type Weapon = 'rifle' | 'shotgun' | 'mg' | 'sniperRifle';

interface GroundParams {
  shooters: readonly { weapon: Weapon; tier: string; rate: number }[];
  enemies: number;
  hitsPerSec: number;
  killsPerSec: number;
  /** 폭발 간격(초), 0 이면 없음 */
  explosionEvery: number;
  site: string;
}

/** 이벤트 시각이 이번 프레임 [t, t+dt) 안인가 */
const at = (t: number, dt: number, when: number): boolean => when >= t && when < t + dt;

/** 평균 rate(초당) 의 이벤트 수를 이번 프레임에 몇 개 낼지 */
function count(rate: number, dt: number, rng: () => number): number {
  const exp = rate * dt;
  let n = Math.floor(exp);
  if (rng() < exp - n) n++;
  return n;
}

function squadOf(p: GroundParams, t: number): SoldierView[] {
  return p.shooters.map((s, i) => ({
    x: Math.cos(i * 1.05) * 60,
    y: Math.sin(i * 1.05) * 60,
    state: 'active',
    bleed: 40,
    tier: s.tier,
    id: `s${i}`,
    weapon: s.weapon,
    spin: s.weapon === 'mg' ? Math.min(1, (t % 12) / 1.5) : 0,
    reloading: false,
    ammo: 10,
    magazine: 30,
  }));
}

/** 지상 전투 한 프레임의 기본 이벤트 (사격·명중·처치·폭발) */
function groundEvents(p: GroundParams, t: number, dt: number, rng: () => number): AudioEventLike[] {
  const ev: AudioEventLike[] = [];
  const around = (r: number): { x: number; y: number } => {
    const a = rng() * Math.PI * 2;
    const d = r * (0.3 + rng() * 0.7);
    return { x: Math.cos(a) * d, y: Math.sin(a) * d };
  };
  p.shooters.forEach((s, i) => {
    // 12초마다 2.5초 장전 (사격 쉼)
    const phase = (t + i * 1.7) % 12;
    if (phase > 9.5) return;
    for (let k = count(s.rate, dt, rng); k > 0; k--) {
      ev.push({ type: 'soldierFired', index: i, x: Math.cos(i * 1.05) * 60, y: Math.sin(i * 1.05) * 60, kind: s.weapon, tracer: s.weapon === 'mg' && rng() < 0.33 });
    }
  });
  const kinds = ['chaser', 'runner', 'brute'];
  for (let k = count(p.hitsPerSec, dt, rng); k > 0; k--) ev.push({ type: 'enemyHit', ...around(500), kind: kinds[Math.floor(rng() * 3)] });
  for (let k = count(p.killsPerSec, dt, rng); k > 0; k--) ev.push({ type: 'enemyKilled', ...around(500), kind: kinds[Math.floor(rng() * 3)] });
  if (p.explosionEvery > 0 && Math.floor(t / p.explosionEvery) !== Math.floor((t + dt) / p.explosionEvery)) {
    ev.push({ type: 'explosion', ...around(400), radius: 60 + rng() * 90 } as AudioEventLike);
  }
  return ev;
}

function groundScene(id: string, label: string, seconds: number, p: GroundParams, alerts: readonly (readonly [number, AudioEventLike, string])[], extra?: (t: number, dt: number) => { events?: AudioEventLike[]; run?: Partial<RunView> }): SceneDef {
  return {
    id,
    label,
    seconds,
    alerts: alerts.map(([when, , note]) => [when, note] as const),
    frame(t, dt, rng, withAlerts) {
      const events = groundEvents(p, t, dt, rng);
      if (withAlerts) for (const [when, e] of alerts) if (at(t, dt, when)) events.push(e);
      const x = extra?.(t, dt);
      if (x?.events) events.push(...x.events);
      const run: RunView = {
        events,
        phase: 'playing',
        time: t + 60,
        player: { x: 0, y: 0 },
        squad: squadOf(p, t),
        enemies: { length: p.enemies },
        boss: null,
        balance: { run: { bossTime: 600 } },
        ...x?.run,
      };
      return { mode: 'run', run, site: p.site };
    },
  };
}

const SIX: GroundParams['shooters'] = [
  { weapon: 'rifle', tier: 'laser', rate: 3 },
  { weapon: 'rifle', tier: 'conventional', rate: 3 },
  { weapon: 'mg', tier: 'conventional', rate: 6 },
  { weapon: 'shotgun', tier: 'laser', rate: 1.2 },
  { weapon: 'sniperRifle', tier: 'pulse', rate: 0.7 },
  { weapon: 'rifle', tier: 'pulse', rate: 3 },
];

export const SCENES: readonly SceneDef[] = [
  {
    id: 'title',
    label: '타이틀',
    seconds: 40,
    alerts: [],
    frame: () => ({ mode: 'title' }),
  },
  {
    id: 'base',
    label: '기지 (버튼·완료음)',
    seconds: 40,
    alerts: [[20, '연구 완료']],
    frame: (t, dt, rng, withAlerts) => {
      const cues: string[] = [];
      if (rng() < dt / 3) cues.push('ui_click');
      if (withAlerts && at(t, dt, 20)) cues.push('research_done');
      return { mode: 'base', cues, site: 'base' };
    },
  },
  {
    id: 'command',
    label: '지휘소 (경보·보고)',
    seconds: 40,
    alerts: [
      [12, '비행체 탐지'],
      [26, '월간 보고'],
    ],
    frame: (t, dt, rng, withAlerts) => {
      const cues: string[] = [];
      if (rng() < dt / 4) cues.push('ui_tab');
      if (withAlerts && at(t, dt, 12)) cues.push('alarm_ufo');
      if (withAlerts && at(t, dt, 26)) cues.push('theme_report');
      return { mode: 'command', cues, site: 'command' };
    },
  },
  groundScene(
    'ground-early',
    '지상 초반 (4명·적 20)',
    40,
    { shooters: SIX.slice(0, 4), enemies: 20, hitsPerSec: 6, killsPerSec: 0.8, explosionEvery: 0, site: 'city' },
    [
      [15, { type: 'eliteSpawned', x: 300, y: -200 }, '정예 출현'],
      [28, { type: 'soldierReload', index: 1, kind: 'rifle', duration: 2, x: 0, y: 0 }, '장전 무전'],
    ],
  ),
  groundScene(
    'ground-heavy',
    '지상 격전 (6명·적 300)',
    45,
    { shooters: SIX, enemies: 300, hitsPerSec: 40, killsPerSec: 6, explosionEvery: 5, site: 'city' },
    [
      [10, { type: 'eliteSpawned', x: 300, y: -200 }, '정예 출현'],
      [18, { type: 'soldierReload', index: 1, kind: 'rifle', duration: 2, x: 0, y: 0 }, '장전 무전'],
      [26, { type: 'soldierDowned', index: 3, x: 40, y: 30 }, '대원 쓰러짐'],
      [34, { type: 'radio', text: '증원 접근' } as AudioEventLike, '무전'],
    ],
  ),
  groundScene(
    'boss',
    '보스전 (HP 100→10%)',
    60,
    { shooters: SIX, enemies: 120, hitsPerSec: 30, killsPerSec: 3, explosionEvery: 7, site: 'alien' },
    [
      [8, { type: 'bossTelegraph' }, '보스 예고 1'],
      [30, { type: 'bossTelegraph' }, '보스 예고 2'],
      [50, { type: 'bossTelegraph' }, '보스 예고 3'],
    ],
    (t, dt) => {
      const hp = Math.max(0.1, 1 - (t / 60) * 0.9);
      const events: AudioEventLike[] = [];
      if (at(t, dt, 0.5)) events.push({ type: 'bossSpawned' });
      for (const w of [9, 31, 51]) if (at(t, dt, w)) events.push({ type: 'bossDash' });
      return { events, run: { boss: { alive: true, hp: hp * 1000, maxHp: 1000 } as RunView['boss'] } };
    },
  ),
  groundScene(
    'extraction',
    '탈출 (요청→접근→엄호 사격→착륙·마감→이륙)',
    60,
    { shooters: SIX.slice(0, 5), enemies: 160, hitsPerSec: 22, killsPerSec: 3, explosionEvery: 9, site: 'crash' },
    [
      [5, { type: 'extractionCalled', x: 0, y: 0, cause: 'objective' } as AudioEventLike, '탈출 요청'],
      [20, { type: 'dropshipLanded', x: 200, y: 0 }, '착륙'],
    ],
    (t, dt) => {
      // 5초 요청 → 20초 착륙 → 40초 탑승 마감·이륙 → 이후 떠남
      const tick = Math.round(t * 60);
      const phase = t < 5 ? null : t < 20 ? 'inbound' : t < 40 ? 'landed' : t < 48 ? 'departing' : 'gone';
      const events: AudioEventLike[] = [];
      if (at(t, dt, 5.2)) events.push({ type: 'dropshipInbound', x: 200, y: 0, cause: 'objective', arriveIn: 15 } as AudioEventLike);
      if (t >= 10 && t < 40 && t % 1.25 < 0.95) events.push({ type: 'coverShot', x: 200, y: 0 }); // 엄호 사격 (결정 99): 드르륵 쏘고 쉰다
      for (const b of [30, 33, 36, 38]) if (at(t, dt, b)) events.push({ type: 'soldierBoarded', index: 0, x: 200, y: 0, carried: -1 });
      if (at(t, dt, 40)) events.push({ type: 'dropshipTakeoff', x: 200, y: 0, boarded: 4, left: 0 } as AudioEventLike);
      const dropship = phase ? ({ phase, arriveTick: 20 * 60, waitUntilTick: 40 * 60 } as RunView['dropship']) : null;
      return { events, run: { dropship, tick } as Partial<RunView> };
    },
  ),
  {
    id: 'air',
    label: '공중전 (교전→격화→최후)',
    seconds: 45,
    alerts: [
      [12, '선체 경고'],
      [24, '군집 접근'],
      [38, '보스 예고'],
    ],
    frame: (t, dt, rng, withAlerts) => {
      const ev: AudioEventLike[] = [];
      for (let k = count(6, dt, rng); k > 0; k--) ev.push({ type: 'weaponFired', weapon: 'air-cannon', x: 0, y: 0 });
      if (Math.floor(t / 1.4) !== Math.floor((t + dt) / 1.4)) ev.push({ type: 'weaponFired', weapon: 'air-missile', x: 0, y: 0 });
      for (let k = count(4, dt, rng); k > 0; k--) ev.push({ type: 'escortHit', x: (rng() - 0.5) * 800, y: 0 });
      for (let k = count(1.2, dt, rng); k > 0; k--) ev.push({ type: 'escortKilled', kind: 'rusher', x: (rng() - 0.5) * 800, y: 0 });
      if (Math.floor(t / 2.5) !== Math.floor((t + dt) / 2.5)) ev.push({ type: 'hangarOpen', x: 300, y: -200 });
      if (Math.floor((t - 0.9) / 2.5) !== Math.floor((t + dt - 0.9) / 2.5) && t > 1) ev.push({ type: 'hangarLaunch', x: 300, y: -200, kind: 'rusher' });
      const burst = t % 4;
      if (burst < 0.5 && Math.floor(burst / 0.12) !== Math.floor((burst + dt) / 0.12)) ev.push({ type: 'turretFire', x: 300, y: -200 });
      if (Math.floor(t / 3.1) !== Math.floor((t + dt) / 3.1)) ev.push({ type: 'roll', x: 0, y: 0 });
      if (withAlerts) {
        if (at(t, dt, 12)) ev.push({ type: 'hullWarning' });
        if (at(t, dt, 24)) ev.push({ type: 'swarmIncoming' });
        if (at(t, dt, 38)) ev.push({ type: 'bossTelegraph', x: 300, y: -200 });
      }
      const stage = t < 18 ? 'engage' : t < 34 ? 'escalate' : 'final';
      if (at(t, dt, 18) || at(t, dt, 34)) ev.push({ type: 'stageChanged' });
      const boosting = t % 10 > 7;
      if (at(t, dt, Math.floor(t / 10) * 10 + 7)) ev.push({ type: 'boost', on: true });
      const air: AirView = { events: ev, phase: 'playing', time: t, craft: [{ x: 0, y: 0, boosting, alive: true }], escorts: { length: 12 }, boss: {}, stage };
      return { mode: 'air', air };
    },
  },
];

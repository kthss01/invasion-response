// 규칙 개편(18 문서)의 새 소리: 분대 고유 스킬, 지휘 명령과 승계.
// 이벤트마다 알맞은 소리가 하나씩만 나는지, 같은 순간의 이벤트들이 겹쳐 울리지 않는지 본다. 음색은 귀 대신 측정으로 확인한다(작업 일지 29차)
import { describe, expect, it } from 'vitest';
import { AudioEngine, MIX, type EngineDeps } from '../src/audio/engine';
import { ORDER_SOUND, RunAudioDirector, SQUAD_SKILL_SOUND, type AudioEventLike, type RunView, type SoldierView } from '../src/audio/eventMap';
import { SOUNDS, type SoundDef, type SoundId } from '../src/audio/sounds';
import { COMMAND_ORDER_LIST } from '../src/content/commandOrders';
import { SQUAD_SPECIALTIES } from '../src/content/squadSpecialties';

function squadOf(...s: Partial<SoldierView>[]): SoldierView[] {
  return s.map((p) => ({ x: 0, y: 0, state: 'active', bleed: 40, stabilized: false, tier: 'conventional', ...p }));
}
const view = (p: Partial<RunView> = {}): RunView => ({ events: [], phase: 'playing', time: 10, player: { x: 0, y: 0 }, enemies: [], boss: null, squad: squadOf({}, {}), ...p });
const sounds = (events: AudioEventLike[], p: Partial<RunView> = {}) => new RunAudioDirector().update(view({ events, ...p })).sounds;
const ids = (events: AudioEventLike[], p: Partial<RunView> = {}): SoundId[] => sounds(events, p).map((s) => s.id);
const def = (id: SoundId): SoundDef => SOUNDS[id];

describe('분대 고유 스킬의 소리 (18 문서 3절)', () => {
  it('여섯 분대가 저마다 다른 소리로 시작하고, 파동·번개는 덧소리를 내지 않는다', () => {
    const all = SQUAD_SPECIALTIES.map((s) => ids([{ type: 'squadSkill', id: s.id, x: 0, y: 0 }]));
    for (const one of all) expect(one).toHaveLength(1);
    expect(new Set(all.map(([id]) => id)).size).toBe(6);
    expect(Object.keys(SQUAD_SKILL_SOUND).sort()).toEqual(SQUAD_SPECIALTIES.map((s) => s.id).sort());
    expect(ids([{ type: 'squadSkill', id: 'breach', x: 0, y: 0 }, { type: 'squadWave', x: 0, y: 0 }, { type: 'squadWave', x: 0, y: 0 }])).toEqual(['squad_breach']);
    expect(ids([{ type: 'squadSkill', id: 'storm', x: 0, y: 0 }, { type: 'squadArc', points: [0, 0, 9, 9] }])).toEqual(['squad_storm']);
  });

  it('경보 길로 나가 전투음에 묻히지 않고, 덕킹은 신호 동안만 걸려 뒤따르는 포탄·지뢰·일제 사격을 누르지 않는다', async () => {
    for (const id of Object.values(SQUAD_SKILL_SOUND)) {
      expect(def(id).alert, id).toBe(true);
      expect(def(id).policy.priority, id).toBe(3);
      expect(def(id).hold!, id).toBeLessThanOrEqual(0.35); // 가장 이른 뒤따름(합동 사격)이 0.35초 뒤
    }
    const { e, ctx } = await engine();
    e.play('squad_battery');
    expect(e.duckState.sfxDb).toBe(-MIX.alertBodyDb);
    ctx.currentTime = 0.4; // 첫 포탄은 0.6초 뒤에 떨어진다
    expect(e.duckState.sfxDb).toBe(0);
  });

  it('포탄과 지뢰는 전술 폭발의 간격에 걸리지 않고, 넓은 지뢰는 낮고 크게', () => {
    const d = new RunAudioDirector();
    const got = d.update(view({ events: [{ type: 'tacticBlast', src: 'missile', x: 0, y: 0 }, { type: 'tacticBlast', src: 'squadShell', x: 0, y: 0 }, { type: 'tacticBlast', src: 'squadMine', x: 0, y: 0, radius: 60 }] })).sounds;
    expect(got.map((s) => s.id)).toEqual(['chain_pop', 'squad_shell', 'squad_mine']);
    const [big] = sounds([{ type: 'tacticBlast', src: 'squadMine', x: 0, y: 0, radius: 120 }]);
    expect(big.rate!).toBeLessThan(1);
    expect(big.gain!).toBeGreaterThan(1);
    // 포격 지원 아홉 발(0.14초 간격)이 모두 울린다
    expect(def('squad_shell').policy.minInterval).toBeLessThan(0.14);
    expect(def('squad_shell').policy.maxVoices * 0.14).toBeGreaterThan(def('squad_shell').dur);
  });

  it('합동 사격은 한 발마다 높아지고 마지막 발이 크다', () => {
    const shot = (n: number) => sounds([{ type: 'squadVolley', shot: n, of: 3 }])[0];
    expect([1, 2, 3].map((n) => shot(n).id)).toEqual(['squad_volley', 'squad_volley', 'squad_volley']);
    expect(shot(2).rate!).toBeGreaterThan(shot(1).rate!);
    expect(shot(3).gain!).toBeGreaterThan(shot(2).gain ?? 1);
  });
});

describe('지휘 명령과 승계의 소리 (18 문서 4절)', () => {
  it('여섯 명령이 저마다 다른 소리를 하나씩 낸다', () => {
    const all = COMMAND_ORDER_LIST.map((o) => ids([{ type: 'commandOrder', id: o.id, x: 0, y: 0 }]));
    for (const one of all) expect(one).toHaveLength(1);
    expect(new Set(all.map(([id]) => id)).size).toBe(6);
    expect(Object.keys(ORDER_SOUND).sort()).toEqual(COMMAND_ORDER_LIST.map((o) => o.id).sort());
  });

  it('지휘 공백은 지휘하던 대원이 쓰러질 때 한 번, 수송기에 타서 비면 내지 않는다', () => {
    const d = new RunAudioDirector();
    const at = (index: number, handover: number) => d.update(view({ command: { index, handover } })).sounds.map((s) => s.id);
    expect(at(0, 0)).toEqual([]);
    expect(at(-1, 3)).toEqual(['command_lost']);
    expect(at(-1, 2.9)).toEqual([]);
    expect(at(1, 0)).toEqual([]); // 대행 소리는 commandHandover 가 낸다
    expect(at(-1, 0)).toEqual([]);
    d.reset();
    expect(at(-1, 3)).toEqual([]); // 새 작전은 앞 작전의 지휘관을 잊는다
  });

  it('대행은 작은 무전음, 원래 분대장의 복귀는 호각과 금관. 이어받을 대원이 없으면 조용하다', () => {
    expect(ids([{ type: 'commandHandover', to: 1, back: false, x: 0, y: 0 }])).toEqual(['command_acting']);
    expect(ids([{ type: 'commandHandover', to: 0, back: true, x: 0, y: 0 }])).toEqual(['command_back']);
    expect(ids([{ type: 'commandHandover', to: -1, back: false, x: 0, y: 0 }])).toEqual([]);
    expect(ids([{ type: 'orderMoved', index: 0, x: 0, y: 0 }])).toEqual(['ability_mark']);
    expect(ids([{ type: 'orderHeld', index: 0, x: 0, y: 0 }])).toEqual(['order_held']);
    expect(def('order_held').policy.maxVoices).toBe(1);
  });
});

/** 덕킹 시간을 보는 가장 작은 가짜 오디오 */
async function engine(): Promise<{ e: AudioEngine; ctx: { currentTime: number } }> {
  const param = () => ({ value: 1, setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (more: object = {}) => ({ connect: <T>(n: T): T => n, disconnect() {}, ...more });
  const ctx = {
    currentTime: 0,
    state: 'running',
    destination: node(),
    createGain: () => node({ gain: param() }),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createBufferSource: () => node({ playbackRate: param(), start() {}, stop() {} }),
    resume: () => Promise.resolve(),
  };
  const deps: EngineDeps = { createContext: () => ctx as unknown as AudioContext, renderer: () => async (d) => ({ duration: d.dur }) as AudioBuffer, store: null, limiter: { frameBudget: 10, totalVoices: 40 }, music: false };
  const e = new AudioEngine(deps);
  e.unlock();
  await e.whenReady();
  return { e, ctx };
}

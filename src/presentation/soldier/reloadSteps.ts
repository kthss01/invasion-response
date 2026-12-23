// 장전 단계 이벤트 (결정 73, 분대 설계 12.12): 대원의 장전 진행을 읽어 탄창 빠짐·끼움·노리쇠 같은 순간을 알린다.
// 그림(reloadMotion.ts)과 같은 진행 비율·시간표를 쓰므로 이 이벤트에 소리를 붙이면 동작과 맞물린다.
// 소형 장비를 쓰느라 장전이 멈추면 단계도 멈추고, 빨라지면 함께 빨라진다. 표시 전용: 런 상태를 읽기만 한다.
import { RELOAD_CUES, SHELL_PUSH, SHELL_TIME, reloadCueOf, reloadStepsOf, type ReloadCueId, type ReloadStep } from '../../content/reloadCues';
import { gunModeStats } from '../../simulation/gunStats';
import type { RunState, Soldier } from '../../simulation/state';

export interface ReloadStepEvent {
  readonly step: ReloadStep;
  /** 대원 번호와 자리 */
  readonly index: number;
  readonly x: number;
  readonly y: number;
  /** 동작 종류. shell = 한 발씩 넣는 총 */
  readonly cue: ReloadCueId | 'shell';
  readonly kind: Soldier['weapon'];
  readonly tier: Soldier['tier'];
  /** 기준 길이보다 몇 배 빠른가 (1 = 기준). 소리의 재생 배율로 쓴다 */
  readonly speed: number;
  /** 플레이어가 명령한 장전인가 */
  readonly manual: boolean;
}

interface Track {
  cue: ReloadCueId | 'shell';
  /** 지금 동작 하나의 진행 0~1 */
  p: number;
  /** 마지막으로 본 탄 수와 남은 장전 시간 */
  ammo: number;
  left: number;
  speed: number;
  manual: boolean;
  /** 손이 비지 않아 멈춘 동안 (stop 을 이미 알렸다) */
  held: boolean;
}

/** 장전을 이어 갈 수 없는 상태인가 (weapons.ts 가 장전을 멈추는 조건과 같다) */
const handsBusy = (s: Soldier): boolean => s.state !== 'active' || s.carrying >= 0 || s.itemBusy > 0;

const EPS = 1e-6;

export class ReloadSteps {
  private readonly tracks = new Map<number, Track>();
  private last = -1;

  /** 지난번 호출 뒤에 지나간 단계를 일어난 순서대로 돌려준다. 시뮬레이션을 진행한 프레임마다 한 번 부른다 */
  update(state: RunState): ReloadStepEvent[] {
    if (state.time < this.last) this.tracks.clear(); // 새 런
    const elapsed = this.last < 0 ? 0 : state.time - this.last;
    this.last = state.time;
    const out: ReloadStepEvent[] = [];
    for (const s of state.squad) {
      let t = this.tracks.get(s.index);
      const emit = (step: ReloadStep, tr: Track): void => {
        out.push({ step, index: s.index, x: s.x, y: s.y, cue: tr.cue, kind: s.weapon, tier: s.tier, speed: tr.speed, manual: tr.manual });
      };
      if (!s.reloading) {
        if (!t) continue;
        this.tracks.delete(s.index);
        this.finish(s, t, elapsed, (step) => emit(step, t as Track));
        continue;
      }
      if (handsBusy(s)) {
        if (t && !t.held) {
          t.held = true;
          emit('stop', t);
        }
        continue;
      }
      const perShell = gunModeStats(state.balance, s.gun, s.fireMode).reloadPerRound;
      const p = s.reloadTime > 0 ? Math.max(0, Math.min(1, 1 - s.reloadLeft / s.reloadTime)) : 1;
      // 한 프레임 사이에 끝나고 다시 시작했으면 새 장전이다
      if (!t || (!perShell && p < t.p - EPS)) {
        t = { cue: perShell ? 'shell' : reloadCueOf(s.weapon, s.tier), p: 0, ammo: s.ammo, left: s.reloadLeft, speed: 1, manual: s.reloadManual, held: false };
        this.tracks.set(s.index, t);
      }
      t.held = false;
      const base = t.cue === 'shell' ? SHELL_TIME : RELOAD_CUES[t.cue].dur;
      t.speed = s.reloadTime > 0 ? base / s.reloadTime : 1;
      if (t.cue === 'shell') {
        this.shells(t, s.ammo - t.ammo, (step) => emit(step, t as Track));
        if (t.p < SHELL_PUSH && p >= SHELL_PUSH) emit('push', t);
      } else this.pass(t.cue, t.p, p, (step) => emit(step, t as Track));
      t.p = p;
      t.ammo = s.ammo;
      t.left = s.reloadLeft;
    }
    return out;
  }

  /** (from, to] 사이의 단계 */
  private pass(cue: ReloadCueId, from: number, to: number, emit: (step: ReloadStep) => void): void {
    const dur = RELOAD_CUES[cue].dur;
    for (const c of reloadStepsOf(cue)) if (c.at / dur > from + EPS && c.at / dur <= to + EPS) emit(c.step);
  }

  /** 다 들어간 탄 n 발. 첫 발은 이미 밀어 넣는 중이었을 수 있다 */
  private shells(t: Track, n: number, emit: (step: ReloadStep) => void): void {
    for (let i = 0; i < n; i++) {
      if (t.p < SHELL_PUSH) emit('push');
      emit('shell');
      t.p = 0;
    }
  }

  /** 장전이 끝났거나 끊겼다. 끝나자마자 쏘면 탄 수만으로는 알 수 없어 남아 있던 시간도 함께 본다 */
  private finish(s: Soldier, t: Track, elapsed: number, emit: (step: ReloadStep) => void): void {
    const ranOut = !handsBusy(s) && t.left <= elapsed + EPS;
    if (t.cue !== 'shell') {
      if (s.ammo > t.ammo || ranOut) this.pass(t.cue, t.p, 1, emit);
      else if (!t.held) emit('stop');
      return;
    }
    const loaded = Math.max(s.ammo - t.ammo, ranOut && t.ammo + 1 >= s.magazine ? 1 : 0);
    this.shells(t, loaded, emit);
    if (t.ammo + loaded >= s.magazine) emit('pump');
    else if (!t.held) emit('stop');
  }
}

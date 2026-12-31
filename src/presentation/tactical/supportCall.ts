// 본부 지원 단추 (19 문서 4절, 결정 108): 전술 바 왼쪽 끝. 남은 시간을 늘 보이고, 준비되면 누르거나 F 키로 먼저 부른다.
// 가만히 두면 조건이 맞을 때 저절로 나간다. 한 분대로 나간 작전에서만 보인다. 값이 바뀔 때만 DOM 을 고친다.
import './supportCall.css';
import { findSquadEmblem } from '../../content/squads';
import { findSquadSpecialty, type SquadSpecialtyId } from '../../content/squadSpecialties';
import { supportBlock, type SupportBlock } from '../../simulation/squadSkill';
import type { RunState } from '../../simulation/state';
import { audio } from '../../audio';
import { skillIcon } from '../hud/squadPlate';

/** 부르는 키. 이동·장비·장전(R)·탈출(X)·바로 던지기(Q·E)·미니맵(V)·소리(M)와 겹치지 않는다 */
export const SUPPORT_KEY = 'KeyF';

export interface SupportCallModel {
  id: SquadSpecialtyId;
  name: string;
  color: string;
  /** 남은 시간(초, 올림). 0 이면 준비됨 */
  left: number;
  /** 준비된 비율 0~1 */
  ready: number;
  block: SupportBlock | null;
  uses: number;
  title: string;
}

export function supportCallModel(state: RunState): SupportCallModel | null {
  const run = state.squadSkill;
  const def = findSquadSpecialty(run?.id);
  if (!run || !def) return null;
  const left = Math.ceil(run.cooldownLeft - 1e-9);
  const rank = ['Ⅰ', 'Ⅱ', 'Ⅲ'][run.rank - 1];
  return {
    id: def.id,
    name: def.skill.name,
    color: findSquadEmblem(state.launch.squadPlan?.emblem)?.color ?? '#d6ebff',
    left,
    ready: run.cooldownMax > 0 ? Math.max(0, Math.min(1, 1 - run.cooldownLeft / run.cooldownMax)) : 1,
    block: supportBlock(state),
    uses: run.uses,
    title: [`본부 지원: ${def.skill.name} ${rank}`, def.skill.ranks[run.rank - 1], ...(state.walls ? [`실내: ${def.skill.indoor}`] : []), `${def.skill.when} 저절로 나간다. 준비되면 먼저 부를 수 있다`, '단축키 F'].join('\n'),
  };
}

const DENIED: Record<SupportBlock, string> = { cooldown: '본부 지원을 준비하는 중이다', noEnemy: '지원을 부를 적이 가까이에 없다', noSquad: '지원을 부를 대원이 없다' };

/** 부를 수 없는 까닭 한 줄 */
export function supportDenied(m: Pick<SupportCallModel, 'left'> | null, reason: SupportBlock): string {
  return reason === 'cooldown' && m ? `${DENIED.cooldown} (${m.left}초)` : DENIED[reason];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export class SupportCall {
  readonly root = el('button', 'support-call hidden');
  private readonly face = el('span', 'supcall-face');
  private readonly veil = el('i', 'supcall-veil');
  private readonly count = el('b', 'supcall-count');
  private readonly name = el('b', 'supcall-name');
  private readonly note = el('span', 'supcall-note');
  private sig = '';
  private look = '';
  private veilAt = -1;
  private wasReady = false;

  constructor(onCall: () => void) {
    this.root.type = 'button';
    this.root.tabIndex = -1;
    const text = el('span', 'supcall-text');
    text.append(this.name, this.note);
    this.root.append(this.face, text, el('kbd', '', 'F'));
    this.root.addEventListener('click', onCall);
  }

  reset(): void {
    this.sig = this.look = '';
    this.veilAt = -1;
    this.wasReady = false;
  }

  update(state: RunState): void {
    const m = supportCallModel(state);
    const look = m ? `${m.id}|${m.color}|${m.title}|${state.squad.length <= 4}` : '';
    if (look !== this.look) {
      this.look = look;
      this.root.classList.toggle('hidden', !m);
      if (m) {
        this.root.classList.toggle('compact', state.squad.length > 4);
        this.root.style.setProperty('--squad', m.color);
        this.face.replaceChildren(skillIcon(m.id, m.color, false), skillIcon(m.id, m.color, true), this.veil, this.count);
        this.name.textContent = m.name;
        this.root.title = m.title;
      }
    }
    if (!m) return;
    const veil = Math.round((1 - m.ready) * 40) / 40;
    if (veil !== this.veilAt) {
      this.veilAt = veil;
      this.veil.style.height = `${veil * 100}%`;
    }
    const mode = m.block === null ? 'ready' : m.block === 'cooldown' ? 'cooling' : 'waiting';
    const sig = `${mode}|${m.left}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.root.dataset.mode = mode;
    this.count.textContent = m.left > 0 ? String(m.left) : '';
    this.note.textContent = mode === 'cooling' ? `${m.left}초 뒤` : mode === 'ready' ? '지금 부르기' : '적을 기다리는 중';
    this.root.setAttribute('aria-label', `본부 지원 ${m.name}, ${this.note.textContent}`);
    const ready = m.left === 0;
    if (ready && !this.wasReady && m.uses + state.time > 1) audio.cue('item_ready');
    this.wasReady = ready;
  }
}

// 분대 이름판 (18 문서 2·3절, 검토 C4) [잠정]: 왼쪽 위 체력·전리품 상자(.bars) 안에 분대 표식, 이름, 누적 레벨, 고유 스킬과 쿨다운을 넣는다.
// 한 분대로 나간 작전(RunLaunch.squadPlan)에서만 보인다. 없으면 상자는 지금까지와 똑같다.
// 상자의 높이는 그대로다: 표식과 스킬 칸이 양옆에 서고, 체력 막대와 전리품 줄이 그 사이에 놓인다 (squadPlate.css).
// 전투 중의 "분대 레벨" 막대와 전술 칸은 바로 아래의 shift/shiftHud.ts 가 그대로 맡는다. 값이 바뀔 때만 DOM 을 고친다.
import './squadPlate.css';
import { squadPerks, SQUAD_LEVEL_MAX } from '../../content/squadLevels';
import { findSquadEmblem } from '../../content/squads';
import { findSquadSpecialty, type SquadSpecialtyId } from '../../content/squadSpecialties';
import type { RunState } from '../../simulation/state';
import { squadEmblem } from '../squads/emblem';

const RANK_MARK = ['Ⅰ', 'Ⅱ', 'Ⅲ'] as const;

export interface SquadPlateModel {
  name: string;
  emblem: string;
  /** 분대 표식 색 '#rrggbb' */
  color: string;
  /** 누적 레벨 1~10 */
  level: number;
  /** 정예 분대 (표식에 겹테두리) */
  elite: boolean;
  skill: {
    id: SquadSpecialtyId;
    /** "포병 사격 Ⅱ" */
    name: string;
    rank: 1 | 2 | 3;
    when: string;
    text: string;
    /** 준비된 비율 0~1. 1 이면 조건이 맞기를 기다린다 */
    ready: number;
    /** 이번 작전에서 나간 횟수 */
    uses: number;
  } | null;
}

/** 런 상태 → 이름판에 보일 값. 분대가 없는 런이면 null */
export function squadPlateModel(state: RunState): SquadPlateModel | null {
  const plan = state.launch.squadPlan;
  if (!plan) return null;
  const level = Math.min(SQUAD_LEVEL_MAX, Math.max(1, Math.floor(plan.level)));
  const def = findSquadSpecialty(plan.specialty);
  const run = state.squadSkill;
  return {
    name: plan.name,
    emblem: plan.emblem,
    color: findSquadEmblem(plan.emblem)?.color ?? '#d6ebff',
    level,
    elite: squadPerks(level).elite,
    skill:
      def && run
        ? {
            id: def.id,
            name: `${def.skill.name} ${RANK_MARK[run.rank - 1]}`,
            rank: run.rank,
            when: def.skill.when,
            text: def.skill.ranks[run.rank - 1],
            ready: run.cooldownMax > 0 ? Math.max(0, Math.min(1, 1 - run.cooldownLeft / run.cooldownMax)) : 1,
            uses: run.uses,
          }
        : null,
  };
}

/**
 * 고유 스킬 그림 (11×11, 자체 도안). # = 흰색, o = 분대 색.
 * 전술 아이콘(abilityIcons.ts tac*)과 같은 그림을 쓰면 바로 아래의 전술 칸과 헷갈려서 따로 그린다.
 */
const SKILL_ART: Record<SquadSpecialtyId, readonly string[]> = {
  // 포병 사격: 비스듬히 내리꽂는 포탄과 바닥의 과녁
  battery: ['........##.', '.......###.', '......###..', '.....##....', '...........', '..ooooooo..', '.o.......o.', 'o....#....o', '.o.......o.', '..ooooooo..', '...........'],
  // 무장 헬기 엄호: 옆에서 본 헬기 (긴 날개, 둥근 몸통, 꼬리, 썰매 다리)
  breach: ['...........', '.#########.', '.....#.....', '...oooo....', '..oo#ooo...', '..oooooooo#', '..oooooo..#', '...oooo....', '....#.#....', '..#######..', '...........'],
  // 공중 폭격: 위에서 본 삼각 날개 공격기와 떨어지는 폭탄 셋
  storm: ['.....#.....', '.....#.....', '....###....', '...#####...', '..#######..', '.#########.', '###..#..###', '....###....', '...........', '.o...o...o.', '.o...o...o.'],
  // 방어 진지: 쌓은 모래주머니 위의 기관총
  sapper: ['...........', '......####.', '##########.', '......####.', '.....#..#..', '...........', '..ooo.ooo..', '..ooo.ooo..', '...........', 'ooo.ooo.ooo', 'ooo.ooo.ooo'],
  // 보급 투하: 낙하산에 매달린 상자
  frost: ['...#####...', '..#######..', '.#########.', '.#.#.#.#.#.', '.#...#...#.', '..#..#..#..', '...#.#.#...', '....ooo....', '...ooooo...', '...ooooo...', '...ooooo...'],
  // 드론 떼: 네 날개의 쿼드콥터
  drill: ['...........', '.oo.....oo.', 'oooo...oooo', '.oo#...#oo.', '....#.#....', '....###....', '....###....', '....#.#....', '.oo#...#oo.', 'oooo...oooo', '.oo.....oo.'],
};

/** 스킬 그림 캔버스. dim 이면 쿨다운 중의 어두운 그림 (filter 를 쓰지 않으려고 따로 굽는다) */
export function skillIcon(id: SquadSpecialtyId, color: string, dim: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 11;
  c.className = dim ? 'off' : 'on';
  c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d')!;
  SKILL_ART[id].forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      g.fillStyle = dim ? (ch === '#' ? '#c3ccd4' : '#6f7c86') : ch === '#' ? '#ffffff' : color;
      g.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}

/** 분대 색을 어두운 바탕에 섞은 색 (스킬 칸 안쪽의 채움). 반투명 덮개를 쓰지 않으려고 미리 섞는다 */
function dimOf(hex: string): string {
  const mix = (i: number, base: number): number => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.34 + base * 0.66);
  return `rgb(${mix(1, 16)}, ${mix(3, 26)}, ${mix(5, 32)})`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class SquadPlate {
  /** display: contents 라 자식들이 .bars 의 격자에 바로 놓인다 */
  readonly root = el('div', 'squad-plate hidden');
  private emblemBox = el('div', 'sp-emblem');
  private name = el('b', 'sp-name');
  private level = el('span', 'sp-level');
  private skill = el('div', 'sp-skill');
  /** 차오르는 테와, 같은 높이로 차는 안쪽의 어두운 채움 */
  private fill = el('i', 'sp-fill');
  private inner = el('i', 'sp-inner');
  private face = el('span', 'sp-face');
  private pips = el('span', 'sp-pips');
  private shown = { key: '', ready: -1, uses: 0, on: false };

  constructor() {
    this.root.setAttribute('role', 'group');
    const title = el('div', 'sp-title');
    title.append(this.name);
    this.skill.append(this.fill, this.face, this.pips);
    this.skill.setAttribute('role', 'img');
    this.root.append(this.emblemBox, title, this.skill);
  }

  update(state: RunState): void {
    const m = squadPlateModel(state);
    const host = this.root.parentElement;
    if (!!m !== this.shown.on) {
      this.shown.on = !!m;
      this.root.classList.toggle('hidden', !m);
      host?.classList.toggle('plated', !!m);
    }
    if (!m) {
      this.shown.key = '';
      return;
    }
    const key = `${m.name}|${m.emblem}|${m.level}|${m.skill?.id ?? ''}|${m.skill?.rank ?? 0}`;
    if (key !== this.shown.key) {
      this.shown.key = key;
      this.shown.ready = -1;
      this.shown.uses = m.skill?.uses ?? 0;
      // 분대 색은 아래의 분대 레벨 칸까지 닿게 왼쪽 묶음(.hud-left)에 둔다
      const box = (host?.parentElement ?? this.root).style;
      box.setProperty('--squad', m.color);
      box.setProperty('--squad-dim', dimOf(m.color));
      const emblem = findSquadEmblem(m.emblem);
      this.emblemBox.replaceChildren(...(emblem ? [squadEmblem(emblem.id)] : []), this.level);
      this.emblemBox.classList.toggle('elite', m.elite);
      this.name.textContent = m.name;
      this.level.textContent = `누적 ${m.level}`;
      this.level.title = `누적 레벨 ${m.level}`;
      this.root.setAttribute('aria-label', `${m.name}, 누적 레벨 ${m.level}${m.skill ? `, 고유 스킬 ${m.skill.name}` : ''}`);
      this.skill.classList.toggle('hidden', !m.skill);
      if (m.skill) {
        this.face.replaceChildren(this.inner, skillIcon(m.skill.id, m.color, false), skillIcon(m.skill.id, m.color, true));
        this.pips.replaceChildren(...[1, 2, 3].map((r) => el('i', r <= m.skill!.rank ? 'on' : '')));
        this.skill.title = `${m.skill.name} — ${m.skill.when}: ${m.skill.text}`;
        this.skill.setAttribute('aria-label', this.skill.title);
      }
    }
    const s = m.skill;
    if (!s) return;
    // 차오르는 테: 준비된 만큼 아래에서 위로 분대 색이 찬다 (2.5% 단위)
    const ready = Math.round(s.ready * 40) / 40;
    if (ready !== this.shown.ready) {
      this.shown.ready = ready;
      this.fill.style.height = `${ready * 100}%`;
      this.inner.style.height = `${ready * 100}%`;
      this.skill.classList.toggle('ready', ready >= 1);
    }
    if (s.uses > this.shown.uses) this.flash(m.color);
    this.shown.uses = s.uses;
  }

  /** 스킬이 나간 순간: 스킬 칸이 희게 번쩍이고, 대원 카드의 테가 분대 색으로 잠깐 켜진다 (검토 C5). 배경색과 테두리 색만 움직인다 */
  private flash(color: string): void {
    this.skill.animate([{ backgroundColor: '#ffffff' }, { backgroundColor: color, offset: 0.4 }, { backgroundColor: '#0b1215' }], { duration: 600, easing: 'ease-out' });
    this.emblemBox.animate([{ backgroundColor: '#ffffff' }, { backgroundColor: '#0b1215' }], { duration: 400, easing: 'ease-out' });
    for (const card of document.querySelectorAll('.squad-bar .sb-card')) card.animate([{ outlineColor: color, outlineWidth: '3px' }, { outlineColor: color, outlineWidth: '1px' }], { duration: 450, easing: 'ease-out' });
  }
}

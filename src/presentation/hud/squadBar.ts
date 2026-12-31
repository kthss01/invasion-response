// 작전 중 분대 초상화 HUD (결정 29, docs/design/02-squad-system.md 11.1) — 화면 상단 한 줄 대원 카드.
// 카드: 절차 생성 초상(병과 색 테두리, 기지 화면과 같은 soldierPortrait — 대원마다 얼굴, 체력 상태·강화에 따라 다시 그림),
// 이름·별명, 계급장, 병과 표식, HP·탄창 막대,
// 능력 아이콘(쿨다운 원형 진행), 소형 장비 재사용 시간, 이번 작전 처치 수.
// 상태: 피격 번쩍, 쓰러짐 흑백 + 출혈 초, 업힘(업은 대원), 전사 검은 띠·인식표, 장전 띠, 분대장 표식, 툴팁.
// 지휘하는 대원의 카드에는 지휘 명령 칸이 붙는다 (18 문서 4절): 흰 갈매기, 명령 그림, 다음 명령까지 차오르는 띠. 걸려 있는 동안 카드가 밝아진다.
// DOM 은 처음 한 번 만들고, 이후에는 값이 바뀐 부분만 고친다(매 프레임 재생성 금지).
import './squadBar.css';
import type { RunState } from '../../simulation/state';
import { soldierPortrait } from '../sprites';
import { dimIcon, greyPortrait } from './bakedTones';
import { portraitKey } from '../portrait/portrait';
import { BUFF_INFO } from '../squadBuffs';
import { abilityIconCanvas } from './abilityIcons';
import { takeSkillActs } from '../fx/skillPulse';
import { AMMO_COLORS, AMMO_TAGS, PIP_OFF } from '../ammoPips';
import { renderCellBar } from './cellBar';
import { detectTrigger, snapshotOf, squadBarModel, type AbilityIcon, type AbilitySnapshot, type SquadBarMember } from './squadBarModel';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** 0.5% 단위로 반올림해, 바뀐 경우에만 너비를 고친다 */
function setWidth(node: HTMLElement, ratio: number, last: { v: number }): void {
  const v = Math.round(Math.max(0, Math.min(1, ratio)) * 200) / 2;
  if (v === last.v) return;
  last.v = v;
  node.style.width = `${v}%`;
}

function toggle(node: HTMLElement, cls: string, on: boolean): void {
  if (node.classList.contains(cls) !== on) node.classList.toggle(cls, on);
}

/** 계급장 (자체 표식): 사병 = 호박색 갈매기 1~3줄(이등병은 빈 줄), 장교 = 금색 사각 1~4개 */
function rankInsignia(rank: number, officer: boolean, title: string): HTMLElement {
  const b = el('span', `sb-rank${officer ? ' officer' : ''}`);
  b.title = title;
  b.setAttribute('aria-label', title);
  const n = officer ? rank - 3 : Math.max(1, rank);
  for (let i = 0; i < n; i++) b.append(el('i', rank === 0 ? 'none' : undefined));
  return b;
}

interface CardRefs {
  id: string;
  root: HTMLDivElement;
  portraitBox: HTMLDivElement;
  /** 지금 그려 둔 초상의 키 (체력 상태·강화가 바뀔 때만 다시 그린다) */
  portraitKey: string;
  bleed: HTMLSpanElement;
  /** 강화 배지 (초상 왼쪽 위) */
  buffs: HTMLSpanElement;
  buffKey: string;
  hpBar: HTMLElement;
  hpFill: HTMLElement;
  hpText: HTMLElement;
  ammoBar: HTMLDivElement;
  ammoPips: HTMLElement[];
  ammoText: HTMLElement;
  abilities: HTMLDivElement;
  abilityKey: string;
  abilityNodes: HTMLSpanElement[];
  abilityReady: number[];
  abilityExtra: string[];
  abilityPrev: (AbilitySnapshot | undefined)[];
  callout: HTMLDivElement;
  items: HTMLSpanElement;
  kills: HTMLSpanElement;
  band: HTMLDivElement;
  /** 지휘 명령 칸 (지휘하는 대원만 보인다) */
  order: HTMLSpanElement;
  orderFill: HTMLElement;
  orderKey: string;
  orderShown: string;
  // 마지막 값 (변경분만 갱신)
  last: { hp: number; hpW: { v: number }; life: string; band: string; ammoKey: string; itemsKey: string };
}

const STATE_CLASSES = ['downed', 'carried', 'dead', 'extracted'] as const;

export class SquadBar {
  readonly root: HTMLDivElement;
  private cards: CardRefs[] = [];
  private squadKey = '';
  /** 검증용: 마지막 update 에 걸린 시간(ms)과 DOM 쓰기 횟수 */
  lastUpdateMs = 0;
  /** 검증용: 감지한 능력 발동 수 */
  triggers = 0;
  /** 검증용: 새 행동으로 카드가 번쩍인 횟수 */
  acts = 0;
  writes = 0;

  constructor(host: HTMLElement) {
    this.root = el('div', 'squad-bar hidden');
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', '분대 상태');
    for (const [k, v] of Object.entries(AMMO_COLORS)) this.root.style.setProperty(`--ammo-${k}`, v);
    this.root.style.setProperty('--ammo-off', PIP_OFF);
    host.append(this.root);
    // 검증용 노출 (개발·E2E 빌드에서만)
    if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') (globalThis as unknown as { __slSquadBar: SquadBar }).__slSquadBar = this;
  }

  /** 런 중이면 상태를, 아니면 null 을 넘긴다 */
  update(state: RunState | null): void {
    const t0 = performance.now();
    const acted = takeSkillActs();
    if (!state) {
      toggle(this.root, 'hidden', true);
      return;
    }
    toggle(this.root, 'hidden', false);
    const model = squadBarModel(state);
    const key = model.map((m) => `${m.id}:${m.classId}:${m.role}`).join('|');
    if (key !== this.squadKey) this.rebuild(model, key);
    for (let i = 0; i < model.length; i++) this.updateCard(this.cards[i], model[i]);
    for (const i of acted) if (this.cards[i]) this.flashCard(this.cards[i]);
    toggle(this.root, 'ordered', model.some((m) => m.order !== null && m.order.active > 0)); // 명령이 걸려 있는 동안 모든 카드에 흰 테
    this.lastUpdateMs = performance.now() - t0;
  }

  private rebuild(model: readonly SquadBarMember[], key: string): void {
    this.squadKey = key;
    this.root.replaceChildren();
    this.cards = model.map((m) => this.buildCard(m));
    for (const c of this.cards) this.root.append(c.root);
  }

  private buildCard(m: SquadBarMember): CardRefs {
    const root = el('div', `sb-card cls-${m.classId}${m.role === 'mech' || m.role === 'psi' ? ` role-${m.role}` : ''}`);
    root.dataset.id = m.id;
    root.toggleAttribute('data-leader', m.leader);

    const portraitBox = el('div', 'sb-por');
    portraitBox.append(tonedPortrait(m));
    const lead = el('span', 'sb-lead');
    lead.title = '지휘 중';
    const cls = el('span', 'sb-cls', m.classShort);
    cls.title = m.className;
    const bleed = el('span', 'sb-bleed');
    const buffs = el('span', 'sb-buffs');
    portraitBox.append(lead, cls, bleed, buffs);

    const main = el('div', 'sb-main');
    const nameRow = el('div', 'sb-name');
    nameRow.append(rankInsignia(m.rank, m.officer, m.rankName), el('b', undefined, m.name));
    const sub = el('div', 'sb-sub', m.nickname ? `“${m.nickname}”` : m.rankName);
    const hp = el('div', 'sb-bar sb-hp');
    const hpFill = el('i');
    const hpText = el('span');
    hp.append(hpFill, hpText);
    const ammoBar = el('div', 'sb-bar sb-ammo');
    const ammoPips = Array.from({ length: m.ammo?.pips ?? 0 }, () => el('i')); // 전장 발밑 표시와 같은 칸 수
    const ammoText = el('span');
    ammoBar.append(...ammoPips, ammoText);
    main.append(nameRow, sub, hp, ammoBar);

    const foot = el('div', 'sb-foot');
    const order = el('span', 'sb-order hidden');
    const orderFill = el('i');
    order.append(orderFill, el('span', 'sb-chev'));
    const abilities = el('div', 'sb-abs');
    const items = el('span', 'sb-items');
    const kills = el('span', 'sb-kills');
    kills.title = '이번 작전 처치';
    foot.append(order, abilities, items, kills);

    const band = el('div', 'sb-band');
    const callout = el('div', 'sb-callout');
    const tip = el('div', 'sb-tip');
    tip.setAttribute('role', 'tooltip');
    root.append(portraitBox, main, foot, band, callout, tip);
    this.fillTip(tip, m);

    const card: CardRefs = {
      id: m.id,
      root,
      portraitBox,
      portraitKey: portraitKeyOf(m),
      bleed,
      buffs,
      buffKey: '',
      hpBar: hp,
      hpFill,
      hpText,
      ammoBar,
      ammoPips,
      ammoText,
      abilities,
      abilityKey: '',
      abilityNodes: [],
      abilityReady: [],
      abilityExtra: [],
      abilityPrev: [],
      callout,
      items,
      kills,
      band,
      order,
      orderFill,
      orderKey: '',
      orderShown: '',
      last: { hp: m.hp, hpW: { v: -1 }, life: '', band: '', ammoKey: '', itemsKey: '' },
    };
    return card;
  }

  /** 툴팁: 계급·병과·무기, 능력 설명 (정적 정보라 카드 만들 때 한 번) */
  private fillTip(tip: HTMLElement, m: SquadBarMember): void {
    tip.replaceChildren();
    tip.append(el('b', undefined, `${m.rankName} ${m.name}${m.nickname ? ` “${m.nickname}”` : ''}`));
    tip.append(el('div', 'sb-tip-sub', `${m.className} · ${m.weaponName}${m.leader ? ' · 분대장' : ''}`));
    if (m.command) tip.append(el('div', 'sb-tip-cmd', m.command));
    for (const a of m.abilities) {
      const row = el('div', 'sb-tip-ab');
      row.append(el('em', undefined, a.name), document.createTextNode(` ${a.description}`));
      tip.append(row);
    }
    if (m.abilities.length === 0) tip.append(el('div', 'sb-tip-sub', '보유 능력 없음'));
  }

  private updateHpBar(c: CardRefs, m: SquadBarMember): void {
    setWidth(c.hpFill, m.hp / Math.max(1, m.maxHp), c.last.hpW);
    const hpRatio = m.hp / Math.max(1, m.maxHp);
    // 위급(30% 미만)은 공용 위기 색 --c-risk (결정 52), 초상 위급 표정과 같은 기준
    toggle(c.hpFill, 'mid', hpRatio <= 0.5 && hpRatio >= 0.3);
    toggle(c.hpFill, 'low', hpRatio < 0.3);
    setText(c.hpText, `${Math.ceil(m.hp)}`);
  }

  private updateCard(c: CardRefs, m: SquadBarMember): void {
    // 체력 상태(반창고·피 흘림·쓰러짐·전사)나 강화가 바뀌면 초상을 다시 그린다 (원본 그림은 캐시)
    const pk = portraitKeyOf(m);
    if (pk !== c.portraitKey) {
      c.portraitKey = pk;
      c.portraitBox.querySelector('canvas')?.replaceWith(tonedPortrait(m));
      this.writes++;
    }
    // 강화 배지 (12.10): 야전 지휘 십자·전투 자극제 화살표·사기 진작 갈매기
    const bk = m.buffs.join(',');
    if (bk !== c.buffKey) {
      c.buffKey = bk;
      toggle(c.root, 'buffed', m.buffs.length > 0);
      c.buffs.replaceChildren(
        ...m.buffs.map((b) => {
          const n = el('i', `sb-buff b-${b}`);
          n.title = `${BUFF_INFO[b].name}: ${BUFF_INFO[b].description}`;
          return n;
        }),
      );
      c.buffs.title = m.buffs.map((b) => BUFF_INFO[b].name).join(' · ');
      this.writes++;
    }
    const r = c.root;
    if (m.life !== c.last.life) {
      // 재기·생명선: 쓰러졌던 대원이 일어나면 초록으로 번쩍
      if (m.life === 'active' && (c.last.life === 'downed' || c.last.life === 'carried')) {
        r.animate([{ backgroundColor: 'rgba(108, 240, 138, 0.7)' }, { backgroundColor: 'rgba(108, 240, 138, 0)' }], { duration: 600, easing: 'ease-out' });
        this.showCallout(c, '재기!', 'revive');
      }
      for (const s of STATE_CLASSES) toggle(r, s, m.life === s);
      c.last.life = m.life;
      this.writes++;
    }
    toggle(r, 'leader', m.leader);
    this.updateOrder(c, m);

    // 피격 번쩍임: HP 가 줄면 짧게 붉게
    if (m.hp < c.last.hp - 0.01 && m.life === 'active') {
      r.animate([{ backgroundColor: 'rgba(255, 70, 90, 0.75)' }, { backgroundColor: 'rgba(255, 70, 90, 0)' }], { duration: 260, easing: 'ease-out' });
      this.writes++;
    }
    c.last.hp = m.hp;

    // 체력 칸 규칙(설계 17)이면 막대와 숫자 대신 칸과 보호막
    if (m.shield !== null) {
      if (renderCellBar(c.hpBar, m.hp, m.maxHp, m.shield)) this.writes++;
    } else this.updateHpBar(c, m);

    // 탄창: 시뮬레이션에 장전 필드가 없으면 막대를 숨긴다
    const a = m.ammo;
    const ammoKey = a ? `${a.ammo}/${a.filled}/${a.pips}/${a.state}` : 'none';
    if (ammoKey !== c.last.ammoKey) {
      c.last.ammoKey = ammoKey;
      this.writes++;
      toggle(c.ammoBar, 'hidden', !a);
      if (a) {
        const reloading = a.state === 'reloading';
        toggle(r, 'reloading', reloading);
        r.dataset.ammo = a.state;
        r.dataset.ammoTag = AMMO_TAGS[a.state];
        // 총을 바꿔 탄창 크기가 달라지면 칸을 다시 만든다
        if (c.ammoPips.length !== a.pips) {
          c.ammoPips = Array.from({ length: a.pips }, () => el('i'));
          c.ammoBar.replaceChildren(...c.ammoPips, c.ammoText);
        }
        c.ammoPips.forEach((n, i) => toggle(n, 'on', i < a.filled));
        setText(c.ammoText, reloading ? '장전' : `${a.ammo}`);
      } else {
        toggle(r, 'reloading', false);
        delete r.dataset.ammo;
        delete r.dataset.ammoTag;
      }
    }

    this.updateAbilities(c, m.abilities);

    const itemsKey = m.items.map((i) => `${i.id}:${i.left}`).join(',');
    if (itemsKey !== c.last.itemsKey) {
      c.last.itemsKey = itemsKey;
      c.items.replaceChildren(
        ...m.items.map((i) => {
          const n = el('span', `sb-item it-${i.id}${i.left > 0 ? ' used' : ''}`, i.left > 0 ? `${i.left}` : '✓');
          n.title = i.left > 0 ? `${i.name} 재사용까지 ${i.left}초` : `${i.name} 준비됨`;
          return n;
        }),
      );
      this.writes++;
    }
    setText(c.kills, `${m.kills}`);

    // 상태 띠·출혈 초
    let band = '';
    if (m.life === 'downed') band = m.mechDown ? m.mechDown : m.stabilized ? '쓰러짐 · 안정' : '쓰러짐';
    else if (m.life === 'carried') band = `업힘 · ${m.carrierName ?? ''}`;
    else if (m.life === 'dead') band = '전사';
    else if (m.life === 'extracted') band = '탈출';
    else if (m.carryingName) band = `업는 중 · ${m.carryingName}`;
    if (band !== c.last.band) {
      c.last.band = band;
      setText(c.band, band);
      toggle(c.band, 'on', band !== '');
      toggle(c.band, 'carry', m.life === 'active' && !!m.carryingName);
    }
    const bleeding = (m.life === 'downed' || m.life === 'carried') && !m.stabilized;
    setText(c.bleed, bleeding ? `${Math.ceil(m.bleedLeft)}` : '');
    toggle(c.bleed, 'critical', bleeding && m.bleedLeft < 10);
  }

  /** 지휘 명령 칸: 다음 명령까지는 왼쪽에서 차오르고, 걸려 있는 동안은 흰 칸이 남은 시간만큼 줄어든다 */
  private updateOrder(c: CardRefs, m: SquadBarMember): void {
    const o = m.order;
    const key = o ? `${o.id}|${o.acting ? 1 : 0}` : '';
    if (key !== c.orderKey) {
      c.orderKey = key;
      c.orderShown = '';
      toggle(c.order, 'hidden', !o);
      toggle(c.root, 'acting', !!o?.acting);
      c.order.querySelector('canvas')?.remove();
      if (o) {
        const icon = abilityIconCanvas(o.icon);
        if (icon) c.order.append(icon);
        c.order.title = `${o.acting ? '지휘 대행' : '지휘 명령'} · ${o.name} — ${o.text}`;
      }
      this.writes++;
    }
    if (!o) {
      toggle(c.root, 'ordering', false);
      return;
    }
    const on = o.active > 0;
    const w = Math.round((on ? o.active : o.ready) * 40) / 40;
    const shown = `${on ? 1 : 0}|${w}`;
    if (shown === c.orderShown) return;
    const was = c.orderShown.startsWith('1');
    c.orderShown = shown;
    c.orderFill.style.width = `${w * 100}%`;
    toggle(c.order, 'on', on);
    toggle(c.order, 'ready', !on && w >= 1);
    toggle(c.root, 'ordering', on);
    if (on && !was) {
      // 명령이 나간 순간: 카드가 희게 번쩍이고 명령 이름이 뜬다
      c.root.animate([{ backgroundColor: 'rgba(255, 255, 255, 0.8)' }, { backgroundColor: 'rgba(44, 58, 66, 0.92)' }], { duration: 420, easing: 'ease-out' });
      this.showCallout(c, `${o.name}!`, 'order');
    }
    this.writes++;
  }

  private updateAbilities(c: CardRefs, list: readonly AbilityIcon[]): void {
    const key = list.map((a) => a.id).join(',');
    if (key !== c.abilityKey) {
      c.abilityKey = key;
      c.abilityNodes = list.map((a) => {
        const n = el('span', `sb-ab ${a.kind}`);
        const icon = abilityIconCanvas(a.icon);
        if (icon) n.append(icon, dimIcon(icon, a.kind === 'perMission'));
        else n.append(el('b', undefined, a.glyph));
        n.append(el('small'));
        n.title = `${a.name}: ${a.description}`;
        return n;
      });
      c.abilityReady = list.map(() => -1);
      c.abilityExtra = list.map(() => '');
      c.abilityPrev = list.map(() => undefined);
      c.abilities.replaceChildren(...c.abilityNodes);
      this.writes++;
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const n = c.abilityNodes[i];
      // 발동 연출 (07 문서 9.2): 아이콘 번쩍, 작전당 횟수 능력이면 이름 문구. 카드 전체는 새 행동에만 번쩍인다 (flashCard)
      if (detectTrigger(c.abilityPrev[i], a)) {
        // 확대(transform) 대신 바깥 테두리: 아이콘을 별도 합성 층으로 떼지 않아 처음에도 끊기지 않는다
        n.animate([{ outline: '5px solid #ffffff' }, { outline: '0px solid #ffffff' }], { duration: 380, easing: 'ease-out' });
        flashIcon(n, 380);
        if (a.kind === 'perMission') this.showCallout(c, `${a.name}!`, 'ability');
        this.triggers++;
        this.writes++;
      }
      c.abilityPrev[i] = snapshotOf(a);
      if (a.ready !== null) {
        const q = Math.round(a.ready * 40) / 40;
        if (q !== c.abilityReady[i]) {
          // 준비되는 순간 밝게 번쩍
          if (q >= 1 && c.abilityReady[i] >= 0 && c.abilityReady[i] < 1) flashIcon(n, 300);
          c.abilityReady[i] = q;
          n.style.setProperty('--cd', `${q * 360}deg`);
          toggle(n, 'ready', q >= 1);
          this.writes++;
        }
      }
      // 작전당 횟수·쌓임 숫자, 지속 효과 빛남
      const num = a.uses !== null ? `${a.uses}` : a.stacks > 0 ? `${a.stacks}` : '';
      // 최대 중첩(선봉 10, 가속 사격 3단계)이면 숫자를 금색으로, 중첩 중이면 지속 효과처럼 빛남 (결정 54)
      const maxed = a.stackMax > 0 && a.stacks >= a.stackMax;
      const lit = a.activeLeft > 0 || (a.stackMax > 0 && a.stacks > 0);
      const extra = `${num}|${lit ? 1 : 0}|${a.uses === 0 ? 1 : 0}|${maxed ? 1 : 0}`;
      if (extra !== c.abilityExtra[i]) {
        c.abilityExtra[i] = extra;
        setText(n.lastElementChild as HTMLElement, num);
        toggle(n, 'active', lit);
        toggle(n, 'spent', a.uses === 0);
        toggle(n, 'maxed', maxed);
        this.writes++;
      }
    }
  }

  /** 새 행동 (19 문서 10절): 카드와 초상화가 병과 색으로 크게 번쩍인다. 전장의 번쩍임, 큰 표식과 같은 순간이다 */
  private flashCard(c: CardRefs): void {
    const base = '0 2px 0 #000';
    c.root.animate(
      [
        { boxShadow: `0 0 0 5px #ffffff, 0 0 0 7px var(--cls), ${base}`, backgroundColor: 'var(--cls)' },
        { boxShadow: `0 0 0 5px var(--cls), 0 0 0 7px var(--cls), ${base}`, offset: 0.2 },
        { boxShadow: `0 0 0 0 var(--cls), 0 0 0 0 var(--cls), ${base}`, backgroundColor: 'rgba(6, 11, 13, 0.82)' },
      ],
      { duration: 900, easing: 'ease-out' },
    );
    c.portraitBox.animate([{ backgroundColor: 'rgba(255, 255, 255, 0.85)' }, { backgroundColor: 'rgba(255, 255, 255, 0)' }], { duration: 450, easing: 'ease-out', pseudoElement: '::after' });
    this.acts++;
    this.writes++;
  }

  /** 카드 아래 짧은 문구 (작전당 1회 능력 발동, 재기) */
  private showCallout(c: CardRefs, text: string, kind: 'ability' | 'revive' | 'order'): void {
    c.callout.textContent = text;
    c.callout.className = `sb-callout ${kind}`;
    c.callout.animate(
      [
        // 투명도 대신 크기로 나타났다 접힌다 (opacity 연출은 처음 쓸 때 화면이 끊긴다)
        { visibility: 'visible', transform: 'translate(-50%, -4px) scale(0.7)' },
        { visibility: 'visible', transform: 'translate(-50%, 0) scale(1.1)', offset: 0.1 },
        { visibility: 'visible', transform: 'translate(-50%, 0) scale(1)', offset: 0.9 },
        { visibility: 'visible', transform: 'translate(-50%, 0) scale(1, 0)' },
      ],
      { duration: 1800, easing: 'ease-out' },
    );
    this.writes++;
  }
}

/** 쓰러지거나 업힌 대원과 전사한 대원의 초상 밝기. 나머지는 원래 색 */
const toneOf = (m: SquadBarMember): number | null => (m.life === 'dead' ? 0.45 : m.life === 'downed' || m.life === 'carried' ? 0.75 : null);
const portraitKeyOf = (m: SquadBarMember): string => `${portraitKey(m.classId, m.tier, m.portrait)}|${toneOf(m) ?? ''}`;

function tonedPortrait(m: SquadBarMember): HTMLCanvasElement {
  const src = soldierPortrait(m.classId, m.tier, m.portrait);
  const tone = toneOf(m);
  return tone === null ? src : greyPortrait(src, tone, m.life === 'dead');
}

/** 능력 아이콘을 희게 번쩍인다. filter 나 opacity 를 움직이면 처음 쓸 때 화면이 끊겨서 덮개(squadBar.css .sb-ab::after)의 배경색만 바꾼다 */
function flashIcon(icon: HTMLElement, duration: number): void {
  icon.animate([{ backgroundColor: 'rgba(255, 255, 255, 0.65)' }, { backgroundColor: 'rgba(255, 255, 255, 0)' }], { duration, easing: 'ease-out', pseudoElement: '::after' });
}

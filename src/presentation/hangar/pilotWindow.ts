// 파일럿 창 (결정 89): 복무 기록과 비행 특기. 얼굴·계급장·숙련·전적은 왼쪽, 특기 고르기와 최근 출격은 오른쪽이다.
// 특기는 되돌릴 수 없으므로 한 번 누르면 확인을 묻고, 한 번 더 눌러야 정해진다.
import '../loadout/loadout.css';
import './craftWindow.css';
import './pilotWindow.css';
import { josa } from '../../core/josa';
import { PILOT_SKILL_EFFECT } from '../../content/aircraft';
import { PERK_RANKS, PILOT_PERK_PAIRS } from '../../content/pilotPerks';
import { PILOT_SKILL_NAMES, PILOT_SKILL_ORDER } from '../../content/pilots';
import { UFO_NAMES } from '../../content/ufos';
import { META_ERROR_TEXT, choosePerk, pendingPerkRanks, type CampaignState } from '../../meta';
import type { PilotRecord, PilotSortie } from '../../squad/contract';
import { pilotStatusText, rankName } from '../air/pilotText';
import { button, el } from '../base/viewParts';
import { pilotPortraitCanvas } from '../portrait/portrait';
import { pilotTone, progressText, xpBar } from './pilotCard';
import { pilotRankBadge } from './rankBadge';
import { wrapTab } from './wrapTab';

const OUTCOME: Record<PilotSortie['outcome'], string> = { shotDown: '격추', escaped: '놓침', aborted: '철수', lost: '전멸' };
/** 창에 보이는 최근 출격 수 */
const LOG_SHOWN = 6;

const SKILL_NOTE = {
  aim: `피해 +${Math.round(PILOT_SKILL_EFFECT.aimDamage * 100)}%`,
  maneuver: `기동 +${PILOT_SKILL_EFFECT.maneuverAgility}, 회피 재사용 −${Math.round(PILOT_SKILL_EFFECT.maneuverRoll * 100)}%`,
  composure: `받는 피해 −${PILOT_SKILL_EFFECT.composureReduction * 100}%`,
} as const;

export interface PilotWindowHooks {
  onChange(c: CampaignState): void;
  /** 이 파일럿이 모는 기체의 창으로 */
  openCraft?(interceptorId: string): void;
  closed?(pilotId: string): void;
}

export class PilotWindow {
  private readonly root: HTMLDivElement;
  private c: CampaignState | null = null;
  private id = '';
  private armed: string | null = null;
  private last: { text: string; tone: 'safe' | 'risk' | 'caution' } | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation(); // 뒤 화면의 단축키는 움직이지 않는다
    if (e.key === 'Escape') this.close();
    else if (e.key === 'PageUp' || e.key === 'PageDown') this.move(e.key === 'PageUp' ? -1 : 1);
    else if (e.key !== 'Tab' || !wrapTab(this.root, e.shiftKey)) return;
    e.preventDefault();
  };

  constructor(
    host: HTMLElement,
    private readonly hooks: PilotWindowHooks,
  ) {
    this.root = el('div', 'loadout-overlay pilot-overlay hidden');
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(c: CampaignState, pilotId: string): void {
    if (!c.pilots.some((p) => p.id === pilotId)) return;
    this.c = c;
    this.id = pilotId;
    this.armed = null;
    this.last = null;
    if (!this.visible) window.addEventListener('keydown', this.onKey, true);
    this.root.classList.remove('hidden');
    this.render();
    this.focus('.pw-perk.open, .lo-close');
  }

  update(c: CampaignState): void {
    if (!this.visible || c === this.c) return;
    this.c = c;
    this.render();
  }

  close(notify = true): void {
    if (!this.visible) return;
    this.root.classList.add('hidden');
    this.root.replaceChildren();
    window.removeEventListener('keydown', this.onKey, true);
    if (notify) this.hooks.closed?.(this.id);
  }

  private focus(selector: string): void {
    (this.root.querySelector(selector) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private move(step: 1 | -1): void {
    const list = this.c?.pilots ?? [];
    if (list.length < 2) return;
    this.id = list[(list.findIndex((p) => p.id === this.id) + step + list.length) % list.length].id;
    this.armed = null;
    this.last = null;
    this.render();
  }

  private pick(p: PilotRecord, perkId: string, name: string): void {
    if (this.armed !== perkId) {
      this.armed = perkId;
      this.last = { tone: 'caution', text: `「${name}」${josa(name, '을')} 고르면 되돌릴 수 없다. 한 번 더 누르면 정한다` };
      return this.render();
    }
    this.armed = null;
    const r = choosePerk(this.c!, p.id, perkId);
    this.last = r.ok ? { tone: 'safe', text: `${p.callsign}: 「${name}」 특기를 익혔다` } : { tone: 'risk', text: META_ERROR_TEXT[r.error] };
    if (r.ok) {
      this.c = r.campaign;
      this.hooks.onChange(r.campaign);
    }
    this.render();
  }

  private render(): void {
    const c = this.c;
    const p = c?.pilots.find((x) => x.id === this.id);
    if (!c || !p) return this.close();
    const at = document.activeElement as HTMLElement | null;
    const inside = at !== null && this.root.contains(at);
    const back = !inside ? null : at.dataset.perk ? `[data-perk="${at.dataset.perk}"]` : `.${[...at.classList].join('.')}`;
    const craft = c.interceptors.find((i) => i.id === p.interceptorId);
    const win = el('section', 'loadout-window pilot-window ui-modal', undefined, { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${p.callsign} ${p.name} 복무 기록` });

    const head = el('header', 'lo-head');
    const who = el('div', 'lo-who');
    const h2 = el('h2');
    h2.append(`${p.callsign} · ${p.name}`, pilotRankBadge(p.rank), el('span', `ui-tag ${pilotTone(p)}`, pilotStatusText(p)));
    who.append(h2, el('p', 'lo-status', `요격기 파일럿 · ${rankName(p.rank)} · ${craft ? `${craft.name} 조종` : '배치된 기체 없음'}`));
    const nav = el('div', 'lo-nav');
    if (c.pilots.length > 1) nav.append(button('◀ 이전 파일럿', () => this.move(-1), 'ui-btn lo-prev'), button('다음 파일럿 ▶', () => this.move(1), 'ui-btn lo-next'));
    nav.append(button('닫기 (Esc)', () => this.close(), 'ui-btn ghost lo-close'));
    head.append(who, nav);

    const left = el('div', 'pw-left');
    const face = el('div', 'pw-face');
    face.append(pilotPortraitCanvas({ id: p.id, rank: p.rank, status: p.status }));
    const rank = el('div', 'pw-rank');
    rank.append(el('strong', undefined, rankName(p.rank)), xpBar(p), el('span', 'lo-note ui-num', progressText(p)));
    const skills = el('dl', 'pw-skills');
    for (const k of PILOT_SKILL_ORDER) {
      const row = el('div');
      const bar = el('dd', 'ui-num');
      const pips = el('span', 'pw-pips');
      for (let i = 0; i < PILOT_SKILL_EFFECT.max; i++) pips.append(el('i', i < p.skills[k] ? 'on' : undefined));
      bar.append(pips, String(p.skills[k]));
      row.title = `1점마다 ${SKILL_NOTE[k]}`;
      row.append(el('dt', undefined, PILOT_SKILL_NAMES[k]), bar);
      skills.append(row);
    }
    const record = el('dl', 'lo-stats');
    for (const [k, v] of [['출격', p.sorties], ['모선 격추', p.kills], ['작은 비행체 격추', p.escortKills], ['누적 경험', p.xp]] as const) {
      const row = el('div', 'lo-stat');
      row.append(el('dt', undefined, k), el('dd', 'ui-num', String(v)));
      record.append(row);
    }
    left.append(face, rank, skills, record);
    if (craft && this.hooks.openCraft) left.append(button(`${craft.name} 장비 보기`, () => {
      this.close(false);
      this.hooks.openCraft?.(craft.id);
    }, 'ui-btn pw-craft'));

    const right = el('div', 'pw-right');
    const title = el('div', 'lo-panel-head');
    const waiting = pendingPerkRanks(p);
    title.append(el('h3', undefined, '비행 특기'), el('span', waiting.length ? 'lo-note tone-caution' : 'lo-note', waiting.length ? `고를 수 있는 특기 ${waiting.length}개 — 둘 중 하나, 되돌릴 수 없다` : '계급이 오를 때 둘 중 하나를 고른다'));
    const perks = el('div', 'pw-perks');
    for (const r of PERK_RANKS) {
      const pair = PILOT_PERK_PAIRS[r];
      const open = waiting.includes(r);
      const row = el('div', `pw-perk-row${open ? ' open' : ''}`);
      row.append(el('span', 'pw-perk-rank', rankName(r)));
      for (const d of pair) {
        const have = p.perks?.includes(d.id) ?? false;
        const state = have ? '익힘' : open ? (this.armed === d.id ? '한 번 더 누르면 정한다' : '고를 수 있다') : p.rank < r ? `${rankName(r)} 계급에 열린다` : '고르지 않음';
        const b = button('', () => open && this.pick(p, d.id, d.name), `pw-perk${have ? ' have' : open ? ' open' : ' off'}${this.armed === d.id ? ' armed' : ''}`);
        b.dataset.perk = d.id;
        b.setAttribute('aria-pressed', String(have));
        if (!open) b.setAttribute('aria-disabled', 'true');
        b.append(el('strong', undefined, d.name), el('span', 'pw-perk-desc', d.desc), el('span', 'pw-perk-state', state));
        row.append(b);
      }
      perks.append(row);
    }
    const last = el('p', `lo-last${this.last ? ` tone-${this.last.tone}` : ''}`, this.last?.text ?? '', { role: 'status' });
    right.append(title, perks, last, el('h3', 'pw-log-title', '최근 출격'), sortieLog(p));

    const body = el('div', 'pw-body');
    body.append(left, right);
    win.append(head, body);
    this.root.replaceChildren(win);
    if (back) this.focus(back);
    if (inside && !this.root.contains(document.activeElement)) this.focus('.lo-close');
  }
}

function sortieLog(p: PilotRecord): HTMLElement {
  const log = (p.log ?? []).slice(0, LOG_SHOWN);
  if (log.length === 0) return el('p', 'lo-note', p.sorties > 0 ? '이 기능이 생기기 전의 출격은 합계로만 남아 있다.' : '아직 출격한 적이 없다.');
  const list = el('ul', 'pw-log');
  for (const s of log) {
    const li = el('li');
    li.append(
      el('span', 'ui-num', `${s.day + 1}일`),
      el('span', undefined, `${UFO_NAMES[s.ufoClass] ?? '비행체'} · ${s.craft || '요격기'}`),
      el('span', s.outcome === 'shotDown' ? 'tone-safe' : s.outcome === 'lost' ? 'tone-risk' : 'tone-caution', OUTCOME[s.outcome]),
      el('span', 'ui-num', `처치 ${s.escortKills} · 경험 +${s.xp}`),
      el('span', s.bailedOut ? 'tone-risk' : 'tone-safe', s.bailedOut ? '탈출' : s.promotedTo !== undefined ? `${rankName(s.promotedTo)} 진급` : ''),
    );
    list.append(li);
  }
  return list;
}

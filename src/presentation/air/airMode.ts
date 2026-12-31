// 공중전 화면 컨트롤러: 자체 캔버스·HUD·입력·고정 스텝 루프를 가진 독립 화면.
// 앱(app.ts) 상태 기계에 손대지 않고 위에 덮어 띄운다. 연결은 두 함수로 한다.
//   const run = startAirRun(launch, { onEnd: (report) => { ...메타 반영, run 은 이미 정리됨 } });
//   run.stop(); // 강제 종료(보고 없음)
// 화면이 떠 있는 동안 키 입력은 이 화면이 먼저 받고 아래 화면으로 전달하지 않는다.
import { abortAir, airRoll, createAirRun, fireMissile, setAirAim, setAirBoost, setAirInput, setWingOrder, skipAirCrash, stepAir, toggleMissileHold, useModule, type AirState } from '../../air/air';
import { airBotInput } from '../../air/bot';
import { applyBotInput } from '../../air/botRun';
import type { AirEvent } from '../../air/state';
import { airRepairAfter, WING_ORDERS, type WingOrder } from '../../content/aircraft';
import { AIR_RUN } from '../../content/airWaves';
import { DEBRIS_FIELDS, landingSite } from '../../content/ufos';
import { audio } from '../../audio';
import type { AirLaunch, AirReport } from '../../squad/contract';
import { AirRenderer } from './airRenderer';
import { opIconCanvas, resultArtCanvas, type ResultArtKind } from './resultArt';
import { wingBriefPanel } from './wingBrief';
import './air.css';

export interface AirRunOptions {
  /** 결과 화면에서 "확인"을 누르면 호출된다. 이때 화면은 이미 정리돼 있다 */
  onEnd: (report: AirReport) => void;
  /** 이벤트 구독 (사운드 등). 매 프레임 그 프레임에 생긴 이벤트를 넘긴다 */
  onEvents?: (events: readonly AirEvent[]) => void;
  /** 붙일 부모 요소 (기본 document.body) */
  parent?: HTMLElement;
  /** 결과 화면 없이 종료 즉시 onEnd (자동 진행·테스트용) */
  skipResult?: boolean;
  /** 주면 멈춘 채 편대 명령 안내를 먼저 보이고, 확인하면 부른 뒤 시작한다 (첫 편대 출격) */
  wingBrief?: () => void;
  /** 개발·검증용: 봇이 조종한다 */
  bot?: boolean;
}

export interface AirFrameMetrics {
  frame: number[];
  sim: number[];
  render: number[];
  droppedFrames: number;
}

export interface AirRunHandle {
  readonly state: AirState;
  readonly renderer: AirRenderer;
  /** 현재 화면: run | brief(첫 편대 안내) | paused | result | closed (런 안 레벨업은 없다, 결정 47) */
  readonly screen: string;
  pause(): void;
  resume(): void;
  /** 철수 (Esc 길게 누르기와 같다) */
  abort(): void;
  setBot(on: boolean): void;
  /** 강제 정리 (onEnd 호출 없음) */
  stop(): void;
  metrics: AirFrameMetrics | null;
  /** 게임 속도 배율 (기본 1, 테스트 모드만 바꾼다, 결정 40) */
  timeScale: number;
}

const MOVE: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
/** 편대 명령 키 (Digit1~3) */
const ORDER_KEYS: Record<string, WingOrder> = Object.fromEntries((Object.keys(WING_ORDERS) as WingOrder[]).map((id) => [`Digit${WING_ORDERS[id].key}`, id]));
/** 마우스를 이 시간(초) 동안 움직이지 않으면 자동 조준으로 돌아간다 (좌클릭을 누르고 있으면 계속 수동) */
const AIM_IDLE = 2.5;
const MAX_FRAME = 0.1;
const MAX_STEPS = 5;
const ABORT_HOLD = 1;

/** 결과 글. 격추는 떨어진 방식으로 나눈다: shotDown = 추락, brokeUp = 공중 폭파 (crashSite.breakup), landed = 불시착 (crashSite.landing) */
const OUTCOME_TEXT: Record<AirReport['outcome'] | 'brokeUp' | 'landed', { title: string; tone: string; desc: string }> = {
  shotDown: { title: '모선 격추', tone: 'good', desc: '추락 지점이 확인되었습니다. 회수 작전을 준비하십시오.' },
  brokeUp: { title: '모선 공중 폭파', tone: 'good', desc: '잔해가 넓게 흩어졌습니다. 조각을 거두는 작전을 준비하십시오.' },
  landed: { title: '모선 불시착', tone: 'good', desc: '거의 온전한 채로 내려앉았습니다. 승무원이 살아 있습니다. 강습 작전을 준비하십시오.' },
  escaped: { title: '접촉 상실 — 모선 이탈', tone: 'warn', desc: '교전 시간 안에 격추하지 못해 모선이 요격 범위를 벗어났습니다.' },
  aborted: { title: '요격 중단 — 철수', tone: 'warn', desc: '기체를 보존하고 귀환합니다.' },
  lost: { title: '요격기 격추됨', tone: 'bad', desc: '출격한 기체와 장착 부품을 모두 잃었습니다. 조종사는 비상 탈출했습니다.' },
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function startAirRun(launch: AirLaunch, opts: AirRunOptions): AirRunHandle {
  const parent = opts.parent ?? document.body;
  const root = el('div', 'air-root');
  const canvas = el('canvas', 'air-canvas');
  canvas.setAttribute('aria-label', '요격 공중전 화면');
  const overlay = el('div', 'air-overlay');
  root.append(canvas, overlay);
  parent.append(root);

  const state = createAirRun(launch);
  const renderer = new AirRenderer(canvas);
  renderer.resize();

  const held = new Set<string>();
  let screen: 'run' | 'brief' | 'paused' | 'result' | 'closed' = 'run';
  let bot = opts.bot ?? false;
  let accumulator = 0;
  let last = 0;
  let clock = 0;
  let escDownAt = -1;
  let raf = 0;
  // 마우스 조준 (결정 42)
  let mouseX = 0;
  let mouseY = 0;
  let mouseSeen = false;
  let mouseMovedAt = -1e9;
  let leftDown = false;
  const handle: AirRunHandle = {
    state,
    renderer,
    get screen() {
      return screen;
    },
    pause,
    resume,
    abort,
    setBot: (on: boolean) => {
      bot = on;
    },
    stop: () => close(),
    metrics: null,
    timeScale: 1,
  };

  // ─── 화면(DOM) ───
  function showPanel(panel: HTMLElement | null): void {
    overlay.replaceChildren();
    overlay.classList.toggle('active', panel !== null);
    if (panel) overlay.append(panel);
  }

  function renderPause(): void {
    const panel = el('div', 'air-panel air-pause');
    panel.append(el('div', 'air-kicker', '일시정지'), el('h2', undefined, `${state.ufo.name} 요격 중`));
    const row = el('div', 'air-actions');
    const go = el('button', 'air-btn air-primary', '계속 (Esc)');
    go.type = 'button';
    go.addEventListener('click', resume);
    const quit = el('button', 'air-btn', '철수 — 기체 보존');
    quit.type = 'button';
    quit.addEventListener('click', () => {
      resume();
      abort();
    });
    row.append(go, quit);
    panel.append(
      row,
      el('div', 'air-hint', '이동 WASD·방향키 · 회피 기동 Space·우클릭 · 부스트 Shift(누르고 있기) · 능동 모듈 Q / E'),
      el('div', 'air-hint', '무장은 자동 사격 · 마우스를 움직이면 그 방향으로 조준(좌클릭 유지 = 조준 고정, 2.5초 멈추면 자동 조준) · 철수 Esc 길게'),
      el('div', 'air-hint', '미사일은 스스로 고정해 쏜다 · 대형 미사일만 고정된 뒤 R · 적 미사일은 회피 기동으로 떨치거나 기관포로 격추 · 유인탄은 자동'),
      el('div', 'air-hint', `모선을 미사일로 끝내면 공중 폭파(잔해 회수), 포로 끝내면 추락(추락지 회수), 가끔 불시착(강습) · 미사일 보류·해제 T${launch.firstKill ? ' · 첫 격추는 언제나 추락한다' : ''}`),
      ...(state.wingSize > 1 ? (Object.keys(WING_ORDERS) as WingOrder[]).map((id) => el('div', 'air-hint', `편대 명령 ${WING_ORDERS[id].key} ${WING_ORDERS[id].name}: ${WING_ORDERS[id].desc}`)) : []),
    );
    showPanel(panel);
  }

  function renderResult(report: AirReport): void {
    const site = report.crashSite;
    const o = OUTCOME_TEXT[site?.breakup ? 'brokeUp' : site?.landing ? 'landed' : report.outcome];
    const panel = el('div', `air-panel air-result tone-${o.tone}`);
    // 맨 위의 그림 한 장: 떨어졌는지, 하늘에서 터졌는지, 놓쳤는지를 글보다 먼저 알린다. 자리 너비를 잰 뒤(showPanel 뒤) 채운다
    const artKind: ResultArtKind = site?.breakup ? 'breakup' : site?.landing ? 'landing' : report.outcome === 'shotDown' ? 'crash' : report.outcome;
    const artBox = el('div', 'air-art');
    panel.append(artBox, el('div', 'air-kicker', '요격 보고'), el('h2', undefined, o.title), el('p', 'air-desc', o.desc));
    if (site) {
      // 새로 생긴 작전을 지도 표식과 같은 그림으로 알린다
      const kind = site.breakup ? 'debris' : site.landing ? 'grounded' : 'crash';
      const name = { debris: '잔해 지대 회수', grounded: '불시착 강습', crash: '추락지 회수' }[kind];
      const op = el('div', `air-op op-${kind}`);
      const text = el('div');
      text.append(el('b', undefined, `새 작전 — ${name}`), el('span', undefined, `${site.expiresInHours}시간 안에 출동 · 지휘소 지도에 표시된다`));
      op.append(opIconCanvas(kind), text);
      panel.append(op);
    }
    const rec = launch.interceptor;
    // 편대면 기체별 표로 보이고, 한 대면 지금까지처럼 요약에 함께 적는다
    const crew = state.craft.slice().sort((a, b) => a.slot - b.slot);
    const solo = crew.length === 1;
    const repairText = (hull: number, max: number): string => {
      const r = airRepairAfter(hull, max);
      return r.status === 'rearming' ? '재무장 1일' : `수리 ${r.days}일`;
    };
    const lost = crew.filter((c) => !c.alive);
    if (report.outcome !== 'lost' && lost.length > 0) panel.append(el('p', 'air-desc', `${lost.map((c) => c.name).join(', ')} 손실. 조종사는 비상 탈출했습니다.`));
    const rows: [string, string][] = [
      ...(solo ? ([['기체', `${rec.name} (${crew[0].weapon.name}${crew[0].missile ? ` + ${crew[0].missile.name}` : ''})`]] as [string, string][]) : []),
      ['작은 비행체 처치', String(report.escortKills)],
      ['받은 피해', String(report.damageTaken)],
      ...(solo
        ? ([
            ['남은 내구', crew[0].alive ? `${report.hullAfter} / ${rec.hullMax}` : '손실'],
            ['정비', crew[0].alive ? repairText(report.hullAfter, rec.hullMax) : '—'],
          ] as [string, string][])
        : []),
      ['모선 HP', report.outcome === 'shotDown' ? '격추' : `${Math.round(report.bossHpFracAfter * 100)}% 남음`],
      ['교전 시간', `${Math.floor(report.timeSec / 60)}분 ${Math.floor(report.timeSec % 60)}초`],
    ];
    if (site?.breakup) rows.push(['잔해 회수 작전', `${site.expiresInHours}시간 안에 출동 · 합금 ${DEBRIS_FIELDS[site.ufoClass].alloy}`]);
    else if (site?.landing) rows.push(['불시착 강습 작전', `${site.expiresInHours}시간 안에 출동 · 합금 ${landingSite(site.ufoClass).alloy} · 부품 보존 100%`]);
    else if (site) rows.push(['추락지 회수 작전', `${site.expiresInHours}시간 안에 출동 · 부품 보존 ${Math.round(site.salvageFrac * 100)}%`]);
    const table = el('dl', 'air-stats');
    for (const [k, v] of rows) table.append(el('dt', undefined, k), el('dd', undefined, v));
    const ok = el('button', 'air-btn air-primary', '확인 (Enter)');
    ok.type = 'button';
    ok.addEventListener('click', () => finish(report));
    panel.append(table);
    if (!solo) {
      const total = crew.reduce((n, c) => n + c.stats.bossDamage, 0);
      const grid = el('table', 'air-crew');
      const head = el('tr');
      for (const h of ['기체', '조종', '처치', '모선 피해', '받은 피해', '남은 내구', '정비']) head.append(el('th', undefined, h));
      grid.append(head);
      for (const c of crew) {
        const tr = el('tr', c.alive ? undefined : 'lost');
        const share = total > 0 ? Math.round((c.stats.bossDamage / total) * 100) : 0;
        const cells = [`${c.slot + 1}. ${c.name}`, c.pilot?.callsign ?? '—', String(c.stats.escortKills), `${Math.round(c.stats.bossDamage)} (${share}%)`, String(Math.round(c.stats.damageTaken)), c.alive ? `${Math.round(c.hull)} / ${c.hullMax}` : '격추됨', c.alive ? repairText(c.hull, c.hullMax) : '손실'];
        for (const v of cells) tr.append(el('td', undefined, v));
        grid.append(tr);
      }
      panel.append(grid);
    }
    panel.append(ok);
    showPanel(panel);
    artBox.append(resultArtCanvas(artKind, artBox.clientWidth, `${o.title} 그림`));
  }

  // ─── 흐름 ───
  /** 편대 안내를 읽고 교전을 시작한다 */
  function startBriefed(): void {
    if (screen !== 'brief') return;
    screen = 'run';
    accumulator = 0;
    held.clear();
    showPanel(null);
    opts.wingBrief?.();
  }

  function pause(): void {
    if (screen !== 'run' || state.phase !== 'playing') return;
    screen = 'paused';
    held.clear();
    renderPause();
  }

  function resume(): void {
    if (screen !== 'paused') return;
    screen = 'run';
    accumulator = 0;
    showPanel(null);
  }

  function abort(): void {
    if (screen === 'result' || screen === 'closed') return;
    if (abortAir(state)) {
      if (screen === 'paused') screen = 'run';
      showPanel(null);
      renderer.banner('철수 — 귀환 경로로 이탈', 2);
    }
  }

  function syncPhase(): void {
    if (state.phase === 'ended') {
      if (screen !== 'result' && screen !== 'closed') {
        screen = 'result';
        held.clear();
        if (opts.skipResult) finish(state.report!);
        else renderResult(state.report!);
      }
    }
  }

  function finish(report: AirReport): void {
    close();
    opts.onEnd(report);
  }

  function close(): void {
    if (screen === 'closed') return;
    screen = 'closed';
    cancelAnimationFrame(raf);
    audio.setOverride(null); // 다시 앱 화면 모드를 따른다
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('mouseup', onMouseUp, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    root.remove();
  }

  // ─── 입력 ───
  function onKeyDown(e: KeyboardEvent): void {
    if (screen === 'closed') return;
    // 아래 화면(지상 앱)의 단축키가 함께 반응하지 않도록 여기서 멈춘다
    e.stopImmediatePropagation();
    if (e.code in MOVE || e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') e.preventDefault();
    if (e.code in MOVE || e.code === 'ShiftLeft' || e.code === 'ShiftRight') held.add(e.code);
    if (e.repeat) return;
    switch (screen) {
      case 'run':
        // 모선 추락·폭파 연출 중에는 Space·Enter 로 건너뛴다 (결정 48)
        if ((e.code === 'Space' || e.code === 'Enter') && skipAirCrash(state)) break;
        if (e.code === 'Space') airRoll(state);
        else if (e.code === 'KeyQ') useModule(state, 0);
        else if (e.code === 'KeyE') useModule(state, 1);
        else if (e.code === 'KeyR') fireMissile(state);
        else if (e.code === 'KeyT') toggleMissileHold(state);
        else if (e.code in ORDER_KEYS) setWingOrder(state, ORDER_KEYS[e.code]);
        else if (e.code === 'Escape') escDownAt = clock;
        else if (e.code === 'KeyP') pause();
        break;
      case 'brief':
        if (e.code === 'Enter' || e.code === 'Escape') {
          e.preventDefault();
          startBriefed();
        }
        break;
      case 'paused':
        if (e.code === 'Escape' || e.code === 'KeyP') resume();
        break;
      case 'result':
        if (e.code === 'Enter' && state.report) {
          e.preventDefault();
          finish(state.report);
        }
        break;
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (screen === 'closed') return;
    e.stopImmediatePropagation();
    held.delete(e.code);
    if (e.code === 'Escape' && escDownAt >= 0) {
      const short = clock - escDownAt < ABORT_HOLD;
      escDownAt = -1;
      if (short && screen === 'run') pause();
    }
  }

  function onMouseMove(e: MouseEvent): void {
    mouseX = e.clientX;
    mouseY = e.clientY;
    mouseSeen = true;
    mouseMovedAt = clock;
  }

  function onMouseDown(e: MouseEvent): void {
    if (screen !== 'run') return;
    if (e.button === 0 && skipAirCrash(state)) return; // 추락·폭파 연출 건너뛰기
    onMouseMove(e);
    if (e.button === 0) leftDown = true;
    else if (e.button === 2) {
      e.preventDefault();
      airRoll(state);
    }
  }

  function onMouseUp(e: MouseEvent): void {
    if (e.button === 0) leftDown = false;
  }

  /** 수동 조준이 켜져 있으면 조준 각을 시뮬레이션에 넘긴다 (자동이면 null) */
  function syncAim(): void {
    const manual = mouseSeen && !bot && (leftDown || clock - mouseMovedAt < AIM_IDLE);
    renderer.setPointer(mouseX, mouseY, manual && screen === 'run');
    if (!manual) {
      setAirAim(state, null);
      return;
    }
    const w = renderer.screenToWorld(mouseX, mouseY);
    const c = state.craft[0];
    setAirAim(state, Math.atan2(w.y - c.y, w.x - c.x));
  }

  function onBlur(): void {
    leftDown = false;
    held.clear();
    escDownAt = -1;
    pause();
  }

  function onVisibility(): void {
    if (document.hidden) onBlur();
  }

  function onResize(): void {
    renderer.resize();
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('mouseup', onMouseUp, true);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);

  function moveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const code of held) {
      const v = MOVE[code];
      if (!v) continue;
      x += v[0];
      y += v[1];
    }
    return { x: Math.sign(x), y: Math.sign(y) };
  }

  // ─── 루프 ───
  function frame(now: number): void {
    if (screen === 'closed') return;
    // 공중전 화면 동안 app.ts 의 setMode 보다 앞서는 음악 모드 (같은 값이면 아무 일도 안 한다)
    audio.setOverride(screen === 'paused' || screen === 'brief' ? 'airPaused' : screen === 'result' ? 'airResult' : 'air');
    const m = handle.metrics;
    if (m && last) m.frame.push(now - last);
    const real = last ? Math.min((now - last) / 1000, MAX_FRAME) : 0;
    last = now;
    clock += real;
    // Esc 길게 누르기 → 철수
    if (escDownAt >= 0 && clock - escDownAt >= ABORT_HOLD) {
      escDownAt = -1;
      abort();
    }
    if (screen === 'run' && state.phase === 'playing') {
      const s0 = m ? performance.now() : 0;
      accumulator += real * handle.timeScale;
      let steps = 0;
      while (accumulator >= AIR_RUN.fixedDt && steps < MAX_STEPS && state.phase === 'playing') {
        if (bot) {
          setAirAim(state, null);
          applyBotInput(state, airBotInput(state));
        } else {
          const mv = moveVector();
          setAirInput(state, mv.x, mv.y);
          setAirBoost(state, held.has('ShiftLeft') || held.has('ShiftRight'));
          syncAim();
        }
        stepAir(state);
        accumulator -= AIR_RUN.fixedDt;
        steps++;
      }
      if (m) {
        m.sim.push(performance.now() - s0);
        if (steps >= MAX_STEPS && accumulator >= AIR_RUN.fixedDt) m.droppedFrames++;
      }
      if (steps >= MAX_STEPS || state.phase !== 'playing') accumulator %= AIR_RUN.fixedDt;
    }
    audio.onAir(state); // 공중전 소리·보스 곡 (src/audio/airMap.ts), events 를 비우기 전
    if (state.events.length > 0) {
      renderer.handleEvents(state.events);
      opts.onEvents?.(state.events);
      state.events.length = 0;
    }
    if (screen !== 'run') renderer.setPointer(mouseX, mouseY, false);
    if (screen === 'run' || screen === 'result') renderer.update(real);
    syncPhase();
    if (handle.screen === 'closed') return; // syncPhase 가 결과 생략으로 화면을 닫았을 수 있다
    const r0 = m ? performance.now() : 0;
    renderer.render(state, clock);
    if (m) m.render.push(performance.now() - r0);
    raf = requestAnimationFrame(frame);
  }
  if (opts.wingBrief && !bot && state.wingSize > 1) {
    screen = 'brief';
    showPanel(wingBriefPanel(state.craft.slice(1).map((c) => c.pilot?.callsign ?? c.name), state.wingOrder, startBriefed));
    (overlay.querySelector('.air-primary') as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }
  raf = requestAnimationFrame(frame);
  return handle;
}

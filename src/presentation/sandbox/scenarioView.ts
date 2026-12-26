// 테스트 모드 첫 화면 (결정 75): 상황 카드 묶음, 고른 상황의 장면 그림·볼 것·자주 쓰는 조정, 저장한 상황.
// 장면 그림은 실제 게임 렌더러로 그 상황의 첫 순간을 그린 것이다(SandboxScreen 의 그림 대기열이 채운다).
// 자주 쓰는 조정만 먼저 보이고, 대원 한 명씩·장비·개량 공방 같은 세부 설정은 접어 둔다.
import { COMMAND } from '../../content/commandOrders';
import { RANK_NAMES, WEAPON_TIER_NAMES } from '../../content/content';
import { SHIFT } from '../../content/survivorShift';
import { TIER_ORDER } from '../../content/guns';
import { AIR_WING } from '../../content/aircraft';
import { ALIEN_STAGE_MAX, UFO_NAMES } from '../../content/ufos';
import { defendIdOf, INTERIOR_NAMES, missionIds, normalizeSoldier, shiftAvailable, SANDBOX_INTERIORS, SANDBOX_PLACE_NAMES, SANDBOX_PLACES, SANDBOX_SQUAD_MAX, SANDBOX_THREAT_MAX, UFO_CLASSES, type SandboxConfig, type SandboxMissionId } from '../../sandbox/config';
import { findScenario, SANDBOX_SCENARIOS, SCENARIO_GROUP_NAMES, type SandboxScenario } from '../../sandbox/scenarios';
import {
  SCENE_COUNT_MAX,
  SCENE_DISTANCE_NAMES,
  SCENE_DISTANCES,
  SCENE_ENEMY_KINDS,
  SCENE_ENEMY_NAMES,
  SCENE_GROUPS_MAX,
  SCENE_START_MAX,
  type SceneEnemy,
} from '../../sandbox/scenes';
import type { SavedSituation } from '../../sandbox/storage';
import { BYSTANDER_PLACES } from '../../content/bystanders';
import { SQUAD_LEVEL_MAX } from '../../content/squadLevels';
import { SQUAD_SPECIALTIES } from '../../content/squadSpecialties';
import { button, el, range, section, select, toggle } from './dom';

export interface ScenarioViewHost {
  readonly config: SandboxConfig;
  set(next: SandboxConfig): void;
  /** 지금 설정으로 시작 (지상·공중은 config.lab) */
  launch(): void;
  /** 장면 그림 칸 (그림이 준비되면 저절로 채워진다) */
  thumb(config: SandboxConfig, big: boolean): HTMLElement;
  missionName(id: SandboxMissionId): string;
  seedRow(seed: number, put: (v: number) => void, field: string): HTMLElement;
  /** 접어 둘 세부 설정 (지상 또는 공중 실험실 전체) */
  fullLab(): HTMLElement;
  readonly saves: readonly SavedSituation[];
  save(name: string): void;
  load(s: SavedSituation): void;
  remove(s: SavedSituation): void;
}

function fmtClock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** 카드 한 장 */
function card(h: ScenarioViewHost, sc: SandboxScenario, chosen: boolean): HTMLElement {
  const b = button('', () => (sc.pending ? undefined : h.set({ ...sc.apply(h.config), view: 'cards' })), `sbx-card lab-${sc.lab}${chosen ? ' on' : ''}${sc.pending ? ' pending' : ''}`, {
    'data-scenario': sc.id,
    'aria-pressed': String(chosen),
  });
  b.disabled = !!sc.pending;
  const art = sc.pending ? el('div', 'sbx-thumb pending-art', '준비 중') : h.thumb(sc.apply(h.config), false);
  const text = el('div', 'sbx-card-text');
  text.append(el('b', undefined, sc.name), el('small', undefined, sc.line));
  const watch = el('ul', 'sbx-watch');
  for (const w of sc.watch) watch.append(el('li', undefined, w));
  text.append(watch);
  if (sc.pending) text.append(el('p', 'sbx-note', sc.pending));
  b.append(art, el('i', 'sbx-card-lab', sc.lab === 'ground' ? '지상' : '공중'), text);
  return b;
}

/** 카드 묶음 */
export function scenarioCards(h: ScenarioViewHost): HTMLElement {
  const wrap = el('div', 'sbx-cards');
  const groups = Object.keys(SCENARIO_GROUP_NAMES) as SandboxScenario['group'][];
  for (const gid of groups) {
    const list = SANDBOX_SCENARIOS.filter((s) => s.group === gid);
    if (list.length === 0) continue;
    const { root, body } = section(`■ ${SCENARIO_GROUP_NAMES[gid]}`, `sbx-card-group group-${gid}`);
    for (const sc of list) body.append(card(h, sc, h.config.scenario === sc.id));
    wrap.append(root);
  }
  return wrap;
}

// ─── 고른 상황 ───

function enemyRow(g: SceneEnemy, i: number, put: (next: SceneEnemy | null) => void): HTMLElement {
  const row = el('div', 'sbx-enemy-row', undefined, { 'data-enemy-row': String(i) });
  const count = range(g.kind === 'linker' ? '쌍' : g.kind === 'packLeader' ? '무리' : '수', g.count, 1, SCENE_COUNT_MAX, (v) => put({ ...g, count: v }), `q-enemy-${i}-count`);
  count.classList.add('wide');
  const tail = el('div', 'sbx-enemy-tail');
  tail.append(toggle('정예', g.elite, (v) => put({ ...g, elite: v }), `q-enemy-${i}-elite`), button('빼기', () => put(null), 'sbx-mini', { 'data-action': `q-enemy-${i}-remove` }));
  row.append(
    select('적', g.kind, SCENE_ENEMY_KINDS.map((k) => [k, SCENE_ENEMY_NAMES[k]] as const), (v) => put({ ...g, kind: v }), `q-enemy-${i}-kind`),
    select('거리', g.dist, SCENE_DISTANCES.map((d) => [d, SCENE_DISTANCE_NAMES[d]] as const), (v) => put({ ...g, dist: v }), `q-enemy-${i}-dist`),
    count,
    tail,
  );
  return row;
}

function groundTweaks(h: ScenarioViewHost): HTMLElement {
  const c = h.config;
  const gr = c.ground;
  const sc = gr.scene;
  const put = (patch: Partial<SandboxConfig['ground']>) => h.set({ ...c, ground: { ...gr, ...patch } });
  const putScene = (patch: Partial<typeof sc>) => put({ scene: { ...sc, ...patch } });
  const box = el('div', 'sbx-tweaks');
  // 작전·분대
  const op = section('■ 작전과 분대', 'sbx-tweak');
  const tier = gr.squad[0]?.tier ?? 'conventional';
  op.body.append(
    select('작전', gr.mission, missionIds().map((m) => [m, h.missionName(m)] as const), (v) => put({ mission: v }), 'q-mission'),
    select('전장', gr.place, SANDBOX_PLACES.map((k) => [k, SANDBOX_PLACE_NAMES[k]] as const), (v) => put({ place: v }), 'q-place', gr.interior !== 'none' || defendIdOf(gr.mission) !== null),
    select('맵', gr.interior, SANDBOX_INTERIORS.map((k) => [k, INTERIOR_NAMES[k]] as const), (v) => put({ interior: v }), 'q-interior', defendIdOf(gr.mission) !== null), // 기지 방어전은 자기 전장을 쓴다
    range('위협도', gr.threat, 0, SANDBOX_THREAT_MAX, (v) => put({ threat: v }), 'q-threat'),
    range('분대 인원', gr.squad.length, 1, SANDBOX_SQUAD_MAX, (n) => {
      const squad = gr.squad.slice(0, n);
      while (squad.length < n) squad.push({ ...gr.squad[squad.length % gr.squad.length] });
      put({ squad });
    }, 'q-squad'),
    select('무기 단계 (전원)', tier, TIER_ORDER.map((t) => [t, WEAPON_TIER_NAMES[t]] as const), (v) => put({ squad: gr.squad.map((s) => normalizeSoldier({ ...s, tier: v })) }), 'q-tier'),
    h.seedRow(gr.seed, (v) => put({ seed: v }), 'q-seed'),
  );
  // 도중 시작
  const mid = section('■ 어디서부터 시작할까', 'sbx-tweak');
  mid.body.append(
    range(`경과 시간 (${fmtClock(sc.startSec)})`, sc.startSec, 0, SCENE_START_MAX, (v) => putScene({ startSec: v }), 'q-start'),
    range('분대 HP %', sc.hp, 5, 100, (v) => putScene({ hp: v }), 'q-hp'),
    range('탄창 남은 탄 %', sc.ammo, 0, 100, (v) => putScene({ ammo: v }), 'q-ammo'),
    range('쓰러진 대원', sc.downed, 0, 3, (v) => putScene({ downed: v }), 'q-downed'),
    ...(gr.mission === 'general:rescue' ? [range('이미 따라오는 시민', sc.escorting, 0, 4, (v) => putScene({ escorting: v }), 'q-escorting')] : []),
    range('보스 남은 HP % (0 = 없음)', sc.bossHp, 0, 100, (v) => putScene({ bossHp: v }), 'q-boss'),
    toggle('수송기 불러 둔 채 시작', sc.extraction, (v) => putScene({ extraction: v }), 'q-extract'),
    toggle('미리 놓은 적을 모두 처치하면 끝 (생성 표 멈춤)', sc.clearToWin, (v) => putScene({ clearToWin: v }), 'q-clear'),
  );
  if (sc.startSec > 0) mid.body.append(el('p', 'sbx-note', '경과 시간을 건너뛰면 생성 표·위협 상승·보스 시각이 그 시간부터 이어진다. 시간 제한이 있는 임무는 남은 시간도 줄어든다.'));
  // 적
  const foes = section(`■ 미리 나와 있는 적 · ${sc.enemies.length} / ${SCENE_GROUPS_MAX}묶음`, 'sbx-tweak sbx-enemies');
  sc.enemies.forEach((g, i) =>
    foes.body.append(
      enemyRow(g, i, (next) => {
        const list = sc.enemies.slice();
        if (next) list[i] = next;
        else list.splice(i, 1);
        putScene({ enemies: list });
      }),
    ),
  );
  const add = button('+ 적 묶음 추가', () => putScene({ enemies: [...sc.enemies, { kind: 'chaser', count: 10, elite: false, dist: 'mid' }] }), 'sbx-mini wide', { 'data-action': 'q-enemy-add' });
  add.disabled = sc.enemies.length >= SCENE_GROUPS_MAX;
  foes.body.append(add, el('p', 'sbx-note', '런을 시작하는 순간 분대 둘레에 놓인다. 그 뒤로는 평소 생성 표대로 더 나온다 (보조 기능의 "적 생성 정지"로 멈출 수 있다).'));
  const rules = section('■ 시험 규칙', 'sbx-tweak sbx-rules');
  rules.body.append(...ruleToggles(gr, put, 'q-'));
  box.append(op.root, rules.root, mid.root, foes.root);
  return box;
}

/** 시험 규칙의 도움말. 수치와 계급은 규칙에서 읽는다 */
export const RULE_HELP = {
  shift: `경험치 조각으로 분대 레벨이 오르고, ${SHIFT.level.tacticEvery}레벨마다 전술을 고른다`,
  orders: `분대장이 병과마다 다른 명령을 저절로 내린다. 장교(소위 이상)가 없으면 ${RANK_NAMES[COMMAND.succession.minRank]}이 대행하고, 쓰러지면 계급이 가장 높은 대원이 이어받는다`,
} as const;

/**
 * 지상 시험 규칙 켜고 끄기: 뱀서 전환(결정 79)·체력 칸(설계 17)·전장의 일반인(결정 85)·장교의 지휘 명령과 분대 특기(18 문서). 서로 따로도 함께도 켠다.
 * 기지 방어전이면 아군 방어조·대군(결정 83) 두 칸이 이어 붙는다.
 * 카드 상세(prefix 'q-')와 지상 실험실(prefix '')이 같이 쓴다. 고른 작전에서 효과가 없으면 이유를 적는다.
 */
export function ruleToggles(g: SandboxConfig['ground'], put: (patch: Partial<SandboxConfig['ground']>) => void, prefix: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  const shiftOk = shiftAvailable(g);
  const shift = toggle('뱀서 전환 — 많은 적·분대 레벨·전술', g.survivorShift && shiftOk, (v) => put({ survivorShift: v }), `${prefix}survivorShift`);
  shift.disabled = !shiftOk;
  shift.title = shiftOk ? RULE_HELP.shift : '응답회 시험·비밀 작전·기지 방어전에는 넣지 않는다';
  const cells = toggle('체력 칸 [시험]', g.hpCells, (v) => put({ hpCells: v }), `${prefix}hpCells`);
  cells.title = '대원 체력이 3칸이 되고, 한 번 맞으면 1칸이 닳는다. 뱀서 전환과 함께 켤 수 있다';
  const people = toggle('일반인이 함께 나온다', g.bystanders, (v) => put({ bystanders: v }), `${prefix}bystanders`);
  const orders = toggle('장교의 지휘 명령', g.commandOrders, (v) => put({ commandOrders: v }), `${prefix}commandOrders`);
  orders.title = RULE_HELP.orders;
  out.push(shift, cells, people, orders);
  if (shiftOk && g.survivorShift) {
    out.push(select('분대 특기 (고유 스킬)', g.specialty, [['none', '없음'] as const, ...SQUAD_SPECIALTIES.map((s) => [s.id, `${s.name} · ${s.skill.name}`] as const)], (v) => put({ specialty: v }), `${prefix}specialty`));
    if (g.specialty !== 'none') out.push(range('분대 누적 레벨', g.squadGrade, 1, SQUAD_LEVEL_MAX, (v) => put({ squadGrade: v }), `${prefix}squadGrade`));
  }
  if (defendIdOf(g.mission) !== null) {
    out.push(toggle('아군 방어조', g.garrison, (v) => put({ garrison: v }), `${prefix}garrison`), toggle('대군 (약한 적 5배)', g.horde, (v) => put({ horde: v }), `${prefix}horde`));
    if (g.garrison) out.push(el('p', 'sbx-note', '아군 방어조는 스스로 장치를 지킨다(옅은 몸, 조 색 고리). 쓰러진 아군은 곁에 5초 머물면 일어난다. 여기서 죽어도 표시만 한다 [잠정].'));
  }
  if (!shiftOk) out.push(el('p', 'sbx-note', '뱀서 전환: 응답회 시험·비밀 작전·기지 방어전에는 넣지 않는다.'));
  if (g.hpCells) out.push(el('p', 'sbx-note', '체력 칸: 분대 HP %는 칸으로 반올림되고, 결과의 "받은 피해"는 잃은 칸 수다.'));
  if (g.bystanders) {
    const none = g.interior !== 'none' || defendIdOf(g.mission) !== null || g.mission.startsWith('covert:') || (g.place !== 'auto' && BYSTANDER_PLACES[g.place] === 'none');
    out.push(el('p', 'sbx-note', none ? '일반인: 지금 설정(숲·실내 맵·비밀 작전·기지 방어전)에서는 켜도 나오지 않는다.' : '일반인: 도심·도시 외곽·산업 구역·연구 단지·농지에 나온다. 장소가 자동이면 챕터 장소를 따른다.'));
  }
  return out;
}

function airTweaks(h: ScenarioViewHost): HTMLElement {
  const c = h.config;
  const a = c.air;
  const put = (patch: Partial<SandboxConfig['air']>) => h.set({ ...c, air: { ...a, ...patch } });
  const box = el('div', 'sbx-tweaks');
  const t = section('■ 표적과 편대', 'sbx-tweak');
  t.body.append(
    select('비행체 등급', a.ufoClass, UFO_CLASSES.map((u) => [u, UFO_NAMES[u]] as const), (v) => put({ ufoClass: v }), 'qa-ufo'),
    range('외계 진척 단계', a.alienStage, 0, ALIEN_STAGE_MAX, (v) => put({ alienStage: v }), 'qa-stage'),
    range('편대 기체 수', a.wing.length + 1, 1, AIR_WING.maxCraft, (n) => {
      const wing = a.wing.slice(0, n - 1);
      while (wing.length < n - 1) wing.push({ weaponPart: a.weaponPart, missilePart: a.missilePart, skills: { ...a.skills } });
      put({ wing });
    }, 'qa-wing'),
    h.seedRow(a.seed, (v) => put({ seed: v }), 'qa-seed'),
  );
  const mid = section('■ 어디서부터 시작할까', 'sbx-tweak');
  mid.body.append(
    range('모선 남은 HP %', a.scene.bossHp, 5, 100, (v) => put({ scene: { ...a.scene, bossHp: v } }), 'qa-boss'),
    range('기체 내구 %', a.scene.hull, 10, 100, (v) => put({ scene: { ...a.scene, hull: v } }), 'qa-hull'),
    el('p', 'sbx-note', '모선 HP 66%·33% 아래에서 교전 → 격화 → 최후 단계가 된다. 남은 HP를 낮추면 그 단계부터 본다.'),
  );
  box.append(t.root, mid.root);
  return box;
}

/** 고른 상황: 큰 장면 그림, 설명·볼 것, 자주 쓰는 조정, 세부 설정(접힘) */
export function scenarioDetail(h: ScenarioViewHost): HTMLElement | null {
  const c = h.config;
  const sc = findScenario(c.scenario);
  if (!sc || sc.pending) return null;
  const wrap = el('section', `sbx-detail lab-${c.lab}`, undefined, { 'data-detail': sc.id });
  const top = el('div', 'sbx-detail-top');
  const info = el('div', 'sbx-detail-info');
  info.append(el('span', 'sbx-kicker', `■ 고른 상황 · ${SCENARIO_GROUP_NAMES[sc.group]} · ${c.lab === 'ground' ? '지상' : '공중'}`), el('h2', undefined, sc.name), el('p', 'sbx-detail-line', sc.line));
  const watch = el('div', 'sbx-detail-watch');
  watch.append(el('b', undefined, '해 보면서 볼 것'));
  const ul = el('ul', 'sbx-watch');
  for (const w of sc.watch) ul.append(el('li', undefined, w));
  watch.append(ul);
  const acts = el('div', 'sbx-actions');
  acts.append(
    button(c.lab === 'ground' ? '▶ 이 상황 시작' : '▶ 이 상황으로 출격', () => h.launch(), 'sbx-btn sbx-go', { 'data-action': 'scenario-start' }),
    button('카드 값으로 되돌리기', () => h.set({ ...sc.apply(c), view: 'cards' }), 'sbx-btn', { 'data-action': 'scenario-reset' }),
    button('다른 상황 고르기', () => h.set({ ...c, scenario: null }), 'sbx-btn', { 'data-action': 'scenario-close' }),
  );
  info.append(watch, acts);
  top.append(h.thumb(c, true), info);
  wrap.append(top, c.lab === 'ground' ? groundTweaks(h) : airTweaks(h));
  // 세부 설정은 접어 둔다
  const more = el('details', 'sbx-more');
  more.append(el('summary', undefined, c.lab === 'ground' ? '세부 설정 펼치기 — 대원 한 명씩·장비·개량 공방·적 계통·보조 기능' : '세부 설정 펼치기 — 기체·무장·모듈·파일럿 숙련·개량 공방·보조 기능'), h.fullLab());
  wrap.append(more);
  return wrap;
}

/** 저장한 상황: 지금 설정을 이름 붙여 남기고 다시 불러온다 */
export function savedSituations(h: ScenarioViewHost): HTMLElement {
  const { root, body } = section(`■ 저장한 상황 · ${h.saves.length}개`, 'sbx-saves');
  const form = el('div', 'sbx-save-form');
  const input = el('input', 'sbx-text', undefined, { type: 'text', maxlength: '40', placeholder: '상황 이름', 'data-field': 'save-name' });
  const sc = findScenario(h.config.scenario);
  input.value = sc && !sc.pending ? `${sc.name} 변형` : '';
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      h.save(input.value);
    }
  });
  form.append(input, button('지금 설정 저장', () => h.save(input.value), 'sbx-mini wide', { 'data-action': 'save-situation' }));
  body.append(form);
  if (h.saves.length === 0) body.append(el('p', 'sbx-note', '카드를 고르고 값을 바꾼 뒤 이름을 붙여 저장하면 여기서 다시 불러올 수 있다. 캠페인 저장과는 따로 남는다.'));
  for (const s of h.saves) {
    const row = el('div', 'sbx-save-row', undefined, { 'data-save': s.id });
    const from = findScenario(s.config.scenario);
    row.append(
      button('', () => h.load(s), 'sbx-save-load', { 'data-action': `load-${s.id}` }),
      button('지우기', () => h.remove(s), 'sbx-mini', { 'data-action': `remove-${s.id}` }),
    );
    const load = row.firstElementChild as HTMLElement;
    load.append(el('b', undefined, s.name), el('small', undefined, `${s.config.lab === 'ground' ? '지상' : '공중'}${from ? ` · ${from.name}` : ''}`));
    body.append(row);
  }
  return root;
}

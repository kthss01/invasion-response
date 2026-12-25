// 음향 실험실 (결정 52): 테스트 모드에서 장면별 음악·효과음·환경음을 골라 듣고, 장면을 오프라인으로 렌더해 음량을 잰다.
// 테스트 모드 화면에는 탭 한 개(soundLabTab)와 본문 한 줄(soundLabOpen/soundLabPanel)만 건다. 상태는 이 모듈이 갖는다.
// 귀로 들어 보는 도구일 뿐 캠페인 결과에 영향이 없다.
import { audio } from '../index';
import { SITES, type SiteId } from '../ambience';
import { TRACK_IDS, type QualitySetting, type ScoreId, type TrackId } from '../music';
import { SOUNDS, type SoundId } from '../sounds';
import { SCENES } from './scenes';

let open = false;
let track: TrackId | null = null;
let intensity = 0.5;
let urgency = 0;
let site: SiteId | null = null;
let sceneId = SCENES[0].id;
let pan = 0;
let far = 0;
let preview: { ctx: AudioContext; src: AudioBufferSourceNode } | null = null;

const SITE_NAMES: Record<SiteId, string> = { city: '도시', industrial: '산업·연구 단지', wild: '숲·농지', crash: '추락지', alien: '외계 시설', base: '기지', command: '지휘소' };
const TRACK_NAMES: Record<TrackId, string> = { title: '타이틀', base: '기지', command: '지휘소', combat: '작전', boss: '보스', air: '공중전' };
const SCORE_NAMES: Record<ScoreId, string> = { v2: '새 곡 (3차, 결정 72)', v1: '이전 곡 (2차)' };
const QUALITY_NAMES: Record<QualitySetting, string> = { auto: '자동 (기기·예약 지연)', full: '전체', lite: '가볍게 (꾸밈 층·합주 목소리 줄임)' };

/** 음향 실험실이 열려 있나 */
export function soundLabOpen(): boolean {
  return open;
}

let rerenderLatest: (() => void) | null = null;
let closerInstalled = false;

/**
 * 지상·공중 탭이나 빠른 프리셋을 누르면 실험실을 닫는다.
 * 문서 포획 단계에서 먼저 닫아야 그 버튼 자신의 처리(설정 바꾸고 다시 그리기)가 지상·공중 본문을 그린다.
 * 이미 고른 탭을 누르면 설정이 그대로라 다시 그리지 않을 수 있어 직접 다시 그린다.
 */
function installCloser(): void {
  if (closerInstalled) return;
  closerInstalled = true;
  document.addEventListener(
    'click',
    (e) => {
      if (!open || !(e.target instanceof Element)) return;
      if (!e.target.closest('[data-lab]:not([data-lab="sound"]), [data-preset]')) return;
      open = false;
      stopPreview();
      rerenderLatest?.();
    },
    true,
  );
}

/** 실험실 탭 줄에 붙는 탭. 다른 탭이나 프리셋을 누르면 닫힌다 */
export function soundLabTab(nav: HTMLElement, rerender: () => void): HTMLButtonElement {
  rerenderLatest = rerender;
  installCloser();
  if (open) nav.querySelectorAll('.sbx-tab.active').forEach((t) => t.classList.remove('active'));
  return btn('음향 실험실', () => {
    open = true;
    rerender();
  }, `sbx-tab${open ? ' active' : ''}`, { 'data-lab': 'sound', 'aria-pressed': String(open) });
}

/** 본문 */
export function soundLabPanel(): HTMLElement {
  const root = el('div', 'sbx-lab sbx-sound-lab');
  root.setAttribute('data-sound-lab', '');
  if (!document.getElementById('sbx-sound-lab-style')) {
    const st = el('style');
    st.id = 'sbx-sound-lab-style';
    st.textContent = `.sbx-sound-row{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:6px 0}
.sbx-sound-row>.sbx-label{min-width:9em}
.sbx-sound{font-size:11px;padding:3px 6px}
.sbx-sound.alert{border-color:#d9a441;color:#f3c66b}`;
    document.head.append(st);
  }
  audio.engine.unlock();
  root.append(musicSection(), ambienceSection(), sfxSection(), sceneSection());
  return root;
}

// ─── 음악 ─────────────────────────────────────

function musicSection(): HTMLElement {
  const { root, body } = section('음악 — 곡·강도·긴급도');
  const tracks: (TrackId | null)[] = [null, ...TRACK_IDS];
  const q = audio.engine.musicQuality;
  body.append(
    selectRow('악보', (['v2', 'v1'] as const).map((s) => [s, SCORE_NAMES[s]] as const), audio.engine.musicScore, (s) => {
      audio.engine.setMusicScore(s);
    }, 'labScore'),
    selectRow('곡', tracks.map((t) => [t, t ? TRACK_NAMES[t] : '없음'] as const), track, (t) => {
      track = t;
      audio.engine.setMusic(t);
      // 슬라이더에 보이는 값을 그대로 적용한다
      audio.engine.setIntensity(intensity);
      audio.engine.setUrgency(urgency);
    }, 'labTrack'),
    rangeRow('강도', intensity, (v) => {
      intensity = v;
      audio.engine.setIntensity(v);
    }, 'labIntensity'),
    rangeRow('긴급도 (탈출 시계 층)', urgency, (v) => {
      urgency = v;
      audio.engine.setUrgency(v);
    }, 'labUrgency'),
    selectRow('품질', (['auto', 'full', 'lite'] as const).map((s) => [s, QUALITY_NAMES[s]] as const), q.setting, (s) => {
      audio.engine.setMusicQuality(s);
    }, 'labQuality'),
    el('p', 'sbx-note', `강도·긴급도 층과 악보 바꿈은 다음 마디 경계에서 반영된다. 보스 곡 단계 문턱은 0.45·0.7·0.92. 지금 품질: ${q.active === 'lite' ? '가볍게' : '전체'}. 이전 곡(2차)에는 타이틀·지휘소 곡이 따로 없어 기지 곡이 나온다.`),
  );
  return root;
}

// ─── 환경음 ─────────────────────────────────────

function ambienceSection(): HTMLElement {
  const { root, body } = section('환경음 — 장소');
  body.append(
    selectRow('장소', [[null, '없음'] as const, ...SITES.map((s) => [s, SITE_NAMES[s]] as const)], site, (s) => {
      site = s;
      audio.engine.setAmbience(s);
    }, 'labSite'),
  );
  return root;
}

// ─── 효과음 ─────────────────────────────────────

const GROUPS: readonly [string, RegExp][] = [
  ['총성', /^fire_/],
  ['기갑병', /^mech_/],
  ['감응병', /^psi_/],
  ['통제체의 정신 공격', /^mind_/],
  ['병과 능력', /^(class_|ability_)/],
  ['분대 스킬·지휘', /^(squad_(?!heal)|order_|command_)/],
  ['명중·처치·폭발', /^(hit|enemy_death|explosion|crit|kill)/],
  ['경보·무전', /^(alarm|scan_|contact_|scramble|intercept_|signal_|boss_|elite|hull|swarm|radio|reload|soldier|kia|dropship|extraction)/],
  ['공중전', /^(air_|boost|hangar|turret|shield|craft|missile|lock|part_|enemy_missile|flare|wing_|lead_|mothership)/],
  ['단말기 UI', /^(ui_|research|build|promotion|rescue|memorial)/],
  ['음악 소절', /^theme_/],
];

function sfxSection(): HTMLElement {
  const { root, body } = section('효과음 — 눌러서 재생 (같은 소리를 연달아 누르면 음 높이·크기가 흔들린다)');
  body.append(
    rangeRow('좌우 (−1~1)', (pan + 1) / 2, (v) => (pan = v * 2 - 1), 'labPan'),
    rangeRow('거리 (0 가까이 ~ 1 멀리)', far, (v) => (far = v), 'labFar'),
  );
  const ids = Object.keys(SOUNDS) as SoundId[];
  const used = new Set<SoundId>();
  for (const [name, re] of [...GROUPS, ['그 밖', /./] as const]) {
    const mine = ids.filter((id) => !used.has(id) && re.test(id));
    if (mine.length === 0) continue;
    mine.forEach((id) => used.add(id));
    const row = el('div', 'sbx-sound-row');
    row.append(el('b', 'sbx-label', name));
    for (const id of mine) {
      const def = SOUNDS[id] as { alert?: boolean; bus: string };
      row.append(btn(id, () => audio.engine.play(id, { pan, far }), `sbx-btn sbx-sound${def.alert ? ' alert' : ''}`, { 'data-sound': id, title: def.alert ? '경보 (믹스에서 앞에 나온다)' : def.bus }));
    }
    body.append(row);
  }
  return root;
}

// ─── 장면 렌더 ─────────────────────────────────────

function sceneSection(): HTMLElement {
  const { root, body } = section('장면 렌더 — 오프라인으로 만들어 듣고 잰다');
  const status = el('p', 'sbx-note', '장면을 고르고 "렌더 후 재생"을 누른다. 렌더는 장면 길이의 절반쯤 걸린다.');
  status.setAttribute('data-field', 'labSceneStatus');
  const go = btn('렌더 후 재생', () => void renderAndPlay(go, status), 'sbx-btn', { 'data-action': 'labRender' });
  body.append(
    selectRow('장면', SCENES.map((s) => [s.id, `${s.label} (${s.seconds}초)`] as const), sceneId, (id) => (sceneId = id), 'labScene'),
    go,
    btn('정지', stopPreview, 'sbx-btn', { 'data-action': 'labStop' }),
    status,
  );
  return root;
}

async function renderAndPlay(go: HTMLButtonElement, status: HTMLElement): Promise<void> {
  const scene = SCENES.find((s) => s.id === sceneId);
  if (!scene) return;
  stopPreview();
  go.disabled = true;
  status.textContent = `${scene.label} 렌더 중…`;
  try {
    const lab = await audio.lab();
    const { measure } = await import('../analysis');
    const buf = await lab.renderScene(scene, { withAlerts: true });
    const m = measure([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate);
    const b = m.bands;
    status.textContent = `${scene.label}: ${m.lufs} LUFS · 최대 순간 ${m.maxMomentary} · 최대치 ${m.peak} dBFS · 저/저중/중/존재/고 ${[b.sub, b.low, b.mid, b.presence, b.high].map((x) => Math.round(x * 100)).join('/')}%`;
    // 게임 소리와 섞이지 않게 따로 재생한다
    const ctx = new AudioContext();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
    src.onended = () => {
      if (preview?.src === src) stopPreview();
    };
    preview = { ctx, src };
  } catch (err) {
    status.textContent = `렌더 실패: ${String(err)}`;
  } finally {
    go.disabled = false;
  }
}

function stopPreview(): void {
  if (!preview) return;
  const p = preview;
  preview = null;
  try {
    p.src.stop();
  } catch {
    // 이미 끝났다
  }
  void p.ctx.close();
}

// ─── 작은 DOM 부품 (테스트 모드 단말기 모양 클래스를 그대로 쓴다) ───

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function btn(label: string, onClick: () => void, className: string, attrs: Record<string, string> = {}): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', onClick);
  return b;
}

function section(term: string): { root: HTMLElement; body: HTMLElement } {
  const root = el('section', 'sbx-section');
  root.append(el('h3', 'sbx-term', term));
  const body = el('div', 'sbx-section-body');
  root.append(body);
  return { root, body };
}

function selectRow<T>(label: string, options: readonly (readonly [T, string])[], value: T, onChange: (v: T) => void, field: string): HTMLElement {
  const row = el('label', 'sbx-row');
  const s = el('select', 'sbx-select');
  s.setAttribute('data-field', field);
  options.forEach(([v, text], i) => {
    const o = el('option', undefined, text);
    o.value = String(i);
    if (v === value) o.selected = true;
    s.append(o);
  });
  s.addEventListener('change', () => onChange(options[Number(s.value)][0]));
  row.append(el('span', 'sbx-label', label), s);
  return row;
}

/** 0~1 슬라이더 (움직이는 동안 바로 반영) */
function rangeRow(label: string, value: number, onChange: (v: number) => void, field: string): HTMLElement {
  const row = el('label', 'sbx-row');
  const input = el('input', 'sbx-range');
  Object.assign(input, { type: 'range', min: '0', max: '100', step: '1' });
  input.setAttribute('data-field', field);
  input.value = String(Math.round(value * 100));
  const out = el('output', 'sbx-out', input.value);
  input.addEventListener('input', () => {
    out.textContent = input.value;
    onChange(Number(input.value) / 100);
  });
  row.append(el('span', 'sbx-label', label), input, out);
  return row;
}

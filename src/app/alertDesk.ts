// 지휘소 보고 정리 (결정 74): 새 보고를 "멈추고 묻는 카드"와 "멈추지 않는 소식"으로 나누고, 같이 온 확인용 보고를 한 장으로 묶는다.
// 카드로 남기는 것: 선택이 있는 사건, 공포가 오른 곳, 월말 평가, 이탈 위험. 어떤 보고도 버리지 않는다(카드·묶음·소식 가운데 하나로 나온다).
import type { SpeakerId } from '../content/commandLines';
import type { AlertNewsView, AlertView, CommandActionId, CommandAlertType } from '../presentation/command/model';

/** 멈추지 않는 소식 한 건. 저장하지 않는다(카드와 같다) */
export interface NewsItem {
  id: string;
  type: CommandAlertType;
  title: string;
  text: string;
  /** 들어온 시각(캠페인 시작부터 시간) */
  hour: number;
  regionId?: string;
  /** 눌렀을 때 갈 곳 (없으면 regionId 지역을 고른다) */
  actionId?: CommandActionId;
  /** 이 소식을 전한 사람 (얼굴을 붙인다) */
  speaker?: SpeakerId;
}

/** 소식 목록에 남기는 최대 수 [잠정] */
export const NEWS_MAX = 30;

/** 한 장으로 묶는 기지 완료 보고 */
const BASE_DONE: ReadonlySet<CommandAlertType> = new Set(['facilityDone', 'manufactureDone', 'enhanceDone', 'recruitArrived', 'baseReport']);

const calm = (news: readonly AlertNewsView[]): boolean => news.every((n) => n.tone !== 'bad' && n.shifts.every((s) => s.after <= s.before && !s.left));

/** 멈추지 않아도 되는 보고인가: 결정할 것이 없고 공포가 오르지 않는다 */
export function isQuiet(a: AlertView): boolean {
  if (a.type === 'excavationDone' || a.type === 'satelliteOnline' || a.quiet === true) return true;
  return a.type === 'missionAftermath' && a.news !== undefined && a.news.length > 0 && calm(a.news);
}

function toNews(a: AlertView, hour: number): NewsItem {
  const shifts = (a.news ?? []).flatMap((n) => n.shifts).filter((s) => s.after !== s.before);
  const text = a.news && a.news.length > 0 ? [...a.news.map((n) => n.text), ...shifts.map((s) => `${s.name} 공포 ${s.before} → ${s.after}`)].join(' ') : a.body.join(' · ');
  const go = a.actions.find((x) => x.id !== 'dismiss');
  return { id: a.id, type: a.type, title: a.title, text, hour, ...(a.regionId ? { regionId: a.regionId } : {}), ...(go ? { actionId: go.id } : {}), ...(a.voice?.id ? { speaker: a.voice.id } : {}) };
}

/** 묶은 보고의 한 줄: 무엇이 끝났나 + 설명 (시설은 이름이면 충분하다) */
const doneLine = (a: AlertView): { title: string; text: string } => ({ title: `${a.title} — ${a.body[0]}`, text: a.type === 'facilityDone' ? '' : a.body.slice(1).join(' · ') });

/** 기지 완료 보고 두 장 이상을 한 장으로. 가리키는 시설마다 버튼을 하나씩 둔다 (기지 건설·정비소·병영, 많아야 셋) */
function foldBase(cards: readonly AlertView[]): AlertView {
  const lines = cards.flatMap((a) => a.lines ?? [doneLine(a)]);
  const go = [...new Map(cards.flatMap((a) => a.actions.filter((x) => x.id !== 'dismiss')).map((x) => [x.id, x])).values()];
  const voice = cards.find((a) => a.voice)?.voice;
  const pics = [...new Set(cards.flatMap((a) => a.pics ?? []))];
  return {
    id: cards[0].id,
    type: 'baseReport',
    title: '기지 완료 보고',
    body: [`끝난 일 ${lines.length}건`],
    lines,
    ...(voice ? { voice } : {}),
    ...(pics.length > 0 ? { pics } : {}),
    actions: [...go, { id: 'dismiss', label: '확인' }],
  };
}

/** 같이 온 확인용 카드를 합친다: 월말 이탈 → 월말 평가, 놓친 곳 → 귀환 보고, 기지 완료 → 한 장 */
export function foldAlerts(alerts: readonly AlertView[]): AlertView[] {
  let out = alerts.slice();
  const report = out.find((a) => a.type === 'monthlyReport');
  if (report) {
    // 평가에서 떠난 지역은 바로 뒤에 온다. 테러로 떠난 지역은 따로 알린다
    const left = out.filter((a) => a.type === 'regionLeft' && a.monthEnd === true);
    if (left.length > 0) {
      const ids = left.flatMap((a) => (a.regionId ? [a.regionId] : []));
      const merged: AlertView = { ...report, body: [report.body[0], `${report.body[1]} · ${left.at(-1)!.body[1]}`], regionId: ids[0], regionIds: ids, ...(left[0].voice ? { voice: left[0].voice } : {}) };
      out = out.filter((a) => !left.includes(a)).map((a) => (a === report ? merged : a));
    }
  }
  const back = out.find((a) => a.type === 'missionAftermath');
  const lost = back ? out.filter((a) => a.type === 'missionLost') : [];
  if (back && lost.length > 0) {
    const merged: AlertView = { ...back, news: [...(back.news ?? []), ...lost.flatMap((a) => a.news ?? [])], regionIds: [...(back.regionIds ?? []), ...lost.flatMap((a) => a.regionIds ?? [])] };
    out = out.filter((a) => !lost.includes(a)).map((a) => (a === back ? merged : a));
  }
  const base = out.filter((a) => BASE_DONE.has(a.type));
  if (base.length > 1) {
    const card = foldBase(base);
    out = out.filter((a) => a === base[0] || !base.includes(a)).map((a) => (a === base[0] ? card : a));
  }
  return out;
}

/**
 * 새 보고를 지휘소에 올린다. 카드로 멈춰야 할 것이 있으면 true.
 * at = 'back' 은 기다리는 카드 뒤에, 'front' 는 앞에(방금 다녀온 작전의 보고). 기지 완료 보고는 기다리던 것과도 합친다.
 */
export function deliver(desk: { alerts: AlertView[]; news: NewsItem[] }, hour: number, fresh: readonly AlertView[], at: 'back' | 'front' = 'back'): boolean {
  const cards = foldAlerts(fresh);
  const quiet = cards.filter(isQuiet);
  const stop = cards.filter((a) => !quiet.includes(a));
  desk.news = [...quiet.map((a) => toNews(a, hour)), ...desk.news].slice(0, NEWS_MAX);
  const queue = at === 'front' ? [...stop, ...desk.alerts] : [...desk.alerts, ...stop];
  const base = queue.filter((a) => BASE_DONE.has(a.type));
  desk.alerts = base.length > 1 ? queue.filter((a) => a === base[0] || !base.includes(a)).map((a) => (a === base[0] ? foldBase(base) : a)) : queue;
  return stop.length > 0;
}

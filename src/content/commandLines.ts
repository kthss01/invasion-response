// 지휘소 사건 카드의 글 (결정 74). 기지 사람의 짧은 말, 다녀온 곳과 고르지 않은 곳의 소식, 챕터 사이 상황 글, 월말 평가의 말.
// 사람 이름은 정하지 않고 직책만 쓴다. 원작의 이름·대사는 쓰지 않는다. 모든 문구는 [잠정]이다.
import type { ReportGrade } from '../meta/strategy/types';

/** 말하는 사람 (직책) */
export type SpeakerId = 'ops' | 'lab' | 'engineering' | 'liaison';

export const SPEAKERS: Readonly<Record<SpeakerId, string>> = {
  ops: '상황 관제',
  lab: '연구 책임',
  engineering: '정비 책임',
  liaison: '협약 연락관',
};

export interface VoiceLines {
  who: SpeakerId;
  lines: readonly string[];
}

/** 사건이 들어올 때 기지 사람이 덧붙이는 한마디. 열쇠는 지휘소 카드 종류(CommandAlertType) */
export const EVENT_VOICES: Readonly<Record<string, VoiceLines>> = {
  abduction: {
    who: 'ops',
    lines: ['세 곳에서 동시에 신호가 끊겼습니다. 수송기는 한 대뿐입니다.', '신고가 한꺼번에 들어옵니다. 어디로 보낼지 정해 주십시오.', '놈들이 일부러 나눠 움직입니다. 전부 막을 수는 없습니다.'],
  },
  terror: { who: 'ops', lines: ['숨지도 않습니다. 사람들이 보는 앞에서 벌이는 일입니다.', '이 도시를 놓치면 그 지역 전체를 놓칩니다.'] },
  ufoDetected: { who: 'ops', lines: ['항적을 잡았습니다. 요격할 수 있는 시간은 길지 않습니다.', '우리 영공에 들어왔습니다. 조종사들은 대기 중입니다.', '느립니다. 무언가를 찾는 움직임입니다.'] },
  ufoLanded: { who: 'ops', lines: ['내려앉았습니다. 이번에는 온전한 기체를 얻을 기회입니다.'] },
  councilMission: { who: 'liaison', lines: ['협약에서 직접 부탁한 일입니다. 결과를 지켜보고 있습니다.', '공식 요청은 아닙니다. 하지만 거절하면 기억할 겁니다.'] },
  councilRequest: { who: 'liaison', lines: ['그쪽도 버티고 있습니다. 나눌 수 있다면 나눠 주십시오.', '빚을 지워 두면 다음 회의가 편해집니다.'] },
  resourceMission: { who: 'engineering', lines: ['창고가 비기 전에 채워 두는 편이 좋습니다.', '그 정도 물량이면 작업대 하나는 돌릴 수 있습니다.'] },
  rescueMission: { who: 'ops', lines: ['아직 살아 있는 사람이 있습니다. 응답이 약합니다.', '살아남은 사람 가운데 우리와 싸울 사람이 있을지도 모릅니다.'] },
  storyMission: { who: 'ops', lines: ['준비되면 말씀하십시오. 이번에는 우리가 먼저 움직입니다.'] },
  satelliteOnline: { who: 'ops', lines: ['화면이 들어왔습니다. 이제 이쪽 하늘은 우리가 봅니다.'] },
  satelliteLost: { who: 'ops', lines: ['영상이 끊겼습니다. 저 하늘은 다시 깜깜합니다.'] },
  regionLeft: { who: 'liaison', lines: ['회선이 끊겼습니다. 다시 걸어도 받지 않습니다.', '그들은 스스로 살길을 찾겠다고 했습니다.'] },
  panicWarning: { who: 'liaison', lines: ['다음 회의까지 며칠 남지 않았습니다. 흔들리는 곳을 먼저 살펴 주십시오.', '표정이 굳은 대표가 늘었습니다. 말로는 붙잡지 못합니다.'] },
  researchDone: { who: 'lab', lines: ['결과가 나왔습니다. 보고서를 올립니다.', '답 하나를 얻으면 물음이 둘 생기는군요.', '밤을 새운 보람이 있습니다.'] },
  autopsyDone: { who: 'lab', lines: ['해부를 마쳤습니다. 냄새는 며칠 갈 겁니다.', '안을 들여다보니 만든 쪽의 생각이 조금 보입니다.'] },
  interrogationDone: { who: 'lab', lines: ['말을 했다기보다, 새어 나온 것을 받아 적었습니다.'] },
  enhanceDone: { who: 'lab', lines: ['경과가 좋습니다. 내일부터 움직여도 됩니다.', '거울을 오래 보더군요. 곧 익숙해질 겁니다.'] },
  recruitArrived: { who: 'ops', lines: ['지원자가 도착했습니다. 짐은 가방 하나입니다.', '신병이 왔습니다. 길을 두 번 잃었답니다.'] },
  wingSlotOpen: { who: 'ops', lines: ['이제 혼자 올려 보내지 않아도 됩니다. 누구를 붙일지 정해 주십시오.', '편대를 짤 수 있습니다. 앞에 설 기체부터 고르시죠.'] },
  foundryDone: { who: 'engineering', lines: ['시험 사격까지 마쳤습니다. 바로 쓰셔도 됩니다.', '손본 만큼 버텨 줄 겁니다.'] },
};

/** 고르지 않았거나 시한을 넘긴 곳에서 벌어진 일. {region} 은 지역 이름 */
export const LEFT_BEHIND_LINES: Readonly<Record<'abduction' | 'terror' | 'council' | 'landed', readonly string[]>> = {
  abduction: [
    '{region}: 불 켜진 집에 사람만 없었다. 실종 신고가 밤새 이어졌다.',
    '{region}: 버스 한 대가 빈 채로 발견됐다. 시동은 걸려 있었다.',
    '{region}: 구조대가 닿았을 때는 땅이 식은 뒤였다.',
    '{region}: 마을 하나가 하룻밤 사이에 비었다. 방송은 정전이라고만 전했다.',
    '{region}: 마지막 통화는 11초였다. 그 뒤로 아무도 받지 않는다.',
  ],
  terror: ['{region}: 도심이 무너지는 장면이 온 세계에 그대로 방송됐다.', '{region}: 도와 달라는 신호가 하나씩 꺼졌다.'],
  council: ['{region}: 협약이 맡긴 일이 끝내 이뤄지지 않았다. 회의실이 조용해졌다.', '{region}: 기다리던 쪽에서 먼저 연락을 끊었다.'],
  landed: ['{region}: 착륙한 비행체가 할 일을 마치고 떠났다. 남은 것은 눌린 풀밭뿐이다.', '{region}: 내려앉았던 자리에서 주민 여럿이 돌아오지 않았다.'],
};

/** 요격하지 않은 비행체가 할 일을 마치고 사라진 뒤 */
export const CONTACT_LOST_LINES: readonly string[] = [
  '{region}: 비행체는 아무 방해도 받지 않고 밤새 머물다 떠났다.',
  '{region}: 주민들이 찍은 영상이 퍼졌다. 하늘에 뜬 그것 곁에 우리 기체는 없었다.',
  '{region}: 가축과 사람이 함께 사라졌다. 항적은 바다 위에서 끊겼다.',
];

/** 다녀온 곳의 소식 */
export const AFTERMATH_LINES: Readonly<Record<'abduction' | 'terror' | 'council' | 'landed', { success: readonly string[]; failed: readonly string[] }>> = {
  abduction: {
    success: ['{region}: 끌려가던 사람들이 집으로 돌아갔다.', '{region}: 아침 뉴스에 가족을 되찾은 사람들이 나왔다.', '{region}: 주민들이 수송기가 뜬 자리에 꽃을 두고 갔다.'],
    failed: ['{region}: 우리가 도착한 것을 모두가 보았다. 빈손으로 떠난 것도 보았다.', '{region}: 도와주러 왔던 부대마저 물러났다는 말이 퍼졌다.'],
  },
  terror: { success: ['{region}: 거리에 다시 사람이 나왔다. 무너진 벽에 감사의 말이 적혔다.'], failed: ['{region}: 막지 못했다. 이 지역의 회선은 그날 밤 끊겼다.'] },
  council: { success: ['{region}: 협약 대표가 짧은 감사 전문을 보냈다.'], failed: ['{region}: 협약 대표는 유감이라는 말만 남겼다.'] },
  landed: { success: ['{region}: 온전한 비행체가 우리 손에 들어왔다. 주민들은 처음으로 그것을 가까이서 보았다.'], failed: ['{region}: 비행체는 다시 떠올랐고, 우리는 그것을 올려다보았다.'] },
};

/** 스토리 작전에 성공한 뒤의 상황 글 (챕터 번호 → 글). next = 다음에 할 일 */
export const STORY_BRIEFS: Readonly<Record<number, { title: string; body: readonly string[]; who: SpeakerId; line: string; next: string }>> = {
  1: {
    title: '첫 신호 이후',
    body: ['도시 외곽은 조용해졌다. 하지만 같은 신호가 이제 다른 대륙에서도 잡힌다.', '한 번의 습격이 아니었다. 시작이었다.'],
    who: 'lab', line: '회수한 시료가 아직 떨립니다. 무언가에 대답하는 것처럼요.', next: '연구실에서 침공 신호를 분석하고, 하늘을 지키며 첫 비행체를 격추한다.',
  },
  2: {
    title: '추락 지점 이후',
    body: ['잔해를 실은 트럭이 새벽에 기지로 들어왔다. 안에는 조종석이 없었다.', '비행체를 움직인 것은 손이 아니라 신호였다. 신호를 내는 개체가 어딘가에 있다.'],
    who: 'engineering', line: '이음매가 없습니다. 조립한 게 아니라 길러 낸 것 같습니다.', next: '잔해를 분석하고, 살아 있는 개체를 가둘 격리 수용실과 제압 장비를 갖춘다.',
  },
  3: {
    title: '사냥 이후',
    body: ['지휘 개체가 격리 수용실에 들어온 날부터 기지의 시계가 조금씩 어긋난다.', '바깥에서는 군집이 흩어지지 않고 도시 쪽으로 모이고 있다.'],
    who: 'lab', line: '저것은 갇혀 있는데, 우리가 관찰당하는 기분이 듭니다.', next: '지휘 개체를 심문해 놈들이 다음에 노리는 곳을 알아낸다.',
  },
  4: {
    title: '공포의 밤 이후',
    body: ['날이 밝자 살아남은 사람들이 이름을 적기 시작했다. 명단은 길었지만, 비지는 않았다.', '현장에서 찾은 통신 장치는 아직도 어딘가와 말을 주고받는다.'],
    who: 'ops', line: '이번에는 놈들이 숨지 않았습니다. 들켜도 좋다는 뜻입니다.', next: '통신 장치를 해독하고 통신 해독실을 지어 송신한 곳을 거슬러 올라간다.',
  },
  5: {
    title: '역추적 이후',
    body: ['거점이 무너진 뒤 사흘 동안 신호가 멎었다. 전쟁이 시작된 뒤 처음이었다.', '나흘째, 더 깊은 곳에서 더 큰 신호가 올라왔다.'],
    who: 'lab', line: '우리가 부순 것은 입이었습니다. 심장은 따로 있습니다.', next: '거점 핵을 분석해 둥지로 들어갈 열쇠를 만든다.',
  },
  6: {
    title: '둥지 이후',
    body: ['둥지가 꺼지자 온 세계에서 군집이 한순간 멈춰 섰다. 사람들은 거리로 나와 하늘을 보았다.', '그리고 하늘에서 답이 왔다. 우리를 처음으로 똑바로 바라보는 신호였다.'],
    who: 'liaison', line: '오늘은 모든 회선이 열려 있습니다. 떠난 지역에서도 소식을 묻습니다.', next: '근원의 좌표를 계산하고 진입 관문실을 완성한다. 돌아올 수 없을지도 모른다.',
  },
};

/** 월말 평가의 말 (협약 연락관) */
export const GRADE_LINES: Readonly<Record<ReportGrade, readonly string[]>> = {
  A: ['대표들이 자리에서 일어섰습니다. 이런 회의는 처음입니다.', '이번 달에는 아무도 우리의 존재를 의심하지 않았습니다.'],
  B: ['대체로 만족하는 분위기입니다. 빠진 한 곳을 묻는 사람이 있었습니다.'],
  C: ['지원은 이어집니다. 다만 질문이 길어졌습니다.', '버티고 있다는 평가입니다. 이기고 있다는 말은 나오지 않았습니다.'],
  D: ['몇몇 대표가 회의 도중에 나갔습니다.', '변명은 한 번만 통합니다. 다음 달에는 결과가 필요합니다.'],
  F: ['오늘 회의에서는 우리 없이 버티는 방법을 논의했습니다.', '대표들은 지도에서 우리 기지가 아니라 대피소를 찾고 있었습니다.'],
};

/** 월말 평가에 적는 그달의 일: 공포 사건 종류(PanicEvent.kind) → 문구. good = 잘한 일, bad = 평가를 깎은 일, note = 평가와 무관 */
export const MONTH_EVENT_LABELS: Readonly<Record<string, { label: string; tone: 'good' | 'bad' | 'note' }>> = {
  abductionSuccess: { label: '납치 저지', tone: 'good' },
  terrorSuccess: { label: '테러 진압', tone: 'good' },
  ufoShotDown: { label: '비행체 격추', tone: 'good' },
  landedCleared: { label: '착륙지 제압', tone: 'good' },
  councilSuccess: { label: '협약 특수 임무 완수', tone: 'good' },
  requestFulfilled: { label: '협약 요청 납품', tone: 'good' },
  satelliteLaunched: { label: '위성 발사', tone: 'good' },
  alienBaseCleared: { label: '외계 거점 습격 성공', tone: 'good' },
  civilianReturned: { label: '구조한 시민 귀향', tone: 'good' },
  abductionIgnored: { label: '모두 놓친 납치 묶음', tone: 'bad' },
  terrorLost: { label: '막지 못한 테러', tone: 'bad' },
  ufoMissed: { label: '놓친 비행체', tone: 'bad' },
  landedLost: { label: '방치한 착륙지', tone: 'bad' },
  satelliteLost: { label: '잃은 위성', tone: 'bad' },
  abductionFailed: { label: '실패한 납치 대응', tone: 'note' },
  ufoEscaped: { label: '요격했으나 이탈', tone: 'note' },
  councilIgnored: { label: '거절한 협약 특수 임무', tone: 'note' },
  civiliansLost: { label: '지키지 못한 구조 요청', tone: 'note' },
  councilFailed: { label: '실패한 협약 특수 임무', tone: 'note' },
};

/** 문구 하나를 고른다. 열쇠가 같으면 늘 같은 문구 (Math.random 을 쓰지 않는다) */
export function pickLine(lines: readonly string[], key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return lines[(h >>> 0) % lines.length];
}

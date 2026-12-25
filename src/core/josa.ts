// 받침에 맞는 조사 고르기. 이름이 실행 중에 정해지는 글("남미 북부가", "레이저 저격총을")은 모두 이 함수로 붙인다.

/** 받침이 있을 때의 꼴로 부른다. '으로'는 ㄹ 받침 뒤에서도 '로'가 된다 */
export type Josa = '이' | '을' | '은' | '과' | '으로';

const OPEN: Readonly<Record<Josa, string>> = { 이: '가', 을: '를', 은: '는', 과: '와', 으로: '로' };

/** ㄹ 받침의 자리 (한글 음절의 종성 번호) */
const RIEUL = 8;
/** 숫자와 영문자를 읽은 소리의 받침. 영 일 삼 육 칠 팔 / 엘 엠 엔 알. 나머지는 받침이 없다 */
const READ: Readonly<Record<string, number>> = { 0: 21, 1: RIEUL, 3: 16, 6: 1, 7: RIEUL, 8: RIEUL, L: RIEUL, M: 16, N: 4, R: RIEUL };

/** 마지막으로 소리 나는 글자의 받침 번호 (0 = 없음). 닫는 따옴표와 괄호, 문장 부호는 건너뛴다 */
function finalSound(word: string): number {
  for (let i = word.length - 1; i >= 0; i--) {
    const code = word.charCodeAt(i) - 0xac00;
    if (code >= 0 && code < 11172) return code % 28;
    if (/[0-9A-Za-z]/.test(word[i])) return READ[word[i].toUpperCase()] ?? 0;
  }
  return 0;
}

/** 낱말에 맞는 조사만 */
export function josa(word: string, form: Josa): string {
  const final = finalSound(word);
  return final === 0 || (form === '으로' && final === RIEUL) ? OPEN[form] : form;
}

/** 낱말 + 맞는 조사. 예: withJosa('남미 북부', '이') → "남미 북부가" */
export function withJosa(word: string, form: Josa): string {
  return word + josa(word, form);
}

const FORM: Readonly<Record<string, Josa>> = { 이: '이', 가: '이', 을: '을', 를: '을', 은: '은', 는: '은', 과: '과', 와: '과', 으로: '으로', 로: '으로' };

/** 글 속의 {key} 를 낱말로 바꾼다. 바로 뒤에 조사가 붙어 있으면 받침에 맞게 고친다 ("{region}이" → "남미 북부가") */
export function fillWord(text: string, key: string, word: string): string {
  return text.replace(new RegExp(`\\{${key}\\}(?:(으로|[이가을를은는과와로])(?![가-힣]))?`, 'g'), (_, found?: string) => (found ? withJosa(word, FORM[found]) : word));
}

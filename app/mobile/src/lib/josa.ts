// 이름 뒤 조사를 받침에 맞춰 고른다. 앱 이름이 바뀌어도 "필듀는/잘챙은"처럼 자연스럽게 붙는다.
const PAIRS: Record<string, [string, string]> = {
  은: ['은', '는'], 는: ['은', '는'],
  이: ['이', '가'], 가: ['이', '가'],
  을: ['을', '를'], 를: ['을', '를'],
  과: ['과', '와'], 와: ['과', '와'],
  으로: ['으로', '로'], 로: ['으로', '로'],
};

export function josa(word: string, particle: string): string {
  const pair = PAIRS[particle];
  if (!pair) return word + particle;
  const last = word.charCodeAt(word.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return word + pair[1]; // 한글이 아니면 받침 없는 쪽
  const jong = (last - 0xac00) % 28;
  if (pair[0] === '으로' && jong === 8) return word + '로'; // ㄹ 받침은 "로"
  return word + (jong ? pair[0] : pair[1]);
}

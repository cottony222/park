// 영양제 이름 자동완성. 휴대폰 안에서만 검색하고 검색어를 밖으로 보내지 않는다.
// 한두 글자, 초성(예: ㅁㅋ → 밀크씨슬), 영어, 다른 이름(실리마린 → 밀크씨슬)으로 찾는다.

export interface ProductLabel {
  servingSize: string; // 라벨의 1회 제공량 (예: 1 Softgel)
  servingCount?: number; // 1회 제공량의 알 수
  ingredients: { nutrientId?: string; name: string; amount: number; unit: string }[];
  source: string; // 출처 URL
  checkedAt: string; // 수집한 날짜
}

export interface NameItem {
  name: string;
  kind: 'ingredient' | 'product' | 'mine';
  brand?: string;
  aliases?: string[];
  label?: ProductLabel;
}

const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

export function normalize(s: string): string {
  return s.toLowerCase().replace(/[\s\-_·.+()]/g, '');
}

export function choseong(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    out += c >= 0xac00 && c <= 0xd7a3 ? CHO[Math.floor((c - 0xac00) / 588)] : ch;
  }
  return out;
}

const isAllChoseong = (s: string) => s.length > 0 && [...s].every(ch => CHO.includes(ch));

/** 낮을수록 위에 보인다. 맞지 않으면 null */
function score(item: NameItem, q: string): number | null {
  const fields = [item.name, ...(item.aliases ?? []), ...(item.brand ? [item.brand] : [])].map(normalize);
  const nameN = fields[0];
  if (isAllChoseong(q)) {
    const cs = fields.map(f => choseong(f));
    if (cs[0].startsWith(q)) return 10;
    if (cs.some(c => c.startsWith(q))) return 20;
    if (cs.some(c => c.includes(q))) return 30;
    return null;
  }
  if (nameN.startsWith(q)) return 0;
  if (fields.some(f => f.startsWith(q))) return 5;
  if (nameN.includes(q)) return 15;
  if (fields.some(f => f.includes(q))) return 25;
  return null;
}

const KIND_ORDER: Record<NameItem['kind'], number> = { mine: 0, ingredient: 1, product: 2 };

export function suggest(query: string, items: NameItem[], limit = 8): NameItem[] {
  const q = normalize(query);
  if (!q) return [];
  const seen = new Set<string>();
  return items
    .map(item => ({ item, s: score(item, q) }))
    .filter((x): x is { item: NameItem; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind] || a.item.name.length - b.item.name.length)
    .map(x => x.item)
    .filter(i => (seen.has(i.name) ? false : (seen.add(i.name), true)))
    .slice(0, limit);
}

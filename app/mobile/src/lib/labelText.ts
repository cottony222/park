// 라벨 글자(휴대폰 '텍스트 스캔'이나 붙여 넣기로 받은 글)를 성분표로 바꾼다.
// 모두 기기 안에서 처리하고, 글자를 어디에도 보내지 않는다.
import type { Nutrient } from './nutrition.ts';
import { findNutrient } from './nutrition.ts';

export interface ParsedIngredient { name: string; amount: number; unit: string; nutrientId?: string }
export interface ParsedLabel { ingredients: ParsedIngredient[]; servingCount?: number }

// 영양제 성분이 아닌 열량·다량영양소 줄은 건너뛴다.
const SKIP = [
  '열량', '탄수화물', '당류', '단백질', '지방', '포화지방', '트랜스지방', '콜레스테롤', '나트륨', '식이섬유', '내용량', '총내용량',
  'calories', 'totalfat', 'saturatedfat', 'transfat', 'cholesterol', 'sodium', 'totalcarbohydrate', 'sugars', 'totalsugars',
  'addedsugars', 'protein', 'dietaryfiber', 'servingsize', 'servingspercontainer',
].map(s => s.toLowerCase());

const AMOUNT = /(?<![\p{L}\d.\-])(\d[\d,]*(?:\.\d+)?)\s*(억\s*CFU|billion\s*CFU|mg\s*NE|mg\s*α-?TE|mg\s*a-?TE|μg\s*RAE|μg\s*DFE|mcg\s*RAE|mcg\s*DFE|mg|μg|mcg|IU|g)(?![\p{L}])/giu;

function cleanText(text: string): string {
  return text
    .replace(/㎎/g, 'mg').replace(/㎍/g, 'μg').replace(/µ/g, 'μ')
    .replace(/(\d)\s*ug\b/gi, '$1 μg')
    .replace(/I\.U\./gi, 'IU');
}

function canonicalUnit(raw: string): string {
  const u = raw.replace(/\s+/g, ' ').trim();
  const low = u.toLowerCase();
  if (low.startsWith('억')) return '억 CFU';
  if (low.startsWith('billion')) return 'billion CFU';
  if (low === 'iu') return 'IU';
  if (/^mg\s*(α|a)-?te$/.test(low)) return 'mg α-TE';
  if (low === 'mg ne') return 'mg NE';
  if (/^(μg|mcg) rae$/.test(low)) return 'μg RAE';
  if (/^(μg|mcg) dfe$/.test(low)) return 'μg DFE';
  if (low === 'mcg') return 'μg';
  return low === 'μg' ? 'μg' : low;
}

/** 성분 이름 후보: 괄호 설명·점선·기호를 걷어 낸 것부터 차례로 */
function nameCandidates(segment: string): string[] {
  const lines = segment.replace(/\d[\d,.]*\s*%/g, ' ').split(/\n/).map(l => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] ?? '';
  const base = last.replace(/^[•·*\-–—\s]+/, '').replace(/[.:…·\s]+$/, '').replace(/\.{2,}/g, ' ').trim();
  const noParen = base.replace(/\([^)]*\)?/g, ' ').replace(/\s+/g, ' ').trim();
  const out = [noParen, base, noParen.replace(/(의\s*합|\s*수)$/, '').trim()];
  return [...new Set(out.filter(s => s.length >= 1))];
}

// 기준표에 없는 이름은 더 엄격하게: 숫자·열량 단어·다량영양소가 섞이면 버린다.
function looksLikeName(s: string): boolean {
  const letters = s.match(/[\p{L}]/gu)?.length ?? 0;
  const key = s.toLowerCase().replace(/\s/g, '');
  return letters >= 2 && s.length <= 40 && !/\d/.test(s) && !/kcal|섭취량|기준치/.test(key) && !SKIP.some(w => key.includes(w));
}

export function parseLabelText(text: string, nutrients: Nutrient[]): ParsedLabel {
  const src = cleanText(text);
  const ingredients: ParsedIngredient[] = [];
  const seen = new Set<string>();
  let prevEnd = 0;
  for (const m of src.matchAll(AMOUNT)) {
    const start = m.index ?? 0;
    const segment = src.slice(prevEnd, start);
    prevEnd = start + m[0].length;
    const cands = nameCandidates(segment);
    if (!cands.length) continue;
    const amount = Number(m[1].replace(/,/g, ''));
    if (!(amount > 0)) continue;
    const unit = canonicalUnit(m[2]);
    let n: Nutrient | undefined;
    for (const c of cands) { n = findNutrient(c, nutrients); if (n) break; }
    const name = n ? n.name : cands[0];
    const key = (n ? n.id : name).toLowerCase().replace(/\s/g, '');
    if (SKIP.includes(key) || seen.has(key)) continue;
    if (!n && !looksLikeName(name)) continue;
    seen.add(key);
    let u = unit;
    if (n && n.units[u] === undefined) {
      // 'μg'처럼 꼬리표 없는 단위만 맞는 경우 등
      const plain = u.split(' ')[0];
      u = n.units[plain] !== undefined ? plain : u;
    }
    ingredients.push({ name, amount, unit: u, nutrientId: n?.id });
  }
  const serving = src.match(/1\s*회\s*(?:섭취량)?\s*[:\s]*(\d+)\s*(?:정|캡슐|알|포|개|소프트젤)/) ?? src.match(/serving\s*size[:\s]*(\d+)/i);
  const servingCount = serving ? Number(serving[1]) : undefined;
  return { ingredients, ...(servingCount ? { servingCount } : {}) };
}

"""외부 라벨 자료(JSON)를 search_names.json의 해외 제품 항목 label로 넣는다.
사용: python3 app/tools/import_labels.py labels.json
labels.json: [{"product": "<search_names.json의 name>", "found": true, "serving_size": "1 Softgel",
               "ingredients": [{"name": "Vitamin D3", "amount": 50, "unit": "mcg"}], "source_url": "..."}]
성분 이름은 nutrients.json의 이름·별칭과 맞추고, 못 맞추면 라벨 이름 그대로 둔다."""
import json, re, sys, datetime, pathlib

root = pathlib.Path(__file__).resolve().parent.parent / 'shared' / 'data'
nutrients = json.load(open(root / 'nutrients.json'))['nutrients']
names_path = root / 'search_names.json'
names = json.load(open(names_path))

def norm(s):
    s = re.sub(r'\(.*?\)', '', s.lower())
    return re.sub(r'[\s\-_·.+,]', '', s)

alias = {}
for n in nutrients:
    for a in [n['name'], n['id'], *n['aliases']]:
        alias.setdefault(norm(a), n)

def unit_fix(u):
    u = u.strip().replace('mcg', 'μg')
    return u

def match(name):
    key = norm(name)
    if key in alias: return alias[key]
    if 'extract' in key or 'blend' in key:  # 추출물·혼합물 무게는 유효성분 양이 아니라서 맞추지 않는다
        return None
    for k, n in alias.items():  # "Vitamin D3 (as cholecalciferol)" 같은 꼴
        if len(k) >= 4 and key.startswith(k): return n
    return None

COUNT = re.compile(r'^(\d+)\s*(softgel|capsule|tablet|veg|vcap|caplet|gumm|chew)', re.I)
labels = json.load(open(sys.argv[1]))
today = datetime.date.today().isoformat()
by_name = {i['name']: i for i in names['items']}
report = []
for lab in labels:
    item = by_name.get(lab['product'])
    if not item or not lab.get('found'):
        report.append(f"건너뜀: {lab['product']} ({lab.get('note', '')})"); continue
    ings = []
    for e in lab['ingredients']:
        if not isinstance(e.get('amount'), (int, float)) or e['amount'] <= 0: continue
        n = match(e['name'])
        unit = unit_fix(e['unit'])
        if n and unit not in n['units']:
            alt = unit.split(' ')[0]
            unit = alt if alt in n['units'] else unit
        if n and unit in n['units']:
            ings.append({'nutrientId': n['id'], 'name': n['name'], 'amount': e['amount'], 'unit': unit})
        else:
            ings.append({'name': e['name'], 'amount': e['amount'], 'unit': unit})
            report.append(f"  기준표에 없음: {lab['product']} / {e['name']} {e['amount']}{unit}")
    m = COUNT.match(lab.get('serving_size', '').strip())
    item['label'] = {'servingSize': lab.get('serving_size', ''), **({'servingCount': int(m.group(1))} if m else {}),
                     'ingredients': ings, 'source': lab.get('source_url', ''), 'checkedAt': today}
    if lab.get('label_name'): item.setdefault('aliases', []).append(lab['label_name'])
    report.append(f"넣음: {lab['product']} 성분 {len(ings)}개")
json.dump(names, open(names_path, 'w'), ensure_ascii=False, indent=1)
print('\n'.join(report))

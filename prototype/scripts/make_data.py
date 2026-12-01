"""시제품용 제품 데이터 만들기.

../데이터수집/data/htfs_products.json(전체 수집 결과)에서
대표 제품군별로 실제 제품을 골라 src/products.js 로 만든다.
실행: python3 scripts/make_data.py
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "..", "데이터수집", "data", "htfs_products.json")
OUT = os.path.join(HERE, "..", "src", "products.js")

# (제품군, 조건, 개수)
GROUPS = [
    ("멀티비타민", lambda p, s: {"비타민C", "비타민D", "아연"} <= s and len(s) >= 6, 50),
    ("오메가3", lambda p, s: "EPA+DHA" in s, 40),
    ("유산균", lambda p, s: "프로바이오틱스" in s, 40),
    ("홍삼", lambda p, s: "진세노사이드 Rg1+Rb1+Rg3" in s, 30),
    ("비타민D", lambda p, s: "비타민D" in s and len(s) <= 2, 20),
    ("비타민C", lambda p, s: "비타민C" in s and len(s) <= 3 and any(i["std"] == "비타민C" and i["unit"] == "mg" and i["amount"] >= 500 for i in p["ingredients"]), 20),
    ("마그네슘", lambda p, s: "마그네슘" in s and len(s) <= 4, 25),
    ("루테인", lambda p, s: "루테인" in s, 25),
    ("밀크씨슬", lambda p, s: "실리마린" in s, 25),
    ("칼슘", lambda p, s: "칼슘" in s and len(s) <= 4, 20),
    ("철분", lambda p, s: "철" in s and len(s) <= 4, 20),
    ("코엔자임Q10", lambda p, s: "코엔자임Q10" in s, 15),
    ("가르시니아", lambda p, s: "가르시니아 HCA" in s, 15),
    ("콜라겐", lambda p, s: "콜라겐" in p["name"], 10),
]

def short(t, n):
    t = re.sub(r"\s+", " ", (t or "")).strip()
    return t if len(t) <= n else t[: n - 1] + "…"

prods = json.load(open(SRC, encoding="utf-8"))
pool = [p for p in prods if p["ingredients"] and not p.get("export_only") and p["name"].strip()]
pool.sort(key=lambda p: p.get("registered") or "", reverse=True)   # 최근 신고 제품 먼저

picked, seen_ids, seen_names = [], set(), set()
for gname, cond, n in GROUPS:
    c = 0
    for p in pool:
        if c >= n:
            break
        if p["id"] in seen_ids:
            continue
        key = re.sub(r"\s+", "", p["name"])
        if key in seen_names:
            continue
        s = {i["std"] for i in p["ingredients"]}
        if not cond(p, s):
            continue
        seen_ids.add(p["id"]); seen_names.add(key); c += 1
        picked.append({
            "id": p["id"], "g": gname,
            "n": short(p["name"], 40), "c": short(p["company"], 24),
            "s": short(p["serving"], 70),
            "i": [[i["std"], i["amount"], i["unit"], i["basis"]] for i in p["ingredients"]][:12],
        })
    print(f"{gname}: {c}")

with open(OUT, "w", encoding="utf-8") as f:
    f.write("// 자동 생성: scripts/make_data.py\n")
    f.write("// 출처: 식품의약품안전처 건강기능식품정보 (공공데이터포털), 시제품용 일부 발췌\n")
    f.write("export default ")
    json.dump(picked, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")
print("total", len(picked), "bytes", os.path.getsize(OUT))

"""식약처 「건강기능식품정보」 API로 국내 건강기능식품 제품 정보를 모으고,
기준규격에서 성분별 표시량을 뽑아 앱에서 바로 쓸 자료로 만든다.

출처: 공공데이터포털 15056760 (식품의약품안전처_건강기능식품정보)
      https://apis.data.go.kr/1471000/HtfsInfoService03
이용허락범위: 제한 없음 / 개발계정 하루 10,000건

사용법
  1) 인증키 준비: 환경변수 DATA_GO_KR_KEY 에 공공데이터포털 '일반 인증키(Decoding)'
     또는 --key-file 경로의 파일 첫 줄에 같은 키
  2) 시험:   python3 collect_htfs.py --pages 1   (상세 100건)
  3) 전체:   python3 collect_htfs.py
  4) 다시 만들기만: python3 collect_htfs.py --build-only

  중간에 끊겨도 다시 실행하면 이어서 받는다 (data/raw/state.json).
"""

import argparse
import csv
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter

from ingredient_names import standard_name
from parse_standard import parse_standard

BASE = "https://apis.data.go.kr/1471000/HtfsInfoService03"
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
RAW = os.path.join(DATA, "raw")
LIST_FILE = os.path.join(RAW, "htfs_list.jsonl")
ITEM_FILE = os.path.join(RAW, "htfs_items.jsonl")
STATE_FILE = os.path.join(RAW, "state.json")

# API 응답 필드 이름 후보 (기관이 이름을 바꿔도 찾을 수 있게 여러 개)
FIELDS = {
    "id": ["STTEMNT_NO", "PRDLST_REPORT_NO", "sttemntNo"],
    "name": ["PRDUCT", "PRDLST_NM", "prduct"],
    "company": ["ENTRPS", "BSSH_NM", "entrps"],
    "registered": ["REGIST_DT", "PRMS_DT"],
    "shape": ["SUNGSANG", "PRDT_SHAP_CD_NM"],
    "serving": ["SRV_USE", "NTK_MTHD"],
    "function": ["MAIN_FNCTN", "PRIMARY_FNCLTY"],
    "caution": ["INTAKE_HINT1", "IFTKN_ATNT_MATR_CN"],
    "storage": ["PRSRV_PD", "CSTDY_MTHD"],
    "expiry": ["DISTB_PD", "POG_DAYCNT"],
    "standard": ["BASE_STANDARD", "STDR_STND"],
}


def pick(row, key):
    lower = {k.lower(): v for k, v in row.items()}
    for cand in FIELDS[key]:
        if cand in row and row[cand] not in (None, ""):
            return str(row[cand]).strip()
        v = lower.get(cand.lower())
        if v not in (None, ""):
            return str(v).strip()
    return ""


def load_key(path):
    if path:
        with open(path, encoding="utf-8") as f:
            return f.readline().strip()
    return os.environ.get("DATA_GO_KR_KEY", "").strip()


def ssl_context():
    ca = os.environ.get("SSL_CERT_FILE")
    if not ca and os.path.exists("/root/.ccr/ca-bundle.crt"):
        ca = "/root/.ccr/ca-bundle.crt"
    return ssl.create_default_context(cafile=ca) if ca else ssl.create_default_context()


CTX = ssl_context()


def call(op, params, key, tries=8):
    """API 호출. 연결이 자주 끊기는 환경이라 간격을 늘려 가며 다시 시도한다."""
    q = dict(params, serviceKey=key, type="json")
    url = f"{BASE}/{op}?{urllib.parse.urlencode(q)}"
    wait = 3
    last = None
    for attempt in range(1, tries + 1):
        try:
            try:
                with urllib.request.urlopen(url, context=CTX, timeout=40) as r:
                    body = r.read().decode("utf-8", "replace")
            except urllib.error.HTTPError as he:
                # 인증키 오류도 403 등으로 오는데, 본문에 이유가 들어 있다
                body = he.read().decode("utf-8", "replace")
                if "cmmMsgHeader" not in body:
                    raise
            data = json.loads(body)
            head = data.get("OpenAPI_ServiceResponse", {}).get("cmmMsgHeader")
            if head:  # 인증·한도 오류는 다시 해도 소용없음
                raise SystemExit(f"API 오류: {head.get('errMsg')} / {head.get('returnAuthMsg')}")
            code = str(data.get("header", {}).get("resultCode", "00"))
            if code not in ("00", "0"):
                raise SystemExit(f"API 결과 코드 {code}: {data.get('header', {}).get('resultMsg')}")
            return data
        except SystemExit:
            raise
        except (urllib.error.URLError, ConnectionError, TimeoutError, json.JSONDecodeError, OSError) as e:
            last = e
            print(f"  연결 실패({attempt}/{tries}): {e}; {wait}초 뒤 다시", file=sys.stderr)
            time.sleep(wait)
            wait = min(wait * 2, 60)
    raise SystemExit(f"계속 실패해서 멈춤: {last}")


def rows_of(data):
    """응답 body.items 의 여러 모양을 행 목록으로 바꾼다."""
    body = data.get("body", {})
    items = body.get("items", [])
    if isinstance(items, dict):
        items = items.get("item", [])
    if isinstance(items, dict):
        items = [items]
    out = []
    for it in items or []:
        if isinstance(it, dict) and set(it.keys()) == {"item"}:
            it = it["item"]
        if isinstance(it, dict):
            out.append(it)
    return out, int(body.get("totalCount") or 0)


def load_state():
    if os.path.exists(STATE_FILE):
        with open(STATE_FILE, encoding="utf-8") as f:
            return json.load(f)
    return {"next_page": 1, "total": None, "items_done": []}


def save_state(st):
    with open(STATE_FILE, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False)


def collect_list(key, max_pages, rows_per_page):
    st = load_state()
    page = st["next_page"]
    fetched = 0
    while True:
        if max_pages and fetched >= max_pages:
            break
        data = call("getHtfsList01", {"pageNo": page, "numOfRows": rows_per_page}, key)
        rows, total = rows_of(data)
        st["total"] = total
        if not rows:
            break
        with open(LIST_FILE, "a", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        if page == 1 and rows:
            print("응답 필드:", ", ".join(rows[0].keys()))
        print(f"목록 {page}쪽: {len(rows)}건 (전체 {total}건)")
        page += 1
        fetched += 1
        st["next_page"] = page
        save_state(st)
        if (page - 1) * rows_per_page >= total:
            break
        time.sleep(0.5)
    return st


def collect_detail_pages(key, max_pages, rows_per_page):
    """상세 API(getHtfsItem01)를 신고번호 없이 쪽 단위로 받는다.
    목록 API에는 기준규격이 없어서, 이 방식이 호출 수가 가장 적다 (100건씩 약 470번)."""
    st = load_state()
    page = st.get("detail_next_page", 1)
    fetched = 0
    while True:
        if max_pages and fetched >= max_pages:
            break
        data = call("getHtfsItem01", {"pageNo": page, "numOfRows": rows_per_page}, key)
        rows, total = rows_of(data)
        st["total"] = total
        if not rows:
            break
        with open(ITEM_FILE, "a", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        if page == 1:
            print("응답 필드:", ", ".join(rows[0].keys()))
        print(f"상세 {page}쪽: {len(rows)}건 (전체 {total}건)", flush=True)
        page += 1
        fetched += 1
        st["detail_next_page"] = page
        save_state(st)
        if (page - 1) * rows_per_page >= total:
            break
        time.sleep(0.4)
    return st


def read_jsonl(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]


def collect_items(key, max_calls):
    """목록에 기준규격이 없으면 제품별 상세를 받아 채운다 (하루 한도 고려)."""
    rows = read_jsonl(LIST_FILE)
    if rows and pick(rows[0], "standard"):
        print("목록에 기준규격이 들어 있어 상세 조회는 건너뜀")
        return
    st = load_state()
    done = set(st.get("items_done", []))
    calls = 0
    for r in rows:
        pid = pick(r, "id")
        if not pid or pid in done:
            continue
        if calls >= max_calls:
            print(f"오늘 상세 조회 한도({max_calls}건)에 도달. 내일 다시 실행하면 이어서 받음")
            break
        data = call("getHtfsItem01", {"STTEMNT_NO": pid, "pageNo": 1, "numOfRows": 1}, key)
        items, _ = rows_of(data)
        with open(ITEM_FILE, "a", encoding="utf-8") as f:
            for it in items:
                f.write(json.dumps(it, ensure_ascii=False) + "\n")
        done.add(pid)
        calls += 1
        if calls % 100 == 0:
            st["items_done"] = sorted(done)
            save_state(st)
            print(f"  상세 {calls}건 완료")
        time.sleep(0.3)
    st["items_done"] = sorted(done)
    save_state(st)


def build():
    """원본(raw)을 합쳐 앱용 자료를 만든다."""
    merged = {}
    for r in read_jsonl(LIST_FILE) + read_jsonl(ITEM_FILE):
        pid = pick(r, "id") or f"noid-{len(merged)}"
        merged.setdefault(pid, {}).update({k: v for k, v in r.items() if v not in (None, "")})

    products = []
    ing_counter = Counter()
    with_ing = 0
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, "htfs_ingredients.csv"), "w", encoding="utf-8-sig", newline="") as fcsv:
        w = csv.writer(fcsv)
        w.writerow(["품목제조번호", "제품명", "업체명", "표준성분명", "표기성분명", "표시량", "단위", "기준량", "원문"])
        for pid, r in merged.items():
            ings = parse_standard(pick(r, "standard"))
            for i in ings:
                i["std"] = standard_name(i["name"])
            if ings:
                with_ing += 1
            for i in ings:
                ing_counter[i["std"]] += 1
                w.writerow([pid, pick(r, "name"), pick(r, "company"), i["std"], i["name"], i["amount"], i["unit"], i["basis"], i["raw"]])
            products.append(
                {
                    "id": pid,
                    "name": pick(r, "name"),
                    "company": pick(r, "company"),
                    "registered": pick(r, "registered"),
                    "shape": pick(r, "shape"),
                    "serving": pick(r, "serving"),
                    "function": pick(r, "function"),
                    "caution": pick(r, "caution"),
                    "ingredients": ings,
                    "export_only": "수출용" in pick(r, "name"),
                }
            )
    with open(os.path.join(DATA, "htfs_products.json"), "w", encoding="utf-8") as f:
        json.dump(products, f, ensure_ascii=False)
    # 앱용 가벼운 파일: 제품 검색과 성분 표시에 필요한 것만
    lite = [
        {
            "id": p["id"],
            "n": p["name"],
            "c": p["company"],
            "s": p["serving"],
            "i": [[i["std"], i["amount"], i["unit"], i["basis"]] for i in p["ingredients"]],
        }
        for p in products
        if not p["export_only"]          # 수출 전용 제품은 국내 판매가 아니라 앱 검색에서 뺀다
    ]
    with open(os.path.join(DATA, "htfs_app_lite.json"), "w", encoding="utf-8") as f:
        json.dump(lite, f, ensure_ascii=False, separators=(",", ":"))
    lines = [
        f"제품 수: {len(products)}",
        f"성분을 뽑아낸 제품 수: {with_ing}",
        f"수출 전용 제품 수(앱용 파일에서 제외): {sum(1 for p in products if p['export_only'])}",
        f"앱용 파일 제품 수: {len(lite)}",
        f"서로 다른 표준 성분명 수: {len(ing_counter)}",
        "많이 나온 성분 상위 40개:",
    ] + [f"  {n}\t{c}" for n, c in ing_counter.most_common(40)]
    with open(os.path.join(DATA, "summary.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines[:4]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--key-file")
    ap.add_argument("--pages", type=int, default=0, help="목록을 이 쪽수만 받기 (시험용). 0이면 전부")
    ap.add_argument("--rows", type=int, default=100)
    ap.add_argument("--max-item-calls", type=int, default=9000, help="하루 상세 조회 한도")
    ap.add_argument("--build-only", action="store_true")
    a = ap.parse_args()
    os.makedirs(RAW, exist_ok=True)
    if not a.build_only:
        key = load_key(a.key_file)
        if not key:
            raise SystemExit("인증키가 없습니다. DATA_GO_KR_KEY 환경변수나 --key-file 을 지정하세요.")
        collect_detail_pages(key, a.pages, a.rows)
    build()


if __name__ == "__main__":
    main()

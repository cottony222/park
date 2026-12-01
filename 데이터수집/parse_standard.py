"""건강기능식품 '기준규격' 문장에서 성분별 표시량을 뽑아내는 분석기.

실제 식약처 자료에서 본 형식들:
    (2) 비타민 C : 표시량(500 mg/1,200 mg)의 80~150%
    ⑵ 진세노사이드 Rg1, Rb1 및 Rg3의 합: 표시량(11.0 mg/10 g)의 80% 이상
    ② 진세노사이드 Rg1, Rb1 및 Rg3의 합 :최종제품 - 표시량(3.840㎎/9.6g)의 80% 이상
    2. 프로바이오틱스 수(표시량 300,000,000,000(3,000억) CFU/g) : 표시량 이상

규칙
  1) 기준규격을 번호(①, ⑴, (1), 1., 가.)와 줄바꿈 기준으로 항목으로 나눈다.
  2) 항목 안에서 '표시량' 뒤의 '값 단위/기준량'을 찾는다.
  3) 성분 이름은 항목의 콜론 앞부분이다. 이름 안의 '(표시량 …)'은 지운다.
  성상, 납, 대장균군처럼 표시량이 없는 항목은 성분이 아니므로 건너뛴다.
"""

import re

_UNIT_MAP = [
    (re.compile(r"㎍|μg|µg|ug|mcg", re.I), "μg"),
    (re.compile(r"㎎"), "mg"),
    (re.compile(r"㎖"), "mL"),
    (re.compile(r"ℓ"), "L"),
    (re.compile(r"\bcfu\b", re.I), "CFU"),
    (re.compile(r"(mg)\s*a-?TE\b", re.I), r"\1 α-TE"),
    (re.compile(r"(mg|μg)\s*(NE|α-TE|RAE|DFE|RE)\b"), r"\1 \2"),
]
_MULT = {"억": 1e8, "만": 1e4, "천": 1e3}

# 항목 시작 번호: ① ⑴ (1) 1. 1) 가.
# 숫자 번호는 앞이 공백·줄 시작·'/'일 때만 인정한다 ('표시량(55)'의 (55)를 번호로 오인하지 않게)
_MARK = r"(?:[①-⑳]|[⑴-⒇]|(?<![^\s/])\(\s*\d{1,2}\s*\)(?!의)|(?<![^\s/])\d{1,2}\s*[.)](?!\d)|(?<![^\s/])[가-하]\.)"

# 성분명이 아닌 꼬리표. 이 경우 윗줄(상위 항목)의 성분명을 쓴다.
_GENERIC = {"최종제품", "최종 제품", "원료성제품", "원료성 제품", "원료성", "제품", "원료", "표시량", "함량", "기준"}
_SPLIT_RE = re.compile(r"\n|(?=" + _MARK + r")")
_LEAD_RE = re.compile(r"^\s*(?:" + _MARK + r"|\d{1,2}-\d{1,2}\s*[.)]|\(\s*[가-하]\s*\)|[-·•*▶■□○●])\s*")


def normalize_unit(unit: str) -> str:
    u = (unit or "").strip()
    for pat, rep in _UNIT_MAP:
        u = pat.sub(rep, u)
    u = re.sub(r"\s*(이상|이하|미만)\s*$", "", u)
    return re.sub(r"\s+", " ", u).strip(" .,;")


def normalize_name(name: str) -> str:
    n = name
    for _ in range(2):
        n = _LEAD_RE.sub("", n).strip()
    n = re.sub(r"\(\s*표시량.*$", "", n).strip()   # 이름 속 '(표시량 …)' 제거
    n = re.sub(r"^[(\[（【「]+", "", n).strip()      # 앞에 남은 여는 괄호 '[밀크씨슬(' -> 밀크씨슬
    n = re.sub(r"\(\s*[^()]*/[^()]*\)\s*$", "", n).strip()  # 이름 끝 '(mg/900 mg)' 제거
    n = re.sub(r"\s*\(\s*%\s*\)\s*", " ", n).strip()       # '(%)' 는 이름이 아님
    n = re.sub(r"\s*-\s*(최종\s*제품|원료성\s*제품)\s*$", "", n).strip()
    n = re.sub(r"^[^;；]*[;；]\s*", "", n).strip()               # '기능성원료 ; 진세노사이드…'
    for _ in range(2):
        n = _LEAD_RE.sub("", n).strip()
    n = re.sub(r"\s+", " ", n)
    n = re.sub(r"(비타민)\s+([A-Za-z])", r"\1\2", n)
    return n.strip(" :：-")


def _balanced_after(text: str, start: int) -> str:
    """start 위치부터 괄호 짝을 맞춰, 밖으로 닫히는 ')' 직전까지 돌려준다."""
    depth = 0
    out = []
    for ch in text[start:]:
        if ch == "(":
            depth += 1
        elif ch == ")":
            if depth == 0:
                break
            depth -= 1
        out.append(ch)
    return "".join(out)


def _parse_amount(text: str):
    """'300,000,000,000(3,000억) CFU' / '1억 CFU' / '25㎍' -> (값, 단위)."""
    t = re.sub(r"\([^()]*\)", " ", text)          # '(3,000억)' 같은 덧붙임 제거
    m = re.search(r"([\d][\d.,]*)\s*(억|만|천)?\s*(.*)$", t)
    if not m:
        return None, normalize_unit(t)
    digits = m.group(1).rstrip(".,")        # '5.0.' 처럼 문장 마침표가 붙은 경우
    if re.fullmatch(r"\d{1,3}(?:\.\d{3}){2,}", digits):   # 300.000.000 처럼 점으로 천 단위 구분
        digits = digits.replace(".", "")
    try:
        num = float(digits.replace(",", "").rstrip("."))
    except ValueError:
        return None, normalize_unit(t)
    if m.group(2):
        num *= _MULT[m.group(2)]
    unit = m.group(3)
    e = re.match(r"\s*[x×*]\s*10\s*\^?\s*(\d+)\s*(.*)$", unit)
    if e:                                    # '1 x 10^10 CFU'
        num *= 10 ** int(e.group(1))
        unit = e.group(2)
    return num, normalize_unit(unit)


def _spec_in(item: str):
    """항목에서 (값 텍스트, 기준량)을 꺼낸다. 없으면 None.

    받는 형식
      A) 표시량(500 mg/1,200 mg)  /  (표시량 3,000억 CFU/g)  /  표시량: 300.000.000CFU/2,000mg
      B) 실리마린(mg/900 mg) : 표시량(130)        -> 단위·기준량이 이름 쪽 괄호에
      C) 아연 : 2.55 mg / 2 g (표시량의 80-150%)  -> 값이 콜론 바로 뒤에
    """
    # A
    for m in re.finditer(r"표시량\s*(?:의)?\s*[:：]?\s*", item):
        pos = m.end()
        inner = _balanced_after(item, pos + 1) if pos < len(item) and item[pos] == "(" else _balanced_after(item, pos)
        if re.match(r"\s*\d", inner) and "/" in inner:
            amt, basis = inner.split("/", 1)
            if re.search(r"[%~∼〜]|표시량", amt):   # '80 ~ 180%' 같은 범위는 값이 아님
                continue
            return amt.strip(), basis.strip()
    parts = re.split(r"[:：]", item, maxsplit=1)
    head, tail = parts[0], (parts[1] if len(parts) > 1 else "")
    # B
    mb = re.search(r"\(\s*([^()/]*?)\s*/\s*([^()]+?)\s*\)\s*$", head.strip())
    mv = re.search(r"표시량\s*\(\s*([\d][\d.,]*)\s*\)", tail)
    if mb and mv:
        return f"{mv.group(1)} {mb.group(1)}", mb.group(2).strip()
    # C
    mc = re.match(r"\s*([\d][\d.,]*(?:\s*\([^()]*\))?\s*(?:억|만|천)?\s*[^/()]*?)\s*/\s*([^()]+?)\s*\(\s*표시량", tail)
    if mc:
        return mc.group(1).strip(), mc.group(2).strip()
    return None


def _name_of(item: str) -> str:
    head = re.split(r"[:：]", item, maxsplit=1)[0]
    if "표시량" in head and not re.search(r"\(\s*표시량", head):
        head = head.split("표시량", 1)[0]
    return normalize_name(head)


def parse_standard(text: str):
    """기준규격 문장 -> 성분 목록 [{name, amount, unit, basis, raw}]."""
    if not text:
        return []
    # 괄호 종류 통일: 표시량[…], 표시량{…} -> 표시량(…)
    text = text.translate(str.maketrans("[]{}［］｛｝（）", "()()()()()"))
    out, seen = [], set()
    parent = ""
    for item in _SPLIT_RE.split(text):
        if not item or not item.strip():
            continue
        spec = _spec_in(item) if "표시량" in item else None
        name = _name_of(item)
        if not spec:
            if name and name not in _GENERIC:
                parent = name          # 아랫줄이 '최종제품 : 표시량(…)'일 때 이어받을 이름
            continue
        label = name
        if name in _GENERIC or not name:
            name = parent
        amt_txt, basis = spec
        amount, unit = _parse_amount(amt_txt)
        if amount is None or not name:
            continue
        lab = label.replace(" ", "")
        kind = "원료" if lab.startswith("원료성") else ("최종" if lab.startswith("최종") else "")
        if kind == "원료":
            # 원료 기준. 같은 성분의 최종제품 기준이 뒤에 나오면 그것을 쓴다.
            if any(x["name"] == name for x in out):
                continue
        if kind == "최종":
            for x in [x for x in out if x["name"] == name and x.get("_raw_label") == "원료"]:
                out.remove(x)
                seen.discard((x["name"], x["amount"], x["unit"]))
        key = (name, amount, unit)
        if key in seen:
            continue
        seen.add(key)
        out.append(
            {
                "_raw_label": kind,
                "name": name,
                "amount": amount,
                "unit": unit,
                "basis": normalize_unit(basis),
                "raw": f"{name} : {amt_txt.strip()} / {basis.strip()}",
            }
        )
    for x in out:
        x.pop("_raw_label", None)
    return out

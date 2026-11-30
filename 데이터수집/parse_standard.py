"""건강기능식품 '기준규격' 문장에서 성분별 표시량을 뽑아내는 분석기.

식약처 건강기능식품 품목신고 자료의 기준규격은 보통 이런 모양이다.
    (2) 비타민 C : 표시량(500 mg/1,200 mg)의 80~150%
    ② EPA와 DHA의 합 : 표시량(600mg/1,800mg)의 90% 이상
    프로바이오틱스 수 : 표시량(1억 CFU/2 g) 이상

여기서 '표시량(값 단위/기준량)'만 골라 성분 목록을 만든다.
성상, 납, 대장균군처럼 표시량이 없는 줄은 성분이 아니므로 건너뛴다.
"""

import re

# 단위 표기를 하나로 맞춘다
_UNIT_MAP = [
    (re.compile(r"㎍|μg|µg|ug|mcg", re.I), "μg"),
    (re.compile(r"㎎"), "mg"),
    (re.compile(r"ℓ"), "L"),
]

_MULT = {"억": 1e8, "만": 1e4, "천": 1e3}

# "이름 : 표시량(내용)" 덩어리. 이름은 콜론 앞 60자 이내.
_ITEM_RE = re.compile(
    r"(?P<name>[^:：\n]{1,80}?)\s*[:：]\s*표시량\s*\(\s*(?P<inner>[^()]*(?:\([^()]*\)[^()]*)*)\)"
)

# 이름 앞에 붙은 번호·기호
_LEAD_RE = re.compile(r"^\s*(?:\(?\d{1,2}[).]|[①-⑳]|[-·•*]|[가-하]\.)\s*")


def normalize_unit(unit: str) -> str:
    u = unit.strip()
    for pat, rep in _UNIT_MAP:
        u = pat.sub(rep, u)
    return re.sub(r"\s+", " ", u)


# 한 줄에 여러 항목이 이어질 때, 앞 항목의 꼬리("의 90% 이상 ②")를 잘라내는 구분자
_SEP_RE = re.compile(r"[①-⑳]|\(\d{1,2}\)|(?<![\w])\d{1,2}[.)]\s|%|이상|이하|미만|;")


def normalize_name(name: str) -> str:
    n = _SEP_RE.split(name)[-1]
    n = _LEAD_RE.sub("", n).strip()
    # 줄 앞에 번호가 여러 개 붙은 경우 한 번 더
    n = _LEAD_RE.sub("", n).strip()
    n = re.sub(r"\s+", " ", n)
    # "비타민 C" -> "비타민C", "비타민 B6" -> "비타민B6"
    n = re.sub(r"(비타민)\s+([A-Za-z])", r"\1\2", n)
    return n


def _parse_amount(text: str):
    """'1,200 mg' / '1억 CFU' / '25㎍' -> (값, 단위)."""
    m = re.match(r"\s*([\d.,]+)\s*(억|만|천)?\s*(.*)$", text)
    if not m:
        return None, normalize_unit(text)
    num = float(m.group(1).replace(",", ""))
    if m.group(2):
        num *= _MULT[m.group(2)]
    return num, normalize_unit(m.group(3))


def parse_standard(text: str):
    """기준규격 문장 -> 성분 목록 [{name, amount, unit, basis, raw}]."""
    if not text:
        return []
    out = []
    seen = set()
    for m in _ITEM_RE.finditer(text):
        name = normalize_name(m.group("name"))
        inner = m.group("inner")
        if "/" in inner:
            amt_txt, basis = inner.split("/", 1)
        else:
            amt_txt, basis = inner, ""
        amount, unit = _parse_amount(amt_txt)
        key = (name, amount, unit)
        if not name or key in seen:
            continue
        seen.add(key)
        out.append(
            {
                "name": name,
                "amount": amount,
                "unit": unit,
                "basis": normalize_unit(basis),
                "raw": f"{name} : 표시량({inner.strip()})",
            }
        )
    return out

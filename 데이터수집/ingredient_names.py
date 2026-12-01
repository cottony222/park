"""성분 표기를 표준 성분명으로 묶는다.

제품마다 같은 성분을 다르게 적는다.
  예) '진세노사이드 Rg1, Rb1 및 Rg3의 합', '진세노사이드Rg1,Rb1 및 Rg3의 합', 'ginsenoside Rg1,Rb1 및 Rg3합'
과다·중복 합산은 표준 성분명 기준으로 해야 정확하다.
표에 없는 성분은 기본 정리(띄어쓰기, '함량', 단위 괄호 제거)만 한 이름을 돌려준다.
"""

import re

# (패턴, 표준명). 패턴은 띄어쓰기·쉼표를 없앤 소문자 문자열에 대해 검사한다.
_RULES = [
    (r"^(진세노사이드|ginsenoside).*rg1.*rb1.*rg3|^(진세노사이드|ginsenoside).*rb1.*rg1.*rg3", "진세노사이드 Rg1+Rb1+Rg3"),
    (r"^(진세노사이드|ginsenoside).*rg1.*rb1|^(진세노사이드|ginsenoside).*rb1.*rg1", "진세노사이드 Rg1+Rb1"),
    (r"^epa(와|및|\+)?dha|^epa및dha함유유지", "EPA+DHA"),
    (r"^(셀렌|셀레늄)", "셀레늄"),
    (r"^프로바이오틱스", "프로바이오틱스"),
    (r"^(msm|엠에스엠|디메틸설폰)", "MSM(디메틸설폰)"),
    (r"hydroxycitric|^총\(?-?\)?-?hca|^총hca", "가르시니아 HCA"),
    (r"^플라보놀배당체", "플라보놀 배당체"),
    (r"^총플라보노이드", "총 플라보노이드"),
    (r"^총폴리페놀", "총 폴리페놀"),
    (r"^(l-)?테아닌", "L-테아닌"),
    (r"^크레아틴", "크레아틴"),
    (r"^코엔자임q10", "코엔자임Q10"),
    (r"^비타민d[23]?$", "비타민D"),
    (r"^비타민k[12]?$", "비타민K"),
    (r"^비타민a$|^비타민a\(", "비타민A"),
    (r"^베타카로틴|^β-카로틴", "베타카로틴"),
    (r"^대두이소플라본", "대두이소플라본"),
    (r"^(gamma|γ)-?aminobutyricacid|^가바$|^gaba$", "GABA"),
    (r"^감마리놀렌산", "감마리놀렌산"),
    (r"^식이섬유", "식이섬유"),
    (r"^철$|^철분$", "철"),
]
_COMPILED = [(re.compile(p), name) for p, name in _RULES]


def clean_name(name: str) -> str:
    """표에 없는 성분용 기본 정리."""
    n = (name or "").strip()
    n = re.sub(r"\s*함량\s*$", "", n)
    n = re.sub(r"\s*\((mg|μg|g|%|mg NE|mg α-TE|μg RAE|μg DFE)\)\s*$", "", n)
    n = re.sub(r"\s+", " ", n)
    return n.strip()


def standard_name(name: str) -> str:
    n = clean_name(name)
    key = re.sub(r"[\s,·]", "", n).lower()
    for pat, std in _COMPILED:
        if pat.search(key):
            return std
    return n

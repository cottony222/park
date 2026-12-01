"""ingredient_names 시험. 실행: python3 test_ingredient_names.py"""
from ingredient_names import standard_name

CASES = {
    "진세노사이드 Rg1, Rb1 및 Rg3의 합": "진세노사이드 Rg1+Rb1+Rg3",
    "진세노사이드Rg1,Rb1 및 Rg3의 합": "진세노사이드 Rg1+Rb1+Rg3",
    "ginsenoside Rg1,Rb1 및 Rg3합": "진세노사이드 Rg1+Rb1+Rg3",
    "진세노 사이드Rb1,Rg1및Rg3의합": "진세노사이드 Rg1+Rb1+Rg3",
    "진세노사이드 Rg1과 Rb1의 합": "진세노사이드 Rg1+Rb1",
    "EPA와 DHA의 합": "EPA+DHA",
    "EPA 및 DHA 함유유지": "EPA+DHA",
    "셀렌": "셀레늄",
    "셀레늄(또는 셀렌)": "셀레늄",
    "프로바이오틱스균수": "프로바이오틱스",
    "프로바이오틱스 투입균수": "프로바이오틱스",
    "엠에스엠(MSM)": "MSM(디메틸설폰)",
    "디메틸설폰": "MSM(디메틸설폰)",
    "총(-)-Hydroxycitric acid": "가르시니아 HCA",
    "총 HCA": "가르시니아 HCA",
    "플라보놀배당체": "플라보놀 배당체",
    "테아닌": "L-테아닌",
    "크레아틴 모노하이드레이트": "크레아틴",
    "코엔자임Q10 함량": "코엔자임Q10",
    "비타민D3": "비타민D",
    "비타민K1": "비타민K",
    "비타민B6(mg)": "비타민B6",
    "아연 함량": "아연",
    "γ-aminobutyric acid": "GABA",
    "루테인": "루테인",
}
bad = [(k, standard_name(k), v) for k, v in CASES.items() if standard_name(k) != v]
for k, got, want in bad:
    print(f"FAIL {k!r}: {got!r} != {want!r}")
assert not bad, f"{len(bad)}건 실패"
print(f"표준 성분명 시험 {len(CASES)}건 통과")

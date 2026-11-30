"""parse_standard 시험. 실행: python3 test_parse_standard.py"""

from parse_standard import parse_standard

SAMPLE = """(1) 성상 : 고유의 색택과 향미를 가지고 이미, 이취가 없는 정제
(2) 비타민 C : 표시량(500 mg/1,200 mg)의 80~150%
(3) 비타민D : 표시량(25㎍/1,200 mg)의 80~180%
(4) 납(mg/kg) : 1.0 이하
(5) 대장균군 : 음성"""

ONE_LINE = "① EPA와 DHA의 합 : 표시량(600mg/1,800mg)의 90% 이상 ② 비타민E : 표시량(11 mg α-TE/1,800mg)의 80~150%"

PROBIOTIC = "3. 프로바이오틱스 수 : 표시량(1억 CFU/2 g) 이상\n4. 아연 : 표시량(8.5 mg/2 g)의 80~150%"

NONE = "1. 성상 : 흰색 분말\n2. 붕해시험 : 적합"


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print("ok -", msg)


r = parse_standard(SAMPLE)
check([x["name"] for x in r] == ["비타민C", "비타민D"], "표시량 줄만 성분으로 뽑음 (성상·납·대장균군 제외)")
check(r[0]["amount"] == 500 and r[0]["unit"] == "mg" and r[0]["basis"] == "1,200 mg", "비타민C 500 mg, 기준량 유지")
check(r[1]["amount"] == 25 and r[1]["unit"] == "μg", "㎍을 μg로 통일")

r = parse_standard(ONE_LINE)
check([x["name"] for x in r] == ["EPA와 DHA의 합", "비타민E"], "한 줄에 여러 항목, 원문자 번호 제거")
check(r[1]["unit"] == "mg α-TE", "복합 단위 유지 (mg α-TE)")

r = parse_standard(PROBIOTIC)
check(r[0]["amount"] == 1e8 and r[0]["unit"] == "CFU", "'1억 CFU'를 100,000,000 CFU로 변환")
check(r[1]["name"] == "아연" and r[1]["amount"] == 8.5, "소수점 함량")

check(parse_standard(NONE) == [], "표시량이 없으면 빈 목록")
check(parse_standard("") == [] and parse_standard(None) == [], "빈 값 처리")
print("모든 시험 통과")

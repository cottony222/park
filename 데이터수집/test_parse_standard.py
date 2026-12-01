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

# ---- 실제 식약처 자료에서 나온 형식 ----
REAL_PROBIO = "1. 성상 : 고유의 향미가 있고 이미·이취가 없는 노랑 하양색의 입자성이 있는 분말\n2. 프로바이오틱스 수(표시량 300,000,000,000(3,000억) CFU/g) : 표시량 이상\n3. 대장균군 : 음성\n4. 납 : 1.0 mg/kg 이하"
r = parse_standard(REAL_PROBIO)
check(len(r) == 1 and r[0]["name"] == "프로바이오틱스 수" and r[0]["amount"] == 3e11 and r[0]["unit"] == "CFU" and r[0]["basis"] == "g",
      "이름 쪽 괄호 속 표시량 (프로바이오틱스 3,000억 CFU/g)")

REAL_GINSENG1 = "① 성상 : 암갈색의 액상 ② 진세노사이드 Rg1, Rb1 및 Rg3의 합 :최종제품 - 표시량(3.840㎎/9.6g)의 80% 이상 ③ 세균수 : 1㎖ 당 3,000 CFU 이하 ④ 대장균군 : 음성"
r = parse_standard(REAL_GINSENG1)
check(len(r) == 1 and r[0]["name"] == "진세노사이드 Rg1, Rb1 및 Rg3의 합" and r[0]["amount"] == 3.84 and r[0]["unit"] == "mg",
      "콜론 뒤 '최종제품 -' 이 끼어도 추출")

REAL_GINSENG2 = "⑴ 성상: 고유의 색택과 향미를 가지며 이미와 이취가 없는 액상\n⑵ 진세노사이드 Rg1, Rb1 및 Rg3의 합: 표시량(11.0 mg/10 g)의 80% 이상\n⑶ 세균수(CFUs/g, 1mL당): 100  이하"
r = parse_standard(REAL_GINSENG2)
check(len(r) == 1 and r[0]["name"] == "진세노사이드 Rg1, Rb1 및 Rg3의 합" and r[0]["amount"] == 11.0,
      "괄호 숫자 번호 ⑴ ⑵ 제거")
print("실제 형식 시험 통과")

# ---- 놓쳤던 실제 형식 (200건 표본에서 발견) ----
r = parse_standard("성상:고유의 향미를 가지는 회백색의 분말\n프로바이오틱스 수  표시량: 300.000.000CFU/2,000mg\n대장균 군 : 음성")
check(len(r) == 1 and r[0]["amount"] == 3e8 and r[0]["unit"] == "CFU" and r[0]["basis"] == "2,000mg", "'표시량:' 뒤 값, 점으로 천 단위 구분")

r = parse_standard("① 성상 : 제피정제 ② 실리마린(mg/900 mg) : 표시량(130)의 80~120% ③ 셀레늄(μg/900 mg) : 표시량(55)의 80~150%")
check([(x["name"], x["amount"], x["unit"], x["basis"]) for x in r] == [("실리마린", 130.0, "mg", "900 mg"), ("셀레늄", 55.0, "μg", "900 mg")],
      "단위·기준량이 이름 괄호에 있는 형식 (실리마린(mg/900 mg) : 표시량(130))")

r = parse_standard("① 성상 : 분말 ② 아연 : 2.55 mg / 2 g (표시량의 80-150%) ③ 프로바이오틱스 수 : 10,000,000,000(100억) CFU / 2 g (표시량 이상) ④ 대장균군 : 음성")
check([(x["name"], x["amount"], x["unit"], x["basis"]) for x in r] == [("아연", 2.55, "mg", "2 g"), ("프로바이오틱스 수", 1e10, "CFU", "2 g")],
      "값이 콜론 바로 뒤에 오는 형식 (아연 : 2.55 mg / 2 g (표시량의 …))")
print("추가 형식 시험 통과")

# ---- 윗줄 성분명 이어받기 ----
r = parse_standard("1. 성상 : 액상\n2. 진세노사이드 Rb1, Rg1 및 Rg3의 합\n 1) 원료성제품 : 표시량 (30mg/g) 이상\n 2) 최종제품 : 표시량 (3mg/g)의 80% 이상\n3. 세균수 : 1ml 당 3,000 이하")
check([(x["name"], x["amount"]) for x in r] == [("진세노사이드 Rb1, Rg1 및 Rg3의 합", 3.0)], "'최종제품' 줄은 윗줄 성분명을 쓰고 원료 기준보다 우선")
r = parse_standard("2.진세노사이드 Rg1+Rb1+Rg3의 합\n  *원료성제품: 표시량(7mg/g)이상\n3.세균수: 3,000이하(1ml당)")
check([(x["name"], x["amount"]) for x in r] == [("진세노사이드 Rg1+Rb1+Rg3의 합", 7.0)], "원료 기준만 있으면 그것을 씀")
print("이어받기 시험 통과")

# ---- 2차 보완 ----
r = parse_standard("1. 성상 : 액상\n2. 진세노사이드 Rb1, Rg1 및 Rg3의 합 \n 1) 원료성제품 : 표시량 (30mg/g) 이상\n 2) 최종제품 : 표시량 (30mg/g)의 80% 이상\n3. 세균수 : 1ml 당 3,000 이하")
check([(x["name"], x["amount"]) for x in r] == [("진세노사이드 Rb1, Rg1 및 Rg3의 합", 30.0)], "원료·제품 기준 값이 같아도 하나는 남김")
r = parse_standard("② 비타민B12 : 표시량의 80 ~ 180% (표시량 : 4 μg/2 g)")
check(len(r) == 1 and r[0]["amount"] == 4 and r[0]["unit"] == "μg", "표시량이 두 번 나오면 숫자가 붙은 쪽을 씀")
r = parse_standard("① 나이아신 : 표시량(15 mgNE/1 g)의 80~150% ② 프로바이오틱스 수 : 표시량(1 x 10^10 cfu/g) 이상")
check([(x["unit"], x["amount"]) for x in r] == [("mg NE", 15.0), ("CFU", 1e10)], "단위 통일(mgNE, cfu) 과 지수 표기")
r = parse_standard("2. 진세노사이드 합\n 2-1) 원료성 : 표시량(20mg/g) 이상\n 2-2) 최종제품 : 표시량(5mg/g)의 80% 이상")
check([(x["name"], x["amount"]) for x in r] == [("진세노사이드 합", 5.0)], "'2-1)' 번호와 '원료성' 꼬리표 처리")
print("2차 보완 시험 통과")

# ---- 괄호 종류, '표시량의(…)' ----
r = parse_standard("2. 프로바이오틱스수 : 표시량[100,000,000(1억)CFU/2g]의 이상\n3. 코로솔산 : 표시량[1.3mg/2g]의 80~120%")
check([(x["name"], x["amount"], x["unit"]) for x in r] == [("프로바이오틱스수", 1e8, "CFU"), ("코로솔산", 1.3, "mg")], "대괄호 표시량[…]")
r = parse_standard("2. 프로바이오틱스 수 : 표시량{10,000,000,000(100억)CFU/140mg} 이상")
check(r[0]["amount"] == 1e10 and r[0]["basis"] == "140mg", "중괄호 표시량{…}")
r = parse_standard("2.비타민B1:표시량의(1.2mg/4,100mg)80~180% / 3.나이아신:표시량의(15mgNE/4,100mg)80~150%")
check([(x["name"], x["amount"], x["unit"]) for x in r] == [("비타민B1", 1.2, "mg"), ("나이아신", 15.0, "mg NE")], "'표시량의(…)' 형식")
print("괄호 형식 시험 통과")

# ---- 숫자 뒤 마침표 ----
r = parse_standard("2. 아연 : 표시량(5.0./2 g)의 80~150%")
check(r[0]["amount"] == 5.0, "'5.0.' 은 5.0 (50 아님)")
r = parse_standard("프로바이오틱스 수 표시량: 300.000.000CFU/2,000mg")
check(r[0]["amount"] == 3e8, "'300.000.000' 은 천 단위 구분")
print("마침표 시험 통과")

r = parse_standard("2. [밀크씨슬(표시량 : 130mg / 700mg)\n3. 비타민B1(표시량 : 0.36mg / 700mg) 80~180%")
check([(x["name"], x["amount"]) for x in r] == [("밀크씨슬", 130.0), ("비타민B1", 0.36)], "앞에 남는 여는 괄호 제거")
print("괄호 이름 시험 통과")
r = parse_standard("① 비타민E : 표시량(11 mga-TE/1 g) ② 프로바이오틱스 수 : 표시량(1억 CFU 이상/1 g)")
check([x["unit"] for x in r] == ["mg α-TE", "CFU"], "단위 'mga-TE', 'CFU 이상' 통일")
print("단위 시험 통과")

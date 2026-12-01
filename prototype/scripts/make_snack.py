"""Expo Snack 에 붙여 넣을 파일 한 개짜리 App.js 를 만든다 (제품 데이터를 안에 넣음).
실행: python3 scripts/make_snack.py 출력경로"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
app = open(os.path.join(HERE, "..", "App.js"), encoding="utf-8").read()
data = open(os.path.join(HERE, "..", "src", "products.js"), encoding="utf-8").read()
data = data.replace("export default ", "const PRODUCTS = ", 1)
line = "import PRODUCTS from './src/products';"
assert line in app
app = app.replace(line, "// 제품 데이터는 파일 맨 아래에 들어 있음 (Snack용 한 파일 버전)")
out = sys.argv[1]
open(out, "w", encoding="utf-8").write(app + "\n\n" + data)
print(out, os.path.getsize(out))

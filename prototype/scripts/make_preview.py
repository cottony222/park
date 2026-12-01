"""웹 빌드(dist)를 파일 한 개짜리 미리보기 HTML로 묶는다. 실행: python3 scripts/make_preview.py 출력경로"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
dist = os.path.join(HERE, "..", "dist")
html = open(os.path.join(dist, "index.html"), encoding="utf-8").read()
def inline(m):
    src = m.group(1)
    js = open(os.path.join(dist, src.lstrip("/")), encoding="utf-8").read().replace("</script", "<\\/script")
    return f"<script>{js}</script>"
html = re.sub(r'<script src="([^"]+)"[^>]*></script>', inline, html)
html = html.replace("<title>", "<title>필듀 시제품 · ", 1)
out = sys.argv[1]
open(out, "w", encoding="utf-8").write(html)
print(out, os.path.getsize(out))

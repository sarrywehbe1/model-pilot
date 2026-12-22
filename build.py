#!/usr/bin/env python3
"""Builds docs/ (the public page) and dist/ (the offline page, the skill zip and the Mac package)."""
import json, os, re, shutil, zipfile
REPO = "https://github.com/sarrywehbe1/model-pilot"; SITE = "https://sarrywehbe1.github.io/model-pilot/"
INSTALL = f'cd ~/Downloads && curl -fLO {REPO}/releases/latest/download/model-pilot-mac.zip && unzip -oq model-pilot-mac.zip && bash "Model Pilot/install.sh"'
os.chdir(os.path.dirname(os.path.abspath(__file__)))
data = json.load(open("models.json")); shutil.rmtree("dist", ignore_errors=True); os.makedirs("dist/Model Pilot")
page = open("picker/template.html").read().replace("/*DATA*/null", json.dumps(data, ensure_ascii=False)).replace("/*ENGINE*/", open("picker/engine.js").read())
open("dist/Model Pilot/Model Pilot.html", "w").write(re.sub(r"<!--WEB\n.*?WEB-->\n?", "", page, flags=re.S))
cell = lambda x: x[0] + (f"<br><span class=\"small\">{x[1]}</span>" if x[1] else "")
rows = "".join(f"<tr><td><b>{l['name']}</b><br>{l['task']}</td><td>{cell(l['claude'])}</td><td>{cell(l['chatgpt'])}</td><td>{cell(l['codex'])}</td></tr>" for l in data["levels"] if l["id"])
web = page.replace("<!--WEB\n", "").replace("WEB-->\n", "").replace("WEB-->", "")
for k, v in {"ROWS": rows, "DATE": data["checked"], "INSTALL": INSTALL.replace("&", "&amp;"), "REPO": REPO, "SITE": SITE}.items(): web = web.replace("{{%s}}" % k, v)
os.makedirs("docs", exist_ok=True); open("docs/index.html", "w").write(web); open("docs/.nojekyll", "w").close()
open("docs/sitemap.xml", "w").write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{SITE}</loc><lastmod>{data["checked"]}</lastmod></url></urlset>\n')
core = "\n".join(l for l in open("core/core.js").read().split("\n") if not l.startswith("if (typeof module"))
open("core/pilot.js", "w").write(core + open("core/mac.js").read())
def pack(path, items):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for src, name in items: z.write(src, name)
out = "dist/Model Pilot"; files = out + "/files"; os.makedirs(files)
pack(out + "/model-pilot-skill.zip", [("skill/model-pilot/SKILL.md", "model-pilot/SKILL.md")])
shutil.copytree("skill/model-pilot", files + "/model-pilot"); shutil.copy("core/pilot.js", files); shutil.copy("core/setup.js", files)
shutil.copytree("button", files + "/model-pilot-button", ignore=shutil.ignore_patterns("*.test.tsx", "tsconfig.json"))
shutil.copy("core/pilot.js", files + "/model-pilot-button")
shutil.copy("LICENSE", out); shutil.copy("package/START HERE.txt", out); shutil.copy("package/install.sh", out)
pack("dist/model-pilot-mac.zip", [(os.path.join(r, f), os.path.relpath(os.path.join(r, f), "dist")) for r, _, fs in sorted(os.walk(out)) for f in sorted(fs)])
print(sorted(os.path.relpath(os.path.join(r, f), out) for r, _, fs in os.walk(out) for f in fs))

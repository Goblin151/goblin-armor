"""生成 docs/SKILL-CATEGORIES.md —— 分类总览 + 各类清单。

分类规则与 scripts/classify-skills.py 保持同一份（直接 import 它的函数）。
"""
import os
import sys
import collections
import json

sys.path.insert(0, os.path.dirname(__file__))
import importlib.util

spec = importlib.util.spec_from_file_location("clf", os.path.join(os.path.dirname(__file__), "classify-skills.py"))
clf = importlib.util.module_from_spec(spec)
# 脚本顶层有副作用（读 argv），这里只借它的 RULES 常量
src = open(os.path.join(os.path.dirname(__file__), "classify-skills.py"), encoding="utf-8").read()
ns = {}
exec(src.split("def clean(")[0], ns)  # 只执行规则定义部分
DIR_RULES = ns["DIR_RULES"]
DESC_RULES = ns["DESC_RULES"]
import re

PREFIX = re.compile(r"^(\[[^\]]*\]\s*)+|^全局自动路由\s*\|+\s*|^\[doc\]\s*", re.I)
FM = re.compile(r"^\ufeff?---\r?\n(.*?)\r?\n---\r?\n", re.S)


def field(fm, key):
    lines = fm.split("\n")
    for i, l in enumerate(lines):
        m = re.match(r"^" + key + r":\s*(.*)$", l)
        if not m:
            continue
        v = m.group(1).strip()
        if v in (">", "|", ">-", "|-", ">+", "|+"):
            buf = []
            for l2 in lines[i + 1:]:
                if l2.strip() and not l2.startswith((" ", "\t")):
                    break
                buf.append(l2.strip())
            return " ".join(x for x in buf if x).strip()
        if v[:1] in ("'", '"'):
            q = v[0]
            v = v[1:]
            if v.endswith(q):
                v = v[:-1]
        return v
    return ""


def clean(s):
    return PREFIX.sub("", s or "").strip()


def classify(dirname, desc, name):
    hay = dirname.lower()
    for cat, pat in DIR_RULES:
        if re.search(pat, hay):
            return cat
    text = (clean(desc) + " " + clean(name)).lower()
    for cat, pat in DESC_RULES:
        if re.search(pat, text):
            return cat
    return "其他"


def scan(root):
    out = []
    for d in sorted(os.listdir(root)):
        p = os.path.join(root, d)
        sk = os.path.join(p, "SKILL.md")
        if not (os.path.isdir(p) and os.path.isfile(sk)):
            continue
        txt = open(sk, "rb").read().decode("utf-8", "replace")
        m = FM.match(txt)
        fm = m.group(1) if m else ""
        out.append(dict(dir=d, name=field(fm, "name"),
                        desc=" ".join(field(fm, "description").split()),
                        bytes=len(txt.encode())))
    return out


root = os.path.join(os.path.dirname(__file__), "..", "resources")
rows = []
for label, sub in [("codex-skills", "codex-skills"), ("skills", "skills")]:
    for it in scan(os.path.join(root, sub)):
        it["pack"] = label
        it["category"] = classify(it["dir"], it["desc"], it["name"])
        rows.append(it)

dirs = collections.Counter(r["dir"] for r in rows)
uniq = {}
for r in rows:
    uniq.setdefault(r["dir"], r)

# 展示时合并小类（底层分类仍保留细粒度，JSON 表不变）
MERGE = {
    "开发工程": "工程与文档",
    "数据采集": "工程与文档",
    "文档与报告": "工程与文档",
    "写作与内容": "内容创作",
    "演示与设计": "内容创作",
}
by = collections.defaultdict(list)
for r in uniq.values():
    by[MERGE.get(r["category"], r["category"])].append(r)

total = len(uniq)
shared = sum(1 for r in uniq.values() if dirs[r["dir"]] > 1)

lines = []
lines.append("# 技能库分类\n")
lines.append(f"两个库（`resources/codex-skills` 与 `resources/skills`）共 {len(rows)} 个条目，去重后 **{total} 个技能**，"
             f"其中 {shared} 个两库都有。按领域分成 **{len(by)} 类**。\n")
lines.append("分类由 `scripts/classify-skills.py` 自动判定：先看目录 id（技能名自带领域信息），"
             "目录名判不出来才看描述，并先剥掉 `[DOCUMENTATION ONLY]` / `全局自动路由 |` 这类注入前缀。"
             "新增技能不需要手写分类，跑一遍脚本即可。\n")

lines.append("## 总览\n")
lines.append("| 分类 | 数量 | 体积 | 主要覆盖 |")
lines.append("|---|---:|---:|---|")
DESC = {
    "渗透与红队": "Web / API / 内网 / AD / 云 / 容器，recon → exploit → postex 全链",
    "逆向工程": "PE / ELF / Mach-O / .NET / VM / 协议，静态与动态",
    "游戏安全": "外挂、反作弊、DMA、Unity/UE",
    "移动与终端": "APK / IPA、Frida、脱壳、签名",
    "授权与补丁": "license、卡密、激活、补丁差分",
    "编排与路由": "元技能：入口路由、执行契约、工作流编排",
    "CTF 竞赛": "靶场全类、pwn、crypto、stego",
    "取证与样本": "内存 / 磁盘 / PCAP、malware triage",
    "免杀与对抗": "EDR / AMSI / AV 绕过",
    "社工与实务": "钓鱼、社工、跨境与金融实务",
    "平台与工具": "DSH 插件、MCP、Kali/Burp 参考",
    "工程与文档": "编码、采集、报告生成",
    "内容创作": "写作、演示、设计",
    "固件与嵌入式": "固件提取、JTAG/UART",
}
for cat in sorted(by, key=lambda c: (-len(by[c]), c)):
    items = by[cat]
    kb = sum(i["bytes"] for i in items) // 1024
    lines.append(f"| **{cat}** | {len(items)} | {kb} KB | {DESC.get(cat, '')} |")
lines.append("")

lines.append("## 各类清单\n")
for cat in sorted(by, key=lambda c: (-len(by[c]), c)):
    items = sorted(by[cat], key=lambda x: -x["bytes"])
    lines.append(f"### {cat}（{len(items)}）\n")
    lines.append("| 技能 | 体积 | 说明 |")
    lines.append("|---|---:|---|")
    for i in items:
        d = clean(i["desc"])[:90].replace("|", "\\|")
        mark = " \\*" if dirs[i["dir"]] > 1 else ""
        lines.append(f"| `{i['dir']}`{mark} | {i['bytes'] // 1024} KB | {d} |")
    lines.append("")

lines.append("## 两库关系\n")
lines.append("| 库 | 条目 | 用途 |")
lines.append("|---|---:|---|")
lines.append(f"| `resources/codex-skills` | 117 | 随包部署到客户端技能目录的那份 |")
lines.append(f"| `resources/skills` | 165 | 构建期清单来源（`scripts/gen-skill-demo.mjs` 读它） |")
lines.append(f"| 重叠 | {shared} | 同名同内容，两库各存一份 |")
lines.append("")
lines.append("\\* = 两个库都有该技能。\n")

out = os.path.join(os.path.dirname(__file__), "..", "docs", "SKILL-CATEGORIES.md")
open(out, "w", encoding="utf-8", newline="\n").write("\n".join(lines))
print("已生成", out, f"（{total} 技能 / {len(by)} 类）")

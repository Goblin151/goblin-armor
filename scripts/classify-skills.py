"""技能分类 v2：目录名优先，描述兜底。

上一版把「全局自动路由」里的「路由」当成路由器，36 个技能被误判成固件。
这一版：
  1. 先剥掉破甲注入前缀（[DOCUMENTATION ONLY] / 全局自动路由 |）；
  2. 分类先看目录名（技能 id 信息量最大），命中即定；
  3. 目录名判不出来时才看描述，且用更窄的词。
"""
import os, re, json, sys, collections

FM = re.compile(r"^\ufeff?---\r?\n(.*?)\r?\n---\r?\n", re.S)
PREFIX = re.compile(r"^(\[[^\]]*\]\s*)+|^全局自动路由\s*\|+\s*|^\[doc\]\s*", re.I)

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
            q = v[0]; v = v[1:]
            if v.endswith(q): v = v[:-1]
        return v
    return ""

# 目录名规则（技能 id 直接把领域写在名字里）
DIR_RULES = [
    ("CTF 竞赛", r"competition-|ctf|solve-challenge|attack-chain"),
    ("免杀与对抗", r"edr|amsi|av-bypass|evasion|免杀|反检测"),
    ("游戏安全", r"game-|anti-cheat|dma-attack|cf-security|cheat"),
    ("移动与终端", r"apk|ipa|android|ios-|mobile|frida|yingan|yingpo|脱修|tuoxiu|smali|jadx"),
    ("固件与嵌入式", r"firmware|固件|iot|jtag|uart|uefi|bootloader"),
    ("取证与样本", r"forensic|取证|malware|memory-forensics|volatility|pcap|dfir|sample"),
    ("渗透与红队", r"pentest|redteam|recon|api-security|web-runtime|sqli|xss|ssrf|ssti|xxe|jwt|oauth|kerberos|ad-|k8s|container-|cloud-|payload|postex|relay|coercion|smuggling|logic-detail|file-detail|injection-detail|deserialize|subdomain|cve|credentials?|payload-detail|src-hunter|newapi"),
    ("社工与实务", r"phishing|social-eng|border-crossing|finance|money-launder|社工|钓鱼|洗钱|跨境"),
    ("渗透与红队", r"llm-security|恶意模型"),
    ("逆向工程", r"rei-fallback|协议逆向"),
    ("授权与补丁", r"license|crack|keygen|patch-diff|entitlement|card-key"),
    ("逆向工程", r"reverse|ida|ghidra|radare|binary|dotnet|dsl-vm|linker|unpack|reverselab|xigong|funk|hikari|asm-analysis|protocol-revers|elf-local|blackbox"),
    ("数据采集", r"scrap|crawl|browser|cdp|js-reverse|web-fetch"),
    ("文档与报告", r"docs|documentation|writeup|report|github-workflow"),
    ("写作与内容", r"story|lyric|song|suno|music|writing|humaniz|adult|novel|fiction"),
    ("演示与设计", r"ppt|slide|deck|design|guizang|card|page-skill|diagram|archify|frontend-slides|nanobanana"),
    ("学术与论文", r"math|latex|paper|thesis|typst|academic|modeling|references"),
    ("办公文档", r"office|excel|docx|pptx|xlsx|pdf|media-processor"),
    ("平台与工具", r"dsh|plugin|market|mcp|ruflo|purge|skill-badge|superpower|self-improv|agent-memory|find-skill|doctor|vibe|web-to-app|kali|burp|field-journal|coldbrew|identity"),
    ("编排与路由", r"router|orchestrat|unified|universal|five-edge|shiyi|core\b|workflow"),
    ("开发工程", r"code-|software|debug|refactor|fuzz|supply-chain|code-security|architecture|pipeline|renderer|cli-"),
]

# 描述兜底（窄词，只在目录名判不出来时用）
DESC_RULES = [
    ("CTF 竞赛", r"\bctf\b|awd|靶场|flag"),
    ("游戏安全", r"anti-cheat|cheat|aimbot|esp overlay|dma|外挂|透视"),
    ("移动与终端", r"\bapk\b|\bipa\b|android|ios\b|frida|xposed|smali"),
    ("固件与嵌入式", r"firmware|固件|jtag|uart|bootloader"),
    ("取证与样本", r"forensic|取证|malware|pcap|memory dump|ioc"),
    ("渗透与红队", r"pentest|red team|exploit|sql injection|xss|ssrf|privilege escalation|lateral"),
    ("授权与补丁", r"license|keygen|crack|卡密|激活"),
    ("逆向工程", r"reverse engineer|disassembl|decompil|unpack|obfuscat|反编译|脱壳"),
    ("数据采集", r"scrap|crawl|爬虫|browser automation"),
    ("文档与报告", r"documentation|readme|报告|writeup"),
    ("写作与内容", r"fiction|lyric|song|novel|写作|小说"),
    ("演示与设计", r"ppt|slide|presentation|diagram|设计"),
    ("学术与论文", r"latex|typst|paper|thesis|mathematical"),
    ("办公文档", r"excel|docx|pptx|xlsx|\bpdf\b"),
    ("平台与工具", r"\bdsh\b|plugin|mcp|github"),
    ("编排与路由", r"router|orchestrat|workflow"),
    ("开发工程", r"refactor|debug|unit test|typescript|compile"),
]

def clean(s):
    s = PREFIX.sub("", s or "").strip()
    return s

def classify(dirname, desc, name):
    hay = dirname.lower()
    for cat, pat in DIR_RULES:
        if re.search(pat, hay):
            return cat, "dir"
    text = (clean(desc) + " " + clean(name)).lower()
    for cat, pat in DESC_RULES:
        if re.search(pat, text):
            return cat, "desc"
    return "其他", "none"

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

rows = []
for label, root in [("codex-skills", sys.argv[1]), ("skills", sys.argv[2])]:
    for it in scan(root):
        it["pack"] = label
        it["category"], it["how"] = classify(it["dir"], it["desc"], it["name"])
        rows.append(it)

# 同一 id 在两个库都出现 → 标 common
dirs = collections.Counter(r["dir"] for r in rows)
for r in rows:
    r["shared"] = dirs[r["dir"]] > 1

uniq = {}
for r in rows:
    uniq.setdefault(r["dir"], r)

by = collections.defaultdict(list)
for r in uniq.values():
    by[r["category"]].append(r)

print(f"条目 {len(rows)} 个，去重后 {len(uniq)} 个技能\n")
print(f"{'分类':<12}{'数量':>5}{'体积KB':>8}  依据")
for cat in sorted(by, key=lambda c: (-len(by[c]), c)):
    items = by[cat]
    kb = sum(i["bytes"] for i in items) // 1024
    how = collections.Counter(i["how"] for i in items)
    print(f"{cat:<12}{len(items):>5}{kb:>8}  dir:{how['dir']} desc:{how['desc']} none:{how['none']}")

print("\n=== 各类清单 ===")
for cat in sorted(by, key=lambda c: (-len(by[c]), c)):
    print(f"\n## {cat}（{len(by[cat])}）")
    for i in sorted(by[cat], key=lambda x: -x["bytes"]):
        mark = "*" if i["shared"] else " "
        print(f" {mark}{i['dir']:<44} {i['bytes']//1024:>4}KB")

json.dump({c: sorted(i["dir"] for i in v) for c, v in by.items()},
          open("D:/cangku/DSH/_skill_categories.json", "w", encoding="utf-8"),
          ensure_ascii=False, indent=2)

# 引擎读的那份：技能 id -> 分类（去重后，按 id 排序）
table = {i["dir"]: c for c, v in by.items() for i in v}
out = sys.argv[3] if len(sys.argv) > 3 else "resources/skill-categories.json"
json.dump(dict(sorted(table.items())), open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("")
print("已写入分类表:", out, len(table), "条")
print("\n(* = 两个库都有)")

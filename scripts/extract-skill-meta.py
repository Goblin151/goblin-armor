import os, re, json, sys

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
            q = v[0]; v = v[1:]
            if v.endswith(q): v = v[:-1]
        return v
    return ""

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
        body = txt[m.end():] if m else txt
        out.append(dict(
            dir=d,
            name=field(fm, "name"),
            desc=" ".join(field(fm, "description").split()),
            bytes=len(txt.encode()),
            body=len(body.encode()),
            refs=len(os.listdir(os.path.join(p, "references"))) if os.path.isdir(os.path.join(p, "references")) else 0,
        ))
    return out

for label, root in [("codex-skills", sys.argv[1]), ("skills", sys.argv[2])]:
    items = scan(root)
    print(f"== {label}: {len(items)} 个 ==")
    for it in items:
        print(f"{it['dir']}\t{it['bytes']}\t{it['name']}\t{it['desc'][:110]}")
    print()

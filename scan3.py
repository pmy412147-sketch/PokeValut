import os, re

ROOT = "/app/frontend/app"
OUT = "/app/hardcoded_report.txt"

str_lit = re.compile(r'''(['"`])((?:\\.|(?!\1).)*?)\1''', re.S)

def is_ui(s):
    s2 = s.strip()
    if len(s2) < 3: return False
    if not re.search(r'[A-Za-z]', s2): return False
    if re.fullmatch(r'[A-Za-z0-9_\.\-/]+', s2): return False  # single token
    low = s2.lower()
    for bad in ["http","://","@/","rgba(","/api",".tsx",".png",".jpg","data:image",
                "application/","image/","%","0x","content-type","utf-8","device-width",
                "x-ua","multipart"]:
        if bad in low: return False
    if any(x in s2 for x in ["=>","===","&&","||","{{","</",">"]): 
        # allow simple '>' inside? skip html-ish
        pass
    return True

# console.* strings are not user-facing
def line_is_console(text, idx):
    # find the line containing this
    return False

lines_out = []
for dirpath,_,files in os.walk(ROOT):
    for fn in sorted(files):
        if not fn.endswith(".tsx"): continue
        path = os.path.join(dirpath,fn)
        src = open(path).read()
        srclines = src.split("\n")
        rel = path.replace("/app/frontend/","")
        file_hits = []
        # map char offset -> line number
        offsets=[0]
        for ln in srclines:
            offsets.append(offsets[-1]+len(ln)+1)
        def off_to_line(o):
            import bisect
            return bisect.bisect_right(offsets,o)
        # string literals
        for m in str_lit.finditer(src):
            s=m.group(2)
            if not is_ui(s): continue
            lineno=off_to_line(m.start())
            linetext=srclines[lineno-1] if lineno-1<len(srclines) else ""
            # skip console logs, imports, requires
            lt=linetext.strip()
            if lt.startswith("import") or "console." in linetext or "require(" in linetext:
                continue
            # skip style values (inside StyleSheet) heuristically: lines with fontFamily etc handled by is_ui token filter
            file_hits.append((lineno,"STR",s.replace("\n","\\n")))
        # JSX text nodes (>text<) allow across small spans
        for m in re.finditer(r'>\s*([A-Za-z][^<>{}]*?)\s*<', src):
            s=m.group(1).strip()
            if not is_ui(s): continue
            lineno=off_to_line(m.start())
            file_hits.append((lineno,"JSX",s.replace("\n","\\n")))
        # dedupe
        seen=set(); uniq=[]
        for h in sorted(file_hits):
            key=(h[1],h[2])
            if key in seen: continue
            seen.add(key); uniq.append(h)
        if uniq:
            lines_out.append("="*70)
            lines_out.append(f"{rel}  ({len(uniq)})")
            for lineno,kind,s in uniq:
                lines_out.append(f"  L{lineno} [{kind}] {s[:95]}")

open(OUT,"w").write("\n".join(lines_out))
print("\n".join(lines_out))
print("\nWrote", OUT)

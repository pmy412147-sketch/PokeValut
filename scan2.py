import os, re

ROOT = "/app/frontend/app"

# Match string literals (single, double). Skip backtick for now but include simple ones.
str_lit = re.compile(r'''(['"])((?:\\.|(?!\1).)*?)\1''')
jsx_text = re.compile(r'>\s*([A-Za-z][^<>{}\n][^<>{}]*?)\s*<')

def looks_ui(s):
    s = s.strip()
    if len(s) < 3:
        return False
    if not re.search(r'[A-Za-z]', s):
        return False
    # must contain a space OR start with capital and be a real word phrase
    has_space = ' ' in s
    # Skip pure identifiers / keys (snake_case, camelCase single token)
    if re.fullmatch(r'[A-Za-z0-9_]+', s):
        return False
    # Skip paths, urls, styles
    low = s.lower()
    for bad in ["http", "://", "@/", "px", "rgba(", "#", "/api", "font", "ionicons",
                "expo-", "react", ".tsx", ".png", ".jpg", "%", "data:"]:
        if bad in low:
            return False
    # Skip things that are clearly code (contain === or =>)
    if any(x in s for x in ["=>", "===", "&&", "||", "{{"]):
        return False
    # require at least one lowercase letter sequence to be words (avoid CONSTS? keep them)
    if not has_space and not re.search(r'[A-Z][a-z]+', s):
        return False
    return True

for dirpath, _, files in os.walk(ROOT):
    for fn in sorted(files):
        if not fn.endswith(".tsx"):
            continue
        path = os.path.join(dirpath, fn)
        text = open(path).read()
        # remove import block strings & style values? We'll just report, human filters.
        found = set()
        # JSX text nodes
        for m in jsx_text.finditer(text):
            s = m.group(1).strip()
            if looks_ui(s):
                found.add(("JSX", s))
        # string literals
        for m in str_lit.finditer(text):
            s = m.group(2)
            if looks_ui(s):
                found.add(("STR", s))
        # filter out ones that are used as t() keys (they'd be snake_case anyway)
        if found:
            rel = path.replace("/app/frontend/","")
            print("="*80)
            print(rel, f"({len(found)})")
            for kind, s in sorted(found):
                print(f"  [{kind}] {s[:90]}")

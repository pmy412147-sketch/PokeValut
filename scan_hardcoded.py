import os, re, json

ROOT = "/app/frontend/app"
results = {}

# patterns to detect user-facing hardcoded strings
# We look at: Text children, Alert.alert args, placeholder=, and string literals with spaces/letters

str_lit = re.compile(r'''(['"])((?:\\.|(?!\1).)*?)\1''')

SKIP_SUBSTR = [
    "http", "://", "testID", "@/", "react", "expo", "styles.", "colors.",
    "px", "rgba", "#", "font", "ionicons", "Ionicons",
]

def is_candidate(s):
    s = s.strip()
    if len(s) < 2:
        return False
    # must contain at least a letter and a space OR be a capitalized word phrase
    if not re.search(r'[A-Za-z]', s):
        return False
    # skip identifiers like camelCase keys, snake_case (likely style/prop values)
    if re.fullmatch(r'[a-z0-9_]+', s):
        return False
    if re.fullmatch(r'[a-zA-Z0-9_\-/.]+', s):  # single token no spaces
        # still could be a word like "Home" but likely prop value; skip unless capital sentence
        return False
    low = s.lower()
    for sk in SKIP_SUBSTR:
        if sk.lower() in low:
            return False
    return True

for dirpath, _, files in os.walk(ROOT):
    for fn in files:
        if not fn.endswith(".tsx"):
            continue
        path = os.path.join(dirpath, fn)
        with open(path) as f:
            lines = f.readlines()
        found = []
        instyle = False
        for i, line in enumerate(lines, 1):
            l = line.strip()
            # skip import lines, style definitions region heuristics
            if l.startswith("import ") or l.startswith("//") or l.startswith("*"):
                continue
            # Detect JSX text: >Some text<
            for m in re.finditer(r'>([^<>{}\n]+)<', line):
                txt = m.group(1).strip()
                if is_candidate(txt) and re.search(r'[A-Za-z]{2,}', txt):
                    # ignore if it's clearly just whitespace/punct
                    if re.search(r'[A-Za-z]', txt):
                        found.append((i, "JSX", txt))
            # Alert.alert
            if "Alert.alert" in line or "placeholder" in line or "title=" in line:
                for m in str_lit.finditer(line):
                    s = m.group(2)
                    if is_candidate(s) and " " in s:
                        found.append((i, "STR", s))
        if found:
            results[path.replace("/app/frontend/","")] = found

for path, items in results.items():
    print("="*80)
    print(path, f"({len(items)})")
    for ln, kind, txt in items:
        print(f"  L{ln} [{kind}] {txt[:80]}")
total = sum(len(v) for v in results.values())
print("\nTOTAL candidate hardcoded strings:", total, "in", len(results), "files")

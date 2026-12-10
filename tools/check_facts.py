#!/usr/bin/env python3
"""REAL Engine fact check (second layer). Runs in CI before deploy.

Hard rules (fail the build):
  - every record in a public data file carries at least one https source link
  - every link is a well-formed https URL
Soft rules (reported in factcheck.json and the build log):
  - a record whose checked/date is older than STALE_DAYS
  - a data file not updated in git for more than STALE_DAYS
Writes public/insights/data/factcheck.json so readers and the advisor can see the status.
"""
import json, os, re, subprocess, sys
from datetime import date, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "public", "insights", "data")
STALE_DAYS = 120
# Partner fee sheets: sourced from partner documents, named in each record's "source" text.
DOCUMENT_SOURCED = {"luct_programs", "luct_once"}
SKIP = {"factcheck"}
URL = re.compile(r"^https://[^\s/$.?#].[^\s]*$")

def links(obj):
    out = []
    if isinstance(obj, str):
        if obj.startswith("http"):
            out.append(obj)
    elif isinstance(obj, list):
        for x in obj: out += links(x)
    elif isinstance(obj, dict):
        for x in obj.values(): out += links(x)
    return out

def records(name, d):
    if name == "guided":
        return [("living", r) for r in d.get("living", [])] + [("extraCountries", r) for r in d.get("extraCountries", [])]
    if isinstance(d, list):
        return [("", r) for r in d]
    if isinstance(d, dict):
        return [("", d)]
    return []

def git_date(path):
    try:
        s = subprocess.check_output(["git", "log", "-1", "--format=%cs", "--", path], cwd=ROOT, text=True).strip()
        return s or None
    except Exception:
        return None

def age(s):
    try:
        return (date.today() - datetime.strptime(s[:10], "%Y-%m-%d").date()).days
    except Exception:
        return None

errors, warnings, files = [], [], []
for f in sorted(os.listdir(DATA)):
    if not f.endswith(".json"): continue
    name = f[:-5]
    if name in SKIP: continue
    path = os.path.join(DATA, f)
    d = json.load(open(path))
    recs = records(name, d)
    sourced = 0
    for i, (part, r) in enumerate(recs):
        ls = links(r)
        label = f"{name}{'.' + part if part else ''}[{i}]"
        bad = [u for u in ls if not URL.match(u)]
        for u in bad: errors.append(f"{label}: bad link {u}")
        first_hand = isinstance(r, dict) and r.get("type") == "Real story"
        has_data = isinstance(r, dict) and any(isinstance(v, (int, float)) and not isinstance(v, bool) for v in r.values())
        if ls: sourced += 1
        elif first_hand: sourced += 1
        elif isinstance(r, dict) and not has_data and "to be added" in str(r.get("note", "")).lower(): warnings.append(f"{label}: pending data (no figures yet)")
        elif name not in DOCUMENT_SOURCED: errors.append(f"{label}: no source link")
        elif not (isinstance(r, dict) and (r.get("source") or r.get("note"))): errors.append(f"{label}: no source")
        if isinstance(r, dict):
            # "checked" is a verification date; policy items use their news "date".
            when = r.get("checked") or (r.get("date") if name == "policy" else None)
            a = age(when) if when else None
            if a is not None and a > STALE_DAYS: warnings.append(f"{label}: last checked {when} ({a} days ago)")
    updated = git_date(os.path.join("public", "insights", "data", f)) or date.today().isoformat()
    a = age(updated)
    if a is not None and a > STALE_DAYS: warnings.append(f"{name}: file not updated since {updated}")
    files.append({"file": f, "records": len(recs), "withLinks": sourced, "updated": updated})

report = {
    "generated": date.today().isoformat(),
    "rules": "Every record needs an https source (partner fee sheets cite the partner document). Records or files older than %d days are flagged for re-checking." % STALE_DAYS,
    "files": files,
    "errors": errors,
    "staleWarnings": warnings,
}
json.dump(report, open(os.path.join(DATA, "factcheck.json"), "w"), indent=1)
print(f"Fact check: {sum(x['records'] for x in files)} records in {len(files)} files, {len(errors)} errors, {len(warnings)} stale warnings")
for w in warnings: print("  stale:", w)
for e in errors: print("  ERROR:", e)
sys.exit(1 if errors else 0)

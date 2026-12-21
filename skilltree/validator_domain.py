#!/usr/bin/env python3
"""Domain-leak check, run against a collections file.

A skill is EE-only when it sits in a box marked domain "ee-devices" and in
no box marked domain "feedback". The only content warning is structural: a
skill inside a feedback box whose prerequisite closure contains an EE-only
skill. There is no per-skill chapter list and no hardcoded course id.

Usage: python3 validator_domain.py [collections.json] [skills.json]
Prints "N domain-leak warnings" and exits 0 when every warning is waived.

Also enforces the 25% deep-type quota on banks that are not in
deep_quota_grandfather.json. That list is legacy banks pending SG-063.
Do not add ids to it. A wording-only edit does not remove an id. Remove an
id when the bank is rewritten with deep questions. New banks need
ceil(3n/12) questions of type symbolic, order, error, or multi.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
_TOOLS = os.path.join(HERE, "..", "tools", "skilltree-content")
if _TOOLS not in sys.path:
    sys.path.insert(0, _TOOLS)
from banklib import DEEP_TYPES, deep_quota
COLLECTIONS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "collections.json")
SKILLS = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "skills.json")

# Known overlaps that are not leaks. Empty: the split is clean.
WAIVED = set()

def boxes_under(boxes, top):
    by = {b["id"]: b for b in boxes}
    out = set()
    def walk(bid):
        b = by[bid]
        out.add(bid)
        for child in b.get("children") or []:
            walk(child)
    walk(top)
    return out

def deep_quota_warnings(bank_dir, grandfather):
    """Quota misses for banks that are not grandfathered.

    grandfather is a set of skill ids written before the quota. A listed id
    with no bank file is also reported, so the list cannot drift.
    """
    warns = []
    if not os.path.isdir(bank_dir):
        return [f"question bank directory missing: {bank_dir}"]
    seen = set()
    for fn in sorted(os.listdir(bank_dir)):
        if not fn.endswith(".json"):
            continue
        path = os.path.join(bank_dir, fn)
        try:
            bank = json.load(open(path, encoding="utf-8"))
        except Exception as exc:
            warns.append(f"{fn} is not valid JSON ({exc})")
            continue
        sid = bank.get("skill_id") or fn[:-5]
        seen.add(sid)
        if sid in grandfather:
            continue
        qs = bank.get("questions")
        if not isinstance(qs, list):
            warns.append(f"{sid} deep-type quota: questions are missing")
            continue
        found = sum(1 for q in qs if isinstance(q, dict) and q.get("type") in DEEP_TYPES)
        need = deep_quota(len(qs))
        if found < need:
            warns.append(
                f"{sid} deep-type quota: {found} deep question(s), need {need} "
                f"in a {len(qs)}-question bank (symbolic, order, error, multi)"
            )
    for sid in sorted(set(grandfather) - seen):
        warns.append(f"{sid} is on the deep-quota grandfather list but has no bank")
    return warns


def main():
    graph = json.load(open(SKILLS, encoding="utf-8"))
    collections = json.load(open(COLLECTIONS, encoding="utf-8"))
    skills = {s["id"]: s for s in graph["skills"]}
    boxes = collections["boxes"]
    by = {b["id"]: b for b in boxes}
    warns = []
    def warn(msg):
        warns.append(msg)

    def boxes_with_domain(domain):
        ids = set()
        for box in boxes:
            if box.get("domain") == domain:
                ids |= boxes_under(boxes, box["id"])
        return ids

    feedback_ids = boxes_with_domain("feedback")
    ee_ids = boxes_with_domain("ee-devices")
    if not feedback_ids or not ee_ids:
        warn("domain check needs at least one feedback box and one ee-devices box")

    def members(ids):
        out = set()
        for bid in ids:
            out.update(by[bid].get("skills") or [])
        return out

    feedback, ee = members(feedback_ids), members(ee_ids)
    ee_only = ee - feedback

    def closure(sid):
        out, stack = set(), list(skills[sid].get("prereqs") or [])
        while stack:
            pre = stack.pop()
            if pre in out:
                continue
            out.add(pre)
            stack.extend(skills[pre].get("prereqs") or [])
        return out

    for sid in sorted(feedback):
        if sid not in skills:
            warn(f"{sid} is listed in a box but missing from the graph")
            continue
        leak = sorted(closure(sid) & ee_only)
        if leak:
            warn(f"{sid} (feedback) prerequisite closure contains EE-only {', '.join(leak)}")

    grandfather = None
    grand_path = os.path.join(HERE, "deep_quota_grandfather.json")
    try:
        gdata = json.load(open(grand_path, encoding="utf-8"))
        if not isinstance(gdata.get("skills"), list) or not all(isinstance(x, str) for x in gdata["skills"]):
            raise ValueError("skills must be a list of ids")
        grandfather = set(gdata["skills"])
    except Exception as exc:
        warn(f"deep-quota grandfather list could not be read: {exc}")
    if grandfather is not None:
        for msg in deep_quota_warnings(os.path.join(HERE, "bank"), grandfather):
            warn(msg)

    unwaived = [w for w in warns if w not in WAIVED]
    print(f"{len(warns)} domain-leak warnings")
    for w in warns:
        tag = "WAIVED" if w in WAIVED else "WARN"
        print(f"{tag} {w}")
    print(f"{len(unwaived)} unwaived warnings")
    return 0 if not unwaived else 1

if __name__ == "__main__":
    sys.exit(main())

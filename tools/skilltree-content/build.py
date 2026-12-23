#!/usr/bin/env python3
"""
Build script for Elytraflight's Skill Tree multi-file app.

Reads:
  - skilltree/skills.json (skill graph)
  - skilltree/collections.json (box/collection hierarchy)
  - skilltree/bank/*.json (question banks)
  - skilltree/explainers/*.json (skill explainers)

Outputs to public/skilltree/:
  - skills.json (graph + metadata for simulator, loaded at startup)
  - collections.<hash>.json (box hierarchy, loaded at startup)
  - banks/<skill-id>.<hash>.json (individual bank files, lazy loaded)
  - explainers/<skill-id>.<hash>.json (individual explainer files, lazy loaded)
  - manifest.json (content hashes for cache busting)
"""
import json
import hashlib
import os
import re
import sys
import shutil
from datetime import datetime
from pathlib import Path

from video_gate import explainer_video_error, video_error
from practice_exam import collect_practice_exams

REPO = Path(__file__).parent.parent.parent
SRC = REPO / "skilltree"
OUT = REPO / "public" / "skilltree"
BANKS_OUT = OUT / "banks"
EXPLAINERS_OUT = OUT / "explainers"

def sha256_short(data: bytes, length: int = 8) -> str:
    return hashlib.sha256(data).hexdigest()[:length]


def manifest_without_generated(manifest):
    """Return a copy of `manifest` with the `generated` timestamp removed.

    Inputs: a parsed manifest object, or None.
    Result: a dict of the remaining fields, or None when `manifest` is not a dict.
    """
    if not isinstance(manifest, dict):
        return None
    out = dict(manifest)
    out.pop("generated", None)
    return out


def choose_generated_timestamp(previous_text, new_manifest, now_iso):
    """Keep the previous `generated` value when the rest of the manifest matches.

    A rebuild of unchanged content then leaves `manifest.json` byte-identical,
    so `run_gates.py` does not dirty the worktree. A real content change still
    writes `now_iso`.

    Inputs: previous file text (or empty), the new manifest dict, and the
    timestamp to use when the content changed.
    Result: the timestamp string to store in `generated`.
    """
    if not previous_text:
        return now_iso
    try:
        previous = json.loads(previous_text)
    except json.JSONDecodeError:
        return now_iso
    old_generated = previous.get("generated") if isinstance(previous, dict) else None
    if not old_generated:
        return now_iso
    # json.dumps turns int dict keys (bank round numbers) into strings, which is
    # what the committed file stores. Compare the serialized form so a rebuild
    # of unchanged content still counts as a match.
    previous_cmp = json.loads(json.dumps(manifest_without_generated(previous)))
    new_cmp = json.loads(json.dumps(manifest_without_generated(new_manifest)))
    if previous_cmp == new_cmp:
        return old_generated
    return now_iso


def write_manifest(manifest_path, manifest):
    """Write `manifest` to `manifest_path`, keeping the old timestamp when unchanged.

    Inputs: destination Path and the manifest dict (its `generated` field is
    replaced). Result: the timestamp that was written.
    """
    previous_text = ""
    if manifest_path.exists():
        previous_text = manifest_path.read_text(encoding="utf-8")
    now_iso = datetime.utcnow().isoformat() + "Z"
    manifest = dict(manifest)
    manifest["generated"] = choose_generated_timestamp(previous_text, manifest, now_iso)
    new_text = json.dumps(manifest, indent=2, ensure_ascii=False)
    if new_text != previous_text:
        manifest_path.write_text(new_text, encoding="utf-8")
    return manifest["generated"]

def stamp_ui_assets() -> int:
    """Cache-bust the served tree script and stylesheet. Browsers keep
    unhashed copies of skilltree.js and skilltree.css after a deploy."""
    index_path = OUT / "index.html"
    original = index_path.read_text(encoding="utf-8")
    text = original
    for name in ("skilltree.css", "skilltree.js"):
        digest = sha256_short((OUT / name).read_bytes())
        text, n = re.subn(
            rf'((?:href|src)="{re.escape(name)})(?:\?v=[0-9a-fA-F]+)?(")',
            rf"\1?v={digest}\2",
            text,
        )
        if n != 1:
            print(f"Error: expected to stamp {name} once, found {n}", file=sys.stderr)
            return 1
    if text != original:
        index_path.write_text(text, encoding="utf-8")
    return 0

QUESTION_TYPES = ("mc", "numeric", "symbolic", "order", "error", "multi", "code")

def normalize_bank_question(q: dict) -> dict:
    """Keep only the fields needed for the app."""
    keep = ("id", "version", "round", "type", "prompt", "options", "correct_index",
            "answer", "unit", "tolerance", "explanation", "preview", "figure", "figure_alt",
            "variables", "alternates", "steps", "flaw_index", "reasons", "correct_reason",
            "correct_indices", "language", "starter_code", "tests", "timeout_ms",
            "solution_code")
    return {k: q[k] for k in keep if k in q}

def assert_question(q: dict):
    kind = q.get("type")
    assert kind in QUESTION_TYPES, f"{q.get('id')}: invalid type"
    assert q.get("round") in (1, 2, 3, 4), f"{q.get('id')}: invalid round"
    if kind == "mc":
        assert len(q.get("options", [])) >= 2, f"{q['id']}: mc needs options"
        assert 0 <= q.get("correct_index", -1) < len(q["options"]), f"{q['id']}: invalid correct_index"
    elif kind == "numeric":
        assert isinstance(q.get("answer"), (int, float)), f"{q['id']}: numeric needs answer"
    elif kind == "symbolic":
        assert isinstance(q.get("answer"), str) and q["answer"].strip(), f"{q['id']}: symbolic needs an expression"
        assert isinstance(q.get("variables"), list) and q["variables"], f"{q['id']}: symbolic needs variables"
    elif kind == "order":
        assert isinstance(q.get("steps"), list) and len(q["steps"]) >= 3, f"{q['id']}: order needs steps"
    elif kind == "error":
        steps = q.get("steps")
        assert isinstance(steps, list) and len(steps) >= 3, f"{q['id']}: find-the-error needs steps"
        flaw = q.get("flaw_index")
        assert isinstance(flaw, int) and not isinstance(flaw, bool) and 0 <= flaw < len(steps), f"{q['id']}: bad flaw_index"
    elif kind == "multi":
        options = q.get("options") or []
        idxs = q.get("correct_indices")
        assert len(options) >= 2, f"{q['id']}: multi needs options"
        assert isinstance(idxs, list) and idxs, f"{q['id']}: multi needs correct_indices"
    elif kind == "code":
        language = str(q.get("language") or "").strip().lower()
        assert language == "python", f"{q['id']}: code language must be python"
        q["language"] = language
        assert isinstance(q.get("starter_code"), str), f"{q['id']}: code needs starter_code"
        assert isinstance(q.get("tests"), list) and q["tests"], f"{q['id']}: code needs tests"

def clear_stale_outputs():
    """Drop previously hashed content so retired banks are not still served."""
    BANKS_OUT.mkdir(parents=True, exist_ok=True)
    EXPLAINERS_OUT.mkdir(parents=True, exist_ok=True)
    for folder in (BANKS_OUT, EXPLAINERS_OUT):
        for path in folder.glob("*.json"):
            path.unlink()
    for pattern in ("skills.*.json", "collections.*.json"):
        for path in OUT.glob(pattern):
            path.unlink()

def main():
    skills_file = SRC / "skills.json"
    bank_dir = SRC / "bank"
    
    if not skills_file.exists():
        print(f"Error: {skills_file} not found", file=sys.stderr)
        sys.exit(1)
    
    data = json.loads(skills_file.read_text(encoding="utf-8"))
    skills = data["skills"]
    skill_ids = {s["id"] for s in skills}
    retired = data.get("retired") or {}
    if not isinstance(retired, dict):
        print("Error: retired must be an object of {oldId: survivorId}", file=sys.stderr)
        sys.exit(1)
    errors = 0
    for old_id, survivor_id in retired.items():
        if old_id in skill_ids:
            print(f"Error: retired id {old_id} is still a live skill", file=sys.stderr)
            errors += 1
        if survivor_id not in skill_ids:
            print(f"Error: retired id {old_id} maps to unknown skill {survivor_id}", file=sys.stderr)
            errors += 1
    for skill in skills:
        for prereq in skill.get("prereqs") or []:
            if prereq not in skill_ids or prereq in retired:
                print(f"Error: skill {skill['id']} has unresolved prerequisite {prereq}", file=sys.stderr)
                errors += 1
    if errors:
        sys.exit(1)

    clear_stale_outputs()
    
    banks_meta = {}  # skill_id -> {version, questionCount, hash, file}
    explainers_meta = {}  # skill_id -> {hash, file, sectionCount}
    playable_ids = []
    
    for bank_file in sorted(bank_dir.glob("*.json")):
        bank = json.loads(bank_file.read_text(encoding="utf-8"))
        sid = bank["skill_id"]
        
        if sid not in skill_ids or sid in retired:
            print(f"Error: bank {bank_file.name} for unknown or retired skill {sid}", file=sys.stderr)
            errors += 1
            continue
        
        questions = [normalize_bank_question(q) for q in bank["questions"]]
        
        for q in questions:
            assert_question(q)
        
        bank_data = {
            "skill_id": sid,
            "version": bank.get("version", 1),
            "questions": questions
        }
        
        bank_json = json.dumps(bank_data, ensure_ascii=False, separators=(",", ":"))
        bank_bytes = bank_json.encode("utf-8")
        content_hash = sha256_short(bank_bytes)
        
        out_name = f"{sid}.{content_hash}.json"
        (BANKS_OUT / out_name).write_bytes(bank_bytes)
        
        round_counts = {}
        for q in questions:
            r = q["round"]
            round_counts[r] = round_counts.get(r, 0) + 1
        
        banks_meta[sid] = {
            "version": bank_data["version"],
            "questionCount": len(questions),
            "rounds": round_counts,
            "hash": content_hash,
            "file": f"banks/{out_name}"
        }
        
        if round_counts.get(1, 0) > 0:
            playable_ids.append(sid)
    
    # Process explainers
    explainer_dir = SRC / "explainers"
    if explainer_dir.exists():
        for explainer_file in sorted(explainer_dir.glob("*.json")):
            explainer = json.loads(explainer_file.read_text(encoding="utf-8"))
            sid = explainer["id"]
            
            if sid not in skill_ids or sid in retired:
                print(f"Error: explainer {explainer_file.name} for unknown or retired skill {sid}", file=sys.stderr)
                errors += 1
                continue
            
            explainer_data = {
                "id": sid,
                "title": explainer.get("title", ""),
                "sections": explainer.get("sections", [])
            }
            if isinstance(explainer.get("version"), int):
                explainer_data["version"] = explainer["version"]
            if "video" in explainer:
                video_err = explainer_video_error(explainer.get("video"))
                if video_err:
                    print(f"Error: {sid}: {video_err}", file=sys.stderr)
                    errors += 1
                else:
                    explainer_data["video"] = explainer["video"]
            
            explainer_json = json.dumps(explainer_data, ensure_ascii=False, separators=(",", ":"))
            explainer_bytes = explainer_json.encode("utf-8")
            content_hash = sha256_short(explainer_bytes)
            
            out_name = f"{sid}.{content_hash}.json"
            (EXPLAINERS_OUT / out_name).write_bytes(explainer_bytes)
            
            meta = {
                "hash": content_hash,
                "file": f"explainers/{out_name}",
                "sectionCount": len(explainer_data["sections"]),
            }
            if "version" in explainer_data:
                meta["version"] = explainer_data["version"]
            explainers_meta[sid] = meta
    
    # Process collections
    collections_file = SRC / "collections.json"
    collections_meta = None
    if collections_file.exists():
        collections_data = json.loads(collections_file.read_text(encoding="utf-8"))
        
        # Validate box references
        box_ids = {b["id"] for b in collections_data["boxes"]}
        for box in collections_data["boxes"]:
            for child_id in box.get("children", []):
                if child_id not in box_ids:
                    print(f"Warning: box {box['id']} references unknown child {child_id}", file=sys.stderr)
            for sid in box.get("skills", []):
                if sid not in skill_ids or sid in retired:
                    print(f"Error: box {box['id']} references unknown or retired skill {sid}", file=sys.stderr)
                    errors += 1
        
        collections_json = json.dumps(collections_data, ensure_ascii=False, separators=(",", ":"))
        collections_bytes = collections_json.encode("utf-8")
        collections_hash = sha256_short(collections_bytes)
        collections_filename = f"collections.{collections_hash}.json"
        (OUT / collections_filename).write_bytes(collections_bytes)
        
        collections_meta = {
            "file": collections_filename,
            "hash": collections_hash,
            "boxCount": len(collections_data["boxes"])
        }
    
    video_errors = []

    def public_skill(s):
        # reader_section and sources stay in the authoring file. They are not shipped:
        # the panel must not show a reader section or a textbook further-reading list.
        out = {"id": s["id"], "name": s["name"], "prereqs": s.get("prereqs") or []}
        if s.get("chapter") is not None:
            out["chapter"] = s["chapter"]
        if s.get("summary"):
            out["summary"] = s["summary"]
        if s.get("status"):
            out["status"] = s["status"]
        if "video" in s:
            err = video_error(s.get("video"))
            if err:
                video_errors.append(f"{s['id']}: {err}")
            else:
                out["video"] = {k: s["video"][k] for k in ("url", "title", "start", "endorsed") if k in s["video"]}
        return out

    skills_out = {
        "course": data.get("course") or "Elytraflight's Skill Tree",
        "version": data.get("version"),
        "chapters": data.get("chapters") or {},
        "skills": [public_skill(s) for s in skills],
        "banks": banks_meta,
        "explainers": explainers_meta,
        "playable": sorted(playable_ids),
        "retired": retired,
    }
    
    skills_json = json.dumps(skills_out, ensure_ascii=False, separators=(",", ":"))
    skills_bytes = skills_json.encode("utf-8")
    skills_hash = sha256_short(skills_bytes)
    skills_filename = f"skills.{skills_hash}.json"
    (OUT / skills_filename).write_bytes(skills_bytes)
    
    practice_meta, practice_errors = collect_practice_exams(
        SRC / "practice-exams", skill_ids, OUT / "practice-exams")
    for msg in practice_errors:
        print(f"Error: {msg}", file=sys.stderr)
    errors += len(practice_errors)

    manifest = {
        "version": 1,
        "generated": "",
        "skills": {
            "file": skills_filename,
            "hash": skills_hash,
        },
        "collections": collections_meta,
        "banks": banks_meta,
        "explainers": explainers_meta,
        "practiceExams": practice_meta,
    }
    write_manifest(OUT / "manifest.json", manifest)
    
    total_bank_size = sum((BANKS_OUT / f"{sid}.{m['hash']}.json").stat().st_size for sid, m in banks_meta.items())
    total_explainer_size = sum((EXPLAINERS_OUT / f"{sid}.{m['hash']}.json").stat().st_size for sid, m in explainers_meta.items()) if explainers_meta else 0
    print(f"Built to {OUT}:")
    print(f"  - {skills_filename}: {len(skills_bytes):,} bytes ({len(skills)} skills, {len(playable_ids)} playable)")
    if collections_meta:
        print(f"  - {collections_filename}: {len(collections_bytes):,} bytes ({collections_meta['boxCount']} boxes)")
    print(f"  - {len(banks_meta)} bank files: {total_bank_size:,} bytes total")
    print(f"  - {len(explainers_meta)} explainer files: {total_explainer_size:,} bytes total")
    print(f"  - manifest.json")
    print(f"  - retired map: {len(retired)} ids")
    for msg in video_errors:
        print(f"Error: {msg}", file=sys.stderr)
    errors += len(video_errors)
    errors += stamp_ui_assets()
    if errors:
        print(f"Error: {errors} content problem(s)", file=sys.stderr)
        return 1
    
    return 0

if __name__ == "__main__":
    sys.exit(main())

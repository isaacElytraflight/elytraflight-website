"""Validate and emit course practice exams (#263)."""
import json
from pathlib import Path

PART_TYPES = ("mc", "numeric", "symbolic", "order", "error", "multi")


def part_count(doc):
    n = 0
    for question in doc.get("questions") or []:
        if not isinstance(question, dict):
            continue
        if question.get("type") == "super":
            parts = question.get("parts")
            n += len(parts) if isinstance(parts, list) else 0
        else:
            n += 1
    return n


def validate_practice_exam(doc, skill_ids=None):
    """Return a list of error strings. An empty list means the exam is usable."""
    if not isinstance(doc, dict):
        return ["exam must be an object"]
    errors = []
    if not isinstance(doc.get("id"), str) or not doc["id"].strip():
        errors.append("id must be a non-empty string")
    if doc.get("version") != 1:
        errors.append("version must be 1")
    if not isinstance(doc.get("course_id"), str) or not doc["course_id"].strip():
        errors.append("course_id must be a non-empty string")
    if not isinstance(doc.get("title"), str) or not doc["title"].strip():
        errors.append("title must be a non-empty string")
    if doc.get("license") != "CC BY-SA 4.0":
        errors.append("license must be CC BY-SA 4.0")
    questions = doc.get("questions")
    if not isinstance(questions, list) or not questions:
        errors.append("questions must be a non-empty list")
        return errors
    seen = set()
    for index, question in enumerate(questions):
        errors.extend(_check_node(question, "questions[%d]" % index, seen, skill_ids, nested=False))
    return errors


def _check_skills(node, label, skill_ids):
    skills = node.get("skills")
    if not isinstance(skills, list) or not skills:
        return ["%s: skills must list at least one skill id" % label]
    errors = []
    for sid in skills:
        if not isinstance(sid, str) or not sid.strip():
            errors.append("%s: skill id must be a non-empty string" % label)
        elif skill_ids is not None and sid not in skill_ids:
            errors.append("%s: unknown skill %s" % (label, sid))
    return errors


def _check_node(node, label, seen, skill_ids, nested):
    if not isinstance(node, dict):
        return ["%s must be an object" % label]
    if node.get("type") == "super" and nested:
        return ["%s: a super question cannot contain another super question" % label]
    qid = node.get("id")
    errors = []
    if not isinstance(qid, str) or not qid.strip():
        errors.append("%s: id must be a non-empty string" % label)
    elif qid in seen:
        errors.append("%s: doubled id %s" % (label, qid))
    else:
        seen.add(qid)
    if node.get("type") == "super":
        if not isinstance(node.get("prompt"), str) or not node["prompt"].strip():
            errors.append("%s: shared prompt must be a non-empty string" % label)
        parts = node.get("parts")
        if not isinstance(parts, list) or not parts:
            errors.append("%s: parts must be a non-empty list" % label)
            return errors
        if parts[-1] in (None, {}, ""):
            errors.append("%s: trailing empty part" % label)
        for index, part in enumerate(parts):
            errors.extend(_check_node(part, "%s.parts[%d]" % (label, index), seen, skill_ids, nested=True))
        return errors
    kind = node.get("type")
    if kind not in PART_TYPES:
        errors.append("%s: unknown type" % label)
        return errors
    if not isinstance(node.get("prompt"), str) or not node["prompt"].strip():
        errors.append("%s: prompt must be a non-empty string" % label)
    errors.extend(_check_skills(node, label, skill_ids))
    if kind == "numeric" and not isinstance(node.get("answer"), (int, float)):
        errors.append("%s: numeric needs a number answer" % label)
    if kind == "mc" or kind == "multi":
        options = node.get("options")
        if not isinstance(options, list) or len(options) < 2:
            errors.append("%s: %s needs options" % (label, kind))
        elif kind == "mc":
            ci = node.get("correct_index")
            if isinstance(ci, bool) or not isinstance(ci, int) or ci < 0 or ci >= len(options):
                errors.append("%s: mc needs a correct_index inside options" % label)
        else:
            indices = node.get("correct_indices")
            if (
                not isinstance(indices, list)
                or not indices
                or any(isinstance(i, bool) or not isinstance(i, int) or i < 0 or i >= len(options) for i in indices)
            ):
                errors.append("%s: multi needs correct_indices inside options" % label)
    return errors


def collect_practice_exams(folder, skill_ids, out_dir):
    """Validate every exam JSON in folder and write hashed copies. Returns (meta, errors)."""
    folder = Path(folder)
    out_dir = Path(out_dir)
    if not folder.is_dir():
        return {}, []
    errors = []
    docs = []
    seen_ids = set()
    for path in sorted(folder.glob("*.json")):
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append("%s: %s" % (path.name, exc))
            continue
        found = validate_practice_exam(doc, skill_ids)
        errors.extend("%s: %s" % (path.name, item) for item in found)
        if found:
            continue
        exam_id = doc.get("id")
        if exam_id in seen_ids:
            errors.append("%s: doubled exam id %s" % (path.name, exam_id))
            continue
        seen_ids.add(exam_id)
        docs.append(doc)
    if errors:
        return {}, errors
    out_dir.mkdir(parents=True, exist_ok=True)
    for stale in out_dir.glob("*.json"):
        stale.unlink()
    meta = {}
    for doc in docs:
        body = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        digest = __import__("hashlib").sha256(body).hexdigest()[:8]
        name = "%s.%s.json" % (doc["id"], digest)
        (out_dir / name).write_bytes(body)
        meta[doc["id"]] = {
            "title": doc["title"],
            "courseId": doc["course_id"],
            "file": "practice-exams/" + name,
            "questionCount": part_count(doc),
            "hash": digest,
        }
    return meta, []

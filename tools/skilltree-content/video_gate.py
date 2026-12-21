#!/usr/bin/env python3
"""Optional YouTube video fields on skills and explainers.

  python3 tools/skilltree-content/video_gate.py
  python3 tools/skilltree-content/video_gate.py --sample '{"url":"https://youtu.be/dQw4w9WgXcQ"}'
  python3 tools/skilltree-content/video_gate.py --explainer-sample '{"url":"https://youtu.be/dQw4w9WgXcQ"}'

A skill may omit `video`. When the key is present the value is
`{"url", "title"?, "start"?, "endorsed"?}`.

An explainer may omit `video`. When the key is present the value is
`{"url", "title"?, "start"?, "chapters"?, "starts"?}`. `chapters` is a
list of `{label, start, end?}`. `starts` maps overview / level1 / level2 /
mastered to timestamps. Checks are structural only: allowed host, integer
timestamps, and non-decreasing order. No skill id is named here.

`url` must be http(s) `youtube.com/watch?v=<id>` or `youtu.be/<id>`
(optional `www.`) with one 11-character id. `start`, when present, is a
non-negative integer. `title`, when present, is a non-empty string.
`endorsed`, when present, is a boolean and defaults to absent.
"""
import json
import os
import re
import sys
from urllib.parse import parse_qs, urlparse

ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DRAFT = os.path.join(ROOT, "skilltree", "skills.json")
FIELDS = ("url", "title", "start", "endorsed")
EXPLAINER_FIELDS = ("url", "title", "start", "chapters", "starts")
CHAPTER_FIELDS = ("label", "start", "end")
TIER_START_KEYS = ("overview", "level1", "level2", "mastered")
EXPLAINERS = os.path.join(ROOT, "skilltree", "explainers")


def video_error(video):
    """Return an error string, or None when this video value is acceptable.

    Callers skip a missing key. A present null, string, or other non-object
    is an error.
    """
    if not isinstance(video, dict):
        return "video must be an object with a url"
    extra = [k for k in video if k not in FIELDS]
    if extra:
        return "video has unknown fields: " + ", ".join(sorted(extra))
    url = video.get("url")
    if not isinstance(url, str) or not url or any(ch.isspace() for ch in url):
        return "video.url must be a youtube.com/watch or youtu.be link"
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        return "video.url must be http or https"
    if parsed.username or parsed.password:
        return "video.url must not include credentials"
    if parsed.port not in (None, 80, 443):
        return "video.url has an unexpected port"
    host = (parsed.hostname or "").lower().rstrip(".")
    if host in ("youtube.com", "www.youtube.com"):
        path = parsed.path.rstrip("/") or "/"
        if path != "/watch":
            return "video.url must be a youtube.com/watch link"
        values = parse_qs(parsed.query, keep_blank_values=True).get("v") or []
        if len(values) != 1:
            return "video.url needs one v= id"
        vid = values[0]
    elif host in ("youtu.be", "www.youtu.be"):
        parts = [part for part in parsed.path.split("/") if part]
        if len(parts) != 1:
            return "video.url must be a youtu.be/<id> link"
        vid = parts[0]
    else:
        return "video.url must be a youtube.com/watch or youtu.be link"
    if not ID_RE.fullmatch(vid):
        return "video id must be 11 characters"
    if "start" in video:
        start = video["start"]
        if isinstance(start, bool) or not isinstance(start, int) or start < 0:
            return "video.start must be a non-negative integer"
    if "title" in video:
        title = video["title"]
        if not isinstance(title, str) or not title.strip():
            return "video.title must be a non-empty string"
    if "endorsed" in video and not isinstance(video["endorsed"], bool):
        return "video.endorsed must be a boolean"
    return None


def _nonneg_int(value):
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def explainer_video_error(video):
    """Return an error string, or None when an explainer video is acceptable.

    Callers skip a missing key. Structure only: no skill ids or titles.
    """
    if not isinstance(video, dict):
        return "video must be an object with a url"
    extra = [k for k in video if k not in EXPLAINER_FIELDS]
    if extra:
        return "video has unknown fields: " + ", ".join(sorted(extra))
    url_err = video_error({"url": video.get("url")})
    if url_err:
        return url_err
    if "start" in video and not _nonneg_int(video["start"]):
        return "video.start must be a non-negative integer"
    if "title" in video:
        title = video["title"]
        if not isinstance(title, str) or not title.strip():
            return "video.title must be a non-empty string"
    if "chapters" in video:
        chapters = video["chapters"]
        if not isinstance(chapters, list):
            return "video.chapters must be a list"
        previous = None
        for index, chapter in enumerate(chapters):
            prefix = f"video.chapters[{index}]"
            if not isinstance(chapter, dict):
                return prefix + " must be an object"
            extra_ch = [k for k in chapter if k not in CHAPTER_FIELDS]
            if extra_ch:
                return prefix + " has unknown fields: " + ", ".join(sorted(extra_ch))
            label = chapter.get("label")
            if not isinstance(label, str) or not label.strip():
                return prefix + ".label must be a non-empty string"
            if not _nonneg_int(chapter.get("start")):
                return prefix + ".start must be a non-negative integer"
            if previous is not None and chapter["start"] < previous:
                return "video.chapters timestamps must be in non-decreasing order"
            previous = chapter["start"]
            if "end" in chapter:
                if not _nonneg_int(chapter["end"]):
                    return prefix + ".end must be a non-negative integer"
                if chapter["end"] < chapter["start"]:
                    return prefix + ".end must be at least start"
    if "starts" in video:
        starts = video["starts"]
        if not isinstance(starts, dict):
            return "video.starts must be an object"
        extra_st = [k for k in starts if k not in TIER_START_KEYS]
        if extra_st:
            return "video.starts has unknown fields: " + ", ".join(sorted(extra_st))
        previous = None
        for key in TIER_START_KEYS:
            if key not in starts:
                continue
            if not _nonneg_int(starts[key]):
                return f"video.starts.{key} must be a non-negative integer"
            if previous is not None and starts[key] < previous:
                return "video.starts timestamps must be in non-decreasing order"
            previous = starts[key]
    return None


def check_skills(skills):
    errors = []
    with_video = 0
    for skill in skills:
        if "video" not in skill:
            continue
        with_video += 1
        err = video_error(skill.get("video"))
        if err:
            errors.append(f"{skill.get('id', '?')}: {err}")
    return with_video, errors


def check_explainers(explainer_dir):
    """Validate optional video objects on every explainer JSON file."""
    errors = []
    with_video = 0
    count = 0
    if not os.path.isdir(explainer_dir):
        return 0, 0, errors
    for name in sorted(os.listdir(explainer_dir)):
        if not name.endswith(".json"):
            continue
        count += 1
        path = os.path.join(explainer_dir, name)
        with open(path, encoding="utf-8") as handle:
            explainer = json.load(handle)
        if "video" not in explainer:
            continue
        with_video += 1
        err = explainer_video_error(explainer.get("video"))
        if err:
            sid = explainer.get("id") or name[:-5]
            errors.append(f"{sid}: {err}")
    return count, with_video, errors


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in ("--sample", "--explainer-sample"):
        if len(argv) != 2:
            print("usage: video_gate.py --sample <json> | --explainer-sample <json>", file=sys.stderr)
            return 2
        try:
            video = json.loads(argv[1])
        except json.JSONDecodeError as exc:
            print(f"reject: {exc}")
            return 1
        checker = explainer_video_error if argv[0] == "--explainer-sample" else video_error
        err = checker(video)
        if err:
            print(f"reject: {err}")
            return 1
        print("accept")
        return 0
    path = argv[0] if argv else DRAFT
    if len(argv) > 1:
        print("usage: video_gate.py [skills.json] | --sample <json> | --explainer-sample <json>", file=sys.stderr)
        return 2
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    skills = data["skills"] if isinstance(data, dict) else data
    with_video, errors = check_skills(skills)
    explainer_count, explainer_videos, explainer_errors = check_explainers(EXPLAINERS)
    errors.extend(explainer_errors)
    if errors:
        for err in errors:
            print("ERROR", err)
        print(f"video: {len(errors)} error(s)")
        return 1
    print(
        f"video ok: {len(skills)} skills, {with_video} with a video; "
        f"{explainer_count} explainers, {explainer_videos} with a video"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

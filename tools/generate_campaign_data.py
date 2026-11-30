#!/usr/bin/env python3
"""Generate browser-ready AEGIS campaign metadata from the canonical Markdown specs."""
from __future__ import annotations
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / "docs" / "story"
MISSIONS_MD = STORY / "AEGIS_72_MISSIONS_AR.md"
SIDE_MD = STORY / "AEGIS_SIDE_SYSTEMS_AR.md"
OUTPUT = ROOT / "campaign-data.js"


def blocks(text: str, pattern: str, next_pattern: str):
    starts = list(re.finditer(pattern, text, re.M))
    for i, match in enumerate(starts):
        end = starts[i + 1].start() if i + 1 < len(starts) else len(text)
        yield match, text[match.start():end].strip()


def field(block: str, label: str) -> str:
    match = re.search(rf"(?m)^\*\*{re.escape(label)}:\*\*\s*(.*)$", block)
    return match.group(1).strip() if match else ""


def main_missions():
    text = MISSIONS_MD.read_text(encoding="utf-8")
    chapter_matches = list(re.finditer(r"(?m)^# الفصل\s+(\d+)\s+—\s+(.+)$", text))
    output = []
    for match, block in blocks(text, r"^## (M\d{2})\s+—\s+(.+)$", r"^## M\d{2}\b"):
        # blocks() locates starts; obtain title from the matched header line itself.
        line = match.group(0).splitlines()[0]
        header = re.match(r"## (M\d{2})\s+—\s+(.+)", line)
        mission_id, title = header.groups()
        chapter = {"id": "", "title": ""}
        for cm in chapter_matches:
            if cm.start() > match.start():
                break
            raw_title = cm.group(2).strip()
            raw_title = re.sub(r"\s*\(\d+\)\s*$", "", raw_title)
            chapter = {"id": cm.group(1), "title": raw_title}
        output.append({
            "id": mission_id,
            "title": title.strip(),
            "chapterId": chapter["id"],
            "chapter": chapter["title"],
            "place": field(block, "المكان"),
            "goal": field(block, "الهدف الظاهر") or field(block, "الهدف"),
            "gameplay": field(block, "اللعب"),
            "dialogue": field(block, "الحوار"),
            "success": field(block, "نجاح"),
            "failure": field(block, "فشل"),
            "spec": block,
        })
    return output


def side_missions():
    text = SIDE_MD.read_text(encoding="utf-8")
    result = []
    for match, block in blocks(text, r"^### (S\d{2})\s+—\s+(.+)$", r"^### S\d{2}\b"):
        header = re.match(r"### (S\d{2})\s+—\s+(.+)", match.group(0).splitlines()[0])
        sid, title = header.groups()
        result.append({
            "id": sid,
            "title": title.strip(),
            "start": field(block, "البداية"),
            "goal": field(block, "الهدف الظاهر") or field(block, "الهدف"),
            "gameplay": field(block, "التنفيذ"),
            "dialogue": field(block, "الحوار"),
            "reward": field(block, "المكافأة"),
            "spec": block,
        })
    return result


def main():
    source = MISSIONS_MD.read_text(encoding="utf-8")
    chapters = []
    for m in re.finditer(r"(?m)^# الفصل\s+(\d+)\s+—\s+(.+)$", source):
        title = re.sub(r"\s*\(\d+\)\s*$", "", m.group(2).strip())
        chapters.append({"id": m.group(1), "title": title})
    missions = main_missions()
    side = side_missions()
    if len(missions) != 72 or len(side) != 12:
        raise SystemExit(f"Spec parse count mismatch: {len(missions)} main, {len(side)} side")
    cities = ["Nova City", "White Horizon", "Crimson Desert", "Ocean Frontier", "Eclipse Station", "Green Valley", "The Dead Zone"]
    titans = ["Atlas", "Leviathan", "Omega Prime", "Vortex Prime"]
    body = (
        "// Generated from docs/story/AEGIS_72_MISSIONS_AR.md and "
        "AEGIS_SIDE_SYSTEMS_AR.md; run python3 tools/generate_campaign_data.py to refresh.\n"
        f"export const campaignChapters = {json.dumps(chapters, ensure_ascii=False, indent=2)};\n"
        f"export const campaignMissions = {json.dumps(missions, ensure_ascii=False, indent=2)};\n"
        f"export const sideMissions = {json.dumps(side, ensure_ascii=False, indent=2)};\n"
        f"export const campaignCities = {json.dumps(cities, ensure_ascii=False, indent=2)};\n"
        f"export const campaignTitans = {json.dumps(titans, ensure_ascii=False, indent=2)};\n"
    )
    OUTPUT.write_text(body, encoding="utf-8")
    print(f"Generated {OUTPUT.relative_to(ROOT)}: {len(chapters)} chapters, {len(missions)} missions, {len(side)} side activities")


if __name__ == "__main__":
    main()

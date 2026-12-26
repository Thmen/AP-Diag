"""Paths shared by the answer-quality evaluation.

Everything the run produces goes under `WORK` (gitignored), so the package itself only carries the
answer key in `data/` and no artefacts leak into the repository.
"""

from __future__ import annotations

from pathlib import Path

PACKAGE = Path(__file__).resolve().parent
SCRIPTS = PACKAGE.parent
REPO = SCRIPTS.parent

#: Answer key and per-question metadata (committed).
DATA = PACKAGE / "data"
KEY = DATA / "answers_quality.json"

#: Run artefacts (gitignored; see .gitignore `.work/` rules).
WORK = PACKAGE / ".work"
REFS = WORK / "refs"
PROMPTS = WORK / "prompts"
ANSWERS = WORK / "answers"
BLIND = WORK / "blind"
METRICS = WORK / "metrics.json"
JUDGE_SUMMARY = WORK / "judge_summary.json"
SCORES = WORK / "blind_scores.json"

#: Datasets the query service reads (same default as iso_kb.store).
DATASETS = REPO / "viewer/public/data"


def ensure_work() -> Path:
    """Create the artefact root if needed and return it."""
    WORK.mkdir(parents=True, exist_ok=True)
    return WORK

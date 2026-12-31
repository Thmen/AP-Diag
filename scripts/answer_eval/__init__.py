"""Answer-quality evaluation of the ISO spec query service (MCP vs. plain model memory).

Self-contained: scripts, answer key and run artefacts live under this package, so the production
scripts in `scripts/` stay free of evaluation code.

  data/answers_quality.json   61 questions with answer keys (facts, pages, clauses, common errors)
  .work/                      run artefacts: refs/, prompts/, answers/, metrics, blind/, scores
                              (gitignored; recreated by the commands below)

Workflow (see `python -m answer_eval` for the full list):

  uv run --project scripts --extra kb python -m answer_eval dump-refs
  uv run --project scripts python -m answer_eval write-prompts
  uv run --project scripts --extra kb python -m answer_eval grade
  uv run --project scripts python -m answer_eval blind
  uv run --project scripts python -m answer_eval join

Deployment smoke tests for the query service itself (run against a live viewer):

  python -m answer_eval check-service --token <token> [--port 28888]
  uv run --project scripts --extra kb python -m answer_eval check-mcp --url <url> --token <token>

Design notes and results: autosar/dm/analysis/ISO_KB_MCP_Answer_Quality_Eval.md
"""

from __future__ import annotations

__all__ = ["paths", "prompts", "refs", "grade", "blind", "join", "write_prompts", "pending", "show",
           "check_service", "check_mcp"]

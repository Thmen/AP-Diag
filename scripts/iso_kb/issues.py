"""The translation team's register of source errors and conversion problems (viewer/i18n/<spec>/ISSUES.md).

Rows look like `| 3 | 10.4 表 40、表 41 | 转换 | <problem> | <handling> | 待核 |`. The location column names a
clause and/or tables / figures (`12.3.5 表 337/338`, `11.6.5.2，表 267、268、270–272`, `附录 C 表 C.2`,
`12.5 图 23`, `参考文献 [3]`); locate() turns it into caption ids and clause ids for the store to resolve.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

ROW_RE = re.compile(r"^\|\s*(\d+)\s*\|(.+)\|\s*$")
# A number followed by `.<digit>` is a clause (`表 162、10.9.5.4`), not another table.
_NUM = r"(?:[A-J]\.)?\d+(?!\d|\.\d)"
REF_RE = re.compile(rf"(表|图)\s*({_NUM}(?:\s*[、/,，–-]\s*(?:表\s*)?{_NUM})*)")
LEAD_RE = re.compile(r"\s*(?:附录\s*([A-J])|(参考文献)|((?:\d{1,2}|[A-J])(?:\.\d+)*))")
DEEP_CLAUSE_RE = re.compile(r"(?<![\w.])(\d{1,2}(?:\.\d+){2,})(?![\w.])")


@dataclass
class Issue:
    id: int
    location: str
    kind: str
    problem: str
    handling: str
    status: str
    captions: list[str] = field(default_factory=list)  # table:40, figure:23
    clauses: list[str] = field(default_factory=list)  # 10.4, A, back:bibliography

    def as_dict(self, source: str) -> dict:
        return {"id": self.id, "location": self.location, "type": self.kind, "problem": self.problem,
                "handling": self.handling, "status": self.status, "source": source}


def _numbers(group: str) -> list[str]:
    out = []
    for part in re.split(r"\s*[、/,，]\s*", group):
        part = re.sub(r"^表\s*", "", part.strip())
        r = re.fullmatch(r"(\d+)\s*[–-]\s*(\d+)", part)
        if r and 0 <= int(r.group(2)) - int(r.group(1)) <= 50:
            out.extend(str(i) for i in range(int(r.group(1)), int(r.group(2)) + 1))
        elif part:
            out.append(part.upper())
    return out


def locate(location: str) -> tuple[list[str], list[str]]:
    captions = []
    for m in REF_RE.finditer(location):
        kind = "table" if m.group(1) == "表" else "figure"
        captions.extend(f"{kind}:{n}" for n in _numbers(m.group(2)))
    clauses = []
    if m := LEAD_RE.match(location):
        clauses.append(m.group(1) or ("back:bibliography" if m.group(2) else m.group(3)))
    clauses.extend(c for c in DEEP_CLAUSE_RE.findall(location) if c not in clauses)
    return captions, clauses


def load(path: Path) -> list[Issue]:
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        m = ROW_RE.match(line.strip())
        if not m:
            continue
        cells = [c.strip() for c in m.group(2).split("|")]
        if len(cells) != 5:
            continue
        captions, clauses = locate(cells[0])
        out.append(Issue(int(m.group(1)), *cells, captions=captions, clauses=clauses))
    return out

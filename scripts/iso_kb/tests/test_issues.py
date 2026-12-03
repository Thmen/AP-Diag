"""ISSUES.md location parsing, and issues attached to query results."""

import pytest

from iso_kb.issues import locate

UDS = "ISO_14229-1-2020"
DOIP = "ISO_13400-2-2019"


@pytest.mark.parametrize(
    ("loc", "captions", "clauses"),
    [
        ("10.4 表 40、表 41", ["table:40", "table:41"], ["10.4"]),
        ("12.3.5 表 337/338/342/343 等", ["table:337", "table:338", "table:342", "table:343"], ["12.3.5"]),
        ("11.6.5.2，表 267、268、270–272", ["table:267", "table:268", "table:270", "table:271", "table:272"], ["11.6.5.2"]),
        ("11.6 表 241、242 与表 248、252 等", ["table:241", "table:242", "table:248", "table:252"], ["11.6"]),
        ("附录 C 表 C.2", ["table:C.2"], ["C"]),
        ("附录 J 表 J.1、表 J.2", ["table:J.1", "table:J.2"], ["J"]),
        ("12.5 图 23", ["figure:23"], ["12.5"]),
        ("10.9 表 162、10.9.5.4", ["table:162"], ["10.9", "10.9.5.4"]),
        ("参考文献 [20]、[43]", [], ["back:bibliography"]),
        ("3.3", [], ["3.3"]),
    ],
)
def test_locate(loc, captions, clauses):
    assert locate(loc) == (captions, clauses)


def test_register_loaded(store):
    assert len(store.specs[UDS].issues) >= 40 and len(store.specs[DOIP].issues) >= 10
    assert all(i.captions or i.clauses for s in store.specs.values() for i in s.issues)


def test_clause_carries_issues(store):
    r = store.clause(UDS, "10.6.2")  # issue 4: proofOfOwnership direction in the source text
    assert 4 in [i["id"] for i in r["knownIssues"]]
    issue = next(i for i in r["knownIssues"] if i["id"] == 4)
    assert issue["type"] == "原文" and issue["source"] == "viewer/i18n/ISO_14229-1-2020/ISSUES.md"
    assert any("knownIssues" in n for n in r["notes"])
    assert "knownIssues" not in store.clause(UDS, "1")


def test_table_and_service_carry_issues(store):
    t = store.caption(UDS, "table", "40")  # issue 3: byte values garbled by the conversion
    assert [i["id"] for i in t["knownIssues"]] == [3]
    assert 3 in [i["id"] for i in store.service(UDS, "27")["knownIssues"]]
    # Issue 6 is filed on clause 12.3 without naming a table, so it shows with the tables of 12.3.
    assert 6 in [i["id"] for i in store.caption(DOIP, "table", "44")["knownIssues"]]


def test_issue_by_figure(store):
    assert 10 in [i["id"] for i in store.caption(DOIP, "figure", "23")["knownIssues"]]


def test_search_hit_lists_issue_ids(store):
    r = store.search("proofOfOwnership", spec=UDS, limit=20)
    assert any(4 in h.get("knownIssues", []) for h in r["hits"])

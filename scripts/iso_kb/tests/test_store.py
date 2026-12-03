"""Queries against the committed datasets. Expectations are facts of the standards (SIDs, NRCs, clause numbers)."""

import pytest

from iso_kb.store import MAX_CHARS, KbError

UDS = "ISO_14229-1-2020"
DOIP = "ISO_13400-2-2019"


def test_spec_aliases(store):
    assert store.spec("14229").id == UDS
    assert store.spec("uds").id == UDS
    assert store.spec("ISO 13400-2").id == DOIP
    with pytest.raises(KbError) as e:
        store.spec("15765")
    assert e.value.code == "unknown_spec" and UDS in e.value.candidates


def test_list_specs(store):
    specs = {s["spec"]: s for s in store.list_specs()["specs"]}
    assert specs[UDS]["services"] == 26 and specs[DOIP]["services"] == 0
    assert specs[DOIP]["pageCount"] == 90


def test_clause_text_and_paging(store):
    r = store.clause(UDS, "10.4.1", lang="both")
    assert r["clause"]["title"] == "Service description"
    assert [p["clause"] for p in r["path"]] == ["10", "10.4"]
    first = r["blocks"][0]
    assert first["key"] == "10.4.1#1" and first["page"] == 59
    assert first["en"].startswith("The purpose of this service is") and first["zh"].startswith("本服务的目的")
    big = store.clause(UDS, "10.2.1")
    assert big["next"] and sum(len(b["en"]) for b in big["blocks"]) <= MAX_CHARS
    rest = store.clause(UDS, "10.2.1", offset=big["next"]["offset"])
    assert rest["blocks"][0]["key"] != big["blocks"][0]["key"]


def test_clause_markup_for_agents(store):
    r = store.clause(UDS, "10.1")
    text = "\n".join(b["en"] for b in r["blocks"])
    assert "**Table 22 — Diagnostic and communication management functional unit**" in text
    assert 'data-ref=' not in text and "rowspan=1" not in text
    assert any(x["ref"] == "table:22" and x["clause"] == "10.1" for x in r["xrefs"])
    assert r["viewerUrl"].endswith("/#/s/ISO_14229-1-2020/n/10.1")


def test_hex_modes(store):
    text = lambda mode: "".join(b["en"] for b in store.clause(UDS, "10.4.5.1", hex_mode=mode)["blocks"])
    assert "0x01 (requestSeed)" in text("0x") and "01₁₆ (requestSeed)" in text("sub16")
    sub16 = store.service(UDS, "27", hex_mode="sub16")
    assert sub16["sid"] == "0x27"  # identifiers are always 0x; only text follows the mode
    assert any("27₁₆" in cell for t in sub16["requests"] for row in t["rows"] for cell in row)
    hexed = store.service(UDS, "27")
    assert not any("₁₆" in cell for t in hexed["requests"] for row in t["rows"] for cell in row)


def test_unknown_clause_lists_siblings(store):
    with pytest.raises(KbError) as e:
        store.clause(UDS, "10.99")
    assert e.value.status == 404 and any(c.startswith("10.4 ") for c in e.value.candidates)


def test_service(store):
    s = store.service(UDS, "0x27")
    assert (s["name"], s["responseSid"], s["clause"]) == ("SecurityAccess", "0x67", "10.4")
    assert {"requestSeed", "sendKey"} <= {f["name"] for f in s["subfunctions"]}
    assert "0x35" in {n["code"] for n in s["nrcs"]}  # invalidKey
    assert s["requests"] and all(t["page"] for t in s["requests"])
    with pytest.raises(KbError) as e:
        store.service(DOIP, "27")
    assert e.value.code == "not_available"


def test_nrc_exact_and_range(store):
    n = store.nrc(UDS, "78")
    assert n["name"] == "requestCorrectlyReceived-ResponsePending" and n["mnemonic"] == "RCRRP"
    assert n["source"]["table"] == "Table A.1"
    r = store.nrc(UDS, "0x40")
    assert r["name"] == "ISOSAEReserved" and r["range"]


def test_caption_table_and_figure(store):
    t = store.caption(UDS, "table", "23")
    assert t["clause"] == "10.2.1" and "<table" in t["blocks"][-1]["en"]
    a1 = store.caption(UDS, "table", "A.1")  # only in the Markdown, not in the PDF outline
    assert a1["page"] == 402 and "requestCorrectlyReceived" in a1["blocks"][0]["en"]
    f = store.caption(UDS, "figure", "7")
    assert "[image: " in f["blocks"][0]["en"] and f["blocks"][-1]["en"].startswith("**Figure 7")


def test_term(store):
    r = store.term("DoIP", DOIP)
    assert r["exact"] and r["matches"][0]["clause"].startswith("4")
    assert store.term("诊断电源模式")["matches"][0]["term"] == "diagnostic power mode"


def test_page_text(store):
    p = store.page_text(UDS, 59)
    assert "SecurityAccess" in p["text"] and p["pdfUrl"].endswith("#page=59")
    with pytest.raises(KbError):
        store.page_text(DOIP, 91)


def test_search_jumps(store):
    r = store.search("0x27")
    kinds = {(j["kind"], j.get("clause")) for j in r["jumps"]}
    assert ("service", "10.4") in kinds
    assert store.search("table 23", spec=UDS)["jumps"][0]["clause"] == "10.2.1"
    assert store.search("SecurityAccess")["jumps"][0]["tool"] == "get_service"


def test_search_hits(store):
    r = store.search("routing activation response code", spec=DOIP)
    assert r["matchedAllTerms"] and r["hits"][0]["spec"] == DOIP
    zh = store.search("诊断会话 定时器")
    assert zh["hits"] and zh["hits"][0]["snippetLang"] == "zh"
    none = store.search("qwertyuiop asdfgh")
    assert none["hits"] == []


def test_block_links(store):
    b = store.clause(UDS, "10.4.1")["blocks"][0]
    assert b["viewerUrl"].endswith("/#/s/ISO_14229-1-2020/n/10.4.1?a=blk-1")
    hit = store.search("routing activation response code", spec=DOIP)["hits"][0]
    k = hit["keys"][0].rpartition("#")[2]
    assert hit["viewerUrl"].endswith(f"/n/{hit['clause']}?a=blk-{k}")


def test_service_name_inside_query_jumps(store):
    r = store.search("ReadDataByIdentifier request message", spec=UDS)
    assert r["jumps"][0]["clause"] == "11.2"


def test_chinese_service_alias(store):
    r = store.search("例程控制")
    assert r["jumps"][0]["label"].startswith("RoutineControl") and r["rewrittenQuery"] == "RoutineControl"
    assert r["hits"][0]["clause"].startswith("14.2")
    longest = store.search("按标识符读数据", spec=UDS)["jumps"]
    assert longest[0]["label"].startswith("ReadDataByIdentifier")


def test_chinese_nrc_name_jumps(store):
    j = store.search("响应挂起", spec=UDS)["jumps"]
    assert j and j[0]["kind"] == "nrc" and "0x78" in j[0]["label"] and j[0]["clause"] == "A.1"


def test_search_falls_back_to_any_term(store):
    r = store.search("TesterPresent zzzunknownword")
    assert not r["matchedAllTerms"] and r["hits"]


def test_eval_baseline(store):
    """Regression guard for ranking changes; the baseline is recorded in viewer/KB_SERVICE_DESIGN.md."""
    import json

    from iso_kb.evaluate import QUESTIONS, run

    results = run(store, json.loads(QUESTIONS.read_text(encoding="utf-8"))["questions"])
    assert sum(1 for r in results if r["rank"]) / len(results) >= 0.9


def test_bad_arguments(store):
    for call in (lambda: store.search("x"), lambda: store.clause(UDS, "10", lang="fr"), lambda: store.toc(UDS, depth=9)):
        with pytest.raises(KbError) as e:
            call()
        assert e.value.status == 400

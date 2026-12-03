"""Cases shared with viewer/src/search.ts: the same input must mean the same thing in the reader and the service."""

import pytest

from iso_kb.normalize import Jump, index_terms, normalize_token, parse_code, parse_jumps, query_terms, tokenize


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("0x27", "0x27"), ("27h", "0x27"), ("$27", "0x27"), ("27₁₆", "0x27"), ("0X7F", "0x7f"),
        ("27", "27"), ("SecurityAccess", "securityaccess"), ("beef", "beef"), ("DEADh", "0xdead"),
    ],
)
def test_normalize_token(raw, want):
    assert normalize_token(raw) == want


def test_tokenize_hex_subscript_and_cjk_bigrams():
    assert tokenize("SID 27₁₆ 安保访问") == ["SID", "0x27", "安保", "保访", "访问"]
    assert tokenize("（服务）") == ["服务"]
    assert tokenize("—positive response.") == ["positive", "response"]


def test_index_terms_adds_camel_case_parts():
    assert index_terms("SecurityAccess requestSeed") == "securityaccess security access requestseed request seed"
    assert index_terms("DTC 0x19") == "dtc 0x19"


def test_query_terms_dedupes():
    assert query_terms("0x27 27h seed Seed") == ["0x27", "seed"]


@pytest.mark.parametrize(
    ("q", "want"),
    [
        ("0x27", [Jump("hex", "27")]),
        ("sid 22", [Jump("hex", "22", "sid")]),
        ("nrc 0x33", [Jump("hex", "33", "nrc")]),
        ("10", [Jump("hex", "10"), Jump("clause", "10")]),
        ("10.4.2", [Jump("clause", "10.4.2")]),
        ("§A.1", [Jump("clause", "A.1")]),
        ("章节 7.2", [Jump("clause", "7.2")]),
        ("table 23", [Jump("caption", "23", "table")]),
        ("表A.1", [Jump("caption", "A.1", "table")]),
        ("fig 7", [Jump("caption", "7", "figure")]),
        ("p 120", [Jump("page", "120")]),
        ("第 12 页", [Jump("page", "12")]),
        ("routing activation", []),
    ],
)
def test_parse_jumps(q, want):
    assert parse_jumps(q) == want


@pytest.mark.parametrize(("raw", "want"), [("27", "27"), ("0x2e", "2E"), ("7Fh", "7F"), ("$3", "03"), ("x", None), ("123", None)])
def test_parse_code(raw, want):
    assert parse_code(raw) == want

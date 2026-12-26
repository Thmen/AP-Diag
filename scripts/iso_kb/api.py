"""REST front end: /kb/v1/... (token required, checked by the guard in app.py) and /kb/health (open)."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query
from fastapi.security import HTTPBearer

from .security import Security
from .store import MAX_CHARS, MAX_CHARS_HARD, MIN_CHARS, SEARCH_LIMIT, SEARCH_MAX, TOC_MAX_DEPTH, Store

Lang = Literal["en", "zh", "both"]
Hex = Literal["0x", "sub16"]
SpecId = Annotated[str, Path(description="规范 id，如 ISO_14229-1-2020；也接受 14229、13400、uds、doip")]

# Only declares the scheme so /kb/docs shows an "Authorize" button; the guard does the actual check.
_bearer = HTTPBearer(auto_error=False, description="口令（阅读器管理面板签发，读者及以上角色）")


def health_router(store: Store) -> APIRouter:
    r = APIRouter()

    @r.get("/kb/health", tags=["health"], summary="服务状态（无需令牌，不含正文）")
    def health() -> dict:
        return {"status": "ok", "service": "iso-kb",
                "specs": {s.id: s.meta.get("generated") for s in store.specs.values()}}

    return r


def rest_router(store: Store, sec: Security) -> APIRouter:
    r = APIRouter(prefix="/kb/v1", tags=["kb"], dependencies=[Depends(_bearer)])

    def run(tool: str, args: dict, fn):
        return sec.run(tool, args, fn)

    @r.get("/specs", summary="规范列表、版本与覆盖情况")
    def specs() -> dict:
        return run("list_specs", {}, store.list_specs)

    @r.get("/search", summary="检索：结构化命中（SID / NRC / 章节号 / 表图号 / 页码）+ 全文命中片段")
    def search(
        q: Annotated[str, Query(min_length=2, max_length=200, description="检索词，中英文均可")],
        spec: Annotated[str | None, Query(description="限定规范；缺省检索全部")] = None,
        lang: Annotated[Lang | None, Query(description="片段语言；缺省时中文查询给中文片段")] = None,
        limit: Annotated[int, Query(ge=1, le=SEARCH_MAX)] = SEARCH_LIMIT,
        hex: Annotated[Hex, Query()] = "0x",
    ) -> dict:
        args = {"q": q, "spec": spec, "lang": lang, "limit": limit, "hex": hex}
        return run("search", args, lambda: store.search(q, spec, lang, limit, hex))

    @r.get("/{spec}/toc", summary="章节目录")
    def toc(
        spec: SpecId,
        clause: Annotated[str | None, Query(description="只取该章节的子树")] = None,
        depth: Annotated[int, Query(ge=1, le=TOC_MAX_DEPTH)] = 2,
    ) -> dict:
        return run("get_toc", {"spec": spec, "clause": clause, "depth": depth}, lambda: store.toc(spec, clause, depth))

    @r.get("/{spec}/clauses/{clause}", summary="章节正文原文（按块分页，默认每页约 8000 字符）")
    def clause(
        spec: SpecId,
        clause: Annotated[str, Path(description="章节号，如 10.4.1、A.1、front:foreword")],
        lang: Annotated[Lang, Query()] = "en",
        offset: Annotated[int, Query(ge=0)] = 0,
        hex: Annotated[Hex, Query()] = "0x",
        maxChars: Annotated[int, Query(ge=MIN_CHARS, le=MAX_CHARS_HARD,
                                       description="本次最多返回多少字符（默认 8000）")] = MAX_CHARS,
        rowOffset: Annotated[int, Query(ge=0, description="超长表格按行分页时，从第几行继续")] = 0,
    ) -> dict:
        args = {"spec": spec, "clause": clause, "lang": lang, "offset": offset, "hex": hex,
                "maxChars": maxChars, "rowOffset": rowOffset}
        return run("get_clause", args, lambda: store.clause(spec, clause, lang, offset, hex, maxChars, rowOffset))

    @r.get("/{spec}/services/{sid}", summary="UDS 服务卡片")
    def service(spec: SpecId, sid: Annotated[str, Path(description="SID，如 27、0x27")], hex: Annotated[Hex, Query()] = "0x") -> dict:
        return run("get_service", {"spec": spec, "sid": sid, "hex": hex}, lambda: store.service(spec, sid, hex))

    @r.get("/{spec}/nrcs/{code}", summary="否定响应码（NRC）")
    def nrc(spec: SpecId, code: Annotated[str, Path(description="NRC，如 33、0x33")], hex: Annotated[Hex, Query()] = "0x") -> dict:
        return run("get_nrc", {"spec": spec, "code": code, "hex": hex}, lambda: store.nrc(spec, code, hex))

    @r.get("/{spec}/terms/{term}", summary="术语 / 缩略语（第 3、4 章）")
    def term(spec: SpecId, term: str) -> dict:
        return run("get_term", {"spec": spec, "term": term}, lambda: store.term(term, spec))

    @r.get("/{spec}/captions/{kind}/{num}", summary="表 / 图：标题、位置与内容")
    def caption(
        spec: SpecId,
        kind: Annotated[Literal["table", "figure"], Path()],
        num: Annotated[str, Path(description="表号 / 图号，如 23、A.1")],
        lang: Annotated[Lang, Query()] = "en",
        hex: Annotated[Hex, Query()] = "0x",
    ) -> dict:
        args = {"spec": spec, "kind": kind, "num": num, "lang": lang, "hex": hex}
        return run("get_table", args, lambda: store.caption(spec, kind, num, lang, hex))

    @r.get("/{spec}/pages/{page}", summary="PDF 文本层逐页原文（核对用）")
    def page(spec: SpecId, page: Annotated[int, Path(ge=1)]) -> dict:
        return run("get_page_text", {"spec": spec, "page": page}, lambda: store.page_text(spec, page))

    return r

"""MCP front end (Streamable HTTP at /mcp). Same queries as the REST API, same quota and audit."""

from __future__ import annotations

import json
from typing import Annotated, Literal

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ResourceError, ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from .security import Security
from .store import MAX_CHARS, MAX_CHARS_HARD, MIN_CHARS, SEARCH_LIMIT, SEARCH_MAX, TOC_MAX_DEPTH, KbError, Store

INSTRUCTIONS = """\
本服务提供 ISO 诊断规范授权副本的只读查询：ISO 14229-1:2020（UDS 应用层）与 ISO 13400-2:2019（DoIP 传输与网络层）。

使用顺序：
1. 先定位：已知 SID / NRC / 章节号 / 表号时直接用 get_service、get_nrc、get_clause、get_table；否则用 search。
2. 再取原文：search 只返回定位片段，引用前必须用 get_clause 取完整原文（按块分页，next.offset 翻页）。
3. 有疑点时核对：服务卡片、表格、公式来自 PDF 机器转换，可能粘连或错位；用 get_page_text 按页对照 PDF 文本层。
4. 留意 knownIssues：翻译审阅时登记的问题。类型“原文”是 ISO 原文自身的笔误或矛盾，“转换”是机器转换失真；
   引用涉及的内容时要一并说明。

回答要求：以英文原文（en）为准，中文（zh）只是辅助译文且尚未人工审阅；引用时注明规范、条款号和页码，
可附 viewerUrl（正文块的链接直接定位到该段落）供人工在阅读器中对照 PDF。不要凭记忆补充规范中没有的内容。
UDS 服务名在规范与译文中都是英文（RoutineControl 等）；常见中文叫法（例程控制、安全访问…）search 也能识别。
十六进制默认显示为 0xXX（原文写法为 XX₁₆）。返回内容按来源 IP 计入每日配额，请按需分页读取，不要批量导出。
"""

Spec = Annotated[str, Field(description="规范：ISO_14229-1-2020（UDS）或 ISO_13400-2-2019（DoIP）；也接受 14229、13400、uds、doip")]
Lang = Annotated[Literal["en", "zh", "both"], Field(description="en=英文原文（默认，权威）；zh=中文译文；both=中英对照")]
Hex = Annotated[Literal["0x", "sub16"], Field(description="十六进制写法：0x=0x27（默认）；sub16=原文写法 27₁₆")]

READ_ONLY = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)


def _json(result: dict) -> str:
    return json.dumps(result, ensure_ascii=False, separators=(",", ":"))


def build_mcp(store: Store, sec: Security) -> MCPServer:
    mcp = MCPServer(name="iso-kb", title="ISO 诊断规范查询", instructions=INSTRUCTIONS, version="1.0")

    def run(tool: str, args: dict, fn) -> str:
        """Compact JSON text: clients hand the text content to the model, so no indented or duplicate structured copy."""
        try:
            return _json(sec.run(tool, args, fn))
        except KbError as e:
            hint = f"（候选：{'; '.join(e.candidates[:15])}）" if e.candidates else ""
            raise ToolError(f"[{e.code}] {e.message}{hint}") from e

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def list_specs() -> str:
        """列出可查询的规范：版本、页数、数据版本、章节/表/图数量、是否有服务表与 NRC 表、中文覆盖与审阅情况。"""
        return run("list_specs", {}, store.list_specs)

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def search(
        q: Annotated[str, Field(min_length=2, max_length=200, description="检索词，中英文均可。也可直接写 0x27、nrc 33、10.4.2、table 23、p 120、服务名")],
        spec: Annotated[str | None, Field(description="限定规范；缺省检索全部")] = None,
        lang: Annotated[Literal["en", "zh", "both"] | None, Field(description="片段语言；缺省时中文查询给中文片段")] = None,
        limit: Annotated[int, Field(ge=1, le=SEARCH_MAX)] = SEARCH_LIMIT,
        hex: Hex = "0x",
    ) -> str:
        """检索规范。返回 jumps（按 SID / NRC / 章节号 / 表图号 / 页码 / 术语 / 服务名（含中文叫法）的精确命中，
        附建议调用的工具）和 hits（全文检索命中的章节、页码、块键、片段、段落链接，以及该节登记的问题编号 knownIssues）。
        片段只用于定位，引用前用 get_clause 取原文。"""
        args = {"q": q, "spec": spec, "lang": lang, "limit": limit, "hex": hex}
        return run("search", args, lambda: store.search(q, spec, lang, limit, hex))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_toc(
        spec: Spec,
        clause: Annotated[str | None, Field(description="只取该章节的子树，如 10 或 10.4；缺省为全书")] = None,
        depth: Annotated[int, Field(ge=1, le=TOC_MAX_DEPTH, description="展开层数")] = 2,
    ) -> str:
        """章节目录（条款号、标题、中文标题、起始页、子章节数）。用来了解结构或找到要读的章节。"""
        return run("get_toc", {"spec": spec, "clause": clause, "depth": depth}, lambda: store.toc(spec, clause, depth))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_clause(
        spec: Spec,
        clause: Annotated[str, Field(description="章节号，如 10.4.1、7.2.3、A.1、front:foreword")],
        lang: Lang = "en",
        offset: Annotated[int, Field(ge=0, description="从第几块开始（上一次结果的 next.offset）")] = 0,
        hex: Hex = "0x",
        max_chars: Annotated[int, Field(ge=MIN_CHARS, le=MAX_CHARS_HARD,
                                        description="本次最多返回多少字符（默认 8000）。查一行 NRC 这类只想要局部内容时调小，省配额")] = MAX_CHARS,
        row_offset: Annotated[int, Field(ge=0,
                                         description="超长表格按行分页时，从第几行继续（上一次结果的 next.rowOffset）")] = 0,
    ) -> str:
        """章节正文原文，按块返回（每块带块键 key 与 PDF 页码），默认每次约 8000 字符；next 不为空时继续读。
        同时返回上级路径、子章节列表、本页出现的交叉引用（xrefs）与阅读器链接。表格保留 HTML（含合并单元格）。
        单个块超过 maxChars 时按 <tr> 行切分，用 next.rowOffset 继续；单行就超预算时整行返回并标 oversized。"""
        args = {"spec": spec, "clause": clause, "lang": lang, "offset": offset, "hex": hex,
                "maxChars": max_chars, "rowOffset": row_offset}
        return run("get_clause", args, lambda: store.clause(spec, clause, lang, offset, hex, max_chars, row_offset))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_service(
        sid: Annotated[str, Field(description="服务标识符，如 27、0x27、0x2E")],
        spec: Spec = "ISO_14229-1-2020",
        hex: Hex = "0x",
    ) -> str:
        """UDS 服务卡片（仅 ISO 14229-1）：服务名、正响应 SID、所在章节与页码、会话支持、子功能、适用 NRC、
        请求/响应报文表（逐行：字节位置、参数名、Cvt、取值、Mnemonic）。报文表为启发式抽取，有疑点按页码核对。"""
        return run("get_service", {"spec": spec, "sid": sid, "hex": hex}, lambda: store.service(spec, sid, hex))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_nrc(
        code: Annotated[str, Field(description="否定响应码，如 33、0x33、0x78")],
        spec: Spec = "ISO_14229-1-2020",
        hex: Hex = "0x",
    ) -> str:
        """否定响应码（仅 ISO 14229-1，Table A.1）：名称、Mnemonic、定义原文、使用该 NRC 的服务；保留区间内的代码返回所在区间。"""
        return run("get_nrc", {"spec": spec, "code": code, "hex": hex}, lambda: store.nrc(spec, code, hex))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_term(
        term: Annotated[str, Field(min_length=2, description="术语或缩略语（英文或中文），如 DoIP entity、DTC、诊断电源模式")],
        spec: Annotated[str | None, Field(description="限定规范；缺省查全部")] = None,
    ) -> str:
        """术语与缩略语定义（第 3、4 章）：先精确匹配术语、别名、中文名，没有时返回部分匹配（最多 10 条）。"""
        return run("get_term", {"spec": spec, "term": term}, lambda: store.term(term, spec))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_table(
        spec: Spec,
        num: Annotated[str, Field(description="表号或图号，如 23、A.1、J.2")],
        kind: Annotated[Literal["table", "figure"], Field(description="table=表，figure=图")] = "table",
        lang: Lang = "en",
        hex: Hex = "0x",
    ) -> str:
        """按表号 / 图号取内容：标题、所在章节、页码，以及表格本体（HTML，含合并单元格）或插图链接与图例。"""
        args = {"spec": spec, "kind": kind, "num": num, "lang": lang, "hex": hex}
        return run("get_table", args, lambda: store.caption(spec, kind, num, lang, hex))

    @mcp.tool(annotations=READ_ONLY, structured_output=False)
    def get_page_text(
        spec: Spec,
        page: Annotated[int, Field(ge=1, description="PDF 页码（结果中的 page 字段）")],
    ) -> str:
        """PDF 文本层逐页原文，用于核对机器转换的表格、粘连词与公式。不含排版，但文字来自 PDF 本身。"""
        return run("get_page_text", {"spec": spec, "page": page}, lambda: store.page_text(spec, page))

    def resource(tool: str, args: dict, fn) -> str:
        try:
            return _json(sec.run(tool, args, fn))
        except KbError as e:
            raise ResourceError(f"[{e.code}] {e.message}") from e

    @mcp.resource("iso://{spec}/clause/{clause}", name="clause", mime_type="application/json",
                  description="章节正文原文（第一页，英文）；续页用 get_clause")
    def clause_resource(spec: str, clause: str) -> str:
        return resource("resource:clause", {"spec": spec, "clause": clause}, lambda: store.clause(spec, clause))

    @mcp.resource("iso://{spec}/page/{page}", name="page", mime_type="application/json",
                  description="PDF 文本层逐页原文")
    def page_resource(spec: str, page: str) -> str:
        return resource("resource:page", {"spec": spec, "page": page}, lambda: store.page_text(spec, int(page)))

    @mcp.prompt(name="answer_with_citations", description="按规范原文回答问题，并注明出处")
    def answer_with_citations(question: str) -> str:
        return (
            f"请只依据 iso-kb 工具查到的 ISO 规范原文回答下面的问题。\n\n问题：{question}\n\n"
            "要求：先用 search 或结构化工具定位，再用 get_clause 读取原文；以英文原文为准，中文译文仅作参考；"
            "每个结论注明规范、条款号与 PDF 页码；表格或报文格式有疑点时用 get_page_text 核对；"
            "查不到的内容明确说明“规范中未找到”，不要凭记忆补充。"
        )

    return mcp

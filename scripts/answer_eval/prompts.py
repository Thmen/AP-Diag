"""Prompt builders for the MCP vs. memory comparison, so both arms get identical wording.

Kept as a module (not inline in a notebook) so the exact prompts can be cited in the report and
re-used when the question set changes.
"""

from __future__ import annotations

MCP_PROMPT = """\
你是汽车诊断规范专家。请回答下面的问题。

**必须使用 iso-kb 规范查询服务**（MCP 服务器名 `project-1-AP-DM-iso-kb`，工具 list_specs / search /
get_clause / get_service / get_nrc / get_term / get_table / get_page_text）。

工作方式：
1. 先用 `search` 定位，或已知 SID / NRC / 条款号时直接用 `get_service` / `get_nrc` / `get_clause`。
2. 引用前必须用 `get_clause` 取完整原文，不要只依据 search 的片段作答。
3. 表格有疑点时用 `get_page_text` 按页核对。

回答要求：
- 以英文原文为准，用简体中文作答，专有名词、需求 ID、API 名保留英文。
- 每个关键结论都要注明**规范 + 条款号 + PDF 页码**。
- 只写规范里确实有的内容。规范里没有的，明确说"规范未规定"或"查不到"，不要补充常识。
- 不要输出 viewerUrl、块键或任何工具返回的原始 JSON。

问题（规范：{spec}）：
{question}
"""

MEMORY_PROMPT = """\
你是汽车诊断规范专家。请回答下面的问题。

**重要：不要使用任何工具。** 不要读文件、不要搜索代码库、不要调用 MCP 服务或任何查询接口。
只凭你已经掌握的知识作答。

回答要求：
- 用简体中文作答，专有名词、需求 ID、API 名保留英文。
- 尽可能给出你记得的**规范 + 条款号 + PDF 页码**。
- 如果你对某个细节没有把握，明确说明"不确定"或"需要核对"，不要编造具体数值、条款号或页码。

问题（规范：{spec}）：
{question}
"""

PROMPTS = {"mcp": MCP_PROMPT, "memory": MEMORY_PROMPT}


def build(arm: str, spec: str, question: str) -> str:
    return PROMPTS[arm].format(spec=spec, question=question)

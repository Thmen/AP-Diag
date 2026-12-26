1. [x] 增加 13400-1 DoIP 规范
2. [x] 增加 MCP 功能（规范查询服务 REST + MCP，三期均完成：段落级链接、ISSUES.md 疑点随结果返回、中文服务名别名；见 [KB_SERVICE_DESIGN.md](KB_SERVICE_DESIGN.md)）
3. [ ] 优化图片显示效果，考虑使用 plantuml 或者转化为 SVG?
4. [x] 13400-2 中文翻译（标题 / 表图标题 / 术语 / 正文全量）
5. [ ] 13400-2 人工审阅（对照 PDF 逐段校核，打 `reviewed=` 标记）
6. [ ] 阅读器“对照”模式下表格与伪代码块的显示细节复核
7. [x] 增加dark模式支持，可切换 light/dark 模式（顶栏图标切换；颜色变量与规则见 README“排版规范 · 颜色与主题”）

## 规范查询服务（MCP / REST）整改

来源：2026-12-17 的 MCP 回答质量对比评测（[ISO_KB_MCP_Answer_Quality_Eval.md](../autosar/dm/analysis/ISO_KB_MCP_Answer_Quality_Eval.md)）。61 题跑完记忆臂、40/61 跑完 MCP 臂，两次撞上当日配额。以下按收益排序，每项都给了实测依据与代码位置。

8. [x] **`get_clause` 增加 `maxChars` 参数，允许按需索取**
    原状：固定 `MAX_CHARS = 8000`，且单个超长块必然突破上限——`A.1#6`（NRC 总表）一块就有 25,318 字符，整节一次返回 26,996 字符（占当时日配额 5.4%），只为了查 NRC `0x78` 一行。
    现状：`clause()` 新增 `max_chars` 参数（500–40000，默认 8000），MCP 工具名 `max_chars`、REST 查询参数 `maxChars`。超预算的单个块仍整块返回（截断表格比长表格更糟），但会标 `oversized: true` 并在 notes 里提示改用 `get_table` 或减小 maxChars。实测 `max_chars=600` 返回 600 字符。
    位置：`scripts/iso_kb/store.py` `clause()`、`scripts/iso_kb/mcp_server.py`、`scripts/iso_kb/api.py`。

9. [ ] **`get_clause` 遇到超长 `<table>` 时提示改用 `get_table`，并按行分页**
    现状：第 8 项已做到"超长表格会提示改用 get_table"，但**还没有按行分页**——`A.1#6` 那块 25k 字符的 NRC 总表仍只能整块拿。
    依据：`A.1` 需 3 页（470 + 388 + 25,203 字符）；DoIP `12.5` 2 页 12,438；`7.4` 2 页 12,755；`9.2` 2 页 11,920。
    位置：`store.py` `_render()` 与 `clause()`；可复用 `caption()` 已有的表格分页能力。

10. [x] **`get_term` 未命中时回退全文检索，给出“该词出现在哪几节”**
    原状：`P2Server`、`S3Server`、`SPRMIB` 全部 `not_found` 且 `candidates=[]`，但它们确实在数据集里。agent 只能改用 `search` 重新试探，多花一次配额。
    现状：术语表（第 3/4 章，14229-1 仅 43 条）查不到时自动回退 `search`，返回 `notInTerms: true` 与 `appearsIn`（章节号 + 标题 + 页码 + 片段 + 阅读器链接）。实测：`P2Server` → `10.2.3.2`/`10.2.5`，`S3Server` → `17.3.1.1.2`，`SPRMIB` → `9.2.2`/`8.7.6`。正文里也没有时才报 `not_found`。
    位置：`scripts/iso_kb/store.py` `term()`。

11. [ ] **修复 `get_service` 的报文表抽取（当前 26 个服务里 21 个为空）**
    现状：数据集 `index.json` 的 `services` 里，26 个服务合计只有 **3 条 request、2 条 response**；`SecurityAccess`、`RoutineControl`、`InputOutputControlByIdentifier` 等的 `requests`/`responses` 均为空数组。`subfunctions` 与 `nrcs` 抽得准。
    根因：`build_iso_viewer_index.py` 的 `messages()`（约 1028 行）用 `re.search(rf"{kind} message definition", title)` 匹配标题，而实际表格标题是 `SecurityAccess request message flow example #2 – step #1`、`ClearDiagnosticInformation request message` 等，正则匹配不上。
    影响：`get_service` 文档承诺“请求/响应报文表（逐行：字节位置、参数名、Cvt、取值、Mnemonic）”但未兑现，agent 问报文结构时只能退回 `get_clause`，又多吃配额。**这也是 `pytest -q scripts` 里 `test_store.py::test_service` 失败的直接原因**（该测试断言 `s["requests"]` 非空）。
    位置：`scripts/build_iso_viewer_index.py` `extract_service_cards()` 内的 `messages()`。

12. [x] **`get_clause` 对“父级存在但子级未定义”给出针对性提示**
    原状：查 `ISO_13400-2-2019` 的 `12.5.1` / `12.5.2` 返回 `not_found` 且 `candidates=[]`（父级 `12.5` 存在但没有子节点，候选池为空）。而 DoIP 规范自身在 Table 17 与 6.2.4 引用了 `12.5.2`、Table 16 引用了 `12.5.1`。
    现状：`_node()` 区分两种情况——父级存在且无子节点时，返回“只有章节 12.5（标题），未定义 '12.5.2'；规范正文可能引用了该子号但未给出小节（原文交叉引用不一致）”，候选里给出 `12.5` 本身。
    位置：`scripts/iso_kb/store.py` `_node()`。

13. [x] **配额与限流默认值调大（评测类用途不再需要单独提额）**
    原状：默认 50 万字符/天、60 次/分，在 61 题规模下不够。2026-12-17 评测当日 `quota_exceeded` 11 次、`rate_limited` 17 次，被迫停在 40/61 题；单次 `get_clause` 最大 26,996 字符。
    现状：默认已调为 **200 万字符/天、240 次/分**（`KB_DAILY_CHARS`、`KB_RATE_PER_MIN`），覆盖 40 题约 50 万字符的实测消耗并留出 4 倍余量。管理面板仍支持按口令单独设 `daily_chars` / `rate_per_min`，批量评测或多人共用时可再放大。
    位置：`scripts/iso_kb/security.py`、`viewer/server/admin.ts`、`viewer/server/stats.ts`、`viewer/src/components/AdminPanel.tsx`；文档同步在 `viewer/KB_SERVICE_DESIGN.md` 第 9 节、`viewer/README.md`、`viewer/ADMIN_PANEL_DESIGN.md`。

14. [ ] **多 agent 并发访问时按 agent 签发独立口令**
    现状：本次评测中多个子代理共用一个读者口令，一个 agent 触发限流/锁定后其余全部失败；有子代理在 MCP 被锁后**擅自修改 `.cursor/mcp.json`** 换成服务器初始管理员口令。
    建议：文档里明确“一个 agent 一个口令”，并在 MCP 客户端配置说明中提示“不要把管理员口令配给自动化任务”。
    位置：`viewer/README.md`“规范查询服务”一节、`viewer/KB_SERVICE_DESIGN.md` 第 10 节（客户端接入）。

15. [x] **`search` 结果附带“该节需要翻几页 / 约多少字符”的元信息**
    原状：agent 无法预判一次 `get_clause` 的成本，容易连续触发配额上限。
    现状：`search()` 的每个 hit 增加 `size: {blocks, chars, pages, hasTable}`。实测：DoIP `12.5` → 33 块 / 13,197 字符 / 2 页 / 含表格；`12.6.4` → 26 块 / 5,581 字符 / 1 页。
    位置：`scripts/iso_kb/store.py` `search()` 的 `hits` 结构。

16. [x] **评测代码与产物独立存放，不污染源码目录**
    原状：评测脚本曾直接散在 `scripts/` 根目录（`grade_answers.py`、`blind_answers.py`、`join_judge.py` 等 7 个），`arm_prompts.py` 还塞进了生产包 `iso_kb/`，产物落在仓库根的 `.tmp_eval/`。
    现状：收敛为自包含包 `scripts/answer_eval/`——脚本、答案集 `data/answers_quality.json`、运行产物 `.work/`（gitignore）都在包内；`scripts/` 根目录与 `iso_kb/` 已无评测代码。统一入口 `cd scripts && uv run --project . [--extra kb] python -m answer_eval <cmd>`，7 个子命令全部验证通过。
    注意：整理过程中误删了 `.work/answers/` 下 101 份原始答案与 `metrics.json`，报告已如实记录；要复核需按报告第 6 节重跑。
    位置：`scripts/answer_eval/`、`.gitignore`、`AGENTS.md` 目录约定。

# ISO 规范查询服务设计（REST + MCP）

状态：**三期均已实现**（代码在 `scripts/iso_kb/`，入口 `scripts/iso_kb_serve.py`；使用说明见 [`README.md`](README.md)“规范查询服务”一节）。对应 `TODO.md`“增加 MCP 功能”。

## 1. 目标与范围

在部署 viewer 的同一台机器上提供只读的规范查询服务，让局域网内的人通过 Agent（Cursor、Claude Code 等 MCP 客户端）或脚本拿到**逐字原文 + 可核对出处**，而不是模型凭记忆作答。

- 覆盖：ISO 14229-1:2020、ISO 13400-2:2019（即 `viewer/public/data/catalog.json` 中的两份数据集）。
- 对外两种接口，共用同一套查询逻辑：
  - **MCP**（主要）：给 Agent 用，客户端自动获得工具列表、参数与说明。
  - **REST**（顺带）：给脚本、评测、调试用；FastAPI 自动生成 OpenAPI 页面（`/kb/docs`）。
- 非目标：不做问答生成（服务端不调用任何大模型、不做摘要）；不提供写操作；不做向量检索（见第 11 节）；不覆盖 AUTOSAR 文档（以后扩展）。

## 2. 部署前提

- **部署范围**：受控局域网，配合内网私有模型使用（已确认，查询结果不出内网）。服务只读，不暴露公网。
- **访问控制**：与 viewer 页面不同，查询服务**每个请求都要口令**。口令在阅读器管理面板签发（`viewer/ADMIN_PANEL_DESIGN.md`），读者及以上角色都能访问；口令可以发给个人或群组共用，审计记录口令编号，追溯到人或群组。（2026-12-16 起取代原来的共用令牌。）

## 3. 总体架构

```
局域网用户 ──HTTP──▶ viewer（vite dev / preview，5180）
                       ├── /            阅读器页面（现状不变）
                       ├── /spec/**     PDF 与插图（现状不变）
                       ├── /api/**      批注 / 访问统计 / 管理面板（写 viewer/data/access.sqlite）
                       └── /kb/**、/mcp ──proxy──▶ iso-kb（FastAPI + uvicorn，127.0.0.1:5181）
                                                     ├── REST  /kb/v1/...、/kb/health、/kb/docs
                                                     ├── MCP   /mcp（Streamable HTTP，无状态，JSON 响应）
                                                     ├── 读取  viewer/public/data/<spec>/**
                                                     ├── 只读  viewer/data/access.sqlite（口令哈希）
                                                     └── 写入  viewer/data/kb.sqlite（审计）
```

- iso-kb **只监听 127.0.0.1**，外部只能经 viewer 端口访问。局域网用户仍只需一个地址，防火墙与 `VIEWER_ALLOWED_HOSTS` 规则不变。
- Vite 的 `server.proxy` / `preview.proxy` 转发 `/kb`、`/mcp`（`xfwd: true`，保留原 `Host`）。Vite 的主机名校验在代理之前执行，非法 `Host` 直接 403。
- iso-kb 只在对端是回环地址时采信 `X-Forwarded-For`，并取**最后一项**（代理追加的真实对端；前面的项可能是客户端伪造的）。
- `pnpm dev` / `pnpm serve` 启动时由 Vite 插件（`viewer/server/kb.ts`）一并拉起 iso-kb；端口上已有 iso-kb 时不重复启动；`KB_SERVICE=0` 关闭。退出时结束整个进程树（Windows 下只结束 `uv.exe` 会留下占着端口的 Python 子进程）。
- 技术栈选 Python：数据集格式定义已在 `scripts/iso_viewer_dataset.py`，可直接复用；FastAPI 与官方 `mcp` SDK（2.x，`MCPServer`）可同进程挂载；查询逻辑用 pytest 测试。遵守仓库“`scripts/` 是唯一 Python 项目根”的约定。

### 目录与启动

```
scripts/
├── iso_kb_serve.py          入口：serve / eval 子命令（token 已停用，口令在管理面板签发）
└── iso_kb/
    ├── store.py             加载数据集、建索引、结构化查询（核心，无 Web 依赖）
    ├── normalize.py         SID / NRC / 十六进制 / 章节号 / 表图号 / 页码归一化
    ├── text.py              正文块标记 → Agent 文本 / 检索用纯文本
    ├── context.py           每个请求的来源 IP、访问地址（中间件写入，工具读取）
    ├── security.py          口令校验（只读 access.sqlite）、锁定、按口令限流与配额、审计；管理面板用的锁定查询
    ├── api.py               FastAPI 路由（REST）
    ├── mcp_server.py        MCP 工具、资源、提示模板、服务说明
    ├── app.py               组装：守卫中间件 + FastAPI + MCP
    ├── issues.py            解析 viewer/i18n/<spec>/ISSUES.md（原文疑点与转换问题登记）
    ├── service_aliases.tsv  UDS 服务中文别名（检索入口，不是译名）
    ├── evaluate.py          标准问答集评测
    ├── tests/               单元测试 + 归一化对照用例
    └── eval/questions.json  标准问答集
```

依赖在 `scripts/pyproject.toml` 的可选分组 `kb`（fastapi、uvicorn、mcp），pytest 在 dev 分组：

```powershell
uv run --project scripts --extra kb scripts/iso_kb_serve.py serve        # 单独启动（通常由 viewer 拉起）
uv run --project scripts --extra kb scripts/iso_kb_serve.py eval -v      # 标准问答集评测
uv run --project scripts --extra kb pytest -q scripts                    # 单元测试
```

## 4. 数据来源与加载

只读 viewer 数据集，不另建语料，保证与阅读器看到的内容一致：

| 数据集内容 | 用途 |
|------|------|
| `index.json` 的 `meta` | 规范名、PDF 路径、页数、`generated`（数据版本） |
| `index.json` 的 `chapters` + `clauses/*.json` | 章节树（`id/num/title/titleZh/page/parent/children`）与正文块（`key/en/zh/state`） |
| `index.json` 的 `captions` | 表号 / 图号 → 所在章节、锚点、页码；只出现在正文里的标题（如 Table A.1）从块标记补齐，与阅读器一致 |
| `index.json` 的 `services` / `nrcs` / `terms` | 服务卡片、NRC 定义、术语与缩略语（仅 14229-1 有服务与 NRC） |
| `pages.json` | PDF 文本层逐页原文，用于核对 MinerU 转换结果 |
| `viewer/i18n/<spec>/ISSUES.md` | 翻译审阅登记的原文疑点与转换问题，随相关结果返回（第 8 节） |

- 用 `Dataset.read()` 加载；校验 `format == 1`，不符则拒绝启动并提示重建数据集。空正文块跳过。
- 正文块的页码由块之前最近的 `{"page": N}` 标记推出；没有标记时用所属章节的 `page`。
- 启动时全量载入内存（约 2 秒）。之后每分钟最多检查一次 `catalog.json`、`index.json`、`ISSUES.md`、`service_aliases.tsv` 的修改时间，变了就重新加载并重建索引，无需重启；重载失败保留旧数据。

## 5. 检索设计

查询分两类，**结构化查询优先**，全文检索兜底。

**结构化查询**（确定性、可复现）：章节号、SID、NRC、表号 / 图号、术语、PDF 页码，直接查字典。归一化规则以 `viewer/src/search.ts` 为基准，在 `normalize.py` 中实现同一套（`tests/test_normalize.py` 固定了对照用例）：

- `0x27`、`$27`、`27h`、`27₁₆` → `0x27`；`sid 27` / `nrc 33` 限定类别；落在 NRC 区间（如 `0x3B–0x4F`）内的代码按区间匹配。
- `10.4.2`、`§10.4`、`章节 10.4`、`A.1` → 章节；`table 23`、`表 23`、`fig 5` → 表图；`p 120`、`第 120 页` → 页码。
- 服务名 / NRC 名 / mnemonic / 术语子串匹配（≥3 个字符）；查询里**包含**完整服务名也算（`ReadDataByIdentifier request message` → 11.2）。
- 中文：NRC 中文名子串（`响应挂起` → NRC 0x78）；UDS 服务中文别名（`service_aliases.tsv`，如 `例程控制` → RoutineControl）。译文按约定保留英文服务名，中文正文里没有这些叫法，所以别名只作检索入口：给出服务跳转，并把别名换成英文服务名再做一次全文检索，这部分结果排在前面（结果里给出 `rewrittenQuery`）。别名要具体，`数据传输` 这类泛称（第 11 章标题里就有）不收。

**全文检索**：内存 SQLite FTS5，**以正文块为行**（另有每节一行只含标题），字段为本节标题、上级标题路径、英文正文、中文正文：

- 英文：`unicode61` 分词；建索引和查询时都把 `XX₁₆` 改写成 `0xXX`；camelCase 额外拆词入库（`security access` 也能找到 `SecurityAccess`）。
- 与阅读器的一处差别：生成纯文本时保留词内下划线（`P2Server_max`、`A_PCI`），阅读器会把它当 Markdown 强调去掉。
- 中文：与 `search.ts` 相同，把汉字串拆成重叠二字组后再入库（FTS5 的 `trigram` 分词器查不了“安保”这类两字词）。
- 查询：各词 AND；长度 ≥3 的英文词做前缀匹配；AND 无结果时退为 OR，并在结果里标 `matchedAllTerms: false`。
- 排序：`bm25()`，权重 本节标题 4 / 上级路径 0.6 / 正文 1；结果按章节合并，每节取得分最高的块作片段，列出命中块的键（最多 5 个）。
- 排序调整只保留评测上有收益的：第三期试过“报文流示例章节降权”和“块内表图标题单独加权”，在问答集上 hit@1 / hit@5 均无变化，已撤回。
- 启动时自检 FTS5 可用；不可用则拒绝启动（不静默降级）。

## 6. 接口清单

REST 与 MCP 一一对应，参数相同。`spec` 取数据集 id（`ISO_14229-1-2020` / `ISO_13400-2-2019`），也接受 `14229`、`13400`、`ISO 13400-2`、`uds`、`doip`。

| MCP 工具 | REST | 说明 | 主要限制 |
|------|------|------|------|
| `list_specs` | `GET /kb/v1/specs` | 规范列表、版本、页数、数据版本、翻译与审阅覆盖率 | — |
| `get_toc` | `GET /kb/v1/{spec}/toc?clause=&depth=` | 章节目录，可只取某子树 | `depth` ≤ 4，最多 800 条 |
| `get_clause` | `GET /kb/v1/{spec}/clauses/{id}?lang=&offset=&hex=&maxChars=` | 章节正文原文（按块），附上级路径、子章节、本页交叉引用 | 每页默认 8000 字符（`maxChars` 可调 500–40000），至少一整块；`next.offset` 翻页；单块超预算仍整块返回并标 `oversized` |
| `search` | `GET /kb/v1/search?q=&spec=&lang=&limit=&hex=` | 先给结构化命中（`jumps`，附建议调用的工具），再给全文命中片段（`hits`，每条带 `size` 成本提示） | `limit` 默认 8、最大 20；片段 ≤ 240 字符 |
| `get_service` | `GET /kb/v1/{spec}/services/{sid}` | 服务卡片：子功能、NRC、会话支持、请求 / 响应报文表（附表所在页） | 仅 14229-1；MCP 默认 `spec` 为 14229-1 |
| `get_nrc` | `GET /kb/v1/{spec}/nrcs/{code}` | NRC 名称、mnemonic、定义、使用该 NRC 的服务、出处表 | 同上 |
| `get_term` | `GET /kb/v1/{spec}/terms/{term}` | 术语 / 缩略语定义（第 3、4 章），先精确后部分匹配；不在术语表时回退全文检索，返回 `notInTerms` + `appearsIn` | MCP 可不填 `spec`（查全部） |
| `get_table` | `GET /kb/v1/{spec}/captions/{kind}/{num}` | 表 / 图标题、所在章节、页码；表格本体，或插图链接 + 图例 | 单块超过 4 万字符截断 |
| `get_page_text` | `GET /kb/v1/{spec}/pages/{n}` | PDF 文本层逐页原文，用来核对表格与粘连文字 | 单次 1 页 |

另有 `GET /kb/health`（不要令牌）：返回服务状态与各数据集 `generated`，不含任何正文；viewer 插件用它判断服务是否已在运行。

**刻意不提供**：整章递归导出、整本导出、批量按页导出。Agent 需要更多内容时逐次翻页，受配额约束（第 9 节）。

### MCP 附加能力

- **资源**：`iso://{spec}/clause/{id}`（第一页）、`iso://{spec}/page/{n}`。
- **提示模板** `answer_with_citations(question)`：要求回答引用“规范 + 条款号 + 页码”，英文原文为准，中文仅辅助，查不到就说查不到。
- **服务说明**（server instructions）：工具选用顺序（先 `search` 或结构化工具定位，再 `get_clause` 取全文，对表格疑点用 `get_page_text` 核对），以及“中文译文未经人工审阅”。
- 工具全部标注 `readOnlyHint`。结果以**紧凑 JSON 文本**返回，不另附 `structuredContent`：客户端交给模型的是文本那份，缩进或重复一份只会多耗 token。

## 7. 返回格式

所有返回正文的接口都带统一的出处字段：

```json
{
  "spec": "ISO_14229-1-2020",
  "specTitle": "ISO 14229-1:2020",
  "dataVersion": "2026-12-03T02:26:08+00:00",
  "clause": { "id": "10.4.1", "num": "10.4.1", "title": "Service description", "titleZh": "服务描述", "page": 59, "kind": "clause" },
  "path": [{ "clause": "10", "title": "…" }, { "clause": "10.4", "title": "SecurityAccess (27₁₆) service" }],
  "blocks": [
    {
      "key": "10.4.1#1",
      "page": 59,
      "viewerUrl": "http://<host>:5180/#/s/ISO_14229-1-2020/n/10.4.1?a=blk-1",
      "en": "The purpose of this service is to provide a means to access data and/or diagnostic services, …",
      "zh": "本服务的目的是提供一种手段，…",
      "zhState": "t"
    }
  ],
  "xrefs": [{ "ref": "table:22", "label": "Table 22 — …", "clause": "10.1", "page": 48 }],
  "viewerUrl": "http://<host>:5180/#/s/ISO_14229-1-2020/n/10.4.1",
  "notes": ["权威内容为英文原文（en）；中文（zh）是辅助译文，尚未人工审阅。", "…"],
  "next": { "offset": 12 },
  "knownIssues": [
    { "id": 4, "location": "10.6.2", "type": "原文", "problem": "proofOfOwnership 写“transmit … to the client”，…",
      "handling": "照原文翻译", "status": "不处理", "source": "viewer/i18n/ISO_14229-1-2020/ISSUES.md" }
  ]
}
```

（`knownIssues` 只在有登记时出现，上例取自 10.6.2。）

- `en` 为数据集原文，服务端不改写、不摘要。只做标记清理：交叉引用 `<a class="xref">` 留文字，表图标题写成 `**Table N — …**`，表格保留 HTML（合并单元格不丢）但去掉 `rowspan=1 colspan=1`，插图写成 `[image: <URL>]`。
- 十六进制默认显示为 `0xXX`（`hex=0x`）；`hex=sub16` 保留原文 `XX₁₆`。SID / NRC 等标识字段总是 `0x` 写法。
- `lang` 取 `en`（默认）/ `zh` / `both`。`zh` 模式下没有可用译文的块回退为英文，`zhState` 标 `missing`；只有表图标题的块用中文标题，`zhState` 标 `caption`。`search` 的 `lang` 只决定片段语言，缺省时中文查询给中文片段。
- `viewerUrl` 与插图 URL 用 `KB_PUBLIC_URL`（若设置），否则由请求的 `X-Forwarded-Host` / `Host` 推出。正文块与检索命中的 `viewerUrl` 定位到段落：锚点 `blk-<块序号>`（块键 `10.4.1#3` 的 `3`），阅读器把该段滚到阅读区中部并闪一下；章节级结果仍是章节链接，表图结果带 `tbl-` / `fig-` 锚点。
- 错误统一为 `{"error": {"code": "...", "message": "...", "candidates": [...]}}`；找不到时给出候选（如章节号不存在时列出同级章节）。MCP 中错误以 `isError` 结果返回，文本形如 `[not_found] …（候选：…）`。

## 8. 准确性措施

1. **只返回原文，不生成**：服务端不调用模型、不做摘要；准确性由“原文 + 出处”保证，回答由使用者的 Agent 组织。
2. **每条结果都可核对**：规范、条款号、块键、PDF 页码、阅读器链接。重建数据集后块键可能漂移，所以引用以“条款号 + 页码”为主，块键只作辅助。
3. **对机器转换噪声显式提醒**：服务卡片里的报文表是启发式抽取，含 MinerU 噪声（例如 SecurityAccess 的 Table 40 中出现 `SecurityAcces Request SID`、`0 716t0 ~ 7D₁₆`；NRC 定义里有 `theserver`、`client.The` 这类粘连）。`get_service` / `get_nrc` / `get_table` 的结果总是附带来源页码与 `get_page_text` 核对提示。
4. **中文标注状态**：两份规范的中文覆盖率 100%，但人工审阅尚未开始；返回中始终带 `zhState` 与审阅说明。
5. **登记的问题随结果返回**：`viewer/i18n/<spec>/ISSUES.md`（14229-1 共 48 条、13400-2 共 10 条）按“位置”列解析出表号 / 图号与条款号，归到所在章节：
   - `get_clause`：该节的登记；`get_table`：点名该表 / 图的登记，以及该节没点名任何表的登记；`get_service`：服务章节子树内的全部登记；`get_nrc`：NRC 总表的登记；`search`：每个命中带 `knownIssues` 编号。
   - 位置写 `10.4 表 40` 时只归到表 40 所在章节，不归到整个 10.4；位置里的三级以上条款号（`10.9.5.4`）总是算。
   - 类型“原文”是 ISO 原文自身的笔误或矛盾（如 10.6.2 proofOfOwnership 的传输方向），“转换”是机器转换失真。Agent 引用相关内容时应一并说明。

## 9. 安全与审计

| 项 | 实现 |
|------|------|
| 口令 | 阅读器管理面板签发，存在 `viewer/data/access.sqlite`（只存 sha256；`VIEWER_ACCESS_DB` 可改）。本服务只读打开，读者 / 批注者 / 管理员口令都接受，已吊销或已过期的拒绝。校验结果缓存 30 秒，所以吊销最多 30 秒后在这里生效。口令库不存在或版本不符时所有请求 401，启动日志说明原因 |
| 传递方式 | `Authorization: Bearer <口令>`，REST（`/kb/v1/**`）、MCP（`/mcp`）与管理接口（`/kb/admin/**`，要管理员口令）在同一个守卫中间件校验；按哈希查找 |
| 防暴力猜测 | 同批注服务：同一 IP 10 分钟内口令错误 8 次，锁定 10 分钟（429，带 `Retry-After`）；管理面板可查看并解锁（`GET /kb/admin/locks`、`DELETE /kb/admin/locks/<ip>`） |
| 限流 | **按口令**计：口令自己的“每分钟请求数”，未设时每分钟 240 次（`KB_RATE_PER_MIN`） |
| 配额 | **按口令**、北京时间自然日：口令自己的“每日字符配额”，未设时返回内容合计 200 万字符（`KB_DAILY_CHARS`）；群组共用口令由组内共享；超出返回 429 `quota_exceeded`，次日恢复；防止整本批量导出 |
| 审计 | `viewer/data/kb.sqlite`（`KB_DB` 可改）表 `requests`：时间、来源 IP、口令（`token_id`，被拒在口令校验前的为空）、接口（rest / mcp）、工具名、参数（截至 500 字符）、状态、返回字符数、耗时、User-Agent；被拒的请求也记。保留 180 天。不记录返回正文 |
| 使用统计 | viewer 的访问统计（页脚与弹窗）只读这张表，按接口分开显示调用次数；明细（各口令用量与配额、来源 IP、工具、参数）要管理员口令，见 README“访问统计” |
| 主机名校验 | 由 Vite 的 `allowedHosts` 负责（代理之前执行）；MCP SDK 自带的 Host / Origin 校验关闭，否则经代理带来的局域网 `Host` 会被拒 |
| 请求体 | MCP 请求体上限 64 KB |
| 数据位置 | `viewer/data/` 已 gitignore（`VIEWER_DATA_DIR` 可改）；口令库、审计库禁止提交，禁止写进分析文档 |

局域网内是明文 HTTP，口令在网络上可被嗅探。这与批注服务的取舍相同，只适用于受控局域网。

## 10. 客户端接入（示例）

> **每个 agent 一个口令。** 限流与配额按口令计：共用口令时一个 agent 打满额度或触发锁定，其余全部失败。给每个长期使用的客户端、每个自动化任务各签发一个读者口令，不要把管理员口令配给自动化任务。

Cursor（`.cursor/mcp.json` 或用户级 `mcp.json`）：

```json
{
  "mcpServers": {
    "iso-kb": {
      "url": "http://<viewer 主机>:<端口>/mcp",
      "headers": { "Authorization": "Bearer <口令>" }
    }
  }
}
```

Claude Code：

```powershell
claude mcp add --transport http iso-kb http://<viewer 主机>:<端口>/mcp --header "Authorization: Bearer <口令>"
```

REST 调试：

```powershell
curl.exe -H "Authorization: Bearer <口令>" "http://<viewer 主机>:<端口>/kb/v1/ISO_14229-1-2020/services/27"
```

端口：本地开发 5180，服务器部署默认 28888。管理面板签发口令后按客户端页签直接给出 MCP 配置片段：OpenCode（`opencode.json` 的 `mcp.servers`，`type: "remote"` + `oauth: false`）、Cursor（`.cursor/mcp.json` 的 `mcpServers`）、Grok Build（`~/.grok/config.toml` 的 `[mcp_servers.*]`）、Claude（`.mcp.json`，需 `type: "http"`）、Codex（`~/.codex/config.toml`，头字段是 `http_headers`）。

```powershell
```

局域网地址若走公司代理，需按 AGENTS.md 的做法把主机 IP 加进 `NO_PROXY`。

## 11. 测试与评测

- **单元测试**（`scripts/iso_kb/tests/`，83 项）：归一化对照用例、数据加载与块页码、各查询的结果与错误、分页、标记清理、十六进制写法、段落链接、服务名 / 中文别名 / 中文 NRC 名跳转、ISSUES.md 位置解析与随结果返回；HTTP 层的口令（读 access.sqlite；吊销、过期、口令库缺失）、各角色可访问、管理接口只认管理员、锁定与解锁、按口令限流与配额、审计口令编号、代理 IP 取值、MCP 握手 / 工具 / 资源 / 提示模板。另有一项回归测试要求标准问答集 hit@5 ≥ 90%。
- **标准问答集** `eval/questions.json`：61 题（UDS 41、DoIP 18、不限规范 2），含中文查询（6 题用服务中文别名或 NRC 中文名）与结构化查询。期望条款取自 PDF 书签和表标题，不取检索结果。
- **指标**：`search` 的 hit@1 / hit@5（排名依次是结构化命中、全文命中；落在期望条款子树内算命中）。

| 日期 | 改动 | 题数 | hit@1 | hit@5 | 说明 |
|------|------|------|------|------|------|
| 2026-12-03 | 第一、二期基线 | 56 | 50（89%） | 55（98%） | 未命中：`例程控制`（中文里没有这个服务名） |
| 2026-12-03 | 第三期：查询含服务名即跳转、中文别名、中文 NRC 名 | 56 | 52（93%） | 56（100%） | 同一题集对比 |
| 2026-12-03 | 第三期：题集加 5 道中文别名 / NRC 题 | 61 | 57（93%） | 61（100%） | 排第 2–5 的 4 题见下 |
| 2026-12-16 | 口令改造（管理面板）后复测 | 61 | 57（93%） | 61（100%） | 检索未改，结果不变 |

排名不在第一的题：`suppressPosRspMsgIndicationBit`（#5，报文流示例里反复出现，压过 9.2.2 的定义）；`blockSequenceCounter`（#2，第一名是 NRC `wrongBlockSequenceCounter` 的跳转，本身合理）；`种子 密钥`（#2，17.3.1.2 也讲 seed/key）；`payload type overview`（#2，9.4 排在 9.2 前）。

- **是否引入向量检索**以评测结果为准：目前结构化查询 + BM25 已够用；若以后失败题主要是“换说法”类问题，再考虑在内网部署嵌入模型。

## 12. 分期计划

| 阶段 | 内容 | 状态 |
|------|------|------|
| 一 | `store.py` + `normalize.py` + REST；单元测试；标准问答集初版 | 已完成：测试全过，基线见上表 |
| 二 | MCP 接口；令牌、限流、配额、审计；Vite 代理与随 viewer 启动；README 接入说明 | 已完成：经 Vite 代理用 MCP SDK 客户端验证了握手、工具调用、错误与审计；预览模式代理与主机名校验已验证 |
| 三 | 阅读器段落级链接；ISSUES.md 疑点随结果返回；中文服务名别名；根据评测调整排序 | 已完成：段落链接已在浏览器验证（滚到阅读区中部）；排序调整见第 5、11 节 |
| 四 | 口令改由管理面板签发（个人 / 群组共用、角色、过期、按口令配额），审计记口令；管理面板查看与解锁锁定 IP | 已完成：单元测试覆盖；本地与 linux-dev 经阅读器代理实测 |

后续可扩展：AUTOSAR AP SWS Diagnostics R19–R25（按 `[SWS_DM_xxxxx]` 查需求、跨版本对比）。需先把这些文档构建成 viewer 数据集格式。

## 13. 待确认事项

1. ~~配额默认值是否合适~~（已确认，2026-12-26）：默认调为每个口令每天 **200 万字符**、每分钟 **240 次**（`KB_DAILY_CHARS`、`KB_RATE_PER_MIN`）。原 50 万 / 60 次在 61 题规模的深度查询下不够用——2026-12-17 评测实测 40 题即耗尽配额（`quota_exceeded` 11 次、`rate_limited` 17 次），单次 `get_clause` 最大返回 26,996 字符。群组共用口令签发时仍可单独调大。

（口令：2026-12-16 起由管理面板签发，取代统一令牌。）

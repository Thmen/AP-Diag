# viewer

本地规范阅读器。当前加载两份授权副本，顶栏下拉切换：

- **ISO 14229-1:2020** — UDS 应用层（含中文译文、服务卡片、服务×NRC 矩阵）
- **ISO 13400-2:2019** — DoIP 传输协议与网络层（仓库里的 DoIP 规范是第 2 部分，不是 13400-1）

独立的 Node / pnpm 工程，和 `canvas-preview/`、`scripts/` 互不依赖。地址里带文档：`#/s/ISO_13400-2-2019/n/6.2`；没有 `/s/` 的旧链接仍打开 14229。

> ISO 原文为授权副本：只在本机或受控局域网内运行（`pnpm dev` / `pnpm serve`），**不要暴露到公网**。页面本身（正文、PDF）不设访问控制，能连上端口的人都能读；批注、统计明细、规范查询服务（`/kb`、`/mcp`）和管理面板需要口令。

## 启动

```powershell
cd viewer
npx --yes pnpm@10 install   # 本机未全局安装 pnpm 时
npx --yes pnpm@10 dev       # http://localhost:5180
```

局域网共享（多人批注）见下文“批注”一节。

部署到内网服务器时不必拷整个仓库：`uv run --project scripts scripts/sync_viewer_deploy.py` 把运行所需文件（前端、数据集、PDF、被引用的插图、查询服务）组装到 gitignore 的独立 Git 仓库 `deploy/viewer-site/`（约 46 MB），推到企业 Gitee 仓库 `platform-software-yu/iso-viewer` 后由服务器 `git pull` + `update.sh` 增量更新。服务器侧步骤见 `deploy/README.md`（模板在本目录 `deploy/`）。

插图来自各规范 Markdown 目录下的 `images/`（该目录由 `images.tar.xz` 解出，与正文是同一 stem 目录），clone 后先解压：

```powershell
uv run --project scripts scripts/unpack_markdown_images.py --stem ISO_14229-1-2020
uv run --project scripts scripts/unpack_markdown_images.py --stem ISO_13400-2-2019
```

正文来源是 `autosar/dm/markdown/<stem>/<stem>.revised.md`：`<stem>.raw.md` 是 MinerU 原样输出（不改），`.revised.md` 由 `repair_iso_markdown.py` 与 `normalize_iso_markdown.py` 从 raw 派生。PDF 或 Markdown 变化后重跑这两个脚本再重建数据集，见仓库根 `AGENTS.md`。

## 数据

阅读器按 `public/data/catalog.json` 加载数据集，每份规范一个目录（`public/data/<stem>/`）。数据集由脚本生成、进 Git，不要手改；缩进排版，可直接打开阅读或看 diff。英文和中文放在同一条记录里：章节有 `title` / `titleZh`，正文块有 `en` / `zh`，NRC 有 `name` / `nameZh`。两份规范都已带上中文；没有服务 / NRC 的规范（如 13400-2）不显示“服务”“NRC”标签；“速查”标签只列当前规范可用的汇总页，一个都没有时不显示。

| 文件（`public/data/ISO_14229-1-2020/`） | 内容 |
|------|------|
| `index.json` | 元数据与统计（英文、`zh.stats`）、章节文件清单、表/图标题、服务表、NRC 表、术语 |
| `clauses/<章>.json` | 每个顶层章节 / 附录一份（`10.json`、`A.json`、`front-foreword.json`…）：章节树字段与正文块 |
| `pages.json` | 逐页 PDF 文本，每页按行存放，供正文 ↔ PDF 定位 |
| `/spec/**` | 开发服务器把 `autosar/dm/**` 映射到这里（支持 HTTP Range），PDF 与插图不复制 |

正文块按原文顺序排在 `blocks` 里，位置就是块序号 k，即译文条目键 `<章节>#k` 中的 k。页码标记写成 `{"page": N}`；内容块形如：

```json
{
  "key": "10.4.1#1",
  "en": "The purpose of this service is …",
  "zh": "本服务的目的是 …",
  "state": "t",
  "hash": "ee2231c2",
  "file": "10.4.md"
}
```

`state` 取值：`t` 已译、`s` 沿用原文、`u` 未译、`x` 过期（原文已变）。含换行的文本存为按行拆开的数组。只在正文里出现、书签里没有的表图标题，中文写在所在块的 `captionsZh`。格式定义见 `scripts/iso_viewer_dataset.py`。

跨页表额外带两个字段（都按块序号索引，不进正文块，因此不动译文键）：

- `tablePages` — `[[行序号, 行文本指纹, 起始页], …]`：表内每处换页的行位置。阅读器据此给行打 `data-page`，页码徽标、页脚与 PDF 跟随因此能走到表的任意一页。
- `contNotes` — `[[页号, "Table N (continued)"], …]`：PDF 自带的续表标记（MinerU 会丢掉）。阅读器把标成整行注记插入续页首行之前，并按当前语言显示「表 N — …（续）」。

重新生成（PDF 或 Markdown 变化后）。会先写英文字段，再自动合入中文译文：

```powershell
uv run --project scripts scripts/build_iso_viewer_index.py                 # ISO 14229-1，并合入中文
uv run --project scripts scripts/build_iso_viewer_index.py ISO_13400-2-2019 # DoIP，并合入中文
```

两份规范都会合并各自的 `viewer/i18n/<规范 id>/`；目录不存在时才跳过合并。

预处理要点：

- **目录以 PDF 书签为准**（MinerU 丢了大量标题）；按章节编号重建层级、去重跨页书签，并用逐页文本校正书签页码（部分书签指向上一页底部）。
- Markdown 按标题文本对齐到书签条目，切成章节正文。
- 清洗：`1016` / `$1 0 _ { 1 6 }$` 等统一为 `10₁₆`，界面可切换显示 `0x10`；非章节的 `##` 降级为粗体；`Table N` / `Figure N` / `Annex X` / “see 8.7” 生成可点击交叉引用。
- 拆词：用 PDF 文本层的行边界还原 MinerU 丢掉的换行空格（`theclient` → `the client`；`positiveResponseThis` → 换行）。
- 段落页码：逐块在 PDF 页文本中定位，插入 `<div class="pg" data-page="N">` 标记，供正文 ↔ PDF 双向定位。
- 跨页表：一张表在 PDF 上跨若干页，MinerU 往往仍输出**一个** `<table>`（表 A.1 是 p402–411 的单表）。块级只有一个页码标记，因此再按行定位一次，写进 `tablePages`（行序号 + 行文本指纹 + 起始页）；PDF 自带的 `Table N (continued)` 行另存 `contNotes`（不写进正文，译文键不动）。
- 抽取：服务（SID、章节、所属功能单元、服务 NRC 表、子功能、请求/正响应报文表、Table 23 会话支持）、Table A.1 NRC 定义、第 3 章术语与第 4 章缩略语。

### 表格的渲染规则

数据集里是机器转换的原始表格，阅读器渲染前由 `src/hast.ts` 的 `rehypeTables` 做一次**纯显示层**规范化（不改数据集文本，所以不影响译文键与指纹）：

- 同一块里 MinerU 在换页处拆开的两个 `<table>`（表头带 `Message direction` 且值相同）合并成一张，第二段重复的表头行丢掉。
- PDF 在每页重印的列头若被留在表中间，按首行表头比对删掉重复行。
- `Message direction` / `Message type` 是报文表的题头带，不当列头：真正的列头行移进 `<thead>`（灰底、加粗、`position: sticky`），滚长表时列义始终可见；缺 `<thead>` 的表仍按首行加粗。
- 只剩一个格子的续行（如 A.1 中 `26₁₆` 说明的后半段）并回上一行对应列的单元格，并把 `colspan` 补齐到表宽，消除列错位。
- 跨页表在换页行打 `data-page`，并在该行前插入整行注记「Table N (continued)」/「表 N — …（续）」。
- 表宽超出栏宽时加 `.scrollable`（右侧内阴影提示可横向滚动），不再静默截断。


## 中文译文

顶栏可切换 **EN / 中文 / 对照**（没有译文的页面，如速查页，该切换置灰）。中文模式下未译段落保留英文并标“未译”；对照模式下每段英文后紧跟中文。PDF 定位、回跳始终按英文原文块匹配，与语言无关。

译文的人工维护源是**每份规范各一个翻译记忆库** `viewer/i18n/<规范 id>/`（`ISO_14229-1-2020`、`ISO_13400-2-2019`）；`build` 把它写进 `viewer/public/data/<规范 id>/` 的中文字段。分目录是因为块键（如 `10.2#3`）在两份规范里会重复，含义完全不同。

| 文件（`viewer/i18n/<规范 id>/`） | 内容 |
|------|------|
| `titles.tsv` / `captions.tsv` | 章节 / 表图标题句式模板（`英文 => 中文`；`<SVC>`、`(XX)`、`#N` 占位符按原文回填） |
| `terms.tsv` / `nrcs.tsv` | 第 3 章术语、第 4 章缩略语；NRC 中文名（NRC 名本身保留英文） |
| `blocks/*.md` | 正文块译文：`@@ <章节>#<块序号> <原文指纹>` 后接中文 Markdown；只写 `=` 表示沿用原文（如伪代码） |
| `_src/`（gitignore） | `export` 导出的待译原文，仅供翻译时参考 |

翻译约定：服务名、SubFunction 名、参数名、Mnemonic、NRC 名保留英文；十六进制写作 `XX₁₆`；server/client 译“服务器/客户端”，positive/negative response 译“肯定/否定响应”，security 译“安保”、safety 译“安全”；“表 N”“图 N”“附录 X”“见 8.7”会自动生成交叉引用。

下列命令都接受 `--spec <规范 id>`（默认 `ISO_14229-1-2020`），用来指定数据集与对应的翻译记忆库：

```powershell
uv run --project scripts scripts/build_iso_viewer_i18n.py export 10.4      # 导出某章原文到 _src/10.4.md
uv run --project scripts scripts/build_iso_viewer_i18n.py --spec ISO_13400-2-2019 export 9 12
# 在 blocks/ 下新建或编辑译文（指纹可先不写）
uv run --project scripts scripts/build_iso_viewer_i18n.py stamp            # 给新条目补原文指纹（仅单人操作；并行翻译时禁用）
uv run --project scripts scripts/build_iso_viewer_i18n.py keys             # 索引新增标题句式时追加待译键
uv run --project scripts scripts/build_iso_viewer_i18n.py build            # 写入数据集中文字段，并报告覆盖率与过期条目
```

只改了译文时跑 `build` 即可（记得带 `--spec`）；`build_iso_viewer_index.py` 会自动顺带执行它。原文块变化的译文会报为 stale（过期），不会显示。

翻译约定、审阅标记（`reviewed=姓名@日期`）与修订流程见 [`i18n/ISO_14229-1-2020/TRANSLATION_GUIDE.md`](i18n/ISO_14229-1-2020/TRANSLATION_GUIDE.md)；DoIP 另有一份补充术语约定的 [`i18n/ISO_13400-2-2019/TRANSLATION_GUIDE.md`](i18n/ISO_13400-2-2019/TRANSLATION_GUIDE.md)。原文疑点与转换问题分别登记在各自目录的 `ISSUES.md`。阅读器中点段落左侧 `#` 可查看该块的条目键、所在文件和审阅状态。

当前覆盖：

| 规范 | 章节标题 | 表图标题 | 正文块 | 人工审阅 |
|------|------|------|------|------|
| ISO 14229-1:2020 | 684/684 | 627/627 | 2883/2883 | 未开始 |
| ISO 13400-2:2019 | 81/81 | 77/77 | 657/657 | 未开始 |

## 口令与管理面板

批注、统计明细、规范查询服务和管理面板都用**口令**（`ivw_` 开头）鉴权，口令在**管理面板**里签发。设计见 [`ADMIN_PANEL_DESIGN.md`](ADMIN_PANEL_DESIGN.md)。

- **角色**固定三种：读者（查询服务、只读查看批注）、批注者（另可写和处理批注）、管理员（全部，含统计明细与管理面板）。不带口令照常阅读正文和 PDF。
- **归属**：口令属于一个群组；填了持有人是个人口令（批注署名为持有人），不填是全组共用口令（批注时填昵称，署名“昵称（群组）”）。
- **签发**后明文只显示一次，库里只存 sha256；可设过期时间、查询服务每日字符配额与每分钟请求数；可轮换（旧口令立即失效）、吊销。
- **首个管理员**：首次启动时自动生成，写在 `viewer/data/admin-token.txt`（启动日志提示位置）；登录面板后在概览页删除该文件。所有管理员口令都丢了：服务器上 `./start.sh admin-token`，或在仓库里 `node --experimental-strip-types viewer/server/access.ts admin-token viewer/data`。
- **旧共享令牌**（`annotation-token.txt`、`kb-token.txt`、`ANNOTATION_TOKEN`、`KB_TOKEN`）已停用：启动时把两个文件改名为 `*.retired`，需要重新签发口令。

**管理面板**：页脚“管理”或地址 `#/admin`，用管理员口令登录。页面：

| 页 | 内容 |
|------|------|
| 概览 | 版本、运行时长、查询服务、有效口令（按角色）、群组、批注、最近备份、公告；待处理事项（初始口令文件未删、即将过期的口令、备份或升级失败） |
| 口令 | 按群组列出；签发（个人 / 共用、角色、过期、配额）、编辑、轮换、吊销；签发后给出 MCP 客户端配置片段 |
| 群组 | 新建、改名、备注、删除（只有没有有效口令的群组能删）；近 30 天查询用量 |
| 公告 | 页面顶部横幅：内容、级别、开始 / 结束时间；读者可关闭，内容变了会再显示 |
| 备份 | 立即备份；每天定时备份（北京时间几点、保留天数、升级前备份另保留份数）；下载 `.tar.gz`；选库恢复（恢复前自动再备份一次） |
| 运维与日志 | 版本、托管方式、进程、内存、查询服务、工具版本、磁盘、数据文件；重启查询服务 / 阅读器；口令错误与锁定的 IP（可解锁）；日志（start.sh 日志、升级日志、systemd 日志，可过滤） |
| 版本 | 部署仓里列出 Gitee 上的版本标签，升级到最新或回退到某个版本（先自动备份，可同时发布升级公告，完成后自动撤下） |
| 操作记录 | 口令、群组、公告、备份、重启、升级等管理操作，保留 180 天 |

版本升级只在部署仓里、且阅读器由 `start.sh` 或 systemd 托管时可用；开发仓库里该页只显示原因。重启阅读器同理。

**口令库**：`viewer/data/access.sqlite`（群组、口令哈希、公告、备份计划、管理操作记录）。只有阅读器写；查询服务只读打开它校验口令。备份在 `viewer/data/backups/`。`VIEWER_DATA_DIR` 可整体改运行时数据目录（阅读器和查询服务都认）。

## 批注

校对时可以直接在段落上写批注，多人共用同一个数据库。部署范围是**受控局域网**，不面向公网。

**使用**：侧栏“批注”标签里输入口令连接。个人口令直接以持有人署名；群组共用口令还要填昵称，署名为“昵称（群组）”，需要换人时点“修改”。读者口令只能查看批注。悬停段落、点左侧 `✎`，面板里能看到这一段的所有批注、标记“已处理 / 重新打开”、删除，并提交新批注（Ctrl+Enter）。口令和昵称只保存在本浏览器的 localStorage（批注、统计页、管理面板共用这一个口令）；口令失效（被轮换、吊销或过期）会自动要求重新输入。批注内容按纯文本显示，不会执行其中的 HTML。

**局域网共享**：在放服务的机器上运行（会先构建再监听 `0.0.0.0:5180`），别人用 `http://<这台机器的 IP>:5180` 访问。端口可用环境变量 `VIEWER_PORT` 改（服务器部署默认 28888，见 `deploy/README.md`）。Windows 防火墙需放行该端口。用主机名访问时，把它加进 `VIEWER_ALLOWED_HOSTS`（逗号分隔；IP 访问不需要）。

```powershell
cd viewer
$env:VIEWER_ALLOWED_HOSTS = "ap-dm-box"      # 可选
npx --yes pnpm@10 serve
```

仅本机使用时继续 `pnpm dev` 即可（只监听 localhost，批注接口同样可用）。

**口令**：见上一节，在管理面板签发。口令库、批注库都在 `viewer/data/`，已 gitignore，不要提交；Windows 下该目录的访问权限由 NTFS 决定。

**数据**：`viewer/data/annotations.sqlite`（SQLite，WAL 模式；用 Node 内置的 `node:sqlite`，需要 Node ≥ 22.5），可用环境变量 `ANNOTATIONS_DB` 改位置。

| 表 | 内容 |
|------|------|
| `annotations` | 一条批注一行：`dataset`、`key`（`节#块序号`，与译文条目键一致）、`node`、`root`、`block`、`source_hash`（提交时该段原文指纹）、`page`、`lang`（提交时的阅读语言）、`body`、`author`（个人口令的持有人，或共用口令的“昵称（群组）”）、`token_id`（写入时用的口令）、`status`（`open` / `resolved`）、`created_at` / `updated_at`（UTC ISO）、`source_ip`、`user_agent`、`deleted_at` |
| `annotation_events` | 审计流水：每次 `create` / `resolve` / `reopen` / `delete` 一行，含操作者、口令、来源 IP、时间 |
| `visits` | 页面访问：网址、标签页号、来源 IP、时间。公开接口只返回次数；IP 与具体网址要管理员口令 |

删除是软删除（写 `deleted_at`，列表里不再出现，库里仍保留）。来源 IP 与 User-Agent 只存库，接口不返回。每条批注和审计流水都记了口令编号：个人口令能追到人，共用口令能追到群组（昵称是自填的）。备份用管理面板的“备份”页（服务不停），或停服务后复制 `annotations.sqlite*` 三个文件。

## 访问统计

页面每次打开（以及在阅读器里切换章节，地址变化时）向 `POST /api/visits` 报一次当前网址。这个接口不需要口令，所以没连批注的人也会被计数。同一标签页、同一地址在 1 分钟内的重复上报会丢掉。记录在同一数据库的 `visits` 表：时间（UTC）、网址（路径 + hash）、标签页随机号、来源 IP、User-Agent，保留 180 天。

**查询服务调用**一并统计（MCP 与 REST 分开）：数据只读取自查询服务的审计库 `viewer/data/kb.sqlite`（环境变量 `KB_DB` 同样适用），不另外记录。按工具调用计（`search`、`get_clause` 等，资源读取也算），MCP 握手和工具列表不计；口令错误、锁定、限流的请求单列为“被拒”。

页脚“访问量：N · MCP：M”对所有人可见。点开是整页的**统计页**（Esc 关闭），上半是实时，下半是历史：

| 部分 | 内容 | 需要管理员口令 |
|------|------|------|
| 实时：活跃访客 | 最近 1 / 5 / 30 分钟内有动作的标签页、MCP 客户端、REST 客户端（按接口 + IP 计）；构成条与占比 | 否 |
| 实时：每分钟 | 最近一小时每分钟的页面访问 / MCP / REST 堆叠柱，悬停看数值；每 10 秒刷新 | 否 |
| 实时：正在阅读 | 不带口令按规范计；带管理员口令列出正在查看的章节（点击打开）和各来源 IP | 部分 |
| 历史：指标 | 页面访问、访客 IP、标签页会话（每会话页数）、MCP / REST 调用、调用成功率（低于 99% 橙色、低于 90% 红色）、服务端耗时（平均 / P95）、返回内容量；与前一个同长度时段比较的涨跌 | 否 |
| 历史：每日 | 页面访问 / MCP / REST 堆叠柱，时段可选 7 / 30 / 90 / 180 天（北京时间分日），每分钟刷新 | 否 |
| 访问排行、客户端 | 按规范的访问（带管理员口令时另有访问最多的页面）；浏览器、查询客户端（Cursor、Claude、Python、curl…，按 User-Agent 归类）、调用结果 | 部分 |
| 查询服务 | 工具：调用次数、出错率、P95 耗时（悬停看平均）、返回内容量；带管理员口令时另有取用最多的内容（章节、表 / 图、服务、NRC、PDF 页、术语）与检索词 | 部分 |
| 时段分布 | 星期 × 小时热力图，可切换页面访问 / 查询调用，标出最忙时段 | 否 |
| 口令用量 | 每个口令的查询调用、出错率、返回内容、**今日配额用量**（配额按口令计）、IP 数、最近活动 | 是 |
| 来源 IP | 每个 IP 的页面访问、会话、MCP / REST、出错 / 被拒、返回内容、今日返回、客户端、最近活动 | 是 |
| 最近活动 | 页面访问与查询调用合并的时间线（本时段最近 150 条，每次显示 20 条），查询调用标出所用口令，可按类型、出错、IP / 口令 / 内容筛选，点击打开对应章节 | 是 |

“活跃”只看最近有没有动作：阅读器只在打开或切换章节时上报，停在一页不动的人会在窗口过后掉出实时计数。

接口：`GET /api/visits` 是页脚用的公开计数；`GET /api/visits/live?scale=hour|day|month`（最近 1 小时每分钟 / 24 小时每小时 / 30 天每天，北京时间） 与 `GET /api/visits/stats?days=7|30|90|180` 返回统计页数据，带管理员口令（`Authorization: Bearer`）时附带明细；口令错误返回 401 并计入锁定次数，非管理员口令返回 403（页面退回只显示计数）。聚合在 `server/stats.ts`，页面在 `src/components/VisitStats.tsx`（图表与控件 `charts.tsx`，无第三方依赖）。

**接口**（均要求 `Authorization: Bearer <口令>`，JSON；查看要读者及以上，写入要批注者及以上）：

| 请求 | 说明 |
|------|------|
| `GET /api/annotations?dataset=&status=` | 列出未删除批注，`status` 取 `open` / `resolved` |
| `POST /api/annotations` | 新增：`{dataset, key, body, author?, sourceHash?, page?, lang?}`，成功返回 201；`author` 只对共用口令有用（昵称），个人口令以持有人署名 |
| `PATCH /api/annotations/<id>` | `{status, actor?}` 改状态，或 `{deleted: true, actor?}` 软删除；`actor` 同上 |

**防护**（按来源 IP，内存计数，重启清零）：口令错误 10 分钟内累计 8 次则锁定该 IP 10 分钟（返回 429，管理面板可解锁）；每 IP 每分钟最多 240 次请求、20 次写入（含被拒的非法写入）；请求体上限 8 KB，批注 ≤ 2000 字、昵称 ≤ 32 字，条目键、数据集名、指纹、页码等逐项校验；口令只比对哈希。服务放在反向代理后面时设 `ANNOTATION_TRUST_PROXY=1` 才会采信 `X-Forwarded-For`，否则一律用 TCP 对端地址（防伪造）。

**注意**：
- 局域网内是明文 HTTP，口令会随请求在网络上传输；这是“受控局域网”前提下的取舍，不要用于不可信网络。管理员口令只在可信网段使用，日常批注和查询用低权限口令。
- 口令不保护规范正文和 PDF。
- 批注锚定在条目键 `节#块序号` 上。重新生成数据集后块序号可能变；批注里存了提交时的原文指纹，若与当前指纹不同，界面会标“原文已变更”，需人工确认仍然适用。数据集里没有译文记录的块没有指纹，无法做这个检查。
## 规范查询服务（REST / MCP）

给 Agent 和脚本用的只读查询接口：章节原文、检索、UDS 服务卡片、NRC、术语、表图、PDF 逐页文本。每条结果都带规范、条款号、PDF 页码和阅读器链接。服务在 `scripts/iso_kb/`（Python），设计与评测见 [`KB_SERVICE_DESIGN.md`](KB_SERVICE_DESIGN.md)。

部署范围是受控局域网，配合内网私有模型使用；服务只读，不要暴露到公网。

**启动**：`pnpm dev` / `pnpm serve` 会一并拉起它（监听 `127.0.0.1:5181`，日志前缀 `[kb]`），Vite 把 `/kb`、`/mcp` 转发过去，所以对外仍是 5180 一个端口。需要本机有 `uv`；没有时只是 `/kb`、`/mcp` 不可用，阅读器照常。`KB_SERVICE=0` 不拉起；`pnpm kb` 单独启动。改了 Python 代码要重启查询服务（结束 5181 上的进程后重启 viewer，或单独 `pnpm kb`）。数据集重建后服务会在一分钟内自动重新加载。

**口令**：读者、批注者、管理员口令都能用（管理面板签发；签发时可单独设这个口令的每日字符配额和每分钟请求数）。服务只读打开 `viewer/data/access.sqlite` 校验，签发或吊销立即生效（吊销最多 30 秒后在查询服务生效）。

**在 Cursor 里使用**：`.cursor/mcp.json`（或用户级 `mcp.json`）加入

```json
{ "mcpServers": { "iso-kb": { "url": "http://<viewer 主机>:<端口>/mcp", "headers": { "Authorization": "Bearer <口令>" } } } }
```

管理面板签发口令后，"MCP 客户端配置" 按 OpenCode / Cursor / Grok Build / Claude / Codex 五个页签给出各自格式（`opencode.json` 的 `mcp.servers`、`.cursor/mcp.json`、`~/.grok/config.toml`、`.mcp.json` 的 `type: "http"`、`~/.codex/config.toml` 的 `http_headers`），可直接复制。

> **每个 agent 用单独的口令。** 限流与每日配额都按口令计，多个 agent 共用一个口令时会互相拖累：一个 agent 打满配额或触发锁定，其余全部失败（2026-12-17 的回答质量评测里就出现过这种情况，还有 agent 在失败后擅自改了 `.cursor/mcp.json` 换成管理员口令）。给自动化任务、每个长期使用的客户端各签发一个读者口令，并**不要把管理员口令配给任何自动化任务**——管理员口令能签发/吊销口令，泄漏面比查询本身大得多。

工具：`list_specs`、`search`、`get_toc`、`get_clause`、`get_service`、`get_nrc`、`get_term`、`get_table`、`get_page_text`；另有资源 `iso://{spec}/clause/{id}`、`iso://{spec}/page/{n}` 和提示模板 `answer_with_citations`。Claude Code：`claude mcp add --transport http iso-kb http://<主机>:<端口>/mcp --header "Authorization: Bearer <口令>"`。端口本地开发是 5180，服务器部署默认 28888。

**REST**：同样的查询在 `/kb/v1/...`，接口文档在 `http://<主机>:<端口>/kb/docs`（页面右上角 Authorize 填口令）。例：

```powershell
curl.exe -H "Authorization: Bearer <口令>" "http://localhost:5180/kb/v1/14229/services/0x27"
curl.exe -H "Authorization: Bearer <口令>" "http://localhost:5180/kb/v1/search?q=routing%20activation&spec=doip"
```

**限制与审计**：口令错误 10 分钟内 8 次锁定该 IP 10 分钟；限流和配额**按口令**计，口令自己设了就用自己的，否则每分钟 240 次请求（`KB_RATE_PER_MIN`）、每天返回内容合计 200 万字符（`KB_DAILY_CHARS`，北京时间自然日）；群组共用口令的配额由组内所有人共享。每次请求（含被拒的）记入 `viewer/data/kb.sqlite` 的 `requests` 表：时间、来源 IP、口令、工具、参数、状态、返回字符数，保留 180 天，不存返回正文。链接里的主机地址取自请求，固定地址可设 `KB_PUBLIC_URL`。

**结果说明**：英文原文为准，中文是未审阅的辅助译文（`lang=zh|both`）。十六进制默认写成 `0x27`，`hex=sub16` 保留原文 `27₁₆`。服务卡片和表格来自机器转换，有疑点用 `get_page_text` 按页核对。

- **段落链接**：正文块和检索命中的 `viewerUrl` 形如 `#/s/ISO_14229-1-2020/n/10.4.1?a=blk-3`（块键 `10.4.1#3`），打开后阅读器把该段滚到中部并闪一下。手写链接也可以用这个锚点。
- **登记的问题**：`i18n/<规范 id>/ISSUES.md` 里的原文疑点与转换问题会随相关结果返回（`knownIssues`）：章节、表 / 图、服务卡片按位置列归属，检索命中只带编号。改了 `ISSUES.md` 不用重启，服务一分钟内自动重载；“位置”列请保持 `10.4 表 40、表 41`、`附录 C 表 C.2`、`12.5 图 23` 这类写法，才能归到正确的章节。
- **中文服务名**：译文保留英文服务名，所以“例程控制”“安全访问”之类的叫法靠 `scripts/iso_kb/service_aliases.tsv` 识别（检索入口，不是译名）。加别名要具体，泛称会误中别的章节。

**测试**：`uv run --project scripts --extra kb pytest -q scripts`；检索命中率：`uv run --project scripts --extra kb scripts/iso_kb_serve.py eval -v`。

## 排版规范

字体、字号、字重、行高只用 `src/styles.css` 中 `:root` 定义的变量，不写字面量（`12.5px`、`font-weight: 650`、单独的 `Consolas, monospace` 都不再出现）。新增样式先按下表找到元素所属的角色，再取对应档位；找不到合适角色时先扩充本表，再改代码。

**字号**（按角色，不按“看着合适”）：

| 变量 | 值 | 角色 | 典型元素 |
|------|----|------|----------|
| `--fs-2xs` | 10px | 叠在内容上的定位小标 | 正文页码边注 `p.N`、计数气泡、“未译”角标、字节位置、矩阵列 SID |
| `--fs-xs` | 11px | 徽标、标签、快捷键 | SID 胶囊、页码胶囊、结果类型、`kbd`、分段控件标签、图表轴、统计表列名 |
| `--fs-sm` | 12px | 辅助文字 | 面包屑、页脚、分组标题、表注、提示、元信息行、主行下方的说明行、搜索结果路径 |
| `--fs-md` | 13px | 紧凑正文与控件 | 所有控件（顶栏、侧栏标签页与工具、PDF 栏、分段按钮、表单输入）、正文表格、代码块、浮层与批注面板、搜索结果摘录、统计页正文 |
| `--fs-base` | 14px | 正文与导航列表 | 阅读区段落、目录 / 服务 / NRC 列表、搜索结果标题、`h4`–`h6` |
| `--fs-lg` | 16px | 三级标题、主输入框、字符图标 | `h3`、搜索面板输入框、统计卡片标题、`×` `+` `−` 等字符按钮 |
| `--fs-xl` | 18px | 二级标题 | `h2`、统计页分节标题 |
| `--fs-2xl` | 22px | 一级标题 | `h1`、统计页标题 |
| `--fs-kpi` / `--fs-hero` | 26 / 44px | 仅统计页的大数字 | 指标值、活跃访客数 |

- 跟随所在文字缩放的行内元素用相对值：行内代码与十六进制值 `--fs-code`（0.92em），上下标、标题里的英文副标题与 SID `--fs-sub`（0.75em）。
- 同一行、同一组控件必须同档；需要区分层级时最多相差两档（如 13px 控件里的 12px 副标题、11px 标签）。
- 输入框随所在行：表单与工具栏里是 13px，嵌在 12px 元信息行里的就是 12px（如批注昵称）。

**字重**：只用三档。`--fw-regular`（400）正文；`--fw-semibold`（600）强调、标签、表头、当前项、表题、数值；`--fw-bold`（700）只给标题（`h1`–`h4`）和统计页大数字。

**行高**：`--lh-prose`（1.65）阅读区正文；`--lh-ui`（1.5）紧凑块：表格、代码、浮层、面板、卡片、结果摘录；`--lh-tight`（1.3）单行控件与标签。`line-height: 1` 与 px 行高只用于字符图标和计数气泡这类固定尺寸元素。

**字体族**：`--font-sans`（Segoe UI → 微软雅黑 UI）用于一切界面与正文，`kbd` 也用它；`--font-mono`（Consolas → Cascadia Mono → 微软雅黑 UI）用于代码、十六进制值、SID、助记符、IP、轴刻度。等宽栈末尾带中文字体，混排中文时不会落到宋体。

**字距**：只有统计表的列名（0.06em）和大数字（-0.01em）调整字距，中文标签不加字距。

**颜色与主题**：组件只用 `:root` 里的颜色变量（`--bg` / `--panel` / `--subtle*` 面，`--line*` 线，`--text` / `--text-2` / `--muted` / `--faint` 四级文字，`--accent*`，以及 `--sid` `--ok` `--warn` `--bad` `--ann` `--violet` 各自的 `-soft` 底色与 `-line` 边框，统计页另有 `--st-*`）。暗色主题是 `:root[data-theme="dark"]` 里同名变量的另一组取值，所以新增样式只要用变量，就自动支持两种主题；写死颜色只留给两种主题下都应一样的内容：PDF 页面、正文插图的白底、看图浮层、pdf.js 高亮，以及实色按钮上的白字（按钮底色用 `--accent-fill`，不要用 `--accent`）。图表配色在组件里同样写成 `var(--…)`。主题记在本浏览器 `localStorage` 的 `viewer.theme`；没选过时跟随系统，`index.html` 在首屏渲染前就设好，避免闪白。

**说明文字（ⓘ）**：解释某个输入框、口令或配置项的文字不要写成常驻段落，改用 `components/InfoTip.tsx` 的 `<InfoTip text="…" />`——一个小 ⓘ，悬停或点击弹出深色浮层（`--tip-bg`）。需要一两句话时加 `wide`，靠近右边界时用 `align="end"`。批注面板、管理面板登录页、MCP 客户端配置、备份与版本页都走这一个组件，不要另造按钮或内嵌灰框。

## 结构

```
server/
  plugin.ts     服务端入口（一个 Vite 插件）：挂载下面各接口
  access.ts     口令库 access.sqlite：群组、口令、公告、管理操作记录；首个管理员与找回命令
  http.ts       共用：JSON 读写、来源 IP、按 IP 限流与锁定、口令与角色校验
  annotations.ts 批注 REST 服务：SQLite 存储、按角色鉴权、限流、审计；访问统计
  admin.ts      管理接口 /api/admin，及公开的 /api/banner、/api/me
  backup.ts     数据库快照（VACUUM INTO）、定时备份、下载、恢复
  ops.ts        运行状态、日志、重启阅读器
  upgrade.ts    版本列表与升级 / 回退（调用部署仓的 upgrade.sh）
  kbStats.ts     访问统计里的查询服务调用数（只读查询服务审计库）
  stats.ts       统计页数据：实时（活跃访客、每分钟）与历史（趋势、时段、规范、工具、客户端、来源、最近活动）
  kb.ts          规范查询服务的代理与随 viewer 启动（服务本体在 scripts/iso_kb/）
src/
  data.ts        数据集加载与 Spec 模型：节点索引、阅读单元、中英文切换、十六进制格式化
  search.ts      MiniSearch 全文索引 + 快捷跳转解析（SID / NRC / 章节号 / 表图号 / 页码）
  hast.ts        rehype 插件：十六进制显示、检索词高亮
  route.ts       hash 路由：#/n/<章节>?a=<锚点>&q=<检索词>、#/<速查页 id>（如 #/matrix）
  auth.ts          本浏览器的口令、/api/me、接口请求与复制
  annotations.tsx  批注状态与接口客户端（口令身份 / 昵称、列表、增删改）
  components/
    SidePanel    目录树 / 服务 / NRC / 表与图 / 速查 / 批注 六个标签页
    Summaries    速查页清单（跨章节汇总数据的整页视图；新增速查页在此登记）
    Annotations  批注面板、口令连接表单、批注列表
    InfoTip      统一的 ⓘ 说明浮层（批注面板、管理面板共用）
    AdminPanel   管理面板（#/admin，单独打包）
    Banner       公告横幅
    Reader       章节阅读（滚动联动、交叉引用与术语悬停、段落定位按钮）
    ServiceCard  服务卡片（SID 流转、会话支持、子功能、NRC、请求/响应字节布局）
    PdfPane      pdf.js 单页渲染 + 文本层高亮 / 段落定位 / 点击回跳正文
    Palette      Ctrl+K 搜索与跳转面板
    Matrix       服务 × NRC 矩阵（速查页）
    VisitStats   页脚计数与统计页（charts.tsx：堆叠柱状图、构成条、排行列表、热力图、分段控件与标签）
```

## 交互速查

| 操作 | 效果 |
|------|------|
| `Ctrl+K` 或 `/` | 搜索 / 跳转（`0x27`、`nrc 33`、`10.6.2`、`table 23`、`p 120`、服务名） |
| 悬停虚线下划线词 | 术语 / 缩略语 / NRC / 服务释义；`Ctrl+点击` 跳到定义 |
| 悬停正文段落左侧 `⇥` | 在 PDF 中定位并高亮该段（跨页表按当前行所在的页） |
| 单击 PDF 文字 | 正文跳到对应段落（必要时切换章节） |
| 勾选 PDF 栏“跟随” | 滚动正文时 PDF 按段落所在页跟随（跨页表跟随到当前行） |
| 悬停正文段落左侧 `✎` | 给该段添加批注 / 查看、处理已有批注；有批注的段落左侧带色条 |
| 侧栏“批注”标签 | 本数据集全部批注（待处理/已处理/全部），点击跳到对应段落 |
| 点击正文插图 | 页内看图：滚轮缩放、拖动平移、双击放大 / 还原，`0` 适配、`Esc` 关闭 |
| 顶栏左、右两端的面板图标 | 收起 / 展开侧栏、PDF 栏（状态记在本浏览器） |
| 顶栏右侧月亮 / 太阳图标 | 切换暗色 / 亮色模式（记在本浏览器；没选过时跟随系统设置） |

## 已知限制

- 正文来自 MinerU 机器转换：合并单元格、少量 LaTeX 残留仍在；拆词只修复 PDF 行边界处的粘连。结论以 PDF 为准。
- 段落定位是“页内文本匹配”级别：约 97% 的正文块能定位到页；跨页表按行记录页码（`tablePages`），页码/页脚/PDF 跟随能走到表的任意一页，未记录行仍只到表格起始页。
- 服务卡片为启发式抽取：报文表合并单元格按原样显示（如 `#2#3` 画成双字节格）；0x2C 等少数服务的子功能未抽到；服务 NRC 表个别不全（如 0x29 的证书类 NRC）。
- 插图懒加载，PDF → 正文回跳后若上方插图才加载，目标段落位置会下移。

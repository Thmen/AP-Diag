# AGENTS.md — AP-DM

面向本仓库的 Agent 工作指引。优先读本文件，再改代码或写分析文档。

## 项目是什么

研究 **AUTOSAR Adaptive Platform Diagnostic Management（DM）** 规范演进（文档编号 723，*Specification of Diagnostics*）。

当前重点：

- 收集官方 PDF（AP SWS Diagnostics **R19-11 … R25-11**；相关 TPS；对照用 **CP DCM SWS**）
- 用 MinerU 转为可检索 Markdown
- 做跨版本演进分析，产出技术报告（SOVD、五大方向、演进总览、UDS 0x29 / APCE / ACR 等）

这不是运行时 DM 实现仓库；默认产出是**规范分析文档**与**辅助脚本**，除非用户明确要求写实现代码。

相关对照材料（权威仍是各文档自身 PDF）：

- AP Manifest TPS、CP Diagnostic Extract（DEXT）TPS：配置与元模型
- CP *Specification of Diagnostic Communication Manager*（R25-11）：经典平台 DCM，**不是** AP DM 实现规范
- ISO 14229-1:2020：UDS 服务语义（仓库有授权副本）

## 目录约定

```
AP-DM/
├── AGENTS.md
├── autosar/dm/
│   ├── autosar/                       # AUTOSAR 官方规范 PDF（权威原文；LFS）
│   │   ├── AUTOSAR_AP_SWS_Diagnostics_Rxx-11.pdf
│   │   ├── AUTOSAR_AP_TPS_ManifestSpecification_R25-11.pdf
│   │   ├── AUTOSAR_CP_TPS_DiagnosticExtractTemplate_R25-11.pdf
│   │   └── AUTOSAR_CP_SWS_DiagnosticCommunicationManager_R25-11.pdf
│   ├── iso/                           # 相关 ISO 标准 PDF（如 ISO 14229-1-2020.pdf）
│   ├── markdown/                      # 机器转换 Markdown（含 AUTOSAR / ISO stem）
│   │   ├── AUTOSAR_AP_SWS_Diagnostics_Rxx-11/
│   │   │   ├── <stem>.md              # 进 Git
│   │   │   ├── images.tar.xz          # 进 Git LFS（xz-6 打包散图）
│   │   │   ├── images.sha256          # 进 Git（增量指纹）
│   │   │   └── images/                # 本地解压；gitignore
│   │   ├── AUTOSAR_CP_SWS_DiagnosticCommunicationManager_R25-11/
│   │   ├── ISO_14229-1-2020/          # 文件名含空格的 PDF 转换时用无空格 stem
│   │   │   ├── ISO_14229-1-2020.raw.md      # MinerU 原始产物，不改；重转覆盖这里
│   │   │   ├── ISO_14229-1-2020.revised.md  # 派生：raw + repair + normalize，viewer 读这份
│   │   │   └── ISO_14229-1-2020.normalize.md # 噪声规模与人工补录记录（供重转后核对）
│   │   ├── ISO_13400-2-2019/          # DoIP；同上，stem 与数据集 id 一致
│   │   └── _audit/                    # Markdown 审计快照（可选证据）
│   └── analysis/                      # 人工/半自动分析报告（主要交付物）
│       ├── AUTOSAR_AP_DM_*.md         # 演进 / 五大方向 / SOVD
│       ├── UDS_0x29/                  # 0x29 专题（APCE、ACR Spec、配置缺口、ISO 摘译）
│       ├── evolution_summary.md|.json # 脚本自动生成，可覆盖
│       └── canvases/                  # Cursor Canvas 可视化（若有）
├── canvas-preview/                    # 浏览器预览 .canvas.tsx（Vite；cursor-canvas-web shim）
├── viewer/                            # 本地规范阅读器（Vite + React + pdf.js；ISO 14229-1 与 ISO 13400-2）
│   ├── public/data/<stem>/            # 中英同源阅读数据集（index / pages / clauses/*.json；脚本生成，进 Git）
│   ├── i18n/<stem>/                   # 中文翻译记忆库（每份规范一份：titles/captions/terms/nrcs + blocks/；进 Git）
│   ├── server/annotations.ts          # 批注 REST 服务（Vite 中间件；node:sqlite；令牌鉴权 + 限流）
│   ├── server/kb.ts                   # 规范查询服务的 Vite 代理（/kb、/mcp）与随 viewer 启动
│   ├── KB_SERVICE_DESIGN.md           # 规范查询服务（REST + MCP）设计、接口与评测基线
│   ├── deploy/                        # 部署仓模板（README、update.sh、start.sh、env.sh、deploy.env.example、systemd 单元、gitignore/gitattributes）
│   └── data/                          # 批注库 annotations.sqlite*、annotation-token.txt，查询服务 kb.sqlite、kb-token.txt（运行时生成；gitignore，勿提交）
├── scripts/                           # 唯一 Python 项目根（勿在仓库顶层再建 .venv）
│   ├── pyproject.toml / uv.lock       # uv 依赖锁（pypdf + pdfplumber；可选分组 kb = fastapi/uvicorn/mcp；dev 分组 = pytest）
│   ├── .venv/                         # 本地环境（gitignore；由 uv sync 生成）
│   ├── mineru_batch_convert.ps1       # PDF → Markdown 批量转换
│   ├── pack_markdown_images.py        # images/ → images.tar.xz（增量，xz-6）
│   ├── unpack_markdown_images.py      # images.tar.xz → images/（增量）
│   ├── fix_dm_markdown.py             # MinerU 噪声清洗（可选后处理）
│   ├── audit_dm_markdown.py           # Markdown vs PDF 审计
│   ├── dm_markdown_common.py          # 审计/清洗共享工具
│   ├── markdown_image_bundles.py      # 图片打包/解压共享逻辑
│   ├── analyze_dm_evolution.py        # 跨版本需求/关键词统计（仅 AP SWS Diagnostics）
│   ├── iso_viewer_dataset.py          # viewer 数据集格式与读写（两个 build 脚本共用）
│   ├── iso_markdown_clean.py          # ISO Markdown 的文本级清洗（公式/下标/断词），normalize 与 build 共用
│   ├── normalize_iso_markdown.py      # 就地清洗 ISO Markdown，并写 <stem>.normalize.md 噪声记录
│   ├── repair_iso_markdown.py         # 补回 MinerU 整段丢失的正文（按 PDF 原文，幂等）
│   ├── iso_pdf_tables.py              # 用 PDF 文本层重排 MinerU 表格（定义表/报文表/轨迹表）；build 也会调用
│   ├── iso_pdf_table_geometry.py      # 文本层排不出的表按 PDF 框线取格子（DoIP 这类按列折行的表）
│   ├── iso_table_work.py              # 表格整改工作台：列出缺陷表、单表对照 PDF、校验并写回补丁
│   ├── audit_iso_viewer.py            # viewer 数据集 ↔ PDF 比对审计（8 类检查）
│   ├── restamp_i18n.py                # 仅噪声级变化的译文指纹重打
│   ├── build_iso_viewer_index.py      # PDF 书签 + Markdown → 数据集；参数为文档 id（默认 14229，可传 ISO_13400-2-2019）
│   ├── build_iso_viewer_i18n.py       # 中文翻译记忆库 → 数据集中文字段
│   ├── iso_kb/                        # 规范查询服务（REST /kb + MCP /mcp）：查询、检索、令牌/配额/审计、测试与问答评测集
│   ├── iso_kb_serve.py                # 查询服务入口：serve / token / eval（需 --extra kb）
│   ├── answer_eval/                   # 回答质量评测（MCP vs 纯记忆），自包含：脚本 + data/ 答案集 + .work/ 产物
│   └── sync_viewer_deploy.py          # 组装 viewer 部署仓 deploy/viewer-site/（只含服务器运行所需文件）
├── deploy/viewer-site/                # viewer 部署仓：独立 Git 仓库，主仓 gitignore；远端 Gitee iso-viewer（须私有）
```

| 路径 | 角色 | 可否随意改 |
|------|------|------------|
| `autosar/dm/autosar/*.pdf` | AUTOSAR 权威原文 | 否（只增补官方版本） |
| `autosar/dm/iso/*.pdf` | 相关 ISO 原文 | 否（只增补已获授权副本） |
| `autosar/dm/markdown/**` | PDF 机器转换结果 | `*.raw.md` 是 MinerU 原样产物，勿改；其余用脚本派生，重转后重跑 |
| `autosar/dm/analysis/**` | 分析结论与报告 | 是（主工作区） |
| `scripts/pyproject.toml` / `uv.lock` | 脚本依赖契约 | 可改，但须 `uv lock` 并保持可复现 |
| `scripts/**`（其余） | 转换与分析工具 | 是（保持可复现） |
| `canvas-preview/` | 本地浏览器预览 canvas | 是（勿把 `node_modules`/`dist` 提交） |
| `viewer/` | 本地规范阅读器 | 是（勿提交 `node_modules`/`dist`/`data`；`public/data/` 数据集用脚本重生成，勿手改） |
| `deploy/viewer-site/` | viewer 部署仓（独立 Git） | 否（只由 `sync_viewer_deploy.py` 写入；改动在主仓做） |

## 权威性与引用规则

1. **结论以官方 PDF / Change History 为准**；Markdown 仅作检索与摘录载体。
2. 引用需求时使用规范 ID，并与文档族一致：AP Diagnostics `[SWS_DM_xxxxx]`；CP DCM `[SWS_Dcm_xxxxx]`；DEXT `[TPS_DEXT_xxxxx]` / `constr_*`；Manifest `[TPS_MANI_xxxxx]`。
3. MinerU（`parse_method=txt`）可能造成表格噪声、API 名粘连、目录缺失；**不得凭单次文本匹配断言“需求被删除”或“API 不存在”**，应多版本交叉核对。
4. 分析文档须标明：数据来源路径、覆盖版本（如 R19–R25）、方法局限。
5. 引用 AUTOSAR PDF 时使用 `autosar/dm/autosar/<stem>.pdf`（或从 `analysis/` 相对路径 `../autosar/<stem>.pdf`；从 `analysis/UDS_0x29/` 则为 `../../autosar/<stem>.pdf`）；引用 ISO 时使用 `autosar/dm/iso/<文件名>.pdf`，并注明版本（如 ISO 14229-1:2020）。
6. **AP 与 CP 分清**：CP DCM 只能支撑“经典平台是否标准化某能力”的对照，不能写成 AP `ara::diag` 需求。R25 两侧对 UDS 0x29 ACR 均为 **out of scope**（AP 仅 APCE；CP 仅 PKI 证书交换）。

## 常用工作流

### A. PDF → Markdown

- 脚本：`scripts/mineru_batch_convert.ps1`
- 默认 PDF 目录：`autosar/dm/autosar`。该目录现含 **AP SWS 全版本 + Manifest TPS + DEXT TPS + CP DCM**（远超 3 个）。**默认扫描会拒绝**，除非显式 `-AllowMany`（且会**覆盖同名 `<stem>.raw.md`**，不影响 `.revised.md` / `.normalize.md` / `images.*`）。
- **只转一份或一小批**：把 PDF 复制到 gitignore 的 `.convert_<name>/`（无空格 stem），再 `-PdfDir` 指向该目录。ISO 文件名含空格时同样处理。
- 默认输出：`autosar/dm/markdown/<stem>/<stem>.md`（及图片资源）
- 默认 API：`http://10.24.195.54:8000`（异步 `/tasks`；与脚本 `-ApiBase` 默认值一致）
- 本机 `curl.exe` 只认环境变量 `HTTP_PROXY` / `NO_PROXY`，不读 Windows「忽略代理」列表。`NO_PROXY` 必须包含完整地址 `10.24.195.54`；`10.24.*` 不会匹配该地址，请求会被公司代理拦成 403。
- 推荐参数：`backend=pipeline`，`parse_method=txt`，分页块转换（避免 OOM）
- 环境：Windows PowerShell 5.1（`powershell.exe`）；页数统计 / Python 脚本优先 `uv run --project scripts ...`
- 远端服务：见下方「远端 MinerU 服务」。未监听时先拉起，再跑转换脚本。
- 排队：`Wait-ServerIdle` 在 **processing+queued < max_concurrent_requests** 时即提交下一块（部分 MinerU 主机会在 zip 下载后仍报 `processing_tasks=1`；不必空等 30 分钟）。
- 可选后处理：加 `-PostProcess` 会 `uv run --project scripts scripts/fix_dm_markdown.py --stem <pdf stem>`。通用噪声清洗可用于 SWS/TPS/DCM；**仅 AP SWS Diagnostics stem 会补丁缺失 `[SWS_DM_*]`**。
- 转换出图后须打包再提交：`uv run --project scripts scripts/pack_markdown_images.py`（增量；仅变更的 stem 会重写 `images.tar.xz`）
- 批次中间产物：`markdown/batch_run.log`、`batch_report.md`、`batch_report.json`（已 gitignore，勿提交）
- 转换脚本按目录里有没有 `<stem>.revised.md` 决定输出名：有（ISO 两份）就写 `<stem>.raw.md`，没有（AUTOSAR 各 stem）仍写 `<stem>.md`。**转换不再删除整个 stem 目录**——只覆盖它自己写的那一个文件，`.revised.md` / `.normalize.md` / `images.*` 都保留。
- 中断的本地转换：无残留 `mineru_batch_convert` 进程后，可删 `.convert_*/`、`markdown/.work_<stem>/`。MinerU 无 DELETE/cancel；完成/失败任务默认保留约 24h 后由服务端清理。

```powershell
# 本仓库默认环境为 Windows PowerShell 5.1（powershell.exe）。
# 若已安装 PowerShell 7+，也可用 pwsh，但勿假定本机一定有 pwsh。
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/mineru_batch_convert.ps1
# 转换后顺带清洗 MinerU 噪声：
# powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/mineru_batch_convert.ps1 -PostProcess
# 一次转换超过 3 个 PDF 时需显式 -AllowMany（避免误清已有 markdown）
# 单份 / ISO / 不含空格 stem 的隔离目录示例：
# powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/mineru_batch_convert.ps1 -PdfDir .convert_cp_dcm
# powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/mineru_batch_convert.ps1 -PdfDir autosar\dm\.convert_iso_14229
# 打包 images/ → images.tar.xz（LFS xz-6；增量跳过未变更 stem）：
uv run --project scripts scripts/pack_markdown_images.py
```

勿默认改用 `hybrid-engine`（该环境曾因设备配置失败）。改 API 地址或转换策略须经用户确认。

#### 远端 MinerU 服务

主机 `10.24.195.54`（本机 SSH 配置 Host `linux-dev`，用户 `root`）。MinerU 3.4.4 装在 `/home/03-MinerU/.venv`，模型配置在 `/root/mineru.json`。服务没有注册成 systemd，主机重启后需要重新拉起。必须监听 `0.0.0.0:8000`；不要加 API Key，转换脚本没有鉴权参数。

```bash
# 在服务器上拉起（已在监听则不要重复启动）
ssh linux-dev 'ss -lnt | grep -q ":8000" || setsid /home/03-MinerU/.venv/bin/mineru-api --host 0.0.0.0 --port 8000 >/var/log/mineru-api.log 2>&1 </dev/null &'
```

本机确认（`NO_PROXY` 已包含 `10.24.195.54` 时可直接访问）：

```powershell
curl.exe http://10.24.195.54:8000/health
```

正常返回 JSON，且 `"status"` 为 `healthy`。若进程只绑在 `127.0.0.1:8000`，外部连不上，先停掉该进程再按上面的命令重启。日志在服务器 `/var/log/mineru-api.log`。

### B. Markdown 图片包（LFS）

散图 `markdown/<stem>/images/` **不进库**（gitignore）；每个 stem 同目录存放：

- `images.tar.xz` — xz preset 6 压缩 tar，Git LFS
- `images.sha256` — 树指纹，供增量跳过

```powershell
# 打包（转换后 / 提交前）
uv run --project scripts scripts/pack_markdown_images.py
# 仅某一 stem；强制重打：
# uv run --project scripts scripts/pack_markdown_images.py --stem AUTOSAR_AP_SWS_Diagnostics_R25-11 --force
# uv run --project scripts scripts/pack_markdown_images.py --stem AUTOSAR_CP_SWS_DiagnosticCommunicationManager_R25-11 --force

# clone / pull 后解压到本地 images/
uv run --project scripts scripts/unpack_markdown_images.py
# git lfs pull 后再 unpack；若只要 PDF：git lfs pull --include="*.pdf"
```

指纹未变且 `images.tar.xz` 已存在时 pack 会 SKIP；本地 `images/` 指纹已匹配时 unpack 会 SKIP。
LFS 同步对象为 `*.pdf` 与各 stem 的 `images.tar.xz`。

### C. 跨版本演进统计

```powershell
uv run --project scripts scripts/analyze_dm_evolution.py
```

- 输入：`autosar/dm/markdown/AUTOSAR_AP_SWS_Diagnostics_R*-11/*.md`（**不含** CP DCM / TPS / ISO）
- 输出：`autosar/dm/analysis/evolution_summary.md` 与 `.json`（自动生成，可被覆盖）
- 正式叙事报告写在 `AUTOSAR_AP_DM_*.md`，不要只停在 summary

### D. 撰写/更新分析报告

放在 `autosar/dm/analysis/`，中文为主，结构清晰：目的 → 方法 → 发现 → 对 DM 实现的含义。

既有主文档：

- `AUTOSAR_AP_DM_Evolution_Report_R19-R25.md` — 总演进
- `AUTOSAR_AP_DM_R25_vs_R19_Five_Directions.md` — 五大技术方向
- `AUTOSAR_AP_DM_SOVD_Technical_Introduction.md` — SOVD 技术介绍
- `UDS_0x29/AUTOSAR_AP_DM_R25_UDS_0x29_APCE_Spec.md` — UDS 0x29 APCE 子集（R25 标准化范围）
- `UDS_0x29/AUTOSAR_AP_DM_R25_0x29_DEXT_Manifest_Config.md` — 0x29 相关 DEXT / AP Manifest 配置项
- `UDS_0x29/AUTOSAR_AP_DM_R25_UDS_0x29_ACR_Unidirectional_Spec.md` — ACR 单向（公共机制 AUTOSAR，ACR wire ISO）
- `UDS_0x29/AUTOSAR_AP_DM_R25_UDS_0x29_ACR_Config_API_Gap.md` — ACR 在 R25 AP/DEXT/Manifest 的配置与 API 缺口
- `UDS_0x29/ISO_14229-1_2020_UDS_0x29_Translation_Full_Spec.md` — ISO 14229-1:2020 0x29 摘译

新增报告应与上述交叉链接，避免重复堆砌同一结论。0x29 专题放在 `analysis/UDS_0x29/`，不要再在 `analysis/` 根目录复制一份。

### E. 浏览器预览 Canvas（非 Cursor IDE）

```powershell
cd canvas-preview
pnpm install
pnpm dev
```

细节见 `canvas-preview/README.md`。勿在仓库顶层用 npm 初始化，以免和 `scripts/` Python 环境混淆。

### F. 规范阅读器（viewer/）

```powershell
# PDF 或 Markdown 变化后重建数据集（两份规范各自动合入 viewer/i18n/<id>/ 的中文译文）
# 构建会用 PDF 文本层重排能对上的表格（也可先 uv run --project scripts scripts/iso_pdf_tables.py --apply 写回 revised.md）
uv run --project scripts scripts/build_iso_viewer_index.py
uv run --project scripts scripts/build_iso_viewer_index.py ISO_13400-2-2019
cd viewer
npx --yes pnpm@10 install   # 本机无全局 pnpm 时
npx --yes pnpm@10 dev       # http://localhost:5180
```

**表格整改（自动对不上时）**。`iso_pdf_tables.py` 只能替换「PDF 侧能与 Markdown 表逐字对上」的表；剩下的是转换器把格子重排到无法自动还原的表、以及 PDF 没画框线的表（DoIP 大量如此）。这类表用工作台逐张对照：

```powershell
# 1. 列出仍有缺陷的表（缺题注、标题粘连、丢空格、句子被截断），可按章节过滤
uv run --project scripts scripts/iso_table_work.py list ISO_14229-1-2020 --chapter 10 --json
# 2. 单表对照：当前 Markdown、该页 PDF 文本层、PDF 侧重排结果（--candidate）
uv run --project scripts scripts/iso_table_work.py show ISO_14229-1-2020 "Table 43" --pages 1 --candidate
# 3. 把审阅后的表写成补丁 JSON，校验后写回 revised.md
uv run --project scripts scripts/iso_table_work.py apply ISO_14229-1-2020 .tmp_tables/fixes/10.json --dry-run
```

补丁格式 `{"fixes": [{"caption": "Table 43", "html": "<table>…</table>"}]}`；无题注的表用 `{"index": <序号>, "pages": [n], …}`。`apply` 有三道校验：新表用词必须在全篇 PDF 出现过、长单元格须落在声明页 ±1 内、文本不得缩到原表一半以下——所以「修好空格」能过、「编内容」过不了。工作台与补丁目录都在 gitignore 的 `.tmp_tables/`，不要提交；结论要落到 `revised.md`，再走构建。

- 顶栏切换规范。数据集在 `viewer/public/data/<stem>/`，清单是 `catalog.json`。链接形如 `#/s/ISO_13400-2-2019/n/6.2`；没有 `/s/` 的旧链接仍打开 14229。
- 目录以 PDF 书签为准，正文来自 MinerU Markdown；开发服务器把 `autosar/dm/**` 映射为 `/spec/**`，不复制 PDF。服务卡片和 NRC 矩阵只在抽到 UDS 服务的文档上出现。
- ISO 为授权副本：阅读器只在本机或受控局域网运行（`pnpm dev` / `pnpm serve`），**不得暴露公网**。页面本身不做访问控制，仅批注接口要求令牌。
- 批注：悬停段落点 `✎`；数据在 `viewer/data/annotations.sqlite`（含来源 IP 与审计流水），令牌在 `viewer/data/annotation-token.txt` 或环境变量 `ANNOTATION_TOKEN`。同一库的 `visits` 表记页面访问：页脚显示次数，来源 IP 与具体网址要令牌；页脚点开是统计页（趋势、时段、规范、工具健康度、客户端；有令牌时另有页面、检索词、来源 IP 与配额、最近活动），查询服务（MCP / REST）调用只读自 `viewer/data/kb.sqlite`。这些都是运行时数据，禁止提交、禁止写进分析文档。批注锚定条目键 `节#块序号`，重生成数据集后需留意其漂移。详见 `viewer/README.md`“批注”。
- 规范查询服务（`scripts/iso_kb/`，Python）：`pnpm dev` / `pnpm serve` 一并拉起（`127.0.0.1:5181`），Vite 把 `/kb`（REST）、`/mcp`（MCP）转发过去。只读，返回原文 + 条款号 + 页码 + 段落链接（`?a=blk-<块序号>`），并附 `viewer/i18n/<id>/ISSUES.md` 中相关的登记问题；UDS 服务中文叫法靠 `scripts/iso_kb/service_aliases.tsv`（检索入口，不是译名）。部署范围为受控局域网 + 内网私有模型；共用令牌 `viewer/data/kb-token.txt`（与批注令牌分开），按来源 IP 限流与每日配额，审计在 `viewer/data/kb.sqlite`。改检索逻辑后跑 `uv run --project scripts --extra kb pytest -q scripts` 与 `... scripts/iso_kb_serve.py eval`，命中率基线记在 `viewer/KB_SERVICE_DESIGN.md`。令牌与审计库同样禁止提交、禁止写进分析文档。
- 回答质量评测（`scripts/answer_eval/`，Python，自包含）：对比"MCP 规范查询"与"纯模型记忆"的回答质量。答案集在 `data/answers_quality.json`（61 题，附从规范原文摘出的事实要点、必引页码、典型错误）；运行产物一律写 `scripts/answer_eval/.work/`（gitignore），不污染生产脚本目录。命令用 `cd scripts` 后 `uv run --project . [--extra kb] python -m answer_eval <cmd>`（`dump-refs` / `write-prompts` / `grade` / `show` / `blind` / `join` / `pending`）。结果见 `autosar/dm/analysis/ISO_KB_MCP_Answer_Quality_Eval.md`。
- 中文译文：人工维护 `viewer/i18n/<规范 id>/`（每份规范一个翻译记忆库：标题/表图句式、术语、正文块），`uv run --project scripts scripts/build_iso_viewer_i18n.py --spec <规范 id> build` 把译文写进 `viewer/public/data/<规范 id>/` 的中文字段（与英文同记录）。两份规范（`ISO_14229-1-2020`、`ISO_13400-2-2019`）均已覆盖。禁止机翻；术语与已有 `analysis/UDS_0x29/` 摘译保持一致。
- 细节与已知限制见 `viewer/README.md`。

### G. viewer 部署到内网服务器

服务器不拷整个主仓，只部署 `deploy/viewer-site/`：一个独立 Git 仓库（主仓 gitignore 掉 `/deploy/`），由同步脚本按主仓相对布局组装 `viewer/`（源码、`public/data/`、`server/`）、`autosar/dm/iso/*.pdf`、数据集实际引用的插图、查询服务（`scripts/iso_kb/` 等）与 `viewer/i18n/*/ISSUES.md`。布局不能改：`vite.config.ts`、`server/kb.ts`、`iso_kb/store.py` 依赖这些相对路径。

```powershell
uv run --project scripts scripts/sync_viewer_deploy.py                    # 同步并列出变化
uv run --project scripts scripts/sync_viewer_deploy.py --commit --push    # 提交到部署仓并推送
# 首次推送：git -C deploy/viewer-site push -u origin main
```

- 先在主仓提交再同步：`DEPLOY_SOURCE` 记录主仓提交，`dirty=yes` 表示同步时有未提交改动。
- 版本：`--commit` 产生新提交时自动打带注释的 tag `vYYYY.MM.DD`（同日再发布加 `.2`…），写入 `DEPLOY_SOURCE` 的 `version=`，`--push` 连 tag 一起推；页脚显示该版本号（主仓本地开发显示 `dev · <提交>`）。不要手工打或改这些 tag。
- 插图优先取本地 `images/`，没有则从 `images.tar.xz` 读；PDF 不能是 LFS 指针。
- 远端分工：主仓只关联 GitHub（`origin` = `Thmen/AP-Diag`）；部署仓只关联 Gitee（`origin` = `git@gitee.com:platform-software-yu/iso-viewer.git`；账号开了两步验证，HTTPS 需私人令牌，故用 SSH）。
- 部署仓含 ISO 授权副本：`iso-viewer` 是企业内部 Gitee 仓库（用户已确认可推送）；不要再给部署仓加其他远端。
- 服务器侧（Linux；Node ≥ 22.13、uv、npm）用部署仓里的 `update.sh`（自动选择重启方式）；KVM 虚机（有 systemd）用 `apdm-viewer.service`，Kubernetes 容器（无 systemd）用 `start.sh`，步骤见 `viewer/deploy/README.md`。部署默认网页端口 28888（`VIEWER_PORT`；本地 `pnpm dev`/`serve` 仍是 5180），查询服务回环端口默认为其加 1（28889 / 5181，`KB_PORT` 可单独设）；安装依赖由总开关 `VIEWER_USE_MIRRORS` 决定（默认 1 走 `VIEWER_MIRROR_*` 镜像，即华为内网 npm、nvm 的 Node、PyPI、uv 的 Python；0 走各工具默认官方源），每台服务器在部署仓根目录的 `deploy.env` 里改端口、开关与镜像地址。Python 依赖不用 `uv sync --frozen`（它无视镜像、直连 `uv.lock` 里的 pythonhosted 地址），而是 `uv export` 后 `uv pip sync --require-hashes`。服务器的 `viewer/data/`（批注库、审计库、令牌、start.sh 的 PID/日志）与 `deploy.env` 是独立运行时数据，不进任何仓库。
- 部署内容变化（新增运行时依赖文件、新规范）时改 `sync_viewer_deploy.py` 的清单，并按上面的 `vite preview` 方式在部署仓里实测一次。

## 领域术语（写作时保持一致）

| 术语 | 含义 |
|------|------|
| DM | Diagnostic Management（AP 诊断管理） |
| DCM | Diagnostic Communication Manager（CP 诊断通信管理器） |
| UDS | ISO 14229 统一诊断服务 |
| DoIP | ISO 13400 以太网诊断传输 |
| SOVD | Service-Oriented Vehicle Diagnostics（ASAM / 趋向 ISO 17978） |
| DEXT | 诊断配置（Diagnostic Extract）；共享模型见 CP TPS，AP 专属见 Manifest TPS |
| APCE | Authentication with PKI Certificate Exchange（0x29 证书交换；R25 AP/CP 标准化路径） |
| ACR | Authentication with Challenge-Response（0x29 `0x05/0x06/0x07`；R25 AP/CP 均 out of scope） |
| `ara::diag` | AP 诊断 C++ API 命名空间 |

版本写法统一为 `R19-11` … `R25-11`（或叙述中的 R19/R25）。

五大演进方向（分析框架，勿随意改名）：

1. 传输与协议扩展  
2. SOVD 引入与成熟  
3. 安全与访问控制  
4. 事件/DTC 能力增强  
5. 工程化与平台一致性  

## 编码与运行约定

- Shell：**PowerShell** 语法；路径用本机绝对或仓库相对路径均可，但脚本内默认相对仓库根。
- Python / uv（硬约束）：
  - 用 **`uv run`**，不用裸 `python` / `pip`（除非用户明确要求）。
  - **唯一项目环境**在 `scripts/`：`pyproject.toml` + `uv.lock`；本地解释器为 `scripts/.venv`（`uv sync --project scripts`）。
  - **禁止**在仓库顶层再建 `.venv` 或顶层 `pyproject.toml`（避免与 `scripts/` 双环境、双版本漂移）。
  - 推荐：`uv run --project scripts <script>.py ...`；带 PEP 723 内联依赖的脚本仍可 `uv run scripts/<script>.py` 独立跑。
  - IDE / 语言服务解释器应指向 `scripts\.venv\Scripts\python.exe`。
  - 增删依赖：在 `scripts/` 下 `uv add` / `uv remove`，并提交更新后的 `uv.lock`。
- 大文件：规范 Markdown 可达数百万字符；优先 `rg`/定向读取，避免整文件无目的载入上下文。
- 不要提交密钥；MinerU 地址若变更，写进脚本参数或本地配置，勿写死到分析正文里当作规范内容。
- 本地临时/中间产物已在 `.gitignore`，**勿提交、勿当交付物**：`.tmp-mineru-test/`、`.work_*/`、`.convert_*/`、`*.bak`、`*.log`、`batch_report.md`、`batch_report.json`、`scripts/.venv/`。

## Agent 行为边界

- **先检索再断言**：谈某服务/API/需求时，先在对应版本 Markdown 中定位，再写进报告。
- **最小改动**：不重构无关脚本；不批量“美化”转换 Markdown。
- **不把临时目录当交付物**：结论与图表应落在 `analysis/`；转换日志与 batch 报告可删。
- **语言**：与用户及分析文档默认使用**简体中文**；规范专有名词、需求 ID、API 名保留英文原文。
- **Git**：仅在用户明确要求时提交/推送。
- **Git 提交说明（PowerShell）**：本仓库默认 **Windows PowerShell 5.1**（`powershell.exe`）。写 `git commit` 时**禁止**套用 bash heredoc（`$(cat <<'EOF' … EOF)`），结束标记 `EOF` 会被写进提交说明。单行用 `git commit -m "…"`；多行用 PowerShell here-string，结束 `"@` 必须单独成行，正文里不要写 `EOF`：

```powershell
git commit -m @"
Short subject line.

(Optional) body explaining why.

(Optional) Co-authored-by: Cursor <cursoragent@cursor.com>
"@
```

## 快速自检

改完分析或脚本后自问：

1. 引用的版本与路径是否正确（AUTOSAR PDF 在 `autosar/dm/autosar/`，ISO 在 `iso/`，Markdown 在 `markdown/`；0x29 报告在 `analysis/UDS_0x29/`）？  
2. 是否区分了“脚本统计结果”与“经 Change History 核实的结论”？AP 演进脚本未覆盖 CP DCM。  
3. 是否误改了 `markdown/` 或 PDF？是否误提交了 `.convert_*` / `batch_*` / `.venv`？是否对默认 `autosar/` 整目录转换（会覆盖各 stem 的 `.raw.md`）？  
4. Python 是否走 `uv run --project scripts`，且未在顶层重建 `.venv`？`-PostProcess` 必须带 `--project`。  
5. 新结论是否链回已有演进/五大方向/SOVD/0x29 文档？AP 与 CP、APCE 与 ACR 是否写混？  

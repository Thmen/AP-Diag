# ISO 14229-1:2020 中文译文维护规范（viewer）

本目录是 `viewer` 阅读器为 ISO 14229-1:2020 维护的中文翻译记忆库，`build` 把译文写进数据集 `viewer/public/data/ISO_14229-1-2020/` 的中文字段（与英文同记录）。
**禁止机翻**：逐段人工翻译，准确表述英文原文信息；不增删技术内容。

> 每份规范一个记忆库：`viewer/i18n/<规范 id>/`（另一位是 `ISO_13400-2-2019` DoIP）。块键（如 `10.2#3`）在不同规范间会重复且含义不同，不要跨目录复用条目。工作流、条目格式与审阅流程对两份规范通用，命令行加 `--spec <规范 id>` 指向目标规范；**术语以各目录的指南为准**（DoIP 另有其专属约定，如 `generic DoIP header` 作“通用 DoIP 报文头”、`payload` 作“负载”）。

## 工作流

```powershell
# 1. 导出待译原文（只读参考，gitignore）
uv run --project scripts scripts/build_iso_viewer_i18n.py export 10.4        # → viewer/i18n/ISO_14229-1-2020/_src/10.4.md
# 2. 在 viewer/i18n/ISO_14229-1-2020/blocks/<章节>.md 写译文
# 3. 校验
uv run --project scripts scripts/build_iso_viewer_i18n.py build
```

多人或多个代理**并行翻译**时：不要运行 `stamp`（会改写 blocks/ 下所有文件），每人只写自己负责的 blocks 文件，也不要改 `titles.tsv` / `captions.tsv` / `terms.tsv` / `nrcs.tsv`，除非任务明确要求。单人审阅、修订时可以运行 `stamp` 和修改 tsv，见下文“审阅与修订”。

## 译文条目格式

导出文件中每块形如：

```
@@ 10.4.1#3 1a2b3c4d text
<英文原文>
```

译文文件中写成（第一行只保留 `@@ 键 指纹`，去掉 `text` / `table` / `(done)` 等后缀）：

```
@@ 10.4.1#3 1a2b3c4d
<中文 Markdown>

```

- 指纹必须原样复制，用于检测原文变更。
- 正文只写 `=` 表示原样沿用英文（伪代码、纯字节转储、参考文献条目等）。
- 图片块与纯图题块不会导出，不必处理；图/表标题已在 `captions.tsv` 统一翻译。
- 表格块：**不要**写开头的 `<p class="caption" ...>Table N — ...</p>` 行（构建时自动补回）；直接写译后的 `<table>…</table>` 或 Markdown 表格，保留 rowspan/colspan 结构，翻译表头和描述性单元格；参数名、Mnemonic、Cvt（M/U/C）、十六进制值保持原样。

## 翻译约定（与已有译文、`autosar/dm/analysis/UDS_0x29/` 摘译一致）

| 英文 | 中文 |
|------|------|
| server / client / tester | 服务端 / 客户端 / 诊断仪 |
| test equipment | 测试设备（与 `tester` 区分；`external test equipment` 作“外部测试设备”） |
| request / positive response / negative response | 请求 / 正响应 / 负响应 |
| positive / negative confirmation (service primitive) | 正确认 / 负确认 |
| negative response code (NRC) | 负响应码（NRC） |
| service identifier (SID) | 服务标识符（SID） |
| SubFunction / data-parameter | 子服务 / 数据参数（`SubFunction = xxx` 这类参数名、`SubFunctionNotSupported` 等 NRC 名、取值名保留英文） |
| diagnostic session / default session | 诊断会话 / 默认会话 |
| physical / functional addressing | 物理寻址 / 功能寻址 |
| security / safety | 安全 / 安全（safety）——两者均译“安全”。`safety` 侧的既有搭配保留：安全系统、失效安全反应、安全气囊、安全危害、安全裕量；`safety` 与 `security` 同句并列时加括注区分，如“安全（security）、排放或安全（safety）原因” |
| functional unit | 功能单元 |
| message flow example | 消息流示例 |
| record / routine / data identifier | 记录 / 例程 / 数据标识符 |
| boot software / programming | 引导软件 / 编程 |
| non-volatile memory | 非易失性存储器（NVM）；`non-volatile server memory` 作“服务端非易失性存储器” |
| vehicle manufacturer / system supplier | 车辆制造商 / 系统供应商 |
| shall / should / may / can | 应 / 宜 / 可 / 能（按 ISO 助动词语义） |
| NOTE / EXAMPLE / IMPORTANT — | 注： / 示例： / 重要—— |
| Message direction / Message type / client → server | 消息方向 / 消息类型 / 客户端 → 服务端 |
| A_Data byte / Parameter Name / Byte value / Mnemonic | A_Data 字节 / 参数名 / 字节值 / 助记符 |
| Description (all values are in hexadecimal) | 描述（所有值均为十六进制） |
| security level | 安全等级 |
| scaling | 缩放 |
| operation cycle | 操作周期 |

- 保留英文：服务名（DiagnosticSessionControl）、SubFunction 名（`SubFunction = xxx` 的取值、`SubFunctionNotSupported` 等 NRC 名）、参数名（camelCase）、Mnemonic、NRC 名、DTC 状态位名、DID 名、标准编号。
- 十六进制保持 `XX₁₆` 写法（原文已规范化）。
- 交叉引用自然书写为“表 23”“图 7”“附录 A”“见 8.7”“（3.18）”，构建时自动加链接。
- 列表保持原样式（`—`、`a)`、`1)`）；粗体 `**…**` 保留。
- MinerU 噪声：只修正能从上下文/表结构确定的错误（粘连单词、错位单元格）；原文被截断时，翻译已有部分并注明“（转换文本截断，详见 PDF）”，不要臆造内容。

风格参考：`blocks/08.md`、`blocks/10.2.md`。

## 审阅与修订

### 要改的文件

| 内容 | 文件 | 说明 |
|------|------|------|
| 正文段落、表格 | `blocks/*.md` | 只改 `@@` 行下面的中文；`@@` 行的键和指纹不要动 |
| 章节标题 | `titles.tsv` | 句式模板，改一条会影响所有同句式标题 |
| 表 / 图标题 | `captions.tsv` | 同上 |
| 术语悬浮释义 | `terms.tsv` | `术语 => 中文名 => 中文定义` |
| NRC 中文名 | `nrcs.tsv` | NRC 名本身保留英文 |

`viewer/public/data/` 下的数据集是构建产物，**不要手改**；改了下次构建会被覆盖。它可以直接打开，对照 `en` / `zh` 字段查看构建结果。

### 流程

1. **对照审阅**：在阅读器切到“对照”模式逐段比对；拿不准时点段落左侧 `⇥` 在 PDF 中定位原文。
2. **定位条目**：点段落左侧 `#`，面板显示条目键（如 `10.2.1#7`）、原文指纹、译文状态、审阅状态和所在文件；可复制条目头或 `rg` 定位命令。
3. **修改**：在对应文件里改中文，遵守本文件的术语表和翻译约定。
4. **标记已审**：在该条目的 `@@` 行末追加审阅标记：

   ```
   @@ 10.2.1#7 0f976576 reviewed=张三@2026-11-28
   ```

   标记格式为 `reviewed=<姓名或工号>@<YYYY-MM-DD>`，不含空格。审阅后又改了译文、需要别人复审时，删除该标记。
5. **登记原文问题**：发现 ISO 原文本身的问题（笔误、表内矛盾）或 MinerU 转换问题，登记到 [`ISSUES.md`](ISSUES.md)；译文照原文译，不擅自改原意。
6. **术语决议**：新术语或有争议的译法，先在上面的术语表补一行决议，再全局替换。替换后用 `rg` 确认旧写法已清零。
7. **构建校验**：

   ```powershell
   uv run --project scripts scripts/build_iso_viewer_i18n.py build
   ```

   要求 `stale: 0`、`duplicates: 0`，且没有 `unknown keys`。页脚和 `#` 面板会显示已审数量和状态。
8. **提交**：一次提交对应一个审阅批次，提交说明写清审阅范围（如“审阅 10.2、10.4 译文”）。

### 原文更新后的修订

数据集重建（PDF / Markdown 有变化）后，原文变了的块会在 `build` 输出里列为 stale，阅读器里显示“原文已变更，译文过期”，并回退为英文。处理步骤：

1. `export <章节>` 查看新原文，修改译文；
2. 删除该条目 `@@` 行里的旧指纹（保留键），单人操作时运行 `stamp` 写入新指纹；
3. 原文变了，原有的审阅结论不再成立，同时删除 `reviewed=` 标记，重新审阅。

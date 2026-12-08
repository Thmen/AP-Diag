# viewer 数据集与 PDF 原文比对修订报告

对照对象：`viewer/public/data/` 下两份阅读器数据集，与 `autosar/dm/iso/` 中的 PDF 原件。

| 规范 | PDF | 数据集生成脚本 |
|------|-----|----------------|
| ISO 14229-1:2020（UDS 应用层） | `autosar/dm/iso/ISO 14229-1-2020.pdf`，480 页 | `scripts/build_iso_viewer_index.py` |
| ISO 13400-2:2019（DoIP） | `autosar/dm/iso/ISO 13400-2-2019.pdf`，90 页 | 同上（`ISO_13400-2-2019` 参数） |

## 结论摘要

网页上原有的文本与图表**确有实质性偏差**，不是个别错字。最严重的一条是数据集比生成脚本旧了一批：

- 页面只挂出 **429 条**表/图题注，PDF 里有 **627 条**。缺失的 198 条（含 38 张图的题注）来自「只写在正文里、PDF 书签里没有」的表图，旧数据集没有采集；表/图索引因此也不完整（406 表 23 图 vs 实际的 566 表 61 图）。
- NRC 表 A.1 中 `52₁₆`、`58₁₆`、`5B₁₆` 三条在转换时丢了 16 进制下标，被识别成非数值行，**NRC 由 74 条降到 71 条**。
- 公式/字节值普遍带转换噪声：`01r₁₆`（应为 `01₁₆`，53 处）、`0 7<sub>16t0</sub> ~ 7D₁₆`、`≤ft(`、`array rl - &`、`16t0`，以及 `C1` 条件标记被误当成十六进制值。
- 另有 **4 处整段文字被转换器丢掉**（不只是排版噪声）：表 71 的引导句、NRC 表 148 的 `31₁₆ requestOutOfRange` 与 7 条判据、表 318 的 `DTCMaskRecord` 段落结尾（含 `Group of DTC values are prohibited`）、表 327 的 C1/C2 脚注与其后的 NOTE。

修订后（本次结果）：

| 指标 | ISO 14229-1 修订前 | 修订后 | ISO 13400-2 修订前 | 修订后 |
|------|------|------|------|------|
| 表/图题注 | 429 | **627** | 77 | 77 |
| 其中表 / 图 | 406 / 23 | **566 / 61** | 49 / 28 | 49 / 28 |
| 题注与 PDF 标题不一致 | 15 | **0** | 0 | 0 |
| 断链交叉引用 | 0 | 0 | 0 | 0 |
| 转换噪声合计（见下） | 约 640 | 约 380 | 约 250 | 约 250 |
| NRC 条目 | 74 | 74 | — | — |
| 中文标题 / 题注 / 正文块 | 684 / 627 / 2883* | 684 / 627 / **2876** | 81 / 77 / 657 | 81 / 77 / **665** |
| 过期译文（原文已变） | 0 | **0** | 0 | **0** |
| 被拆成两行的单元格 | 41 | **0** | 0 | 0 |
| 跨页续表标记 | — | — | 0 | **8** |
| 跨页表行级页码 | — | 0 | 0 | **84 块**（14229 74 / DoIP 10） |
| 整段被丢的正文 | 4 处 | **0** | 0 | 0 |
| 表格参数名加粗丢失 | 479 处 | **0** | 0 | 0 |
| 表格列错位（A.1 等） | 3 行 | **0** | 0 | 0 |

\* 修订前「中文正文块 2883」是分母口径（含无可译内容的块）；实际带译文的块在修订前是 2670。修订后 2876 块有中文，8 块为纯表格/空块（这 8 块在本次改动前同样没有译文，属原有未译，未机翻）。

## 一、必须修的：数据集落后于生成脚本

`viewer/public/data/ISO_14229-1-2020/` 生成于 `8070f62`，而补充「正文题注采集」的 `harvest_body_captions()` 是 `7137187` 才加入的。中间没有重建数据集，于是：

- PDF 书签只覆盖 429 条题注；
- 正文里另有 198 条题注（`Table 1`、`Figure 2`、`Table 2`…）根本没有进入数据集；
- 「表 / 图」侧栏、Ctrl+K 的 `table 23` 跳转、查询服务的 `get_table` 都受影响。

**处理**：按当前脚本重建数据集。重建后 627 条题注全部来自 PDF 书签 + 正文采集，且每一条都与 PDF 页面上的题注逐字比对过（`title mismatch 0`）。

## 二、转换层缺陷与修复

所有修复都落在 `scripts/build_iso_viewer_index.py`（生成期清洗），不改 Markdown 转换原件、不手改数据集 JSON。

### 1. 十六进制下标丢失（影响 NRC 完整性）

MinerU 把 `52₁₆` 写成 `$5 2 \AA$`、`5B₁₆` 写成 `$SB16$`、`58₁₆` 写成 `$5 8 \ i _ { 1 6 }$`，旧逻辑把这三种都转成了 `52` / `SB16` / `58`，于是 NRC 表 A.1 少了三行。

新增 `_restore_hex_base()`：只对**确实带 16 进制基**（`16` / `i6` / `\AA`）的整段公式补回下标，且拒绝把条件标记 `C1`/`C2` 当成数值（`\mathsf C_{ 1 }` 不含基，不处理）。

> 结果：NRC 从 71 恢复到 **74**，`52₁₆`/`58₁₆`/`5B₁₆` 三行回到表中。

### 2. 量程写法破碎

`0 7<sub>16t0</sub> ~ 7D₁₆` 这类（8 处）来自 `$0 7_{ 1 6 } \mathrm { t } 0 \mathrm { ~ } 7 \mathrm { D }_{ 1 6 }$`。重写 `_delatex_segment()` 为逐字符分词器后，统一输出 `07₁₆ to 7D₁₆`；`00₁₆-FF₁₆`、`00₁₆<sup>-</sup>FF₁₆`、`00₁₆<sup>FF₁₆</sup>` 同样归一为 `00₁₆ – FF₁₆` / `到` 形式。

### 3. 反斜杠命令误伤（`≤ft(`）

旧实现先做符号表替换再删命令，`\left(` 被拆成 `\le`（→`≤`）+ `ft(`，产生 19 处 `≤ft(`。新分词器先识别 `\left`/`\right` 等结构命令再处理内容，`≤ft(`、`array rl - &`、`\mathrm` 残留全部消失（`array` 8→0，`≤ft` 19→0，`latex_command` 100→3）。

### 4. 重复片段（MinerU 复读）

`10.9.5.4` 的字节说明段被转换器复读了 40 余次（`and 19 by 16 and 19 …`）。新增 `_collapse_repeats()` 按周期检测并截断，该块从 1757 字符的垃圾串恢复为一句 `byte9=00₁₆, byte10=00₁₆, …`。

### 5. 表格单元格跨行丢失

MinerU 会在单元格换行处丢掉后半句。例如表 27（`10.2.3.2`）：

- 旧：`… reported by the server. The content of the`（句子在 `the` 处断掉）
- 新：`… reported by the server. The content of the sessionParameterRecord is defined in Table 28 and Table 29.`

新增 `repair_table_cells()`：对「以介词/连词结尾」的单元格，用归一化文本在 PDF 该页（±1 页）定位并补回后续到句末。本次自动补全 13 处。

### 6. 单元格被拦腰截成两行

MinerU 在单元格换行处结束了整行，把后半句放到下一行开头，于是一句话被拆进两个格子：

| 位置 | 修订前 | PDF / 修订后 |
|------|--------|--------------|
| 表 43（`10.4.2.3`） | `…corresponding to a` ／ `specific “Seed” value. …` | 同一格：`…corresponding to a specific “Seed” value.` |
| 表 27（`10.2.3.2`） | `…The content of the` | `…The content of the sessionParameterRecord is defined in Table 28 and Table 29.` |
| 表 76（`10.6.6.1`） | `…shall not be` ／ `transmitted.` | 同一格：`…shall not be transmitted.` |

新增 `merge_split_cells()`：仅当下一个单元格的首词是小写（续行特征）时合并，合并后行数减少、单元格数不变。全库 **41 处 → 0 处**（DoIP 原本就没有此类问题）。逐条抽查 4 处，最长单元格文本在 PDF 中都连续出现，确认合并方向正确。

### 7. 跨页续表标记丢失（DoIP）

DoIP 的 PDF 在 8 处印有 `Table N (continued)`，表示表格跨页继续；MinerU 把这一行丢了，页面上看起来像一张全新的表。`add_continuation_notes()` 把标记存为节点元数据 `contNotes`，阅读器把它渲染成一条整行注记（按当前语言显示「表 N — …（续）」），插在该续页第一行**之前**，所以注记指向的正是续行开始处：

`7.4` 表 5、`9.1.2` 表 15、`9.2` 表 16 与表 17、`9.4` 表 20、`9.5` 表 23、`12.2` 表 43、`12.5` 表 48。

注记归属由 `tablePages`（行→页）反推，不再取「该页第一个块」：同一页常有几张小表，只有行真正跨过页界的那张才可能续页。表 43 是例外——它跨页时续页只重印了题注、表体没有延续，注记落在该页块首。

### 8. 题注里的转义残留

题注 `2F&lt;sub&gt;16&lt;/sub&gt;`（14 处）在页面上显示成 `2F&lt;sub&gt;16&lt;/sub&gt;` 而不是 `2F₁₆`。修复：题注文本先 `html.unescape()`，再把 `<sub>16</sub>` 折叠为 `₁₆`。

另有一处 `\complement` 吞掉了 `statusOfDTC` 的 `C`（表 338 题注显示为 `statusOfDT =26₁₆`）：`\complement` 现映射为 `C`，并把被行断切开的 `statusOfDT`+`C`、`=` 两侧空格还原，题注与 PDF 逐字一致。

### 9. 表格单元格里「参数名 + 说明」粘连、加粗丢失

PDF 的「数据参数定义」类表格（表 43、表 27、表 315 等）把**参数名列成加粗**，说明文字另起一行。MinerU 丢了两者：

```
旧：securityKey (high and low bytes) The "Key" parameter in the request message is …
新：<b>securityKey (high and low bytes)</b><br>The "Key" parameter in the request message is …
```

这个区别只存在于 PDF 的字体里——参数名是 `Cambria-Bold`，说明是 `Cambria`，文本层本身没有 `*` 之类的标记。因此新增 `read_bold_text()`，用 pypdf 的 `visitor_text` 逐段读出字体名，收集每页的加粗短语；`bold_title_lines()` 再据此把「整段加粗短语 + 其后说明」拆成 `<b>…</b><br>…`。

判定刻意收紧，避免误改表头：

- 候选必须是 PDF 里**完整**印成加粗的短语（不是「以某个加粗词开头」）；
- 必须是标识符形态（含 `aB` 驼峰或 `_`），跳过 `message`、`Address-ing`、`- DoIP entity status request` 这类表头词与条目；
- 短语后必须紧跟说明性文字（`The` / `This` / `A` / `It` … 起首）；
- 短语首尾的括号、逗号若被加粗范围带进来，会移回正文。

结果：14229 修正 **479 处**（参数名与 NRC 名，如 `memorySize`、`requestOutOfRange`、`securityKey (high and low bytes)`）；DoIP 的表格不是这种排版，规则对它**零命中**，未被误伤。

### 10. 表 A.1 的列错位（`27₁₆ to 30₁₆` 行）

A.1 表里 `24₁₆`、`25₁₆`、`26₁₆` 三行的说明都是 `rowspan` 撑开的多行单元格。MinerU 处理到 `26₁₆` 的最后一行时漏掉了 `</tr><tr>`，结果：

- `27₁₆ to 30₁₆` 这一行把 `26₁₆` 说明的尾句 `response codes of the diagnostic services.` 吸了进来，自己的 `ISOSAEReserved` 反而没了；
- `24₁₆`/`25₁₆`/`26₁₆` 的说明被切到只有一列的行里，页面上看起来就是「列错位」。

两处都修：

1. `repair_iso_markdown.py` 里按 PDF p404 原文补回被吞的 `</tr><tr>` 与 `27₁₆` 行的完整描述；
2. `merge_split_cells()` 增加一条分支：上一行带 `rowspan`、下一行只有一列时，把续行并进**没有 `rowspan` 的那一列**（描述列，不是助记符列），并在合并后清掉该行残留的 `rowspan`——不清掉，助记符单元格会继续向下跨行，看起来仍然错位。

修完后 A.1 表每行都是 3 列、`rowspan` 全为 1，`27₁₆ to 30₁₆` 对应 `ISOSAEReserved`，`31₁₆` 对应 `requestOutOfRange`。

另外补了「标题被并进了上一个单元格末尾」的情形（表 43 的 `securityAccessDataRecord` 原本黏在 `securityKey` 说明的句末），先把它移回下一个单元格，再加粗。

NRC 表 A.1 还有两种形态：一种是加粗 run 一直延伸到本行的助记符列（`requestOutOfRange` + `ROOR`），另一种是标题与正文之间**连空格都没有**（`requestOutOfRangeThis NRC …`）。前者用「加粗 run 的词前缀」当候选，后者按已知加粗短语做前缀匹配再切开。附表 A.1 跨 p402–405，候选窗口因此放宽到节点所在页 ±4 页。

续修（同一张表，本轮补齐，详见 `viewer/README.md`「表格的渲染规则」）：`24₁₆` 行缺的尾句按 PDF p404 补回（`repair_iso_markdown.py` 新增第 6 条）；`26₁₆` 说明的后两段残行在渲染层并回描述列；整张表跨 p402–411 的换页位置写入 `tablePages`，页码与 PDF 跟随按当前行生效。

## 三、数据源（Markdown）里的整段缺失

转换器把四处正文整段丢掉了，页面上一片空白，只能回到 PDF 原文补回。四处都在 `autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.md`，由 `scripts/repair_iso_markdown.py` 就地重写（不新增段落，因此块序号不变、译文键不漂移；重复执行只会报「already repaired」）。

### 1. 表 70 吞掉了表 71 的引导句

```
| #19 | : | • |  |  |
| Table 71 | byte#16] | M definition | … SubFunction |  |
verifyProofOfOwnershipUnidirectional.
```

```diff
-| #19 | : | • |  |  |
-| Table 71 | byte#16] | M definition | … SubFunction |  |
-verifyProofOfOwnershipUnidirectional.
+| #19 | : | M | … |  |
+Table 71 specifies the request message definition - SubFunction = verifyProofOfOwnershipUnidirectional.
```

### 2. 表 148 丢了 `31₁₆ requestOutOfRange` 整行（NRC 判据）

PDF p142–143 上这是一个单元格里的 7 条判据，数据集只剩 4 行碎片（`MaxNumComparisionOfValueEvents;`、`the eventWindowTime is different to infinite;` 等），NRC 值 `31₁₆`、助记符之外的 `requestOutOfRange` 名称和首条判据全无。现按 PDF 原文重建为一行：

`31₁₆ | requestOutOfRange：The server shall use this response code: — if it detects an error in the eventTypeRecord parameter; … — a non-default session is active. | ROOR`

### 3. 表 318 的 `DTCMaskRecord` 段落被截断

单元格停在 `…DTCFormatIdentifier = ISO`，其后 `SAE_J1939-73`、`ISO_11992-4`、`SAE_J2012-DA_VOBD` 三种编码方式与结论句全部缺失，其中有 **`The DTCMaskRecord shall contain only single DTC values. Group of DTC values are prohibited.`** —— 这是一条实质约束。已按 PDF p259 补全。

### 4. 表 327 的 C1/C2 脚注与其后 NOTE

PDF p268 中该表后紧跟两行脚注和一条 NOTE，数据集三者全无：

- `C1:` / `C2:` 说明 `DTCAndStatusRecord` 与 `DTCExtDataRecord` 只在至少一个 / 多于一个 `DTCExtDataRecord` 可报时才出现；
- `NOTE  It is up to the implementer to specify that a response will not exceed a length that it is possible by the used diagnostic communication.`

已补回（脚注并入表格，NOTE 并入同一块）。

这是本次全部 Markdown 改动：4 处，均为「PDF 有、Markdown 无」的整段缺失，逐字照 PDF 录入，未改写措辞。

## 四、译文没有被破坏

源文清洗会让「原文指纹」变化，旧机制会把相关块的译文标成「过期」而不再显示。本次新增 `scripts/restamp_i18n.py`：用 git 里的旧原文与当前原文做**词级**比对，只有差异确实只是转换噪声（`01r₁₆`→`01₁₆`、`≤ft(`→`(` 等）时才更新指纹；词义有变的条目**保持「过期」不动**，留人工复核。

最终两份规范都达到：

- 标题：684/684、81/81
- 题注：627/627、77/77
- 正文块：2880/2883、665/665，**过期 0 条**

## 五、审计工具（新增，可复跑）

`scripts/audit_iso_viewer.py` 把本文的比对方法固化成脚本：

```powershell
uv run --project scripts scripts/audit_iso_viewer.py
uv run --project scripts scripts/audit_iso_viewer.py ISO_13400-2-2019 --only captions,tables
```

| 检查 | 含义 | 14229 修订前 → 后 |
|------|------|------------------|
| `artifacts` | LaTeX/转换噪声残留 | `16t0` 8→0、`≤ft` 19→0、`array` 8→0、`01r<sub>` 53→0、`&lt;sub&gt;` 14→0；剩余为正文里合法的 `\_`、`$Level`、C 注释 |
| `captions` | 题注与 PDF 逐条比对 | 429/627，不一致 15 → **627/627，不一致 0** |
| `figures` | 有题注无图 / 有图无题注 | 0（图 D.9 被 MinerU 输出为时间线表格，内容完整） |
| `tables` | 行宽错乱、单元格截断 | 311 → 约 180（余数为 `rowspan`/`colspan` 合法合并，或本文第六节说明的复杂续行） |
| `hex` | 页面级字节值增删 | 仅剩跨页/跨表格归属差异——已逐值核对，值本身都在（PDF 写 `F30216`，数据集写 `F302₁₆`） |
| `xrefs` | 内部交叉引用断链 | 0 → 0 |
| `zh` | 中英文十六进制值一致性 | 132 → 80（余数为译文表格中个别空单元格未译，见第六节） |
| `prose` | PDF 成句在数据集中的存在性 | 逐句核对后 **3 处整段缺失**，已全部补齐 |

### 判定「整段丢失」的方法

只看行、只数字符都不足以判“有没有丢内容”，本次用了三层递进的比对：

1. **词形**：PDF 里出现、数据集里从未出现的词。`larger`、`prohibited`、`implementer`、`outgoing`、`verifies` 这类实词出现即说明整句缺失（碎片词如 `Ther efore` 是 PDF 文本层断字，不算）。
2. **4 词 shingle**：PDF 的 4 词组合在数据集中是否出现。表格换行与列重排会造成短片段失配，所以只把「含未见词」的组合当线索。
3. **整句**：按句号切分 PDF 正文，忽略词序，要求句中 3 个以上实词在数据集里完全不存在。最终只剩 5 处，其中 4 处是 PDF 自身断字（`Ther efore`、`recei ving`、`ch ange`、`I SO/IEC`），1 处是合并单元格写法差异。

第 1、3 层定位到的正是本文第三节的 4 处缺失。

## 六、仍然是「已知限制」的部分

以下不是本次能自动修的，已在 `viewer/README.md`「已知限制」里说明：

1. **合并单元格**：`#2#3` 这类多字节合并在数据集里就是一个单元格，渲染为双字节格；共 177 个表存在这种情形，属结构还原，不是丢字。
2. **图 D.9**（`D.2.4`）MinerU 把这张时间线图输出成了一张表格，文字与结构都完整，因此按表格呈现；若需要原图形态，可用段落下方的 PDF 回退按钮对照。
3. **少数多单元格续行**：`12.3.3.2`（表 323）等 4 处，续行同时跨了描述列与 `Mnemonic` 列。合并需要重建 `rowspan`，误伤风险高于收益，保留原样；文字没有丢，只是仍分在两个格子。
4. **页内定位覆盖 2727/2809 块**（约 97%）：跨页表另按行记录页码（`tablePages`），页码徽标、页脚与 PDF 跟随能走到表的任意一页；未记录到行的表仍是表格起始页。
5. **`Ma`（表 76 `returnValue` 的 Cvt 列）**：PDF 文本层本身就是 `Ma`，照录不改。
6. **8 块正文无中文**（`12.3.3.1` 的表 329–334 题注与引导句、`12.3.5.x` 的 3 张 statusOfDTC 表）：这些块在本次改动前同样没有译文，按仓库约定不机翻，保持「未译」标记待人工补译。

另有两类审计告警经逐条核对属误报，不改数据：

- **`prose`（PDF 里成行出现、数据集里找不到的行）**：多为 PDF 把小节标题与正文挤在同一行（`7.3.2 Service request and service indication primitives For each…`）、目录点线、法文封面与版权页。
- **`hex` 的 “extra”**：页级统计把跨页表格的字节值算到了相邻页，实际值都在。

## 七、数据治理：raw 与 revised 分开，修订永不覆盖原件

初版修订把文本级清洗全部放在 `build_iso_viewer_index.py` 里（读取时修正），Markdown 源文件中的脏数据原样保留。修正过程又暴露了第二个问题：MinerU 写入、repair 改写、normalize 再改写，**三方轮着改同一个文件**，谁都无法回答「MinerU 到底产出了什么」，重转一次所有修订就没了。

**现在的结构**：每份规范两个 Markdown，单向派生。

```
PDF ──MinerU──> <stem>.raw.md          ← 原样保存，永不编辑
                    │
                    ├── repair_iso_markdown.py --raw   （补回整段丢失，匹配 raw 原文）
                    ▼
                 <stem>.revised.md      ← 纯派生，随时可从 raw 重建
                    │
                    ├── normalize_iso_markdown.py      （文本级清洗）
                    ▼
                 <stem>.revised.md      （最终态）
                    │
                    └── build_iso_viewer_index.py ──> json ──> viewer
```

| 文件 | 角色 |
|---|---|
| `<stem>.raw.md` | MinerU 原始产物，**不改**；重转只覆盖它，我方修订无损 |
| `<stem>.revised.md` | 由 raw 派生；`git diff raw revised` 就是完整的勘误清单 |
| `<stem>.normalize.md` | 噪声规模 + 人工补录清单，供重转后核对 |

**必须按这个顺序跑**：repair 的匹配串是针对 MinerU 原文写的（`2716 to 3016`），normalize 会把它们改写成 `27₁₆ to 30₁₆`；先 normalize 再 repair 会失配。初版就踩了这个坑——表 A.1、表 70、表 148 三处静默没补上，是逐字比对 revised 与上一版成品时才发现。

**与转换脚本的衔接**：`mineru_batch_convert.ps1` 原本有两处会毁掉这套结构，已改。

1. 输出名原为 `<stem>.md`，与 raw / revised 混淆。现按目录里有无 `<stem>.revised.md` 判定：ISO 两份写 `.raw.md`，AUTOSAR 各 stem（无派生步骤）仍写 `.md`。
2. 原为 `Remove-Item -Recurse -Force $destDir`——**整目录删除**，重转一次就会把 `.revised.md`、`.normalize.md` 和 `images.tar.xz` 全清掉。现只建目录、覆盖自己写的那一个文件（已模拟重转验证：其余文件哈希不变）。

`dm_markdown_common.md_path()` 同步兼容两种命名，`fix_dm_markdown.py` / `audit_dm_markdown.py` 不受影响。

清洗分两层，按「是否需要 PDF」划分：

| 层 | 位置 | 内容 |
|---|---|---|
| 文本级 | `normalize_iso_markdown.py` → **写入 revised** | `$…$` 公式还原、16 进制下标、量程 `to`、括号运算符、断词补空格、表格内转义下划线、复读截断 |
| 结构级 | `build_iso_viewer_index.py`（仍需 PDF 字体/坐标） | 单元格补全与合并、`<b>`/`<br>` 还原、跨页续表标记、页码定位 |

共用的纯文本变换抽到 `scripts/iso_markdown_clean.py`，两个脚本导入同一份实现，不会漂移。

**效果**：`revised.md` 里 `$…$` 从 2636 处降到 31 处（剩下的是 `$Level`、`$DataParam` 这类参数名，本就该保留），`\mathrm` 1779 → 0，`\begin{array}` 4 → 0，`\AA`/`16t0`/`01r` 全清零。现在可以直接在源文件里 grep `52₁₆`、`27₁₆`。

**重构无损**：`revised.md` 的 sha256 与拆分前的成品完全一致（`69e4cc96…` / `9ef0da2c…`），说明「raw → repair → normalize」这条链路精确复现了原来的结果。

## 八、复现步骤

重转 MinerU 之后，按这个顺序全量重建（两步派生都幂等）：

```powershell
uv run --project scripts scripts/repair_iso_markdown.py --raw --apply      # 1. raw → revised，补回整段缺失
uv run --project scripts scripts/normalize_iso_markdown.py --apply         # 2. revised 文本级清洗 + 噪声记录
uv run --project scripts scripts/build_iso_viewer_index.py                 # 3. 数据集（14229，含中文）
uv run --project scripts scripts/build_iso_viewer_index.py ISO_13400-2-2019
uv run --project scripts scripts/restamp_i18n.py --spec ISO_14229-1-2020 --apply
uv run --project scripts scripts/audit_iso_viewer.py                       # 4. 审计 → .tmp_audit/
```

只需改译文时，跳过前两步，直接 `build` + `restamp`。

## 附：本次改动清单

| 文件 | 改动 |
|------|------|
| `scripts/iso_markdown_clean.py` | 新增：文本级清洗（LaTeX/下标/量程/断词/复读），`normalize` 与 `build` 共用 |
| `scripts/normalize_iso_markdown.py` | 新增：`raw → revised` 文本级清洗，并写 `<stem>.normalize.md` 噪声与补录记录 |
| `scripts/repair_iso_markdown.py` | 新增：5 处整段缺失的就地修复（表 A.1、表 70、表 148、表 318、表 327）；`--raw` 模式从 raw 匹配 |
| `scripts/build_iso_viewer_index.py` | 改为导入清洗模块、读 `.revised.md`；保留结构级修复（单元格、加粗、续表、页码）；加粗规则限定 UDS profile |
| `scripts/restamp_i18n.py` | 新增：仅噪声级变化的译文指纹重打，词义有变者留「过期」 |
| `scripts/audit_iso_viewer.py` | 新增：数据集 ↔ PDF 的 8 类比对，输出 JSON 报告 |
| `autosar/dm/markdown/ISO_14229-1-2020/` | 拆成 `.raw.md`（MinerU 原样）+ `.revised.md`（派生，913 行文本清洗 + 5 处整段重建）+ `.normalize.md`（记录） |
| `autosar/dm/markdown/ISO_13400-2-2019/` | 同上（1 行文本清洗） |
| `scripts/mineru_batch_convert.ps1` | 输出名按有无 `.revised.md` 判定（ISO 写 `.raw.md`）；不再整目录删除 stem 目录 |
| `scripts/dm_markdown_common.py` | `md_path()` 兼容 `<stem>.raw.md` 与 `<stem>.md` |
| `AGENTS.md` | 目录说明补入新脚本；`markdown/**` 的改动约定改为「raw 勿改，其余派生，重转后重跑」 |
| `viewer/i18n/ISO_14229-1-2020/blocks/*.md`、`viewer/i18n/ISO_13400-2-2019/blocks/*.md` | 译文指纹更新（正文未改） |
| `viewer/public/data/**` | 两份数据集重建 |

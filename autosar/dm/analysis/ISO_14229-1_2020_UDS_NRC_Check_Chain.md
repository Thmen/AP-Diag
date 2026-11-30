# ISO 14229-1:2020 UDS 服务 NRC 检查链

Supported NRC 列是各服务 *Supported negative response codes* 表。每个 SID 都有一张，它列出允许使用的 NRC，不进入检查链。

| SID | 服务 | SubFunction | Specific SID Check | 检查链 | Supported NRC |
|-----|------|-------------|--------------------|--------|---------------|
| `0x10` | DiagnosticSessionControl | 有，`diagnosticSessionType` | 无 | Figure 5 → Figure 6 | Table 30 |
| `0x11` | ECUReset | 有，`resetType` | 无 | Figure 5 → Figure 6 | Table 37 |
| `0x14` | ClearDiagnosticInformation | 无 | 有，Figure 28 | Figure 5 → Figure 28 | Table 299 |
| `0x19` | ReadDTCInformation | 有，`reportType` | 无 | Figure 5 → Figure 6 | Table 336 |
| `0x22` | ReadDataByIdentifier | 无 | 有，Figure 20 | Figure 5 → Figure 20 | Table 190 |
| `0x27` | SecurityAccess | 有，`securityAccessType` | 无 | Figure 5 → Figure 6 | Table 46 |
| `0x28` | CommunicationControl | 有，`controlType` | 无 | Figure 5 → Figure 6 | Table 58 |
| `0x29` | Authentication | 有，`authenticationTask` | 有，Figure 11 | Figure 5 → Figure 6 → Figure 11 | Table 86 |
| `0x2E` | WriteDataByIdentifier | 无 | 有，Figure 26 | Figure 5 → Figure 26 | Table 281 |
| `0x2F` | InputOutputControlByIdentifier | 无 | 有，Figure 29 | Figure 5 → Figure 29 | Table 403 |
| `0x31` | RoutineControl | 有，`routineControlType` | 有，Figure 30 | Figure 5 → Figure 30 | Table 430 |
| `0x34` | RequestDownload | 无 | 有，Figure 31 | Figure 5 → Figure 31 | Table 444 |
| `0x35` | RequestUpload | 无 | 有，Figure 32 | Figure 5 → Figure 32 | Table 449 |
| `0x36` | TransferData | 无 | 有，Figure 33 | Figure 5 → Figure 33 | Table 454 |
| `0x37` | RequestTransferExit | 无 | 有，Figure 34 | Figure 5 → Figure 34 | Table 459 |
| `0x38` | RequestFileTransfer | 无 | 有，Figure 35 | Figure 5 → Figure 35 | Table 484 |
| `0x3E` | TesterPresent | 有，`zeroSubFunction`（仅 `0x00`） | 无 | Figure 5 → Figure 6 | Table 123 |
| `0x85` | ControlDTCSetting | 有，`DTCSettingType` | 无 | Figure 5 → Figure 6 | Table 132 |

1. `0x31` 有 SubFunction，但 Figure 5 点名不进 Figure 6。子功能是否支持要看具体 `routineIdentifier`，写在 Figure 30 里，不支持时回 NRC `0x12`。
2. `0x2F` 的 `inputOutputControlParameter`、`0x38` 的 `modeOfOperation` 是数据参数，不是 SubFunction。非法值在 Figure 29 / Figure 35 里回 NRC `0x31`（requestOutOfRange），报文没有 SPRMIB。
3. `0x3E` 的 SubFunction 只有 `zeroSubFunction` = `0x00`（`0x01`–`0x7F` 为 ISOSAEReserved）。bit7 仍是 SPRMIB，所以 `3E 80` 走 Figure 6。

## 1. 目的

汇总一组常用 UDS 服务在 ISO 14229-1:2020 里的三件事：有没有 SubFunction、服务器响应检查走到哪几张图、Supported negative response codes 是哪张表。

覆盖的 SID：`0x10` `0x11` `0x14` `0x19` `0x22` `0x27` `0x28` `0x29` `0x2E` `0x2F` `0x31` `0x34` `0x35` `0x36` `0x37` `0x38` `0x3E` `0x85`。这不是第 10～16 章全部 26 个服务。SubFunction 取值见 [`ISO_14229-1_2020_UDS_Service_SubFunction_Taxonomy.md`](ISO_14229-1_2020_UDS_Service_SubFunction_Taxonomy.md)。

## 2. 方法与局限

- 权威原文：`autosar/dm/iso/ISO 14229-1-2020.pdf`（ISO 14229-1:2020，第 3 版）。
- 检索载体：`autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.md`（MinerU `parse_method=txt`）。Figure 5 / Figure 6 的框名和分叉以 PDF 图为准，正文没有把流程图写成文字。
- SubFunction 判据：各服务 `<x>.2.1` 请求表是否有 `SubFunction = [...]`，以及 `<x>.2.2` 是否写明 *This service does not use a SubFunction parameter*（`0x14` 原文是 *There are no SubFunction parameters used by this service*）。
- Specific SID Check 判据：该服务 *Supported negative response codes* 节是否写 *The evaluation sequence is documented in Figure N*。没有这句话的服务，检查图停在 Figure 6，NRC 表仍然存在，但不算下一张检查图。
- Figure 5 分叉（印页 20，图内判定原文）：*Service with SubFunction, but not SID 31₁₆?* YES 进连接符 1（Figure 6）；NO 进 *Specific SID CHECK*。脚注 2 与 Figure 6 脚注 3 都是 *refer to the response behaviour (supported negative response codes) of each service*。
- 局限：MinerU 可能丢表格行。文首汇总表的表号、Figure 号和 SubFunction 参数名已在各服务章节内交叉核对。

## 3. Figure 5 与 Figure 6

Figure 5（§8.7.2）对全部请求都执行，顺序如下。可选步和制造商/供应商步可以不实现；实现了的话，NRC 不保证对所有测试序列唯一（§8.7.2 NOTE）。

| 步 | 列 | 检查 | 失败 NRC |
|----|----|------|----------|
| 1 | 可选 | 服务器忙？（脚注 1：另一客户端的诊断任务正在进行） | `0x21` |
| 2 | 制造商/供应商 | manufacturer specific failure | `XX` |
| 3 | 强制 | SID 支持？ | `0x11` |
| 4 | 强制 | Authentication check OK？ | `0x34` |
| 5 | 强制 | 当前会话支持该 SID？ | `0x7F` |
| 6 | 可选 | SID security check OK？ | `0x33` |
| 7 | 可选 | 需要安全数据传输且 `A_Mtype ≠ secure`？ | `0x38` |
| 8 | 可选 | 需要安全数据传输且 `A_Mtype = secure`？ | `0x39` |
| 9 | 制造商/供应商 | supplier-specific failure | `XX` |
| 10 | 强制 | 有 SubFunction 且 SID 不是 `0x31`？ | 见下 |

第 10 步 YES → Figure 6。NO（没有 SubFunction，或 SID 就是 `0x31`）→ 该服务自己的 Specific SID Check 图；没有这张图时，不再有下一张检查图。

Figure 6（§8.7.3.1）只走第 10 步的 YES 分支：

| 步 | 列 | 检查 | 失败 NRC |
|----|----|------|----------|
| 1 | 强制 | 最短长度至少 2 字节（SID + SubFunction，脚注 1） | `0x13` |
| 2 | 强制 | 该 SID 是否支持此 SubFunction | `0x12` |
| 3 | 强制 | Authentication check OK？ | `0x34` |
| 4 | 强制 | 当前会话是否支持此 SubFunction | `0x7E` |
| 5 | 可选 | SubFunction security check OK？ | `0x33` |
| 6 | 可选 | 顺序是否满足（脚注 2 点名 SecurityAccess、LinkControl） | `0x24` |
| 7 | 制造商/供应商 | manufacturer/supplier specific check | `XX` |
| 8 | — | Specific SID checks（脚注 3） | 见该服务的 NRC 图或 NRC 表 |

`0x27` 的顺序检查（NRC `0x24`）在 Figure 6 第 6 步，没有单独的顺序图。

## 4. 交叉引用

- SubFunction 取值与“类子功能数据参数”：[`ISO_14229-1_2020_UDS_Service_SubFunction_Taxonomy.md`](ISO_14229-1_2020_UDS_Service_SubFunction_Taxonomy.md)
- `0x29` 报文与 APCE/ACR：[`UDS_0x29/ISO_14229-1_2020_UDS_0x29_Translation_Full_Spec.md`](UDS_0x29/ISO_14229-1_2020_UDS_0x29_Translation_Full_Spec.md)

## 5. 数据来源与版本

| 项 | 值 |
|----|----|
| 权威原文 | `autosar/dm/iso/ISO 14229-1-2020.pdf`（ISO 14229-1:2020，第 3 版） |
| 检索载体 | `autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.md` |
| 通用检查图 | Figure 5（§8.7.2，印页 20）、Figure 6（§8.7.3.1） |
| 服务 NRC 图 | Figure 11、20、26、28、29、30、31、32、33、34、35 |
| NRC 表 | Table 30、37、46、58、86、123、132、190、281、299、336、403、430、444、449、454、459、484 |

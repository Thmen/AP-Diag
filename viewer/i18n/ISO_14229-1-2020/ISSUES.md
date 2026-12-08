# ISO 14229-1:2020 原文疑点与转换问题登记

翻译、审阅中发现的问题登记在这里。译文一律照 ISO 原文翻译，不擅自改原意；转换噪声按 PDF 还原。处理完成后更新“状态”列。

- **类型**：原文 = ISO 原文本身的笔误、矛盾或引用错误；转换 = MinerU 转换丢失、错位或误识别；修正待核 = 译者已按上下文改动、需对照 PDF 确认。
- **状态**：待核 = 尚未对照 PDF 确认；已确认 = 已对照 PDF，结论写在“处理”列；不处理 = 照原文保留即可。
- **位置**：规范查询服务（`scripts/iso_kb/`）按这一列把条目随相关查询结果返回，请保持“条款号 + 表 / 图号”的写法（`10.4 表 40、表 41`、`附录 C 表 C.2`、`12.5 图 23`、`参考文献 [3]`）。

| # | 位置 | 类型 | 问题 | 当前处理 | 状态 |
|---|------|------|------|----------|------|
| 1 | 8.7.3.3 表 5 | 转换 | 最后一行情形编号重复为 i) | 译文改为 j) | 待核 |
| 2 | 10.2.3.2 表 27 | 转换 | sessionParameterRecord 描述被截断 | 译文注明“转换文本截断，见 PDF” | 待核 |
| 3 | 10.4 表 40、表 41 | 转换 | 字节值列 `0 7<sub>16t0</sub> ~ 7D₁₆`，应为 07₁₆ 至 7D₁₆ | 已有译文未核对 | 待核 |
| 4 | 10.6.2 | 原文 | proofOfOwnership 写“transmit … to the client”，按图 9 步骤 (11) 和表 68 实为客户端发往服务端 | 照原文翻译 | 不处理 |
| 5 | 10.6.6.1 表 82 后 | 原文 | 引导句写 verifyProofOfOwnershipBidirectional (Table 82)，表 82 实为 Unidirectional | 照原文翻译 | 不处理 |
| 6 | 10.6 表 96 | 原文 | 引导句写“正响应”，表内容为负响应（NRC 50₁₆） | 照原文翻译 | 不处理 |
| 7 | 10.6.8 示例 #4、#5 | 原文 | 标准号印作 ISO/IEC 7618-8，应为 7816-8 | 照原文翻译 | 不处理 |
| 8 | 10.6 表 109 | 原文 | 末两行 A_Data 编号 #390/#391 与上一行冲突；同结构的表 105 为 #391/#392 | 照原文翻译 | 不处理 |
| 9 | 10.6 表 78、表 85 | 转换 | 表 78 脚注 C、表 85 returnValue 定义被截断 | 已依据 `analysis/UDS_0x29/` 校对译本补全 | 待核 |
| 10 | 12.3.5 表 337/338/342/343 等 | 原文 | testFailedThisOperationCycle 位为 0，描述却写“DTC failed during the current operation cycle” | 照原文翻译 | 不处理 |
| 11 | 12.3.5 表 356 | 原文 | 表头写 DTCSnapshot Record Contents，内容为 DTCStoredData | 照原文翻译 | 不处理 |
| 12 | 12.3.5 表 371、表 376 | 原文 | reportType 分别写成 reportDTCBySeverityMaskRecord（09₁₆）、readSupportedDTCs，与本例 SubFunction 不符 | 照原文翻译 | 不处理 |
| 13 | 12.3.5 表 387 | 原文 | 与表 384/385 不一致：记录 05₁₆ 应为 1 字节，响应中为 4 字节；第二个 DTC 仍写 123456₁₆ | 照原文翻译 | 不处理 |
| 14 | 12.3.5 表 395 | 原文 | 最后一组字节号写成 #4 至 #7，记录名为 DTCAndStatusRecord#2 | 照原文翻译 | 不处理 |
| 15 | 12.3.5 表 396、表 397 | 原文 | FunctionalGroupIdentifier 行助记符分别为 DTCEDRN、DTCSAM，疑似错误 | 照原文翻译 | 不处理 |
| 16 | 13 表 407 等 | 修正待核 | 助记符 `IOCBLIPR` 改为 `IOCBIPR` | 已改 | 待核 |
| 17 | 13 表 416、表 420 | 修正待核 | 缺下标的 `80`、`28` 补成 80₁₆、28₁₆ | 已改 | 待核 |
| 18 | 13 表 417 | 转换 | controlState#3 之后截断，#6 起的字节值缺失；消息方向空格按正响应补“服务端 → 客户端” | 译文注明“转换文本残缺，见 PDF” | 待核 |
| 19 | 13 表 418 | 修正待核 | `03E81₆` 还原为 03E8₁₆ | 已改 | 待核 |
| 20 | 13 表 421 | 原文 | #9 写 controlState#4 = EGR Duty Cycle，助记符为 CS_5，疑为 controlState#5 | 照原文翻译 | 不处理 |
| 21 | 附录 C 表 C.2 | 原文 | unit/format 行称编码“在定义 formulaIdentifier 编码的表中规定”，应为表 C.8；packet 行“见 C.3.1”内容不符 | 照原文翻译 | 不处理 |
| 22 | 附录 C 表 C.3 | 转换 | 描述截断于“any combination of values that”，NOTE 缺失 | 已按 PDF 补全 | 待核 |
| 23 | 附录 C 表 C.7 | 转换 | 列数错乱 | 已按 PDF 重建 16 位布局 | 待核 |
| 24 | 附录 C 表 C.8 | 转换 / 原文 | Ω、µ 被识别为 W、m；3A₁₆ 行名称多出“W/m2 Intensity”；Becqerel 拼写错误 | 已按 PDF 还原符号，名称按正确含义翻译 | 待核 |
| 25 | 附录 C 表 C.9 | 原文 | 表题与内容不符（实为 scalingByteExtension 位编码）；“no exclusively”应为“not exclusively” | 按正确含义翻译 | 不处理 |
| 26 | 附录 I 表 I.2 | 转换 / 原文 | 第 5、8、10 号转换跨页拆散，脚注 i 缺失；第 10 号“Att_Cnt = 0++ for SubFunction xx”含义不清；脚注 g 漏 level；脚注 c、h 用 must | 已按 PDF 修正结构、补脚注；含义不清处照原文 | 待核 |
| 27 | 参考文献 [3] | 原文 | ISO/IEC 7618-8:2006 疑为 7816-8 | 照原文 | 不处理 |
| 28 | 参考文献 [20]、[43] | 原文 | ISO 26021-2 重复；ISO 27145-2/-3 作 VOBD，-4 作 WWH-OBD，不一致 | 照原文 | 不处理 |
| 29 | 参考文献 [48] | 原文 | SAE J1979-2 标题写成“Compliant OBDII Scan Tool”，与实际标题不符 | 照原文翻译 | 不处理 |
| 30 | 附录 J 表 J.1、表 J.2 | 原文 | 拼写错误 pirority、hadling | 按正确含义翻译 | 不处理 |
| 31 | 11.6.5.2，表 267、268、270–272 | 原文 | 标题和引导句写“DDDI F301₁₆”；DDDI 是服务 Mnemonic，动态标识符应为 DDDDI | 照原文翻译 | 不处理 |
| 32 | 11.6 表 241、242 与表 248、252 等 | 原文 | 参数名 definitionType 与示例中的 definitionMode 不一致；表 241 SubFunction 行 Mnemonic 写作“DM” | 照原文翻译 | 不处理 |
| 33 | 11.6 表 271、表 259 | 原文 | 表 271 参数为 #1、Mnemonic 为 PISDR#3/MS#3；表 259 Mnemonic 缺 #n | 照原文翻译 | 不处理 |
| 34 | 11.6 表 247、表 267 | 原文 | sourceDataIdentifier 的 byte#2 部分行未标 (LSB) | 照原文翻译 | 不处理 |
| 35 | 11.6.5.7 引言 | 原文 | “referecend”拼写错误；小节标题写 defineByAddress，正式名为 defineByMemoryAddress | 按正确含义翻译 | 不处理 |
| 36 | 11.6 表 243、250、254、255、258、269、274 | 转换 | 合并单元格、错位行、缺失字节值（如 `36 . 6`、`01r`） | 已按 PDF 重建；表 243 补出“所指定的 memorySize 无效” | 待核 |
| 37 | 12.3 表 321、322、327、329 | 转换 | C1/C2 表注、表 327 后的注缺失，C3（及表 329 的 C2/C4 后半段）截断 | 已按 PDF 补出，单元格内标“按 PDF 补出” | 待核 |
| 38 | 12.3 表 321 | 原文 | 表题写 reportSnapshotIdentification，SubFunction 名为 reportDTCSnapshotIdentification | 照原文翻译 | 不处理 |
| 39 | 12.3 表 322、329 | 原文 | A_Data 序号 #t+2、#t+3、#t+5，跳过 #t+4 | 照原文 | 不处理 |
| 40 | 12.3 表 326 | 原文 | 第二组记录助记符写成 DTCHB DTCLB DTCFT DTCFDC，应为 DTCHB DTCMB DTCLB DTCFDC | 照原文 | 不处理 |
| 41 | 12.3 表 328、330、334 | 原文 | 表 328 字节值 59、17 缺下标；表 330 缺 #t DTCExtDataRecordNumber#x 行；表 334 序号 #n-2 应为 #n-3，C2 拼写 Readines | 照原文 | 不处理 |
| 42 | 15 表 486 | 原文 | 请求示例的表头写 server → client / Response；助记符 FSUC_Bk、FSC_Bk 与 2 字节情况不符 | 照原文翻译 | 不处理 |
| 43 | 17 表 513、520 | 原文 | 表 513 “TD message-FF)” 多右括号；表 520 `07 36 03 …` 为单帧却注 TD message-FF | 照原文 | 不处理 |
| 44 | 17.4 表 505–524 | 修正待核 | CAN 报文记录表的表头与“说明”列译法为译者自定（相对时间 / CAN ID / PCI 及帧数据字节 等），仓库无先例 | 审阅时确认译法 | 待核 |
| 45 | 10.9.5.3 | 原文 | 正文 “Nn event” 应为 “No event”（图 18 图题正确） | 按正确含义翻译 | 不处理 |
| 46 | 10.9 表 160 | 原文 | eventType = onDTCStatusChange，值却为 05₁₆（对应 startResponseOnEvent） | 照原文翻译 | 不处理 |
| 47 | 10.9.5.6，表 166、167 | 原文 | 示例 #5 的正文与表 166 写作“示例 #4”，表 167 写作“示例 #1” | 照原文翻译 | 不处理 |
| 48 | 10.9 表 162、10.9.5.4 | 转换 | 公式乱码；10.9.5.4#13 “000101 1000₂” 与 “Bit#10 - Bit#14…” 挤在同一行 | 已按 PDF 重写公式；后者保留一行 | 待核 |
| 49 | 附录 A 表 A.1 | 转换 | `24₁₆` 行说明缺尾句 `…sends a negative response message with the negative response code 24₁₆ requestSequenceError.`（MinerU 在 “sends a negative response” 处截断）；`26₁₆` 说明的后两段被切成单格残行，页面上像列错位 | 已按 PDF p404 补回尾句（`repair_iso_markdown.py`）；残行在渲染层并回描述列，列宽补齐 | 已确认 |
| 50 | 附录 A 表 A.1 | 转换 | 该表跨 PDF p402–411，MinerU 输出为单个 `<table>`，块级只有一个页码，页码/页脚/PDF 跟随原先固定在 p402 | 构建时按行定位换页位置写入 `tablePages`，阅读器按当前行报页码与跟随 | 已确认 |

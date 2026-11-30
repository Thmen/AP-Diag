# ISO 14229 与 AUTOSAR：UDS `0x11` ECUReset 响应处理

主题：正响应发在复位前还是复位后、正响应报文长什么样、SPRMIB 抑制如何叠加、复位后如何补发。

## 结论

把下面第 1–4 节条款综合后的实现口径。**这几条是本文推论，不是规范原文**——对外引用请回到各节标注的条款号。

1. ISO 允许 `0x51` 发在复位前或复位后，**强烈建议复位前**，报文流示例按“先 `51` 再复位”写死。
2. AUTOSAR 把该选项配置化，且**只有** before / after 两种；AP 属性缺省即 before，CP 该参数为 mandatory。
3. `11 81`（SPRMIB=1）：不发正响应，但仍须执行复位。AP/CP 的 after-reset 条款都没写与 SPRMIB 的交叉，实现须自行把 SPRMIB 一并存入 NVM / ProgConditions，否则重启后会误发 `0x51`。例外：已发过 `0x78` 时最终响应必须发。
4. 规范中**不存在**“重启成功”的第二条 UDS 通知，只有对原请求的 `0x51`（或被抑制）。
5. `0x04` Rapid Power Shutdown 的正响应时序由 ISO Table 34 单独规定（功能启动前），不要套用 hardReset 的 after-reset 配置。
6. 先发 `0x51` 再 `ExecuteReset` 失败时，AP 明确“错误无效果”；ISO 也不定义正响应之后到复位完成之间的行为。

---

## 1. ISO 14229-1:2020

> 时序二选一、推荐复位前，是 ISO 唯一的规定；SPRMIB 与 `0x78` 例外来自通用章节，`0x11` 专章不重复。

**§10.3.1 服务描述**

> The ECUReset positive response message (if required) can be sent before or after the reset has been executed in the server(s). It is strongly recommended to send the ECUReset positive response message before the ECU reset is executed.
>
> IMPORTANT — The server and the client shall meet the request and response message behaviour as specified in 8.7.
>
> This document does not define the behaviour of the ECU from the time following the positive response message to the ECU reset request until the reset has successfully completed. It is recommended that during this time the ECU does not accept any request messages and send any response messages.

**§9.3.1 通用时序，`0x11` 为例外**

> The positive response message of a diagnostic service (if required) shall be sent after the execution of the diagnostic service. In case a diagnostic service requires a different handling (e.g. ECUReset service) then the appropriate description of when to send the positive response message can be found in the service description of the diagnostic service.

**§9.2.2 Table 11 SPRMIB**（`0x11` 带 SubFunction，故适用）

> '1' = TRUE, suppress response message (a positive response message shall not be sent …). Even if a positive response is not required (i.e. SPRMIB = true), the execution of the service shall be completely passed to keep the implementation consistent regardless of SPRMIB value.

**§8.7.3 注释**（物理/功能寻址两表后均有）

> If a negative response code RCRRP (requestCorrectlyReceivedResponsePending) is used, a final response shall be given independent of the suppressPosRspMsgIndicationBit value.

**§9.3.2 Table 17**：正响应回显 SubFunction bit6–0、bit7 置 0、SPRMIB 不回显 → 请求 `11 81` 若发正响应则为 `51 01`。

**§10.3.2 / §10.3.3 报文**

| 方向 | 字节 |
|------|------|
| 请求（Table 33） | `#1` SID `11`；`#2` SubFunction = resetType `00`–`FF` |
| 正响应（Table 35） | `#1` SID `51`；`#2` resetType echo `00`–`7F`；`#3` `powerDownTime`（**仅** SubFunction = `04`） |

**Table 34 `resetType = 04`** 自带时序，不适用 before/after 选项：

> the server shall send the positive response message prior to the start of the "rapid power shut down" function

**§10.3.5 示例**：`11 01` → `51 01`，且 “The server shall send an ECUReset positive response message before the server performs the resetType.”

---

## 2. AUTOSAR AP Diagnostics R25-11（§7.3.2.8.5）

> 把 ISO 的二选一落成 `respondToReset` 配置：缺省/before 先发 `0x51` 再 `ExecuteReset`；after 直接 `ExecuteReset`，等通道重建后再发。三条时序需求都没提 SPRMIB。

AP 语境下 ECUReset 不必影响整机，而是针对目标诊断地址实体（如 SoftwareCluster）；服务表中 `0x11` 的 Support Type = **Externally**。

| 需求 | 内容 |
|------|------|
| `[SWS_DM_00234]` | 按 ISO 14229-1 支持 `0x11` |
| `[SWS_DM_00235]` | 除 En-/DisableRapidPowerShutdown 外，调 `EcuResetRequest::RequestReset` |
| `[SWS_DM_00268]` | `RequestReset` 未抛 ApApplicationError 且 `respondToReset` **不存在或 = `respondBeforeReset`** → **复位前**发正响应 |
| `[SWS_DM_01023]` | 同上配置且已按 00268 发出正响应 → 再调 `ExecuteReset` |
| `[SWS_DM_01090]` | `respondToReset = respondAfterReset` → **不按 00268 发正响应**，直接调 `ExecuteReset` |
| `[SWS_DM_00360]` | `respondAfterReset` → 正响应在**复位后**发（`UdsTransportProtocolHandler::NotifyReestablishment` 被调用之后）；Note：该信息可用 NVM 标志保存 |
| `[SWS_DM_01347]`（及紧接 00360 的 ExecuteReset 条款） | `ExecuteReset` 返回错误 → 回对应 NRC / `0x10`，**仅当最终响应尚未发送** |
| `[SWS_DM_01022]` / `[SWS_DM_01309]` | 复位请求被接受后忽略后续 UDS 请求；`ExecuteReset` 的 Future 完成后恢复接收 |
| `[SWS_DM_01020]` / `[SWS_DM_01021]` / `[SWS_DM_01092]` | `0x04`/`0x05` 走 `EnableRapidShutdown`；`0x04` 正响应填 `SoftwareClusterDiagnosticDeploymentProps.powerDownTime` |
| `[SWS_DM_01258]` | **通用**响应处理按 ISO 14229-1，含正/负响应抑制 |
| `[SWS_DM_00368]` | 超出 P2/P2\* → NRC `0x78` |

`[SWS_DM_01014] ExecuteReset` API 说明：

> In case the parameter DiagnosticEcuResetClass.respondToReset is either not present or present and set to respondBeforeReset, a given error has no effect.

`respondAfterReset` 依赖的传输机制（§7.1 原文点名 ECU reset 为该用例候选）：`[SWS_DM_00356]` DM 请求 `NotifyReestablishment`；`[SWS_DM_00357]` 该请求仅在下一次 `Start`…`Stop` 间有效；`[SWS_DM_00358]` 通道恢复时回调 `ChannelReestablished`；`[SWS_DM_00359]` Transport 实现须**持久化**该请求以跨 DM 重启。

---

## 3. 配置元模型（AP Manifest / CP DEXT / AP SWS Annex A.126 同文）

> 枚举只有两个字面量，没有“抑制”或“不响应”这一档；属性本身可缺省。

`DiagnosticEcuResetClass.respondToReset`，类型 `DiagnosticResponseToEcuResetEnum`，multiplicity **0..1**：

> This attribute defines whether the response to the EcuReset service shall be transmitted before or after the actual reset.

字面量：`respondAfterReset`（Answer … should come after the reset）、`respondBeforeReset`（… before the reset）。属性缺省时 AP 行为由 `[SWS_DM_00268]` 定为等同 `respondBeforeReset`。

---

## 4. CP DCM R25-11 对照（非 AP 需求）

> 经典平台默认路径把“正响应 TxConfirmation”当作复位执行点，另用 `DcmResponseToEcuReset` 提供 after-reset；after-reset 靠 ProgConditions 跨复位传递，同样未写 SPRMIB。

| 需求 / 参数 | 内容 |
|-------------|------|
| `[SWS_Dcm_00373]` | 非 `0x04`/`0x05`：切 `DcmEcuReset` 模式为对应 resetType，**随后启动正响应发送** |
| `[SWS_Dcm_00594]` | 正响应的 `Dcm_TpTxConfirmation` 之后，才切 `DcmEcuReset` → `EXECUTE`（真正复位） |
| `[SWS_Dcm_00834]` | 正响应发出后，复位处理期间忽略所有后续请求 |
| `[ECUC_Dcm_01039] DcmResponseToEcuReset` | mandatory（每个 `DcmDspEcuResetRow`），仅 `BEFORE_RESET` / `AFTER_RESET` |
| `[SWS_Dcm_01423]` / `[SWS_Dcm_01424]` | `AFTER_RESET` 复位后回答；`BEFORE_RESET` 复位前回答 |
| `[SWS_Dcm_01425]` | 发起复位且 `DcmSendRespPendOnRestart = TRUE` → 复位前发 NRC `0x78` |
| §7.4.4.2 叙述 | `AFTER_RESET` 时通过 `Dcm_SetProgConditions` 置 `ResponseRequired`（**未**写 SPRMIB） |
| `[SWS_Dcm_00536]` / `[SWS_Dcm_00767]` | 启动时 `Dcm_GetProgConditions` 判断是否来自复位；ComM 报 full communication 后按 ProgConditions 中 Service Id 发响应 |
| `[SWS_Dcm_00200]` / `[SWS_Dcm_00201]` / `[SWS_Dcm_00203]` | SPRMIB=TRUE 不发正响应；mask 掉 bit7；**已 responsePending 则清除 SPRMIB** |
| `[SWS_Dcm_00818]` / `[SWS_Dcm_00589]` | `0x04`/`0x05` 走 `DcmRapidPowerShutDown`；`powerDownTime` 取 `DcmDspPowerDownTime` |

---

## 来源与局限

原文出自 `../iso/ISO 14229-1-2020.pdf`、`../autosar/AUTOSAR_AP_SWS_Diagnostics_R25-11.pdf`、`../autosar/AUTOSAR_AP_TPS_ManifestSpecification_R25-11.pdf`、`../autosar/AUTOSAR_CP_TPS_DiagnosticExtractTemplate_R25-11.pdf`、`../autosar/AUTOSAR_CP_SWS_DiagnosticCommunicationManager_R25-11.pdf`。摘录经 MinerU Markdown，表格可能粘连，结论以 PDF 为准。仓库无 ISO 14229-2（P2 定时细节）。

相关：[SubFunction 分类](./ISO_14229-1_2020_UDS_Service_SubFunction_Taxonomy.md) §4.2（`resetType` 取值表）、[五大方向](./AUTOSAR_AP_DM_R25_vs_R19_Five_Directions.md)。

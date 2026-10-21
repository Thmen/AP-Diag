# AUTOSAR R25-11 认证角色与 AccessPermission 配置笔记

> **定位**：归档对 `DiagnosticAuthRole.bitPosition`、`isDefault`、`DiagnosticAuthRoleProxy` 和 `authenticationEnabled` 的结论。运行时状态机与 API 细节仍以 [认证状态参考](./AUTOSAR_AP_DM_R25_Authentication_State_and_API_Reference.md) §4 为准；配置元类清单仍以 [DEXT / Manifest 配置清单](./AUTOSAR_AP_DM_R25_0x29_DEXT_Manifest_Config.md) §4 为准。

| 文档属性 | 值 |
|---|---|
| 文档版本 | `0.1` |
| 状态 | 讨论归档（规范结论 + 项目约束建议） |
| 基线 | AP SWS Diagnostics R25-11；CP TPS Diagnostic Extract Template R25-11；CP SWS DCM R25-11 |
| 分析日期 | 2026-10-21 |
| 不覆盖 | DAL 字节模式的构造 API、0x29 子功能报文、ACR 令牌映射 |

## 1. 目的与方法

目的：把「角色位域怎么编号、默认角色集是什么、认证门为什么比会话/安全等级多一层、JSON 应长什么样」收成一份可引用的笔记，并标明哪些是规范要求、哪些是项目约束。

方法：结论以官方 PDF 对应 Markdown 中的 ⌈⌋ 需求体和类表为准。Markdown 路径：

- `autosar/dm/markdown/AUTOSAR_AP_SWS_Diagnostics_R25-11/`
- `autosar/dm/markdown/AUTOSAR_CP_TPS_DiagnosticExtractTemplate_R25-11/`
- `autosar/dm/markdown/AUTOSAR_CP_SWS_DiagnosticCommunicationManager_R25-11/`

权威原文 PDF 在 `autosar/dm/autosar/`。下文「项目约束」不是 `constr_*`，落地时须单独实现校验。

## 2. 配置模型

服务、子功能、DID、RID 通过 `accessPermission` 引用同一个 `DiagnosticAccessPermission`。认证、会话、安全等级都挂在这个对象上，但认证多一层聚合。

```text
DiagnosticServiceInstance / DiagnosticRoutineSubfunction / DiagnosticMemoryIdentifier
  └─ accessPermission                          引用 DiagnosticAccessPermission
       ├─ authenticationEnabled                聚合 DiagnosticAuthRoleProxy（0..1）
       │    └─ authenticationRole              引用 DiagnosticAuthRole（0..*）
       │         ├─ shortName                  角色名
       │         ├─ bitPosition                0..1，位序号
       │         └─ isDefault                  0..1，Boolean
       ├─ diagnosticSession                    直接引用 DiagnosticSession（0..*）
       └─ securityLevel                        直接引用 DiagnosticSecurityLevel（0..*）
```

依据：Diagnostic Extract R25-11 Table 4.29、Table 4.33、Table 4.34。例程的有效挂载点是 `DiagnosticStartRoutine` 等子功能上的 `accessPermission`；`DiagnosticRoutineControl` 继承来的同名引用按 `[TPS_DEXT_01196]` 忽略。用户自定义故障内存另有一条不经过 `accessPermission` 的宿主：`DiagnosticMemoryDestinationUserDefined.authenticationEnabled`。

`diagnosticSession` 与 `securityLevel` 是直接的 `0..*` 引用，没有 Proxy。`[TPS_DEXT_01012]` 规定不关联任何 `DiagnosticSecurityLevel` 时，安全等级这一维始终放行。认证不能收成同样的直接引用，因为需要三态：

| 配置 | 需求 | 语义 |
|---|---|---|
| 没有 `authenticationEnabled` | `[TPS_DEXT_01188]` | 不做认证检查，服务继续处理 |
| 聚合存在 | `[TPS_DEXT_01189]` | 预计还要做进一步认证检查。本条不选择查角色还是查动态访问列表 |
| 聚合存在，没有 `authenticationRole` | `[TPS_DEXT_01190]` | 对照当前动态访问列表 |
| 聚合存在，且有 `authenticationRole` | `[TPS_DEXT_01191]` | 按引用的 `DiagnosticAuthRole` 检查 |

`[TPS_DEXT_01189]` 的原文是：`DiagnosticAccessPermission.authenticationEnabled` 上聚合了 `DiagnosticAuthRoleProxy`，即表示在该访问许可上预计通过进一步检查做认证。随后说明具体检查由 `[TPS_DEXT_01190]` 与 `[TPS_DEXT_01191]` 定义。

`authenticationEnabled` 的类型是 `DiagnosticAuthRoleProxy`，种类为聚合，多重度 `0..1`（Table 4.29）。没有 `constr_*` 允许把它定义成 `Boolean`。聚合在不在对应 `[TPS_DEXT_01188]` 与 `[TPS_DEXT_01189]`；`true`/`false` 表达不了「门已存在但没有静态角色」。

`[constr_10038]` 的检查时点包含 CP 与 AP 的 `IT_DiagDes`：被 OBD 服务或 `DiagnosticAuthentication` 子类引用的 `DiagnosticAccessPermission` 不得带这个聚合。最后一项避免 `0x29` 自身被认证角色挡住。

如何授予访问权，`[TPS_DEXT_01139]` 指向 DCM SWS。AP 的运行时写在 Diagnostics SWS 第 7.3.2.4 节，不执行 CP 的位运算需求。

| DEXT 形态 | AP 需求 | AP 行为 |
|---|---|---|
| 没有 `authenticationEnabled` | `[SWS_DM_01739]` | 不做认证检查 |
| 聚合与 `authenticationRole` 同时存在 | `[SWS_DM_01223]` | 按当前认证状态和角色做七层检查；某一层通过则跳过其余层 |
| 角色检查未通过 | `[SWS_DM_01224]`、`[SWS_DM_01225]` | 再查动态访问列表；仍失败则 UDS NRC `0x34` |
| 同上，请求来自 SOVD | `[SWS_DM_01376]` | HTTP 401，`error_code` 为 `insufficient-access-rights` |

「聚合在、角色引用为空」时，DEXT 要求只查动态访问列表。AP 的 `[SWS_DM_01223]` 只在两者同时存在时做角色检查，`[SWS_DM_01224]` 写成「`01223` 未通过之后再查」。这一中间态在 AP SWS 中没有单独的放行或拒绝句子。

AP 的 `DiagnosticAccessPermission` 另有 `sovdLock`，与 `authenticationEnabled` 并列。CP DCM 的角色检查不用这项。

## 3. `bitPosition`

`bitPosition` 是 `DiagnosticAuthRole` 上的可选 `PositiveInteger`（Table 4.34）。它规定该角色在 OEM roles-and-rights 位域中的位序号。掩码是 `2^bitPosition`。服务侧把被引用角色的这些位做或；客户端角色位域与资源位域按位与，结果大于 0 即放行。CP 的算法见 `[SWS_Dcm_01522]`、`[ECUC_Dcm_01212]`；证书中的角色整数按小端解释（`[SWS_Dcm_01521]`）。

DEXT Figure 4.13 与 DCM Figure 7.11 是同一张示例矩阵：bit 7 Development，bit 6 Production，bit 5 AfterSales，bit 4 ExtendedUser。证书字节 `0x30` 同时持有 AfterSales 与 ExtendedUser，因此能执行服务 `0x28` 和 `0x11 01`，不能执行只允许 Production 的例程 `0x5678`。

AP 的 `[SWS_DM_01223]` 比较的是角色名集合，不读 `bitPosition`。该字段仍要配置，是为了和证书角色字节、CP 的 `Dcm*Role` 掩码共用同一张 OEM 矩阵。

### 3.1 类型与个数

项目配置里，`bitPosition` 用 `uint8` 存位序号，合法范围 `0..31`。角色位域用 `uint32`（或长度为 `RoleSize` 的 `uint8` 小端数组），不要把序号本身存成掩码。

```text
mask = 1u << bitPosition

bitPosition  0  →  0x00000001
bitPosition 15  →  0x00008000
bitPosition 31  →  0x80000000
```

`uint8` 不表示最多 8 个角色。序号 `0..31` 有 32 个不同的位。个数上限来自角色字段的字节数：`DcmDspAuthenticationRoleSize` 为 1..4（`[ECUC_Dcm_01152]`），可用位数是 `8 × RoleSize`，即 8、16、24 或 32。`[SWS_Dcm_CONSTR_06088]` 要求角色值能放进这几个字节。CP 的 `DcmDspAuthenticationRow` 容器上限另为 31 个（`[ECUC_Dcm_01211]`）。AP SWS 没有「最多 8 个角色」的需求。

### 3.2 唯一性不是规范条款

Diagnostic Extract 没有 `constr_*` 要求 `bitPosition` 在同一配置集内唯一。`[ECUC_Dcm_01212]` 只规定每个 Row 有一个 `0..31` 的值，Dependency 为空。重复时 `2^n | 2^n` 仍是同一位，证书和 CP 掩码无法区分两个角色名。本仓库配置清单把「唯一」标成项目规则：`ACRCFG-TOOL-05`（`PROJECT-DECISION`）与校验规则 **V-03**。冲突时应校验失败，而不是按文件顺序保留一条。

## 4. 默认角色与运行时

| 问题 | 结论 | 依据 |
|---|---|---|
| 未认证时的角色 | 所有 `isDefault = TRUE` 的 `DiagnosticAuthRole` 组成的集合。启动状态是 `kDeAuthenticated` | `[SWS_DM_01204]`、`[SWS_DM_01205]` |
| 多个 `TRUE` | 合法，全部生效。规范没有「恰好一个」或「取配置顺序第一个」 | `[SWS_DM_01204]` 使用 Role(s)；CP `DcmDspAuthenticationDeauthenticatedRoleRef` 多重度 `1..32`（`[ECUC_Dcm_01153]`） |
| 一个 `TRUE` 都没有 | 配置合法，默认角色集为空。未认证时，做了角色检查的资源匹配失败并得到 `0x34`；没有 `authenticationEnabled` 的资源仍继续处理 | `[SWS_DM_01204]`、`[SWS_DM_01739]`、`[SWS_DM_01223]`、`[SWS_DM_01225]` |
| 认证后是否包含默认角色 | 不包含。`Authenticate()` 把当前角色替换为本次传入的集合 | `[SWS_DM_01206]` |
| 认证超时后 | 回到 `isDefault` 集合，不是清空。`[SWS_DM_01210]` 在默认会话且 `kAuthenticated`、空闲达到 `authenticationTimeout` 时把状态设为 `kDeAuthenticated`；任何进入 `kDeAuthenticated` 的转换都执行 `[SWS_DM_01212]` | `[SWS_DM_01210]`、`[SWS_DM_01211]`、`[SWS_DM_01212]` |

未认证期间，应用可以用 `OverrideDefaultRoles()` 临时换成另一组角色（`[SWS_DM_01209]`）。随后 `Authenticate()` 成功时，被覆盖的默认角色复位为 `isDefault` 集合（`[SWS_DM_01570]`）。

角色之间没有层次。资源上的 `authenticationRole` 是允许列表：客户端当前角色集与该列表有交集即放行。只认证成 `Production` 会失去仅授予 `ExtendedUser` 的权限；若业务上要保留，调用时必须同时传入两个角色名。

## 5. 项目配置约束建议

规范允许多个 `isDefault = TRUE`，也允许一个都没有。项目校验建议在配置期失败，避免和证书位域不一致，也避免空默认集把所有角色门都拒掉。

| 约束 | 规则 | 不满足时 |
|---|---|---|
| 角色名 | 同一包内 `shortName` 唯一，作为 `Authenticate()` 的字符串 | 校验失败 |
| `bitPosition` 必填 | 角色要和 OEM 位域、证书角色字节对齐时，每个角色都配置 | 校验失败 |
| `bitPosition` 唯一 | 同一 `DiagnosticContributionSet` 内不得重复 | 校验失败，不保留其中一条 |
| 位号范围 | `0 .. 8N-1`，`N` 为角色字段字节数；与 CP 互操作时 `N ≤ 4` | 校验失败 |
| `isDefault` 显式 | 每个角色都写 `true` 或 `false` | 校验失败 |
| 默认角色集 | 所有 `true` 都进入默认角色集 | 不折叠成一个 |
| 空默认集 | 默认不允许。确定未认证时不做角色放行，须显式打开 `acceptEmptyDefaultRoles` | 未打开则校验失败 |
| 引用完整 | `authenticationRole` 中的每个名字都能在角色目录中找到 | 校验失败 |

空默认集保持关闭时，未认证仍要放行的请求应把对应角色标成 `isDefault = TRUE`，并写入该资源的 `authenticationRole`。

## 6. JSON 导出

AUTOSAR 的标准载体是 ARXML，没有官方 JSON Schema。导出时保留元模型属性名：`authenticationEnabled` 是对象，不是布尔。

```json
{
  "diagnosticAuthRoles": [
    { "shortName": "ExtendedUser", "bitPosition": 4, "isDefault": true },
    { "shortName": "AfterSales", "bitPosition": 5, "isDefault": false },
    { "shortName": "Production", "bitPosition": 6, "isDefault": false }
  ],
  "diagnosticAccessPermissions": [
    {
      "shortName": "Perm_ComControl",
      "diagnosticSession": ["ExtendedSession"],
      "securityLevel": ["Level1"],
      "authenticationEnabled": {
        "authenticationRole": ["AfterSales", "ExtendedUser"]
      }
    }
  ],
  "diagnosticComControls": [
    { "shortName": "CommunicationControl", "accessPermission": "Perm_ComControl" }
  ]
}
```

| JSON | 元模型 | 语义 |
|---|---|---|
| 不写 `authenticationEnabled` | 聚合不存在 | `[TPS_DEXT_01188]` |
| `"authenticationEnabled": {}` | 聚合在，没有角色引用 | `[TPS_DEXT_01189]`、`[TPS_DEXT_01190]` |
| `"authenticationEnabled": { "authenticationRole": ["AfterSales"] }` | 聚合在，且有引用 | `[TPS_DEXT_01191]` |

`diagnosticSession` 与 `securityLevel` 用 `shortName` 字符串数组。`bitPosition` 用数字；`isDefault` 用布尔。

## 7. 尚未实现动态访问列表时

内部配置可以暂时收成与会话、安全等级相同的直接 `0..*` 引用，因为 `[TPS_DEXT_01190]` 那一态没有实现。两态约定：

| 内部配置 | 对应的标准形态 | 运行时 |
|---|---|---|
| 不写 `authenticationRole`，或列表为空 | 没有 `authenticationEnabled` | 不做认证检查 |
| 列出一个或多个角色 | 聚合存在且引用这些角色 | 有交集才放行，否则 `0x34` |

从 ARXML 导入时：没有聚合适配成空列表；聚合中有角色引用则照抄。聚合存在但 `authenticationRole` 为空的输入应拒绝，不能当成「不做认证检查」，否则与 `[TPS_DEXT_01189]`、`[TPS_DEXT_01190]` 不一致。

以后实现动态访问列表时，空列表会重新表示「只查动态访问列表」。那时再恢复「聚合是否存在」这一层。

## 8. 来源

| 主题 | 需求或类表 |
|---|---|
| 访问许可四条引用的授权语义交给 DCM | `[TPS_DEXT_01139]`、Table 4.29 |
| 认证三态 | `[TPS_DEXT_01188]`–`[TPS_DEXT_01191]`、Table 4.33 |
| 角色与位域 | `[TPS_DEXT_01154]`、Table 4.34、Figure 4.13 |
| 禁止在 OBD 与 `0x29` 上挂认证门 | `[constr_10038]` |
| 安全等级空引用即放行 | `[TPS_DEXT_01012]` |
| AP 角色检查与负响应 | `[SWS_DM_01223]`、`[SWS_DM_01224]`、`[SWS_DM_01225]`、`[SWS_DM_01739]` |
| 默认角色、替换、超时回落 | `[SWS_DM_01204]`–`[SWS_DM_01206]`、`[SWS_DM_01209]`–`[SWS_DM_01212]`、`[SWS_DM_01570]` |
| CP 位运算与角色字段长度 | `[SWS_Dcm_01521]`、`[SWS_Dcm_01522]`、`[SWS_Dcm_CONSTR_06088]`、`[ECUC_Dcm_01152]`、`[ECUC_Dcm_01153]`、`[ECUC_Dcm_01211]`、`[ECUC_Dcm_01212]` |
| 项目侧唯一性 / 默认集非空 | 配置清单 `ACRCFG-TOOL-05`、规则 V-03 |

关联文档：[认证状态与 API 参考](./AUTOSAR_AP_DM_R25_Authentication_State_and_API_Reference.md)、[DEXT / Manifest 配置清单](./AUTOSAR_AP_DM_R25_0x29_DEXT_Manifest_Config.md)、[ACR 配置项清单](./UDS_0x29_ACR_Unidirectional_Config_Item_Inventory.md)。

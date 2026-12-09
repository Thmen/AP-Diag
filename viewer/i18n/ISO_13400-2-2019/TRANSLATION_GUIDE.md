# ISO 13400-2:2019 中文译文维护规范（viewer · DoIP）

本目录是 `viewer` 阅读器为 ISO 13400-2:2019（DoIP 传输协议与网络层）维护的中文翻译记忆库，`build` 把译文写进数据集 `viewer/public/data/ISO_13400-2-2019/` 的中文字段（与英文同记录）。
**禁止机翻**：逐段人工翻译，准确表述英文原文信息；不增删技术内容。

条目格式、审阅标记（`reviewed=姓名@日期`）、`export` / `stamp` / `keys` / `build` 工作流与修订流程，与 [`../ISO_14229-1-2020/TRANSLATION_GUIDE.md`](../ISO_14229-1-2020/TRANSLATION_GUIDE.md) 完全一致。本文只补充 DoIP 专属的术语与格式约定。

块键（如 `12.5#3`）只在本文档内有意义；`ISO_14229-1-2020` 的条目不要跨目录复用。

## 命令

```powershell
uv run --project scripts scripts/build_iso_viewer_i18n.py --spec ISO_13400-2-2019 export 9 12
uv run --project scripts scripts/build_iso_viewer_i18n.py --spec ISO_13400-2-2019 keys
uv run --project scripts scripts/build_iso_viewer_i18n.py --spec ISO_13400-2-2019 build
```

`build_iso_viewer_index.py ISO_13400-2-2019` 重建数据集时会自动顺带合并本目录的译文。

## 术语约定（DoIP 特有，与 14229 不同的部分单列）

| 英文 | 中文 | 说明 |
|------|------|------|
| DoIP entity | DoIP 实体 | 不译“节点” |
| DoIP edge node | DoIP 边缘节点 | |
| DoIP gateway / DoIP node | DoIP 网关 / DoIP 节点 | 节点类型（NT）取值里的 node 用“节点” |
| client DoIP entity / server DoIP entity | 客户端 DoIP 实体 / 服务器 DoIP 实体 | 保留“实体” |
| vehicle announcement | 车辆声明 | 不用“公告”“通告”。例外：IETF RFC 3927 AutoIP 的 announce（9.1.2 表 15 的 `ANNOUNCE_WAIT` / `ANNOUNCE_NUM` / `ANNOUNCE_INTERVAL`）指本机 IP 地址公告，仍译“公告” |
| announce their presence（动词） | 宣告自身存在 | 动词形式不用“声明”，避免与名词“车辆声明”混读 |
| vehicle identification request / response | 车辆识别请求 / 车辆识别响应 | |
| vehicle discovery | 车辆发现 | |
| routing activation | 路由激活 | |
| routing activation request / response | 路由激活请求 / 路由激活响应 | |
| alive check request / response | 存活检查请求 / 存活检查响应 | |
| socket / socket handler | 套接字 / 套接字处理器 | |
| connection table | 连接表 | |
| initialize / registered / routing active / finalize | 初始化 / 已注册 / 路由激活 / 终结 | 连接状态用引号括起原文时保留方括号，如“已注册 [路由激活]” |
| initial inactivity timer / general inactivity timer | 初始不活跃定时器 / 通用不活跃定时器 | 与 `inactivity` 条一致 |
| physical addressing / functional addressing | 物理寻址 / 功能寻址 | |
| unicast / multicast / broadcast | 单播 / 组播 / 广播 | |
| payload type / payload length | 负载类型 / 负载长度 | 统一用“负载”，不译“载荷”“有效载荷” |
| generic DoIP header | 通用 DoIP 报文头 | 也可简称“通用报文头”；不译“通用 DoIP 头部” |
| NACK / ACK code | NACK / ACK 代码 | 代码名保留英文缩写，不译“负响应码/正响应码”；消息名仍作“否定确认 / 肯定确认”，避免与 UDS 的 NRC / 肯定响应混淆 |
| diagnostic power mode | 诊断电源模式 | |
| VIN/GID synchronization | VIN/GID 同步 | |
| chain of trust / trust anchor | 信任链 / 信任锚 | |
| cipher suite / TLS extension | 密码套件 / TLS 扩展 | |
| secure / unsecured | 安全 / 非安全 | 不用“加密/未加密”；security 在认证语境下译“安全” |
| conformance | 一致性 | 章标题 |
| wireline network | 有线网络 | |
| link-local address | 链路本地地址 | |
| prefix length / subnet mask | 前缀长度 / 子网掩码 | |
| inactivity | 不活跃 | 定时器同理：初始不活跃定时器 / 通用不活跃定时器 |
| further action required | 进一步动作 | 表 6 列名与取值描述统一用此写法 |
| support / mandatory / optional | 支持 / 强制 / 可选 | 表格“支持”列 |

- 协议名、端口名、参数名、消息名、助记符、TLS 密码套件名一律保留英文原文：`TCP_DATA`、`UDP_DISCOVERY`、`UDP_TEST_EQUIPMENT_REQUEST`、`A_DoIP_Ctrl`、`T_TCP_Alive_Check`、`GH_PT`、`GH_PL`、`SA`、`TA`、`EID`、`GID`、`VIN`、`MCTS`、`NCTS`、`MDS`、`TLS_AES_128_GCM_SHA256` 等。
- 要求 ID 原样保留 `X.DoIP-yyy`（如 `7.DoIP-064`），表格首列 `REQ` 保留。
- 十六进制写法 `XX₁₆`；范围连字符统一用“至”（`01₁₆ 至 0F₁₆`）。
- 表格：保留 `rowspan` / `colspan` 结构，翻译表头与描述性单元格；`Item` / `Pos.` / `Len.` 表头在本文件中译作“项 / 位置 / 长度”，“Description / Values / Support” 译作“描述 / 取值 / 支持”，消息元素名（`Source address (SA)`、`Activation type` 等原文保留英文）。
- 伪代码、服务原语调用块（`DoIP_Data.request (...)` 之类）整块写 `=`，不翻译。
- 图题（`Figure N — …`）由 `captions.tsv` 统一处理，块内不要重复翻译标题行；表题同理。

## 当前覆盖

章节标题 81/81、表图标题 77/77、正文 655/655 块（其中 21 块为伪代码或空块，标为“沿用原文”），过期块为 0。第 3 章术语 14 条与第 4 章缩略语全部收录在 `terms.tsv`。人工审阅尚未开始。

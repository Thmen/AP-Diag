# viewer

本地规范阅读器原型，当前加载 **ISO 14229-1:2020（UDS）**。独立的 Node / pnpm 工程，和 `canvas-preview/`、`scripts/` 互不依赖。

> ISO 原文为授权副本：只在本机运行（`pnpm dev` / `pnpm preview`），不要部署到共享或公网环境。

## 启动

```powershell
cd viewer
npx --yes pnpm@10 install   # 本机未全局安装 pnpm 时
npx --yes pnpm@10 dev       # http://localhost:5180
```

插图来自 `autosar/dm/markdown/ISO_14229-1-2020/images/`，clone 后先解压：

```powershell
uv run --project scripts scripts/unpack_markdown_images.py --stem ISO_14229-1-2020
```

## 数据

| 文件 | 说明 |
|------|------|
| `public/data/ISO_14229-1-2020.json` | 预处理生成、进 Git；含章节树、对齐后的正文、表/图索引、服务表、NRC 表、逐页 PDF 文本 |
| `/spec/**` | 开发服务器把 `autosar/dm/**` 映射到这里（支持 HTTP Range），PDF 与插图不复制 |

重新生成（PDF 或 Markdown 变化后）：

```powershell
uv run --project scripts scripts/build_iso_viewer_index.py
```

预处理要点：

- **目录以 PDF 书签为准**（MinerU 丢了大量标题）；按章节编号重建层级、去重跨页书签，并用逐页文本校正书签页码（部分书签指向上一页底部）。
- Markdown 按标题文本对齐到书签条目，切成章节正文。
- 清洗：`1016` / `$1 0 _ { 1 6 }$` 等统一为 `10₁₆`，界面可切换显示 `0x10`；非章节的 `##` 降级为粗体；`Table N` / `Figure N` / `Annex X` / “see 8.7” 生成可点击交叉引用。
- 拆词：用 PDF 文本层的行边界还原 MinerU 丢掉的换行空格（`theclient` → `the client`；`positiveResponseThis` → 换行）。
- 段落页码：逐块在 PDF 页文本中定位，插入 `<div class="pg" data-page="N">` 标记，供正文 ↔ PDF 双向定位。
- 抽取：服务（SID、章节、所属功能单元、服务 NRC 表、子功能、请求/正响应报文表、Table 23 会话支持）、Table A.1 NRC 定义、第 3 章术语与第 4 章缩略语。

## 中文译文

顶栏可切换 **EN / 中文 / 对照**。中文模式下未译段落保留英文并标“未译”；对照模式下每段英文后紧跟中文。PDF 定位、回跳始终按英文原文块匹配，与语言无关。

译文是人工维护的翻译记忆库，构建成 `public/data/ISO_14229-1-2020.zh.json`（进 Git）：

| 文件（`viewer/i18n/zh/`） | 内容 |
|------|------|
| `titles.tsv` / `captions.tsv` | 章节 / 表图标题句式模板（`英文 => 中文`；`<SVC>`、`(XX)`、`#N` 占位符按原文回填） |
| `terms.tsv` / `nrcs.tsv` | 第 3 章术语、第 4 章缩略语；NRC 中文名（NRC 名本身保留英文） |
| `blocks/*.md` | 正文块译文：`@@ <章节>#<块序号> <原文指纹>` 后接中文 Markdown；只写 `=` 表示沿用原文（如伪代码） |
| `_src/`（gitignore） | `export` 导出的待译原文，仅供翻译时参考 |

翻译约定：服务名、SubFunction 名、参数名、Mnemonic、NRC 名保留英文；十六进制写作 `XX₁₆`；server/client 译“服务器/客户端”，positive/negative response 译“肯定/否定响应”，security 译“安保”、safety 译“安全”；“表 N”“图 N”“附录 X”“见 8.7”会自动生成交叉引用。

```powershell
uv run --project scripts scripts/build_iso_viewer_i18n.py export 10.4      # 导出某章原文到 _src/10.4.md
# 在 blocks/ 下新建或编辑译文（指纹可先不写）
uv run --project scripts scripts/build_iso_viewer_i18n.py stamp            # 给新条目补原文指纹（仅单人操作；并行翻译时禁用）
uv run --project scripts scripts/build_iso_viewer_i18n.py keys             # 索引新增标题句式时追加待译键
uv run --project scripts scripts/build_iso_viewer_i18n.py build            # 生成 zh.json，并报告覆盖率与过期条目
```

主索引重新生成后必须重跑 `build`；原文块变化的译文会报为 stale（过期），不会显示。

翻译约定、审阅标记（`reviewed=姓名@日期`）与修订流程见 [`i18n/zh/TRANSLATION_GUIDE.md`](i18n/zh/TRANSLATION_GUIDE.md)；原文疑点与转换问题登记在 [`i18n/zh/ISSUES.md`](i18n/zh/ISSUES.md)。阅读器中点段落左侧 `#` 可查看该块的条目键、所在文件和审阅状态。

当前覆盖：章节标题 684/684、表图标题 627/627、术语与 NRC 名全部；正文已译引言、第 1–8 章（含 8.7 服务器响应规则）与 10.2 DiagnosticSessionControl，其余章节待续。

## 结构

```
src/
  data.ts        Spec 模型：节点索引、阅读单元、十六进制格式化
  search.ts      MiniSearch 全文索引 + 快捷跳转解析（SID / NRC / 章节号 / 表图号 / 页码）
  hast.ts        rehype 插件：十六进制显示、检索词高亮
  route.ts       hash 路由：#/n/<章节>?a=<锚点>&q=<检索词>、#/matrix
  components/
    SidePanel    目录树 / 服务 / NRC / 表与图 四个标签页
    Reader       章节阅读（滚动联动、交叉引用与术语悬停、段落定位按钮）
    ServiceCard  服务卡片（SID 流转、会话支持、子功能、NRC、请求/响应字节布局）
    PdfPane      pdf.js 单页渲染 + 文本层高亮 / 段落定位 / 点击回跳正文
    Palette      Ctrl+K 搜索与跳转面板
    Matrix       服务 × NRC 矩阵
```

## 交互速查

| 操作 | 效果 |
|------|------|
| `Ctrl+K` 或 `/` | 搜索 / 跳转（`0x27`、`nrc 33`、`10.6.2`、`table 23`、`p 120`、服务名） |
| 悬停虚线下划线词 | 术语 / 缩略语 / NRC / 服务释义；`Ctrl+点击` 跳到定义 |
| 悬停正文段落左侧 `⇥` | 在 PDF 中定位并高亮该段 |
| 单击 PDF 文字 | 正文跳到对应段落（必要时切换章节） |
| 勾选 PDF 栏“跟随” | 滚动正文时 PDF 按段落所在页跟随 |

## 已知限制

- 正文来自 MinerU 机器转换：合并单元格、少量 LaTeX 残留仍在；拆词只修复 PDF 行边界处的粘连。结论以 PDF 为准。
- 段落定位是“页内文本匹配”级别：约 97% 的正文块能定位到页；表格内部只定位到表格起始页。
- 服务卡片为启发式抽取：报文表合并单元格按原样显示（如 `#2#3` 画成双字节格）；0x2C 等少数服务的子功能未抽到；服务 NRC 表个别不全（如 0x29 的证书类 NRC）。
- 插图懒加载，PDF → 正文回跳后若上方插图才加载，目标段落位置会下移。

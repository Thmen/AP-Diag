# 规范阅读器管理员面板设计

状态：三期均已实现（2026-12-16）。第 14 节待确认事项按本稿默认值实现，见第 15 节实现记录。相关文档：`viewer/README.md`（批注、统计）、`viewer/KB_SERVICE_DESIGN.md`（查询服务）、`viewer/deploy/README.md`（部署、`update.sh`、`start.sh`）。

## 1. 目标与范围

在阅读器里加一个管理员面板，覆盖：

1. **口令管理**：签发、吊销、轮换口令；口令可以发给个人，也可以发给一个群组共用；管理群组。
2. **版本升级**：查看当前版本，升级到 Gitee 上的新版本或回退到旧版本。
3. **运维与日志**：运行状态、日志查看、重启服务。
4. **公告横幅**：给所有读者发维护通知。
5. **数据库备份与恢复**：手动和定时快照，升级前自动备份。

不在范围内：阅读本身的访问控制（页面、PDF、数据集继续对局域网公开）、HTTPS、单点登录。

## 2. 已确认的决策

| 问题 | 决定 |
|------|------|
| 阅读是否要口令 | 不要，保持公开；口令只管批注、查询服务、统计详情和管理功能 |
| 权限模型 | 固定三种角色；群组用来组织口令和查看用量，不单独配权限 |
| 现有两个共享令牌 | 升级后立即失效，统一改用面板签发的口令 |
| 口令归属 | 既可以发给个人，也可以发给群组共用（一个口令多人用） |
| 额外功能 | 公告横幅、数据库备份与恢复 |

## 3. 总体架构

```
浏览器 ──▶ :28888  vite preview（Node）
             ├─ 页面、PDF、数据集                        公开
             ├─ /api/annotations、/api/visits            口令（角色见 §4.2）
             ├─ /api/banner                              公开只读
             ├─ /api/admin/**                            管理员口令        ← 新增 server/admin.ts
             └─ /kb、/mcp ──代理──▶ 127.0.0.1:28889       查询服务（Python）读同一个口令库校验
```

新增一个 SQLite 文件 `viewer/data/access.sqlite`，存群组、口令、设置（公告）和管理操作记录。**只有 Node 写**；查询服务以只读方式打开它校验口令。两边对口令用同一种哈希（见 §4.3），表结构用 `PRAGMA user_version` 标版本，查询服务遇到不认识的版本拒绝启动并提示升级。

选择“查询服务直接读口令库”而不是“Node 校验后在代理请求里带身份头”：查询服务可以单独启动（`pnpm kb`、测试），不需要额外的进程间密钥，也不存在伪造身份头的问题。

运行时数据仍全部在 `viewer/data/`（已 gitignore，不进任何仓库），新增：

| 文件 | 内容 |
|------|------|
| `access.sqlite` | 群组、口令（只存哈希）、公告、管理操作记录 |
| `admin-token.txt` | 首个管理员口令（§4.5），管理员登录后可在面板里删除 |
| `backups/` | 数据库快照（§8） |
| `upgrade.log` | 最近一次升级的完整输出（§10） |

## 4. 口令与群组

### 4.1 数据模型

```sql
CREATE TABLE groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,       -- 如「UDS 组」「外协-某公司」
  note        TEXT,
  created_at  TEXT NOT NULL
);
CREATE TABLE tokens (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id      INTEGER NOT NULL REFERENCES groups (id),
  holder        TEXT,                     -- 个人口令填持有人姓名；为空表示群组共用
  role          TEXT NOT NULL CHECK (role IN ('reader', 'annotator', 'admin')),
  label         TEXT NOT NULL,            -- 面板里显示的名字，如「张三」「UDS 组共用」
  prefix        TEXT NOT NULL,            -- 口令前 8 位，用于在面板里辨认，不足以登录
  hash          TEXT NOT NULL UNIQUE,     -- sha256(口令) 十六进制
  daily_chars   INTEGER,                  -- 查询服务每日字符配额；空 = 按角色默认
  rate_per_min  INTEGER,                  -- 查询服务每分钟请求数；空 = 按角色默认
  expires_at    TEXT,                     -- 空 = 不过期
  disabled_at   TEXT,                     -- 吊销时间；吊销后不能恢复，只能重新签发
  created_at    TEXT NOT NULL,
  created_by    INTEGER REFERENCES tokens (id),
  last_used_at  TEXT,
  last_used_ip  TEXT
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);   -- 公告等
CREATE TABLE admin_events (                                        -- 管理操作记录
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor INTEGER NOT NULL,
  action TEXT NOT NULL, target TEXT, detail TEXT, source_ip TEXT NOT NULL
);
```

一个口令只属于一个群组。「个人」和「群组共用」只差 `holder` 是否为空：个人口令记得清是谁，共用口令只知道是哪个群组。

### 4.2 角色与权限

角色固定，不在面板里自定义：

| 能力 | 无口令 | 读者 `reader` | 批注者 `annotator` | 管理员 `admin` |
|------|:-:|:-:|:-:|:-:|
| 阅读页面、PDF、搜索 | ✓ | ✓ | ✓ | ✓ |
| 访问次数、公开统计 | ✓ | ✓ | ✓ | ✓ |
| 查询服务（MCP / REST） | | ✓ | ✓ | ✓ |
| 查看批注 | | ✓ | ✓ | ✓ |
| 写、处理、删除批注 | | | ✓ | ✓ |
| 统计详情（页面、检索词、来源 IP、最近活动） | | | | ✓ |
| 管理面板 | | | | ✓ |

现在的批注令牌同时能看统计详情；改造后统计详情只给管理员，因为它含来源 IP。

### 4.3 口令格式与存储

- 格式 `ivw_` 加 32 位随机 base64url，例如 `ivw_Xk3…`。前缀便于在日志和配置里一眼认出，也方便以后做泄露扫描。
- 只存 `sha256` 哈希和前 8 位。明文只在签发或轮换时显示一次，面板提供复制按钮和 MCP 客户端配置片段；关掉后再也看不到，丢了就轮换。
- 口令本身是 128 位以上的随机数，不需要加盐慢哈希；校验用常量时间比较。

### 4.4 口令生命周期

- **签发**：选群组、角色，填持有人（个人）或留空（共用），可选过期时间和配额。
- **轮换**：生成新明文、旧明文立即失效，其余属性不变。用于“口令泄露了”或“共用口令里有人离开了”。
- **吊销**：立即失效，记录保留供审计和统计；不能恢复。
- **群组删除**：只能删除没有有效口令的群组。
- **使用记录**：每次校验成功更新 `last_used_at`、`last_used_ip`（同一口令每分钟最多写一次，避免频繁写库）。

### 4.5 首个管理员与找回

- 首次启动时如果 `tokens` 表里没有有效的管理员口令，自动建群组「管理员」和一个管理员口令，写入 `viewer/data/admin-token.txt`（权限 600），并在日志里提示文件位置（不打印明文）。
- 管理员登录面板后，面板顶部提示“请删除初始口令文件”，并提供删除按钮。
- 找回：所有管理员口令都丢了时，在服务器上执行 `./start.sh admin-token`，生成一个新的管理员口令并写入同一文件。能登录服务器本身就是信任根。

### 4.6 批注署名

- 个人口令：署名固定为持有人姓名，浏览器里不再填昵称。
- 群组共用口令：仍需填昵称，署名记为「昵称（群组名）」。
- 批注表新增 `token_id` 列；每条批注和批注事件都能追到是哪个口令写的。已有批注保留原署名，`token_id` 为空。

### 4.7 迁移（旧令牌立即失效）

- 升级后 `annotation-token.txt`、`kb-token.txt` 和环境变量 `ANNOTATION_TOKEN`、`KB_TOKEN` 都不再生效。启动日志若检测到它们，提示“已停用，请到管理面板签发口令”，两个旧文件改名为 `*.retired`，不删除。
- 所有现有使用者（批注的人、MCP / REST 客户端）都需要重新领取口令；客户端只需把 `Authorization: Bearer` 后面的值换掉，地址不变。
- 发布说明里写清楚这一点，并建议升级前用公告横幅提前通知。

## 5. 鉴权改造

### 5.1 Node（批注、统计、管理）

- 新模块 `server/access.ts`：打开 `access.sqlite`，校验 `Authorization: Bearer <口令>`，返回 `{ tokenId, role, groupId, label, holder }`；校验结果在内存里缓存 30 秒，吊销和轮换时主动清缓存。
- `server/annotations.ts` 改为调用它：查看批注要求读者及以上，写批注要求批注者及以上，统计详情要求管理员。现有的按 IP 防爆破（10 分钟内错 8 次锁 10 分钟）和请求限流保留。

### 5.2 Python 查询服务

- `iso_kb/security.py` 不再读 `kb-token.txt`，改为只读打开 `access.sqlite`，按同样的哈希查 `tokens`，要求角色读者及以上、未吊销、未过期。
- 限流和每日配额从“按来源 IP”改为“按口令”：口令自己的 `rate_per_min`、`daily_chars` 优先，否则按角色默认（沿用 `KB_RATE_PER_MIN`、`KB_DAILY_CHARS`）。群组共用口令的配额由组内所有人共享，签发时可以给大一些。
- 审计表 `requests` 新增 `token_id` 列；统计页按口令和群组汇总用量。
- 按 IP 的防爆破保留。

## 6. 管理面板

- **入口**：阅读器里的路由 `#/admin`，页脚加一个不显眼的“管理”链接。面板代码单独打包、按需加载，不影响阅读页加载速度。
- **登录**：输入管理员口令，保存在本浏览器 `localStorage`（与现有批注令牌一样）；提供“退出”。
- **页面**：

| 页 | 内容 |
|----|------|
| 概览 | 当前版本、运行时长、两个服务状态、今日访问和查询量、待处理事项（初始口令文件未删、即将过期的口令、最近备份失败） |
| 口令 | 按群组分组列出：标签、持有人或“共用”、角色、前 8 位、过期时间、最后使用；签发、轮换、吊销、改配额 |
| 群组 | 新建、改名、备注、删除；每组的口令数和近 30 天查询用量 |
| 公告 | §7 |
| 备份 | §8 |
| 运维与日志 | §9 |
| 版本 | §10 |
| 操作记录 | `admin_events`：时间、操作者、操作、对象、来源 IP |

## 7. 公告横幅

- 存 `settings`：文本（纯文本，最长 200 字）、级别（信息 / 警告）、开始与结束时间（可空）。
- `GET /api/banner` 公开只读；页面顶部在有效期内显示一行横幅，读者可以关闭（按公告内容记在本浏览器，改了内容会重新显示）。
- 升级流程（§10）可以一键发布“正在升级”公告，升级成功后自动撤下。

## 8. 数据库备份与恢复

- **对象**：`annotations.sqlite`（批注、访问统计）、`access.sqlite`（口令、公告）、`kb.sqlite`（查询审计）。
- **方式**：`VACUUM INTO '<backups>/<时间>/<库名>.sqlite'`，在服务运行中也能得到一致快照，不用停服务。
- **触发**：面板手动备份；每天定时一次（时间可配，默认凌晨 3 点）；每次升级前自动备份。
- **保留**：按天数清理（默认保留 14 天，升级前的备份额外保留最近 5 份）。
- **下载**：面板里可以下载某次快照（打包为 `.tar.gz`），便于转存到别处。
- **恢复**：选一份快照恢复。流程是先自动再备份一次当前状态，然后停服务、替换文件、启动服务；恢复 `access.sqlite` 会让之后签发的口令全部失效，面板会提示。
- 备份目录在 `viewer/data/backups/`，同样不进仓库；需要异地保存时由运维把这个目录挂到别的卷。

## 9. 运维与日志

- **状态**：版本与来源提交、进程 PID 和运行时长、内存、两个端口是否在监听、查询服务健康检查结果与数据加载时间、Node / uv / Python 版本、`viewer/data` 各文件大小、磁盘剩余空间。
- **日志**：`viewer/data/viewer.log` 尾部（默认 500 行，可按 `[kb]`、错误级别、关键字过滤，可自动刷新）、`upgrade.log`；KVM 虚机上若服务由 systemd 托管，读 `journalctl -u apdm-viewer`（需要运行账号有读取日志的权限，没有时面板说明原因）。
- **操作**：重启查询服务（只重启 Python 子进程）、重启阅读器（脱离当前进程执行 `start.sh restart` 或 `systemctl restart`，面板等待并自动重连）、解除被锁定的 IP、查看当前被限流的 IP 和口令。
- 日志里可能有来源 IP；面板只对管理员开放。

## 10. 版本升级

- **版本列表**：面板执行 `git fetch --tags`，列出 `vYYYY.MM.DD[.N]` 标签、日期和来源主仓提交（带注释标签里的说明），标出当前版本。
- **升级 / 回退**：选一个标签 → 确认 → 后台执行：
  1. 自动备份（§8）；
  2. 可选发布“正在升级”公告；
  3. `git checkout <标签>`（升级到最新时 `git checkout main && git pull --ff-only`）；
  4. `update.sh --no-pull`（安装依赖、构建、重启）。
- **执行方式**：用 `setsid` 脱离阅读器进程执行，输出写入 `viewer/data/upgrade.log`。阅读器重启期间面板显示“服务重启中”，恢复后自动重连并读取日志结果。
- **安全**：只执行固定命令；标签名必须匹配 `^v\d{4}\.\d{2}\.\d{2}(\.\d+)?$` 且确实存在于仓库；同一时间只允许一个升级任务。
- **前提**：
  - 服务进程的环境里要能访问 Gitee（`linux-dev` 上依赖 `~/.bashrc` 里的代理和 `~/.ssh/config` 的 `ProxyCommand`）。阅读器若是从非登录 shell 或容器 `postStart` 启动，环境里可能没有代理；需要时在 `deploy.env` 里设代理变量（该文件权限应为 600）。
  - systemd 托管时，运行账号要能重启服务：要么以 root 运行，要么配一条只允许 `systemctl restart apdm-viewer` 的 sudoers 规则；否则面板只完成构建，提示手动重启。

## 11. 接口清单（新增）

全部挂在 `/api/admin/` 下，要求管理员口令；写操作记入 `admin_events`。

| 方法与路径 | 作用 |
|------|------|
| `GET /api/admin/overview` | 概览数据 |
| `GET/POST /api/admin/groups`，`PATCH/DELETE /api/admin/groups/:id` | 群组 |
| `GET/POST /api/admin/tokens`，`PATCH /api/admin/tokens/:id` | 口令列表、签发、改配额与过期时间 |
| `POST /api/admin/tokens/:id/rotate`、`/revoke` | 轮换、吊销 |
| `GET/PUT /api/admin/banner` | 公告 |
| `GET/POST /api/admin/backups`，`GET /api/admin/backups/:id/download`，`POST /api/admin/backups/:id/restore` | 备份 |
| `GET /api/admin/status`，`GET /api/admin/logs?source=&q=&lines=` | 运维状态与日志 |
| `POST /api/admin/restart?target=kb\|viewer`，`POST /api/admin/unlock-ip` | 运维操作 |
| `GET /api/admin/versions`，`POST /api/admin/upgrade`，`GET /api/admin/upgrade` | 版本列表、发起升级、升级进度 |
| `GET /api/admin/events` | 操作记录 |
| `GET /api/banner` | 公开：当前公告 |
| `GET /api/me` | 用当前口令查自己的角色、群组、持有人（前端据此决定显示什么） |

## 12. 安全

- **明文 HTTP**：口令在局域网里可能被截获，管理员口令尤其敏感。建议：管理员口令只在可信网段使用，日常批注和查询用低权限口令；中期考虑给阅读器加 HTTPS。
- **权限边界**：管理接口只执行固定命令，不接受任意路径或 shell 片段；日志接口只能读固定的几个文件。
- **防爆破**：沿用按 IP 的失败锁定；管理接口失败同样计入。
- **口令库**：`access.sqlite` 只有哈希，泄露后不能直接拿来登录；备份包含它，备份目录与 `viewer/data` 同等保护。
- **审计**：口令签发、轮换、吊销，群组变更，公告，备份与恢复，重启，升级，全部记入 `admin_events`，保留 180 天。

## 13. 分期计划

| 期 | 内容 | 发布后影响 |
|----|------|------|
| 一 | `access.sqlite`、首个管理员、口令与群组、角色鉴权（Node 与 Python）、批注署名、旧令牌停用、面板骨架（概览、口令、群组、操作记录）、公告横幅 | 所有使用者需要领取新口令 |
| 二 | 备份与恢复（含定时）、运维状态、日志查看、重启、解锁 IP | 无 |
| 三 | 版本列表、升级与回退、升级前自动备份、升级公告 | 无 |

每期单独发布，并在 `linux-dev` 上验证后再推到 Kubernetes 环境。第一期包含破坏性变更（旧令牌失效），发布前需要先用公告通知、准备好要分发的口令。

## 14. 待确认事项

以下都按本稿默认值实现，改动只需调整对应位置：

1. 统计详情只给管理员（`annotations.ts` `routeVisits`）。
2. 读者可以只读查看批注（`annotations.ts` `route`）。
3. 共用口令写批注要填昵称，署名「昵称（群组名）」（`annotations.ts` `signer`）。
4. 管理操作记录保留（`access.ts` `admin_events`）。
5. 默认配额为每分钟 240 次、每天 200 万字符（`KB_RATE_PER_MIN`、`KB_DAILY_CHARS`）；共用口令没有单独默认值，签发时按需调大。
6. 定时备份默认北京时间凌晨 3 点、保留 14 天、升级前备份另保留 5 份（`backup.ts` `DEFAULT_SCHEDULE`，面板可改）。

## 15. 实现记录

| 部分 | 文件 |
|------|------|
| 口令库、首个管理员、找回命令 | `viewer/server/access.ts`（只用 node 内置模块与可擦除的 TS，`start.sh admin-token` 用 `node --experimental-strip-types` 直接运行它） |
| 统一的口令与角色校验、按 IP 锁定 | `viewer/server/http.ts` |
| 批注、统计 | `viewer/server/annotations.ts`、`stats.ts`、`kbStats.ts` |
| 管理接口 | `viewer/server/admin.ts`；备份 `backup.ts`；运维与日志 `ops.ts`；升级 `upgrade.ts` + 部署模板 `viewer/deploy/upgrade.sh` |
| 插件入口 | `viewer/server/plugin.ts`（取代原来挂在 `annotations.ts` 里的插件） |
| 查询服务 | `scripts/iso_kb/security.py`（只读 access.sqlite、按口令限流配额、`/kb/admin/locks`）、`app.py`、`iso_kb_serve.py` |
| 前端 | `viewer/src/auth.ts`、`components/AdminPanel.tsx`（单独打包）、`components/Banner.tsx`、`annotations.tsx`、`components/Annotations.tsx`、`components/VisitStats.tsx` |

与设计稿的差异和补充：

- **运行时数据目录可改**：`VIEWER_DATA_DIR` 同时作用于阅读器和查询服务（原先查询服务写死 `viewer/data`），便于测试和多实例。
- **恢复时保留操作记录**：恢复 `access.sqlite` 会把口令、公告回退到备份时刻，但备份之后的管理操作记录会被带回新库，审计不随恢复回退。
- **恢复 kb.sqlite** 时先停查询服务、替换文件、再启动（`kb.ts` `restartKb`）。
- **升级的重启由 `upgrade.sh` 自己做**（systemd 在运行就 `systemctl restart`，否则 `start.sh restart`），不依赖目标版本的 `update.sh` 是否支持新参数，回退到旧版本也能完成。
- **版本列表按版本号排序**（`--sort=-version:refname`），同一秒创建的两个标签也能排对。
- **最近查询最多的口令**在锁定列表里按名称显示（查询服务只知道口令编号，名称由阅读器补上）。

验证：`scripts/iso_kb/tests/test_app.py`（口令、角色、按口令限流配额、审计、管理接口）；本地接口冒烟测试（签发、署名、权限边界、公告、轮换吊销、最后一个管理员保护、备份下载恢复、运维、锁定解锁、操作记录）；浏览器检查管理面板各页与公告；在 `linux-dev` 上用独立的假远端仓库（两个假版本）和 `start.sh` 托管，端到端跑通“升级到最新 → 回退 → 面板重启”，以及 `./start.sh admin-token`。systemd 托管下的面板升级未实测。

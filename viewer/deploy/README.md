# AP-DM 规范阅读器 · 部署仓

本仓库由 AP-DM 主仓的 `scripts/sync_viewer_deploy.py` 自动生成，**不要在这里改文件**，改动在主仓完成后重新同步。`DEPLOY_SOURCE` 记录对应的主仓提交（`dirty=yes` 表示同步时主仓有未提交改动）。

> ISO 14229-1 / ISO 13400-2 为授权副本：本仓库只托管在企业内部仓库，阅读器只在受控局域网提供，**不得暴露公网**。页面本身不做访问控制，批注、统计明细、规范查询服务和管理面板需要口令（管理面板签发）。

## 内容

| 路径 | 用途 |
|------|------|
| `viewer/` | 阅读器前端源码、数据集 `public/data/`，以及挂在 `vite preview` 上的批注/统计接口（`server/`） |
| `autosar/dm/iso/*.pdf` | PDF 原文（经 `/spec/` 提供，支持 Range） |
| `autosar/dm/markdown/<stem>/images/` | 数据集实际引用的插图（不是全部转换产物） |
| `scripts/iso_kb/`、`iso_kb_serve.py`、`pyproject.toml`、`uv.lock` | 规范查询服务（`/kb` REST、`/mcp` MCP） |
| `viewer/i18n/*/ISSUES.md` | 查询服务附带返回的登记问题 |
| `update.sh`、`start.sh`、`apdm-viewer.service` | 更新脚本、容器（无 systemd）进程托管、KVM 虚机的 systemd 单元 |
| `upgrade.sh` | 切换到某个发布版本（管理面板“版本”页调用，也可手动执行） |
| `env.sh`、`deploy.env.example` | 两个脚本共用的环境准备（读 `deploy.env`、补 PATH、加载 nvm）、每台服务器的配置模板 |

目录结构与主仓一致，这是代码里相对路径的前提，不要挪动。

## 服务器要求（Linux）

- Node.js ≥ 22.13（需要内置 `node:sqlite`）。没有或版本太低时，只要装了 [nvm](https://github.com/nvm-sh/nvm)，`update.sh` 会用 nvm 从镜像装 Node（默认 24，`VIEWER_NODE_VERSION` 可改）
- [uv](https://docs.astral.sh/uv/)，装在运行账号下（通常在 `~/.local/bin`）。Python ≥ 3.11 由 uv 准备：系统里没有合适版本时，uv 从 Python 镜像下载
- git；能访问下面「镜像源」里的 npm、Node.js、PyPI、Python 镜像（默认华为内网镜像）
- 无 systemd 的容器环境还需要：`bash` ≥ 4、`setsid`（util-linux，用于 `start.sh` 脱离终端）、`/proc`；有 `ss`（iproute2）更好，没有时用 bash 自带的 `/dev/tcp` 探测端口

## 配置（deploy.env）

每台服务器自己的设置写在部署仓根目录的 `deploy.env`（已 gitignore，`git pull` 不会动它），从模板开始：

```bash
cp deploy.env.example deploy.env    # 按需取消注释并修改
```

`start.sh`、`update.sh` 都会读它，systemd 单元通过 `EnvironmentFile` 读。格式是每行一个 `KEY=value`，不加 `export`，`=` 两边不留空格。也可以直接用同名环境变量，环境变量优先级低于 `deploy.env`。

| 变量 | 默认 | 说明 |
|------|------|------|
| `VIEWER_PORT` | `28888` | 网页端口（页面、`/api`、`/kb`、`/mcp` 都在这一个端口上） |
| `VIEWER_ALLOWED_HOSTS` | 空 | 按主机名访问时列出主机名，逗号分隔；IP 访问总是允许 |
| `KB_PUBLIC_URL` | 空 | 查询服务返回的链接用的固定地址，如 `http://apdm-viewer.example.lan:28888` |
| `VIEWER_NODE_VERSION` | `24` | `update.sh` 通过 nvm 安装的 Node 版本 |

查询服务自己的端口 `KB_PORT` 默认是网页端口加 1（即 `127.0.0.1:28889`），只在本机回环上、不对外，跟着 `VIEWER_PORT` 走，一般不用单独设；与本机其他服务冲突时再改。

### 镜像源

`update.sh` 安装依赖时的来源由总开关 `VIEWER_USE_MIRRORS` 决定：

- `VIEWER_USE_MIRRORS=1`（默认）：用下表的镜像地址，不改时就是华为内网镜像。某一项设成空值（如 `VIEWER_MIRROR_PYTHON=`）时，只有那一个工具回到它自己的默认源。
- `VIEWER_USE_MIRRORS=0`：不设置任何镜像，各工具用自己的默认源，即官方源（npmjs、nodejs.org、PyPI、GitHub 上的 Python 构建）。如果这台机器本来就有 `~/.npmrc`、`uv.toml` 等配置，以那些配置为准。访问不到华为镜像的网络（例如开发用的 KVM 虚机）用这个。

| 镜像变量（仅开关为 1 时生效） | 默认 | 用于 |
|------|------|------|
| `VIEWER_MIRROR_NPM` | `https://mirrors.tools.huawei.com/npm` | `npx pnpm@10` 与 `pnpm install`（设为 `npm_config_registry`） |
| `VIEWER_MIRROR_NODEJS` | `https://mirrors.tools.huawei.com/nodejs` | `nvm install` 下载 Node（`NVM_NODEJS_ORG_MIRROR`） |
| `VIEWER_MIRROR_IOJS` | `https://mirrors.tools.huawei.com/iojs` | 同上，io.js（`NVM_IOJS_ORG_MIRROR`） |
| `VIEWER_MIRROR_PYPI` | `https://mirrors.tools.huawei.com/pypi/simple` | Python 依赖（`UV_DEFAULT_INDEX`） |
| `VIEWER_MIRROR_PYTHON` | `https://uv.tool.huawei.com` | uv 下载 Python 解释器（`UV_PYTHON_INSTALL_MIRROR`） |

`update.sh` 开头会打印这次用的是镜像还是工具默认源，以及每一项实际地址。

`uv.lock` 里记录的是 `files.pythonhosted.org` 的下载地址，`uv sync --frozen` 不管配置什么源都会直接去那里下载，所以 `update.sh` 改为先用 `uv export` 导出锁定版本（带哈希），再用 `uv pip sync --require-hashes` 从上面的源安装：版本和文件哈希仍以 `uv.lock` 为准。运行时（`start.sh` 与 systemd 单元）设了 `UV_NO_SYNC=1`、`UV_FROZEN=1`，查询服务只用装好的环境，不会再联网同步或改写 `uv.lock`。

## 进程怎么跑

对外一个端口 **28888**（`VIEWER_PORT`；页面、`/api`、代理 `/kb` 与 `/mcp`）。`vite preview` 启动时由插件再拉起查询服务（`127.0.0.1:28889`，即网页端口加 1）。`start.sh` 启动前会确认这两个端口都空闲。

同一份部署仓支持两种环境，按环境二选一托管方式，不要在同一台机器上混用：

| 环境 | 托管方式 | 启停 |
|------|------|------|
| KVM 虚机（有 systemd、有 root） | `apdm-viewer.service` | `systemctl enable --now apdm-viewer`；崩溃由 systemd 拉起 |
| KVM 宿主机上的 Kubernetes 容器（无 systemd） | `./start.sh` | `start` / `stop` / `restart` / `status`；`setsid` 脱离终端，SSH / `kubectl exec` 断开后进程仍在；vite 崩溃由脚本拉起（连续崩溃时间隔从 3 秒翻倍到最多 60 秒） |

`update.sh` 默认自动选择：能用 `systemctl` 且已安装该 unit 则 `systemctl restart`，否则 `./start.sh restart`（容器里通常没有 `systemctl`，或有但 PID 1 不是 systemd，都会落到 `start.sh`）。可强制：

```bash
./update.sh --script    # 一律用 start.sh
./update.sh --systemd   # 一律用 systemctl
```

## 首次部署（Kubernetes 容器 / 无 systemd）

在容器内把本仓库放到固定路径（示例 `/srv/apdm-viewer`；需持久化时把整个目录或至少 `viewer/data/`、`deploy.env` 挂卷）：

```bash
git clone <部署仓地址> /srv/apdm-viewer
cd /srv/apdm-viewer
cp deploy.env.example deploy.env      # 按需改端口、主机名、镜像源
./update.sh --no-pull --no-restart --script
./start.sh start
./start.sh status
```

访问 `http://<主机>:28888/`（或 `deploy.env` 里设的端口）。按主机名访问时须在 `VIEWER_ALLOWED_HOSTS` 里列出该主机名（IP 访问总是允许）。

常用命令：

```bash
./start.sh status
./start.sh stop
./start.sh restart
tail -f viewer/data/viewer.log          # 业务日志（脱离终端后不在 kubectl logs 里）
```

PID 与日志默认在 `viewer/data/viewer.pid`、`viewer/data/viewer.log`。日志每 60 秒检查一次，超过约 10 MiB 时复制到 `.1` 并清空原文件（只留一份旧日志）。可用环境变量改：`VIEWER_DATA_DIR`、`VIEWER_PID_FILE`、`VIEWER_LOG_FILE`、`VIEWER_LOG_MAX_BYTES`、`VIEWER_LOG_CHECK_SECS`。

`viewer/data/` 挂了持久卷时，Pod 重建后 PID 文件还在，里面的号可能已被别的进程占用。`start.sh` 只在 `/proc` 显示该进程确实是本部署目录的守护进程时才认它，所以不会误判“已在运行”，也不会误杀别的进程。

`start.sh` 启动前若发现端口已被占用（例如同一环境里 systemd 单元在跑，或有残留的 vite），会拒绝启动并提示，先停掉占用者再启动。

`kubectl exec` 与 `postStart` 不经过登录 shell，不会读 `~/.bashrc`。`start.sh`、`update.sh` 会自动把运行账号的 `~/.local/bin`、`~/.cargo/bin` 加进 PATH，找不到合适的 node 时加载 `~/.nvm/nvm.sh`（`NVM_DIR` 可改）。node 或 uv 装在别处时，请在容器环境变量里设好 PATH。

### 容器重启后进程会丢

`start.sh` / pm2 / nohup 都保不住「容器被重建」之后的进程。会话断开没事；**Pod/容器重建后需要再执行一次** `./start.sh start`（或 `./update.sh --no-pull --script`）。

若平台允许改 Deployment/Pod（不必改镜像），可以把自动拉起写成可选项，例如：

```yaml
lifecycle:
  postStart:
    exec:
      command: ["/bin/bash", "/srv/apdm-viewer/start.sh", "start"]
```

或在能覆盖容器 `command`/`args` 时，于原有启动逻辑之后调用 `start.sh start`。代码与 `viewer/data/` 须已在卷里就绪（`postStart` 很短，不适合在里面跑完整 `update.sh` 构建）。无法改清单时，只能重启后人工或外部 Job：`kubectl exec … -- /srv/apdm-viewer/start.sh start`。

SQLite 批注/审计库不要多副本并行写：保持单实例。

## 首次部署（KVM 虚机 / systemd）

```bash
sudo useradd -r -m apdm                       # 运行账号，可换成现有账号
sudo mkdir -p /srv/apdm-viewer && sudo chown apdm: /srv/apdm-viewer
sudo -iu apdm git clone <部署仓地址> /srv/apdm-viewer   # 需要时为服务器配置凭据（SSH 部署公钥或 HTTPS 令牌）
sudo -iu apdm cp /srv/apdm-viewer/deploy.env.example /srv/apdm-viewer/deploy.env   # 按需修改
sudo -iu apdm /srv/apdm-viewer/update.sh --no-pull --no-restart

sudo cp /srv/apdm-viewer/apdm-viewer.service /etc/systemd/system/
sudo systemctl edit --full apdm-viewer        # 按实际修改 User、路径、PATH（nvm 装的 node 要把其 bin 目录加进来）
sudo systemctl daemon-reload && sudo systemctl enable --now apdm-viewer
```

访问 `http://<服务器>:28888/`（或 `deploy.env` 里设的端口）。按主机名访问时须在 `VIEWER_ALLOWED_HOSTS` 里列出该主机名（IP 访问总是允许）。

## 口令与管理面板

口令统一在管理面板签发（`http://<主机>:28888/#/admin`，页脚“管理”），角色有读者、批注者、管理员，可以发给个人或一个群组共用。详见 `viewer/README.md`“口令与管理面板”。

- **首次启动**会生成初始管理员口令，写在 `viewer/data/admin-token.txt`（权限 600），启动日志会提示位置。用它登录面板，签发自己的管理员口令后，在概览页删除这个文件。
- **找回**：所有管理员口令都丢了时，在部署目录执行 `./start.sh admin-token`，新口令写进同一个文件（KVM 虚机上同样可用，只要 node 在 PATH 里）。
- **从旧版本升级**：旧的共享令牌（`annotation-token.txt`、`kb-token.txt`、`ANNOTATION_TOKEN`、`KB_TOKEN`）升级后立即失效，两个文件会被改名为 `*.retired`。升级前用公告通知大家，升级后在面板里给批注的人和 MCP / REST 客户端重新签发口令；客户端只需替换 `Authorization: Bearer` 后面的值。

管理面板里还能：发布公告横幅、备份与恢复数据库（每天定时备份，默认北京时间凌晨 3 点、保留 14 天）、查看运行状态和日志、重启查询服务或阅读器、解锁被锁定的 IP、升级或回退版本。

**面板升级的前提**：

- 部署目录是部署仓的 git 检出，阅读器由 `start.sh` 或 systemd 托管。
- 阅读器进程的环境里能访问 Gitee（`git fetch`）和依赖源。`linux-dev` 这类机器上，代理变量在 `~/.bashrc` 里，所以要从登录 shell 启动阅读器（`bash -lc './start.sh start'`）；容器 `postStart` 或 systemd 启动时环境里没有这些变量，需要时写进 `deploy.env`（含凭据时把文件权限设为 600）。
- systemd 托管且运行账号不是 root 时，需要一条只允许 `systemctl restart apdm-viewer` 的 sudoers 规则，否则升级只完成构建，需要手动重启。

升级流程：先自动备份 → 可选发布“正在升级”公告 → `git fetch` → 切到目标版本 → `update.sh --no-pull --no-restart` → 重启。输出写在 `viewer/data/upgrade.log`，面板实时显示；重启后新进程确认版本并撤下公告。也可以手动执行同样的流程：

```bash
cd /srv/apdm-viewer
./upgrade.sh latest          # 回到 main 的最新版本
./upgrade.sh v2026.12.16     # 切到某个版本（回退），HEAD 停在该标签
```

回退到 v2026.12.16 及更早的版本会回到共享令牌模式（那些版本没有管理面板）。

## 日常更新

开发机（主仓根目录）：

```powershell
uv run --project scripts scripts/sync_viewer_deploy.py --commit --push
```

服务器 / 容器：

```bash
cd /srv/apdm-viewer
./update.sh                 # git pull → pnpm install/build → uv sync → 自动重启
./update.sh --script        # 容器内强制走 start.sh
# KVM 虚机已装 unit 时自动 systemctl restart；也可 ./update.sh --systemd
```

`git pull` 只传有变化的文件；依赖未变时 `pnpm install`、`uv sync` 几乎不耗时。

## 版本

部署仓的每个提交就是一次发布，同步脚本提交时打带注释的 tag `vYYYY.MM.DD`（同一天再发布为 `.2`、`.3`…），版本号与来源主仓提交写在 `DEPLOY_SOURCE`，页脚显示为「v2026.12.14 · c71c753」，`update.sh` 也会打印。查看与回退：

```bash
git -C /srv/apdm-viewer tag -n                        # 各版本及其来源提交
cd /srv/apdm-viewer && ./upgrade.sh v2026.12.14      # 回退到某版（或在管理面板“版本”页操作）
./upgrade.sh latest                                   # 回到最新
```

## 运行时数据

`viewer/data/` 保存服务器自己的批注与访问统计库（`annotations.sqlite`）、口令库（`access.sqlite`，只存哈希）、查询服务审计库（`kb.sqlite`）、数据库备份（`backups/`）、`start.sh` 的 PID/日志和升级日志；已 gitignore，更新不会动它。根目录的 `deploy.env` 同样只属于这台服务器，备份时一并带上。它和开发机本地的批注库是两份独立数据；备份用管理面板的“备份”页（服务不停，可下载）；要异地保存，把 `viewer/data/backups/` 挂到别的卷或定期拷走。

批注按 `节#块序号` 锚定，数据集重建后块序号可能漂移，更新数据集后留意批注位置。

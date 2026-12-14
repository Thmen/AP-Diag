# AP-DM 规范阅读器 · 部署仓

本仓库由 AP-DM 主仓的 `scripts/sync_viewer_deploy.py` 自动生成，**不要在这里改文件**，改动在主仓完成后重新同步。`DEPLOY_SOURCE` 记录对应的主仓提交（`dirty=yes` 表示同步时主仓有未提交改动）。

> ISO 14229-1 / ISO 13400-2 为授权副本：本仓库只托管在企业内部仓库，阅读器只在受控局域网提供，**不得暴露公网**。页面本身不做访问控制，批注接口与规范查询服务需要令牌。

## 内容

| 路径 | 用途 |
|------|------|
| `viewer/` | 阅读器前端源码、数据集 `public/data/`，以及挂在 `vite preview` 上的批注/统计接口（`server/`） |
| `autosar/dm/iso/*.pdf` | PDF 原文（经 `/spec/` 提供，支持 Range） |
| `autosar/dm/markdown/<stem>/images/` | 数据集实际引用的插图（不是全部转换产物） |
| `scripts/iso_kb/`、`iso_kb_serve.py`、`pyproject.toml`、`uv.lock` | 规范查询服务（`/kb` REST、`/mcp` MCP） |
| `viewer/i18n/*/ISSUES.md` | 查询服务附带返回的登记问题 |
| `update.sh`、`apdm-viewer.service` | 更新脚本与 systemd 单元 |

目录结构与主仓一致，这是代码里相对路径的前提，不要挪动。

## 服务器要求（Linux）

- Node.js ≥ 22.13（需要内置 `node:sqlite`；建议与开发机同一 LTS 大版本）和 npm（`update.sh` 用 `npx pnpm@10`）
- [uv](https://docs.astral.sh/uv/)，装在运行账号下（查询服务由阅读器以 `uv run` 拉起；Python 由 uv 按 `pyproject.toml` 准备）
- git；能访问 npm、PyPI（或内网镜像）

## 首次部署

```bash
sudo useradd -r -m apdm                       # 运行账号，可换成现有账号
sudo mkdir -p /srv/apdm-viewer && sudo chown apdm: /srv/apdm-viewer
sudo -iu apdm git clone <部署仓地址> /srv/apdm-viewer   # 需要时为服务器配置凭据（SSH 部署公钥或 HTTPS 令牌）
sudo -iu apdm /srv/apdm-viewer/update.sh --no-pull --no-restart

sudo cp /srv/apdm-viewer/apdm-viewer.service /etc/systemd/system/
sudo systemctl edit --full apdm-viewer        # 按实际修改 User、路径、PATH、VIEWER_ALLOWED_HOSTS
sudo systemctl daemon-reload && sudo systemctl enable --now apdm-viewer
```

访问 `http://<服务器>:5180/`。按主机名访问时须在 `VIEWER_ALLOWED_HOSTS` 里列出该主机名（IP 访问总是允许）。

令牌在首次启动时生成，位于 `viewer/data/`：批注令牌 `annotation-token.txt`，查询服务令牌 `kb-token.txt`（也可用环境变量 `ANNOTATION_TOKEN`、`KB_TOKEN` 指定）。查看或轮换查询服务令牌：

```bash
cd /srv/apdm-viewer && uv run --project scripts --extra kb scripts/iso_kb_serve.py token [--rotate]
```

## 日常更新

开发机（主仓根目录）：

```powershell
uv run --project scripts scripts/sync_viewer_deploy.py --commit --push
```

服务器：

```bash
sudo -iu apdm /srv/apdm-viewer/update.sh      # git pull → pnpm install/build → uv sync
sudo systemctl restart apdm-viewer            # 运行账号有免密 sudo 时 update.sh 会自己重启
```

`git pull` 只传有变化的文件；依赖未变时 `pnpm install`、`uv sync` 几乎不耗时。

## 版本

部署仓的每个提交就是一次发布，同步脚本提交时打带注释的 tag `vYYYY.MM.DD`（同一天再发布为 `.2`、`.3`…），版本号与来源主仓提交写在 `DEPLOY_SOURCE`，页脚显示为「v2026.12.14 · c71c753」，`update.sh` 也会打印。查看与回退：

```bash
git -C /srv/apdm-viewer tag -n                        # 各版本及其来源提交
cd /srv/apdm-viewer && git checkout v2026.12.14 && ./update.sh --no-pull   # 回退到某版
git checkout main && ./update.sh                      # 回到最新
```

## 运行时数据

`viewer/data/` 保存服务器自己的批注与访问统计库（`annotations.sqlite`）、查询服务审计库（`kb.sqlite`）与令牌，已 gitignore，更新不会动它。它和开发机本地的批注库是两份独立数据；备份请直接复制该目录（服务停止时复制，或用 `sqlite3 .backup`）。

批注按 `节#块序号` 锚定，数据集重建后块序号可能漂移，更新数据集后留意批注位置。

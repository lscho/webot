# Webot

Webot 是一个面向 macOS 的微信智能体，基于锁定并完成品牌重构的 DeepSeek Harness 构建。它通过窗口截图与本地 Apple Vision OCR 读取微信界面，借助 macOS Computer Use Helper 控制窗口交互，并将自然语言描述的操作流程保存为可复用任务定义。Webot 不读取也不解密微信本地数据库。

`webot/` 子目录下的 Harness 使用 `@webot/*` 包作用域与 `webot` CLI；上游来源与锁定基线记录在 [UPSTREAM.md](UPSTREAM.md)。

## 文档导航

- [docs/README.md](docs/README.md)：项目文档目录总览
- [docs/architecture.md](docs/architecture.md)：Webot 整体架构、Cordis 分层叠加与插件护栏
- [docs/macos-setup-and-permissions.md](docs/macos-setup-and-permissions.md)：本地环境准备、OCR 编译与 macOS TCC 权限说明
- [docs/macos-packaging.md](docs/macos-packaging.md)：macOS 桌面端自动打包、Apple 签名公证与 GitHub Actions 发布指南
- [UPSTREAM.md](UPSTREAM.md)：上游基线版本、本地补丁与依赖说明
- [AGENTS.md](AGENTS.md)：面向 AI Coding Agent 的项目约定与全仓文档索引

## 目录结构

- `webot/`：锁定的 Harness 代码库（基于 DeepSeek Harness `dsh-v0.2.3-alpha.2`），详见 [UPSTREAM.md](UPSTREAM.md)。
- [webot/scratch-webot/src/plugin.ts](webot/scratch-webot/src/plugin.ts)：Webot 微信插件，提供微信工具、发送确认弹窗以及原始 `cua` 调用拦截。
- [webot/scratch-webot/src/tasks.ts](webot/scratch-webot/src/tasks.ts)：将自然语言任务定义持久化保存到 `~/.webot/tasks.json`（权限 `0600`）。
- `~/.webot/skills/wechat-task/SKILL.md`：由 Webot 技能文件系统加载的操作规范技能。
- [native/ocr/](native/ocr/) 与 `bin/webot-ocr`：基于 Apple Vision 的本地 OCR CLI（无需 TCC 权限）。
- `helper/Webot Computer Use Dev.app`：从锁定源码构建并使用本地 `Apple Development` 证书重签名的 macOS Helper。
- `~/.webot/`：Webot 专用数据与配置根目录，同时作为 `WEBOT_HOME`（会话、设置、存储、profile）与 `WEBOT_AGENTS_HOME`（`agents/`）的隔离目录，并存放用户技能目录（`skills/`）与任务文件（`tasks.json`）。所有状态均不与 `~/.dsh` 或 `~/.agents` 混用。其中 `~/.webot/.env` 提供 `MAGPIE_GATEWAY_KEY`，`~/.webot/profiles/web/cordis.patch.yml` 将模型提供方指向本地 Magpie 网关并指定默认模型。
- [.github/workflows/build-desktop.yml](.github/workflows/build-desktop.yml)：macOS（Apple Silicon `arm64`）桌面端自动打包、Apple 签名公证与 GitHub Release 工作流。

## 快速启动

在仓库根目录执行：

```sh
./run.sh --no-open
```

[run.sh](run.sh) 会导出以下环境变量隔离状态目录：

```sh
export WEBOT_HOME="$HOME/.webot"
export WEBOT_AGENTS_HOME="$HOME/.webot/agents"
export WEBOT_TASKS="$HOME/.webot/tasks.json"
```

随后进入 `webot/` 并执行等价命令：

```sh
cd webot
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
pnpm webot --patch scratch-webot/cordis.patch.yml --patch scratch-webot/cua.patch.yml \
  --profile web --no-open --port 47321
```

启动后在浏览器打开终端打印的 `http://127.0.0.1:47321/?token=...` 地址。默认端口为 `47321`，可通过 `WEBOT_PORT=... ./run.sh` 或显式 `--port` 覆盖。

## 已移除的上游产品界面

[webot/scratch-webot/cordis.patch.yml](webot/scratch-webot/cordis.patch.yml) 在 `web` profile 中禁用了两项上游功能：

- 个性化推荐：答复下方的推荐卡片、两种推荐来源插件以及对应的通用设置开关。
- 伴随官方 DeepSeek API 请求的会话日志上传及其设置开关。所有会话内容仅保留在本地。

## 一次性 macOS 权限配置

CUA Helper 需要 **辅助功能（Accessibility）** 与 **屏幕录制（Screen Recording）** 权限。请将权限授予 `Webot Computer Use Dev.app`，而不是终端或 Node 进程本身。在 Webot 会话中可让智能体调用 `webot_permissions`（`action=request` 并指定对应 `permission`），或手动前往 **系统设置 > 隐私与安全性** 授权；在较新的 macOS 系统界面中，辅助功能可能显示为 **设备控制和数据访问**。授权完成后，如系统仍提示权限问题，请退出并重新打开微信或 Helper。

本地调试版 Helper 使用本机 `Apple Development` 证书签名。重新编译后必须使用同一身份重签，因为 ad-hoc 签名会改变 `cdhash` 并导致已有 TCC 授权失效。详细步骤见 [docs/macos-setup-and-permissions.md](docs/macos-setup-and-permissions.md)。

## 微信工具集

- **读取与诊断**：`wechat_windows`、`wechat_read`、`webot_ocr_file`、`wechat_status`、`webot_permissions`。
- **界面操作**：`wechat_click_text`、`wechat_type`（仅填入输入框草稿，不自动发送）、`wechat_scroll`。
- **发送消息**：`wechat_send` 会先弹出确认卡片由用户核对目标聊天标题与完整正文，确认后再填入并按 `Return` 发送，随后通过 OCR 校验发送结果。
- **任务定义**：`webot_task_save`、`webot_task_list`、`webot_task_get`、`webot_task_delete`。

模型直接发起的原始 `cua` 输入动作以及 `cua_run_code` 调用会被插件拦截拒绝（`WEBOT_RAW_CUA_DENIED`）。Webot 自有工具通过内部异步作用域调度 `cua`，观察与确认发送均经由同一 Helper 执行；同时消息发送按钮不能通过 `wechat_click_text` 绕过，所有发送必须走 `wechat_send`。

## 桌面端打包与发布（macOS）

仓库已配置针对 macOS Apple Silicon（`arm64`）的 GitHub Actions 自动打包流水线，支持签名、Apple 公证、Workflow Artifact 归档以及基于 `v*` Tag 的自动 GitHub Release，且适配了无需自建更新后端的独立分发模式。Secrets / Variables 配置、版本规则与本地预检命令详见 [docs/macos-packaging.md](docs/macos-packaging.md)。

## 已知限制

- Web UI 中的权限申请页面与首次应用授权卡片需要人工点击确认；无头（headless）运行仅能调用只读能力，无法批准应用权限或发送消息。
- 带暂停/紧急停止开关的菜单栏状态指示器尚未实现。
- 当前 profile 暂未启用第三方 `@deeptrial/dsh-bash-rtk` 插件，因为其声明的包版本与锁定基线不匹配；权限预设和 bash 工具等待 `ctx.shell`。
- 由于部分网络环境无法直接访问 `cdn.sheetjs.com`，本地 pnpm store 为 `xlsx@0.20.3` tarball 写入了已校验锁文件 SHA-512 的缓存索引条目；换机重装时需保持网络可达或复用同版本缓存（参见 [UPSTREAM.md](UPSTREAM.md)）。

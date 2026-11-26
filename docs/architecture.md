# Webot 架构说明

本文介绍 Webot 仓库的整体分层、核心运行时组件、微信插件护栏，以及与底层 DeepSeek Harness（`webot/`）的边界划分。如需要修改 `webot/packages/` 内部包代码，请同时阅读 [webot/docs/architecture.zh.md](../webot/docs/architecture.zh.md)。

## 1. 仓库双层边界

Webot 采用「锁定上游基线 + 外层定制插件与原生组件」的双层结构：

```text
/Users/lscho/www/webot/
├── README.md                  # 项目中文说明与快速上手
├── AGENTS.md                  # AI Coding Agent 文档索引与工程红线
├── UPSTREAM.md                # 上游基线版本与定制边界记录
├── docs/                      # Webot 项目定制文档与打包运维文档（本目录）
├── .github/workflows/         # GitHub Actions macOS 自动化打包流水线
├── run.sh                     # Webot 独立启动入口（隔离 ~/.webot）
├── native/ocr/                # Apple Vision 本地 OCR Swift CLI 源码
├── bin/                       # 本地编译产物目录（gitignored，含 webot-ocr）
├── helper/                    # 本地重签后的 Dev CUA Helper（gitignored）
└── webot/                     # 锁定的 @webot/* Cordis Harness Monorepo
    ├── scratch-webot/         # Webot 微信控制插件与 profile overlay patch
    ├── apps/                  # cli、desktop（Electron）、web 等应用入口
    ├── packages/              # @webot/* 核心与能力包
    └── docs/                  # 底层 Harness 架构、子系统、开发与测试文档
```

### 定制优先原则

1. **优先放在 `webot/scratch-webot/` 与外层工具**：微信工具集、任务存储以及对上游界面的裁剪尽量通过 `--patch` overlay 完成（见 `UPSTREAM.md`）。
2. **锁定基线不随意合并**：不合并上游 `deepseek-harness` 分支；仅在季度审查时按需 cherry-pick 关键依赖或 Electron/Node 安全修复并记录在 [UPSTREAM.md](../UPSTREAM.md)。

## 2. 启动流程与状态隔离

执行 `./run.sh` 启动本地 Webot Web 控制台：

1. **目录与数据完全隔离**：导出 `WEBOT_HOME="$HOME/.webot"`、`WEBOT_AGENTS_HOME="$HOME/.webot/agents"` 与 `WEBOT_TASKS="$HOME/.webot/tasks.json"`，确保会话记录、Agent 技能、插件配置与任务数据不与 `~/.dsh` 或 `~/.agents` 交叉污染。
2. **加载两层 Overlay Patch**：在 `--profile web` 基础上依次叠加 `scratch-webot/cordis.patch.yml` 与 `scratch-webot/cua.patch.yml`。
3. **Cordis 裁剪与注入**：
   - `cordis.patch.yml` 禁用 `action-cards`、`client-ui-action-cards`、`creation-recommendations`、`client-ui-creation-recommendations`、`plugin-recommendations`、`client-ui-plugin-recommendations`、`session-log-deepseek`、`ui-settings-session-log`，并注入插件 `webot-demo`（对应 `webot/scratch-webot/src/plugin.ts`）。
   - `cua.patch.yml` 挂载 `cua-provider-registry`（`@webot/computer-use`）与 `cua-macos`（`@webot/cua-macos`），并将 `helperPath` 指向本地已签名的 `helper/Webot Computer Use Dev.app/Contents/MacOS/webot-cua-native`（截图目标分辨率上限 `longEdge: 2560`、大小上限 `8 MiB`）。

## 3. 微信控制插件与安全护栏

[webot/scratch-webot/src/plugin.ts](../webot/scratch-webot/src/plugin.ts) 注册了插件 `webot-wechat`（注入 `tools` 与 `agents`），面向微信 Bundle ID `com.tencent.xinWeChat` 提供受控操作：

1. **视觉与 OCR 组合读取**：通过 CUA 截屏，并调用本地二进制 [native/ocr/main.swift](../native/ocr/main.swift) 编译的 `webot-ocr`（或环境变量 `WEBOT_OCR` 覆盖路径）执行 Apple Vision 文字识别，返回包含整页图像宽高与行级像素坐标（左上角原点）的结构化 JSON。
2. **Raw CUA 拦截护栏（`internalCua`）**：插件通过 `AsyncLocalStorage` 标记自身内部发起的 `callCua` 调用。对于模型直接调用的 `cua` 工具，只允许 `CUA_OBSERVATION_METHODS` 中的只读/窗口展示方法（如 `listApps`、`listWindows`、`screenshot`、`show` 等），任何模型直连的输入动作或 `cua_run_code` 均抛出 `WEBOT_RAW_CUA_DENIED`。
3. **发送强制确认机制（`wechat_send`）**：
   - 调用方不得使用 `wechat_click_text` 点击发送区域，只能调用 `wechat_send`。
   - `wechat_send` 执行前会截屏并调用 `askSendApproval` 向用户展示目标窗口标题与完整待发送文本。
   - 用户批准后，重新截取最新画面定位输入框、粘贴草稿并核对输入框 OCR 前缀，确认无误后再发送 `Return` 键，并在约 700ms 后再次截屏做 OCR 验证。
4. **自然语言任务持久化**：[webot/scratch-webot/src/tasks.ts](../webot/scratch-webot/src/tasks.ts) 提供 `webot_task_save`、`webot_task_list`、`webot_task_get`、`webot_task_delete` 四个工具，将 `version: 1` 格式的任务清单以临时文件 + `rename` 原子方式写入 `$WEBOT_TASKS`（目录权限 `0700`，文件权限 `0600`）。

## 4. 桌面端架构

`webot/apps/desktop/` 是基于 Electron 的桌面应用封装：

- 在签名应用资源中随附匹配的 `@webot/cli` 运行时与隔离 profile（`$WEBOT_HOME/profiles/desktop`），同时打包 `@webot/cua-macos` 与经过同样 Developer ID 签名公证的 `Webot Computer Use.app`。
- 在官方发布场景之外，本项目支持通过配置 `WEBOT_DESKTOP_AUTO_UPDATE_ENV=disabled` 与 `WEBOT_DESKTOP_MANDATORY_UPDATE_DISABLED=1` 产出不依赖自建更新服务器与强制更新策略服务的独立签名公证 `.dmg` / `.zip`，详细流程见 [macos-packaging.md](macos-packaging.md)。
